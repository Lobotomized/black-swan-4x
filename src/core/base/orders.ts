// The core game: orders. Split from engine.ts; engine.ts re-exports everything.
import { buildingSlotsOf, slotsUsed } from '../base/cities';
import { cityCap } from '../base/costs';
import { gridOf, isWater, naturalAt, terrainOk, unitAt } from '../base/helpers';
import { canBuildBuilding, canBuildUnit } from '../base/pondering';
import { canStrikeWater, carryCapacity, citiesOf, cityAt, isCoastal, moveAllowance, territory } from '../base/world';
import { civEmbarkOn, embarked } from '../mech/civEmbark';
import { civFoodOn } from '../mech/civFood';
import { civPactsOn, closedTo } from '../mech/civPacts';
import { districtProblem, districtSiteProblem, districtsOn, hasDistrict } from '../mech/districts';
import { wonderBuildProblem } from '../mech/tileWonders';
import { stepCost } from '../mech/civRoads';
import { VERY_UNHAPPY, happinessOf, happinessOn } from '../mech/happiness';
import { routeProblem } from '../mech/tradeRoutes';
import { wonderCity } from '../mech/wonders';
import { workersOn } from '../mech/workers';
import { canBuildWork, workSiteProblem, worksOn } from '../mech/works';
import type { City, GameState, PlayerState, Unit } from '../types';

/** A build in words ("a Spearman", "the Granary"). */
export function buildLabel(state: GameState, build: string): string {
  const [kind, id] = build.split(':');
  return kind === 'unit' ? `a ${state.content.units[id]?.name ?? 'unit'}` : kind === 'district' ? `the ${state.content.districts?.[id]?.name ?? 'district'}` : kind === 'work' ? `a ${state.content.works?.[id]?.name ?? 'work'}` : kind === 'route' ? `a caravan to ${state.cities[+id]?.name ?? 'a city'}` : `the ${state.content.buildings[id]?.name ?? 'building'}`;
}
// ---------------------------------------------------------------- orders validation

/**
 * Trim a requested path to what the unit may try. Besides normal steps, the last step may be:
 * a land unit boarding a friendly carrier on water, a strike across the shore (water units onto land,
 * land units with the ability onto water). Whether that happens is decided when the step resolves.
 */
