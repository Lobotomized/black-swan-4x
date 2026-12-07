// A mechanic: civPacts. Split from engine.ts; engine.ts re-exports everything.
import { event, mechanicOn } from '../base/helpers';
import { atWar } from '../base/movement';
import { civTechId } from '../mech/civTechYields';
import { allianceProblem } from '../mech/civ6diplo';
import { PEACE_COOLDOWN } from '../mech/diplomacy';
import { goldOn } from '../mech/gold';
import { researchCost, researchable } from '../mech/science';
import type { GameState, Pact, PactKind, PlayerState, Unit } from '../types';

// ---- Civ 5 agreements (optional, with the Civ 5 tech tree)

/**
 * Civ 5 agreements, as in Civ 5: two realms that both know Writing may sign Open Borders (without it, neither may
 * enter the other's land in peace); with Philosophy, a Research Agreement (each pays gold, and when it ends each
 * gains research worth a discovery); with Chivalry, a Defensive Pact (whoever attacks one is at war with both).
 * Each lasts 30 turns, and keeps the peace between the two while it holds.
 */
export const civPactsOn = (state: GameState) => mechanicOn(state, 'civPacts') && !!state.content.knowledge.cv0?.model;
export const PACT_KINDS: PactKind[] = ['borders', 'research', 'defense'];
export const PACT_TECH: Record<PactKind, string> = { borders: 'Writing', research: 'Philosophy', defense: 'Chivalry', alliance: '' };
export const PACT_NAME: Record<PactKind, string> = { borders: 'Open borders', research: 'A research agreement', defense: 'A defensive pact', alliance: 'An alliance' };
export const PACT_TURNS = 30;
export const pactBetween = (state: GameState, a: number, b: number, kind: PactKind) =>
  (state.pacts ?? []).find(x => x.kind === kind && ((x.a === a && x.b === b) || (x.a === b && x.b === a)) && x.until > state.turn);
