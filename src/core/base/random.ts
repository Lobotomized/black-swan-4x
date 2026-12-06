// The core game: random. Split from engine.ts; engine.ts re-exports everything.
import { Rng } from '../rng';
import type { GameState } from '../types';

// ---------------------------------------------------------------- rng plumbing

export function withRng<T>(state: GameState, fn: (rng: Rng) => T): T {
  const rng = new Rng(0);
  rng.state = state.rng;
  const out = fn(rng);
  state.rng = rng.state;
  return out;
}
