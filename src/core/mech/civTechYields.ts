// A mechanic: civTechYields. Split from engine.ts; engine.ts re-exports everything.
import { mechanicOn } from '../base/helpers';
import type { GameState } from '../types';

/**
 * Civ 5 tech yields (with the Civ 5 tech tree and Civ 5 improvements): techs that raise an improvement's yield, as in Civ 5.
 * Civil Service: +1 Food on farms by fresh water (here: next to water); Fertilizer: +1 Food on the other farms;
 * Economics: +1 Gold on trading posts; Steam Power: +1 production on lumber mills.
 */
export const CIV_TECH_YIELDS: { tech: string; work: string; food?: number; prod?: number; gold?: number; water?: boolean }[] = [
  { tech: 'Civil Service', work: 'Farm', food: 1, water: true },
  { tech: 'Fertilizer', work: 'Farm', food: 1, water: false },
  { tech: 'Economics', work: 'Trading Post', gold: 1 },
  { tech: 'Steam Power', work: 'Lumber Mill', prod: 1 },
];
export const civTechYieldsOn = (state: GameState) => mechanicOn(state, 'civTechYields') && !!state.content.knowledge.cv0?.model;
export const civTechIds = new WeakMap<object, Map<string, string>>();
/** Civ 5 tech tree: the discovery that stands for a Civ 5 tech (by its Civ 5 name). */
export function civTechId(state: GameState, model: string): string | undefined {
  let m = civTechIds.get(state.content);
  if (!m) civTechIds.set(state.content, m = new Map(Object.values(state.content.knowledge).filter(k => k.model).map(k => [k.model!, k.id])));
  return m.get(model);
}
