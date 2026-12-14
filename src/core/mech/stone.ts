// A mechanic: stone. Stone lies on some land tiles; each stone in a city's territory gives that city +1 production.
import { mechanicOn } from '../base/helpers';
import { defineMechanic } from '../rules';
import type { GameState } from '../types';

/** production a stone gives the city whose land holds it */
export const STONE_PRODUCTION = 1;
export const stoneOn = (state: GameState) => mechanicOn(state, 'stone') && !!state.stones;
/** How many stones lie among these tiles (0 when the option is off). */
export function stonesIn(state: GameState, tiles: number[]): number {
  if (!stoneOn(state)) return 0;
  const at = new Set(state.stones);
  return tiles.filter(t => at.has(t)).length;
}
/** The production a city gets from the stone in its land. */
export const stoneProduction = (state: GameState, tiles: number[]) => stonesIn(state, tiles) * STONE_PRODUCTION;
defineMechanic({ id: 'stone', on: stoneOn });
