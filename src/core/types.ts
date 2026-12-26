import type { GridSpec } from './grid';

// ---------------- terrain (fixed set) ----------------
export const TERRAINS = ['plains', 'forest', 'hills', 'mountains', 'desert', 'water'] as const;
export type Terrain = (typeof TERRAINS)[number];
/** Kinds of land: each terrain splits into finer kinds with their own yields. */
export const LAND_KINDS = ['grassland', 'plains', 'tundra', 'snow', 'marsh', 'forest', 'jungle', 'hills', 'mountains', 'desert', 'floodplain', 'oasis', 'coast', 'ocean'] as const;
export type LandKind = (typeof LAND_KINDS)[number];
/** Food, production and gold a citizen gets from each kind of land. */
export const LAND_YIELD: Record<LandKind, [number, number, number]> = {
  grassland: [2, 0, 0], plains: [1, 1, 0], tundra: [1, 0, 0], snow: [0, 0, 0], marsh: [1, 0, 0], forest: [1, 1, 0], jungle: [1, 0, 0],
  hills: [0, 2, 0], mountains: [0, 0, 0], desert: [0, 0, 0], floodplain: [2, 0, 0], oasis: [3, 0, 1], coast: [1, 0, 1], ocean: [1, 0, 1],
};
export const LAND_NAMES: Record<LandKind, string> = {
  grassland: 'Grassland', plains: 'Plains', tundra: 'Tundra', snow: 'Snow', marsh: 'Marsh', forest: 'Forest', jungle: 'Jungle', hills: 'Hills',
  mountains: 'Mountains', desert: 'Desert', floodplain: 'Flood plains', oasis: 'Oasis', coast: 'Coast', ocean: 'Ocean',
};
export const LAND_TERRAINS: Terrain[] = ['plains', 'forest', 'hills', 'mountains', 'desert'];

// ---------------- effect grammar ----------------
export type Trigger =
  | 'turnStart' | 'enterTile' | 'combatStart' | 'faceRolled'
  | 'combatWin' | 'combatLose' | 'combatTie'
  | 'ponderComplete' | 'cityFounded' | 'cityCaptured' | 'buildingBuilt'
  /** always-on abilities, read by the rules when needed (ponder power, carrying, ...) */
  | 'passive';

export type Condition =
  | { kind: 'terrain'; terrain: Terrain }
  | { kind: 'adjacent'; what: 'enemy' | 'friendly' | 'city' }
  | { kind: 'unitTag'; tag: string }
  | { kind: 'knows'; knowledge: string }
  | { kind: 'resourceAtLeast'; resource: string; amount: number }
  /** the owner has at least this much spare Food (cap minus what its cities and units eat) */
  | { kind: 'foodSpare'; amount: number }
  /** the owner is at or over its Food limit */
  | { kind: 'hungry' }
  /** Fog of war: no foe can see the tile this happens on */
  | { kind: 'unseen' }
  /** Peace treaties: the owner holds a peace (or truce) with someone */
  | { kind: 'atPeace' }
  /** Health battles: this unit (or city) is below full health */
  | { kind: 'wounded' }
  /** Hold the centre: this happens on (or next to) the centre tile */
  | { kind: 'nearCentre' }
  /** Roaming monsters: a monster is within two tiles */
  | { kind: 'nearMonster' }
  /** Buildings outside cities: this happens on or next to one of the owner's works */
  | { kind: 'nearWork' }
  /** Social policies: the owner has adopted at least this many policies */
  | { kind: 'policiesAtLeast'; amount: number }
  /** Seasons: it is this season now */
  | { kind: 'season'; season: Season }
  | { kind: 'moved' }
  | { kind: 'stayed' }
  | { kind: 'onWater' }
  | { kind: 'onLand' }
  | { kind: 'adjacentToWater' }
  | { kind: 'inCoastalCity' }
  | { kind: 'targetIsNaval' };

export type DieKind = 'attack' | 'defense';
/** Seasons: the cycle, in order. */
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];
/** Seasons: turns each season lasts. */
export const SEASON_RANGE: [number, number] = [2, 15];
/** Map size: a multiplier on the number of tiles (1 = the standard map) */
export const MAP_SIZE_RANGE: [number, number] = [0.5, 3];
/** Draft mode: how many mechanics the deal hands out */
export const DRAFT_RANGE: [number, number] = [3, 10];
/** Draft mode: the mechanics the deal draws from (never the turn order or battles, which change how the match is played, nor Conquest). Science comes with the open tree. */
export const DRAFT_POOL = ['food', 'peace', 'trade', 'lore', 'monstersLand', 'monstersWater', 'monstersAmphibious', 'openTree', 'science', 'spells', 'works', 'neighbourhood', 'razeCities', 'strictOrder', 'policies', 'seasons', 'wonders', 'production', 'cultureTree', 'magicTree', 'population', 'ruins', 'actionPoints', 'twoWorlds', 'winDominion', 'winScore', 'winCentre', 'winStock'] as const;
export const DEFAULT_SEASON_LENGTH = 5;

export type Action =
  | { kind: 'addFace'; die: DieKind; value: number; effect?: string }
  | { kind: 'improveFace'; die: DieKind; amount: number } // raise lowest face
  | { kind: 'removeLowestFace'; die: DieKind } // on your own unit: its weakest face goes (it rolls higher)
  | { kind: 'removeHighestFace'; die: DieKind } // on a foe: its strongest face goes (it rolls lower)
  | { kind: 'movement'; amount: number; temporary: boolean }
  | { kind: 'produce'; resource: string; amount: number }
  /** Food: raise the owner's Food limit. passive = while the host exists; otherwise for `turns` turns (0 = permanent, techs only) */
  | { kind: 'harvest'; amount: number; turns: number }
  | { kind: 'ponderBoost'; amount: number }
  | { kind: 'reveal'; what: 'faces' | 'tiles' }
  | { kind: 'retreat' } // target returns to where it was before this move
  | { kind: 'push' } // target is pushed to a free tile away
  | { kind: 'shield' } // survive the next lost combat
  | { kind: 'captureInstead' } // when this wins, the loser joins instead of dying
  | { kind: 'cityRadius'; amount: number }
  | { kind: 'cityDefense'; value: number } // add a face to city defense die
  | { kind: 'truce'; turns: number } // diplomacy option granted by a mechanic
  /** raise/lower the owner's ponder power. passive = while the host exists; otherwise for `turns` turns (0 = permanent, techs only) */
  | { kind: 'ponderPower'; amount: number; turns: number }
  | { kind: 'grantAmphibious' } // tech: a land unit type may enter water
  | { kind: 'carry'; amount: number } // passive, water units: carries land units
  /** passive, carriers: a skill that sets a unit it carries down on a land tile next to it (picked on the map) */
  | { kind: 'unload' }
  /** passive, ships: a skill that turns the unit into an island where it stands on the water, with a city of its realm on it (picked like founding a city) */
  | { kind: 'island' }
  /** The raise skill (the Necromancer): it summons a unit of this type on an empty land tile next to it, using all its movement (`UnitOrder.raise`) */
  | { kind: 'raise'; unit: string }
  | { kind: 'canAttackWater' } // passive, land units: may strike adjacent water tiles
  | { kind: 'ranged'; range: number } // passive, units: shoots at foes up to this many tiles away; the target cannot strike back (Ranged attacks)
  | { kind: 'waterMovement'; amount: number } // passive: extra movement while on water
  | { kind: 'coastalDefense'; amount: number } // city: +amount to wall rolls against attacks from the water
  // ---- dice
  | { kind: 'reroll'; keep: 'best' | 'worst' } // self: reroll, keep the better; enemy: the foe rerolls, keeps the worse
  | { kind: 'swapDice' } // this fight it rolls its other die
  | { kind: 'trimLowest'; amount: number } // this fight only: its lowest faces (this many) are set aside from the die it rolls
  | { kind: 'stealFace'; die: DieKind } // takes the foe's best face onto its own die
  | { kind: 'curseFace'; die: DieKind; turns: number } // adds a 1 face to the target's die (0 turns = for good)
  | { kind: 'explode' } // a top-face roll rolls again and adds
  | { kind: 'mirror'; offset: number } // its roll becomes the foe's roll + offset
  | { kind: 'growDie'; die: DieKind; size: number } // pads the die with copies of its middle face up to size
  | { kind: 'shrinkDie'; die: DieKind; size: number } // drops lowest faces down to size (your own units)
  | { kind: 'crushDie'; die: DieKind; size: number } // drops highest faces down to size (a foe's unit)
  // ---- knowledge
  | { kind: 'stealThought'; amount: number } // takes stored thought from the foe's current topic
  | { kind: 'echo'; amount: number } // passive: when a foe discovers something, your pondering advances
  | { kind: 'forget'; turns: number } // the foe loses a random discovery for a while
  | { kind: 'inspire'; turns: number } // the nearest own city's ponder power counts twice for a while
  // ---- map
  | { kind: 'teleport' } // instead of dying (or fleeing a fight) it appears in your nearest free city
  | { kind: 'swap' } // trades places with an adjacent friend, who fights instead
  | { kind: 'phase' } // slips past the foe to the tile beyond
  | { kind: 'razeTerrain'; to: Terrain } // the tile becomes another kind of land
  | { kind: 'flood' } // an adjacent land tile becomes water
  | { kind: 'drain' } // an adjacent water tile becomes plains
  | { kind: 'fog'; turns: number; radius: number } // tiles around are hidden from foes
  // ---- Fog of war
  | { kind: 'sight'; amount: number } // passive: sees this many tiles further (unit, city, or all yours)
  | { kind: 'blind'; turns: number } // the foe sees only its own tile for a while
  | { kind: 'scry'; turns: number } // you watch the land around a foe's city for a while
  | { kind: 'veil' } // passive: foes see it only from next to it
  // ---- Diplomacy (each part optional)
  | { kind: 'prolong'; turns: number } // peace: every peace you hold lasts this much longer
  | { kind: 'envoy'; turns: number } // peace: the foe is offered peace for this many turns, right away
  | { kind: 'tariff'; amount: number } // trade, passive: each resource you receive in a deal comes with this much extra
  | { kind: 'barter'; amount: number } // trade: swaps up to this much of your most plentiful resource for your scarcest
  | { kind: 'scholars'; amount: number } // knowledge trade, passive: each discovery you receive in a deal advances your pondering
  | { kind: 'stealLore' } // knowledge trade: learn one discovery the foe knows and you don't
  // ---- Health battles (turn-by-turn mode only)
  | { kind: 'heal'; amount: number } // restores health (a unit, or a city and the unit in it)
  | { kind: 'toughness'; amount: number } // passive: this much more health
  | { kind: 'pierce'; amount: number } // passive: every blow it lands does this much more damage
  | { kind: 'regenerate'; amount: number } // passive: mends this much every round, wherever it stands
  // ---- Global Effects (spells)
  | { kind: 'smite'; power: number } // a bolt: rolls a die of 1..power against the unit's defense; a hit destroys it (or wounds it, with health)
  | { kind: 'blight'; amount: number } // the foe loses this much of every resource it holds
  | { kind: 'attune'; amount: number } // passive: every spell costs this many fewer resources of each kind
  | { kind: 'channel' } // every spell of yours is ready to cast again
  | { kind: 'empower'; what: 'power' | 'cheaper' | 'radius' | 'quicker' } // a spell refinement (techs only)
  // ---- Science
  | { kind: 'eureka'; tier: number } // the current research step is learned at once if it is this tier or lower (otherwise it gains that tier's cost)
  | { kind: 'mentor'; amount: number } // passive: discoveries related to ones you know cost this much less research
  // ---- Roaming monsters
  | { kind: 'bane'; amount: number } // passive: this much more on every roll against a monster
  | { kind: 'tame' } // passive: a monster it beats joins you instead of dying
  | { kind: 'ward'; radius: number }
  | { kind: 'beckon' } // a monster next to this unit (or within 2 tiles of this city) leaves the Wilds and joins you
  | { kind: 'rouse'; turns: number } // for this many turns the monsters turn on your rivals: they hunt their units and raid their cities, and leave yours alone
  | { kind: 'bounty'; amount: number } // passive: every monster this unit (or any unit of yours) slays brings this much thought // passive (building): monsters will not come within this many tiles of the city
  // ---- Buildings outside cities (works)
  | { kind: 'fortify'; amount: number } // passive (work): your units on it or next to it roll this much higher when defending
  | { kind: 'industry'; amount: number } // passive (work): the city whose land it stands on gets this much more production
  // ---- Seasons (they only ever touch abilities)
  | { kind: 'breach'; amount: number } // passive (land unit): Siege engines: it attacks only cities (and the units in them), never units in the field; it rolls this much higher against cities
  | { kind: 'tutor'; stat: number; amount: number } // Characters: your heir (or your ruler, if there is none) gains this much in a stat, for good
  | { kind: 'sway'; axis: number; pole: 0 | 1; amount: number } // Civics: your realm's ideology moves this far toward a pole
  | { kind: 'aid'; amount: number } // passive (support unit): Support units: the unit it escorts rolls this much higher in every fight
  | { kind: 'rollAura'; amount: number } // passive: adjacent friendly units use the strongest bonus, never the sum
  | { kind: 'marvel'; amount: number } // passive (building): Natural wonders: this city makes this much more production
  | { kind: 'shelter'; amount: number } // passive: Housing: this city (or every city of yours) houses this many more citizens
  | { kind: 'delight'; amount: number } // passive: Amenities: this city (or every city of yours) has this many more amenities
  | { kind: 'coin'; amount: number } // passive: Gold: this city (or every city of yours) makes this much more gold each turn
  | { kind: 'plunder'; amount: number } // Gold: you gain this much gold
  | { kind: 'buildingSlots'; amount: number } // passive: this city (a building, target thisCity) or every city of yours (the realm, target owner) has this many more building slots (none with Civ 5/6 buildings, which have no limit)
  | { kind: 'charter'; amount: number } // passive (building): Governments: this many more wildcard policy slots while the city stands
  | { kind: 'command'; amount: number } // passive: this many more action points each turn (a building, or the whole realm)
  | { kind: 'delve' } // passive: ruins spring no traps on this unit (or your units), and give it more
  | { kind: 'grow'; amount: number } // passive (building): this city gets this much more Food for growth each turn
  | { kind: 'mana'; amount: number } // passive: this much more magic each turn (a building, or the whole realm)
  | { kind: 'treePower'; tree: string; name: string; amount: number } // passive: this much more of a skill tree's power each turn (a building, a unit, or the whole realm)
  | { kind: 'amplify'; amount: number } // passive: this city's (or every city's) production is amplified by this many percent
  | { kind: 'hasten'; amount: number } // the season turns this many seasons ahead, for everyone
  | { kind: 'perennial' } // passive: its seasonal abilities work in every season
  // ---- Social policies
  | { kind: 'culture'; amount: number } // passive: this much more culture each turn (a building, or the whole realm)
  | { kind: 'zeal'; amount: number } // the owner gains this much culture at once
  // ---- Victory
  | { kind: 'acclaim'; amount: number } // score victory: your score rises by this much for good
  | { kind: 'winMatch' } // Wonder victory: you win the match (counted at the end of the round)
  // ---- units and cities
  | { kind: 'split' } // on death leaves a weaker copy behind (once)
  | { kind: 'summon'; turns: number; unit?: string; to?: Terrain } // a temporary unit appears next to it (spells only: `unit`: always this kind, absent: the cheapest its owner can train; `turns` 0: it stays for good; `to`: the land there first becomes this)
  | { kind: 'cityWard'; amount: number; turns: number } // spells only: +amount on every face of the defence die of the caster's city it is cast on, for some turns (on the realm: one picked at random)
  | { kind: 'spoilFood' } // spells only: the Food resource on the target tile is destroyed
  | { kind: 'curseFoes'; amount: number; turns: number } // spells only: -amount on every face of the Defense die of every unit the caster is at war with, for some turns
  | { kind: 'slay' } // spells only: the target unit is destroyed, with no roll
  | { kind: 'blessAll'; amount: number; turns: number } // spells only: +amount on every face of every die of all the caster's units and cities, for some turns
  | { kind: 'convert'; chance: number } // passive: foes beaten next to it may join you
  | { kind: 'sacrifice' } // on death its best faces pass to an adjacent friend
  | { kind: 'upkeep'; amount: number } // passive drawback: costs its build resource every turn
  | { kind: 'tribute'; amount: number } // takes resources from the foe
  // ---- Food
  | { kind: 'spoil'; amount: number; turns: number } // the foe's Food limit drops for a while
  | { kind: 'forage' } // passive: eats no Food while outside your own territory
  | { kind: 'siege'; amount: number } // passive: enemy cities next to it give this much less Food
  | { kind: 'plague' } // adjacent foes get a 1 face on both dice this turn
  | { kind: 'shiftFaces'; amount: number; die?: DieKind; turns?: number } // (`die`, spells only: just this die, with no ceiling; `turns`, with it: only for so many turns) every face of the target's Attack and Defense dice moves by this much (down when negative, never below 0), for good (Holy, Death and Nature: War Training, the Plague Doctor's last curse)
  // ---- simultaneous turns
  | { kind: 'ambush' } // passive: a foe moving onto it while it holds still is struck first
  | { kind: 'predict'; turns: number } // you see what foes build and ponder
  | { kind: 'decoy'; turns: number }; // a false unit shows up nearby to foes

