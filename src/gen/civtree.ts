// Civ 5 tech tree (option civTree): the knowledge tree becomes the 74 techs of Civilization V (the original game's tree),
// each in its place (column and row), with its prerequisites, its cost (Civ 5's, in proportion) and what it unlocks, under
// names of our own. What it unlocks comes from the Civ 5 rosters (units, buildings, wonders, improvements, strategic
// resources) where they are in play; anything else the tree held goes to a tech of its era.
//
// Tech bonuses: any entry may also list `bonuses`, improvements it brings besides its unlocks (the full list of targets
// and changes is at TreeBonus in civtree.ts). Entries without it play as before. For example:
//   { civ: 'Bronze Working', ..., units: ['Spearmen'], bonuses: [{ target: 'class', name: 'melee', die: 'attack', improve: 1 }] }
//   { civ: 'Pottery', ..., bonuses: [{ target: 'perCity', resource: 'food', amount: 1 }, { target: 'allUnits', movement: 1 }] }
import type { Content, DieKind, KnowledgeBonus, KnowledgeDef } from '../core/types';
import { CIV_WONDERS } from './civwonders';

export interface CivTech {
  /** the Civ 5 tech it stands for */
  civ: string;
  name: string;
  col: number; row: number;
  /** Civ 5 research turns shown on its tree (cost / 10, rounded up) */
  turns: number;
  pre: string[];
  /** every prerequisite is needed, not just one (the Starter tree; the Civ trees need all of them anyway) */
  all?: boolean;
  units?: string[]; buildings?: string[]; wonders?: string[]; works?: string[]; res?: string[];
  /** Tech bonuses: improvements it brings besides its unlocks (see TreeBonus) */
  bonuses?: TreeBonus[];
}

/**
 * Tech bonuses: one improvement a tech brings when learned, written in a tree's file by name. Who it improves:
 * - `unit` (name: a unit's name), `class` (name: a unit class: melee, ranged, mounted, siege, recon, naval, ...;
 *   only units of the Civ / Starter rosters have one), `allUnits` (every unit that fights: no settlers, workers or monsters):
 *   `improve` (raise the lowest face), `face` (add a face of this value), `removeLowest`, on `die` (attack, the default,
 *   defense or both), and `movement`;
 * - `building` (name: a building's name; each of your cities that has it), `perCity` (each of your cities) or `realm`
 *   (once; production goes to the capital): `production`, `ponder` (ponder power), `resource` + `amount` (a resource
 *   by name, or 'food' for the Food limit, or 'gold'), `defense` (a face on the city's defence die) and `radius`.
 * One bonus may hold several changes. A name that is not in the match (a roster that is off) is left out.
 * Examples:
 *   bonuses: [{ target: 'allUnits', die: 'attack', improve: 1 }]
 *   bonuses: [{ target: 'class', name: 'mounted', movement: 1 }, { target: 'perCity', resource: 'food', amount: 1 }]
 *   bonuses: [{ target: 'building', name: 'Library', ponder: 1 }, { target: 'realm', resource: 'Iron', amount: 2 }]
 */
export interface TreeBonus {
  target: 'unit' | 'class' | 'allUnits' | 'building' | 'perCity' | 'realm';
  name?: string;
  die?: DieKind | 'both'; improve?: number; face?: number; removeLowest?: boolean; movement?: number;
  production?: number; ponder?: number; resource?: string; amount?: number; defense?: number; radius?: number;
}

