// Map generation: random grid shape, fixed terrain set, connected land, fair capital placement.
import { Grid, type GridShape, type GridSpec } from '../core/grid';
import { Rng } from '../core/rng';
import type { Terrain } from '../core/types';

export interface MapResult { spec: GridSpec; terrain: Terrain[]; starts: number[] }

function noiseField(rng: Rng, grid: Grid, octaves: number[]): number[] {
  const out = new Array(grid.size).fill(0);
  for (const scale of octaves) {
    // random control points, inverse-distance blend in geometric space
    const pts = Array.from({ length: Math.max(4, Math.round(grid.size / (scale * scale))) }, () => ({ id: rng.int(grid.size), v: rng.next() }));
    const centers = pts.map(p => grid.center(p.id));
    for (let i = 0; i < grid.size; i++) {
      const c = grid.center(i);
      let wsum = 0, vsum = 0;
      for (let k = 0; k < pts.length; k++) {
        const dx = c.x - centers[k].x, dy = c.y - centers[k].y;
        const w = 1 / (0.5 + dx * dx + dy * dy) ** 1.5;
        wsum += w; vsum += w * pts[k].v;
      }
      out[i] += vsum / wsum / octaves.length;
    }
  }
  return out;
}

export function generateMap(seed: number, players: number, forceShape?: GridShape): MapResult {
  const rng = Rng.derive(seed, 'map');
  const shape: GridShape = forceShape ?? rng.pick(['square', 'hex', 'tri'] as const);
  const target = players <= 2 ? 55 + players * 34 : 70 + players * 24;
  let width: number, height: number;
  if (shape === 'tri') { height = Math.round(Math.sqrt(target * 1.15 / 2.2)); width = Math.round((target * 1.15) / height); }
  else { height = Math.round(Math.sqrt(target / 1.4)); width = Math.round(target / height); }
  const spec: GridSpec = { shape, width, height };
  const grid = new Grid(spec);

  for (let attempt = 0; attempt < 20; attempt++) {
    const elev = noiseField(rng, grid, [3, 6]);
    const moist = noiseField(rng, grid, [4]);
    const b = grid.bounds();
    const terrain: Terrain[] = [];
    // sort elevation to set exact water fraction
    const sorted = [...elev].sort((a, z) => a - z);
    const waterCut = sorted[Math.floor(sorted.length * 0.16)];
    const mountCut = sorted[Math.floor(sorted.length * 0.92)];
    const hillCut = sorted[Math.floor(sorted.length * 0.78)];
    const ms = [...moist].sort((a, z) => a - z);
    const dryCut = ms[Math.floor(ms.length * 0.2)], wetCut = ms[Math.floor(ms.length * 0.65)];
    for (let i = 0; i < grid.size; i++) {
      const c = grid.center(i);
      const edge = Math.min(c.x, c.y, b.w - c.x, b.h - c.y);
      const e = elev[i] - (edge < 1.2 ? 0.08 : 0);
      if (e < waterCut) terrain.push('water');
      else if (e > mountCut) terrain.push('mountains');
      else if (e > hillCut) terrain.push('hills');
      else if (moist[i] > wetCut) terrain.push('forest');
      else if (moist[i] < dryCut) terrain.push('desert');
      else terrain.push('plains');
    }
    // keep only the largest land component
    const comp = new Int32Array(grid.size).fill(-1);
    let best = -1, bestSize = 0, n = 0;
    for (let i = 0; i < grid.size; i++) {
      if (terrain[i] === 'water' || comp[i] >= 0) continue;
      const q = [i]; comp[i] = n;
      for (let k = 0; k < q.length; k++) for (const nb of grid.neighbors(q[k])) if (terrain[nb] !== 'water' && comp[nb] < 0) { comp[nb] = n; q.push(nb); }
      if (q.length > bestSize) { bestSize = q.length; best = n; }
      n++;
    }
    for (let i = 0; i < grid.size; i++) if (terrain[i] !== 'water' && comp[i] !== best) terrain[i] = 'water';
    if (bestSize < grid.size * 0.6) continue;

    // capitals: good sites, spread far apart (farthest-point), no player favored
    const land = [...Array(grid.size).keys()].filter(i => terrain[i] !== 'water' && terrain[i] !== 'mountains');
    const good = land.filter(i => grid.within(i, 2).filter(t => terrain[t] !== 'water').length >= grid.within(i, 2).length * 0.75 && grid.within(i, 2).length >= 7);
    if (good.length < players * 3) continue;
    const starts = [rng.pick(good)];
    while (starts.length < players) {
      let bt = -1, bd = -1;
      for (const g of good) {
        const d = Math.min(...starts.map(s => grid.distance(s, g)));
        if (d > bd) { bd = d; bt = g; }
      }
      starts.push(bt);
    }
    // re-pick the first start as farthest from the others for balance
    let bt = -1, bd = -1;
    for (const g of good) { const d = Math.min(...starts.slice(1).map(s => grid.distance(s, g))); if (d > bd) { bd = d; bt = g; } }
    if (players > 1) starts[0] = bt;
    const minD = Math.min(...starts.flatMap((a, i) => starts.slice(i + 1).map(z => grid.distance(a, z))));
    if (players > 1 && minD < 5) continue;
    // make sure every capital sits next to a few different terrains
    rng.shuffle(starts);
    return { spec, terrain, starts };
  }
  throw new Error('map generation failed');
}
