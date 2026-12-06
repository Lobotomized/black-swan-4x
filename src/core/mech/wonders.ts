// A mechanic: wonders. Split from engine.ts; engine.ts re-exports everything.
import { mechanicOn } from '../base/helpers';
import type { City, GameState } from '../types';

/** Civ 5 buildings: one number summed over a city's buildings (0 when the option is off). */
/** Civ 5 wonders: the world wonders are a fixed set by era with Civ 5's roles. */
export const civWondersOn = (state: GameState) => mechanicOn(state, 'civWonders');
// ---------------------------------------------------------------- Wonders
export const wondersOn = (state: GameState) => mechanicOn(state, 'wonders');
/** The city that holds a wonder, if anyone raised it. */
export function wonderCity(state: GameState, id: string): City | undefined {
  return Object.values(state.cities).find(c => c.buildings.includes(id));
}
