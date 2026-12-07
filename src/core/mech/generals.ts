// A mechanic: generals. Split from engine.ts; engine.ts re-exports everything.
import { event, gridOf, mechanicOn } from '../base/helpers';
import { unitsOf } from '../base/world';
import { isSupport } from '../mech/support';
import { defineMechanic } from '../rules';
import type { GameState, Unit } from '../types';

// ---------------------------------------------------------------- Great Generals (optional, as in Civ 5)
export const generalsOn = (state: GameState) => mechanicOn(state, 'generals');
export const GENERAL_RADIUS = 2, GENERAL_BONUS = 0.15;
/** Great Generals: points a realm needs for its next general (50, then 100 more, then 150 more...) */
export const generalCost = (born: number) => 50 * (born + 1);
export function generalPoints(state: GameState, u: Unit, n: number) {
  const p = state.players[u.owner];
  if (!p || p.wild) return;
  const g = (p.generals ??= { points: 0, born: 0 });
  g.points += n;
  if (g.points < generalCost(g.born)) return;
  g.points -= generalCost(g.born); g.born += 1;
  // the general joins the unit that earned it (or, if it already has one, the realm's most seasoned fighter without one)
  const host = !u.general && state.units[u.id] ? u : unitsOf(state, p.id).filter(x => !x.general && !isSupport(state, x) && !state.content.units[x.type].canFound && !state.content.units[x.type].canWork && !state.content.units[x.type].religious).sort((a, b) => (b.xp ?? 0) - (a.xp ?? 0) || a.id - b.id)[0];
  if (!host) return;
  host.general = true;
  event(state, 'general', `A Great General rose in ${p.name}'s army and rides with the ${state.content.units[host.type].name}: its units within ${GENERAL_RADIUS} tiles fight ${GENERAL_BONUS * 100}% stronger.`, [p.id], host.tile);
}
/** Great Generals: whether a general of the unit's realm stands within reach (the general's own unit too) */
export function nearGeneral(state: GameState, u: Unit): boolean {
  if (!generalsOn(state)) return false;
  const g = gridOf(state);
  return Object.values(state.units).some(x => x.general && x.owner === u.owner && g.distance(x.tile, u.tile) <= GENERAL_RADIUS);
}
defineMechanic({ id: 'generals', on: generalsOn, battle: { order: 200, mod: (state, u) => (nearGeneral(state, u) ? { pct: GENERAL_BONUS, why: [`Great General +${GENERAL_BONUS * 100}%`] } : undefined) } });
