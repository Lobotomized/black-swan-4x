// The client: what was found since the last look.
import type { PlayerView } from '../core/view';
import { DOES_NOTHING_ALONE, esc, knowledgeDoes } from './cards';
import { laneV, setLane } from './orders';
import { renderScreen, showAtlasCard, showScreenCard } from './screens';
import { renderPanel, turnLinks, wireTurnLinks } from './sidepanel';
import { $, topbar, ui } from './state';
import { drawTop } from './topbar';

/** What each seat's ponderings turned up and it has not looked at yet. Only opening the knowledge tree from the note clears it. */
export type Found = { kid: string; name: string; via: string; what: string; event: PlayerView['events'][number] };
export const unseenFound = new Map<number, Found[]>();
export function collectFound(v: PlayerView) {
  const list = unseenFound.get(v.me) ?? [];
  for (const e of v.events) {
    if (!e.players.includes(v.me)) continue;
    if (e.kind === 'unit' && (e.data?.reward || e.data?.waiting)) {
      if (!list.some(f => f.event.turn === e.turn && f.event.text === e.text && f.event.data?.unit === e.data?.unit))
        list.push({ kid: '', name: e.text, via: '', what: '', event: e });
      continue;
    }
    if (e.kind !== 'discovery' && e.kind !== 'tech' || String(e.data?.topic).startsWith('deal:')) continue;
    const kid = e.kind === 'discovery' && typeof e.data?.knowledge === 'string' ? e.data.knowledge : '';
    const name = kid ? v.knowledge.find(k => k.id === kid)?.name ?? v.atlas?.find(k => k.id === kid)?.name ?? kid : `Refined ${e.text.replace(/^.*? refined (.*?) by pondering.*$/, '$1')}`;
    const does = kid ? knowledgeDoes(v, kid) : [];
    if (!list.some(f => f.name === name)) list.push({ kid, name, via: String(e.data?.via ?? ''), what: kid ? (does.length ? does[0].text : DOES_NOTHING_ALONE) : '', event: e });
  }
  if (list.length) unseenFound.set(v.me, list);
}
export const foundPending = () => !!ui.view && !!unseenFound.get(ui.view.me)?.length;
/** The note: it stays (turn after turn) until it is clicked, which opens the knowledge tree on what was found. */
export function drawFoundNote() {
  const box = $('found-note'), list = ui.view ? unseenFound.get(ui.view.me) ?? [] : [];
  if (!list.length) { box.hidden = true; return; }
  box.innerHTML = `<h3>Research results</h3>${list.map(f => `<p><b>${esc(f.name)}</b>${f.via ? ` from pondering ${esc(f.via)}` : ''}${f.what ? `: ${esc(f.what)}` : ''}</p>${turnLinks(ui.view!, f.event, false)}`).join('')}<button class="ink-btn small" data-open-found>Open tree</button> <button class="ink-btn small" data-clear-found>Dismiss</button>`;
  const clear = () => { unseenFound.delete(ui.view!.me); box.hidden = true; drawTop(); };
  wireTurnLinks(box, clear);
  box.querySelector<HTMLButtonElement>('[data-open-found]')!.onclick = openFound;
  box.querySelector<HTMLButtonElement>('[data-clear-found]')!.onclick = clear;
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
  const discovery = list.find(f => f.kid);
  setLane(ui.view.knowledge.find(k => k.id === discovery?.kid)?.lane ?? (ui.view.noKnowledge ? ui.view.lanes[0].id : 'knowledge')); ui.openScreen = 'tree'; drawTop(); renderScreen();
  // show the (first) discovery found: its card, lit in the tree
  const kid = list.find(f => f.kid)?.kid;
  if (kid) { if (laneV().atlas && ui.treeTab === 'atlas' && laneV().atlas!.some(n => n.id === kid)) showAtlasCard(kid); else showScreenCard(`know:${kid}`); }
}
