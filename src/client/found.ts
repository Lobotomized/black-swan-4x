// The client: what was found since the last look.
import type { PlayerView } from '../core/view';
import { DOES_NOTHING_ALONE, esc, knowledgeDoes } from './cards';
import { laneV, setLane } from './orders';
import { renderScreen, showAtlasCard, showScreenCard } from './screens';
import { renderPanel } from './sidepanel';
import { $, topbar, ui } from './state';
import { drawTop } from './topbar';

/** What each seat's ponderings turned up and it has not looked at yet. Only opening the knowledge tree from the note clears it. */
export type Found = { kid: string; name: string; via: string; what: string };
export const unseenFound = new Map<number, Found[]>();
export function collectFound(v: PlayerView) {
  const list = unseenFound.get(v.me) ?? [];
  for (const e of v.events) {
    if ((e.kind !== 'discovery' && e.kind !== 'tech') || !e.players.includes(v.me) || typeof e.data?.via !== 'string') continue;
    const kid = e.kind === 'discovery' && typeof e.data?.knowledge === 'string' ? e.data.knowledge : '';
    const name = kid ? v.knowledge.find(k => k.id === kid)?.name ?? v.atlas?.find(k => k.id === kid)?.name ?? kid : `Refined ${e.text.replace(/^.*? refined (.*?) by pondering.*$/, '$1')}`;
    const does = kid ? knowledgeDoes(v, kid) : [];
    if (!list.some(f => f.name === name)) list.push({ kid, name, via: String(e.data.via), what: kid ? (does.length ? does[0].text : DOES_NOTHING_ALONE) : '' });
  }
  if (list.length) unseenFound.set(v.me, list);
}
export const foundPending = () => !!ui.view && !!unseenFound.get(ui.view.me)?.length;
/** The note: it stays (turn after turn) until it is clicked, which opens the knowledge tree on what was found. */
export function drawFoundNote() {
  const box = $('found-note'), list = ui.view ? unseenFound.get(ui.view.me) ?? [] : [];
  if (!list.length) { box.hidden = true; return; }
  box.innerHTML = `<h3>∴ ${list.length === 1 ? 'A discovery' : `${list.length} discoveries`}</h3>${list.map(f => `<p><b>${esc(f.name)}</b> <span class="via">from pondering ${esc(f.via)}</span>.${f.what ? ` ${esc(f.what)}` : ''}</p>`).join('')}<p class="go">Open the knowledge tree to see ${list.length === 1 ? 'it' : 'them'} →</p>`;
  box.hidden = false;
  // just under the top bar (it wraps to more rows on a phone), never over its buttons
  box.style.top = `${Math.round(topbar.getBoundingClientRect().bottom + 8)}px`;
}
export function openFound() {
  if (!ui.view) return;
  const list = unseenFound.get(ui.view.me) ?? [];
  unseenFound.delete(ui.view.me);
  $('found-note').hidden = true;
  ui.selection = null; renderPanel();
  setLane('knowledge'); ui.openScreen = 'tree'; drawTop(); renderScreen();
  // show the (first) discovery found: its card, lit in the tree
  const kid = list.find(f => f.kid)?.kid;
  if (kid) { if (laneV().atlas && ui.treeTab === 'atlas' && laneV().atlas!.some(n => n.id === kid)) showAtlasCard(kid); else showScreenCard(`know:${kid}`); }
}
