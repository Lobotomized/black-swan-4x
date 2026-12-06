// A mechanic: razeCities. Split from engine.ts; engine.ts re-exports everything.
import { mechanicOn } from '../base/helpers';
import type { City, GameState } from '../types';

/** Taken cities: is a fallen city destroyed rather than taken? */
export const razeOn = (state: GameState) => mechanicOn(state, 'razeCities');
export function razeCity(state: GameState, city: City) {
  delete state.cities[city.id];
}
