// A mechanic: governors (optional), as in Civilization VI.
import { gridOf, inOrder, mechanicOn } from '../base/helpers';
import { cityAt, citiesOf } from '../base/world';
import { goldOn } from '../mech/gold';
import { housingOn } from '../mech/housing';
import { cultureOn, cultureTreeOn } from '../mech/lanes';
import { loyaltyOn } from '../mech/loyalty';
import { religionOn } from '../mech/religion';
import { defineMechanic } from '../rules';
import type { City, GameState, PlayerState } from '../types';

// ---------------------------------------------------------------- Governors (optional)
// Seven governors, in the roles of Civ 6's. A realm earns titles as it learns (one for every 3 discoveries of the
// Culture tree, or every 4 discoveries without it); a title appoints a governor or promotes one (up to rank 4). A
// governor is sent to one of the realm's cities, and after 5 rounds there it is established: its city gains its
// bonus (more for each rank) and, with Loyalty, 8 loyalty a round. Moving it starts the 5 rounds again.
export const governorsOn = (state: GameState) => mechanicOn(state, 'governors');
export const GOVERNOR_SETTLE = 5;
export const GOVERNOR_MAX_RANK = 4;
export type GovernorId = 'builder' | 'steward' | 'envoy' | 'warden' | 'tutor' | 'treasurer' | 'abbot';
export const GOVERNORS: Record<GovernorId, { name: string; role: string }> = {
  builder: { name: 'The Ironwright', role: 'the builder (Civ 6: Liang)' },
  steward: { name: 'The Steward', role: 'the provider (Civ 6: Magnus)' },
  envoy: { name: 'The Envoy', role: 'the diplomat (Civ 6: Amani)' },
  warden: { name: 'The Warden', role: 'the castellan (Civ 6: Victor)' },
  tutor: { name: 'The Tutor', role: 'the educator (Civ 6: Pingala)' },
  treasurer: { name: 'The Treasurer', role: 'the financier (Civ 6: Reyna)' },
  abbot: { name: 'The Abbot', role: 'the cardinal (Civ 6: Moksha)' },
};
export const GOVERNOR_IDS = Object.keys(GOVERNORS) as GovernorId[];
/** What a governor of this rank does for its city, in words. */
export function governorText(state: GameState, id: GovernorId, rank = 1): string {
  const r = Math.max(1, rank);
  switch (id) {
    case 'builder': return `+${15 * r}% production in its city.`;
    case 'steward': return housingOn(state) ? `+${2 * r} housing in its city.` : `+${10 * r}% production in its city.`;
    case 'envoy': return `${loyaltyOn(state) ? `+${4 * r} loyalty a round in its city (on top of every governor's 8)` : `+${r} ponder power`}${goldOn(state) ? `, +${2 * r} gold` : ''}.`;
    case 'warden': return `Units defending in its city or beside it are ${20 * r}% stronger.`;
    case 'tutor': return `+${2 * r} ponder power${cultureOn(state) ? `, +${2 * r} culture` : ''}.`;
    case 'treasurer': return goldOn(state) ? `+${3 * r} gold.` : `+${2 * r} ponder power.`;
    case 'abbot': return religionOn(state) ? `+${3 * r} faith.` : cultureOn(state) ? `+${2 * r} culture.` : `+${2 * r} ponder power.`;
  }
}
/** Titles the realm has earned so far. */
export function governorTitles(state: GameState, p: PlayerState): number {
  const k = state.content.knowledge;
  if (cultureTreeOn(state)) return Math.floor(p.known.filter(id => k[id]?.tree === 'culture' && !k[id]?.partOf).length / 3);
  return Math.floor(p.known.filter(id => k[id] && !k[id].partOf && !k[id].tree).length / 4);
}
export const titlesSpent = (p: PlayerState) => Object.values(p.governors ?? {}).reduce((n, g) => n + g.rank, 0);
export const freeTitles = (state: GameState, p: PlayerState) => Math.max(0, governorTitles(state, p) - titlesSpent(p));
/** The governor established in this city, and its rank. */
export function cityGovernor(state: GameState, c: City): { id: GovernorId; rank: number } | undefined {
  const g = state.players[c.owner]?.governors;
  if (!g) return undefined;
  for (const id of GOVERNOR_IDS) { const x = g[id]; if (x?.city === c.id && x.since !== undefined && state.turn - x.since >= GOVERNOR_SETTLE) return { id, rank: x.rank }; }
  return undefined;
}
export type GovernorOrder = { appoint?: string; promote?: string; assign?: { id: string; city: number } };
/** Why this order can't be carried out; '' if it can. */
export function governorProblem(state: GameState, p: PlayerState, o: GovernorOrder): string {
  const gs = p.governors ?? {};
  if (o.appoint !== undefined) { if (!GOVERNORS[o.appoint as GovernorId]) return 'unknown'; if (gs[o.appoint as GovernorId]) return 'already appointed'; if (!freeTitles(state, p)) return 'no title to spend'; }
  if (o.promote !== undefined) { const g = gs[o.promote as GovernorId]; if (!g) return 'not appointed'; if (g.rank >= GOVERNOR_MAX_RANK) return 'at its highest rank'; if (!freeTitles(state, p)) return 'no title to spend'; }
  if (o.assign) {
    const g = gs[o.assign.id as GovernorId], c = state.cities[o.assign.city];
    if (!g) return 'not appointed';
    if (!c || c.owner !== p.id) return 'not your city';
    if (g.city === c.id) return 'already there';
    if (GOVERNOR_IDS.some(id => id !== o.assign!.id && gs[id]?.city === c.id)) return 'another governor is there';
  }
  return '';
}
export function applyGovernorOrder(state: GameState, p: PlayerState, o: GovernorOrder) {
  if (governorProblem(state, p, o)) return;
  const gs = (p.governors ??= {});
  if (o.appoint !== undefined) gs[o.appoint as GovernorId] = { rank: 1 };
  if (o.promote !== undefined) gs[o.promote as GovernorId]!.rank++;
  if (o.assign) { const g = gs[o.assign.id as GovernorId]!; g.city = o.assign.city; g.since = state.turn; }
}
/** New turn: a governor whose city was lost goes home. */
function recallGovernors(state: GameState) {
  for (const p of state.players) for (const g of Object.values(p.governors ?? {})) if (g.city !== undefined && state.cities[g.city]?.owner !== p.id) { delete g.city; delete g.since; }
}
const each = (state: GameState, cities: City[], fn: (id: GovernorId, rank: number) => void) => { for (const c of cities) { const g = cityGovernor(state, c); if (g) fn(g.id, g.rank); } };
defineMechanic({
  id: 'governors', on: governorsOn,
  hooks: {
    choices: { order: 800, run: (state, byPlayer) => { for (const [pid, o] of inOrder(byPlayer)) if (o.governors?.length && state.players[pid].alive) for (const x of o.governors) applyGovernorOrder(state, state.players[pid], x); } },
    newTurn: { order: 170, run: recallGovernors },
    thought: { order: 950, run: (state, _p, cities, add) => each(state, cities, (id, r) => {
      if (id === 'tutor') add('Governors', 2 * r);
      if (id === 'envoy' && !loyaltyOn(state)) add('Governors', r);
      if (id === 'treasurer' && !goldOn(state)) add('Governors', 2 * r);
      if (id === 'abbot' && !religionOn(state) && !cultureOn(state)) add('Governors', 2 * r);
    }) },
    goldIncome: { order: 950, run: (state, _p, cities, add) => each(state, cities, (id, r) => { if (id === 'treasurer') add('Governors', 3 * r); if (id === 'envoy') add('Governors', 2 * r); }) },
    culture: { order: 900, run: (state, _p, cities, add) => each(state, cities, (id, r) => { if (id === 'tutor') add('Governors', 2 * r); if (id === 'abbot' && !religionOn(state)) add('Governors', 2 * r); }) },
    faith: { order: 900, run: (state, _p, cities, add) => each(state, cities, (id, r) => { if (id === 'abbot') add('Governors', 3 * r); }) },
    cityParts: { order: 900, run: (state, c, what, add) => {
      const g = cityGovernor(state, c);
      if (!g) return;
      if (what === 'loyalty') add('its governor', 8 + (g.id === 'envoy' ? 4 * g.rank : 0));
      if (what === 'housing' && g.id === 'steward') add(GOVERNORS.steward.name, 2 * g.rank);
    } },
  },
  mods: { cityOutput: { order: 60, apply: (state, prod, c) => {
    const g = cityGovernor(state, c);
    const pct = g?.id === 'builder' ? 15 * g.rank : g?.id === 'steward' && !housingOn(state) ? 10 * g.rank : 0;
    return pct ? Math.round(prod * (100 + pct) / 100) : prod;
  } } },
  battle: { order: 600, mod: (state, u, ctx) => {
    if (ctx.role !== 'defense') return undefined;
    const g = gridOf(state), here = [u.tile, ...g.neighbors(u.tile)].map(t => cityAt(state, t)).filter((c): c is City => !!c && c.owner === u.owner);
    const best = Math.max(0, ...here.map(c => { const x = cityGovernor(state, c); return x?.id === 'warden' ? x.rank : 0; }));
    return best ? { pct: 0.2 * best, why: [`${GOVERNORS.warden.name} +${20 * best}%`] } : undefined;
  } },
});
/** The realm's governors as it sees them. */
export function governorsView(state: GameState, p: PlayerState) {
  const gs = p.governors ?? {};
  return {
    titles: governorTitles(state, p), free: freeTitles(state, p),
    list: GOVERNOR_IDS.map(id => {
      const g = gs[id], c = g?.city !== undefined ? state.cities[g.city] : undefined;
      const left = g?.since !== undefined ? Math.max(0, GOVERNOR_SETTLE - (state.turn - g.since)) : undefined;
      return { id, name: GOVERNORS[id].name, role: GOVERNORS[id].role, rank: g?.rank ?? 0, text: governorText(state, id, g?.rank ?? 1), next: g && g.rank < GOVERNOR_MAX_RANK ? governorText(state, id, g.rank + 1) : null,
        city: c ? c.id : null, cityName: c?.name ?? null, settlesIn: left ?? null };
    }),
    cities: citiesOf(state, p.id).sort((a, b) => a.id - b.id).map(c => ({ id: c.id, name: c.name })),
  };
}
