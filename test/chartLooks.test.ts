// Inked rivers, watercolour fog and the aging map: looks only, worked out from the seed and the grid.
import { describe, expect, it } from 'vitest';
import { ageStage, agingMarks, bridgeTiles, newWashes, riverShown, riversFor } from '../src/client/chartLooks';
import { SURFACE_IDS, SURFACE_LOOKS, surfaceLook } from '../src/client/surface';
import { Grid, type Point } from '../src/core/grid';
import { PRESETS } from '../src/core/presets';
import { viewFor } from '../src/core/view';
import { createGame } from '../src/gen/game';

function edges(g: Grid) {
  const near = (p: Point, q: Point) => Math.abs(p.x - q.x) < 1e-3 && Math.abs(p.y - q.y) < 1e-3;
  return (i: number, k: number) => {
    const poly = g.polygon(i), a = poly[k], b = poly[(k + 1) % poly.length];
    return g.neighbors(i).find(n => { const pp = g.polygon(n); return pp.some(p => near(p, a)) && pp.some(p => near(p, b)); });
  };
}

const sides = (g: Grid) => (i: number) => g.polygon(i).length;

describe('Inked rivers, watercolour fog and the aging map', () => {
  it('are map surface looks, Off by default, and the Holy, Death and Nature mode turns them on', () => {
    for (const id of ['rivers', 'fogWash', 'aging'] as const) {
      expect(SURFACE_IDS).toContain(id);
      expect(SURFACE_LOOKS[id].title).toBeTruthy();
      expect(surfaceLook(id, 'off', 3)).toBe(false);
    }
    const schools = PRESETS.find(p => p.id === 'schools')!;
    expect(schools.looks?.surface).toMatchObject({ rivers: 'on', fogWash: 'on', aging: 'on' });
    for (const p of PRESETS.filter(p => !['schools', 'schoolspells', 'schooldynasty'].includes(p.id))) for (const id of ['rivers', 'fogWash', 'aging']) expect(p.looks?.surface?.[id]).toBeUndefined();
  });

  it('rivers run downhill across shared edges, the same for every player, and show only on land the player knows', () => {
    for (const shape of ['hex', 'square', 'tri', 'pent', 'hept', 'oct'] as const) {
      const s = createGame({ seed: 21, shape, players: [{ isAI: false }, { isAI: false }], mechanics: { fog: true } });
      const v0 = viewFor(s, 0), v1 = viewFor(s, 1), g = new Grid(v0.grid), e = edges(g);
      const rivers = riversFor(g, v0.seed, e);
      expect(rivers.length).toBeGreaterThan(0);
      expect(riversFor(g, v1.seed, e)).toEqual(rivers);
      for (const r of rivers) {
        expect(r.tiles.length).toBeGreaterThanOrEqual(4);
        for (let k = 0; k + 1 < r.tiles.length; k++) expect(e(r.tiles[k], r.edges[k])).toBe(r.tiles[k + 1]);
        const shown = riverShown(r, v0, e, sides(g));
        for (const t of shown.tiles) expect(v0.terrain[t]).not.toBe('water');
        if (shown.mouth) expect(v0.terrain[e(shown.tiles[shown.tiles.length - 1], shown.edges[shown.tiles.length - 1])!]).toBe('water');
        // it reaches the sea at the first coast, never running on along it
        for (const t of shown.tiles.slice(0, -1)) expect([...Array(g.polygon(t).length).keys()].some(k => v0.terrain[e(t, k) ?? -1] === 'water')).toBe(false);
      }
    }
  });

  it('bridges stand only where a road crosses a river, never on a city', () => {
    const s = createGame({ seed: 5, players: [{ isAI: false }, { isAI: false }], mechanics: { fog: false } });
    const v = viewFor(s, 0), g = new Grid(v.grid), e = edges(g), rivers = riversFor(g, v.seed, e);
    expect(bridgeTiles(v, rivers, e, sides(g)).size).toBe(0);
    const mid = rivers.map(r => riverShown(r, v, e, sides(g))).find(x => x.edges.length >= 3 && x.tiles.length >= 3);
    if (!mid) return;
    const t = mid.tiles[1];
    expect([...bridgeTiles({ ...v, roads: [{ tile: t, level: 1 }] }, rivers, e, sides(g))]).toEqual(v.cities.some(c => c.tile === t) ? [] : [t]);
    expect([...bridgeTiles(v, rivers, e, sides(g), new Set([t]))]).toContain(t);
  });

  it('the watercolour fog washes in only land that was unknown and is known now, spreading from known land', () => {
    const s = createGame({ seed: 9, players: [{ isAI: false }, { isAI: false }], mechanics: { fog: true } });
    const v = viewFor(s, 0), g = new Grid(v.grid);
    const known = [...v.terrain.keys()].filter(i => v.terrain[i]);
    const hidden = known.filter(i => g.neighbors(i).some(n => !v.terrain[n])).slice(0, 5);
    const prev = { ...v, terrain: v.terrain.map((t, i) => (hidden.includes(i) ? null : t)) };
    const w = newWashes(g, prev, v, 1000);
    expect(w.map(x => x.tile).sort((a, b) => a - b)).toEqual([...hidden].sort((a, b) => a - b));
    for (const x of w) expect(x.start).toBeGreaterThanOrEqual(1000);
    expect(newWashes(g, v, v, 1000)).toEqual([]);
    expect(newWashes(g, { ...prev, me: 1 }, v, 1000)).toEqual([]);
  });

  it('the map ages with the turns: nothing at the start, folds, spots and a coffee ring later', () => {
    expect(ageStage(1)).toBe(0);
    expect(ageStage(4)).toBe(0);
    expect(ageStage(500)).toBe(40);
    const m = agingMarks(4, 1000, 800);
    expect(m.folds.some(f => f.at <= 15)).toBe(true);
    expect(m.rings[0].at).toBe(40);
    expect(m.spots.every(s => s.at >= 8)).toBe(true);
    expect(agingMarks(4, 1000, 800)).toEqual(m);
  });
});
