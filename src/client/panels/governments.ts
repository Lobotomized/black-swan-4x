// The client: the governments panel.
import { esc } from '../cards';
import { renderPanel } from '../sidepanel';
import { ui } from '../state';
import { drawTop } from '../topbar';

// ---------------- Governments
export type SlotK = 'military' | 'economic' | 'diplomatic' | 'wildcard';
export const SLOT_ORDER: SlotK[] = ['military', 'economic', 'diplomatic', 'wildcard'];
export const SLOT_WORD: Record<SlotK, string> = { military: 'Military', economic: 'Economic', diplomatic: 'Diplomatic', wildcard: 'Wildcard' };
export const SLOT_MARK: Record<SlotK, string> = { military: '⚔', economic: '⚖', diplomatic: '✉', wildcard: '★' };
/** The government shown: the one chosen this turn, or the one in power. */
export const govId = () => ui.pendingGov?.id ?? ui.view?.governments?.current ?? null;
export const govCards = () => ui.pendingGov?.cards ?? ui.view?.governments?.cards ?? [];
export function govSlots(id = govId()): Record<SlotK, number> {
  const gv = ui.view!.governments!, g = gv.governments.find(x => x.id === id);
  return g ? { ...g.slots, wildcard: g.slots.wildcard + gv.charter } : { military: 0, economic: 0, diplomatic: 0, wildcard: 0 };
}
export const slotTotal = (s: Record<SlotK, number>) => SLOT_ORDER.reduce((n, k) => n + s[k], 0);
/** Do these cards fit the slots (each in its kind, the rest in wildcards)? */
export function fits(cards: string[], slots = govSlots()): boolean {
  const deck = ui.view!.governments!.deck;
  let over = cards.filter(c => deck.find(d => d.id === c)?.wild).length;
  for (const k of ['military', 'economic', 'diplomatic'] as const) over += Math.max(0, cards.filter(c => { const d = deck.find(x => x.id === c); return d?.kind === k && !d.wild; }).length - slots[k]);
  return over <= slots.wildcard;
}
export const freeSlots = () => ui.view?.governments ? slotTotal(govSlots()) - govCards().length : 0;
/** Which slot each card sits in (its kind first, then a wildcard). */
export function seating(cards: string[], slots: Record<SlotK, number>): { kind: SlotK; card?: string }[] {
  const deck = ui.view!.governments!.deck, out: { kind: SlotK; card?: string }[] = [];
  const left = [...cards];
  for (const k of SLOT_ORDER.slice(0, 3)) for (let i = 0; i < slots[k]; i++) {
    const j = left.findIndex(c => { const d = deck.find(x => x.id === c); return d?.kind === k && !d.wild; });
    out.push({ kind: k, card: j >= 0 ? left.splice(j, 1)[0] : undefined });
  }
  for (let i = 0; i < slots.wildcard; i++) out.push({ kind: 'wildcard', card: left.shift() });
  return out;
}
export function setGov(next: { id?: string; cards: string[] }) {
  const gv = ui.view!.governments!;
  const same = (next.id ?? gv.current) === gv.current && next.cards.length === gv.cards.length && next.cards.every(c => gv.cards.includes(c));
  ui.pendingGov = same ? null : next;
  drawTop(); renderPanel();
}
/** Governments: the government in power, its slots and cards, every government, and the card deck. */
export function governmentPanel(): string {
  const v = ui.view!, gv = v.governments!;
  const id = govId(), g = gv.governments.find(x => x.id === id), cards = govCards(), slots = govSlots();
  const card = (cid: string) => gv.deck.find(d => d.id === cid)!;
  let h = `<h2>Government</h2>`;
  if (!g) h += `<p class="warn">You have no government yet. Take one below: its bonus holds while it rules, and its slots take policy cards.</p>`;
  else {
    h += `<div class="meta">${esc(g.name)}${ui.pendingGov?.id && ui.pendingGov.id !== gv.current ? ' (from the end of this turn)' : ''} · ${cards.length} of ${slotTotal(slots)} slots filled${gv.current && gv.changeIn ? ` · can change in ${gv.changeIn} ${gv.changeIn === 1 ? 'turn' : 'turns'}` : ''}</div>`;
    h += `<p><b>Bonus:</b> ${esc(g.text)}</p>`;
    h += `<ul class="slots">${seating(cards, slots).map(s => `<li class="slot ${s.kind}"><span class="slot-kind" title="${SLOT_WORD[s.kind]} slot">${SLOT_MARK[s.kind]} ${SLOT_WORD[s.kind]}</span>${s.card ? `<b>${esc(card(s.card).name)}</b> <span class="small">${esc(card(s.card).text)}</span> <button class="ink-btn small" data-unslot="${s.card}" ${ui.submitted ? 'disabled' : ''}>Remove</button>` : '<i class="muted">empty</i>'}</li>`).join('')}</ul>`;
    if (gv.charter) h += `<p class="muted small">${gv.charter} wildcard ${gv.charter === 1 ? 'slot comes' : 'slots come'} from your buildings.</p>`;
    if (ui.pendingGov) h += `<p class="small">Changes take hold when you end the turn. <button class="ink-btn small" id="gov-undo">Undo changes</button></p>`;
  }
  if (g) {
    h += `<h3>Policy cards</h3>`;
    for (const k of SLOT_ORDER) {
      const list = gv.deck.filter(d => k === 'wildcard' ? d.wild : d.kind === k && !d.wild);
      if (!list.length) continue;
      h += `<div class="branch"><h4>${SLOT_MARK[k]} ${k === 'wildcard' ? 'Great people (wildcard slots only)' : SLOT_WORD[k]}</h4><ul class="abilities">${list.map(d => {
        const inUse = cards.includes(d.id);
        const why = d.problem || (inUse ? '' : !fits([...cards, d.id]) ? 'no free slot' : '');
        const btn = inUse ? `<button class="ink-btn small" data-unslot="${d.id}" ${ui.submitted ? 'disabled' : ''}>Remove</button>` : `<button class="ink-btn small" data-slot="${d.id}" ${why || ui.submitted ? 'disabled' : ''} title="${esc(why)}">Slot</button>`;
        return `<li class="${d.problem ? 'muted' : ''}">${inUse ? '✓ ' : ''}<b>${esc(d.name)}</b>: ${esc(d.text)} ${d.problem ? `<span class="small">(${esc(d.problem)})</span>` : btn}</li>`;
      }).join('')}</ul></div>`;
    }
  }
  h += `<h3>Governments</h3><ul class="abilities">${gv.governments.map(x => {
    const cur = x.id === gv.current, chosen = ui.pendingGov?.id === x.id;
    const slotsTxt = SLOT_ORDER.filter(k => x.slots[k]).map(k => `${x.slots[k]} ${SLOT_MARK[k]}`).join(' ');
    const btn = cur ? '<span class="small">in power</span>' : chosen ? `<button class="ink-btn small" data-gov="">Cancel</button>` : x.problem ? `<span class="small muted">(${esc(x.problem)})</span>` : `<button class="ink-btn small" data-gov="${x.id}" ${ui.submitted ? 'disabled' : ''}>Take</button>`;
    return `<li class="${x.problem && !cur ? 'muted' : ''}">${cur ? '♔ ' : ''}<b>${esc(x.name)}</b> <span class="small" title="slots: military, economic, diplomatic, wildcard">${slotsTxt}</span>: ${esc(x.text)} ${btn}</li>`;
  }).join('')}</ul>`;
  const rivals = gv.rivals.filter(r => v.players[r.id]);
  if (rivals.length) h += `<p class="muted small">Rivals: ${rivals.map(r => `${esc(v.players[r.id].name)}: ${r.government ? esc(r.government) : 'no government'}`).join('; ')}.</p>`;
  h += `<details class="how"><summary>How governments work</summary><p>A government gives one bonus and a set of slots: military, economic, diplomatic, and wildcard (which take any card). Fill the slots with policy cards; a card's effect holds only while it sits in a slot. Swap cards any turn, for free. The government itself can change once every 5 turns, and a new one keeps the cards that still fit. Better governments and cards open as you make more discoveries; some buildings add a wildcard slot.</p></details>`;
  return h;
}
