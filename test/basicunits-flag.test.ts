// Units with `basic: true`: any city builds them from turn 1, with no skill or discovery. In Holy, Death and Nature
// the Ship (SCHOOL_UNITS) is one: a 1-6 die, carries one land unit, the Unload skill, coastal cities only.
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/gen/game';
import { SCHOOL_SKILLS, SCHOOL_UNITS } from '../src/gen/schooltrees';
import { buildBlocker, canBuildUnit, carryCapacity, citiesOf, gridOf, isCoastal, moveNow, playTurn, spawnUnit, unitAt } from '../src/core/engine';
import { decideOrders } from '../src/ai/ai';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import type { Mechanics } from '../src/core/types';

const two = [{ isAI: false }, { isAI: true }];
const schools = PRESETS.find(p => p.id === 'schools')!;
const schoolsGame = (seed: number) => createGame({ seed, players: two, prebuilt: presetTree(schools), mechanics: { ...(presetMechanics(schools) as unknown as Partial<Mechanics>), settlerStart: false }, mapSize: 0.6 });

describe('basic units (buildable from the start)', () => {
  it('no skill unlocks a basic unit', () => {
    for (const u of SCHOOL_UNITS.filter(x => x.basic)) expect(SCHOOL_SKILLS.some(k => k.unit === u.id || k.repeatableUnit === u.id)).toBe(false);
  });

  it('the Ship is in Holy, Death and Nature, buildable on turn 1 in coastal cities only', () => {
    const s = schoolsGame(11), ship = s.content.units.sbShip;
    expect(ship.basic).toBe(true);
    expect(ship.domain).toBe('water');
    expect(ship.attack.map(f => f.value)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(ship.defense.map(f => f.value)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(carryCapacity(s, ship)).toBe(1);
    expect(Object.values(s.content.knowledge).some(k => k.unlocks.unit === 'sbShip')).toBe(false);
    for (const p of s.players) { expect(p.known).toEqual([]); expect(canBuildUnit(s, p, 'sbShip')).toBe(true); expect(p.seenUnitTypes).toContain('sbShip'); }
    for (const c of citiesOf(s, 0)) expect(buildBlocker(s, s.players[0], c, 'unit:sbShip')).toBe(isCoastal(s, c) ? null : 'needs a coastal city');
    expect(s.events.find(e => e.kind === 'world')!.text).toContain('any city can build Ship from the start');
  });

  it('other modes have no basic units, and their units still need a discovery', () => {
    const s = createGame({ seed: 4, players: two });
    expect(Object.values(s.content.units).some(u => u.basic)).toBe(false);
    expect(s.content.units.sbShip).toBeUndefined();
  });

  it('a flyer that sinks the Ship takes its cargo down with it', () => {
    let checked = 0;
    for (let seed = 1; seed < 40 && checked < 3; seed++) {
      const s = schoolsGame(seed), grid = gridOf(s);
      const spot = s.terrain.flatMap((t, w) => t !== 'water' || unitAt(s, w) || Object.values(s.cities).some(c => c.tile === w) ? [] : grid.neighbors(w).filter(l => s.terrain[l] !== 'water' && s.terrain[l] !== 'mountains' && !unitAt(s, l) && !Object.values(s.cities).some(c => c.tile === l)).map(l => ({ w, l })))[0];
      if (!spot) continue;
      const ship = spawnUnit(s, 1, 'sbShip', spot.w), rider = spawnUnit(s, 1, 'hdnCrusader', spot.w);
      rider.carriedBy = ship.id; ship.defense = [{ value: 1 }];
      const angel = spawnUnit(s, 0, 'hdnAngel', spot.l); angel.attack = [{ value: 50 }];
      expect(moveNow(s, { player: 0, units: [{ unit: angel.id, path: [spot.w] }], cities: [] })).toBe(true);
      expect(s.units[ship.id]).toBeUndefined();
      expect(s.units[rider.id]).toBeUndefined();
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('an AI match with the Ship plays on', () => {
    const s = createGame({ seed: 21, players: [{ isAI: true }, { isAI: true }], prebuilt: presetTree(schools), mechanics: presetMechanics(schools) as unknown as Partial<Mechanics> });
    for (let i = 0; i < 40 && s.winner === null; i++) playTurn(s, [], decideOrders);
    expect(s.turn).toBeGreaterThan(1);
  });
});
