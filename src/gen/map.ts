// Map generation: random grid shape, fixed terrain set, seas, lakes and islands,
// fair capital placement. Every capital sits on the same landmass, so no war ever needs a ship.
import { Grid, GRID_SHAPES, type GridShape, type GridSpec } from '../core/grid';
import { Rng } from '../core/rng';
import type { Terrain } from '../core/types';

/** The kind of world the map generator draws (the start menu's Map type). 'standard' is the map as it always was. */
export type MapType = 'standard' | 'continents' | 'islands' | 'landmass' | 'lakes';
export const MAP_TYPES: readonly MapType[] = ['standard', 'continents', 'islands', 'landmass', 'lakes'];
/** The types Random picks from: the four kinds of world (the Standard map is its own choice). */
export const RANDOM_MAP_TYPES: readonly MapType[] = ['continents', 'islands', 'landmass', 'lakes'];
/** Share of the map that is water, by type (the standard map is about 29%). */
const WATER_SHARE: Record<Exclude<MapType, 'standard'>, number> = { continents: 0.4, islands: 0.55, landmass: 0.08, lakes: 0.2 };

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

/** `allowed`: the shapes a Random grid may pick (absent or empty: all of them). `type`: the kind of world (absent: the standard map). */
export function generateMap(seed: number, players: number, forceShape?: GridShape, size = 1, allowed?: readonly GridShape[], type: MapType = 'standard'): MapResult {
  const rng = Rng.derive(seed, 'map');
  const pool = GRID_SHAPES.filter(s => !allowed?.length || allowed.includes(s));
  const shape: GridShape = forceShape ?? rng.pick(pool.length ? pool : GRID_SHAPES);
  // ~30% of tiles are water now; scale up so there is about as much land as before
  let target = Math.round((players <= 2 ? (55 + players * 34) * 1.15 : (70 + players * 24) * 1.05) * size);
  // the other map types: as much land as the standard map, so more tiles where there is more water
  if (type !== 'standard') target = Math.round(target * 0.71 / (1 - WATER_SHARE[type]));
  // islands: room for an island of fair size for every realm, even on a small map
  if (type === 'islands') target = Math.max(target, players * 45);
  let width: number, height: number;
  if (shape === 'tri') { height = Math.round(Math.sqrt(target * 1.15 / 2.2)); width = Math.round((target * 1.15) / height); }
  else if (shape === 'oct') { const t = target * 1.4; height = Math.round(Math.sqrt(t / 1.4)); width = Math.round(t / height); } // diagonal steps shorten trips
  else if (shape === 'pent') { height = Math.round(Math.sqrt(target / 2.8)); width = Math.round(target / height); }
  else { height = Math.round(Math.sqrt(target / 1.4)); width = Math.round(target / height); }
  const spec: GridSpec = { shape, width, height };
  const grid = new Grid(spec);
  if (type !== 'standard') return typedMap(rng, grid, spec, players, type);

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

/** Breadth-first steps from the given tiles to every tile. */
function stepsFrom(grid: Grid, sources: number[]): Int32Array {
  const d = new Int32Array(grid.size).fill(-1);
  const q = [...sources];
  for (const s of sources) d[s] = 0;
  for (let k = 0; k < q.length; k++) for (const n of grid.neighbors(q[k])) if (d[n] < 0) { d[n] = d[q[k]] + 1; q.push(n); }
  return d;
}

/** Each value's rank in [0, 1] (so noise of any spread weighs the same). */
function ranks(v: number[]): number[] {
  const order = v.map((x, i) => [x, i] as const).sort((a, z) => a[0] - z[0] || a[1] - z[1]);
  const out = new Array(v.length);
  order.forEach(([, i], r) => { out[i] = r / Math.max(1, v.length - 1); });
  return out;
}

/** Land components, the largest first: id per tile (-1 water) and each one's size. */
function landComponents(grid: Grid, terrain: Terrain[]): { landmass: number[]; sizes: number[] } {
  const comp = new Int32Array(grid.size).fill(-1);
  const sizes: number[] = [];
  for (let i = 0; i < grid.size; i++) {
    if (terrain[i] === 'water' || comp[i] >= 0) continue;
    const n = sizes.length, q = [i]; comp[i] = n;
    for (let k = 0; k < q.length; k++) for (const nb of grid.neighbors(q[k])) if (terrain[nb] !== 'water' && comp[nb] < 0) { comp[nb] = n; q.push(nb); }
    sizes.push(q.length);
  }
  const order = sizes.map((_, k) => k).sort((a, z) => sizes[z] - sizes[a] || a - z);
  const remap = new Map(order.map((k, j) => [k, j]));
  return { landmass: Array.from(comp, c => (c < 0 ? -1 : remap.get(c)!)), sizes: order.map(k => sizes[k]) };
}

/**
 * The start menu's other map types, drawn from the same noise as the standard map:
 * - Continents: two great landmasses (three with five or more realms), split by a sea at least two tiles wide; the realms are shared out between them.
 * - Islands: many islands, one for each realm and a few spare ones to settle by ship.
 * - Huge Landmass: one land with only a thin rim of sea and no lakes; every realm on it.
 * - Huge Landmass with lakes: the same, with lakes scattered through it.
 * Realms on different landmasses meet only by ship.
 */
function typedMap(rng: Rng, grid: Grid, spec: GridSpec, players: number, type: Exclude<MapType, 'standard'>): MapResult {
  const b = grid.bounds();
  const all = [...Array(grid.size).keys()];
  const rim = all.filter(i => { const c = grid.center(i); return Math.min(c.x, c.y, b.w - c.x, b.h - c.y) < 1.2; });
  const fromEdge = stepsFrom(grid, rim);
  const wide = b.w >= b.h;
  for (let attempt = 0; attempt < 40; attempt++) {
    const loose = attempt >= 20; // later tries ask less of the start sites
    // regions: the continents' bands or the islands' cells (one region for a single landmass)
    const region = new Int32Array(grid.size).fill(0);
    if (type === 'continents') {
      const k = players >= 5 ? 3 : 2;
      const shift = (rng.next() - 0.5) * 0.12;
      for (const i of all) { const c = grid.center(i); const t = wide ? c.x / b.w : c.y / b.h; region[i] = Math.min(k - 1, Math.max(0, Math.floor((t + (k > 2 ? 0 : shift)) * k))); }
    } else if (type === 'islands') {
      const n = Math.max(players + 1, Math.round(grid.size / 45));
      const inner = all.filter(i => fromEdge[i] >= 2);
      const seeds = [rng.pick(inner.length ? inner : all)];
      while (seeds.length < n) {
        const d = stepsFrom(grid, seeds);
        let best = -1, bd = -1;
        for (const i of inner.length ? inner : all) { const v = d[i] + rng.next() * 0.9; if (v > bd) { bd = v; best = i; } }
        seeds.push(best);
      }
      // each tile belongs to its nearest island seed
      const owner = new Int32Array(grid.size).fill(-1);
      const q = [...seeds];
      seeds.forEach((s, j) => { owner[s] = j; });
      for (let k = 0; k < q.length; k++) for (const nb of grid.neighbors(q[k])) if (owner[nb] < 0) { owner[nb] = owner[q[k]]; q.push(nb); }
      for (const i of all) region[i] = owner[i];
    }
    const split = all.filter(i => grid.neighbors(i).some(n => region[n] !== region[i]));
    const fromSplit = split.length ? stepsFrom(grid, split) : null;
    const elev = ranks(noiseField(rng, grid, [3, 6]));
    const relief = ranks(noiseField(rng, grid, [3, 5]));
    const moist = noiseField(rng, grid, [4]);
    const score = all.map(i => elev[i] + 0.15 * Math.min(fromEdge[i], 3) + (fromSplit ? 0.3 * Math.min(fromSplit[i], 3) : 0));
    const sorted = [...score].sort((a, z) => a - z);
    const share = type === 'lakes' ? 0.07 : WATER_SHARE[type];
    const waterCut = sorted[Math.floor(sorted.length * (share + (rng.next() - 0.5) * 0.04))];
    const water = all.map(i => score[i] < waterCut || (fromSplit !== null && fromSplit[i] === 0));
    // a single land: inland seas are filled in, then (with lakes) lakes are cut into it, away from the coast
    if (type === 'landmass' || type === 'lakes') {
      const reach = new Int32Array(grid.size).fill(-1);
      const q = rim.filter(i => water[i]); for (const i of q) reach[i] = 0;
      for (let k = 0; k < q.length; k++) for (const nb of grid.neighbors(q[k])) if (water[nb] && reach[nb] < 0) { reach[nb] = 0; q.push(nb); }
      for (const i of all) if (water[i] && reach[i] < 0) water[i] = false;
    }
    if (type === 'lakes') {
      const lake = noiseField(rng, grid, [2]);
      const inland = all.filter(i => !water[i] && fromEdge[i] >= 2).sort((a, z) => lake[z] - lake[a] || a - z);
      for (const i of inland.slice(0, Math.round(grid.size * 0.13))) water[i] = true;
    }
    const landIds = all.filter(i => !water[i]);
    const land = (arr: number[], f: number) => { const v = landIds.map(i => arr[i]).sort((a, z) => a - z); return v[Math.min(v.length - 1, Math.floor(v.length * f))]; };
    const mountCut = land(relief, 0.89), hillCut = land(relief, 0.69), dryCut = land(moist, 0.2), wetCut = land(moist, 0.65);
    const terrain: Terrain[] = all.map(i => water[i] ? 'water' : relief[i] > mountCut ? 'mountains' : relief[i] > hillCut ? 'hills' : moist[i] > wetCut ? 'forest' : moist[i] < dryCut ? 'desert' : 'plains');
    // islands of a single tile are just noise: drown them
    let { landmass, sizes } = landComponents(grid, terrain);
    for (const i of all) if (landmass[i] >= 0 && sizes[landmass[i]] < 2) terrain[i] = 'water';
    ({ landmass, sizes } = landComponents(grid, terrain));
    const landTotal = sizes.reduce((a, z) => a + z, 0);
    // the landmasses the realms start on
    let homes: number[];
    if (type === 'continents') {
      const k = players >= 5 ? 3 : 2;
      if (sizes.length < k || sizes[k - 1] < landTotal * (loose ? 0.15 : 0.2)) continue;
      homes = [...Array(k).keys()];
    } else if (type === 'islands') {
      if (sizes.length < players + (loose ? 0 : 1) || sizes[players - 1] < (loose ? 8 : 12)) continue;
      homes = [...Array(players).keys()];
    } else {
      if (sizes[0] < landTotal * 0.9) continue;
      // with lakes, there must be lakes: water that does not reach the map's edge
      if (type === 'lakes' && all.filter(i => terrain[i] === 'water' && fromEdge[i] >= 2).length < grid.size * 0.06) continue;
      homes = [0];
    }
    const seat = rng.shuffle([...Array(players).keys()].map(p => homes[p % homes.length]));
    // start sites: mostly land around them, not mountains, spread far apart on each landmass
    const need = loose ? 0.5 : type === 'islands' ? 0.6 : 0.7;
    const good = (mass: number) => all.filter(i => landmass[i] === mass && terrain[i] !== 'mountains' && grid.within(i, 2).length >= 7 && grid.within(i, 2).filter(t => terrain[t] !== 'water').length >= grid.within(i, 2).length * need);
    const sites = new Map(homes.map(h => [h, good(h)]));
    if (homes.some(h => sites.get(h)!.length < seat.filter(s => s === h).length * (loose ? 1 : 2))) continue;
    const starts: number[] = [];
    let ok = true;
    for (const mass of seat) {
      const here = starts.filter(s => landmass[s] === mass);
      const pool = sites.get(mass)!.filter(g => !starts.includes(g));
      let pick = -1, bd = -1;
      if (!here.length) pick = rng.pick(pool);
      else for (const g of pool) { const d = Math.min(...here.map(s => grid.distance(s, g))); if (d > bd) { bd = d; pick = g; } }
      if (pick < 0 || (here.length && bd < (loose ? 4 : 5))) { ok = false; break; }
      starts.push(pick);
    }
    if (!ok) continue;
    return { spec, terrain, starts, landmass };
  }
  throw new Error(`map generation failed (${type})`);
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
