// Telling a realm its city was taken: the same with every taken-cities option and turn order.
import { beforeEach, describe, expect, it } from 'vitest';
import { citiesOf, gridOf, resolveTurn, spawnUnit, unitAt } from '../src/core/engine';
import { event } from '../src/core/base/helpers';
import { captureCity } from '../src/core/base/combat';
import { viewFor } from '../src/core/view';
import { createGame } from '../src/gen/game';
import { citiesLost, forgetHeldCities } from '../src/client/cityLoss';
import type { GameState } from '../src/core/types';

/** Player 1 holds a second city (or just its capital); player 0 walks a giant into it. */
function setup(mech: Record<string, boolean>, capital = false) {
  const s = createGame({ seed: 1700, players: [{ isAI: true }, { isAI: true }], mechanics: { fog: false, ...mech } });
  const target = capital ? citiesOf(s, 1)[0] : (() => {
    const cap = citiesOf(s, 1)[0];
    const t = gridOf(s).within(cap.tile, 4).find(x => gridOf(s).distance(x, cap.tile) >= 3 && s.terrain[x] !== 'water' && !unitAt(s, x))!;
    const c = { ...cap, id: s.nextId++, tile: t, capital: false, name: 'Testgrad', buildings: [], founded: s.turn };
    s.cities[c.id] = c;
    return c;
  })();
  for (const c of Object.values(s.cities)) c.defense = [{ value: 1 }];
  return { s, target };
}
function assault(s: GameState, tile: number) {
  const from = gridOf(s).neighbors(tile).find(x => s.terrain[x] !== 'water' && !unitAt(s, x))!;
  const type = Object.values(s.content.units).find(u => u.domain === 'land' && !u.canFound && !u.monster)!.id;
  const u = spawnUnit(s, 0, type, from);
  u.attack = [{ value: 12 }];
  for (const v of Object.values(s.units)) if (v.owner === 1 && v.tile === tile) delete s.units[v.id];
  s.events = [];
  resolveTurn(s, [{ player: 0, units: [{ unit: u.id, path: [tile] }], cities: [] }, { player: 1, units: [], cities: [] }] as never);
}

describe('a taken city is always told', () => {
  beforeEach(() => forgetHeldCities());
  it('captured (the standard game)', () => {
    const { s, target } = setup({});
    expect(citiesLost(viewFor(s, 1))).toEqual([]);
    assault(s, target.tile);
    expect(s.cities[target.id]?.owner).toBe(0);
    const lost = citiesLost(viewFor(s, 1));
    expect(lost).toEqual([`Testgrad was taken by ${s.players[0].name}.`]);
  });
  it('razed (Destroy taken cities)', () => {
    const { s, target } = setup({ razeCities: true });
    citiesLost(viewFor(s, 1));
    assault(s, target.tile);
    expect(s.cities[target.id]).toBeUndefined();
    expect(citiesLost(viewFor(s, 1))).toEqual(['Testgrad was razed.']);
  });
  it('a razed capital ends the realm: every city is told', () => {
    const { s, target } = setup({ razeCities: true, winConquest: true }, true);
    const extra = { ...target, id: s.nextId++, tile: gridOf(s).within(target.tile, 5).find(x => gridOf(s).distance(x, target.tile) >= 4 && s.terrain[x] !== 'water' && !unitAt(s, x))!, capital: false, name: 'Farholm', buildings: [] };
    s.cities[extra.id] = extra;
    citiesLost(viewFor(s, 1));
    assault(s, target.tile);
    expect(s.players[1].alive).toBe(false);
    const lost = citiesLost(viewFor(s, 1));
    expect(lost).toContain(`${target.name} was razed.`);
    expect(lost).toContain(`Farholm was razed by ${s.players[0].name}.`);
  });
  it('a fallen capital (Conquest, cities change hands)', () => {
    const { s, target } = setup({ winConquest: true }, true);
    citiesLost(viewFor(s, 1));
    assault(s, target.tile);
    expect(s.players[1].alive).toBe(false);
    expect(citiesLost(viewFor(s, 1))).toEqual([`Your capital ${target.name} fell.`]);
  });
  it('turn by turn (sequential) and with moves at once', () => {
    for (const mech of [{ sequential: true }, { sequential: true, instantMoves: true }, { realtime: true }] as Record<string, boolean>[]) {
      forgetHeldCities();
      const { s, target } = setup(mech);
      citiesLost(viewFor(s, 1));
      // the city changes hands however the turn was played
      captureCity(s, s.cities[target.id], 0);
      event(s, 'siege', 'Testgrad was captured.', [0, 1], target.tile, { city: target.id, win: true });
      expect(citiesLost(viewFor(s, 1))).toEqual([`Testgrad was taken by ${s.players[0].name}.`]);
    }
  });
  it('loyalty: a city that declares for another realm', () => {
    const { s, target } = setup({});
    citiesLost(viewFor(s, 1));
    captureCity(s, s.cities[target.id], 0);
    event(s, 'siege', `Testgrad lost all loyalty to ${s.players[1].name} and declared for ${s.players[0].name}.`, [1, 0], target.tile, { city: target.id });
    expect(citiesLost(viewFor(s, 1))).toEqual([`Testgrad lost all loyalty and declared for ${s.players[0].name}.`]);
  });
  it('not for a city that starved, nor for the taker, nor on a first look', () => {
    const { s, target } = setup({});
    citiesLost(viewFor(s, 0));
    expect(citiesLost(viewFor(s, 1), false)).toEqual([]);
    delete s.cities[target.id];
    event(s, 'starve', 'Testgrad starved and was abandoned.', [], target.tile, { city: target.id });
    expect(citiesLost(viewFor(s, 1))).toEqual([]);
    expect(citiesLost(viewFor(s, 0))).toEqual([]);
  });
  it('hot seat: each seat remembers its own cities', () => {
    const { s, target } = setup({});
    citiesLost(viewFor(s, 1));
    citiesLost(viewFor(s, 0));
    captureCity(s, s.cities[target.id], 0);
    expect(citiesLost(viewFor(s, 0))).toEqual([]);
    expect(citiesLost(viewFor(s, 1))).toEqual([`Testgrad was taken by ${s.players[0].name}.`]);
  });
});
