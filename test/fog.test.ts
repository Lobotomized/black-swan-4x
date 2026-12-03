// Fog of war: an optional mechanic (On / Off / Random). Off opens the whole map; on, verbs can reveal, hide, blind, scry and veil.
import { describe, expect, it } from 'vitest';
import { fire, fogOn, resolveTurn, spawnUnit, unitSeenBy, visibleTiles } from '../src/core/engine';
import type { Action, Content, Die, Effect, GameState, Orders, Terrain, Trigger, Target, UnitTypeDef, Unit } from '../src/core/types';
import { createGame, DEFAULT_SETTINGS, resolveSetup } from '../src/gen/game';
import { generateContent, validateContent } from '../src/gen/content';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import { describeEffect, MECHANIC_CONDITIONS, MECHANIC_VERBS, validateEffect } from '../src/gen/effects';

const die = (...v: number[]): Die => v.map(value => ({ value }));
function unitDef(id: string, attack: Die, defense: Die, extra: Partial<UnitTypeDef> = {}): UnitTypeDef {
  return { id, name: id, attack, defense, movement: 2, ponderPower: 0, canFound: false, domain: 'land', cost: 5, resources: {}, food: 1, tags: [], effects: [], tier: 1, sigil: 0, ...extra };
}
const eff = (id: string, trigger: Trigger, target: Target, action: Action): Effect => ({ id, trigger, conditions: [], action, target, chance: 1, cost: 0, text: id, name: id });

/** 10x10 square grid of plains, column x >= 7 is water. Player 0 and 1, at war. */
function world(units: UnitTypeDef[] = [], effects: Effect[] = [], rng = 12345): GameState {
  const content: Content = {
    resources: { r0: { id: 'r0', name: 'Ore', terrains: ['plains'], glyph: 1 } }, buildings: {},
    effects: Object.fromEntries(effects.map(e => [e.id, e])),
    knowledge: {
      kr: { id: 'kr', name: 'Ore Lore', tier: 1, kind: 'resource', unlocks: { resource: 'r0' }, related: [], sources: ['terrain:plains'], text: '' },
      kf: { id: 'kf', name: 'The foot', tier: 1, kind: 'unit', unlocks: { unit: 'foot' }, related: [], sources: ['terrain:plains'], text: '' },
      kb: { id: 'kb', name: 'Bonus', tier: 1, kind: 'bonus', unlocks: {}, related: [], sources: ['terrain:plains'], text: '' },
    },
    techs: {},
    units: { settler: { ...unitDef('settler', die(1), die(1)), canFound: true }, foot: unitDef('foot', die(2), die(2)), ...Object.fromEntries(units.map(u => [u.id, u])) },
    terrainResources: { plains: ['r0'], forest: [], hills: [], mountains: [], desert: [], water: [] },
    settler: 'settler', cityDefense: die(1, 2, 3, 4, 5, 6),
  };
  const w = 10, h = 10;
  const mk = (id: number) => ({
    id, name: `P${id}`, color: '#000', alive: true, isAI: false, known: [] as string[], resources: {} as Record<string, number>, ponder: {}, ponderTopic: '', ponderMods: [],
    found: {}, upgrades: [], studied: [], techLevels: {}, unitMods: {}, globalEffects: [] as string[], seenFaces: {}, seenUnitTypes: [],
    explored: new Array(w * h).fill(true), truces: {}, truceCooldown: {}, barren: [],
    // rules tests run without cities: plenty of Food so nobody starves
    foodMods: [{ amount: 99, until: 0, source: "test" }],
  });
  const terrain = Array.from({ length: w * h }, (_, i) => (i % w >= 7 ? 'water' : 'plains') as Terrain);
  return {
    version: 3, deposits: new Array(w * h).fill(null), foodDeposits: new Array(w * h).fill(0), seed: 1, turn: 1, rng, grid: { shape: 'square', width: w, height: h }, terrain,
    content, players: [mk(0), mk(1)], units: {}, cities: {}, nextId: 1, events: [], winner: null, settings: { ...DEFAULT_SETTINGS },
  };
}
const at = (x: number, y: number) => y * 10 + x;
const none = (p: number): Orders => ({ player: p, units: [], cities: [] });
const move = (player: number, unit: number, path: number[]): Orders => ({ player, units: [{ unit, path }], cities: [] });
/** attacker (player 0) at (2,2) walks into defender (player 1) at (3,2), who holds still */
function assault(s: GameState, att: string, def: string): { a: Unit; d: Unit } {
  const a = spawnUnit(s, 0, att, at(2, 2)), d = spawnUnit(s, 1, def, at(3, 2));
  resolveTurn(s, [move(0, a.id, [at(3, 2)]), none(1)]);
  return { a, d };
}

