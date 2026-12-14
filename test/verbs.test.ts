// One test per grammar verb added in the "more verbs" pass.
import { describe, expect, it } from 'vitest';
import { fire, foundCity, resolveTurn, spawnUnit, visibleTiles } from '../src/core/engine';
import type { Action, Content, Die, Effect, GameState, Orders, Terrain, Trigger, Target, UnitTypeDef, Unit } from '../src/core/types';
import { DEFAULT_SETTINGS } from '../src/gen/game';
import { viewFor } from '../src/core/view';
import { describeEffect, validateEffect } from '../src/gen/effects';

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
const alive = (s: GameState, u: Unit) => !!s.units[u.id];

describe('dice verbs', () => {
  it('reroll keeps the better roll', () => {
    let plain = 0, lucky = 0;
    for (let i = 0; i < 300; i++) {
      const s1 = world([unitDef('a', die(1, 9), die(1)), unitDef('d', die(1), die(5))], [], 1000 + i * 7);
      if (alive(s1, assault(s1, 'a', 'd').a)) plain++;
      const s2 = world([unitDef('a', die(1, 9), die(1), { effects: ['e'] }), unitDef('d', die(1), die(5))], [eff('e', 'combatStart', 'self', { kind: 'reroll', keep: 'best' })], 1000 + i * 7);
      if (alive(s2, assault(s2, 'a', 'd').a)) lucky++;
    }
    expect(lucky).toBeGreaterThan(plain + 30);
  });
  it('swapDice fights with the other die', () => {
    const s = world([unitDef('a', die(1), die(9), { effects: ['e'] }), unitDef('d', die(1), die(5))], [eff('e', 'combatStart', 'self', { kind: 'swapDice' })]);
    const { a, d } = assault(s, 'a', 'd');
    expect(alive(s, a)).toBe(true); expect(alive(s, d)).toBe(false);
  });
  it('trimLowest sets the weakest face aside for that fight only, where its condition holds', () => {
    const trim: Effect = { ...eff('e', 'combatStart', 'self', { kind: 'trimLowest', amount: 1 }), conditions: [{ kind: 'terrain', terrain: 'forest' }] };
    let forestWins = 0, plainWins = 0;
    for (let i = 0; i < 60; i++) {
      for (const forest of [true, false]) {
        const s = world([unitDef('a', die(1, 9, 9), die(1), { effects: ['e'] }), unitDef('d', die(1), die(5))], [trim], 2000 + i * 11);
        if (forest) s.terrain[at(3, 2)] = 'forest';
        const { a } = assault(s, 'a', 'd');
        if (alive(s, a)) {
          if (forest) forestWins++; else plainWins++;
          // set aside for the fight, not lost
          expect(s.units[a.id].attack.map(f => f.value)).toEqual([1, 9, 9]);
        }
      }
    }
    expect(forestWins).toBe(60);
    expect(plainWins).toBeLessThan(55);
  });
  it('stealFace takes the foe\'s best face', () => {
    const s = world([unitDef('a', die(9), die(2), { effects: ['e'] }), unitDef('d', die(1), die(1, 7, 8))], [eff('e', 'combatWin', 'self', { kind: 'stealFace', die: 'defense' })]);
    const { a } = assault(s, 'a', 'd');
    expect(s.units[a.id].defense.map(f => f.value)).toContain(8);
  });
  it('curseFace adds a 1 face that wears off', () => {
    const s = world([unitDef('a', die(1), die(1), { effects: ['e'] }), unitDef('d', die(1), die(5))], [eff('e', 'combatStart', 'enemy', { kind: 'curseFace', die: 'attack', turns: 2 })]);
    const { d } = assault(s, 'a', 'd');
    expect(s.units[d.id].attack.length).toBe(2);
    resolveTurn(s, [none(0), none(1)]); resolveTurn(s, [none(0), none(1)]);
    expect(s.units[d.id].attack.length).toBe(1);
  });
  it('explode: a top-face roll rolls again and adds', () => {
    const s = world([unitDef('a', die(3), die(1), { effects: ['e'] }), unitDef('d', die(1), die(5))], [eff('e', 'passive', 'self', { kind: 'explode' })]);
    expect(alive(s, assault(s, 'a', 'd').a)).toBe(true);
  });
  it('mirror +1 beats any roll', () => {
    const s = world([unitDef('a', die(1), die(1), { effects: ['e'] }), unitDef('d', die(1), die(11))], [eff('e', 'combatStart', 'self', { kind: 'mirror', offset: 1 })]);
    expect(alive(s, assault(s, 'a', 'd').a)).toBe(true);
  });
  it('growDie and shrinkDie resize every unit of a type', () => {
    const s = world([], [{ ...eff('g', 'ponderComplete', 'unitsOfType', { kind: 'growDie', die: 'attack', size: 8 }), unitType: 'foot' }, { ...eff('h', 'ponderComplete', 'unitsOfType', { kind: 'shrinkDie', die: 'defense', size: 2 }), unitType: 'foot' }]);
    s.content.units.foot.defense = die(1, 2, 3, 4);
    s.players[0].globalEffects.push('g', 'h');
    const u = spawnUnit(s, 0, 'foot', at(1, 1));
    fire(s, 'ponderComplete', { player: 0, depth: 0 });
    expect(u.attack.length).toBe(8);
    expect(u.defense.map(f => f.value)).toEqual([3, 4]);
  });
});