/** A tree's bonus in this match's ids, with its text (undefined when what it names is not in the match). */
export function resolveBonus(c: Content, t: TreeBonus): KnowledgeBonus | undefined {
  const fighters = Object.values(c.units).filter(u => !u.monster && !u.canFound && !u.canWork).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  let scope: KnowledgeBonus['scope'], units: string[] | undefined, building: string | undefined, who: string;
  if (t.target === 'unit' || t.target === 'class' || t.target === 'allUnits') {
    const pick = t.target === 'allUnits' ? fighters : t.target === 'class' ? fighters.filter(u => u.civ?.cls === t.name) : Object.values(c.units).filter(u => u.name === t.name);
    if (!pick.length) return undefined;
    scope = 'units'; units = pick.map(u => u.id);
    who = t.target === 'allUnits' ? 'Every unit' : t.target === 'class' ? `${t.name![0].toUpperCase()}${t.name!.slice(1)} units` : `The ${t.name}`;
  } else if (t.target === 'building') {
    const b = Object.values(c.buildings).find(x => x.name === t.name);
    if (!b) return undefined;
    scope = 'building'; building = b.id; who = `Each city with a ${b.name}`;
  } else { scope = t.target; who = t.target === 'perCity' ? 'Each city' : 'Your realm'; }
  let resource: string | undefined;
  if (t.resource) {
    resource = t.resource === 'food' || t.resource === 'gold' ? t.resource : Object.values(c.resources).find(r => r.name === t.resource || r.id === t.resource)?.id;
    if (!resource) return undefined;
  }
  const die = t.die === 'both' ? 'Attack and Defense' : t.die === 'defense' ? 'Defense' : 'Attack';
  const parts = [
    t.improve ? `${die}: lowest face +${t.improve}` : '', t.face ? `${die}: gains a ${t.face} face` : '', t.removeLowest ? `${die}: loses its lowest face` : '',
    t.movement ? `+${t.movement} movement` : '', t.production ? `+${t.production} production${t.target === 'realm' ? ' in the capital' : ''}` : '',
    t.ponder ? `+${t.ponder} ponder power` : '',
    resource && t.amount ? `+${t.amount} ${resource === 'food' ? 'Food limit' : resource === 'gold' ? 'gold' : c.resources[resource].name}${resource === 'food' ? '' : ' a turn'}` : '',
    t.defense ? `a ${t.defense} face on the city's defence` : '', t.radius ? `+${t.radius} city radius` : '',
  ].filter(Boolean);
  if (!parts.length) return undefined;
  const pos = (n?: number) => n && n > 0 ? n : undefined;
  return {
    scope, ...(units ? { units } : {}), ...(building ? { building } : {}),
    ...(scope === 'units' ? { die: t.die ?? 'attack', improve: pos(t.improve), face: pos(t.face), removeLowest: t.removeLowest || undefined, movement: t.movement || undefined }
      : { production: t.production || undefined, ponder: t.ponder || undefined, resource, amount: resource ? t.amount : undefined, defense: pos(t.defense), radius: t.radius || undefined }),
    text: `${who}: ${parts.join(', ')}.`,
  };
}

/** our era (tier) of each column of the tree */
export const CIV_TREE_ERA = [1, 1, 1, 2, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 7, 8, 8, 8];

