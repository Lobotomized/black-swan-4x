// The Food variant: one universal resource that limits how many cities and units a realm can keep.
import { describe, expect, it } from 'vitest';
import { cityFood, fire, foodCap, foodSpare, foodUsed, foundCity, resolveTurn, spawnUnit, unitFood } from '../src/core/engine';
import type { Action, BuildingDef, Content, Condition, Die, Effect, GameState, Orders, Target, Terrain, Trigger, UnitTypeDef } from '../src/core/types';
import { createGame, DEFAULT_SETTINGS } from '../src/gen/game';
import { generateContent, validateContent } from '../src/gen/content';
import { describeEffect, validateEffect } from '../src/gen/effects';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';

const die = (...v: number[]): Die => v.map(value => ({ value }));
function unitDef(id: string, extra: Partial<UnitTypeDef> = {}): UnitTypeDef {
  return { id, name: id, attack: die(2), defense: die(2), movement: 2, ponderPower: 0, canFound: false, domain: 'land', cost: 5, resources: {}, food: 1, tags: [], effects: [], tier: 1, sigil: 0, ...extra };
}
const eff = (id: string, trigger: Trigger, target: Target, action: Action, conditions: Condition[] = []): Effect => ({ id, trigger, conditions, action, target, chance: 1, cost: 0, text: id, name: id });

/** 10x10 plains. Players 0 and 1 have one capital each, eating 1 and giving 3. No Food deposits unless a test adds them. */
function world(units: UnitTypeDef[] = [], effects: Effect[] = [], buildings: BuildingDef[] = []): GameState {
  const content: Content = {
    resources: { r0: { id: 'r0', name: 'Ore', terrains: ['plains'], glyph: 1 } },
    buildings: Object.fromEntries(buildings.map(b => [b.id, b])),
    effects: Object.fromEntries(effects.map(e => [e.id, e])),
    knowledge: { kf: { id: 'kf', name: 'The foot', tier: 1, kind: 'unit', unlocks: { unit: 'foot' }, related: [], sources: ['terrain:plains'], text: '' } },
    techs: {},
    units: { settler: unitDef('settler', { canFound: true }), foot: unitDef('foot'), ...Object.fromEntries(units.map(u => [u.id, u])) },
    terrainResources: { plains: ['r0'], forest: [], hills: [], mountains: [], desert: [], water: [] },
    settler: 'settler', cityDefense: die(1, 2, 3, 4, 5, 6),
  };
  const w = 10, h = 10;
  const mk = (id: number) => ({
    id, name: `P${id}`, color: '#000', alive: true, isAI: false, known: ['kf'], resources: {}, ponder: {}, ponderTopic: '', ponderMods: [],
    found: {}, upgrades: [], studied: [], techLevels: {}, unitMods: {}, globalEffects: [] as string[], seenFaces: {}, seenUnitTypes: [],
    explored: new Array(w * h).fill(true), truces: {}, truceCooldown: {}, barren: [],
  });
  const s: GameState = {
    version: 4, deposits: new Array(w * h).fill(null), foodDeposits: new Array(w * h).fill(0), seed: 1, turn: 1, rng: 777, grid: { shape: 'square', width: w, height: h }, terrain: new Array<Terrain>(w * h).fill('plains'),
    content, players: [mk(0), mk(1)], units: {}, cities: {}, nextId: 1, events: [], winner: null, settings: { ...DEFAULT_SETTINGS, foodPerCity: 3 },
  };
  foundCity(s, 0, at(1, 1), true);
  foundCity(s, 1, at(8, 8), true);
  return s;
}
const at = (x: number, y: number) => y * 10 + x;
const none = (p: number): Orders => ({ player: p, units: [], cities: [] });
const building = (id: string, extra: Partial<BuildingDef> = {}): BuildingDef => ({ id, name: id, cost: 5, resources: {}, produces: {}, ponderPower: 0, effects: [], tier: 1, glyph: 1, ...extra });

