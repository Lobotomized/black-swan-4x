// A mechanic: seasons. Split from engine.ts; engine.ts re-exports everything.
import { mechanicOn } from '../base/helpers';
import { DEFAULT_SEASON_LENGTH, type GameState, SEASONS, type Season } from '../types';

// ---------------------------------------------------------------- Seasons
// Spring, summer, autumn and winter turn in a cycle. Nothing else reads them: only abilities whose
// conditions name a season (and the seasonal verbs) care which one it is.

export const seasonsOn = (state: GameState) => mechanicOn(state, 'seasons');
export const seasonLength = (state: GameState) => state.settings.seasonLength ?? DEFAULT_SEASON_LENGTH;
export function seasonIndex(state: GameState, turn = state.turn): number {
  return (Math.floor((turn - 1) / seasonLength(state)) + (state.seasonShift ?? 0)) % SEASONS.length;
}
export const currentSeason = (state: GameState): Season => SEASONS[seasonIndex(state)];
/** Turns until the season turns (on its own). */
export function seasonTurnsLeft(state: GameState): number {
  const len = seasonLength(state);
  return len - ((state.turn - 1) % len);
}
