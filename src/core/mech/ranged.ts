// A mechanic: ranged. Split from engine.ts; engine.ts re-exports everything.
import { gridOf, mechanicOn, unitAt } from '../base/helpers';
import { atWar } from '../base/movement';
import { visibleTiles } from '../base/sight';
import { cityAt, passives } from '../base/world';
import type { City, GameState } from '../types';

/** Ranged attacks (turn by turn only): units with the ranged verb, and cities with walls, shoot at foes a few tiles away. */
export const rangedOn = (state: GameState) => mechanicOn(state, 'ranged');
/** How far a unit shoots (0: it can't). */
export function unitRange(state: GameState, u: { type: string }): number {
  if (!rangedOn(state)) return 0;
  return Math.max(0, ...passives(state, u.type, 'ranged').map(a => (a.kind === 'ranged' ? a.range : 0)));
}
/** How far a city shoots: 2 tiles once it has walls (a building that adds wall faces), else 0. */
export function cityRange(state: GameState, c: City): number {
  if (!rangedOn(state)) return 0;
  return c.buildings.some(b => (state.content.buildings[b]?.effects ?? []).some(e => state.content.effects[e]?.action.kind === 'cityDefense')) ? 2 : 0;
}
/** The tiles a shooter at `from` may aim at: a foe's unit or city, at war, in sight, within range. */
export function shotTargets(state: GameState, pid: number, from: number, range: number, vis = visibleTiles(state, pid), citiesOnly = false): number[] {
  if (range <= 0) return [];
  const grid = gridOf(state), out: number[] = [];
  for (const t of grid.within(from, range)) {
    if (t === from || !vis.has(t)) continue;
    const u = unitAt(state, t), c = cityAt(state, t);
    if (citiesOnly && !(c && c.owner !== pid && atWar(state, pid, c.owner))) continue;
    if ((u && u.owner !== pid && atWar(state, pid, u.owner)) || (!u && c && c.owner !== pid && atWar(state, pid, c.owner))) out.push(t);
  }
  return out;
}
