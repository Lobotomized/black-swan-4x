// A mechanic: diplomacy. Split from engine.ts; engine.ts re-exports everything.
import { FOOD_PASSIVE } from '../base/effects';
import { event } from '../base/helpers';
import { atWar } from '../base/movement';
import { addPonder, grantKnowledge, knowledgeNeeds, knownResources, strictOrderOn } from '../base/pondering';
import { citiesOf } from '../base/world';
import { PACT_KINDS, PACT_NAME, PACT_TURNS, pactProblem, researchAgreementCost, signPact } from '../mech/civPacts';
import { type Deal, type DealRecord, type DealTerms, type DiploOrder, type GameState, type Mechanics, type Orders, PEACE_TURNS, type PactKind, type PlayerState } from '../types';

// ---------------------------------------------------------------- diplomacy (optional: peace, trade, lore)

export type DiploPart = 'peace' | 'trade' | 'lore';
export const diploOn = (state: GameState, part: DiploPart) => !!state.settings.mechanics?.[part as keyof Mechanics];
export const anyDiplomacy = (state: GameState) => diploOn(state, 'peace') || diploOn(state, 'trade') || diploOn(state, 'lore');
/** How long an offer stays open: it can be answered in the next two turns. */
export const DEAL_OPEN = 2;
/** After a peace ends, how long before a new one can be made. */
export const PEACE_COOLDOWN = 8;
export const MAX_OPEN_OFFERS = 3;
export function termsEmpty(t: DealTerms | undefined) {
  return !t || (!Object.values(t.resources ?? {}).some(n => n > 0) && !(t.knowledge ?? []).length);
}
/** Can `giver` hand these terms to `taker` right now? Returns the problem, or null. */
export function termsProblem(state: GameState, giver: number, taker: number, t: DealTerms | undefined): string | null {
  if (!t) return null;
  const g = state.players[giver], k = state.players[taker];
  const res = Object.entries(t.resources ?? {}).filter(([, n]) => n !== 0);
  if (res.length && !diploOn(state, 'trade')) return 'resource trade is off in this match';
  for (const [r, n] of res) {
    if (!Number.isInteger(n) || n < 0 || n > 999) return 'bad amount';
    if (!state.content.resources[r]) return 'unknown resource';
    if (!knownResources(state, g).includes(r)) return `${g.name} does not know ${state.content.resources[r].name}`;
    if (!knownResources(state, k).includes(r)) return `${k.name} does not know ${state.content.resources[r].name}`;
    if ((g.resources[r] ?? 0) < n) return `${g.name} holds too little ${state.content.resources[r].name}`;
  }
  const lore = t.knowledge ?? [];
  if (lore.length && !diploOn(state, 'lore')) return 'knowledge trade is off in this match';
  if (lore.length > 3 || new Set(lore).size !== lore.length) return 'too many discoveries';
  for (const id of lore) {
    if (!state.content.knowledge[id]) return 'unknown discovery';
    if (!g.known.includes(id)) return `${g.name} does not know that`;
    if (k.known.includes(id)) return `${k.name} already knows ${state.content.knowledge[id].name}`;
    // Learn in order: what it needs must be known already, or come in the same deal
    const missing = strictOrderOn(state) ? knowledgeNeeds(state, id).find(n => !k.known.includes(n) && !lore.includes(n)) : undefined;
    if (missing) return `${k.name} must know ${state.content.knowledge[missing].name} before ${state.content.knowledge[id].name}`;
  }
  return null;
}
/** Is this deal possible right now? Returns the problem, or null. */
export function dealProblem(state: GameState, d: Pick<Deal, 'from' | 'to' | 'peace' | 'give' | 'take'> & { pact?: PactKind }): string | null {
  const a = state.players[d.from], b = state.players[d.to];
  if (!a || !b || a.id === b.id || !a.alive || !b.alive) return 'no such realm';
  if (a.minor || b.minor) return 'city-states make no deals: give them gold instead';
  if (!anyDiplomacy(state)) return 'there is no diplomacy in this match';
  if (d.peace !== undefined) {
    if (!diploOn(state, 'peace')) return 'peace treaties are off in this match';
    if (!Number.isInteger(d.peace) || d.peace < PEACE_TURNS[0] || d.peace > PEACE_TURNS[1]) return `peace lasts ${PEACE_TURNS[0]}-${PEACE_TURNS[1]} turns`;
    if (!atWar(state, a.id, b.id)) return 'already at peace';
    if ((a.truceCooldown[b.id] ?? 0) > state.turn) return `a new peace can't be made before turn ${a.truceCooldown[b.id]}`;
  }
  if (d.pact !== undefined) { const why = pactProblem(state, a, b, d.pact, d.peace); if (why) return why; }
  if (!d.peace && !d.pact && termsEmpty(d.give) && termsEmpty(d.take)) return 'an empty offer';
  return termsProblem(state, a.id, b.id, d.give) ?? termsProblem(state, b.id, a.id, d.take);
}
export function addDeal(state: GameState, d: Pick<Deal, 'from' | 'to' | 'peace' | 'give' | 'take'> & { pact?: PactKind }): Deal {
  const deal: Deal = { id: state.nextId++, from: d.from, to: d.to, give: clean(d.give), take: clean(d.take), made: state.turn, expires: state.turn + DEAL_OPEN };
  if (d.peace) deal.peace = d.peace;
  if (d.pact) deal.pact = d.pact;
  (state.deals ??= []).push(deal);
  return deal;
}
export function clean(t: DealTerms | undefined): DealTerms {
  const out: DealTerms = {};
  const res = Object.fromEntries(Object.entries(t?.resources ?? {}).filter(([, n]) => n > 0).sort(([x], [y]) => x.localeCompare(y)));
  if (Object.keys(res).length) out.resources = res;
  if (t?.knowledge?.length) out.knowledge = [...t.knowledge];
  return out;
}
/** Plain words for a deal, from the offering side. */
export function dealText(state: GameState, d: Pick<Deal, 'from' | 'to' | 'peace' | 'give' | 'take'> & { pact?: PactKind }): string {
  const part = (t: DealTerms) => [
    ...Object.entries(t.resources ?? {}).map(([r, n]) => `${n} ${state.content.resources[r]?.name ?? r}`),
    ...(t.knowledge ?? []).map(k => state.content.knowledge[k]?.name ?? k),
  ].join(', ');
  const bits: string[] = [];
  if (d.peace) bits.push(`peace for ${d.peace} turns`);
  if (d.pact) bits.push(`${PACT_NAME[d.pact].toLowerCase()} for ${PACT_TURNS} turns${d.pact === 'research' && researchAgreementCost(state, d.from, d.to) ? ` (each pays ${researchAgreementCost(state, d.from, d.to)} gold)` : ''}`);
  if (!termsEmpty(d.give)) bits.push(`${state.players[d.from].name} gives ${part(d.give)}`);
  if (!termsEmpty(d.take)) bits.push(`${state.players[d.to].name} gives ${part(d.take)}`);
  return bits.join('; ');
}
/** Extra a realm gets on every resource it receives in a deal (tariff). */
export function tariffOf(state: GameState, p: PlayerState): number {
  let n = 0;
  for (const e of FOOD_PASSIVE(state, p.globalEffects, 'tariff')) if (e.action.kind === 'tariff') n += e.action.amount;
  for (const c of citiesOf(state, p.id)) for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b].effects, 'tariff')) if (e.action.kind === 'tariff') n += e.action.amount;
  return n;
}
export function receive(state: GameState, giver: PlayerState, taker: PlayerState, t: DealTerms) {
  const extra = tariffOf(state, taker);
  for (const [r, n] of Object.entries(t.resources ?? {})) {
    giver.resources[r] -= n;
    taker.resources[r] = (taker.resources[r] ?? 0) + n + extra;
  }
  let scholars = 0;
  for (const e of FOOD_PASSIVE(state, taker.globalEffects, 'scholars')) if (e.action.kind === 'scholars') scholars += e.action.amount;
  for (const k of t.knowledge ?? []) {
    grantKnowledge(state, taker, k, `deal:${giver.id}`);
    if (scholars) addPonder(state, taker, taker.ponderTopic, scholars);
  }
}
export function executeDeal(state: GameState, d: Deal) {
  const a = state.players[d.from], b = state.players[d.to];
  if (d.peace) {
    const until = state.turn + d.peace;
    a.truces[b.id] = until; b.truces[a.id] = until;
    a.truceCooldown[b.id] = b.truceCooldown[a.id] = until + PEACE_COOLDOWN;
  }
  receive(state, a, b, d.give);
  receive(state, b, a, d.take);
  if (d.pact) signPact(state, a, b, d.pact);
  event(state, 'deal', `${a.name} and ${b.name} agreed: ${dealText(state, d)}.`, [], undefined, { deal: d.id, from: a.id, to: b.id });
}
/** Keep only well-formed diplomacy orders (from the network). */
export function cleanDiplomacy(x: unknown): DiploOrder[] {
  if (!Array.isArray(x)) return [];
  const int = (n: unknown) => (typeof n === 'number' && Number.isInteger(n) ? n : undefined);
  const terms = (t: unknown): DealTerms => {
    const o = (t && typeof t === 'object' ? t : {}) as Record<string, unknown>;
    const res: Record<string, number> = {};
    if (o.resources && typeof o.resources === 'object') for (const [k, v] of Object.entries(o.resources as Record<string, unknown>)) { const n = int(v); if (n !== undefined) res[k] = n; }
    const lore = Array.isArray(o.knowledge) ? o.knowledge.filter((k): k is string => typeof k === 'string').slice(0, 3) : [];
    return { resources: res, knowledge: lore };
  };
  const out: DiploOrder[] = [];
  for (const raw of x.slice(0, 12)) {
    if (!raw || typeof raw !== 'object') continue;
    const o = raw as Record<string, unknown>;
    if ((o.kind === 'accept' || o.kind === 'decline') && int(o.deal) !== undefined) out.push({ kind: o.kind, deal: int(o.deal)! });
    else if (o.kind === 'offer' && int(o.to) !== undefined) {
      const pact = typeof o.pact === 'string' && ([...PACT_KINDS, 'alliance'] as string[]).includes(o.pact) ? o.pact as PactKind : undefined;
      out.push({ kind: 'offer', to: int(o.to)!, peace: int(o.peace), ...(pact ? { pact } : {}), give: terms(o.give), take: terms(o.take) });
    }
  }
  return out;
}
export const DEAL_LOG_MAX = 80;
export function logDeal(state: GameState, d: Deal, outcome: DealRecord['outcome'], why?: string) {
  const rec: DealRecord = { id: d.id, from: d.from, to: d.to, text: dealText(state, d), made: d.made, closed: state.turn, outcome };
  if (why) rec.why = why;
  const log = (state.dealLog ??= []);
  log.push(rec);
  if (log.length > DEAL_LOG_MAX) log.splice(0, log.length - DEAL_LOG_MAX);
}
/** Answers first (only to offers made in earlier turns), then new offers; lapsed offers are dropped. */
export function resolveDiplomacy(state: GameState, byPlayer: Map<number, Orders>) {
  if (!anyDiplomacy(state)) return;
  const deals = (state.deals ??= []);
  for (const [pid, o] of byPlayer) {
    for (const x of o.diplomacy ?? []) {
      if (x.kind === 'offer') continue;
      const i = deals.findIndex(d => d.id === x.deal && d.to === pid && d.made < state.turn);
      if (i < 0) continue;
      const d = deals[i];
      deals.splice(i, 1);
      const a = state.players[d.from], b = state.players[d.to];
      if (x.kind === 'decline') { logDeal(state, d, 'declined'); event(state, 'declined', `${b.name} turned down ${a.name}'s offer (${dealText(state, d)}).`, [a.id, b.id]); continue; }
      const why = dealProblem(state, d);
      if (why) { logDeal(state, d, 'fell through', why); event(state, 'declined', `The deal between ${a.name} and ${b.name} fell through: ${why}.`, [a.id, b.id]); continue; }
      logDeal(state, d, 'accepted');
      executeDeal(state, d);
    }
  }
  for (const d of deals) if (!(d.expires > state.turn - 1 && state.players[d.from].alive && state.players[d.to].alive)) logDeal(state, d, 'lapsed');
  state.deals = deals.filter(d => d.expires > state.turn - 1 && state.players[d.from].alive && state.players[d.to].alive);
  for (const [pid, o] of byPlayer) {
    for (const x of o.diplomacy ?? []) {
      if (x.kind !== 'offer') continue;
      if (state.deals.filter(d => d.from === pid).length >= MAX_OPEN_OFFERS) break;
      const d = { from: pid, to: x.to, peace: x.peace, pact: x.pact, give: x.give ?? {}, take: x.take ?? {} };
      if (state.deals.some(e => e.from === pid && e.to === x.to && e.made === state.turn)) continue; // one offer per realm per turn
      if (dealProblem(state, d)) continue;
      addDeal(state, d);
      event(state, 'offer', `${state.players[pid].name} offers ${state.players[x.to].name}: ${dealText(state, d)}.`, [pid, x.to]);
    }
  }
}
