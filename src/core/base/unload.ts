// The Unload skill (the `unload` verb of the effect grammar): a ship with it sets a unit it carries down on a land tile
// next to it. The player picks the skill on the ship, then the tile; the order goes on the ship's own order
// (`UnitOrder.unload`), and becomes a one-step move of the unit aboard, so every rule of a move (moves left, closed
// borders, moves at once or at turn end) holds. `unloadBlocker` says why a tile can't take the unit.
import { cargoOf, gridOf, isWater, naturalAt, terrainOk, unitAt } from './helpers';
import { validPath } from './orders';
import { cityAt, moveAllowance, passives } from './world';
import { skillManaProblem, spendSkill } from '../mech/mana';
import type { GameState, Unit, UnitOrder } from '../types';

/** Does this kind of unit have the Unload skill? */
export const canUnload = (state: GameState, type: string) => passives(state, type, 'unload').length > 0;
const movesLeft = (state: GameState, u: Unit) => Math.max(0, moveAllowance(state, u) - (state.spentNow?.[u.id] ?? 0));
/** The unit aboard that steps off: the first one (by id) with moves left. */
export function unloadCargo(state: GameState, ship: Unit): Unit | undefined {
  return cargoOf(state, ship).filter(c => movesLeft(state, c) > 1e-9).sort((a, b) => a.id - b.id)[0];
}
const nameOf = (state: GameState, u: Unit) => state.content.units[u.type]?.name ?? 'unit';

/** Why the ship can't set a unit down on this tile (null: it can). */
export function unloadBlocker(state: GameState, ship: Unit, tile: number): string | null {
  const shipName = nameOf(state, ship);
  if (!canUnload(state, ship.type)) return `The ${shipName} has no Unload skill.`;
  const mana = skillManaProblem(state, ship, 'unload');
  if (mana) return mana;
  const aboard = cargoOf(state, ship);
  if (!aboard.length) return `Nothing is aboard the ${shipName}.`;
  const cargo = unloadCargo(state, ship);
  if (!cargo) return `The ${nameOf(state, aboard[0])} aboard has no moves left this turn.`;
  const who = nameOf(state, cargo);
  if (tile < 0 || tile >= state.terrain.length) return 'That is off the map.';
  if (tile === ship.tile) return `The ${who} is already here, aboard the ${shipName}. Pick a land tile next to it.`;
  if (isWater(state, tile)) return `That is water: the ${who} can only be set down on land.`;
  if (!gridOf(state).isAdjacent(ship.tile, tile)) return `Too far: the ${who} can only step off onto land next to the ${shipName}.`;
  if (naturalAt(state, tile)) return 'A natural wonder stands there: no unit may enter it.';
  if (!terrainOk(state, cargo.domain, tile)) return `The ${who} cannot stand on that tile.`;
  const city = cityAt(state, tile);
  if (city && city.owner !== ship.owner) return `${city.name} is a foe's city: a unit cannot attack straight off a ship.`;
  const there = unitAt(state, tile);
  if (there && there.owner !== ship.owner) return `A foe's ${nameOf(state, there)} stands there: a unit cannot attack straight off a ship.`;
  if (there) return `Your ${nameOf(state, there)} already stands there.`;
  if (!validPath(state, cargo, [tile]).length) return `The ${who} cannot step off there now (a closed border?).`;
  return null;
}

/** The land tiles next to the ship where it can set a unit down now. */
export function unloadTargets(state: GameState, ship: Unit): number[] {
  if (!canUnload(state, ship.type) || !unloadCargo(state, ship)) return [];
  return gridOf(state).neighbors(ship.tile).filter(t => unloadBlocker(state, ship, t) === null);
}

/**
 * A realm's unit orders with each ship's Unload turned into the one-step move of the unit aboard (an order the unit
 * already has is replaced). An Unload that can't be done is dropped. The ship's own order keeps everything else.
 */
export function withUnloads(state: GameState, pid: number, units: UnitOrder[]): UnitOrder[] {
  if (!units.some(uo => uo.unload !== undefined)) return units;
  const steps = new Map<number, number>();
  for (const uo of units) {
    const ship = state.units[uo.unit];
    if (uo.unload === undefined || !ship || ship.owner !== pid || unloadBlocker(state, ship, uo.unload) !== null) continue;
    steps.set(unloadCargo(state, ship)!.id, uo.unload);
    spendSkill(state, ship, 'unload');
  }
  const out = units.filter(uo => !steps.has(uo.unit)).map(uo => (uo.unload === undefined ? uo : { ...uo, unload: undefined }));
  for (const [unit, tile] of steps) out.push({ unit, path: [tile] });
  return out;
}
