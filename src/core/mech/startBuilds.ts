// A mechanic: startBuilds (Units you can build from the start). The units ticked on the start menu join the match
// (src/gen/startBuilds.ts), and any city can build them from turn 1 without a discovery, like the Settler.
import { mechanicOn } from '../base/helpers';
import type { GameState } from '../types';

export const startBuildsOn = (state: GameState) => mechanicOn(state, 'startBuilds');
/** Can every city build this unit from the start? */
export const isStartBuild = (state: GameState, unitId: string) => startBuildsOn(state) && !!state.settings.startBuilds?.includes(unitId);