describe('Food: one universal resource', () => {
  it('generated resources stay; Food comes on top and every unit eats it', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const c = generateContent(seed);
      expect(Object.keys(c.resources).length).toBeGreaterThanOrEqual(5);
      expect(c.resources.food).toBeUndefined();
      expect(Object.values(c.knowledge).some(k => k.kind === 'resource')).toBe(true);
      for (const u of Object.values(c.units)) expect(u.food).toBeGreaterThanOrEqual(1);
      for (const u of Object.values(c.units)) if (u.id !== 'settler') expect(Object.keys(u.resources).length).toBeGreaterThan(0);
      expect(Object.values(c.buildings).some(b => b.produces.food)).toBe(true);
      expect(validateContent(c)).toEqual([]);
    }
  });
  it('a city gives Food for itself and each Food deposit it works, and eats 1', () => {
    const s = world();
    expect(foodCap(s, 0)).toBe(3);
    expect(foodUsed(s, 0)).toBe(1);
    s.foodDeposits[at(1, 2)] = 10; s.foodDeposits[at(2, 1)] = 10; s.foodDeposits[at(5, 5)] = 10;
    expect(foodCap(s, 0)).toBe(3 + 2 * s.settings.foodPerDeposit); // the far one lies outside the territory
  });
  it('worked Food deposits run out; unworked ones keep', () => {
    const s = world();
    s.foodDeposits[at(1, 2)] = 2; s.foodDeposits[at(5, 5)] = 2;
    resolveTurn(s, [none(0), none(1)]);
    expect(s.foodDeposits[at(1, 2)]).toBe(1);
    resolveTurn(s, [none(0), none(1)]);
    expect(s.foodDeposits[at(1, 2)]).toBe(0);
    expect(s.foodDeposits[at(5, 5)]).toBe(2);
    expect(s.events.some(e => e.kind === 'exhausted')).toBe(true);
    expect(foodCap(s, 0)).toBe(3);
  });
  it('new matches have Food deposits, three by each capital', () => {
    const s = createGame({ seed: 5, players: [{ isAI: true }, { isAI: true }] });
    for (const c of Object.values(s.cities)) expect(cityFood(s, c).land).toBeGreaterThanOrEqual(3 * s.settings.foodPerDeposit);
    s.foodDeposits.forEach(f => { if (f) expect(f).toBeGreaterThanOrEqual(25); });
    expect(s.foodDeposits.filter(f => f).length).toBeGreaterThan(10);
  });
  it('units eat Food; a capital starts with room for a few', () => {
    const s = createGame({ seed: 3, players: [{ isAI: false }, { isAI: true }] });
    const spare = foodSpare(s, 0);
    expect(spare).toBeGreaterThanOrEqual(5);
    expect(viewFor(s, 0).food).toMatchObject({ used: 1, cap: spare + 1 });
  });
  it('a unit waits in the city until there is Food to feed it', () => {
    const s = world();
    spawnUnit(s, 0, 'foot', at(4, 1));
    spawnUnit(s, 0, 'foot', at(4, 2)); // 1 city + 2 feet = 3 of 3
    const c = Object.values(s.cities).find(x => x.owner === 0)!;
    c.build = 'unit:foot'; c.progress = 99;
    resolveTurn(s, [none(0), none(1)]);
    expect(Object.values(s.units).filter(u => u.owner === 0).length).toBe(2);
    expect(c.stalled).toBe('unit:foot');
    expect(s.events.some(e => e.kind === 'stalled')).toBe(true);
    s.players[0].foodMods = [{ amount: 1, until: 0, source: 'test' }];
    resolveTurn(s, [none(0), none(1)]);
    expect(Object.values(s.units).filter(u => u.owner === 0).length).toBe(3);
  });
  it('a realm over its limit loses a random eater each turn until it fits', () => {
    const victims = new Set<number>();
    for (let r = 0; r < 12; r++) {
      const s = world();
      s.rng = 1000 + r * 31;
      const us = [1, 2, 3, 4].map(y => spawnUnit(s, 0, 'foot', at(4, y)));
      expect(foodSpare(s, 0)).toBe(-2);
      resolveTurn(s, [none(0), none(1)]);
      expect(us.filter(u => s.units[u.id]).length).toBe(3);
      victims.add(us.findIndex(u => !s.units[u.id]));
      resolveTurn(s, [none(0), none(1)]);
      resolveTurn(s, [none(0), none(1)]);
      expect(us.filter(u => s.units[u.id]).length).toBe(2);
      expect(Object.keys(s.cities).length).toBe(2); // capitals never starve
    }
    expect(victims.size).toBeGreaterThan(1); // not always the same one
  });
  it('a hungry realm can lose a city that eats more than it gives, never one that feeds it', () => {
    const s = world();
    s.settings.foodPerCity = 0;
    const capital = Object.values(s.cities).find(x => x.owner === 0)!;
    s.foodDeposits[at(1, 2)] = 30; // the capital gives 2
    const town = foundCity(s, 0, at(1, 6), false); // gives 0, eats 1
    const fed = foundCity(s, 0, at(5, 1), false);
    s.foodDeposits[at(5, 2)] = 30; // gives 2, eats 1
    const units = [1, 2, 3].map(y => spawnUnit(s, 0, 'foot', at(7, y)));
    // cap 4, used 3 cities + 3 units = 6
    for (let i = 0; i < 6 && foodSpare(s, 0) < 0; i++) resolveTurn(s, [none(0), none(1)]);
    expect(foodSpare(s, 0)).toBeGreaterThanOrEqual(0);
    expect(s.cities[capital.id]).toBeDefined();
    expect(s.cities[fed.id]).toBeDefined();
    const lost = (s.cities[town.id] ? 0 : 1) + units.filter(u => !s.units[u.id]).length;
    expect(lost).toBe(2);
  });
  it('granaries raise the limit', () => {
    const s = world([], [], [building('granary', { produces: { food: 2 } })]);
    Object.values(s.cities).find(x => x.owner === 0)!.buildings.push('granary');
    expect(foodCap(s, 0)).toBe(5);
  });
  it('the view lists where Food comes from and who eats it', () => {
    const s = world();
    spawnUnit(s, 0, 'foot', at(4, 1));
    const v = viewFor(s, 0);
    expect(v.food!.cap).toBe(3);
    expect(v.food!.used).toBe(2);
    expect(v.food!.eaters.map(e => e.amount).reduce((x, y) => x + y, 0)).toBe(2);
    expect(v.cities.find(c => c.mine)!.buildOptions!.find(o => o.id === 'unit:foot')).toMatchObject({ food: 1, affordable: true });
  });
});

