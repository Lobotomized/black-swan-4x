// A mechanic: happiness. Split from engine.ts; engine.ts re-exports everything.
import { event, mechanicOn } from '../base/helpers';
import { citiesOf, territory } from '../base/world';
import { resourceIncome } from '../base/yields';
import { civFactsOn } from '../mech/civBuildings';
import { populationOn } from '../mech/population';
import { defineMechanic } from '../rules';
import type { City, GameState } from '../types';

// ---------------------------------------------------------------- Empire-wide happiness (optional)
// One mood for the whole realm: luxuries (every resource flowing in), wonders and the capital make it happy; every city
// (and, with Population, every two citizens) weighs on it. Unhappy realms build slower (very unhappy ones raise no
// settlers); a happy realm stores its surplus and, when enough has gathered, has a golden age.
export const happinessOn = (state: GameState) => mechanicOn(state, 'happiness');
export const HAPPY_BASE = 4, HAPPY_LUXURY = 2, HAPPY_WONDER = 1, UNHAPPY_CITY = 2, GOLDEN_TURNS = 8, GOLDEN_PRODUCTION = 25, VERY_UNHAPPY = -10;
export const goldenNeed = (ages: number) => 50 + 50 * ages;
export function happinessOf(state: GameState, pid: number, terr = territory(state)): { total: number; parts: { label: string; amount: number }[] } {
  const cities = citiesOf(state, pid), parts: { label: string; amount: number }[] = [];
  if (!cities.length) return { total: 0, parts };
  parts.push({ label: 'the realm', amount: HAPPY_BASE });
  const lux = Object.entries(resourceIncome(state, pid, terr)).filter(([, n]) => n > 0).length;
  if (lux) parts.push({ label: `${lux} ${lux === 1 ? 'luxury' : 'luxuries'} flowing in`, amount: lux * HAPPY_LUXURY });
  const wonders = cities.reduce((s, c) => s + c.buildings.filter(b => state.content.buildings[b]?.wonder).length, 0);
  if (wonders) parts.push({ label: `${wonders} ${wonders === 1 ? 'wonder' : 'wonders'}`, amount: wonders * HAPPY_WONDER });
  // Civ 5 buildings: arenas, zoos and stadiums cheer their city (no more than it has citizens)
  const happyOf = (c: City, wonder: boolean) => civFactsOn(state) ? c.buildings.reduce((s, b) => s + (!!state.content.buildings[b]?.wonder === wonder ? state.content.buildings[b]?.civ?.happy ?? 0 : 0), 0) : 0;
  const local = cities.reduce((s, c) => s + Math.min(Math.max(1, c.size ?? 1), happyOf(c, false)) + happyOf(c, true), 0);
  if (local) parts.push({ label: 'arenas and the like', amount: local });
  parts.push({ label: `${cities.length} ${cities.length === 1 ? 'city' : 'cities'}`, amount: -UNHAPPY_CITY * cities.length });
  if (populationOn(state)) { const pop = cities.reduce((s, c) => s + (c.size ?? 1), 0); const n = Math.floor(pop / 2); if (n) parts.push({ label: `${pop} citizens`, amount: -n }); }
  return { total: parts.reduce((s, x) => s + x.amount, 0), parts };
}
export const inGoldenAge = (state: GameState, pid: number) => happinessOn(state) && (state.players[pid].golden?.until ?? 0) >= state.turn;
/** The realm-wide change to what its cities build, in percent: a golden age adds, unhappiness takes away (up to half). */
export function happinessProduction(state: GameState, pid: number, terr?: Int32Array): number {
  if (!happinessOn(state)) return 0;
  const h = happinessOf(state, pid, terr).total;
  return (inGoldenAge(state, pid) ? GOLDEN_PRODUCTION : 0) + (h < 0 ? -Math.min(50, 4 * -h) : 0);
}
/** Phase 4: a happy realm stores its surplus; when enough has gathered a golden age begins. */
export function updateHappiness(state: GameState, terr: Int32Array) {
  for (const p of state.players) {
    if (!p.alive || p.wild || !citiesOf(state, p.id).length) continue;
    const g = (p.golden ??= { points: 0, ages: 0 });
    const h = happinessOf(state, p.id, terr).total;
    if (inGoldenAge(state, p.id)) continue;
    if (h > 0) g.points += h;
    if (g.points >= goldenNeed(g.ages)) {
      g.points = 0; g.ages++; g.until = state.turn + GOLDEN_TURNS - 1;
      event(state, 'golden', `${p.name} enters a golden age: its cities build ${GOLDEN_PRODUCTION}% faster for ${GOLDEN_TURNS} turns.`, [], undefined, { player: p.id });
    }
  }
}
defineMechanic({
  id: 'happiness', on: happinessOn,
  hooks: { afterYields: { order: 100, run: updateHappiness } },
  mods: { cityOutput: { order: 500, apply: (state, prod, c) => Math.max(0, Math.round(prod * (100 + happinessProduction(state, c.owner)) / 100)) } },
});
