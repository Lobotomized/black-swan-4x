// Holy, Death and Nature (a Prebuilt skill, option schoolTrees): the knowledge tree goes, and three hand-made trees
// take its place, each researched with its own power (Holy, Death, Nature). Cities make none of the three: the Schools
// (which any city can build from the start, each +2 of its own), the Temple, Church, Moonwell, Priests and Necromancy
// do. Every number below is as Ivan wrote it: production costs, Food, speed, dice faces and research costs (exact).
//
// To change the trees, edit the lists below. A unit: name, its dice, speed, production and Food; `range` and `shot`
// make it shoot (with Ranged attacks); `basic: true` lets any city build it from turn 1 with no skill (no skill below
// should unlock it); `domain: 'water'` makes it a ship (only coastal cities build it), `carry` lets it carry land
// units and `unload` gives it the Unload skill (set the unit aboard down on land next to it); `mana` and `manaRegen` set its Mana (only with the Mana option). A building: name, production, and what it gives. A discovery: its tree, level
// (column), row, research cost, what it comes from (all of them are needed), and what it unlocks or improves.
// A spell (SCHOOL_SPELLS, only with Magic (spellbook) on): the discovery that teaches it, and what each cast does and costs.
import type { Action, BuildingDef, Content, Die, Domain, Effect, KnowledgeBonus, KnowledgeDef, SkillTree, SpellDef, SpellTarget, Terrain, UnitTypeDef } from '../core/types';
import { SCIENCE_FACTOR } from '../core/mech/science';
import type { UnitIcon } from '../core/unitIcons';
import { describeEffect, namerOf } from './effects';

export type SchoolTree = 'holy' | 'death' | 'nature';
/** The three trees, as skill trees of the match: no power from cities, their own marks and colours. */
export const SCHOOL_TREES: SkillTree[] = [
  { id: 'holy', name: 'Holy', gather: 'Research', cityPower: 0, mark: '✠', color: '#9a7414' },
  { id: 'death', name: 'Death', gather: 'Research', cityPower: 0, mark: '☠', color: '#4b3b55' },
  { id: 'nature', name: 'Nature', gather: 'Research', cityPower: 0, mark: '☘', color: '#2f6a34' },
];
export const SCHOOL_TREE_IDS = SCHOOL_TREES.map(t => t.id);
/** Every city's defence die. */
export const SCHOOL_CITY_DIE = [3, 4, 5, 6];

