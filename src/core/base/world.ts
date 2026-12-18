// The core game: world. Split from engine.ts; engine.ts re-exports everything.
import { cargoOf, gridOf, isWater, mechanicOn } from '../base/helpers';
import { embarks } from '../mech/civEmbark';
import { cityOnly } from '../mech/siege';
import type { Action, City, Die, Domain, GameState, PlayerState, Unit, UnitTypeDef } from '../types';

// ---------------------------------------------------------------- passive abilities

/** The always-on abilities of this kind (of a unit: with Unit levels, also the abilities its levels taught it). */
export function passives(state: GameState, who: string | { type: string; skills?: string[] }, kind: Action['kind']): Action[] {
  const typeId = typeof who === 'string' ? who : who.type;
  const def = state.content.units[typeId];
  if (!def) return [];
  const ids = typeof who !== 'string' && who.skills?.length && mechanicOn(state, 'unitLevels') ? [...def.effects, ...who.skills] : def.effects;
  return ids.map(id => state.content.effects[id]).filter(e => e && e.trigger === 'passive' && e.action.kind === kind).map(e => e.action);
}
export const typeOf = (u: Unit | UnitTypeDef | { type: string }) => ('type' in u ? u.type : u.id);
export function rollAuraStrength(state: GameState, type: string): number {
  return Math.max(0, ...passives(state, type, 'rollAura').map(a => a.kind === 'rollAura' ? a.amount : 0));
}
export function carryCapacity(state: GameState, u: Unit | UnitTypeDef | { type: string }): number {
  return passives(state, typeOf(u), 'carry').reduce((s, a) => s + (a.kind === 'carry' ? a.amount : 0), 0);
}
export function carrySpace(state: GameState, u: Unit): number {
  return carryCapacity(state, u) - cargoOf(state, u).length;
}
export function canStrikeWater(state: GameState, u: { type: string }): boolean {
  return passives(state, u, 'canAttackWater').length > 0 && !cityOnly(state, u);
}
export function waterMoveBonus(state: GameState, u: { type: string }): number {
  return passives(state, u, 'waterMovement').reduce((s, a) => s + (a.kind === 'waterMovement' ? a.amount : 0), 0);
}
/** Movement this turn, including temporary and water bonuses. */
export function moveAllowance(state: GameState, u: Unit): number {
  return u.movement + u.tempMove + (isWater(state, u.tile) && u.carriedBy === undefined ? waterMoveBonus(state, u) : 0);
}
/** Amphibious units fight at -1 per face away from their home element. */
export function elementPenalty(state: GameState, u: Unit): number {
  if (u.domain !== 'amphibious' || state.content.units[u.type].flying) return 0;
  const home = state.content.units[u.type].home ?? 'land';
  return (isWater(state, u.tile) ? 'water' : 'land') === home ? 0 : 1;
}
export function isNaval(u: { domain: Domain }) { return u.domain === 'water'; }
export function cityAt(state: GameState, tile: number): City | undefined {
  for (const id in state.cities) if (state.cities[id].tile === tile) return state.cities[id];
  return undefined;
}
export const unitsOf = (state: GameState, p: number) => Object.values(state.units).filter(u => u.owner === p);
export const citiesOf = (state: GameState, p: number) => Object.values(state.cities).filter(c => c.owner === p);
/** Which city owns each tile (closest city within its radius; older city wins ties). */
export function territory(state: GameState): Int32Array {
  const grid = gridOf(state);
  const owner = new Int32Array(grid.size).fill(-1);
  const dist = new Int32Array(grid.size).fill(1 << 20);
  const cities = Object.values(state.cities).sort((a, b) => a.founded - b.founded || a.id - b.id);
  for (const c of cities) {
    for (const t of grid.within(c.tile, c.radius)) {
      const d = grid.distance(c.tile, t);
      if (d < dist[t]) { dist[t] = d; owner[t] = c.id; }
    }
  }
  // Gold: a bought tile belongs to the city that bought it
  for (const c of cities) for (const t of c.bought ?? []) if (dist[t] > 0) { dist[t] = 0; owner[t] = c.id; }
  return owner;
}
export function cityTiles(state: GameState, city: City, terr = territory(state)): number[] {
  const grid = gridOf(state);
  const own = grid.within(city.tile, city.radius).filter(t => terr[t] === city.id);
  for (const t of city.bought ?? []) if (terr[t] === city.id && !own.includes(t)) own.push(t);
  return own;
}
export function playerUnitStats(state: GameState, p: PlayerState, typeId: string): { attack: Die; defense: Die; movement: number; domain: Domain } {
  const mod = p.unitMods[typeId];
  const def = state.content.units[typeId];
  const out = mod ? { ...mod, domain: mod.domain ?? def.domain } : { attack: def.attack, defense: def.defense, movement: def.movement, domain: def.domain };
  // Embarking: once the realm knows Optics, its land units may go out on the water
  return out.domain === 'land' && embarks(state, p) ? { ...out, domain: 'amphibious' } : out;
}
export function isCoastal(state: GameState, city: City, terr = territory(state)): boolean {
  return cityTiles(state, city, terr).some(t => isWater(state, t));
}
