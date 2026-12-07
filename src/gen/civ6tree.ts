// Civ 6 tech tree (option civ6Tree): the knowledge tree becomes the techs of Civilization VI (with Gathering Storm's
// Buttress, Refining and the Future era), each in its place, with its prerequisites, its cost (Civ 6's, in proportion)
// and what it unlocks there: the Civ 6 units, buildings, wonders, districts, improvements and strategic resources in
// play, under names of our own. There are no aircraft and no spaceport. Unlike Civ 5, a realm starts knowing nothing.
//
// Tech bonuses: any entry may also list `bonuses`, improvements it brings besides its unlocks (the full list of targets
// and changes is at TreeBonus in civtree.ts). Entries without it play as before. For example:
//   { civ: 'Bronze Working', ..., units: ['Spearmen'], bonuses: [{ target: 'class', name: 'melee', die: 'attack', improve: 1 }] }
//   { civ: 'Pottery', ..., bonuses: [{ target: 'perCity', resource: 'food', amount: 1 }, { target: 'allUnits', movement: 1 }] }
import type { Content } from '../core/types';
import { type CivTech, applyHistoryTree } from './civtree';
import { CIV6_WONDERS } from './civ6wonders';

/** our era (tier) of each column: two columns an era, the Future era folded into the Information era */
export const CIV6_TREE_ERA = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 8, 8];

