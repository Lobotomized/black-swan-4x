// Creates a new match from a seed.
import type { GridShape } from '../core/grid';
import { defaultTopic, foundCity, gridOf, pickCentre, victoryConditions, visibleTiles } from '../core/engine';
import { Rng } from '../core/rng';
import type { Content, GameSettings, GameState, PlayerState, SettingChoice, Terrain, TreeShape } from '../core/types';
import { BREADTH_RANGE, clampTree, DEFAULT_MECHANICS, DEFAULT_TREE, DEPTH_RANGE, FOOD_RANGE, MECHANIC_IDS, TICK_RANGE, DEFAULT_VICTORY, DOMINION_RANGE, HOLD_RANGE, SCORE_TURNS_RANGE, SURPLUS_RANGE, STOCK_RANGE, WIN_IDS, type VictorySettings, resolveChoice, type Mechanics, type ToggleChoice } from '../core/types';
import { STATE_VERSION } from '../core/types';
import { Grid } from '../core/grid';
import { generateContent, validateContent } from './content';
import { generateMap } from './map';

export const PLAYER_COLORS = ['#8c2b1e', '#24406b', '#3d5e2a', '#6b3d74', '#9a6a12', '#2f6e6a'];
export const PLAYER_NAMES = ['Crimson', 'Indigo', 'Verdant', 'Violet', 'Ochre', 'Teal'];

export interface PlayerSetup { name?: string; isAI: boolean }
export interface NewGameOptions { seed: number; players: PlayerSetup[]; shape?: GridShape; /** knowledge tree depth and breadth: exact, a range to roll in, or 'random' */ tree?: { depth?: SettingChoice; breadth?: SettingChoice };
  /** Food abundance: 0.5 scarce .. 2 lavish (1 = standard); exact, a range, or 'random' */ food?: SettingChoice;
  /** real time: seconds between turns (5-30); exact, a range, or 'random' */ tick?: SettingChoice;
  /** the numbers of the victory conditions: each exact, a range, or 'random' */ victory?: Partial<Record<keyof VictorySettings, SettingChoice>>;
  /** optional mechanics: on, off, or 'random' each (missing = on) */ mechanics?: Partial<Record<keyof Mechanics, ToggleChoice>>;
}

export const DEFAULT_SETTINGS: GameSettings = {
  buildingSlots: 4,
  cityBaseProduction: 2,
  cityPonderPower: 2,
  vision: 2,
  cityVision: 2,
  foodPerCity: 2,
  unitsPerCity: 4,
  foodPerDeposit: 2,
  erosionStart: 70,
  erosionEvery: 6,
};

/** Food abundance multiplier, kept within 0.5 (scarce) .. 2 (lavish). */
export function clampFood(f?: number): number {
  const n = Number(f ?? 1);
  return Number.isFinite(n) ? Math.min(FOOD_RANGE[1], Math.max(FOOD_RANGE[0], n)) : 1;
}

/** Roll the start-screen choices into exact numbers. Seeded, so every player of a match gets the same world. */
export function resolveSetup(opts: Pick<NewGameOptions, 'seed' | 'tree' | 'food' | 'mechanics' | 'tick' | 'victory'>): { tree: TreeShape; food: number; mechanics: Mechanics; tick: number; victory: VictorySettings } {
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
    victory: { ...DEFAULT_VICTORY },
  };
  // toggles roll after the numbers, so adding one never changes what the earlier settings roll
  const raw: Partial<Record<keyof Mechanics, number>> = {};
  for (const id of MECHANIC_IDS) {
    const c = opts.mechanics?.[id];
    if (c === 'random') raw[id] = next();
    out.mechanics[id] = c === 'random' ? raw[id]! < 0.5 : c ?? DEFAULT_MECHANICS[id];
  }
  // turn order is one choice of three: simultaneous, turn by turn, real time. Random over all three is even.
  if (opts.mechanics?.sequential === 'random' && opts.mechanics?.realtime === 'random') {
    const u = raw.sequential!;
    out.mechanics.sequential = u < 1 / 3;
    out.mechanics.realtime = u >= 1 / 3 && u < 2 / 3;
  }
  if (out.mechanics.sequential) out.mechanics.realtime = false;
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
  if (!out.mechanics.food) out.mechanics.winFood = false; // a Food surplus needs Food
  // a match must be winnable: with every condition off, Conquest comes back on
  if (!WIN_IDS.some(id => out.mechanics[id])) out.mechanics.winConquest = true;
  // health battles only exist in turn-by-turn mode
  if (!out.mechanics.sequential) out.mechanics.health = false;
  return out;
}

