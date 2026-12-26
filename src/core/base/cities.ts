// The core game: cities. Split from engine.ts; engine.ts re-exports everything.
import { FOOD_PASSIVE } from '../base/effects';
import { isWater } from '../base/helpers';
import { rulerProduction } from '../mech/characters';
import { rulerIndustry } from '../mech/schoolDynasty';
import { civ6BuildingsOn, civB, civBuildingsOn, marvelOf } from '../mech/civBuildings';
import { cityCitizens, populationOn } from '../mech/population';
import { mapResourceProduction } from '../mech/mapResources';
import { cityExtras, extraOf, neighbourhoodOn, worksOn } from '../mech/works';
import { applyMods } from '../rules';
import type { City, GameState } from '../types';

export function cityProduction(state: GameState, c: City, tiles: number[]): number {
  if (populationOn(state)) {
    let prod = state.settings.cityBaseProduction + cityCitizens(state, c, tiles).prod;
    if (worksOn(state) || neighbourhoodOn(state)) prod += extraOf(cityExtras(state, c, tiles), 'production');
    return prod + marvelOf(state, c) + rulerProduction(state, c) + rulerIndustry(state, c) + civB(state, c, 'prod') + mapResourceProduction(state, tiles);
  }
  const land = tiles.filter(t => !isWater(state, t)).length;
  const water = tiles.length - land;
  let prod = state.settings.cityBaseProduction //+ Math.floor(land / 3) + Math.floor(water / 4);
  for (const b of c.buildings) { const w = state.content.buildings[b].waterProduction; if (w) prod += Math.floor(water / w); }
  if (worksOn(state) || neighbourhoodOn(state)) prod += extraOf(cityExtras(state, c, tiles), 'production');
  return prod + marvelOf(state, c) + rulerProduction(state, c) + rulerIndustry(state, c) + civB(state, c, 'prod') + mapResourceProduction(state, tiles);
}
/** What a city adds to its build each turn: its production, amplified (just its production when the option is off). */
export function cityOutput(state: GameState, c: City, tiles: number[]): number {
  // trade routes, faith, city-states, Civ 5 food, happiness, amenities, the production amplifier: see the hooks at the end
  return applyMods(state, 'cityOutput', cityProduction(state, c, tiles), c);
}
/** Building slots a city has: the match's number (a start-menu option), plus what its buildings and its realm's abilities
 * add (the buildingSlots verb), never below 0. Civ 5/6 buildings: no limit. */
export function buildingSlotsOf(state: GameState, c: City): number {
  if (civBuildingsOn(state) || civ6BuildingsOn(state)) return Infinity;
  let n = state.settings.buildingSlots;
  for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b]?.effects ?? [], 'buildingSlots')) if (e.action.kind === 'buildingSlots') n += e.action.amount;
  const p = state.players[c.owner];
  if (p) for (const e of FOOD_PASSIVE(state, p.globalEffects, 'buildingSlots')) if (e.action.kind === 'buildingSlots') n += e.action.amount;
  return Math.max(0, n);
}
/** Building slots a city has used (wonders take none). */
export function slotsUsed(state: GameState, c: City): number {
  return c.buildings.filter(b => !state.content.buildings[b]?.wonder).length;
}
