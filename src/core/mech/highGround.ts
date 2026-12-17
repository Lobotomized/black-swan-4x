// A mechanic: highGround (Hill and Mountain defence). On by default in the Holy, Death and Nature mode.
// A unit defending on a hill sets aside the weakest face of the die it defends with (as a Wild Boar does in a forest);
// on a mountain it also gets +1 to that roll. Only the defender, only dice battles. With it off, the ground does
// nothing of this, as before.
import { mechanicOn } from '../base/helpers';
import { defineMechanic } from '../rules';
import type { GameState, Unit } from '../types';

export const highGroundOn = (state: GameState) => mechanicOn(state, 'highGround');
/** What each kind of high ground does for a defender: faces set aside, and the bonus to its roll */
export const HIGH_GROUND = {
  hills: { name: 'Hill', faces: 1, bonus: 0 },
  mountains: { name: 'Mountain', faces: 1, bonus: 1 },
} as const;
export type HighGround = keyof typeof HIGH_GROUND;
/** Where it stands now: the high ground it would defend on here (none aboard a ship, or with the option off). */
export function highGroundHere(state: GameState, u: Unit): { terrain: HighGround; name: string; faces: number; bonus: number } | undefined {
  if (!highGroundOn(state) || u.carriedBy !== undefined || u.domain === 'water') return undefined;
  const t = state.terrain[u.tile];
  if (t !== 'hills' && t !== 'mountains') return undefined;
  return { terrain: t, ...HIGH_GROUND[t] };
}
/** The rule in words, for the legend, the unit card and the battle report. */
export function highGroundText(t: HighGround): string {
  return t === 'mountains'
    ? 'A unit defending on a mountain sets aside the weakest face of its defence die and gets +1 to its roll.'
    : 'A unit defending on a hill sets aside the weakest face of its defence die.';
}
defineMechanic({
  id: 'highGround', on: highGroundOn,
  // nothing to its strength (the faces and the +1 are in the roll itself): only the battle report's note of why
  battle: { order: 350, mod: (state, u, ctx) => {
    const h = ctx.role === 'defense' ? highGroundHere(state, u) : undefined;
    return h ? { pct: 0, why: [`${h.name.toLowerCase()}: weakest face set aside${h.bonus ? `, +${h.bonus}` : ''}`] } : undefined;
  } },
});
