// A mechanic: governments. Split from engine.ts; engine.ts re-exports everything.
import { FOOD_PASSIVE } from '../base/effects';
import { event, mechanicOn } from '../base/helpers';
import { citiesOf } from '../base/world';
import { defineMechanic } from '../rules';
import { GOVERNMENT_COOLDOWN, type GameState, type PlayerState, type SlotKind } from '../types';

// ---------------------------------------------------------------- Governments
// A realm takes a government (its bonus, and its slots) and fills the slots with policy cards: a card sits in a
// slot of its kind or in a wildcard slot. Cards may be swapped every turn, for free; the government may change
// once every GOVERNMENT_COOLDOWN turns. What sits in power and in the slots is in p.globalEffects while it holds.
export const governmentsOn = (state: GameState) => mechanicOn(state, 'governments') && !!state.content.governments;
/** Wildcard slots the realm's buildings add (the charter verb). */
export function charterSlots(state: GameState, p: PlayerState): number {
  let n = 0;
  for (const c of citiesOf(state, p.id)) for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b]?.effects ?? [], 'charter')) if (e.action.kind === 'charter') n += e.action.amount;
  return n;
}
/** The slots the realm has now (none without a government). */
export function slotsOf(state: GameState, p: PlayerState, govId = p.government): Record<SlotKind, number> {
  const g = govId ? state.content.governments?.governments[govId] : undefined;
  if (!g) return { military: 0, economic: 0, diplomatic: 0, wildcard: 0 };
  return { ...g.slots, wildcard: g.slots.wildcard + charterSlots(state, p) };
}
/** Do these cards fit these slots (each in a slot of its kind, the rest in wildcards)? */
export function cardsFit(state: GameState, slots: Record<SlotKind, number>, cards: string[]): boolean {
  const cc = state.content.governments!.cards;
  // Civ 6 governments: a great-person card fits a wildcard slot only
  let over = cards.filter(c => cc[c]?.wild).length;
  for (const k of ['military', 'economic', 'diplomatic'] as const) over += Math.max(0, cards.filter(c => cc[c]?.kind === k && !cc[c]?.wild).length - slots[k]);
  return over <= slots.wildcard;
}
/** Why this realm can't take this government now; '' if it can. */
export function governmentProblem(state: GameState, p: PlayerState, id: string): string {
  const g = state.content.governments?.governments[id];
  if (!governmentsOn(state) || !g) return 'unknown';
  if (p.government === id) return 'in power';
  if (p.known.length < g.minKnown) return `opens after ${g.minKnown} discoveries`;
  if (g.civic && !p.known.includes(g.civic)) return `needs ${state.content.knowledge[g.civic]?.name ?? 'its civic'}`;
  const wait = p.government && p.governedSince !== undefined ? p.governedSince + GOVERNMENT_COOLDOWN - state.turn : 0;
  if (wait > 0) return `the government can change again in ${wait} ${wait === 1 ? 'turn' : 'turns'}`;
  return '';
}
/** Why this realm can't slot this card; '' if it can (room in the slots is checked apart). */
export function cardProblem(state: GameState, p: PlayerState, id: string): string {
  const c = state.content.governments?.cards[id];
  if (!governmentsOn(state) || !c) return 'unknown';
  if (!p.government) return 'take a government first';
  if (p.known.length < c.minKnown) return `opens after ${c.minKnown} discoveries`;
  if (c.civic && !p.known.includes(c.civic)) return `needs ${state.content.knowledge[c.civic]?.name ?? 'its civic'}`;
  return '';
}
/** The cards kept from this wish: allowed ones, in order, while they fit the slots. */
export function fitCards(state: GameState, p: PlayerState, wish: string[], govId = p.government): string[] {
  const slots = slotsOf(state, p, govId), out: string[] = [];
  const save = p.government; p.government = govId;
  for (const c of wish) if (!out.includes(c) && !cardProblem(state, p, c) && cardsFit(state, slots, [...out, c])) out.push(c);
  p.government = save;
  return out;
}
export const dropEffect = (p: PlayerState, e: string | undefined) => { const i = e ? p.globalEffects.indexOf(e) : -1; if (i >= 0) p.globalEffects.splice(i, 1); };
/** Take a government and/or set the cards; and keep the cards within the slots (a lost charter city shrinks them). */
export function applyGovernment(state: GameState, p: PlayerState, o?: { id?: string; cards?: string[] }) {
  const gc = state.content.governments!;
  const oldGov = p.government, oldCards = [...(p.cards ?? [])];
  let gov = oldGov;
  if (o?.id && o.id !== oldGov && !governmentProblem(state, p, o.id)) gov = o.id;
  const cards = fitCards(state, p, o?.cards ?? oldCards, gov);
  if (gov === oldGov && cards.length === oldCards.length && cards.every((c, i) => c === oldCards[i])) return;
  dropEffect(p, oldGov ? gc.governments[oldGov]?.effect : undefined);
  for (const c of oldCards) dropEffect(p, gc.cards[c]?.effect);
  if (gov !== oldGov) { p.government = gov; p.governedSince = state.turn; event(state, 'government', `${p.name} took up ${gc.governments[gov!].name}.`, [], undefined, { government: gov }); }
  p.cards = cards;
  if (gov) p.globalEffects.push(gc.governments[gov].effect);
  for (const c of cards) p.globalEffects.push(gc.cards[c].effect);
  const added = cards.filter(c => !oldCards.includes(c));
  if (added.length && gov === oldGov) event(state, 'government', `${p.name} slotted ${added.map(c => gc.cards[c].name).join(', ')}.`, [p.id], undefined, { cards: added });
}
// take a government, swap cards; every realm's cards stay within its slots
defineMechanic({ id: 'governments', on: governmentsOn, hooks: { choices: { order: 600, run: (state, byPlayer) => { for (const p of state.players) if (p.alive && !p.wild && (p.government || byPlayer.get(p.id)?.government)) applyGovernment(state, p, byPlayer.get(p.id)?.government); } } } });
