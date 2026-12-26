// Creates a new match from a seed.
import type { GridShape } from '../core/grid';
import { applyCivUnits } from './civunits';
import { applyOnePower } from './onepower';
import { applyMana } from './mana';
import { applyLevels } from './levels';
import { applyCivBuildings } from './civbuildings';
import { applyCivWorks } from './civworks';
import { applyCivWonders } from './civwonders';
import { applyCiv6Units } from './civ6units';
import { applyCiv6Buildings } from './civ6buildings';
import { applyCiv6Wonders } from './civ6wonders';
import { applyCiv6Tree } from './civ6tree';
import { applyDistricts } from './civ6districts';
import { applyBoosts } from './boosts';
import { applyCiv6Civics } from './civ6civics';
import { civ6Words } from './civ6words';
import { applyCivTree } from './civtree';
import { addVictoryWonder, applyStarterTree, STARTER_PHILOSOPHY } from './startertree';
import { applySchoolTrees, SCHOOL_TREES } from './schooltrees';
import { DEBT_TURNS, MINOR_PEACE, canFoundAt, workerDef, religiousDefs, defaultTopic, earlyFighters, foundCity, revealAround, spawnUnit, placeStartUnits, setupDynasties, setupSchoolDynasties, gridOf, pickCentre, grantBonuses, spawnMonster, unitAt, victoryConditions, visibleTiles, mechanicOn } from '../core/engine';
import { Rng } from '../core/rng';
import type { Content, Domain, GameSettings, GameState, PlayerState, SettingChoice, Terrain, TreeShape } from '../core/types';
import { type LandKind, MINOR_KINDS, BREADTH_RANGE, clampTree, DEFAULT_MECHANICS, DEFAULT_TREE, DEPTH_RANGE, FOOD_RANGE, MECHANIC_IDS, TICK_RANGE, DEFAULT_VICTORY, DOMINION_RANGE, HOLD_RANGE, SCORE_TURNS_RANGE, SURPLUS_RANGE, STOCK_RANGE, SCIENCE_PCT_RANGE, CULTURE_BRANCHES_RANGE, DIPLO_TURNS_RANGE, WIN_IDS, type VictorySettings, DEFAULT_MONSTERS, MONSTER_DENSITY_RANGE, MONSTER_STRENGTH_RANGE, type MonsterSettings, resolveChoice, SEASON_RANGE, MAP_SIZE_RANGE, DRAFT_RANGE, DRAFT_POOL, DEFAULT_SEASON_LENGTH, type Mechanics, type ToggleChoice, CITY_CAP_RANGE, SETTLER_GROWTH_RANGE, START_UNITS_RANGE, BASIC_UNITS_RANGE, WIDE_COST_RANGE, STRATEGIC_RANGE, CITY_STATES_RANGE, FREE_UNITS_RANGE, DISASTER_RANGE, STONE_RANGE, DEFAULT_EXPANSION, type ExpansionSettings, DEFAULT_RULES, RULE_KEYS, RULE_RANGES, type RuleKey, type RuleSettings } from '../core/types';
import { STATE_VERSION } from '../core/types';
import { DYNASTY_POINTS_RANGE, MAP_RESOURCE_RANGE, SUITOR_WAIT_RANGE, LEVEL_KILLS_RANGE, LEVEL_MAX_RANGE, LEVEL_UNITS_RANGE, MANA_COSTS_RANGE, MANA_POOL_RANGE, MANA_REGEN_RANGE, MANA_UNITS_RANGE, cleanFx } from '../core/types';
import { MAP_RESOURCES, type MapResourceDef, type MapResourceId, mapResourceGives } from '../core/mech/mapResources';
import { Grid } from '../core/grid';
import { generateContent, validateContent } from './content';
import { SKILL_CHOICES, TREE_CHOICES, blueprintOf, skillOf, type TreeBlueprint } from '../core/trees';
import { addSecondWorld, generateMap, MAP_TYPES, RANDOM_MAP_TYPES, type MapType } from './map';
import { setMechanics, type CustomSet } from './custom';
import { mapResult, paintedFood, type PaintedMap } from './paintedMap';
import { mechanicActive, settleSetup } from '../core/mechanics';
import { matchTrees, newTreeId } from '../core/treeDefs';
import { CITY_YIELD_SHARE, type CityYield, type SkillTree, type SkillTreeSetup, TREE_RULES, isChoice, isToggle } from '../core/types';

export const PLAYER_COLORS = ['#8c2b1e', '#24406b', '#3d5e2a', '#6b3d74', '#9a6a12', '#2f6e6a'];
export const PLAYER_NAMES = ['Crimson', 'Indigo', 'Verdant', 'Violet', 'Ochre', 'Teal'];

export interface PlayerSetup { name?: string; isAI: boolean }
export interface NewGameOptions { seed: number; players: PlayerSetup[]; shape?: GridShape; /** with no fixed shape: the shapes a Random grid picks from (absent: all) */ shapes?: GridShape[]; /** knowledge tree depth and breadth: exact, a range to roll in, or 'random' */ tree?: { depth?: SettingChoice; breadth?: SettingChoice };
  /** Food abundance: 0.5 scarce .. 2 lavish (1 = standard); exact, a range, or 'random' */ food?: SettingChoice;
  /** real time: seconds between turns (5-30); exact, a range, or 'random' */ tick?: SettingChoice;
  /** the numbers of the victory conditions: each exact, a range, or 'random' */ victory?: Partial<Record<keyof VictorySettings, SettingChoice>>;
  /** roaming monsters: how many and how strong */ monsters?: Partial<Record<keyof MonsterSettings, SettingChoice>>;
  /** Seasons: turns each season lasts (2-15) */ seasons?: SettingChoice;
  /** Map size: a multiplier on the number of tiles (0.5-3, 1 standard) */ mapSize?: SettingChoice;
  /** Map type: the kind of world (absent: the standard map), or 'random' over Continents, Islands, Huge Landmass and Huge Landmass with lakes */ mapType?: MapType | 'random';
  /** Expansion: the city cap, the settler price growth (% per city) and how many starting units */ expansion?: Partial<Record<keyof ExpansionSettings, SettingChoice>>;
  /** Core rule numbers (Food per city, Food per deposit): each exact, a range, or 'random' (absent = standard) */ rules?: Partial<Record<RuleKey, SettingChoice>>;
  /** Draft mode: how many mechanics the deal hands out (3-10, 5-8 standard) */ draftCards?: SettingChoice;
  /** the knowledge tree: 'generated' (standard), a pre-built tree's id, or 'random' */ prebuilt?: string;
  /** optional mechanics: on, off, or 'random' each (missing = on) */ mechanics?: Partial<Record<keyof Mechanics, ToggleChoice>>;
  /** Skill trees: the trees besides Knowledge, as set on the start menu (absent = the Culture and Magic switches decide) */ trees?: SkillTreeSetup[];
  /** a custom content set from the editor: its content is used instead of a generated tree, and its mechanics instead of the toggles above */
  custom?: CustomSet;
  /** a painted map from the version editor, used instead of a generated one (absent: generated) */
  map?: PaintedMap;
}

export const DEFAULT_SETTINGS: GameSettings = {
  buildingSlots: DEFAULT_RULES.buildingSlots,
  cityBaseProduction: 2,
  cityPonderPower: 2,
  vision: 2,
  cityVision: 2,
  foodPerCity: DEFAULT_RULES.foodPerCity,
  unitsPerCity: 4,
  foodPerDeposit: DEFAULT_RULES.foodPerDeposit,
  erosionStart: 70,
  erosionEvery: 6,
};

/** Food abundance multiplier, kept within 0.5 (scarce) .. 2 (lavish). */
export function clampFood(f?: number): number {
  const n = Number(f ?? 1);
  return Number.isFinite(n) ? Math.min(FOOD_RANGE[1], Math.max(FOOD_RANGE[0], n)) : 1;
}

