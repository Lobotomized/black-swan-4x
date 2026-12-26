import { CIV_ERAS } from '../gen/themes';
import { unitSight, isBlind, sightRadius, unitTypeVision, fogOn } from './base/sight';
import { breachOf } from './mech/siege';
// What one player is allowed to know. Clients only ever receive a PlayerView.
import { climateOn, CLIMATE_PHASES, phaseAt, emissionsOf, disastersOn, theologyOn, RELIGIOUS, religiousBuyProblem, isReligious, religiousChoices, religiousKind, chargesOf, zealOf, needsSite, wonderSites, tileWondersOn, traderRoadsOn, landWay, isWater, corpsOn, formationName, joinTargets, fortifyingOn, generalsOn, promotionsOn, nextPromotionAt, promotionChoices, PROMOTIONS, isMonster,
  unitRange, cityRange, shotTargets, rangedOn, cityOnly, skillReady, maxMana, unitMana, unitMaxMana, manaRegenOf, manaCost, manaOn, hasLevels, progressionOf, gainText, nextLevelXp, levelChoiceOn, levelChoices,
  spellsOn, mechanicOn, knownSpells, spellFor, schoolPurse, manaPaid, manaIncome, schoolDynastyOn, rulerSpellCost, suitorWait, dynastyPoints, traitWords, DYNASTY_STATS, DYNASTY_TRAITS, castShortfall, openTreeOn, scienceOn, researchable, researchStep, researchPath, researchPaths, researchRoute, researchCost, refinements, techFor, tierAllowed, requirementsKnown, ponderPowerOf, realmsMet, victoryConditions, type VictoryCondition,
  buildBlocker, buildCost, canBuildBuilding, canBuildUnit, foundSiteProblem, canPonder, canStrikeWater, carryCapacity, waterMoveBonus, cargoOf, citiesOf,
  cityProduction, cityOutput, cityAmplifier, productionOn, populationOn, cityCitizens, actionPointsOn, actionPoints, cityTiles, elementPenalty, gridOf, isCoastal, knownResources, playerUnitStats, ponderBreakdown,
  resourceIncome, foodBreakdown, foodOn, civFoodOn, civSupply, civRoadsOn, roadProblem, ROAD_WORKS, ROAD_COST, RAIL_COST, civWorkerActionsOn, clearingAt, builderChargesOn, chargesLeft, boostsOn, boostView, governorsOn, governorsView, agesOn, ageView, alliancesOn, civ6DiploView, grievancesOn, emergenciesOn, envoysOn, freeEnvoys, envoysAt, envoyProblem, ENVOY_EVERY, clearProblem, supplyCap, foodUsed, typeFood, unitFood, territory, topicLabel, unitsOf, unitSeenBy, visibleTiles,
  civWorkAt, seasonsOn, currentSeason, seasonTurnsLeft, seasonLength, wondersOn, wonderCity, policiesOn, policyProblem, civicsOn, openCivics, poleEffects, ponderOdds, strategicOn, strategicSlots, unitShortfall, charactersOn, rulerOf, heirOf, lineOf, characterAge, supportOn, isSupport, escortsOf, housingOn, amenitiesOn, happinessOn, happinessOf, tradeRoutesOn, routeTargets, borderGrowthOn, borderNeed, borderCulture, minorWarProblem, atWar, cityStatesOn, GOLD_PER_INFLUENCE, FRIEND_AT, ALLY_AT, minorGiftKind, influenceOf, standing, religionOn, CONVERT_AT, faithIncome, PANTHEON_COST, FOUND_COST, MISSION_COST, giftsOpen, GIFT_WORDS, faithProblem, religionsFounded, maxReligions, followersOf, greatPeopleOn, greatRates, greatNeed, GREAT_NAMES, greatText, workersOn, workerProblem, routeYield, TRADE_COST, tradeCost, TRADE_TURNS, happinessProduction, goldenNeed, inGoldenAge, cityHousing, cityAmenities, growthShare, MOOD_PRODUCTION, goldOn, goldBreakdown, civDeficitOn, DEBT_TURNS, buyPrice, buyProblem, buyableTiles, governmentsOn, governmentProblem, slotsOf, charterSlots, lanesOf, currentLane, schoolTreesOn, treeOf, withLane, techLane, laneOf, lanePower, topicUseful, inLane, policyCost, cultureBreakdown, adoptedCount, strictOrderOn, knowledgeNeeds, worksOn, neighbourhoodOn, workAt, canBuildWork, workSiteProblem, cityExtras, landCity,
  anyDiplomacy, dealProblem, dealText, civPactsOn, PACT_KINDS, PACT_NAME, pactBetween, pactProblem, researchAgreementCost, diploOn, healthOn, unitHp, maxHp, cityHp, cityMaxHp, sequentialOn, activePlayer, movesLeftNow, mayShootNow,
} from './engine';
import type { GridSpec } from './grid';
import { STATS, LAND_YIELD, LAND_NAMES, type LandKind, GREAT_KINDS, type GreatKind, type Gift, type MinorKind } from './types';
import type { Ward, Sex, BuildingDef, Character, Action, Adjacency, SpellMods, SpellTarget, Deal, DealRecord, PactKind, DealTerms, Domain, Effect, Face, GameEvent, KnowledgeDef, GameState, PlayerState, Terrain, Topic, UpgradeLog, Lane, WorkDef } from './types';
import { CITY_FOCI, DEFAULT_MECHANICS, PEACE_TURNS, TERRAINS, GOVERNMENT_COOLDOWN, AXES, POLE_STEPS, type SlotKind, type CardKind, type CityFocus, type Mechanics } from './types';
import { actionText } from '../gen/effects';
import { cityDistrictsView, cityLoyaltyView, districtsView } from './view6';
import { districtsOn } from './mech/districts';
import { civiliansOn, guardedBy, isGuarded, standsFree } from './mech/civilians';
import { diceClassBonusOn, rosterOn } from './mech/civUnits';
import { perCity, treesOf, treePowerAmount } from './mech/lanes';
import { civTechOn } from './mech/science';
import { civFactsOn } from './mech/civBuildings';
import { describeTreeIncome } from './treeDefs';
import { bonusesOf } from './mech/treeBonuses';
import type { KnowledgeBonus, LevelStat, Unit } from './types';

export interface ViewFace { value: number; effect?: string; /** temporary (cursed) face: gone at the start of this turn */ until?: number }
export interface ViewStats { attack: ViewFace[]; defense: ViewFace[]; movement: number; domain: Domain }
import { raiseSkills, raiseTargets } from './mech/schoolTrees';
import { canUnload, unloadBlocker, unloadCargo, unloadTargets } from './base/unload';
import { canIsland, foundProblem } from './base/island';
import { STONE_PRODUCTION, stoneOn, stonesIn } from './mech/stone';
import { MAP_RESOURCES, mapResourceEach, mapResourceGives, mapResourceOn, resourceTiles } from './mech/mapResources';

import { FLYING_DESCRIPTION } from './types';
import { fightFaces, trimHere } from './base/combat';
import { type HighGround, highGroundHere, highGroundText } from './mech/highGround';
import { dieKind, dieOfKind } from './base/effects';
import { DEPOSIT_YIELD } from './base/yields';
import { rollAuraStrength } from './base/world';
import { GENERAL_RADIUS, GENERAL_BONUS } from './mech/generals';

export interface ViewUnitType {
  /** Spell effects: how it looks when it acts (a look only; set in a custom set) */
  fx?: import('./types').FxRecipe;
  flying?: boolean;
  icon?: import('./unitIcons').UnitIcon;
  figure?: string;
  treeIncome?: Record<string, number>;
  /** Fog of war: the tiles around it this kind of unit sees (its own vision, or the standard radius); absent without fog */
  vision?: number;
  id: string; name: string; movement: number; canFound: boolean; canWork?: boolean; ponderPower: number; domain: Domain; home?: 'land' | 'water';
  attack: (ViewFace | null)[]; defense: (ViewFace | null)[]; effects: string[]; tags: string[]; sigil: number; tier: number;
  /** Holy, Death and Nature: the die it rolls when it shoots (absent: its Attack die) */
  shot?: (ViewFace | null)[];
  /** its class, which gives its token its outline on the map (visual only) */
  cls: UnitClass;
  /** true when this player can build it (full stats known) */
  known: boolean;
  /** Civ 5/6 roster: its class bonuses against other units and cities, in words */
  bonuses?: string[];
  /** its roster class (Starter, Civ 5/6 armies), in words: Recon, Melee, Mounted, ... */
  className?: string;
  cost?: number; resources?: Record<string, number>;
  /** Food it eats while alive */
  food: number;
  /** own types: stats before any upgrade, upgrades applied, units alive */
  base?: ViewStats; upgrades?: UpgradeLog[]; alive?: number;
  carry?: number;
  strikesWater?: boolean;
  waterMove?: number;
  /** Mana: the most mana this kind holds and what it regains each turn (absent: no mana, or Mana is off) */
  mana?: number; manaRegen?: number;
  /** Unit levels: its level progression, each level's gains in words (absent: no levels, or Unit levels is off) */
  levels?: string[][];
}
/** A unit's class on the map: each has its own token outline, so units read at a glance. */
export type UnitClass = 'melee' | 'ranged' | 'mounted' | 'siege' | 'armor' | 'recon' | 'naval' | 'civilian';

/** The class of a unit type: the Civ 5 roster's own class, or else read from what the unit is and does. */
export function unitClassOf(c: GameState['content'], d: GameState['content']['units'][string]): UnitClass {
  if (d.canFound || d.canWork || d.support) return 'civilian';
  if (d.domain === 'water') return 'naval';
  const cls = d.civ?.cls;
  if (cls === 'navalRanged') return 'naval';
  if (cls === 'gun') return 'melee';
  if (cls === 'ranged' || cls === 'mounted' || cls === 'siege' || cls === 'armor' || cls === 'recon' || cls === 'melee') return cls;
  const kinds = d.effects.map(e => c.effects[e]?.action.kind);
  if (kinds.includes('breach')) return 'siege';
  if (kinds.includes('ranged')) return 'ranged';
  if (d.tags.includes('swift')) return 'mounted';
  return 'melee';
}

/** Friendly proximity bonuses. Sources with the same stat overlap rather than stacking. */
export interface ViewAura {
  stat: string; amount: number; percent?: boolean; minDistance: number; radius: number;
}
/** The Unload skill, as a ship's owner sees it. */
function unloadView(state: GameState, ship: Unit): NonNullable<ViewUnit['unload']> {
  const targets = unloadTargets(state, ship), blocked: Record<number, string> = {};
  for (const t of gridOf(state).neighbors(ship.tile)) if (!targets.includes(t)) blocked[t] = unloadBlocker(state, ship, t)!;
  const cargo = unloadCargo(state, ship);
  const why = targets.length ? undefined : !cargo ? unloadBlocker(state, ship, ship.tile)! : 'No land next to the ship can take the unit now.';
  return { ...(cargo ? { cargo: cargo.id } : {}), targets, blocked, ...(why ? { why } : {}) };
}
export interface ViewUnit {
  auras?: ViewAura[];
  raiseTargets?: number[];
  /** its raise skills (the `raise` verb): the unit each summons and the skill's name */
  raises?: { type: string; label: string }[];
  /** The Unload skill (your ships that have it): the unit aboard that would step off, the land tiles next to the ship it can step onto now, and why each other tile next to it can't take it (or why none can) */
  unload?: { cargo?: number; targets: number[]; blocked: Record<number, string>; why?: string };
  sightRadius?: number; breach?: number;
  /** Mana (your units): the mana it holds now */
  mana?: number;
  id: number; owner: number; type: string; tile: number; movement: number; shield: number; moved: boolean; domain: Domain;
  attack: (ViewFace | null)[]; defense: (ViewFace | null)[]; mine: boolean;
  /** Blessings on it: what raised every face of its dice (its ranged die too), and until when */
  wards?: Ward[];
  upgrades: number; carriedBy?: number; cargo: number[]; penalty: number;
  /** Moves at once: this unit of yours has acted this turn; the moves it has left (0: done for the turn) */
  movesLeft?: number;
  /** Support units: it is a support unit; (a fighter) the support unit riding with it */
  support?: boolean; escort?: number;
  /** Civilians stack: (a fighter) the civilian sharing its tile; (a civilian) it shares a fighter's tile, which guards it */
  guards?: number; guarded?: boolean;
  /** health battles only */
  hp?: number; maxHp?: number; /** Fortifying: rounds dug in */ fortified?: number; /** Great Generals: a general rides with it */ general?: boolean; /** Promotions: experience, the next promotion's mark, those taken, and those it could take now (yours) */ xp?: number; nextXp?: number; promos?: string[]; promoChoices?: { id: string; name: string; text: string }[];
  /** Unit levels: its level, experience, what the next level needs (null: the last level reached), its most level,
   *  what its levels gave and taught, and (yours, with Level-up choice) the gains its waiting level offers */
  level?: { level: number; xp: number; next: number | null; max: number; gains: string[]; skills: { name: string; text: string }[]; choices?: { i: number; text: string }[] };
  /** Mana with Unit levels: the most mana it holds, when its levels raised it */
  manaMax?: number;
  /** On its home ground (a Wild Boar in a forest): the places of the faces it sets aside in a fight here, and why */
  homeGround?: { attack: number[]; defense: number[]; why: string };
  /** Hill and Mountain defence: it stands on high ground; the places of the faces of the die it defends with (the Power die with One Power die) set aside defending here (with any of its own home ground), and the bonus to that roll */
  highGround?: { terrain: HighGround; name: string; defense: number[]; bonus: number; why: string };
  /** The Turn to island skill (your units that have it): the found order turns it into an island with a city on it (canFoundHere and foundBlocked say whether it can now) */
  island?: boolean;
  canFoundHere?: boolean; /** Why it can't found a city here now, if it can't */ foundBlocked?: string; carrySpace?: number;
  /** Ranged attacks: how far it shoots, and (yours) the tiles it can shoot at now */
  range?: number; targets?: number[];
  /** Workers (yours): the work it is raising here, and the works it could raise where it stands */
  working?: { work: string; name: string; progress: number; cost: number }; charges?: number; /** Corps and armies: its formation's name (Corps, Army, ...), and (yours) the units it could join now */ formation?: string; joinable?: number[]; /** Religious units: its kind, charges and health, and (yours) the cities it could spread to and the foes it could challenge now */ religious?: { kind: 'missionary' | 'apostle'; charges: number; zeal: number; spread?: number[]; debate?: number[] }; workHere?: { id: string; name: string; cost: number; resources: Record<string, number>; blocked?: string }[];
}
export interface BuildOption {
  id: string; label: string; cost: number; resources: Record<string, number>; kind: 'unit' | 'building' | 'work' | 'route' | 'district';
  /** works, districts (and wonders, with Wonders on tiles): the tiles of this city's land it may stand on */
  sites?: number[];
  /** Food a unit eats (0 for buildings) */
  food: number;
  affordable: boolean; blocked?: string;
  /** Trade routes: what a caravan would bring */
  yields?: string;
  /** Gold: what it costs to buy outright (absent: it can't be bought) */
  goldPrice?: number;
}
export interface ViewCity {
  buildQueue?: string[];
  claimedTiles?: number[];
  id: number; owner: number; tile: number; name: string; capital: boolean; radius: number; buildings: string[];
  defense: ViewFace[]; coastalDefense: number; mine: boolean; coastal?: boolean;
  /** Wards on its walls (yours): what raised its defence die, and until when */
  wards?: Ward[];
  /** Religion: the realm whose religion it follows, whether it is that religion's holy city, and (yours) another religion's pull */
  /** Growing borders (yours): culture toward the next tile, and what it takes */
  border?: { points: number; need: number; perTurn: number };
  faith?: number; holy?: boolean; pull?: { by: number; points: number; need: number };
  /** Ranged attacks: how far a walled city shoots, and (yours) the tiles it can shoot at now */
  range?: number; targets?: number[];
  /** health battles only */
  hp?: number; maxHp?: number;
  build?: string | null; progress?: number; buildCost?: number; production?: number; stalled?: boolean;
  /** Stone (yours, with the option): how many stones its land holds */
  stone?: number;
  /** Production option: the amplifier (percent), the production before it, and where the amplifier comes from */
  amp?: { total: number; base: number; parts: { label: string; amount: number }[] };
  /** foresight: what a foe's city is building */
  foreseen?: string;
  /** Gold (yours): the price of what it builds now and why it can't be bought (''), and the tiles it could buy, with their prices */
  buy?: { price: number; problem: string }; buyTiles?: Record<number, number>;
  /** Housing (yours): how many citizens the city houses, and from where; Amenities (yours): what it has and needs, and its mood */
  housing?: { total: number; parts: { label: string; amount: number }[] };
  amenities?: { have: number; need: number; parts: { label: string; amount: number }[]; mood: string; production: number };
  /** Housing and Amenities: the share of the Food surplus that goes to growth, and why it is less than all */
  growthShare?: { pct: number; why: string };
  buildOptions?: BuildOption[];
  /** Districts (yours): the districts it has, what each earns, and how many specialty districts it may have */
  districts?: { kind: string; name: string; tile: number; gives: string; amount: number }[]; districtCap?: number;
  /** Loyalty (yours): 0-100, its change each round in parts, its word, and the share of production it leaves */
  loyalty?: { now: number; change: number; parts: { label: string; amount: number }[]; word: string; share: number };
  /** Trade routes (yours): the routes this city sends and receives, what each brings a turn, and the turns left */
  routes?: { from: string; to: string; out: boolean; abroad: boolean; amount: number; gives: 'gold' | 'production'; left: number }[];
  /** what works and neighbourhoods add to this city (yours only; empty when both are off) */
  extras?: { label: string; gives: string; amount: number }[];
  /** Population: citizens, stored Food and what it takes to grow, the focus, and how the citizens would work under each focus */
  pop?: { size: number; growth: number; need: number; grow: number; focus: CityFocus; plans: Record<CityFocus, PopPlan> };
}
export interface PopPlan { worked: number[]; specialists: number; idle: number; food: number; prod: number; eats: number; net: number }
/** Buildings outside cities: a kind of work. */
/** The kind a work is shown as on the map. Civ 5 improvements carry no action of their own (they add to their tile's
 *  yield), so they are shown by what they give: a farm by its Food, a trading post by its gold, a mine by production. */
