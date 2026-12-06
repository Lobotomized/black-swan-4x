// A mechanic: naturalWonders. Split from engine.ts; engine.ts re-exports everything.
import { event, gridOf, mechanicOn } from '../base/helpers';
import { applyEffect } from '../base/verbs';
import { cityTiles, territory } from '../base/world';
import { defineMechanic } from '../rules';
import type { City, GameState } from '../types';

// ---------------------------------------------------------------- Natural wonders
// Rare landmark tiles no unit may enter. The first realm to bring a unit within 2 tiles of one, or to hold land
// next to it, finds it and gains its find (once). Every city whose land holds or borders one has its gift: a
// hidden building with the wonder's effects, kept in step with the city's land each turn.
export const naturalWondersOn = (state: GameState) => mechanicOn(state, 'naturalWonders') && !!state.content.naturalWonders;
/** The natural wonders a city's land holds or borders. */
export function naturalNear(state: GameState, c: City, terr = territory(state)): string[] {
  const grid = gridOf(state), own = new Set(cityTiles(state, c, terr));
  return (state.naturalWonders ?? []).filter(w => own.has(w.tile) || grid.neighbors(w.tile).some(n => own.has(n))).map(w => w.id);
}
export function updateNatural(state: GameState, terr: Int32Array) {
  const nc = state.content.naturalWonders!, grid = gridOf(state);
  for (const c of Object.values(state.cities).sort((a, b) => a.id - b.id)) {
    const want = naturalNear(state, c, terr).map(id => nc[id].building);
    const had = c.buildings.filter(b => state.content.buildings[b]?.natural);
    for (const b of had) if (!want.includes(b)) c.buildings.splice(c.buildings.indexOf(b), 1);
    for (const b of want) if (!had.includes(b)) { c.buildings.push(b); event(state, 'natural', `${c.name} lies by ${state.content.buildings[b].name}: ${state.content.buildings[b].effects.map(e => state.content.effects[e]?.text).filter(Boolean).join(' ')}`, [c.owner], c.tile, { city: c.id }); }
  }
  for (const w of state.naturalWonders ?? []) {
    if (w.foundBy !== undefined) continue;
    const finder = state.players.filter(p => p.alive && !p.wild).find(p =>
      Object.values(state.units).some(u => u.owner === p.id && grid.distance(u.tile, w.tile) <= 2) || grid.neighbors(w.tile).some(n => terr[n] >= 0 && state.cities[terr[n]]?.owner === p.id));
    if (!finder) continue;
    w.foundBy = finder.id;
    const def = nc[w.id], eff = state.content.effects[def.find];
    event(state, 'natural', `${finder.name} found ${def.name}, a natural wonder: ${def.findText}.`, [], w.tile, { natural: w.id, player: finder.id });
    if (eff) applyEffect(state, eff, { player: finder.id, tile: w.tile, depth: 0 });
  }
}
defineMechanic({ id: 'naturalWonders', on: naturalWondersOn, hooks: { beforeYields: { order: 200, run: updateNatural } } });
