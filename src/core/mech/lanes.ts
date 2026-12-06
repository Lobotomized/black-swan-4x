// A mechanic: lanes. Split from engine.ts; engine.ts re-exports everything.
import { FOOD_PASSIVE } from '../base/effects';
import { mechanicOn } from '../base/helpers';
import { type PonderPart, ponderBreakdown, techFor } from '../base/pondering';
import { citiesOf } from '../base/world';
import { type CulturePart, cultureBreakdown, policiesOn } from '../mech/policies';
import { defineMechanic } from '../rules';
import type { GameState, KnowledgeDef, Lane, PlayerState, Topic } from '../types';

// ---------------------------------------------------------------- Three trees
// The Culture tree and the Magic tree are knowledge of their own (KnowledgeDef.tree). Each is pondered or
// researched like the Knowledge tree, with its own power (culture, magic) and its own topic or goal. The rules
// are the Knowledge tree's: while a tree is worked, the player's pondering fields hold that tree's (withLane).
export const cultureTreeOn = (state: GameState) => mechanicOn(state, 'cultureTree');
export const magicTreeOn = (state: GameState) => mechanicOn(state, 'magicTree');
/** Is culture in play at all (social policies, or the Culture tree)? */
export const cultureOn = (state: GameState) => policiesOn(state) || cultureTreeOn(state);
/** The trees in this match, the Knowledge tree first. */
export function lanesOf(state: GameState): Lane[] {
  return ['knowledge', ...(cultureTreeOn(state) ? ['culture' as const] : []), ...(magicTreeOn(state) ? ['magic' as const] : [])];
}
export let LANE: Lane = 'knowledge';
/** The tree being worked right now. */
export const currentLane = () => LANE;
export const laneOf = (k: KnowledgeDef | undefined): Lane => k?.tree ?? 'knowledge';
/** Is this discovery in the tree being worked? */
export const inLane = (k: KnowledgeDef | undefined) => laneOf(k) === LANE;
/** Refinements (techs) belong to a tree too: spells' to the Magic tree when it is in play. */
export function techLane(state: GameState, topic: string): Lane { return topic.startsWith('spell:') && magicTreeOn(state) ? 'magic' : 'knowledge'; }
/** Run fn with this player's pondering fields (topic, thought, barren, research) holding the given tree's. */
export function withLane<T>(state: GameState, p: PlayerState, lane: Lane, fn: () => T): T {
  if (lane === LANE) return fn();
  if (LANE !== 'knowledge') throw new Error('nested trees');
  const ls = ((p.lanes ??= {})[lane as 'culture' | 'magic'] ??= { ponderTopic: '', ponder: {}, barren: [] });
  const saved = { ponderTopic: p.ponderTopic, ponder: p.ponder, barren: p.barren, research: p.research };
  p.ponderTopic = ls.ponderTopic; p.ponder = ls.ponder; p.barren = ls.barren; p.research = ls.research;
  LANE = lane;
  try { return fn(); } finally {
    ls.ponderTopic = p.ponderTopic; ls.ponder = p.ponder; ls.barren = p.barren; ls.research = p.research;
    if (!ls.research) delete ls.research;
    p.ponderTopic = saved.ponderTopic; p.ponder = saved.ponder; p.barren = saved.barren; p.research = saved.research;
    if (!saved.research) delete p.research;
    LANE = 'knowledge';
  }
}
/** Could pondering this topic lead anywhere in the tree being worked? (Every topic counts in the Knowledge tree.) */
export function topicUseful(state: GameState, p: PlayerState, topic: Topic): boolean {
  if (LANE === 'knowledge') return true;
  if (Object.values(state.content.knowledge).some(k => inLane(k) && !k.partOf && !p.known.includes(k.id) && k.sources.includes(topic))) return true;
  return techLane(state, topic) === LANE && !!techFor(state.content, topic, p.techLevels[topic] ?? 0);
}
/** Magic per turn: every city makes 1, and buildings and abilities that make magic add more. */
export function magicBreakdown(state: GameState, p: PlayerState): { total: number; parts: CulturePart[] } {
  const parts: CulturePart[] = [];
  const cities = citiesOf(state, p.id);
  if (cities.length) parts.push({ label: `${cities.length} ${cities.length === 1 ? 'city' : 'cities'}`, amount: cities.length });
  const group = new Map<string, number>();
  const addG = (label: string, n: number) => { if (n) group.set(label, (group.get(label) ?? 0) + n); };
  for (const c of cities) for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b].effects, 'mana')) if (e.action.kind === 'mana') addG(state.content.buildings[b].name, e.action.amount);
  for (const e of FOOD_PASSIVE(state, p.globalEffects, 'mana')) if (e.action.kind === 'mana') addG(e.name, e.action.amount);
  for (const [label, amount] of group) parts.push({ label, amount });
  return { total: Math.max(0, parts.reduce((s, x) => s + x.amount, 0)), parts };
}
/** The power that works a tree: ponder power, culture or magic per turn. */
export function lanePower(state: GameState, p: PlayerState, lane: Lane): { total: number; parts: PonderPart[] } {
  return lane === 'culture' ? cultureBreakdown(state, p) : lane === 'magic' ? magicBreakdown(state, p) : ponderBreakdown(state, p);
}
defineMechanic({ id: 'culture', on: cultureOn, hooks: { realmYields: { order: 200, run: (state, p) => { p.culture = (p.culture ?? 0) + cultureBreakdown(state, p).total; } } } });
