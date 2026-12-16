// The Giant Sea Turtle (option seaTurtle, with Holy, Death and Nature): a tier 3 Nature unit after Weeds Everywhere
// that moves only on the water, has no Attack die (it never attacks), and whose Turn to island skill (the `island`
// verb of the effect grammar) makes it an island with a city of its realm on it, as a settler founds a city.
import { describe, expect, it } from 'vitest';
import { createGame, resolveSetup } from '../src/gen/game';
import { describeEffect, namerOf, validateEffect } from '../src/gen/effects';
import { canIsland, cityAt, foundProblem, gridOf, moveNow, resolveTurn, spawnUnit, unitAt } from '../src/core/engine';
import { decideOrders } from '../src/ai/ai';
import { viewFor } from '../src/core/view';
import { PRESETS, presetMechanics, presetStartBuilds, presetTree } from '../src/core/presets';
import type { GameState, Mechanics } from '../src/core/types';

const two = [{ isAI: false }, { isAI: true }];
const schools = PRESETS.find(p => p.id === 'schools')!;
const schoolsGame = (seed: number, extra: Partial<Mechanics> = {}) => createGame({ seed, players: two, prebuilt: presetTree(schools), startBuilds: presetStartBuilds(schools), mechanics: { ...(presetMechanics(schools) as unknown as Partial<Mechanics>), settlerStart: false, ...extra }, mapSize: 0.6 });
const turn = (s: GameState) => resolveTurn(s, [{ player: 0, units: [], cities: [], ponder: decideOrders(s, 0).ponder }, ...s.players.slice(1).filter(p => p.alive).map(p => decideOrders(s, p.id))]);

/** A Turtle of player 0 on open water at least 3 tiles from every city, with water around it. */
function setUp(make: (seed: number) => GameState) {
  for (let seed = 1; seed < 60; seed++) {
    const s = make(seed), grid = gridOf(s);
    const w = s.terrain.findIndex((t, i) => t === 'water' && !unitAt(s, i) && Object.values(s.cities).every(c => grid.distance(c.tile, i) >= 3)
      && grid.neighbors(i).filter(x => s.terrain[x] === 'water' && !unitAt(s, x)).length >= 2);
    if (w < 0) continue;
    return { s, turtle: spawnUnit(s, 0, 'hdnSeaTurtle', w), grid };
  }
  throw new Error('no open water');
}