export type Target =
  | 'self' | 'adjacentFriendly' | 'unitsOfType' | 'thisCity' | 'allCities' | 'enemy' | 'owner';

export interface Effect {
  id: string;
  trigger: Trigger;
  conditions: Condition[];
  action: Action;
  target: Target;
  /** for 'unitsOfType' targets */
  unitType?: string;
  /** chance (0-1) the action fires when triggered; most are 1 */
  chance: number;
  cost: number; // power-budget cost, used by generator/AI
  text: string; // generated description
  name: string;
  /** Mana (only with the Mana option): the mana the unit spends each time this ability works (a skill: each time it is used). Absent: rolled at match start; 0: free. */
  mana?: number;
}

/** Unit levels: the stats a level can raise (only those in play in the match are rolled) */
export type LevelStat = 'attack' | 'defense' | 'movement' | 'health' | 'vision' | 'mana';
export const LEVEL_STATS: LevelStat[] = ['attack', 'defense', 'movement', 'health', 'vision', 'mana'];
/** Unit levels: one gain of a level: a stat raised by an amount, or a new ability (an effect id) */
export type LevelGain = { stat: LevelStat; amount: number } | { skill: string };
/** Unit levels: one level of a progression: the gains to pick from (the first is taken when there is no choice) */
export type LevelStep = LevelGain[];

export interface Face { value: number; effect?: string; /** temporary face: removed at the start of this turn */ until?: number; /** how far a passing curse would have it below 0 (given back before it rises again) */ low?: number }
export type Die = Face[];

// ---------------- generated content ----------------
export interface ResourceDef { id: string; name: string; terrains: Terrain[]; glyph: number }

export type Domain = 'land' | 'water' | 'amphibious';
export const FLYING_DESCRIPTION = 'Can move and end its turn on land or water without embarking or taking a terrain combat penalty.';

/**
 * Spell effects (a look only, start menu): how a spell, a unit or a school looks when it acts on the map. Every field is
 * optional; what is left out comes from the next one along: the spell, then the unit, then its school, then a plain ink
 * effect. It never changes play.
 */
export type FxKind = 'rays' | 'smoke' | 'petals' | 'sparks';
export type FxMotion = 'rise' | 'burst' | 'spiral' | 'sweep';
export const FX_KINDS: FxKind[] = ['rays', 'smoke', 'petals', 'sparks'];
export const FX_MOTIONS: FxMotion[] = ['rise', 'burst', 'spiral', 'sweep'];
export interface FxRecipe {
  kind?: FxKind;
  /** a CSS colour (#rrggbb) */
  color?: string;
  motion?: FxMotion;
  /** how long it plays, in milliseconds (200-3000) */
  ms?: number;
}
/** A recipe as it came from a file, the editor or the wire, kept to what it may hold (undefined when it holds nothing). */
export function cleanFx(x: unknown): FxRecipe | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const r = x as Record<string, unknown>, o: FxRecipe = {};
  if (FX_KINDS.includes(r.kind as FxKind)) o.kind = r.kind as FxKind;
  if (FX_MOTIONS.includes(r.motion as FxMotion)) o.motion = r.motion as FxMotion;
  if (typeof r.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(r.color)) o.color = r.color;
  if (typeof r.ms === 'number' && Number.isFinite(r.ms)) o.ms = Math.round(Math.min(3000, Math.max(200, r.ms)));
  return Object.keys(o).length ? o : undefined;
}

export interface UnitTypeDef {
  /** Spell effects: how it looks when it acts (a look only; absent = its school's) */
  fx?: FxRecipe;
  /** Overrides the movement domain: crosses land and water without embarking or an off-element penalty. */
  flying?: boolean;
  id: string;
  name: string;
  attack: Die;
  defense: Die;
  movement: number;
  /** Unit vision: how many tiles around it this unit sees (absent: the standard sight radius, `settings.vision`). Only with fog of war and Unit vision on. */
  vision?: number;
  /** Mana (only with the Mana option): the most mana this unit holds (it starts full). Absent: rolled at match start; 0: no mana. */
  mana?: number;
  /** Mana (only with the Mana option): mana it gets back each turn, up to its most. Absent: the match's regen. */
  manaRegen?: number;
  /** Unit levels (only with the Unit levels option): its level progression, one step a level (each step: the gains to pick from; the first is taken when there is no choice). Absent: rolled at match start; []: no levels. */
  levels?: LevelStep[];
  /** ponder power modifier while this unit lives (may be negative: a drawback) */
  ponderPower: number;
  canFound: boolean;
  domain: Domain;
  /** for amphibious units: the element it is at home in (no penalty there) */
  home?: 'land' | 'water';
  cost: number; // production
  resources: Record<string, number>;
  /** Food it eats while alive: counts against its realm's Food limit */
  food: number;
  tags: string[];
  effects: string[]; // effect ids (abilities)
  tier: number;
  sigil: number; // seed for generated sigil
  icon?: import('./unitIcons').UnitIcon;
  /** the version editor: a drawn figure picked for it (TOKEN_FIGURES in client/tokens.ts; a look only) */
  figure?: string;
  /** a roaming monster: never built, never pondered */
  monster?: boolean;
  /** Support units: joins a combat unit and lends it its abilities; never attacks */
  support?: boolean;
  /** Workers: raises works where it stands */
  canWork?: boolean;
  /** Religious units: a Missionary or an Apostle (bought with faith, never fights soldiers) */
  religious?: 'missionary' | 'apostle';
  /** Holy, Death and Nature: the die it rolls when it shoots (absent: its Attack die) */
  shot?: Die;
  /** buildable in any city from turn 1, with no discovery (like the settler); ships only in coastal cities */
  basic?: boolean;
  /** Civ 5 roster: its class and class bonuses (vsMounted, vsCity, vsArmor: +share of strength) */
  civ?: { cls: string; vsMounted?: number; vsCity?: number; vsArmor?: number; basic?: boolean };
}

