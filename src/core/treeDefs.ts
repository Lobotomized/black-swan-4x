// The trees of a match. The Knowledge tree is always in play; every other tree is one entry in TREE_DEFS.
// A tree here is knowledge of its own (KnowledgeDef.tree = its id), pondered or researched with its own power
// under the Knowledge tree's rules, and generated from the entry's words and themes (laneTree in gen/content.ts).
//
// To add a tree:
//   1. add its on/off flag to Mechanics and DEFAULT_MECHANICS (types.ts), a toggle in TOGGLES (client/options.ts)
//      and its MECHANIC_VERBS / MECHANIC_CONDITIONS lists (gen/effects.ts), as for any mechanic;
//   2. add an entry below, with a power that some Action kind with an amount makes (as 'mana' makes magic).
// The engine, the view, the AI, the orders and the client's buttons, tabs and tree screen all come from this list.
// Entries are generated in the order listed, so add new ones at the end (older seeds keep their worlds).
import type { Action, KnowledgeKind, Mechanics, SkillTree } from './types';

export interface TreeDef {
  /** also KnowledgeDef.tree, the key in PlayerState.lanes and Orders.lanes, and the CSS class lane-<id> */
  id: string;
  /** shown on buttons and titles ("Culture tree") */
  name: string;
  /** the mark before its name and on its top-bar chip */
  mark: string;
  /** what its power is called ("3 culture per turn") */
  unit: string;
  /** its ink colour on buttons, tabs and the tree screen */
  color: string;
  /** the start-menu switch that puts it in a match (none: a skill tree added on the start menu) */
  mechanic?: keyof Mechanics;
  /** what gathering it is called (pondering, for the Knowledge tree) */
  gather?: string;
  /** a skill tree: its rolled settings (depth, breadth, city yield, rules, spellbook) */
  skill?: SkillTree;
  /** the effect that makes its power, per city building or realm ability (every city also makes 1) */
  power: Action['kind'];
  /** one letter (unique among trees) for the ids of what it generates */
  prefix: string;
  /** the seed key its content is generated from */
  seed: string;
  /** words for its discoveries and its buildings */
  nouns: string[];
  buildingNouns: string[];
  /** the effects its abilities lean toward */
  theme: Action['kind'][];
  /** its discoveries may open new social policies (when policies are in play) */
  policies?: boolean;
  /** Knowledge-tree discoveries of these kinds move into this tree */
  claims?: KnowledgeKind[];
  /** refinements of topics with these prefixes belong to this tree */
  techs?: string[];
}

export const KNOWLEDGE_TREE = 'knowledge';

export function describeTreeIncome(amount: number, unit: string, name: string) {
  const resource = unit === name.toLowerCase() ? name : unit;
  const subject = resource.charAt(0).toUpperCase() + resource.slice(1);
  const tree = /knowledge$/i.test(name) ? `${name} tree` : `${name} knowledge tree`;
  const yieldText = `+${amount} ${resource} per turn`;
  const purpose = `${subject} is the resource with which you learn skills in the ${tree}.`;
  return { yield: yieldText, purpose, description: `${yieldText}. ${purpose}` };
}

