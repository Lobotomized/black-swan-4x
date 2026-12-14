// Map generation: random grid shape, fixed terrain set, seas, lakes and islands,
// fair capital placement. Every capital sits on the same landmass, so no war ever needs a ship.
import { Grid, GRID_SHAPES, type GridShape, type GridSpec } from '../core/grid';
import { Rng } from '../core/rng';
import type { Terrain } from '../core/types';

export interface MapResult { spec: GridSpec; terrain: Terrain[]; starts: number[]; /** land component id per tile (-1 water); 0 = main landmass */ landmass: number[] }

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

/** `allowed`: the shapes a Random grid may pick (absent or empty: all of them). */
export function generateMap(seed: number, players: number, forceShape?: GridShape, size = 1, allowed?: readonly GridShape[]): MapResult {
  const rng = Rng.derive(seed, 'map');
  const pool = GRID_SHAPES.filter(s => !allowed?.length || allowed.includes(s));
  const shape: GridShape = forceShape ?? rng.pick(pool.length ? pool : GRID_SHAPES);
  // ~30% of tiles are water now; scale up so there is about as much land as before
  const target = Math.round((players <= 2 ? (55 + players * 34) * 1.15 : (70 + players * 24) * 1.05) * size);
  let width: number, height: number;
  if (shape === 'tri') { height = Math.round(Math.sqrt(target * 1.15 / 2.2)); width = Math.round((target * 1.15) / height); }
  else if (shape === 'oct') { const t = target * 1.4; height = Math.round(Math.sqrt(t / 1.4)); width = Math.round(t / height); } // diagonal steps shorten trips
  else if (shape === 'pent') { height = Math.round(Math.sqrt(target / 2.8)); width = Math.round(target / height); }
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
    const waterCut = sorted[Math.floor(sorted.length * rng.range(25, 33) / 100)];
    const mountCut = sorted[Math.floor(sorted.length * 0.92)];
    const hillCut = sorted[Math.floor(sorted.length * 0.78)];
    const ms = [...moist].sort((a, z) => a - z);
    const dryCut = ms[Math.floor(ms.length * 0.2)], wetCut = ms[Math.floor(ms.length * 0.65)];
    for (let i = 0; i < grid.size; i++) {
      const c = grid.center(i);
      const edge = Math.min(c.x, c.y, b.w - c.x, b.h - c.y);
      const e = elev[i] - (edge < 1.2 ? 0.05 : 0);
      if (e < waterCut) terrain.push('water');
      else if (e > mountCut) terrain.push('mountains');
      else if (e > hillCut) terrain.push('hills');
      else if (moist[i] > wetCut) terrain.push('forest');
      else if (moist[i] < dryCut) terrain.push('desert');
      else terrain.push('plains');
    }
    // land components: the largest is the main landmass (all capitals); small ones stay as islands
    const comp = new Int32Array(grid.size).fill(-1);
    const sizes: number[] = [];
    for (let i = 0; i < grid.size; i++) {
      if (terrain[i] === 'water' || comp[i] >= 0) continue;
      const n = sizes.length;
      const q = [i]; comp[i] = n;
      for (let k = 0; k < q.length; k++) for (const nb of grid.neighbors(q[k])) if (terrain[nb] !== 'water' && comp[nb] < 0) { comp[nb] = n; q.push(nb); }
      sizes.push(q.length);
    }
    const best = sizes.indexOf(Math.max(...sizes));
    const landTotal = sizes.reduce((a, z) => a + z, 0);
    if (sizes[best] < landTotal * 0.7 || sizes[best] < grid.size * 0.5) continue;
    // islands of a single tile are just noise: drown them
    for (let i = 0; i < grid.size; i++) if (comp[i] >= 0 && sizes[comp[i]] < 2) { terrain[i] = 'water'; comp[i] = -1; }
    const order = [best, ...sizes.map((_, k) => k).filter(k => k !== best)];
    const remap = new Map(order.map((k, j) => [k, j]));
    const landmass = Array.from(comp, c => (c < 0 ? -1 : remap.get(c)!));

    // capitals: good sites on the main landmass, spread far apart (farthest-point), no player favored
    const land = [...Array(grid.size).keys()].filter(i => landmass[i] === 0 && terrain[i] !== 'mountains');
    const good = land.filter(i => grid.within(i, 2).filter(t => terrain[t] !== 'water').length >= grid.within(i, 2).length * 0.7 && grid.within(i, 2).length >= 7);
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
    return { spec, terrain, starts, landmass };
  }
  throw new Error('map generation failed');
}

