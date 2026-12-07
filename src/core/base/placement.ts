// The core game: placement. Split from engine.ts; engine.ts re-exports everything.
import { killUnit } from '../base/combat';
import { gridOf, terrainOk, unitAt } from '../base/helpers';
import { carrySpace, cityAt } from '../base/world';
import { canGuard } from '../mech/civilians';
import { instantMovesOn } from '../mech/instantMoves';
import type { Domain, GameState, Unit } from '../types';

// ---------------------------------------------------------------- unit placement helpers

/** Can this unit stand here (terrain, other units, foreign cities)? */
export function placeOk(state: GameState, u: { id: number; owner: number; domain: Domain }, t: number): boolean {
  if (!terrainOk(state, u.domain, t)) return false;
  const o = unitAt(state, t);
  if (o && o.id !== u.id) return false;
  const c = cityAt(state, t);
  return !c || c.owner === u.owner;
}
export function freeTileNear(state: GameState, from: number, u: { id: number; owner: number; domain: Domain }, maxR = 4): number | undefined {
  const grid = gridOf(state);
  for (let r = 0; r <= maxR; r++) for (const t of grid.within(from, r)) if (grid.distance(from, t) === r && placeOk(state, u, t)) return t;
  return undefined;
}
export function embark(u: Unit, carrier: Unit) { u.carriedBy = carrier.id; u.tile = carrier.tile; }
/** Return a unit to where it started the turn (or its carrier), else the nearest free tile. */
export function bounce(state: GameState, u: Unit, prev?: number) {
  if (u.startCarrier !== undefined) {
    const car = state.units[u.startCarrier];
    if (car && car.owner === u.owner && (u.carriedBy === car.id || carrySpace(state, car) > 0 || canGuard(state, u, car))) { embark(u, car); return; }
  }
  u.carriedBy = undefined;
  // Moves at once: an attacker that doesn't take the tile stays where it struck from (as in Civ 5)
  if (prev !== undefined && instantMovesOn(state) && placeOk(state, u, prev)) { u.tile = prev; return; }
  for (const t of [u.startTile, prev].filter((x): x is number => x !== undefined)) if (placeOk(state, u, t)) { u.tile = t; return; }
  const t = freeTileNear(state, u.startTile, u);
  if (t !== undefined) { u.tile = t; return; }
  if (!terrainOk(state, u.domain, u.tile)) killUnit(state, u); // nowhere to stand
}
export function pushAway(state: GameState, u: Unit, from?: number) {
  const grid = gridOf(state);
  const opts = grid.neighbors(u.tile).filter(t => terrainOk(state, u.domain, t) && !unitAt(state, t) && !cityAt(state, t));
  opts.sort((a, b) => (from !== undefined ? grid.distance(from, b) - grid.distance(from, a) : 0) || a - b);
  if (opts.length) u.tile = opts[0];
}
