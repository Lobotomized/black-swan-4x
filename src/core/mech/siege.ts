// A mechanic: siege. Split from engine.ts; engine.ts re-exports everything.
import { mechanicOn } from '../base/helpers';
import { passives } from '../base/world';
import type { GameState } from '../types';

/** Siege engines: units with the breach verb attack only cities (and the units in them), never units in the field. */
export const siegeOn = (state: GameState) => mechanicOn(state, 'siegeEngines');
export function cityOnly(state: GameState, u: { type: string }): boolean {
  return siegeOn(state) && !state.content.units[u.type]?.monster && passives(state, u.type, 'breach').length > 0;
}
/** How much higher a siege engine rolls against a city (its walls, its garrison, or a shot at it). */
export function breachOf(state: GameState, u: { type: string }): number {
  if (!cityOnly(state, u)) return 0;
  return passives(state, u.type, 'breach').reduce((n, a) => n + (a.kind === 'breach' ? a.amount : 0), 0);
}
