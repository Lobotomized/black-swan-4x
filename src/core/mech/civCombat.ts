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
/** Civ 6 combat: damage from the difference of the strengths, read at Civ 6's scale (ours × 2.5) */
export const civ6CombatOn = (state: GameState) => mechanicOn(state, 'civ6Combat');
export const CIV6_SCALE = 2.5;
/** Civ 6 combat: the damage one side deals for a strength difference D at Civ 6's scale, before the 0.8-1.2 roll */
export const civ6Base = (d: number) => 30 * Math.exp(d / 25);
export const CIV_HP_SCALE = 12.5, CIV_CITY_HP = 200;
export const ratioFactor = (r: number) => (Math.pow((r + 3) / 4, 4) + 1) / 2;
/** Strength battles: the damage each side deals, from the two strengths. */
export function civDamage(state: GameState, sa: number, sd: number): { toDef: number; toAtt: number } {
  if (civ6CombatOn(state)) {
    const diff = (sa - sd) * CIV6_SCALE, roll = () => 0.8 + withRng(state, x => x.int(41)) / 100;
    const toDef = Math.round(civ6Base(diff) * roll()), toAtt = Math.round(civ6Base(-diff) * roll());
    return { toDef: Math.min(100, toDef), toAtt: Math.min(100, toAtt) };
  }
  const a = Math.max(0.1, sa), d = Math.max(0.1, sd), r = a >= d ? a / d : d / a, f = ratioFactor(r);
  const base = () => 24 + withRng(state, x => x.int(13));
  const toDef = Math.round(a >= d ? base() * f : base() / f), toAtt = Math.round(a >= d ? base() / f : base() * f);
  return { toDef, toAtt };
}
/** A combatant's strength: its die's mean, what this fight's modifiers add, less up to a third for wounds. */
export function civStrength(state: GameState, u: Unit, die: Die, r: Roll): number {
  // Civ 6 combat: wounds cost up to 10 points of strength at Civ 6's scale
  if (civ6CombatOn(state)) return Math.max(0.5, (dieMean(die) + (r.value - r.face.value) - (1 - unitHp(state, u) / maxHp(state, u)) * 10 / CIV6_SCALE) * (embarked(state, u) ? 1 / 3 : 1));
  const wounded = 1 - (1 - unitHp(state, u) / maxHp(state, u)) / 3;
  // Embarking: out on the water a land unit defends at a third of its strength
  return Math.max(0.5, (dieMean(die) + (r.value - r.face.value)) * wounded * (embarked(state, u) ? 1 / 3 : 1));
}
