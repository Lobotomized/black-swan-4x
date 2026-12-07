// A mechanic: support. Split from engine.ts; engine.ts re-exports everything.
import { killUnit } from '../base/combat';
import { event, gridOf, mechanicOn } from '../base/helpers';
import { atWar } from '../base/movement';
import { freeTileNear, placeOk } from '../base/placement';
import { carryCapacity, passives } from '../base/world';
import type { GameState, Unit } from '../types';

export const supportOn = (state: GameState) => mechanicOn(state, 'support');
export const isSupport = (state: GameState, u: { type: string }) => !!state.content.units[u.type]?.support;
/** Is this unit riding along as the escort of a combat unit (not as cargo on a ship)? */
export function isEscort(state: GameState, u: Unit): boolean {
  if (u.carriedBy === undefined || !state.content.units[u.type]?.support) return false;
  const host = state.units[u.carriedBy];
  return !!host && !state.content.units[host.type]?.support && carryCapacity(state, host) === 0;
}
export const escortsOf = (state: GameState, host: Unit) => Object.values(state.units).filter(u => u.carriedBy === host.id && isEscort(state, u));
/** Can this support unit join that unit? (a friendly land fighter without an escort) */
export function canEscort(state: GameState, s: Unit, host: Unit | undefined): boolean {
  if (!host || !supportOn(state) || !isSupport(state, s) || host.owner !== s.owner || host.id === s.id) return false;
  const d = state.content.units[host.type];
  return !!d && !d.support && !d.monster && !d.canFound && !d.canWork && !d.religious && d.domain !== 'water' && carryCapacity(state, host) === 0 && host.carriedBy === undefined && escortsOf(state, host).length === 0;
}
/** The aid verb: how much higher this unit rolls, from its escort. */
export function aidOf(state: GameState, u: Unit): number {
  if (!supportOn(state)) return 0;
  let n = 0;
  for (const e of escortsOf(state, u)) for (const a of passives(state, e.type, 'aid')) if (a.kind === 'aid') n += a.amount;
  return n;
}
/** A support unit taken by the enemy: it changes hands where it stands (or the nearest free tile). */
export function captureSupport(state: GameState, u: Unit, by: number) {
  const from = state.players[u.owner]?.name ?? 'a realm';
  u.owner = by; u.carriedBy = undefined; u.moved = true;
  const t = placeOk(state, u, u.tile) ? u.tile : freeTileNear(state, u.tile, u);
  if (t === undefined) { killUnit(state, u); return; }
  u.tile = t;
  event(state, 'capture', `${state.players[by].name} captured a ${state.content.units[u.type].name} of ${from}.`, [by], t, { unit: u.id, support: true });
}
/** Support units standing alone next to (or on the tile of) an enemy fighter, with no friendly fighter beside them, are captured. */
export function captureLoneSupport(state: GameState) {
  if (!supportOn(state)) return;
  const grid = gridOf(state);
  for (const u of Object.values(state.units).sort((a, b) => a.id - b.id)) {
    if (!state.units[u.id] || u.carriedBy !== undefined || !isSupport(state, u)) continue;
    const near = [u.tile, ...grid.neighbors(u.tile)];
    const fighter = (x: Unit) => x.carriedBy === undefined && !isSupport(state, x) && !state.content.units[x.type]?.canFound && !state.content.units[x.type]?.canWork && !state.content.units[x.type]?.religious;
    const guarded = Object.values(state.units).some(x => x.owner === u.owner && x.id !== u.id && fighter(x) && near.includes(x.tile));
    if (guarded) continue;
    const foe = Object.values(state.units).filter(x => x.owner !== u.owner && fighter(x) && near.includes(x.tile) && atWar(state, x.owner, u.owner) && !state.players[x.owner]?.wild).sort((a, b) => a.id - b.id)[0];
    if (foe) captureSupport(state, u, foe.owner);
  }
}