export const CIV_TREE: CivTech[] = [
  { civ: 'Agriculture', name: 'Tilling', col: 0, row: 4, turns: 2, pre: [], buildings: ['Monument'], works: ['Farm'] },
  { civ: 'Pottery', name: 'Kilnwork', col: 1, row: 1, turns: 4, pre: ['Agriculture'], buildings: ['Granary', 'Shrine'] },
  { civ: 'Animal Husbandry', name: 'Herding', col: 1, row: 4, turns: 4, pre: ['Agriculture'], res: ['Horses'] },
  { civ: 'Archery', name: 'Fletching', col: 1, row: 6, turns: 4, pre: ['Agriculture'], units: ['Bowmen'] },
  { civ: 'Mining', name: 'Delving', col: 1, row: 8, turns: 4, pre: ['Agriculture'], works: ['Mine'] },
  { civ: 'Sailing', name: 'Sailcraft', col: 2, row: 0, turns: 6, pre: ['Pottery'], units: ['Oar Galleys'] },
  { civ: 'Calendar', name: 'Star Reckoning', col: 2, row: 1, turns: 6, pre: ['Pottery'], wonders: ['Stonehenge'] },
  { civ: 'Writing', name: 'Letters', col: 2, row: 2, turns: 6, pre: ['Pottery'], buildings: ['Library'], wonders: ['Great Library'] },
  { civ: 'Trapping', name: 'Snares', col: 2, row: 3, turns: 6, pre: ['Animal Husbandry'], buildings: ['Grand Arena'], works: ['Trading Post'] },
  { civ: 'The Wheel', name: 'Axles', col: 2, row: 5, turns: 6, pre: ['Animal Husbandry'], units: ['Cart Archers'], buildings: ['Water Mill'] },
  { civ: 'Masonry', name: 'Stonecutting', col: 2, row: 8, turns: 6, pre: ['Mining'], buildings: ['Walls'] },
  { civ: 'Bronze Working', name: 'Bronze Casting', col: 2, row: 9, turns: 6, pre: ['Mining'], units: ['Spear Levy'], wonders: ['Colossus'] },
  { civ: 'Optics', name: 'Lenses', col: 3, row: 0, turns: 10, pre: ['Sailing'], buildings: ['Lighthouse'] },
  { civ: 'Philosophy', name: 'Reason', col: 3, row: 2, turns: 12, pre: ['Writing'], buildings: ['Temple'], wonders: ['Oracle'] },
  { civ: 'Horseback Riding', name: 'Riding', col: 3, row: 4, turns: 12, pre: ['The Wheel'], units: ['Riders'] },
  { civ: 'Mathematics', name: 'Numbers', col: 3, row: 6, turns: 12, pre: ['The Wheel', 'Archery'], units: ['Stone Throwers'], wonders: ['Hanging Gardens'] },
  { civ: 'Construction', name: 'Building Arts', col: 3, row: 8, turns: 12, pre: ['Masonry'], units: ['Recurve Archers'], buildings: ['Arena'], wonders: ['Great Wall'] },
  { civ: 'Iron Working', name: 'Smelting', col: 3, row: 9, turns: 12, pre: ['Bronze Working'], units: ['Blademen'], res: ['Iron'] },
  { civ: 'Theology', name: 'Doctrine', col: 4, row: 1, turns: 31, pre: ['Calendar', 'Philosophy'] },
  { civ: 'Civil Service', name: 'Administration', col: 4, row: 3, turns: 31, pre: ['Philosophy', 'Trapping'], units: ['Pike Squares'] },
  { civ: 'Currency', name: 'Coinage', col: 4, row: 6, turns: 31, pre: ['Mathematics'], buildings: ['Market'], wonders: ['Machu Picchu'] },
  { civ: 'Engineering', name: 'Earthworks', col: 4, row: 7, turns: 31, pre: ['Mathematics', 'Construction'], buildings: ['Aqueduct'], works: ['Lumber Mill', 'Fort'] },
  { civ: 'Metal Casting', name: 'Foundries', col: 4, row: 9, turns: 31, pre: ['Iron Working'], buildings: ['Workshop'] },
  { civ: 'Compass', name: 'Lodestone', col: 5, row: 0, turns: 42, pre: ['Optics'], units: ['Oared Gunships'], buildings: ['Harbor'] },
  { civ: 'Education', name: 'Scholarship', col: 5, row: 2, turns: 54, pre: ['Theology', 'Civil Service'], buildings: ['University'], wonders: ['Notre Dame', 'Porcelain Tower'] },
  { civ: 'Chivalry', name: 'Knighthood', col: 5, row: 4, turns: 54, pre: ['Civil Service', 'Horseback Riding', 'Currency'], units: ['Mailed Riders'], buildings: ['Castle'] },
  { civ: 'Machinery', name: 'Gearwork', col: 5, row: 7, turns: 54, pre: ['Engineering'], units: ['Arbalesters'] },
  { civ: 'Physics', name: 'Mechanics', col: 5, row: 8, turns: 54, pre: ['Engineering', 'Metal Casting'], units: ['Counterweights'] },
  { civ: 'Steel', name: 'Tempered Steel', col: 5, row: 9, turns: 54, pre: ['Metal Casting'], units: ['Greatswords'] },
  { civ: 'Astronomy', name: 'Star Charts', col: 6, row: 1, turns: 86, pre: ['Compass', 'Education'], units: ['Carracks'], buildings: ['Observatory'] },
  { civ: 'Acoustics', name: 'Resonance', col: 6, row: 3, turns: 86, pre: ['Education'], buildings: ['Opera House'], wonders: ['Sistine Chapel'] },
  { civ: 'Banking', name: 'Banking Houses', col: 6, row: 5, turns: 86, pre: ['Education', 'Chivalry'], buildings: ['Bank'] },
  { civ: 'Printing Press', name: 'Movable Type', col: 6, row: 7, turns: 86, pre: ['Machinery', 'Physics'], buildings: ['Zoo'] },
  { civ: 'Gunpowder', name: 'Black Powder', col: 6, row: 9, turns: 86, pre: ['Physics', 'Steel'], units: ['Arquebusiers'] },
  { civ: 'Navigation', name: 'Deep Hulls', col: 7, row: 1, turns: 127, pre: ['Astronomy'], units: ['Gun Frigates', 'Corsairs'], buildings: ['Seaport'] },
  { civ: 'Economics', name: 'Commerce', col: 7, row: 5, turns: 127, pre: ['Banking', 'Printing Press'], buildings: ['Windmill'], wonders: ['Big Ben'] },
  { civ: 'Chemistry', name: 'Alchemy', col: 7, row: 8, turns: 127, pre: ['Gunpowder'], units: ['Bombards'] },
  { civ: 'Metallurgy', name: 'Alloys', col: 7, row: 9, turns: 127, pre: ['Gunpowder'], units: ['Lance Riders'] },
  { civ: 'Archaeology', name: 'Curation', col: 8, row: 1, turns: 176, pre: ['Navigation'], buildings: ['Museum'], wonders: ['Louvre'] },
  { civ: 'Scientific Theory', name: 'Natural Law', col: 8, row: 3, turns: 176, pre: ['Navigation', 'Acoustics'], buildings: ['Public School'], res: ['Coal'] },
  { civ: 'Military Science', name: 'Staff College', col: 8, row: 5, turns: 176, pre: ['Economics', 'Chemistry'], units: ['Sabre Cavalry'] },
  { civ: 'Fertilizer', name: 'Soil Science', col: 8, row: 8, turns: 176, pre: ['Chemistry'] },
  { civ: 'Rifling', name: 'Rifled Bores', col: 8, row: 9, turns: 176, pre: ['Metallurgy'], units: ['Line Infantry'] },
  { civ: 'Biology', name: 'Life Science', col: 9, row: 3, turns: 259, pre: ['Archaeology', 'Scientific Theory'], buildings: ['Hospital'], res: ['Oil'] },
  { civ: 'Steam Power', name: 'Boilers', col: 9, row: 5, turns: 259, pre: ['Scientific Theory', 'Military Science'], units: ['Steam Rams'], buildings: ['Factory'] },
  { civ: 'Dynamite', name: 'Blasting', col: 9, row: 8, turns: 259, pre: ['Fertilizer', 'Rifling'], units: ['Field Guns'] },
  { civ: 'Electricity', name: 'Current', col: 10, row: 3, turns: 341, pre: ['Biology', 'Steam Power'], units: ['Escort Destroyers'], buildings: ['Stock Exchange'], res: ['Aluminum'] },
  { civ: 'Replaceable Parts', name: 'Standard Parts', col: 10, row: 5, turns: 341, pre: ['Steam Power'], units: ['Infantry Corps', 'Trench Infantry', 'Tank Hunters'] },
  { civ: 'Railroad', name: 'Rail', col: 10, row: 7, turns: 341, pre: ['Steam Power', 'Dynamite'], units: ['Crank Guns'], buildings: ['Arsenal'] },
  { civ: 'Refrigeration', name: 'Cold Storage', col: 11, row: 1, turns: 451, pre: ['Electricity'] },
  { civ: 'Telegraph', name: 'Wire', col: 11, row: 3, turns: 451, pre: ['Electricity'], units: ['Dreadnoughts'], buildings: ['Military Base'], wonders: ['Cristo Redentor'] },
  { civ: 'Radio', name: 'Wireless', col: 11, row: 4, turns: 451, pre: ['Electricity'], units: ['Machine Gunners'], buildings: ['Broadcast Tower'], wonders: ['Eiffel Tower'] },
  { civ: 'Flight', name: 'Aviation', col: 11, row: 5, turns: 451, pre: ['Replaceable Parts'] },
  { civ: 'Combustion', name: 'Engines', col: 11, row: 7, turns: 451, pre: ['Replaceable Parts', 'Railroad'], units: ['Land Cruisers'] },
  { civ: 'Penicillin', name: 'Antibiotics', col: 12, row: 0, turns: 561, pre: ['Refrigeration'], buildings: ['Medical Lab'] },
  { civ: 'Plastics', name: 'Polymers', col: 12, row: 1, turns: 561, pre: ['Refrigeration'], buildings: ['Hydro Plant', 'Research Lab'] },
  { civ: 'Electronics', name: 'Circuits', col: 12, row: 3, turns: 561, pre: ['Telegraph'], units: ['Armored Infantry'] },
  { civ: 'Mass Media', name: 'Broadcasting', col: 12, row: 4, turns: 561, pre: ['Radio'], buildings: ['Stadium'] },
  { civ: 'Radar', name: 'Echo Ranging', col: 12, row: 5, turns: 561, pre: ['Radio', 'Flight'], units: ['Air Troops'] },
  { civ: 'Atomic Theory', name: 'Atom Theory', col: 12, row: 9, turns: 561, pre: ['Combustion'], res: ['Uranium'] },
  { civ: 'Ecology', name: 'Ecosystems', col: 13, row: 1, turns: 704, pre: ['Penicillin', 'Plastics'], buildings: ['Solar Plant'] },
  { civ: 'Computers', name: 'Computing', col: 13, row: 3, turns: 704, pre: ['Electronics', 'Mass Media'], wonders: ['CN Tower'] },
  { civ: 'Rocketry', name: 'Rockets', col: 13, row: 5, turns: 704, pre: ['Radar'], units: ['Rocket Batteries', 'Gunship Rotors'] },
  { civ: 'Lasers', name: 'Light Amplification', col: 13, row: 7, turns: 704, pre: ['Radar', 'Combustion'], units: ['Battle Tanks'] },
  { civ: 'Nuclear Fission', name: 'Fission', col: 13, row: 9, turns: 704, pre: ['Atomic Theory'], buildings: ['Nuclear Plant'] },
  { civ: 'Globalization', name: 'World Network', col: 14, row: 1, turns: 1045, pre: ['Ecology', 'Computers'], wonders: ['Sydney Opera House'] },
  { civ: 'Robotics', name: 'Automatons', col: 14, row: 3, turns: 847, pre: ['Computers'], units: ['Heavy Armor'] },
  { civ: 'Satellites', name: 'Orbiters', col: 14, row: 5, turns: 847, pre: ['Rocketry'], wonders: ['Hubble Space Telescope'] },
  { civ: 'Stealth', name: 'Low Signature', col: 14, row: 7, turns: 847, pre: ['Lasers'] },
  { civ: 'Advanced Ballistics', name: 'Guidance', col: 14, row: 9, turns: 847, pre: ['Lasers', 'Nuclear Fission'] },
  { civ: 'Particle Physics', name: 'Particle Science', col: 15, row: 4, turns: 968, pre: ['Robotics', 'Satellites'] },
  { civ: 'Nuclear Fusion', name: 'Fusion', col: 15, row: 7, turns: 968, pre: ['Satellites', 'Stealth', 'Advanced Ballistics'], units: ['War Mechs'] },
  { civ: 'Nanotechnology', name: 'Nanoscale', col: 16, row: 4, turns: 1045, pre: ['Particle Physics'] },
  { civ: 'Future Tech', name: "Tomorrow's Science", col: 17, row: 4, turns: 1045, pre: ['Globalization', 'Nanotechnology', 'Nuclear Fusion'] },
];

