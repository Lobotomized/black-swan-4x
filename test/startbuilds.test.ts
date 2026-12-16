// Units you can build from the start (option startBuilds): hand-made units ticked on the start menu join the match,
// and any city can build them from turn 1 without a discovery. Off (the default) leaves no trace.
import { describe, expect, it } from 'vitest';
import { createGame, randomStartBuilds, resolveSetup } from '../src/gen/game';
import { START_BUILD_IDS, START_BUILD_UNITS, cleanStartBuilds } from '../src/gen/startBuilds';
import { buildBlocker, canBuildUnit, carryCapacity, citiesOf, gridOf, isCoastal, moveNow, playTurn, spawnUnit, unitAt } from '../src/core/engine';
import { PRESETS, presetMechanics, presetStartBuilds, presetTree } from '../src/core/presets';
import { decideOrders } from '../src/ai/ai';
import type { GameState, Mechanics } from '../src/core/types';

const two = [{ isAI: false }, { isAI: true }];
const schools = PRESETS.find(p => p.id === 'schools')!;
const starter = PRESETS.find(p => p.id === 'starter')!;
const schoolsGame = (seed: number, extra: Partial<Mechanics> = {}, list: string[] | 'random' | undefined = presetStartBuilds(schools)) =>
  createGame({ seed, players: two, prebuilt: presetTree(schools), startBuilds: list, mechanics: { ...(presetMechanics(schools) as unknown as Partial<Mechanics>), settlerStart: false, ...extra }, mapSize: 0.6 });
const worldText = (s: GameState) => s.events.find(e => e.kind === 'world')!.text;

describe('Units you can build from the start', () => {
  it('is off by default, and off leaves no trace even with units ticked', () => {
    for (const s of [createGame({ seed: 4, players: two }), createGame({ seed: 4, players: two, startBuilds: ['sbShip'] }), schoolsGame(4, { startBuilds: false })]) {
      expect(s.settings.mechanics?.startBuilds).toBe(false);
      expect(s.settings.startBuilds).toBeUndefined();
      for (const id of START_BUILD_IDS) expect(s.content.units[id]).toBeUndefined();
      expect(worldText(s)).not.toContain('from the start, without a discovery');
    }
  });

  it('leaves the standard game and the Starter mode exactly as they were', () => {
    const a = createGame({ seed: 9, players: two }), b = createGame({ seed: 9, players: two, startBuilds: [] });
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(presetMechanics(starter).startBuilds).toBe(false);
  });

  it('on with nothing ticked adds nothing', () => {
    const s = createGame({ seed: 5, players: two, mechanics: { startBuilds: true }, startBuilds: [] });
    for (const id of START_BUILD_IDS) expect(s.content.units[id]).toBeUndefined();
  });

  it('the Holy, Death and Nature mode ticks the Ship', () => {
    expect(presetMechanics(schools).startBuilds).toBe(true);
    expect(presetStartBuilds(schools)).toEqual(['sbShip']);
  });

  it('works in every kind of match: the ticked units join and any city can build them on turn 1', () => {
    const games = [
      schoolsGame(11),
      createGame({ seed: 11, players: two, mechanics: { startBuilds: true }, startBuilds: ['sbShip'] }),
      createGame({ seed: 11, players: two, prebuilt: presetTree(starter), mechanics: { ...(presetMechanics(starter) as unknown as Partial<Mechanics>), startBuilds: true }, startBuilds: ['sbShip'] }),
    ];
    for (const s of games) {
      const ship = s.content.units.sbShip;
      expect(ship).toBeDefined();
      expect(ship.domain).toBe('water');
      expect(ship.attack.map(f => f.value)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(ship.defense.map(f => f.value)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(carryCapacity(s, ship)).toBe(1);
      expect(Object.values(s.content.knowledge).some(k => k.unlocks.unit === 'sbShip')).toBe(false);
      expect(s.settings.startBuilds).toEqual(['sbShip']);
      for (const p of s.players) {
        expect(canBuildUnit(s, p, 'sbShip')).toBe(true);
        expect(p.seenUnitTypes).toContain('sbShip');
      }
      expect(worldText(s)).toContain('any city can build Ship from the start');
      // only coastal cities build a ship
      for (const c of citiesOf(s, 0)) expect(buildBlocker(s, s.players[0], c, 'unit:sbShip')).toBe(isCoastal(s, c) ? null : 'needs a coastal city');
    }
  });

  it('a flyer that sinks the ship takes its cargo down with it', () => {
    let checked = 0;
    for (let seed = 1; seed < 40 && checked < 3; seed++) {
      const s = schoolsGame(seed);
      const grid = gridOf(s);
      // a water tile beside a free land tile, away from the cities
      const spot = s.terrain.flatMap((t, w) => t !== 'water' || unitAt(s, w) || Object.values(s.cities).some(c => c.tile === w) ? [] : grid.neighbors(w).filter(l => s.terrain[l] !== 'water' && s.terrain[l] !== 'mountains' && !unitAt(s, l) && !Object.values(s.cities).some(c => c.tile === l)).map(l => ({ w, l })))[0];
      if (!spot) continue;
      const ship = spawnUnit(s, 1, 'sbShip', spot.w);
      const rider = spawnUnit(s, 1, 'hdnCrusader', spot.w);
      rider.carriedBy = ship.id;
      ship.defense = [{ value: 1 }];
      const angel = spawnUnit(s, 0, 'hdnAngel', spot.l);
      angel.attack = [{ value: 50 }];
      expect(moveNow(s, { player: 0, units: [{ unit: angel.id, path: [spot.w] }], cities: [] })).toBe(true);
      expect(s.units[ship.id]).toBeUndefined();
      expect(s.units[rider.id]).toBeUndefined();
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('Random picks one or more units, the same for a seed', () => {
    for (let seed = 1; seed < 20; seed++) {
      const r = randomStartBuilds(seed);
      expect(r.length).toBeGreaterThan(0);
      expect(r.every(id => START_BUILD_IDS.includes(id))).toBe(true);
      expect(randomStartBuilds(seed)).toEqual(r);
      expect(resolveSetup({ seed, mechanics: { startBuilds: true }, startBuilds: 'random' }).startBuilds).toEqual(r);
    }
  });

  it('a list from the wire keeps only known units, once each', () => {
    expect(cleanStartBuilds(['nope', 'sbShip', 'sbShip'])).toEqual(['sbShip']);
    expect(cleanStartBuilds('sbShip')).toBeUndefined();
    expect(START_BUILD_UNITS.every(u => u.food >= 1 && u.cost > 0)).toBe(true);
  });

  it('a match with the Ship plays on with the AI', () => {
    const s = createGame({ seed: 21, players: [{ isAI: true }, { isAI: true }], prebuilt: presetTree(schools), startBuilds: ['sbShip'], mechanics: presetMechanics(schools) as unknown as Partial<Mechanics> });
    for (let i = 0; i < 40 && s.winner === null; i++) playTurn(s, [], decideOrders);
    expect(s.turn).toBeGreaterThan(1);
  });
});
