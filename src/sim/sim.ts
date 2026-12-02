// Headless AI-vs-AI matches for tuning and content checks.
import { decideOrders } from '../ai/ai';
import type { GridShape } from '../core/grid';
import { resolveTurn } from '../core/engine';
import type { GameState } from '../core/types';
import { createGame } from '../gen/game';

export interface MatchResult {
  seed: number; shape: GridShape; players: number; turns: number; winner: number | null;
  knowledge: number[]; cities: number; unitsBuilt: Record<string, number>; timedOut: boolean;
}

export function runMatch(seed: number, players = 2, shape?: GridShape, maxTurns = 200, onTurn?: (s: GameState) => void): MatchResult {
  const state = createGame({ seed, players: Array.from({ length: players }, () => ({ isAI: true })), shape });
  const unitsBuilt: Record<string, number> = {};
  const seen = new Set<number>();
  while (state.winner === null && state.turn <= maxTurns) {
    const orders = state.players.filter(p => p.alive).map(p => decideOrders(state, p.id));
    resolveTurn(state, orders);
    for (const u of Object.values(state.units)) if (!seen.has(u.id)) { seen.add(u.id); unitsBuilt[u.type] = (unitsBuilt[u.type] ?? 0) + 1; }
    onTurn?.(state);
  }
  return {
    seed, shape: state.grid.shape, players, turns: state.turn - 1, winner: state.winner,
    knowledge: state.players.map(p => p.known.length), cities: Object.keys(state.cities).length, unitsBuilt,
    timedOut: state.winner === null,
  };
}