describe('Food verbs', () => {
  it('harvest (passive) raises the limit while its host lives', () => {
    const s = world([unitDef('farmer', { effects: ['h'] })], [eff('h', 'passive', 'owner', { kind: 'harvest', amount: 2, turns: 0 })]);
    const u = spawnUnit(s, 0, 'farmer', at(4, 4));
    expect(foodCap(s, 0)).toBe(5);
    delete s.units[u.id];
    expect(foodCap(s, 0)).toBe(3);
  });
  it('harvest (triggered) lasts a few turns', () => {
    const s = world([unitDef('reaper', { effects: ['h'] })], [eff('h', 'combatWin', 'owner', { kind: 'harvest', amount: 2, turns: 2 })]);
    const u = spawnUnit(s, 0, 'reaper', at(4, 4));
    fire(s, 'combatWin', { player: 0, unit: u, depth: 0 });
    expect(foodCap(s, 0)).toBe(5);
    for (let i = 0; i < 3; i++) resolveTurn(s, [none(0), none(1)]);
    expect(foodCap(s, 0)).toBe(3);
  });
  it('spoil takes Food from the foe for a while', () => {
    const s = world([unitDef('raider', { effects: ['sp'] })], [eff('sp', 'combatWin', 'owner', { kind: 'spoil', amount: 2, turns: 2 })]);
    const u = spawnUnit(s, 0, 'raider', at(4, 4)), foe = spawnUnit(s, 1, 'foot', at(5, 4));
    fire(s, 'combatWin', { player: 0, unit: u, enemy: foe, depth: 0 });
    expect(foodCap(s, 1)).toBe(1);
    expect(foodCap(s, 0)).toBe(3);
    expect(s.events.some(e => e.kind === 'spoil')).toBe(true);
  });
  it('forage: eats nothing outside your own land', () => {
    const s = world([unitDef('scout', { effects: ['f'] })], [eff('f', 'passive', 'self', { kind: 'forage' })]);
    const u = spawnUnit(s, 0, 'scout', at(1, 2));
    expect(unitFood(s, u)).toBe(1);
    u.tile = at(5, 5);
    expect(unitFood(s, u)).toBe(0);
    u.tile = at(8, 7); // in the foe's land
    expect(unitFood(s, u)).toBe(0);
  });
  it('siege: an enemy city next to it gives less Food', () => {
    const s = world([unitDef('ram', { effects: ['sg'] })], [eff('sg', 'passive', 'self', { kind: 'siege', amount: 2 })]);
    const city = Object.values(s.cities).find(x => x.owner === 1)!;
    spawnUnit(s, 0, 'ram', at(7, 8));
    expect(cityFood(s, city).total).toBe(1);
    expect(foodCap(s, 1)).toBe(1);
    expect(viewFor(s, 1).food!.parts.some(p => p.amount < 0)).toBe(true);
  });
  it('conditions: hungry and well fed', () => {
    const s = world([unitDef('x', { effects: ['hu', 'wf'] })], [
      eff('hu', 'turnStart', 'self', { kind: 'shield' }, [{ kind: 'hungry' }]),
      eff('wf', 'turnStart', 'self', { kind: 'movement', amount: 1, temporary: true }, [{ kind: 'foodSpare', amount: 1 }]),
    ]);
    const u = spawnUnit(s, 0, 'x', at(4, 4));
    fire(s, 'turnStart', { player: 0, unit: u, depth: 0 });
    expect(u.tempMove).toBe(1); expect(u.shield).toBe(0); // 2 of 3 eaten: 1 to spare
    spawnUnit(s, 0, 'foot', at(4, 5));
    fire(s, 'turnStart', { player: 0, unit: u, depth: 0 });
    expect(u.shield).toBe(1); expect(u.tempMove).toBe(1);
  });
  it('the grammar describes and validates the Food verbs', () => {
    const n = { resource: () => 'Food', unit: () => 'Foot', knowledge: () => 'Lore' };
    const ok: [Trigger, Target, Action][] = [
      ['passive', 'self', { kind: 'forage' }], ['passive', 'self', { kind: 'siege', amount: 1 }], ['passive', 'owner', { kind: 'harvest', amount: 1, turns: 0 }],
      ['combatWin', 'owner', { kind: 'spoil', amount: 1, turns: 3 }],
    ];
    for (const [t, g, a] of ok) {
      expect(validateEffect(eff('x', t, g, a), 'unit', 'land')).toEqual([]);
      expect(describeEffect(eff('x', t, g, a), n)).toMatch(/Food/);
    }
    expect(validateEffect(eff('x', 'turnStart', 'owner', { kind: 'spoil', amount: 1, turns: 2 }), 'unit', 'land').length).toBeGreaterThan(0);
    expect(validateEffect(eff('x', 'combatWin', 'owner', { kind: 'harvest', amount: 1, turns: 0 }), 'unit', 'land').length).toBeGreaterThan(0);
    expect(validateEffect(eff('x', 'passive', 'self', { kind: 'siege', amount: 1 }), 'unit', 'water').length).toBeGreaterThan(0);
  });
  it('generated matches use the Food verbs', () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) for (const e of Object.values(generateContent(seed).effects)) { kinds.add(e.action.kind); for (const c of e.conditions) kinds.add(c.kind); }
    for (const k of ['harvest', 'spoil', 'forage', 'siege', 'hungry', 'foodSpare', 'produce', 'tribute', 'upkeep', 'resourceAtLeast']) expect(kinds.has(k), k).toBe(true);
  });
});

