// A mechanic: amenities. Split from engine.ts; engine.ts re-exports everything.
import { FOOD_PASSIVE } from '../base/effects';
import { mechanicOn } from '../base/helpers';
import { territory } from '../base/world';
import { resourceIncome } from '../base/yields';
import type { CityPart, Mood } from '../mech/housing';
import { populationOn } from '../mech/population';
import { defineMechanic, runHooks } from '../rules';
import type { City, GameState } from '../types';

export const amenitiesOn = (state: GameState) => mechanicOn(state, 'amenities');
/** Production change by mood, in percent. */
export const MOOD_PRODUCTION: Record<Mood, number> = { ecstatic: 20, happy: 10, content: 0, displeased: -15, unrest: -35 };
export function cityAmenities(state: GameState, c: City, terr = territory(state)): { have: number; need: number; parts: CityPart[]; mood: Mood } {
  const parts: CityPart[] = [{ label: c.capital ? 'the capital' : 'the city', amount: c.capital ? 2 : 1 }];
  const kinds = Object.values(resourceIncome(state, c.owner, terr)).filter(n => n > 0).length;
  if (kinds >= 3) parts.push({ label: `${kinds} kinds of resource`, amount: Math.floor(kinds / 3) });
  for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b]?.effects ?? [], 'delight')) if (e.action.kind === 'delight') parts.push({ label: state.content.buildings[b].name, amount: e.action.amount });
  const p = state.players[c.owner];
  if (p) for (const e of FOOD_PASSIVE(state, p.globalEffects, 'delight')) if (e.action.kind === 'delight') parts.push({ label: e.name || 'an ability', amount: e.action.amount });
  runHooks(state, 'cityParts', c, 'amenity', (label, amount) => { if (amount) parts.push({ label, amount }); });
  const have = parts.reduce((s, x) => s + x.amount, 0);
  const need = populationOn(state) ? Math.ceil(Math.max(1, c.size ?? 1) / 2) : 1 + Math.floor(c.buildings.filter(b => !state.content.buildings[b]?.wonder).length / 2);
  const d = have - need;
  const mood: Mood = d >= 3 ? 'ecstatic' : d >= 1 ? 'happy' : d === 0 ? 'content' : d >= -2 ? 'displeased' : 'unrest';
  return { have, need, parts, mood };
}
defineMechanic({ id: 'amenities', on: amenitiesOn, mods: { cityOutput: { order: 600, apply: (state, prod, c) => Math.max(0, Math.round(prod * (100 + MOOD_PRODUCTION[cityAmenities(state, c).mood]) / 100)) } } });