export interface BuildingDef {
  /** Natural wonders: the gift of a natural wonder to a city that holds or borders it (never built) */
  natural?: boolean;
  id: string;
  name: string;
  cost: number;
  resources: Record<string, number>;
  /** extra resource per turn (if resource known & city has terrain); the key 'food' instead raises the Food limit while it stands */
  produces: Record<string, number>;
  ponderPower: number;
  effects: string[];
  tier: number;
  glyph: number;
  /** harbor family: only in cities whose territory touches water */
  coastal?: boolean;
  /** harbors: extra production per this many water tiles in the territory */
  waterProduction?: number;
  /** harbors: water units cost this fraction less here */
  navalDiscount?: number;
  /** Neighbourhood: what it gains from the tiles around its city */
  adjacency?: Adjacency;
  /** Wonders: only one city in the world may raise it; it takes no building slot */
  wonder?: boolean;
  /** Holy, Death and Nature: any city can build it from the start, without a discovery */
  basic?: boolean;
  /** the version editor: a drawing picked for it (BUILDING_FIGURES in client/buildingArt.ts; a look only) */
  figure?: string;
  /** Starter tree: production it adds to its city each turn */
  prod?: number;
  /** Districts: the district (its kind's id) a city must have for this building */
  district?: string;
  /** Wonders on tiles: where it may stand */
  site?: WonderSite;
  /** What it improves in its city while it stands (scope 'building', for this building): production, ponder power, resources, Food, a skill tree's power, city defence and radius. The discovery that unlocks it only lets cities build it. */
  bonuses?: KnowledgeBonus[];
  /** Civ 5 buildings: its numbers (production and percent, science flat, per citizen and percent, gold percent, faith, happiness, defence, Food kept) */
  civ?: { prod?: number; prodPct?: number; sci?: number; sciPerPop?: number; sciPct?: number; goldPct?: number; faith?: number; happy?: number; defense?: number; keep?: number };
}

/** Districts: what a district's adjacency bonus is paid in. */
export type DistrictGives = 'ponder' | 'production' | 'gold' | 'culture' | 'faith' | 'none';
/** Districts: what counts next to a district: a kind of land, water, another district (or one kind), a wonder, a natural wonder, the city centre, a work, a deposit. */
export type DistrictNear = Terrain | 'jungle' | 'water' | 'district' | `district:${string}` | 'wonder' | 'naturalWonder' | 'city' | 'work' | 'deposit';
/** Districts: a kind of district (Civ 6's, under our own names). Its adjacency: each `per` matching tiles give `amount`. */
export interface DistrictDef {
  id: string; name: string; model: string; gives: DistrictGives;
  adj: { near: DistrictNear; per: number; amount: number }[];
  /** stands on water next to land (Docks), else on land */
  water?: boolean;
  /** housing and amenities it adds to its city by itself */
  housing?: number; amenity?: number;
  /** not counted against the population cap (Water Channel, Residential Ward) */
  free?: boolean;
  /** one in the whole realm */
  realmOnce?: boolean;
  /** production before the rise with the realm's progress */
  cost: number;
  tier: number;
  text: string;
}
/** Wonders on tiles: the tile a wonder needs: one of these kinds of land (absent: any land), and next to one of `near` (absent: anything). */
export interface WonderSite { terrains?: Terrain[]; near?: ('water' | 'mountains' | 'hills' | 'desert' | 'forest' | 'city' | `district:${string}`)[]; text: string }
/**
 * Neighbourhood: a bonus from what lies next door. Each matching tile around the host (the city's tile for
 * a city building, its own tile for a work) counts; every `per` of them give 1 of `gives`.
 * near: a kind of terrain, one of your works, or a city. gives: 'production', 'ponder', 'food', or a resource id.
 */
export type NeighbourKind = Terrain | 'work' | 'city';
export interface Adjacency { near: NeighbourKind; per: number; gives: string }

/**
 * Social policies: a branch is opened with one adoption (its opening effect); its policies are adopted one by
 * one (some need another first); adopting them all grants the branch's crown. A branch may open only after
 * enough discoveries, and may shut out a rival branch for good.
 */
export interface BranchDef {
  id: string; name: string; text: string;
  /** effect ids */
  opener: string; crown: string;
  policies: string[];
  /** discoveries a realm must know before opening it */
  minKnown: number;
  /** the branch this one shuts out (and that shuts out this one) */
  excludes?: string;
}
/** Civics: the ideology axes (pole 0, pole 1); a realm sits between -10 (pole 0) and +10 (pole 1) on each. */
/** Characters: a ruler's four stats (0 to 10 each) */
export const STATS = ['Wisdom', 'Valor', 'Charisma', 'Stewardship'] as const;
export const STAT_MAX = 10;
export interface TraitDef { id: string; name: string; effect: string }
export interface Character {
  id: number;
  name: string;
  /** the house they were born to */
  house: string;
  /** the realm whose family they belong to */
  owner: number;
  /** turn of birth (one turn is a year) */
  born: number;
  /** the turn they will die (hidden from players), and the turn they did */
  dies: number;
  died?: number;
  stats: number[];
  traits: string[];
  spouse?: number;
  parents?: number[];
  children: number[];
  /** the turns they reigned from and to */
  reign?: [number, number?];
  /** came to the throne with no child or sibling to take it */
  regent?: boolean;
  /** Dynasties of Holy, Death and Nature: a man or a woman (kings marry wives, queens husbands) */
  sex?: Sex;
}
export type Sex = 'm' | 'f';
/** Dynasties of Holy, Death and Nature: someone a ruler or an heir may marry (`dies` is hidden from players) */
export interface Suitor { name: string; sex: Sex; school: 'holy' | 'death' | 'nature'; house: string; born: number; dies: number; stats: number[]; traits: string[] }
export const AXES: [string, string][] = [['Order', 'Liberty'], ['Tradition', 'Progress'], ['Homeland', 'Openness'], ['Community', 'Ambition']];
export const AXIS_LIMIT = 10;
/** Civics: how far toward a pole a realm must lean for each of the pole's two effects. */
export const POLE_STEPS = [3, 6];
/** Civics: a decision between two lasting options, opened by enough discoveries or enough cities. */
export interface CivicOption { name: string; effect: string; shifts: { axis: number; amount: number }[] }
export interface CivicDef { id: string; name: string; minKnown: number; minCities: number; options: [CivicOption, CivicOption] }
/** Governments: the kinds of policy slot (a wildcard slot takes any card). */
export type SlotKind = 'military' | 'economic' | 'diplomatic' | 'wildcard';
export type CardKind = Exclude<SlotKind, 'wildcard'>;
export const SLOT_KINDS: SlotKind[] = ['military', 'economic', 'diplomatic', 'wildcard'];
/** Governments: a government brings one bonus (an effect) and its slots; it may be taken once the realm knows minKnown discoveries. */
export interface GovernmentDef { id: string; name: string; effect: string; slots: Record<SlotKind, number>; minKnown: number; /** Civ 6 governments: the civic that brings it, and the Civ 6 government it stands for */ civic?: string; model?: string }
/** Governments: a policy card fills one slot of its kind (or a wildcard); its effect holds only while it sits in a slot. */
export interface CardDef { id: string; name: string; kind: CardKind; effect: string; minKnown: number; /** Civ 6 governments: the civic that brings it, the Civ 6 card it stands for, and whether it is a great-person card (wildcard slots only) */ civic?: string; model?: string; wild?: boolean }
/** Gold: gold every city makes each turn (the capital makes more), what a unit or a building costs in upkeep, and the price of production. */
export const GOLD_PER_CITY = 3;
export const GOLD_CAPITAL = 2;
export const GOLD_PER_PRODUCTION = 2.5;
/** Governments: turns between changes of government. */
export const GOVERNMENT_COOLDOWN = 5;
export interface PolicyDef { id: string; name: string; branch: string; effect: string; requires?: string; /** Culture tree: the discovery that opens this policy (it is not needed for the branch's crown) */ culture?: string }
/** Trees: what a player does in a tree besides Knowledge (the Knowledge tree keeps its own fields). */
export interface LaneState { ponderTopic: Topic; ponder: Record<Topic, PonderState>; barren: Topic[]; research?: { target: string; progress: number } }
/** A tree: 'knowledge', or the id of an entry in TREE_DEFS (core/treeDefs.ts) */
export type Lane = string;
/** Skill trees: how much of its power every city gives a tree each turn, as a share of a first-tier discovery's cost. */
export type CityYield = 'small' | 'mid' | 'lot';
export const CITY_YIELD_SHARE: Record<CityYield, number> = { small: 0.125, mid: 0.25, lot: 0.5 };
/** The rules a skill tree can set for itself (absent = the Knowledge tree's). */
export const TREE_RULES = ['strictOrder', 'openTree', 'science', 'boosts'] as const;
export type TreeRule = typeof TREE_RULES[number];
/**
 * Skill trees: a tree as chosen on the start menu. Each setting is exact or 'random'; absent = like the Knowledge tree.
 * base: one of the built-in trees (Culture with its policies and civics, Magic with the spells); none = a new tree.
 */
export interface SkillTreeSetup {
  base?: 'culture' | 'magic';
  /** the tree's resource, which names the tree ("Lore") */
  name?: string;
  /** what gathering it is called ("Study") */
  gather?: string;
  /** in play: on, or 'random' (absent = on) */
  inPlay?: ToggleChoice;
  depth?: SettingChoice; breadth?: SettingChoice;
  cityYield?: CityYield | 'random';
  strictOrder?: ToggleChoice; openTree?: ToggleChoice; science?: ToggleChoice; boosts?: ToggleChoice;
  /** usable effects: a spellbook of its own */
  spells?: ToggleChoice;
  /** the spellbook's name */
  spellbook?: string;
  /** Spell effects: how its spells and units look when they act (a look only; absent = a plain ink effect) */
  fx?: FxRecipe;
}
/** Skill trees: a tree as a match plays it (every choice rolled). */
export interface SkillTree {
  id: string; base?: 'culture' | 'magic';
  name: string;
  /** what gathering it is called (absent = pondering) */
  gather?: string;
  /** absent = as the Knowledge tree (up to 6 tiers) */
  depth?: number; breadth?: number;
  /** its power from every city each turn (absent = 1) */
  cityYield?: CityYield;
  /** Holy, Death and Nature: exactly this much of its power from every city (0: none); its mark and colour */
  cityPower?: number; mark?: string; color?: string;
  /** rules of its own (absent = the Knowledge tree's) */
  rules?: Partial<Record<TreeRule | 'civTech', boolean>>;
  spells?: boolean; spellbook?: string;
  /** Spell effects: how its spells and units look when they act (a look only) */
  fx?: FxRecipe;
}
/** Social policies: culture per turn from every city, before buildings and effects. */
export const CULTURE_PER_CITY = 1;

/**
 * Buildings outside cities: a work raised by a city on a tile of its land. It does one thing, from the
 * effect grammar (produce, harvest, ponderPower, industry, fortify, sight, ward), while it stands.
 * A foe at war that stands on it razes it.
 */
export interface WorkDef {
  id: string;
  name: string;
  tier: number;
  cost: number;
  resources: Record<string, number>;
  /** the kinds of land (or water) it may stand on */
  terrains: Terrain[];
  action: Action;
  text: string;
  glyph: number;
  adjacency?: Adjacency;
  /** Civ 5 improvements: what it adds to its own tile's yield, for the citizen who works it */
  civ?: { food?: number; prod?: number; gold?: number };
  /** Civ 5 worker actions: it stands only on a tile holding one of these resources */
  onResource?: string[];
}

export type KnowledgeKind = 'unit' | 'building' | 'resource' | 'bonus' | 'spell' | 'work';

