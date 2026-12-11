// A mechanic: science. Split from engine.ts; engine.ts re-exports everything.
import { wideFactor } from '../base/costs';
import { FOOD_PASSIVE, fire } from '../base/effects';
import { mechanicOn } from '../base/helpers';
import { TIER_COST, canBuildBuilding, canBuildUnit, grantKnowledge, grantTech, isBasicUnit, knowledgeNeeds, ownsTechSubject, requirementsKnown, techFor, tierAllowed } from '../base/pondering';
import { LANE, inLane, techLane } from '../mech/lanes';
import { knownSpells } from '../mech/spells';
import { paceMul } from '../mech/tradeRoutes';
import { BOOST_SHARE, isBoosted } from '../mech/boosts';
import type { GameState, PlayerState, Topic } from '../types';

// ---------------------------------------------------------------- visible tree and Science (optional)

export const openTreeOn = (state: GameState) => mechanicOn(state, 'openTree');
export const scienceOn = (state: GameState) => mechanicOn(state, 'science');
/** The discovery that unlocks a unit or building. */
export function unlockerOf(state: GameState, key: 'unit' | 'building' | 'resource' | 'spell', id: string): string | undefined {
  const k = Object.values(state.content.knowledge).find(x => x.unlocks[key] === id);
  return k?.partOf ?? k?.id;
}
/** Science aims straight at what it wants (no dead ends, no luck), so each step costs more than a ponder. */
export const SCIENCE_FACTOR = 1.8;
/** Civ 5 tech tree (with Science): Civ 5's tech costs by era, as a multiple of the first era's (Ancient 1 … Information 91) */
export const CIV_ERA_COST = [1, 3.2, 8.8, 17, 29, 43, 62, 91];
export const CIV_CAPITAL_SCIENCE = 3;
export const civTechOn = (state: GameState) => mechanicOn(state, 'civTech');
export const civPrereqCache = new WeakMap<object, Map<string, string[]>>();
/**
 * Civ 5 tech tree: a discovery needs every one of its discoveries of an earlier tier (as Civ 5 techs need all their
 * prerequisites); one that names none needs the first discovery of the tier before (its own links first).
 */
export function civPrereqs(state: GameState, id: string): string[] {
  const c = state.content;
  let cache = civPrereqCache.get(c);
  if (!cache) civPrereqCache.set(c, cache = new Map());
  const hit = cache.get(id);
  if (hit) return hit;
  const lead = (x: string) => c.knowledge[x]?.partOf ?? x;
  const k = c.knowledge[lead(id)];
  const group = [k, ...(k.bundle ?? []).map(m => c.knowledge[m]).filter(Boolean)];
  const out = new Set<string>();
  for (const g of group) for (const src of g.sources) {
    if (!src.startsWith('knowledge:')) continue;
    const n = c.knowledge[src.slice(10)];
    // Civ 5 tech tree: a tech's prerequisites are just what leads to it (in its own era too)
    if (n && (k.col !== undefined ? lead(n.id) !== k.id : n.tier < k.tier) && n.tree === k.tree) out.add(lead(n.id));
  }
  if (!out.size && k.tier > 1) {
    const prev = Object.values(c.knowledge).filter(x => x.tier === k.tier - 1 && x.tree === k.tree && !x.partOf);
    const pick = prev.find(x => k.related.includes(x.id)) ?? prev.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))[0];
    if (pick) out.add(pick.id);
  }
  const res = [...out];
  cache.set(id, res);
  return res;
}
/** Civ 5 tech tree: a tier's cost, its era's share of the Civ 5 cost curve (tier 1 costs what it always did). */
export function civTierCost(state: GameState, tier: number): number {
  const depth = Math.max(1, state.content.tree?.depth ?? 8);
  const era = depth === 1 ? 0 : (tier - 1) * 7 / (depth - 1);
  const lo = Math.floor(Math.min(7, Math.max(0, era))), hi = Math.min(7, lo + 1), f = era - lo;
  return TIER_COST[1] * (CIV_ERA_COST[lo] * (1 - f) + CIV_ERA_COST[hi] * f);
}
/** Research a discovery costs (tier cost, less any mentors for related discoveries). Refinements: `tech:topic:level`. */
export function researchCost(state: GameState, p: PlayerState, id: string): number {
  const wide = wideFactor(state, p.id);
  if (id.startsWith('tech:')) return Math.round(TIER_COST[Math.min(4, 1 + Number(id.split(':').pop()))] * SCIENCE_FACTOR * wide * paceMul(state));
  const k = state.content.knowledge[id];
  const own = state.content.knowledge[k.partOf ?? id]?.cost;
  let cost = Math.round((own !== undefined ? own : civTechOn(state) ? civTierCost(state, k.tier) : TIER_COST[k.tier]) * SCIENCE_FACTOR * wide * paceMul(state));
  if (k.related.some(r => p.known.includes(r))) for (const e of FOOD_PASSIVE(state, p.globalEffects, 'mentor')) if (e.action.kind === 'mentor') cost -= e.action.amount;
  if (isBoosted(state, p, id)) cost = Math.round(cost * (1 - BOOST_SHARE)); // Eurekas and Inspirations
  return Math.max(2, cost);
}
/** Is one of a discovery's sources open to this realm? Land always is; a discovery, unit or building needs knowing it. */
export function sourceOpen(state: GameState, p: PlayerState, topic: Topic): boolean {
  const [kind, id] = topic.split(':');
  if (kind === 'terrain' || topic === 'everything') return true;
  if (kind === 'knowledge') return p.known.includes(id);
  if (kind === 'unit') return canBuildUnit(state, p, id);
  if (kind === 'building') return canBuildBuilding(state, p, id);
  if (kind === 'spell') return knownSpells(state, p).includes(id);
  return false;
}
/** Can this discovery be researched right now? */
export function researchable(state: GameState, p: PlayerState, id: string): boolean {
  if (id.startsWith('tech:')) return refinements(state, p).includes(id);
  const k = state.content.knowledge[id];
  if (!k || (p.known.includes(id) && !k.repeatableUnit) || !inLane(k) || k.partOf) return false;
  if ((civTechOn(state) || k.needsAll) && !civPrereqs(state, id).every(n => p.known.includes(n))) return false;
  // Civ 5 tech tree: no tier gate (the prerequisites are the gate)
  return (k.col !== undefined || (tierAllowed(p, k.tier) && requirementsKnown(state, p, k))) && k.sources.some(t => sourceOpen(state, p, t));
}
/** Refinements open to research: the next level of every topic whose subject the realm has. */
export function refinements(state: GameState, p: PlayerState): string[] {
  const out: string[] = [];
  // Civ 5 tech tree: discoveries only, no refinements
  if (civTechOn(state)) return out;
  for (const topic of Object.keys(state.content.techs).sort()) {
    const lvl = p.techLevels[topic] ?? 0;
    const t = techFor(state.content, topic, lvl);
    if (t && techLane(state, topic) === LANE && ownsTechSubject(state, p, t.subject)) out.push(`tech:${topic}:${lvl}`);
  }
  return out;
}
/**
 * The steps to a goal: every discovery still missing on the cheapest way there, prerequisites first, the goal last.
 * null if there is no way (or the goal is already known).
 */