export function workMarkKind(w: WorkDef): string {
  if (!w.civ || w.action.kind === 'fortify') return w.action.kind;
  return w.civ.food ? 'harvest' : w.civ.gold && !w.civ.prod ? 'gold' : 'produce';
}
/** What the work on a tile gives there, in words: a Civ 5 improvement's yield on its tile (with the tech yields its
 *  owner has, for your own), else what it adds to its city (and its neighbourhood), else what it does. */
export function workBonus(state: GameState, tile: number, w: WorkDef, owner: number, pid: number, terr: Int32Array): string {
  if (owner < 0) return 'No city holds this land: it does nothing';
  if (w.civ && w.action.kind !== 'fortify') {
    const y = civWorkAt(state, tile, owner === pid ? owner : undefined) ?? w.civ;
    const parts = [y.food ? `+${y.food} Food` : '', y.prod ? `+${y.prod} production` : '', y.gold ? `+${y.gold} gold` : ''].filter(Boolean);
    return parts.length ? `${parts.join(', ')} on this tile, for the citizen who works it` : w.text.replace(/\.$/, '');
  }
  const city = landCity(state, tile, terr);
  const word = (g: string) => g === 'production' ? 'production' : g === 'ponder' ? 'ponder power' : g === 'food' ? 'Food' : state.content.resources[g]?.name ?? g;
  const extras = city ? cityExtras(state, city, [tile]).filter(x => x.amount) : [];
  return extras.length ? `${extras.map(x => `+${x.amount} ${word(x.gives)}${/neighbourhood/.test(x.label) ? ' (neighbourhood)' : ''}`).join(', ')} each turn to ${city!.name}` : w.text.replace(/\.$/, '');
}
export interface ViewWork {
  id: string; name: string; tier: number; kind: string; text: string; terrains: Terrain[];
  cost?: number; resources?: Record<string, number>; known: boolean;
  /** Neighbourhood: what it gains from the tiles next to it, in words */
  adjacency?: string;
}
export interface ViewKnowledge {
  rewardUnitName?: string;
  id: string; name: string; kind: string; text: string; tier: number;
  unlocks: { unit?: string; building?: string; resource?: string; effects?: string[]; work?: string };
  /** Tech bonuses (hand-made trees): what learning it improves besides its unlocks, one line each */
  bonuses?: string[];
  from: Topic; fromLabel: string; turn: number;
  /** the tree it belongs to (Knowledge, Culture or Magic) */
  lane: Lane;
}
export interface ViewSpell {
  id: string; name: string; tier: number; target: SpellTarget; text: string;
  /** a sign picked for it in the version editor */
  sign?: string;
  /** Skill trees: the spellbook it is in (absent = the Spellbook) */
  book?: string;
  cost: Record<string, number>; cooldown: number; radius: number;
  /** Holy, Death and Nature: the tree it is learned in and paid from */
  school?: Lane;
  /** needs a free tile of this land (or a tile with a Food resource), anywhere explored */
  land?: Terrain | 'food';
  /** the cost in words (names every resource, known or not) */
  costText: string;
  /** turns until it can be cast again (0 = ready) */
  wait: number;
  /** why it can't be cast now (not counting the target), '' if it can */
  problem: string;
  refined: SpellMods;
  /** Spell effects: how it looks when cast (its own, else its tree's; absent when neither is set) */
  fx?: import('./types').FxRecipe;
}
export interface AtlasNode {
  rewardUnitName?: string;
  id: string; name: string; kind: string; tier: number; text: string; detail: string;
  productionCosts?: { kind: 'unit' | 'building'; name: string; cost: number }[];
  /** Civ 5 tech tree: its place on the tree (column, row) */
  col?: number; row?: number;
  /** Several unlocks a discovery: what else comes with it */
  bundle?: { id: string; name: string; kind: string; text: string; detail: string }[];
  /** a unit: its two dice, drawn as dice (the abilities on their faces are listed in faceEffects) */
  dice?: { attack: ViewFace[]; defense: ViewFace[]; faceEffects: Record<string, ViewEffect> };
  /** pondering: each topic you can ponder now that may find it next, and the chance (0 to 1) */
  odds?: { topic: string; label: string; chance: number }[];
  /** what the thing it unlocks does: its abilities, ability faces, what it makes, what it costs to keep */
  does: string[];
  /** where it can come from: land, or another discovery (via: the discovery behind a unit or building source) */
  sources: { topic: Topic; label: string; via?: string }[];
  known: boolean;
  /** could be found (pondering) or researched (Science) right now */
  open: boolean;
  /** research it costs (Science) */
  cost: number;
  /** Science: the steps research takes to reach it, in order (itself last); null when it can't be reached */
  path?: string[] | null;
  /** Learn in order: what must be known first */
  needs?: { id: string; name: string; known: boolean }[];
  /** Eurekas and Inspirations: the feat that makes it 40% cheaper, how far the realm is, and whether it is earned */
  boost?: { name: 'Eureka' | 'Inspiration'; text: string; have: number; need: number; done: boolean };
}
export interface ViewBuilding {
  abilityText?: string[];
  treeIncome?: Record<string, number>;
  /** a drawing picked for it in the version editor */
  figure?: string;
  id: string; name: string; ponderPower: number; produces: Record<string, number>; effects: string[]; glyph: number;
  /** Civ 5 buildings: what its numbers do, in words */
  civ?: string[];
  cost?: number; resources?: Record<string, number>; coastal?: boolean; waterProduction?: number; navalDiscount?: number; known: boolean;
  /** flat production it adds to its city each turn (the Starter tree's Market) */
  prod?: number;
  /** Neighbourhood: what it gains from the tiles around its city, in words */
  adjacency?: string;
  /** Wonders: one city in the world may raise it; where it stands, if raised */
  wonder?: boolean; heldBy?: string; /** Natural wonders: the gift of a natural wonder nearby (never built) */ natural?: boolean;
}
export interface ViewResource {
  id: string; name: string; terrains: Terrain[]; amount: number; glyph: number;
  /** per turn from your territory and buildings */
  income: number;
  /** Strategic resources: units holding it, and how many its sources support */
  slots?: { used: number; cap: number };
  neededBy: { kind: 'unit' | 'building'; id: string; name: string; amount: number }[];
}
export interface ViewEffect extends Pick<Effect, 'id' | 'name' | 'text'> {
  kind: string;
  /** Mana: what the ability costs the unit each time it works (absent: free, or Mana is off) */
  mana?: number;
  /** knowledge / resources whose discovery revealed this effect's text */
  gatedBy: string[];
}
export interface ViewDeal { id: number; from: number; to: number; peace?: number; pact?: PactKind; give: DealTerms; take: DealTerms; text: string; expires: number; problem: string | null }
export interface ViewDiplomacy {
  parts: { peace: boolean; trade: boolean; lore: boolean };
  /** offers made to you, open to answer this turn */
  incoming: ViewDeal[];
  /** your offers still waiting for an answer */
  outgoing: ViewDeal[];
  rivals: {
    id: number; name: string; color: string; atPeace?: number;
    /** resources both of you know (tradeable) */
    resources: { id: string; name: string }[];
    /** discoveries they know and you don't (you can ask for these) */
    theirLore: { id: string; name: string }[];
    /** discoveries you know and they don't (you can offer these) */
    myLore: { id: string; name: string }[];
    /** Civ 5 agreements (when on): each kind, until when it holds with this realm, or why it can't be signed now */
    pacts?: { kind: PactKind; name: string; until?: number; problem: string | null; cost?: number }[];
  }[];
  peaceTurns: [number, number];
  /** past offers you made or received, newest first */
  history: DealRecord[];
  /** every other realm, and whether you have met it */
  realms: { id: number; name: string; color: string; alive: boolean; met: boolean }[];
  /** peace (or truce) between any two realms you know of, you included: until which turn */
  relations: { a: number; b: number; until: number }[];
}
/** Trees: what the player sees of a tree besides Knowledge (Culture, Magic, ...). */
/** Spell effects: a skill tree's own look, when the start menu set one. */
const treeFx = (state: GameState, tree?: string) => (tree ? state.settings.trees?.find(t => t.id === tree)?.fx : undefined);
/** Spell effects: a unit type's look (its own, else that of the tree whose discovery unlocks it); nothing when neither is set. */
function fxOfUnit(state: GameState, id: string): { fx?: import('./types').FxRecipe } {
  const d = state.content.units[id];
  if (d.fx) return { fx: d.fx };
  if (!state.settings.trees?.some(t => t.fx)) return {};
  const k = Object.values(state.content.knowledge).find(x => x.unlocks.unit === id && x.tree);
  const fx = treeFx(state, k?.tree);
  return fx ? { fx } : {};
}
export interface LaneView {
  id: string; name: string; unit: string; mark: string; color: string; known: number; total: number;
  /** what gathering this tree is called ('Study'); absent = pondering */
  gather?: string;
  ponder: PlayerView['ponder']; barren: PlayerView['barren']; atlas: PlayerView['atlas']; research: PlayerView['research'];
}
export interface PlayerView {
  /** a themed tree names its tiers (eras); absent = plain tiers */
  eras?: string[];
  /** the rules in play this match (public) */
  mechanics: Mechanics;
  /** Draft mode: the mechanics the deal handed out */
  dealt?: string[];
  turn: number; me: number; seed: number; grid: GridSpec;
  /** Kinds of land: each explored tile's kind, and what a citizen gets from it */
  land?: (LandKind | null)[]; landYield?: Record<LandKind, [number, number, number]>; landNames?: Record<LandKind, string>;
  terrain: (Terrain | null)[]; visible: boolean[]; owner: number[]; // owner: city id per tile (-1) for explored tiles
  /** known resource deposit per explored tile */
  deposits: (string | null)[];
  /** Food deposits per explored tile: turns of harvest left as last seen (0 = none) */
  foodDeposits: number[];
  players: { id: number; name: string; color: string; alive: boolean; isAI: boolean; truceUntil?: number; ponders?: string }[];
  /** turn your foresight runs out (0 = none) */
  foresight: number;
  units: ViewUnit[]; cities: ViewCity[];
  unitTypes: Record<string, ViewUnitType>;
  buildings: Record<string, ViewBuilding>;
  resources: Record<string, ViewResource>;
  knowledge: ViewKnowledge[];
  /** each refinement, with the tree it was made in */
  upgrades: (UpgradeLog & { lane: Lane })[];
  effects: Record<string, ViewEffect>;
  ponder: {
    basePerCity?: number;
    topic: Topic; label: string; power: number; parts: { label: string; amount: number }[];
    topics: { topic: Topic; label: string; progress: number }[];
  };
  barren: { topic: Topic; label: string }[];
  events: GameEvent[];
  winner: number | null;
  /** the Food limit: what you have, what eats it, and where it comes from */
  /** Food limit each worked Food deposit gives */
  foodPerDeposit: number;
  resourcePerDeposit: number;
  foundingRadius?: number;
  strategicSlotsPerDeposit?: number;
  /** without Food: units / the old supply limit */
  supply?: { used: number; cap: number; /** Civ 5 food: production lost to units past supply, in percent */ penalty?: number };
  /** turn by turn: whose turn it is, and a counter of single turns (null when everyone moves at once) */
  turnOrder: null | { active: number; step: number };
  /** every way to win in play, with each living realm's progress (public from the first turn) */
  victory: VictoryCondition[];
  /** Global Effects: the spells you know (null when spells are off) */
  spells: null | ViewSpell[];
  /** Holy, Death and Nature with spells: the spellbook by school: what its spells are paid from (`mana` of its shrines, or the power its tree has gathered) and its gain a turn, and every spell in it, learned or not */
  spellSchools?: { id: Lane; name: string; mark: string; color: string; mana: boolean; power: number; gain: number; spells: { id: string; name: string; sign?: string; target: SpellTarget; text: string; costText: string; cooldown: number; known: boolean; discovery: string }[] }[];
  /** Skill trees: the spellbooks in play, when a tree has one of its own ('Spellbook' is the Knowledge tree's); absent = one book */
  spellbooks?: string[];
  /** Visible knowledge tree: every discovery in the match (null when the tree is hidden) */
  atlas: null | AtlasNode[];
  /** Science: the goal, the step at hand, and what can be refined (null when pondering) */
  research: null | {
    target: string; targetLabel: string; step?: string; stepLabel?: string; progress: number; cost: number; power: number;
    /** the steps still missing on the way to the goal, in order */
    path: string[];
    refinements: { id: string; name: string; text: string; cost: number }[];
  };
  /** the tile to hold (Hold the centre), if in play */
  centreTile?: number;
  /** Ruins: unexplored ruins on tiles you have seen */
  ruins?: number[];
  /** Natural wonders on tiles you have seen: what the first to find it gains, the gift to nearby cities, and who found it */
  naturalWonders?: { tile: number; id: string; name: string; find: string; gift: string[]; foundBy: number | null }[];
  /** Stone: stone on tiles you have seen (each +stoneProduction to the city whose land holds it) */
  stones?: number[];
  stoneProduction?: number;
  /** Map resources (Stone, the Altars) whose option is on: each one's tiles you have seen, and what one gives (in words) */
  mapResources?: { id: string; name: string; tiles: number[]; gives: string; each: { amount: number; of: string } }[];
  /** how the match was won */
  winReason?: string;
  /** null when no part of diplomacy is in play */
  diplomacy: null | ViewDiplomacy;
  /** Seasons (null when off): the season now, and how long until it turns */
  season: null | { name: string; turnsLeft: number; length: number };
  /** Action points: orders this turn, and where they come from */
  ap?: { total: number; parts: { label: string; amount: number }[] };
  /** Wonders (null when off): every wonder you know of, and where it stands if raised (public) */
  wonders: null | { id: string; name: string; city?: string; owner?: number }[];
  /** Three trees: the Culture and Magic trees in play (empty when off), each with the Knowledge tree's parts */
  lanes: LaneView[];
  /** Holy, Death and Nature: there is no Knowledge tree (its chip, button and tab are hidden) */
  noKnowledge?: boolean;

