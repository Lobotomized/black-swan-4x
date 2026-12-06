// A mechanic: civFood. Split from engine.ts; engine.ts re-exports everything.
import { mechanicOn } from '../base/helpers';
import { citiesOf, cityTiles, territory, unitsOf } from '../base/world';
import { cityCitizens } from '../mech/population';
import { defineMechanic } from '../rules';
import type { City, GameState } from '../types';

/**
 * Civ 5 food (with Population): no realm-wide Food limit. Each city feeds only itself (every citizen eats 2), grows on its
 * own surplus and shrinks when hungry; units eat nothing. A city training a Settler puts its surplus into it instead of
 * growing, and needs 2 citizens to start one. Units past the realm's supply (5, +1 a city, +1 for every 2 citizens) slow
 * every city's production by 10% each (at most 70%). An unhappy realm's cities grow at a quarter of the pace, a very unhappy one's not at all.
 */
export const civFoodOn = (state: GameState) => mechanicOn(state, 'civFood');
export const CIV_SUPPLY_BASE = 5, CIV_SUPPLY_PENALTY = 10, CIV_SUPPLY_MAX_PENALTY = 70;
export function civSupply(state: GameState, pid: number): { supply: number; units: number; penalty: number } {
  const cities = citiesOf(state, pid);
  const supply = CIV_SUPPLY_BASE + cities.length + Math.floor(cities.reduce((s, c) => s + Math.max(1, c.size ?? 1), 0) / 2);
  const units = unitsOf(state, pid).filter(u => u.expires === undefined && u.type !== state.content.settler).length;
  return { supply, units, penalty: Math.min(CIV_SUPPLY_MAX_PENALTY, Math.max(0, units - supply) * CIV_SUPPLY_PENALTY) };
}
/** Civ 5 food: the Food surplus a city training a Settler puts into it (0 otherwise). */
export function settlerFood(state: GameState, c: City, terr = territory(state)): number {
  if (!civFoodOn(state) || c.build !== `unit:${state.content.settler}`) return 0;
  return Math.max(0, cityCitizens(state, c, cityTiles(state, c, terr)).net);
}
// Civ 5 food: a Settler takes the city's Food surplus; units past supply slow production
defineMechanic({ id: 'civFood', on: civFoodOn, mods: { cityOutput: { order: 400, apply: (state, prod, c) => Math.round((prod + settlerFood(state, c)) * (100 - civSupply(state, c.owner).penalty) / 100) } } });
