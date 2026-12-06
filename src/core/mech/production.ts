// A mechanic: production. Split from engine.ts; engine.ts re-exports everything.
import { FOOD_PASSIVE } from '../base/effects';
import { mechanicOn } from '../base/helpers';
import { defineMechanic } from '../rules';
import type { City, GameState } from '../types';

// ---------------------------------------------------------------- Production (amplifier)
// Every city has a production amplifier: 100% to start, raised by the amplify verb (its buildings, and the
// realm's global effects). What the city builds each turn is its production times the amplifier.
export const productionOn = (state: GameState) => mechanicOn(state, 'production');
export interface AmpPart { label: string; amount: number }
/** A city's production amplifier in percent (100 when the option is off), and where it comes from. */
export function cityAmplifier(state: GameState, c: City): { total: number; parts: AmpPart[] } {
  if (!productionOn(state)) return { total: 100, parts: [] };
  const parts: AmpPart[] = [];
  for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b].effects, 'amplify')) if (e.action.kind === 'amplify') parts.push({ label: state.content.buildings[b].name, amount: e.action.amount });
  const p = state.players[c.owner];
  if (p) for (const e of FOOD_PASSIVE(state, p.globalEffects, 'amplify')) if (e.action.kind === 'amplify') parts.push({ label: e.name, amount: e.action.amount });
  return { total: Math.max(0, 100 + parts.reduce((s, x) => s + x.amount, 0)), parts };
}
defineMechanic({ id: 'production', on: productionOn, mods: { cityOutput: { order: 700, apply: (state, prod, c) => Math.round(prod * cityAmplifier(state, c).total / 100) } } });
