// A mechanic: loyalty (optional), as in Civilization VI.
import { event, gridOf, mechanicOn } from '../base/helpers';
import { captureCity } from '../base/combat';
import { territory } from '../base/world';
import { amenitiesOn, cityAmenities } from '../mech/amenities';
import { defineMechanic, runHooks } from '../rules';
import type { City, GameState } from '../types';

// ---------------------------------------------------------------- Loyalty (optional)
// With Population: every city has loyalty, 0 to 100 (it starts at 100). Each round it moves by the pressure of the
// citizens around it, as in Civ 6: within 9 tiles, each citizen counts 10 less its distance, for its own realm or for
// others; the side ahead pushes 10 × (more − less) / (less + 0.5), at most 20. A capital adds 8; a city's mood adds
// ecstatic +6, happy +3, displeased -3, unrest -6 (with Amenities). Under 76 the city's production falls (wavering
// -25%, disloyal under 51 -50%, unrest under 26 all of it). At 0 it declares for the realm pressing it hardest
// (capitals never do). Mechanics add parts with the cityParts hook ('loyalty').
export const loyaltyOn = (state: GameState) => mechanicOn(state, 'loyalty');
export const LOYALTY_RANGE = 9;
export const loyaltyOf = (c: City) => c.loyalty ?? 100;
const MOOD_LOYALTY: Record<string, number> = { ecstatic: 6, happy: 3, content: 0, displeased: -3, unrest: -6 };
/** The citizen pressure on a city from each realm within reach (its own included). */
export function cityPressure(state: GameState, c: City): Map<number, number> {
  const g = gridOf(state), out = new Map<number, number>();
  for (const x of Object.values(state.cities)) {
    if (state.players[x.owner]?.wild) continue;
    const d = g.distance(c.tile, x.tile);
    if (d > LOYALTY_RANGE) continue;
    out.set(x.owner, (out.get(x.owner) ?? 0) + (x.size ?? 1) * (10 - d));
  }
  return out;
}
/** A city's loyalty change each round, in parts. */
export function loyaltyBreakdown(state: GameState, c: City, terr = territory(state)): { total: number; parts: { label: string; amount: number }[] } {
  const parts: { label: string; amount: number }[] = [];
  const pr = cityPressure(state, c), own = pr.get(c.owner) ?? 0;
  const foreign = [...pr].filter(([o]) => o !== c.owner).reduce((s, [, n]) => s + n, 0);
  const more = Math.max(own, foreign), less = Math.min(own, foreign);
  const push = Math.min(20, Math.round(10 * (more - less) / (less + 0.5) * 10) / 10);
  if (push) parts.push({ label: own >= foreign ? 'its own citizens nearby' : 'foreign citizens nearby', amount: own >= foreign ? push : -push });
  if (c.capital) parts.push({ label: 'the capital', amount: 8 });
  if (amenitiesOn(state)) { const m = MOOD_LOYALTY[cityAmenities(state, c, terr).mood] ?? 0; if (m) parts.push({ label: 'its mood', amount: m }); }
  runHooks(state, 'cityParts', c, 'loyalty', (label, amount) => { if (amount) parts.push({ label, amount }); });
  return { total: Math.round(parts.reduce((s, p) => s + p.amount, 0) * 10) / 10, parts };
}
/** What loyalty leaves of a city's production, in percent. */
export const loyaltyShare = (l: number) => l >= 76 ? 100 : l >= 51 ? 75 : l >= 26 ? 50 : 0;
export const loyaltyWord = (l: number) => l >= 76 ? 'loyal' : l >= 51 ? 'wavering' : l >= 26 ? 'disloyal' : 'in unrest';
export function updateLoyalty(state: GameState, terr: Int32Array) {
  const changes = Object.values(state.cities).sort((a, b) => a.id - b.id).filter(c => !state.players[c.owner]?.wild).map(c => [c, loyaltyBreakdown(state, c, terr).total] as const);
  for (const [c, d] of changes) {
    const now = Math.max(0, Math.min(100, Math.round((loyaltyOf(c) + d) * 10) / 10));
    if (now > 0 || c.capital) { const l = c.capital ? Math.max(1, now) : now; if (l >= 100) delete c.loyalty; else c.loyalty = l; continue; }
    // it declares for the realm pressing it hardest
    const pr = [...cityPressure(state, c)].filter(([o]) => o !== c.owner).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    if (!pr.length) { c.loyalty = 0; continue; }
    const from = c.owner, to = pr[0][0];
    for (const u of Object.values(state.units)) if (u.tile === c.tile && u.owner === from) delete state.units[u.id];
    captureCity(state, c, to);
    c.loyalty = 50;
    event(state, 'siege', `${c.name} lost all loyalty to ${state.players[from].name} and declared for ${state.players[to].name}.`, [from, to], c.tile, { city: c.id });
  }
}
defineMechanic({
  id: 'loyalty', on: loyaltyOn,
  hooks: { afterYields: { order: 850, run: updateLoyalty } },
  mods: { cityOutput: { order: 650, apply: (state, prod, c) => Math.round(prod * loyaltyShare(loyaltyOf(c)) / 100) } },
});
