// Painted maps: a map made by hand in the version editor (its land, resources and starting places), used instead of a
// generated one. A match without one is made exactly as before.
import { GRID_SHAPES, Grid, type GridShape } from '../core/grid';
import { Rng } from '../core/rng';
import { MAP_RESOURCE_IDS, type MapResourceId } from '../core/mech/mapResources';
import { TERRAINS, type Terrain } from '../core/types';
import { generateMap, type MapResult } from './map';

export interface PaintedMap {
  name: string; shape: GridShape; width: number; height: number;
  /** a letter a tile, row by row (TERRAIN_LETTER) */
  land: string;
  /** where each realm starts: the first player on the first, and so on */
  starts: number[];
  /** tiles with a Food resource */
  food: number[];
  /** tiles with a map resource (Stone, Altars, Shrines) */
  resources: Partial<Record<MapResourceId, number[]>>;
}
export const TERRAIN_LETTER: Record<Terrain, string> = { plains: 'p', forest: 'f', hills: 'h', mountains: 'm', desert: 'd', water: 'w' };
const BY_LETTER = Object.fromEntries(TERRAINS.map(t => [TERRAIN_LETTER[t], t])) as Record<string, Terrain>;
export const MAP_SIDE: [number, number] = [6, 40];
export const MAX_STARTS = 6;

export const landOf = (m: PaintedMap): Terrain[] => [...m.land].map(c => BY_LETTER[c]);
export const lettersOf = (terrain: Terrain[]): string => terrain.map(t => TERRAIN_LETTER[t]).join('');

/** A map from an export, storage or the wire: cleaned, or undefined if it is not one. */
export function parseMap(raw: unknown): PaintedMap | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>, side = (x: unknown) => Number.isInteger(x) && (x as number) >= MAP_SIDE[0] && (x as number) <= MAP_SIDE[1];
  if (!GRID_SHAPES.includes(r.shape as GridShape) || !side(r.width) || !side(r.height)) return undefined;
  const size = (r.width as number) * (r.height as number);
  if (typeof r.land !== 'string' || r.land.length !== size || [...r.land].some(c => !BY_LETTER[c])) return undefined;
  const tiles = (x: unknown): number[] => [...new Set(Array.isArray(x) ? x.filter((t): t is number => Number.isInteger(t) && t >= 0 && t < size) : [])];
  const land = r.land, dry = (t: number) => land[t] !== TERRAIN_LETTER.water;
  const res = (r.resources ?? {}) as Record<string, unknown>;
  const starts = tiles(r.starts).filter(dry).slice(0, MAX_STARTS), taken = new Set(starts);
  // one thing a tile, as in a generated map
  const free = (ts: number[]) => ts.filter(t => !taken.has(t) && !!taken.add(t)).sort((a, b) => a - b);
  const food = free(tiles(r.food));
  const resources = Object.fromEntries(MAP_RESOURCE_IDS.map(id => [id, free(tiles(res[id]).filter(dry))]).filter(([, ts]) => (ts as number[]).length));
  return { name: String(r.name ?? 'Map').replace(/[<>&"'`]/g, '').trim().slice(0, 40) || 'Map', shape: r.shape as GridShape, width: r.width as number, height: r.height as number, land, starts, food, resources };
}

/** Why a match for this many players can't be played on the map ([] when it can). */
export function mapProblems(m: PaintedMap, players = 2): string[] {
  const out: string[] = [];
  if (m.starts.length < players) out.push(m.starts.length ? `it has ${m.starts.length} starting ${m.starts.length === 1 ? 'place' : 'places'}, and ${players} players need ${players}` : `it has no starting places yet: place ${players}`);
  const grid = new Grid(m), used = m.starts.slice(0, players);
  for (let i = 0; i < used.length; i++) for (let j = 0; j < i; j++) { const d = grid.distance(used[i], used[j]); if (d >= 0 && d < 3) out.push(`starting places ${j + 1} and ${i + 1} are too close together: leave at least 2 tiles between them`); }
  return out;
}
/** The map as the match creator takes it. */
export function mapResult(m: PaintedMap, players: number): MapResult {
  const terrain = landOf(m), grid = new Grid(m), starts = m.starts.slice(0, players);
  // more players than starting places: the rest start on the dry tile farthest from everyone
  while (starts.length < players) {
    let best = -1, far = -1;
    for (let t = 0; t < terrain.length; t++) {
      if (terrain[t] === 'water' || starts.includes(t)) continue;
      const d = Math.min(99, ...starts.map(s => { const x = grid.distance(s, t); return x < 0 ? 99 : x; }));
      if (d > far) { far = d; best = t; }
    }
    if (best < 0) throw new Error(`the map ${m.name} has no land for ${players} players`);
    starts.push(best);
  }
  return { spec: { shape: m.shape, width: m.width, height: m.height }, terrain, starts, landmass: terrain.map(t => (t === 'water' ? -1 : 0)) };
}
/** Food on a painted map: just the tiles painted, each lasting as long as a generated one. */
export function paintedFood(m: PaintedMap, seed: number, abundance: number): number[] {
  const rng = Rng.derive(seed, 'food'), at = new Set(m.food);
  return [...m.land].map((_, t) => (at.has(t) ? Math.max(5, Math.round(rng.range(25, 45) * abundance)) : 0));
}

export const blankMap = (name: string, shape: GridShape, width: number, height: number, land: Terrain = 'plains'): PaintedMap =>
  ({ name, shape, width, height, land: TERRAIN_LETTER[land].repeat(width * height), starts: [], food: [], resources: {} });
/** A generated world to paint over: its land and where its realms start. */
export function rolledMap(name: string, seed: number, players: number, shape: GridShape, size = 1): PaintedMap {
  const m = generateMap(seed, players, shape, size);
  return { name, shape, width: m.spec.width, height: m.spec.height, land: lettersOf(m.terrain), starts: m.starts, food: [], resources: {} };
}
/** The same map wider, narrower, taller or shorter (new tiles at the right and the bottom are plains). */
export function resizeMap(m: PaintedMap, width: number, height: number): PaintedMap {
  const clamp = (n: number) => Math.min(MAP_SIDE[1], Math.max(MAP_SIDE[0], Math.round(n)));
  const w = clamp(width), h = clamp(height);
  let land = '';
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) land += x < m.width && y < m.height ? m.land[y * m.width + x] : TERRAIN_LETTER.plains;
  const move = (ts: number[]) => ts.map(t => [t % m.width, Math.floor(t / m.width)]).filter(([x, y]) => x < w && y < h).map(([x, y]) => y * w + x);
  return { ...m, width: w, height: h, land, starts: move(m.starts), food: move(m.food), resources: Object.fromEntries(Object.entries(m.resources).map(([k, v]) => [k, move(v!)])) };
}