function diplomacyWords(m: Mechanics, tick = 10): string {
  const parts = [m.peace && 'peace treaties', m.trade && 'resource trade', m.lore && 'knowledge trade'].filter(Boolean) as string[];
  const diplo = parts.length ? `diplomacy: ${parts.join(', ')}` : 'no diplomacy';
  return `${diplo}; ${m.sequential ? `turn by turn, ${m.health ? 'battles wear down health' : 'battles kill outright'}` : m.realtime ? `real time, a turn every ${tick} seconds` : 'everyone moves at once'}`;
}

export function createGame(opts: NewGameOptions): GameState {
  const seed = opts.seed >>> 0;
  const setup = resolveSetup(opts);
  let content = generateContent(seed, setup.tree, setup.mechanics);
  // regenerate with a derived seed if the structure is broken (rare)
  for (let i = 1; validateContent(content).length && i < 10; i++) content = generateContent((seed + i * 7919) >>> 0, setup.tree, setup.mechanics);
  const map = generateMap(seed, opts.players.length, opts.shape);
  const players: PlayerState[] = opts.players.map((p, i) => ({
    id: i, name: p.name ?? PLAYER_NAMES[i], color: PLAYER_COLORS[i], alive: true, isAI: p.isAI,
    known: [], resources: {}, ponder: {}, ponderTopic: '', ponderMods: [], found: {}, upgrades: [], studied: [],
    techLevels: {}, unitMods: {}, globalEffects: [], seenFaces: {},
    seenUnitTypes: ['settler'], explored: new Array(map.spec.width * map.spec.height).fill(false), truces: {}, truceCooldown: {}, barren: [],
  }));
  const deposits = placeDeposits(seed, new Grid(map.spec), map.terrain, content, map.starts);
  const food = setup.food;
  const foodDeposits = setup.mechanics.food ? placeFoodDeposits(seed, new Grid(map.spec), map.terrain, deposits, map.starts, food) : new Array<number>(map.terrain.length).fill(0);
  const state: GameState = {
    version: STATE_VERSION, deposits, foodDeposits, seed, turn: 1, rng: Rng.derive(seed, 'play').state, grid: map.spec, terrain: map.terrain, content, players,
    units: {}, cities: {}, nextId: 1, events: [], winner: null, settings: { ...DEFAULT_SETTINGS, foodAbundance: food, mechanics: { ...setup.mechanics }, ...(setup.mechanics.realtime ? { tickSeconds: setup.tick } : {}), victory: setup.victory },
  };
  gridOf(state);
  map.starts.forEach((tile, i) => foundCity(state, i, tile, true));
  if (setup.mechanics.winCentre) state.centreTile = pickCentre(state);
  const breadthWord = setup.tree.breadth < 0.8 ? 'narrow' : setup.tree.breadth <= 1.2 ? 'standard' : setup.tree.breadth <= 1.7 ? 'wide' : 'vast';
  const foodWord = food < 0.75 ? 'scarce' : food <= 1.2 ? 'standard' : food <= 1.7 ? 'plentiful' : 'lavish';
  state.events.push({ kind: 'world', turn: 1, players: [], text: `This world: knowledge ${setup.tree.depth} tiers deep, ${breadthWord} (×${setup.tree.breadth}) in breadth; ${setup.mechanics.food ? `Food ${foodWord} (×${food})` : 'no Food (the old supply limit: 4 units per city, plus 2)'}; ${setup.mechanics.fog ? 'fog of war' : 'no fog of war (the whole map is open)'}; ${diplomacyWords(setup.mechanics, setup.tick)}. To win: ${victoryConditions(state).map(c => c.text).join(' Or: ')}` });
  // AI realms start pondering at once; a person is asked to choose
  for (const p of state.players) p.ponderTopic = p.isAI ? defaultTopic(state, p) : '';
  for (const p of players) for (const t of visibleTiles(state, p.id)) p.explored[t] = true;
  return state;
}

/**
 * Food deposits: mostly on tiles without a resource deposit, each holding 25-45 turns of harvest.
 * Every capital gets three in its first ring (sharing a tile with a resource if it must), so it can feed a few units at first.
 */
export function placeFoodDeposits(seed: number, grid: Grid, terrain: Terrain[], deposits: (string | null)[], starts: number[], abundance = 1): number[] {
  const rng = Rng.derive(seed, 'food');
  // abundance scales both how many deposits there are and how long each lasts
  const life = () => Math.max(5, Math.round(rng.range(25, 45) * abundance));
  const out = terrain.map((t, i) => (!deposits[i] && rng.chance(Math.min(0.6, (t === 'water' ? 0.1 : 0.16) * abundance)) ? life() : 0));
  for (const s of starts) {
    const near = grid.within(s, 1).filter(t => t !== s);
    const have = near.filter(t => out[t]).length;
    const empty = [...rng.shuffle(near.filter(t => !out[t] && !deposits[t])), ...rng.shuffle(near.filter(t => !out[t] && deposits[t]))];
    for (let k = 0; k < 3 - have && k < empty.length; k++) out[empty[k]] = life();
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
