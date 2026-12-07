// A mechanic: civRoads. Split from engine.ts; engine.ts re-exports everything.
import { gridOf, isWater, mechanicOn } from '../base/helpers';
import { citiesOf, cityAt, territory } from '../base/world';
import { civTechId } from '../mech/civTechYields';
import { isWorker } from '../mech/civWorkerActions';
import { workersOn } from '../mech/workers';
import { landCity } from '../mech/works';
import { traderStep } from '../mech/traderRoads';
import { defineMechanic } from '../rules';
import { standsFree } from '../mech/civilians';
import type { City, GameState, PlayerState, Unit } from '../types';

// ---------------------------------------------------------------- Roads and railroads (optional, Civ 5)
// With the Civ 5 tech tree and Workers: a Worker builds a road (The Wheel) on any land tile but another realm's, and a
// railroad over it (Railroad). Moving from road to road costs half a step (a third with Machinery), from railroad to
// railroad a tenth; a city counts as a road (as a railroad once its realm knows Railroad). A city joined to its capital
// by road earns its realm Gold, as Civ 5's city connections do: 1.1 for every citizen.
export const civRoadsOn = (state: GameState) => mechanicOn(state, 'civRoads') && workersOn(state) && !!state.content.knowledge.cv0?.model;
export const ROAD_COST = 8, RAIL_COST = 16;
export const ROAD_WORKS = ['road', 'rail'] as const;
export const knowsCiv = (state: GameState, p: PlayerState | undefined, model: string) => { const id = civTechId(state, model); return !!p && !!id && p.known.includes(id); };
/** Roads: the level of road on a tile for moving through it (0 none, 1 road, 2 railroad); a city counts as one. */
export function roadAt(state: GameState, t: number): number {
  const c = cityAt(state, t);
  if (c) return knowsCiv(state, state.players[c.owner], 'Railroad') ? 2 : 1;
  return state.roads?.[t] ?? 0;
}
/** Roads: what one step costs this unit out of its moves (1 without roads). */
export function stepCost(state: GameState, u: Unit, from: number, to: number): number {
  if (!civRoadsOn(state)) return traderStep(state, u, from, to);
  if (state.content.units[u.type]?.domain === 'water') return 1;
  const lvl = Math.min(roadAt(state, from), roadAt(state, to));
  return lvl >= 2 ? 0.1 : lvl === 1 ? (knowsCiv(state, state.players[u.owner], 'Machinery') ? 1 / 3 : 1 / 2) : 1;
}
/** Roads: why this Worker can't build a road (or railroad) where it stands (null: it can). */
export function roadProblem(state: GameState, u: Unit, kind: 'road' | 'rail', terr = territory(state)): string | null {
  if (!civRoadsOn(state) || !isWorker(state, u) || !standsFree(state, u)) return 'unknown';
  const p = state.players[u.owner];
  if (!knowsCiv(state, p, kind === 'road' ? 'The Wheel' : 'Railroad')) return 'not yet known to you';
  if (isWater(state, u.tile)) return 'only on land';
  if (cityAt(state, u.tile)) return 'a city is a road already';
  const c = landCity(state, u.tile, terr);
  if (c && c.owner !== u.owner) return 'not on another realm\'s land';
  const have = state.roads?.[u.tile] ?? 0;
  if (kind === 'road' && have >= 1) return 'a road is already there';
  if (kind === 'rail' && have >= 2) return 'a railroad is already there';
  if (kind === 'rail' && have < 1) return 'needs a road first';
  return null;
}
/** Roads: the cities of a realm joined to its capital by road (through roads and its own cities). */
export function connectedCities(state: GameState, pid: number): City[] {
  if (!civRoadsOn(state)) return [];
  const cities = citiesOf(state, pid), cap = cities.find(c => c.capital);
  if (!cap) return [];
  const grid = gridOf(state), seen = new Set<number>([cap.tile]), queue = [cap.tile];
  while (queue.length) {
    const t = queue.shift()!;
    for (const n of grid.neighbors(t)) if (!seen.has(n) && ((state.roads?.[n] ?? 0) > 0 || cityAt(state, n)?.owner === pid)) { seen.add(n); queue.push(n); }
  }
  return cities.filter(c => !c.capital && seen.has(c.tile));
}
export const connectionGold = (c: City) => Math.round(1.1 * Math.max(1, c.size ?? 1));
defineMechanic({ id: 'civRoads', on: civRoadsOn, hooks: { goldIncome: { order: 600, run: (state, p, cities, add) => add('cities joined to the capital by road', connectedCities(state, p.id).reduce((s, c) => s + connectionGold(c), 0)) } } });