export interface KnowledgeDef {
  /** Repeatable discovery: each completion grants this unit at a random owned city, not a training unlock. */
  repeatableUnit?: string;
  id: string;
  name: string;
  tier: number;
  kind: KnowledgeKind;
  unlocks: { unit?: string; building?: string; resource?: string; effects?: string[]; spell?: string; work?: string; /** Culture tree: a policy it opens */ policy?: string; /** Districts: a district it opens (besides anything else) */ district?: string };
  /** Trees: the tree it belongs to, a TREE_DEFS id (none: the Knowledge tree) */
  tree?: string;
  related: string[]; // other knowledge ids
  sources: string[]; // topic keys that can lead here
  text: string;
  /** Several unlocks a discovery: the other discoveries learned along with this one (it leads the bundle) */
  bundle?: string[];
  /** Several unlocks a discovery: the discovery this one comes with (it is never learned, pondered or researched on its own) */
  partOf?: string;
  /** Civ 5 tech tree: its place on the tree (column, row) and its own research cost (before the usual factors) */
  col?: number; row?: number; cost?: number;
  /** Civ 5 tech tree: the Civ 5 tech it stands for */
  model?: string;
  /** Starter tree: every discovery it names as a source is needed (not just one of them) */
  needsAll?: boolean;
  /** Eurekas and Inspirations: the feat that makes it 40% cheaper to research */
  boost?: BoostFeat;
  /** Tech bonuses (hand-made trees): what learning it improves, besides what it unlocks */
  bonuses?: KnowledgeBonus[];
}
/**
 * Tech bonuses: one improvement a discovery of a hand-made tree brings (`bonuses` on its entry in src/gen, resolved
 * to ids). Unit changes are made once, when it is learned (to the realm's units and the ones it trains later);
 * production, ponder power, resources, gold and Food count every turn while it is known; city defence and radius
 * go to each city once (its cities now, and the ones it founds or the buildings it raises later).
 */
export interface KnowledgeBonus {
  /** units: the unit types listed; building: each of its cities with that building; perCity: each of its cities; realm: once for the realm */
  scope: 'units' | 'building' | 'perCity' | 'realm';
  units?: string[];
  building?: string;
  /** units: the die it changes (both: attack and defense) */
  die?: DieKind | 'both';
  /** units: raise the lowest face by this much */
  improve?: number;
  /** units: add a face of this value */
  face?: number;
  /** units: drop the lowest face */
  removeLowest?: boolean;
  /** units: every face of the die rises this much; cities (perCity, building): every face of the city's defence die */
  raise?: number;
  /** with amount: this much of a skill tree's power (its id) each turn */
  tree?: string;
  /** units: more movement */
  movement?: number;
  /** this much of a resource each turn: a generated resource's id, or 'food' (the Food limit) or 'gold' */
  resource?: string;
  amount?: number;
  /** production each turn (per city; realm: in the capital) */
  production?: number;
  /** ponder power each turn */
  ponder?: number;
  /** a face of this value on the city's defence die */
  defense?: number;
  /** the city's radius grows this much */
  radius?: number;
  /** what it says on the tree */
  text: string;
}
/** Eurekas and Inspirations: a feat of a realm (n of something). */
export type BoostKind = 'cities' | 'coastal' | 'size' | 'works' | 'buildings' | 'wonder' | 'army' | 'explore' | 'met' | 'district' | 'gold' | 'known' | 'government' | 'pantheon' | 'route';
export interface BoostFeat { kind: BoostKind; n: number }

/**
 * Global Effects: a spell in the spellbook. Learned like any discovery, refined like any tech.
 * target: what you click when casting. foeUnit / ownUnit / tile / foeCity / ownCity need a tile you can see;
 * realm and army need nothing (a mass effect).
 */
/** A spell's change to every face of the dice, until a turn (`die`: of this one only; negative: a curse). */
export interface Ward { amount: number; until: number; name: string; die?: DieKind }
export type SpellTarget = 'foeUnit' | 'ownUnit' | 'tile' | 'foeCity' | 'ownCity' | 'realm' | 'army';
export interface SpellDef {
  id: string; name: string; tier: number; target: SpellTarget;
  /** Skill trees: the tree whose spellbook it is in (none: the Knowledge tree's, or the Magic tree's) */
  tree?: string;
  /** what it does, from the effect grammar */
  action: Action;
  /** target 'tile': only a free tile of this land ('food': any tile with a Food resource), and anywhere the caster has explored (not only what it sees now) */
  land?: Terrain | 'food';
  /** resources spent on each cast */
  cost: Record<string, number>;
  /** Holy, Death and Nature: what each cast costs of its own school: mana with that school's shrine in play, otherwise power its tree has gathered toward its research */
  treeCost?: number;
  /** turns before it can be cast again */
  cooldown: number;
  /** foeUnit / ownUnit: also strikes every such unit this many tiles around the target */
  radius: number;
  text: string;
  /** the version editor: a sign picked for it (SPELL_SIGNS in client/spellSigns.ts or PICTURES in client/pictures; a look only) */
  sign?: string;
  /** Spell effects: how it looks when cast (a look only; absent = its tree's) */
  fx?: FxRecipe;
}
/** A realm's refinements of one spell. */
export interface SpellMods { power: number; cheaper: number; radius: number; quicker: number }
export interface SpellCast { spell: string; tile?: number }
export type TechTarget = { unit: string } | { building: string } | { knowledge: string };
export interface TechDef {
  id: string;
  name: string;
  topic: string; // topic key it upgrades
  level: number;
  subject: { unit?: string; building?: string; resource?: string; spell?: string };
  /** unit subjects: action on the unit's dice/movement. building subjects: produce/ponder/cityDefense/cityRadius. resource: produce. */
  action: Action;
  text: string;
}

/** How the hidden knowledge tree is generated: how many tiers deep, and how much sits in each tier. */
export interface TreeShape {
  /** tiers of units and discoveries (2-8; 4 is the standard game) */
  depth: number;
  /** multiplier on units, buildings and discoveries per tier (0.5-3; 1 is the standard game) */
  breadth: number;
}
export const DEFAULT_TREE: TreeShape = { depth: 4, breadth: 1 };
/** the widest anyone may choose (also what "Random" rolls within) */
export const DEPTH_RANGE: [number, number] = [2, 8];
export const BREADTH_RANGE: [number, number] = [0.5, 3];
export const FOOD_RANGE: [number, number] = [0.5, 2];
const clampTo = (v: unknown, [lo, hi]: [number, number], dflt: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };
export function clampTree(t?: Partial<TreeShape>): TreeShape {
  return { depth: Math.round(clampTo(t?.depth ?? DEFAULT_TREE.depth, DEPTH_RANGE, 4)), breadth: Math.round(clampTo(t?.breadth ?? DEFAULT_TREE.breadth, BREADTH_RANGE, 1) * 100) / 100 };
}

/**
 * A start-screen choice: an exact number (a "strong" setting), a range the match rolls inside
 * (a "soft" preset such as standard depth = 3-5), or 'random' (anything in the full range).
 */
export type SettingChoice = number | [number, number] | 'random';
/** Roll a choice into a number inside `full`. `next` is a 0..1 random source; `step` rounds the result. */
export function resolveChoice(c: SettingChoice | undefined, full: [number, number], dflt: number, step: number, next: () => number): number {
  let lo: number, hi: number;
  if (c === undefined) return dflt;
  if (c === 'random') [lo, hi] = full;
  else if (Array.isArray(c)) [lo, hi] = [Math.min(c[0], c[1]), Math.max(c[0], c[1])];
  else return Math.round(clampTo(c, full, dflt) / step) * step;
  lo = clampTo(lo, full, full[0]); hi = clampTo(hi, full, full[1]);
  const n = Math.round((hi - lo) / step);
  return Math.round((lo + Math.floor(next() * (n + 1)) * step) * 100) / 100;
}
export function isChoice(c: unknown): c is SettingChoice {
  return c === 'random' || (typeof c === 'number' && Number.isFinite(c)) || (Array.isArray(c) && c.length === 2 && c.every(x => typeof x === 'number' && Number.isFinite(x)));
}

/**
 * Optional mechanics, each switched on or off from the start menu (On / Off / Random).
 * A mechanic that is off must leave no trace: no content, no rules, no UI. Add new ones here.
 */