/** Roll the start-screen choices into exact numbers. Seeded, so every player of a match gets the same world. */
export function resolveSetup(opts: Pick<NewGameOptions, 'seed' | 'tree' | 'food' | 'mechanics' | 'tick' | 'victory' | 'monsters' | 'seasons' | 'mapSize' | 'mapType' | 'draftCards' | 'prebuilt' | 'expansion' | 'trees' | 'rules'>): { tree: TreeShape; food: number; mechanics: Mechanics; tick: number; victory: VictorySettings; monsters: MonsterSettings; seasonLength: number; mapSize: number; mapType: MapType; expansion: ExpansionSettings; rules: RuleSettings; dealt: string[]; blueprint?: TreeBlueprint; trees?: SkillTree[] } {
  const rng = Rng.derive(opts.seed >>> 0, 'setup');
  const next = () => rng.next();
  const out = {
    tree: clampTree({
      depth: resolveChoice(opts.tree?.depth, DEPTH_RANGE, DEFAULT_TREE.depth, 1, next),
      breadth: resolveChoice(opts.tree?.breadth, BREADTH_RANGE, DEFAULT_TREE.breadth, 0.05, next),
    }),
    food: clampFood(resolveChoice(opts.food, FOOD_RANGE, 1, 0.05, next)),
    mechanics: { ...DEFAULT_MECHANICS },
    tick: 10,
    victory: { ...DEFAULT_VICTORY } as VictorySettings,
    monsters: { ...DEFAULT_MONSTERS },
    seasonLength: DEFAULT_SEASON_LENGTH,
    mapSize: 1,
    // Map type: Random rolls from its own seed, so nothing else changes
    mapType: (opts.mapType === 'random' ? Rng.derive(opts.seed >>> 0, 'mapType').pick(RANDOM_MAP_TYPES) : MAP_TYPES.includes(opts.mapType as MapType) ? opts.mapType : 'standard') as MapType,
    expansion: { ...DEFAULT_EXPANSION },
    rules: { ...DEFAULT_RULES },
    dealt: [] as string[],
  };
  // toggles roll after the numbers, so adding one never changes what the earlier settings roll
  const raw: Partial<Record<keyof Mechanics, number>> = {};
  for (const id of MECHANIC_IDS) {
    const c = opts.mechanics?.[id];
    if (SHRINE_IDS.includes(id as MapResourceId) && c === 'random') continue; // the Shrines came later: rolled at the end, below
    if (id === 'schoolDynasty' && c === 'random') continue; // later still: rolled after the Shrines
    if (c === 'random') raw[id] = next();
    out.mechanics[id] = c === 'random' ? raw[id]! < 0.5 : c ?? DEFAULT_MECHANICS[id];
  }
  // turn order is one choice of three: simultaneous, turn by turn, real time. Random over all three is even.
  if (opts.mechanics?.sequential === 'random' && opts.mechanics?.realtime === 'random') {
    const u = raw.sequential!;
    out.mechanics.sequential = u < 1 / 3;
    out.mechanics.realtime = u >= 1 / 3 && u < 2 / 3;
  }
  if (out.mechanics.sequential) out.mechanics.realtime = false; // settled again at the end, with everything else
  // rolled last, so it never changes what the earlier settings roll
  out.tick = Math.round(Math.min(TICK_RANGE[1], Math.max(TICK_RANGE[0], resolveChoice(opts.tick, TICK_RANGE, 10, 1, next))));
  // victory numbers, rolled after everything else
  const v = opts.victory ?? {};
  const roll = (c: SettingChoice | undefined, r: [number, number], d: number, step: number) => Math.round(Math.min(r[1], Math.max(r[0], resolveChoice(c, r, d, step, next))));
  out.victory = {
    dominionPct: roll(v.dominionPct, DOMINION_RANGE, DEFAULT_VICTORY.dominionPct, 1),
    holdTurns: roll(v.holdTurns, HOLD_RANGE, DEFAULT_VICTORY.holdTurns, 1),
    scoreTurns: roll(v.scoreTurns, SCORE_TURNS_RANGE, DEFAULT_VICTORY.scoreTurns, 1),
    foodSurplus: roll(v.foodSurplus, SURPLUS_RANGE, DEFAULT_VICTORY.foodSurplus, 1),
    stockpile: roll(v.stockpile, STOCK_RANGE, DEFAULT_VICTORY.stockpile, 10),
  };
  // roaming monsters: how many and how strong, rolled after the victory numbers
  out.monsters = {
    density: Math.round(Math.min(MONSTER_DENSITY_RANGE[1], Math.max(MONSTER_DENSITY_RANGE[0], resolveChoice(opts.monsters?.density, MONSTER_DENSITY_RANGE, DEFAULT_MONSTERS.density, 0.1, next))) * 10) / 10,
    strength: roll(opts.monsters?.strength, MONSTER_STRENGTH_RANGE, DEFAULT_MONSTERS.strength, 1),
  };
  // seasons: how long each lasts, rolled after the monsters
  out.seasonLength = roll(opts.seasons, SEASON_RANGE, DEFAULT_SEASON_LENGTH, 1);
  // map size, rolled after the seasons
  out.mapSize = Math.round(Math.min(MAP_SIZE_RANGE[1], Math.max(MAP_SIZE_RANGE[0], resolveChoice(opts.mapSize, MAP_SIZE_RANGE, 1, 0.1, next))) * 10) / 10;
  // expansion numbers (city cap, settler price growth, starting units), rolled after the map size
  out.expansion = {
    cityCap: roll(opts.expansion?.cityCap, CITY_CAP_RANGE, DEFAULT_EXPANSION.cityCap, 1),
    settlerGrowth: roll(opts.expansion?.settlerGrowth, SETTLER_GROWTH_RANGE, DEFAULT_EXPANSION.settlerGrowth, 5),
    startUnits: roll(opts.expansion?.startUnits, START_UNITS_RANGE, DEFAULT_EXPANSION.startUnits, 1),
    basicUnits: roll(opts.expansion?.basicUnits, BASIC_UNITS_RANGE, DEFAULT_EXPANSION.basicUnits, 1),
    wideCost: roll(opts.expansion?.wideCost, WIDE_COST_RANGE, DEFAULT_EXPANSION.wideCost, 1),
    strategic: DEFAULT_EXPANSION.strategic, // rolled later, below
    cityStates: DEFAULT_EXPANSION.cityStates, // rolled later, below
    freeUnits: DEFAULT_EXPANSION.freeUnits, // rolled later, below
    disasters: DEFAULT_EXPANSION.disasters, // rolled later, below
    stone: DEFAULT_EXPANSION.stone, // rolled later, below
    altarNature: DEFAULT_EXPANSION.altarNature, altarDeath: DEFAULT_EXPANSION.altarDeath, altarHoly: DEFAULT_EXPANSION.altarHoly, // rolled later, below
    manaPool: DEFAULT_EXPANSION.manaPool, manaRegen: DEFAULT_EXPANSION.manaRegen, manaUnits: DEFAULT_EXPANSION.manaUnits, manaCosts: DEFAULT_EXPANSION.manaCosts, // rolled later, below
    levelUnits: DEFAULT_EXPANSION.levelUnits, levelMax: DEFAULT_EXPANSION.levelMax, levelKills: DEFAULT_EXPANSION.levelKills, // rolled later, below
    shrineNature: DEFAULT_EXPANSION.shrineNature, shrineDeath: DEFAULT_EXPANSION.shrineDeath, shrineHoly: DEFAULT_EXPANSION.shrineHoly, // rolled later, below
    dynastyPoints: DEFAULT_EXPANSION.dynastyPoints, suitorWait: DEFAULT_EXPANSION.suitorWait, // rolled last
  };
  // strategic resources: units per source, rolled after the expansion numbers
  out.expansion.strategic = roll(opts.expansion?.strategic, STRATEGIC_RANGE, DEFAULT_EXPANSION.strategic, 1);
  // the newer victory numbers, rolled after the expansion numbers so the earlier rolls stay as they were
  // (kept only when their victory is in play, so a match without them is as before)
  const sciencePct = roll(v.sciencePct, SCIENCE_PCT_RANGE, DEFAULT_VICTORY.sciencePct, 1);
  const cultureBranches = roll(v.cultureBranches, CULTURE_BRANCHES_RANGE, DEFAULT_VICTORY.cultureBranches, 1);
  const diploTurns = roll(v.diploTurns, DIPLO_TURNS_RANGE, DEFAULT_VICTORY.diploTurns, 1);
  // city-states: how many (after everything above, so the earlier rolls stay as they were)
  out.expansion.cityStates = roll(opts.expansion?.cityStates, CITY_STATES_RANGE, DEFAULT_EXPANSION.cityStates, 1);
  // Civ 5 upkeep: how many units are free (after the city-states, so the earlier rolls stay as they were)
  out.expansion.freeUnits = roll(opts.expansion?.freeUnits, FREE_UNITS_RANGE, DEFAULT_EXPANSION.freeUnits, 1);
  // Natural disasters: their intensity (after everything above, so the earlier rolls stay as they were)
  out.expansion.disasters = roll(opts.expansion?.disasters, DISASTER_RANGE, DEFAULT_EXPANSION.disasters, 1);
  // core rule numbers a mode can set (Food per city, Food per deposit), rolled after everything above
  // (building slots came later: rolled at the end, below)
  for (const k of RULE_KEYS) if (k !== 'buildingSlots') out.rules[k] = roll(opts.rules?.[k], RULE_RANGES[k], DEFAULT_RULES[k], 1);
  // Stone: how much of it (after everything above, so the earlier rolls stay as they were)
  out.expansion.stone = Math.round(Math.min(STONE_RANGE[1], Math.max(STONE_RANGE[0], resolveChoice(opts.expansion?.stone, STONE_RANGE, DEFAULT_EXPANSION.stone, 0.1, next))) * 10) / 10;
  // the other map resources: how much of each, in the list's order (the Altars here, after everything above; the Shrines came later: rolled at the end, below)
  const rollResource = (id: MapResourceId) => { out.expansion[id] = Math.round(Math.min(MAP_RESOURCE_RANGE[1], Math.max(MAP_RESOURCE_RANGE[0], resolveChoice(opts.expansion?.[id], MAP_RESOURCE_RANGE, DEFAULT_EXPANSION[id], 0.1, next))) * 10) / 10; };
  for (const r of MAP_RESOURCES) if (r.id !== 'stone' && !('mana' in r.gives)) rollResource(r.id);
  // building slots a city has (after everything above, so the earlier rolls stay as they were)
  out.rules.buildingSlots = roll(opts.rules?.buildingSlots, RULE_RANGES.buildingSlots, DEFAULT_RULES.buildingSlots, 1);
  // Mana: the most mana, regen, and the shares of units and abilities (after everything above, so the earlier rolls stay as they were)
  out.expansion.manaPool = roll(opts.expansion?.manaPool, MANA_POOL_RANGE, DEFAULT_EXPANSION.manaPool, 1);
  out.expansion.manaRegen = roll(opts.expansion?.manaRegen, MANA_REGEN_RANGE, DEFAULT_EXPANSION.manaRegen, 1);
  out.expansion.manaUnits = roll(opts.expansion?.manaUnits, MANA_UNITS_RANGE, DEFAULT_EXPANSION.manaUnits, 5);
  out.expansion.manaCosts = roll(opts.expansion?.manaCosts, MANA_COSTS_RANGE, DEFAULT_EXPANSION.manaCosts, 5);
  // Unit levels: the share of unit kinds with levels, the most levels, the kills a level takes (after everything above)
  out.expansion.levelUnits = roll(opts.expansion?.levelUnits, LEVEL_UNITS_RANGE, DEFAULT_EXPANSION.levelUnits, 5);
  out.expansion.levelMax = roll(opts.expansion?.levelMax, LEVEL_MAX_RANGE, DEFAULT_EXPANSION.levelMax, 1);
  out.expansion.levelKills = roll(opts.expansion?.levelKills, LEVEL_KILLS_RANGE, DEFAULT_EXPANSION.levelKills, 1);
  // the Shrines: how many of each, and whether they are there on Random (after everything above, so the earlier rolls stay as they were)
  for (const id of SHRINE_IDS) rollResource(id);
  for (const id of SHRINE_IDS) if (opts.mechanics?.[id] === 'random') out.mechanics[id] = next() < 0.5;
  // Dynasties of Holy, Death and Nature: their numbers, and whether they are there on Random (after everything above)
  out.expansion.dynastyPoints = roll(opts.expansion?.dynastyPoints, DYNASTY_POINTS_RANGE, DEFAULT_EXPANSION.dynastyPoints, 1);
  out.expansion.suitorWait = roll(opts.expansion?.suitorWait, SUITOR_WAIT_RANGE, DEFAULT_EXPANSION.suitorWait, 1);
  if (opts.mechanics?.schoolDynasty === 'random') out.mechanics.schoolDynasty = next() < 0.5;
  // Draft mode: the deal, from its own seed. Every mechanic in the pool is off but the cards dealt.
  if (out.mechanics.draft) out.dealt = dealMechanics(opts.seed >>> 0, opts.draftCards, out.mechanics);
  // a pre-built tree (rolled from its own seed, so nothing else changes): it fixes the tree's shape too
  let pick = opts.prebuilt === 'random' ? Rng.derive(opts.seed >>> 0, 'prebuilt').pick(TREE_CHOICES()) : opts.prebuilt === 'any' ? Rng.derive(opts.seed >>> 0, 'skills').pick(SKILL_CHOICES()) : opts.prebuilt;
  // Prebuilt skills: a ready-made tree from another game sets the Civ options it stands for (any other choice of
  // the list, or Random over it, sets them off), and the visible tree and Science they need
  const skill = skillOf(pick);
  if (skill || opts.prebuilt === 'any') Object.assign(out.mechanics, { civTech: false, civTree: false, civ6Tree: false, starterTree: false, schoolTrees: false }, skill ? { ...skill.mechanics, openTree: true, science: true } : {});
  if (skill) pick = skill.tree;
  const bp = blueprintOf(pick);
  if (bp) { (out as { blueprint?: TreeBlueprint }).blueprint = bp; out.tree = clampTree({ depth: bp.depth, breadth: bp.breadth }); }
  // Skill trees: rolled last, from their own seed, so nothing above changes; they decide the Culture and Magic switches
  // (before the options that hang on those are settled)
  if (opts.trees) {
    const trees = resolveTrees(opts.seed >>> 0, opts.trees, out.tree, out.mechanics);
    (out as { trees?: SkillTree[] }).trees = trees;
    out.mechanics.cultureTree = trees.some(t => t.base === 'culture');
    out.mechanics.magicTree = trees.some(t => t.base === 'magic');
  }
  // options that hang on another are off when it is off (src/core/mechanics.ts), and a match must be winnable
  settleSetup(out.mechanics);
  // the newer victory numbers are kept only when their victory is in play, so a match without them is as before
  if (out.mechanics.winScience) out.victory.sciencePct = sciencePct;
  if (out.mechanics.winCulture) out.victory.cultureBranches = cultureBranches;
  if (out.mechanics.winDiplo) out.victory.diploTurns = diploTurns;
  return out;
}

