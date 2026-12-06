// A mechanic: civics. Split from engine.ts; engine.ts re-exports everything.
import { event, inOrder, mechanicOn } from '../base/helpers';
import { citiesOf } from '../base/world';
import { defineMechanic } from '../rules';
import { AXES, AXIS_LIMIT, type CivicDef, type GameState, POLE_STEPS, type PlayerState } from '../types';

// ---------------------------------------------------------------- Civics as choices
// Decisions open as a realm makes discoveries or grows (in cities); each offers two lasting options. A pick adds
// its effect for good and moves the realm along ideology axes; leaning far enough toward a pole brings that
// pole's effects (POLE_STEPS), which go again if the realm drifts back.
export const civicsOn = (state: GameState) => mechanicOn(state, 'civics') && !!state.content.civics;
export function civicsOf(p: PlayerState): { chosen: Record<string, 0 | 1>; axes: number[] } {
  return (p.civics ??= { chosen: {}, axes: AXES.map(() => 0) });
}
/** Decisions this realm faces now (open, and not yet decided). */
export function openCivics(state: GameState, p: PlayerState): CivicDef[] {
  if (!civicsOn(state)) return [];
  const chosen = p.civics?.chosen ?? {}, cities = citiesOf(state, p.id).length;
  return Object.values(state.content.civics!.civics).filter(c => chosen[c.id] === undefined && p.known.length >= c.minKnown && cities >= c.minCities).sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
}
/** The pole effects a realm holds for where it stands. */
export function poleEffects(state: GameState, p: PlayerState): string[] {
  const poles = state.content.civics?.poles ?? [], axes = p.civics?.axes ?? [], out: string[] = [];
  poles.forEach((pp, a) => {
    const v = axes[a] ?? 0, k = v < 0 ? 0 : 1;
    POLE_STEPS.forEach((step, i) => { if (Math.abs(v) >= step && pp[k]?.[i]) out.push(pp[k][i]); });
  });
  return out;
}
export function syncPoles(state: GameState, p: PlayerState) {
  const all = new Set((state.content.civics?.poles ?? []).flat(2).filter(Boolean));
  const before = p.globalEffects.filter(e => all.has(e));
  const now = poleEffects(state, p);
  p.globalEffects = p.globalEffects.filter(e => !all.has(e)).concat(now);
  for (const e of now) if (!before.includes(e)) event(state, 'civic', `${p.name} now holds to ${state.content.effects[e]?.name ?? 'an ideal'}: ${state.content.effects[e]?.text ?? ''}`, [p.id], undefined, { pole: e });
}
/** Move a realm along an axis (clamped), and keep its pole effects in step. */
export function shiftAxis(state: GameState, p: PlayerState, axis: number, amount: number) {
  const c = civicsOf(p);
  c.axes[axis] = Math.max(-AXIS_LIMIT, Math.min(AXIS_LIMIT, (c.axes[axis] ?? 0) + amount));
  syncPoles(state, p);
}
export function decideCivic(state: GameState, p: PlayerState, id: string, choice: 0 | 1) {
  const def = state.content.civics!.civics[id];
  if (!def || !openCivics(state, p).some(c => c.id === id) || (choice !== 0 && choice !== 1)) return;
  const opt = def.options[choice];
  civicsOf(p).chosen[id] = choice;
  p.globalEffects.push(opt.effect);
  event(state, 'civic', `${p.name} settled ${def.name}: ${opt.name}.`, [], undefined, { civic: id, choice });
  for (const sh of opt.shifts) shiftAxis(state, p, sh.axis, sh.amount);
}
defineMechanic({ id: 'civics', on: civicsOn, hooks: { choices: { order: 500, run: (state, byPlayer) => { for (const [pid, o] of inOrder(byPlayer)) if (o.civics?.length && state.players[pid].alive) for (const c of o.civics) decideCivic(state, state.players[pid], c.id, c.choice); } } } });
