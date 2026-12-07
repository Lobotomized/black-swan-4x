// A mechanic: envoys and suzerains (optional), as in Civilization VI.
import { event, inOrder, mechanicOn } from '../base/helpers';
import { atWar } from '../base/movement';
import { citiesOf } from '../base/world';
import { defineMechanic } from '../rules';
import type { GameState, PlayerState } from '../types';

// ---------------------------------------------------------------- Envoys (optional)
// With City-states: friendship is no longer bought with gold. Every realm gets an envoy at the start and another every
// 8 rounds, and sends each to a city-state it has found (and is not at war with), for good. 1 envoy there makes it a
// friend and gives its gift (2 a turn), 3 envoys another 2, 6 another 2; the realm with the most envoys there, at least
// 3, is its suzerain (the ally): another 2, and the militaristic city-states' fighters every 6 turns. A tie keeps the
// suzerain it had. Going to war with a city-state recalls the envoys there.
export const envoysOn = (state: GameState) => mechanicOn(state, 'envoys');
export const ENVOY_EVERY = 8, SUZERAIN_AT = 3;
export const envoysEarned = (state: GameState) => 1 + Math.floor((state.turn - 1) / ENVOY_EVERY);
export const envoysAt = (m: PlayerState, pid: number) => m.minor?.envoys?.[pid] ?? 0;
export const envoysSpent = (state: GameState, pid: number) => state.players.reduce((n, m) => n + envoysAt(m, pid), 0);
export const freeEnvoys = (state: GameState, p: PlayerState) => p.minor || p.wild ? 0 : Math.max(0, envoysEarned(state) - envoysSpent(state, p.id));
/** What envoys give a realm from one city-state: 2 for each of 1, 3 and 6 envoys, 2 more for the suzerain. */
export const envoyGift = (m: PlayerState, pid: number) => { const n = envoysAt(m, pid); return 2 * ((n >= 1 ? 1 : 0) + (n >= 3 ? 1 : 0) + (n >= 6 ? 1 : 0) + (m.minor?.ally === pid ? 1 : 0)); };
/** Why this realm can't send an envoy there; '' if it can. */
export function envoyProblem(state: GameState, p: PlayerState, to: number): string {
  const m = state.players[to];
  if (!m?.minor || !m.alive) return 'not a city-state';
  if (!freeEnvoys(state, p)) return 'no envoy to send';
  if (atWar(state, p.id, to)) return 'at war with it';
  const cap = citiesOf(state, to)[0];
  if (!cap || !p.explored[cap.tile]) return 'not yet found';
  return '';
}
export function sendEnvoy(state: GameState, p: PlayerState, to: number) {
  if (envoyProblem(state, p, to)) return;
  const m = state.players[to].minor!;
  (m.envoys ??= {})[p.id] = (m.envoys[p.id] ?? 0) + 1;
  event(state, 'minor', `${p.name} sends an envoy to ${state.players[to].name} (${m.envoys[p.id]} there).`, [p.id]);
}
/** The suzerain: the most envoys, at least 3; a tie keeps the one it had. */
export function suzerainOf(m: PlayerState): number | undefined {
  const e = m.minor?.envoys ?? {}, was = m.minor?.ally;
  const top = Object.entries(e).map(([k, v]) => [Number(k), v] as [number, number]).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
  if (!top || top[1] < SUZERAIN_AT) return undefined;
  if (was !== undefined && (e[was] ?? 0) === top[1]) return was;
  return top[0];
}
defineMechanic({
  id: 'envoys', on: envoysOn,
  hooks: { choices: { order: 210, run: (state, byPlayer) => { for (const [pid, o] of inOrder(byPlayer)) if (o.envoys?.length && state.players[pid].alive) for (const to of o.envoys) sendEnvoy(state, state.players[pid], to); } } },
});
