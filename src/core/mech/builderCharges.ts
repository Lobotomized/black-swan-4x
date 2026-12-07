// A mechanic: builder charges (optional), as in Civilization VI.
import { event, mechanicOn } from '../base/helpers';
import { workersOn } from '../mech/workers';
import type { GameState, Unit } from '../types';

// ---------------------------------------------------------------- Builder charges (optional)
// With Workers on: a Worker is a Civ 6 Builder. It raises a work (or clears the land) in a single round instead of
// putting in production turn by turn, but each one uses one of its 3 charges, and it is gone when they run out.
// Roads and railroads take their old time and use no charge (in Civ 6, builders make no roads).
export const builderChargesOn = (state: GameState) => mechanicOn(state, 'builderCharges') && workersOn(state);
export const BUILDER_CHARGES = 3;
/** Builder charges: the charges a worker has left. */
export const chargesLeft = (u: Unit) => BUILDER_CHARGES - (u.spent ?? 0);
/** Builder charges: a worker used a charge; it is gone when none are left. */
export function spendCharge(state: GameState, u: Unit) {
  u.spent = (u.spent ?? 0) + 1;
  if (chargesLeft(u) > 0) return;
  delete state.units[u.id];
  event(state, 'building', `A Worker of ${state.players[u.owner].name} used its last charge and is gone.`, [u.owner], u.tile);
}