  /** Social policies (null when off): your culture, what the next adoption costs, and every branch */
  policies: null | {
    culture: number; perTurn: number; parts: { label: string; amount: number }[]; cost: number; adopted: number;
    branches: {
      id: string; name: string; open: boolean; crowned: boolean; problem: string; minKnown: number; excludes?: string;
      opener: string; crown: string;
      policies: { id: string; name: string; text: string; adopted: boolean; problem: string; requires?: string }[];
    }[];
    /** what each rival has adopted (public, like Civ's) */
    rivals: { id: number; adopted: number; branches: string[] }[];
  };
  /** Gold (null when off): the treasury, and what comes in and goes out each turn */
  cityStates?: { goldOn: boolean; goldPer: number; friendAt: number; allyAt: number; /** Envoys: the envoys you have to send, and how often you get one */ envoys?: { free: number; every: number }; list: { id: number; name: string; color: string; kind: MinorKind; gives: string; influence: number; standing: number; /** Envoys: yours there, the most any other realm has, and why you can't send one */ envoys?: { mine: number; rival: number; problem: string }; ally?: number; met: boolean; alive: boolean; atWar: boolean; peaceOn?: number; warProblem: string }[] };
  faith?: { amount: number; income: number; pantheon?: Gift; founder?: Gift; pantheonCost: number; foundCost: number; missionCost: number; gifts: Gift[]; words: Record<Gift, string>; pantheonProblem: string; foundProblem: string; founded: number; max: number; religions: { pid: number; gift: Gift; holy: string; followers: number }[]; /** Religious units: what faith buys, and where */ units?: { kind: 'missionary' | 'apostle'; name: string; cost: number; cities: { id: number; name: string; problem?: string }[] }[] };
  greats?: { points: Record<GreatKind, number>; rates: Record<GreatKind, number>; need: number; waiting: GreatKind[]; names: Record<GreatKind, string>; texts: Record<GreatKind, string> };
  happiness?: { total: number; parts: { label: string; amount: number }[]; production: number; points: number; need: number; golden: number };
  gold: null | { amount: number; net: number; income: { label: string; amount: number }[]; upkeep: { label: string; amount: number }[]; /** Civ 5 deficit: rounds in a row in debt, and the round a unit is first disbanded (null when that option is off) */ debt: { turns: number; at: number } | null };
  /** Characters (null when off): your house, your ruler and heir, every member of the family, what the ruler's stats give, and the rival rulers */
  dynasty: null | {
    house: string; ruler: number; heir: number | null; line: number[];
    people: CharacterView[];
    stats: { name: string; value: number; gives: string }[];
    rivals: { realm: string; color: string; name: string; age: number; house: string; stats: number[]; traits: string[]; sex?: Sex }[];
    /** Dynasties of Holy, Death and Nature: the suitors waiting for an answer, and for whom; or the turn new ones come (all three were turned down) */
    suits?: { person: number; next?: number; offers: SuitorView[] }[];
    /** Dynasties of Holy, Death and Nature: the turns until new suitors come once three are turned down, and points of a number for +1 */
    wait?: number; points?: number;
  };
  /** Civics (null when off): where you stand on each axis and what each pole brings, the decisions open now, and those settled */
  /** Grievances, alliances and emergencies (each absent when its option is off) */
  civ6Diplo?: ReturnType<typeof civ6DiploView>;
  /** Golden and dark ages (absent when off) */
  age?: ReturnType<typeof ageView>;
  /** Climate change: the world's emissions, the phase reached, and the mark of the next */
  climate?: { co2: number; phase: number; next?: number; emits: number };
  /** Natural disasters: Food and production floods and eruptions added to tiles you have seen */
  fertile?: Record<number, { food: number; prod: number }>;
  /** Governors (absent when off) */
  governors?: ReturnType<typeof governorsView>;
  civics: null | {
    axes: { poles: [string, string]; value: number; effects: { pole: 0 | 1; step: number; text: string; active: boolean }[] }[];
    open: { id: string; name: string; options: { name: string; text: string; shifts: string }[] }[];
    decided: { name: string; option: string; text: string }[];
    next: string | null;
  };
  /** Governments (null when off): the government in power, its slots, the cards in them, and every government and card */
  governments: null | {
    current: string | null; since: number | null; changeIn: number;
    slots: Record<SlotKind, number>; charter: number; cards: string[];
    governments: { id: string; name: string; text: string; slots: Record<SlotKind, number>; minKnown: number; problem: string }[];
    deck: { id: string; name: string; kind: CardKind; text: string; minKnown: number; problem: string; /** Civ 6 governments: a great-person card (wildcard slots only) */ wild?: boolean }[];
    rivals: { id: number; government: string | null }[];
  };
  /** Buildings outside cities (null when off): works on tiles you can see (and all of yours), and every kind you know of */
  works: null | { tiles: { tile: number; id: string; owner: number; /** what it gives here, in words (shown on hover) */ bonus: string }[]; types: Record<string, ViewWork> };
  /** Roads and railroads on tiles you have seen (level 1 road, 2 railroad) */
  roads?: { tile: number; level: number }[];
  /** Trade routes (absent when off): the caravans you can see running, each with the way it travels (tile by tile, from
   *  the sending city to the other; over the sea when there is no way over land) for the Caravan routes look */
  tradeWays?: { from: number; to: number; owner: number; sea: boolean; way: number[] }[];
  /** Wonders on tiles: the wonders standing on tiles you have seen */
  wonderTiles?: { tile: number; id: string; name: string; owner: number }[];
  /** Districts (absent when off): districts on tiles you have seen, and every kind */
  districts?: { tiles: { tile: number; kind: string; owner: number }[]; types: Record<string, { id: string; name: string; model: string; gives: string; text: string; housing?: number; amenity?: number }> };
  /** null when the Food mechanic is off */
  food: null | { used: number; cap: number; parts: { label: string; amount: number }[]; eaters: { label: string; amount: number }[] };
}

/** Knowledge, resources and unit types an effect's text names. */
export function effectRefs(e: Effect): { knowledge: string[]; resources: string[]; units: string[] } {
  const out = { knowledge: [] as string[], resources: [] as string[], units: [] as string[] };
  for (const c of e.conditions) {
    if (c.kind === 'knows') out.knowledge.push(c.knowledge);
    if (c.kind === 'resourceAtLeast') out.resources.push(c.resource);
  }
  if (e.action.kind === 'produce') out.resources.push(e.action.resource);
  if (e.target === 'unitsOfType' && e.unitType) out.units.push(e.unitType);
  return out;
}

/** Hidden completely if it names anything the player doesn't know. */
export function effectVisible(state: GameState, p: PlayerState, e: Effect): boolean {
  const r = effectRefs(e);
  const res = new Set(knownResources(state, p));
  return r.knowledge.every(k => p.known.includes(k)) && r.resources.every(x => res.has(x))
    && r.units.every(u => p.seenUnitTypes.includes(u) || canBuildUnit(state, p, u));
}

function gatedBy(state: GameState, e: Effect): string[] {
  if (e.id.startsWith('tech:')) return []; // an upgrade's own subject, not a hidden ability
  const r = effectRefs(e);
  const out = [...r.knowledge];
  for (const res of r.resources) {
    const k = Object.values(state.content.knowledge).find(x => x.unlocks.resource === res);
    if (k) out.push(k.id);
  }
  return [...new Set(out)];
}

function viewDie(die: Face[], seen: number[] | undefined, full: boolean, showEffect: (id: string) => boolean): (ViewFace | null)[] {
  // every face value is visible; a face's ability shows only once you know it
  return die.map((f, i) => ({ value: f.value, effect: f.effect && (full || seen?.includes(i)) && showEffect(f.effect) ? f.effect : undefined, until: f.until }));
}

