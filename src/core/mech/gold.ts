// A mechanic: gold. Split from engine.ts; engine.ts re-exports everything.
import { killUnit } from '../base/combat';
import { buildCost, buildResources } from '../base/costs';
import { event, gridOf, mechanicOn } from '../base/helpers';
import { citiesOf, cityTiles, territory, unitsOf } from '../base/world';
import { civDeficitOn, disbandable, payDeficit } from '../mech/civDeficit';
import { civUpkeepOn } from '../mech/civUpkeep';
import { foodOn, foodSpare, typeFood } from '../mech/food';
import { defineMechanic, runHooks } from '../rules';
import { type City, GOLD_CAPITAL, GOLD_PER_CITY, GOLD_PER_PRODUCTION, type GameState, type PlayerState } from '../types';

// ---------------------------------------------------------------- Gold
// Cities make gold each turn (the capital more; buildings and effects with the coin verb add to it). Units and
// buildings cost upkeep. A realm whose treasury would run dry disbands units until it can pay. Gold buys what a
// city is building (not a wonder), finished this turn, and tiles next to a city's land.
export const goldOn = (state: GameState) => mechanicOn(state, 'gold');
export interface GoldPart { label: string; amount: number }
/** Gold a unit costs each turn: founders nothing, the rest 1 (2 from tier 3). */
export function unitUpkeep(state: GameState, typeId: string): number {
  const d = state.content.units[typeId];
  if (!d || d.monster || d.canFound) return 0;
  return d.tier >= 3 ? 2 : 1;
}
/**
 * Gold all of a realm's units cost each turn. Without Civ 5 upkeep: the sum of each unit's cost.
 * With it: the first freeUnits units that cost gold are free; past them, 1 gold a unit plus 1 for every 4 of them,
 * times (100 + turn)% (rounded down), so a few early units cost nothing and a big army grows dear.
 */