/** Civ 5 research cost of a tech (its tree shows turns = cost / 10, rounded up: the middle of that range) */
export const civTechCost = (t: CivTech) => t.turns <= 2 ? 20 : t.turns * 10 - 5;
/** Our research cost for a Civ 5 cost: an Ancient tech (about 45) costs what a first-tier discovery always did (8) */
export const CIV_TREE_SCALE = 8 / 45;

type Item = { kind: 'unit' | 'building' | 'work' | 'resource'; id: string };

/** Civ 5 worker actions: the improvements a Worker raises on a resource of their kind, each with its Civ 5 tech and yield */
export const CIV_RESOURCE_WORKS: { name: string; tech: string; cost: number; prod?: number; gold?: number; food?: number; names: string[]; land: string[] }[] = [
  { name: 'Pasture', tech: 'Animal Husbandry', cost: 13, prod: 1, names: ['Horses', 'Cattle', 'Sheep'], land: ['plains'] },
  { name: 'Plantation', tech: 'Calendar', cost: 13, gold: 1, names: ['Wine', 'Silk', 'Spices', 'Sugar', 'Cotton', 'Incense', 'Dyes', 'Bananas', 'Citrus', 'Cocoa'], land: ['desert'] },
  { name: 'Camp', tech: 'Trapping', cost: 13, gold: 1, names: ['Furs', 'Deer', 'Ivory', 'Truffles'], land: ['forest'] },
  { name: 'Quarry', tech: 'Masonry', cost: 18, prod: 1, names: ['Stone', 'Marble'], land: ['hills', 'mountains'] },
  { name: 'Oil Well', tech: 'Biology', cost: 18, prod: 1, names: ['Oil'], land: [] },
];
/** Civ 5 worker actions: the improvements on resources, added to the works (each resource of the land goes to one kind, by name, else by its land) */
function addResourceWorks(c0: Content): Content {
  const works = { ...(c0.works ?? {}) };
  const land = Object.values(c0.resources).filter(r => !r.terrains.includes('water'));
  const kindOf = (r: typeof land[0]) => CIV_RESOURCE_WORKS.findIndex(w => w.names.includes(r.name)) >= 0 ? CIV_RESOURCE_WORKS.findIndex(w => w.names.includes(r.name))
    : CIV_RESOURCE_WORKS.findIndex(w => w.land.includes(r.terrains[0]));
  CIV_RESOURCE_WORKS.forEach((spec, i) => {
    const on = land.filter(r => kindOf(r) === i).map(r => r.id);
    if (!on.length) return;
    const id = `crw${i}`, gives = [spec.food ? `+${spec.food} Food` : '', spec.prod ? `+${spec.prod} production` : '', spec.gold ? `+${spec.gold} gold` : ''].filter(Boolean).join(', ');
    works[id] = {
      id, name: spec.name, tier: 1, cost: spec.cost, resources: {}, terrains: ['plains', 'forest', 'hills', 'mountains', 'desert'], glyph: 900 + i,
      action: { kind: 'industry', amount: 0 }, onResource: on,
      text: `Raised on ${on.map(r => c0.resources[r].name).join(', ')}: ${gives} on its tile, for the citizen who works it.`,
      civ: { food: spec.food, prod: spec.prod, gold: spec.gold },
    };
  });
  return { ...c0, works };
}

