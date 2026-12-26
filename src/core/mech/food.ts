// A mechanic: food. Split from engine.ts; engine.ts re-exports everything.
import { killUnit } from '../base/combat';
import { FOOD_PASSIVE } from '../base/effects';
import { event, gridOf, unitAt } from '../base/helpers';
import { atWar } from '../base/movement';
import { withRng } from '../base/random';
import { citiesOf, cityTiles, passives, territory, unitsOf } from '../base/world';
import { charactersOn, rulerOf } from '../mech/characters';
import { civFoodOn } from '../mech/civFood';
import { cityExtras, extraOf, neighbourhoodOn, worksOn } from '../mech/works';
import { defineMechanic } from '../rules';
import { standsFree } from '../mech/civilians';
import type { City, GameState, Unit } from '../types';
import { bonusFood } from './treeBonuses';

// ---------------------------------------------------------------- Food
// One universal resource on top of the generated ones. Food is a limit, not a stockpile: cities, the
// land they hold, granaries and some effects raise it; every city and every unit eats from it.

export interface FoodPart { label: string; amount: number }
/** Is the Food mechanic in play? (older saves have no flag: on) */
export const foodOn = (state: GameState) => state.settings.mechanics?.food !== false && !civFoodOn(state);
/** Without Food: the old supply limit, 4 units per city plus 2. */
export function supplyCap(state: GameState, pid: number): number {
  return citiesOf(state, pid).length * (state.settings.unitsPerCity ?? 4) + 2;
}
/** Food deposits a city works: those in its territory that still hold some harvest. */
export function cityFoodDeposits(state: GameState, c: City, terr = territory(state)): number[] {
  return cityTiles(state, c, terr).filter(t => (state.foodDeposits?.[t] ?? 0) > 0);
}
/** Food a city gives its realm: base, its Food deposits, buildings; sieges take some away. */
export function cityFood(state: GameState, c: City, terr = territory(state)): { base: number; land: number; buildings: number; nearby: number; siege: number; total: number } {
  const st = state.settings;
  const land = cityFoodDeposits(state, c, terr).length * st.foodPerDeposit;
  let buildings = 0;
  for (const b of c.buildings) {
    const def = state.content.buildings[b];
    buildings += def.produces.food ?? 0;
    for (const e of FOOD_PASSIVE(state, def.effects, 'harvest')) if (e.action.kind === 'harvest') buildings += e.action.amount;
  }
  let siege = 0;
  for (const n of gridOf(state).neighbors(c.tile)) {
    const u = unitAt(state, n);
    if (!u || !atWar(state, u.owner, c.owner)) continue;
    for (const a of passives(state, u, 'siege')) if (a.kind === 'siege') siege += a.amount;
  }
  // works and neighbourhood bonuses
  const nearby = worksOn(state) || neighbourhoodOn(state) ? extraOf(cityExtras(state, c, cityTiles(state, c, terr)), 'food') : 0;
  const gross = st.foodPerCity + land + buildings + nearby;
  return { base: st.foodPerCity, land, buildings, nearby, siege: Math.min(siege, gross), total: Math.max(0, gross - siege) };
}
/** Everything that adds to (or takes from) a realm's Food limit. */
export function foodBreakdown(state: GameState, pid: number, terr = territory(state)): { cap: number; parts: FoodPart[] } {
  const p = state.players[pid];
  const c = state.content;
  const parts: FoodPart[] = [];
  const cities = citiesOf(state, pid);
  let base = 0, land = 0, bld = 0, near = 0, siege = 0;
  for (const city of cities) { const f = cityFood(state, city, terr); base += f.base; land += f.land; bld += f.buildings; near += f.nearby; siege += f.siege; }
  if (cities.length) parts.push({ label: `${cities.length} ${cities.length === 1 ? 'city' : 'cities'}`, amount: base });
  if (land) parts.push({ label: 'Food deposits worked', amount: land });
  if (bld) parts.push({ label: 'Buildings', amount: bld });
  if (near) parts.push({ label: worksOn(state) ? 'Works and neighbourhoods' : 'Neighbourhoods', amount: near });
  if (siege) parts.push({ label: 'Cities under siege', amount: -siege });
  const group = new Map<string, number>();
  const addG = (label: string, n: number) => { if (n) group.set(label, (group.get(label) ?? 0) + n); };
  const byType = new Map<string, number>();
  for (const u of unitsOf(state, pid)) for (const a of passives(state, u, 'harvest')) if (a.kind === 'harvest') byType.set(u.type, (byType.get(u.type) ?? 0) + a.amount);
  for (const [t, n] of [...byType].sort()) addG(c.units[t].name, n);
  for (const e of FOOD_PASSIVE(state, p.globalEffects, 'harvest')) if (e.action.kind === 'harvest') addG(e.name, e.action.amount);
  bonusFood(state, p, addG);
  for (const m of p.foodMods ?? []) if (m.until === 0 || m.until >= state.turn) addG(m.until ? `${m.source} (until turn ${m.until})` : m.source, m.amount);
  const ruler = charactersOn(state) ? rulerOf(state, p) : undefined;
  if (ruler) addG(`${ruler.name}'s Stewardship`, Math.floor(ruler.stats[3] / 3));
  for (const [label, amount] of group) parts.push({ label, amount });
  return { cap: Math.max(0, parts.reduce((s, x) => s + x.amount, 0)), parts };
}
export const foodCap = (state: GameState, pid: number, terr = territory(state)) => foodBreakdown(state, pid, terr).cap;
/** Food a unit type eats. */
export function typeFood(state: GameState, typeId: string): number {
  return state.content.units[typeId].food ?? 1;
}
/** Food this unit eats right now. Summoned units are free; foragers eat nothing outside your territory. */
export function unitFood(state: GameState, u: Unit, terr = territory(state)): number {
  if (u.expires !== undefined) return 0;
  if (passives(state, u, 'forage').length) {
    const cid = terr[u.tile];
    if (cid < 0 || state.cities[cid]?.owner !== u.owner) return 0;
  }
  return typeFood(state, u.type);
}
/** Capitals never starve. */
export const cityCanStarve = (c: City) => !c.capital;
/** Food eaten: 1 per city plus what every unit eats. */
export function foodUsed(state: GameState, pid: number, terr = territory(state)): number {
  return citiesOf(state, pid).length + unitsOf(state, pid).reduce((s, u) => s + unitFood(state, u, terr), 0);
}
export const foodSpare = (state: GameState, pid: number, terr = territory(state)) => foodCap(state, pid, terr) - foodUsed(state, pid, terr);
/** Worked Food deposits lose a turn of harvest; spent ones vanish from the map. */
export function depleteFood(state: GameState, terr: Int32Array) {
  if (!state.foodDeposits) return;
  for (const c of Object.values(state.cities).sort((a, b) => a.id - b.id)) {
    for (const t of cityFoodDeposits(state, c, terr)) {
      state.foodDeposits[t] -= 1;
      if (state.foodDeposits[t] === 0) event(state, 'exhausted', `A Food deposit near ${c.name} is exhausted.`, [c.owner], t);
      else if (state.foodDeposits[t] === 5) event(state, 'exhausting', `A Food deposit near ${c.name} has 5 turns of harvest left.`, [c.owner], t);
    }
  }
}
/**
 * Hunger: a realm that eats more Food than it has loses one thing that eats each turn, chosen at random,
 * until it fits again: a unit that eats Food, or a city (not the capital) that eats more than it gives,
 * since starving a city that feeds you would only deepen the famine. A starved city is abandoned.
 */
