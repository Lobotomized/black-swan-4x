// Diplomacy: peace, resource trade and knowledge trade, each optional (On / Off / Random).
import { describe, expect, it } from 'vitest';
import { atWar, cleanDiplomacy, fire, resolveTurn, spawnUnit } from '../src/core/engine';
import type { Action, Content, Die, Effect, GameState, Orders, Terrain, Trigger, Target, UnitTypeDef, Unit } from '../src/core/types';
import { DEFAULT_MECHANICS } from '../src/core/types';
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
      kr: { id: 'kr', name: 'Ore Lore', tier: 1, kind: 'resource', unlocks: { resource: 'r0' }, related: [], sources: ['knowledge:kr'], text: '' },
      kf: { id: 'kf', name: 'The foot', tier: 1, kind: 'unit', unlocks: { unit: 'foot' }, related: [], sources: ['knowledge:kr'], text: '' },
      kb: { id: 'kb', name: 'Bonus', tier: 1, kind: 'bonus', unlocks: {}, related: [], sources: ['knowledge:kr'], text: '' },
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
    content, players: [mk(0), mk(1)], units: {}, cities: {}, nextId: 1, events: [], winner: null, settings: { ...DEFAULT_SETTINGS, mechanics: { ...DEFAULT_MECHANICS, peace: true, trade: true, lore: true } },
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
const DIPLO_KINDS = new Set<string>([...MECHANIC_VERBS.peace, ...MECHANIC_VERBS.trade, ...MECHANIC_VERBS.lore, ...MECHANIC_CONDITIONS.peace]);
const with_ = (s: GameState, o: Partial<Orders>[]) => o.map((x, i) => ({ player: i, units: [], cities: [], ...x }) as Orders);

