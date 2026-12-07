// A mechanic: the Starter tree (a Prebuilt skill for new players). Its content is made in src/gen/startertree.ts;
// here are its rules: the flat production of its buildings (the Market).
import { mechanicOn } from '../base/helpers';
import { defineMechanic } from '../rules';
import type { City, GameState } from '../types';

/** Starter tree: the knowledge tree is the 12 hand-made discoveries. */
export const starterTreeOn = (state: GameState) => mechanicOn(state, 'starterTree');
/** Production the city's buildings add each turn (the Starter tree's Market). */
export const buildingProd = (state: GameState, c: City) => c.buildings.reduce((n, b) => n + (state.content.buildings[b]?.prod ?? 0), 0);

defineMechanic({ id: 'starterTree', on: starterTreeOn, mods: { cityOutput: { order: 450, apply: (state, prod, c) => prod + buildingProd(state, c) } } });