const FOG_KINDS = new Set<string>([...MECHANIC_VERBS.fog, ...MECHANIC_CONDITIONS.fog]);

describe('fog of war verbs', () => {
  it('sight: a unit with the trait sees further', () => {
    const s = world([unitDef('scout', die(1), die(1), { effects: ['e'] })], [eff('e', 'passive', 'self', { kind: 'sight', amount: 2 })]);
    spawnUnit(s, 0, 'foot', at(1, 1));
    const before = visibleTiles(s, 0).size;
    spawnUnit(s, 0, 'scout', at(1, 1 + 5));
    expect(visibleTiles(s, 0).has(at(5, 6))).toBe(true); // 4 tiles away: 2 + 2
    expect(visibleTiles(s, 0).size).toBeGreaterThan(before);
  });
  it('sight on a realm (global passive) widens every unit', () => {
    const s = world([], [eff('g', 'passive', 'owner', { kind: 'sight', amount: 1 })]);
    spawnUnit(s, 0, 'foot', at(0, 0));
    expect(visibleTiles(s, 0).has(at(3, 0))).toBe(false);
    s.players[0].globalEffects.push('g');
    expect(visibleTiles(s, 0).has(at(3, 0))).toBe(true);
  });
  it('blind: a struck foe sees only its own tile for a while', () => {
    const s = world([], [eff('b', 'combatStart', 'enemy', { kind: 'blind', turns: 2 })]);
    const foe = spawnUnit(s, 1, 'foot', at(4, 4));
    const me = spawnUnit(s, 0, 'foot', at(3, 4));
    fire(s, 'combatStart', { player: 0, unit: me, enemy: foe, depth: 0 }, [s.content.effects.b]);
    expect(foe.blindUntil).toBe(s.turn + 2);
    expect([...visibleTiles(s, 1)]).toEqual([at(4, 4)]);
    s.turn += 2;
    expect(visibleTiles(s, 1).size).toBeGreaterThan(1);
  });
  it('scry: you watch the land around the nearest foe city', () => {
    const s = world([], [eff('s', 'ponderComplete', 'owner', { kind: 'scry', turns: 3 })]);
    s.players[0].explored.fill(false);
    s.cities[90] = { id: 90, owner: 1, name: 'Far', tile: at(6, 9), radius: 1, buildings: [], production: 0, order: null, progress: 0, defense: die(1, 2), capital: true, founded: 1, coastalDefense: 0 } as any;
    spawnUnit(s, 0, 'foot', at(0, 0));
    expect(visibleTiles(s, 0).has(at(6, 9))).toBe(false);
    fire(s, 'ponderComplete', { player: 0, depth: 0 }, [s.content.effects.s]);
    expect(visibleTiles(s, 0).has(at(6, 9))).toBe(true);
    expect(s.players[0].explored[at(6, 9)]).toBe(true);
    expect(s.events.some(e => e.kind === 'scry')).toBe(true);
  });
  it('veil: foes see it only from right next to it', () => {
    const s = world([unitDef('ghost', die(1), die(1), { effects: ['v'] })], [eff('v', 'passive', 'self', { kind: 'veil' })]);
    const g = spawnUnit(s, 1, 'ghost', at(4, 4));
    const watcher = spawnUnit(s, 0, 'foot', at(2, 4));
    expect(visibleTiles(s, 0).has(g.tile)).toBe(true);
    expect(unitSeenBy(s, g, 0)).toBe(false);
    expect(viewFor(s, 0).units.some(u => u.id === g.id)).toBe(false);
    watcher.tile = at(3, 4);
    expect(unitSeenBy(s, g, 0)).toBe(true);
    expect(viewFor(s, 0).units.some(u => u.id === g.id)).toBe(true);
  });
  it('unseen: fires only while no foe can see the unit', () => {
    const e: Effect = { ...eff('u', 'turnStart', 'owner', { kind: 'produce', resource: 'r0', amount: 1 }), conditions: [{ kind: 'unseen' }] };
    const s = world([unitDef('k', die(1), die(1), { effects: ['u'] })], [e]);
    s.players[0].known.push('kr');
    const k = spawnUnit(s, 0, 'k', at(0, 0));
    fire(s, 'turnStart', { player: 0, unit: k, depth: 0 }, [e]);
    expect(s.players[0].resources.r0).toBe(1);
    spawnUnit(s, 1, 'foot', at(1, 1));
    fire(s, 'turnStart', { player: 0, unit: k, depth: 0 }, [e]);
    expect(s.players[0].resources.r0).toBe(1);
  });
  it('the verbs validate only where they make sense, and read well', () => {
    const sight = eff('x', 'passive', 'self', { kind: 'sight', amount: 1 });
    expect(validateEffect(sight, 'unit')).toEqual([]);
    expect(validateEffect({ ...sight, trigger: 'turnStart' }, 'unit').length).toBeGreaterThan(0);
    expect(validateEffect(eff('x', 'passive', 'self', { kind: 'veil' }), 'unit')).toEqual([]);
    expect(validateEffect(eff('x', 'combatStart', 'enemy', { kind: 'blind', turns: 2 }), 'unit')).toEqual([]);
    expect(validateEffect(eff('x', 'ponderComplete', 'owner', { kind: 'scry', turns: 3 }), 'global')).toEqual([]);
    for (const a of [{ kind: 'sight', amount: 1 }, { kind: 'blind', turns: 2 }, { kind: 'scry', turns: 3 }, { kind: 'veil' }] as Action[]) {
      expect(describeEffect(eff('x', 'passive', 'self', a), { resource: (x: string) => x, unit: (x: string) => x, knowledge: (x: string) => x } as any)).not.toMatch(/undefined/);
    }
  });
  it('generated worlds use the fog verbs', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) for (const e of Object.values(generateContent(seed).effects)) if (FOG_KINDS.has(e.action.kind)) seen.add(e.action.kind);
    for (const k of ['sight', 'blind', 'scry', 'veil']) expect(seen.has(k), k).toBe(true);
  });
});