export function viewFor(state: GameState, pid: number): PlayerView {
  const p = state.players[pid];
  const grid = gridOf(state);
  const vis = p.alive ? visibleTiles(state, pid) : new Set<number>(Array.from({ length: grid.size }, (_, i) => i));
  const everything = !p.alive || state.winner !== null;
  const explored = (t: number) => everything || p.explored[t];
  const terr = territory(state);
  const c = state.content;
  const studied = p.studied ?? [];

  const effectIds = new Set<string>();
  const canSee = (id: string) => { const e = c.effects[id]; return !!e && (everything || effectVisible(state, p, e)); };
  const keepEffects = (ids: string[]) => ids.filter(canSee);
  const trees = treesOf(state);
  const knowledgeActive = !schoolTreesOn(state);
  // Direct, recurring yields only. Use visible effects, never undiscovered abilities.
  const treeIncome = (ids: string[], knowledge: number, unit: boolean) => {
    const income: Record<string, number> = {};
    if (knowledgeActive && knowledge > 0) income.knowledge = knowledge;
    for (const tree of trees) {
      if (unit && tree.power !== 'treePower') continue;
      const amount = ids.reduce((n, id) => {
        const e = c.effects[id];
        return n + (e.trigger === 'passive' ? treePowerAmount(e.action, tree.power, tree) : 0);
      }, 0);
      if (amount > 0) income[tree.id] = amount;
    }
    return Object.keys(income).length ? { treeIncome: income } : {};
  };

  const unitTypes: PlayerView['unitTypes'] = {};
  const myUnits = unitsOf(state, pid);
  const addType = (id: string) => {
    if (unitTypes[id]) return;
    const d = c.units[id];
    const own = canBuildUnit(state, p, id) || myUnits.some(u => u.type === id);
    const st = own ? playerUnitStats(state, p, id) : { ...d, domain: d.domain };
    const seen = p.seenFaces[id];
    const full = own || everything;
    const abilities = full || studied.includes(id) ? keepEffects(d.effects) : [];
    const vt: ViewUnitType = {
      ...treeIncome(abilities, d.ponderPower, true),
      id, name: d.name, movement: st.movement, canFound: d.canFound, ...(d.canWork ? { canWork: true } : {}), ponderPower: d.ponderPower, domain: st.domain, home: d.home,
      ...(d.flying ? { flying: true } : {}),
      attack: viewDie(st.attack, seen?.attack, full, canSee), defense: viewDie(st.defense, seen?.defense, full, canSee),
      effects: abilities, tags: d.tags, sigil: d.sigil, icon: d.icon, ...(d.figure ? { figure: d.figure } : {}), tier: d.tier, cls: unitClassOf(c, d), known: own, ...fxOfUnit(state, id),
      cost: own ? d.cost : undefined, resources: own ? d.resources : undefined, food: foodOn(state) ? d.food : 0,
    };
    if (d.shot) vt.shot = viewDie(d.shot, undefined, true, canSee);
    if (maxMana(state, id) && (full || studied.includes(id))) { vt.mana = maxMana(state, id); vt.manaRegen = manaRegenOf(state, id); }
    if (hasLevels(state, id) && (full || studied.includes(id))) vt.levels = progressionOf(state, id).map(st => st.map(g => gainText(state, g)));
    if (fogOn(state)) vt.vision = unitTypeVision(state, id);
    const bonuses = civUnitText(state, d);
    if (bonuses.length) vt.bonuses = bonuses;
    const cn = civClassName(d);
    if (cn) vt.className = cn;
    if (own) {
      vt.base = { attack: d.attack.map(f => ({ value: f.value, effect: f.effect && canSee(f.effect) ? f.effect : undefined })), defense: d.defense.map(f => ({ value: f.value, effect: f.effect && canSee(f.effect) ? f.effect : undefined })), movement: d.movement, domain: d.domain };
      vt.upgrades = p.upgrades.filter(x => x.subject.unit === id);
      vt.alive = myUnits.filter(u => u.type === id).length;
    }
    const cap = carryCapacity(state, d);
    if (full || studied.includes(id)) {
      if (cap) vt.carry = cap;
      if (canStrikeWater(state, { type: id })) vt.strikesWater = true;
      const wm = waterMoveBonus(state, { type: id });
      if (wm) vt.waterMove = wm;
    }
    unitTypes[id] = vt;
    for (const e of abilities) effectIds.add(e);
    for (const f of [...vt.attack, ...vt.defense]) if (f?.effect) effectIds.add(f.effect);
    for (const f of [...(vt.base?.attack ?? []), ...(vt.base?.defense ?? [])]) if (f.effect) effectIds.add(f.effect);
  };
  for (const t of p.seenUnitTypes) addType(t);
  for (const k of p.known) { const u = c.knowledge[k].unlocks.unit; if (u) addType(u); }

  const units: ViewUnit[] = [];
  for (const u of Object.values(state.units)) {
    const mine = u.owner === pid;
    if (!everything && !unitSeenBy(state, u, pid, vis)) continue;
    if (u.carriedBy !== undefined && !mine && !everything && !isGuarded(state, u)) continue; // cargo is hidden inside its ship (a guarded civilian is not)
    addType(u.type);
    const seen = p.seenFaces[u.type];
    const vu: ViewUnit = {
      id: u.id, owner: u.owner, type: u.type, tile: u.tile, movement: u.movement + u.tempMove, shield: u.shield, moved: u.moved, domain: u.domain,
      attack: viewDie(u.attack, seen?.attack, mine || everything, canSee), defense: viewDie(u.defense, seen?.defense, mine || everything, canSee), mine,
      ...(u.wards ? { wards: u.wards.map(w => ({ ...w })) } : {}),
      upgrades: mine || everything ? u.upgrades : 0, carriedBy: u.carriedBy, penalty: elementPenalty(state, u),
      cargo: mine || everything ? cargoOf(state, u).map(x => x.id) : [],
      ...(mine && state.spentNow?.[u.id] !== undefined ? { movesLeft: movesLeftNow(state, u) } : {}),
      ...(mine && raiseSkills(state, u.type).length ? { raiseTargets: raiseTargets(state, u), raises: raiseSkills(state, u.type) } : {}),
      ...(mine && canUnload(state, u.type) ? { unload: unloadView(state, u) } : {}),
    };
    const trim = trimHere(state, u);
    if (trim) {
      const aside = (d: Face[]) => { const keep = fightFaces(d, trim.faces); return d.map((_, i) => i).filter(i => !keep.includes(i)); };
      const where = (state.land ? LAND_NAMES[state.land[u.tile]] : state.terrain[u.tile])?.toLowerCase();
      vu.homeGround = { attack: aside(u.attack), defense: aside(u.defense), why: `${trim.names.join(', ')}${where ? ` (${where})` : ''}` };
    }
    const high = highGroundHere(state, u);
    if (high) {
      const d = dieOfKind(u, dieKind(state, 'defense')), keep = fightFaces(d, (trim?.faces ?? 0) + high.faces);
      vu.highGround = { terrain: high.terrain, name: high.name, defense: d.map((_, i) => i).filter(i => !keep.includes(i)), bonus: high.bonus, why: highGroundText(high.terrain) };
    }
    if (civiliansOn(state)) { if (isGuarded(state, u)) vu.guarded = true; const g = guardedBy(state, u); if (g && (mine || everything || unitSeenBy(state, g, pid, vis))) vu.guards = g.id; }
    if (healthOn(state)) { vu.hp = unitHp(state, u); vu.maxHp = maxHp(state, u); }
    if ((mine || everything) && maxMana(state, u.type)) { vu.mana = unitMana(state, u); if (unitMaxMana(state, u) !== maxMana(state, u.type)) vu.manaMax = unitMaxMana(state, u); }
    if (hasLevels(state, u.type)) {
      const steps = progressionOf(state, u.type), lv = u.level ?? 0;
      const gains = Object.entries(u.levelGains ?? {}).filter(([, n]) => n).map(([s, n]) => gainText(state, { stat: s as LevelStat, amount: n! }).replace(/ \(.*\)$/, ''));
      vu.level = { level: lv, xp: u.levelXp ?? 0, next: lv < steps.length ? nextLevelXp(state, u) : null, max: steps.length, gains, skills: (u.skills ?? []).filter(id => c.effects[id]).map(id => ({ name: c.effects[id].name, text: c.effects[id].text })) };
      if (mine && levelChoiceOn(state)) { const st = steps[lv] ?? []; const ch = levelChoices(state, u).map(g => ({ i: st.indexOf(g), text: gainText(state, g) })); if (ch.length) vu.level.choices = ch; }
    }
    if (u.fortified && fortifyingOn(state)) vu.fortified = u.fortified;
    if (u.general && generalsOn(state)) vu.general = true;
    if (isReligious(state, u)) { const ch = mine ? religiousChoices(state, u) : undefined; vu.religious = { kind: religiousKind(state, u)!, charges: chargesOf(state, u), zeal: zealOf(u), ...(ch?.spread.length ? { spread: ch.spread } : {}), ...(ch?.debate.length ? { debate: ch.debate } : {}) }; }
    if (corpsOn(state)) { if (u.formation) vu.formation = formationName(u); if (mine) { const j = joinTargets(state, u).map(x => x.id); if (j.length) vu.joinable = j; } }
    if (promotionsOn(state) && !isMonster(state, u)) {
      vu.xp = u.xp ?? 0; vu.nextXp = nextPromotionAt(u);
      if (u.promos?.length) vu.promos = u.promos.map(x => PROMOTIONS[x]?.name ?? x);
      if (mine) { const ch = promotionChoices(state, u); if (ch.length) vu.promoChoices = ch.map(id => ({ id, name: PROMOTIONS[id].name, text: PROMOTIONS[id].text })); }
    }
    if (mine) {
      const d = c.units[u.type];
      const rollBonus = u.carriedBy === undefined ? rollAuraStrength(state, u.type) : 0;
      if (rollBonus) vu.auras = [{ stat: 'roll', amount: rollBonus, minDistance: 1, radius: 1 }];
      if (vu.general) (vu.auras ??= []).push({ stat: 'strength', amount: GENERAL_BONUS * 100, percent: true, minDistance: 0, radius: GENERAL_RADIUS });
      vu.sightRadius = isBlind(state, u) ? 0 : state.settings.vision + unitSight(state, u);
      vu.sightRadius = sightRadius(state, u);
      if (cityOnly(state, u)) vu.breach = breachOf(state, u);
      if (d.canFound) {
        const why = !standsFree(state, u) ? 'Aboard a ship: step onto land first.' : foundSiteProblem(state, u.tile, pid);
        vu.canFoundHere = !why;
        if (why) vu.foundBlocked = why;
      } else if (canIsland(state, u.type)) {
        // the Turn to island skill: founding, on the water
        const why = foundProblem(state, u, pid);
        vu.island = true; vu.canFoundHere = !why;
        if (why) vu.foundBlocked = why;
      }
      if (d.canWork && workersOn(state)) {
        if (u.working?.work === 'clear') vu.working = { work: 'clear', name: `clearing of the ${clearingAt(state, u.tile)?.what ?? 'land'}`, progress: u.working.progress, cost: clearingAt(state, u.tile)?.cost ?? 0 };
        else if (u.working) vu.working = u.working.work === 'road' || u.working.work === 'rail'
          ? { work: u.working.work, name: u.working.work === 'road' ? 'Road' : 'Railroad', progress: u.working.progress, cost: u.working.work === 'road' ? ROAD_COST : RAIL_COST }
          : { work: u.working.work, name: c.works![u.working.work].name, progress: u.working.progress, cost: c.works![u.working.work].cost };
        if (builderChargesOn(state)) vu.charges = chargesLeft(u);
        vu.workHere = Object.values(c.works!).filter(w => canBuildWork(state, p, w.id) && w.terrains.includes(state.terrain[u.tile]) && (!w.onResource || w.onResource.includes(state.deposits[u.tile] ?? ''))).sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id))
          .map(w => { const why = workerProblem(state, u, w.id, terr); return { id: w.id, name: w.name, cost: w.cost, resources: w.resources, ...(why ? { blocked: why } : {}) }; });
        // Civ 5 worker actions: clearing a forest, jungle or marsh
        const cl = civWorkerActionsOn(state) ? clearingAt(state, u.tile) : undefined;
        if (cl) { const why = clearProblem(state, u, terr); if (why !== 'not yet known to you') vu.workHere.push({ id: 'clear', name: cl.what === 'forest' ? 'Cut down the forest' : cl.what === 'jungle' ? 'Clear the jungle' : 'Drain the marsh', cost: cl.cost, resources: {}, ...(why ? { blocked: why } : {}) }); }
        // Roads: a road (or a railroad over it) on any land but another realm's
        if (civRoadsOn(state)) for (const k of ROAD_WORKS) {
          const why = roadProblem(state, u, k, terr);
          if (why === 'not yet known to you' || why === 'only on land' || why === 'a city is a road already' || (k === 'rail' && why === 'needs a road first') || (k === 'road' && why === 'a road is already there' && (state.roads?.[u.tile] ?? 0) >= 2)) continue;
          vu.workHere.push({ id: k, name: k === 'road' ? 'Road' : 'Railroad', cost: k === 'road' ? ROAD_COST : RAIL_COST, resources: {}, ...(why ? { blocked: why } : {}) });
        }
      }
      const cap = carryCapacity(state, u);
      if (cap) vu.carrySpace = cap - vu.cargo.length;
      const r = unitRange(state, u);
      if (r && p.alive) { vu.range = r; vu.targets = u.carriedBy === undefined && mayShootNow(state, u) && skillReady(state, u, 'ranged') ? shotTargets(state, pid, u.tile, r, vis, cityOnly(state, u)) : []; }
      if (supportOn(state)) { if (isSupport(state, u)) vu.support = true; const es = escortsOf(state, u)[0]; if (es) vu.escort = es.id; }
      for (const f of [...u.attack, ...u.defense]) if (f.effect && canSee(f.effect)) effectIds.add(f.effect);
    }
    units.push(vu);
  }
  // decoys: foes see a unit that isn't there
  for (const d of state.decoys ?? []) {
    if (d.owner === pid || everything || !vis.has(d.tile) || d.until <= state.turn) continue;
    addType(d.type);
    const def = c.units[d.type], seen = p.seenFaces[d.type];
    units.push({
      id: d.id, owner: d.owner, type: d.type, tile: d.tile, movement: def.movement, shield: 0, moved: false, domain: def.domain,
      attack: viewDie(def.attack, seen?.attack, false, canSee), defense: viewDie(def.defense, seen?.defense, false, canSee), mine: false,
      upgrades: 0, penalty: 0, cargo: [],
    });
  }

  const works: Record<string, ViewWork> = {};
  const addW = (id: string) => {
    if (works[id] || !c.works?.[id]) return;
    const w = c.works[id];
    const known = everything || canBuildWork(state, p, id);
    works[id] = {
      id, name: w.name, tier: w.tier, kind: workMarkKind(w), text: w.text, terrains: w.terrains, known,
      ...(known ? { cost: w.cost, resources: w.resources } : {}),
      ...(neighbourhoodOn(state) && w.adjacency ? { adjacency: adjacencyText(state, p, w.adjacency, 'it') } : {}),
    };
  };
  for (const vu of units) for (const w of vu.workHere ?? []) addW(w.id);

  const workTiles: { tile: number; id: string; owner: number; bonus: string }[] = [];
  if (worksOn(state)) {
    for (const k of Object.keys(state.works ?? {})) {
      const t = Number(k), w = workAt(state, t), owner = landCity(state, t, terr)?.owner ?? -1;
      if (!w || !(everything || vis.has(t) || owner === pid)) continue;
      addW(w.id);
      workTiles.push({ tile: t, id: w.id, owner, bonus: workBonus(state, t, w, owner, pid, terr) });
    }
    for (const k of p.known) { const w = c.knowledge[k].unlocks.work; if (w) addW(w); }
    if (civWorkerActionsOn(state)) works.clear = { id: 'clear', name: 'Clearing', tier: 1, kind: 'clear', text: 'A Worker cuts down a forest (with Mining; its wood gives the city production), clears a jungle (Bronze Working) or drains a marsh (Masonry), leaving plains or grassland.', terrains: ['forest'], known: true, resources: {} };
    if (civRoadsOn(state)) {
      works.road = { id: 'road', name: 'Road', tier: 1, kind: 'road', text: 'A step from road to road costs half a move (a third with Machinery); a city joined to the capital by road earns Gold.', terrains: ['plains', 'forest', 'hills', 'mountains', 'desert'], known: true, cost: ROAD_COST, resources: {} };
      works.rail = { id: 'rail', name: 'Railroad', tier: 6, kind: 'road', text: 'Built over a road: a step from railroad to railroad costs a tenth of a move.', terrains: ['plains', 'forest', 'hills', 'mountains', 'desert'], known: true, cost: RAIL_COST, resources: {} };
    }
  }
  const buildings: PlayerView['buildings'] = {};
  const learnedBonuses = bonusesOf(state, p).map(x => x.b);
  const addB = (id: string) => {
    if (buildings[id]) return;
    const b = c.buildings[id];
    const known = canBuildBuilding(state, p, id);
    const effects = keepEffects(b.effects);
    buildings[id] = {
      ...treeIncome(effects, b.ponderPower + (civFactsOn(state) ? b.civ?.sci ?? 0 : 0), false),
      abilityText: buildingAbilityText(state, b, effects, learnedBonuses),
      ...(b.civ && Object.keys(b.civ).length ? { civ: civBuildingText(b.civ) } : {}),
      id, name: b.name, ponderPower: b.ponderPower, produces: Object.fromEntries(Object.entries(b.produces).filter(([r]) => r === 'food' || everything || knownResources(state, p).includes(r))),
      effects, glyph: b.glyph, cost: known ? b.cost : undefined, resources: known ? b.resources : undefined,
      coastal: b.coastal, waterProduction: b.waterProduction, navalDiscount: b.navalDiscount, known,
      ...(b.prod ? { prod: b.prod } : {}), ...(b.figure ? { figure: b.figure } : {}),
      ...(neighbourhoodOn(state) && b.adjacency ? { adjacency: adjacencyText(state, p, b.adjacency, 'its city') } : {}),
      ...(b.natural ? { wonder: true, natural: true } : b.wonder ? { wonder: true, heldBy: wonderCity(state, id)?.name } : {}),
    };
    for (const e of effects) effectIds.add(e);
  };
  const resOk = (r: Record<string, number>) => Object.entries(r).every(([k, n]) => (p.resources[k] ?? 0) >= n);
  const fb = foodBreakdown(state, pid, terr);
  const used = foodUsed(state, pid, terr);
  const fed = foodOn(state);
  const spare = fed ? fb.cap - used : 99;
  const cities: ViewCity[] = [];
  for (const city of Object.values(state.cities)) {
    if (!explored(city.tile)) continue;
    const mine = city.owner === pid;
    const vc: ViewCity = {
      id: city.id, owner: city.owner, tile: city.tile, name: city.name, capital: city.capital, radius: city.radius,
      buildings: mine || vis.has(city.tile) ? [...city.buildings] : [], defense: city.defense.map(f => ({ value: f.value })), mine,
      coastalDefense: city.coastalDefense,
      ...(mine && city.wards ? { wards: city.wards.map(w => ({ ...w })) } : {}),
      ...(city.bought?.length ? { claimedTiles: city.bought.filter(t => explored(t) && terr[t] === city.id) } : {}),
    };
    if (mine && borderGrowthOn(state)) vc.border = { points: city.border?.points ?? 0, need: borderNeed(city.border?.claimed ?? 0), perTurn: borderCulture(state, city) };
    if (religionOn(state)) {
      if (city.faith !== undefined) { vc.faith = city.faith; if (state.players[city.faith]?.faith?.holy === city.id) vc.holy = true; }
      if (mine && city.pull) vc.pull = { ...city.pull, need: CONVERT_AT };
    }
    const cr = cityRange(state, city);
    if (cr && (mine || vis.has(city.tile))) { vc.range = cr; if (mine && p.alive) vc.targets = state.shotNow?.includes(city.id) ? [] : shotTargets(state, pid, city.tile, cr, vis); }
    for (const b of vc.buildings) addB(b);
    const foresight = (p.foresightUntil ?? 0) >= state.turn;
    if (!mine && foresight && city.build) {
      const [k, id] = city.build.split(':');
      vc.foreseen = k === 'unit' ? c.units[id].name : k === 'work' ? c.works![id].name : k === 'route' ? 'a caravan' : c.buildings[id].name;
    }
    if (mine) {
      const tiles = cityTiles(state, city, terr);
      vc.coastal = isCoastal(state, city, terr);
      vc.build = city.build; vc.progress = city.progress; vc.stalled = !!city.stalled && city.stalled === city.build;
      vc.buildQueue = city.buildQueue?.slice() ?? (city.nextBuild ? [city.nextBuild] : []);
      vc.production = cityOutput(state, city, tiles);
      if (stoneOn(state)) vc.stone = stonesIn(state, tiles);
      if (productionOn(state)) vc.amp = { ...cityAmplifier(state, city), base: cityProduction(state, city, tiles) };
      if (populationOn(state)) {
        const now = cityCitizens(state, city, tiles);
        const plans = {} as Record<CityFocus, PopPlan>;
        for (const f of CITY_FOCI) {
          const k = f === now.focus ? now : cityCitizens(state, { ...city, focus: f }, tiles);
          plans[f] = { worked: k.worked, specialists: k.specialists, idle: k.idle, food: k.food, prod: k.prod, eats: k.eats, net: k.net };
        }
        vc.pop = { size: now.size, growth: now.growth, need: now.need, grow: now.grow, focus: now.focus, plans };
      }
      if (city.build) vc.buildCost = buildCost(state, city, city.build);
      const opts: BuildOption[] = [];
      for (const u of Object.values(c.units)) if (canBuildUnit(state, p, u.id)) {
        addType(u.id);
        const id = `unit:${u.id}`;
        const blocked = buildBlocker(state, p, city, id) ?? undefined;
        opts.push({ id, label: u.name, cost: buildCost(state, city, id), resources: u.resources, kind: 'unit', food: fed ? typeFood(state, u.id) : 0, affordable: (strategicOn(state) ? !unitShortfall(state, p, u.id).length : resOk(u.resources)) && spare >= typeFood(state, u.id), blocked });
      }
      for (const b of Object.values(c.buildings)) if (canBuildBuilding(state, p, b.id)) {
        const id = `building:${b.id}`;
        if (city.buildings.includes(b.id)) continue;
        addB(b.id);
        // Wonders on tiles: the tiles where it may stand (the player picks one)
        const sites = needsSite(state, b.id) ? wonderSites(state, city, b.id, terr) : undefined;
        const blocked = buildBlocker(state, p, city, sites?.length ? `${id}:${sites[0]}` : id) ?? undefined;
        // the short line under it: where it stands, and whether finishing it wins the match
        const win = b.effects.map(e => c.effects[e]).find(e => e?.action.kind === 'winMatch');
        const why = [sites ? `stands on ${b.site!.text}` : '', win ? win.text.replace(/\.$/, '').toLowerCase() : ''].filter(Boolean).join('; ');
        opts.push({ id, label: b.name, cost: b.cost, resources: b.resources, kind: 'building', food: 0, affordable: resOk(b.resources), blocked, ...(sites ? { sites } : {}), ...(why ? { yields: why } : {}) });
      }
      if (worksOn(state) && !workersOn(state)) for (const w of Object.values(c.works!)) if (canBuildWork(state, p, w.id)) {
        addW(w.id);
        const sites = tiles.filter(t => !workSiteProblem(state, city, w, t, terr));
        opts.push({ id: `work:${w.id}`, label: w.name, cost: w.cost, resources: w.resources, kind: 'work', food: 0, affordable: resOk(w.resources), sites, blocked: sites.length ? undefined : `no free ${w.terrains.join(' or ')} in this city's land` });
      }
      if (districtsOn(state)) cityDistrictsView(state, p, city, tiles, terr, vc, opts);
      cityLoyaltyView(state, city, terr, vc);
      if (tradeRoutesOn(state)) {
        for (const t of routeTargets(state, p, city)) {
          const id = `route:${t.id}`, abroad = t.owner !== pid;
          opts.push({ id, label: `Caravan to ${t.name}${abroad ? ` (${state.players[t.owner].name})` : ''}`, cost: tradeCost(state), resources: {}, kind: 'route', food: 0, affordable: true, blocked: buildBlocker(state, p, city, id) ?? undefined, yields: `+${routeYield(state, city, t)} ${abroad ? (goldOn(state) ? 'gold' : 'production here') : `production in ${t.name}`} a turn for ${TRADE_TURNS} turns` });
        }
        vc.routes = (state.routes ?? []).filter(r => state.cities[r.from] && state.cities[r.to] && (r.from === city.id || r.to === city.id)).map(r => {
          const f = state.cities[r.from], t = state.cities[r.to], abroad = f.owner !== t.owner, y = routeYield(state, f, t), out = r.from === city.id;
          return { from: f.name, to: t.name, out, abroad, amount: out ? (abroad ? y : 0) : abroad ? Math.floor(y / 2) : y, gives: out && abroad && goldOn(state) ? 'gold' as const : 'production' as const, left: r.until - state.turn };
        });
      }
      if (worksOn(state) || neighbourhoodOn(state)) vc.extras = cityExtras(state, city, tiles).map(x => ({ label: x.label, gives: x.gives, amount: x.amount }));
      if (goldOn(state)) {
        for (const o of opts) { const gp = o.kind === 'work' ? null : buyPrice(state, city, o.id); if (gp !== null) o.goldPrice = gp; }
        const bp = buyPrice(state, city);
        if (bp !== null) vc.buy = { price: bp, problem: buyProblem(state, city, terr) };
        vc.buyTiles = buyableTiles(state, city, terr);
      }
      if (housingOn(state)) vc.housing = cityHousing(state, city, terr);
      if (amenitiesOn(state)) { const a = cityAmenities(state, city, terr); vc.amenities = { ...a, production: MOOD_PRODUCTION[a.mood] }; }
      if (populationOn(state) && (housingOn(state) || amenitiesOn(state))) vc.growthShare = growthShare(state, city, terr);
      // Civ 5 food: a city training a Settler puts its spare Food into it
      if (civFoodOn(state) && city.build === `unit:${state.content.settler}`) vc.growthShare = { pct: 0, why: 'training a Settler: the spare Food goes into it' };
      vc.buildOptions = opts;
    }
    if (healthOn(state)) { vc.hp = cityHp(state, city); vc.maxHp = cityMaxHp(state, city); }
    cities.push(vc);
  }
  for (const k of p.known) { const b = c.knowledge[k].unlocks.building; if (b) addB(b); }
  if (!cities.some(city => city.mine)) {
    for (const b of Object.values(c.buildings)) if (canBuildBuilding(state, p, b.id)) addB(b.id);
  }

  const known = new Set(everything ? Object.keys(c.resources) : knownResources(state, p));
  const income = resourceIncome(state, pid, terr);
  const slots = strategicOn(state) ? strategicSlots(state, pid, terr) : null;
  const resources: PlayerView['resources'] = {};
  for (const r of known) {
    const d = c.resources[r];
    const neededBy: ViewResource['neededBy'] = [];
    for (const u of Object.values(c.units)) if (u.resources[r] && canBuildUnit(state, p, u.id)) neededBy.push({ kind: 'unit', id: u.id, name: u.name, amount: u.resources[r] });
    for (const b of Object.values(c.buildings)) if (b.resources[r] && canBuildBuilding(state, p, b.id)) neededBy.push({ kind: 'building', id: b.id, name: b.name, amount: b.resources[r] });
    resources[r] = { id: r, name: d.name, terrains: d.terrains, amount: p.resources[r] ?? 0, glyph: d.glyph, income: income[r] ?? 0, neededBy, ...(slots ? { slots: slots[r] ?? { used: 0, cap: 0 } } : {}) };
  }
  const eatGroup = new Map<string, number>();
  const cityCount = citiesOf(state, pid).length;
  if (cityCount) eatGroup.set(`${cityCount} ${cityCount === 1 ? 'city' : 'cities'}`, cityCount);
  const byType = new Map<string, { n: number; food: number }>();
  for (const u of myUnits) { const g = byType.get(u.type) ?? { n: 0, food: 0 }; g.n++; g.food += unitFood(state, u, terr); byType.set(u.type, g); }
  for (const [t, g] of [...byType].sort()) eatGroup.set(`${g.n}× ${c.units[t].name}`, g.food);
  const eaters = [...eatGroup].map(([label, amount]) => ({ label, amount }));
  const knowledge: ViewKnowledge[] = p.known.map(k => {
    const d = c.knowledge[k];
    const effects = keepEffects(d.unlocks.effects ?? []);
    for (const e of effects) effectIds.add(e);
    const f = p.found[k] ?? { from: 'everything', turn: 0 };
    return {
      id: k, name: d.name, kind: d.kind, text: effects.length || d.kind !== 'bonus' ? d.text : '', tier: d.tier,
      ...(d.repeatableUnit ? { rewardUnitName: c.units[d.repeatableUnit].name } : {}),
      // what it brings besides its unlocks, and what the building it unlocks does (held by the building itself)
      ...(() => { const t = [...(d.unlocks.building ? c.buildings[d.unlocks.building]?.bonuses ?? [] : []), ...(d.bonuses ?? [])].map(b => b.text); return t.length ? { bonuses: t } : {}; })(),
      unlocks: { ...d.unlocks, effects }, from: f.from, fromLabel: topicLabel(state, f.from), turn: f.turn, lane: laneOf(d),
    };
  });
  for (const e of p.globalEffects) if (canSee(e)) effectIds.add(e);
  const effects: PlayerView['effects'] = {};
  for (const id of effectIds) { const e = c.effects[id]; if (e) effects[id] = { id, name: e.name, text: e.text, kind: e.action.kind, gatedBy: gatedBy(state, e), ...(manaCost(state, e) ? { mana: manaCost(state, e) } : {}) }; }

  const terrain: (Terrain | null)[] = state.terrain.map((t, i) => (explored(i) ? t : null));
  const landView = state.land ? { land: state.land.map((k, i) => (explored(i) ? k : null)), landYield: LAND_YIELD, landNames: LAND_NAMES } : {};
  const visible = Array.from({ length: grid.size }, (_, i) => vis.has(i));
  const owner = Array.from(terr, (cid, i) => (explored(i) && cid >= 0 ? cid : -1));
  const deposits = state.deposits.map((d, i) => (d && explored(i) && known.has(d) ? d : null));
  const foodDeposits = (state.foodDeposits ?? []).map((f, i) => (explored(i) ? f : 0));
  const pb = ponderBreakdown(state, p);

  return {
    ...(state.settings.prebuilt === 'civ' && !state.settings.custom ? { eras: CIV_ERAS } : {}),
    turn: state.turn, me: pid, seed: state.seed, grid: state.grid, terrain, ...landView, visible, owner, deposits, foodDeposits,
    ...(myUnits.some(u => c.units[u.type].canFound) ? { foundingRadius: bonusesOf(state, p).reduce((r, { b }) =>
      (b.scope === 'realm' || b.scope === 'perCity') && b.radius ? Math.min(4, Math.max(1, r + b.radius)) : r, 1) } : {}),
    players: state.players.map(x => ({
      id: x.id, name: x.name, color: x.color, alive: x.alive, isAI: x.isAI, truceUntil: p.truces[x.id],
      ponders: x.id !== pid && (p.foresightUntil ?? 0) >= state.turn && x.ponderTopic ? topicLabel(state, x.ponderTopic) : undefined,
    })),
    foresight: (p.foresightUntil ?? 0) >= state.turn ? p.foresightUntil! : 0,
    units, cities, unitTypes, buildings, resources, knowledge, upgrades: p.upgrades.map(u => ({ ...u, lane: techLane(state, u.topic) })), effects,
    ponder: {
      basePerCity: civTechOn(state) ? undefined : state.settings.cityPonderPower,
      topic: p.ponderTopic, label: topicLabel(state, p.ponderTopic), power: pb.total, parts: pb.parts,
      topics: topicsFor(state, pid).map(t => ({ ...t, progress: p.ponder[t.topic]?.progress ?? 0 })),
    },
    barren: p.barren.map(t => ({ topic: t, label: topicLabel(state, t) })),
    events: state.events.filter(e => !e.players.length || e.players.includes(pid)),
    winner: state.winner,
    foodPerDeposit: state.settings.foodPerDeposit,
    resourcePerDeposit: DEPOSIT_YIELD,
    ...(slots ? { strategicSlotsPerDeposit: state.settings.strategicPer ?? 2 } : {}),
    mechanics: { ...DEFAULT_MECHANICS, ...(state.settings.mechanics ?? {}) },
    ...(state.settings.dealt ? { dealt: [...state.settings.dealt] } : {}),
    food: fed ? { used, cap: fb.cap, parts: fb.parts, eaters } : null,
    diplomacy: diplomacyView(state, pid),
    turnOrder: sequentialOn(state) ? { active: activePlayer(state), step: state.step ?? 0 } : null,
    victory: victoryConditions(state),
    atlas: openTreeOn(state) ? atlasView(state, p) : null,
    ...(state.settings.trees?.some(t => t.spells) ? { spellbooks: [...(mechanicOn(state, 'spells') ? ['Spellbook'] : []), ...state.settings.trees.filter(t => t.spells).map(t => t.spellbook!)] } : {}),
    ...(spellsOn(state) && Object.values(c.spells!).some(s => s.treeCost) ? { spellSchools: (state.settings.trees ?? []).filter(t => Object.values(c.spells!).some(s => s.treeCost && s.tree === t.id)).map(t => ({
      id: t.id, name: t.name, mark: t.mark ?? '', color: t.color ?? '', mana: manaPaid(state, t.id), power: schoolPurse(state, p, t.id), gain: manaPaid(state, t.id) ? manaIncome(state, p, t.id) : lanePower(state, p, t.id).total,
      spells: Object.values(c.spells!).filter(s => s.treeCost && s.tree === t.id).map(s => {
        const k = Object.values(c.knowledge).find(x => x.unlocks.spell === s.id)!;
        return { id: s.id, name: s.name, ...(s.sign ? { sign: s.sign } : {}), target: s.target, text: s.text, costText: `${rulerSpellCost(state, p, t.id, s.treeCost!)} ${t.name}${manaPaid(state, t.id) ? ' mana' : ''}`, cooldown: s.cooldown, known: p.known.includes(k.id), discovery: k.id };
      }),
    })) } : {}),
    spells: spellsOn(state) ? knownSpells(state, p).map(id => {
      const sp = c.spells![id], f = spellFor(state, p, id);
      const wait = Math.max(0, (p.spellReady?.[id] ?? 0) - state.turn);
      const treeName = state.settings.trees?.find(t => t.id === sp.tree)?.name;
      return { id, name: sp.name, ...(sp.sign ? { sign: sp.sign } : {}), ...(f.treeCost ? { school: sp.tree } : {}), ...(sp.tree ? { book: state.settings.trees?.find(t => t.id === sp.tree)?.spellbook } : {}), tier: sp.tier, target: sp.target, text: sp.treeCost ? sp.text : describeSpell(state, sp.target, f.action, sp.text), ...(sp.land ? { land: sp.land } : {}), cost: f.cost, cooldown: f.cooldown, radius: f.radius, wait,
        costText: [...(f.treeCost ? [`${f.treeCost} ${treeName}${manaPaid(state, sp.tree) ? ' mana' : ''}`] : []), ...Object.entries(f.cost).map(([r, n]) => `${n} ${c.resources[r]?.name ?? r}${p.known.some(k => c.knowledge[k].unlocks.resource === r) ? '' : ' (not yet known to you)'}`)].join(' and '),
        problem: wait ? `ready in ${wait} ${wait === 1 ? 'turn' : 'turns'}` : castShortfall(state, p, id),
        refined: p.spellMods?.[id] ?? { power: 0, cheaper: 0, radius: 0, quicker: 0 }, ...(sp.fx ?? treeFx(state, sp.tree) ? { fx: sp.fx ?? treeFx(state, sp.tree) } : {}) };
    }) : null,
    research: scienceOn(state) ? researchView(state, p) : null,
    works: worksOn(state) ? { tiles: workTiles, types: works } : null,
    ...(districtsOn(state) ? { districts: districtsView(state, pid, everything) } : {}),
    ...(tileWondersOn(state) ? { wonderTiles: Object.entries(state.wonderTiles ?? {}).filter(([t]) => everything || p.explored[+t]).map(([t, id]) => ({ tile: +t, id, name: state.content.buildings[id]?.name ?? 'wonder', owner: wonderCity(state, id)?.owner ?? -1 })) } : {}),
    roads: civRoadsOn(state) || traderRoadsOn(state) ? Object.entries(state.roads ?? {}).filter(([t]) => everything || p.explored[+t]).map(([t, lvl]) => ({ tile: +t, level: lvl })) : undefined,
    ...(tradeRoutesOn(state) ? { tradeWays: tradeWaysView(state, p, everything) } : {}),
    policies: policiesOn(state) ? policiesView(state, p) : null,
    ...(cityStatesOn(state) && !p.minor ? { cityStates: { goldOn: goldOn(state) && !envoysOn(state), goldPer: GOLD_PER_INFLUENCE, friendAt: FRIEND_AT, allyAt: ALLY_AT, ...(envoysOn(state) ? { envoys: { free: freeEnvoys(state, p), every: ENVOY_EVERY } } : {}), list: state.players.filter(m => m.minor).map(m => {
      const cap = Object.values(state.cities).find(c => c.owner === m.id), g = minorGiftKind(state, m.minor!.kind);
      return { id: m.id, name: m.name, color: m.color, kind: m.minor!.kind, gives: g === 'units' ? 'a fighter every 12 turns (every 6 for its ally)' : `+2 ${g === 'thought' ? 'ponder power' : g === 'production' ? 'production in your capital' : g} a turn (+4 for its ally)`, influence: influenceOf(m, p.id), standing: standing(m, p.id), ...(m.minor!.ally !== undefined ? { ally: m.minor!.ally } : {}), met: !!cap && p.explored[cap.tile], alive: m.alive, atWar: atWar(state, p.id, m.id), ...(m.minor!.foes?.[p.id] ? { peaceOn: m.minor!.foes[p.id] } : {}), warProblem: minorWarProblem(state, p, m.id), ...(envoysOn(state) ? { envoys: { mine: envoysAt(m, p.id), rival: Math.max(0, ...Object.entries(m.minor!.envoys ?? {}).filter(([k]) => Number(k) !== p.id).map(([, v]) => v)), problem: envoyProblem(state, p, m.id) } } : {}) };
    }) } } : {}),
    ...(religionOn(state) ? { faith: { amount: p.faith?.amount ?? 0, income: faithIncome(state, p.id), ...(p.faith?.pantheon ? { pantheon: p.faith.pantheon } : {}), ...(p.faith?.founder ? { founder: p.faith.founder } : {}), pantheonCost: PANTHEON_COST, foundCost: FOUND_COST, missionCost: MISSION_COST, gifts: giftsOpen(state), words: GIFT_WORDS,
      pantheonProblem: faithProblem(state, p, 'pantheon', 'production'), foundProblem: faithProblem(state, p, 'found', 'production'), founded: religionsFounded(state), max: maxReligions(state),
      religions: state.players.filter(x => x.faith?.founder).map(x => ({ pid: x.id, gift: x.faith!.founder!, holy: state.cities[x.faith!.holy!]?.name ?? 'lost', followers: followersOf(state, x.id).length })),
      ...(theologyOn(state) ? { units: (['missionary', 'apostle'] as const).map(k => ({ kind: k, name: RELIGIOUS[k].name, cost: RELIGIOUS[k].cost, cities: citiesOf(state, p.id).map(c => { const why = religiousBuyProblem(state, p, k, c); return { id: c.id, name: c.name, ...(why ? { problem: why } : {}) }; }) })) } : {}) } } : {}),
    ...(greatPeopleOn(state) ? { greats: { points: { ...(p.greats?.points ?? { scholar: 0, architect: 0, merchant: 0, artist: 0 }) }, rates: greatRates(state, p), need: greatNeed(p.greats?.born ?? 0), waiting: [...(p.greats?.waiting ?? [])], names: GREAT_NAMES, texts: Object.fromEntries(GREAT_KINDS.map(k => [k, greatText(state, k)])) as Record<GreatKind, string> } } : {}),
    ...(happinessOn(state) ? { happiness: { ...happinessOf(state, p.id), production: happinessProduction(state, p.id), points: p.golden?.points ?? 0, need: goldenNeed(p.golden?.ages ?? 0), golden: inGoldenAge(state, p.id) ? (p.golden!.until! - state.turn + 1) : 0 } } : {}),
    gold: goldOn(state) ? { amount: p.gold ?? 0, ...goldBreakdown(state, p), debt: civDeficitOn(state) ? { turns: p.debtTurns ?? 0, at: DEBT_TURNS } : null } : null,
    governments: governmentsOn(state) ? governmentsView(state, p) : null,
    civics: civicsOn(state) ? civicsView(state, p) : null,
    ...(governorsOn(state) ? { governors: governorsView(state, p) } : {}),
    ...(agesOn(state) ? { age: ageView(state, p) } : {}),
    ...(climateOn(state) ? { climate: { co2: state.climate?.co2 ?? 0, phase: state.climate?.phase ?? 0, ...((state.climate?.phase ?? 0) < CLIMATE_PHASES ? { next: phaseAt(state, (state.climate?.phase ?? 0) + 1) } : {}), emits: emissionsOf(state, p) } } : {}),
    ...(disastersOn(state) ? { fertile: Object.fromEntries(Object.entries(state.fertile ?? {}).filter(([t]) => everything || p.explored[+t])) } : {}),
    ...(grievancesOn(state) || alliancesOn(state) || emergenciesOn(state) ? { civ6Diplo: civ6DiploView(state, p) } : {}),
    dynasty: rulerOf(state, p) ? (schoolDynastyOn(state) ? schoolDynastyView(state, p) : dynastyView(state, p)) : null,
    lanes: lanesOf(state).slice(1).map(l => laneView(state, p, l)),
    ...(schoolTreesOn(state) ? { noKnowledge: true } : {}),
    ...(actionPointsOn(state) ? { ap: actionPoints(state, p) } : {}),
    season: seasonsOn(state) ? { name: currentSeason(state), turnsLeft: seasonTurnsLeft(state), length: seasonLength(state) } : null,
    wonders: wondersOn(state) ? Object.values(c.buildings).filter(b => b.wonder && !b.natural).flatMap(b => {
      const at = wonderCity(state, b.id);
      if (!at && !everything && !canBuildBuilding(state, p, b.id)) return [];
      return [{ id: b.id, name: b.name, ...(at ? { city: at.name, owner: at.owner } : {}) }];
    }) : null,
    centreTile: state.centreTile,
    ...(state.ruins ? { ruins: state.ruins.filter(explored) } : {}),
    ...(stoneOn(state) ? { stones: state.stones!.filter(explored), stoneProduction: STONE_PRODUCTION } : {}),
    ...(MAP_RESOURCES.some(r => mapResourceOn(state, r.id)) ? { mapResources: MAP_RESOURCES.filter(r => mapResourceOn(state, r.id)).map(r => ({ id: r.id, name: r.name, tiles: resourceTiles(state, r.id)!.filter(explored), gives: mapResourceGives(state, r), each: mapResourceEach(state, r) })) } : {}),
    ...(state.naturalWonders && state.content.naturalWonders ? { naturalWonders: state.naturalWonders.filter(w => explored(w.tile)).map(w => {
      const d = state.content.naturalWonders![w.id];
      return { tile: w.tile, id: w.id, name: d.name, find: d.findText, gift: state.content.buildings[d.building].effects.map(e => state.content.effects[e]?.text ?? '').filter(Boolean), foundBy: w.foundBy ?? null };
    }) } : {}),
    winReason: state.winReason,
    supply: fed ? undefined : civFoodOn(state) ? (s => ({ used: s.units, cap: s.supply, penalty: s.penalty }))(civSupply(state, pid)) : { used: myUnits.length, cap: supplyCap(state, pid) },
  };
}

