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
import type { Action, KnowledgeKind, Mechanics } from './types';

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
  /** the start-menu switch that puts it in a match */
  mechanic: keyof Mechanics;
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
/** A tree's display name (the Knowledge tree's too). */
export const treeName = (id: string | undefined): string => !id || id === KNOWLEDGE_TREE ? 'Knowledge' : treeDef(id)?.name ?? id;
