// A mechanic: lanes. Split from engine.ts; engine.ts re-exports everything.
import { mapResourcePower } from './mapResources';
import { rulerKnowledge } from './schoolDynasty';
import { FOOD_PASSIVE } from '../base/effects';
import { mechanicOn, setTreeRules } from '../base/helpers';
import { TIER_COST } from '../base/pondering';
import { type PonderPart, ponderBreakdown, techFor } from '../base/pondering';
import { citiesOf } from '../base/world';
import { type CulturePart, cultureBreakdown, policiesOn } from '../mech/policies';
import { defineMechanic } from '../rules';
import { KNOWLEDGE_TREE, type TreeDef, matchTrees } from '../treeDefs';
import { CITY_YIELD_SHARE, type Action, type GameState, type KnowledgeDef, type Lane, type PlayerState, type Topic } from '../types';
import { paceMul } from '../mech/tradeRoutes';
import { bonusTreePower } from '../mech/treeBonuses';

// ---------------------------------------------------------------- Trees
// Every tree besides Knowledge (Culture, Magic, ... one entry each in TREE_DEFS) is knowledge of its own
// (KnowledgeDef.tree). Each is pondered or researched like the Knowledge tree, with its own power and its own topic
// or goal. The rules are the Knowledge tree's: while a tree is worked, the player's pondering fields hold that tree's (withLane).
export const cultureTreeOn = (state: GameState) => mechanicOn(state, 'cultureTree');
export const magicTreeOn = (state: GameState) => mechanicOn(state, 'magicTree');
/** Is culture in play at all (social policies, or the Culture tree)? */
export const cultureOn = (state: GameState) => policiesOn(state) || cultureTreeOn(state);
/** The trees in this match besides Knowledge: the built-in ones switched on, then the skill trees from the start menu. */
export function treesOf(state: GameState): TreeDef[] { return matchTrees(id => mechanicOn(state, id), state.settings.trees); }
/** One tree of this match (not the Knowledge tree). */
export const treeOf = (state: GameState, lane: Lane): TreeDef | undefined => treesOf(state).find(t => t.id === lane);
/** The trees in this match, the Knowledge tree first. */
export function lanesOf(state: GameState): Lane[] {
  return [KNOWLEDGE_TREE, ...treesOf(state).map(t => t.id)];
}
export let LANE: Lane = KNOWLEDGE_TREE;
/** The tree being worked right now. */
export const currentLane = () => LANE;
export const laneOf = (k: KnowledgeDef | undefined): Lane => k?.tree ?? KNOWLEDGE_TREE;
/** Is this discovery in the tree being worked? */
export const inLane = (k: KnowledgeDef | undefined) => laneOf(k) === LANE;
/** Refinements (techs) belong to a tree too: to the first tree in play that takes their topic (spells' to the Magic tree), else Knowledge. */
export function techLane(state: GameState, topic: string): Lane {
  // a spell of a skill tree's own spellbook is refined in that tree
  if (topic.startsWith('spell:')) { const own = state.content.spells?.[topic.slice(6)]?.tree; if (own) return own; }
  return treesOf(state).find(t => t.techs?.some(pre => topic.startsWith(pre)))?.id ?? KNOWLEDGE_TREE;
}
/** Run fn with this player's pondering fields (topic, thought, barren, research) holding the given tree's. */
export function withLane<T>(state: GameState, p: PlayerState, lane: Lane, fn: () => T): T {
  if (lane === LANE) return fn();
  if (LANE !== KNOWLEDGE_TREE) throw new Error('nested trees');
  const ls = ((p.lanes ??= {})[lane] ??= { ponderTopic: '', ponder: {}, barren: [] });
  const saved = { ponderTopic: p.ponderTopic, ponder: p.ponder, barren: p.barren, research: p.research };
  p.ponderTopic = ls.ponderTopic; p.ponder = ls.ponder; p.barren = ls.barren; p.research = ls.research;
  LANE = lane;
  setTreeRules(treeOf(state, lane)?.skill?.rules);
  try { return fn(); } finally {
    setTreeRules(undefined);
    ls.ponderTopic = p.ponderTopic; ls.ponder = p.ponder; ls.barren = p.barren; ls.research = p.research;
    if (!ls.research) delete ls.research;
    p.ponderTopic = saved.ponderTopic; p.ponder = saved.ponder; p.barren = saved.barren; p.research = saved.research;
    if (!saved.research) delete p.research;
    LANE = KNOWLEDGE_TREE;
  }
}
/** Could pondering this topic lead anywhere in the tree being worked? (Every topic counts in the Knowledge tree.) */
export function topicUseful(state: GameState, p: PlayerState, topic: Topic): boolean {
  if (LANE === KNOWLEDGE_TREE) return true;
  if (Object.values(state.content.knowledge).some(k => inLane(k) && !k.partOf && (!p.known.includes(k.id) || k.repeatableUnit) && k.sources.includes(topic))) return true;
  return techLane(state, topic) === LANE && !!techFor(state.content, topic, p.techLevels[topic] ?? 0);
}
/** Skill trees: what every city gives a tree each turn (1, or the start menu's share of a first-tier discovery's cost). */
export function perCity(state: GameState, t: TreeDef | undefined): number {
  if (t?.skill?.cityPower !== undefined) return t.skill.cityPower;
  return t?.skill?.cityYield ? Math.max(1, Math.round(TIER_COST[1] * paceMul(state) * CITY_YIELD_SHARE[t.skill.cityYield])) : 1;
}
export function treePowerAmount(a: Action, kind: Action['kind'], tree?: TreeDef): number {
  return a.kind !== kind || (a.kind === 'treePower' && a.tree !== tree?.id) ? 0 : 'amount' in a && typeof a.amount === 'number' ? a.amount : 0;
}
/** A tree's power per turn: every city makes 1 (or what the start menu set), and buildings, units and abilities with its power effect (such as 'mana') add more. */
export function powerBreakdown(state: GameState, p: PlayerState, kind: Action['kind'], tree?: TreeDef): { total: number; parts: CulturePart[] } {
  const parts: CulturePart[] = [];
  const cities = citiesOf(state, p.id), each = perCity(state, tree);
  // (Holy, Death and Nature: cities make none, and say nothing)
  if (cities.length && each > 0) parts.push({ label: `${cities.length} ${cities.length === 1 ? 'city' : 'cities'}${each > 1 ? ` × ${each}` : ''}`, amount: cities.length * each });
  const group = new Map<string, number>();
  const addG = (label: string, n: number) => { if (n) group.set(label, (group.get(label) ?? 0) + n); };
  const amount = (a: Action) => treePowerAmount(a, kind, tree);
  for (const c of cities) for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b].effects, kind)) addG(state.content.buildings[b].name, amount(e.action));
  for (const e of FOOD_PASSIVE(state, p.globalEffects, kind)) addG(e.name, amount(e.action));
  // a skill tree's power also comes from units that make it
  if (kind === 'treePower') for (const u of Object.values(state.units)) if (u.owner === p.id) { const d = state.content.units[u.type]; if (d) for (const e of FOOD_PASSIVE(state, d.effects, kind)) addG(d.name, amount(e.action)); }
  // a skill tree's power from tech bonuses (Holy, Death and Nature: Necromancy)
  if (kind === 'treePower' && tree) bonusTreePower(state, p, tree.id, addG);
  // a skill tree's power from map resources in the realm's land (Holy, Death and Nature: the Altars)
  if (kind === 'treePower' && tree) mapResourcePower(state, p, tree.id, addG);
  // a skill tree's power from the ruler (Dynasties of Holy, Death and Nature)
  if (kind === 'treePower' && tree) rulerKnowledge(state, p, tree.id, addG);
  for (const [label, amount] of group) parts.push({ label, amount });
  return { total: Math.max(0, parts.reduce((s, x) => s + x.amount, 0)), parts };
}
/** Magic per turn: every city makes 1, and buildings and abilities that make magic add more. */
export const magicBreakdown = (state: GameState, p: PlayerState) => powerBreakdown(state, p, 'mana');
/** The power that works a tree: ponder power for Knowledge, culture (with social policies' sources) for Culture, else its power effect. */
export function lanePower(state: GameState, p: PlayerState, lane: Lane): { total: number; parts: PonderPart[] } {
  if (lane === KNOWLEDGE_TREE) return ponderBreakdown(state, p);
  const def = treeOf(state, lane);
  if (lane === 'culture') {
    // the start menu may give the Culture tree more than social policies' 1 culture a city
    const c = cultureBreakdown(state, p), extra = (perCity(state, def) - 1) * citiesOf(state, p.id).length;
    return extra > 0 ? { total: c.total + extra, parts: [...c.parts, { label: `${def!.name} tree: cities`, amount: extra }] } : c;
  }
  return def ? powerBreakdown(state, p, def.power, def) : { total: 0, parts: [] };
}
defineMechanic({ id: 'culture', on: cultureOn, hooks: { realmYields: { order: 200, run: (state, p) => { p.culture = (p.culture ?? 0) + cultureBreakdown(state, p).total; } } } });
