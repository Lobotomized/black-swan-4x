// A mechanic: housing. Split from engine.ts; engine.ts re-exports everything.
import { FOOD_PASSIVE } from '../base/effects';
import { mechanicOn } from '../base/helpers';
import { cityTiles, isCoastal, territory } from '../base/world';
import { workAt, worksOn } from '../mech/works';
import { runHooks } from '../rules';
import type { City, GameState } from '../types';

// ---------------------------------------------------------------- Housing and Amenities
// Housing (with Population): each city houses so many citizens: 3, +2 by the water, plus what its buildings,
// the realm's abilities (the shelter verb) and the works on its land add. Growth halves one short of the cap
// and stops at it. Amenities: a city needs one for every two citizens (without Population: one, and one more
// for every two buildings); it has one of its own (the capital two), one for every three kinds of resource
// the realm gathers, and what buildings, wonders and abilities add (the delight verb). The balance sets its mood.
export const housingOn = (state: GameState) => mechanicOn(state, 'housing');
export interface CityPart { label: string; amount: number }
export function cityHousing(state: GameState, c: City, terr = territory(state)): { total: number; parts: CityPart[] } {
  const parts: CityPart[] = [{ label: 'the city', amount: 3 }];
  if (isCoastal(state, c, terr)) parts.push({ label: 'by the water', amount: 2 });
  for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b]?.effects ?? [], 'shelter')) if (e.action.kind === 'shelter') parts.push({ label: state.content.buildings[b].name, amount: e.action.amount });
  const p = state.players[c.owner];
  if (p) for (const e of FOOD_PASSIVE(state, p.globalEffects, 'shelter')) if (e.action.kind === 'shelter') parts.push({ label: e.name || 'an ability', amount: e.action.amount });
  if (worksOn(state)) { const n = cityTiles(state, c, terr).filter(t => workAt(state, t)).length; if (n) parts.push({ label: `${n} ${n === 1 ? 'work' : 'works'} on its land`, amount: n }); }
  runHooks(state, 'cityParts', c, 'housing', (label, amount) => { if (amount) parts.push({ label, amount }); });
  return { total: parts.reduce((s, x) => s + x.amount, 0), parts };
}
export type Mood = 'ecstatic' | 'happy' | 'content' | 'displeased' | 'unrest';
