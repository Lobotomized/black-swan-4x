// A mechanic: civUpkeep. Split from engine.ts; engine.ts re-exports everything.
import { mechanicOn } from '../base/helpers';
import type { GameState } from '../types';

/** Civ 5 upkeep (with Gold): a few units free, each one past them a little dearer, all of it rising over the turns. */
export const civUpkeepOn = (state: GameState) => mechanicOn(state, 'civUpkeep');