export interface Mechanics {
  /** Food: one universal resource that limits cities + units (off = the old supply limit) */
  food: boolean;
  /** Fog of war: you see only what your units and cities see (off = the whole map is open from the start) */
  fog: boolean;
  /** Diplomacy: realms can offer each other peace for a number of turns (no attacks either way) */
  peace: boolean;
  /** Diplomacy: realms can trade generated resources */
  trade: boolean;
  /** Diplomacy: realms can trade discoveries (knowledge) */
  lore: boolean;
  /** Turn order: players act one after another (off = everyone plans at once, orders resolve together) */
  sequential: boolean;
  /** Moves at once (only with turn-by-turn): a move order is carried out as soon as it is given, not when the turn ends */
  instantMoves: boolean;
  /** One Power die: each unit has a single die it rolls both to attack and to defend (one strength, as in Civ 5) */
  onePower: boolean;
  /** Terrain defence: a unit defending on hills, forest or jungle is 25% stronger */
  terrainDefense: boolean;
  /** Flanking: an attacker is 10% stronger for each other unit of its realm next to its target */
  flanking: boolean;
  /** Fortifying: a land unit that holds still and does not attack for a round digs in: 25% stronger defending, 50% after two rounds */
  fortifying: boolean;
  /** Experience and promotions: units gain experience in battle and, at 10, 30, 60, 100... points, a promotion of their owner's choosing */
  promotions: boolean;
  /** Great Generals: a realm's battles earn Great Generals; a general rides with one of its units, and its units within 2 tiles of it fight 15% stronger */
  generals: boolean;
  /** Health battles (only with turn-by-turn): units and cities have health; a blow does attack roll minus defense roll */
  health: boolean;
  /** Real time: like simultaneous turns, but each turn resolves on a timer (never together with turn by turn) */
  realtime: boolean;
  /** Victory: Conquest. A fallen capital ends its realm; take every capital (off: the capital moves to another city, a realm ends with its last city) */
  winConquest: boolean;
  /** Victory: Dominion. Hold this share of all land for a number of rounds */
  winDominion: boolean;
  /** Victory: Score. When the turn limit is reached, the highest score wins */
  winScore: boolean;
  /** Roaming monsters on land, at sea, and on both: neutral beasts that wander near their lairs and attack nearby units */
  monstersLand: boolean;
  monstersWater: boolean;
  monstersAmphibious: boolean;
  /** Visible knowledge tree: every discovery, and what leads to it, is shown from the start */
  openTree: boolean;
  /** Science (only with the visible tree): instead of pondering topics, pick any discovery as a goal; research works toward it step by step */
  science: boolean;
  /** Global Effects: spells learned like discoveries; cast from the spellbook for resources, on a tile or on the whole realm */
  spells: boolean;
  /** Buildings outside cities: cities raise works on the tiles of their land (mines, farms, forts, towers...) */
  works: boolean;
  /** Seasons: spring, summer, autumn and winter turn in a cycle; only abilities that name a season care */
  seasons: boolean;
  /** Wonders: great buildings, each of which only one city in the world can raise */
  wonders: boolean;
  /** Culture tree: a second knowledge tree, pondered or researched with culture (abilities, buildings, new policies) */
  cultureTree: boolean;
  /** Population: cities grow in size from Food; each citizen works a tile (food, production) or a building (a specialist: ponder power) */
  population: boolean;
  /** Draft mode: before turn 1 the match deals 5-8 mechanics as cards; the deal decides which of the pool are on */
  draft: boolean;
  /** Two worlds: a second map beside the first, with its own terrain and monsters, joined only by portals */
  twoWorlds: boolean;
  /** Action points: a shared pool of orders each turn; every unit that moves or founds spends one */
  actionPoints: boolean;
  /** Ranged attacks (only with turn-by-turn): ranged units, and cities with walls, shoot at foes a few tiles away; the target cannot strike back */
  ranged: boolean;
  /** Ruins: one-time sites on the map; a unit that enters one finds a reward, or springs a trap */
  ruins: boolean;
  /** Magic tree: a third knowledge tree, pondered or researched with magic; spells come from it */
  magicTree: boolean;
  /** Production: every city has a production amplifier (100% to start) that multiplies what it builds each turn; raised by the amplify verb */
  production: boolean;
  /** Social policies: realms earn culture and spend it on policies in themed branches; finishing a branch grants its crown */
  policies: boolean;
  /** Governments: a realm picks a government (its bonus, and slots for military, economic, diplomatic and wildcard cards) and fills the slots with policy cards it can swap */
  governments: boolean;
  /** Gold: cities make gold; units and buildings cost gold upkeep; gold buys units, buildings and tiles outright */
  gold: boolean;
  /** Housing (needs Population): each city houses only so many citizens; growth slows near the cap and stops at it; water, buildings and works raise it */
  housing: boolean;
  /** Amenities: cities need amenities as they grow (from resources, buildings, wonders and abilities); a surplus speeds production, a shortfall slows it and stalls growth */
  amenities: boolean;
  /** Natural wonders: rare landmark tiles no unit can enter; the first realm to come near one is rewarded, and cities whose land holds or borders one gain from it */
  naturalWonders: boolean;
  /** Support units: some units are support units (medics, rams, towers, observers) that join a combat unit, move with it and lend it their abilities; they cannot attack, and alone they are captured */
  support: boolean;
  /** Civics as choices: now and then a realm faces a civic decision between two lasting options; each pick moves it along ideology axes, whose poles bring their own effects */
  civics: boolean;
  /** Characters and family tree: each realm has a ruler with stats and traits who marries, has children, ages and dies; an heir takes the throne, better or worse */
  characters: boolean;
  /** Siege engines: some units can only attack cities (and the units inside them), never units in the field, and roll higher against cities */
  siegeEngines: boolean;
  /** Learn in order: nothing can be learned (found, researched, traded, stolen) before everything its effect names is known */
  strictOrder: boolean;
  /** Taken cities: a city that falls is destroyed (on) instead of changing hands (off, the standard game) */
  razeCities: boolean;
  /** Neighbourhood: buildings and works gain from the tiles next to them (a kind of land, other works, a city) */
  neighbourhood: boolean;
  /** Victory: Hold the centre. Hold the marked centre tile for a number of rounds */
  winCentre: boolean;
  /** Victory: Food surplus. Keep this much spare Food for a number of rounds (needs Food) */
  winFood: boolean;
  /** Victory: Resource stockpile. Hold this many resources in total */
  winStock: boolean;
  /** City cap: a realm with this many cities can no longer build settlers */
  cityCap: boolean;
  /** Growing settler price: each city you have makes a settler cost more */
  settlerCost: boolean;
  /** Starting units: every realm begins with a few units beside its capital (the same kinds for all, rolled from the tree's early fighters) */
  startUnits: boolean;
  /** Basic units: a few kinds of unit every realm can build from the start without any discovery, like the settler */
  basicUnits: boolean;
  /** Wide empires learn slower: every city past the first makes each discovery cost more thought or research */
  wideCost: boolean;
  /** Start with a settler: realms begin with a settler (and any starting units) and found their capital themselves */
  settlerStart: boolean;
  /** Victory: Science. Know this share of the knowledge tree */
  winScience: boolean;
  /** Victory: Culture (needs Social policies). Complete this many policy branches */
  winCulture: boolean;
  /** Victory: Diplomacy (needs Peace treaties). Be at peace with every other realm for a number of rounds */
  winDiplo: boolean;
  /** Victory: Religion (needs Religion). Your religion is followed by most cities of every realm, as in Civ 6 */
  winReligion: boolean;
  /** Even eras: every tier of the knowledge tree holds about as many discoveries (new ideas fill the thin upper tiers) */
  evenEras: boolean;
  /** Strategic resources: units no longer use up resources; each source of a resource supports a few units that need it, while they live */
  strategic: boolean;
  /** Several unlocks a discovery: discoveries of a tier are bundled in twos or threes; learning one learns them all */
  bundles: boolean;
  /** Empire-wide happiness: one realm-wide mood from luxuries and wonders against the weight of cities; unhappy realms slow, happy ones build up to golden ages */
  happiness: boolean;
  /** Trade routes: a city sends a caravan to another city (its own or a friendly realm's), which yields gold or production every turn for a while */
  tradeRoutes: boolean;
  /** Workers: works are raised by Worker units on the spot, not built by cities */
  workers: boolean;
  /** Great people: a realm gathers points toward scholars, architects, merchants and artists, each used once for a burst */
  greatPeople: boolean;
  /** Religion: faith buys a pantheon and then a religion of your own, which spreads from city to city */
  religion: boolean;
  /** City-states: small one-city realms that never expand; gifts win their friendship, and friends and allies gain from them */
  cityStates: boolean;
  /** A world congress: the Diplomacy victory only counts once a realm knows a discovery of the last third of the tree */
  worldCongress: boolean;
  /** Steep growth: each citizen takes more Food than the last (15, 22, 30, 40, 51: a steep curve), and Food left over when a city grows is kept */
  civGrowth: boolean;
  /** Civ 5 food (with Population): no realm Food limit; cities feed themselves, a Settler takes the surplus, units past supply slow production */
  civFood: boolean;
  /** Civ 5 tech tree (with Civ 5 tech costs): the 74 techs of Civ 5, each in its place, with its prerequisites, cost and unlocks */
  civTree: boolean;
  /** Civ 5 tech yields (with the Civ 5 tech tree and improvements): Civil Service and Fertilizer farms, Economics trading posts, Steam Power lumber mills */
  civTechYields: boolean;
  /** Embarking (with the Civ 5 tech tree): Optics lets land units move on the water, weak and unable to attack */
  civEmbark: boolean;
  /** Roads and railroads (with the Civ 5 tech tree and Workers): faster moves, and Gold from cities joined to the capital */
  civRoads: boolean;
  /** Civ 5 worker actions (with the Civ 5 tech tree and Workers): pastures, plantations, camps, quarries and oil wells on resources, and clearing forest, jungle and marsh */
  civWorkerActions: boolean;
  /** Civ 5 upkeep (with Gold): a few units are free, and each unit past them costs a little more, rising over the turns */
  civUpkeep: boolean;
  /** Civ 5 deficit (with Gold): an empty treasury takes its shortfall from Science (or culture); units are disbanded only after several turns in debt */
  civDeficit: boolean;
  /** Civ 5 agreements (with the Civ 5 tech tree and diplomacy): Open Borders (Writing), Research Agreements (Philosophy) and Defensive Pacts (Chivalry) */
  civPacts: boolean;
  /** Growing borders: each city gathers culture of its own and claims one more tile at a time, out to 3 tiles away */
  borderGrowth: boolean;
  /** Kinds of land: grassland, plains, tundra, snow, jungle, marsh, flood plains, oases, coast and ocean, each with its own yields */
  civTerrain: boolean;
  /** Strength battles (with Health): 100 health, and damage on both sides from the ratio of the two strengths, as in the empire-building classics */
  civCombat: boolean;
  /** Civ 5 roster (with Strength battles): the army becomes a fixed roster by era with that game's strengths, ranges, moves, costs, strategic resources and class bonuses (own names) */
  civUnits: boolean;
  /** Civ 5 tech tree (with Science): Civ 5's tech costs by era, science from citizens (1 each, 3 in the capital), and no refinements */
  civTech: boolean;
  /** Civ 5 buildings: the cities' buildings become a fixed set by era with Civ 5's roles and numbers */
  civBuildings: boolean;
  /** Civ 5 improvements (with works): Farm, Mine, Lumber Mill, Trading Post and Fort, adding to the yield of the tile they stand on */
  civWorks: boolean;
  /** Civ 5 domination (with Conquest): a taken capital is just a city; a realm ends with its last city; win by holding every original capital */
  civDomination: boolean;
  /** Civ 5 wonders (with wonders): the world wonders become a fixed set by era with Civ 5's roles */
  civWonders: boolean;
  /** Civ 5 pace: Civilization V's own costs: a Settler 106 production (every unit and building scaled with it), a caravan 75, research about 3 times dearer */
  civPace: boolean;
  // ---- Civilization VI (each its own option; the Civilization 6 mode turns them on)
  /** Civ 6 tech tree (with Civ 5 tech costs, the research rules it shares): the techs of Civ 6, each in its place, with its prerequisites, cost and unlocks */
  civ6Tree: boolean;
  /** Civ 6 roster (with Strength battles): the army becomes Civ 6's roster by era (own names), support units included when they are on */
  civ6Units: boolean;
  /** Civ 6 combat (with Strength battles): damage from the difference of the strengths, 30 × e^(difference / 25) */
  civ6Combat: boolean;
  /** Civ 6 buildings: the cities' buildings become Civ 6's set, each in its district when Districts are on */
  civ6Buildings: boolean;
  /** Civ 6 wonders (with wonders): the world wonders become Civ 6's set, each with the tile it needs */
  civ6Wonders: boolean;
  /** Districts (with Population): cities build specialty districts on tiles of their land, which earn adjacency bonuses; buildings stand in their district; districts are capped by population */
  districts: boolean;
  builderCharges: boolean;
  boosts: boolean;
  civ6Civics: boolean;
  civ6Governments: boolean;
  loyalty: boolean;
  governors: boolean;
  ages: boolean;
  envoys: boolean;
  grievances: boolean;
  /** Corps and armies: two or three units of a type join into one stronger unit */
  corps: boolean;
  /** Trader roads (with Trade routes): each new trade route lays a road over land between its cities */
  traderRoads: boolean;
  /** Wonders on tiles (with Civ 6 wonders): each wonder stands on a tile of its city's land that fits it */
  tileWonders: boolean;
  /** Religious units and theological combat (with Religion): faith buys Missionaries and Apostles, which spread religion and fight each other */
  theology: boolean;
  /** Natural disasters: storms, floods and eruptions strike now and then (intensity 1-4); floods and eruptions leave richer land */
  disasters: boolean;
  /** Climate change (with Natural disasters): industry's emissions pass seven phases; disasters come oftener and the seas rise */
  climate: boolean;
  alliances: boolean;
  emergencies: boolean;
  /** Civilians stack: a settler or worker may share a tile with one of its realm's fighters, which guards it; alone, an enemy fighter that moves onto it captures it */
  civilians: boolean;
  /** Starter tree (a Prebuilt skill): the knowledge tree becomes 12 hand-made discoveries in four tiers, one unlock each */
  starterTree: boolean;
  /** Victory: Wonder. The Great Library, a costly one-of-a-kind wonder, wins the match for the realm that finishes it; rivals hear when anyone starts it */
  winWonder: boolean;
  /** Holy, Death and Nature (a Prebuilt skill): the knowledge tree goes; three hand-made trees (Holy, Death, Nature), each researched with its own power, which only buildings, units and discoveries make (cities none) */
  schoolTrees: boolean;
  /** Move, then shoot (only with Ranged attacks and Moves at once): a ranged unit with moves left may still shoot after moving, as a melee unit attacks after moving; the shot ends its turn */
  shootAfterMove: boolean;
  /** Class bonuses with dice (Starter army, dice battles): a unit's bonuses against classes and cities (+100% vs mounted) scale its roll */
  diceClassBonus: boolean;
  /** Bot personalities: each AI realm rolls a leaning at the start (warlord, builder, expander or scholar), a favourite tree and its own tastes, which weight what it builds and researches (off = every bot plays the same way) */
  botPersonalities: boolean;
  /** Unit vision (only with fog of war): a unit type with its own `vision` sees that many tiles around it (off = every unit sees the standard radius) */
  unitVision: boolean;
  /** Stone: stone lies on some land tiles, drawn on the map; each one in a city's territory gives that city +1 production */
  stone: boolean;
  /** Altar of Nature (a map resource, with Holy, Death and Nature): each one in a city's territory gives its realm +1 Nature a turn */
  altarNature: boolean;
  /** Altar of Death (a map resource, with Holy, Death and Nature): each one in a city's territory gives its realm +1 Death a turn */
  altarDeath: boolean;
  /** Altar of Holiness (a map resource, with Holy, Death and Nature): each one in a city's territory gives its realm +1 Holy a turn */
  altarHoly: boolean;
  /** Hill and Mountain defence (dice battles; on in the Holy, Death and Nature mode): a unit defending on a hill sets aside the weakest face of its defence die; on a mountain it also gets +1 to the roll */
  highGround: boolean;
  /** Name your cities: a player types the name of each city they found (the rolled name is offered); bots keep rolled names */
  cityNames: boolean;
  /** Mana: units may hold mana, spent by their abilities and regained each turn (how much, which units and which abilities: the Mana settings, and each unit and ability in a set) */
  unitMana: boolean;
  /** Unit levels: units gain experience from kills and rise in levels, each level giving what its kind's level progression says (stats allowed in the match, or a new ability) */
  unitLevels: boolean;
  /** Unit levels: on a level-up the owner picks one of the level's gains (off: the first one is taken) */
  levelChoice: boolean;
  /** Unit levels: every unit with levels gains experience whenever any unit of its realm kills (off: only the killer) */
  levelShared: boolean;
  /** Nature Shrine (a map resource, with Holy, Death and Nature and the spellbook): each one in a city's territory gives its realm +2 Nature mana a turn, and Nature spells cost Nature mana (off = they cost the power their tree has gathered) */
  shrineNature: boolean;
  /** Death Shrine (a map resource, with Holy, Death and Nature and the spellbook): each one in a city's territory gives its realm +2 Death mana a turn, and Death spells cost Death mana (off = they cost the power their tree has gathered) */
  shrineDeath: boolean;
  /** Holy Shrine (a map resource, with Holy, Death and Nature and the spellbook): each one in a city's territory gives its realm +2 Holy mana a turn, and Holy spells cost Holy mana (off = they cost the power their tree has gathered) */
  shrineHoly: boolean;
  /** Dynasties of Holy, Death and Nature (with their spellbook): every realm has a king or queen with seven numbers (knowledge and mana of each school, production in the capital) and two traits from birth; rulers and heirs marry one of three suitors, and the eldest child inherits */
  schoolDynasty: boolean;
}
/** Civ 5 roster: barbarians and cities are on the generated scale; on the roster's scale they are this much stronger. */
export const CIV_SCALE = 2.5;
export const DEFAULT_MECHANICS: Mechanics = {
  food: true, fog: true, peace: false, trade: false, lore: false, sequential: false, health: false, realtime: false,
  winConquest: true, winDominion: false, winScore: false, winCentre: false, winFood: false, winStock: false,
  monstersLand: false, monstersWater: false, monstersAmphibious: false,
  openTree: false, science: false, spells: false,
  works: false, neighbourhood: false, razeCities: false, strictOrder: false, policies: false, seasons: false, wonders: false, production: false, cultureTree: false, magicTree: false, population: false, ruins: false, actionPoints: false, twoWorlds: false, draft: false, ranged: false, governments: false, gold: false, housing: false, amenities: false, naturalWonders: false, support: false, civics: false, characters: false, siegeEngines: false,
  cityCap: false, settlerCost: false, startUnits: false, basicUnits: false, wideCost: false, settlerStart: false, winScience: false, winCulture: false, winDiplo: false, evenEras: false, strategic: false, bundles: false, happiness: false, tradeRoutes: false, workers: false, greatPeople: false, religion: false, cityStates: false, worldCongress: false, civGrowth: false, borderGrowth: false, civTerrain: false, civCombat: false, civUnits: false, civTech: false, civBuildings: false, civWorks: false, civDomination: false, civWonders: false, civPace: false, civ6Tree: false, civ6Units: false, civ6Combat: false, civ6Buildings: false, civ6Wonders: false, districts: false, builderCharges: false, boosts: false, civ6Civics: false, civ6Governments: false, loyalty: false, governors: false, ages: false, envoys: false, grievances: false, alliances: false, emergencies: false, corps: false, traderRoads: false, tileWonders: false, winReligion: false, theology: false, disasters: false, climate: false, civFood: false, civTree: false, civTechYields: false, civEmbark: false, civRoads: false, civWorkerActions: false, civPacts: false, civUpkeep: false, civDeficit: false, instantMoves: false, onePower: false, terrainDefense: false, flanking: false, fortifying: false, promotions: false, generals: false, civilians: false, starterTree: false, winWonder: false, diceClassBonus: false, schoolTrees: false,
  shootAfterMove: false, botPersonalities: true, unitVision: true, stone: false, altarNature: false, altarDeath: false, altarHoly: false, cityNames: false, highGround: false, unitMana: false, unitLevels: false, levelChoice: false, levelShared: false, shrineNature: false, shrineDeath: false, shrineHoly: false, schoolDynasty: false,
};
export const MONSTER_IDS = ['monstersLand', 'monstersWater', 'monstersAmphibious'] as const;
/** Roaming monsters: how many lairs per 100 tiles of their kind of ground, and how strong (the tier of the beasts). */
export const MONSTER_DENSITY_RANGE: [number, number] = [0.5, 6];
export const MONSTER_STRENGTH_RANGE: [number, number] = [1, 5];
export interface MonsterSettings { density: number; strength: number }
export const DEFAULT_MONSTERS: MonsterSettings = { density: 2, strength: 2 };
export const WIN_IDS = ['winConquest', 'winDominion', 'winScore', 'winCentre', 'winFood', 'winStock', 'winScience', 'winCulture', 'winDiplo', 'winReligion', 'winWonder'] as const;
/** Victory numbers: ranges for the start menu. */
export const DOMINION_RANGE: [number, number] = [30, 80]; // % of land
export const HOLD_RANGE: [number, number] = [3, 30]; // rounds to hold dominion / the centre / a Food surplus
export const SCORE_TURNS_RANGE: [number, number] = [40, 500];
export const SURPLUS_RANGE: [number, number] = [5, 40];
export const STOCK_RANGE: [number, number] = [100, 2000];
export const SCIENCE_PCT_RANGE: [number, number] = [50, 100]; // % of the knowledge tree
export const CULTURE_BRANCHES_RANGE: [number, number] = [1, 7];
export const DIPLO_TURNS_RANGE: [number, number] = [10, 100]; // rounds of peace with all
/** Expansion: the city cap, the settler price growth (% of the base price per city past the first), and how many starting units. */
export const CITY_CAP_RANGE: [number, number] = [1, 15];
export const SETTLER_GROWTH_RANGE: [number, number] = [10, 100];
export const START_UNITS_RANGE: [number, number] = [1, 5];
export const BASIC_UNITS_RANGE: [number, number] = [1, 4];
export const WIDE_COST_RANGE: [number, number] = [1, 20];
export const STRATEGIC_RANGE: [number, number] = [1, 6]; // units per source
export const CITY_STATES_RANGE: [number, number] = [1, 12]; // how many
export const FREE_UNITS_RANGE: [number, number] = [0, 6]; // Civ 5 upkeep: units free of gold upkeep
/** Natural disasters: how fierce (as Civ 6's disaster intensity 1-4) */
export const DISASTER_RANGE: [number, number] = [1, 4];
/** Stone: how much stone the map gets, as a multiple of the standard (about one land tile in 12) */
export const STONE_RANGE: [number, number] = [0.2, 3];
/** Map resources (Stone, the Altars): how much of each the map gets, as a multiple of its standard */
export const MAP_RESOURCE_RANGE = STONE_RANGE;
/** Mana: the most mana a unit holds, the mana it regains each turn, the share (%) of unit kinds with mana, and the share (%) of their abilities that cost mana */
export const MANA_POOL_RANGE: [number, number] = [1, 20];
export const MANA_REGEN_RANGE: [number, number] = [0, 10];
export const MANA_UNITS_RANGE: [number, number] = [0, 100];
export const MANA_COSTS_RANGE: [number, number] = [0, 100];
/** Unit levels: the share (%) of unit kinds with levels, the most levels a unit reaches, and the kills a level takes */
export const LEVEL_UNITS_RANGE: [number, number] = [0, 100];
export const LEVEL_MAX_RANGE: [number, number] = [1, 10];
export const LEVEL_KILLS_RANGE: [number, number] = [1, 8];
/** Dynasties of Holy, Death and Nature: how many points of a ruler's number give +1, and the turns until new suitors come */
export const DYNASTY_POINTS_RANGE: [number, number] = [1, 10];
export const SUITOR_WAIT_RANGE: [number, number] = [1, 20];
export interface ExpansionSettings { cityCap: number; settlerGrowth: number; startUnits: number; basicUnits: number; wideCost: number; strategic: number; cityStates: number; freeUnits: number; disasters: number; stone: number; altarNature: number; altarDeath: number; altarHoly: number; manaPool: number; manaRegen: number; manaUnits: number; manaCosts: number; levelUnits: number; levelMax: number; levelKills: number; shrineNature: number; shrineDeath: number; shrineHoly: number; dynastyPoints: number; suitorWait: number }
export const DEFAULT_EXPANSION: ExpansionSettings = { cityCap: 5, settlerGrowth: 30, startUnits: 2, basicUnits: 1, wideCost: 5, strategic: 2, cityStates: 4, freeUnits: 2, disasters: 2, stone: 1, altarNature: 1, altarDeath: 1, altarHoly: 1, manaPool: 6, manaRegen: 1, manaUnits: 100, manaCosts: 50, levelUnits: 100, levelMax: 5, levelKills: 2, shrineNature: 1, shrineDeath: 1, shrineHoly: 1, dynastyPoints: 3, suitorWait: 5 };
/**
 * Core rule numbers that each mode (preset) and the start menu may set for a match. A key here is a number in
 * GameSettings; left unset it keeps its standard value (DEFAULT_RULES). To make another core number settable
 * (such as cityBaseProduction), add it to RULE_KEYS, DEFAULT_RULES and RULE_RANGES, and give it a row in SETTINGS.
 */