export function applyCivTree(c00: Content, workerActions = false): Content {
  const c0 = workerActions && c00.works ? addResourceWorks(c00) : c00;
  return applyHistoryTree(c0, {
    tree: CIV_TREE, era: CIV_TREE_ERA, prefix: 'cv', cost: t => Math.max(2, Math.round(civTechCost(t) * CIV_TREE_SCALE)),
    wonderName: model => CIV_WONDERS.find(w => w.model === model)?.name,
    extra: plan => CIV_RESOURCE_WORKS.forEach((spec, i) => { if (c0.works?.[`crw${i}`]) { const at = CIV_TREE.findIndex(t => t.civ === spec.tech); plan[at].push({ kind: 'work', id: `crw${i}` }); } }),
  });
}

/** A history tree laid over the generated knowledge tree: the Civ 5 tree, or the Civ 6 tree. */
export interface HistoryTreeSpec {
  tree: CivTech[];
  /** our era (tier) of each column */
  era: number[];
  /** the prefix of its discoveries' ids (the root is `${prefix}0`) */
  prefix: string;
  /** our research cost of a tech */
  cost: (t: CivTech) => number;
  /** a wonder's name in this match, from the wonder it stands for */
  wonderName: (model: string) => string | undefined;
  /** how many eras the tree has (8 for the Civ trees) */
  eras?: number;
  /** more unlocks placed before the rest (each listed in the plan by the tech's index) */
  extra?: (plan: Item[][]) => void;
}
export type { Item as TreeItem };