/** Draft mode: deal k mechanics from the pool (k rolled in the chosen range), switch them on and the rest of the pool off. */
/** Skill trees: the start menu's tree list as it came over the wire, kept to what it may hold (at most 8 trees). */
export function cleanTreeSetups(x: unknown): SkillTreeSetup[] | undefined {
  if (!Array.isArray(x)) return undefined;
  const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, 40) : undefined);
  const tog = (v: unknown) => (isToggle(v) ? v : undefined);
  const ch = (v: unknown) => (isChoice(v) ? v : undefined);
  return x.slice(0, 8).filter(t => t && typeof t === 'object').map((t: Record<string, unknown>) => {
    const o: SkillTreeSetup = {};
    if (t.base === 'culture' || t.base === 'magic') o.base = t.base;
    for (const k of ['name', 'gather', 'spellbook'] as const) { const v = str(t[k]); if (v !== undefined) o[k] = v; }
    for (const k of ['inPlay', 'strictOrder', 'openTree', 'science', 'boosts', 'spells'] as const) { const v = tog(t[k]); if (v !== undefined) o[k] = v; }
    for (const k of ['depth', 'breadth'] as const) { const v = ch(t[k]); if (v !== undefined) o[k] = v; }
    if (t.cityYield === 'random' || (typeof t.cityYield === 'string' && t.cityYield in CITY_YIELD_SHARE)) o.cityYield = t.cityYield as SkillTreeSetup['cityYield'];
    const fx = cleanFx(t.fx); if (fx) o.fx = fx;
    return o;
  });
}
/** Skill trees: roll the start menu's trees (each setting exact or 'random'; absent = like the Knowledge tree). */
export function resolveTrees(seed: number, setups: SkillTreeSetup[], knowledge: TreeShape, m: Mechanics): SkillTree[] {
  const rng = Rng.derive(seed, 'trees'), next = () => rng.next();
  const toggle = (c: ToggleChoice | undefined, dflt: boolean) => c === 'random' ? next() < 0.5 : c ?? dflt;
  const out: SkillTree[] = [];
  let n = 0;
  // names are shown to every player: plain words only, at most 24 letters
  const clean = (x?: string) => (x ?? '').replace(/[<>&"'`]/g, '').trim().slice(0, 24);
  for (const t of setups) {
    // every setting is rolled whether or not the tree is in play, so one tree's choices never change another's rolls
    const inPlay = toggle(t.inPlay, true);
    // (a setting left out is as the Knowledge tree has it, and rolls nothing)
    const depth = t.depth === undefined ? undefined : Math.round(Math.min(DEPTH_RANGE[1], Math.max(DEPTH_RANGE[0], resolveChoice(t.depth, DEPTH_RANGE, knowledge.depth, 1, next))));
    const breadth = t.breadth === undefined ? undefined : Math.round(Math.min(BREADTH_RANGE[1], Math.max(BREADTH_RANGE[0], resolveChoice(t.breadth, BREADTH_RANGE, knowledge.breadth, 0.05, next))) * 100) / 100;
    const yields = Object.keys(CITY_YIELD_SHARE) as CityYield[];
    const cityYield: CityYield | undefined = t.cityYield === 'random' ? yields[Math.floor(next() * yields.length)] : t.cityYield;
    const r: Partial<Record<typeof TREE_RULES[number], boolean>> = {};
    for (const k of TREE_RULES) r[k] = toggle(t[k], mechanicActive(m, k));
    const spells = toggle(t.spells, false);
    if (!inPlay) continue;
    if (t.base && out.some(x => x.base === t.base)) continue; // one Culture tree, one Magic tree
    // what needs what, as for the Knowledge tree: Science needs the visible tree, Eurekas need Science
    r.science = r.science && r.openTree; r.boosts = r.boosts && r.science;
    const rules: SkillTree['rules'] = {};
    for (const k of TREE_RULES) if (r[k] !== mechanicActive(m, k)) rules[k] = r[k];
    if (!r.science && mechanicActive(m, 'civTech')) rules.civTech = false; // Civ 5 costs are research costs
    const id = t.base ?? newTreeId(++n);
    const name = clean(t.name) || (t.base === 'culture' ? 'Culture' : t.base === 'magic' ? 'Magic' : `Lore ${n}`);
    out.push({ id, ...(t.base ? { base: t.base } : {}), name, ...(clean(t.gather) ? { gather: clean(t.gather) } : t.base ? {} : { gather: 'Study' }), ...(depth !== undefined ? { depth } : {}), ...(breadth !== undefined ? { breadth } : {}), ...(cityYield ? { cityYield } : {}),
      ...(Object.keys(rules).length ? { rules } : {}), ...(spells ? { spells, spellbook: clean(t.spellbook) || `${name} book` } : {}), ...(cleanFx(t.fx) ? { fx: cleanFx(t.fx) } : {}) });
  }
  return out;
}

export function dealMechanics(seed: number, cards: SettingChoice | undefined, m: Mechanics): string[] {
  const rng = Rng.derive(seed, 'draft');
  const k = Math.round(Math.min(DRAFT_RANGE[1], Math.max(DRAFT_RANGE[0], resolveChoice(cards ?? [5, 8], DRAFT_RANGE, 6, 1, () => rng.next()))));
  const dealt = rng.shuffle([...DRAFT_POOL]).slice(0, k);
  for (const id of DRAFT_POOL) m[id] = dealt.includes(id);
  // Science needs the open tree: it comes with it
  if (m.science) m.openTree = true;
  return dealt;
}

function monsterWords(m: Mechanics, ms: MonsterSettings): string {
  const kinds = [m.monstersLand && 'on land', m.monstersWater && 'at sea', m.monstersAmphibious && 'on both land and sea'].filter(Boolean) as string[];
  if (!kinds.length) return '';
  const strong = ['', 'feeble', 'fair', 'fierce', 'dread', 'legendary'][ms.strength];
  return `roaming monsters ${kinds.join(', ')} (${ms.density} lairs per 100 tiles, ${strong}: tier ${ms.strength})`;
}

const MINOR_COLORS = ['#8a8f96', '#a08a6e', '#7d8f7a', '#96808f', '#8f8a74', '#74868f'];
/** Kinds of land: every tile's finer kind, by latitude (cold toward the top and bottom of the map) and chance, from its own seed. */
function placeLand(state: GameState) {
  const rng = Rng.derive(state.seed, 'land'), g = gridOf(state), h = Math.max(1, g.bounds().h);
  const land: LandKind[] = [];
  for (let t = 0; t < g.size; t++) {
    const lat = Math.min(1, Math.abs(g.center(t).y / h - 0.5) * 2) + (rng.next() - 0.5) * 0.15;
    const wet = g.neighbors(t).some(n => state.terrain[n] === 'water');
    const r = rng.next();
    switch (state.terrain[t]) {
      case 'water': land.push(g.neighbors(t).some(n => state.terrain[n] !== 'water') ? 'coast' : 'ocean'); break;
      case 'hills': land.push('hills'); break;
      case 'mountains': land.push('mountains'); break;
      case 'forest': land.push(lat < 0.35 && r < 0.6 ? 'jungle' : 'forest'); break;
      case 'desert': land.push(wet && r < 0.35 ? 'floodplain' : r < 0.06 ? 'oasis' : 'desert'); break;
      default: land.push(lat > 0.88 ? 'snow' : lat > 0.72 ? 'tundra' : r < 0.06 && lat < 0.5 ? 'marsh' : r < 0.55 ? 'grassland' : 'plains');
    }
  }
  // no realm starts in the cold: snow and tundra near a capital (or a starting settler) soften
  const starts = [...Object.values(state.cities).map(c => c.tile), ...Object.values(state.units).filter(u => state.content.units[u.type]?.canFound).map(u => u.tile)];
  for (let t = 0; t < g.size; t++) if ((land[t] === 'snow' || land[t] === 'tundra') && starts.some(x => g.distance(x, t) <= 2)) land[t] = land[t] === 'snow' ? 'tundra' : 'plains';
  state.land = land;
}
/** City-states: up to n one-city realms on free land away from every capital and each other, at peace with all. */
function placeCityStates(state: GameState, n: number): string[] {
  const rng = Rng.derive(state.seed, 'cityStates'), grid = gridOf(state);
  const taken = [...Object.values(state.cities).map(c => c.tile), ...Object.values(state.units).filter(u => !state.players[u.owner]?.wild).map(u => u.tile)];
  const names: string[] = [];
  const kinds = rng.shuffle([...MINOR_KINDS]);
  for (let i = 0; i < n; i++) {
    const sites = [];
    for (let t = 0; t < grid.size; t++) if (state.terrain[t] !== 'water' && canFoundAt(state, t) && !unitAt(state, t) && taken.every(x => grid.distance(x, t) >= 5)) sites.push(t);
    if (!sites.length) break;
    const tile = rng.pick(sites);
    const id = state.players.length;
    state.players.push({
      id, name: '', color: MINOR_COLORS[i % MINOR_COLORS.length], alive: true, isAI: true,
      known: [], resources: {}, ponder: {}, ponderTopic: '', ponderMods: [], found: {}, upgrades: [], studied: [],
      techLevels: {}, unitMods: {}, globalEffects: [], seenFaces: {}, seenUnitTypes: ['settler', ...(state.settings.basicUnits ?? [])], explored: new Array(grid.size).fill(false),
      truces: {}, truceCooldown: {}, barren: [], minor: { kind: kinds[i % kinds.length], influence: {} },
    });
    const c = foundCity(state, id, tile, true);
    state.players[id].name = c.name;
    names.push(`${c.name} (${state.players[id].minor!.kind})`);
    const guard = earlyFighters(state, 'cityStates')[0];
    if (guard) spawnUnit(state, id, guard, tile);
    // at peace with every realm, for good
    for (const p of state.players) if (!p.wild && p.id !== id) { p.truces[id] = MINOR_PEACE; state.players[id].truces[p.id] = MINOR_PEACE; }
    taken.push(tile);
  }
  return names;
}
/** The Wilds: a neutral owner that never plays; monsters belong to it. */
function ensureWilds(state: GameState, ms: MonsterSettings) {
  if (state.wild !== undefined) return;
  const grid = gridOf(state);
  const wild = state.players.length;
  state.players.push({
    id: wild, name: 'the Wilds', color: '#5a554c', alive: false, isAI: true, wild: true,
    known: [], resources: {}, ponder: {}, ponderTopic: '', ponderMods: [], found: {}, upgrades: [], studied: [],
    techLevels: {}, unitMods: {}, globalEffects: [], seenFaces: {}, seenUnitTypes: [], explored: new Array(grid.size).fill(false),
    truces: {}, truceCooldown: {}, barren: [],
  });
  state.wild = wild;
  state.settings.monsters = { ...ms };
  state.lairs = [];
}
/** Two worlds: the second world has monsters of its own, a tier fiercer, on lairs away from the portals. From their own seed. */
function placeOtherworld(state: GameState, ms: MonsterSettings) {
  ensureWilds(state, ms);
  const grid = gridOf(state);
  const rng = Rng.derive(state.seed, 'otherworld');
  const ends = grid.portals.map(([, b]) => b);
  const land = rng.shuffle([...Array(grid.size).keys()].filter(t => grid.plane(t) === 1 && state.terrain[t] !== 'water'));
  const want = Math.max(2, Math.round(2.5 * land.length / 100));
  const strength = Math.min(5, ms.strength + 1);
  let n = 0;
  for (const t of land) {
    if (n >= want) break;
    if (ends.some(e => grid.distance(e, t) < 3) || state.lairs!.some(l => grid.distance(l.tile, t) < 3) || unitAt(state, t)) continue;
    const lair = { tile: t, domain: 'land' as Domain, strength };
    state.lairs!.push(lair);
    spawnMonster(state, lair, rng);
    n++;
  }
}
/** Roaming monsters: the Wilds and their lairs, each with a beast on it. */
function placeMonsters(state: GameState, ms: MonsterSettings) {
  const m = state.settings.mechanics!;
  const grid = gridOf(state);
  ensureWilds(state, ms);
  const rng = Rng.derive(state.seed, 'lairs');
  const cities = Object.values(state.cities);
  const water = (t: number) => state.terrain[t] === 'water';
  const ground: Record<Domain, (t: number) => boolean> = {
    land: t => !water(t),
    water: t => water(t),
    amphibious: t => grid.neighbors(t).some(n => water(n) !== water(t)),
  };
  for (const domain of (['land', 'water', 'amphibious'] as Domain[]).filter(d => m[d === 'land' ? 'monstersLand' : d === 'water' ? 'monstersWater' : 'monstersAmphibious'])) {
    const tiles = rng.shuffle([...Array(grid.size).keys()].filter(ground[domain]));
    const want = Math.max(1, Math.round(ms.density * tiles.length / 100));
    for (const t of tiles) {
      if (state.lairs!.filter(l => l.domain === domain).length >= want) break;
      if (cities.some(c => grid.distance(c.tile, t) < 5) || state.lairs!.some(l => grid.distance(l.tile, t) < 3) || unitAt(state, t)) continue;
      const lair = { tile: t, domain };
      state.lairs!.push(lair);
      spawnMonster(state, lair, rng);
    }
  }
}

/** Ruins: about one per 30 land tiles, away from the capitals, the lairs and each other. From their own seed. */
function placeRuins(state: GameState) {
  const grid = gridOf(state);
  const rng = Rng.derive(state.seed, 'ruinsites');
  const land = [...Array(grid.size).keys()].filter(t => state.terrain[t] !== 'water');
  const want = Math.max(2, Math.round(land.length / 30));
  const cities = Object.values(state.cities);
  state.ruins = [];
  for (const t of rng.shuffle(land)) {
    if (state.ruins.length >= want) break;
    if (cities.some(c => grid.distance(c.tile, t) < 3) || state.ruins.some(r => grid.distance(r, t) < 3) || state.lairs?.some(l => l.tile === t) || unitAt(state, t)) continue;
    state.ruins.push(t);
  }
  state.ruins.sort((a, b) => a - b);
}

/** Natural wonders: about one per 60 land tiles (2 to 6), on land away from the capitals, the ruins, the lairs and each other. From their own seed. */
function placeNaturalWonders(state: GameState) {
  const grid = gridOf(state), ids = Object.keys(state.content.naturalWonders ?? {}).sort();
  if (!ids.length) return;
  const rng = Rng.derive(state.seed, 'naturalsites');
  const land = [...Array(grid.size).keys()].filter(t => state.terrain[t] !== 'water');
  const want = Math.min(ids.length, Math.max(2, Math.round(land.length / 60)));
  const cities = Object.values(state.cities), placed: { tile: number; id: string }[] = [];
  const order = rng.shuffle([...ids]);
  for (const t of rng.shuffle(land)) {
    if (placed.length >= want) break;
    if (cities.some(c => grid.distance(c.tile, t) < 4) || placed.some(w => grid.distance(w.tile, t) < 5) || state.ruins?.includes(t) || state.lairs?.some(l => l.tile === t) || unitAt(state, t)) continue;
    // never a choke: most of its neighbours stay land a unit can walk around on
    if (grid.neighbors(t).filter(n => state.terrain[n] !== 'water').length < 3) continue;
    placed.push({ tile: t, id: order[placed.length] });
  }
  state.naturalWonders = placed.sort((a, b) => a.tile - b.tile);
}

/**
 * Map resources (Stone, the Altars): about one per `per` land tiles (times the amount set), never on a city (or a capital's
 * site), a natural wonder or a tile with a resource, a Food deposit or another map resource (one resource a tile), none
 * next to another of its kind (each from its own seed, in the list's order).
 */
function placeMapResource(state: GameState, def: MapResourceDef, starts: number[], amount = 1): number[] {
  const grid = gridOf(state), rng = Rng.derive(state.seed, def.id);
  const land = [...Array(grid.size).keys()].filter(t => state.terrain[t] !== 'water');
  const want = Math.max(2, Math.round(land.length / def.per * amount));
  const taken = new Set([...starts, ...Object.values(state.cities).map(c => c.tile), ...(state.naturalWonders ?? []).map(w => w.tile), ...(state.stones ?? []), ...Object.values(state.mapResources ?? {}).flat()]);
  const placed: number[] = [];
  for (const t of rng.shuffle(land)) {
    if (placed.length >= want) break;
    if (taken.has(t) || state.deposits[t] || state.foodDeposits[t] > 0 || placed.some(p => grid.distance(p, t) < 2)) continue;
    placed.push(t);
  }
  return placed.sort((a, b) => a - b);
}
/** The amounts of the map resources besides Stone that are on and not ×1 (undefined when none). */
function otherResourceAmounts(setup: { mechanics: Mechanics; expansion: ExpansionSettings }): Record<string, number> | undefined {
  const out = Object.fromEntries(MAP_RESOURCES.filter(r => r.id !== 'stone' && setup.mechanics[r.id] && setup.expansion[r.id] !== 1).map(r => [r.id, setup.expansion[r.id]]));
  return Object.keys(out).length ? out : undefined;
}
const SHRINE_IDS = MAP_RESOURCES.filter(r => 'mana' in r.gives).map(r => r.id);
/** What the schools' spells are paid with: mana from the shrines in play, and gathered power for a school without one. */
function payWords(m: Mechanics): string {
  const on = MAP_RESOURCES.filter(r => 'mana' in r.gives && m[r.id]).map(r => r.name), all = MAP_RESOURCES.filter(r => 'mana' in r.gives).length;
  if (!on.length) return 'the power their tree has gathered';
  return `mana of their own school, won from its shrines${on.length < all ? ` (${on.join(' and ')}s only; the other schools pay with the power their tree has gathered)` : ''}`;
}
/** The first Chronicle entry: the map resources besides Stone that were placed. */
function altarWords(state: GameState, amounts: ExpansionSettings): string {
  return MAP_RESOURCES.filter(r => r.id !== 'stone' && state.mapResources?.[r.id]).map(r => {
    const n = state.mapResources![r.id].length;
    return `; ${n} ${n === 1 ? r.name : r.plural}${amounts[r.id] !== 1 ? ` (×${amounts[r.id]})` : ''} (each ${mapResourceGives(state, r)})`;
  }).join('');
}
function placeMapResources(state: GameState, setup: { mechanics: Mechanics; expansion: ExpansionSettings }, starts: number[]) {
  for (const r of MAP_RESOURCES) {
    if (!setup.mechanics[r.id]) continue;
    const tiles = placeMapResource(state, r, starts, setup.expansion[r.id]);
    if (r.id === 'stone') state.stones = tiles;
    else (state.mapResources ??= {})[r.id] = tiles;
  }
}

function mapWords(state: GameState): string {
  const n = gridOf(state).cells, k = state.settings.mapSize ?? 1;
  if (state.settings.painted) return `the painted map ${state.settings.painted} of ${n} tiles`;
  const word = k < 0.8 ? 'a small map' : k <= 1.2 ? 'a standard map' : k <= 1.9 ? 'a large map' : 'a huge map';
  const type = state.settings.mapType;
  const kind = type === 'continents' ? ', continents: two or three great lands split by the sea (realms on different ones meet only by ship)' : type === 'islands' ? ', islands: every realm on an island of its own, with spare islands to settle by ship' : type === 'landmass' ? ', a huge landmass: one land with a thin rim of sea and no lakes' : type === 'lakes' ? ', a huge landmass with lakes scattered through it' : '';
  return `${word} of ${n} tiles${k !== 1 ? ` (×${k})` : ''}${kind}`;
}

function diplomacyWords(m: Mechanics, tick = 10): string {
  const parts = [m.peace && 'peace treaties', m.trade && 'resource trade', m.lore && 'knowledge trade'].filter(Boolean) as string[];
  if (parts.length && m.civPacts && m.civTree && m.civTech && m.science && m.openTree) parts.push('Civ 5 agreements (open borders with Writing, research agreements with Philosophy, defensive pacts with Chivalry; without open borders no entering another realm\'s land in peace)');
  const diplo = parts.length ? `diplomacy: ${parts.join(', ')}` : 'no diplomacy';
  return `${diplo}; ${m.sequential ? `turn by turn${m.instantMoves ? ' (moves happen at once)' : ''}, ${m.health ? (m.civCombat ? `strength battles: 100 health, both sides hurt by the ratio of their strengths${m.civUnits ? '; the Civ 5 roster: a fixed army by era with its strengths, ranges, moves, costs and class bonuses' : ''}` : 'battles wear down health') : 'battles kill outright'}` : m.realtime ? `real time, a turn every ${tick} seconds` : 'everyone moves at once'}`;
}

/** Chronicle words for Unit vision: the kinds of unit that see further or nearer than the standard radius (empty when none do). */
/** Unit levels: which kinds of unit have levels, how many, and how experience comes (for the first Chronicle entry). */
function levelWords(c: Content, m: Mechanics, kills: number): string {
  if (!m.unitLevels) return '';
  const units = Object.values(c.units).filter(u => (u.levels?.length ?? 0) > 0);
  if (!units.length) return '; unit levels: no kind of unit has levels';
  return `; unit levels: ${units.map(u => `${u.name} ${u.levels!.length}`).join(', ')} levels, a level every ${kills} ${kills === 1 ? 'kill' : 'kills'}${m.levelShared ? ', from any kill by the realm\'s units' : ', from the unit\'s own kills'}${m.levelChoice ? '; the owner picks each level\'s gain' : ''}`;
}
/** Mana: which kinds of unit have mana, and how many of their abilities cost it (for the first Chronicle entry). */
function manaWords(c: Content, on: boolean, regen: number): string {
  if (!on) return '';
  const units = Object.values(c.units).filter(u => !u.monster && (u.mana ?? 0) > 0);
  if (!units.length) return '; mana: no kind of unit has mana';
  const costs = Object.values(c.effects).filter(e => (e.mana ?? 0) > 0).length;
  return `; mana: ${units.map(u => `${u.name} ${u.mana}${u.manaRegen !== undefined && u.manaRegen !== regen ? ` (+${u.manaRegen} a turn)` : ''}`).join(', ')}, regaining ${regen} a turn; ${costs} ${costs === 1 ? 'ability costs' : 'abilities cost'} mana`;
}
function unitVisionWords(state: GameState): string {
  if (!mechanicOn(state, 'unitVision')) return '';
  const own = Object.values(state.content.units).filter(u => u.vision !== undefined && u.vision !== state.settings.vision);
  return own.length ? ` (unit vision: ${own.map(u => `${u.name} ${u.vision}`).join(', ')} tiles; the rest ${state.settings.vision})` : '';
}
export function createGame(opts: NewGameOptions): GameState {
  const seed = opts.seed >>> 0;
  const custom = opts.custom;
  // a custom set brings its own rules (its mechanics) and its own content; nothing is generated for it
  const setup = resolveSetup(custom ? { ...opts, prebuilt: undefined, draftCards: undefined, mechanics: setMechanics(custom), trees: undefined } : opts);
  const bp = setup.blueprint, cseed = bp ? bp.contentSeed >>> 0 : seed;
  let content: Content;
  if (custom) {
    content = structuredClone(custom.content);
    setup.tree = clampTree(content.tree);
    content.tree = setup.tree;
    content.mechanics = { ...setup.mechanics };
  } else {
    content = generateContent(cseed, setup.tree, setup.mechanics, bp?.theme, setup.trees);
    // regenerate with a derived seed if the structure is broken (rare)
    for (let i = 1; validateContent(content).length && i < 10; i++) content = generateContent((cseed + i * 7919) >>> 0, setup.tree, setup.mechanics, bp?.theme, setup.trees);
  }
  // Civ 5 pace: every unit and building at Civ 5's own cost (a Settler 106); the Civ 5 passes below then take Civ 5's costs exactly
  if (setup.mechanics.civPace) {
    const f = 106 / Math.max(1, content.units[content.settler].cost);
    content = { ...content, units: Object.fromEntries(Object.entries(content.units).map(([id, u]) => [id, { ...u, cost: Math.round(u.cost * f) }])), buildings: Object.fromEntries(Object.entries(content.buildings).map(([id, b]) => [id, { ...b, cost: Math.round(b.cost * f) }])) };
  }
  // Civ 5 roster (with Strength battles): the army becomes the fixed roster (after the tree, before the Worker)
  if (!custom && setup.mechanics.civUnits && setup.mechanics.civCombat && setup.mechanics.health && setup.mechanics.sequential) content = applyCivUnits(content);
  // Civ 6 roster (with Strength battles): the army becomes Civ 6's roster
  if (!custom && setup.mechanics.civ6Units && setup.mechanics.civCombat && setup.mechanics.health && setup.mechanics.sequential && !setup.mechanics.civUnits) content = applyCiv6Units(content);
  // Civ 5 buildings: the cities' buildings become the fixed set (after the tree)
  if (!custom && setup.mechanics.civBuildings) content = applyCivBuildings(content);
  if (!custom && setup.mechanics.civ6Buildings && !setup.mechanics.civBuildings) content = applyCiv6Buildings(content);
  // Civ 5 improvements: the works become Farm, Mine, Lumber Mill, Trading Post and Fort
  if (!custom && setup.mechanics.civWorks && setup.mechanics.works) content = applyCivWorks(content);
  // Civ 5 wonders: the world wonders become the fixed set
  if (!custom && setup.mechanics.civWonders && setup.mechanics.wonders) content = applyCivWonders(content);
  if (!custom && setup.mechanics.civ6Wonders && setup.mechanics.wonders && !setup.mechanics.civWonders) content = applyCiv6Wonders(content);
  // Civ 5 tech tree: the knowledge tree becomes Civ 5's 74 techs, each in its place, with its prerequisites, cost and unlocks (after every roster)
  if (!custom && setup.mechanics.civTree && setup.mechanics.civTech && setup.mechanics.science && setup.mechanics.openTree) content = applyCivTree(content, !!setup.mechanics.civWorkerActions && !!setup.mechanics.workers && !!setup.mechanics.civWorks);
  // Civ 6 tech tree: the knowledge tree becomes Civ 6's techs (after every roster)
  if (!custom && setup.mechanics.civ6Tree && setup.mechanics.civTech && setup.mechanics.science && setup.mechanics.openTree && !setup.mechanics.civTree) content = applyCiv6Tree(content);
  // Starter tree: the knowledge tree becomes the 12 hand-made discoveries (after every roster; its own army and buildings unless a Civ roster or set is in play)
  if (!custom && setup.mechanics.starterTree && setup.mechanics.science && setup.mechanics.openTree && !setup.mechanics.civTech) content = applyStarterTree(content, { roster: !setup.mechanics.civUnits && !setup.mechanics.civ6Units, buildings: !setup.mechanics.civBuildings && !setup.mechanics.civ6Buildings });
  // Holy, Death and Nature: the knowledge tree becomes three hand-made trees with their own units and buildings (after every roster)
  const schools = !custom && !!setup.mechanics.schoolTrees && !!setup.mechanics.science && !!setup.mechanics.openTree && !setup.mechanics.civTech && !setup.mechanics.starterTree;
  if (schools) content = applySchoolTrees(content);
  // a version from the editor brings its own trees
  const versionTrees = custom?.trees?.length ? structuredClone(custom.trees) : undefined;
  // Wonder victory: the Great Library, which wins the match (on the Starter tree, Philosophy unlocks it)
  if (!custom && setup.mechanics.winWonder) content = addVictoryWonder(content, content.knowledge[STARTER_PHILOSOPHY]?.col !== undefined ? STARTER_PHILOSOPHY : undefined);
  // Civ 6 civics: the Culture tree becomes Civ 6's civics (after the tech trees, before the districts)
  if (!custom && setup.mechanics.civ6Civics && setup.mechanics.cultureTree && setup.mechanics.civTech) content = applyCiv6Civics(content);
  // Districts (with Population): the kinds of district, each with its discovery (after the trees)
  if (setup.mechanics.districts && setup.mechanics.population) content = applyDistricts(content);
  // Eurekas and Inspirations (with Science): every discovery gets the feat that makes it cheaper (after the trees)
  // (Skill trees: each tree as the start menu set it; else the Culture tree as the Knowledge tree, and never the Magic tree)
  const knowBoosts = !!setup.mechanics.boosts && !!setup.mechanics.science;
  const boostTrees = new Set([...(knowBoosts ? ['knowledge'] : []), ...matchTrees(id => !!setup.mechanics[id], setup.trees).filter(t => t.skill ? t.skill.rules?.boosts ?? knowBoosts : t.id === 'culture' && knowBoosts).map(t => t.id)]);
  if (boostTrees.size && !custom) content = applyBoosts(content, setup.mechanics, seed, boostTrees);
  else if (knowBoosts) content = applyBoosts(content, setup.mechanics, seed);
  // Workers: a Worker unit anyone can train, which raises works on the spot (added after everything else)
  if (setup.mechanics.workers && content.works && !Object.values(content.units).some(u => u.canWork)) content = { ...content, units: { ...content.units, worker: setup.mechanics.civPace ? { ...workerDef(), cost: 70 } : workerDef() } };
  // Religious units (with Religion): the Missionary and the Apostle, bought with faith
  if (setup.mechanics.theology && setup.mechanics.religion && !custom) content = { ...content, units: { ...content.units, ...religiousDefs() } };
  // One Power die: every unit's two dice become one, rolled to attack and to defend (after every other pass, the Worker too)
  if (setup.mechanics.onePower) content = applyOnePower(content);
  // Mana: the kinds of unit with mana and the abilities that cost it, from their own seed (after every other pass)
  if (setup.mechanics.unitMana) content = applyMana(content, seed, setup.expansion);
  // Unit levels: each kind's level progression, from its own seed (after Mana, which it may raise)
  if (setup.mechanics.unitLevels) content = applyLevels(content, seed, setup.mechanics, setup.expansion);
  // Resolve the roster once so placement, pathfinding and previews agree on where flyers can stand.
  for (const u of Object.values(content.units)) {
    if (u.flying) u.domain = 'amphibious';
    if (u.icon) u.sigil = Rng.derive(seed, `emblem:${u.id}:${u.sigil}`).state;
  }
  const painted = opts.map;
  if (painted) { setup.mapSize = 1; setup.mapType = 'standard'; }
  let map = painted ? mapResult(painted, opts.players.length) : generateMap(seed, opts.players.length, opts.shape, setup.mapSize, opts.shapes, setup.mapType);
  // Two worlds: the second world joins the first through portals (from its own seed: the first world is unchanged)
  if (setup.mechanics.twoWorlds) { const w = addSecondWorld(seed, map); map = { ...map, spec: w.spec, terrain: w.terrain, landmass: [...map.landmass, ...w.terrain.slice(map.terrain.length).map(() => -2)] }; }
  const players: PlayerState[] = opts.players.map((p, i) => ({
    id: i, name: p.name ?? PLAYER_NAMES[i], color: PLAYER_COLORS[i], alive: true, isAI: p.isAI,
    known: [], resources: {}, ponder: {}, ponderTopic: '', ponderMods: [], found: {}, upgrades: [], studied: [],
    techLevels: {}, unitMods: {}, globalEffects: [], seenFaces: {},
    seenUnitTypes: ['settler', ...Object.values(content.units).filter(u => u.canWork || u.basic).map(u => u.id)], explored: new Array(map.terrain.length).fill(false), truces: {}, truceCooldown: {}, barren: [],
  }));
  // Civ 5 tech tree: every realm starts knowing its root (Agriculture), as in Civ 5
  const root = content.knowledge.cv0;
  if (root?.col === 0) for (const p of players) for (const kid of ['cv0', ...(root.bundle ?? [])]) { p.known.push(kid); const r = content.knowledge[kid].unlocks.resource; if (r) p.resources[r] = 0; }
  const deposits = placeDeposits(seed, new Grid(map.spec), map.terrain, content, map.starts);
  const food = setup.food;
  const foodDeposits = setup.mechanics.food && painted ? paintedFood(painted, seed, food) : setup.mechanics.food ? placeFoodDeposits(seed, new Grid(map.spec), map.terrain, deposits, map.starts, food, r => (Object.keys(content.terrainResources) as Terrain[]).filter(t => content.terrainResources[t].includes(r))) : new Array<number>(map.terrain.length).fill(0);
  if (painted) {
    // one thing a tile: what was painted wins over a rolled resource (a second world has none of the painted things)
    while (foodDeposits.length < map.terrain.length) foodDeposits.push(0);
    for (const t of [...painted.food, ...Object.values(painted.resources).flat()]) deposits[t] = null;
  }
  const state: GameState = {
    version: STATE_VERSION, deposits, foodDeposits, seed, turn: 1, rng: Rng.derive(seed, 'play').state, grid: map.spec, terrain: map.terrain, content, players,
    units: {}, cities: {}, nextId: 1, events: [], winner: null, settings: { ...DEFAULT_SETTINGS, ...setup.rules, foodAbundance: food, mechanics: { ...setup.mechanics }, ...(setup.mechanics.realtime ? { tickSeconds: setup.tick } : {}), ...(setup.mechanics.seasons ? { seasonLength: setup.seasonLength } : {}), ...(setup.mapSize !== 1 ? { mapSize: setup.mapSize } : {}), ...(setup.mapType !== 'standard' ? { mapType: setup.mapType } : {}), ...(setup.mechanics.cityCap ? { cityCap: setup.expansion.cityCap } : {}), ...(setup.mechanics.settlerCost ? { settlerGrowth: setup.expansion.settlerGrowth } : {}), ...(setup.mechanics.startUnits ? { startUnits: setup.expansion.startUnits } : {}), ...(setup.mechanics.wideCost ? { wideCost: setup.expansion.wideCost } : {}), ...(setup.mechanics.strategic ? { strategicPer: setup.expansion.strategic } : {}), ...(setup.mechanics.civUpkeep && setup.mechanics.gold ? { freeUnits: setup.expansion.freeUnits } : {}), ...(setup.mechanics.disasters ? { disasters: setup.expansion.disasters } : {}), ...(setup.mechanics.unitMana ? { mana: { pool: setup.expansion.manaPool, regen: setup.expansion.manaRegen, units: setup.expansion.manaUnits, costs: setup.expansion.manaCosts } } : {}), ...(setup.mechanics.unitLevels ? { levels: { units: setup.expansion.levelUnits, max: setup.expansion.levelMax, kills: setup.expansion.levelKills } } : {}), ...(setup.mechanics.schoolDynasty ? { dynasty: { points: setup.expansion.dynastyPoints, wait: setup.expansion.suitorWait } } : {}), ...(setup.mechanics.stone && setup.expansion.stone !== 1 ? { stoneAmount: setup.expansion.stone } : {}), ...(otherResourceAmounts(setup) ? { mapResourceAmounts: otherResourceAmounts(setup) } : {}), ...(setup.mechanics.draft ? { dealt: setup.dealt } : {}), ...(bp ? { prebuilt: bp.id } : {}), ...(custom ? { custom: custom.name } : {}), ...(setup.trees || schools || versionTrees ? { trees: [...(setup.trees ?? []), ...(schools ? structuredClone(SCHOOL_TREES) : []), ...(versionTrees ?? [])] } : {}), ...(painted ? { painted: painted.name } : {}), victory: setup.victory },
  };
  gridOf(state);
  // Tech bonuses: the root every realm starts with brings its bonuses too
  if (root?.col === 0) for (const p of players) for (const kid of ['cv0', ...(root.bundle ?? [])]) grantBonuses(state, p, kid);
  // Start with a settler: each realm has a settler where its capital would stand, and founds it itself
  if (setup.mechanics.settlerStart) map.starts.forEach((tile, i) => { spawnUnit(state, i, content.settler, tile); players[i].settling = true; revealAround(state, players[i], tile, state.settings.cityVision + 1); });
  else map.starts.forEach((tile, i) => foundCity(state, i, tile, true));
  if (setup.mechanics.winCentre) state.centreTile = pickCentre(state);
  const roaming = monsterWords(setup.mechanics, setup.monsters);
  if (roaming) placeMonsters(state, setup.monsters);
  if (setup.mechanics.twoWorlds) placeOtherworld(state, setup.monsters);
  if (setup.mechanics.civTerrain) placeLand(state);
  if (setup.mechanics.ruins) placeRuins(state);
  if (setup.mechanics.naturalWonders) placeNaturalWonders(state);
  if (painted) {
    for (const r of MAP_RESOURCES) if (setup.mechanics[r.id]) { const at = [...(painted.resources[r.id] ?? [])]; if (r.id === 'stone') state.stones = at; else (state.mapResources ??= {})[r.id] = at; }
  } else placeMapResources(state, setup, map.starts);
  if (setup.mechanics.characters) setupDynasties(state);
  if (setup.mechanics.schoolDynasty) setupSchoolDynasties(state);
  // Basic units: the kinds anyone can build without a discovery (the same for every realm), from their own seed
  if (setup.mechanics.basicUnits) state.settings.basicUnits = earlyFighters(state, 'basicunits').slice(0, setup.expansion.basicUnits).sort();
  for (const p of state.players) for (const u of state.settings.basicUnits ?? []) if (!p.seenUnitTypes.includes(u)) p.seenUnitTypes.push(u);
  const starters = setup.mechanics.startUnits ? placeStartUnits(state, setup.expansion.startUnits) : [];
  // City-states: small realms of one city each, after everything else (from their own seed)
  const minors = setup.mechanics.cityStates ? placeCityStates(state, setup.expansion.cityStates) : [];
  const breadthWord = setup.tree.breadth < 0.8 ? 'narrow' : setup.tree.breadth <= 1.2 ? 'standard' : setup.tree.breadth <= 1.7 ? 'wide' : 'vast';
  const foodWord = food < 0.75 ? 'scarce' : food <= 1.2 ? 'standard' : food <= 1.7 ? 'plentiful' : 'lavish';
  state.events.push({ kind: 'world', turn: 1, players: [], text: `${setup.mechanics.draft ? `The deal: ${setup.dealt.length} cards (${setup.dealt.join(', ')}). ` : ''}This world: ${mapWords(state)}; ${custom ? `${custom.base ? `the version ${custom.name}` : `the custom set ${custom.name}`} (hand-made content and rules), ` : ''}${bp && !setup.mechanics.starterTree ? `the pre-built tree ${bp.name}${bp.theme === 'civ' ? ' (real-world eras and names, Civilization style)' : ''}, ` : ''}${schools ? `no knowledge tree: Holy, Death and Nature, three hand-made trees (${SCHOOL_TREES.map(t => `${t.name} ${Object.values(content.knowledge).filter(k => k.tree === t.id).length} discoveries`).join(', ')}), each researched with its own power, which cities do not make (the Schools, any city can build them from the start, the Temple, Church, Moonwell, Priests and Necromancy do); cities defend with a ${content.cityDefense.map(f => f.value).join('-')} die; ` : versionTrees ? `${versionTrees.map(t => `${t.name} ${Object.values(content.knowledge).filter(k => k.tree === t.id).length} discoveries`).join(', ')}; ` : `knowledge ${setup.tree.depth} tiers deep, ${breadthWord} (×${setup.tree.breadth}) in breadth; `}${setup.mechanics.civFood && setup.mechanics.population ? 'Civ 5 food: no realm Food limit; each city feeds itself (2 Food a citizen), a city training a Settler puts its surplus into it, and units past supply (5, +1 a city, +1 for every 2 citizens) slow production' : setup.mechanics.food ? `Food ${foodWord} (×${food})${setup.rules.foodPerCity !== DEFAULT_RULES.foodPerCity || setup.rules.foodPerDeposit !== DEFAULT_RULES.foodPerDeposit ? `, ${setup.rules.foodPerCity} Food from every city and ${setup.rules.foodPerDeposit} from every worked deposit` : ''}` : 'no Food (the old supply limit: 4 units per city, plus 2)'}; ${setup.mechanics.fog ? `fog of war${unitVisionWords(state)}` : 'no fog of war (the whole map is open)'}; ${diplomacyWords(setup.mechanics, setup.tick)}${roaming ? `; ${roaming}` : ''}${setup.mechanics.spells ? versionTrees ? '; a spellbook: spells are discoveries of its trees' : schools ? '; a spellbook: spells are discoveries of the Holy, Death and Nature trees, cast for ' + payWords(setup.mechanics) : '; a spellbook (Global Effects): spells are discoveries, cast for resources' : ''}${setup.mechanics.seasons ? `; seasons turn every ${setup.seasonLength} turns (only seasonal abilities care)` : ''}${setup.mechanics.twoWorlds ? `; two worlds: a second world beside this one, with fiercer monsters, joined by ${gridOf(state).portals.length} portals` : ''}${state.ruins ? `; ${state.ruins.length} ruins to search (a reward, or a trap)` : ''}${setup.mechanics.population ? '; population: cities grow from Food, and each citizen works a tile or a building' : ''}${state.land ? `; kinds of land: ${(['grassland', 'plains', 'tundra', 'snow', 'marsh', 'jungle', 'floodplain', 'oasis'] as LandKind[]).map(k => `${state.land!.filter(x => x === k).length} ${k}`).join(', ')}, each with its own yields` : ''}${setup.mechanics.civGrowth && setup.mechanics.population ? '; steep growth: each citizen takes more Food than the last, and leftover Food is kept' : ''}${setup.mechanics.borderGrowth ? '; growing borders: each city claims one more tile at a time with its own culture, out to 3 tiles' : ''}${setup.mechanics.ranged ? `; ranged attacks: ${Object.values(content.units).filter(u => !u.monster && u.effects.some(e => content.effects[e]?.action.kind === 'ranged')).length} kinds of unit in the tree shoot from afar, and walled cities shoot 2 tiles (no strike back)` : ''}${setup.mechanics.shootAfterMove ? '; move, then shoot: a ranged unit with moves left may still shoot after moving' : ''}${setup.mechanics.support ? `; support units: ${Object.values(content.units).filter(u => u.support).map(u => u.name).join(', ') || 'none in this tree'} join a fighter and lend it their abilities` : ''}${setup.mechanics.civilians ? '; civilians stack: a settler or worker may share a tile with one of its fighters, which guards it, and an enemy fighter that reaches one standing alone captures it' : ''}${setup.mechanics.siegeEngines ? `; siege engines: ${Object.values(content.units).filter(u => u.effects.some(e => content.effects[e]?.action.kind === 'breach')).map(u => u.name).join(', ') || 'none in this tree'} can attack only cities (and the units in them), and hit them hard` : ''}${setup.mechanics.cityCap ? `; at most ${setup.expansion.cityCap} ${setup.expansion.cityCap === 1 ? 'city' : 'cities'} a realm before it can build no more settlers` : ''}${setup.mechanics.settlerCost ? `; settlers cost ${setup.expansion.settlerGrowth}% more for each city a realm has past its first` : ''}${state.settings.basicUnits?.length ? `; anyone can build ${state.settings.basicUnits.map(u => content.units[u].name).join(', ')} without a discovery (like the settler)` : ''}${Object.values(content.units).some(u => u.basic) ? `; any city can build ${Object.values(content.units).filter(u => u.basic).map(u => u.name).join(', ')} from the start, without a discovery${Object.values(content.units).some(u => u.basic && u.domain === 'water') ? ' (ships only in coastal cities)' : ''}` : ''}${setup.mechanics.strategic ? `; strategic resources: a unit holds the resources it needs while it lives (nothing is used up), and each source of a resource supports ${setup.expansion.strategic} of them` : ''}${setup.mechanics.settlerStart ? '; every realm starts with a settler and founds its capital itself' : ''}${setup.mechanics.wideCost ? `; wide realms learn slower: each discovery costs ${setup.expansion.wideCost}% more for every city past the first` : ''}${starters.length ? `; every realm starts with ${starters.join(', ')}` : ''}${setup.mechanics.production ? '; production: every city has an amplifier (100% to start) that multiplies what it builds' : ''}${state.stones ? `; ${state.stones.length} stones on the land${setup.expansion.stone !== 1 ? ` (×${setup.expansion.stone})` : ''} (each +1 production to the city whose land holds it)` : ''}${altarWords(state, setup.expansion)}${setup.mechanics.schoolDynasty ? `; dynasties: each realm has a king or queen with seven numbers (every ${setup.expansion.dynastyPoints === 1 ? 'point' : `${setup.expansion.dynastyPoints} points`} of one give +1 a turn) and two traits; rulers and heirs choose among three suitors (new ones ${setup.expansion.suitorWait} ${setup.expansion.suitorWait === 1 ? 'turn' : 'turns'} after all are turned down)` : ''}${state.naturalWonders ? `; ${state.naturalWonders.length} natural wonders (no unit may enter one; the first realm to come near one is rewarded, and cities beside them gain)` : ''}${!setup.mechanics.civBuildings && !setup.mechanics.civ6Buildings && setup.rules.buildingSlots !== DEFAULT_RULES.buildingSlots ? `; ${setup.rules.buildingSlots} building ${setup.rules.buildingSlots === 1 ? 'slot' : 'slots'} a city (standard ${DEFAULT_RULES.buildingSlots})` : ''}${setup.mechanics.civBuildings ? `; Civ 5 buildings: ${Object.values(content.buildings).filter(b => b.civ).length} buildings by era with that game\'s roles and numbers` : ''}${setup.mechanics.wonders ? `; wonders: ${Object.values(content.buildings).filter(b => b.wonder && !b.natural).length} great works, each raised by one realm only${setup.mechanics.civWonders ? ' (Civ 5 wonders, each in the role of one of that game\'s)' : ''}` : ''}${setup.mechanics.policies ? '; social policies: culture buys policies in themed branches' : ''}${setup.mechanics.gold ? `; gold: cities make gold, units and buildings cost upkeep, and gold buys builds and tiles${setup.mechanics.civUpkeep ? `; Civ 5 upkeep: ${setup.expansion.freeUnits} ${setup.expansion.freeUnits === 1 ? 'unit' : 'units'} free, each one past them dearer, rising over the turns` : ''}${setup.mechanics.civDeficit ? `; Civ 5 deficit: an empty treasury stops at 0${setup.mechanics.science ? ' and takes what it is short from research' : setup.mechanics.policies || setup.mechanics.cultureTree ? ' and takes what it is short from culture' : ''}, and units are disbanded only after ${DEBT_TURNS} rounds in debt` : ''}` : ''}${setup.mechanics.housing ? '; housing: each city houses so many citizens (water, buildings and works raise it)' : ''}${setup.mechanics.amenities ? '; amenities: growing cities need amenities (resources, buildings, wonders); their mood speeds or slows them' : ''}${setup.mechanics.happiness ? '; empire-wide happiness: resources and wonders cheer the realm, every city weighs on it; an unhappy realm builds slower, a happy one earns golden ages' : ''}${Object.values(content.units).some(u => u.canWork) && setup.mechanics.workers ? '; workers: works are raised by Workers (anyone can train them) standing on the tile, not built by cities' : ''}${setup.mechanics.tradeRoutes ? '; trade routes: cities send caravans to cities 3-10 tiles away, which bring gold or production for 30 turns' : ''}${setup.mechanics.greatPeople ? '; great people: thought, production, gold and culture gather toward Scholars, Architects, Merchants and Artists, each used once' : ''}${setup.mechanics.religion ? '; religion: cities make faith, which buys a pantheon and then a religion that spreads from city to city' : ''}${setup.mechanics.cityStates ? `; ${minors.length} city-states (${minors.join(', ')}): one-city realms at peace with all unless a realm goes to war with them, whose friendship gold buys` : ''}${setup.mechanics.worldCongress && setup.mechanics.winDiplo ? '; a world congress: the Diplomacy victory counts only once a realm knows a discovery of the last third of the tree' : ''}${setup.mechanics.characters && state.characters ? `; characters: every realm has a ruler with four stats and ${Object.keys(content.characters!.traits).length} possible traits (${Object.values(content.characters!.traits).map(t => t.name).join(', ')}); rulers marry, have children, age and die, and the throne passes to an heir` : ''}${setup.mechanics.civics && content.civics ? `; civics: ${Object.keys(content.civics.civics).length} decisions between two lasting options, along four ideal axes` : ''}${setup.mechanics.governments && content.governments ? `; governments: ${Object.keys(content.governments.governments).length} forms of rule, each with slots for ${Object.keys(content.governments.cards).length} policy cards (military, economic, diplomatic, wildcard), swapped freely` : ''}${setup.mechanics.cultureTree ? `; a Culture tree, pondered${setup.mechanics.science && setup.mechanics.openTree ? ' (researched)' : ''} with culture: abilities, buildings${setup.mechanics.policies ? ', new policies' : ''}` : ''}${setup.mechanics.magicTree ? `; a Magic tree, pondered${setup.mechanics.science && setup.mechanics.openTree ? ' (researched)' : ''} with magic${setup.mechanics.spells ? ': the spells are in it' : ''}` : ''}${setup.mechanics.strictOrder ? '; discoveries are learned in order (nothing before what it names)' : ''}${setup.mechanics.razeCities ? '; taken cities are destroyed, not conquered' : ''}${setup.mechanics.works ? `; cities raise works (mines, farms, forts, towers) on their land${setup.mechanics.civWorks ? ' (Civ 5 improvements: each adds to its own tile\'s yield)' : ''}` : ''}${setup.mechanics.neighbourhood ? `; neighbourhoods: ${setup.mechanics.works ? 'buildings and works gain' : 'buildings gain'} from the tiles next to them` : ''}${setup.mechanics.openTree ? `; the knowledge tree is open to all${setup.mechanics.science ? `, and discovery is by Science (pick a goal, research works toward it)${setup.mechanics.civTech ? '; Civ 5 tech costs: each era dearer on that game\'s curve, every prerequisite needed, science from citizens, no refinements' : ''}${setup.mechanics.civTree && setup.mechanics.civTech ? `; the Civ 5 tech tree: ${Object.values(content.knowledge).filter(k => k.col !== undefined && !k.partOf).length} techs in that game's places, with its prerequisites and costs${setup.mechanics.civTechYields && setup.mechanics.civWorks ? ', and the yields its techs add to improvements (Civil Service and Fertilizer farms, Economics trading posts, Steam Power lumber mills)' : ''}${setup.mechanics.civEmbark ? '; embarking: with Optics, land units move on the water on their own (weak, and unable to attack there)' : ''}${setup.mechanics.civRoads && setup.mechanics.workers ? '; roads and railroads: Workers build them (The Wheel, Railroad) for quicker moves, and a city joined to its capital by road earns Gold' : ''}${setup.mechanics.civWorkerActions && setup.mechanics.workers && content.works && Object.values(content.works).some(w => w.onResource) ? `; Civ 5 worker actions: ${Object.values(content.works).filter(w => w.onResource).map(w => w.name).join(', ')} on resources, and clearing forest, jungle and marsh` : ''}` : ''}` : ''}` : ''}${setup.mechanics.onePower ? '; one Power die: each unit rolls the same die to attack and to defend' : ''}${setup.mechanics.terrainDefense ? `; terrain defence: +25% defending on ${setup.mechanics.highGround ? 'forest or jungle' : 'hills, forest or jungle'}` : ''}${setup.mechanics.highGround ? '; hill and mountain defence: a unit defending on a hill sets aside the weakest face of its die, on a mountain also +1 to its roll' : ''}${setup.mechanics.diceClassBonus ? '; class bonuses with dice: a unit\'s bonus against a class or cities scales its roll (+100% doubles it)' : ''}${setup.mechanics.botPersonalities ? '; bot personalities: each computer player has its own leaning (warlord, builder, expander or scholar), a favourite tree and tastes of its own' : ''}${setup.mechanics.flanking ? '; flanking: +10% attacking for each other friendly unit beside the target' : ''}${setup.mechanics.fortifying ? '; fortifying: a land unit holding still digs in (+25% defending, +50% after two rounds)' : ''}${setup.mechanics.promotions ? '; experience and promotions: units earn promotions in battle (Shock, Drill, Accuracy, Barrage, Cover, Instant heal)' : ''}${setup.mechanics.generals ? '; Great Generals: battle experience earns generals, and units within 2 tiles of one fight 15% stronger' : ''}${setup.mechanics.starterTree && setup.mechanics.science && setup.mechanics.openTree && !setup.mechanics.civTech ? `; the Starter tree: ${Object.values(content.knowledge).filter(k => k.col !== undefined && !k.partOf && !k.tree).length} discoveries in four tiers (Farming to Philosophy), one unlock each, no refinements` : ''}${setup.mechanics.civPace ? '; Civ 5 pace: Civ 5\'s own costs (a Settler 106 production), research about 3 times dearer' : ''}${setup.mechanics.civDomination && setup.mechanics.winConquest ? '; Civ 5 domination: a taken capital is just a city, and holding every first capital wins' : ''}${civ6Words(state)}${setup.trees?.length ? `; skill trees: ${setup.trees.map(t => `${t.name} (${t.depth ?? setup.tree.depth} tiers, ×${t.breadth ?? setup.tree.breadth} in breadth, gathered by ${(t.gather ?? 'pondering').toLowerCase()}, ${t.cityYield ? `a ${t.cityYield === 'lot' ? 'large' : t.cityYield === 'mid' ? 'middling' : 'small'} share` : '1'} from every city${t.rules ? `; ${Object.entries(t.rules).map(([k, v]) => `${({ strictOrder: 'learned in order', openTree: 'visible', science: 'researched', boosts: 'Eurekas', civTech: 'Civ 5 costs' } as Record<string, string>)[k]} ${v ? 'on' : 'off'}`).join(', ')}` : ''}${t.spells ? `; a spellbook: ${t.spellbook}` : ''})`).join(', ')}` : ''}${setup.mechanics.cityNames ? '; players name the cities they found (computer players keep rolled names)' : ''}${manaWords(content, setup.mechanics.unitMana, setup.expansion.manaRegen)}${levelWords(content, setup.mechanics, setup.expansion.levelKills)}. To win: ${victoryConditions(state).map(c => c.text).join(' Or: ')}` });
  // AI realms start pondering at once; a person is asked to choose
  for (const p of state.players) if (!p.wild) p.ponderTopic = p.isAI ? defaultTopic(state, p) : '';
  for (const p of state.players) if (!p.wild) for (const t of visibleTiles(state, p.id)) p.explored[t] = true;
  return state;
}

/**
 * Food deposits: mostly on tiles without a resource deposit, each holding 25-45 turns of harvest.
 * Every capital gets three in its first ring, so it can feed a few units at first. One resource a tile: where one of them must take a
 * tile with a resource deposit, that deposit moves to the nearest free tile around the capital that can hold it (`deposits` is changed).
 */
export function placeFoodDeposits(seed: number, grid: Grid, terrain: Terrain[], deposits: (string | null)[], starts: number[], abundance = 1, resourceTerrains?: (r: string) => Terrain[]): number[] {
  const rng = Rng.derive(seed, 'food');
  // abundance scales both how many deposits there are and how long each lasts
  const life = () => Math.max(5, Math.round(rng.range(25, 45) * abundance));
  const out = terrain.map((t, i) => (!deposits[i] && rng.chance(Math.min(0.6, (t === 'water' ? 0.1 : 0.16) * abundance)) ? life() : 0));
  for (const s of starts) {
    const near = grid.within(s, 1).filter(t => t !== s);
    const have = near.filter(t => out[t]).length;
    const empty = [...rng.shuffle(near.filter(t => !out[t] && !deposits[t])), ...rng.shuffle(near.filter(t => !out[t] && deposits[t]))];
    for (let k = 0; k < 3 - have && k < empty.length; k++) {
      const t = empty[k];
      out[t] = life();
      // one resource a tile: a resource deposit already here moves to the nearest free tile around the capital
      // that can hold it (or is lost, if none can), so the capital keeps both its Food and its resources
      const dep = deposits[t];
      if (!dep) continue;
      deposits[t] = null;
      const to = grid.within(s, 2).filter(x => x !== s && !deposits[x] && !out[x] && terrain[x] !== 'water' && (!resourceTerrains || resourceTerrains(dep).includes(terrain[x])))
        .sort((x, z) => grid.distance(t, x) - grid.distance(t, z) || x - z)[0];
      if (to !== undefined) deposits[to] = dep;
    }
  }
  return out;
}

/**
 * Resource deposits: a share of the tiles whose terrain can yield a resource carry one.
 * Every capital gets at least two land deposits nearby so no start is barren.
 */
export function placeDeposits(seed: number, grid: Grid, terrain: Terrain[], content: Content, starts: number[]): (string | null)[] {
  const rng = Rng.derive(seed, 'deposits');
  const out: (string | null)[] = terrain.map(t => {
    const rs = content.terrainResources[t];
    if (!rs.length) return null;
    return rng.chance(t === 'water' ? 0.22 : 0.42) ? rng.pick(rs) : null;
  });
  for (const s of starts) {
    const near = grid.within(s, 2).filter(t => t !== s && terrain[t] !== 'water');
    const have = near.filter(t => out[t]).length;
    const empty = rng.shuffle(near.filter(t => !out[t] && content.terrainResources[terrain[t]].length));
    for (let k = 0; k < 2 - have && k < empty.length; k++) out[empty[k]] = rng.pick(content.terrainResources[terrain[empty[k]]]);
  }
  return out;
}