export interface SchoolUnit {
  /** any city can build it from the start, without a skill */
  basic?: boolean;
  /** 'water': a ship (absent: a land unit) */
  domain?: Domain;
  /** carries this many land units (they go down with it) */
  carry?: number;
  /** the Unload skill: sets the unit it carries down on land next to it */
  unload?: boolean;
  rollAura?: number;
  flying?: boolean;
  /** Unit vision: how many tiles around it the unit sees (absent: the standard sight radius) */
  vision?: number;
  /** the raise skill, once for each type: instead of moving, it summons a unit of that type on an empty land tile next to it (`label` names the skill's button) */
  raises?: { unit: string; label: string }[];
  /** Mana (with the Mana option only): the most mana it holds (0: none) and what it regains each turn; absent: rolled from the start menu's Mana settings */
  mana?: number; manaRegen?: number;
  /** Unit levels (with the Unit levels option only): its level progression (one step a level, the gains to pick from); absent: rolled from the start menu's Unit levels settings, []: no levels */
  levels?: import('../core/types').LevelStep[];
  /** the Turn to island skill: it turns into an island with a city of yours on it, where it stands on the water */
  island?: boolean;
  id: string; name: string; attack: number[]; defense: number[]; mv: number; cost: number; food: number;
  /** shoots this far, rolling the `shot` die (with Ranged attacks) */
  range?: number; shot?: number[];
  /** a skill tree's power it makes each turn while it lives */
  power?: { tree: SchoolTree; amount: number };
  /** when it dies in battle, every face of the dice of the foe that killed it moves by this much */
  lastCurse?: number;
  /** in a fight on this terrain, its weakest faces (this many) are set aside from its Attack and Defense dice for that fight */
  homeGround?: { terrain: Terrain; faces: number };
}
const schoolIcons: Record<string, UnitIcon> = {
  hdnFaeries: 'faerie', hdnBoar: 'boar', hdnEnt: 'ent', hdnElf: 'elf',
  hdnSkeleton: 'skeleton', hdnSkelArcher: 'boneBow', hdnPlague: 'plagueMask',
  hdnCerberos: 'cerberos', hdnReaper: 'scythe', hdnGolem: 'golem', hdnNecromancer: 'skeleton',
  hdnCrusader: 'crusader', hdnPriest: 'chalice', hdnAngel: 'angel', hdnSeaTurtle: 'turtle',
};
export const SCHOOL_UNITS: SchoolUnit[] = [
  // Nature
  { id: 'hdnFaeries', name: 'Faeries', flying: true, attack: [0, 2,  4], defense: [0, 2], mv: 5, cost: 6, food: 1 },
  { id: 'hdnBoar', name: 'Wild Boar',  attack: [3,4,5,6], defense: [3,4,5,6], mv: 3, cost: 6, food: 3, homeGround: { terrain: 'forest', faces: 1 } },
  { id: 'hdnEnt', name: 'Ent', attack: [6, 8, 10], defense: [8, 10], mv: 1, cost: 18, food: 3 },
  { id: 'hdnSeaTurtle', name: 'Giant Sea Turtle', domain: 'water', island: true, attack: [], defense: [6, 8, 10], mv: 3, cost: 20, food: 3, vision: 2 },
  { id: 'hdnElf', name: 'Elf', attack: [2, 3, 4], defense: [2, 3, 4], mv: 3, cost: 12, food: 1, range: 3, vision:5, shot: [3, 4, 5, 6] },
  // Death
  { id: 'hdnSkeleton', name: 'Skeleton', attack: [1, 2, 3, 4,5], defense: [1, 2, 3, 4, 5], mv: 2, cost: 4, food: 0, vision:1 },
  { id: 'hdnSkelArcher', name: 'Skeleton Archer', attack: [1, 2, 3, 4,5], defense: [1, 2, 3, 4,5], mv: 1, cost: 4, food: 0, range: 2, shot: [1, 2, 3, 4,5], vision:0 },
  { id: 'hdnPlague', name: 'Plague Doctor', attack: [3, 4, 5, 6], defense: [3, 4, 5, 6], mv: 2, cost: 10, food: 2, lastCurse: -2 },
  { id: 'hdnCerberos', name: 'Cerberos', attack: [3,4,5, 5, 5,  10], defense: [5, 6, 7, 8], mv: 3, cost: 12, food: 3 },
  { id: 'hdnReaper', name: 'Reaper', flying: true, attack: [6, 6, 6, 6, 6, 6, 999999999], defense: [2, 3, 4], mv: 3, cost: 30, food: 0 },
  { id: 'hdnGolem', name: 'Golem', attack: [5,6,7], defense: [5,6,7], mv: 1, cost: 12, food: 0, vision:1 },
  { id: 'hdnNecromancer', name: 'Necromancer', attack: [4,5,6,7,8], defense: [4,5,6,7,8], mv: 2, cost: 24, food: 2, raises: [{ unit: 'hdnSkeleton', label: 'Summon a skeleton' }, { unit: 'hdnSkelArcher', label: 'Summon a skeleton archer' }] },
  { id: 'hdnGhostShip', name: 'Ghost Ship', domain: 'water',  attack: [4,5,6,7], defense: [4,5,6,7], mv: 3, cost: 12, food: 0 },

  
  // Holy
  { id: 'hdnCrusader', name: 'Crusader', attack: [2, 3, 4, 5], defense: [2, 3, 4, 5], mv: 2, cost: 8, food: 1 },
  { id: 'hdnPriest', name: 'Priest', attack: [1, 2, 3], defense: [1, 2, 3], mv: 4, cost: 16, food: 1, power: { tree: 'holy', amount: 1 }, rollAura: 1 },
  { id: 'hdnFrigate', name: 'Frigate', domain: 'water', attack: [2, 3, 4, 5], defense: [2, 3, 4, 5], mv: 4, cost: 12, food: 1,range: 3, shot: [2, 3, 4, 5] },

  { id: 'hdnAngel', name: 'Angel', flying: true, attack: [6,8, 10, 12], defense: [4, 5, 6], mv: 5, cost: 25, food: 3, vision:5 },

  // Buildable from the start (basic)
  { id: 'sbShip', name: 'Ship', basic: true, domain: 'water', attack: [1, 2, 3, 4, 5, 6], defense: [1, 2, 3, 4, 5, 6], mv: 3, cost: 8, food: 1, carry: 1, unload: true },
];

export interface SchoolBuilding {
  id: string; name: string; cost: number;
  /** any city can build it from the start */
  basic?: boolean;
  /** skill tree power it makes each turn */
  power?: Partial<Record<SchoolTree, number>>;
  /** raises the Food limit while it stands */
  food?: number;
  /** what it improves in its city while it stands (as a discovery's bonus, without target and name) */
  bonuses?: Omit<SchoolBonus, 'target' | 'name'>[];
}
export const SCHOOL_BUILDINGS: SchoolBuilding[] = [
  { id: 'hdnSchoolNature', name: 'School of Nature', cost: 14, basic: true, power: { nature: 2 } },
  { id: 'hdnSchoolDeath', name: 'School of Death', cost: 14, basic: true, power: { death: 2 } },
  { id: 'hdnSchoolHoly', name: 'School of Holy', cost: 14, basic: true, power: { holy: 2 } },
  { id: 'hdnLivingWall', name: 'Living Wall', cost: 8, bonuses: [{ raise: 1, text: 'Each city with a Living Wall: +1 on every face of its defence die.' }] },
  { id: 'hdnMoonwell', name: 'Moonwell', cost: 6, power: { nature: 3 } },
  { id: 'hdnBoneFactory', name: 'Bone Factory', cost: 10, bonuses: [{ production: 2, text: 'Each city with a Bone Factory: +2 production.' }] },
  { id: 'hdnBoneFortress', name: 'Bone Fortress', cost: 30, bonuses: [{ raise: 2, text: 'Each city with a Bone Fortresss: +2 on every face of its defence die.' }] },

  { id: 'hdnFarm', name: 'Farm', cost: 6, food: 2 },
  { id: 'hdnTemple', name: 'Temple', cost: 8, power: { holy: 3 } }, 
  { id: 'hdnChurch', name: 'Church', cost: 10, power: { holy: 5 } },
];

