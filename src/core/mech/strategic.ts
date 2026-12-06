// A mechanic: strategic. Split from engine.ts; engine.ts re-exports everything.
import { mechanicOn } from '../base/helpers';
import { territory, unitsOf } from '../base/world';
import { DEPOSIT_YIELD, resourceIncome } from '../base/yields';
import type { GameState, PlayerState } from '../types';

/** Strategic resources: units hold what they need while they live, and each source supports a few of them. */
export const strategicOn = (state: GameState) => mechanicOn(state, 'strategic');
/** For each resource: how many the realm's living units hold, and how many its sources support (sources: deposits worked, buildings and works, by their yield). */
export function strategicSlots(state: GameState, pid: number, terr = territory(state)): Record<string, { used: number; cap: number }> {
  const per = state.settings.strategicPer ?? 2, out: Record<string, { used: number; cap: number }> = {};
  for (const [r, n] of Object.entries(resourceIncome(state, pid, terr))) out[r] = { used: 0, cap: Math.round(n / DEPOSIT_YIELD * per) };
  // each unit holds one slot of every resource it needs, whatever the amount it lists
  for (const u of unitsOf(state, pid)) for (const r of Object.keys(state.content.units[u.type]?.resources ?? {})) (out[r] ??= { used: 0, cap: 0 }).used += 1;
  return out;
}
/** The resources a unit of this kind would lack, as [resource, needed, free]; with strategic resources, by free slots, else by the stockpile. */
export function unitShortfall(state: GameState, p: PlayerState, typeId: string, slots?: Record<string, { used: number; cap: number }>): [string, number, number][] {
  const res = state.content.units[typeId]?.resources ?? {};
  if (!strategicOn(state)) return Object.entries(res).filter(([r, n]) => (p.resources[r] ?? 0) < n).map(([r, n]) => [r, n, p.resources[r] ?? 0]);
  const sl = slots ?? strategicSlots(state, p.id);
  return Object.keys(res).map((r): [string, number, number] => [r, 1, Math.max(0, (sl[r]?.cap ?? 0) - (sl[r]?.used ?? 0))]).filter(([, n, free]) => free < n);
}