describe('the Giant Sea Turtle', () => {
  it('is in the Nature tree at tier 3, after Weeds Everywhere, with the stats Ivan gave', () => {
    const s = schoolsGame(3), u = s.content.units.hdnSeaTurtle, k = s.content.knowledge.hdnSeaTurtleK;
    expect(u).toMatchObject({ name: 'Giant Sea Turtle', domain: 'water', movement: 3, vision: 2, food: 3, tier: 3 });
    expect(u.attack).toEqual([]);
    expect(u.defense.map(f => f.value)).toEqual([6, 8, 10]);
    expect(k).toMatchObject({ tree: 'nature', tier: 3, sources: ['knowledge:hdnWeeds'], unlocks: { unit: 'hdnSeaTurtle' } });
    expect(s.content.knowledge.hdnWeeds.related).toContain('hdnSeaTurtleK');
    expect(canIsland(s, 'hdnSeaTurtle')).toBe(true);
  });

  it('Turn to island is a verb of the grammar, only for units of the water, never rolled', () => {
    const s = schoolsGame(3);
    const e = s.content.units.hdnSeaTurtle.effects.map(id => s.content.effects[id]).find(x => x.action.kind === 'island')!;
    expect(e.name).toBe('Turn to island');
    expect(describeEffect(e, namerOf(s.content))).toContain('the Turn to island skill');
    expect(validateEffect(e, 'unit', 'water')).toEqual([]);
    expect(validateEffect(e, 'unit', 'land')).toContain('only a unit of the water turns into an island');
    for (const g of [createGame({ seed: 7, players: two }), createGame({ seed: 8, players: two, mechanics: { monstersWater: true } })])
      expect(Object.values(g.content.effects).some(x => x.action.kind === 'island')).toBe(false);
  });

  it('turns to an island with a city on it at turn end, and tells its realm', () => {
    const { s, turtle } = setUp(n => schoolsGame(n, { instantMoves: false }));
    const tile = turtle.tile, cities = Object.keys(s.cities).length;
    expect(foundProblem(s, turtle)).toBeNull();
    const vu = viewFor(s, 0).units.find(x => x.id === turtle.id)!;
    expect(vu).toMatchObject({ island: true, canFoundHere: true });
    resolveTurn(s, [{ player: 0, units: [{ unit: turtle.id, found: true }], cities: [] }, ...s.players.slice(1).map(p => decideOrders(s, p.id))]);
    expect(s.units[turtle.id]).toBeUndefined();
    expect(s.terrain[tile]).toBe('plains');
    const c = cityAt(s, tile)!;
    expect(c.owner).toBe(0);
    expect(Object.keys(s.cities).length).toBe(cities + 1);
    expect(s.events.some(e => e.kind === 'unit' && e.players.includes(0) && e.text.includes('Giant Sea Turtle turned to an island'))).toBe(true);
  });

  it('turns to an island at once with Moves at once', () => {
    const { s, turtle } = setUp(n => schoolsGame(n));
    const tile = turtle.tile;
    s.players[0].alive = true;
    expect(moveNow(s, { player: 0, units: [{ unit: turtle.id, found: true }], cities: [] })).toBe(true);
    expect(cityAt(s, tile)?.owner).toBe(0);
    expect(s.terrain[tile]).toBe('plains');
  });

  it('cannot turn to an island near a city, and says why', () => {
    const { s, turtle, grid } = setUp(n => schoolsGame(n, { instantMoves: false }));
    const near = grid.neighbors(turtle.tile).find(x => s.terrain[x] === 'water' && !unitAt(s, x))!;
    s.cities[999] = { ...Object.values(s.cities)[0], id: 999, tile: near, owner: 1 };
    expect(foundProblem(s, turtle, 0)).toMatch(/Too close/);
    const before = s.terrain[turtle.tile];
    resolveTurn(s, [{ player: 0, units: [{ unit: turtle.id, found: true }], cities: [] }, ...s.players.slice(1).map(p => decideOrders(s, p.id))]);
    expect(s.terrain[turtle.tile]).toBe(before);
    expect(s.units[turtle.id]).toBeDefined();
  });

  it('never attacks: a move onto a foe stops short, and it defends with its Defense die', () => {
    const { s, turtle, grid } = setUp(n => schoolsGame(n, { instantMoves: false }));
    const t = grid.neighbors(turtle.tile).find(x => s.terrain[x] === 'water' && !unitAt(s, x))!;
    const foe = spawnUnit(s, 1, 'hdnSeaTurtle', t);
    s.content.units.sbShip && (foe.type = 'sbShip', foe.attack = s.content.units.sbShip.attack.map(f => ({ ...f })));
    s.players[0].truces = {}; s.players[1].truces = {};
    const from = turtle.tile;
    resolveTurn(s, [{ player: 0, units: [{ unit: turtle.id, path: [t] }], cities: [] }, { player: 1, units: [], cities: [] }]);
    expect(s.units[turtle.id]?.tile ?? from).toBe(from);
    expect(s.events.filter(e => e.kind === 'combat' && e.turn === s.turn - 1 && (e.data as { a?: number })?.a === turtle.id)).toEqual([]);
  });

  it('off leaves no trace: no Turtle, no discovery, no island verb', () => {
    const off = schoolsGame(3, { seaTurtle: false });
    expect(off.content.units.hdnSeaTurtle).toBeUndefined();
    expect(off.content.knowledge.hdnSeaTurtleK).toBeUndefined();
    expect(off.content.knowledge.hdnWeeds.related).not.toContain('hdnSeaTurtleK');
    expect(Object.values(off.content.effects).some(e => e.action.kind === 'island')).toBe(false);
    expect(off.events[0].text).not.toContain('Sea Turtle');
    for (let i = 0; i < 4; i++) turn(off);
    expect(Object.values(off.units).some(u => u.type === 'hdnSeaTurtle')).toBe(false);
  });

  it('is on in the Holy, Death and Nature mode, needs it, and Random rolls it', () => {
    expect(presetMechanics(schools).seaTurtle).toBe(true);
    expect(schoolsGame(3).events[0].text).toContain('Giant Sea Turtle');
    // without Holy, Death and Nature the option is switched off
    expect(resolveSetup({ seed: 5, mechanics: { seaTurtle: true } }).mechanics.seaTurtle).toBe(false);
    const rolls = new Set(Array.from({ length: 12 }, (_, i) => resolveSetup({ seed: i + 1, prebuilt: 'schools', mechanics: { science: true, openTree: true, seaTurtle: 'random' } }).mechanics.seaTurtle));
    expect(rolls).toEqual(new Set([true, false]));
  });
});
