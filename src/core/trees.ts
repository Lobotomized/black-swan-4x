// Pre-built trees: hand-picked knowledge trees, the same in every match that picks them. Each one was chosen
// from many generated trees for balance (every tier has an attacker and a defender, strength rises tier by tier,
// no resource gates most of the army, ships and a carrier exist, and AI-vs-AI games end in a fair time).
// A theme renames a tree after a real-world history; its numbers stay as picked.

export interface TreeBlueprint {
  id: string; name: string; blurb: string;
  /** the seed the tree is generated from (the map still comes from the match seed) */
  contentSeed: number;
  depth: number; breadth: number;
  theme?: 'civ';
}

export const TREE_BLUEPRINTS: TreeBlueprint[] = [
  {
    id: 'even', name: 'Even Ground', contentSeed: 1775118300, depth: 4, breadth: 1,
    blurb: 'The standard shape, picked for fairness: every tier has a clear attacker and defender, and each tier is stronger than the last. AI games are as long as a standard match and every seat wins about as often.',
  },
  {
    id: 'long', name: 'Long Road', contentSeed: 4112119562, depth: 6, breadth: 0.8,
    blurb: 'Six tiers, a little narrower: a long climb with a steady rise in strength and few dead ends.',
  },
  {
    id: 'broad', name: 'Broad Plains', contentSeed: 573268269, depth: 3, breadth: 1.5,
    blurb: 'Three tiers, half again as wide: many choices early, a short climb to the top.',
  },
  {
    id: 'tide', name: 'Tidewater', contentSeed: 1121811471, depth: 4, breadth: 1.2,
    blurb: 'A seafaring tree: four or more ships and sea-going units, a transport among them, and a balanced army on land.',
  },
  {
    id: 'scholars', name: "Scholars' Path", contentSeed: 1775118300, depth: 5, breadth: 1,
    blurb: 'Five tiers with three or more scholar units that raise ponder power, for a realm that thinks its way forward.',
  },
  {
    id: 'civ', name: 'Civilization', contentSeed: 2124470517, depth: 8, breadth: 1.3, theme: 'civ',
    blurb: 'A history tree in eight eras (Ancient, Classical, Medieval, Renaissance, Industrial, Modern, Atomic, Information), about 70 discoveries, with real-world names: Agriculture and Bronze Working, Spearmen and Knights, Granary and Library, Iron, Horses, Wheat and Gold.',
  },
];

/** 'generated' (a new tree every match, the standard), a pre-built tree's id, or 'random' (any of them) */
export type TreeChoice = string;
export const TREE_CHOICES = (): string[] => ['generated', ...TREE_BLUEPRINTS.map(b => b.id)];
export const blueprintOf = (id?: string): TreeBlueprint | undefined => TREE_BLUEPRINTS.find(b => b.id === id);

/**
 * Prebuilt skills: ready-made trees that are data from other games, chosen like a pre-built tree. Each sets the
 * Civ options it stands for (and the visible tree and Science they need); a tree of its own lies under it.
 */
export interface PrebuiltSkill { id: string; name: string; blurb: string; tree?: string; mechanics: { civTech: boolean; civTree: boolean; civ6Tree: boolean; starterTree?: boolean; schoolTrees?: boolean } }
export const PREBUILT_SKILLS: PrebuiltSkill[] = [
  { id: 'civ5costs', name: 'Civ 5 tech costs', mechanics: { civTech: true, civTree: false, civ6Tree: false },
    blurb: 'A generated tree researched at Civilization V\'s costs: each era dearer on that game\'s curve, every prerequisite needed, science from citizens, no refinements. Sets the visible tree and Science.' },
  { id: 'civ5', name: 'Civ 5 tech tree', tree: 'civ', mechanics: { civTech: true, civTree: true, civ6Tree: false },
    blurb: 'The 74 techs of Civilization V, each in its place with its prerequisites, its cost and its unlocks, under names of our own, at Civ 5 costs. Sets the visible tree and Science.' },
  { id: 'civ6', name: 'Civ 6 tech tree', tree: 'civ', mechanics: { civTech: true, civTree: false, civ6Tree: true },
    blurb: 'The 77 techs of Civilization VI (with Gathering Storm and the Future era), each in its place with its prerequisites, its cost and its unlocks, under names of our own, at Civ 5 costs. Sets the visible tree and Science.' },
  { id: 'starter', name: 'Starter tree', tree: 'even', mechanics: { civTech: false, civTree: false, civ6Tree: false, starterTree: true },
    blurb: 'For new players: 12 discoveries in four tiers, each unlocking one thing you can see (Farming, Bronze Working, Scouting; Pottery, Writing, Archery, Horseback Riding; Masonry, Currency, Iron Working; Mathematics and Philosophy, which unlocks the Great Library when the Wonder victory is on). Sets the visible tree and Science.' },
  { id: 'schools', name: 'Holy, Death and Nature', mechanics: { civTech: false, civTree: false, civ6Tree: false, starterTree: false, schoolTrees: true },
    blurb: 'The knowledge tree goes, and three hand-made trees take its place: Holy, Death and Nature, each researched with its own power. Cities make none of it: the Schools of Holy, Death and Nature (which any city can build from the start, each +2 of all three), the Temple, Church, Moonwell, Priests and Necromancy do. Sets the visible tree and Science.' },
];
export const skillOf = (id?: string): PrebuiltSkill | undefined => PREBUILT_SKILLS.find(s => s.id === id);
/** What "Random" in the Prebuilt skills list picks from: a generated tree, every pre-built tree, every prebuilt skill. */
export const SKILL_CHOICES = (): string[] => [...TREE_CHOICES(), ...PREBUILT_SKILLS.map(s => s.id)];
