// A mechanic: the Wonder victory. The Great Library (a costly wonder added to the content, see src/gen/startertree.ts)
// wins the match for the realm that finishes it; every realm hears when a city starts it.
import { event } from '../base/helpers';
import { citiesOf } from '../base/world';
import { defineMechanic } from '../rules';
import type { BuildingDef, City, GameState } from '../types';

export const winWonderOn = (state: GameState) => !!state.settings.mechanics?.winWonder;
/** Does finishing this building win the match? (one of its abilities has the winMatch verb) */
export const winsMatch = (state: GameState, b: BuildingDef): boolean => b.effects.some(id => state.content.effects[id]?.action.kind === 'winMatch');
/** The wonder that wins the match, if it is in the content. */
export const victoryWonder = (state: GameState): BuildingDef | undefined => Object.values(state.content.buildings).find(b => winsMatch(state, b));
/** The city of this realm that holds the winning wonder. */
export const victoryWonderCity = (state: GameState, pid: number): City | undefined => {
  const w = victoryWonder(state);
  return w ? citiesOf(state, pid).find(c => c.buildings.includes(w.id)) : undefined;
};
/** The cities at work on the winning wonder now, with how far along they are. */
export function wonderBuilders(state: GameState): { city: City; progress: number; cost: number }[] {
  const w = victoryWonder(state);
  if (!w) return [];
  return Object.values(state.cities).filter(c => c.build === `building:${w.id}`).sort((a, b) => a.id - b.id).map(city => ({ city, progress: city.progress, cost: w.cost }));
}
/** Every realm is told when a city starts the winning wonder (once for each start). */
export function announceWonderStarts(state: GameState) {
  const w = victoryWonder(state);
  if (!w) return;
  const now = wonderBuilders(state).map(b => b.city.id);
  const told = (state.wonderRace ?? []).filter(id => now.includes(id));
  for (const id of now) {
    if (told.includes(id)) continue;
    const c = state.cities[id];
    event(state, 'wonder-race', `${state.players[c.owner].name} has begun the ${w.name} in ${c.name}. If it is finished, they win.`, [], c.tile, { city: c.id, by: c.owner });
    told.push(id);
  }
  if (told.length || state.wonderRace) state.wonderRace = told;
}

defineMechanic({ id: 'winWonder', on: winWonderOn, hooks: { beforeYields: { order: 50, run: announceWonderStarts } } });
