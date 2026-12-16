// Chronicle (start menu look): a scrolling, illuminated history of the match that you can open at any time from the
// Chronicle button (on a phone, in the Menu). Each turn's news is written into the match's book as it comes, so the
// whole match can be read back: books of ten years, each opening with a painted initial, a red rubric for every year,
// and small marks in the margin for cities, battles, discoveries, wonders and the fall of realms. With Knowledge
// vignettes on, a discovery carries its vignette; with Wonder illustrations on, a wonder carries its engraving; with
// Event pages on, each page's miniature stands at its year. The book is kept in the browser for the last few matches.
// A look only: it is read from the view and changes nothing in play. Off: nothing is kept, and there is no button.
import type { GameEvent } from '../core/types';
import type { PlayerView } from '../core/view';
import { esc } from './cards';
import { lookOn } from './looks';
import { pageMiniature, pagesOf, showPage } from './eventPages';
import { knowledgeVignette } from './vignettes';
import { wonderEngraving } from './wonderArt';

export interface Entry {
  /** turn, kind, text */
  t: number; k: string; x: string;
  /** a discovery's id, name, kind and tree (for its vignette) */
  d?: { id: string; n: string; kind: string; lane?: string };
  /** a wonder's name, and the colour of the realm that raised it */
  w?: { n: string; c: string };
}
/** News too small for a chronicle. */
const SKIP = new Set(['stalled', 'orders', 'thought', 'exhausting', 'upkeep', 'march']);
const KEY = 'blackswan.chronicle';
const MAX = 2500;
const books = new Map<string, Entry[]>();
const keyOf = (v: PlayerView) => `${v.seed}:${v.me}`;
function load(k: string): Entry[] {
  if (books.has(k)) return books.get(k)!;
  let got: Entry[] = [];
  try { got = (typeof localStorage === 'undefined' ? {} : JSON.parse(localStorage.getItem(KEY) ?? '{}'))[k] ?? []; } catch { /* none kept */ }
  books.set(k, got);
  return got;
}
function save(k: string, list: Entry[]) {
  books.set(k, list);
  if (typeof localStorage === 'undefined') return;
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Entry[]>;
    delete all[k]; all[k] = list;
    const keys = Object.keys(all);
    for (const old of keys.slice(0, Math.max(0, keys.length - 6))) delete all[old]; // the last few matches only
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch { /* the book stays for this visit */ }
}

/** The book of this match so far, for this player (Off: empty). */
export function chronicleOf(v: PlayerView): Entry[] { return lookOn('chronicle', v) ? load(keyOf(v)) : []; }

function entryOf(v: PlayerView, e: GameEvent): Entry {
  const out: Entry = { t: e.turn, k: e.kind, x: e.text };
  const kid = e.kind === 'discovery' && typeof e.data?.knowledge === 'string' ? e.data.knowledge : '';
  const k = kid ? v.knowledge.find(x => x.id === kid) : undefined;
  if (k) out.d = { id: k.id, n: k.name, kind: k.kind, ...(k.lane && k.lane !== 'knowledge' ? { lane: k.lane } : {}) };
  const w = e.kind === 'building' ? /^(.*) raised a wonder: (.*), in (.*)\.$/.exec(e.text) : null;
  if (w) out.w = { n: w[2], c: v.players.find(p => p.name === w[1])?.color ?? '#8c2b1e' };
  return out;
}
/** Writes this view's news into the match's book (each line once). Returns how many lines were added. */
export function recordChronicle(v: PlayerView): number {
  if (!lookOn('chronicle', v)) return 0;
  const k = keyOf(v), list = [...load(k)];
  const has = new Set(list.map(e => `${e.t}|${e.k}|${e.x}`));
  let added = 0;
  // opened in the middle of a match (a saved game): what is already known is written in first
  if (!list.length && v.turn > 1) {
    for (const kn of [...v.knowledge].sort((a, b) => a.turn - b.turn)) {
      const e: Entry = { t: kn.turn, k: 'discovery', x: `${v.players[v.me].name} discovered ${kn.name}.`, d: { id: kn.id, n: kn.name, kind: kn.kind, ...(kn.lane && kn.lane !== 'knowledge' ? { lane: kn.lane } : {}) } };
      list.push(e); has.add(`${e.t}|${e.k}|${e.x}`); added++;
    }
  }
  for (const e of v.events) {
    if (SKIP.has(e.kind) || !e.text) continue;
    const key = `${e.turn}|${e.kind}|${e.text}`;
    if (has.has(key)) continue;
    has.add(key); list.push(entryOf(v, e)); added++;
  }
  if (!added) return 0;
  list.sort((a, b) => a.t - b.t);
  save(k, list.slice(-MAX));
  return added;
}

