import { describe, expect, it } from 'vitest';
import { DISTRICT_ART_KINDS } from '../src/client/districtArt';
import { DISTRICT_MARK } from '../src/client/cards';
import { mapLookOn } from '../src/client/mapLooks';
import { makeWake, WAKE_MS, wakeEnd, wakeFoam } from '../src/client/wakes';
import { MAX_HERDS, MAX_WHALES, wildSites } from '../src/client/wildlife';
import { Grid, GRID_SHAPES } from '../src/core/grid';
import { PRESETS } from '../src/core/presets';
import { viewFor } from '../src/core/view';
import { createGame } from '../src/gen/game';

describe('Ship wakes, inked districts and wildlife', () => {
  const ids = ['shipWakes', 'inkedDistricts', 'wildlife'] as const;

  it('each is Off by default, rolls on its own with Random, and the Holy, Death and Nature mode turns it on', () => {
    for (const id of ids) {
      expect(mapLookOn(id, 3, 'off')).toBe(false);
      expect(mapLookOn(id, 3, 'on')).toBe(true);
      expect(PRESETS.find(p => p.id === 'schools')!.looks?.[id]).toBe('on');
    }
    const rolls = ids.map(id => Array.from({ length: 40 }, (_, s) => mapLookOn(id, s, 'random')).join());
    expect(new Set(rolls).size).toBe(ids.length);
  });

  it('a wake lays foam only where the ship has already sailed, and is gone a while after it stops', () => {
    const w = makeWake([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }], [5, 6, 7], 1000, 300);
    expect(wakeFoam(w, 1000)).toEqual([]);
    const mid = wakeFoam(w, 1300);
    expect(mid.length).toBeGreaterThan(0);
    for (const f of mid) { expect(f.at.x).toBeLessThanOrEqual(1.0001); expect(f.age).toBeGreaterThanOrEqual(0); expect(f.age).toBeLessThan(1); expect([5, 6]).toContain(f.tile); }
    expect(wakeFoam(w, 1600).length).toBeGreaterThan(mid.length);
    expect(wakeEnd(w)).toBe(1000 + 600 + WAKE_MS);
    expect(wakeFoam(w, wakeEnd(w) + 1)).toEqual([]);
  });

  it('every district kind has a drawing', () => {
    for (const k of Object.keys(DISTRICT_MARK)) expect(DISTRICT_ART_KINDS as readonly string[]).toContain(k);
  });

  it('animals stand only in sight, on forests, meadows or open sea, never where a city or unit stands, the same each time', () => {
    let herds = 0, whales = 0;
    for (const shape of GRID_SHAPES) {
      for (const fog of [false, true]) {
        const s = createGame({ seed: 11, shape, players: [{ isAI: false }, { isAI: true }], mechanics: { fog } });
        const v = viewFor(s, 0), g = new Grid(v.grid);
        const sites = wildSites(g, v);
        expect(sites.herds.length).toBeLessThanOrEqual(MAX_HERDS);
        expect(sites.whales.length).toBeLessThanOrEqual(MAX_WHALES);
        const busy = new Set([...v.cities.map(c => c.tile), ...v.units.map(u => u.tile)]);
        for (const h of sites.herds) {
          expect(v.visible[h.tile]).toBe(true);
          expect(['forest', 'plains']).toContain(v.terrain[h.tile]);
          expect(busy.has(h.tile)).toBe(false);
          expect(h.deer.length).toBeGreaterThan(0);
        }
        for (const w of sites.whales) {
          expect(v.visible[w.tile]).toBe(true);
          expect(v.terrain[w.tile]).toBe('water');
          expect(g.neighbors(w.tile).every(n => v.terrain[n] === 'water')).toBe(true);
        }
        expect(wildSites(g, v)).toEqual(sites);
        herds += sites.herds.length; whales += sites.whales.length;
      }
    }
    expect(herds).toBeGreaterThan(0);
    expect(whales).toBeGreaterThan(0);
  });
});
