// Mechanics: grievances, alliances and emergencies (optional), as in Civilization VI.
import { event, inOrder, mechanicOn, unitAt } from '../base/helpers';
import { atWar } from '../base/movement';
import { cityAt } from '../base/world';
import { goldOn } from '../mech/gold';
import { defineMechanic } from '../rules';
import type { City, GameState, PlayerState } from '../types';

// ---------------------------------------------------------------- Grievances (optional)
// A realm whose city is taken holds 20 grievances against the taker (40 for its capital); the suzerain or ally of a
// city-state holds 20 when the city-state's city is taken. Grievances fade by 1 a round. A realm holding 20 or more
// against another has a casus belli: its units attack that realm's 10% stronger, and an AI realm makes no peace with it.
export const grievancesOn = (state: GameState) => mechanicOn(state, 'grievances');
export const CASUS_BELLI_AT = 20;
export const grievanceAgainst = (p: PlayerState, other: number) => p.grievances?.[other] ?? 0;
export const casusBelli = (state: GameState, p: number, against: number) => grievancesOn(state) && grievanceAgainst(state.players[p], against) >= CASUS_BELLI_AT;
function addGrievance(state: GameState, holder: number, against: number, n: number, why: string) {
  const p = state.players[holder];
  if (!p || p.minor || p.wild || holder === against || state.players[against]?.wild) return;
  const g = (p.grievances ??= {});
  g[against] = (g[against] ?? 0) + n;
  event(state, 'grievance', `${p.name} holds ${n} grievances against ${state.players[against].name} (${why}): ${g[against]} in all.`, [holder, against]);
}
/** The foe at a tile an attack is aimed at (a unit, else a city). */
const foeAt = (state: GameState, tile: number | undefined) => tile === undefined ? undefined : unitAt(state, tile)?.owner ?? cityAt(state, tile)?.owner;
defineMechanic({
  id: 'grievances', on: grievancesOn,
  hooks: {
    cityTaken: { order: 100, run: (state, c, from, by) => {
      const m = state.players[from];
      if (m?.minor) { if (m.minor.ally !== undefined) addGrievance(state, m.minor.ally, by, 20, `it took ${c.name} from the city-state ${m.name}`); }
      else addGrievance(state, from, by, c.capital ? 40 : 20, `it took ${c.name}`);
    } },
    newTurn: { order: 180, run: state => { for (const p of state.players) for (const k of Object.keys(p.grievances ?? {})) { const g = p.grievances!; g[Number(k)] -= 1; if (g[Number(k)] <= 0) delete g[Number(k)]; } } },
  },
  battle: { order: 700, mod: (state, u, ctx) => {
    if (ctx.role !== 'attack') return undefined;
    const foe = foeAt(state, ctx.at);
    return foe !== undefined && casusBelli(state, u.owner, foe) ? { pct: 0.1, why: ['casus belli +10%'] } : undefined;
  } },
});

// ---------------------------------------------------------------- Alliances (optional)
// With Peace: two realms at peace may sign an alliance (a deal) for 30 turns. It keeps the peace, the allies see what
// the other sees (with fog of war), and whoever attacks one is at war with both (as a defensive pact). Each 10 turns
// it holds raise its level (up to 3); each level gives both allies +2 ponder power.
export const alliancesOn = (state: GameState) => mechanicOn(state, 'alliances');
export const ALLIANCE_TURNS = 30, ALLIANCE_LEVEL_TURNS = 10;
export const allianceBetween = (state: GameState, a: number, b: number) =>
  (state.pacts ?? []).find(x => x.kind === 'alliance' && ((x.a === a && x.b === b) || (x.a === b && x.b === a)) && x.until > state.turn);
export const alliesOf = (state: GameState, pid: number): number[] =>
  alliancesOn(state) ? (state.pacts ?? []).filter(x => x.kind === 'alliance' && x.until > state.turn && (x.a === pid || x.b === pid)).map(x => x.a === pid ? x.b : x.a) : [];
export const allianceLevel = (state: GameState, a: number, b: number) => { const x = allianceBetween(state, a, b); return x ? Math.min(3, 1 + Math.floor((state.turn - (x.since ?? state.turn)) / ALLIANCE_LEVEL_TURNS)) : 0; };
export function allianceProblem(state: GameState, a: PlayerState, b: PlayerState, peace?: number): string | null {
  if (!alliancesOn(state)) return 'alliances are off in this match';
  if (atWar(state, a.id, b.id) && !peace) return 'only realms at peace make an alliance';
  if (allianceBetween(state, a.id, b.id)) return 'an alliance already holds';
  return null;
}
defineMechanic({
  id: 'alliances', on: alliancesOn,
  hooks: { thought: { order: 960, run: (state, p, _c, add) => { for (const o of alliesOf(state, p.id)) add('Alliances', 2 * allianceLevel(state, p.id, o)); } } },
});