describe('fog of war can be switched off', () => {
  it('no fog verbs or conditions are generated without it', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const c = generateContent(seed, undefined, { fog: false });
      expect(validateContent(c)).toEqual([]);
      for (const e of Object.values(c.effects)) {
        expect(FOG_KINDS.has(e.action.kind), e.action.kind).toBe(false);
        for (const k of e.conditions) expect(FOG_KINDS.has(k.kind), k.kind).toBe(false);
      }
    }
  });
  it('without fog everyone sees the whole map, every city and every unit, all match long', () => {
    const s = createGame({ seed: 9, players: [{ isAI: true }, { isAI: true }], mechanics: { fog: false } });
    expect(fogOn(s)).toBe(false);
    for (let t = 0; t < 60 && s.winner === null; t++) {
      resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
      expect(s.events.some(e => e.kind === 'scry')).toBe(false);
      for (const p of s.players) {
        if (!p.alive) continue;
        expect(p.explored.every(Boolean)).toBe(true);
        const v = viewFor(s, p.id);
        expect(v.visible.every(Boolean)).toBe(true);
        expect(v.terrain.every(x => x !== null)).toBe(true);
        expect(v.units.length).toBe(Object.values(s.units).filter(u => u.carriedBy === undefined || u.owner === p.id).length);
      }
    }
  });
  it('random decides from the seed, both outcomes happen, and it never changes the other rolls', () => {
    const seen = new Set<boolean>();
    for (let seed = 1; seed <= 20; seed++) {
      const a = resolveSetup({ seed, mechanics: { fog: 'random' } }).mechanics.fog;
      expect(resolveSetup({ seed, mechanics: { fog: 'random' } }).mechanics.fog).toBe(a);
      seen.add(a);
    }
    expect(seen.size).toBe(2);
    const a = resolveSetup({ seed: 5, tree: { depth: 'random', breadth: 'random' }, food: 'random', mechanics: { food: 'random' } });
    const b = resolveSetup({ seed: 5, tree: { depth: 'random', breadth: 'random' }, food: 'random', mechanics: { food: 'random', fog: 'random' } });
    expect(b.tree).toEqual(a.tree); expect(b.food).toBe(a.food); expect(b.mechanics.food).toBe(a.mechanics.food);
  });
  it('fog of war is on by default', () => {
    expect(fogOn(createGame({ seed: 2, players: [{ isAI: true }, { isAI: true }] }))).toBe(true);
  });
});