describe('knowledge verbs', () => {
  it('stealThought takes stored thought from the loser', () => {
    const s = world([unitDef('a', die(9), die(1), { effects: ['e'] }), unitDef('d', die(1), die(1))], [eff('e', 'combatWin', 'owner', { kind: 'stealThought', amount: 4 })]);
    s.players[0].ponderTopic = 'x'; s.players[1].ponderTopic = 'y';
    s.players[1].ponder.y = { progress: 10, threshold: 99, result: 'none' };
    s.players[0].ponder.x = { progress: 0, threshold: 99, result: 'none' };
    assault(s, 'a', 'd');
    expect(s.players[1].ponder.y.progress).toBe(6);
  });
  it('echo: a foe\'s discovery advances your pondering', () => {
    const s = world([], [eff('e', 'passive', 'owner', { kind: 'echo', amount: 3 })]);
    foundCity(s, 0, at(1, 1), true); foundCity(s, 1, at(1, 6), true);
    s.players[1].globalEffects.push('e');
    s.players[0].ponderTopic = 'terrain:plains'; s.players[0].ponder['terrain:plains'] = { progress: 50, threshold: 1, result: 'kb' };
    s.players[1].ponderTopic = 'terrain:plains';
    resolveTurn(s, [none(0), none(1)]);
    expect(s.players[0].known).toContain('kb');
    const q = s.players[1].ponder['terrain:plains'];
    expect(q.progress).toBe(2 + 3);
  });
  it('forget removes a discovery for a while', () => {
    const s = world([unitDef('a', die(9), die(1), { effects: ['e'] }), unitDef('d', die(1), die(1))], [eff('e', 'combatWin', 'owner', { kind: 'forget', turns: 2 })]);
    s.players[1].known.push('kf', 'kr');
    assault(s, 'a', 'd');
    expect(s.players[1].known).not.toContain('kf');
    expect(s.players[1].known).toContain('kr'); // resource lore is never forgotten
    resolveTurn(s, [none(0), none(1)]); resolveTurn(s, [none(0), none(1)]);
    expect(s.players[1].known).toContain('kf');
  });
  it('inspire adds a city\'s worth of ponder power', () => {
    const s = world([], [eff('e', 'turnStart', 'owner', { kind: 'inspire', turns: 1 })]);
    s.players[0].globalEffects.push('e');
    resolveTurn(s, [none(0), none(1)]);
    expect(s.players[0].ponderMods.some(m => m.amount === s.settings.cityPonderPower)).toBe(true);
  });
});