/**
 * What a discovery improves, by name (units by their name; a building's bonus holds in each city that has it).
 * What a building does itself goes on the building (`bonuses` in SCHOOL_BUILDINGS); a discovery's `building` bonus is
 * for an upgrade a later skill brings to a building (Drink Light: the Moonwell).
 */
export interface SchoolBonus {
  target: 'unit' | 'building' | 'perCity';
  name?: string;
  removeLowest?: boolean; movement?: number; raise?: number; production?: number; food?: number;
  /** perCity: the city's radius grows this much */
  radius?: number;
  power?: { tree: SchoolTree; amount: number };
  text: string;
}
export interface SchoolSkill {
  id: string; name: string; tree: SchoolTree;
  /** level (1 to 4): the column on its tree */
  level: number; row: number;
  /** research cost, in its tree's power */
  cost: number;
  /** the discoveries it comes from (every one of them is needed) */
  from?: string[];
  repeatableUnit?: KnowledgeDef['repeatableUnit'];
  unit?: string; building?: string;
  /** this many more building slots in every city of the realm that learns it */
  slots?: number;
  bonuses?: SchoolBonus[];
  text: string;
}
export const SCHOOL_SKILLS: SchoolSkill[] = [
  // Nature
  { id: 'hdnNatureProvides', name: 'Nature Provides', tree: 'nature', level: 1, row: 0, cost: 30, bonuses: [{ target: 'perCity', food: 1, text: 'Each city: +1 Food.' }], text: '+1 Food from every city.' },
  { id: 'hdnLivingWallK', name: 'Living Wall', tree: 'nature', level: 1, row: 1, cost: 30, building: 'hdnLivingWall', text: 'Lets your cities build the Living Wall: +1 on every face of the city\'s defence die.' },
  { id: 'hdnFaeriesK', name: 'Faeries', tree: 'nature', level: 1, row: 2, cost: 30, unit: 'hdnFaeries', text: 'Lets your cities train Faeries.' },
  { id: 'hdnBoarK', name: 'Boars', tree: 'nature', level: 1, row: 4, cost: 30, unit: 'hdnBoar', text: 'Lets your cities train Wild Boars.' },
  { id: 'hdnWeeds', name: 'Weeds Everywhere', tree: 'nature', level: 2, row: 0, cost: 48, from: ['hdnNatureProvides', 'hdnLivingWallK'], bonuses: [{ target: 'perCity', raise: 1, text: 'Each city: +1 on every face of its defence die.' }], text: '+1 on every face of every city\'s defence die.' },
  { id: 'hdnMoonwellK', name: 'Moonwell', tree: 'nature', level: 2, row: 2, cost: 30, from: ['hdnFaeriesK'], building: 'hdnMoonwell', text: 'Lets your cities build the Moonwell: +3 Nature a turn.' },
  { id: 'hdnNatureIsAbundant', name: 'Nature Is Abundant', tree: 'nature', level: 3, row: 2, cost: 30, from: ['hdnMoonwellK'],bonuses: [{ target: 'perCity', food: 1, text: 'Each city: +1 Food.' }], text: '+1 Food from every city.'   },  
  { id: 'hdnDrinkLight', name: 'Drink Light', tree: 'nature', level: 4, row: 2, cost: 45, from: ['hdnNatureIsAbundant'],bonuses: [{ target: 'building', name: 'Moonwell', food: 3, text: 'Each city with moonwell: +3 Food.' }], text: '+3 Food from every city with moonwell.'   },  
  { id: 'hdnEntK', name: 'Ent', tree: 'nature', level: 3, row: 1, cost: 60, from: ['hdnMoonwellK', 'hdnWeeds'], unit: 'hdnEnt', text: 'Lets your cities train the Ent.' },
  { id: 'hdnSeaTurtleK', name: 'Giant Sea Turtle', tree: 'nature', level: 3, row: 0, cost: 60, from: ['hdnWeeds'], unit: 'hdnSeaTurtle', text: 'Lets your coastal cities train the Giant Sea Turtle: it moves only on the water and has no Attack die, so it never attacks.' },
  { id: 'hdnElfK', name: 'Elf', tree: 'nature', level: 2, row: 3, cost: 45, from: ['hdnFaeriesK'], unit: 'hdnElf', text: 'Lets your cities train the Elf, which shoots 3 tiles.' },
  
  // Death
  { id: 'hdnSkeletonK', name: 'Skeleton', tree: 'death', level: 1, row: 0, cost: 18, unit: 'hdnSkeleton', text: 'Lets your cities train Skeletons.' },
  { id: 'hdnSkelArcherK', name: 'Skeleton Archer', tree: 'death', level: 1, row: 1, cost: 18, unit: 'hdnSkelArcher', text: 'Lets your cities train Skeleton Archers, which shoot 2 tiles.' },
  { id: 'hdnNecromancy', name: 'Necromancy', tree: 'death', level: 1, row: 2, cost: 24, bonuses: [{ target: 'perCity', power: { tree: 'death', amount: 1 }, text: 'Each city: +1 Death a turn.' }], text: '+1 Death a turn from every city.' },
  { id: 'hdnGolemK', name: 'Golem', tree: 'death', level: 2, row: 1, cost: 18, unit: 'hdnGolem', from: ['hdnSkeletonK', 'hdnSkelArcherK'], text: 'Lets your cities train Golems.' },
  { id: 'hdnBoneFactoryK', name: 'Bone Factory', tree: 'death', level: 2, row: 0, cost: 18, from: ['hdnSkeletonK', 'hdnSkelArcherK'], building: 'hdnBoneFactory', text: 'Lets your cities build the Bone Factory: +2 production a turn in its city.' },
  { id: 'hdnPlagueK', name: 'Plague Doctor', tree: 'death', level: 2, row: 2, cost: 30, from: ['hdnNecromancy'], unit: 'hdnPlague', text: 'Lets your cities train the Plague Doctor: if it dies in battle, every face of the dice of the foe that killed it drops by 2.' },
  { id: 'hdnCerberosK', name: 'Cerberos', tree: 'death', level: 2, row: 3, cost: 48, from: ['hdnNecromancy'], unit: 'hdnCerberos', text: 'Lets your cities train Cerberos.' },
  { id: 'hdnNecromancerK', name: 'Necromancer', tree: 'death', level: 3, row: 3, cost: 48, from: ['hdnPlagueK'], unit: 'hdnNecromancer', text: 'Lets your cities train Necromancers.' },
  { id: 'hdnReaperK', name: 'Reaper', tree: 'death', level: 3, row: 0, cost: 90, from: ['hdnBoneFactoryK'], unit: 'hdnReaper', text: 'Lets your cities train the Reaper.' },
  { id: 'hdnBoneFortressK', name: 'Bone Fortress', tree: 'death', level: 3, row: 1,from: ['hdnBoneFactoryK'], cost: 30, building: 'hdnBoneFortress', text: 'Lets your cities build the Bone Fortress: +2 on every face of the city\'s defence die.' },
  
  { id: 'hdnGhostShipK', name: 'Ghost Ship', tree: 'death', level: 2, row: 4, cost: 20, from: ['hdnNecromancy'], unit: 'hdnGhostShip', text: 'Lets your cities train Ghost Ships.' },

  // Holy
  { id: 'hdnFrigateK', name: 'Frigate', tree: 'holy', level: 1, row: 3, cost: 24, unit: 'hdnFrigate', text: 'Lets your cities train Frigates.' },
  { id: 'hdnCrusaderK', name: 'Crusader', tree: 'holy', level: 1, row: 0, cost: 18, unit: 'hdnCrusader', text: 'Lets your cities train Crusaders.' },
  { id: 'hdnFarmK', name: 'Farm', tree: 'holy', level: 1, row: 2, cost: 12, building: 'hdnFarm', text: 'Lets your cities build the Farm: +2 Food.' },
  { id: 'hdnKnighthood', name: 'Knighthood', tree: 'holy', level: 2, row: 0, cost: 18, from: ['hdnCrusaderK'], bonuses: [{ target: 'unit', name: 'Crusader', removeLowest: true, text: 'Crusaders: the 2 face goes from their Attack and Defense dice.' }], text: 'Crusaders lose the 2 face from both dice.' },
  { id: 'hdnCityPlanning', name: 'City planning', tree: 'holy', level: 2, row: 1, cost: 40, from: ['hdnFarmK'], slots: 1, bonuses: [{ target: 'perCity', radius: 1, text: 'Each city: +1 city radius.' }], text: 'Each of your cities can hold one more building (5 instead of 4 with the standard building slots), and its radius grows by 1.' },
  { id: 'hdnTempleK', name: 'Temple', tree: 'holy', level: 2, row: 2, cost: 18, from: ['hdnFarmK'], building: 'hdnTemple', text: 'Lets your cities build the Temple: +3 Holy a turn.' },
  { id: 'hdnHorseback', name: 'Horseback Riding', tree: 'holy', level: 3, row: 0, cost: 30, from: ['hdnKnighthood'], bonuses: [{ target: 'unit', name: 'Crusader', movement: 2, text: 'Crusaders: +2 speed.' }], text: '+2 speed for Crusaders.' },
  { id: 'hdnChurchK', name: 'Church', tree: 'holy', level: 3, row: 2, cost: 18, from: ['hdnTempleK'], building: 'hdnChurch', text: 'Lets your cities build the Church: +5 Holy a turn.' },
  { id: 'hdnPriestK', name: 'Priest', tree: 'holy', level: 3, row: 3, cost: 30, from: ['hdnTempleK'], unit: 'hdnPriest', text: 'Lets your cities train the Priest.' },
  { id: 'hdnWarTraining', name: 'War Training', tree: 'holy', level: 4, row: 0, cost: 30, from: ['hdnHorseback'], bonuses: [{ target: 'unit', name: 'Crusader', raise: 1, text: 'Crusaders: +1 on every face of their Attack and Defense dice.' }], text: '+1 on every face of the Crusaders\' dice.' },
  { id: 'hdnAngelK', name: 'Angel', tree: 'holy', level: 4, row: 3, cost:150, from: ['hdnPriestK'], repeatableUnit: 'hdnAngel', text: 'Each time you learn this skill, an Angel joins you at one of your cities.' },
];

