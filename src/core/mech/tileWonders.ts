// A mechanic: wonders on tiles (optional), as in Civilization VI.
import { gridOf, isWater, mechanicOn } from '../base/helpers';
import { cityAt, territory } from '../base/world';
import { defineMechanic } from '../rules';
import type { City, GameState } from '../types';

// ---------------------------------------------------------------- Wonders on tiles (optional, with Civ 6 wonders)
// In Civ 6 a wonder stands on a tile of its city's land, and each wants its own kind of tile (desert, the coast,
// flat land beside a district, ...). Here a Civ 6 wonder is built on a tile the player picks: a free land tile of
// the city's land (no city, district, other wonder or natural wonder) that fits the wonder's site. A work on the
// tile goes. The wonder keeps its tile while it stands; districts and works cannot use it.
export const tileWondersOn = (state: GameState) => mechanicOn(state, 'tileWonders');
/** Wonders on tiles: whether this building must be built on a tile. */
export const needsSite = (state: GameState, id: string) => tileWondersOn(state) && !!state.content.buildings[id]?.wonder && !!state.content.buildings[id]?.site;
/** Wonders on tiles: why this wonder can't stand on this tile for this city (null: it can). */
export function wonderSiteProblem(state: GameState, c: City, id: string, tile: number, terr = territory(state)): string | null {
  const site = state.content.buildings[id]?.site;
  if (!site) return 'unknown';
  if (!Number.isInteger(tile) || tile < 0 || tile >= state.terrain.length) return 'needs a tile';
  if (terr[tile] !== c.id) return 'not this city\'s land';
  if (cityAt(state, tile)) return 'a city stands there';
  if (state.districts?.[tile]) return 'a district stands there';
  if (state.wonderTiles?.[tile]) return 'a wonder stands there';
  if (state.naturalWonders?.some(w => w.tile === tile)) return 'a natural wonder stands there';
  if (isWater(state, tile)) return 'only on land';
  if (site.terrains && !site.terrains.includes(state.terrain[tile])) return `needs ${site.text}`;
  const around = gridOf(state).neighbors(tile);
  for (const near of site.near ?? []) {
    const ok = around.some(n => near === 'water' ? isWater(state, n) : near === 'city' ? cityAt(state, n)?.id === c.id : near.startsWith('district:') ? state.districts?.[n]?.kind === near.slice(9) && state.districts[n].city === c.id : state.terrain[n] === near);
    if (!ok) return `needs ${site.text}`;
  }
  return null;
}
/** Wonders on tiles: the tiles of the city's land where this wonder may stand. */
export function wonderSites(state: GameState, c: City, id: string, terr = territory(state)): number[] {
  const out: number[] = [];
  for (let t = 0; t < terr.length; t++) if (terr[t] === c.id && !wonderSiteProblem(state, c, id, t, terr)) out.push(t);
  return out;
}
/** Wonders on tiles: why a build of this wonder can't go ahead as given (null: it can, or it needs no tile). */
export function wonderBuildProblem(state: GameState, c: City, id: string, build: string): string | null {
  if (!needsSite(state, id)) return null;
  const tile = build.split(':')[2];
  if (tile === undefined) return wonderSites(state, c, id).length ? 'pick a tile for it' : `needs ${state.content.buildings[id].site!.text}`;
  return wonderSiteProblem(state, c, id, Number(tile));
}
/** The build order for a building: with its first fitting tile when it is a wonder that needs one. */
export function wonderBuild(state: GameState, c: City, id: string): string {
  if (!needsSite(state, id)) return `building:${id}`;
  const t = wonderSites(state, c, id)[0];
  return t === undefined ? `building:${id}` : `building:${id}:${t}`;
}
/** A wonder is raised: it takes its tile (a work there goes). */
export function placeWonder(state: GameState, c: City, build: string) {
  const [kind, id, at] = build.split(':');
  if (kind !== 'building' || !needsSite(state, id)) return;
  // if its tile was taken meanwhile (a district, a lost border), the wonder goes on another that fits, if any
  const tile = at !== undefined && !wonderSiteProblem(state, c, id, +at) ? +at : wonderSites(state, c, id)[0];
  if (tile === undefined) return;
  if (state.works?.[tile]) delete state.works[tile];
  (state.wonderTiles ??= {})[tile] = id;
}
/** Wonders whose city is gone leave their tile. */
function clearWonderTiles(state: GameState) {
  if (!state.wonderTiles) return;
  const standing = new Set(Object.values(state.cities).flatMap(c => c.buildings));
  for (const k of Object.keys(state.wonderTiles)) if (!standing.has(state.wonderTiles[+k])) delete state.wonderTiles[+k];
}
defineMechanic({ id: 'tileWonders', on: tileWondersOn, hooks: { built: { order: 100, run: placeWonder }, newTurn: { order: 195, run: clearWonderTiles } } });
