// The client: the start menu's options: every toggle and number, with its words.
import { MECHANIC_RULES } from '../core/mechanics';
import { SCHOOL_TREES } from '../gen/schooltrees';
import { type MapResourceId, mapResourceDef } from '../core/mech/mapResources';
import { DYNASTY_POINTS_RANGE, SUITOR_WAIT_RANGE, LEVEL_KILLS_RANGE, LEVEL_MAX_RANGE, LEVEL_UNITS_RANGE, MANA_COSTS_RANGE, MANA_POOL_RANGE, MANA_REGEN_RANGE, MANA_UNITS_RANGE, DISASTER_RANGE, STONE_RANGE, MAP_RESOURCE_RANGE, BASIC_UNITS_RANGE, BREADTH_RANGE, CITY_CAP_RANGE, CITY_STATES_RANGE, CULTURE_BRANCHES_RANGE, DEPTH_RANGE, DIPLO_TURNS_RANGE, DOMINION_RANGE, DRAFT_RANGE, FOOD_RANGE, FREE_UNITS_RANGE, HOLD_RANGE, MAP_SIZE_RANGE, MONSTER_DENSITY_RANGE, MONSTER_STRENGTH_RANGE, type Mechanics, SCIENCE_PCT_RANGE, SCORE_TURNS_RANGE, SEASON_RANGE, SETTLER_GROWTH_RANGE, START_UNITS_RANGE, STOCK_RANGE, STRATEGIC_RANGE, SURPLUS_RANGE, type SettingChoice, TICK_RANGE, type VictorySettings, WIDE_COST_RANGE, RULE_RANGES, DEFAULT_RULES } from '../core/types';

/**
 * Start-screen settings. Each is a preset (a range the match rolls inside: a "soft" choice),
 * 'random' (anything in the full range), or an exact number (a "strong" choice).
 */
