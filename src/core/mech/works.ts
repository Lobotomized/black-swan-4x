// A mechanic: works. Split from engine.ts; engine.ts re-exports everything.
import { event, gridOf, mechanicOn, unitAt } from '../base/helpers';
import { atWar } from '../base/movement';
import { cityAt, cityTiles, territory } from '../base/world';
import { foodOn } from '../mech/food';
import { defineMechanic } from '../rules';
import type { Action, Adjacency, City, GameState, PlayerState, Unit, WorkDef } from '../types';

// ---------------------------------------------------------------- Buildings outside cities, and Neighbourhood
// Works: a city raises them on the tiles of its land; each does one thing from the grammar while it stands.
// Neighbourhood: city buildings and works gain from matching tiles next to them (a kind of land, works, a city).

export const worksOn = (state: GameState) => mechanicOn(state, 'works') && !!state.content.works;
export const neighbourhoodOn = (state: GameState) => mechanicOn(state, 'neighbourhood');
/** The work standing on a tile, if any. */
export function workAt(state: GameState, tile: number): WorkDef | undefined {
  const id = state.works?.[tile];
  return id ? state.content.works?.[id] : undefined;
}
/** The city whose land holds this tile (and so owns any work there). */
export function landCity(state: GameState, tile: number, terr = territory(state)): City | undefined {
  const id = terr[tile];
  return id >= 0 ? state.cities[id] : undefined;
}
export function canBuildWork(state: GameState, p: PlayerState, wId: string) {
  return p.known.some(k => state.content.knowledge[k].unlocks.work === wId);
}
/** How many tiles next to `tile` match what an adjacency looks for. */
export function neighbourCount(state: GameState, adj: Adjacency, tile: number): number {
  return gridOf(state).neighbors(tile).filter(n => adj.near === 'work' ? !!workAt(state, n) : adj.near === 'city' ? !!cityAt(state, n) : state.terrain[n] === adj.near).length;
}
/** What an adjacency gives on this tile (0 when Neighbourhood is off). */
export function adjacencyGain(state: GameState, adj: Adjacency | undefined, tile: number): number {
  if (!adj || !neighbourhoodOn(state)) return 0;
  if (adj.gives === 'food' && !foodOn(state)) return 0;
  return Math.floor(neighbourCount(state, adj, tile) / Math.max(1, adj.per));
}
export interface CityExtra { label: string; gives: string; amount: number; tile: number }
/** What a city's works and neighbourhood bonuses add: 'production', 'ponder', 'food', or a resource id. */
export function cityExtras(state: GameState, c: City, tiles: number[]): CityExtra[] {
  const out: CityExtra[] = [];
  if (worksOn(state)) for (const t of tiles) {
    const w = workAt(state, t);
    if (!w) continue;
    const a = w.action;
    if (a.kind === 'produce') out.push({ label: w.name, gives: a.resource, amount: a.amount, tile: t });
    else if (a.kind === 'harvest' && foodOn(state)) out.push({ label: w.name, gives: 'food', amount: a.amount, tile: t });
    else if (a.kind === 'ponderPower') out.push({ label: w.name, gives: 'ponder', amount: a.amount, tile: t });
    else if (a.kind === 'industry') out.push({ label: w.name, gives: 'production', amount: a.amount, tile: t });
    const n = adjacencyGain(state, w.adjacency, t);
    if (n) out.push({ label: `${w.name} (neighbourhood)`, gives: w.adjacency!.gives, amount: n, tile: t });
  }
  if (neighbourhoodOn(state)) for (const b of c.buildings) {
    const def = state.content.buildings[b];
    const n = adjacencyGain(state, def.adjacency, c.tile);
    if (n) out.push({ label: `${def.name} (neighbourhood)`, gives: def.adjacency!.gives, amount: n, tile: c.tile });
  }
  return out;
}
export const extraOf = (xs: CityExtra[], gives: string) => xs.reduce((s, x) => s + (x.gives === gives ? x.amount : 0), 0);
/** Why this work can't stand on this tile for this city (null = it can). */
export function workSiteProblem(state: GameState, c: City, w: WorkDef, tile: number, terr = territory(state)): string | null {
  if (!Number.isInteger(tile) || tile < 0 || tile >= state.terrain.length) return 'needs a tile';
  if (terr[tile] !== c.id) return 'not this city\'s land';
  if (cityAt(state, tile)) return 'a city stands there';
  if (state.works?.[tile]) return 'a work already stands there';
  if (state.districts?.[tile]) return 'a district stands there';
  if (state.wonderTiles?.[tile]) return 'a wonder stands there';
  if (!w.terrains.includes(state.terrain[tile])) return `only on ${w.terrains.join(' or ')}`;
  if (w.onResource && !w.onResource.includes(state.deposits[tile] ?? '')) return `only on ${w.onResource.map(r => state.content.resources[r]?.name ?? r).join(', ')}`;
  const u = unitAt(state, tile);
  if (u && u.owner !== c.owner && atWar(state, u.owner, c.owner)) return 'a foe stands there';
  return null;
}
/** Passive fortify: how much higher this unit rolls when defending, from its realm's works on or next to its tile. */
export function fortifyOf(state: GameState, u: Unit): number {
  if (!worksOn(state) || !state.works) return 0;
  let n = 0;
  for (const t of [u.tile, ...gridOf(state).neighbors(u.tile)]) {
    const w = workAt(state, t);
    if (w?.action.kind === 'fortify' && landCity(state, t)?.owner === u.owner) n += w.action.amount;
  }
  return n;
}
/** Works of one kind of action, with their tiles and owners. */
export function worksWith(state: GameState, kind: Action['kind']): { tile: number; w: WorkDef; owner: number | undefined }[] {
  if (!worksOn(state) || !state.works) return [];
  const terr = territory(state);
  const out: { tile: number; w: WorkDef; owner: number | undefined }[] = [];
  for (const k of Object.keys(state.works)) {
    const t = Number(k), w = workAt(state, t);
    if (w?.action.kind === kind) out.push({ tile: t, w, owner: landCity(state, t, terr)?.owner });
  }
  return out;
}
/** Foes at war standing on a work raze it; a work whose land changed under it falls. */
export function razeWorks(state: GameState, terr: Int32Array) {
  if (!state.works) return;
  for (const k of Object.keys(state.works).map(Number).sort((a, b) => a - b)) {
    const w = workAt(state, k);
    if (!w || !w.terrains.includes(state.terrain[k]) || cityAt(state, k)) { delete state.works[k]; continue; }
    const c = landCity(state, k, terr), u = unitAt(state, k);
    if (c && u && u.owner !== c.owner && atWar(state, u.owner, c.owner)) {
      delete state.works[k];
      event(state, 'razed', `${state.players[u.owner].wild ? 'A monster' : state.players[u.owner].name} razed the ${w.name} near ${c.name}.`, state.players[u.owner].wild ? [c.owner] : [c.owner, u.owner], k);
    }
  }
}
defineMechanic({ id: 'works', on: worksOn, hooks: { beforeYields: { order: 100, run: razeWorks } } });
// works and neighbourhoods: the thought of what stands on and beside a city's tiles
defineMechanic({
  id: 'tileExtras', on: state => worksOn(state) || neighbourhoodOn(state),
  hooks: { thought: { order: 300, run: (state, p, cities, add) => { const terr = territory(state); for (const city of cities) for (const x of cityExtras(state, city, cityTiles(state, city, terr))) if (x.gives === 'ponder') add(x.label, x.amount); } } },
});
