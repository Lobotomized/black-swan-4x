// A mechanic: civBuildings. Split from engine.ts; engine.ts re-exports everything.
import { FOOD_PASSIVE } from '../base/effects';
import { mechanicOn } from '../base/helpers';
import { cityTiles, territory } from '../base/world';
import { cityCitizens, populationOn, tileGold } from '../mech/population';
import { CIV_CAPITAL_SCIENCE, civTechOn } from '../mech/science';
import { civWondersOn } from '../mech/wonders';
import { defineMechanic } from '../rules';
import { type City, GOLD_CAPITAL, GOLD_PER_CITY, type GameState } from '../types';

/** Civ 5 buildings: the cities' buildings are a fixed set by era with Civ 5's numbers. */
export const civBuildingsOn = (state: GameState) => mechanicOn(state, 'civBuildings');
export type CivBKey = 'prod' | 'prodPct' | 'sci' | 'sciPerPop' | 'sciPct' | 'goldPct' | 'faith' | 'happy' | 'defense' | 'keep';
/** Civ 6 buildings and wonders carry the same numbers */
export const civ6BuildingsOn = (state: GameState) => mechanicOn(state, 'civ6Buildings');
export const civ6WondersOn = (state: GameState) => mechanicOn(state, 'civ6Wonders');
export const civFactsOn = (state: GameState) => civBuildingsOn(state) || civWondersOn(state) || civ6BuildingsOn(state) || civ6WondersOn(state);
export function civB(state: GameState, c: City, key: CivBKey): number {
  if (!civFactsOn(state)) return 0;
  let n = 0;
  for (const b of c.buildings) n += state.content.buildings[b]?.civ?.[key] ?? 0;
  return n;
}
/** Natural wonders: production the marvel verb adds to this city (its buildings, and the gifts of nearby wonders). */
export function marvelOf(state: GameState, c: City): number {
  if (!state.settings.mechanics?.naturalWonders) return 0;
  let n = 0;
  for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b]?.effects ?? [], 'marvel')) if (e.action.kind === 'marvel') n += e.action.amount;
  return n;
}
// Civ 5 buildings and wonders: their science and gold
defineMechanic({
  id: 'civFacts', on: civFactsOn,
  hooks: {
    thought: { order: 200, run: (state, p, cities, add) => {
      const c = state.content;
      for (const city of cities) {
        // science per citizen, flat, and a percent of the city's own science
        const size = Math.max(1, city.size ?? 1);
        const flat = civB(state, city, 'sci') + Math.floor(size * civB(state, city, 'sciPerPop'));
        const own = (civTechOn(state) ? size + (city.capital ? CIV_CAPITAL_SCIENCE : 0) : state.settings.cityPonderPower) + city.buildings.reduce((s, b) => s + c.buildings[b].ponderPower, 0) + flat;
        add('libraries and schools', flat);
        add('universities and labs', Math.floor(own * civB(state, city, 'sciPct') / 100));
      }
    } },
    // markets and banks add a share of what each city makes
    goldIncome: { order: 200, run: (state, p, cities, add) => {
      const terr = territory(state);
      add('markets and banks', cities.reduce((s, c) => {
        const pct = civB(state, c, 'goldPct');
        if (!pct) return s;
        const tiles = state.land && populationOn(state) ? cityCitizens(state, c, cityTiles(state, c, terr)).worked.reduce((m, t) => m + tileGold(state, t, c.owner), 0) : 0;
        const flat = c.buildings.reduce((m, b) => m + FOOD_PASSIVE(state, state.content.buildings[b].effects, 'coin').reduce((x, e) => x + (e.action.kind === 'coin' ? e.action.amount : 0), 0), 0);
        return s + Math.floor((GOLD_PER_CITY + (c.capital ? GOLD_CAPITAL : 0) + tiles + flat) * pct / 100);
      }, 0));
    } },
  },
});