export const RULE_KEYS = ['foodPerCity', 'foodPerDeposit', 'buildingSlots'] as const;
export type RuleKey = typeof RULE_KEYS[number];
export type RuleSettings = Pick<GameSettings, RuleKey>;
export const DEFAULT_RULES: RuleSettings = { foodPerCity: 2, foodPerDeposit: 2, buildingSlots: 4 };
export const RULE_RANGES: Record<RuleKey, [number, number]> = { foodPerCity: [0, 8], foodPerDeposit: [0, 6], buildingSlots: [1, 10] };
export interface VictorySettings { dominionPct: number; holdTurns: number; scoreTurns: number; foodSurplus: number; stockpile: number; /** Science victory only */ sciencePct?: number; /** Culture victory only */ cultureBranches?: number; /** Diplomacy victory only */ diploTurns?: number }
export const DEFAULT_VICTORY: Required<VictorySettings> = { dominionPct: 50, holdTurns: 10, scoreTurns: 150, foodSurplus: 20, stockpile: 500, sciencePct: 90, cultureBranches: 5, diploTurns: 40 };
/** Real time: seconds between turns. */
export const TICK_RANGE: [number, number] = [5, 30];
/** Health battles: base health of units and cities. */
export const UNIT_HP = 8;
export const CITY_HP = 12;
/** How long a peace deal may last, in turns. */
export const PEACE_TURNS: [number, number] = [3, 20];
/** What one side of a deal hands over. */
export interface DealTerms { resources?: Record<string, number>; knowledge?: string[] }
/** An offer between two realms. Made in one turn, answered in a later one; it lapses after `expires`. */
/** Civ 5 agreements: open borders, a research agreement, a defensive pact. */
export type PactKind = 'borders' | 'research' | 'defense' | 'alliance';
/** An agreement in force between two realms, until a turn. A research agreement pays out when it ends. */
export interface Pact { kind: PactKind; a: number; b: number; until: number; /** Alliances: the turn it was first signed (renewals keep it) */ since?: number }
export interface Deal { id: number; from: number; to: number; peace?: number; pact?: PactKind; give: DealTerms; take: DealTerms; made: number; expires: number }
/** A past offer and what became of it. */
export interface DealRecord { id: number; from: number; to: number; text: string; made: number; closed: number; outcome: 'accepted' | 'declined' | 'fell through' | 'lapsed'; why?: string }
/** Diplomacy orders: make an offer, or answer one made to you. */
export type DiploOrder =
  | { kind: 'offer'; to: number; peace?: number; pact?: PactKind; give?: DealTerms; take?: DealTerms }
  | { kind: 'accept'; deal: number }
  | { kind: 'decline'; deal: number };