describe('deals', () => {
  it('peace: offered one turn, accepted the next; then nobody can attack', () => {
    const s = world();
    resolveTurn(s, with_(s, [{ diplomacy: [{ kind: 'offer', to: 1, peace: 5 }] }, {}]));
    expect(s.deals!.length).toBe(1);
    expect(viewFor(s, 1).diplomacy!.incoming.length).toBe(1);
    expect(viewFor(s, 0).diplomacy!.outgoing.length).toBe(1);
    const id = s.deals![0].id;
    resolveTurn(s, with_(s, [{}, { diplomacy: [{ kind: 'accept', deal: id }] }]));
    expect(atWar(s, 0, 1)).toBe(false);
    expect(s.players[0].truces[1]).toBe(s.turn - 1 + 5);
    const a = spawnUnit(s, 0, 'foot', at(2, 2)), d = spawnUnit(s, 1, 'foot', at(3, 2));
    resolveTurn(s, [move(0, a.id, [at(3, 2)]), none(1)]);
    expect(alive(s, d)).toBe(true); expect(a.tile).toBe(at(2, 2));
  });
  it('an offer cannot be answered in the turn it is made, and lapses after two turns', () => {
    const s = world();
    resolveTurn(s, with_(s, [{ diplomacy: [{ kind: 'offer', to: 1, peace: 5 }] }, { diplomacy: [{ kind: 'accept', deal: s.nextId }] }]));
    expect(atWar(s, 0, 1)).toBe(true);
    resolveTurn(s, [none(0), none(1)]); resolveTurn(s, [none(0), none(1)]); resolveTurn(s, [none(0), none(1)]);
    expect(s.deals!.length).toBe(0);
  });
  it('resources change hands; a deal whose goods are gone falls through', () => {
    const s = world();
    s.content.resources.r1 = { id: 'r1', name: 'Salt', terrains: ['plains'], glyph: 2 };
    s.content.knowledge.ks = { id: 'ks', name: 'Salt Lore', tier: 1, kind: 'resource', unlocks: { resource: 'r1' }, related: [], sources: [], text: '' };
    for (const p of s.players) p.known.push('kr', 'ks');
    s.players[0].resources = { r0: 10, r1: 0 }; s.players[1].resources = { r0: 0, r1: 8 };
    resolveTurn(s, with_(s, [{ diplomacy: [{ kind: 'offer', to: 1, give: { resources: { r0: 4 } }, take: { resources: { r1: 3 } } }] }, {}]));
    resolveTurn(s, with_(s, [{}, { diplomacy: [{ kind: 'accept', deal: s.deals![0].id }] }]));
    expect(s.players[0].resources).toMatchObject({ r0: 6, r1: 3 });
    expect(s.players[1].resources).toMatchObject({ r0: 4, r1: 5 });
    resolveTurn(s, with_(s, [{ diplomacy: [{ kind: 'offer', to: 1, give: { resources: { r0: 6 } }, take: {} }] }, {}]));
    s.players[0].resources.r0 = 1;
    resolveTurn(s, with_(s, [{}, { diplomacy: [{ kind: 'accept', deal: s.deals![0].id }] }]));
    expect(s.players[1].resources.r0).toBe(4);
    expect(s.events.some(e => e.kind === 'declined' && /fell through/.test(e.text))).toBe(true);
  });
  it('discoveries are taught: the receiver learns them', () => {
    const s = world();
    s.players[0].known.push('kf'); s.players[1].known.push('kb');
    resolveTurn(s, with_(s, [{ diplomacy: [{ kind: 'offer', to: 1, give: { knowledge: ['kf'] }, take: { knowledge: ['kb'] } }] }, {}]));
    resolveTurn(s, with_(s, [{}, { diplomacy: [{ kind: 'accept', deal: s.deals![0].id }] }]));
    expect(s.players[1].known).toContain('kf'); expect(s.players[0].known).toContain('kb');
  });
  it('the history keeps what became of every offer, for both sides', () => {
    const s = world();
    resolveTurn(s, with_(s, [{ diplomacy: [{ kind: 'offer', to: 1, peace: 5 }] }, {}]));
    resolveTurn(s, with_(s, [{}, { diplomacy: [{ kind: 'decline', deal: s.deals![0].id }] }]));
    resolveTurn(s, with_(s, [{}, { diplomacy: [{ kind: 'offer', to: 0, peace: 6 }] }]));
    resolveTurn(s, with_(s, [{ diplomacy: [{ kind: 'accept', deal: s.deals![0].id }] }, {}]));
    s.players[1].known.push('kb');
    resolveTurn(s, with_(s, [{}, { diplomacy: [{ kind: 'offer', to: 0, give: { knowledge: ['kb'] } }] }]));
    const h0 = viewFor(s, 0).diplomacy!.history, h1 = viewFor(s, 1).diplomacy!.history;
    expect(h0.map(x => [x.from, x.outcome])).toEqual([[1, 'accepted'], [0, 'declined']]);
    expect(h1).toEqual(h0);
    resolveTurn(s, [none(0), none(1)]); resolveTurn(s, [none(0), none(1)]); resolveTurn(s, [none(0), none(1)]);
    expect(viewFor(s, 0).diplomacy!.history[0]).toMatchObject({ from: 1, outcome: 'lapsed' });
  });
  it('a part that is off cannot be dealt in', () => {
    const s = world();
    s.settings.mechanics = { ...DEFAULT_MECHANICS, peace: true };
    s.players[0].known.push('kf');
    resolveTurn(s, with_(s, [{ diplomacy: [{ kind: 'offer', to: 1, give: { knowledge: ['kf'] } }] }, {}]));
    expect(s.deals ?? []).toEqual([]);
    s.settings.mechanics = { ...DEFAULT_MECHANICS };
    resolveTurn(s, with_(s, [{ diplomacy: [{ kind: 'offer', to: 1, peace: 5 }] }, {}]));
    expect(s.deals ?? []).toEqual([]);
    expect(viewFor(s, 0).diplomacy).toBeNull();
  });
  it('junk from the network is dropped', () => {
    expect(cleanDiplomacy([{ kind: 'offer', to: 1, peace: 5, give: { resources: { r0: 'x', r1: 2 } } }, { kind: 'nuke' }, 'x', { kind: 'accept', deal: 1.5 }])).toEqual([
      { kind: 'offer', to: 1, peace: 5, give: { resources: { r1: 2 }, knowledge: [] }, take: { resources: {}, knowledge: [] } },
    ]);
  });
});