describe('the AI and Food', () => {
  it('AI realms rarely starve and grow their Food over a match', () => {
    let starved = 0, turns = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const s = createGame({ seed, players: [{ isAI: true }, { isAI: true }] });
      const cap0 = foodCap(s, 0);
      for (let t = 0; t < 60 && s.winner === null; t++) {
        resolveTurn(s, s.players.map(p => decideOrders(s, p.id)));
        starved += s.events.filter(e => e.kind === 'starve').length;
        turns++;
        for (const p of s.players) if (p.alive) expect(foodSpare(s, p.id)).toBeGreaterThanOrEqual(-3);
      }
      if (s.winner === null) expect(Math.max(foodCap(s, 0), foodCap(s, 1))).toBeGreaterThan(cap0);
    }
    expect(starved).toBeLessThan(turns / 4);
  });
});

describe('Food abundance', () => {
  it('scales how many Food deposits there are and how long they last', () => {
    const stats = (food: number) => {
      let n = 0, life = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const s = createGame({ seed, players: [{ isAI: true }, { isAI: true }], food });
        expect(s.settings.foodAbundance).toBe(food);
        for (const f of s.foodDeposits) if (f) { n++; life += f; }
      }
      return { n, avg: life / n };
    };
    const scarce = stats(0.5), std = stats(1), lavish = stats(2);
    expect(scarce.n).toBeLessThan(std.n);
    expect(lavish.n).toBeGreaterThan(std.n * 1.5);
    expect(scarce.avg).toBeLessThan(std.avg * 0.7);
    expect(lavish.avg).toBeGreaterThan(std.avg * 1.6);
  });
  it('standard abundance is the default', () => {
    expect(createGame({ seed: 4, players: [{ isAI: true }, { isAI: true }] }).foodDeposits).toEqual(createGame({ seed: 4, players: [{ isAI: true }, { isAI: true }], food: 1 }).foodDeposits);
  });
});
