// A mechanic: cityStates. Split from engine.ts; engine.ts re-exports everything.
import { event, inOrder, mechanicOn } from '../base/helpers';
import { atWar } from '../base/movement';
import { spawnTile, spawnUnit } from '../base/naming';
import { canBuildUnit } from '../base/pondering';
import { citiesOf } from '../base/world';
import { goldOn } from '../mech/gold';
import { cultureOn } from '../mech/lanes';
import { envoyGift, envoysOn, suzerainOf } from '../mech/envoys';
import { defineMechanic } from '../rules';
import type { GameState, MinorKind, PlayerState } from '../types';

// ---------------------------------------------------------------- City-states (optional)
// Small one-city realms, at peace with every realm for good, that never expand. Realms win their friendship with gold
// (2 gold a point of influence), trade routes to them (+2 a turn) and their religion in the city (+1 a turn); influence
// fades by 1 a turn and tops out at 120. At 30 a realm is a friend; the realm with the most, at 60 or more, is the ally (twice the gift).
// Cultured city-states give culture (thought without Culture), maritime production in the capital, mercantile gold
// (production without Gold), militaristic a fighter every 12 turns (every 6 for the ally).
export const cityStatesOn = (state: GameState) => mechanicOn(state, 'cityStates');
export const MINOR_PEACE = 1e9, FRIEND_AT = 30, ALLY_AT = 60, MAX_INFLUENCE = 120, GOLD_PER_INFLUENCE = 2;
export const isMinor = (p: PlayerState | undefined) => !!p?.minor;
export const minorsOf = (state: GameState) => state.players.filter(p => p.alive && p.minor);
export const influenceOf = (m: PlayerState, pid: number) => m.minor?.influence[pid] ?? 0;
/** A realm's standing with a city-state: 0 nothing, 1 friend, 2 ally. */
export function standing(m: PlayerState, pid: number): 0 | 1 | 2 {
  if (!m.minor || !m.alive) return 0;
  if (m.minor.envoys) return m.minor.ally === pid ? 2 : (m.minor.envoys[pid] ?? 0) >= 1 ? 1 : 0; // Envoys
  return m.minor.ally === pid ? 2 : influenceOf(m, pid) >= FRIEND_AT ? 1 : 0;
}
export type MinorGift = 'culture' | 'thought' | 'production' | 'gold' | 'units';
/** What a city-state of this kind gives, in this game. */
export function minorGiftKind(state: GameState, kind: MinorKind): MinorGift {
  return kind === 'cultured' ? (cultureOn(state) ? 'culture' : 'thought') : kind === 'maritime' ? 'production' : kind === 'mercantile' ? (goldOn(state) ? 'gold' : 'production') : 'units';
}
/** What a realm gains of one kind from its city-state friends and allies each turn (2 a friend, 4 an ally). */
export function minorBonus(state: GameState, p: PlayerState, g: MinorGift): number {
  if (!cityStatesOn(state) || p.minor) return 0;
  return minorsOf(state).reduce((s, m) => s + (minorGiftKind(state, m.minor!.kind) === g ? (m.minor!.envoys ? envoyGift(m, p.id) : 2 * standing(m, p.id)) : 0), 0);
}
/** City-states: a realm goes to war with one. Its influence there is lost; the city-state offers peace after 10 turns. */
export const MINOR_WAR_TURNS = 10;
export function minorWarProblem(state: GameState, p: PlayerState, to: number): string {
  const m = state.players[to];
  if (!cityStatesOn(state) || !m?.minor || !m.alive || p.minor || p.wild) return 'not a city-state';
  if (atWar(state, p.id, to)) return 'already at war';
  if (m.minor.ally === p.id) return 'it is your ally';
  return '';
}
export function warOnMinor(state: GameState, p: PlayerState, to: number) {
  if (minorWarProblem(state, p, to)) return;
  const m = state.players[to];
  delete p.truces[to]; delete m.truces[p.id];
  delete m.minor!.influence[p.id];
  if (m.minor!.envoys) delete m.minor!.envoys[p.id]; // Envoys: recalled
  (m.minor!.foes ??= {})[p.id] = state.turn + MINOR_WAR_TURNS;
  event(state, 'war', `${p.name} goes to war with the city-state ${m.name}.`, [], citiesOf(state, to)[0]?.tile);
}
/** Gold given to a city-state: influence, then friendship. */
export function giveToMinor(state: GameState, p: PlayerState, to: number, gold: number) {
  const m = state.players[to];
  if (!goldOn(state) || envoysOn(state) || !m?.minor || !m.alive || p.minor || p.wild || gold < GOLD_PER_INFLUENCE || (p.gold ?? 0) < gold || atWar(state, p.id, to)) return;
  p.gold = (p.gold ?? 0) - gold;
  m.minor.influence[p.id] = influenceOf(m, p.id) + Math.floor(gold / GOLD_PER_INFLUENCE);
  event(state, 'minor', `${p.name} gives ${gold} gold to ${m.name}: influence ${m.minor.influence[p.id]}.`, [p.id]);
}
/** Phase 4: influence from routes and religion, fading, the ally, and militaristic gifts. */
export function updateCityStates(state: GameState) {
  for (const m of minorsOf(state)) {
    const inf = m.minor!.influence, city = citiesOf(state, m.id)[0];
    for (const [k, until] of Object.entries(m.minor!.foes ?? {})) if (state.turn >= until) {
      const pid = Number(k); delete m.minor!.foes![pid];
      if (state.players[pid]?.alive) { state.players[pid].truces[m.id] = MINOR_PEACE; m.truces[pid] = MINOR_PEACE; event(state, 'peace', `${m.name} makes peace with ${state.players[pid].name}.`, [pid], city?.tile); }
    }
    if (envoysOn(state)) {
      // Envoys: no influence; the suzerain is the realm with the most envoys
      const env = (m.minor!.envoys ??= {});
      for (const k of Object.keys(env)) if (!state.players[Number(k)]?.alive) delete env[Number(k)];
      const was = m.minor!.ally, ally = suzerainOf(m);
      if (ally !== was) {
        if (ally === undefined) delete m.minor!.ally; else m.minor!.ally = ally;
        event(state, 'minor', ally !== undefined ? `${state.players[ally].name} is now the suzerain of ${m.name}.` : `${m.name} has no suzerain any more.`, [...(ally !== undefined ? [ally] : []), ...(was !== undefined ? [was] : [])], city?.tile);
      }
    }
    if (!envoysOn(state)) for (const r of state.routes ?? []) if (state.cities[r.to]?.owner === m.id && !state.players[r.owner]?.minor) inf[r.owner] = (inf[r.owner] ?? 0) + 2;
    if (!envoysOn(state) && city?.faith !== undefined && state.players[city.faith] && !state.players[city.faith].minor) inf[city.faith] = (inf[city.faith] ?? 0) + 1;
    for (const k of Object.keys(inf)) { const pid = Number(k); inf[pid] = Math.min(MAX_INFLUENCE, Math.max(0, inf[pid] - 1)); if (!inf[pid] || !state.players[pid]?.alive) delete inf[pid]; }
    if (envoysOn(state)) { militaristicGifts(state, m, Object.keys(m.minor!.envoys ?? {}).map(Number)); continue; }
    const top = Object.entries(inf).map(([k, v]) => [Number(k), v] as [number, number]).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    const was = m.minor!.ally;
    const keep = was !== undefined && (inf[was] ?? 0) >= ALLY_AT && (inf[was] ?? 0) >= (top?.[1] ?? 0);
    const ally = keep ? was : top && top[1] >= ALLY_AT ? top[0] : undefined;
    if (ally !== was) {
      if (ally === undefined) delete m.minor!.ally; else m.minor!.ally = ally;
      event(state, 'minor', ally !== undefined ? `${state.players[ally].name} is now the ally of ${m.name}.` : `${m.name} has no ally any more.`, [...(ally !== undefined ? [ally] : []), ...(was !== undefined ? [was] : [])], city?.tile);
    }
    militaristicGifts(state, m, Object.keys(inf).map(Number));
  }
}
/** Militaristic city-states: a fighter for every friend now and then (every 6 turns for the ally), at its capital. */
function militaristicGifts(state: GameState, m: PlayerState, ids: number[]) {
  if (m.minor!.kind === 'militaristic') for (const pid of [...ids].sort((a, b) => a - b)) {
    const st = standing(m, pid);
    if (!st || state.turn % (st === 2 ? 6 : 12) !== 0) continue;
    const p = state.players[pid], cap = citiesOf(state, pid).find(c => c.capital);
    const type = Object.values(state.content.units).filter(d => !d.monster && !d.canFound && !d.canWork && !d.support && d.domain === 'land' && canBuildUnit(state, p, d.id)).sort((a, b) => b.tier - a.tier || a.cost - b.cost || a.id.localeCompare(b.id))[0];
    const t = cap && type ? spawnTile(state, cap, type, pid) : undefined;
    if (t === undefined || !type) continue;
    spawnUnit(state, pid, type.id, t);
    event(state, 'minor', `${m.name} sends ${p.name} a ${type.name}.`, [pid], t);
  }
}
defineMechanic({
  id: 'cityStates', on: cityStatesOn,
  hooks: {
    // gold given, wars declared
    choices: { order: 200, run: (state, byPlayer) => {
      for (const [pid, o] of inOrder(byPlayer)) if (state.players[pid].alive) {
        for (const t of o.war ?? []) warOnMinor(state, state.players[pid], t);
        for (const g of o.gifts ?? []) giveToMinor(state, state.players[pid], g.to, Math.floor(g.gold));
      }
    } },
    afterYields: { order: 600, run: updateCityStates },
    thought: { order: 900, run: (state, p, cities, add) => add('city-states', minorBonus(state, p, 'thought')) },
    goldIncome: { order: 700, run: (state, p, cities, add) => add('city-states', minorBonus(state, p, 'gold')) },
  },
  // the ally's capital builds faster
  mods: { cityOutput: { order: 300, apply: (state, prod, c) => (c.capital ? prod + minorBonus(state, state.players[c.owner], 'production') : prod) } },
});
