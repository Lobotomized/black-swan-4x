// The Turn to island skill (the `island` verb of the effect grammar): a unit of the water with it turns, where it
// stands, into an island with a city of its realm on it, as a settler founds a city on land. The player picks the skill
// on the unit; the order is the settler's own (`UnitOrder.found`), so it resolves when founding does (at once with
// Moves at once, else at turn end), and a city must stand 3 tiles from any other, as on land. The water tile becomes
// plains (an island), so the city then follows every rule of a city on land.
import { event } from './helpers';
import { foundSiteProblem } from './orders';
import { passives } from './world';
import { standsFree } from '../mech/civilians';
import { skillManaProblem, spendSkill } from '../mech/mana';
import type { GameState, Unit } from '../types';

/** Does this kind of unit have the Turn to island skill? */
export const canIsland = (state: GameState, type: string) => passives(state, type, 'island').length > 0;
/** Can this kind of unit found a city: a settler on land, or a unit with Turn to island on the water. */
export const foundsCity = (state: GameState, type: string) => !!state.content.units[type]?.canFound || canIsland(state, type);
/** Why this unit can't found its city where it stands now (null: it can). */
export function foundProblem(state: GameState, u: Unit, pid?: number): string | null {
  if (!standsFree(state, u)) return 'Aboard a ship: step onto land first.';
  if (!state.content.units[u.type]?.canFound && canIsland(state, u.type)) { const mana = skillManaProblem(state, u, 'island'); if (mana) return mana; }
  return foundSiteProblem(state, u.tile, pid, !state.content.units[u.type]?.canFound && canIsland(state, u.type));
}
/** The water under a unit with Turn to island becomes an island (plains), told to its realm; the city is founded next. */
export function raiseIsland(state: GameState, u: Unit): void {
  if (!canIsland(state, u.type) || state.terrain[u.tile] !== 'water') return;
  state.terrain[u.tile] = 'plains';
  spendSkill(state, u, 'island');
  event(state, 'unit', `Your ${state.content.units[u.type].name} turned to an island.`, [u.owner], u.tile, { unit: u.id, island: true });
}