export function applyHistoryTree(c0: Content, spec: HistoryTreeSpec): Content {
  const CIV_TREE = spec.tree, CIV_TREE_ERA = spec.era, P = spec.prefix, E = spec.eras ?? 8;
  const c: Content = { ...c0, knowledge: { ...c0.knowledge }, techs: { ...c0.techs } };
  const main = Object.values(c0.knowledge).filter(k => !k.tree);
  // what the old tree unlocked (each thing once), and the era it came in
  const items: (Item & { tier: number })[] = [];
  const seen = new Set<string>();
  for (const k of main) {
    const u = k.unlocks;
    const it: Item | undefined = u.unit ? { kind: 'unit', id: u.unit } : u.building ? { kind: 'building', id: u.building } : u.work ? { kind: 'work', id: u.work } : u.resource ? { kind: 'resource', id: u.resource } : undefined;
    if (it && !seen.has(`${it.kind}:${it.id}`)) { seen.add(`${it.kind}:${it.id}`); items.push({ ...it, tier: k.tier }); }
  }
  const byName = (kind: Item['kind'], name: string): Item | undefined => {
    const pool = kind === 'unit' ? c0.units : kind === 'building' ? c0.buildings : kind === 'work' ? c0.works ?? {} : c0.resources;
    const hit = Object.values(pool).find((x: { name: string }) => x.name === name) as { id: string } | undefined;
    return hit && items.some(i => i.kind === kind && i.id === hit.id) ? { kind, id: hit.id } : undefined;
  };
  const wonderName = spec.wonderName;
  // each tech's unlocks: its own from the rosters
  const plan: Item[][] = CIV_TREE.map(t => [
    ...(t.units ?? []).map(n => byName('unit', n)), ...(t.buildings ?? []).map(n => byName('building', n)),
    ...(t.wonders ?? []).map(m => { const n = wonderName(m); return n ? byName('building', n) : undefined; }),
    ...(t.works ?? []).map(n => byName('work', n)), ...(t.res ?? []).map(n => byName('resource', n)),
  ].filter((x): x is Item => !!x));
  // more unlocks of its own (Civ 5 worker actions: each improvement on resources comes with its Civ 5 tech)
  const before = plan.map(x => x.length);
  spec.extra?.(plan);
  plan.forEach((its, i) => { for (const it of its.slice(before[i])) items.push({ ...it, tier: 1 }); });
  const placed = new Set(plan.flat().map(i => `${i.kind}:${i.id}`));
  // anything else the old tree unlocked: resources other than the strategic ones are known from the start (as in Civ 5,
  // where they are on the map from the first turn); the rest goes to the tech of its era with the fewest unlocks
  const depth = Math.max(1, c0.tree?.depth ?? 8);
  for (const it of items) {
    if (placed.has(`${it.kind}:${it.id}`)) continue;
    // units anyone can train (Warriors, Scouts) need no tech
    if (it.kind === 'unit' && c0.units[it.id]?.civ?.basic) continue;
    if (it.kind === 'resource') { plan[0].push(it); continue; }
    const era = depth === 1 ? 1 : Math.min(E, Math.max(1, 1 + Math.round((it.tier - 1) * (E - 1) / (depth - 1))));
    const pool = CIV_TREE.map((t, i) => i).filter(i => CIV_TREE_ERA[CIV_TREE[i].col] === era && i > 0);
    const i = (pool.length ? pool : [0]).sort((a, b) => plan[a].length - plan[b].length || a - b)[0];
    plan[i].push(it);
  }
  // a thing made of resources comes no earlier than the techs that reveal them (it joins the latest of them otherwise)
  const ancestors = CIV_TREE.map(() => new Set<number>());
  const idx = new Map(CIV_TREE.map((t, i) => [t.civ, i]));
  CIV_TREE.forEach((t, i) => { for (const p of t.pre) { const j = idx.get(p)!; ancestors[i].add(j); for (const a of ancestors[j]) ancestors[i].add(a); } });
  const resTech = (r: string) => plan.findIndex(its => its.some(x => x.kind === 'resource' && x.id === r));
  const needs = (it: Item) => Object.keys((it.kind === 'unit' ? c0.units[it.id]?.resources : it.kind === 'building' ? c0.buildings[it.id]?.resources : it.kind === 'work' ? c0.works?.[it.id]?.resources : undefined) ?? {});
  for (let i = 0; i < plan.length; i++) for (const it of [...plan[i]]) {
    const late = needs(it).map(resTech).filter(j => j >= 0 && j !== i && !ancestors[i].has(j));
    if (!late.length) continue;
    const to = late.sort((a, b) => CIV_TREE[b].col - CIV_TREE[a].col || b - a)[0];
    plan[i].splice(plan[i].indexOf(it), 1); plan[to].push(it);
  }
  // what the old tree's discoveries become: the tech that now holds what they unlocked, else a tech of their era
  const idOf0 = (i: number) => `${P}${i}`;
  const oldTo = new Map<string, string>();
  for (const k of main) {
    const u = k.unlocks, key = u.unit ? `unit:${u.unit}` : u.building ? `building:${u.building}` : u.work ? `work:${u.work}` : u.resource ? `resource:${u.resource}` : '';
    let i = key ? plan.findIndex(its => its.some(x => `${x.kind}:${x.id}` === key)) : -1;
    if (i < 0) { const era = depth === 1 ? 1 : Math.min(E, Math.max(1, 1 + Math.round((k.tier - 1) * (E - 1) / (depth - 1)))); i = Math.max(0, CIV_TREE.findIndex(t => CIV_TREE_ERA[t.col] === era)); }
    oldTo.set(k.id, idOf0(i));
  }
  // the old tree goes (the culture and magic trees stay, led from the techs that took its place)
  for (const k of main) { delete c.knowledge[k.id]; delete c.techs[`knowledge:${k.id}`]; }
  // abilities that ask whether a realm knows an old discovery ask after the tech that took its place
  c.effects = Object.fromEntries(Object.entries(c0.effects).map(([id, e]) => [id, e.conditions.some(x => x.kind === 'knows' && oldTo.has(x.knowledge))
    ? { ...e, conditions: e.conditions.map(x => x.kind === 'knows' && oldTo.has(x.knowledge) ? { ...x, knowledge: oldTo.get(x.knowledge)! } : x) } : e]));
  for (const k of Object.values(c.knowledge)) if (k.tree) {
    const fix = (t: string) => t.startsWith('knowledge:') && oldTo.has(t.slice(10)) ? `knowledge:${oldTo.get(t.slice(10))}` : t;
    c.knowledge[k.id] = { ...k, sources: [...new Set(k.sources.map(fix))], related: [...new Set(k.related.map(r => oldTo.get(r) ?? r))] };
  }
  const idOf = new Map(CIV_TREE.map((t, i) => [t.civ, `${P}${i}`]));
  const textOf = (it: Item) => it.kind === 'unit' ? `Lets your cities train the ${c0.units[it.id].name}.`
    : it.kind === 'building' ? (c0.buildings[it.id].wonder ? `Lets one of your cities raise ${c0.buildings[it.id].name}, a wonder: only one city in the world can have it.` : `Lets your cities build the ${c0.buildings[it.id].name}.`)
    : it.kind === 'work' ? `Lets you raise ${c0.works![it.id].name}s.` : `Reveals ${c0.resources[it.id].name}.`;
  const unlockOf = (it: Item): KnowledgeDef['unlocks'] => ({ [it.kind]: it.id });
  CIV_TREE.forEach((t, i) => {
    const id = `${P}${i}`, tier = CIV_TREE_ERA[t.col];
    const sources = t.pre.length ? t.pre.map(p => `knowledge:${idOf.get(p)}`) : ['everything'];
    const after = CIV_TREE.filter(x => x.pre.includes(t.civ)).map(x => idOf.get(x.civ)!);
    const related = [...t.pre.map(p => idOf.get(p)!), ...after];
    const its = plan[i];
    // tech bonuses: what it improves besides its unlocks (none: as before)
    const bonuses = (t.bonuses ?? []).map(b => resolveBonus(c0, b)).filter((b): b is KnowledgeBonus => !!b);
    const extra = bonuses.length ? { bonuses } : {};
    const more = (text: string) => bonuses.length ? `${text} ${bonuses.map(b => b.text).join(' ')}` : text;
    const base = { tier, related, sources, model: t.civ, col: t.col, row: t.row, cost: spec.cost(t), ...(t.all ? { needsAll: true } : {}), ...extra };
    if (!its.length) {
      c.knowledge[id] = { id, name: t.name, kind: 'bonus', unlocks: { effects: [] }, text: bonuses.length ? more('') .trim() : 'A step on the way: it opens later techs.', ...base };
      return;
    }
    const [first, ...rest] = its;
    c.knowledge[id] = { id, name: t.name, kind: first.kind, unlocks: unlockOf(first), text: more(textOf(first)), ...base } as KnowledgeDef;
    if (rest.length) c.knowledge[id].bundle = rest.map((_, j) => `${id}m${j}`);
    rest.forEach((it, j) => {
      const nm = it.kind === 'unit' ? c0.units[it.id].name : it.kind === 'building' ? c0.buildings[it.id].name : it.kind === 'work' ? c0.works![it.id].name : c0.resources[it.id].name;
      c.knowledge[`${id}m${j}`] = { id: `${id}m${j}`, name: nm, kind: it.kind, unlocks: unlockOf(it), text: textOf(it), tier, related: [id], sources, partOf: id } as KnowledgeDef;
    });
  });
  return c;
}
