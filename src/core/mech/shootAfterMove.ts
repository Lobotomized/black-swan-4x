// A mechanic: Move, then shoot (only with Ranged attacks and Moves at once).
import { mechanicOn } from '../base/helpers';
import { moveAllowance } from '../base/world';
import type { GameState, Unit } from '../types';

/** Move, then shoot: a ranged unit with moves left may shoot after moving, as a melee unit attacks after moving. */
export const shootAfterMoveOn = (state: GameState) => mechanicOn(state, 'shootAfterMove');
/**
 * Moves at once: may this unit shoot now? Off (the old rule): only if it has not acted this turn, since a shot
 * replaces its move. On: while it has moves left.
 */
export function mayShootNow(state: GameState, u: Unit): boolean {
  const spent = state.spentNow?.[u.id];
  if (spent === undefined) return true;
  return shootAfterMoveOn(state) && moveAllowance(state, u) - spent > 1e-9;
}