export const MECHANIC_IDS = Object.keys(DEFAULT_MECHANICS) as (keyof Mechanics)[];
/** A start-menu toggle: on, off, or rolled from the seed. */
export type ToggleChoice = boolean | 'random';
export const isToggle = (c: unknown): c is ToggleChoice => c === true || c === false || c === 'random';

export interface Content {
  /** optional mechanics it was generated with */
  mechanics?: Mechanics;
  /** the tree shape it was generated with */
  tree?: TreeShape;
  resources: Record<string, ResourceDef>;
  units: Record<string, UnitTypeDef>;
  buildings: Record<string, BuildingDef>;
  effects: Record<string, Effect>;
  knowledge: Record<string, KnowledgeDef>;
  techs: Record<string, TechDef[]>; // by topic key
  /** Global Effects: every spell in the match */
  spells?: Record<string, SpellDef>;
  /** Buildings outside cities: every work in the match */
  works?: Record<string, WorkDef>;
  /** Social policies: branches and the policies in them */
  policies?: { branches: Record<string, BranchDef>; policies: Record<string, PolicyDef> };
  /** Civics: the decisions, and each pole's two effects (poles[axis][pole] = [at 3, at 6]) */
  civics?: { civics: Record<string, CivicDef>; poles: [string, string][][] };
  /** Characters: the traits a ruler may have (each one an effect held while that ruler reigns), and names for people and houses */
  characters?: { traits: Record<string, TraitDef>; names: string[]; houses: string[] };
  /** Natural wonders: each one's name, the building it lends to nearby cities, and what the first realm to find it gains (an effect) */
  naturalWonders?: Record<string, { id: string; name: string; building: string; find: string; findText: string }>;
  /** Governments: the governments and the policy cards */
  governments?: { governments: Record<string, GovernmentDef>; cards: Record<string, CardDef> };
  /** Districts: the kinds of district */
  districts?: Record<string, DistrictDef>;
  /** terrain → resources that terrain can yield */
  terrainResources: Record<Terrain, string[]>;
  settler: string; // unit id of the base settler
  cityDefense: Die;
}

// ---------------- game state ----------------
export type Topic = string; // 'everything' | 'terrain:forest' | 'unit:u3' | 'building:b2' | 'knowledge:k5'

export interface UpgradeLog {
  topic: Topic;
  level: number;
  name: string;
  text: string;
  turn: number;
  subject: { unit?: string; building?: string; resource?: string; spell?: string };
  /** concrete changes, e.g. "Attack face 3 → 5" */
  changes: string[];
}

export interface PonderMod { amount: number; until: number; source: string } // until 0 = permanent

export interface PonderState {
  progress: number;
  /** pre-rolled hidden result: knowledge id or 'tech:<topic>:<level>' or 'none' */
  result: string;
  threshold: number;
}

export interface PlayerState {
  /** Earned discovery rewards still waiting for a legal city or adjacent tile. */
  pendingDiscoveryUnits?: string[];
  /** Grievances: what this realm holds against each other realm */
  grievances?: Record<number, number>;
  /** Golden and dark ages: era score this era, the age the realm is in, and the moments already counted */
  age?: { score: number; kind: 'normal' | 'golden' | 'dark' | 'heroic'; seen: string[] };
  /** Governors: each appointed governor's rank, the city it was sent to, and the round it got there */
  governors?: Partial<Record<'builder' | 'steward' | 'envoy' | 'warden' | 'tutor' | 'treasurer' | 'abbot', { rank: number; city?: number; since?: number }>>;
  /** Eurekas and Inspirations: discoveries whose feat this realm has done (each 40% cheaper) */
  boosted?: string[];
  /** Start with a settler: true until this realm founds its first city (it is not ended, nor starved, meanwhile) */
  /** Empire-wide happiness: golden-age points stored, ages had so far, and the turn the current golden age ends */
  golden?: { points: number; ages: number; until?: number };
  /** Great people: points gathered toward each kind, how many were born, and those waiting to be used */
  greats?: { points: Record<GreatKind, number>; born: number; waiting: GreatKind[] };
  /** Great Generals: points from battle toward the next general, and how many have been earned */
  generals?: { points: number; born: number };
  /** Religion: faith stored, the pantheon's gift, the religion's gift once founded, and its holy city */
  faith?: { amount: number; pantheon?: Gift; founder?: Gift; holy?: number };
  /** City-states: this is one; its kind, every realm's influence with it, and its ally */
  minor?: { kind: MinorKind; influence: Record<number, number>; ally?: number; /** realms at war with it, and the turn it offers peace */ foes?: Record<number, number>; /** Envoys: each realm's envoys here */ envoys?: Record<number, number> };
  settling?: boolean;
  id: number;
  name: string;
  color: string;
  alive: boolean;
  isAI: boolean;
  known: string[]; // knowledge ids
  resources: Record<string, number>; // stockpile of known resources (Food is a limit, not stored here)
  /** temporary and permanent Food limit changes (harvest, spoil, tribute, techs) */
  foodMods?: PonderMod[];
  ponder: Record<Topic, PonderState>;
  /** the one topic this player is pondering */
  ponderTopic: Topic;
  /** temporary and permanent ponder power changes from triggered effects and techs */
  ponderMods: PonderMod[];
  /** where and when each known item was found */
  found: Record<string, { from: Topic; turn: number }>;
  upgrades: UpgradeLog[];
  /** enemy unit types this player has pondered: their abilities are known */
  studied: string[];
  techLevels: Record<Topic, number>;
  /** per-player modified unit dice (tech upgrades) */
  unitMods: Record<string, { attack: Die; defense: Die; movement: number; domain?: Domain }>;
  globalEffects: string[];
  /** faces seen per unit type: list of face indexes seen, for both dice */
  seenFaces: Record<string, { attack: number[]; defense: number[] }>;
  seenUnitTypes: string[];
  explored: boolean[]; // tiles ever seen
  /** victory progress: consecutive rounds holding dominion / the centre / a Food surplus; acclaim adds to score */
  winTurns?: { dominion: number; centre: number; food: number; diplo?: number };
  acclaim?: number;
  /** Wonder victory: an ability with the winMatch verb fired for this realm; why it wins, in words */
  triumph?: string;
  /** Science: the discovery (or refinement) the realm works toward, and the research gathered for the current step */
  research?: { target: string; progress: number };
  /** Social policies: culture stored, and what was adopted ('branch:<id>' opens a branch; policy ids; 'crown:<id>' for finished branches) */
  culture?: number;
  policies?: string[];
  /** Governments: the government in power, the cards in its slots (one per slot, in slot order), and the turn it was taken */
  government?: string;
  cards?: string[];
  governedSince?: number;
  /** Gold: the treasury */
  gold?: number;
  /** Civ 5 deficit: rounds in a row the realm could not pay its upkeep */
  debtTurns?: number;
  /** Characters: the reigning ruler (a character id) and the realm's ruling house */
  ruler?: number;
  house?: string;
  /** Dynasties of Holy, Death and Nature: the suitors waiting for the ruler's or the heir's answer, by the id of whoever may marry; none until turn `next` after all three were turned down */
  suits?: Record<number, { offers: Suitor[]; next?: number }>;
  /** Civics: the option picked in each decision so far, and where the realm stands on each axis */
  civics?: { chosen: Record<string, 0 | 1>; axes: number[] };
  /** Trees: pondering or research in each tree besides Knowledge, by tree id (the Knowledge tree uses the fields above) */
  lanes?: Record<string, LaneState>;
  /** Global Effects: refinements per spell, and the turn each spell is ready again */
  spellMods?: Record<string, SpellMods>;
  spellReady?: Record<string, number>;
  /** Holy, Death and Nature Shrines: the mana held of each school (by its tree), spent on that school's spells */
  schoolMana?: Record<string, number>;
  /** the Wilds: the neutral owner of roaming monsters (never alive, never plays) */
  wild?: boolean;
  truces: Record<number, number>; // other player id → turn truce ends
  /** realms this one has met (seen a unit or city of, or dealt with); only kept when diplomacy is in play */
  met?: number[];
  truceCooldown: Record<number, number>; // other player id → first turn a new truce may start
  /** topics that recently yielded nothing (shown to the player; cleared when knowledge grows a tier) */
  barren: Topic[];
  eliminatedTurn?: number;
  /** discoveries lost for a while (forget) */
  forgotten?: { k: string; until: number }[];
  /** you see foes' builds and topics until this turn (predict) */
  foresightUntil?: number;
}

export interface Unit {
  id: number;
  owner: number;
  type: string;
  tile: number;
  attack: Die;
  defense: Die;
  movement: number;
  tempMove: number; // bonus this turn only
  shield: number;
  startTile: number; // tile at start of current turn
  moved: boolean; // moved during the last resolution
  domain: Domain;
  /** id of the friendly water unit carrying this one */
  carriedBy?: number;
  /** carrier at the start of the turn (to fall back onto) */
  startCarrier?: number;
  /** techs applied to this unit (names), for display */
  upgrades: number;
  /** Blessings and curses on it (the blessAll and curseFoes spells): each has changed every face of its dice by this much, until this turn; its ranged die is changed as it is rolled (shotDie) */
  wards?: Ward[];
  /** summoned: disappears at the start of this turn */
  expires?: number;
  /** Fog of war: blinded until this turn (sees only its own tile) */
  /** Health battles: current health (missing = full) */
  hp?: number;
  /** Mana: the mana it holds now (missing = full) */
  mana?: number;
  /** Unit levels: experience (kills counted), the level reached, what the levels gave, and the abilities they taught */
  levelXp?: number;
  level?: number;
  levelGains?: Partial<Record<LevelStat, number>>;
  skills?: string[];
  blindUntil?: number;
  /** a split copy: cannot split again */
  noSplit?: boolean;
  /** has already cheated death by teleporting (works once) */
  teleported?: boolean;
  /** Promotions: experience gained in battle, and the promotions taken */
  xp?: number;
  promos?: string[];
  /** Great Generals: a general rides with this unit */
  general?: boolean;
  /** Fortifying: rounds dug in (0-2) */
  fortified?: number;
  /** Fortifying: it attacked this round (so it does not dig in) */
  acted?: boolean;
  /** Workers: the work it is raising where it stands, and the production put in so far */
  working?: { work: string; tile: number; progress: number };
  /** Builder charges: charges spent so far */
  spent?: number;
  /** Corps and armies: 2 for a corps, 3 for an army (missing: a single unit) */
  formation?: number;
  /** Religious units: health in theological combat (missing = 100) */
  zeal?: number;
}

/** Great people: the kinds. */
/** City-states: what a city-state gives its friends. */
export type MinorKind = 'cultured' | 'maritime' | 'mercantile' | 'militaristic';
export const MINOR_KINDS: MinorKind[] = ['cultured', 'maritime', 'mercantile', 'militaristic'];
/** Religion: what a pantheon or a religion gives. */
export type Gift = 'production' | 'thought' | 'culture' | 'gold';
export const GIFTS: Gift[] = ['production', 'thought', 'culture', 'gold'];
export type GreatKind = 'scholar' | 'architect' | 'merchant' | 'artist';
export const GREAT_KINDS: GreatKind[] = ['scholar', 'architect', 'merchant', 'artist'];
/** Trade routes: a caravan from one city to another. */
export interface TradeRoute { from: number; to: number; owner: number; until: number }
export interface City {
  buildQueue?: string[];
  queuedOnce?: boolean;
  /** Legacy single-slot queue, consumed when the city next advances. */
  nextBuild?: string;
  id: number;
  owner: number;
  tile: number;
  name: string;
  capital: boolean;
  /** Civ 5 domination: the realm this city was the first capital of */
  original?: number;
  radius: number;
  buildings: string[];
  build: string | null; // 'unit:<id>' | 'building:<id>' | 'work:<id>:<tile>' | 'route:<city id>'
  progress: number;
  /** Health battles: current health (missing = full) */
  hp?: number;
  defense: Die;
  /** Wards on its walls (the cityWard and blessAll spells): each has raised every face of its defence die by this much, until this turn */
  wards?: Ward[];
  founded: number;
  /** +n to wall rolls against attacks from the water */
  coastalDefense: number;
  /** production waiting on a missing resource (reported once) */
  stalled?: string;
  /** Population: citizens, Food stored toward the next one, and what the citizens favour */
  size?: number; growth?: number; focus?: CityFocus;
  /** Loyalty: 0 to 100 (missing = 100) */
  loyalty?: number;
  /** Gold: tiles bought for this city (its land, beyond its radius) */
  bought?: number[];
  /** Religion: the realm whose religion it follows, and the pull of another religion building up */
  faith?: number; pull?: { by: number; points: number };
  /** Growing borders: culture gathered toward the next tile, and how many tiles it has claimed */
  border?: { points: number; claimed: number };
}
/** Population: what a city's citizens favour when they pick their tiles. */
export type CityFocus = 'balanced' | 'food' | 'production' | 'knowledge';
export const CITY_FOCI: CityFocus[] = ['balanced', 'food', 'production', 'knowledge'];

