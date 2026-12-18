// The core game: sight. Split from engine.ts; engine.ts re-exports everything.
import { alliesOf } from '../mech/civ6diplo';
import { FOOD_PASSIVE } from '../base/effects';
import { gridOf, mechanicOn, unitAt } from '../base/helpers';
import { citiesOf, cityAt, passives, unitsOf } from '../base/world';
import { worksWith } from '../mech/works';
import { levelBonus } from '../mech/levels';
import type { City, GameState, Unit } from '../types';

/** Is fog of war in play? Off: everyone sees the whole map. */
export const fogOn = (state: GameState) => state.settings.mechanics?.fog !== false;
/** Fog of war: how much further than usual this unit sees (its own trait + realm-wide sight). */
export function unitSight(state: GameState, u: Unit): number {
  if (!fogOn(state)) return 0;
  let s = 0;
  for (const a of passives(state, u, 'sight')) if (a.kind === 'sight') s += a.amount;
  s += levelBonus(state, u, 'vision');
  for (const e of FOOD_PASSIVE(state, state.players[u.owner].globalEffects, 'sight')) if (e.action.kind === 'sight') s += e.action.amount;
  return s;
}
/** Fog of war: how much further than usual this city sees (its buildings + realm-wide sight). */
export function citySight(state: GameState, c: City): number {
  if (!fogOn(state)) return 0;
  let s = 0;
  for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b].effects, 'sight')) if (e.action.kind === 'sight') s += e.action.amount;
  for (const e of FOOD_PASSIVE(state, state.players[c.owner].globalEffects, 'sight')) if (e.action.kind === 'sight') s += e.action.amount;
  return s;
}
/** Is Unit vision in play? On: a unit type's own `vision` sets how far it sees. Needs fog of war. */
export const unitVisionOn = (state: GameState) => mechanicOn(state, 'unitVision');
/** How many tiles around it a kind of unit sees before bonuses: its own vision (Unit vision on) or the standard radius. */
export const unitTypeVision = (state: GameState, typeId: string): number => Math.max(0, (unitVisionOn(state) ? state.content.units[typeId]?.vision : undefined) ?? state.settings.vision);
/** Fog of war: how many tiles around it this unit sees (its type's own vision or the standard radius, plus its sight bonuses; 0 while blinded). */
export function sightRadius(state: GameState, u: Unit): number {
  if (isBlind(state, u)) return 0;
  return unitTypeVision(state, u.type) + unitSight(state, u);
}
export const isBlind = (state: GameState, u: Unit) => fogOn(state) && (u.blindUntil ?? 0) > state.turn;
export const isVeiled = (state: GameState, u: Unit) => fogOn(state) && passives(state, u, 'veil').length > 0;
export function visibleTiles(state: GameState, playerId: number): Set<number> {
  const vis = ownVisibleTiles(state, playerId);
  // Alliances: allies see what each other sees
  for (const a of alliesOf(state, playerId)) for (const t of ownVisibleTiles(state, a)) vis.add(t);
  return vis;
}
function ownVisibleTiles(state: GameState, playerId: number): Set<number> {
  const grid = gridOf(state);
  if (!fogOn(state)) return new Set(Array.from({ length: grid.size }, (_, i) => i));
  const vis = new Set<number>();
  for (const u of unitsOf(state, playerId)) for (const t of grid.within(u.tile, sightRadius(state, u))) vis.add(t);
  for (const c of citiesOf(state, playerId)) for (const t of grid.within(c.tile, c.radius + state.settings.cityVision + citySight(state, c))) vis.add(t);
  for (const w of state.watches ?? []) if (w.owner === playerId) for (const t of grid.within(w.tile, w.radius)) vis.add(t);
  // watchtowers and the like (works with sight)
  for (const x of worksWith(state, 'sight')) if (x.owner === playerId && x.w.action.kind === 'sight') for (const t of grid.within(x.tile, 1 + x.w.action.amount)) vis.add(t);
  // fog laid by others hides tiles, except where you stand
  for (const f of state.fog ?? []) {
    if (f.owner === playerId) continue;
    for (const t of grid.within(f.tile, f.radius)) {
      const mine = unitAt(state, t)?.owner === playerId || cityAt(state, t)?.owner === playerId;
      if (!mine) vis.delete(t);
    }
  }
  return vis;
}
/** Can this player see this unit? Its tile must be in sight; a veiled unit shows only to someone right next to it. */
export function unitSeenBy(state: GameState, u: Unit, pid: number, vis = visibleTiles(state, pid)): boolean {
  if (u.owner === pid) return true;
  if (!vis.has(u.tile)) return false;
  if (!isVeiled(state, u)) return true;
  const grid = gridOf(state);
  return [u.tile, ...grid.neighbors(u.tile)].some(t => (unitAt(state, t)?.owner === pid) || cityAt(state, t)?.owner === pid);
}
/** No foe can see this tile (fog of war). */
export function unseenByFoes(state: GameState, tile: number, owner: number, self?: Unit): boolean {
  return state.players.every(p => p.id === owner || !p.alive || (self ? !unitSeenBy(state, self, p.id) : !visibleTiles(state, p.id).has(tile)));
}
