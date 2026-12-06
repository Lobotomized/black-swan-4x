// A mechanic: civWorks. Split from engine.ts; engine.ts re-exports everything.
import { gridOf, mechanicOn } from '../base/helpers';
import { CIV_TECH_YIELDS, civTechId, civTechYieldsOn } from '../mech/civTechYields';
import { worksOn } from '../mech/works';
import type { GameState } from '../types';

/** Civ 5 improvements: what the work on this tile adds to its yield (undefined when there is none, or the option is off). */
export const civWorksOn = (state: GameState) => mechanicOn(state, 'civWorks') && worksOn(state);
export function civWorkAt(state: GameState, t: number, owner?: number): { food?: number; prod?: number; gold?: number } | undefined {
  if (!state.works || !state.settings.mechanics?.civWorks) return undefined;
  const id = state.works[t];
  const base = id ? state.content.works?.[id]?.civ : undefined;
  if (!base || owner === undefined || !civTechYieldsOn(state)) return base;
  const p = state.players[owner], name = state.content.works![id].name, out = { ...base };
  for (const y of CIV_TECH_YIELDS) {
    if (y.work !== name || !p?.known.includes(civTechId(state, y.tech) ?? '')) continue;
    if (y.water !== undefined && gridOf(state).neighbors(t).some(n => state.terrain[n] === 'water') !== y.water) continue;
    out.food = (out.food ?? 0) + (y.food ?? 0); out.prod = (out.prod ?? 0) + (y.prod ?? 0); out.gold = (out.gold ?? 0) + (y.gold ?? 0);
  }
  return out;
}
