// The Unload skill: the `unload` verb of the effect grammar. A ship with it sets the unit it carries down on a land
// tile next to it, picked on the map; any other tile is refused with the reason.
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/gen/game';
import { describeEffect, namerOf, validateEffect } from '../src/gen/effects';
import { canUnload, gridOf, moveNow, resolveTurn, spawnUnit, unitAt, unloadBlocker, unloadTargets, withUnloads } from '../src/core/engine';
import { decideOrders } from '../src/ai/ai';
import { viewFor } from '../src/core/view';
import { PRESETS, presetMechanics, presetStartBuilds, presetTree } from '../src/core/presets';
import type { GameState, Mechanics, Unit } from '../src/core/types';

const two = [{ isAI: false }, { isAI: true }];
const schools = PRESETS.find(p => p.id === 'schools')!;
const schoolsGame = (seed: number) => createGame({ seed, players: two, prebuilt: presetTree(schools), startBuilds: presetStartBuilds(schools), mechanics: { ...(presetMechanics(schools) as unknown as Partial<Mechanics>), settlerStart: false }, mapSize: 0.6 });
const free = (s: GameState, t: number) => !unitAt(s, t) && !Object.values(s.cities).some(c => c.tile === t);

/** A ship of player 0 on open water with at least two free land tiles beside it, and a Crusader aboard. */
function setUp(make: (seed: number) => GameState, cargoType: string) {
  for (let seed = 1; seed < 60; seed++) {
    const s = make(seed), grid = gridOf(s);
    const w = s.terrain.findIndex((t, i) => t === 'water' && free(s, i) && grid.neighbors(i).filter(l => s.terrain[l] !== 'water' && s.terrain[l] !== 'mountains' && free(s, l)).length >= 2
      && grid.neighbors(i).some(x => s.terrain[x] === 'water') && grid.neighbors(i).every(x => !unitAt(s, x) || unitAt(s, x)!.owner === 0));
    if (w < 0) continue;
    const lands = grid.neighbors(w).filter(l => s.terrain[l] !== 'water' && s.terrain[l] !== 'mountains' && free(s, l));
    const ship = spawnUnit(s, 0, 'sbShip', w);
    const rider: Unit = spawnUnit(s, 0, cargoType, w);
    rider.carriedBy = ship.id;
    return { s, ship, rider, lands, water: grid.neighbors(w).find(x => s.terrain[x] === 'water')! };
  }
  throw new Error('no coast');
}

describe('the Unload skill', () => {
  it('is a verb of the grammar: the Ship has it, with its text, and only a ship may carry it', () => {
    const s = schoolsGame(3);
    const e = s.content.units.sbShip.effects.map(id => s.content.effects[id]).find(x => x.action.kind === 'unload')!;
    expect(e).toBeDefined();
    expect(canUnload(s, 'sbShip')).toBe(true);
    expect(describeEffect(e, namerOf(s.content))).toBe('It can set a unit it carries down on land next to it (the Unload skill).');
    expect(validateEffect(e, 'unit', 'water')).toEqual([]);
    expect(validateEffect(e, 'unit', 'land')).toContain('only a ship sets its cargo down');
  });

  it('is never rolled into generated content, and absent when the Ship is not in the match', () => {
    for (const s of [createGame({ seed: 7, players: two }), createGame({ seed: 8, players: two, mechanics: { monstersWater: true } })])
      expect(Object.values(s.content.effects).some(e => e.action.kind === 'unload')).toBe(false);
  });

  it('sets the unit down on land next to the ship at once, and tells its realm', () => {
    const { s, ship, rider, lands } = setUp(schoolsGame, 'hdnCrusader');
    expect(unloadTargets(s, ship).sort()).toEqual(expect.arrayContaining(lands));
    const before = s.events.length;
    expect(moveNow(s, { player: 0, units: [{ unit: ship.id, unload: lands[0] }], cities: [] })).toBe(true);
    expect(rider.carriedBy).toBeUndefined();
    expect(rider.tile).toBe(lands[0]);
    expect(ship.tile).not.toBe(lands[0]);
    const told = s.events.slice(before).find(e => e.text.includes('set its Crusader down on the shore'));
    expect(told?.players).toEqual([0]);
    // nothing aboard now
    expect(unloadBlocker(s, ship, lands[1])).toBe('Nothing is aboard the Ship.');
  });

  it('says why a tile is refused', () => {
    const { s, ship, lands, water } = setUp(schoolsGame, 'hdnCrusader');
    expect(unloadBlocker(s, ship, water)).toBe('That is water: the Crusader can only be set down on land.');
    expect(unloadBlocker(s, ship, ship.tile)).toContain('already here, aboard the Ship');
    const far = s.terrain.findIndex((t, i) => t !== 'water' && !gridOf(s).isAdjacent(ship.tile, i) && i !== ship.tile);
    expect(unloadBlocker(s, ship, far)).toBe('Too far: the Crusader can only step off onto land next to the Ship.');
    spawnUnit(s, 0, 'hdnSkeleton', lands[0]);
    expect(unloadBlocker(s, ship, lands[0])).toBe('Your Skeleton already stands there.');
    spawnUnit(s, 1, 'hdnSkeleton', lands[1]);
    expect(unloadBlocker(s, ship, lands[1])).toBe('A foe\'s Skeleton stands there: a unit cannot attack straight off a ship.');
    expect(unloadTargets(s, ship)).not.toContain(lands[0]);
    // a refused Unload is dropped from the orders
    expect(withUnloads(s, 0, [{ unit: ship.id, unload: water }])).toEqual([{ unit: ship.id }]);
  });

  it('the view gives the ship its targets, and the reason for every other tile next to it', () => {
    const { s, ship, rider, water } = setUp(schoolsGame, 'hdnCrusader');
    const vu = viewFor(s, 0).units.find(u => u.id === ship.id)!;
    expect(vu.unload?.cargo).toBe(rider.id);
    expect(vu.unload?.targets.length).toBeGreaterThan(0);
    expect(vu.unload?.blocked[water]).toContain('That is water');
    expect(viewFor(s, 1).units.find(u => u.id === ship.id)?.unload).toBeUndefined();
  });

  it('works at turn end too (all move at once)', () => {
    const make = (seed: number) => createGame({ seed, players: two, mechanics: { startBuilds: true }, startBuilds: ['sbShip'], mapSize: 0.6 });
    const sample = make(1);
    const land = Object.values(sample.content.units).find(u => !u.monster && u.domain === 'land' && !u.canFound && !u.canWork)!.id;
    const { s, ship, rider, lands } = setUp(make, land);
    resolveTurn(s, [{ player: 0, units: [{ unit: ship.id, unload: lands[0] }], cities: [] }, decideOrders(s, 1)]);
    expect(state(s, rider.id)?.carriedBy).toBeUndefined();
    expect(state(s, rider.id)?.tile).toBe(lands[0]);
  });
});
const state = (s: GameState, id: number) => s.units[id];
