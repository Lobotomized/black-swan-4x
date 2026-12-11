// A mechanic: actionPoints. Split from engine.ts; engine.ts re-exports everything.
import { FOOD_PASSIVE } from '../base/effects';
import { mechanicOn } from '../base/helpers';
import { citiesOf } from '../base/world';
import type { GameState, PlayerState, UnitOrder } from '../types';

// ---------------------------------------------------------------- Action points (optional)
// A shared pool of orders each turn: every unit that moves or founds a city spends one. Units left without
// orders hold (and still fight where they stand). The pool does not carry over.
export const actionPointsOn = (state: GameState) => mechanicOn(state, 'actionPoints');
export const AP_BASE = 3;
export interface ApPart { label: string; amount: number }
/** How many orders a realm may give this turn, and where they come from. */
export function actionPoints(state: GameState, p: PlayerState): { total: number; parts: ApPart[] } {
  const parts: ApPart[] = [{ label: 'Your realm', amount: AP_BASE }];
  // Moves at once: a city founded at once this turn adds its point from the next turn (as one founded when the turn ends)
  const fresh = state.foundedNow?.[p.id] ?? [];
  const cities = citiesOf(state, p.id).filter(c => !fresh.includes(c.id));
  if (cities.length) parts.push({ label: `${cities.length} ${cities.length === 1 ? 'city' : 'cities'}`, amount: cities.length });
  for (const c of cities) for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b].effects, 'command')) if (e.action.kind === 'command') parts.push({ label: state.content.buildings[b].name, amount: e.action.amount });
  for (const e of FOOD_PASSIVE(state, p.globalEffects, 'command')) if (e.action.kind === 'command') parts.push({ label: e.name, amount: e.action.amount });
  const total = Math.max(1, parts.reduce((s, x) => s + x.amount, 0));
  // Moves at once: and the settlers that founded them spent a point each (they are gone, so spentNow no longer counts them)
  const founded = fresh.length;
  if (founded) parts.push({ label: founded === 1 ? 'A city founded this turn' : `${founded} cities founded this turn`, amount: -founded });
  return { total: total - founded, parts };
}
/** Does this order spend an action point? (a move or founding a city) */
export const spendsAp = (uo: UnitOrder) => !!uo.found || !!uo.path?.length || uo.shoot !== undefined || !!uo.raise;
/** The unit orders a realm can pay for: the first ones, in the order given. */
export function affordableOrders(state: GameState, pid: number, units: UnitOrder[]): Set<number> {
  const out = new Set<number>();
  // Moves at once: units that already moved this turn have spent their point (and owe no other)
  const done = new Set(Object.keys(state.spentNow ?? {}).map(Number).filter(id => state.units[id]?.owner === pid));
  const cap = actionPointsOn(state) ? actionPoints(state, state.players[pid]).total - done.size : Infinity;
  let n = 0;
  for (const uo of units) {
    const u = state.units[uo.unit];
    if (!u || u.owner !== pid || !spendsAp(uo) || out.has(u.id)) continue;
    if (done.has(u.id)) { out.add(u.id); continue; }
    if (n >= cap) continue;
    out.add(u.id); n++;
  }
  return out;
}