export function unitsUpkeep(state: GameState, pid: number, units = unitsOf(state, pid)): number {
  const paying = units.filter(u => unitUpkeep(state, u.type) > 0);
  if (!civUpkeepOn(state)) return paying.reduce((n, u) => n + unitUpkeep(state, u.type), 0);
  const paid = Math.max(0, paying.length - (state.settings.freeUnits ?? 2));
  return Math.floor((paid + Math.floor(paid / 4)) * (100 + state.turn) / 100);
}
/** Gold a building costs each turn: the first tier and wonders nothing, the rest 1. */
export function buildingUpkeep(state: GameState, id: string): number {
  const d = state.content.buildings[id];
  return !d || d.wonder || d.tier < 2 ? 0 : 1;
}
/** Gold per turn: income and upkeep, and where each comes from. */
export function goldBreakdown(state: GameState, p: PlayerState): { income: GoldPart[]; upkeep: GoldPart[]; net: number } {
  const cities = citiesOf(state, p.id), income: GoldPart[] = [], upkeep: GoldPart[] = [];
  if (cities.length) income.push({ label: `${cities.length} ${cities.length === 1 ? 'city' : 'cities'}`, amount: cities.length * GOLD_PER_CITY });
  if (cities.some(c => c.capital)) income.push({ label: 'the capital', amount: GOLD_CAPITAL });
  // buildings and abilities, markets, worked tiles, trade, faith, roads, city-states: see the hooks at the end
  runHooks(state, 'goldIncome', p, cities, (label, n) => { if (n) income.push({ label, amount: n }); });
  const units = unitsUpkeep(state, p.id);
  if (units) upkeep.push({ label: civUpkeepOn(state) ? `units (${state.settings.freeUnits ?? 2} free)` : 'units', amount: units });
  const blds = cities.reduce((n, c) => n + c.buildings.reduce((m, b) => m + buildingUpkeep(state, b), 0), 0);
  if (blds) upkeep.push({ label: 'buildings', amount: blds });
  const net = income.reduce((n, x) => n + x.amount, 0) - upkeep.reduce((n, x) => n + x.amount, 0);
  return { income, upkeep, net };
}
/** Gold to buy what this city is building now (null: it can't be bought). */
export function buyPrice(state: GameState, c: City, build = c.build): number | null {
  if (!build) return null;
  const [kind, id] = build.split(':');
  if (kind === 'building' && state.content.buildings[id]?.wonder) return null;
  // Districts: never bought (as in Civ 6)
  if (kind === 'district') return null;
  const left = Math.max(0, buildCost(state, c, build) - (build === c.build ? c.progress : 0));
  return left ? Math.max(1, Math.ceil(left * GOLD_PER_PRODUCTION)) : null;
}
/** Why this city can't buy what it is building now; '' if it can. */
export function buyProblem(state: GameState, c: City, terr = territory(state)): string {
  const p = state.players[c.owner];
  if (!goldOn(state)) return 'gold is off';
  if (!c.build) return 'nothing to buy';
  const price = buyPrice(state, c);
  if (price === null) return c.build.startsWith('building:') && state.content.buildings[c.build.split(':')[1]]?.wonder ? 'wonders cannot be bought' : 'already done';
  const missing = Object.entries(buildResources(state, c.build)).filter(([r, n]) => (p.resources[r] ?? 0) < n);
  if (missing.length) return `needs ${missing.map(([r, n]) => `${n} ${state.content.resources[r]?.name ?? r}`).join(', ')}`;
  if (c.build.startsWith('unit:')) {
    const id = c.build.split(':')[1];
    if (foodOn(state) && foodSpare(state, c.owner, terr) < typeFood(state, id)) return 'not enough spare Food';
  }
  if ((p.gold ?? 0) < price) return `costs ${price} gold`;
  return '';
}
/** Tiles this city could buy, with their price: next to its land, within 2 of its reach, and no one's. */
export function buyableTiles(state: GameState, c: City, terr = territory(state)): Record<number, number> {
  const grid = gridOf(state), own = new Set(cityTiles(state, c, terr)), out: Record<number, number> = {};
  const n = c.bought?.length ?? 0;
  for (const t of grid.within(c.tile, c.radius + 2)) {
    if (terr[t] !== -1 || own.has(t) || !grid.neighbors(t).some(x => own.has(x))) continue;
    out[t] = 10 + 6 * Math.max(1, grid.distance(c.tile, t) - c.radius) + 4 * n;
  }
  return out;
}
/** Buy a tile for this city's land, if it is for sale and the realm can pay. Returns whether it was bought. */
export function buyTile(state: GameState, p: PlayerState, c: City, tile: number): boolean {
  const price = buyableTiles(state, c)[tile];
  if (price === undefined || (p.gold ?? 0) < price) return false;
  p.gold = (p.gold ?? 0) - price;
  (c.bought ??= []).push(tile);
  event(state, 'gold', `${c.name} bought a tile for ${price} gold.`, [p.id], tile, { city: c.id, tile });
  return true;
}
/** Pay upkeep; when the treasury can't, disband units (the costliest first) until it can (with Civ 5 deficit, see payDeficit). */
export function payGold(state: GameState, p: PlayerState) {
  const gb = goldBreakdown(state, p);
  p.gold = (p.gold ?? 0) + gb.net;
  if (civDeficitOn(state)) return payDeficit(state, p);
  const lost: string[] = [];
  while (p.gold < 0) {
    const u = disbandable(state, p);
    if (!u) break;
    const before = unitsUpkeep(state, p.id);
    lost.push(state.content.units[u.type].name);
    killUnit(state, u);
    p.gold += before - unitsUpkeep(state, p.id);
  }
  if (p.gold < 0) p.gold = 0;
  if (lost.length) event(state, 'gold', `${p.name} could not pay its upkeep: ${lost.length === 1 ? `a ${lost[0]} was` : `${lost.length} units were`} disbanded.`, [p.id], undefined, { disbanded: lost.length });
}
defineMechanic({ id: 'gold', on: goldOn, hooks: { realmYields: { order: 300, run: (state, p) => { if (!p.wild) payGold(state, p); } } } });
