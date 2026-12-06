// The core game: yields. Split from engine.ts; engine.ts re-exports everything.
import { knownResources } from '../base/pondering';
import { citiesOf, cityTiles, territory } from '../base/world';
import { cityExtras, neighbourhoodOn, worksOn } from '../mech/works';
import type { GameState } from '../types';

/** Resources each city's territory yields per turn, for a player's known resources. */
export function resourceIncome(state: GameState, pid: number, terr = territory(state)): Record<string, number> {
  const p = state.players[pid];
  const known = new Set(knownResources(state, p));
  const out: Record<string, number> = {};
  for (const c of citiesOf(state, pid)) {
    for (const t of cityTiles(state, c, terr)) { const d = state.deposits[t]; if (d && known.has(d)) out[d] = (out[d] ?? 0) + DEPOSIT_YIELD; }
    for (const b of c.buildings) for (const [r, n] of Object.entries(state.content.buildings[b].produces)) if (known.has(r)) out[r] = (out[r] ?? 0) + n;
    if (worksOn(state) || neighbourhoodOn(state)) for (const x of cityExtras(state, c, cityTiles(state, c, terr))) if (known.has(x.gives)) out[x.gives] = (out[x.gives] ?? 0) + x.amount;
  }
  return out;
}
export const DEPOSIT_YIELD = 2;
