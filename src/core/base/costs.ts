// The core game: costs. Split from engine.ts; engine.ts re-exports everything.
import { citiesOf } from '../base/world';
import { districtCost } from '../mech/districts';
import { rulerUnitDiscount } from '../mech/schoolDynasty';
import { tradeCost } from '../mech/tradeRoutes';
import type { City, GameState } from '../types';

/** City cap: how many cities a realm may hold before it can build no more settlers (undefined: no cap). */
export function cityCap(state: GameState): number | undefined {
  return state.settings.mechanics?.cityCap ? state.settings.cityCap ?? 5 : undefined;
}
/** Wide empires learn slower: the factor on a discovery's thought or research for a realm with this many cities. */
export function wideFactor(state: GameState, pid: number): number {
  if (!state.settings.mechanics?.wideCost) return 1;
  return 1 + (state.settings.wideCost ?? 5) / 100 * Math.max(0, citiesOf(state, pid).length - 1);
}
/** Growing settler price: % of the base price added for each city past the first (0: off). */
export function settlerGrowth(state: GameState): number {
  return state.settings.mechanics?.settlerCost ? state.settings.settlerGrowth ?? 30 : 0;
}
export function unitCost(state: GameState, c: City | undefined, typeId: string): number {
  const def = state.content.units[typeId];
  let cost = def.cost;
  // a settler costs more for every city its realm already has
  const grow = settlerGrowth(state);
  if (c && grow && typeId === state.content.settler) cost = Math.round(cost * (1 + grow / 100 * Math.max(0, citiesOf(state, c.owner).length - 1)));
  if (c && def.domain === 'water') {
    const disc = Math.max(0, ...c.buildings.map(b => state.content.buildings[b].navalDiscount ?? 0));
    cost = Math.round(cost * (1 - disc));
  }
  // Dynasties of Holy, Death and Nature: a ruler's trait makes some units cheaper
  const less = c ? rulerUnitDiscount(state, c.owner, typeId) : 0;
  return less ? Math.max(1, cost - less) : cost;
}
export function buildCost(state: GameState, c: City | undefined, build: string): number {
  const [kind, id] = build.split(':');
  return kind === 'unit' ? unitCost(state, c, id) : kind === 'district' ? districtCost(state, c ? state.players[c.owner] : undefined, id) : kind === 'work' ? state.content.works![id].cost : kind === 'route' ? tradeCost(state) : state.content.buildings[id].cost;
}
export function buildResources(state: GameState, build: string): Record<string, number> {
  const [kind, id] = build.split(':');
  return kind === 'unit' ? state.content.units[id].resources : kind === 'work' ? state.content.works![id].resources : kind === 'route' || kind === 'district' ? {} : state.content.buildings[id].resources;
}
