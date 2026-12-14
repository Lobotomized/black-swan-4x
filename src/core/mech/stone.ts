// A mechanic: stone. Stone lies on some land tiles; each stone in a city's territory gives that city +1 production.
// It is one of the map resources (src/core/mech/mapResources.ts), which place it, count it and give its production.
import { defineMechanic } from '../rules';
import type { GameState } from '../types';
import { mapResourceOn, mapResourcesIn } from './mapResources';

/** production a stone gives the city whose land holds it */
export const STONE_PRODUCTION = 1;
export const stoneOn = (state: GameState) => mapResourceOn(state, 'stone');
/** How many stones lie among these tiles (0 when the option is off). */
export const stonesIn = (state: GameState, tiles: number[]) => mapResourcesIn(state, 'stone', tiles);
defineMechanic({ id: 'stone', on: stoneOn });
