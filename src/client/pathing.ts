// The client: paths on the tiles the player knows.
import type { ViewUnit } from '../core/view';
import { ui } from './state';
import { stepsThisTurn, turnStops } from './turnplan';

// ---------------------------------------------------------------- pathing (client side, on known tiles)
export function canStand(u: ViewUnit, t: number): boolean {
  const ter = ui.view!.terrain[t];
  if (!ter) return false;
  if (u.domain === 'amphibious') return true;
  return (ter === 'water') === (u.domain === 'water');
}
/** A last step that isn't a normal move: boarding a carrier, or a strike across the shore. */
export function specialStep(u: ViewUnit, t: number): string | null {
  const v = ui.view!;
  const ter = v.terrain[t];
  if (!ter || canStand(u, t)) return null;
  const there = v.units.find(x => x.tile === t && x.carriedBy === undefined);
  const city = v.cities.find(c => c.tile === t);
  if (u.domain === 'land' && ter === 'water') {
    if (there?.mine && (there.carrySpace ?? 0) > 0) return 'board';
    if (there && !there.mine && v.unitTypes[u.type]?.strikesWater) return 'strike';
  }
  if (u.domain === 'water' && ter !== 'water') {
    if (there && !there.mine) return 'strike';
    if (city && !city.mine) return 'bombard';
  }
  return null;
}
/** The whole known way to a tile, over as many turns as it takes. */
export function routeTo(u: ViewUnit, goal: number): number[] {
  if (!ui.view || !ui.grid) return [];
  const v = ui.view;
  const pass = (t: number) => (t === goal && specialStep(u, t) !== null) || (canStand(u, t) && !v.cities.some(c => c.tile === t && !c.mine && t !== goal));
  const p = ui.grid.path(u.tile, goal, pass);
  if (!p) return [];
  // a special step always ends the path
  const out: number[] = [];
  for (const t of p) { out.push(t); if (!canStand(u, t)) break; }
  return out;
}
/** This turn's part of the way. */
export function planPath(u: ViewUnit, goal: number): number[] {
  return routeTo(u, goal).slice(0, u.movement);
}
/** The turns a route takes, counting this one: a unit out of moves only starts next turn. */
export const turnsFor = (u: ViewUnit, route: number[]) => turnStops(route.length, u.movement, stepsThisTurn(u)).length;
export const turnWord = (n: number) => `${n} ${n === 1 ? 'turn' : 'turns'}`;