// ---------------------------------------------------------------- marks in the margin (16 × 16)
const MARK: Record<string, string> = {
  city: '<path d="M3 15 V7 H2 V4 H4 V5.5 H6 V4 H8 V7 H7 V15 Z M8 15 V9 H14 V15 Z"/><path class="cm-g" d="M10 15 V12 Q11 11 12 12 V15 Z"/>',
  war: '<path d="M2 14 L11 3 l2 -.6 l-.6 2 L3.4 15.4 Z M14 14 L5 3 l-2 -.6 l.6 2 L12.6 15.4 Z"/>',
  discovery: '<path d="M13 1.5 C8 3 4.6 7.4 4 13 L5.4 13 C6 9.4 8 6.8 10.6 5.4 C8.6 7.4 7.4 9.4 6.8 11.4 C10.6 10 13 6.4 13 1.5 Z"/><path class="cm-g" d="M2 15 L4.4 12.4"/>',
  wonder: '<path d="M6 15 L7 4 L8 2 L9 4 L10 15 Z M4 15 H12 V13.6 H4 Z"/><path class="cm-g" d="M7 4 L8 2 L9 4 Z"/>',
  fall: '<path d="M2 13 L1.6 6 L5 8.6 L8 4 L11 8.6 L14.4 6 L14 13 Z" transform="rotate(16 8 9)"/>',
  peace: '<path d="M2 9 Q5 5 8 8 Q11 5 14 9 Q11 13 8 10 Q5 13 2 9 Z"/>',
  build: '<path d="M2 15 V8 L8 3 L14 8 V15 Z"/><path class="cm-g" d="M6.6 15 V11 H9.4 V15 Z"/>',
  unit: '<circle cx="8" cy="4.4" r="2.4"/><path d="M4 15 Q4 8 8 8 Q12 8 12 15 Z"/>',
  season: '<path d="M8 2 C12 4 13 9 8 14 C3 9 4 4 8 2 Z"/>',
  other: '<circle cx="8" cy="8" r="2.6"/>',
};
function markOf(e: Entry): string {
  if (e.w) return 'wonder';
  if (e.k === 'city' || e.k === 'growth') return 'city';
  if (e.k === 'combat' || e.k === 'siege' || e.k === 'war' || e.k === 'capture' || e.k === 'razed') return /is no more/.test(e.x) ? 'fall' : 'war';
  if (e.k === 'discovery' || e.k === 'tech' || e.k === 'great') return 'discovery';
  if (e.k === 'peace' || e.k === 'deal' || e.k === 'truce' || e.k === 'trade') return 'peace';
  if (e.k === 'building') return 'build';
  if (e.k === 'unit') return 'unit';
  if (e.k === 'season') return 'season';
  if (e.k === 'victory' || /is no more/.test(e.x)) return 'fall';
  return 'other';
}
const ROMAN = (n: number) => { const t: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]; let s = ''; for (const [v, r] of t) while (n >= v) { s += r; n -= v; } return s; };
const PER_BOOK = 10;