export function starve(state: GameState) {
  const terr = territory(state);
  for (const p of state.players) {
    if (!p.alive || p.settling) continue; // still looking for a home: nothing starves yet
    const spare = foodSpare(state, p.id, terr);
    if (spare >= 0) continue;
    type Victim = { unit?: Unit; city?: City };
    const pool: Victim[] = [];
    for (const u of unitsOf(state, p.id)) if (standsFree(state, u) && unitFood(state, u, terr) > 0) pool.push({ unit: u });
    for (const c of citiesOf(state, p.id)) if (cityCanStarve(c) && cityFood(state, c, terr).total < 1) pool.push({ city: c });
    if (!pool.length) continue;
    pool.sort((a, b) => (a.unit?.id ?? a.city!.id) - (b.unit?.id ?? b.city!.id));
    const v = withRng(state, r => r.pick(pool));
    if (v.unit) {
      killUnit(state, v.unit);
      event(state, 'starve', `${p.name} has too little Food (${-spare} short): a ${state.content.units[v.unit.type].name} starved.`, [p.id], v.unit.tile);
    } else {
      const c = v.city!;
      delete state.cities[c.id];
      event(state, 'starve', `${p.name} has too little Food (${-spare} short): ${c.name} starved and was abandoned.`, [], c.tile, { city: c.id });
    }
  }
}
defineMechanic({ id: 'food', on: foodOn, hooks: { newTurn: { order: 700, run: state => { depleteFood(state, territory(state)); starve(state); } } } });
