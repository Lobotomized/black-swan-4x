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