/** The chronicle's pages: the realm's title, then one book for every ten years. */
export function chronicleHTML(v: PlayerView): string {
  const list = chronicleOf(v), me = v.players[v.me];
  const vig = lookOn('vignettes', v), wart = lookOn('wonderArt', v);
  const pages = pagesOf(v);
  const shownWonders = new Set<string>();
  const books = new Map<number, Entry[]>();
  for (const e of list) { const b = Math.floor((Math.max(1, e.t) - 1) / PER_BOOK); (books.get(b) ?? books.set(b, []).get(b)!).push(e); }
  const head = `<header class="chr-head"><div class="chr-kicker">Here beginneth</div><h1>The Chronicle of ${esc(me?.name ?? 'the Realm')}</h1><div class="chr-sub">as it was set down, year by year, by the scribes of the court</div></header>`;
  if (!list.length) return `${head}<p class="chr-empty">The scribes have written nothing yet. Each year's news is set down here as it comes.</p>`;
  const body = [...books.keys()].sort((a, b) => a - b).map(b => {
    const entries = books.get(b)!, from = b * PER_BOOK + 1, to = from + PER_BOOK - 1;
    const years = new Map<number, Entry[]>();
    for (const e of entries) (years.get(e.t) ?? years.set(e.t, []).get(e.t)!).push(e);
    let first = true;
    const yearHTML = [...years.keys()].sort((a, c) => a - c).map(t => {
      const lines = years.get(t)!.map(e => {
        const mark = markOf(e);
        let art = '';
        if (e.d && vig) art = `<span class="chr-vig">${knowledgeVignette(e.d.n, e.d.kind, e.d.lane)}</span>`;
        if (e.w && wart && !shownWonders.has(e.w.n)) { shownWonders.add(e.w.n); art = `<figure class="chr-plate">${wonderEngraving(e.w.n, e.w.c, t)}<figcaption>${esc(e.w.n)}</figcaption></figure>`; }
        // the long account of how the world was made folds away under its own line
        if (e.k === 'world') return `<details class="chr-world"><summary>How this world was made</summary><p>${esc(e.x)}</p></details>`;
        let text = esc(e.x);
        // the first line of a book opens with a painted initial
        if (first) { first = false; text = `<span class="chr-initial" aria-hidden="true">${esc(e.x.charAt(0))}</span><span class="sr-only">${esc(e.x.charAt(0))}</span>${esc(e.x.slice(1))}`; }
        return `<p class="chr-line m-${mark}"><svg class="chr-mark" viewBox="0 0 16 16" aria-hidden="true">${MARK[mark]}</svg>${art}${text}</p>`;
      }).join('');
      const minis = pages.filter(p => p.turn === t).map(p => `<figure class="chr-page" data-chr-page="${pages.indexOf(p)}">${pageMiniature(p, v)}<figcaption>${esc(p.title)}</figcaption></figure>`).join('');
      return `<section class="chr-year"><h3 class="chr-rubric">The ${ordinal(t)} year</h3>${minis}${lines}</section>`;
    }).join('');
    return `<article class="chr-book"><h2><span>Book ${ROMAN(b + 1)}</span><small>the years ${from} to ${to}</small></h2>${yearHTML}</article>`;
  }).join('<div class="chr-flourish" aria-hidden="true">❦</div>');
  return head + body + `<div class="chr-foot">${v.winner === null ? 'And the chronicle goes on' : 'Here endeth the chronicle'}</div>`;
}
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

/** The chronicle over the map, opened at its latest year. Close with the button, Esc, or a tap outside the scroll. */
export function openChronicle(v: PlayerView) {
  closeChronicle();
  const el = document.createElement('div');
  el.className = 'chronicle';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Chronicle');
  el.innerHTML = `<div class="chr-scroll"><div class="chr-rod top" aria-hidden="true"></div><div class="chr-sheet" tabindex="0">${chronicleHTML(v)}</div><div class="chr-rod bottom" aria-hidden="true"></div><button class="chr-close" aria-label="Close the chronicle">×</button></div>`;
  (document.getElementById('app') ?? document.body).appendChild(el);
  const sheet = el.querySelector<HTMLElement>('.chr-sheet')!;
  // an event page's miniature opens its page
  const pages = pagesOf(v);
  el.querySelectorAll<HTMLElement>('[data-chr-page]').forEach(f => { const p = pages[Number(f.dataset.chrPage)]; if (p) f.onclick = () => showPage(p, v, true); });
  sheet.scrollTop = sheet.scrollHeight;
  sheet.focus({ preventScroll: true });
  const close = () => closeChronicle();
  el.querySelector<HTMLButtonElement>('.chr-close')!.onclick = close;
  el.addEventListener('click', e => { if (e.target === el) close(); });
  key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.event-page')) { e.preventDefault(); close(); } };
  document.addEventListener('keydown', key);
}
let key: ((e: KeyboardEvent) => void) | null = null;
export function closeChronicle() {
  document.querySelectorAll('.chronicle').forEach(n => n.remove());
  if (key) { document.removeEventListener('keydown', key); key = null; }
}
export const chronicleOpen = () => !!document.querySelector('.chronicle');
