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
export function canJoin(u: ViewUnit, other: ViewUnit): boolean {
  const v = ui.view!;
  if (!other.mine || other.id === u.id) return false;
  const fighter = (x: ViewUnit) => !x.support && x.domain !== 'water' && !x.carrySpace && !v.unitTypes[x.type]?.canFound && x.escort === undefined;
  const civilian = (x: ViewUnit) => !!(v.unitTypes[x.type]?.canFound || v.unitTypes[x.type]?.canWork);
  const guard = (x: ViewUnit) => !civilian(x) && !x.support && x.domain !== 'water' && !x.carrySpace && !x.religious && x.guards === undefined;
  return (!!v.mechanics.civilians && ((civilian(u) && guard(other)) || (civilian(other) && guard(u))))
    || (!!u.support && fighter(other)) || (!!other.support && fighter(u));
}

/** Occupied tiles can be destinations for interactions, but never shortcuts on the way there. */
export function routeTiles(u: ViewUnit) {
  const v = ui.view!;
  const occupants = new Map(v.units.filter(x => x.id !== u.id && x.carriedBy === undefined).map(x => [x.tile, x]));
  const cities = new Set(v.cities.filter(c => !c.mine).map(c => c.tile));
  return {
    through: (t: number) => canStand(u, t) && !occupants.has(t) && !cities.has(t),
    end: (t: number) => {
      if (!canStand(u, t)) return specialStep(u, t) !== null;
      const other = occupants.get(t);
      return !other?.mine || canJoin(u, other);
    },
  };
}

export function routeTo(u: ViewUnit, goal: number): number[] {
  if (!ui.view || !ui.grid) return [];
  const tiles = routeTiles(u);
  return tiles.end(goal) ? ui.grid.path(u.tile, goal, tiles.through) ?? [] : [];
}
/** This turn's part of the way. */
export function planPath(u: ViewUnit, goal: number): number[] {
  return routeTo(u, goal).slice(0, u.movement);
}
/** The turns a route takes, counting this one: a unit out of moves only starts next turn. */
export const turnsFor = (u: ViewUnit, route: number[]) => turnStops(route.length, u.movement, stepsThisTurn(u)).length;
export const turnWord = (n: number) => `${n} ${n === 1 ? 'turn' : 'turns'}`;
