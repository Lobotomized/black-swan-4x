// A mechanic: realtime. Split from engine.ts; engine.ts re-exports everything.
import { mechanicOn } from '../base/helpers';
import type { GameState } from '../types';

export const realtimeOn = (state: GameState) => mechanicOn(state, 'realtime');
