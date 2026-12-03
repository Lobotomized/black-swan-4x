// Turn by turn (optional) and, inside it, health battles (optional).
import { describe, expect, it } from 'vitest';
import { activePlayer, awaiting, fire, playTurn, resolveTurn, spawnUnit, foundCity, unitHp, cityHp } from '../src/core/engine';
import type { Action, Content, Die, Effect, GameState, Orders, Terrain, Trigger, Target, UnitTypeDef, Unit } from '../src/core/types';
import { CITY_HP, DEFAULT_MECHANICS, UNIT_HP } from '../src/core/types';
import { createGame, DEFAULT_SETTINGS, resolveSetup } from '../src/gen/game';
import { generateContent, validateContent } from '../src/gen/content';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import { MECHANIC_CONDITIONS, MECHANIC_VERBS } from '../src/gen/effects';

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
    content, players: [mk(0), mk(1)], units: {}, cities: {}, nextId: 1, events: [], winner: null, settings: { ...DEFAULT_SETTINGS, mechanics: { ...DEFAULT_MECHANICS, sequential: true, health: true } },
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

const alive = (s: GameState, u: Unit) => !!s.units[u.id];
const HEALTH_KINDS = new Set<string>([...MECHANIC_VERBS.health, ...MECHANIC_CONDITIONS.health]);

describe('turn by turn', () => {
  it('only the active player acts; the round ends after the last one', () => {
    const s = world();
    s.settings.mechanics = { ...DEFAULT_MECHANICS, sequential: true };
    const a = spawnUnit(s, 0, 'foot', at(1, 1)), b = spawnUnit(s, 1, 'foot', at(5, 5));
    expect(awaiting(s)).toEqual([0]);
    // player 1's orders are ignored on player 0's turn
    resolveTurn(s, [move(0, a.id, [at(2, 1)]), move(1, b.id, [at(5, 4)])]);
    expect(a.tile).toBe(at(2, 1)); expect(b.tile).toBe(at(5, 5));
    expect(s.turn).toBe(1); expect(activePlayer(s)).toBe(1);
    expect(viewFor(s, 0).turnOrder).toEqual({ active: 1, step: 1 });
    resolveTurn(s, [move(1, b.id, [at(5, 4)])]);
    expect(b.tile).toBe(at(5, 4));
    expect(s.turn).toBe(2); expect(activePlayer(s)).toBe(0);
  });
  it('playTurn lets AI players take their turns until a human is up', () => {
    const s = createGame({ seed: 5, players: [{ isAI: false }, { isAI: true }, { isAI: true }], mechanics: { sequential: true } });
    playTurn(s, [{ player: 0, units: [], cities: [] }], decideOrders);
    expect(activePlayer(s)).toBe(0); expect(s.turn).toBe(2);
    // events from the AIs' turns are kept for the human to read
    expect(viewFor(s, 0).events.every(e => e.step !== undefined)).toBe(true);
  });
  it('AIs finish a match turn by turn, with and without health battles', () => {
    for (const health of [false, true]) {
      const s = createGame({ seed: 1003, players: [{ isAI: true }, { isAI: true }], mechanics: { sequential: true, health } });
      for (let i = 0; i < 400 && s.winner === null && s.turn < 60; i++) resolveTurn(s, [decideOrders(s, activePlayer(s))]);
      expect(s.turn).toBeGreaterThanOrEqual(20);
    }
  });
  it('health battles only exist turn by turn; random rolls both', () => {
    expect(resolveSetup({ seed: 3, mechanics: { health: true } }).mechanics.health).toBe(false);
    expect(resolveSetup({ seed: 3, mechanics: { sequential: true, health: true } }).mechanics.health).toBe(true);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) { const m = resolveSetup({ seed, mechanics: { sequential: 'random', health: 'random' } }).mechanics; seen.add(`${m.sequential}${m.health}`); }
    expect(seen).toEqual(new Set(['falsefalse', 'truefalse', 'truetrue']));
  });
  it('the default (everyone at once) is unchanged: same content, no turn order in the view', () => {
    expect(JSON.stringify(generateContent(77, undefined, { sequential: false, health: false }))).toBe(JSON.stringify(generateContent(77)));
    expect(viewFor(createGame({ seed: 2, players: [{ isAI: true }, { isAI: true }] }), 0).turnOrder).toBeNull();
  });
});

