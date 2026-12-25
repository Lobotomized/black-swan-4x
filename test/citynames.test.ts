// Name your cities (optional): a player names each city they found; bots and the option off keep rolled names.
import { describe, expect, it } from 'vitest';
import { cityAt, cleanCityName, moveNow, playTurn, resolveTurn, spawnUnit } from '../src/core/engine';
import { decideOrders } from '../src/ai/ai';
import type { Mechanics, Orders } from '../src/core/types';
import { DEFAULT_MECHANICS } from '../src/core/types';
import { createGame, resolveSetup } from '../src/gen/game';
import { PRESETS } from '../src/core/presets';
import { viewFor } from '../src/core/view';

const at = (x: number, y: number) => y * 10 + x;

/** a small match of two humans, units and cities cleared, on open plains */
function match(mech: Partial<Mechanics> = {}) {
  const s = createGame({ seed: 11, players: [{ isAI: false }, { isAI: false }], mapSize: 0.6, mechanics: { fog: false, ...mech } });
  s.units = {}; s.cities = {};
  s.terrain = s.terrain.map(() => 'plains');
  s.grid = { ...s.grid, shape: 'square', width: 10, height: 10 };
  s.terrain = s.terrain.slice(0, 100);
  s.deposits = s.deposits.slice(0, 100);
  s.foodDeposits = s.foodDeposits?.slice(0, 100);
  for (const p of s.players) { p.explored = new Array(100).fill(true); p.foodMods = [{ amount: 99, until: 0, source: 'test' }]; }
  return s;
}
/** found a city at (4,4) with this order's name, ending the turn; the city founded */
function foundWith(mech: Partial<Mechanics>, name?: string) {
  const s = match(mech);
  const st = spawnUnit(s, 0, s.content.settler, at(4, 4));
  const orders: Orders[] = [{ player: 0, units: [{ unit: st.id, found: true, ...(name !== undefined ? { name } : {}) }], cities: [] }, { player: 1, units: [], cities: [] }];
  resolveTurn(s, orders);
  return { s, city: cityAt(s, at(4, 4))! };
}

describe('name your cities', () => {
  it('is off by default, and can be on, off or random', () => {
    expect(DEFAULT_MECHANICS.cityNames).toBe(false);
    expect(resolveSetup({ seed: 3 }).mechanics.cityNames).toBe(false);
    expect(resolveSetup({ seed: 3, mechanics: { cityNames: true } }).mechanics.cityNames).toBe(true);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) seen.add(String(resolveSetup({ seed, mechanics: { cityNames: 'random' } }).mechanics.cityNames));
    expect(seen).toEqual(new Set(['true', 'false']));
  });
  it('on: the city takes the name the player typed', () => {
    const { city, s } = foundWith({ cityNames: true }, 'New Hope');
    expect(city.name).toBe('New Hope');
    expect(s.events.some(e => e.text.includes('founded New Hope.'))).toBe(true);
    expect(viewFor(s, 1).cities.find(c => c.id === city.id)?.name).toBe('New Hope');
  });
  it('off: a typed name is ignored and the rolled name stands, the same as with no name at all', () => {
    const rolled = foundWith({}).city.name;
    expect(foundWith({}, 'New Hope').city.name).toBe(rolled);
    // and with it on, a city without a typed name gets that very same rolled name: the dice are not moved
    expect(foundWith({ cityNames: true }).city.name).toBe(rolled);
    expect(foundWith({ cityNames: true }, '   ').city.name).toBe(rolled);
  });
  it('a typed name is cleaned: spaces squeezed, control characters dropped, 24 characters at most', () => {
    expect(cleanCityName('  Port   Royal \n')).toBe('Port Royal');
    expect(cleanCityName('Ab\u0000c\u0007d')).toBe('Abcd');
    expect(cleanCityName('x'.repeat(40))).toHaveLength(24);
    expect(cleanCityName('')).toBeUndefined();
    expect(cleanCityName(42)).toBeUndefined();
    expect(foundWith({ cityNames: true }, '  Port   Royal  ').city.name).toBe('Port Royal');
  });
  it('with moves at once, the settler founds its named city at once', () => {
    const s = match({ cityNames: true, sequential: true, instantMoves: true });
    const st = spawnUnit(s, 0, s.content.settler, at(2, 2));
    expect(moveNow(s, { player: 0, units: [{ unit: st.id, found: true, name: 'Eastwatch' }], cities: [] })).toBe(true);
    expect(cityAt(s, at(2, 2))?.name).toBe('Eastwatch');
  });
  it('with Start with a settler, the capital takes the typed name', () => {
    const s = createGame({ seed: 5, players: [{ isAI: false }, { isAI: true }], mapSize: 0.6, mechanics: { cityNames: true, settlerStart: true } });
    const st = Object.values(s.units).find(u => u.owner === 0 && u.type === s.content.settler)!;
    playTurn(s, [{ player: 0, units: [{ unit: st.id, found: true, name: 'First Light' }], cities: [] }], decideOrders);
    const cap = Object.values(s.cities).find(c => c.owner === 0);
    expect(cap?.name).toBe('First Light');
    expect(cap?.capital).toBe(true);
  });
  it('bots keep rolled names: an AI match plays and names its cities the same with the option on or off', () => {
    const play = (cityNames: boolean) => {
      const s = createGame({ seed: 21, players: [{ isAI: true }, { isAI: true }, { isAI: true }], mapSize: 0.6, mechanics: { cityNames } });
      for (let i = 0; i < 40 && s.winner === null; i++) playTurn(s, [], decideOrders);
      return Object.values(s.cities).map(c => `${c.id}:${c.owner}:${c.tile}:${c.name}`).sort().join('|');
    };
    expect(play(true)).toBe(play(false));
  });
  it('the first Chronicle entry says so only when it is on', () => {
    expect(createGame({ seed: 4, players: [{ isAI: false }, { isAI: true }], mechanics: { cityNames: true } }).events[0].text).toContain('players name the cities they found');
    expect(createGame({ seed: 4, players: [{ isAI: false }, { isAI: true }] }).events[0].text).not.toContain('name the cities');
  });
  it('the Holy, Death and Nature mode turns it on; the other modes leave it off', () => {
    for (const p of PRESETS) expect(!!p.mechanics.cityNames, p.id).toBe(['schools', 'schoolspells', 'schooldynasty'].includes(p.id));
  });
});