export interface Preset { label: string; value: SettingChoice; tip: string }
export interface SettingDef { key: string; title: string; help: string; presets: Preset[]; full: [number, number]; step: number; dflt: SettingChoice; fmt: (n: number) => string; range: (lo: number, hi: number) => string }
/** A map resource's amount on the menu (the Altars and the Shrines; Stone has its own words above). */
function resourceAmount(id: MapResourceId): SettingDef {
  const r = mapResourceDef(id)!;
  return {
    key: id, title: `${r.name}: amount`, help: `How many ${r.plural} the map gets. Standard is about one land tile in ${r.per}; they never lie next to each other, so the most a map holds is capped by the room on its land.`,
    presets: [
      { label: 'Scarce', value: 0.5, tip: '×0.5' },
      { label: 'Standard', value: 1, tip: '×1' },
      { label: 'Plentiful', value: 1.6, tip: '×1.6' },
      { label: 'Abundant', value: 2.5, tip: '×2.5' },
    ],
    full: MAP_RESOURCE_RANGE, step: 0.1, dflt: 1, fmt: n => `×${n}`, range: (a, b) => `×${a}-${b}`,
  };
}
/** A map resource's switch on the menu (the Altars and the Shrines). */
function resourceToggle(id: MapResourceId): { title: string; help: string; off: string; on: string } {
  const r = mapResourceDef(id)!, g = r.gives;
  const gives = 'mana' in g ? `gives that city's realm +${g.amount} ${TREE_NAME[g.mana]} mana a turn, and ${TREE_NAME[g.mana]} spells cost ${TREE_NAME[g.mana]} mana` : 'tree' in g ? `gives that city's realm +${g.power} ${TREE_NAME[g.tree] ?? g.tree} a turn (the power that researches the ${TREE_NAME[g.tree] ?? g.tree} tree)` : `gives that city +${g.production} production a turn`;
  return {
    title: r.name,
    help: `${r.plural[0].toUpperCase()}${r.plural.slice(1)} (${r.look}) lie on about one land tile in ${r.per} (set by its amount), never next to another and never on a tile with another resource. Each one in a city's territory ${gives}.`,
    off: `Off: no ${r.plural} on the map.${'mana' in g ? ` ${TREE_NAME[g.mana]} spells cost the power their tree has gathered instead.` : ''}`,
    on: `On: ${r.plural} on the map; each one in a city's territory ${gives}.`,
  };
}
const TREE_NAME: Record<string, string> = Object.fromEntries(SCHOOL_TREES.map(t => [t.id, t.name]));
export const SETTINGS: Record<'dynastyPoints' | 'suitorWait' | 'levelUnits' | 'levelMax' | 'levelKills' | 'manaPool' | 'manaRegen' | 'manaUnits' | 'manaCosts' | 'foodPerCity' | 'foodPerDeposit' | 'buildingSlots' | 'freeUnits' | 'disasters' | 'stone' | 'altarNature' | 'altarDeath' | 'altarHoly' | 'shrineNature' | 'shrineDeath' | 'shrineHoly' | 'cityStates' | 'strategic' | 'wideCost' | 'basicUnits' | 'cityCap' | 'settlerGrowth' | 'startUnits' | 'draftCards' | 'mapSize' | 'depth' | 'breadth' | 'food' | 'tick' | 'seasons' | 'monsterDensity' | 'monsterStrength' | keyof VictorySettings, SettingDef> = {
  dynastyPoints: {
    key: 'dynastyPoints', title: 'Strength of rulers', help: 'How many points of a ruler\'s number (0 to 10) give +1 a turn of what it brings: with 3, a Faith of 7 gives +2 Holy knowledge. Fewer points make rulers matter more.',
    presets: [
      { label: 'Strong', value: 2, tip: '2 points' },
      { label: 'Standard', value: 3, tip: '3 points' },
      { label: 'Mild', value: 5, tip: '5 points' },
    ],
    full: DYNASTY_POINTS_RANGE, step: 1, dflt: 3, fmt: n => `+1 for every ${n === 1 ? 'point' : `${n} points`}`, range: (a, b) => `${a}-${b} points`,
  },
  suitorWait: {
    key: 'suitorWait', title: 'New suitors after', help: 'How many turns pass before three new suitors come, once you turn all three down.',
    presets: [
      { label: 'Soon', value: 2, tip: '2 turns' },
      { label: 'Standard', value: 5, tip: '5 turns' },
      { label: 'Long', value: 10, tip: '10 turns' },
    ],
    full: SUITOR_WAIT_RANGE, step: 1, dflt: 5, fmt: n => `${n} ${n === 1 ? 'turn' : 'turns'}`, range: (a, b) => `${a}-${b} turns`,
  },
  levelUnits: {
    key: 'levelUnits', title: 'Units with levels', help: 'The share of the kinds of unit (those that fight; never settlers, workers or monsters) that have levels, picked from the seed, the same for every realm. A unit in a custom set with a progression of its own keeps it.',
    presets: [
      { label: 'None', value: 0, tip: '0%' },
      { label: 'Few', value: [20, 40], tip: '20-40%' },
      { label: 'Half', value: 50, tip: '50%' },
      { label: 'Most', value: [60, 85], tip: '60-85%' },
      { label: 'All', value: 100, tip: '100%' },
    ],
    full: LEVEL_UNITS_RANGE, step: 5, dflt: 100, fmt: n => `${n}% of kinds`, range: (a, b) => `${a}-${b}%`,
  },
  levelMax: {
    key: 'levelMax', title: 'Most levels', help: 'How many levels a unit can reach (the length of each kind\'s progression).',
    presets: [
      { label: 'Few', value: 3, tip: '3' },
      { label: 'Standard', value: 5, tip: '5' },
      { label: 'Many', value: [7, 10], tip: '7-10' },
    ],
    full: LEVEL_MAX_RANGE, step: 1, dflt: 5, fmt: n => `${n} levels`, range: (a, b) => `${a}-${b} levels`,
  },
  levelKills: {
    key: 'levelKills', title: 'Kills a level', help: 'How much experience each level takes: a unit gains 1 for each kill, and needs this many for its first level, as many more for the next, and so on.',
    presets: [
      { label: 'Quick', value: 1, tip: '1 kill' },
      { label: 'Standard', value: 2, tip: '2 kills' },
      { label: 'Slow', value: [3, 4], tip: '3-4 kills' },
    ],
    full: LEVEL_KILLS_RANGE, step: 1, dflt: 2, fmt: n => `${n} ${n === 1 ? 'kill' : 'kills'}`, range: (a, b) => `${a}-${b} kills`,
  },
  manaPool: {
    key: 'manaPool', title: 'Mana per unit', help: 'The most mana a unit with mana holds (it starts full). A unit in a custom set with a Mana of its own keeps it.',
    presets: [
      { label: 'Little', value: [2, 4], tip: '2-4' },
      { label: 'Standard', value: 6, tip: '6' },
      { label: 'Plenty', value: [9, 14], tip: '9-14' },
    ],
    full: MANA_POOL_RANGE, step: 1, dflt: 6, fmt: n => `${n} mana`, range: (a, b) => `${a}-${b}`,
  },
  manaRegen: {
    key: 'manaRegen', title: 'Mana regen', help: 'Mana a unit gets back at the start of each turn, up to its most. None: spent mana never comes back. A unit in a custom set with a Mana regen of its own keeps it.',
    presets: [
      { label: 'None', value: 0, tip: '0 a turn' },
      { label: 'Slow', value: 1, tip: '1 a turn' },
      { label: 'Steady', value: [2, 3], tip: '2-3 a turn' },
      { label: 'Fast', value: [4, 6], tip: '4-6 a turn' },
    ],
    full: MANA_REGEN_RANGE, step: 1, dflt: 1, fmt: n => `${n} a turn`, range: (a, b) => `${a}-${b} a turn`,
  },
  manaUnits: {
    key: 'manaUnits', title: 'Units with mana', help: 'The share of the kinds of unit (with at least one ability, monsters never) that have mana, picked from the seed, the same for every realm. None: no unit has mana unless a custom set gives it some.',
    presets: [
      { label: 'None', value: 0, tip: '0%' },
      { label: 'Few', value: [20, 40], tip: '20-40%' },
      { label: 'Half', value: 50, tip: '50%' },
      { label: 'Most', value: [60, 85], tip: '60-85%' },
      { label: 'All', value: 100, tip: '100%' },
    ],
    full: MANA_UNITS_RANGE, step: 5, dflt: 100, fmt: n => `${n}% of kinds`, range: (a, b) => `${a}-${b}%`,
  },
  manaCosts: {
    key: 'manaCosts', title: 'Abilities with a mana cost', help: 'The share of the abilities of units with mana that cost mana, picked from the seed. Each costs 1 up to half the unit\'s most mana. Always-on abilities never cost mana; skills (shooting, Unload, Turn to island) cost it each time they are used. An ability in a custom set with a cost of its own keeps it.',
    presets: [
      { label: 'None', value: 0, tip: '0%' },
      { label: 'Few', value: [20, 40], tip: '20-40%' },
      { label: 'Half', value: 50, tip: '50%' },
      { label: 'All', value: 100, tip: '100%' },
    ],
    full: MANA_COSTS_RANGE, step: 5, dflt: 50, fmt: n => `${n}% of abilities`, range: (a, b) => `${a}-${b}%`,
  },
  draftCards: {
    key: 'draftCards', title: 'Cards dealt', help: 'How many mechanics the deal hands out.',
    presets: [
      { label: 'Few', value: [3, 4], tip: '3-4' },
      { label: 'Standard', value: [5, 8], tip: '5-8' },
      { label: 'Many', value: [9, 10], tip: '9-10' },
    ],
    full: DRAFT_RANGE, step: 1, dflt: [5, 8], fmt: n => `${n} cards`, range: (a, b) => `${a}-${b}`,
  },
  mapSize: {
    key: 'mapSize', title: 'Map size', help: 'How many tiles the world has, for the number of realms. Larger maps mean more room to settle and longer marches.',
    presets: [
      { label: 'Small', value: 0.6, tip: '×0.6' },
      { label: 'Normal', value: 1, tip: '×1' },
      { label: 'Large', value: 1.6, tip: '×1.6' },
      { label: 'Huge', value: 2.5, tip: '×2.5' },
    ],
    full: MAP_SIZE_RANGE, step: 0.1, dflt: 1, fmt: n => `×${n}`, range: (a, b) => `×${a}-${b}`,
  },
  strategic: {
    key: 'strategic', title: 'Units per source', help: 'How many units each source of a resource supports: a deposit your cities work, or a building or work that yields it.',
    presets: [
      { label: 'Scarce', value: 1, tip: '1 a source' },
      { label: 'Standard', value: 2, tip: '2 a source' },
      { label: 'Ample', value: [3, 4], tip: '3-4 a source' },
      { label: 'Rich', value: [5, 6], tip: '5-6 a source' },
    ],
    full: STRATEGIC_RANGE, step: 1, dflt: 2, fmt: n => `${n} a source`, range: (a, b) => `${a}-${b} a source`,
  },
  freeUnits: {
    key: 'freeUnits', title: 'Free units', help: 'How many units each realm keeps free of gold upkeep (settlers are always free). Each unit past them costs gold.',
    presets: [
      { label: 'None', value: 0, tip: '0' },
      { label: 'Few', value: 1, tip: '1' },
      { label: 'Standard', value: 2, tip: '2' },
      { label: 'Many', value: [3, 4], tip: '3-4' },
      { label: 'Lots', value: [5, 6], tip: '5-6' },
    ],
    full: FREE_UNITS_RANGE, step: 1, dflt: 2, fmt: n => `${n} free`, range: (a, b) => `${a}-${b} free`,
  },
  stone: {
    key: 'stone', title: 'Stone amount', help: 'How much stone the map gets. Standard is about one land tile in 12; stones never lie next to each other, so the most a map holds is capped by the room on its land.',
    presets: [
      { label: 'Scarce', value: 0.5, tip: '×0.5' },
      { label: 'Standard', value: 1, tip: '×1' },
      { label: 'Plentiful', value: 1.6, tip: '×1.6' },
      { label: 'Abundant', value: 2.5, tip: '×2.5' },
    ],
    full: STONE_RANGE, step: 0.1, dflt: 1, fmt: n => `×${n}`, range: (a, b) => `×${a}-${b}`,
  },
  altarNature: resourceAmount('altarNature'),
  altarDeath: resourceAmount('altarDeath'),
  altarHoly: resourceAmount('altarHoly'),
  shrineNature: resourceAmount('shrineNature'),
  shrineDeath: resourceAmount('shrineDeath'),
  shrineHoly: resourceAmount('shrineHoly'),
  disasters: {
    key: 'disasters', title: 'Disaster intensity', help: 'How often disasters strike, and so how much they wreck (Civ 6\'s disaster intensity): a 3% chance a round for each step.',
    presets: [
      { label: 'Light', value: 1, tip: '1' },
      { label: 'Standard', value: 2, tip: '2' },
      { label: 'Heavy', value: [3, 4], tip: '3-4' },
    ],
    full: DISASTER_RANGE, step: 1, dflt: 2, fmt: n => `intensity ${n}`, range: (a, b) => `intensity ${a}-${b}`,
  },
  cityStates: {
    key: 'cityStates', title: 'How many city-states', help: 'How many city-states to place (fewer if the land runs out: each stands 5 tiles or more from every other city).',
    presets: [
      { label: 'Few', value: [1, 2], tip: '1-2' },
      { label: 'Standard', value: 4, tip: '4' },
      { label: 'Many', value: [6, 8], tip: '6-8' },
      { label: 'Crowded', value: [10, 12], tip: '10-12' },
    ],
    full: CITY_STATES_RANGE, step: 1, dflt: 4, fmt: n => `${n}`, range: (a, b) => `${a}-${b}`,
  },
  wideCost: {
    key: 'wideCost', title: 'How much slower', help: 'How much more thought (or research) each discovery costs for every city past your first. At 5%, a realm of 9 cities pays 140%.',
    presets: [
      { label: 'Light', value: [2, 3], tip: '+2-3% a city' },
      { label: 'Standard', value: 5, tip: '+5% a city' },
      { label: 'Heavy', value: [8, 10], tip: '+8-10% a city' },
      { label: 'Crushing', value: [15, 20], tip: '+15-20% a city' },
    ],
    full: WIDE_COST_RANGE, step: 1, dflt: 5, fmt: n => `+${n}% a city`, range: (a, b) => `+${a}-${b}%`,
  },
  basicUnits: {
    key: 'basicUnits', title: 'How many kinds', help: 'How many kinds of unit anyone can build from turn 1 without a discovery. They are the earliest fighters of this tree, the same for every realm, rolled from the seed.',
    presets: [
      { label: 'One', value: 1, tip: '1 kind' },
      { label: 'Two', value: 2, tip: '2 kinds' },
      { label: 'Several', value: [3, 4], tip: '3-4 kinds' },
    ],
    full: BASIC_UNITS_RANGE, step: 1, dflt: 1, fmt: n => `${n} ${n === 1 ? 'kind' : 'kinds'}`, range: (a, b) => `${a}-${b} kinds`,
  },
  cityCap: {
    key: 'cityCap', title: 'How many cities', help: 'How many cities a realm may hold before it can build no more settlers. Settlers already out can still found cities, and cities taken in war count too.',
    presets: [
      { label: 'Tiny', value: [1, 2], tip: '1-2 cities' },
      { label: 'Tight', value: [3, 4], tip: '3-4 cities' },
      { label: 'Standard', value: [5, 7], tip: '5-7 cities' },
      { label: 'Loose', value: [9, 12], tip: '9-12 cities' },
    ],
    full: CITY_CAP_RANGE, step: 1, dflt: 5, fmt: n => `${n} ${n === 1 ? 'city' : 'cities'}`, range: (a, b) => `${a}-${b} cities`,
  },
  settlerGrowth: {
    key: 'settlerGrowth', title: 'Price growth', help: 'How much more a settler costs for each city you have past your first, as a share of its base price. At 30%, with 4 cities a settler costs 190% of its base price.',
    presets: [
      { label: 'Gentle', value: [10, 20], tip: '+10-20% a city' },
      { label: 'Standard', value: [25, 35], tip: '+25-35% a city' },
      { label: 'Steep', value: [50, 60], tip: '+50-60% a city' },
      { label: 'Brutal', value: [80, 100], tip: '+80-100% a city' },
    ],
    full: SETTLER_GROWTH_RANGE, step: 5, dflt: 30, fmt: n => `+${n}% a city`, range: (a, b) => `+${a}-${b}%`,
  },
  startUnits: {
    key: 'startUnits', title: 'How many', help: 'How many units each realm starts with beside its capital. Every realm gets the same kinds: the earliest fighters of this tree, rolled from the seed.',
    presets: [
      { label: 'One', value: 1, tip: '1 unit' },
      { label: 'A pair', value: 2, tip: '2 units' },
      { label: 'A band', value: [3, 4], tip: '3-4 units' },
      { label: 'A host', value: 5, tip: '5 units' },
    ],
    full: START_UNITS_RANGE, step: 1, dflt: 2, fmt: n => `${n} ${n === 1 ? 'unit' : 'units'}`, range: (a, b) => `${a}-${b} units`,
  },
  seasons: {
    key: 'seasons', title: 'Season length', help: 'How many turns each season lasts.',
    presets: [
      { label: 'Fleeting', value: [2, 3], tip: '2-3 turns' },
      { label: 'Standard', value: [4, 6], tip: '4-6 turns' },
      { label: 'Long', value: [8, 10], tip: '8-10 turns' },
      { label: 'Endless', value: [12, 15], tip: '12-15 turns' },
    ],
    full: SEASON_RANGE, step: 1, dflt: 5, fmt: n => `${n} turns`, range: (a, b) => `${a}-${b} turns`,
  },
  monsterDensity: {
    key: 'monsterDensity', title: 'How many', help: 'Lairs per 100 tiles of their ground (land, sea, or the shore). Each lair starts with a beast, and a quiet lair breeds a new one now and then.',
    presets: [
      { label: 'Few', value: [0.5, 1.5], tip: '0.5-1.5' },
      { label: 'Some', value: [1.5, 2.5], tip: '1.5-2.5' },
      { label: 'Many', value: [3, 4], tip: '3-4' },
      { label: 'Swarming', value: [5, 6], tip: '5-6' },
    ],
    full: MONSTER_DENSITY_RANGE, step: 0.1, dflt: 2, fmt: n => `${n} per 100 tiles`, range: (a, b) => `${a}-${b}`,
  },
  monsterStrength: {
    key: 'monsterStrength', title: 'How strong', help: 'The tier of the beasts (1-5), like the tiers of your own units. Each match rolls beasts of that tier or one below.',
    presets: [
      { label: 'Feeble', value: 1, tip: 'tier 1' },
      { label: 'Fair', value: 2, tip: 'tier 2' },
      { label: 'Fierce', value: [3, 4], tip: 'tier 3-4' },
      { label: 'Legendary', value: 5, tip: 'tier 5' },
    ],
    full: MONSTER_STRENGTH_RANGE, step: 1, dflt: 2, fmt: n => `tier ${n}`, range: (a, b) => `tier ${a}-${b}`,
  },
  sciencePct: {
    key: 'sciencePct', title: 'Science: how much of the tree', help: 'The share of the knowledge tree (not the Culture or Magic trees) a realm must know to win by Science.',
    presets: [
      { label: 'Half', value: [50, 60], tip: '50-60%' },
      { label: 'Most', value: [75, 80], tip: '75-80%' },
      { label: 'Nearly all', value: 90, tip: '90%' },
      { label: 'All', value: 100, tip: '100%' },
    ],
    full: SCIENCE_PCT_RANGE, step: 1, dflt: 90, fmt: n => `${n}%`, range: (a, b) => `${a}-${b}%`,
  },
  diploTurns: {
    key: 'diploTurns', title: 'Diplomacy: rounds of peace', help: 'How many rounds in a row a realm must be at peace with every other realm to win by Diplomacy.',
    presets: [
      { label: 'Short', value: [15, 20], tip: '15-20 rounds' },
      { label: 'Standard', value: 40, tip: '40 rounds' },
      { label: 'Long', value: [60, 70], tip: '60-70 rounds' },
      { label: 'An age', value: 100, tip: '100 rounds' },
    ],
    full: DIPLO_TURNS_RANGE, step: 1, dflt: 40, fmt: n => `${n} rounds`, range: (a, b) => `${a}-${b} rounds`,
  },
  cultureBranches: {
    key: 'cultureBranches', title: 'Culture: branches to complete', help: 'How many policy branches a realm must complete (every policy in them adopted) to win by Culture. Never more than the match has.',
    presets: [
      { label: 'Two', value: 2, tip: '2 branches' },
      { label: 'Three', value: 3, tip: '3 branches' },
      { label: 'Five', value: 5, tip: '5 branches' },
      { label: 'All', value: 7, tip: '7 (or every one)' },
    ],
    full: CULTURE_BRANCHES_RANGE, step: 1, dflt: 5, fmt: n => `${n} ${n === 1 ? 'branch' : 'branches'}`, range: (a, b) => `${a}-${b} branches`,
  },
  dominionPct: {
    key: 'dominionPct', title: 'Dominion share', help: 'How much of all land you must hold (in your borders) to win by Dominion.',
    presets: [
      { label: 'Third', value: [30, 40], tip: '30-40%' },
      { label: 'Half', value: [45, 55], tip: '45-55%' },
      { label: 'Most', value: [60, 70], tip: '60-70%' },
      { label: 'Nearly all', value: [75, 80], tip: '75-80%' },
    ],
    full: DOMINION_RANGE, step: 1, dflt: 50, fmt: n => `${n}%`, range: (a, b) => `${a}-${b}%`,
  },
  holdTurns: {
    key: 'holdTurns', title: 'Rounds to hold', help: 'How many rounds in a row you must keep Dominion, the Centre, or a Food surplus.',
    presets: [
      { label: 'Brief', value: [3, 5], tip: '3-5' },
      { label: 'Standard', value: [8, 12], tip: '8-12' },
      { label: 'Long', value: [15, 20], tip: '15-20' },
      { label: 'Siege', value: [25, 30], tip: '25-30' },
    ],
    full: HOLD_RANGE, step: 1, dflt: 10, fmt: n => `${n} rounds`, range: (a, b) => `${a}-${b} rounds`,
  },
  scoreTurns: {
    key: 'scoreTurns', title: 'Time limit', help: 'With Score on, the match ends after this many turns and the highest score wins.',
    presets: [
      { label: 'Sprint', value: [40, 70], tip: '40-70' },
      { label: 'Standard', value: [120, 180], tip: '120-180' },
      { label: 'Long', value: [200, 250], tip: '200-250' },
      { label: 'Epic', value: [270, 300], tip: '270-300' },
    ],
    full: SCORE_TURNS_RANGE, step: 1, dflt: 150, fmt: n => `${n} turns`, range: (a, b) => `${a}-${b} turns`,
  },
  foodSurplus: {
    key: 'foodSurplus', title: 'Food surplus', help: 'How much Food to spare (beyond your upkeep) you must keep to win by Surplus.',
    presets: [
      { label: 'Modest', value: [5, 10], tip: '5-10' },
      { label: 'Ample', value: [15, 20], tip: '15-20' },
      { label: 'Rich', value: [25, 30], tip: '25-30' },
      { label: 'Feast', value: [35, 40], tip: '35-40' },
    ],
    full: SURPLUS_RANGE, step: 1, dflt: 20, fmt: n => `${n} Food`, range: (a, b) => `${a}-${b} Food`,
  },
  stockpile: {
    key: 'stockpile', title: 'Stockpile', help: 'How many resources (all kinds together, not Food) you must hold at once to win by Stockpile.',
    presets: [
      { label: 'Small', value: [100, 250], tip: '100-250' },
      { label: 'Standard', value: [400, 600], tip: '400-600' },
      { label: 'Large', value: [800, 1200], tip: '800-1200' },
      { label: 'Hoard', value: [1500, 2000], tip: '1500-2000' },
    ],
    full: STOCK_RANGE, step: 10, dflt: 500, fmt: n => `${n}`, range: (a, b) => `${a}-${b}`,
  },
  tick: {
    key: 'tick', title: 'Turn every', help: 'How long each real-time turn lasts. When the time is up, the turn resolves with whatever orders you have given; idle cities and an empty pondering topic get picked for you.',
    presets: [
      { label: '5 s', value: 5, tip: 'frantic' },
      { label: '10 s', value: 10, tip: 'brisk' },
      { label: '20 s', value: 20, tip: 'steady' },
      { label: '30 s', value: 30, tip: 'calm' },
    ],
    full: TICK_RANGE, step: 1, dflt: 10, fmt: n => `${n} seconds`, range: (a, b) => `${a}-${b} s`,
  },
  depth: {
    key: 'depth', title: 'Depth', help: 'How many tiers of units, buildings and discoveries there are to climb. Higher tiers take longer to ponder and hold stronger things.',
    presets: [
      { label: 'Shallow', value: [2, 3], tip: '2-3 tiers' },
      { label: 'Standard', value: [3, 5], tip: '3-5 tiers' },
      { label: 'Deep', value: [5, 7], tip: '5-7 tiers' },
    ],
    full: DEPTH_RANGE, step: 1, dflt: [3, 5], fmt: n => `${n} tiers`, range: (a, b) => `${a}-${b} tiers`,
  },
  breadth: {
    key: 'breadth', title: 'Breadth', help: 'How many units, buildings and discoveries each tier holds, compared with the standard game.',
    presets: [
      { label: 'Narrow', value: [0.5, 0.8], tip: '×0.5-0.8' },
      { label: 'Standard', value: [0.8, 1.2], tip: '×0.8-1.2' },
      { label: 'Wide', value: [1.2, 1.7], tip: '×1.2-1.7' },
      { label: 'Vast', value: [1.7, 2.5], tip: '×1.7-2.5' },
    ],
    full: BREADTH_RANGE, step: 0.1, dflt: [0.8, 1.2], fmt: n => `×${n}`, range: (a, b) => `×${a}-${b}`,
  },
  food: {
    key: 'food', title: 'Abundance', help: 'How many Food deposits the map holds and how long each lasts. Every capital still starts with three.',
    presets: [
      { label: 'Scarce', value: 0.5, tip: '×0.5' },
      { label: 'Standard', value: 1, tip: '×1' },
      { label: 'Plentiful', value: 1.5, tip: '×1.5' },
      { label: 'Lavish', value: 2, tip: '×2' },
    ],
    full: FOOD_RANGE, step: 0.1, dflt: 1, fmt: n => `×${n}`, range: (a, b) => `×${a}-${b}`,
  },
  foodPerCity: {
    key: 'foodPerCity', title: 'Food per city', help: 'How much Food every city adds to its realm\'s limit by itself, before deposits, granaries and other bonuses.',
    presets: [
      { label: 'Lean', value: 1, tip: '1' },
      { label: 'Standard', value: 2, tip: '2' },
      { label: 'Rich', value: 3, tip: '3' },
      { label: 'Bountiful', value: [4, 5], tip: '4-5' },
    ],
    full: RULE_RANGES.foodPerCity, step: 1, dflt: DEFAULT_RULES.foodPerCity, fmt: n => `${n} a city`, range: (a, b) => `${a}-${b} a city`,
  },
  foodPerDeposit: {
    key: 'foodPerDeposit', title: 'Food per deposit', help: 'How much Food each Food deposit inside a city\'s land adds while it lasts.',
    presets: [
      { label: 'Lean', value: 1, tip: '1' },
      { label: 'Standard', value: 2, tip: '2' },
      { label: 'Rich', value: 3, tip: '3' },
      { label: 'Bountiful', value: [4, 5], tip: '4-5' },
    ],
    full: RULE_RANGES.foodPerDeposit, step: 1, dflt: DEFAULT_RULES.foodPerDeposit, fmt: n => `${n} a deposit`, range: (a, b) => `${a}-${b} a deposit`,
  },
  buildingSlots: {
    key: 'buildingSlots', title: 'Building slots', help: 'How many buildings each city can hold (wonders take no slot). Some discoveries add more, such as City planning in Holy, Death and Nature. Civ 5 and Civ 6 buildings have no limit.',
    presets: [
      { label: 'Few', value: 3, tip: '3' },
      { label: 'Standard', value: 4, tip: '4' },
      { label: 'Many', value: 6, tip: '6' },
      { label: 'Plenty', value: [8, 10], tip: '8-10' },
    ],
    full: RULE_RANGES.buildingSlots, step: 1, dflt: DEFAULT_RULES.buildingSlots, fmt: n => `${n} buildings a city`, range: (a, b) => `${a}-${b} buildings`,
  },
};
export type SettingKey = keyof typeof SETTINGS;
/** Optional mechanics: each one On / Off / Random on the menu. Add new mechanics here (and in Mechanics in core/types). */
export const TOGGLES: Record<keyof Mechanics, { title: string; help: string; off: string; on?: string; labels?: [string, string] }> = {
  food: { title: 'Food', help: 'One universal resource that limits how many cities and units you can keep. Deposits run out; a hungry realm starves.', off: 'Off: the old game, with a supply limit of 4 units per city plus 2.' },
  peace: { title: 'Peace treaties', help: 'Offer a rival peace for 3-20 turns. While it holds, neither side can attack the other.', off: 'Off: no peace offers (truces from abilities still happen).' },
  trade: { title: 'Resource trade', help: 'Offer resources for resources (or for peace, or for discoveries).', off: 'Off: no resource trading.' },
  lore: { title: 'Knowledge trade', help: 'Offer discoveries you know for ones a rival knows: units, buildings, resources and insights.', off: 'Off: no trading of discoveries.' },
  sequential: { title: 'Turn order', help: 'Everyone plans at once and orders resolve together, or players take turns one after another and see each move before theirs.', off: 'Everyone plans at once; orders resolve together.', on: 'One after another: each player moves in turn; production and pondering happen at the end of each round.', labels: ['One after another', 'Simultaneous'] },
  realtime: { title: 'Real time', help: 'Turns resolve on a timer.', off: 'Off.' },
  instantMoves: { title: 'Moves at once', help: 'As in Civilization: a move order is carried out as soon as you give it, and you see the unit go (and any battle on the way) without ending your turn. Each unit moves once a turn. Shots (Ranged attacks), tiles bought with gold and a settler with moves left founding its city happen at once too; everything else still happens when the turn ends.', off: 'Off: moves are planned and carried out when you end your turn.' },
  onePower: { title: 'One Power die', help: 'Every unit has a single die, its Power, which it rolls both to attack and to defend, like the one combat strength of a unit in Civilization V. The Power die blends the unit\'s two dice face by face (each face the mean of the matching attack and defense faces), so a unit keeps about the average of the two. Abilities and upgrades that named either die change the Power die. With Strength battles, a unit\'s strength is the mean of its Power die, attacking or defending. Cities keep their wall die.', off: 'Off: every unit has an Attack die and a Defense die.' },
  terrainDefense: { title: 'Terrain defence', help: 'As in Civilization V: a unit defending on hills, forest or jungle is 25% stronger (its strength with Strength battles, its roll with dice). Not in a city, whose walls are its own.', off: 'Off: the ground makes no difference in a fight.' },
  flanking: { title: 'Flanking', help: 'As in Civilization V: a unit attacking face to face is 10% stronger for every other unit of its realm next to its target (settlers, workers and support units do not count). Shots get no flanking.', off: 'Off: only the two units in the fight count.' },
  fortifying: { title: 'Fortifying', help: 'As in Civilization V: a land unit that holds still for a whole round, and attacks no one, digs in: it defends 25% stronger, and 50% after two rounds. Moving or attacking loses it. Settlers, workers, ships and the mounted units of the Civ 5 roster never dig in.', off: 'Off: a unit that holds still is no stronger for it.' },
  promotions: { title: 'Experience and promotions', help: 'As in Civilization V: units gain experience in battle (5 for attacking face to face, 4 for defending, 2 for a shot either way; at most 30 from monsters). At 10, 30, 60, 100... points the unit earns a promotion of your choosing, picked on its panel: Shock (+15% in open ground) or Drill (+15% on rough ground), three ranks each; for units that shoot, Accuracy and Barrage instead; Cover (+33% against shots, two ranks); and with health, an Instant heal of 50 health. The AI picks its own.', off: 'Off: units do not gain experience.' },
  generals: { title: 'Great Generals', help: 'In the spirit of Civilization V: the experience your units earn in battle (5 for attacking face to face, 4 for defending, 2 for a shot; none from monsters) gathers toward a Great General, the first at 50 points, the next 100 more, then 150 more. A general rides with the unit that earned it (marked ✠): your units within 2 tiles of it, the general\'s own included, fight 15% stronger, attacking cities too. If that unit falls or is captured, the general is lost.', off: 'Off: no Great Generals.' },
  ranged: { title: 'Ranged attacks', help: 'An archer-like unit in every tier (and a warship or two) shoots at a foe up to 2 or 3 tiles away instead of moving, and cities with walls shoot up to 2 tiles. Our dice decide it: the shooter\'s Attack die (a city\'s wall die) against the target\'s Defense die, ties to the target. The target cannot strike back, so a miss costs nothing. A hit destroys a unit (with health battles: does the difference as damage) and cracks or wears down a city, but a shot never takes one.', off: 'Off: every fight is face to face.' },
  shootAfterMove: { title: 'Move, then shoot', help: 'With Ranged attacks and Moves at once: a ranged unit shoots like a melee unit attacks. It may move first and still shoot while it has moves left; once it has used all its moves it cannot shoot, and the shot ends its turn.', off: 'Off: a shot replaces the move, so a unit that has moved this turn cannot shoot.' },
  health: { title: 'Battles', help: 'Normal: the loser of a fight dies. Health: units (8) and cities (12) have health; a blow does the attack roll minus the defense roll.', off: 'Normal: the loser of a fight is destroyed.', on: 'Health: blows wear units and cities down; they mend a little each round.', labels: ['Health', 'Normal'] },
  winConquest: { title: 'Conquest', help: 'Take every rival capital.', off: 'Off: a lost capital moves to the next city; a realm is out only when it has no cities left.' },
  winDominion: { title: 'Dominion', help: 'Hold a share of all land for some rounds in a row.', off: 'Off.' },
  winScore: { title: 'Score', help: 'When the time limit is reached, the highest score wins. Score: cities ×10, discoveries ×3, buildings ×2, units, wealth, and acclaim.', off: 'Off: no time limit.' },
  winCentre: { title: 'Hold the centre', help: 'A tile near the middle of the map is marked. Hold it (a unit on it, or inside your borders) for some rounds in a row.', off: 'Off.' },
  winFood: { title: 'Food surplus', help: 'Keep enough Food to spare for some rounds in a row.', off: 'Off.' },
  strategic: { title: 'Strategic resources', help: 'Units no longer use up the resources they need. Instead a unit holds them while it lives, and each source of a resource (a deposit your cities work, or a building or work that yields it) supports only a few such units. Lose the source, and you cannot raise more until a unit falls. Buildings still spend resources as before.', off: 'Off: raising a unit spends the resources it needs from your stockpile.' },
  bundles: { title: 'Several unlocks a discovery', help: 'As in a history tree, a discovery unlocks two or three things at once: the discoveries of each tier are bundled, and one of each bundle stands for it in the tree. Pondering or research finds the bundle, and everything in it is learned together. A bundle can be found from anything any of its parts comes from.', off: 'Off: every discovery unlocks one thing.' },
  evenEras: { title: 'Even eras', help: 'Every tier (era) of the knowledge tree holds about as many discoveries. Generated trees grow thin toward the top; with this on, new ideas (realm-wide abilities, each following a discovery or two of the era before) fill the upper tiers up to the average.', off: 'Off: the tree narrows toward the top.' },
  winScience: { title: 'Science', help: 'Know a share of the knowledge tree: the first realm to learn that much of it wins.', off: 'Off.' },
  winCulture: { title: 'Culture', help: 'Complete a number of policy branches (every policy in each adopted): the first realm to do it wins.', off: 'Off.' },
  winDiplo: { title: 'Diplomacy', help: 'Be at peace with every other living realm at once, and keep it for the rounds set below (with several at once, the highest score wins).', off: 'Off.' },
  winReligion: { title: 'Religion', help: 'As in Civilization VI: found a religion, and have it followed by more than half the cities of every living realm, your own included. Needs Religion.', off: 'Off.' },
  winWonder: { title: 'Wonder', help: 'Raise the Great Library: a wonder that costs about nine times a common building, that only one city in the world can have, and that wins the match the turn it is finished. Every realm is told when someone starts it, so rivals have time to stop the builder. With the Starter tree, Philosophy unlocks it; otherwise a discovery of the top tier does.', off: 'Off.' },
  winStock: { title: 'Stockpile', help: 'Hold a stockpile of resources at once.', off: 'Off.' },
  monstersLand: { title: 'Land monsters', help: 'Beasts that roam the land near their lairs and attack units that come close. They never take cities.', off: 'Off: no beasts on land.' },
  monstersWater: { title: 'Sea monsters', help: 'Beasts of the open water that attack ships (and coastal units they can reach).', off: 'Off: no beasts at sea.' },
  monstersAmphibious: { title: 'Shore monsters', help: 'Amphibious beasts that lair on the coast and hunt on land and water alike.', off: 'Off: no amphibious beasts.' },
  openTree: { title: 'Visible tree', help: 'Every discovery in the match, and what leads to each, is shown on the tree from the start.', off: 'Off: the tree shows only what you have found; the rest is unknown.' },
  science: { title: 'Discovery', help: 'Pondering: pick a topic and find something linked to it. Science: pick any discovery on the tree as a goal, however far; research works toward it step by step.', off: 'Pondering: choose a topic; what it yields is hidden until found.', on: 'Science: choose any goal on the tree; research pays for each step on the way.', labels: ['Science', 'Pondering'] },
  seasons: { title: 'Seasons', help: 'Spring, summer, autumn and winter turn in a cycle. Seasons change nothing by themselves: only abilities that name a season ("in winter: ...") care, and new verbs can hasten the seasons or make a unit ignore them.', off: 'Off: no seasons.' },
  draft: { title: 'Draft mode', help: 'Before turn 1 the match deals you its rules as cards: 5 to 8 mechanics (or as many as you pick below) drawn from the options on this screen. Those are on; every other dealable option is off, whatever it is set to here. The turn order, battles and Conquest stay as you set them. Mixes that cannot work are never dealt (Science always comes with the open tree).', off: 'Off: the options below are exactly as you set them.' },
  twoWorlds: { title: 'Two worlds', help: 'A second world lies beside the first, with land of its own (little water; more forest, hills, mountains and desert) and its own monsters, a tier fiercer. The only ways between the two are portals: step onto one and the next step takes you through. Every realm starts in the first world. The Otherworld button switches the view.', off: 'Off: one world.' },
  actionPoints: { title: 'Action points', help: 'A shared pool of orders each turn for all your units: 3, plus 1 per city, plus what buildings and abilities add ("+1 action point each turn"). Every unit you move, or that founds a city, spends one; the rest hold. You cannot move everything every turn, so pick what matters.', off: 'Off: every unit can move every turn.' },
  support: { title: 'Support units', help: 'In each of the first three tiers the weakest fighter (when the tier has two or more) becomes a support unit, in the style of Civilization VI: a medic, a ram, a tower, an observer. It never attacks. Move it onto one of your fighters (or a fighter onto it) and it joins it: it moves with it, the fighter rolls higher (the aid verb), and the support unit\'s other abilities work through the fighter. A support unit left alone beside an enemy, or whose fighter falls, is captured. Adds the aid verb.', off: 'Off: every unit fights for itself.' },
  naturalWonders: { title: 'Natural wonders', help: 'Rare landmarks (✺) on the land, 2 or more a map. No unit may enter one. The first realm to bring a unit within 2 tiles, or to hold land next to it, finds it and gains its find at once. Every city whose land holds or borders one gets its gift each turn: production (the marvel verb) and one more ability. Their finds and gifts come from the effect grammar.', off: 'Off: no natural wonders.' },
  ruins: { title: 'Ruins', help: 'Old ruins (Ω) lie scattered on the land. The first unit to enter one searches it, once: usually it finds something (resources, lore for pondering, a relic that raises an attack face, old maps, survivors who join you), but about one time in three it springs a trap (a collapse, a curse, a beast, or the unit is lost). Some units, and some abilities, spring no traps and find more.', off: 'Off: no ruins.' },
  population: { title: 'Population', help: 'Cities grow in size from Food. Each citizen works one tile of the city\'s land (plains and water give Food, hills and forests production, deposits a little more) or a building as a specialist (+2 ponder power). Citizens eat 2 Food each; a surplus grows the city, a shortage shrinks it. Pick a focus for each city. Production comes from the worked tiles.', off: 'Off: a city has no size; its production comes from how much land it holds.' },
  production: { title: 'Production', help: 'Every city has a production amplifier: 100% to start. What it builds each turn is its production times the amplifier. Some buildings raise it for their city, and some abilities for every city you have ("+20% production").', off: 'Off: a city builds exactly its production each turn.' },
  wonders: { title: 'Wonders', help: 'Great buildings, each a discovery, that only one city in the world can raise. They take no building slot and give a lot; if a rival finishes one first, your work on it is lost.', off: 'Off: no wonders.' },
  cultureTree: { title: 'Culture tree', help: 'A second knowledge tree, worked with culture instead of ponder power (every city makes 1 culture a turn; some buildings and abilities more). It follows the Knowledge tree\'s rules: pondered, or researched with Science, hidden or visible, learned in order. Its discoveries are abilities for your realm, buildings, and (with social policies) new policies.', off: 'Off: one knowledge tree.' },
  magicTree: { title: 'Magic tree', help: 'A third knowledge tree, worked with magic (every city makes 1 magic a turn; some buildings and abilities more). It follows the Knowledge tree\'s rules. With the spellbook on, every spell is in it; its other discoveries are magical abilities and buildings.', off: 'Off: no Magic tree; spells (if on) are in the Knowledge tree.' },
  housing: { title: 'Housing', help: 'Each city houses so many citizens: 3, 2 more by the water, plus what its buildings, works on its land and abilities add. One citizen short of the cap, growth is halved; at the cap it stops. Adds the shelter verb.', off: 'Off: cities grow as far as their Food allows.' },
  happiness: { title: 'Empire-wide happiness', help: 'One mood for the whole realm. It starts at +4; every kind of resource flowing in adds 2 and every wonder 1; every city takes 2 away (with Population, every two citizens 1 more). Below zero your cities build slower (4% a point, up to half) and grow half as fast; at −10 or worse no settlers can be trained. A happy realm stores its surplus, and when enough has gathered (50, then 50 more each time) a golden age begins: 8 turns of building 25% faster.', off: 'Off: no realm-wide mood and no golden ages.' },
  tradeRoutes: { title: 'Trade routes', help: 'A city can build a caravan (24 production) for another city 3 to 10 tiles away that you have seen: one of yours, or one of a realm you are at peace with. The route runs for 30 turns and brings 1, one more for every three tiles and one more abroad, every turn. A route abroad brings you gold (without Gold, production in the sending city) and the city it reaches half as much production; a route at home brings the city it reaches production. A realm runs one route, and one more for every two cities; each city sends one. War, or a city changing hands, ends a route.', off: 'Off: no caravans and no trade routes.' },
  workers: { title: 'Workers', help: 'Works are raised by Workers, not built by cities. Anyone can train a Worker (10 production, no discovery needed). It stands on a tile of your cities\' land and raises a work you know there, putting in 4 production a turn; then it can move on and raise the next. Moving it off the tile stops the work. Needs Works.', off: 'Off: cities build works themselves.' },
  builderCharges: { title: 'Builder charges', help: 'As in Civilization VI: a Worker is a Builder with 3 charges. It raises a work (or clears the land) in a single round, using one charge, and is gone when its charges run out. Roads and railroads take their old time and use no charge.', off: 'Off: a Worker puts in 4 production a turn and lasts for ever.' },
  boosts: { title: 'Eurekas and Inspirations', help: 'As in Civilization VI: every discovery has a feat (have cities on the coast, raise works, meet a realm, build a wonder...). Do it and researching that discovery costs 40% less: a Eureka in the Knowledge tree, an Inspiration in the Culture tree. Civ 6 techs take their own Eureka, the nearest feat this game has. Needs Science.', off: 'Off: every discovery costs what it costs.' },
  civ6Civics: { title: 'Civ 6 civics', help: 'As in Civilization VI: the Culture tree becomes that game\'s 61 civics (with the Future era), each in its place, with its prerequisites and its culture cost, under names of our own. What the Culture tree held goes to the civics of its era, and the districts that come with a civic in Civ 6 come with it here. Needs the Culture tree and Civ 5 tech costs.', off: 'Off: the Culture tree is generated like the Knowledge tree.' },
  civ6Governments: { title: 'Civ 6 governments', help: 'As in Civilization VI: the governments become that game\'s 13, each with its policy slots (military, economic, diplomatic, wildcard) and brought by its civic, and the policy cards become its 101, each brought by its civic and fitting its own kind of slot (great-person cards fit wildcard slots only). Under names of our own; what each does comes from this game\'s abilities. Needs Governments and Civ 6 civics.', off: 'Off: the governments and cards are generated, and open after so many discoveries.' },
  loyalty: { title: 'Loyalty', help: 'As in Civilization VI: every city has loyalty (0 to 100). Each round it moves by the citizens within 9 tiles (each counts 10 less its distance, for you or for others: the side ahead pushes up to 20), +8 in the capital, and the city\'s mood with Amenities. Under 76 its production falls (75%, 50%, then nothing under 26); at 0 it declares for the realm pressing it hardest. Capitals never do. Needs Population.', off: 'Off: cities are always loyal.' },
  governors: { title: 'Governors', help: 'As in Civilization VI: seven governors in the roles of that game\'s (builder, provider, diplomat, castellan, educator, financier, cardinal). Your realm earns a title for every 3 discoveries of the Culture tree (every 4 discoveries without it); a title appoints a governor or promotes one, up to rank 4. Send one to a city: after 5 rounds it is established, and the city gains its bonus (more for each rank) and, with Loyalty, 8 loyalty a round.', off: 'Off: no governors.' },
  ages: { title: 'Golden and dark ages', help: 'As in Civilization VI: historic moments (new cities, wonders, districts, reaching a new era, first in the world, governor titles, a pantheon or religion) earn era score. When most realms reach a new era, each realm\'s score is judged: a dark age, a normal age, or a golden one (heroic after a dark age). Golden: +10% production (heroic +20%), and loyalty with Loyalty; dark: -10% and less loyalty.', off: 'Off: no ages of this kind.' },
  envoys: { title: 'Envoys', help: 'As in Civilization VI: city-states are won with envoys, not gold. You get an envoy at the start and another every 8 rounds, and send each, for good, to a city-state you have found. 1 envoy makes you its friend (its gift, 2 a turn), 3 and 6 add 2 more each; the realm with the most envoys there, at least 3, is its suzerain (2 more, and its fighters more often). Going to war with it recalls your envoys. Needs City-states.', off: 'Off: influence is bought with gold, routes and religion.' },
  grievances: { title: 'Grievances', help: 'As in Civilization VI: a realm whose city you take holds 20 grievances against you (40 for its capital), and a city-state\'s ally holds 20 when you take it. Grievances fade by 1 a round. Holding 20 or more against a realm is a casus belli: your units attack it 10% stronger, and AI realms make no peace with whoever wronged them. Needs some diplomacy.', off: 'Off: no grievances.' },
  alliances: { title: 'Alliances', help: 'As in Civilization VI: two realms at peace may sign an alliance (a deal) for 30 turns. It keeps the peace, the allies see what the other sees, and whoever attacks one is at war with both. Every 10 turns it holds its level rises (up to 3), each level +2 ponder power for both. Needs Peace.', off: 'Off: no alliances.' },
  emergencies: { title: 'Emergencies', help: 'As in Civilization VI: when a realm takes another realm\'s capital or a city-state\'s city, every other realm joins an emergency against it for 30 turns, attacking it 10% stronger. If the city is out of its hands in time, each gains 50 gold (10 research without Gold); if not, the target gains twice that.', off: 'Off: no emergencies.' },
  civilians: { title: 'Civilians stack', help: 'As in Civilization V and VI: a settler or worker may share a tile with one of your fighters (move one onto the other). The fighter guards it: a foe must beat the fighter first, and if the fighter falls, the civilian stands alone. The civilian still founds and works there, and when the fighter moves on it stays behind. A civilian standing alone is captured by an enemy fighter that moves onto it (a monster kills it). Civilians never attack. Tap the tile again to pick the civilian under a fighter.', off: 'Off: one unit to a tile; a settler or worker that is attacked fights for itself.' },
  corps: { title: 'Corps and armies', help: 'As in Civilization VI: two fighting units of the same type standing side by side join into a Corps (a Fleet at sea), and a Corps and one more into an Army (an Armada). A corps fights 17% stronger and an army 28% (Civ 6\'s +10 and +17 strength). Corps come with the civic Nationalism and armies with Mobilization; without Civ 6\'s civics, at 5/8 and 6/8 of the way down the Knowledge tree. The joined unit keeps the better health and experience.', off: 'Off: units never join.' },
  traderRoads: { title: 'Trader roads', help: 'As in Civilization VI, where traders lay the roads: when a trade route opens, a road is laid on every land tile of the shortest way over land between its two cities (none if the way crosses the sea). Moving from road to road, a city counting as one, costs half a step. Roads stay when the route ends.', off: 'Off: trade routes lay no roads.' },
  tileWonders: { title: 'Wonders on tiles', help: 'As in Civilization VI: each Civ 6 wonder stands on a tile of its city\'s land, and wants its own kind of tile (desert for the Great Tombs, the coast for the Harbor Titan, flat land beside a Sacred Grove for the Holy Dome, ...). Pick the wonder, then its tile. The tile must be free of cities, districts, other wonders and natural wonders; a work on it goes.', off: 'Off: a wonder stands in its city and needs no tile.' },
  theology: { title: 'Religious units', help: 'As in Civilization VI: a realm with a religion buys Missionaries (40 faith) and Apostles (60) in its cities that follow it. Next to a city, one spends a charge (3 each) to spread the religion there; an Apostle next to another religion\'s unit challenges it to theological combat (Civ 6\'s religious strengths and damage), and the loser\'s religion loses ground nearby. Religious units never fight soldiers, and a soldier at war that walks into one ends it. The automatic missions stop.', off: 'Off: religion spreads on its own, and every 50 faith sends a mission.' },
  disasters: { title: 'Natural disasters', help: 'As in Civilization VI: Gathering Storm. Each round there is a chance (3% for each step of intensity, set below) that a storm, a flood or an eruption strikes somewhere on land. It wrecks works around it, wounds units (with Health, never to death), and a city in it may lose a citizen. Floods leave +1 Food on the flat land they cover, eruptions +1 Food and +1 production around the mountain (each at most +2).', off: 'Off: the land is quiet.' },
  climate: { title: 'Climate change', help: 'As in Civilization VI: Gathering Storm. Cities emit once their realm reaches the Industrial depth of the Knowledge tree (5/8 of the way down; twice as much from 7/8). The world\'s emissions pass seven phases: each makes disasters likelier (+2% a round), and from the third each new phase drowns an eighth of the low coast (flat land by the water without a city, district or wonder).', off: 'Off: the climate holds.' },
  greatPeople: { title: 'Great people', help: 'Every turn your realm gathers points toward four kinds of great person: thought makes Scholars, production Architects, gold (or resources) Merchants, culture and wonders Artists. The first kind to reach the need (50, then 50 more for each one born) is born and waits until you use it, once: a Scholar adds eight turns of thought; an Architect puts ten turns of production into what a city builds; a Merchant brings gold; an Artist begins a golden age (or brings culture).', off: 'Off: no great people.' },
  religion: { title: 'Religion', help: 'Cities make faith (1 each, 2 more for every wonder). At 20 faith take a pantheon: +1 production, ponder power, culture or gold in each of your cities. At 80 more found a religion (only so many realms can: half the realms, plus one), your capital its holy city: you gain its gift for every city that follows it, anywhere, and every city that follows a religion builds 1 faster. Religions spread by themselves to cities within 6 tiles of their followers, and after founding every 50 faith sends a mission that wins over the nearest city.', off: 'Off: no faith and no religions.' },
  cityStates: { title: 'City-states', help: 'Small realms of one city each, placed after everything else, at peace with every realm for good; they never expand. Win their friendship with gold (2 gold a point of influence), trade routes to them (+2 a turn) and your religion in their city (+1 a turn); influence fades by 1 a turn. At 30 you are a friend; whoever has the most, at 60 or more, is the ally and gets twice as much. Cultured ones give culture, maritime production in your capital, mercantile gold, militaristic a fighter now and then. With the Diplomacy victory, you must also be the ally of half the city-states.', off: 'Off: no city-states.' },
  worldCongress: { title: 'World congress', help: 'The Diplomacy victory counts only once a realm knows a discovery of the last third of the knowledge tree (tier 6 of 8, say), as if the world first had to found a congress. Until then peace and allies count for nothing toward it.', off: 'Off: the Diplomacy victory counts from the first turn.' },
  civGrowth: { title: 'Steep growth', help: 'With Population: each new citizen takes more Food than the last, on a steep curve (15, 22, 30, 40, 51, ... at size n: 15 + 6(n−1) + (n−1)^1.8), and the Food left over when a city grows is kept toward the next citizen.', off: 'Off: each citizen takes 4 more Food than the last (10, 14, 18, ...), and growth starts again from nothing.' },
  borderGrowth: { title: 'Growing borders', help: 'Each city gathers culture of its own (1 a turn, plus all the culture its buildings make, such as 2 from a Monument, and +2 for every wonder). At 20 (then more for every tile claimed) it claims the best free tile next to its land, out to 3 tiles away.', off: 'Off: a city\'s land is its radius (and what gold buys).' },
  civTerrain: { title: 'Kinds of land', help: 'Every tile is a finer kind of land with its own yields for the citizen who works it: grassland 2 Food, plains 1 Food 1 production, tundra 1 Food, snow nothing, marsh 1 Food, forest 1 Food 1 production, jungle 1 Food, hills 2 production, desert nothing, flood plains 2 Food, oasis 3 Food 1 gold, coast and ocean 1 Food 1 gold. Cold land lies toward the top and bottom of the map, jungle near the middle, flood plains by water in the desert.', off: 'Off: each terrain yields the same everywhere.' },
  civCombat: { title: 'Strength battles', help: 'Units have 100 health and cities 200. In a fight, each side\'s strength is the mean of its die (plus what its abilities add this fight), less up to a third for its wounds. The stronger side deals 24-36 damage times a factor that grows with the ratio of the strengths ((R+3)/4)^4, averaged with 1), and the weaker side deals 24-36 divided by it. In melee both sides take damage; a shot is never answered. Units mend 10 a turn, 15 in your land, 20 in a city; cities mend 20.', off: 'Off: a blow does the attacker\'s roll minus the defender\'s, and only the loser is hurt.' },
  civUnits: { title: 'Civ 5 roster', help: 'The army is a fixed roster by era (Ancient to Information) in the shape of Civilization V\'s, under names of our own: each unit has that game\'s combat strength, ranged strength and range, moves and strategic resource (Horses, Iron, Coal, Oil, Aluminum, Uranium, or the nearest kind in the match), and costs its share of a Settler (a 40 against 106). Spears and pikes get +100% against mounted units, siege +200% against cities, mounted units -33% against cities, tank hunters and gunships +100% against armour. Two units need no discovery; the rest come with a discovery of their era. Barbarians and cities are scaled to match (×2.5).', off: 'Off: the army is generated with the tree.' },
  civTech: { title: 'Civ 5 tech costs', help: 'Research follows Civilization V: a discovery costs its era\'s share of that game\'s cost curve (an Information-era discovery costs 91 times an Ancient one; the first tier costs what it always did, and every tier between is spread over the eight eras), a discovery needs every discovery of an earlier tier it names (one that names none needs a discovery of the tier before), science comes from citizens (1 each, 3 more in the capital) instead of 2 a city, and there are no refinements: research goes only into discoveries.', off: 'Off: tier costs rise gently, each city gives 2 thought, and refinements can be researched.' },
  civBuildings: { title: 'Civ 5 buildings', help: 'The cities\' buildings (not wonders) become a fixed set of 36 by era in the shape of Civilization V\'s, each costing its share of a Settler: Monument +2 culture, Granary +2 Food, Library +1 science per 2 citizens, Walls +5 defence, Shrine +1 faith, Water Mill +1 Food +1 production; Market +2 gold +25% gold, Temple +2 faith, Arena +3 and Grand Arena +4 happiness, Aqueduct keeps 40% of the Food box on growth, Lighthouse +2 Food (coast); University +33% science, Workshop +2 production +10%, Castle +7 defence, Harbor +2 Food (coast); Bank, Observatory +50% science, Opera House +3 culture, Windmill, Seaport; Factory +25% production, Public School, Museum, Zoo, Stock Exchange, Hospital +5 Food, Arsenal +10; Hydro Plant, Broadcast Tower, Stadium, Military Base +12; Research Lab +4 science +50%, Nuclear Plant, Medical Lab (keeps 25%); Solar Plant. Each comes with a discovery of its era. Happiness from buildings is at most the city\'s citizens.', off: 'Off: the buildings are generated with the tree.' },
  civWorks: { title: 'Civ 5 improvements', help: 'The works become Civilization V\'s basic tile improvements, and each adds to the yield of the tile it stands on, for the citizen who works it (not to the whole city): Farm +1 Food (plains and desert land), Mine +1 production (hills), Trading Post +1 gold, Lumber Mill +1 production (forest), and a Fort where your units defend 2 higher.', off: 'Off: works are generated with the tree, and each gives its city its bonus whether or not its tile is worked.' },
  civDomination: { title: 'Civ 5 domination', help: 'As in Civilization V: a taken capital is just a city (the realm\'s capital moves to its oldest city), a realm ends only when it loses its last city, and the Conquest victory goes to the realm that holds its own first capital and the first capital of every rival that still stands.', off: 'Off: a realm whose capital falls is gone, and taking every rival capital wins.' },
  civWonders: { title: 'Civ 5 wonders', help: 'The world wonders become a fixed set of 17 by era, each playing the role of a Civilization V wonder under a name of our own, and costing its share of a Settler: Stone Circle +5 faith, Hall of Scrolls a free discovery and +3 science, Bronze Giant +4 gold (coast); Hanging Terraces +6 Food, Oracle of Mists 40 culture at once, Great Rampart +10 defence; Cloud Citadel +25% gold, Cathedral of Dawn +5 happiness; Chapel of Frescoes +6 culture, Porcelain Spire a free discovery; Iron Lattice and Grand Gallery +6 culture, Clock Tower +6 gold; Harbor Redeemer culture at once; Shell Opera culture at once, Star Mirror two free discoveries and +25% science; Sky Spire +4 Food and +5 happiness. Wonder happiness is not capped by the city\'s size.', off: 'Off: wonders are generated with the tree.' },
  civPace: { title: 'Civ 5 pace', help: 'Civilization V\'s own costs at standard speed: a Settler costs 106 production instead of 14, and every other unit, building and wonder costs that much more with it (the Civ 5 roster, buildings and wonders take their Civ 5 costs exactly: a warrior 40, a Library 75, a Factory 300), a caravan 75, and research and pondering about 3 times as much (a first-era discovery about 45 research). Food, yields and growth are as they are. A long game, as long as a Civ 5 game.', off: 'Off: the short game\'s costs.' },
  civTree: { title: 'Civ 5 tech tree', help: 'With Civ 5 tech costs: the knowledge tree becomes the 74 techs of Civilization V (the original game\'s tree), each in its own place on the tree, with its prerequisites, its cost (Civ 5\'s, in proportion) and what it unlocks there: the Civ 5 units, buildings, wonders, improvements and strategic resources in play, under names of our own. Every realm starts knowing the first tech.', off: 'Off: the tree of discoveries this match generates.' },
  civTechYields: { title: 'Civ 5 tech yields', help: 'With the Civ 5 tech tree and Civ 5 improvements: techs raise improvements\' yields as in Civ 5. Civil Service: +1 Food on farms by water (Civ 5: fresh water). Fertilizer: +1 Food on the other farms. Economics: +1 Gold on trading posts. Steam Power: +1 production on lumber mills.', off: 'Off: improvements keep their first yields.' },
  civEmbark: { title: 'Embarking', help: 'With the Civ 5 tech tree, as in Civ 5: once your realm knows Optics, your land units can embark and move on the water on their own. Stepping between land and water ends the move. An embarked unit cannot attack (nor can anyone attack across the shore), and it defends at a third of its strength.', off: 'Off: land units cross water only aboard ships that carry them.' },
  civRoads: { title: 'Roads and railroads', help: 'With the Civ 5 tech tree and Workers, as in Civ 5: a Worker builds a road (with The Wheel) on any land but another realm\'s, and a railroad over it (with Railroad). A step from road to road costs half a move (a third with Machinery), from railroad to railroad a tenth; a city counts as a road. A city joined to your capital by road earns 1.1 Gold for each of its citizens.', off: 'Off: no roads; every step costs a whole move.' },
  civWorkerActions: { title: 'Civ 5 worker actions', help: 'With the Civ 5 tech tree and Workers, as in Civ 5: Workers also raise improvements on resources, each with its tech: Pasture (Animal Husbandry, +1 production), Plantation (Calendar, +1 gold), Camp (Trapping, +1 gold), Quarry (Masonry, +1 production), Oil Well (Biology, +1 production). They clear land too: cut down a forest (Mining; its wood gives the city 20 production on Civ 5\'s scale), clear a jungle (Bronze Working) or drain a marsh (Masonry).', off: 'Off: Workers raise only the basic improvements.' },
  civUpkeep: { title: 'Civ 5 upkeep', help: 'As in Civilization V, the first units cost nothing: a few units are free (set below; settlers are always free). Past them each unit costs 1 gold, plus 1 for every 4 of them, and the whole bill grows by 1% a turn (×2 by turn 100). So the starting warrior costs nothing while you look for a place to settle, and a big army grows dear.', off: 'Off: every unit costs 1 gold a turn (2 from tier 3), from the first.' },
  civDeficit: { title: 'Civ 5 deficit', help: 'As in Civilization V, running out of gold is not the end of your army: the treasury stops at 0 and the gold you are short comes out of your research (with Science; otherwise out of stored culture). Only after 5 rounds in a row in debt is a unit disbanded, one a round (the costliest first), with a warning the round before.', off: 'Off: when the treasury runs dry, units are disbanded at once until the upkeep is paid.' },
  civPacts: { title: 'Civ 5 agreements', help: 'With the Civ 5 tech tree and diplomacy, as in Civ 5: realms at peace sign agreements for 30 turns. Open Borders (both know Writing): without them, units may not enter the other realm\'s land in peace. Research Agreement (Philosophy): each pays 50 gold an era, and when it ends each gains research worth a discovery. Defensive Pact (Chivalry): whoever attacks one is at war with both. An agreement keeps the peace between the two while it holds.', off: 'Off: no agreements; borders are open to all.' },
  civFood: { title: 'Civ 5 food', help: 'With Population, as in Civ 5: no realm-wide Food limit. Each city feeds only itself (every citizen eats 2 Food), grows on its own surplus and shrinks when hungry, and units eat nothing. A city training a Settler puts its Food surplus into it and stops growing, and needs 2 citizens to start one. Units past your supply (5, +1 a city, +1 for every 2 citizens) slow every city\'s production by 10% each, up to 70%. An unhappy realm\'s cities grow at a quarter of the pace, a very unhappy one\'s not at all.', off: 'Off: the Food limit of this game (units and cities eat from the realm\'s Food; too little starves them).' },
  amenities: { title: 'Amenities', help: 'Cities need amenities as they grow (one for every two citizens; without Population, one plus one for every two buildings). Each city has one (the capital two), one more for every three kinds of resource your realm gathers, and what buildings, wonders and abilities add. A surplus speeds production (+10%, +20% at three or more); a shortfall slows it (−15%, −35% at three or more short) and halves or stops growth. Adds the delight verb.', off: 'Off: no amenities and no moods.' },
  gold: { title: 'Gold and buying', help: 'Cities make gold each turn (3 each, the capital 2 more; markets and some abilities add). Units cost 1 gold a turn (2 from tier 3; settlers nothing) and buildings past the first tier cost 1. If the treasury runs dry, units are disbanded. Spend gold to buy what a city is building (done this turn; wonders cannot be bought) or a tile next to its land. Adds the coin and plunder verbs.', off: 'Off: no gold, no upkeep and no buying.' },
  settlerStart: { title: 'Start with a settler', help: 'No realm begins with a city: each starts with a settler (and any starting units beside it) and founds its capital itself, where it stands or after looking for a better place. Its first city is its capital. Until then nothing starves and the realm cannot be ended, unless it loses its settler.', off: 'Off: every realm begins with its capital already founded.' },
  wideCost: { title: 'Wide realms learn slower', help: 'Every city past your first makes each discovery cost more thought when pondering (or more research with Science), by the share set below. Many small cities no longer out-think a few great ones.', off: 'Off: a discovery costs the same however many cities you have.' },
  basicUnits: { title: 'Basic units', help: 'Like the settler, a few kinds of unit can be built from turn 1 without any discovery: the earliest fighters of this tree (fewer if the first tier has fewer), the same for every realm. Their discovery is still in the tree and still leads on, and you can still ponder it. If there are fewer of them in the tree than asked for, you get all of them.', off: 'Off: only the settler can be built without a discovery.' },
  cityCap: { title: 'City cap', help: 'Once a realm holds this many cities it can no longer build settlers (a settler in production is dropped). Settlers already out can still found cities, and cities taken in war count too.', off: 'Off: no limit on cities.' },
  settlerCost: { title: 'Growing settler price', help: 'Each city you hold past your first makes a settler cost more production, by the share set below. Expanding gets slower the wider you are.', off: 'Off: a settler always costs the same.' },
  startUnits: { title: 'Starting units', help: 'Every realm begins with a few units beside its capital, not only the capital itself. Every realm gets the same kinds: the earliest fighters of this tree (no settlers, ships or support units), rolled from the seed. They can be used from turn 1 even before their discovery is known.', off: 'Off: every realm starts with its capital alone.' },
  siegeEngines: { title: 'Siege engines', help: 'Some units can only attack cities: they assault walls and the units inside a city, but never attack units in the field (they stop short, and fall back if they meet one). In return they roll much higher against cities. In each tier with two land fighters or more, the hardest-hitting one becomes a siege engine, and the grammar can give the ability to other units too. They defend as usual. Adds the breach verb.', off: 'Off: every fighter can attack anything.' },
  characters: { title: 'Characters and family tree', help: 'In the style of Old World. Every realm has a ruler, a person with four stats (Wisdom: ponder power; Valor: 7 or more lifts your units\' rolls by 1, 2 or less drags them down; Charisma: production in your capital; Stewardship: your Food limit) and a few traits, each an effect from the grammar that holds while they reign. One turn is a year: rulers marry, have children, age and die, and the throne passes down the line to an heir who takes after their parents, better or worse. A Dynasty panel shows the family tree. Adds the tutor verb (your heir gains in a stat).', off: 'Off: no rulers, no family, no traits.' },
  schoolDynasty: { title: 'Dynasties of Holy, Death and Nature', help: 'With Holy, Death and Nature and Magic. Every realm is ruled by a king or a queen with seven numbers from 0 to 10: Faith, Dread and Wildness give Holy, Death and Nature knowledge; Grace, Malice and Bloom give Holy, Death and Nature mana; Industry gives production in the capital. Each also has two traits from birth (Martyr, Anointed, Protector, Gravecaller, Soul Taker, Deathless, Druid, Greenblood, Beastfriend), or a flaw as the second (Frail, Heretic, Coward). One turn is a year. When a ruler or heir turns 18 or is widowed, you pick a husband or wife from three suitors, one from a Holy, a Death and a Nature house. Children take after both parents, and the eldest inherits. All school spells are paid in mana.', off: 'Off: no ruling families; knowledge, mana and production come from cities, units and the map alone.' },
  civics: { title: 'Civics as choices', help: 'In the style of Humankind. As your realm makes discoveries or founds cities, it faces civic decisions between two lasting options. Each pick keeps its effect for good and moves the realm along four ideal axes (Order or Liberty, Tradition or Progress, Homeland or Openness, Community or Ambition); leaning far enough toward a side brings that side\'s ideals, which go if you drift back. Every option and ideal comes from the effect grammar. Adds the sway verb.', off: 'Off: no civic decisions and no ideals.' },
  governments: { title: 'Governments', help: 'Take a government (in the style of Civilization VI): it gives one bonus and slots for military, economic, diplomatic and wildcard policy cards. Fill the slots with cards and swap them any turn; the government can change every 5 turns. Better governments and cards open with more discoveries, and a building adds a wildcard slot. Governments and cards come from the effect grammar. Works with or without Social policies.', off: 'Off: no governments and no policy cards.' },
  policies: { title: 'Social policies', help: 'Cities make culture each turn; spend it on policies in themed branches (in the style of Civilization V). Embrace a branch, adopt its policies one by one, and finish it for its crown. Later branches open with more discoveries; some shut each other out. Every policy comes from the effect grammar.', off: 'Off: no culture and no policies.' },
  spells: { title: 'Magic (spellbook)', help: 'Spells (Global Effects): spells are discoveries in the knowledge tree, refined like any tech. Cast one by spending resources, on a tile you can see or on your whole realm: bolts, curses, blessings, summons, fog, blight, bounty. With Holy, Death and Nature: 9 hand-made spells instead, on the three trees, cast for mana from that school\'s Shrines on the map (with its Shrine off: for the power its tree has gathered).', off: 'Off: no spells.' },
  strictOrder: { title: 'Learn in order', help: 'Nothing can be learned before everything it names: a unit whose ability yields a resource needs that resource first, a spell needs the resources it costs, a discovery that acts on a unit needs that unit. Applies to pondering, research, trades and theft alike.', off: 'Off: a discovery can come before what it names (it simply waits to work).', on: 'On: each discovery waits until everything it names is known.' },
  razeCities: { title: 'Taken cities', help: 'What happens to a city when it falls: it changes hands, or it is destroyed. A fallen capital still ends its realm under Conquest; destroyed, its other cities are destroyed with it.', off: 'Conquer: a taken city joins the attacker.', on: 'Destroy: a taken city is razed to the ground, and its land is free again.', labels: ['Destroy', 'Conquer'] },
  works: { title: 'Buildings outside cities', help: 'Cities raise works on tiles of their land: mines and farms that yield, workshops that add production, forts that help defenders, watchtowers, shrines. Each is a discovery. A foe at war standing on one razes it.', off: 'Off: everything is built inside the city.' },
  neighbourhood: { title: 'Neighbourhoods', help: 'Every building (and work) gains from what lies next to it: a kind of land, other works, or a city. A city building looks at the tiles around its city; a work at the tiles around itself. Where you found and build starts to matter.', off: 'Off: no bonuses from neighbouring tiles.' },
  fog: { title: 'Fog of war', help: 'You see only what your units and cities see. Abilities can reveal, hide, blind, scry and veil.', off: 'Off: the whole map, every city and every unit is in plain sight from the first turn.' },
  unitVision: { title: 'Unit vision', help: 'With fog of war: a kind of unit with a Vision of its own (set on the unit, or in the custom content editor) sees that many tiles around it. Units without one see the standard 2 tiles.', off: 'Off: every unit sees the standard 2 tiles around it, whatever its Vision.' },
  schoolTrees: { title: 'Holy, Death and Nature', help: 'The knowledge tree goes, and three hand-made trees take its place, each researched with its own power: Holy (Crusader, Farm; Knighthood, City planning, Temple; Horseback Riding, Church, Priest; War Training, Angel), Death (Skeleton, Skeleton Archer, Necromancy; Bone Factory, Plague Doctor, Cerberos; Reaper) and Nature (Nature Provides, Living Wall, Faeries; Weeds Everywhere, Moonwell; Ent, Elf). Cities make none of the three: the Schools of Holy, Death and Nature, which any city can build from the start (each +2 of its own power), make it, with the Temple, Church, Moonwell, Priests and Necromancy. Cities defend with a 3-4-5-6 die.', off: 'Off: the knowledge tree this match has.' },
  stone: { title: 'Stone', help: 'Stone (a grey cairn on the tile) lies on about one land tile in 12 (set by Stone amount), never next to another and never on a tile with a resource or Food deposit. Each stone in a city\'s territory gives that city +1 production a turn.', off: 'Off: no stone on the map.', on: 'On: stone on the map; each one in a city\'s territory gives it +1 production.' },
  altarNature: resourceToggle('altarNature'),
  altarDeath: resourceToggle('altarDeath'),
  altarHoly: resourceToggle('altarHoly'),
  shrineNature: resourceToggle('shrineNature'),
  shrineDeath: resourceToggle('shrineDeath'),
  shrineHoly: resourceToggle('shrineHoly'),
  highGround: { title: 'Hill and Mountain defence', help: 'In dice battles: a unit defending on a hill sets aside the weakest face of its defence die for that fight (a die keeps at least 2 faces). On a mountain it does that and also gets +1 to its roll. Only the defender, and only while it stands there; its card shows the changed die. With Terrain defence also on, a hill gives this instead of +25%.', off: 'Off: hills and mountains make no difference to the dice, as before.', on: 'On: defending on a hill drops the weakest face; on a mountain also +1 to the roll.' },
  unitLevels: { title: 'Unit levels', help: 'Units gain experience by killing other units and rise in levels. Each kind of unit has its own level progression: every level raises one of the stats in play in this match (Attack or Defense, its lowest face; Movement; Health with health battles; Vision with Unit vision; Mana for a unit with mana), and some levels teach a new ability. The settings below set which kinds of unit have levels, how many levels and how many kills a level takes; a custom set can also give each unit its own progression. Unit cards show the level, the experience and the progression.', off: 'Off: units gain no experience and have no levels, as before.', on: 'On: units gain levels from kills, each kind along its own progression.' },
  levelChoice: { title: 'Level-up choice', help: 'When one of your units reaches a level, you pick what it gains from that level\'s choices (usually three) on the unit\'s panel. Computer players pick their own.', off: 'Off: each level gives the first gain of the kind\'s progression at once.', on: 'On: you pick each level\'s gain.' },
  levelShared: { title: 'Experience from', help: 'Where experience comes from: only a unit\'s own kills, or every kill made by any unit of your realm (then all your units with levels gain from it).', off: 'Own kills: a unit gains experience only when it kills.', on: 'Any kill by your realm: all your units with levels gain experience.', labels: ['Own kills', 'Any kill'] },
  unitMana: { title: 'Mana', help: 'Units can hold mana. A kind of unit with mana starts full, spends it when its abilities work (a triggered ability, or a skill such as shooting, Unload or Turn to island, each time it is used) and gets some back at the start of each turn, up to its most. An ability that costs more mana than the unit holds does not work. The settings below set, for this match, how much mana a unit holds, how much it regains, which kinds of unit have mana and which of their abilities cost it; a custom set can also give each unit its own Mana and Mana regen and each ability its own cost (blank: rolled from these settings, 0: none). Unit cards show the mana and each ability\'s cost.', off: 'Off: units have no mana and abilities cost none, as before.', on: 'On: units hold mana, spend it on their abilities and regain it each turn.' },
  cityNames: { title: 'Name your cities', help: 'When one of your settlers founds a city, you type its name. The usual rolled name is filled in, so you can just confirm it. Computer players keep rolled names.', off: 'Off: every city gets a rolled name, as before.', on: 'On: you name each city you found (the rolled name is offered).' },
  botPersonalities: { title: 'Bot personalities', help: 'Each computer player gets a personality: warlord, builder, expander or scholar, a favourite tree, and tastes of its own, so bots build differently. You are not told which is which.', off: 'Off: every computer player weighs its choices the same way, so they tend to build alike.', on: 'On: every computer player has its own personality.' },
  diceClassBonus: { title: 'Class bonuses with dice', help: 'With the Starter tree\'s army in dice battles (not Strength battles, which count them already): a unit\'s class bonuses scale its rolls. Spearmen roll +100% against mounted units (every face doubled), Catapults +200% when attacking a city, Horsemen −33% when attacking a city. Its card lists them.', off: 'Off: dice battles ignore class bonuses.' },
  starterTree: { title: 'Starter tree', help: 'For new players: the knowledge tree becomes 12 hand-made discoveries in four tiers, each unlocking one thing you can see (Farming: Granary, Bronze Working: Spearmen, Scouting: Scouts, Pottery: Storehouse, Writing: Library, Archery: Archers, Horseback Riding: Horsemen, Masonry: Walls, Currency: Market, Iron Working: Swordsmen, Mathematics: Catapults, Philosophy: the Great Library when the Wonder victory is in play). Mathematics needs both Currency and Iron Working, Philosophy both Writing and Masonry. Researched with Science on the visible tree, no refinements.', off: 'Off: the tree of discoveries this match generates.' },
  civ6Tree: { title: 'Civ 6 tech tree', help: 'With Civ 5 tech costs (every prerequisite needed, science from citizens, no refinements): the knowledge tree becomes the 77 techs of Civilization VI (with Gathering Storm\'s Buttress, Refining and the Future era), each in its place, with its prerequisites and its cost (Civ 6\'s, in proportion: Pottery 25 is 4 research, Future Tech 2600 is 416) and what it unlocks there: the Civ 6 units, buildings, wonders, districts, improvements and strategic resources in play (Horses with Animal Husbandry, Iron with Bronze Working, Niter with Gunpowder, Coal, Oil, Aluminum, Uranium), under names of our own. Unlike Civ 5, a realm starts knowing nothing. Never together with the Civ 5 tech tree.', off: 'Off: the tree of discoveries this match generates (or the Civ 5 tree).' },
  civ6Units: { title: 'Civ 6 roster', help: 'The army becomes a fixed roster by era in the shape of Civilization VI\'s, under names of our own: each unit with that game\'s combat strength, ranged strength and range, moves, cost (its share of a Settler\'s 80) and strategic resource (Horses, Iron, Niter, Coal, Oil, Aluminum, Uranium, or the nearest kind in the match). Anti-cavalry units are +10 against cavalry and tanks; archers and ranged ships are -17 against cities. Three units need no discovery (a warrior, a scout and a slinger). With Support units on, Civ 6\'s support units come too (a ram, a siege tower, sappers, field surgeons, balloons, flak, launchers). There are no aircraft. Strengths are shown at Civ 6\'s numbers ÷ 2.5, the Civ 5 roster\'s scale. Never together with the Civ 5 roster.', off: 'Off: the army is generated with the tree (or the Civ 5 roster).' },
  civ6Combat: { title: 'Civ 6 combat', help: 'With Strength battles, as in Civilization VI: the damage a side deals is 30 × e^(D / 25) health, times 0.8 to 1.2, where D is its strength less its foe\'s at Civ 6\'s scale (the strengths shown × 2.5), so 10 points stronger deals about 45 and takes about 20. Wounds weaken a unit by up to 10 points. Units still have 100 health and cities 200.', off: 'Off: Civ 5\'s damage from the ratio of the strengths.' },
  civ6Buildings: { title: 'Civ 6 buildings', help: 'The cities\' buildings (not wonders) become Civilization VI\'s set of 30 by era, under names of our own where they differ, each with that game\'s numbers and costing its share of a Settler (80): Monument +2 culture, Granary +1 Food +2 housing, Water Mill, Ancient, Medieval and Renaissance Walls, Sewer +2 housing; Library +2, University +4 and Research Lab +5 science; Shrine +2 and Temple +4 faith; Barracks, Armory and Military Academy production; Market +3, Bank +5 and Stock Exchange +7 gold; Lighthouse, Shipyard and Seaport (coast); Amphitheater, Art Museum and Broadcast Center culture; Workshop +3, Factory +3 and Power Plant +4 production; Arena, Zoo and Stadium amenities. With Districts on, each stands in its district (a Library needs a Scholars\' Quarter). No slot limit.', off: 'Off: the buildings are generated with the tree (or the Civ 5 set).' },
  civ6Wonders: { title: 'Civ 6 wonders', help: 'The world wonders become a fixed set of 21 by era, each in the role of a Civilization VI wonder under a name of our own, costing its share of a Settler (80): Sun Stones, Terraced Gardens, Great Tombs, Huntress Shrine, Stepped Tower; Harbor Titan, Beacon Tower, Rose City, Clay Legion, Desert Shrine; Red Fortress, Holy Dome, Lake Temple; Stone Enclosure, Shipwright Yards, Closed Palace, Mountain Palace; Old College, Iron Valley, Clock Spire; Iron Needle. Each names the tile it needs (used when Wonders on tiles is on). Never together with Civ 5 wonders.', off: 'Off: wonders are generated with the tree (or the Civ 5 set).' },
  districts: { title: 'Districts', help: 'As in Civilization VI: a city builds specialty districts on tiles of its land (pick the tile, as for a work): Scholars\' Quarter (science; +1 for each mountain beside it, +1 for every 2 jungles or other districts), Sacred Grove (faith; mountains, forests, natural wonders), Market Quarter (gold; +2 by the water, +2 next to Docks), Docks on the coast (gold; +2 next to the city), Arts Quarter (culture; +1 for each wonder), Works Quarter (production; +1 for each work such as a mine), Garrison Grounds, Pleasure Grounds (+1 amenity), Water Channel (housing), Residential Ward (housing) and one Seat of Government a realm. A city may have one specialty district, and one more for every 3 citizens past the first (Water Channel and Residential Ward do not count). A district costs 54 production on Civ 6\'s scale, rising up to ten-fold as your realm learns its tree. Buildings that belong to a district (a Library) need it. Each district comes with a discovery.', off: 'Off: buildings stand in the city itself.' },
};
/** How an option is named when another needs it, where its menu title alone would not say it. */
export const NEED_WORD: Partial<Record<keyof Mechanics, string>> = { sequential: 'turn-by-turn play', health: 'Health battles', science: 'Discovery by Science', winConquest: 'the Conquest victory', winDiplo: 'the Diplomacy victory', openTree: 'the visible tree' };
/** What an option needs, from the one list of dependencies (src/core/mechanics.ts), in words. */
export function needsWords(id: keyof Mechanics): string {
  const r = MECHANIC_RULES[id];
  if (!r) return '';
  const t = (x: keyof Mechanics) => NEED_WORD[x] ?? TOGGLES[x].title;
  const parts = [...(r.requires ?? []).map(t), ...(r.requiresAny?.length ? [r.requiresAny.map(t).join(' or ')] : [])];
  return [parts.length ? `Needs ${parts.join(' and ')}.` : '', r.excludedBy?.length ? `Not with ${r.excludedBy.map(t).join(' or ')}.` : ''].filter(Boolean).join(' ');
}
