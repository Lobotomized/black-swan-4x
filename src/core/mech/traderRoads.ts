// A mechanic: trader roads (optional), as in Civilization VI.
import { gridOf, isWater, mechanicOn } from '../base/helpers';
import { cityAt } from '../base/world';
import { defineMechanic } from '../rules';
import type { City, GameState, Unit } from '../types';

// ---------------------------------------------------------------- Trader roads (optional, with Trade routes)
// In Civ 6, roads are laid by traders: every trade route paves the land between its two cities. Here, when a route
// opens, a road is laid on each land tile of the shortest way over land between the cities (none if the way crosses
// the sea). Moving from road to road (a city counts as one) costs half a step, as Civ 6's roads let a unit go twice
// as far over rough ground. Roads stay when the route ends.
export const traderRoadsOn = (state: GameState) => mechanicOn(state, 'traderRoads');
/** Trader roads: the shortest way over land from one tile to another (the tiles after the first), or [] if none. */
export function landWay(state: GameState, from: number, to: number): number[] {
  const g = gridOf(state), prev = new Map<number, number>([[from, -1]]), queue = [from];
  for (let i = 0; i < queue.length && !prev.has(to); i++) {
    const t = queue[i];
    for (const n of g.neighbors(t)) if (!prev.has(n) && (n === to || !isWater(state, n))) { prev.set(n, t); queue.push(n); }
  }
  if (!prev.has(to)) return [];
  const way: number[] = [];
  for (let t = to; t !== from; t = prev.get(t)!) way.unshift(t);
  return way;
}
/** Trader roads: a route has opened, so its traders pave the way between the two cities. */
export function layTraderRoad(state: GameState, from: City, to: City) {
  for (const t of landWay(state, from.tile, to.tile)) if (!cityAt(state, t) && !isWater(state, t)) (state.roads ??= {})[t] = Math.max(state.roads[t] ?? 0, 1);
}
/** Trader roads: what one step costs (half a step from road to road, a city counting as a road). */
export function traderStep(state: GameState, u: Unit, from: number, to: number): number {
  if (!traderRoadsOn(state) || state.content.units[u.type]?.domain === 'water') return 1;
  const road = (t: number) => !!cityAt(state, t) || (state.roads?.[t] ?? 0) > 0;
  return road(from) && road(to) ? 1 / 2 : 1;
}
defineMechanic({ id: 'traderRoads', on: traderRoadsOn, hooks: { routeOpened: { order: 100, run: layTraderRoad } } });
