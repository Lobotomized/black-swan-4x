// A mechanic: health. Split from engine.ts; engine.ts re-exports everything.
import { gridOf, mechanicOn, unitAt } from '../base/helpers';
import { atWar } from '../base/movement';
import { cityAt, passives, territory } from '../base/world';
import { CIV_CITY_HP, CIV_HP_SCALE, civCombatOn } from '../mech/civCombat';
import { defineMechanic } from '../rules';
import { levelBonus } from '../mech/levels';
import { CITY_HP, type City, type GameState, UNIT_HP, type Unit } from '../types';

// ---------------------------------------------------------------- health battles (optional, turn by turn only)

export const healthOn = (state: GameState) => mechanicOn(state, 'health');
export function maxHp(state: GameState, u: Unit | { type: string }): number {
  let hp = UNIT_HP;
  for (const a of passives(state, 'id' in u ? u : u.type, 'toughness')) if (a.kind === 'toughness') hp += a.amount;
  hp += levelBonus(state, u, 'health');
  return civCombatOn(state) ? Math.round(hp * CIV_HP_SCALE) : hp;
}
/** Other damage (spells, raids) on the strength-battle scale. */
export const scaleDmg = (state: GameState, n: number) => civCombatOn(state) ? Math.round(n * CIV_HP_SCALE) : n;
export const unitHp = (state: GameState, u: Unit) => Math.min(u.hp ?? maxHp(state, u), maxHp(state, u));
export const cityMaxHp = (state: GameState, _c: City) => civCombatOn(state) ? CIV_CITY_HP : CITY_HP;
export const cityHp = (state: GameState, c: City) => Math.min(c.hp ?? cityMaxHp(state, c), cityMaxHp(state, c));
export function pierceOf(state: GameState, u: Unit): number {
  return passives(state, u, 'pierce').reduce((s, a) => s + (a.kind === 'pierce' ? a.amount : 0), 0);
}
export function healUnit(state: GameState, u: Unit, n: number) { const m = maxHp(state, u); u.hp = Math.min(m, unitHp(state, u) + n); if (u.hp >= m) delete u.hp; }
export function healCity(state: GameState, c: City, n: number) { const m = cityMaxHp(state, c); c.hp = Math.min(m, cityHp(state, c) + n); if (c.hp >= m) delete c.hp; }
/** End of a round: with no foe next to them, units mend 1 in their own land (2 in their own city) and cities mend 1. */
export function healAll(state: GameState) {
  const terr = territory(state);
  const grid = gridOf(state);
  const besieged = (tile: number, owner: number) => grid.neighbors(tile).some(n => { const u = unitAt(state, n); return !!u && u.owner !== owner && atWar(state, u.owner, owner); });
  for (const u of Object.values(state.units)) {
    for (const a of passives(state, u, 'regenerate')) if (a.kind === 'regenerate') healUnit(state, u, scaleDmg(state, a.amount));
    if (besieged(u.tile, u.owner)) continue; // no rest with a foe next to you
    const c = cityAt(state, u.tile), land = terr[u.tile] >= 0 ? state.cities[terr[u.tile]] : undefined;
    if (civCombatOn(state)) healUnit(state, u, c && c.owner === u.owner ? 20 : land && land.owner === u.owner ? 15 : 10);
    else if (c && c.owner === u.owner) healUnit(state, u, 2);
    else if (land && land.owner === u.owner) healUnit(state, u, 1);
  }
  for (const c of Object.values(state.cities)) if (!besieged(c.tile, c.owner)) healCity(state, c, civCombatOn(state) ? 20 : 1);
}
/** A blow in a health battle: returns true if it was deadly. */
export function wound(state: GameState, target: Unit, dmg: number): boolean {
  target.hp = unitHp(state, target) - dmg;
  return target.hp <= 0;
}
defineMechanic({ id: 'health', on: healthOn, hooks: { newTurn: { order: 1200, run: healAll } } });