export function researchPlanner(state: GameState, p: PlayerState, keepFailures: boolean) {
  const c = state.content;
  const memo = new Map<string, string[] | null>(), civTech = civTechOn(state);
  // a branch cut short by a loop back to a step still being planned says nothing about the step on its own: such results are not kept
  let cuts = 0;
  const plan = (id: string, stack: Set<string>): string[] | null => {
    if (p.known.includes(id)) return [];
    // a bundle's member is reached through its bundle
    const lead = c.knowledge[id]?.partOf;
    if (lead) return plan(lead, stack);
    // a step in another tree can't be researched from this one
    if (!inLane(c.knowledge[id])) return null;
    if (memo.has(id)) return memo.get(id)!;
    if (stack.has(id)) { cuts++; return null; }
    stack.add(id);
    const cutsBefore = cuts;
    const k = c.knowledge[id];
    const parts: string[][] = [];
    // what it needs (the resources a unit or building is made of; with Learn in order, all its effect names) comes first
    let ok = true;
    // (Civ 5 tech tree: a tech needs only its prerequisites; what its units are made of is the units' own business)
    if (k.col === undefined) for (const n of knowledgeNeeds(state, id)) { const pl = plan(n, stack); if (!pl) { ok = false; break; } parts.push(pl); }
    // Civ 5 tech tree: every prerequisite first
    if (ok && (civTech || k.needsAll)) for (const n of civPrereqs(state, id)) { const pl = plan(n, stack); if (!pl) { ok = false; break; } parts.push(pl); }
    // then the cheapest open source (Civ 5 tech tree: only through earlier eras, the way its prerequisites run)
    const down = (n: string | undefined) => !n || (civTech && (k.col !== undefined ? (c.knowledge[n]?.col ?? 0) >= k.col : (c.knowledge[n]?.tier ?? 0) >= k.tier)) ? null : plan(n, stack);
    let best: string[] | null = null;
    if (ok) for (const t of k.sources) {
      const [kind, sid] = t.split(':');
      const via = kind === 'terrain' || t === 'everything' ? [] : kind === 'knowledge' ? down(sid)
        : kind === 'unit' ? (sid === c.settler || isBasicUnit(state, sid) ? [] : down(unlockerOf(state, 'unit', sid)))
        : kind === 'building' ? down(unlockerOf(state, 'building', sid))
        : kind === 'spell' ? down(unlockerOf(state, 'spell', sid)) : null;
      if (via && (!best || cost(via) < cost(best))) best = via;
    }
    stack.delete(id);
    const out = ok && best ? [...new Set([...parts.flat(), ...best, id])] : null;
    if ((out || keepFailures) && (!civTech || cuts === cutsBefore)) memo.set(id, out);
    return out;
  };
  const cost = (ids: string[]) => ids.reduce((s, id) => s + TIER_COST[c.knowledge[id].tier], 0);
  // Known prerequisites stay satisfied. Only an explicitly chosen repeatable goal is paid for again.
  return (id: string) => c.knowledge[id]?.repeatableUnit && p.known.includes(id)
    ? researchable(state, p, id) ? [id] : null
    : plan(id, new Set());
}
export function researchPath(state: GameState, p: PlayerState, target: string): string[] | null {
  if (!target) return null;
  if (target.startsWith('tech:')) return researchable(state, p, target) ? [target] : null;
  return researchPlanner(state, p, true)(target);
}
/** Science: the way to every discovery not yet known, planned together (a shared plan of what is reachable). */
export function researchPaths(state: GameState, p: PlayerState): Map<string, string[] | null> {
  const plan = researchPlanner(state, p, false);
  const out = new Map<string, string[] | null>();
  for (const k of Object.values(state.content.knowledge)) if ((!p.known.includes(k.id) || k.repeatableUnit) && inLane(k) && !k.partOf) out.set(k.id, plan(k.id));
  return out;
}
/** What the research works on now: the first open step toward the goal, or (while a tier is still closed) the cheapest open discovery. */
/** Science: every step research will take to reach the goal, in order, as things stand (with what fills the wait for a closed tier). */
export function researchRoute(state: GameState, p: PlayerState, goal: string): string[] {
  if (!goal || goal.startsWith('tech:')) return researchPath(state, p, goal) ?? [];
  if (p.known.includes(goal) && state.content.knowledge[goal]?.repeatableUnit) return researchPath(state, p, goal) ?? [];
  const sim = { ...p, known: [...p.known], research: { target: goal, progress: 0 } } as PlayerState;
  const out: string[] = [];
  for (let i = 0; i < 80 && !sim.known.includes(goal); i++) {
    const s = researchStep(state, sim);
    if (!s || s.startsWith('tech:') || sim.known.includes(s)) break;
    out.push(s); sim.known.push(s);
  }
  return out;
}
export function researchStep(state: GameState, p: PlayerState): string | undefined {
  const goal = p.research?.target;
  if (!goal) return undefined;
  const path = researchPath(state, p, goal);
  if (!path) return undefined;
  const open = path.find(id => researchable(state, p, id));
  if (open) return open;
  // a higher tier opens after enough discoveries: learn the cheapest open one meanwhile
  const filler = Object.keys(state.content.knowledge).filter(id => !p.known.includes(id) && researchable(state, p, id))
    .sort((a, b) => researchCost(state, p, a) - researchCost(state, p, b) || a.localeCompare(b));
  return filler[0];
}
/** End of a round, Science: research gathered goes into the current step; a finished step is learned at once. */
export function advanceResearch(state: GameState, p: PlayerState) {
  const r = (p.research ??= { target: '', progress: 0 });
  if (r.target && p.known.includes(r.target) && !state.content.knowledge[r.target]?.repeatableUnit) r.target = '';
  if (r.target && !researchPath(state, p, r.target)) r.target = '';
  for (let n = 0; n < 6; n++) {
    const step = researchStep(state, p);
    if (!step) break;
    const cost = researchCost(state, p, step);
    if (r.progress < cost) break;
    r.progress -= cost;
    learn(state, p, step);
    if (step === r.target) { r.target = ''; break; }
  }
}
export function learn(state: GameState, p: PlayerState, id: string) {
  if (id.startsWith('tech:')) { const parts = id.split(':'); grantTech(state, p, parts.slice(1, -1).join(':'), Number(parts[parts.length - 1])); }
  else grantKnowledge(state, p, id, 'science');
  fire(state, 'ponderComplete', { player: p.id, depth: 0 });
}
/** eureka: finish the current step at once (if it is of this tier or lower), else push it on. */
export function eureka(state: GameState, p: PlayerState, tier: number) {
  if (!scienceOn(state)) return;
  const step = researchStep(state, p);
  if (!step) return;
  const t = step.startsWith('tech:') ? Math.min(4, 1 + Number(step.split(':').pop())) : state.content.knowledge[step].tier;
  if (t <= tier) { learn(state, p, step); if (p.research?.target === step) p.research.target = ''; }
  else (p.research ??= { target: '', progress: 0 }).progress += TIER_COST[tier] * paceMul(state);
}