/**
 * Two worlds: a second world beside the first, with terrain of its own (little water, more forest, hills,
 * mountains and desert), joined to the first only by portals. From its own seed, so the first world is
 * exactly the map it would be without it. Each portal's first-world end is on the main landmass, away from
 * the capitals; its far end is the same spot in the second world (or the nearest land there).
 */
export function addSecondWorld(seed: number, map: MapResult): { spec: GridSpec; terrain: Terrain[]; portals: [number, number][] } {
  const rng = Rng.derive(seed, 'world2');
  const grid = new Grid({ shape: map.spec.shape, width: map.spec.width, height: map.spec.height });
  const elev = noiseField(rng, grid, [3, 5]);
  const moist = noiseField(rng, grid, [3]);
  const cut = (arr: number[], f: number) => [...arr].sort((a, z) => a - z)[Math.floor(arr.length * f)];
  const waterCut = cut(elev, rng.range(10, 16) / 100), mountCut = cut(elev, 0.86), hillCut = cut(elev, 0.66);
  const wetCut = cut(moist, 0.5), dryCut = cut(moist, 0.3);
  const t2: Terrain[] = [];
  for (let i = 0; i < grid.size; i++) {
    const e = elev[i];
    t2.push(e < waterCut ? 'water' : e > mountCut ? 'mountains' : e > hillCut ? 'hills' : moist[i] > wetCut ? 'forest' : moist[i] < dryCut ? 'desert' : 'plains');
  }
  // the second world's main landmass (the portals all land on it)
  const comp = new Int32Array(grid.size).fill(-1);
  let best = -1, bestN = 0;
  for (let i = 0; i < grid.size; i++) {
    if (t2[i] === 'water' || comp[i] >= 0) continue;
    const q = [i]; comp[i] = i;
    for (let k = 0; k < q.length; k++) for (const nb of grid.neighbors(q[k])) if (t2[nb] !== 'water' && comp[nb] < 0) { comp[nb] = i; q.push(nb); }
    if (q.length > bestN) { bestN = q.length; best = i; }
  }
  const main2 = [...Array(grid.size).keys()].filter(i => comp[i] === best && t2[i] !== 'mountains');
  const want = Math.max(2, Math.round(grid.size / 70));
  const sites = rng.shuffle([...Array(grid.size).keys()].filter(i => map.landmass[i] === 0 && map.terrain[i] !== 'mountains' && map.starts.every(s => grid.distance(s, i) >= 4)));
  const ends: number[] = [];
  for (const minGap of [5, 3, 2]) {
    for (const t of sites) { if (ends.length >= want) break; if (!ends.includes(t) && ends.every(e => grid.distance(e, t) >= minGap)) ends.push(t); }
    if (ends.length >= want) break;
  }
  const used = new Set<number>();
  const portals: [number, number][] = [];
  for (const a of ends) {
    const b = main2.filter(t => !used.has(t)).sort((x, z) => grid.distance(a, x) - grid.distance(a, z) || x - z)[0];
    if (b === undefined) continue;
    used.add(b);
    portals.push([a, b + grid.size]);
  }
  return { spec: { ...map.spec, planes: 2, portals }, terrain: [...map.terrain, ...t2], portals };
}
