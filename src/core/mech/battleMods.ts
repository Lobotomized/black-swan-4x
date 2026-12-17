// A mechanic: battleMods. Split from engine.ts; engine.ts re-exports everything.
import { gridOf, mechanicOn, unitAt } from '../base/helpers';
import { cityAt } from '../base/world';
import { isSupport } from '../mech/support';
import { highGroundHere } from '../mech/highGround';
import { defineMechanic } from '../rules';
import type { GameState, Unit } from '../types';

// ---------------------------------------------------------------- battle modifiers (optional, as in Civ 5)
// Shares of strength: +25% defending on rough ground, +10% attacking for each other friendly unit beside the target,
// +25% (+50% after two rounds) for a unit dug in. With Strength battles they multiply a side's strength; with dice
// they multiply its roll. Each is its own option; with all of them off, battles are as before.
export const terrainDefenseOn = (state: GameState) => mechanicOn(state, 'terrainDefense');
export const flankingOn = (state: GameState) => mechanicOn(state, 'flanking');
export const fortifyingOn = (state: GameState) => mechanicOn(state, 'fortifying');
/** Terrain defence: how much stronger a unit defending on rough ground is */
export const ROUGH_GROUND_PCT = 0.25;
/** Terrain defence: hills, forest and jungle (not a city: its walls are its own) */
export function roughGround(state: GameState, t: number): boolean {
  const k = state.land?.[t];
  if (k) return k === 'hills' || k === 'forest' || k === 'jungle';
  return state.terrain[t] === 'hills' || state.terrain[t] === 'forest';
}
/** Fortifying: whether a unit can dig in (land units; mounted units of the Civ 5 roster cannot, as in Civ 5) */
export function canFortify(state: GameState, u: Unit): boolean {
  const d = state.content.units[u.type];
  return fortifyingOn(state) && !!d && u.domain !== 'water' && !d.monster && !d.canFound && !d.canWork && !d.religious && d.civ?.cls !== 'mounted';
}
/** Fortifying: a unit that moved or attacked does not dig in this round */
export function acted(state: GameState, u: Unit) { if (fortifyingOn(state)) u.acted = true; }
defineMechanic({
  id: 'fortifying', on: fortifyingOn,
  hooks: {
    // a land unit that held still all round, and attacked no one, digs in further (at most two rounds)
    newTurn: { order: 500, run: state => {
      for (const u of Object.values(state.units)) {
        const f = canFortify(state, u) && u.tile === u.startTile && !u.acted ? Math.min(2, (u.fortified ?? 0) + 1) : 0;
        if (f) u.fortified = f; else delete u.fortified;
        delete u.acted;
      }
    } },
  },
  battle: { order: 400, mod: (state, u, ctx) => { const f = ctx.role === 'defense' ? Math.min(2, u.fortified ?? 0) : 0; return f ? { pct: 0.25 * f, why: [`fortified +${25 * f}%`] } : undefined; } },
});
// +25% defending on rough ground (not in a city: its walls are its own); with Hill and Mountain defence a hill gives that instead, never both
defineMechanic({ id: 'terrainDefense', on: terrainDefenseOn, battle: { order: 300, mod: (state, u, ctx) => (ctx.role === 'defense' && u.domain !== 'water' && u.carriedBy === undefined && !cityAt(state, u.tile) && roughGround(state, u.tile) && !highGroundHere(state, u) ? { pct: ROUGH_GROUND_PCT, why: [`rough ground +${ROUGH_GROUND_PCT * 100}%`] } : undefined) } });
// +10% attacking face to face for each other friendly fighter beside the target
defineMechanic({
  id: 'flanking', on: flankingOn,
  battle: { order: 500, mod: (state, u, ctx) => {
    if (ctx.role !== 'attack' || !ctx.melee || ctx.at === undefined) return undefined;
    const n = gridOf(state).neighbors(ctx.at).filter(t => { const o = unitAt(state, t); return !!o && o.owner === u.owner && o.id !== u.id && !isSupport(state, o) && !state.content.units[o.type]?.canFound && !state.content.units[o.type]?.canWork && !state.content.units[o.type]?.religious; }).length;
    return n ? { pct: 0.1 * n, why: [`flanking +${10 * n}%`] } : undefined;
  } },
});