describe('health battles', () => {
  it('a blow does attack roll minus defense roll; nothing dies until its health runs out', () => {
    const s = world([unitDef('a', die(7), die(1)), unitDef('d', die(1), die(3))]);
    const a = spawnUnit(s, 0, 'a', at(2, 2)), d = spawnUnit(s, 1, 'd', at(3, 2));
    resolveTurn(s, [move(0, a.id, [at(3, 2)])]);
    expect(alive(s, d)).toBe(true); expect(unitHp(s, d)).toBe(UNIT_HP - 4);
    expect(a.tile).toBe(at(2, 2)); // the attacker stays where it struck from
    resolveTurn(s, [none(1)]); // player 1's turn
    resolveTurn(s, [move(0, a.id, [at(3, 2)])]);
    expect(alive(s, d)).toBe(false); expect(a.tile).toBe(at(3, 2));
  });
  it('a losing roll glances off: no one is hurt', () => {
    const s = world([unitDef('a', die(2), die(1)), unitDef('d', die(1), die(5))]);
    const a = spawnUnit(s, 0, 'a', at(2, 2)), d = spawnUnit(s, 1, 'd', at(3, 2));
    resolveTurn(s, [move(0, a.id, [at(3, 2)])]);
    expect(alive(s, a)).toBe(true); expect(unitHp(s, a)).toBe(UNIT_HP); expect(unitHp(s, d)).toBe(UNIT_HP);
  });
  it('cities wear down and fall at 0 health', () => {
    const s = world([unitDef('a', die(9), die(1))]);
    const c = foundCity(s, 1, at(5, 5), false); c.defense = die(1);
    foundCity(s, 1, at(0, 9), true);
    const a = spawnUnit(s, 0, 'a', at(4, 5));
    resolveTurn(s, [move(0, a.id, [at(5, 5)])]);
    expect(cityHp(s, c)).toBe(CITY_HP - 8); expect(c.owner).toBe(1);
    resolveTurn(s, [none(1)]);
    resolveTurn(s, [move(0, a.id, [at(5, 5)])]);
    expect(c.owner).toBe(0);
  });
  it('toughness, pierce and heal', () => {
    const s = world([unitDef('t', die(1), die(1), { effects: ['tough'] }), unitDef('p', die(5), die(1), { effects: ['pierce'] })],
      [eff('tough', 'passive', 'self', { kind: 'toughness', amount: 4 }), eff('pierce', 'passive', 'self', { kind: 'pierce', amount: 2 }), eff('heal', 'turnStart', 'self', { kind: 'heal', amount: 3 })]);
    const t = spawnUnit(s, 1, 't', at(3, 2)), p = spawnUnit(s, 0, 'p', at(2, 2));
    expect(unitHp(s, t)).toBe(UNIT_HP + 4);
    resolveTurn(s, [move(0, p.id, [at(3, 2)])]);
    expect(unitHp(s, t)).toBe(UNIT_HP + 4 - 6);
    fire(s, 'turnStart', { player: 1, unit: t, depth: 0 }, [s.content.effects.heal]);
    expect(unitHp(s, t)).toBe(UNIT_HP + 4 - 3);
  });
  it('health verbs are generated only with health battles', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const on = generateContent(seed, undefined, { sequential: true, health: true });
      expect(validateContent(on)).toEqual([]);
      for (const e of Object.values(on.effects)) if (HEALTH_KINDS.has(e.action.kind)) seen.add(e.action.kind);
      for (const e of Object.values(generateContent(seed, undefined, { sequential: true }).effects)) {
        expect(HEALTH_KINDS.has(e.action.kind)).toBe(false);
        for (const k of e.conditions) expect(HEALTH_KINDS.has(k.kind)).toBe(false);
      }
    }
    for (const k of ['heal', 'toughness', 'pierce', 'regenerate']) expect(seen.has(k), k).toBe(true);
  });
});

describe('real time', () => {
  it('turn order Random picks among all three; real time never comes with turn by turn', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const m = resolveSetup({ seed, mechanics: { sequential: 'random', realtime: 'random' } }).mechanics;
      expect(m.sequential && m.realtime).toBe(false);
      seen.add(m.sequential ? 'seq' : m.realtime ? 'rt' : 'sim');
    }
    expect(seen).toEqual(new Set(['seq', 'rt', 'sim']));
    expect(resolveSetup({ seed: 1, mechanics: { sequential: true, realtime: true } }).mechanics.realtime).toBe(false);
  });
  it('the interval: presets, exact, random within 5-30 s; only real-time matches carry it', () => {
    expect(resolveSetup({ seed: 1, tick: 20 }).tick).toBe(20);
    for (let seed = 1; seed <= 20; seed++) { const t = resolveSetup({ seed, tick: 'random' }).tick; expect(t).toBeGreaterThanOrEqual(5); expect(t).toBeLessThanOrEqual(30); }
    expect(createGame({ seed: 2, players: [{ isAI: true }, { isAI: true }], mechanics: { realtime: true }, tick: 5 }).settings.tickSeconds).toBe(5);
    expect(createGame({ seed: 2, players: [{ isAI: true }, { isAI: true }] }).settings.tickSeconds).toBeUndefined();
    const a = resolveSetup({ seed: 5, tree: { depth: 'random', breadth: 'random' }, food: 'random', mechanics: { food: 'random' } });
    const b = resolveSetup({ seed: 5, tree: { depth: 'random', breadth: 'random' }, food: 'random', mechanics: { food: 'random' }, tick: 'random' });
    expect(b.tree).toEqual(a.tree); expect(b.food).toBe(a.food); expect(b.mechanics.food).toBe(a.mechanics.food);
  });
  it('when the clock runs out, idle cities and an empty pondering topic are picked for you; units hold', () => {
    const s = createGame({ seed: 7, players: [{ isAI: false }, { isAI: true }], mechanics: { realtime: true } });
    const p = s.players[0];
    const city = Object.values(s.cities).find(c => c.owner === 0)!;
    city.build = null; p.ponderTopic = '';
    playTurn(s, [], decideOrders); // nothing sent: the timer fired
    expect(p.ponderTopic).not.toBe('');
    expect(city.build).not.toBeNull();
    expect(viewFor(s, 0).turnOrder).toBeNull();
  });
});