describe('map verbs', () => {
  it('teleport saves a loser by sending it home', () => {
    const s = world([unitDef('a', die(9), die(1)), unitDef('d', die(1), die(1), { effects: ['e'] })], [eff('e', 'combatLose', 'self', { kind: 'teleport' })]);
    const home = foundCity(s, 1, at(1, 8), true);
    const { d } = assault(s, 'a', 'd');
    expect(s.units[d.id]?.tile).toBe(home.tile);
  });
  it('swap: an adjacent friend takes the blow', () => {
    const s = world([unitDef('a', die(5), die(1)), unitDef('d', die(1), die(1), { effects: ['e'] }), unitDef('wall', die(1), die(9))], [eff('e', 'combatStart', 'self', { kind: 'swap' })]);
    const w = spawnUnit(s, 1, 'wall', at(4, 2));
    const { a, d } = assault(s, 'a', 'd');
    expect(alive(s, a)).toBe(false);
    expect(s.units[w.id].tile).toBe(at(3, 2));
    expect(s.units[d.id].tile).toBe(at(4, 2));
  });
  it('phase slips past to the tile beyond', () => {
    const s = world([unitDef('a', die(1), die(1), { effects: ['e'] }), unitDef('d', die(9), die(9))], [eff('e', 'combatStart', 'self', { kind: 'phase' })]);
    const { a, d } = assault(s, 'a', 'd');
    expect(s.units[a.id].tile).toBe(at(4, 2));
    expect(alive(s, d)).toBe(true);
  });
  it('razeTerrain changes the land under it', () => {
    const s = world([unitDef('r', die(1), die(1), { effects: ['e'] })], [eff('e', 'enterTile', 'self', { kind: 'razeTerrain', to: 'forest' })]);
    const u = spawnUnit(s, 0, 'r', at(1, 1));
    resolveTurn(s, [move(0, u.id, [at(1, 2)]), none(1)]);
    expect(s.terrain[at(1, 2)]).toBe('forest');
  });
  it('flood and drain reshape the coast once', () => {
    const s = world([], [eff('f', 'buildingBuilt', 'thisCity', { kind: 'flood' }), eff('g', 'buildingBuilt', 'thisCity', { kind: 'drain' })]);
    const c = foundCity(s, 0, at(6, 4), true);
    const water0 = s.terrain.filter(t => t === 'water').length;
    s.players[0].globalEffects.push('f');
    fire(s, 'buildingBuilt', { player: 0, city: c, depth: 0 });
    expect(s.terrain.filter(t => t === 'water').length).toBe(water0 + 1);
    s.players[0].globalEffects = ['g'];
    fire(s, 'buildingBuilt', { player: 0, city: c, depth: 0 });
    fire(s, 'buildingBuilt', { player: 0, city: c, depth: 0 });
    expect(s.terrain.filter(t => t === 'water').length).toBe(water0 - 1);
  });
  it('fog hides tiles from foes but not from you', () => {
    const s = world([unitDef('f', die(1), die(1), { effects: ['e'] })], [eff('e', 'turnStart', 'self', { kind: 'fog', turns: 2, radius: 1 })]);
    const u = spawnUnit(s, 0, 'f', at(3, 3));
    spawnUnit(s, 1, 'foot', at(3, 5));
    resolveTurn(s, [none(0), none(1)]);
    expect(visibleTiles(s, 1).has(at(3, 3))).toBe(false);
    expect(visibleTiles(s, 0).has(at(3, 3))).toBe(true);
    expect(viewFor(s, 1).units.some(x => x.id === u.id)).toBe(false);
  });
});

describe('unit and city verbs', () => {
  it('split leaves a weaker copy, once', () => {
    const s = world([unitDef('a', die(9), die(1)), unitDef('d', die(1), die(1, 3), { effects: ['e'] })], [eff('e', 'combatLose', 'self', { kind: 'split' })]);
    const { d } = assault(s, 'a', 'd');
    expect(alive(s, d)).toBe(false);
    const copy = Object.values(s.units).find(u => u.owner === 1 && u.type === 'd')!;
    expect(copy.noSplit).toBe(true);
    expect(copy.defense.map(f => f.value)).toEqual([1, 2]);
  });
  it('summon brings a unit for a few turns', () => {
    const s = world([unitDef('c', die(1), die(1), { effects: ['e'] })], [eff('e', 'turnStart', 'self', { kind: 'summon', turns: 2 })]);
    s.players[0].known.push('kf');
    spawnUnit(s, 0, 'c', at(2, 2));
    resolveTurn(s, [none(0), none(1)]);
    const summoned = Object.values(s.units).filter(u => u.type === 'foot' && u.owner === 0);
    expect(summoned.length).toBeGreaterThan(0);
    expect(summoned[0].expires).toBe(4);
  });
  it('convert: a foe beaten next to a converter joins you', () => {
    const s = world([unitDef('a', die(9), die(1)), unitDef('d', die(1), die(1)), unitDef('priest', die(1), die(1), { effects: ['e'] })], [eff('e', 'passive', 'self', { kind: 'convert', chance: 1 })]);
    spawnUnit(s, 0, 'priest', at(3, 3));
    const { d } = assault(s, 'a', 'd');
    expect(s.units[d.id]?.owner).toBe(0);
  });
  it('sacrifice passes the best faces to a friend', () => {
    const s = world([unitDef('a', die(9), die(1)), unitDef('d', die(1, 8), die(1), { effects: ['e'] })], [eff('e', 'combatLose', 'self', { kind: 'sacrifice' })]);
    const f = spawnUnit(s, 1, 'foot', at(3, 3));
    assault(s, 'a', 'd');
    expect(s.units[f.id].attack.map(x => x.value)).toContain(8);
  });
  it('upkeep eats a resource, and slows the unit when unfed', () => {
    const s = world([unitDef('big', die(5), die(5), { effects: ['e'], resources: { r0: 4 } })], [eff('e', 'passive', 'self', { kind: 'upkeep', amount: 1 })]);
    const u = spawnUnit(s, 0, 'big', at(1, 1));
    s.players[0].resources.r0 = 1;
    resolveTurn(s, [none(0), none(1)]);
    expect(s.players[0].resources.r0).toBe(0);
    expect(s.units[u.id].tempMove).toBe(0);
    resolveTurn(s, [none(0), none(1)]);
    expect(s.units[u.id].tempMove).toBe(-1);
  });
  it('tribute takes the foe\'s resources', () => {
    const s = world([unitDef('a', die(9), die(1), { effects: ['e'] }), unitDef('d', die(1), die(1))], [eff('e', 'combatWin', 'owner', { kind: 'tribute', amount: 3 })]);
    s.players[0].known.push('kr'); s.players[1].resources.r0 = 5;
    assault(s, 'a', 'd');
    expect(s.players[0].resources.r0).toBe(3);
    expect(s.players[1].resources.r0).toBe(2);
  });
  it('plague puts a 1 face on adjacent foes for the turn', () => {
    const s = world([unitDef('p', die(1), die(1), { effects: ['e'] })], [eff('e', 'turnStart', 'self', { kind: 'plague' })]);
    spawnUnit(s, 0, 'p', at(2, 2));
    const foe = spawnUnit(s, 1, 'foot', at(3, 2));
    resolveTurn(s, [none(0), none(1)]);
    expect(s.units[foe.id].attack.some(f => f.value === 1 && f.until === s.turn + 1)).toBe(true);
  });
});

