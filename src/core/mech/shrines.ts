// A mechanic: the Holy, Death and Nature Shrines. Each is a map resource (src/core/mech/mapResources.ts places and draws
// it) that gives the realm whose land holds it mana of its school every turn. With a school's shrine in play its spells
// are paid in that mana; without it they are paid with the power its tree has gathered, as before the shrines.
import { defineMechanic } from '../rules';
import type { GameState, PlayerState } from '../types';
import { rulerMana, schoolDynastyOn } from './schoolDynasty';
import { MAP_RESOURCES, mapResourceHeld, mapResourceOn } from './mapResources';

/** The shrine of a school's tree. */
const shrineOf = (tree: string | undefined) => MAP_RESOURCES.find(r => 'mana' in r.gives && r.gives.mana === tree);
/** This school's spells are paid in mana: its shrine is in play, or (Dynasties) rulers bring mana. */
export function manaPaid(state: GameState, tree: string | undefined): boolean {
  const r = shrineOf(tree);
  return !!r && (mapResourceOn(state, r.id) || schoolDynastyOn(state));
}
/** The mana of a school a realm holds. */
export const schoolMana = (p: PlayerState, tree: string): number => p.schoolMana?.[tree] ?? 0;
/** The mana of a school a realm gets each turn, from the shrines in its cities' land. */
export function shrineIncome(state: GameState, p: PlayerState, tree: string): number {
  const r = shrineOf(tree);
  return r && 'mana' in r.gives ? mapResourceHeld(state, p, r.id) * r.gives.amount : 0;
}
/** All the mana of a school a realm gets each turn: from its shrines and (Dynasties) its ruler. */
export const manaIncome = (state: GameState, p: PlayerState, tree: string): number => shrineIncome(state, p, tree) + rulerMana(state, p, tree);

MAP_RESOURCES.filter(r => 'mana' in r.gives).forEach((r, i) => {
  const tree = 'mana' in r.gives ? r.gives.mana : '';
  defineMechanic({
    id: r.id, on: state => mapResourceOn(state, r.id),
    hooks: { realmYields: { order: 160 + i, run: (state, p) => {
      const n = shrineIncome(state, p, tree);
      if (n) (p.schoolMana ??= {})[tree] = schoolMana(p, tree) + n;
    } } },
  });
});