/**
 * The spellbook (only with Magic (spellbook) on): each spell is a discovery on its tree, in a free place, after another spell
 * or a skill (`from`, by its id).
 * `research` is what learning it costs, `cost` what each cast takes: mana of its school with that school's shrines in play,
 * otherwise power its tree has gathered toward its research; `cooldown` the turns before it can be cast again, `radius` how far around the target it also strikes. `food` marks one that
 * only means something with Food in play (left out of a match without it).
 */
export interface SchoolSpell {
  id: string; name: string; tree: SchoolTree; level: number; row: number; research: number; from?: string[];
  target: SpellTarget; action: Action; cost: number; cooldown: number; radius?: number; land?: SpellDef['land']; food?: boolean;
  text: string;
}
export const SCHOOL_SPELLS: SchoolSpell[] = [
  // Holy
  // (harvest counts the turns after the one it is cast in, so 4 makes 5 in all)
  { id: 'hdnFishesBreads', name: '5 loaves of bread and 2 fish', tree: 'holy', level: 2, row: 3, research: 30, from: ['hdnFarmK'], food: true, target: 'realm', action: { kind: 'harvest', amount: 20, turns: 4 }, cost: 30, cooldown: 1, text: 'Cast on your realm: +20 Food for 5 turns.' },
  { id: 'hdnHolyCrusade', name: 'Holy crusade', tree: 'holy', level: 3, row: 1, research: 30, from: ['hdnKnighthood'], target: 'ownUnit', action: { kind: 'shiftFaces', amount: 1, die: 'attack', turns: 5 }, cost: 20, cooldown: 1, text: 'Cast on one of your units: +1 on every face of its Attack die for 5 turns. Casting it again on the same unit adds another +1.' },
  { id: 'hdnAngelBlessing', name: 'Blessing by the angels', tree: 'holy', level: 4, row: 2, research: 30, from: ['hdnChurchK'], target: 'realm', action: { kind: 'blessAll', amount: 1, turns: 5 }, cost: 50, cooldown: 1, text: 'Cast on your realm: every unit and city you have gets +1 on every face of all its dice (Attack, Defense, ranged and city defence) for 5 turns.' },
  // Death
  { id: 'hdnPlagueSpell', name: 'Plague', tree: 'death', level: 3, row: 2, research: 90, from: ['hdnPlagueK'], target: 'tile', land: 'food', action: { kind: 'spoilFood' }, cost: 50, cooldown: 1, food: true, text: 'Cast on any Food resource you have explored, on land or in water: it is destroyed for good.' },
  { id: 'hdnHellOnEarth', name: 'Hell on earth', tree: 'death', level: 3, row: 4, research: 50, from: ['hdnCerberosK'], target: 'realm', action: { kind: 'curseFoes', amount: 1, turns: 5 }, cost: 50, cooldown: 1, text: 'Every enemy unit on the map gets -1 on every face of its Defense die for 5 turns.' },
  { id: 'hdnDeath', name: 'Death', tree: 'death', level: 4, row: 0, research: 90, from: ['hdnReaperK'], target: 'foeUnit', action: { kind: 'slay' }, cost: 60, cooldown: 1, text: 'Cast on any enemy unit you can see: it is destroyed.' },
  // Nature
  { id: 'hdnLifeFromNothing', name: 'Life out of nothing', tree: 'nature', level: 2, row: 4, research: 20, from: ['hdnBoarK'], target: 'tile', land: 'forest', action: { kind: 'summon', turns: 0, unit: 'hdnBoar' }, cost: 10, cooldown: 1, text: 'Cast on any free forest you have explored: a Wild Boar appears there and is yours for good.' },
  { id: 'hdnWallOfThorns', name: 'Wall of Thorns', tree: 'nature', level: 2, row: 1, research: 60, from: ['hdnLivingWallK'], target: 'ownCity', action: { kind: 'cityWard', amount: 3, turns: 5 }, cost: 40, cooldown: 1, text: 'Cast on one of your cities: it gets +3 on every face of its defence die for 5 turns.' },
  { id: 'hdnNatureMilitant', name: 'Nature militant', tree: 'nature', level: 4, row: 1, research: 40, from: ['hdnEntK'], target: 'tile', land: 'forest', action: { kind: 'summon', turns: 0, unit: 'hdnEnt', to: 'plains' }, cost: 30, cooldown: 1, text: 'Cast on any free forest you have explored: the forest becomes plains and an Ent rises there, yours for good.' },
];

