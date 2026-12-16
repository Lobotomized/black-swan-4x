// Map type: Standard (the map as it was), Continents, Islands, Huge Landmass, Huge Landmass with lakes, or Random.
import { describe, expect, it } from 'vitest';
import { Grid, GRID_SHAPES } from '../src/core/grid';
import { resolveTurn } from '../src/core/engine';
import { decideOrders } from '../src/ai/ai';
import { createGame, resolveSetup } from '../src/gen/game';
import { generateMap, RANDOM_MAP_TYPES, type MapResult } from '../src/gen/map';
import { PRESETS, presetMechanics, presetStartBuilds, presetTree } from '../src/core/presets';
import type { Mechanics } from '../src/core/types';

const water = (m: MapResult) => m.terrain.filter(t => t === 'water').length / m.terrain.length;
/** Every tile of land reachable on foot from each start (all landmass ids the starts sit on). */
const masses = (m: MapResult) => new Set(m.starts.map(s => m.landmass[s]));

describe('map type', () => {
  it('Standard is the map as it was and leaves no trace', () => {
    for (let seed = 1; seed <= 10; seed++) expect(generateMap(seed, 3, undefined, 1, undefined, 'standard')).toEqual(generateMap(seed, 3));
    const a = createGame({ seed: 77, players: [{ isAI: true }, { isAI: true }] });
    const b = createGame({ seed: 77, players: [{ isAI: true }, { isAI: true }], mapType: 'standard' });
    expect(b.terrain).toEqual(a.terrain);
    expect(b.settings.mapType).toBeUndefined();
    expect(b.events[0].text).toEqual(a.events[0].text);
  });

  it('every type makes a map on every grid, for 2 to 6 players and every size', () => {
    for (const type of RANDOM_MAP_TYPES) for (const shape of GRID_SHAPES) for (const players of [2, 3, 5, 6]) for (const size of [0.6, 1, 2]) {
      const m = generateMap(players * 13 + Math.round(size * 10), players, shape, size, undefined, type);
      expect(m.starts).toHaveLength(players);
      expect(new Set(m.starts).size).toBe(players);
      for (const s of m.starts) { expect(m.terrain[s]).not.toBe('water'); expect(m.terrain[s]).not.toBe('mountains'); }
    }
  });

  it('Huge Landmass: one land holding every realm, little sea and no lakes', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const m = generateMap(seed, 4, 'hex', 1, undefined, 'landmass');
      expect(masses(m)).toEqual(new Set([0]));
      expect(water(m)).toBeLessThan(0.15);
      // every water tile reaches the map's edge through water: no lakes
      const g = new Grid(m.spec), b = g.bounds();
      const rim = m.terrain.map((t, i) => { const c = g.center(i); return t === 'water' && Math.min(c.x, c.y, b.w - c.x, b.h - c.y) < 1.2; });
      const seen = new Set(rim.flatMap((r, i) => (r ? [i] : []))); const q = [...seen];
      for (let k = 0; k < q.length; k++) for (const n of g.neighbors(q[k])) if (m.terrain[n] === 'water' && !seen.has(n)) { seen.add(n); q.push(n); }
      expect(seen.size).toBe(m.terrain.filter(t => t === 'water').length);
    }
  });

  it('Huge Landmass with lakes: one land holding every realm, with lakes in it', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const m = generateMap(seed, 4, 'square', 1, undefined, 'lakes');
      expect(masses(m)).toEqual(new Set([0]));
      const g = new Grid(m.spec), b = g.bounds();
      const inland = m.terrain.filter((t, i) => { const c = g.center(i); return t === 'water' && Math.min(c.x, c.y, b.w - c.x, b.h - c.y) > 3; }).length;
      expect(inland).toBeGreaterThan(m.terrain.length * 0.05);
    }
  });

  it('Continents: two lands (three with five or more realms), realms on each, no land between them', () => {
    for (let seed = 1; seed <= 12; seed++) for (const players of [2, 4, 5]) {
      const m = generateMap(seed, players, 'hex', 1, undefined, 'continents');
      expect(masses(m).size).toBe(players >= 5 ? 3 : 2);
      expect(water(m)).toBeGreaterThan(0.3);
    }
  });

  it('Islands: every realm on an island of its own, with spare islands', () => {
    for (let seed = 1; seed <= 12; seed++) for (const players of [2, 4, 6]) {
      const m = generateMap(seed, players, 'hex', 1, undefined, 'islands');
      expect(masses(m).size).toBe(players);
      expect(Math.max(...m.landmass) + 1).toBeGreaterThan(players);
    }
  });

  it('Random picks one of the four kinds of world, from its own seed, and rolls nothing else differently', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 60; seed++) {
      const r = resolveSetup({ seed, mapType: 'random', mapSize: 'random', food: 'random' });
      expect(RANDOM_MAP_TYPES).toContain(r.mapType);
      seen.add(r.mapType);
      const plain = resolveSetup({ seed, mapSize: 'random', food: 'random' });
      expect([r.mapSize, r.food]).toEqual([plain.mapSize, plain.food]);
      expect(plain.mapType).toBe('standard');
    }
    expect(seen.size).toBe(4);
  });

  it('a Holy, Death and Nature match plays on each type, and the Chronicle names it', () => {
    const p = PRESETS.find(x => x.id === 'schools')!;
    for (const mapType of RANDOM_MAP_TYPES) {
      const s = createGame({ seed: 31, players: [{ isAI: true }, { isAI: true }, { isAI: true }], prebuilt: presetTree(p), startBuilds: presetStartBuilds(p), mechanics: presetMechanics(p) as Partial<Record<keyof Mechanics, boolean>>, mapType });
      expect(s.settings.mapType).toBe(mapType);
      expect(s.events[0].text).toMatch(mapType === 'continents' ? /continents/ : mapType === 'islands' ? /islands/ : mapType === 'lakes' ? /with lakes/ : /a huge landmass/);
      for (let t = 0; t < 25 && s.winner === null; t++) resolveTurn(s, s.players.filter(pl => pl.alive).map(pl => decideOrders(s, pl.id)));
      expect(Object.keys(s.cities).length).toBeGreaterThanOrEqual(3);
    }
  });
});