export interface GameEvent {
  kind: string;
  /** turn-by-turn mode: the single-player turn this happened in */
  step?: number;
  turn: number;
  players: number[]; // who may see this event (empty = everyone)
  tile?: number;
  text: string;
  data?: Record<string, unknown>;
}

export const STATE_VERSION = 4; // Food variant

export interface GameState {
  version: number;
  seed: number;
  turn: number;
  rng: number; // rng state
  grid: GridSpec;
  terrain: Terrain[];
  /** resource deposit per tile (null = none) */
  deposits: (string | null)[];
  /** Food deposit per tile: turns of harvest left (0 = none). A city working one uses up a turn each turn. */
  foodDeposits: number[];
  /** Kinds of land: the kind of every tile (finer than its terrain) */
  land?: LandKind[];
  content: Content;
  players: PlayerState[];
  units: Record<number, Unit>;
  cities: Record<number, City>;
  nextId: number;
  events: GameEvent[]; // events from the last resolution
  winner: number | null;
  settings: GameSettings;
  /** hidden areas (fog): foes can't see these tiles */
  fog?: { owner: number; tile: number; radius: number; until: number }[];
  /** watched areas (scry): the owner sees these tiles */
  watches?: { owner: number; tile: number; radius: number; until: number }[];
  /** open diplomatic offers */
  deals?: Deal[];
  /** Civ 5 agreements in force */
  pacts?: Pact[];
  /** what became of past offers (newest last, capped) */
  dealLog?: DealRecord[];
  /** Ruins: the tiles of ruins not yet explored */
  ruins?: number[];
  /** Trade routes: caravans running between cities (the realm that sent one, and the turn it ends) */
  routes?: TradeRoute[];
  /** Characters: everyone in every ruling family (rulers, spouses, children), and the next id */
  characters?: Record<number, Character>;
  nextCharacter?: number;
  /** Natural wonders: where each stands, and the realm that found it first */
  naturalWonders?: { tile: number; id: string; foundBy?: number }[];
  /** Stone: the tiles that hold stone (each +1 production to the city whose land holds it) */
  stones?: number[];
  /** Map resources besides Stone (the Altars): the tiles that hold each, by its id (absent when its option is off) */
  mapResources?: Record<string, number[]>;
  /** Hold the centre: the marked tile */
  centreTile?: number;
  /** how the match was won */
  winReason?: string;
  /** Wonder victory: the cities whose start on the winning wonder has been announced */
  wonderRace?: number[];
  /** Roaming monsters: the Wilds' player id, and the lairs monsters come from */
  wild?: number;
  lairs?: { tile: number; domain: Domain; /** beasts of this tier (the second world's are fiercer) */ strength?: number }[];
  /** Roaming monsters roused against a realm's rivals: player id → the last turn it lasts */
  roused?: Record<number, number>;
  /** Seasons: seasons skipped ahead (hasten) */
  seasonShift?: number;
  /** Buildings outside cities: tile → the work standing there (its owner is whoever's city holds the land) */
  works?: Record<number, string>;
  /** Wonders on tiles: tile → the wonder standing there */
  wonderTiles?: Record<number, string>;
  /** Districts: tile → the district standing there and the city it belongs to */
  /** Emergencies: those running, each against a realm that took a city, until a turn */
  emergencies?: { target: number; city: number; until: number; members: number[] }[];
  /** Golden and dark ages: the world's era, and the eras some realm has already entered first */
  ages?: { era: number; firsts: number[] };
  districts?: Record<number, { kind: string; city: number }>;
  /** Roads and railroads: the level on each tile that has one (1 road, 2 railroad) */
  roads?: Record<number, number>;
  /** Natural disasters: Food and production floods and eruptions added to tiles */
  fertile?: Record<number, { food: number; prod: number }>;
  /** Climate change: the world's emissions so far, and the phase reached (0-7) */
  climate?: { co2: number; phase: number };
  /** turn-by-turn mode: whose turn it is */
  active?: number;
  /** turn-by-turn mode: how many single-player turns have been played (events are tagged with it) */
  step?: number;
  /** Moves at once: the moves each unit has spent during the active player's turn (a unit is done when it has spent them all) */
  spentNow?: Record<number, number>;
  /** Moves at once: the cities each realm founded at once during its turn (for action points) */
  foundedNow?: Record<number, number[]>;
  /** Moves at once: the cities that have shot (Ranged attacks) during the active player's turn */
  shotNow?: number[];
  /** false units shown to foes (decoy) */
  decoys?: { id: number; owner: number; type: string; tile: number; until: number }[];
}

export interface GameSettings {
  buildingSlots: number;
  cityBaseProduction: number;
  cityPonderPower: number;
  vision: number;
  cityVision: number;
  /** Food each city gives its realm by itself (deposits, granaries and effects come on top) */
  foodPerCity: number;
  /** optional mechanics in play (missing = all on, for older saves) */
  mechanics?: Mechanics;
  /** without Food: how many units each city supports (plus 2) */
  unitsPerCity: number;
  /** how plentiful Food deposits are: scales their number and size (0.5 scarce .. 2 lavish) */
  foodAbundance?: number;
  /** Food each worked Food deposit gives while it lasts */
  foodPerDeposit: number;
  /** real time: seconds between turns */
  tickSeconds?: number;
  /** the numbers of the victory conditions in play */
  victory?: VictorySettings;
  /** Draft mode: the mechanics the deal handed out */
  dealt?: string[];
  /** the pre-built tree the match was made with (absent = a generated tree) */
  prebuilt?: string;
  /** the custom content set the match was made with, by name (absent = generated or pre-built content) */
  custom?: string;
  /** Map size: the multiplier on the number of tiles the match was made with (absent = 1) */
  mapSize?: number;
  /** the painted map it is played on, by name (absent = a generated map) */
  painted?: string;
  /** Map type the match was made with: continents, islands, landmass or lakes (absent = the standard map) */
  mapType?: 'continents' | 'islands' | 'landmass' | 'lakes';
  /** Skill trees: the trees besides Knowledge as chosen on the start menu, rolled (absent = only the Culture and Magic switches) */
  trees?: SkillTree[];
  /** Seasons: turns each season lasts (only when seasons are in play) */
  seasonLength?: number;
  /** City cap: how many cities a realm may have before it can build no more settlers (only with the City cap) */
  cityCap?: number;
  /** Growing settler price: % of the base price added per city past the first (only with that option) */
  settlerGrowth?: number;
  /** Starting units: how many each realm began with (only with that option) */
  startUnits?: number;
  /** Basic units: the kinds of unit anyone can build without a discovery, besides the settler (only with that option) */
  basicUnits?: string[];
  /** Wide empires learn slower: % more thought or research per discovery for each city past the first (only with that option) */
  wideCost?: number;
  /** Strategic resources: how many units each source of a resource supports (only with that option) */
  strategicPer?: number;
  /** Civ 5 upkeep: how many units each realm keeps free of gold upkeep (only with that option) */
  freeUnits?: number;
  /** Natural disasters: their intensity (1-4) */
  disasters?: number;
  /** Mana: what the match rolled (the most mana, regen a turn, % of unit kinds with mana, % of their abilities with a cost) */
  mana?: { pool: number; regen: number; units: number; costs: number };
  /** Unit levels: what the match rolled (% of unit kinds with levels, the most levels, kills a level takes) */
  levels?: { units: number; max: number; kills: number };
  /** Dynasties of Holy, Death and Nature: points of a ruler's number for +1, and the turns until new suitors come */
  dynasty?: { points: number; wait: number };
  /** Stone: how much stone the map got (×1 = about one land tile in 12; absent = ×1) */
  stoneAmount?: number;
  /** Map resources besides Stone: how much of each the map got, where not ×1 */
  mapResourceAmounts?: Record<string, number>;
  /** roaming monsters, when any are in play */
  monsters?: MonsterSettings;
  /** late-game pressure: from this turn on, every `erosionEvery` turns each city's walls lose their highest face */
  erosionStart: number;
  erosionEvery: number;
}

// ---------------- orders ----------------
export interface UnitOrder { unit: number; raise?: { type: string; tile: number }; /** The Unload skill (ships): set the unit aboard down on this land tile next to the ship */ unload?: number; /** Promotions: the promotion to take (applied before anything else) */ promote?: string; /** Unit levels: the gain picked for its waiting level (its index in the level's step) */ levelPick?: number; path?: number[]; found?: boolean; /** Name your cities: the name for the city it founds (ignored with the option off) */ name?: string; /** Workers: the work to raise where it stands ('' stops) */ work?: string; /** Ranged attacks: the tile to shoot at this turn (instead of moving) */ shoot?: number; /** Corps and armies: the unit this one joins (next to it, same type) */ join?: number; /** Religious units: the city to spread the religion to, or the foe's religious unit to challenge */ spread?: number; debate?: number }
export interface CityOrder { city: number; buildQueue?: string[]; nextBuild?: string | null; /** Gold: buy what the city is building now (it is done this turn), and/or buy a tile for its land */ buy?: boolean; buyTile?: number; /** Ranged attacks: the tile a city with walls shoots at this turn */ shoot?: number; build?: string | null; /** Population: what the citizens favour */ focus?: CityFocus }
export interface Orders { player: number; units: UnitOrder[]; cities: CityOrder[]; /** City-states: gold given to them this turn */ gifts?: { to: number; gold: number }[]; /** City-states: the ones this realm goes to war with */ war?: number[]; /** Religion: the pantheon to take, or the religion to found, with its gift */ religion?: { pantheon?: Gift; found?: Gift; /** Religious units: bought with faith in a follower city */ buy?: { unit: 'missionary' | 'apostle'; city: number }[] }; /** Great people: the ones used this turn (an architect works in a city) */ greats?: { kind: GreatKind; city?: number }[]; ponder?: Topic; diplomacy?: DiploOrder[]; /** Science: the research goal ('' clears it) */ research?: string; /** Global Effects: spells cast this turn */ casts?: SpellCast[]; /** Dynasties of Holy, Death and Nature: which suitor (0 to 2) each unmarried ruler or heir marries, or -1 to turn all three down */ marry?: { person: number; pick: number }[]; /** Social policies: a policy (or 'branch:<id>') to adopt this turn */ policy?: string; /** Governments: a government to take, and/or the cards to sit in its slots */ government?: { id?: string; cards?: string[] }; /** Envoys: the city-states this realm sends an envoy to this turn (one each entry) */ envoys?: number[]; /** Governors: titles spent (appoint, promote) and governors sent to cities this turn */ governors?: { appoint?: string; promote?: string; assign?: { id: string; city: number } }[]; /** Civics: the options picked this turn */ civics?: { id: string; choice: 0 | 1 }[]; /** Trees: the topic to ponder or the research goal in each tree besides Knowledge, by tree id */ lanes?: Record<string, { ponder?: Topic; research?: string }> }