describe('diplomacy verbs', () => {
  it('envoy offers the foe peace; prolong lengthens every peace', () => {
    const s = world([], [eff('e', 'combatStart', 'owner', { kind: 'envoy', turns: 6 }), eff('p', 'ponderComplete', 'owner', { kind: 'prolong', turns: 3 })]);
    const a = spawnUnit(s, 0, 'foot', at(2, 2)), d = spawnUnit(s, 1, 'foot', at(3, 2));
    fire(s, 'combatStart', { player: 0, unit: a, enemy: d, depth: 0 }, [s.content.effects.e]);
    expect(s.deals![0]).toMatchObject({ from: 0, to: 1, peace: 6 });
    s.players[0].truces[1] = s.turn + 4; s.players[1].truces[0] = s.turn + 4;
    fire(s, 'ponderComplete', { player: 0, depth: 0 }, [s.content.effects.p]);
    expect(s.players[1].truces[0]).toBe(s.turn + 7);
  });
  it('tariff adds to resources received; scholars ponder on taught lore; stealLore takes a discovery', () => {
    const s = world([], [eff('t', 'passive', 'owner', { kind: 'tariff', amount: 1 }), eff('sc', 'passive', 'owner', { kind: 'scholars', amount: 4 }), eff('sl', 'combatWin', 'owner', { kind: 'stealLore' })]);
    for (const p of s.players) p.known.push('kr');
    s.players[0].resources.r0 = 5; s.players[1].globalEffects.push('t', 'sc'); s.players[0].known.push('kf');
    s.players[1].ponderTopic = 'knowledge:kr';
    s.players[1].ponder['knowledge:kr'] = { progress: 0, result: 'none', threshold: 999 };
    resolveTurn(s, with_(s, [{ diplomacy: [{ kind: 'offer', to: 1, give: { resources: { r0: 2 }, knowledge: ['kf'] } }] }, {}]));
    resolveTurn(s, with_(s, [{}, { diplomacy: [{ kind: 'accept', deal: s.deals![0].id }] }]));
    expect(s.players[1].resources.r0).toBe(3);
    expect(s.players[1].ponder['knowledge:kr']?.progress ?? 0).toBeGreaterThanOrEqual(4);
    s.players[1].known.push('kb');
    const a = spawnUnit(s, 0, 'foot', at(2, 2)), d = spawnUnit(s, 1, 'foot', at(3, 2));
    fire(s, 'combatWin', { player: 0, unit: a, enemy: d, depth: 0 }, [s.content.effects.sl]);
    expect(s.players[0].known).toContain('kb');
  });
  it('generated worlds use the diplomacy verbs when it is on, and never when it is off', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const on = generateContent(seed, undefined, { peace: true, trade: true, lore: true });
      expect(validateContent(on)).toEqual([]);
      for (const e of Object.values(on.effects)) if (DIPLO_KINDS.has(e.action.kind)) seen.add(e.action.kind);
      const off = generateContent(seed);
      for (const e of Object.values(off.effects)) {
        expect(DIPLO_KINDS.has(e.action.kind), e.action.kind).toBe(false);
        for (const k of e.conditions) expect(DIPLO_KINDS.has(k.kind), k.kind).toBe(false);
      }
    }
    for (const k of ['prolong', 'envoy', 'tariff', 'barter', 'scholars', 'stealLore']) expect(seen.has(k), k).toBe(true);
  });
});

