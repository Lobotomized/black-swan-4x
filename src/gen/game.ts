// Creates a new match from a seed.
import type { GridShape } from '../core/grid';
import { defaultTopic, foundCity, gridOf, visibleTiles } from '../core/engine';
import { Rng } from '../core/rng';
import type { Content, GameSettings, GameState, PlayerState, Terrain } from '../core/types';
import { STATE_VERSION } from '../core/types';
import { Grid } from '../core/grid';
import { generateContent, validateContent } from './content';
import { generateMap } from './map';

export const PLAYER_COLORS = ['#8c2b1e', '#24406b', '#3d5e2a', '#6b3d74', '#9a6a12', '#2f6e6a'];
export const PLAYER_NAMES = ['Crimson', 'Indigo', 'Verdant', 'Violet', 'Ochre', 'Teal'];

export interface PlayerSetup { name?: string; isAI: boolean }
export interface NewGameOptions { seed: number; players: PlayerSetup[]; shape?: GridShape }

export const DEFAULT_SETTINGS: GameSettings = {
  buildingSlots: 4,
  cityBaseProduction: 2,
  cityPonderPower: 2,
  vision: 2,
  cityVision: 2,
  foodPerCity: 3,
  foodPerDeposit: 1,
  erosionStart: 70,
  erosionEvery: 6,
};

export function createGame(opts: NewGameOptions): GameState {
  const seed = opts.seed >>> 0;
  let content = generateContent(seed);
  // regenerate with a derived seed if the structure is broken (rare)
  for (let i = 1; validateContent(content).length && i < 10; i++) content = generateContent((seed + i * 7919) >>> 0);
  const map = generateMap(seed, opts.players.length, opts.shape);
  const players: PlayerState[] = opts.players.map((p, i) => ({
    id: i, name: p.name ?? PLAYER_NAMES[i], color: PLAYER_COLORS[i], alive: true, isAI: p.isAI,
    known: [], resources: {}, ponder: {}, ponderTopic: '', ponderMods: [], found: {}, upgrades: [], studied: [],
    techLevels: {}, unitMods: {}, globalEffects: [], seenFaces: {},
    seenUnitTypes: ['settler'], explored: new Array(map.spec.width * map.spec.height).fill(false), truces: {}, truceCooldown: {}, barren: [],
  }));
  const deposits = placeDeposits(seed, new Grid(map.spec), map.terrain, content, map.starts);
  const state: GameState = {
    version: STATE_VERSION, deposits, seed, turn: 1, rng: Rng.derive(seed, 'play').state, grid: map.spec, terrain: map.terrain, content, players,
    units: {}, cities: {}, nextId: 1, events: [], winner: null, settings: { ...DEFAULT_SETTINGS },
  };
  gridOf(state);
  map.starts.forEach((tile, i) => foundCity(state, i, tile, true));
  // AI realms start pondering at once; a person is asked to choose
  for (const p of state.players) p.ponderTopic = p.isAI ? defaultTopic(state, p) : '';
  for (const p of players) for (const t of visibleTiles(state, p.id)) p.explored[t] = true;
  return state;
}

/**
 * Food deposits: a share of the tiles carry one. Each one inside a city's territory raises the Food limit.
 * Every capital gets two land deposits in its first ring so no start is barren.
 */
export function placeDeposits(seed: number, grid: Grid, terrain: Terrain[], content: Content, starts: number[]): (string | null)[] {
  const rng = Rng.derive(seed, 'deposits');
  const out: (string | null)[] = terrain.map(t => {
    const rs = content.terrainResources[t];
    if (!rs.length) return null;
    return rng.chance(t === 'water' ? 0.18 : 0.3) ? rng.pick(rs) : null;
  });
  for (const s of starts) {
    const near = grid.within(s, 1).filter(t => t !== s && terrain[t] !== 'water');
    const have = near.filter(t => out[t]).length;
    const empty = rng.shuffle(near.filter(t => !out[t] && content.terrainResources[terrain[t]].length));
    for (let k = 0; k < 2 - have && k < empty.length; k++) out[empty[k]] = rng.pick(content.terrainResources[terrain[empty[k]]]);
  }
  return out;
}