/** The discovery of a spell (its id and a K) or of a skill (its own id). */
const skillId = (id: string) => (SCHOOL_SPELLS.some(s => s.id === id) ? `${id}K` : id);
const die = (faces: number[]): Die => faces.map(value => ({ value }));
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
const TREE_NAME: Record<SchoolTree, string> = { holy: 'Holy', death: 'Death', nature: 'Nature' };

const TERRAIN_WORD: Record<Terrain, string> = { plains: 'on the plains', forest: 'in a forest', hills: 'on the hills', mountains: 'in the mountains', desert: 'in the desert', water: 'on the water' };
/** Shared by new matches and older Schools saves, which embed the unit and discovery separately: the abilities added after those saves (Blessing, home ground, the raise skills). */
export function syncSchoolAbilities(c: Content): void {
  for (const spec of SCHOOL_UNITS) {
    const unit = c.units[spec.id];
    if ((!spec.rollAura && !spec.homeGround && !spec.raises) || !unit) continue;
    if (spec.rollAura) {
      const id = `hdnRollAura${spec.rollAura}`;
      const effect = c.effects[id] ??= {
        id, name: 'Blessing', trigger: 'passive', target: 'adjacentFriendly', conditions: [], chance: 1, cost: 1,
        action: { kind: 'rollAura', amount: spec.rollAura }, text: '',
      };
      effect.text = describeEffect(effect, namerOf(c));
      if (!unit.effects.includes(id)) unit.effects.push(id);
    }
    if (spec.homeGround) {
      const { terrain, faces } = spec.homeGround, id = `hdnHome_${terrain}${faces}`;
      const face = faces === 1 ? `its weakest face (the ${Math.min(...spec.attack)})` : `its ${faces} weakest faces`;
      c.effects[id] = {
        id, name: 'Home Ground', trigger: 'combatStart', target: 'self', conditions: [{ kind: 'terrain', terrain }], chance: 1, cost: 1.2 * faces,
        action: { kind: 'trimLowest', amount: faces }, text: `Fighting ${TERRAIN_WORD[terrain]}, it loses ${face} from its Attack and Defense dice for that fight.`,
      };
      if (!unit.effects.includes(id)) unit.effects.push(id);
    }
    for (const r of spec.raises ?? []) {
      const id = `hdnRaise_${r.unit}`;
      const effect: Effect = { id, name: r.label, trigger: 'passive', target: 'self', conditions: [], chance: 1, cost: 2, action: { kind: 'raise', unit: r.unit }, text: '' };
      effect.text = describeEffect(effect, namerOf(c));
      c.effects[id] = effect;
      if (!unit.effects.includes(id)) unit.effects.push(id);
    }
    const skill = SCHOOL_SKILLS.find(s => s.unit === unit.id);
    if (skill && c.knowledge[skill.id]) {
      c.knowledge[skill.id].text = [skill.text, ...unit.effects.map(e => c.effects[e]?.text)].filter(Boolean).join(' ');
    }
  }
}

