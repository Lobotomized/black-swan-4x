// Creates a new match from a seed.
import type { GridShape } from '../core/grid';
import { foundCity, gridOf, visibleTiles } from '../core/engine';
import { Rng } from '../core/rng';
import type { GameSettings, GameState, PlayerState } from '../core/types';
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
  unitsPerCity: 4,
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
    known: [], resources: {}, ponder: {}, techLevels: {}, unitMods: {}, globalEffects: [], seenFaces: {},
    seenUnitTypes: ['settler'], explored: new Array(map.spec.width * map.spec.height).fill(false), truces: {}, truceCooldown: {}, barren: [],
  }));
  const state: GameState = {
    seed, turn: 1, rng: Rng.derive(seed, 'play').state, grid: map.spec, terrain: map.terrain, content, players,
    units: {}, cities: {}, nextId: 1, events: [], winner: null, settings: { ...DEFAULT_SETTINGS },
  };
  gridOf(state);
  map.starts.forEach((tile, i) => foundCity(state, i, tile, true));
  for (const p of players) for (const t of visibleTiles(state, p.id)) p.explored[t] = true;
  return state;
}
