// A mechanic: corps and armies (optional), as in Civilization VI.
import { event, gridOf, mechanicOn } from '../base/helpers';
import { isMonster } from '../mech/monsters';
import { isSupport } from '../mech/support';
import { defineMechanic } from '../rules';
import type { GameState, Orders, PlayerState, Unit } from '../types';

// ---------------------------------------------------------------- Corps and armies (optional)
// Two fighting units of the same type join into a Corps (a Fleet at sea), and a Corps and one more into an Army
// (an Armada). In Civ 6 a corps fights with +10 strength and an army with +17; here that is a share of strength
// (Civ 6's strengths are around 60 in the middle of a game). Corps come with the civic Nationalism, armies with
// Mobilization; without Civ 6's civics in play, at the matching depth of the Knowledge tree (5/8 and 6/8 of it).
export const corpsOn = (state: GameState) => mechanicOn(state, 'corps');
export const CORPS_BONUS = 0.17, ARMY_BONUS = 0.28;
export const formationName = (u: Unit, n = u.formation ?? 1) => (n >= 3 ? (u.domain === 'water' ? 'Armada' : 'Army') : n === 2 ? (u.domain === 'water' ? 'Fleet' : 'Corps') : '');
/** Whether a realm may form corps (2) or armies (3) yet. */
export function formationUnlocked(state: GameState, p: PlayerState, size: 2 | 3): boolean {
  if (!corpsOn(state)) return false;
  const k = state.content.knowledge, model = size === 2 ? 'Nationalism' : 'Mobilization';
  const civic = Object.keys(k).find(id => k[id].model === model && k[id].tree === 'culture');
  if (civic) return p.known.includes(civic);
  const deepest = Math.max(1, ...Object.values(k).filter(d => !d.tree).map(d => d.tier));
  const need = Math.max(2, Math.ceil(deepest * (size === 2 ? 5 / 8 : 6 / 8)));
  return p.known.some(id => k[id] && !k[id].tree && k[id].tier >= need);
}
/** a unit that can be part of a formation (a fighting unit, not carried, carrying nothing) */
function formable(state: GameState, u: Unit): boolean {
  const t = state.content.units[u.type];
  return !!t && !t.canFound && !t.canWork && !t.religious && !isSupport(state, u) && !isMonster(state, u) && u.carriedBy === undefined
    && !Object.values(state.units).some(x => x.carriedBy === u.id);
}
/** Why `u` cannot join `into` (undefined: it can). */
export function joinProblem(state: GameState, u: Unit | undefined, into: Unit | undefined): string | undefined {
  if (!corpsOn(state) || !u || !into || u.id === into.id) return 'No unit to join.';
  if (u.owner !== into.owner) return 'Only your own units join.';
  if (u.type !== into.type) return 'Only units of the same type join.';
  if (!formable(state, u) || !formable(state, into)) return 'Only fighting units join.';
  if (gridOf(state).distance(u.tile, into.tile) > 1) return 'The units must stand next to each other.';
  const size = (u.formation ?? 1) + (into.formation ?? 1);
  if (size > 3) return 'An army is three units at most.';
  if (!formationUnlocked(state, state.players[u.owner], size as 2 | 3)) return size === 2 ? 'Corps need the civic Nationalism (or its depth of learning).' : 'Armies need the civic Mobilization (or its depth of learning).';
  return undefined;
}
/** `u` joins `into`: the bigger formation keeps the better health and experience; `u` is gone. */
export function joinUnits(state: GameState, u: Unit, into: Unit) {
  into.formation = (u.formation ?? 1) + (into.formation ?? 1);
  if (into.hp !== undefined) { if (u.hp === undefined) delete into.hp; else into.hp = Math.max(into.hp, u.hp); }
  if (u.xp !== undefined) into.xp = Math.max(into.xp ?? 0, u.xp);
  if (u.general) into.general = true;
  delete state.units[u.id];
  event(state, 'corps', `Two ${state.content.units[into.type].name} units of ${state.players[into.owner].name} joined into ${into.formation >= 3 ? 'an' : 'a'} ${formationName(into)}.`, [into.owner], into.tile);
}
/** Corps: the joins each realm ordered this turn, in unit order. */
export function applyJoins(state: GameState, byPlayer: Map<number, Orders>) {
  for (const [pid, o] of byPlayer) for (const uo of [...(o.units ?? [])].sort((a, b) => a.unit - b.unit)) {
    if (uo.join === undefined) continue;
    const u = state.units[uo.unit], into = state.units[uo.join];
    if (u?.owner === pid && !joinProblem(state, u, into)) joinUnits(state, u, into!);
  }
}
/** the units `u` could join now */
export const joinTargets = (state: GameState, u: Unit) => Object.values(state.units).filter(x => !joinProblem(state, u, x)).sort((a, b) => a.id - b.id);
defineMechanic({
  id: 'corps', on: corpsOn,
  hooks: { choices: { order: 50, run: applyJoins } },
  battle: { order: 900, mod: (_state, u) => (u.formation === 3 ? { pct: ARMY_BONUS, why: [`${formationName(u)} +${ARMY_BONUS * 100}%`] } : u.formation === 2 ? { pct: CORPS_BONUS, why: [`${formationName(u)} +${CORPS_BONUS * 100}%`] } : undefined) },
});
