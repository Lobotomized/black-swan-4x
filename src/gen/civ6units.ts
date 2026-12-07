// Civ 6 roster (option civ6Units): the army becomes a fixed roster in the shape of Civilization VI's, by era, each
// unit with that game's combat strength, ranged strength and range, moves, cost (as a share of a Settler's 80),
// strategic resource (Horses, Iron, Niter, Coal, Oil, Aluminum, Uranium, or the nearest kind in the match) and class
// bonuses: anti-cavalry units +10 against cavalry, ranged ships and archers -17 against cities (siege does full damage).
// With Support units on, Civ 6's support units come too. The names are our own; there are no aircraft.
// Strengths stand on the Civ 5 roster's scale (Civ 6's numbers ÷ 2.5), so barbarians and cities match both;
// with Civ 6 combat, the damage formula reads them back at Civ 6's scale.
import type { Content } from '../core/types';
import { type CivUnitSpec, type RosterSpec, applyRoster } from './civunits';

/** Civ 6's numbers stand at this many times ours */
export const CIV6_STR = 2.5;
/** anti-cavalry: +10 against cavalry (and tanks), as a share of its own strength */
const ac = (str: number) => ({ vsMounted: 10 / str, vsArmor: 10 / str });
/** archers and ranged ships: -17 against cities (and their districts) */
const rc = (rs: number) => ({ vsCity: -17 / rs });