describe('simultaneous-turn verbs', () => {
  it('ambush strikes first at whoever walks in', () => {
    const s = world([unitDef('a', die(9), die(1)), unitDef('d', die(9), die(1), { effects: ['e'] })], [eff('e', 'passive', 'self', { kind: 'ambush' })]);
    const { a, d } = assault(s, 'a', 'd');
    expect(alive(s, a)).toBe(false); expect(alive(s, d)).toBe(true);
    expect(s.events.some(e => e.text.includes('ambushed'))).toBe(true);
  });
  it('predict shows what foes build and ponder', () => {
    const s = world([unitDef('a', die(9), die(1), { effects: ['e'] }), unitDef('d', die(1), die(1))], [eff('e', 'combatWin', 'owner', { kind: 'predict', turns: 3 })]);
    const c = foundCity(s, 1, at(1, 7), true);
    s.players[1].known.push('kf');
    c.build = 'unit:foot';
    expect(viewFor(s, 0).cities.find(x => x.id === c.id)!.foreseen).toBeUndefined();
    assault(s, 'a', 'd');
    expect(viewFor(s, 0).cities.find(x => x.id === c.id)!.foreseen).toBe('foot');
  });
  it('decoy shows foes a unit that is not there', () => {
    const s = world([unitDef('k', die(1), die(1), { effects: ['e'] })], [eff('e', 'turnStart', 'self', { kind: 'decoy', turns: 2 })]);
    spawnUnit(s, 0, 'k', at(2, 2));
    spawnUnit(s, 1, 'foot', at(3, 4));
    resolveTurn(s, [none(0), none(1)]);
    expect(viewFor(s, 1).units.filter(u => u.owner === 0 && u.id < 0).length).toBe(1);
    expect(viewFor(s, 0).units.some(u => u.id < 0)).toBe(false);
  });
});

describe('the grammar stays honest', () => {
  it('every new verb has a description and a validator verdict', () => {
    const n = { resource: () => 'Ore', unit: () => 'Foot', knowledge: () => 'Lore' };
    const samples: [Trigger, Target, Action][] = [
      ['combatStart', 'self', { kind: 'reroll', keep: 'best' }], ['combatStart', 'enemy', { kind: 'reroll', keep: 'worst' }],
      ['combatStart', 'self', { kind: 'swapDice' }], ['combatStart', 'self', { kind: 'trimLowest', amount: 1 }], ['combatLose', 'self', { kind: 'sacrifice' }], ['passive', 'self', { kind: 'ambush' }],
      ['turnStart', 'self', { kind: 'plague' }], ['combatWin', 'owner', { kind: 'tribute', amount: 2 }],
    ];
    for (const [t, g, a] of samples) {
      const e = eff('x', t, g, a);
      expect(describeEffect(e, n).length).toBeGreaterThan(10);
      expect(validateEffect(e, 'unit', 'land')).toEqual([]);
    }
    expect(validateEffect(eff('x', 'combatStart', 'enemy', { kind: 'reroll', keep: 'best' }), 'unit', 'land').length).toBeGreaterThan(0);
    expect(validateEffect(eff('x', 'turnStart', 'self', { kind: 'split' }), 'unit', 'land').length).toBeGreaterThan(0);
  });
});
