// A mechanic: civEmbark. Split from engine.ts; engine.ts re-exports everything.
import { isWater, mechanicOn } from '../base/helpers';
import { civTechId } from '../mech/civTechYields';
import type { GameState, PlayerState, Unit } from '../types';

/**
 * Embarking (with the Civ 5 tech tree): as in Civ 5, once a realm knows Optics its land units may embark and move on
 * the water. Stepping between land and water ends the move; an embarked unit cannot attack, nor can a unit attack
 * across the shore, and it defends at a third of its strength.
 */
export const civEmbarkOn = (state: GameState) => mechanicOn(state, 'civEmbark') && !!state.content.knowledge.cv0?.model;
export function embarks(state: GameState, p: PlayerState): boolean {
  if (!civEmbarkOn(state)) return false;
  const id = civTechId(state, 'Optics');
  return !!id && p.known.includes(id);
}
/** Embarking: a land unit out on the water. */
export function embarked(state: GameState, u: Unit): boolean {
  return civEmbarkOn(state) && state.content.units[u.type]?.domain === 'land' && u.carriedBy === undefined && isWater(state, u.tile);
}
