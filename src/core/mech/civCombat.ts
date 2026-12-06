// A mechanic: civCombat. Split from engine.ts; engine.ts re-exports everything.
import type { Roll } from '../base/combat';
import { dieMean, mechanicOn } from '../base/helpers';
import { withRng } from '../base/random';
import { embarked } from '../mech/civEmbark';
import { maxHp, unitHp } from '../mech/health';
import type { Die, GameState, Unit } from '../types';

// ---------------------------------------------------------------- Strength battles (optional, with Health)
// Units have 100 health and cities 200 (the health pools scale by 12.5). In a fight each side's strength is the mean
// of its die plus whatever its rolled modifiers add, less up to a third for its wounds. With R the stronger side's
// strength over the weaker's, the stronger deals (24 to 36) × (((R + 3) / 4)^4 + 1) / 2 and the weaker the same
// base divided by that factor. Both sides take their damage in melee; a shot (or a bombardment) is not answered.
export const civCombatOn = (state: GameState) => mechanicOn(state, 'civCombat');
export const CIV_HP_SCALE = 12.5, CIV_CITY_HP = 200;
export const ratioFactor = (r: number) => (Math.pow((r + 3) / 4, 4) + 1) / 2;
/** Strength battles: the damage each side deals, from the two strengths. */
export function civDamage(state: GameState, sa: number, sd: number): { toDef: number; toAtt: number } {
  const a = Math.max(0.1, sa), d = Math.max(0.1, sd), r = a >= d ? a / d : d / a, f = ratioFactor(r);
  const base = () => 24 + withRng(state, x => x.int(13));
  const toDef = Math.round(a >= d ? base() * f : base() / f), toAtt = Math.round(a >= d ? base() / f : base() * f);
  return { toDef, toAtt };
}
/** A combatant's strength: its die's mean, what this fight's modifiers add, less up to a third for wounds. */
export function civStrength(state: GameState, u: Unit, die: Die, r: Roll): number {
  const wounded = 1 - (1 - unitHp(state, u) / maxHp(state, u)) / 3;
  // Embarking: out on the water a land unit defends at a third of its strength
  return Math.max(0.5, (dieMean(die) + (r.value - r.face.value)) * wounded * (embarked(state, u) ? 1 / 3 : 1));
}