/** The era (1-8) of the furthest discovery a realm knows. */
export function civEra(state: GameState, p: PlayerState): number {
  let era = 1;
  for (const k of p.known) { const d = state.content.knowledge[k]; if (d?.col !== undefined && d.tier > era) era = d.tier; }
  return era;
}
/** What each side pays for a research agreement: 50 gold an era of the further-on of the two (none without Gold). */
export function researchAgreementCost(state: GameState, a: number, b: number): number {
  if (!goldOn(state)) return 0;
  return 50 * Math.max(civEra(state, state.players[a]), civEra(state, state.players[b]));
}
/** Can these two sign this agreement now? (peace: a peace signed in the same deal) */
export function pactProblem(state: GameState, a: PlayerState, b: PlayerState, kind: PactKind, peace?: number): string | null {
  if (kind === 'alliance') return allianceProblem(state, a, b, peace); // Alliances
  if (!civPactsOn(state)) return 'agreements are off in this match';
  if (!PACT_KINDS.includes(kind)) return 'unknown agreement';
  const tech = civTechId(state, PACT_TECH[kind]);
  if (!tech) return 'unknown agreement';
  for (const p of [a, b]) if (!p.known.includes(tech)) return `${p.name} must know ${state.content.knowledge[tech].name}`;
  if (atWar(state, a.id, b.id) && !peace) return 'only realms at peace sign agreements';
  if (pactBetween(state, a.id, b.id, kind)) return `${PACT_NAME[kind].toLowerCase()} already holds`;
  const cost = kind === 'research' ? researchAgreementCost(state, a.id, b.id) : 0;
  for (const p of [a, b]) if (cost && (p.gold ?? 0) < cost) return `${p.name} has less than ${cost} gold`;
  return null;
}
export function signPact(state: GameState, a: PlayerState, b: PlayerState, kind: PactKind) {
  const until = state.turn + PACT_TURNS;
  if (kind === 'research') { const cost = researchAgreementCost(state, a.id, b.id); a.gold = (a.gold ?? 0) - cost; b.gold = (b.gold ?? 0) - cost; }
  (state.pacts ??= []).push({ kind, a: a.id, b: b.id, until, ...(kind === 'alliance' ? { since: state.turn } : {}) });
  // an agreement keeps the peace while it holds
  if (!(a.truces[b.id] >= until)) { a.truces[b.id] = until; b.truces[a.id] = until; }
  a.truceCooldown[b.id] = b.truceCooldown[a.id] = Math.max(a.truceCooldown[b.id] ?? 0, until + PEACE_COOLDOWN);
}
/** Research worth one discovery: the cost of the cheapest one open to the realm now. */
export function researchPayout(state: GameState, p: PlayerState): number {
  const open = Object.keys(state.content.knowledge).filter(id => researchable(state, p, id)).map(id => researchCost(state, p, id));
  return open.length ? Math.min(...open) : 0;
}
/** Start of a turn: agreements that have run out end; a research agreement pays both sides. */
export function upkeepPacts(state: GameState) {
  if (!state.pacts?.length) return;
  const keep: Pact[] = [];
  for (const x of state.pacts) {
    const a = state.players[x.a], b = state.players[x.b];
    if (!a.alive || !b.alive) continue;
    if (x.until > state.turn) { keep.push(x); continue; }
    if (x.kind === 'research') {
      const got = [a, b].map(p => { const n = researchPayout(state, p); if (n > 0) (p.research ??= { target: '', progress: 0 }).progress += n; return n; });
      event(state, 'deal', `The research agreement between ${a.name} and ${b.name} ends: ${a.name} gains ${got[0]} research, ${b.name} ${got[1]}.`, [a.id, b.id]);
    } else event(state, 'deal', `${PACT_NAME[x.kind]} between ${a.name} and ${b.name} ends.`, [a.id, b.id]);
  }
  state.pacts = keep;
}
/** Defensive pacts: whoever attacks a realm is at war with every realm sworn to defend it. */
export function callAllies(state: GameState, attacker: number, defender: number) {
  if (!state.pacts?.length || attacker === defender) return;
  for (const x of state.pacts) {
    if ((x.kind !== 'defense' && x.kind !== 'alliance') || x.until <= state.turn || (x.a !== defender && x.b !== defender)) continue;
    const ally = x.a === defender ? x.b : x.a;
    if (ally === attacker || !atWar(state, attacker, defender)) continue;
    const p = state.players[attacker], q = state.players[ally];
    if (!(p.truces[ally] > state.turn)) continue;
    delete p.truces[ally]; delete q.truces[attacker];
    // the attacker breaks every agreement it had with the ally
    state.pacts = state.pacts.filter(y => !((y.a === attacker && y.b === ally) || (y.a === ally && y.b === attacker)));
    event(state, 'war', `${q.name} honours its defensive pact with ${state.players[defender].name} and goes to war with ${p.name}.`, [attacker, ally, defender]);
    return callAllies(state, attacker, defender);
  }
}
/** Open borders: in peace, a realm's units may not step into another major realm's land without them. */
export function closedTo(state: GameState, u: Unit, from: number, to: number, terr: Int32Array): boolean {
  const c = closedLand(state, u.owner, to, terr);
  return c !== undefined && !(terr[from] >= 0 && state.cities[terr[from]]?.owner === c);
}
/** Open borders: the realm whose land this is, if this realm may not enter it now (in peace, without open borders). */
export function closedLand(state: GameState, pid: number, tile: number, terr: Int32Array): number | undefined {
  const c = terr[tile] >= 0 ? state.cities[terr[tile]] : undefined;
  if (!c || c.owner === pid) return undefined;
  const me = state.players[pid], them = state.players[c.owner];
  if (!me || !them || me.wild || me.minor || them.wild || them.minor || atWar(state, pid, c.owner)) return undefined;
  return pactBetween(state, pid, c.owner, 'borders') ? undefined : c.owner;
}
