// A mechanic: civGrowth. Split from engine.ts; engine.ts re-exports everything.
import { mechanicOn } from '../base/helpers';
import type { GameState } from '../types';

/** Steep growth: the Food each new citizen takes rises on a curve (15, 22, 30, 40, 51, ...), and what is left over when a city grows is kept. */
export const civGrowthOn = (state: GameState) => mechanicOn(state, 'civGrowth');