/** Trees: a tree besides Knowledge, as the Knowledge tree is shown (pondering or research, the atlas). */
function laneView(state: GameState, p: PlayerState, lane: string): LaneView {
  const def = treeOf(state, lane)!;
  return withLane(state, p, lane, () => {
    const pw = lanePower(state, p, lane);
    const nodes = Object.values(state.content.knowledge).filter(k => k.tree === lane);
    return {
      id: lane, name: def.name, unit: def.unit, mark: def.mark, color: def.color, ...(def.gather ? { gather: def.gather } : {}),
      known: nodes.filter(k => p.known.includes(k.id)).length, total: nodes.length,
      ponder: {
        basePerCity: perCity(state, def),
        topic: p.ponderTopic, label: topicLabel(state, p.ponderTopic), power: pw.total, parts: pw.parts,
        topics: topicsFor(state, p.id).map(t => ({ ...t, progress: p.ponder[t.topic]?.progress ?? 0 })),
      },
      barren: p.barren.map(t => ({ topic: t, label: topicLabel(state, t) })),
      atlas: openTreeOn(state) ? atlasView(state, p) : null,
      research: scienceOn(state) ? researchView(state, p) : null,
    };
  });
}

function policiesView(state: GameState, p: PlayerState): NonNullable<PlayerView['policies']> {
  const pc = state.content.policies!, mine = p.policies ?? [];
  const txt = (id: string) => state.content.effects[id]?.text ?? '';
  const cb = cultureBreakdown(state, p);
  return {
    culture: p.culture ?? 0, perTurn: cb.total, parts: cb.parts, cost: policyCost(state, p), adopted: adoptedCount(p),
    branches: Object.values(pc.branches).map(b => ({
      id: b.id, name: b.name, open: mine.includes(`branch:${b.id}`), crowned: mine.includes(`crown:${b.id}`),
      problem: mine.includes(`branch:${b.id}`) ? '' : policyProblem(state, p, `branch:${b.id}`, true), minKnown: b.minKnown, excludes: b.excludes,
      opener: txt(b.opener), crown: txt(b.crown),
      policies: b.policies.map(id => ({ id, name: pc.policies[id].name, text: txt(pc.policies[id].effect), adopted: mine.includes(id), problem: mine.includes(id) ? '' : policyProblem(state, p, id, true), requires: pc.policies[id].requires })),
    })),
    rivals: state.players.filter(x => x.id !== p.id && x.alive && !x.wild && !x.minor).map(x => ({ id: x.id, adopted: adoptedCount(x), branches: (x.policies ?? []).filter(y => y.startsWith('branch:')).map(y => pc.branches[y.slice(7)].name) })),
  };
}

