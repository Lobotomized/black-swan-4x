// A mechanic: sequential. Split from engine.ts; engine.ts re-exports everything.
import { event, mechanicOn } from '../base/helpers';
import { visibleTiles } from '../base/sight';
import { act, endRound } from '../base/turn';
import { unitsOf } from '../base/world';
import { acted } from '../mech/battleMods';
import { alive } from '../mech/characters';
import { moveMonsters } from '../mech/monsters';
import type { GameState, Orders } from '../types';

// ---------------------------------------------------------------- turn by turn (optional)

export const sequentialOn = (state: GameState) => mechanicOn(state, 'sequential');
/** Whose orders the game is waiting for: everyone alive at once, or (turn by turn) only the active player. */
export function awaiting(state: GameState): number[] {
  if (state.winner !== null) return [];
  if (sequentialOn(state)) return [activePlayer(state)];
  return state.players.filter(p => p.alive).map(p => p.id);
}
export function activePlayer(state: GameState): number {
  const a = state.active ?? 0;
  if (state.players[a]?.alive) return a;
  return state.players.find(p => p.id > a && p.alive)?.id ?? state.players.find(p => p.alive)?.id ?? 0;
}
/**
 * Turn by turn: only the active player acts. Others hold still. When the last player of the round has
 * acted, the round ends for everyone (production, pondering, upkeep), and the first player goes again.
 */
export function resolveStep(state: GameState, allOrders: Orders[]): GameState {
  const pid = activePlayer(state);
  state.step = (state.step ?? 0) + 1;
  // keep what happened since each player's last turn: the last full round of single turns
  const n = state.players.filter(p => p.alive).length;
  state.events = state.events.filter(e => (e.step ?? 0) > state.step! - n);
  const byPlayer = new Map<number, Orders>();
  const o = allOrders.find(x => x.player === pid);
  // Moves at once: a unit that has acted this turn shoots no more (it moves on with what moves it has left); it may still found a city or start a work
  const acted = new Set(Object.keys(state.spentNow ?? {}).map(Number));
  // and a city that has shot at once shoots no more this turn
  const cityShot = new Set(state.shotNow ?? []);
  if (o) byPlayer.set(pid, acted.size || cityShot.size ? {
    ...o,
    units: (o.units ?? []).map(uo => acted.has(uo.unit) ? { unit: uo.unit, found: uo.found, name: uo.name, work: uo.work, path: uo.path } : uo),
    ...(o.cities ? { cities: o.cities.map(co => cityShot.has(co.city) ? { ...co, shoot: undefined } : co) } : {}),
  } : o);
  act(state, byPlayer);
  delete state.spentNow; delete state.foundedNow; delete state.shotNow;
  // what everyone sees changes as soon as someone moves
  for (const p of state.players) if (p.alive) for (const t of visibleTiles(state, p.id)) p.explored[t] = true;
  for (const u of unitsOf(state, pid)) u.moved = false;
  const next = state.players.find(p => p.id > pid && p.alive);
  if (next) {
    const alive = state.players.filter(p => p.alive);
    if (alive.length <= 1) { state.winner = alive[0]?.id ?? -1; event(state, 'victory', alive[0] ? `${alive[0].name} stands alone. Victory.` : 'No one remains.', []); return state; }
    state.active = next.id;
  } else {
    // turn by turn: the monsters move once a round, after everyone
    if (state.wild !== undefined) moveMonsters(state);
    endRound(state);
    state.active = state.players.find(p => p.alive)?.id ?? 0;
  }
  return state;
}
