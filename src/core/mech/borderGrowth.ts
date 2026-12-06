// A mechanic: borderGrowth. Split from engine.ts; engine.ts re-exports everything.
import { gridOf, mechanicOn } from '../base/helpers';
import { revealAround } from '../base/knowledge';
import { cityAt, cityTiles, territory } from '../base/world';
import { tileYield } from '../mech/population';
import { defineMechanic } from '../rules';
import type { City, GameState } from '../types';

// ---------------------------------------------------------------- Growing borders (optional)
// Each city gathers culture of its own (1, +1 for every building that makes culture, +2 for every wonder) and, when it
// has enough (20, then more for every tile it has claimed), takes the best free tile next to its land, out to 3 tiles.
export const borderGrowthOn = (state: GameState) => mechanicOn(state, 'borderGrowth');
export const BORDER_REACH = 3;
export const borderNeed = (claimed: number) => Math.floor(20 + Math.pow(10 * claimed, 1.1));
export function borderCulture(state: GameState, c: City): number {
  let n = 1;
  // each culture building adds what it makes (a Monument 2, an Opera House 3, ...), as Civ 5's borders grow with the city's culture
  for (const b of c.buildings) { const d = state.content.buildings[b]; if (!d) continue; if (d.wonder && !d.natural) n += 2; for (const e of d.effects) { const a = state.content.effects[e]?.action; if (a?.kind === 'culture' && state.content.effects[e].trigger === 'passive') n += Math.max(1, a.amount); } }
  return n;
}
/** The tile a city would claim next (best Food and production, then nearest), or undefined. */
export function nextBorderTile(state: GameState, c: City, terr = territory(state)): number | undefined {
  const g = gridOf(state), own = new Set(cityTiles(state, c, terr));
  let best: number | undefined, bs = -Infinity;
  for (const t of g.within(c.tile, BORDER_REACH)) {
    if (own.has(t) || terr[t] >= 0 || cityAt(state, t) || !g.neighbors(t).some(n => own.has(n))) continue;
    const y = tileYield(state, t), sc = y.food * 2 + y.prod * 2 + (state.deposits[t] ? 3 : 0) - g.distance(c.tile, t) * 0.5;
    if (sc > bs || (sc === bs && t < (best ?? Infinity))) { bs = sc; best = t; }
  }
  return best;
}
export function growBorders(state: GameState) {
  for (const c of Object.values(state.cities).sort((a, b) => a.id - b.id)) {
    const b = (c.border ??= { points: 0, claimed: 0 });
    b.points += borderCulture(state, c);
    if (b.points < borderNeed(b.claimed)) continue;
    const t = nextBorderTile(state, c);
    // nothing left to claim: the culture waits (no more than one tile's worth)
    if (t === undefined) { b.points = Math.min(b.points, borderNeed(b.claimed)); continue; }
    b.points -= borderNeed(b.claimed); b.claimed++;
    (c.bought ??= []).push(t);
    revealAround(state, state.players[c.owner], t, 1);
  }
}
defineMechanic({ id: 'borderGrowth', on: borderGrowthOn, hooks: { afterYields: { order: 700, run: growBorders } } });
