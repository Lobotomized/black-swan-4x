// A mechanic: workers. Split from engine.ts; engine.ts re-exports everything.
import { mechanicOn } from '../base/helpers';
import { updateWorkers } from '../mech/civWorkerActions';
import { worksOn } from '../mech/works';
import { defineMechanic } from '../rules';
import type { GameState } from '../types';

// ---------------------------------------------------------------- Workers (optional)
// With Works on, works are no longer built by cities: a Worker (anyone can train one) stands on a tile of its realm's
// land and raises a work there, putting in 4 production a turn; it stays, and can raise the next.
export const workersOn = (state: GameState) => mechanicOn(state, 'workers') && worksOn(state) && Object.values(state.content.units).some(u => u.canWork);
export const WORKER_RATE = 4;
defineMechanic({ id: 'workers', on: workersOn, hooks: { afterYields: { order: 300, run: updateWorkers } } });
