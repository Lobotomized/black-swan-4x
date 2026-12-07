// A mechanic: civUnits. Split from engine.ts; engine.ts re-exports everything.
import { dieMean, mechanicOn, unitAt } from '../base/helpers';
import { civB } from '../mech/civBuildings';
import { maxHp, unitHp } from '../mech/health';
import { CIV_SCALE, type City, type GameState } from '../types';

/** Civ 5 roster (with Strength battles): the army is the fixed roster; cities and barbarians stand on its scale. */
export const civUnitsOn = (state: GameState) => mechanicOn(state, 'civUnits');
/** Civ 6 roster (with Strength battles): the army is Civ 6's roster, on the same scale */
export const civ6UnitsOn = (state: GameState) => mechanicOn(state, 'civ6Units');
/** Either fixed roster: cities and barbarians stand on its scale, and class bonuses count */
export const rosterOn = (state: GameState) => civUnitsOn(state) || civ6UnitsOn(state);
/** Civ 5 roster: a unit's class bonus against a foe (a unit type, or a city): 1 + its share. */
export function civVs(state: GameState, me: string, them: string | 'city'): number {
  if (!rosterOn(state)) return 1;
  const spec = state.content.units[me]?.civ;
  if (!spec) return 1;
  if (them === 'city') return Math.max(0.1, 1 + (spec.vsCity ?? 0));
  const cls = state.content.units[them]?.civ?.cls;
  return 1 + (cls === 'mounted' ? spec.vsMounted ?? 0 : 0) + (cls === 'armor' ? spec.vsArmor ?? 0 : 0);
}
/**
 * Civ 5 roster: a city's strength as Civilization V reckons it: 6, +0.25 a citizen, +2.5 in the capital, its defences
 * (walls and the like, on the roster's scale), a third of its garrison's strength (by its health), +50 × the square of
 * the share of the tree its realm knows, and +3 on hills.
 */
export function civCityBase(state: GameState, c: City, extra: number): number {
  const p = state.players[c.owner];
  const tree = Object.values(state.content.knowledge).filter(k => !k.tree);
  const share = p && tree.length ? tree.filter(k => p.known.includes(k.id)).length / tree.length : 0;
  const g = unitAt(state, c.tile);
  const garrison = g && g.owner === c.owner ? dieMean(g.defense) / 3 * unitHp(state, g) / maxHp(state, g) : 0;
  const walls = Math.max(0, dieMean(c.defense) - dieMean(state.content.cityDefense) + extra) * CIV_SCALE;
  return 6 + 0.25 * Math.max(1, c.size ?? 1) + (c.capital ? 2.5 : 0) + walls + civB(state, c, 'defense') + garrison + 50 * share * share + (state.terrain[c.tile] === 'hills' ? 3 : 0);
}