export const TREE_DEFS: TreeDef[] = [
  {
    id: 'culture', name: 'Culture', mark: '✿', unit: 'culture', color: '#3f6b3a', mechanic: 'cultureTree', power: 'culture', prefix: 'c', seed: 'cultureTree',
    nouns: ['Saga', 'Canon', 'Ode', 'Mythos', 'Chant', 'Fresco', 'Epic', 'Liturgy', 'Ballad', 'Tapestry', 'Masque', 'Hymnal', 'Elegy', 'Chronicle', 'Mosaic', 'Fable'],
    buildingNouns: ['Theatre', 'Amphitheatre', 'Gallery', 'Conservatory', 'Odeon', 'Scriptorium', 'Bard Hall', 'Archive', 'Opera', 'Atelier', 'Museum', 'Lyceum'],
    theme: ['culture', 'zeal', 'acclaim', 'ponderPower', 'cityDefense', 'prolong', 'sight'],
    policies: true,
  },
  {
    id: 'magic', name: 'Magic', mark: '✦', unit: 'magic', color: '#5b2f86', mechanic: 'magicTree', power: 'mana', prefix: 'm', seed: 'magicTree',
    nouns: ['Rite', 'Sigil', 'Rune', 'Cantrip', 'Litany', 'Invocation', 'Hex', 'Mystery', 'Grimoire', 'Cipher', 'Glyph', 'Arcana'],
    buildingNouns: ['Sanctum', 'Mage Tower', 'Ley Shrine', 'Star Well', 'Arcanum', 'Rune Hall', 'Moon Pool', 'Oracle'],
    theme: ['mana', 'attune', 'channel', 'scry', 'sight', 'ward', 'eureka', 'veil', 'reveal'],
    claims: ['spell'],
    techs: ['spell:'],
  },
];

export const treeDef = (id: string | undefined): TreeDef | undefined => TREE_DEFS.find(t => t.id === id);

/** Skill trees added on the start menu: their marks and colours, in order. */
const NEW_MARKS = ['☙', '❖', '♆', '✧', '☘', '⚘', '✠', '❂'];
const NEW_COLORS = ['#7a5a1a', '#1f5f7a', '#8a2f3a', '#4a6a2a', '#6a3a7a', '#2a6a5a', '#7a4a2a', '#3a4a8a'];
const NEW_NOUNS = ['Teaching', 'Precept', 'Insight', 'Secret', 'Method', 'Treatise', 'Axiom', 'Doctrine', 'Lesson', 'Art', 'Craft', 'Way'];
const NEW_BUILDING_NOUNS = ['Hall', 'House', 'School', 'Lodge', 'Circle', 'Court', 'Retreat', 'Workshop'];
/** The id of the n-th skill tree added on the start menu (1, 2, ...). */
export const newTreeId = (n: number) => `s${n}`;
/** A skill tree added on the start menu, as a tree of the match. */
export function newTreeDef(t: SkillTree, n: number): TreeDef {
  return {
    id: t.id, name: t.name, mark: t.mark ?? NEW_MARKS[n % NEW_MARKS.length], unit: t.name.toLowerCase(), color: t.color ?? NEW_COLORS[n % NEW_COLORS.length], ...(t.gather ? { gather: t.gather } : {}),
    power: 'treePower', prefix: `${t.id}_`, seed: `tree:${t.id}`, nouns: NEW_NOUNS, buildingNouns: NEW_BUILDING_NOUNS,
    theme: ['treePower', 'ponderPower', 'cityDefense', 'sight', 'prolong', 'acclaim', 'eureka'], skill: t,
  };
}
/**
 * The trees of a match besides Knowledge, in the order they are generated: the built-in trees whose switch is on
 * (with the start menu's settings for them, if any), then the skill trees added on the start menu.
 */
export function matchTrees(on: (id: keyof Mechanics) => boolean, trees?: SkillTree[]): TreeDef[] {
  const out: TreeDef[] = [];
  for (const d of TREE_DEFS) {
    if (!d.mechanic || !on(d.mechanic)) continue;
    const t = trees?.find(x => x.base === d.id);
    out.push(t ? { ...d, name: t.name, unit: t.name.toLowerCase(), ...(t.gather ? { gather: t.gather } : {}), skill: t } : d);
  }
  (trees ?? []).filter(t => !t.base).forEach((t, i) => out.push(newTreeDef(t, i)));
  return out;
}
/** A tree's display name (the Knowledge tree's too). */
export const treeName = (id: string | undefined): string => !id || id === KNOWLEDGE_TREE ? 'Knowledge' : treeDef(id)?.name ?? id;