// ---------------------------------------------------------------- Emergencies (optional)
// When a realm takes another realm's capital or a city-state's city, the other realms call an emergency against it
// for 30 turns: their units attack it 10% stronger. If the city is out of its hands before the end, each realm of the
// emergency gains a reward (50 gold, or 10 research without Gold); if not, the target gains it twice over.
export const emergenciesOn = (state: GameState) => mechanicOn(state, 'emergencies');
export const EMERGENCY_TURNS = 30;
export const emergenciesAgainst = (state: GameState, target: number) => emergenciesOn(state) ? (state.emergencies ?? []).filter(e => e.target === target) : [];
const inEmergency = (state: GameState, pid: number, target: number) => emergenciesAgainst(state, target).some(e => e.members.includes(pid));
function reward(state: GameState, p: PlayerState, times: number) {
  if (goldOn(state)) p.gold = (p.gold ?? 0) + 50 * times;
  else (p.research ??= { target: '', progress: 0 }).progress += 10 * times;
}
const rewardWord = (state: GameState, times: number) => goldOn(state) ? `${50 * times} gold` : `${10 * times} research`;
defineMechanic({
  id: 'emergencies', on: emergenciesOn,
  hooks: {
    cityTaken: { order: 200, run: (state, c: City, from, by) => {
      const m = state.players[from], taker = state.players[by];
      if (!taker || taker.minor || taker.wild || !(m?.minor || c.capital)) return;
      const members = state.players.filter(p => p.alive && !p.minor && !p.wild && p.id !== by).map(p => p.id);
      if (!members.length) return;
      (state.emergencies ??= []).push({ target: by, city: c.id, until: state.turn + EMERGENCY_TURNS, members });
      event(state, 'emergency', `An emergency is called against ${taker.name} for taking ${c.name}: ${members.map(id => state.players[id].name).join(', ')} have ${EMERGENCY_TURNS} turns to take it back.`, [], c.tile);
    } },
    newTurn: { order: 190, run: state => {
      if (!state.emergencies?.length) return;
      const keep: NonNullable<GameState['emergencies']> = [];
      for (const e of state.emergencies) {
        const c = state.cities[e.city], target = state.players[e.target];
        if (!target?.alive || !c || c.owner !== e.target) {
          const ms = e.members.filter(id => state.players[id]?.alive);
          for (const id of ms) reward(state, state.players[id], 1);
          event(state, 'emergency', `The emergency against ${target?.name ?? 'a fallen realm'} succeeded: ${ms.map(id => state.players[id].name).join(', ')} each gain ${rewardWord(state, 1)}.`, []);
          continue;
        }
        if (state.turn >= e.until) { reward(state, target, 2); event(state, 'emergency', `${target.name} held ${c.name} through the emergency and gains ${rewardWord(state, 2)}.`, []); continue; }
        keep.push(e);
      }
      state.emergencies = keep;
    } },
  },
  battle: { order: 800, mod: (state, u, ctx) => {
    if (ctx.role !== 'attack') return undefined;
    const foe = foeAt(state, ctx.at);
    return foe !== undefined && inEmergency(state, u.owner, foe) ? { pct: 0.1, why: ['emergency +10%'] } : undefined;
  } },
});
/** What a realm sees of grievances, alliances and emergencies (each absent when its option is off). */
export function civ6DiploView(state: GameState, p: PlayerState) {
  const others = state.players.filter(q => q.id !== p.id && !q.minor && !q.wild);
  return {
    ...(grievancesOn(state) ? { grievances: others.map(q => ({ id: q.id, mine: grievanceAgainst(p, q.id), theirs: grievanceAgainst(q, p.id) })).filter(x => x.mine || x.theirs), casusBelliAt: CASUS_BELLI_AT } : {}),
    ...(alliancesOn(state) ? { alliances: alliesOf(state, p.id).map(o => ({ id: o, level: allianceLevel(state, p.id, o), until: allianceBetween(state, p.id, o)!.until })) } : {}),
    ...(emergenciesOn(state) ? { emergencies: (state.emergencies ?? []).map(e => ({ target: e.target, city: state.cities[e.city]?.name ?? '', until: e.until, member: e.members.includes(p.id) })) } : {}),
  };
}
void inOrder;
