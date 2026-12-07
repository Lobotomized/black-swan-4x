// A mechanic: policies. Split from engine.ts; engine.ts re-exports everything.
import { FOOD_PASSIVE } from '../base/effects';
import { event, inOrder, mechanicOn } from '../base/helpers';
import { citiesOf } from '../base/world';
import { cityStatesOn, minorBonus } from '../mech/cityStates';
import { faithGift, religionOn } from '../mech/religion';
import { defineMechanic, runHooks } from '../rules';
import { CULTURE_PER_CITY, type GameState, type PlayerState } from '../types';

// ---------------------------------------------------------------- Social policies
// Culture builds up each turn (every city, plus buildings and effects that make it); it is spent on policies.
// A branch opens with one adoption; its policies follow; adopting them all grants the branch's crown.

export const policiesOn = (state: GameState) => mechanicOn(state, 'policies') && !!state.content.policies;
/** Policies adopted (branch openings count; crowns do not). */
export const adoptedCount = (p: PlayerState) => (p.policies ?? []).filter(x => !x.startsWith('crown:')).length;
export interface CulturePart { label: string; amount: number }
/** Culture per turn, and where it comes from. */
export function cultureBreakdown(state: GameState, p: PlayerState): { total: number; parts: CulturePart[] } {
  const parts: CulturePart[] = [];
  const cities = citiesOf(state, p.id);
  if (cities.length) parts.push({ label: `${cities.length} ${cities.length === 1 ? 'city' : 'cities'}`, amount: cities.length * CULTURE_PER_CITY });
  const group = new Map<string, number>();
  const addG = (label: string, n: number) => { if (n) group.set(label, (group.get(label) ?? 0) + n); };
  for (const c of cities) for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b].effects, 'culture')) if (e.action.kind === 'culture') addG(state.content.buildings[b].name, e.action.amount);
  for (const e of FOOD_PASSIVE(state, p.globalEffects, 'culture')) if (e.action.kind === 'culture') addG(e.name, e.action.amount);
  if (religionOn(state)) addG('faith', faithGift(state, p, 'culture'));
  if (cityStatesOn(state)) addG('city-states', minorBonus(state, p, 'culture'));
  runHooks(state, 'culture', p, cities, addG);
  for (const [label, amount] of group) parts.push({ label, amount });
  return { total: Math.max(0, parts.reduce((s, x) => s + x.amount, 0)), parts };
}
/** Culture the next adoption costs: it rises with every policy, and a little with every city. */
export function policyCost(state: GameState, p: PlayerState): number {
  const n = adoptedCount(p), cities = Math.max(1, citiesOf(state, p.id).length);
  return Math.round((8 + 6 * n + n * n) * (1 + 0.12 * (cities - 1)));
}
/** Why this realm can't adopt this ('branch:<id>' or a policy id) now; '' if it can. */
export function policyProblem(state: GameState, p: PlayerState, id: string, ignoreCulture = false): string {
  const pc = state.content.policies;
  if (!policiesOn(state) || !pc) return 'policies are off';
  const mine = p.policies ?? [];
  if (mine.includes(id)) return 'already adopted';
  if (id.startsWith('branch:')) {
    const b = pc.branches[id.slice(7)];
    if (!b) return 'unknown';
    if (p.known.length < b.minKnown) return `opens after ${b.minKnown} discoveries`;
    if (b.excludes && mine.includes(`branch:${b.excludes}`)) return `shut out by ${pc.branches[b.excludes].name}`;
  } else {
    const pol = pc.policies[id];
    if (!pol) return 'unknown';
    if (!mine.includes(`branch:${pol.branch}`)) return `open ${pc.branches[pol.branch].name} first`;
    if (pol.requires && !mine.includes(pol.requires)) return `needs ${pc.policies[pol.requires].name} first`;
    if (pol.culture && !p.known.includes(pol.culture)) return `opens with ${state.content.knowledge[pol.culture]?.name ?? 'a discovery'} (Culture tree)`;
  }
  if (!ignoreCulture && (p.culture ?? 0) < policyCost(state, p)) return `needs ${policyCost(state, p)} culture`;
  return '';
}
export function adoptPolicy(state: GameState, p: PlayerState, id: string) {
  const pc = state.content.policies!;
  if (policyProblem(state, p, id)) return;
  p.culture = (p.culture ?? 0) - policyCost(state, p);
  (p.policies ??= []).push(id);
  const isBranch = id.startsWith('branch:');
  const b = isBranch ? pc.branches[id.slice(7)] : pc.branches[pc.policies[id].branch];
  const eff = isBranch ? b.opener : pc.policies[id].effect;
  if (!p.globalEffects.includes(eff)) p.globalEffects.push(eff);
  event(state, 'policy', isBranch ? `${p.name} embraced ${b.name}.` : `${p.name} adopted ${pc.policies[id].name}.`, [], undefined, { policy: id });
  // every policy of the branch adopted: its crown
  if (!p.policies.includes(`crown:${b.id}`) && b.policies.every(x => pc.policies[x].culture || p.policies!.includes(x)) && p.policies.includes(`branch:${b.id}`)) {
    p.policies.push(`crown:${b.id}`);
    if (!p.globalEffects.includes(b.crown)) p.globalEffects.push(b.crown);
    event(state, 'policy', `${p.name} completed ${b.name} and wears its crown.`, [], undefined, { crown: b.id });
  }
}
defineMechanic({ id: 'policies', on: policiesOn, hooks: { choices: { order: 100, run: (state, byPlayer) => { for (const [pid, o] of inOrder(byPlayer)) if (o.policy && state.players[pid].alive) adoptPolicy(state, state.players[pid], o.policy); } } } });