// eras: 1 Ancient, 2 Classical, 3 Medieval, 4 Renaissance, 5 Industrial, 6 Modern, 7 Atomic, 8 Information.
export const CIV6_ROSTER: CivUnitSpec[] = [
  { era: 1, name: 'Brawlers', teach: 'Brawling', cls: 'melee', str: 20, mv: 2, cost: 40, basic: true },
  { era: 1, name: 'Trackers', teach: 'Tracking', cls: 'recon', str: 10, mv: 3, cost: 30, basic: true },
  { era: 1, name: 'Stone Slingers', teach: 'Slinging', cls: 'ranged', str: 5, rs: 15, range: 1, mv: 2, cost: 35, basic: true, ...rc(15) },
  { era: 1, name: 'Fletchers', teach: 'Fletchery', cls: 'ranged', str: 15, rs: 25, range: 2, mv: 2, cost: 60, ...rc(25) },
  { era: 1, name: 'Spear Wall', teach: 'Spear Drill', cls: 'melee', str: 25, mv: 2, cost: 65, ...ac(25) },
  { era: 1, name: 'War Wagons', teach: 'Wagon Wheels', cls: 'mounted', str: 28, mv: 2, cost: 65 },
  { era: 1, name: 'Longboats', teach: 'Oarcraft', cls: 'naval', str: 25, mv: 3, cost: 65, carry: 2 },
  { era: 1, name: 'Rams', teach: 'Ramming', cls: 'melee', str: 1, mv: 2, cost: 65, aid: 2 },
  { era: 2, name: 'Horse Raiders', teach: 'Horse Raiding', cls: 'mounted', str: 36, mv: 4, cost: 80, res: 'horses' },
  { era: 2, name: 'Swordbands', teach: 'Sword Drill', cls: 'melee', str: 35, mv: 2, cost: 90, res: 'iron' },
  { era: 2, name: 'Mangonels', teach: 'Torsion Arms', cls: 'siege', str: 23, rs: 35, range: 2, mv: 2, cost: 120 },
  { era: 2, name: 'Biremes', teach: 'Twin Banks', cls: 'navalRanged', str: 20, rs: 25, range: 1, mv: 3, cost: 120, ...rc(25) },
  { era: 2, name: 'Assault Towers', teach: 'Tower Craft', cls: 'melee', str: 1, mv: 2, cost: 100, aid: 3 },
  { era: 3, name: 'Sergeants', teach: 'Men at Arms', cls: 'melee', str: 45, mv: 2, cost: 160, res: 'iron' },
  { era: 3, name: 'Crossbows', teach: 'Crank Bows', cls: 'ranged', str: 30, rs: 40, range: 2, mv: 2, cost: 180, ...rc(40) },
  { era: 3, name: 'Halberdiers', teach: 'Pole Arms', cls: 'melee', str: 41, mv: 2, cost: 160, ...ac(41) },
  { era: 3, name: 'Destriers', teach: 'Barding', cls: 'mounted', str: 48, mv: 4, cost: 180, res: 'iron' },
  { era: 3, name: 'Light Lancers', teach: 'Light Lances', cls: 'mounted', str: 44, mv: 5, cost: 200, res: 'horses' },
  { era: 3, name: 'Siege Slings', teach: 'Counterpoise', cls: 'siege', str: 35, rs: 45, range: 2, mv: 2, cost: 200 },
  { era: 3, name: 'Sappers', teach: 'Sapping', cls: 'melee', str: 1, mv: 2, cost: 170, aid: 3 },
  { era: 4, name: 'Matchlocks', teach: 'Matchlock Drill', cls: 'melee', str: 55, mv: 2, cost: 240, res: 'niter' },
  { era: 4, name: 'Pike and Gun', teach: 'Mixed Squares', cls: 'melee', str: 55, mv: 2, cost: 250, res: 'niter', ...ac(55) },
  { era: 4, name: 'Siege Cannons', teach: 'Cannon Casting', cls: 'siege', str: 43, rs: 55, range: 2, mv: 2, cost: 280, res: 'niter' },
  { era: 4, name: 'Explorer Ships', teach: 'Lateen Sails', cls: 'naval', str: 55, mv: 4, cost: 240, carry: 2 },
  { era: 4, name: 'Ships of the Line', teach: 'Gun Decks', cls: 'navalRanged', str: 45, rs: 55, range: 2, mv: 4, cost: 280, res: 'niter', ...rc(55) },
  { era: 4, name: 'Raiders', teach: 'Letters of Reprisal', cls: 'navalRanged', str: 40, rs: 50, range: 2, mv: 4, cost: 280, ...rc(50) },
  { era: 5, name: 'Fusiliers', teach: 'Fusil Drill', cls: 'melee', str: 65, mv: 2, cost: 360, res: 'niter' },
  { era: 5, name: 'Hussars', teach: 'Hussar Drill', cls: 'mounted', str: 62, mv: 5, cost: 330, res: 'horses' },
  { era: 5, name: 'Breastplates', teach: 'Cuirasses', cls: 'mounted', str: 64, mv: 4, cost: 330, res: 'niter' },
  { era: 5, name: 'Horse Guns', teach: 'Limbered Guns', cls: 'ranged', str: 50, rs: 60, range: 2, mv: 2, cost: 330, ...rc(60) },
  { era: 5, name: 'Ironsides', teach: 'Armor Plate', cls: 'naval', str: 60, mv: 5, cost: 380, res: 'coal' },
  { era: 5, name: 'Field Surgeons', teach: 'Field Surgery', cls: 'melee', str: 1, mv: 2, cost: 370, aid: 4 },
  { era: 5, name: 'Spotter Balloons', teach: 'Tethered Balloons', cls: 'melee', str: 1, mv: 2, cost: 240, aid: 4 },
  { era: 6, name: 'Rifle Corps', teach: 'Rifle Drill', cls: 'melee', str: 70, mv: 2, cost: 430, res: 'oil' },
  { era: 6, name: 'Gun Crews', teach: 'Anti-Tank Guns', cls: 'melee', str: 70, mv: 2, cost: 400, res: 'oil', ...ac(70) },
  { era: 6, name: 'Howitzers', teach: 'Indirect Fire', cls: 'siege', str: 60, rs: 80, range: 3, mv: 2, cost: 430, res: 'oil' },
  { era: 6, name: 'Rattlers', teach: 'Belt Guns', cls: 'ranged', str: 70, rs: 75, range: 1, mv: 2, cost: 540, ...rc(75) },
  { era: 6, name: 'Landships', teach: 'Tracked Hulls', cls: 'armor', str: 80, mv: 4, cost: 480, res: 'oil' },
  { era: 6, name: 'Battlewagons', teach: 'Turret Guns', cls: 'navalRanged', str: 60, rs: 70, range: 3, mv: 5, cost: 430, res: 'coal', ...rc(70) },
  { era: 6, name: 'Submersibles', teach: 'Ballast Tanks', cls: 'navalRanged', str: 65, rs: 75, range: 2, mv: 3, cost: 480, res: 'oil', ...rc(75) },
  { era: 6, name: 'Sub Chasers', teach: 'Steam Turbines', cls: 'naval', str: 70, mv: 6, cost: 540, res: 'oil' },
  { era: 6, name: 'Flak Crews', teach: 'Flak', cls: 'melee', str: 1, mv: 2, cost: 455, aid: 5 },
  { era: 7, name: 'Rotorcraft', teach: 'Rotor Flight', cls: 'armor', str: 82, mv: 4, cost: 600, res: 'aluminum' },
  { era: 7, name: 'Mobile Launchers', teach: 'Guided Rockets', cls: 'melee', str: 1, mv: 3, cost: 590, aid: 6 },
  { era: 8, name: 'Battle Tanks', teach: 'Composite Armor', cls: 'armor', str: 90, mv: 4, cost: 680, res: 'uranium' },
  { era: 8, name: 'Mech Infantry', teach: 'Mechanized Drill', cls: 'melee', str: 85, mv: 3, cost: 650 },
  { era: 8, name: 'Rocket Racks', teach: 'Rocket Fire', cls: 'siege', str: 70, rs: 95, range: 3, mv: 3, cost: 680, res: 'aluminum' },
  { era: 8, name: 'Guided Anti-Tank', teach: 'Guided Missiles', cls: 'melee', str: 80, mv: 3, cost: 580, res: 'aluminum', ...ac(80) },
  { era: 8, name: 'Deep Runners', teach: 'Reactor Hulls', cls: 'navalRanged', str: 80, rs: 85, range: 2, mv: 4, cost: 680, res: 'uranium', ...rc(85) },
  { era: 8, name: 'Missile Ships', teach: 'Ship Missiles', cls: 'navalRanged', str: 75, rs: 90, range: 3, mv: 5, cost: 680, res: 'uranium', ...rc(90) },
  { era: 8, name: 'Colossus Mechs', teach: 'Giant Robotics', cls: 'armor', str: 130, mv: 4, cost: 1500, res: 'uranium' },
];

const CIV6_ROSTER_SPEC: RosterSpec = { roster: CIV6_ROSTER, settler: 80, strScale: 1 / CIV6_STR, resOrder: ['horses', 'iron', 'niter', 'coal', 'oil', 'aluminum', 'uranium'], prefix: 'c6u', eras: 8 };
export const applyCiv6Units = (c0: Content): Content => applyRoster(c0, CIV6_ROSTER_SPEC);