export function validPath(state: GameState, u: Unit, path: number[]): number[] {
  const grid = gridOf(state);
  const out: number[] = [];
  // Moves at once: what the unit already spent this turn
  let cur = u.tile, spent = state.spentNow?.[u.id] ?? 0;
  const max = moveAllowance(state, u);
  const terr = civPactsOn(state) ? territory(state) : undefined;
  for (const t of path) {
    // Civ 5 agreements: no stepping into another realm's land in peace without open borders
    if (terr && closedTo(state, u, cur, t, terr)) break;
    // Roads: a step along a road costs less than a whole move
    if (spent >= max - 1e-9) break;
    if (!grid.isAdjacent(cur, t)) break;
    spent += stepCost(state, u, cur, t);
    // Embarking: no attack from the water or across the shore, and stepping between land and water ends the move
    if (civEmbarkOn(state) && state.content.units[u.type]?.domain === 'land' && u.domain === 'amphibious' && isWater(state, cur) !== isWater(state, t)) {
      const foe = unitAt(state, t), city = cityAt(state, t);
      if ((foe && foe.owner !== u.owner) || (city && city.owner !== u.owner)) break;
      if (terrainOk(state, u.domain, t)) out.push(t);
      break;
    }
    if (embarked(state, u) && (unitAt(state, t)?.owner ?? u.owner) !== u.owner) break;
    if (terrainOk(state, u.domain, t)) { out.push(t); cur = t; continue; }
    const water = isWater(state, t);
    if (u.domain === 'land' && water) {
      const car = unitAt(state, t);
      if ((car && car.owner === u.owner && carryCapacity(state, car) > 0) || canStrikeWater(state, u)) out.push(t);
    } else if (u.domain === 'water' && !water) out.push(t);
    break;
  }
  return out;
}
export function canFoundAt(state: GameState, tile: number): boolean {
  return foundSiteProblem(state, tile) === null;
}
/** Why a city can't be founded on this tile (null = it can). Names the nearest city only if the player has seen its tile. */
export function foundSiteProblem(state: GameState, tile: number, pid?: number, onWater = false): string | null {
  // the Turn to island skill raises its city on the water instead
  if (onWater ? state.terrain[tile] !== 'water' : state.terrain[tile] === 'water') return onWater ? 'It can only turn to an island on the water.' : 'Cities can only be founded on land.';
  if (naturalAt(state, tile)) return 'A natural wonder stands on this tile.';
  const grid = gridOf(state);
  let near: City | undefined, nd = Infinity;
  for (const c of Object.values(state.cities)) { const d = grid.distance(c.tile, tile); if (d < 3 && d < nd) { near = c; nd = d; } }
  if (!near) return null;
  const seen = pid === undefined || !!state.players[pid]?.explored[near.tile];
  return `Too close to ${seen ? near.name : 'another city'} (${nd} ${nd === 1 ? 'tile' : 'tiles'} away): a new city must be at least 3 tiles from any other.`;
}
/** Why a build can't be queued here (null = it can). */
export function buildBlocker(state: GameState, p: PlayerState, c: City, build: string): string | null {
  const [kind, id] = build.split(':');
  if (kind === 'unit') {
    const def = state.content.units[id];
    if (!def || !canBuildUnit(state, p, id)) return 'unknown';
    if (def.domain === 'water' && !isCoastal(state, c)) return 'needs a coastal city';
    if (id === state.content.settler && p.minor) return 'a city-state never expands';
    if (id === state.content.settler && happinessOn(state) && happinessOf(state, p.id).total <= VERY_UNHAPPY) return 'your realm is too unhappy to send out settlers';
    if (id === state.content.settler && civFoodOn(state) && (c.size ?? 1) < 2) return 'the city needs 2 citizens to send out a settler';
    const cap = id === state.content.settler ? cityCap(state) : undefined;
    if (cap !== undefined && citiesOf(state, p.id).length >= cap) return `your realm has reached its cap of ${cap} ${cap === 1 ? 'city' : 'cities'}`;
    return null;
  }
  if (kind === 'building') {
    const b = state.content.buildings[id];
    if (!b || !canBuildBuilding(state, p, id)) return 'unknown';
    if (c.buildings.includes(id)) return 'already built here';
    if (b.wonder) {
      const holder = wonderCity(state, id);
      if (holder) return `already raised in ${holder.name}`;
    } else if (slotsUsed(state, c) >= buildingSlotsOf(state, c)) return 'no free building slot';
    if (b.coastal && !isCoastal(state, c)) return 'needs a coastal city';
    // Wonders on tiles: a Civ 6 wonder needs a tile that fits it
    const site = wonderBuildProblem(state, c, id, build);
    if (site) return site;
    // Districts: a building that belongs to a district needs it
    if (b.district && districtsOn(state) && state.content.districts?.[b.district] && !hasDistrict(state, c, b.district)) return `needs the ${state.content.districts[b.district].name}`;
    return null;
  }
  if (kind === 'district') {
    const why = districtProblem(state, p, c, id);
    if (why) return why;
    return districtSiteProblem(state, c, id, Number(build.split(':')[2]));
  }
  if (kind === 'route') return routeProblem(state, p, c, +id);
  if (kind === 'work') {
    if (workersOn(state)) return 'raised by Workers';
    const w = state.content.works?.[id];
    if (!w || !worksOn(state) || !canBuildWork(state, p, id)) return 'unknown';
    return workSiteProblem(state, c, w, Number(build.split(':')[2]));
  }
  return 'unknown';
}
export function isBuildable(state: GameState, p: PlayerState, c: City, build: string): boolean {
  return buildBlocker(state, p, c, build) === null;
}