/** Civ 6's research costs (standard speed); `turns` keeps the cost itself here */
export const CIV6_TREE: CivTech[] = [
  { civ: 'Pottery', name: 'Clay Firing', col: 0, row: 0, turns: 25, pre: [], buildings: ['Granary'] },
  { civ: 'Animal Husbandry', name: 'Herdcraft', col: 0, row: 2, turns: 25, pre: [], res: ['Horses'] },
  { civ: 'Mining', name: 'Digging', col: 0, row: 5, turns: 25, pre: [], works: ['Mine'] },
  { civ: 'Sailing', name: 'Rigging', col: 0, row: 7, turns: 50, pre: [], units: ['Longboats'] },
  { civ: 'Astrology', name: 'Sky Lore', col: 0, row: 8, turns: 50, pre: [], buildings: ['Shrine'], wonders: ['Stonehenge'] },
  { civ: 'Irrigation', name: 'Canals', col: 1, row: 0, turns: 50, pre: ['Pottery'], works: ['Farm'], wonders: ['Hanging Gardens'] },
  { civ: 'Writing', name: 'Glyphs', col: 1, row: 1, turns: 50, pre: ['Pottery'], buildings: ['Library'], wonders: ['Etemenanki'] },
  { civ: 'Archery', name: 'Bowcraft', col: 1, row: 2, turns: 50, pre: ['Animal Husbandry'], units: ['Fletchers'], wonders: ['Temple of Artemis'] },
  { civ: 'Masonry', name: 'Stonework', col: 1, row: 4, turns: 80, pre: ['Mining'], buildings: ['Ancient Walls'], wonders: ['Pyramids'] },
  { civ: 'Bronze Working', name: 'Bronze Smithing', col: 1, row: 5, turns: 80, pre: ['Mining'], units: ['Spear Wall', 'Rams'], buildings: ['Barracks'], res: ['Iron'] },
  { civ: 'The Wheel', name: 'Wheelwork', col: 1, row: 6, turns: 80, pre: ['Mining'], units: ['War Wagons'], buildings: ['Water Mill'] },
  { civ: 'Celestial Navigation', name: 'Star Steering', col: 2, row: 7, turns: 120, pre: ['Sailing', 'Astrology'], buildings: ['Lighthouse'], wonders: ['Great Lighthouse'] },
  { civ: 'Currency', name: 'Minting', col: 2, row: 1, turns: 120, pre: ['Writing'], buildings: ['Market'] },
  { civ: 'Horseback Riding', name: 'Horsemanship', col: 2, row: 3, turns: 120, pre: ['Archery'], units: ['Horse Raiders'] },
  { civ: 'Iron Working', name: 'Ironcraft', col: 2, row: 5, turns: 120, pre: ['Bronze Working'], units: ['Swordbands'], wonders: ['Jebel Barkal'] },
  { civ: 'Shipbuilding', name: 'Keel Laying', col: 3, row: 7, turns: 200, pre: ['Sailing'], units: ['Biremes'], wonders: ['Colossus'] },
  { civ: 'Mathematics', name: 'Reckoning', col: 3, row: 1, turns: 200, pre: ['Currency'], wonders: ['Petra'] },
  { civ: 'Construction', name: 'Framing', col: 3, row: 3, turns: 200, pre: ['Masonry', 'Horseback Riding'], units: ['Assault Towers'], wonders: ['Terracotta Army'] },
  { civ: 'Engineering', name: 'Water Works', col: 3, row: 5, turns: 200, pre: ['The Wheel'], units: ['Mangonels'] },
  { civ: 'Military Tactics', name: 'Formations', col: 4, row: 0, turns: 275, pre: ['Mathematics'], units: ['Halberdiers'], wonders: ['Huey Teocalli'] },
  { civ: 'Apprenticeship', name: 'Guild Training', col: 4, row: 2, turns: 275, pre: ['Currency', 'Horseback Riding'], units: ['Sergeants'], buildings: ['Workshop'] },
  { civ: 'Machinery', name: 'Gearing', col: 4, row: 5, turns: 275, pre: ['Iron Working', 'Engineering'], units: ['Crossbows'], works: ['Lumber Mill'] },
  { civ: 'Buttress', name: 'Flying Arches', col: 4, row: 7, turns: 300, pre: ['Shipbuilding', 'Mathematics'] },
  { civ: 'Education', name: 'Schooling', col: 5, row: 1, turns: 335, pre: ['Mathematics', 'Apprenticeship'], buildings: ['University'], wonders: ['Hagia Sophia'] },
  { civ: 'Stirrups', name: 'Saddlery', col: 5, row: 3, turns: 360, pre: ['Horseback Riding', 'Apprenticeship'], units: ['Destriers'] },
  { civ: 'Military Engineering', name: 'Siegecraft', col: 5, row: 4, turns: 335, pre: ['Construction'], units: ['Siege Slings', 'Sappers'], buildings: ['Armory'] },
  { civ: 'Castles', name: 'Keeps', col: 5, row: 6, turns: 390, pre: ['Construction'], units: ['Light Lancers'], buildings: ['Medieval Walls'], wonders: ['Alhambra'] },
  { civ: 'Cartography', name: 'Mapmaking', col: 6, row: 7, turns: 490, pre: ['Buttress'], units: ['Explorer Ships', 'Raiders'] },
  { civ: 'Mass Production', name: 'Assembly', col: 6, row: 6, turns: 490, pre: ['Education', 'Buttress', 'Military Tactics'], buildings: ['Shipyard'], wonders: ['Venetian Arsenal'] },
  { civ: 'Banking', name: 'Lending', col: 6, row: 1, turns: 490, pre: ['Education', 'Stirrups'], buildings: ['Bank'], wonders: ['Great Zimbabwe'] },
  { civ: 'Gunpowder', name: 'Saltpeter', col: 6, row: 3, turns: 490, pre: ['Apprenticeship', 'Stirrups', 'Military Engineering'], units: ['Matchlocks'], res: ['Niter'] },
  { civ: 'Printing', name: 'Press Work', col: 6, row: 5, turns: 490, pre: ['Machinery'], wonders: ['Forbidden City'] },
  { civ: 'Square Rigging', name: 'Full Sail', col: 7, row: 7, turns: 600, pre: ['Cartography'], units: ['Ships of the Line'] },
  { civ: 'Astronomy', name: 'Skywatching', col: 7, row: 1, turns: 580, pre: ['Education'], wonders: ['Potala Palace'] },
  { civ: 'Metal Casting', name: 'Molding', col: 7, row: 3, turns: 660, pre: ['Gunpowder'], units: ['Siege Cannons'] },
  { civ: 'Siege Tactics', name: 'Bastions', col: 7, row: 5, turns: 660, pre: ['Castles'], units: ['Pike and Gun'], buildings: ['Renaissance Walls'], works: ['Fort'] },
  { civ: 'Industrialization', name: 'Mills', col: 8, row: 6, turns: 700, pre: ['Square Rigging', 'Mass Production'], buildings: ['Factory'], res: ['Coal'], wonders: ['Ruhr Valley'] },
  { civ: 'Scientific Theory', name: 'Method', col: 8, row: 1, turns: 700, pre: ['Astronomy', 'Banking'], wonders: ['Oxford University'] },
  { civ: 'Ballistics', name: 'Trajectories', col: 8, row: 3, turns: 840, pre: ['Metal Casting'], units: ['Horse Guns', 'Breastplates'] },
  { civ: 'Military Science', name: 'War Colleges', col: 8, row: 4, turns: 845, pre: ['Siege Tactics', 'Printing'], units: ['Hussars'], buildings: ['Military Academy'] },
  { civ: 'Steam Power', name: 'Steam Engines', col: 9, row: 6, turns: 805, pre: ['Industrialization', 'Scientific Theory'], units: ['Ironsides'], buildings: ['Seaport'] },
  { civ: 'Sanitation', name: 'Hygiene', col: 9, row: 0, turns: 805, pre: ['Scientific Theory'], units: ['Field Surgeons'], buildings: ['Sewer'] },
  { civ: 'Economics', name: 'Markets', col: 9, row: 2, turns: 805, pre: ['Scientific Theory', 'Metal Casting'], buildings: ['Stock Exchange'], wonders: ['Big Ben'] },
  { civ: 'Rifling', name: 'Grooved Barrels', col: 9, row: 4, turns: 970, pre: ['Ballistics', 'Military Science'], units: ['Fusiliers'] },
  { civ: 'Flight', name: 'Gliding', col: 10, row: 6, turns: 900, pre: ['Industrialization', 'Scientific Theory'], units: ['Spotter Balloons'] },
  { civ: 'Replaceable Parts', name: 'Spare Parts', col: 10, row: 2, turns: 1250, pre: ['Economics'], units: ['Rifle Corps'] },
  { civ: 'Steel', name: 'Bessemer Steel', col: 10, row: 4, turns: 1140, pre: ['Rifling'], units: ['Howitzers', 'Battlewagons'], wonders: ['Eiffel Tower'] },
  { civ: 'Refining', name: 'Distilling', col: 10, row: 5, turns: 1250, pre: ['Rifling'], res: ['Oil'] },
  { civ: 'Electricity', name: 'Dynamos', col: 11, row: 7, turns: 985, pre: ['Steam Power'], units: ['Submersibles'], buildings: ['Power Plant'] },
  { civ: 'Radio', name: 'Airwaves', col: 11, row: 6, turns: 985, pre: ['Steam Power', 'Flight'], buildings: ['Broadcast Center'] },
  { civ: 'Chemistry', name: 'Compounds', col: 11, row: 1, turns: 985, pre: ['Sanitation', 'Replaceable Parts'], units: ['Gun Crews'], buildings: ['Research Lab'] },
  { civ: 'Combustion', name: 'Internal Fire', col: 11, row: 4, turns: 1250, pre: ['Steel', 'Refining'], units: ['Landships', 'Sub Chasers'] },
  { civ: 'Advanced Ballistics', name: 'Fire Control', col: 11, row: 3, turns: 1410, pre: ['Replaceable Parts', 'Steel'], units: ['Rattlers', 'Flak Crews'] },
  { civ: 'Advanced Flight', name: 'Powered Flight', col: 12, row: 7, turns: 1065, pre: ['Radio'] },
  { civ: 'Rocketry', name: 'Rocket Fuel', col: 12, row: 6, turns: 1065, pre: ['Radio', 'Chemistry'] },
  { civ: 'Combined Arms', name: 'Joint Arms', col: 12, row: 3, turns: 1480, pre: ['Steel', 'Combustion'], units: ['Rotorcraft'], res: ['Aluminum'] },
  { civ: 'Plastics', name: 'Resins', col: 12, row: 5, turns: 1065, pre: ['Combustion'] },
  { civ: 'Computers', name: 'Computing Machines', col: 13, row: 6, turns: 1660, pre: ['Electricity', 'Radio'] },
  { civ: 'Nuclear Fission', name: 'Splitting', col: 13, row: 3, turns: 1195, pre: ['Advanced Ballistics', 'Combined Arms'], res: ['Uranium'] },
  { civ: 'Synthetic Materials', name: 'Synthetics', col: 13, row: 5, turns: 1195, pre: ['Plastics'] },
  { civ: 'Telecommunications', name: 'Networks', col: 14, row: 7, turns: 1850, pre: ['Computers'], units: ['Deep Runners'] },
  { civ: 'Satellites', name: 'Orbital Craft', col: 14, row: 6, turns: 1850, pre: ['Advanced Flight', 'Rocketry'], units: ['Mech Infantry'] },
  { civ: 'Guidance Systems', name: 'Homing', col: 14, row: 4, turns: 1850, pre: ['Rocketry', 'Advanced Ballistics'], units: ['Rocket Racks', 'Mobile Launchers'] },
  { civ: 'Lasers', name: 'Beams', col: 14, row: 3, turns: 1850, pre: ['Nuclear Fission'], units: ['Missile Ships'] },
  { civ: 'Composites', name: 'Layered Materials', col: 14, row: 5, turns: 1850, pre: ['Synthetic Materials'], units: ['Battle Tanks', 'Guided Anti-Tank'] },
  { civ: 'Stealth Technology', name: 'Low Profile', col: 14, row: 2, turns: 1850, pre: ['Synthetic Materials'] },
  { civ: 'Robotics', name: 'Automata', col: 15, row: 5, turns: 2155, pre: ['Computers', 'Satellites', 'Guidance Systems', 'Lasers'], units: ['Colossus Mechs'] },
  { civ: 'Nanotechnology', name: 'Nanocraft', col: 15, row: 6, turns: 2155, pre: ['Composites'] },
  { civ: 'Nuclear Fusion', name: 'Fusing', col: 15, row: 3, turns: 2155, pre: ['Lasers'] },
  { civ: 'Seasteads', name: 'Sea Cities', col: 16, row: 7, turns: 2500, pre: ['Nanotechnology'] },
  { civ: 'Advanced AI', name: 'Thinking Machines', col: 16, row: 5, turns: 2500, pre: ['Robotics'] },
  { civ: 'Advanced Power Cells', name: 'Power Cells', col: 16, row: 3, turns: 2500, pre: ['Nuclear Fusion'] },
  { civ: 'Cybernetics', name: 'Cyborgs', col: 16, row: 4, turns: 2500, pre: ['Robotics'] },
  { civ: 'Smart Materials', name: 'Living Materials', col: 16, row: 6, turns: 2500, pre: ['Nanotechnology'] },
  { civ: 'Predictive Systems', name: 'Forecasting', col: 16, row: 8, turns: 2500, pre: ['Telecommunications'] },
  { civ: 'Offworld Mission', name: 'Leaving Earth', col: 17, row: 4, turns: 2500, pre: ['Advanced AI', 'Advanced Power Cells', 'Cybernetics', 'Smart Materials'] },
  { civ: 'Future Tech', name: 'Tomorrow', col: 17, row: 6, turns: 2600, pre: ['Seasteads', 'Predictive Systems', 'Smart Materials'] },
];

/** Our research cost for a Civ 6 cost: a middling Ancient tech (50) costs what a first-tier discovery always did (8) */
export const CIV6_TREE_SCALE = 8 / 50;
/** the Civ 6 improvements, by name, and the techs that bring them (works are named as in the Civ 5 improvements) */
export function applyCiv6Tree(c0: Content): Content {
  return applyHistoryTree(c0, {
    tree: CIV6_TREE, era: CIV6_TREE_ERA, prefix: 'c6t', cost: t => Math.max(2, Math.round(t.turns * CIV6_TREE_SCALE)),
    wonderName: model => CIV6_WONDERS.find(w => w.model === model)?.name,
  });
}