/** Someone who may be married: what a player sees of them. */
export interface SuitorView { name: string; sex: Sex; school: string; house: string; age: number; born: number; stats: number[]; traits: { name: string; text: string; flaw?: boolean }[] }
export interface CharacterView {
  /** Dynasties of Holy, Death and Nature: a man or a woman */
  sex?: Sex;
  id: number; name: string; house: string; age: number; born: number; died: number | null;
  stats: number[]; traits: { name: string; text: string; flaw?: boolean }[];
  spouse: number | null; parents: number[]; children: number[];
  reign: [number, number | null] | null; regent: boolean;
}
const traitView = (t: string) => ({ name: DYNASTY_TRAITS[t]?.name ?? t, text: DYNASTY_TRAITS[t]?.text ?? '', ...(DYNASTY_TRAITS[t]?.flaw ? { flaw: true } : {}) });
function characterView(state: GameState, c: Character): CharacterView {
  const tr = state.content.characters?.traits ?? {};
  // the day each will die is the world's secret: only the dead show theirs
  return {
    id: c.id, name: c.name, house: c.house, age: characterAge(state, c), born: c.born, died: c.died ?? null,
    stats: [...c.stats], traits: c.sex ? c.traits.map(traitView) : c.traits.map(t => ({ name: tr[t]?.name ?? t, text: state.content.effects[tr[t]?.effect ?? '']?.text ?? '' })),
    spouse: c.spouse ?? null, parents: c.parents ? [...c.parents] : [], children: [...c.children],
    reign: c.reign ? [c.reign[0], c.reign[1] ?? null] : null, regent: !!c.regent, ...(c.sex ? { sex: c.sex } : {}),
  };
}
/** Trade routes: the ways your caravans travel, and those of others between cities you have both seen. */
function tradeWaysView(state: GameState, p: PlayerState, everything: boolean): NonNullable<PlayerView['tradeWays']> {
  const g = gridOf(state);
  return (state.routes ?? []).flatMap((r): NonNullable<PlayerView['tradeWays']> => {
    const a = state.cities[r.from], b = state.cities[r.to];
    if (!a || !b) return [];
    if (!everything && r.owner !== p.id && !(p.explored[a.tile] && p.explored[b.tile])) return [];
    const land = landWay(state, a.tile, b.tile);
    if (land.length) return [{ from: a.id, to: b.id, owner: r.owner, sea: false, way: [a.tile, ...land] }];
    // no way over land: the shortest way over the water (straight across when there is none)
    const prev = new Map<number, number>([[a.tile, -1]]), queue = [a.tile];
    for (let i = 0; i < queue.length && !prev.has(b.tile); i++) {
      const t = queue[i];
      for (const n of g.neighbors(t)) if (!prev.has(n) && (n === b.tile || isWater(state, n))) { prev.set(n, t); queue.push(n); }
    }
    const way: number[] = [];
    if (prev.has(b.tile)) for (let t = b.tile; t !== -1; t = prev.get(t)!) way.unshift(t);
    return [{ from: a.id, to: b.id, owner: r.owner, sea: true, way: way.length ? way : [a.tile, b.tile] }];
  });
}
function dynastyView(state: GameState, p: PlayerState): NonNullable<PlayerView['dynasty']> {
  const r = rulerOf(state, p)!, heir = heirOf(state, p), terrOn = state.settings.mechanics?.food;
  const people = Object.values(state.characters!).filter(c => c.owner === p.id).sort((a, b) => a.id - b.id).map(c => characterView(state, c));
  const v = (i: number) => r.stats[i];
  const valor = v(1) >= 7 ? 'your units roll +1 in every fight' : v(1) <= 2 ? 'your units roll −1 in every fight' : 'nothing (7 or more: +1 to your units\' rolls; 2 or less: −1)';
  const stats = [
    { name: STATS[0], value: v(0), gives: `+${Math.floor(v(0) / 3)} ponder power` },
    { name: STATS[1], value: v(1), gives: valor },
    { name: STATS[2], value: v(2), gives: `+${Math.floor(v(2) / 3)} production in your capital` },
    { name: STATS[3], value: v(3), gives: terrOn ? `+${Math.floor(v(3) / 3)} to your Food limit` : `+${Math.floor(v(3) / 4)} production in your capital` },
  ];
  const tr = state.content.characters!.traits;
  const rivals = state.players.filter(q => q.id !== p.id && q.alive && !q.wild && !q.minor).flatMap(q => {
    const rr = rulerOf(state, q);
    return rr ? [{ realm: q.name, color: q.color, name: rr.name, age: characterAge(state, rr), house: rr.house, stats: [...rr.stats], traits: rr.traits.map(t => tr[t]?.name ?? t) }] : [];
  });
  return { house: p.house ?? r.house, ruler: r.id, heir: heir?.id ?? null, line: lineOf(state, p).slice(0, 6).map(c => c.id), people, stats, rivals };
}
/** Dynasties of Holy, Death and Nature: the family, what the ruler's numbers give, the suitors waiting, and the rival rulers. */
function schoolDynastyView(state: GameState, p: PlayerState): NonNullable<PlayerView['dynasty']> {
  const r = rulerOf(state, p)!, points = dynastyPoints(state), tree = (id: string) => state.settings.trees?.find(t => t.id === id)?.name ?? id;
  const line = lineOf(state, p);
  return {
    house: p.house ?? r.house, ruler: r.id, heir: line[0]?.id ?? null, line: line.slice(0, 6).map(c => c.id),
    people: Object.values(state.characters!).filter(c => c.owner === p.id).sort((a, b) => a.id - b.id).map(c => characterView(state, c)),
    stats: DYNASTY_STATS.map((s, i) => ({ name: s.name, value: r.stats[i], gives: `+${Math.floor(r.stats[i] / points)} ${s.gives === 'production' ? 'production a turn in your capital' : `${tree(s.school!)} ${s.gives} a turn`}` })),
    rivals: state.players.filter(q => q.id !== p.id && q.alive && !q.wild && !q.minor).flatMap(q => {
      const x = rulerOf(state, q);
      return x ? [{ realm: q.name, color: q.color, name: x.name, age: characterAge(state, x), house: x.house, stats: [...x.stats], traits: x.traits.map(t => traitWords([t])), ...(x.sex ? { sex: x.sex } : {}) }] : [];
    }),
    suits: Object.entries(p.suits ?? {}).map(([id, s]) => ({ person: Number(id), ...(s.next !== undefined ? { next: s.next } : {}), offers: s.offers.map(o => ({ name: o.name, sex: o.sex, school: tree(o.school), house: o.house, age: state.turn - o.born, born: o.born, stats: [...o.stats], traits: o.traits.map(traitView) })) })),
    wait: suitorWait(state), points,
  };
}
function civicsView(state: GameState, p: PlayerState): NonNullable<PlayerView['civics']> {
  const cc = state.content.civics!, txt = (id: string) => state.content.effects[id]?.text ?? '';
  const axes = p.civics?.axes ?? AXES.map(() => 0), held = new Set(poleEffects(state, p));
  const shiftText = (sh: { axis: number; amount: number }[]) => sh.map(x => `${Math.abs(x.amount)} toward ${AXES[x.axis][x.amount < 0 ? 0 : 1]}`).join(', ');
  const chosen = p.civics?.chosen ?? {};
  const later = Object.values(cc.civics).filter(c => chosen[c.id] === undefined && !openCivics(state, p).includes(c)).sort((a, b) => (a.minKnown + a.minCities * 3) - (b.minKnown + b.minCities * 3))[0];
  return {
    axes: AXES.map((poles, a) => ({ poles, value: axes[a] ?? 0, effects: ([0, 1] as const).flatMap(k => POLE_STEPS.map((step, i) => ({ pole: k, step, text: txt(cc.poles[a][k][i]), active: held.has(cc.poles[a][k][i]) }))) })),
    open: openCivics(state, p).map(c => ({ id: c.id, name: c.name, options: c.options.map(o => ({ name: o.name, text: txt(o.effect), shifts: shiftText(o.shifts) })) })),
    decided: Object.entries(chosen).map(([id, k]) => ({ name: cc.civics[id]?.name ?? id, option: cc.civics[id]?.options[k].name ?? '', text: txt(cc.civics[id]?.options[k].effect ?? '') })),
    next: later ? (later.minCities ? `with ${later.minCities} cities` : `after ${later.minKnown} discoveries`) : null,
  };
}

