// A mechanic: tradeRoutes. Split from engine.ts; engine.ts re-exports everything.
import { event, gridOf, mechanicOn } from '../base/helpers';
import { atWar } from '../base/movement';
import { citiesOf } from '../base/world';
import { goldOn } from '../mech/gold';
import { defineMechanic } from '../rules';
import type { City, GameState, PlayerState } from '../types';

// ---------------------------------------------------------------- Trade routes (optional)
// A city builds a caravan ('route:<city id>') for another city 3-10 tiles away, its own or a realm at peace with it; the
// route then runs for 30 turns. A route abroad brings its sender gold (production in the sending city without Gold),
// and the city it reaches half as much production; a route at home brings the city it reaches production.
export const tradeRoutesOn = (state: GameState) => mechanicOn(state, 'tradeRoutes');
export const TRADE_COST = 24, TRADE_TURNS = 30, TRADE_MIN = 3, TRADE_MAX = 10;
/** Civ 5 pace: Civilization V's own costs (a Settler 106 production, a caravan 75, research about three times dearer). */
export const civPaceOn = (state: GameState) => mechanicOn(state, 'civPace');
export const CIV_PACE_RESEARCH = 3.1, CIV_CARAVAN = 75;
export const tradeCost = (state: GameState) => civPaceOn(state) ? CIV_CARAVAN : TRADE_COST;
/** Civ 5 pace: what research and pondering cost, times this. */
export const paceMul = (state: GameState) => civPaceOn(state) ? CIV_PACE_RESEARCH : 1;
/** How many routes a realm can run at once: one, and one more for every two cities. */
export const routeSlots = (state: GameState, pid: number) => tradeRoutesOn(state) ? 1 + Math.floor(citiesOf(state, pid).length / 2) : 0;
export const routesOf = (state: GameState, pid: number) => (state.routes ?? []).filter(r => r.owner === pid);
/** What a route brings each turn: 1, one more for every three tiles, and one more abroad. */
export function routeYield(state: GameState, from: City, to: City): number {
  return 1 + Math.floor(gridOf(state).distance(from.tile, to.tile) / 3) + (from.owner !== to.owner ? 1 : 0);
}
/** Why city c can't send a caravan to that city; null if it can. */
export function routeProblem(state: GameState, p: PlayerState, c: City, to: number): string | null {
  const t = state.cities[to];
  if (!tradeRoutesOn(state) || !t || t.id === c.id || p.minor) return 'unknown';
  const o = state.players[t.owner];
  if (!o?.alive || o.wild || !p.explored[t.tile]) return 'unknown';
  if (t.owner !== p.id && atWar(state, p.id, t.owner)) return `you are at war with ${o.name}`;
  const d = gridOf(state).distance(c.tile, t.tile);
  if (d < TRADE_MIN) return 'too close (a route needs 3 tiles or more)';
  if (d > TRADE_MAX) return 'too far (a route runs 10 tiles at most)';
  if (routesOf(state, p.id).some(r => r.from === c.id)) return 'this city already runs a route';
  const used = routesOf(state, p.id).length + citiesOf(state, p.id).filter(x => x.id !== c.id && x.build?.startsWith('route:')).length;
  const slots = routeSlots(state, p.id);
  if (used >= slots) return `all ${slots} of your trade routes are taken`;
  return null;
}
/** The cities this one could send a caravan to (nearest first). */
export function routeTargets(state: GameState, p: PlayerState, c: City): City[] {
  if (!tradeRoutesOn(state)) return [];
  const g = gridOf(state);
  return Object.values(state.cities).filter(t => t.id !== c.id && p.explored[t.tile] && !state.players[t.owner]?.wild && g.distance(c.tile, t.tile) >= TRADE_MIN && g.distance(c.tile, t.tile) <= TRADE_MAX && !(t.owner !== p.id && atWar(state, p.id, t.owner)))
    .sort((a, b) => g.distance(c.tile, a.tile) - g.distance(c.tile, b.tile) || a.id - b.id);
}
/** Production a city gains from routes this turn. */
export function routeProduction(state: GameState, c: City): number {
  let n = 0;
  for (const r of state.routes ?? []) {
    const from = state.cities[r.from], to = state.cities[r.to];
    if (!from || !to) continue;
    const abroad = from.owner !== to.owner, y = routeYield(state, from, to);
    if (r.from === c.id && abroad && !goldOn(state)) n += y;
    if (r.to === c.id) n += abroad ? Math.floor(y / 2) : y;
  }
  return n;
}
/** Gold a realm gains from its routes abroad (with Gold on). */
export function routeGold(state: GameState, pid: number): number {
  if (!goldOn(state)) return 0;
  return routesOf(state, pid).reduce((s, r) => { const from = state.cities[r.from], to = state.cities[r.to]; return s + (from && to && from.owner !== to.owner ? routeYield(state, from, to) : 0); }, 0);
}
/** Routes end when their time is up, when either city changes hands or falls, or when the two realms go to war. */
export function updateRoutes(state: GameState) {
  if (!state.routes?.length) return;
  state.routes = state.routes.filter(r => {
    const from = state.cities[r.from], to = state.cities[r.to];
    const why = !from || !to ? 'a city on it is gone' : from.owner !== r.owner ? `${from.name} changed hands` : to.owner !== r.owner && atWar(state, r.owner, to.owner) ? 'war closed it' : state.turn >= r.until ? 'its time is up' : '';
    if (why) event(state, 'trade', `The trade route${from && to ? ` from ${from.name} to ${to.name}` : ''} has ended: ${why}.`, [r.owner], from?.tile);
    return !why;
  });
}
defineMechanic({
  id: 'tradeRoutes', on: tradeRoutesOn,
  hooks: {
    afterYields: { order: 200, run: updateRoutes },
    goldIncome: { order: 400, run: (state, p, cities, add) => add('trade routes', routeGold(state, p.id)) },
  },
  mods: { cityOutput: { order: 100, apply: (state, prod, c) => prod + routeProduction(state, c) } },
});
