// A mechanic: civilians stack (as in Civilization V and VI). A civilian (a settler or a worker) may share a tile
// with one of its realm's fighters, which guards it: foes must beat the fighter first. A civilian standing alone is
// captured by an enemy fighter that moves onto it. With it off, one unit stands on a tile, as before.
import { killUnit } from '../base/combat';
import { event, mechanicOn } from '../base/helpers';
import { atWar } from '../base/movement';
import { embark, freeTileNear, placeOk } from '../base/placement';
import { carryCapacity } from '../base/world';
import { cityOnly } from '../mech/siege';
import type { GameState, Unit } from '../types';

export const civiliansOn = (state: GameState) => mechanicOn(state, 'civilians');
/** A civilian: a unit that founds cities or raises works (religious units keep their own rules). */
export function isCivilian(state: GameState, u: { type: string }): boolean {
  const d = state.content.units[u.type];
  return !!d && (d.canFound || !!d.canWork) && !d.religious;
}
/** A unit that can guard a civilian on its tile, or capture one: a land fighter (no ship, support unit, religious unit or monster). */
export function isGuardian(state: GameState, u: Unit): boolean {
  const d = state.content.units[u.type];
  return !!d && !isCivilian(state, u) && !d.support && !d.religious && d.domain !== 'water' && carryCapacity(state, u) === 0;
}
/** Is this civilian sharing a tile with (riding along under) one of its realm's fighters? */
export function isGuarded(state: GameState, u: Unit): boolean {
  if (u.carriedBy === undefined || !civiliansOn(state) || !isCivilian(state, u)) return false;
  const host = state.units[u.carriedBy];
  return !!host && host.owner === u.owner && isGuardian(state, host);
}
/** A unit that stands on the map by itself: not aboard a ship (a guarded civilian still stands on its own tile). */
export const standsFree = (state: GameState, u: Unit) => u.carriedBy === undefined || isGuarded(state, u);
/** The civilian a fighter guards, if any. */
export const guardedBy = (state: GameState, host: Unit) => Object.values(state.units).find(u => u.carriedBy === host.id && isGuarded(state, u));
/** Can this civilian share that unit's tile? (a friendly fighter guarding no one yet) */
export function canGuard(state: GameState, c: Unit, host: Unit | undefined): boolean {
  if (!host || !civiliansOn(state) || !isCivilian(state, c) || host.id === c.id || host.owner !== c.owner) return false;
  return isGuardian(state, host) && host.carriedBy === undefined && !guardedBy(state, host);
}
/** Can this unit capture a civilian of another realm here? */
export function canCapture(state: GameState, by: Unit, c: Unit, inCity: boolean): boolean {
  return civiliansOn(state) && isCivilian(state, c) && isGuardian(state, by) && by.owner !== c.owner && atWar(state, by.owner, c.owner) && (inCity || !cityOnly(state, by));
}
/** A civilian taken by an enemy fighter: it changes hands and stands with its captor (monsters only kill it). */
export function captureCivilian(state: GameState, c: Unit, by: Unit) {
  const name = state.content.units[c.type].name, from = state.players[c.owner]?.name ?? 'a realm';
  if (state.players[by.owner]?.wild) {
    event(state, 'capture', `A ${state.content.units[by.type].name} killed a ${name} of ${from}.`, [c.owner], by.tile, { unit: c.id, civilian: true });
    killUnit(state, c);
    return;
  }
  c.owner = by.owner; c.moved = true; c.carriedBy = undefined; c.startCarrier = undefined; delete c.working;
  if (canGuard(state, c, by)) embark(c, by);
  else {
    const t = placeOk(state, c, by.tile) ? by.tile : freeTileNear(state, by.tile, c);
    if (t === undefined) { killUnit(state, c); return; }
    c.tile = t;
  }
  event(state, 'capture', `${state.players[by.owner].name} captured a ${name} of ${from}.`, [by.owner], c.tile, { unit: c.id, civilian: true });
}
/** After each step of movement: a civilian on a tile with a friendly fighter joins it; with an enemy fighter, it is captured; else it steps aside. */
export function settleCivilians(state: GameState) {
  if (!civiliansOn(state)) return;
  const byTile = new Map<number, Unit[]>();
  for (const u of Object.values(state.units).sort((a, b) => a.id - b.id)) if (u.carriedBy === undefined) (byTile.get(u.tile) ?? byTile.set(u.tile, []).get(u.tile)!).push(u);
  for (const [tile, us] of [...byTile].sort((a, b) => a[0] - b[0])) {
    if (us.length < 2) continue;
    for (const c of us.filter(u => isCivilian(state, u))) {
      if (!state.units[c.id] || c.carriedBy !== undefined) continue;
      const here = us.filter(o => o.id !== c.id && state.units[o.id] && o.tile === tile && o.carriedBy === undefined);
      if (!here.length) continue;
      const friend = here.find(o => canGuard(state, c, o));
      if (friend) { embark(c, friend); continue; }
      const foe = here.find(o => canCapture(state, o, c, true));
      if (foe) { captureCivilian(state, c, foe); continue; }
      const t = freeTileNear(state, tile, c);
      if (t !== undefined) c.tile = t;
    }
  }
}