function governmentsView(state: GameState, p: PlayerState): NonNullable<PlayerView['governments']> {
  const gc = state.content.governments!;
  const txt = (id: string) => state.content.effects[id]?.text ?? '';
  const wait = p.government && p.governedSince !== undefined ? Math.max(0, p.governedSince + GOVERNMENT_COOLDOWN - state.turn) : 0;
  return {
    current: p.government ?? null, since: p.governedSince ?? null, changeIn: wait,
    slots: slotsOf(state, p), charter: charterSlots(state, p), cards: [...(p.cards ?? [])],
    governments: Object.values(gc.governments).map(g => ({ id: g.id, name: g.name, text: txt(g.effect), slots: { ...g.slots }, minKnown: g.minKnown, problem: p.government === g.id ? '' : governmentProblem(state, p, g.id) })),
    deck: Object.values(gc.cards).map(c => ({ id: c.id, name: c.name, kind: c.kind, text: txt(c.effect), minKnown: c.minKnown, problem: p.known.length < c.minKnown ? `opens after ${c.minKnown} discoveries` : c.civic && !p.known.includes(c.civic) ? `needs ${state.content.knowledge[c.civic]?.name ?? 'its civic'}` : '', ...(c.wild ? { wild: true } : {}) })),
    rivals: state.players.filter(x => x.id !== p.id && x.alive && !x.wild && !x.minor).map(x => ({ id: x.id, government: x.government ? gc.governments[x.government]?.name ?? null : null })),
  };
}

/** Neighbourhood: an adjacency in words ("+1 production for every 2 hills tiles next to its city"). */
export function adjacencyText(state: GameState, p: PlayerState, adj: Adjacency, host: string): string {
  const c = state.content;
  const gives = adj.gives === 'production' ? 'production' : adj.gives === 'ponder' ? 'ponder power' : adj.gives === 'food' ? 'Food'
    : knownResources(state, p).includes(adj.gives) || !p.alive ? c.resources[adj.gives]?.name ?? adj.gives : 'of a resource you do not know yet';
  const thing = adj.near === 'work' ? 'work' : adj.near === 'city' ? 'city' : adj.near === 'water' ? 'water tile' : `${adj.near} tile`;
  return `+1 ${gives} for every ${adj.per > 1 ? `${adj.per} ${thing}s` : thing} next to ${host}`;
}

export function topicsFor(state: GameState, pid: number): { topic: Topic; label: string }[] {
  const p = state.players[pid];
  const out: { topic: Topic; label: string }[] = [];
  const add = (t: Topic) => { if (canPonder(state, p, t) && topicUseful(state, p, t) && !out.some(o => o.topic === t)) out.push({ topic: t, label: topicLabel(state, t) }); };
  for (const t of TERRAINS) add(`terrain:${t}`);
  for (const u of p.seenUnitTypes) add(`unit:${u}`);
  const seenB = new Set<string>();
  for (const c of Object.values(state.cities)) if (c.owner === pid || p.explored[c.tile]) for (const b of c.buildings) seenB.add(b);
  for (const b of seenB) add(`building:${b}`);
  for (const k of p.known) add(`knowledge:${k}`);
  return out;
}

export { citiesOf };

