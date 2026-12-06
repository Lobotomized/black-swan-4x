// The core game: knowledge. Split from engine.ts; engine.ts re-exports everything.
import { onePowerOn } from '../base/effects';
import { gridOf } from '../base/helpers';
import type { GameState, PlayerState, Unit } from '../types';

// ---------------------------------------------------------------- knowledge helpers

export function revealFaces(p: PlayerState, u: Unit) {
  const s = (p.seenFaces[u.type] ??= { attack: [], defense: [] });
  s.attack = u.attack.map((_, i) => i);
  s.defense = u.defense.map((_, i) => i);
  if (!p.seenUnitTypes.includes(u.type)) p.seenUnitTypes.push(u.type);
}
export function revealAround(state: GameState, p: PlayerState, tile: number, r: number) {
  for (const t of gridOf(state).within(tile, r)) p.explored[t] = true;
}
export function seeFace(state: GameState, p: PlayerState, u: Unit, die: 'attack' | 'defense', index: number) {
  const s = (p.seenFaces[u.type] ??= { attack: [], defense: [] });
  // One Power die: a face seen is seen on both (they are the same die)
  for (const d of onePowerOn(state) ? ['attack', 'defense'] as const : [die]) if (!s[d].includes(index)) s[d].push(index);
}