/** The match's content with the knowledge tree replaced by the three trees, their units and buildings, and the 3-4-5-6 city die. */
export function applySchoolTrees(c0: Content): Content {
  const ranged = !!c0.mechanics?.ranged;
  const c: Content = { ...c0, units: { ...c0.units }, buildings: { ...c0.buildings }, effects: { ...c0.effects }, knowledge: { ...c0.knowledge }, cityDefense: die(SCHOOL_CITY_DIE) };
  // the knowledge tree goes, with every refinement but the spells'
  const gone = new Set(Object.values(c0.knowledge).filter(k => !k.tree).map(k => k.id));
  for (const id of gone) delete c.knowledge[id];
  c.techs = Object.fromEntries(Object.entries(c0.techs).filter(([topic]) => { const [kind, id] = topic.split(':'); return kind === 'spell' || (kind === 'knowledge' && !!c.knowledge[id]); }));
  // and with it the army and the buildings it unlocked (monsters, the Settler, Workers and natural wonders stay)
  for (const u of Object.values(c0.units)) if (!u.monster && u.id !== c0.settler && !u.canWork && !u.religious) delete c.units[u.id];
  for (const b of Object.values(c0.buildings)) if (!b.natural) delete c.buildings[b.id];
  // other trees in play (Culture, Magic, ...) are led from the start instead of from the old tree
  for (const k of Object.values(c.knowledge)) {
    const sources = k.sources.filter(t => !(t.startsWith('knowledge:') && gone.has(t.slice(10))));
    if (sources.length !== k.sources.length || k.related.some(r => gone.has(r))) c.knowledge[k.id] = { ...k, sources: sources.length ? sources : ['everything'], related: k.related.filter(r => !gone.has(r)) };
  }
  const fx = (e: Omit<Effect, 'conditions' | 'chance' | 'cost' | 'text'> & { cost?: number; text?: string }): string => {
    const effect: Effect = { conditions: [], chance: 1, cost: 1, text: '', ...e };
    effect.text = e.text ?? describeEffect(effect, namerOf(c));
    c.effects[e.id] = effect;
    return e.id;
  };
  const powerFx = (tree: SchoolTree, amount: number, target: Effect['target']) => fx({
    id: `hdnPow_${tree}${amount}_${target}`, name: TREE_NAME[tree], trigger: 'passive', target, action: { kind: 'treePower', tree, name: TREE_NAME[tree], amount },
    cost: Math.round(1.4 * amount * 10) / 10, text: `+${amount} ${TREE_NAME[tree]} each turn.`,
  });
  const levelOf = (kind: 'unit' | 'building', id: string) => SCHOOL_SKILLS.find(s => s[kind] === id || (kind === 'unit' && s.repeatableUnit === id))?.level ?? 1;
  SCHOOL_UNITS.forEach((s, i) => {
    const effects: string[] = [];
    if (ranged && s.range) effects.push(fx({ id: `hdnRange${s.range}`, name: 'Ranged', trigger: 'passive', target: 'self', action: { kind: 'ranged', range: s.range }, cost: 3, text: `It shoots at foes up to ${s.range} tiles away instead of moving, rolling its Ranged die; the target cannot strike back.` }));
    if (s.power) effects.push(powerFx(s.power.tree, s.power.amount, 'owner'));
    if (s.carry) effects.push(fx({ id: `hdnCarry${s.carry}`, name: 'Carry', trigger: 'passive', target: 'self', action: { kind: 'carry', amount: s.carry }, cost: 2, text: `It carries ${s.carry} land unit${s.carry > 1 ? 's' : ''}; they go down with it.` }));
    if (s.unload) effects.push(fx({ id: 'hdnUnload', name: 'Unload', trigger: 'passive', target: 'self', action: { kind: 'unload' }, cost: 0.5 }));
    if (s.lastCurse) effects.push(fx({ id: `hdnCurse${-s.lastCurse}`, name: 'Last Curse', trigger: 'combatLose', target: 'enemy', action: { kind: 'shiftFaces', amount: s.lastCurse }, cost: 3, text: `When it dies in battle, every face of the Attack and Defense dice of the foe that killed it drops by ${-s.lastCurse}, for good.` }));
    if (s.island) effects.push(fx({ id: 'hdnIsland', name: 'Turn to island', trigger: 'passive', target: 'self', action: { kind: 'island' }, cost: 4 }));
    const tags = [...(s.mv >= 4 ? ['swift'] : []), ...(mean(s.attack) > mean(s.defense) ? ['fierce'] : [])];
    const def: UnitTypeDef = {
      id: s.id, name: s.name, attack: die(s.attack), defense: die(s.defense), movement: s.mv, ponderPower: 0, canFound: false, domain: s.domain ?? 'land',
      ...(s.flying ? { flying: true } : {}), ...(s.basic ? { basic: true } : {}),
      ...(s.vision !== undefined ? { vision: s.vision } : {}),
      ...(c0.mechanics?.unitMana && s.mana !== undefined ? { mana: s.mana } : {}), ...(c0.mechanics?.unitMana && s.manaRegen !== undefined ? { manaRegen: s.manaRegen } : {}), ...(c0.mechanics?.unitLevels && s.levels !== undefined ? { levels: s.levels } : {}),
      cost: s.cost, resources: {}, food: s.food, tags, effects, tier: levelOf('unit', s.id), sigil: 4400 + i * 37, icon: schoolIcons[s.id],
      ...(ranged && s.shot ? { shot: die(s.shot) } : {}),
    };
    c.units[s.id] = def;
  });
  const unitByName = (n?: string) => SCHOOL_UNITS.find(u => u.name === n)?.id;
  const buildingByName = (n?: string) => SCHOOL_BUILDINGS.find(b => b.name === n)?.id;
  const bonusOf = (b: SchoolBonus): KnowledgeBonus | undefined => {
    if (b.target === 'unit') { const u = unitByName(b.name); return u ? { scope: 'units', units: [u], die: 'both', ...(b.removeLowest ? { removeLowest: true } : {}), ...(b.movement ? { movement: b.movement } : {}), ...(b.raise ? { raise: b.raise } : {}), text: b.text } : undefined; }
    const scope = b.target === 'building' ? 'building' : 'perCity';
    const building = b.target === 'building' ? buildingByName(b.name) : undefined;
    if (b.target === 'building' && !building) return undefined;
    return {
      scope, ...(building ? { building } : {}), ...(b.raise ? { raise: b.raise } : {}), ...(b.radius ? { radius: b.radius } : {}), ...(b.production ? { production: b.production } : {}),
      ...(b.food ? { resource: 'food', amount: b.food } : {}), ...(b.power ? { tree: b.power.tree, amount: b.power.amount } : {}), text: b.text,
    };
  };
  SCHOOL_BUILDINGS.forEach((s, i) => {
    const effects = Object.entries(s.power ?? {}).map(([tree, n]) => powerFx(tree as SchoolTree, n!, 'thisCity'));
    // what it does in its city, held by the building itself (the skill that unlocks it only lets cities build it)
    const bonuses = (s.bonuses ?? []).map(b => bonusOf({ ...b, target: 'building', name: s.name })).filter((b): b is KnowledgeBonus => !!b);
    const def: BuildingDef = { id: s.id, name: s.name, cost: s.cost, resources: {}, produces: s.food ? { food: s.food } : {}, ponderPower: 0, effects, tier: s.basic ? 1 : levelOf('building', s.id), glyph: 4400 + i * 41, ...(s.basic ? { basic: true } : {}), ...(bonuses.length ? { bonuses } : {}) };
    c.buildings[s.id] = def;
  });
  for (const s of SCHOOL_SKILLS) {
    const after = SCHOOL_SKILLS.filter(x => x.from?.includes(s.id)).map(x => x.id);
    const bonuses = (s.bonuses ?? []).map(bonusOf).filter((b): b is KnowledgeBonus => !!b);
    const kind: KnowledgeDef['kind'] = s.unit ? 'unit' : s.building ? 'building' : 'bonus';
    const effects = s.slots ? [fx({ id: `hdnSlots${s.slots}`, name: s.name, trigger: 'passive', target: 'owner', action: { kind: 'buildingSlots', amount: s.slots }, cost: 2.5 * s.slots, text: `+${s.slots} building ${s.slots === 1 ? 'slot' : 'slots'} in every city of yours.` })] : [];
    c.knowledge[s.id] = {
      id: s.id, name: s.name, tier: s.level, kind, tree: s.tree,
      ...(s.repeatableUnit ? { repeatableUnit: s.repeatableUnit } : {}),
      unlocks: s.unit ? { unit: s.unit } : s.building ? { building: s.building } : { effects },
      related: [...(s.from ?? []), ...after], sources: s.from?.length ? s.from.map(f => `knowledge:${f}`) : ['everything'],
      text: s.text, col: s.level - 1, row: s.row,
      // the cost as written: research costs Science's factor more than a ponder, so the stored cost takes it back out
      cost: s.cost / SCIENCE_FACTOR,
      ...((s.from?.length ?? 0) > 1 ? { needsAll: true } : {}), ...(bonuses.length ? { bonuses } : {}),
    };
  }
  // Magic (spellbook): the generated spells went with the knowledge tree; the schools' own take their place
  if (c0.mechanics?.spells) {
    const taught = new Set(Object.values(c.knowledge).map(k => k.unlocks.spell).filter(Boolean));
    c.spells = Object.fromEntries(Object.entries(c0.spells ?? {}).filter(([id]) => taught.has(id)));
    for (const id of Object.keys(c0.spells ?? {})) if (!taught.has(id)) delete c.techs[`spell:${id}`];
    const m = c0.mechanics, mana = (t: SchoolTree) => m.schoolDynasty || (t === 'holy' ? m.shrineHoly : t === 'death' ? m.shrineDeath : m.shrineNature);
    for (const s of SCHOOL_SPELLS) {
      if (s.food && !m.food) continue;
      const text = `${s.text} Each cast costs ${s.cost} ${TREE_NAME[s.tree]}${mana(s.tree) ? ' mana' : ''}, then it rests ${s.cooldown} turns.`.replace(', then it rests 1 turns', '');
      c.spells[s.id] = { id: s.id, name: s.name, tier: s.level, target: s.target, tree: s.tree, action: { ...s.action }, cost: {}, treeCost: s.cost, cooldown: s.cooldown, radius: s.radius ?? 0, ...(s.land ? { land: s.land } : {}), text: s.text };
      // a skill it follows leads on to it
      for (const f of s.from ?? []) if (!SCHOOL_SPELLS.some(x => x.id === f)) { const k = c.knowledge[skillId(f)]; k.related = [...k.related, `${s.id}K`]; }
      c.knowledge[`${s.id}K`] = {
        id: `${s.id}K`, name: s.name, tier: s.level, kind: 'spell', tree: s.tree, unlocks: { spell: s.id },
        related: [...(s.from ?? []), ...SCHOOL_SPELLS.filter(x => x.from?.includes(s.id)).map(x => x.id)].map(skillId),
        sources: s.from?.length ? s.from.map(f => `knowledge:${skillId(f)}`) : ['everything'],
        text, col: s.level - 1, row: s.row, cost: s.research / SCIENCE_FACTOR,
      };
    }
  }
  syncSchoolAbilities(c);
  return c;
}