/** A spell's text with its refined numbers. */
function describeSpell(state: GameState, target: SpellTarget, a: Action, base: string): string {
  const aim = base.split(':')[0];
  const n = { resource: (id: string) => state.content.resources[id]?.name ?? id, unit: (id: string) => state.content.units[id]?.name ?? id, knowledge: (id: string) => state.content.knowledge[id]?.name ?? id };
  const tgt = { foeUnit: "the foe's unit", ownUnit: 'your unit', army: 'every unit of yours', tile: 'there', foeCity: 'you', ownCity: 'your city', realm: 'you' }[target];
  const body = a.kind === 'summon' ? `${a.unit ? `one ${n.unit(a.unit)}` : 'a unit'} answers your call there for ${a.turns} turns` : a.kind === 'fog' ? `fog covers the land there for ${a.turns} turns` : a.kind === 'reveal' ? 'the land around it is revealed' : a.kind === 'razeTerrain' ? `the land there becomes ${a.to}` : actionText(a, tgt, n);
  return `${aim}: ${body}.`;
}
/** Shared by the city card and the atlas. Callers supply only the effects their view can reveal. */
function buildingAbilityText(state: GameState, b: BuildingDef, ids: string[], bonuses: KnowledgeBonus[]): string[] {
  // what the building does itself, then what discoveries add to it
  const lines = [...(b.bonuses ?? []).map(x => x.text), ...bonuses.filter(x => x.scope === 'building' && x.building === b.id).map(x => x.text)];
  const flatScience = civFactsOn(state) ? b.civ?.sci ?? 0 : 0;
  const knowledge = b.ponderPower + flatScience;
  const explainKnowledge = knowledge > 0 && !schoolTreesOn(state);
  if (explainKnowledge) {
    const unit = state.settings.mechanics?.science ? 'research' : 'ponder power';
    lines.push(describeTreeIncome(knowledge, unit, 'Knowledge').description);
  } else if (b.ponderPower) lines.push(`${b.ponderPower > 0 ? '+' : '−'}${Math.abs(b.ponderPower)} ponder power while it stands.`);
  if (b.civ) lines.push(...civBuildingText(explainKnowledge && flatScience ? { ...b.civ, sci: 0 } : b.civ));
  const trees = treesOf(state);
  const amounts = new Map<typeof trees[number], number>();
  for (const id of ids) {
    const e = state.content.effects[id];
    if (!e) continue;
    const tree = e.trigger === 'passive' && !e.conditions.length
      ? trees.find(t => treePowerAmount(e.action, t.power, t) > 0) : undefined;
    if (tree) amounts.set(tree, (amounts.get(tree) ?? 0) + treePowerAmount(e.action, tree.power, tree));
    else lines.push(e.text);
  }
  for (const [tree, amount] of amounts) lines.push(describeTreeIncome(amount, tree.unit, tree.name).description);
  return lines;
}
/** What a discovery's unit, building, wonder, work or resource does, line by line (the open tree's cards). */
function unlockDoes(state: GameState, k: GameState['content']['knowledge'][string], bonuses: KnowledgeBonus[]): string[] {
  const c = state.content, out: string[] = [];
  const eff = (id: string) => { const e = c.effects[id]; return e ? `${e.name ? `${e.name}: ` : ''}${e.text}` : ''; };
  const u = k.unlocks.unit ? c.units[k.unlocks.unit] : undefined;
  if (u) {
    if (u.ponderPower) out.push(`${u.ponderPower > 0 ? '+' : '−'}${Math.abs(u.ponderPower)} ponder power while it lives.`);
    if (state.settings.mechanics?.food !== false && u.food) out.push(`Eats ${u.food} Food from your Food limit.`);
    out.push(...civUnitText(state, u));
    for (const e of u.effects) { const t = eff(e); if (t) out.push(t); }
    for (const [die, faces] of [['Attack', u.attack], ['Defense', u.defense]] as const) for (const f of faces) if (f.effect && c.effects[f.effect]) out.push(`${die} face ${f.value}: ${c.effects[f.effect].text}`);
    if (!out.length) out.push('No special abilities: it fights with its dice alone.');
    const cn = civClassName(u);
    if (cn) out.unshift(`Class: ${cn}.`);
  }
  const b = k.unlocks.building ? c.buildings[k.unlocks.building] : undefined;
  if (b) {
    if (b.wonder) out.push('A wonder: only one city in the world can raise it, and it takes no building slot.');
    if (b.coastal) out.push('Coastal cities only.');
    out.push(...buildingAbilityText(state, b, b.effects, bonuses));
    if (b.prod) out.push(prodText(b.prod));
    for (const [r, n] of Object.entries(b.produces)) out.push(r === 'food' ? `+${n} Food limit while it stands.` : `+${n} ${c.resources[r]?.name ?? r} each turn.`);
    if (b.waterProduction) out.push(`+1 production for every ${b.waterProduction} water tiles the city holds.`);
    if (b.navalDiscount) out.push(`Ships cost ${Math.round(b.navalDiscount * 100)}% less to build there.`);
    if (!out.length || (out.length === 1 && b.wonder)) out.push('Nothing more: it fills a building slot for what it costs.');
  }
  const w = k.unlocks.work ? c.works?.[k.unlocks.work] : undefined;
  if (w && w.text && w.text !== k.text) out.push(w.text);
  const r = k.unlocks.resource ? c.resources[k.unlocks.resource] : undefined;
  if (r) {
    const need = [...Object.values(c.units).filter(x => !x.monster && x.resources[r.id]).map(x => `${x.name} (${x.resources[r.id]})`), ...Object.values(c.buildings).filter(x => x.resources[r.id]).map(x => `${x.name} (${x.resources[r.id]})`)];
    out.push(`Its deposits show on the map; a city gathers from the ones in its land.`);
    if (need.length) out.push(`Needed by: ${need.join(', ')}.`);
  }
  return out;
}
function atlasView(state: GameState, p: PlayerState): AtlasNode[] {
  const c = state.content;
  const learnedBonuses = bonusesOf(state, p).map(x => x.b);
  const preview = (k: KnowledgeDef) => unlockDoes(state, k, !p.known.includes(k.id) && k.bonuses ? learnedBonuses.concat(k.bonuses) : learnedBonuses);
  // a bundle's member is drawn as its bundle
  const lead = (id?: string) => (id && c.knowledge[id]?.partOf) || id;
  const by = (key: 'unit' | 'building' | 'spell', id: string) => lead(Object.values(c.knowledge).find(k => k.unlocks[key] === id)?.id);
  const paths = scienceOn(state) ? researchPaths(state, p) : undefined;
  // pondering: for each topic you can ponder now, the chance of each thing it may find next
  const odds = new Map<string, { topic: string; label: string; chance: number }[]>();
  if (!scienceOn(state)) for (const t of topicsFor(state, p.id)) for (const [id, ch] of ponderOdds(state, p, t.topic)) (odds.get(id) ?? odds.set(id, []).get(id)!).push({ topic: t.topic, label: t.label, chance: ch });
  const need = (r: Record<string, number>) => Object.entries(r).map(([id, n]) => `${n} ${c.resources[id]?.name ?? id}`).join(', ');
  const detailOf = (k: KnowledgeDef) => {
    const u = k.unlocks.unit ? c.units[k.unlocks.unit] : undefined, b = k.unlocks.building ? c.buildings[k.unlocks.building] : undefined;
    const flyers = [...new Set([k.unlocks.unit, k.repeatableUnit])].flatMap(id => id && c.units[id]?.flying ? [`${c.units[id].name} (Flying): ${FLYING_DESCRIPTION}`] : []);
    const extraCost = (def: { resources: Record<string, number> }) => Object.keys(def.resources).length ? `Also requires ${need(def.resources)}.` : '';
    const detail = u ? `${u.name}: Movement ${u.movement}${fogOn(state) ? `, Vision ${unitTypeVision(state, u.id)}` : ''}${!u.flying && u.domain !== 'land' ? `, ${u.domain === 'water' ? 'a ship' : 'goes on land and water'}` : ''}. ${extraCost(u)}`.trim()
      : b ? [extraCost(b), b.ponderPower && `Ponder power ${b.ponderPower > 0 ? '+' : ''}${b.ponderPower}.`, b.prod && `Production ${b.prod > 0 ? '+' : ''}${b.prod}.`].filter(Boolean).join(' ')
      : k.unlocks.work && c.works?.[k.unlocks.work] ? `${c.works[k.unlocks.work].name}: costs ${c.works[k.unlocks.work].cost} production${Object.keys(c.works[k.unlocks.work].resources).length ? ` and ${need(c.works[k.unlocks.work].resources)}` : ''}.`
      : k.unlocks.resource ? `Found in ${c.resources[k.unlocks.resource].terrains.join(' and ')} land.` : '';
    return [detail, ...flyers].filter(Boolean).join(' ');
  };
  return Object.values(c.knowledge).filter(k => inLane(k) && !k.partOf).map(k => {
    const group = [k, ...(k.bundle ?? []).map(m => c.knowledge[m]).filter(Boolean)];
    const productionCosts = group.flatMap(g => [
      ...(g.unlocks.unit ? [{ kind: 'unit' as const, name: c.units[g.unlocks.unit].name, cost: c.units[g.unlocks.unit].cost }] : []),
      ...(g.unlocks.building ? [{ kind: 'building' as const, name: c.buildings[g.unlocks.building].name, cost: c.buildings[g.unlocks.building].cost }] : []),
    ]);
    const uk = group.find(g => g.unlocks.unit), u = uk ? c.units[uk.unlocks.unit!] : undefined;
    const detail = detailOf(k);
    const sources = k.sources.map(t => {
      const [kind, id] = t.split(':');
      const via = kind === 'knowledge' ? lead(id) : kind === 'unit' ? by('unit', id) : kind === 'building' ? by('building', id) : kind === 'spell' ? by('spell', id) : undefined;
      return { topic: t, label: topicLabel(state, t), ...(via ? { via } : {}) };
    });
    const open = scienceOn(state) ? researchable(state, p, k.id)
      : (!p.known.includes(k.id) || !!k.repeatableUnit) && tierAllowed(p, k.tier) && requirementsKnown(state, p, k) && k.sources.some(t => canPonder(state, p, t));
    const needs = strictOrderOn(state) ? knowledgeNeeds(state, k.id).map(n => ({ id: n, name: c.knowledge[n].name, known: p.known.includes(n) })) : undefined;
    const path = paths && (!p.known.includes(k.id) || k.repeatableUnit) ? paths.get(k.id) ?? null : undefined;
    const dice = u ? {
      attack: u.attack.map(f => ({ value: f.value, ...(f.effect ? { effect: f.effect } : {}) })),
      defense: u.defense.map(f => ({ value: f.value, ...(f.effect ? { effect: f.effect } : {}) })),
      faceEffects: Object.fromEntries([...u.attack, ...u.defense].flatMap(f => f.effect && c.effects[f.effect] ? [[f.effect, { id: f.effect, name: c.effects[f.effect].name, text: c.effects[f.effect].text, kind: c.effects[f.effect].action.kind, gatedBy: [] }]] : [])),
    } : undefined;
    return { ...(k.repeatableUnit ? { rewardUnitName: c.units[k.repeatableUnit].name } : {}),
      id: k.id, name: k.name, kind: k.kind, tier: k.tier, ...(productionCosts.length ? { productionCosts } : {}), ...(k.col !== undefined ? { col: k.col, row: k.row ?? 0 } : {}), text: k.text, detail, ...(dice ? { dice } : {}), ...(odds.get(k.id) ? { odds: odds.get(k.id)!.sort((a, b) => b.chance - a.chance || a.label.localeCompare(b.label)) } : {}), does: group.flatMap(preview), ...(group.length > 1 ? { bundle: group.slice(1).map(g => ({ id: g.id, name: g.name, kind: g.kind, text: g.text, detail: detailOf(g) })) } : {}), sources, known: p.known.includes(k.id), open, cost: researchCost(state, p, k.id), ...(needs?.length ? { needs } : {}), ...(path !== undefined ? { path } : {}), ...(boostsOn(state) && k.boost && !p.known.includes(k.id) ? { boost: boostView(state, p, k) } : {}) };
  });
}
function researchView(state: GameState, p: PlayerState): NonNullable<PlayerView['research']> {
  const r = p.research ?? { target: '', progress: 0 };
  const label = (id?: string) => !id ? '' : id.startsWith('tech:') ? techFor(state.content, id.split(':').slice(1, -1).join(':'), Number(id.split(':').pop()))?.name ?? id : state.content.knowledge[id]?.name ?? id;
  const step = researchStep(state, p);
  return {
    target: r.target, targetLabel: label(r.target), step, stepLabel: label(step), progress: r.progress, cost: step ? researchCost(state, p, step) : 0,
    // (a tree besides Knowledge: its own power)
    power: currentLane() === 'knowledge' ? ponderPowerOf(state, p) : lanePower(state, p, currentLane()).total,
    path: researchRoute(state, p, r.target),
    refinements: refinements(state, p).map(id => { const t = techFor(state.content, id.split(':').slice(1, -1).join(':'), Number(id.split(':').pop()))!; return { id, name: t.name, text: t.text, cost: researchCost(state, p, id) }; }),
  };
}

function diplomacyView(state: GameState, pid: number): ViewDiplomacy | null {
  if (!anyDiplomacy(state)) return null;
  const p = state.players[pid];
  const vd = (d: Deal): ViewDeal => ({ id: d.id, from: d.from, to: d.to, peace: d.peace, pact: d.pact, give: d.give, take: d.take, text: dealText(state, d), expires: d.expires, problem: dealProblem(state, d) });
  const mine = new Set(knownResources(state, p));
  const k = state.content.knowledge;
  const lore = (ids: string[]) => ids.map(id => ({ id, name: k[id].name })).sort((a, b) => a.name.localeCompare(b.name));
  const met = new Set(realmsMet(state, p));
  const known = [pid, ...[...met].filter(id => state.players[id].alive && !state.players[id].wild && !state.players[id].minor)].sort((a, b) => a - b);
  return {
    parts: { peace: diploOn(state, 'peace'), trade: diploOn(state, 'trade'), lore: diploOn(state, 'lore') },
    incoming: (state.deals ?? []).filter(d => d.to === pid && d.made < state.turn).map(vd),
    outgoing: (state.deals ?? []).filter(d => d.from === pid).map(vd),
    rivals: state.players.filter(x => x.id !== pid && x.alive && !x.minor).map(x => ({
      id: x.id, name: x.name, color: x.color, atPeace: p.truces[x.id] > state.turn ? p.truces[x.id] : undefined,
      resources: knownResources(state, x).filter(r => mine.has(r)).map(r => ({ id: r, name: state.content.resources[r].name })),
      theirLore: diploOn(state, 'lore') ? lore(x.known.filter(id => !p.known.includes(id))) : [],
      myLore: diploOn(state, 'lore') ? lore(p.known.filter(id => !x.known.includes(id))) : [],
      ...(civPactsOn(state) || alliancesOn(state) ? { pacts: [...(civPactsOn(state) ? PACT_KINDS : []), ...(alliancesOn(state) ? ['alliance' as const] : [])].map(kind => ({ kind, name: PACT_NAME[kind], until: pactBetween(state, pid, x.id, kind)?.until, problem: pactProblem(state, p, x, kind), ...(kind === 'research' && researchAgreementCost(state, pid, x.id) ? { cost: researchAgreementCost(state, pid, x.id) } : {}) })) } : {}),
    })),
    peaceTurns: PEACE_TURNS,
    history: (state.dealLog ?? []).filter(r => r.from === pid || r.to === pid).reverse(),
    realms: state.players.filter(x => x.id !== pid && !x.wild && !x.minor).map(x => ({ id: x.id, name: x.name, color: x.color, alive: x.alive, met: met.has(x.id) })),
    relations: known.flatMap((a, i) => known.slice(i + 1).filter(b => state.players[a].truces[b] > state.turn).map(b => ({ a, b, until: state.players[a].truces[b] }))),
  };
}

/** A roster unit's class (Starter, Civ 5/6 armies), in words; undefined for units without one. */
const CIV_CLASS_NAME: Record<string, string> = { recon: 'Recon', melee: 'Melee', ranged: 'Ranged', mounted: 'Mounted', siege: 'Siege', gun: 'Gunpowder', armor: 'Armour', naval: 'Naval', navalRanged: 'Naval ranged' };
export function civClassName(d: GameState['content']['units'][string]): string | undefined {
  const cls = d.civ?.cls;
  return cls ? CIV_CLASS_NAME[cls] ?? cls[0].toUpperCase() + cls.slice(1) : undefined;
}

/** A unit's class bonuses (Civ 5/6 roster: its strength; Class bonuses with dice: its rolls), in words. None while they do not count. */
export function civUnitText(state: GameState, d: GameState['content']['units'][string]): string[] {
  const f = d.civ;
  const dice = !rosterOn(state) && diceClassBonusOn(state);
  if (!f || !(rosterOn(state) || dice)) return [];
  const on = dice ? 'on its rolls' : 'strength';
  const pct = (share: number) => Math.round(share * 100);
  const line = (share: number, what: string) => {
    const n = pct(share);
    return n > 0 ? `+${n}% ${on} ${what}.` : n < 0 ? `−${-n}% ${on} ${what}.` : '';
  };
  return [
    f.vsMounted ? line(f.vsMounted, 'against mounted units') : '',
    f.vsArmor ? line(f.vsArmor, 'against armoured units') : '',
    f.vsCity ? line(Math.max(0.1, 1 + f.vsCity) - 1, 'when attacking cities') : '',
  ].filter(Boolean);
}

/** Civ 5 buildings: a building's numbers, in words. */
/** A building's flat production, in words. */
export const prodText = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n)} production in this city each turn while it stands.`;
export function civBuildingText(f: NonNullable<BuildingDef['civ']>): string[] {
  const out: string[] = [];
  if (f.prod) out.push(`+${f.prod} production in this city each turn.`);
  if (f.prodPct) out.push(`+${f.prodPct}% of the city's production.`);
  if (f.sci) out.push(`+${f.sci} science.`);
  if (f.sciPerPop) out.push(`+1 science for every ${Math.round(1 / f.sciPerPop)} citizens.`);
  if (f.sciPct) out.push(`+${f.sciPct}% of the city's science.`);
  if (f.goldPct) out.push(`+${f.goldPct}% of the city's gold.`);
  if (f.faith) out.push(`+${f.faith} faith.`);
  if (f.happy) out.push(`+${f.happy} happiness (no more than the city's citizens).`);
  if (f.defense) out.push(`+${f.defense} city strength.`);
  if (f.keep) out.push(`Keeps ${f.keep}% of the Food box when the city grows.`);
  return out;
}
