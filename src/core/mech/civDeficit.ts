// A mechanic: civDeficit. Split from engine.ts; engine.ts re-exports everything.
import { killUnit } from '../base/combat';
import { event, mechanicOn } from '../base/helpers';
import { unitsOf } from '../base/world';
import { unitUpkeep, unitsUpkeep } from '../mech/gold';
import { cultureOn } from '../mech/lanes';
import { scienceOn } from '../mech/science';
import type { GameState, PlayerState, Unit } from '../types';

/** Civ 5 deficit (with Gold): an empty treasury takes the shortfall from research (or culture); units go only after DEBT_TURNS rounds in debt. */
export const civDeficitOn = (state: GameState) => mechanicOn(state, 'civDeficit');
export const DEBT_TURNS = 5;
/** The unit a realm that can't pay disbands first: the costliest, then the newest (none while units cost nothing). */
export function disbandable(state: GameState, p: PlayerState): Unit | undefined {
  if (!unitsUpkeep(state, p.id)) return undefined;
  return unitsOf(state, p.id).filter(x => unitUpkeep(state, x.type) > 0 && x.carriedBy === undefined).sort((a, b) => unitUpkeep(state, b.type) - unitUpkeep(state, a.type) || b.id - a.id)[0];
}
/**
 * Civ 5 deficit: the treasury stops at 0 and the gold it is short comes out of research toward the current
 * discovery (with Science; otherwise out of stored culture). After DEBT_TURNS rounds in a row in debt, one unit
 * is disbanded each round until the realm pays its way again; the round before, a warning.
 */
export function payDeficit(state: GameState, p: PlayerState) {
  if (p.gold! >= 0) { delete p.debtTurns; return; }
  const short = -p.gold!;
  p.gold = 0;
  p.debtTurns = (p.debtTurns ?? 0) + 1;
  let from = '';
  if (scienceOn(state) && p.research) { p.research.progress = Math.max(0, p.research.progress - short); from = ', taken from its research'; }
  else if (cultureOn(state)) { p.culture = Math.max(0, (p.culture ?? 0) - short); from = ', taken from its culture'; }
  const u = p.debtTurns >= DEBT_TURNS ? disbandable(state, p) : undefined;
  if (u) {
    const name = state.content.units[u.type].name;
    killUnit(state, u);
    event(state, 'gold', `${p.name} has been in debt for ${p.debtTurns} rounds (${short} gold short${from}): a ${name} was disbanded.`, [p.id], undefined, { disbanded: 1 });
  } else event(state, 'gold', `${p.name}'s treasury is empty: ${short} gold short${from}.${p.debtTurns === DEBT_TURNS - 1 && disbandable(state, p) ? ' Next round in debt, a unit will be disbanded.' : ''}`, [p.id]);
}
