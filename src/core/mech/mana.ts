// A mechanic: Mana (option unitMana). Units may hold mana: a unit kind with mana has the most it holds (`mana`) and
// what it regains each turn (`manaRegen`), and an ability may cost mana (`Effect.mana`). A unit spends the mana each
// time the ability works (a triggered ability) or is used (a skill: shooting, Unload, Turn to island); without enough
// mana the ability does not work. Which units have mana, how much, and which abilities cost it are set per match on
// the start menu (rolled in createGame: applyMana in src/gen/mana.ts) and per unit and ability in a set (the editor).
// Off: units hold no mana and abilities cost nothing, as before.
import { mechanicOn } from '../base/helpers';
import { defineMechanic } from '../rules';
import { levelBonus } from './levels';
import type { Action, Effect, GameState, Unit } from '../types';

export const manaOn = (state: GameState) => mechanicOn(state, 'unitMana');
/** The most mana a unit of this kind holds (0: none). */
export function maxMana(state: GameState, type: string): number {
  if (!manaOn(state)) return 0;
  return Math.max(0, state.content.units[type]?.mana ?? 0);
}
/** Mana a unit of this kind regains each turn. */
export function manaRegenOf(state: GameState, type: string): number {
  if (!maxMana(state, type)) return 0;
  return Math.max(0, state.content.units[type]?.manaRegen ?? state.settings.mana?.regen ?? 0);
}
/** The most mana this unit holds (its kind's, and with Unit levels what its levels added). */
export function unitMaxMana(state: GameState, u: Unit): number {
  const most = maxMana(state, u.type);
  return most ? most + levelBonus(state, u, 'mana') : 0;
}
/** The mana a unit holds now. */
export function unitMana(state: GameState, u: Unit): number {
  const most = unitMaxMana(state, u);
  return most ? Math.max(0, Math.min(most, u.mana ?? most)) : 0;
}
/** What an ability costs in mana (0: free, or Mana is off). */
export function manaCost(state: GameState, e: Effect | undefined): number {
  return e && manaOn(state) ? Math.max(0, e.mana ?? 0) : 0;
}
/** Can this unit pay for the ability now? Only units pay: an ability that fires for a city or a realm is free. */
export const canPayMana = (state: GameState, u: Unit | undefined, e: Effect): boolean => {
  const cost = manaCost(state, e);
  return !cost || !u || unitMana(state, u) >= cost;
};
/** The unit spends the ability's mana (call after canPayMana). */
export function payMana(state: GameState, u: Unit | undefined, e: Effect): void {
  const cost = manaCost(state, e);
  if (!cost || !u) return;
  const left = unitMana(state, u) - cost;
  u.mana = Math.max(0, left);
}
/** A skill of this kind of unit (a passive ability used on order: ranged, unload, island): its ability. */
function skillOf(state: GameState, type: string, kind: Action['kind']): Effect | undefined {
  const def = state.content.units[type];
  return def?.effects.map(id => state.content.effects[id]).find(e => e && e.trigger === 'passive' && e.action.kind === kind);
}
/** What using this skill costs the unit in mana (0: free). */
export const skillMana = (state: GameState, type: string, kind: Action['kind']): number => manaCost(state, skillOf(state, type, kind));
/** Has the unit the mana to use this skill now? */
export function skillReady(state: GameState, u: Unit, kind: Action['kind']): boolean {
  const e = skillOf(state, u.type, kind);
  return !e || canPayMana(state, u, e);
}
/** Why the unit can't use this skill for want of mana (null: it can). */
export function skillManaProblem(state: GameState, u: Unit, kind: Action['kind']): string | null {
  if (skillReady(state, u, kind)) return null;
  return `Not enough mana: it needs ${skillMana(state, u.type, kind)} and holds ${unitMana(state, u)}.`;
}
/** The unit used this skill: it spends its mana. */
export function spendSkill(state: GameState, u: Unit, kind: Action['kind']): void {
  const e = skillOf(state, u.type, kind);
  if (e) payMana(state, u, e);
}
/** The new turn: every unit with mana regains its regen, up to its most (a full unit holds no number: missing = full). */
export function regainMana(state: GameState): void {
  for (const u of Object.values(state.units)) {
    if (u.mana === undefined) continue;
    const most = unitMaxMana(state, u);
    const now = Math.min(most, u.mana + manaRegenOf(state, u.type));
    if (now >= most) delete u.mana;
    else u.mana = now;
  }
}
// regained before turn-start abilities fire (900), so they can spend it
defineMechanic({ id: 'unitMana', on: manaOn, hooks: { newTurn: { order: 850, run: regainMana } } });