describe('diplomacy options', () => {
  it('default (all off) generates exactly the same world as before diplomacy existed', () => {
    const a = generateContent(77), b = generateContent(77, undefined, { peace: false, trade: false, lore: false });
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });
  it('AIs make, answer and keep deals in a full match', () => {
    const s = createGame({ seed: 1003, players: [{ isAI: true }, { isAI: true }, { isAI: true }], mechanics: { peace: true, trade: true, lore: true } });
    const kinds = new Set<string>();
    for (let t = 0; t < 120 && s.winner === null; t++) {
      resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
      for (const e of s.events) kinds.add(e.kind);
    }
    expect(kinds.has('offer')).toBe(true);
    expect(kinds.has('deal')).toBe(true);
  });
  it('random picks a subset from the seed, and never changes the other rolls', () => {
    const subsets = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const m = resolveSetup({ seed, mechanics: { peace: 'random', trade: 'random', lore: 'random' } }).mechanics;
      subsets.add(`${m.peace}${m.trade}${m.lore}`);
    }
    expect(subsets.size).toBeGreaterThanOrEqual(6);
    const a = resolveSetup({ seed: 5, tree: { depth: 'random', breadth: 'random' }, food: 'random', mechanics: { food: 'random', fog: 'random' } });
    const b = resolveSetup({ seed: 5, tree: { depth: 'random', breadth: 'random' }, food: 'random', mechanics: { food: 'random', fog: 'random', peace: 'random', trade: 'random', lore: 'random' } });
    expect(b.tree).toEqual(a.tree); expect(b.food).toBe(a.food); expect(b.mechanics.food).toBe(a.mechanics.food); expect(b.mechanics.fog).toBe(a.mechanics.fog);
  });
});

describe('diplomacy overview', () => {
  it('lists met realms and every known peace, with turns', async () => {
    const { createGame } = await import('../src/gen/game');
    const { viewFor } = await import('../src/core/view');
    const { resolveTurn } = await import('../src/core/engine');
    const s = createGame({ seed: 41, players: [{ isAI: true }, { isAI: true }, { isAI: true }], mechanics: { peace: true, fog: false } });
    const d0 = viewFor(s, 0).diplomacy!;
    expect(d0.realms.map(r => r.met)).toEqual([true, true]); // no fog: everyone is in sight
    s.players[1].truces[2] = s.turn + 5; s.players[2].truces[1] = s.turn + 5;
    expect(viewFor(s, 0).diplomacy!.relations).toEqual([{ a: 1, b: 2, until: s.turn + 5 }]);
    resolveTurn(s, s.players.map(p => ({ player: p.id, units: [], cities: [] })));
    expect(s.players[0].met).toEqual([1, 2]);
  });
  it('city-states never appear in the peaces drawn around the table', async () => {
    const { createGame } = await import('../src/gen/game');
    const { viewFor } = await import('../src/core/view');
    const s = createGame({ seed: 7, players: [{ isAI: true }, { isAI: true }, { isAI: true }], mechanics: { peace: true, fog: false, cityStates: true, gold: true }, expansion: { cityStates: 3 } });
    const minors = s.players.filter(p => p.minor);
    expect(minors.length).toBeGreaterThan(0);
    for (const m of minors) for (const p of s.players) if (p.id !== m.id) { m.truces[p.id] = s.turn + 9; p.truces[m.id] = s.turn + 9; }
    const d = viewFor(s, 0).diplomacy!;
    const seated = new Set([0, ...d.realms.filter(r => r.met && r.alive).map(r => r.id)]);
    for (const r of d.relations) { expect(seated.has(r.a)).toBe(true); expect(seated.has(r.b)).toBe(true); }
  });
  it('with fog, unmet realms are not shown, and their peaces stay hidden', async () => {
    const { createGame } = await import('../src/gen/game');
    const { viewFor } = await import('../src/core/view');
    const s = createGame({ seed: 41, players: [{ isAI: true }, { isAI: true }, { isAI: true }], mechanics: { peace: true } });
    const d = viewFor(s, 0).diplomacy!;
    expect(d.realms.every(r => !r.met)).toBe(true);
    s.players[1].truces[2] = s.turn + 5; s.players[2].truces[1] = s.turn + 5;
    expect(viewFor(s, 0).diplomacy!.relations).toEqual([]);
  });
  it('no diplomacy: nothing is tracked', async () => {
    const { createGame } = await import('../src/gen/game');
    const { resolveTurn } = await import('../src/core/engine');
    const s = createGame({ seed: 41, players: [{ isAI: true }, { isAI: true }], mechanics: { fog: false } });
    resolveTurn(s, s.players.map(p => ({ player: p.id, units: [], cities: [] })));
    expect(s.players.every(p => p.met === undefined)).toBe(true);
  });
});
