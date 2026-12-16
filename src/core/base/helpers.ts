// The core game: helpers. Split from engine.ts; engine.ts re-exports everything.
import { Grid } from '../grid';
import { isGuarded } from '../mech/civilians';
import { isEscort } from '../mech/support';
import { mechanicActive } from '../mechanics';
import type { Die, Domain, GameEvent, GameState, Mechanics, Orders, Unit } from '../types';

// ---------------------------------------------------------------- helpers

export const gridCache = new WeakMap<object, Grid>();
export function gridOf(state: GameState): Grid {
  let g = gridCache.get(state.grid);
  if (!g) { g = new Grid(state.grid); gridCache.set(state.grid, g); }
  return g;
}
export const cloneDie = (d: Die): Die => d.map(f => ({ ...f }));
/** A unit with no Attack die (the Giant Sea Turtle) never attacks: it only defends. */
export const unarmed = (u: { attack: unknown[] }): boolean => u.attack.length === 0;
export const dieMean = (d: Die): number => d.reduce((s, f) => s + f.value, 0) / Math.max(1, d.length);
/** Land passability (settlers, cities, land units). */
export function isPassable(state: GameState, tile: number): boolean {
  return state.terrain[tile] !== 'water' && !naturalAt(state, tile);
}
export const NATURAL_TILES = new WeakMap<object, Set<number>>();
/** Natural wonders: the one standing on this tile (no unit may enter it). */
export function naturalAt(state: GameState, tile: number): { tile: number; id: string; foundBy?: number } | undefined {
  const list = state.naturalWonders;
  if (!list?.length) return undefined;
  let set = NATURAL_TILES.get(list);
  if (!set) { set = new Set(list.map(w => w.tile)); NATURAL_TILES.set(list, set); }
  return set.has(tile) ? list.find(w => w.tile === tile) : undefined;
}
export const isWater = (state: GameState, tile: number) => state.terrain[tile] === 'water';
/** Can a unit of this domain stand on this tile's terrain? */
export function terrainOk(state: GameState, domain: Domain, tile: number): boolean {
  if (state.naturalWonders && naturalAt(state, tile)) return false;
  if (domain === 'amphibious') return true;
  return (state.terrain[tile] === 'water') === (domain === 'water');
}
/** The unit standing on a tile (units riding a carrier don't count). */
export function unitAt(state: GameState, tile: number): Unit | undefined {
  for (const id in state.units) { const u = state.units[id]; if (u.tile === tile && u.carriedBy === undefined) return u; }
  return undefined;
}
export const cargoOf = (state: GameState, carrier: Unit) => Object.values(state.units).filter(u => u.carriedBy === carrier.id && !isEscort(state, u) && !isGuarded(state, u));
// ---------------------------------------------------------------- Support units
// A support unit joins a friendly combat unit (it rides with it, like cargo), lends it its abilities (they fire
// through the unit it escorts) and never attacks. A support unit left alone, or whose escort falls, is
// captured by an enemy that reaches it.
/** Whether an optional mechanic is in play: switched on, with everything it needs (src/core/mechanics.ts). */
export const mechanicOn = (state: GameState, id: keyof Mechanics) => treeRules?.[id as keyof typeof treeRules] ?? mechanicActive(state.settings.mechanics, id);
/** Skill trees: while a tree with rules of its own is worked (withLane), its rules stand in for the Knowledge tree's. */
let treeRules: Partial<Record<string, boolean>> | undefined;
export function setTreeRules(r: Partial<Record<string, boolean>> | undefined) { treeRules = r; }
export function event(state: GameState, kind: string, text: string, players: number[], tile?: number, data?: Record<string, unknown>) {
  const e: GameEvent = { kind, turn: state.turn, players, tile, text, data };
  if (state.step !== undefined) e.step = state.step;
  state.events.push(e);
}
/** the realms' orders, in player order */
export const inOrder = (byPlayer: Map<number, Orders>) => [...byPlayer].sort((a, b) => a[0] - b[0]);
