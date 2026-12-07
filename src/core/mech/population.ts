// A mechanic: population. Split from engine.ts; engine.ts re-exports everything.
import { FOOD_PASSIVE } from '../base/effects';
import { event, mechanicOn } from '../base/helpers';
import { cityTiles, territory } from '../base/world';
import { amenitiesOn, cityAmenities } from '../mech/amenities';
import { civB } from '../mech/civBuildings';
import { civFoodOn } from '../mech/civFood';
import { civGrowthOn } from '../mech/civGrowth';
import { civWorkAt } from '../mech/civWorks';
import { VERY_UNHAPPY, happinessOf, happinessOn } from '../mech/happiness';
import { cityHousing, housingOn } from '../mech/housing';
import { defineMechanic } from '../rules';
import { type City, type CityFocus, type GameState, LAND_YIELD } from '../types';

// ---------------------------------------------------------------- Population
// Cities grow in size from Food. Each citizen works one tile of the city's land (Food and production from
// its terrain) or a building (a specialist: ponder power). Citizens eat; a surplus grows the city, a
// shortage shrinks it. What the citizens favour (the city's focus) decides which tiles they pick.
export const populationOn = (state: GameState) => mechanicOn(state, 'population');
export const TILE_YIELD: Record<string, [number, number]> = { plains: [2, 0], forest: [1, 1], hills: [0, 2], mountains: [0, 1], desert: [0, 1], water: [2, 0] };
export const CITIZEN_EATS = 2;
export const SPECIALIST_PONDER = 2;
/** Food and production one citizen gets from working a tile (a Food deposit adds Food, a resource adds production). */
export function tileYield(state: GameState, t: number, owner?: number): { food: number; prod: number } {
  const [f, p] = state.land ? LAND_YIELD[state.land[t]] : TILE_YIELD[state.terrain[t]] ?? [0, 0];
  const w = civWorkAt(state, t, owner);
  // Natural disasters: land made richer by floods and eruptions
  const rich = state.fertile?.[t];
  return { food: f + ((state.foodDeposits?.[t] ?? 0) > 0 ? 1 : 0) + (w?.food ?? 0) + (rich?.food ?? 0), prod: p + (state.deposits[t] ? 1 : 0) + (w?.prod ?? 0) + (rich?.prod ?? 0) };
}
/** Kinds of land: gold a citizen gets from working this tile (coast, ocean, oases). */
export const tileGold = (state: GameState, t: number, owner?: number) => (state.land ? LAND_YIELD[state.land[t]][2] : 0) + (civWorkAt(state, t, owner)?.gold ?? 0);
export const growthNeed = (size: number, state?: GameState) => state && civGrowthOn(state) ? Math.floor(15 + 6 * (size - 1) + Math.pow(size - 1, 1.8)) : 6 + 4 * size;
export interface Citizens { size: number; worked: number[]; specialists: number; idle: number; food: number; prod: number; eats: number; net: number; grow: number; growth: number; need: number; focus: CityFocus }
/** Where a city's citizens work and what they make (the city centre works itself: 2 Food, 1 production). */
export function cityCitizens(state: GameState, c: City, tiles: number[]): Citizens {
  const size = Math.max(1, c.size ?? 1), focus = c.focus ?? 'balanced';
  let grow = 0;
  for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b].effects, 'grow')) if (e.action.kind === 'grow') grow += e.action.amount;
  const eats = size * CITIZEN_EATS;
  let food = 2 + grow, prod = 1, specialists = 0, idle = 0;
  const slots = c.buildings.length;
  const open = tiles.filter(t => t !== c.tile).map(t => ({ t, ...tileYield(state, t, c.owner) }));
  const worked: number[] = [];
  for (let i = 0; i < size; i++) {
    const net = food - eats;
    const hungry = net < 0 || (focus === 'balanced' && net < 2) || focus === 'food';
    if (focus === 'knowledge' && !hungry && specialists < slots) { specialists++; continue; }
    let best = -1, bestScore = -1;
    open.forEach((o, j) => {
      const s = hungry ? o.food * 3 + o.prod : o.prod * 3 + o.food;
      if (s > bestScore) { bestScore = s; best = j; }
    });
    if (best >= 0 && bestScore > 0) { const o = open.splice(best, 1)[0]; worked.push(o.t); food += o.food; prod += o.prod; }
    else if (specialists < slots) specialists++;
    else idle++;
  }
  return { size, worked: worked.sort((a, b) => a - b), specialists, idle, food, prod, eats, net: food - eats, grow, growth: c.growth ?? 0, need: growthNeed(size, state), focus };
}
/** Housing and Amenities: what of a city's Food surplus goes to growth (all of it when both are off). */
export function growthShare(state: GameState, c: City, terr = territory(state)): { pct: number; why: string } {
  let pct = 100, why = '';
  if (housingOn(state)) {
    const h = cityHousing(state, c, terr).total, size = Math.max(1, c.size ?? 1);
    if (size >= h) { pct = 0; why = `no room: housing ${h}`; }
    else if (size >= h - 1) { pct = 50; why = `nearly out of housing (${h})`; }
  }
  if (amenitiesOn(state)) {
    const m = cityAmenities(state, c, terr).mood;
    if (m === 'unrest') { pct = 0; why = why || 'unrest'; }
    else if (m === 'displeased') { pct = Math.min(pct, 50); why = why || 'displeased'; }
  }
  return { pct, why };
}
/** Phase 4: every city stores its Food surplus and grows (or shrinks when it goes hungry). */
export function growCities(state: GameState, terr: Int32Array) {
  for (const c of Object.values(state.cities).sort((a, b) => a.id - b.id)) {
    const k = cityCitizens(state, c, cityTiles(state, c, terr));
    c.size = k.size;
    const net = k.net > 0 && (housingOn(state) || amenitiesOn(state)) ? Math.floor(k.net * growthShare(state, c, terr).pct / 100) : k.net;
    // Empire-wide happiness: an unhappy realm's cities grow at half the pace
    const mood = happinessOn(state) && net > 0 ? happinessOf(state, c.owner, terr).total : 0;
    const sad = mood < 0;
    // Civ 5 food: unhappy, a quarter of the pace (very unhappy: none); a city training a Settler puts its surplus into it
    const grow = civFoodOn(state) && net > 0 ? (c.build === `unit:${state.content.settler}` || mood <= VERY_UNHAPPY ? 0 : sad ? Math.floor(net / 4) : net) : sad ? Math.floor(net / 2) : net;
    c.growth = (c.growth ?? 0) + grow;
    if (c.growth >= k.need) {
      c.size++; c.growth = (civGrowthOn(state) ? c.growth - k.need : 0) + Math.floor(k.need * Math.min(90, civB(state, c, 'keep')) / 100);
      event(state, 'growth', `${c.name} grew to size ${c.size}.`, [c.owner], c.tile, { city: c.id });
    } else if (c.growth < 0) {
      c.growth = 0;
      if (c.size > 1) { c.size--; event(state, 'growth', `${c.name} went hungry and shrank to size ${c.size}.`, [c.owner], c.tile, { city: c.id }); }
    }
  }
}
defineMechanic({
  id: 'population', on: populationOn,
  hooks: {
    afterYields: { order: 800, run: growCities },
    thought: { order: 500, run: (state, p, cities, add) => {
      const terr = territory(state);
      const n = cities.reduce((s, city) => s + cityCitizens(state, city, cityTiles(state, city, terr)).specialists, 0);
      if (n) add(`${n} ${n === 1 ? 'specialist' : 'specialists'}`, n * SPECIALIST_PONDER);
    } },
    // with kinds of land: the gold of the tiles citizens work
    goldIncome: { order: 300, run: (state, p, cities, add) => {
      if (!state.land) return;
      const terr = territory(state);
      add('worked tiles', cities.reduce((s, c) => s + cityCitizens(state, c, cityTiles(state, c, terr)).worked.reduce((m, t) => m + tileGold(state, t, c.owner), 0), 0));
    } },
  },
});
