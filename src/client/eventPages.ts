// Event pages (start menu look): the great moments of a match each get a short illuminated page with a painted
// miniature: your first city, your first battle with each rival, every wonder raised, your first city taken and the
// fall of a realm. The pages are kept for the match and gathered into the victory screen at its end.
// A look only: the pages are read from the view and change nothing in play. Off: nothing is kept or shown.
import type { GameEvent } from '../core/types';
import type { PlayerView } from '../core/view';
import { buildingPicture } from './buildingArt';
import { esc } from './cards';
import { lookOn } from './looks';
import { wonderEngraving } from './wonderArt';

export type PageKind = 'founding' | 'war' | 'wonder' | 'conquest' | 'fall';
export interface EventPage {
  kind: PageKind; turn: number; title: string; text: string;
  /** what it is about: a city's name, a rival's id, a wonder's name (each page is written once) */
  about: string;
  /** the colours of the miniature: the realm it is about, and the other side */
  color: string; other?: string;
  /** a wonder's building id, for its picture */
  building?: string;
  seed: number;
}

const KEY = 'blackswan.eventPages';
const book = new Map<string, EventPage[]>();
const keyOf = (v: PlayerView) => `${v.seed}:${v.me}`;
function load(k: string): EventPage[] {
  if (book.has(k)) return book.get(k)!;
  let got: EventPage[] = [];
  try { got = (typeof localStorage === 'undefined' ? {} : JSON.parse(localStorage.getItem(KEY) ?? '{}'))[k] ?? []; } catch { /* none kept */ }
  book.set(k, got);
  return got;
}
function save(k: string, pages: EventPage[]) {
  book.set(k, pages);
  if (typeof localStorage === 'undefined') return;
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, EventPage[]>;
    delete all[k]; all[k] = pages;
    const keys = Object.keys(all);
    for (const old of keys.slice(0, Math.max(0, keys.length - 8))) delete all[old]; // the last few matches only
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch { /* the pages stay for this visit */ }
}
/** The pages written so far in this match, for this player. */
export function pagesOf(v: PlayerView): EventPage[] { return lookOn('eventPages', v) ? load(keyOf(v)) : []; }

const ORDINAL = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const year = (n: number) => `In the ${ORDINAL(Math.max(1, n))} year of the reckoning`;
const WILD = 'the Wilds';

/** New pages for what this view shows, written into the match's book. Returns the new ones, to be shown. */
export function writePages(v: PlayerView): EventPage[] {
  if (!lookOn('eventPages', v)) return [];
  const k = keyOf(v), pages = [...load(k)], fresh: EventPage[] = [];
  const has = (kind: PageKind, about: string) => pages.some(p => p.kind === kind && p.about === about);
  const me = v.players[v.me];
  const add = (p: Omit<EventPage, 'seed' | 'turn'> & { turn?: number }) => { if (has(p.kind, p.about)) return; const page = { seed: (v.seed + pages.length * 7919) >>> 0, turn: p.turn ?? v.turn, ...p }; pages.push(page); fresh.push(page); };
  const evs: GameEvent[] = v.events;
  // the first city: at the start of the match, or when a settler founds it
  const mine = v.cities.filter(c => c.mine);
  if (!has('founding', 'first') && mine.length) {
    const founded = evs.find(e => e.kind === 'city' && mine.some(c => c.id === e.data?.city));
    const first = founded ? mine.find(c => c.id === founded.data?.city)! : mine.find(c => c.capital) ?? mine[0];
    if (founded || v.turn <= 1) add({ kind: 'founding', about: 'first', title: `The Founding of ${first.name}`, text: `${year(v.turn)}, ${me.name} raised its first walls at ${first.name}, and the chronicle of a realm began.`, color: me.color });
  }
  for (const e of evs) {
    // the first battle with each rival realm (the Wilds' monsters are not a war)
    if ((e.kind === 'combat' || e.kind === 'siege') && e.players.includes(v.me)) {
      for (const id of e.players) {
        const r = v.players[id];
        if (id === v.me || !r || r.name === WILD) continue;
        add({ kind: 'war', about: String(id), title: `War with ${r.name}`, text: `${year(e.turn)}, the hosts of ${me.name} and ${r.name} first met in battle, and the peace between them was broken.`, color: me.color, other: r.color });
      }
    }
    // a wonder raised, by anyone (everyone is told)
    const w = e.kind === 'building' ? /^(.*) raised a wonder: (.*), in (.*)\.$/.exec(e.text) : null;
    if (w) {
      const [, realm, name, city] = w;
      const who = v.players.find(p => p.name === realm);
      const bid = Object.keys(v.buildings).find(id => v.buildings[id].name === name);
      add({ kind: 'wonder', about: name, title: `${name} Rises`, text: `${year(e.turn)}, ${realm === me.name ? 'your realm' : realm} raised ${name} in ${city}, a wonder of the age${realm === me.name ? '' : ', and all the world took note'}.`, color: who?.color ?? me.color, ...(bid ? { building: bid } : {}) });
    }
    // the first city you take by the sword
    if (e.kind === 'siege' && / was captured\./.test(e.text) && typeof e.data?.city === 'number') {
      const c = v.cities.find(x => x.id === e.data!.city && x.mine);
      const from = e.players.find(id => id !== v.me);
      if (c) add({ kind: 'conquest', about: 'first', title: `${c.name} Taken`, text: `${year(e.turn)}, ${c.name} fell to the armies of ${me.name}, the first city it won by the sword.`, color: me.color, other: from !== undefined ? v.players[from]?.color : undefined });
    }
  }
  // the fall of a realm (not yours: that has its own screen)
  for (const r of v.players) {
    if (r.id === v.me || r.alive || r.name === WILD) continue;
    const told = evs.find(e => e.text.includes(`${r.name} is no more`));
    if (told) add({ kind: 'fall', about: String(r.id), title: `The Fall of ${r.name}`, text: `${year(told.turn)}, ${r.name} was no more. Its banners were furled, and its name passed into the chronicle.`, color: r.color });
  }
  if (fresh.length) save(k, pages);
  return fresh;
}

// ---------------------------------------------------------------- the miniatures (120 × 72)
function rnd(seed: number) { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x6d2b79f5) >>> 0; s ^= s >>> 13; return (s >>> 0) / 4294967296; }; }
const f = (n: number) => n.toFixed(1);
const banner = (x: number, y: number, color: string, h = 22, flip = false) => {
  const d = flip ? -1 : 1;
  return `<path class="ep-l" d="M${x} ${y} V${y - h}"/><path class="ep-flag" style="fill:${color}" d="M${x} ${y - h} h${11 * d} l${-3 * d} 3.6 l${3 * d} 3.6 h${-11 * d} Z"/>`;
};
function hills(r: () => number, dark = false) {
  const y1 = 50 + r() * 4, y2 = 54 + r() * 4;
  return `<path class="ep-hill${dark ? ' dark' : ''}" d="M0 ${f(y1)} Q30 ${f(y1 - 8 - r() * 6)} 60 ${f(y1 - 1)} T120 ${f(y1 - 4)} V72 H0 Z"/><path class="ep-field${dark ? ' dark' : ''}" d="M0 ${f(y2 + 4)} Q40 ${f(y2 - 4)} 80 ${f(y2 + 2)} T120 ${f(y2)} V72 H0 Z"/><path class="ep-hatch" d="M8 66 l6 -2 M22 68 l7 -2 M90 67 l6 -2 M104 65 l7 -2 M60 69 l6 -2"/>`;
}
const town = (cx: number, color: string, broken = false) =>
  `<path class="ep-wall" d="M${cx - 26} 58 V46 h4 v-3 h4 v3 h4 v-3 h4 v3 h${broken ? '4 l3 5 l3 -4 l2 4' : '16'} v-3 h4 v3 h4 v-3 h4 v3 h4 V58 Z"/>` +
  `<path class="ep-wall" d="M${cx - 30} 58 V38 h8 V58 Z M${cx + 22} 58 V38 h8 V58 Z"/><path class="ep-roof" d="M${cx - 31.5} 38 l5.5 -7 l5.5 7 Z M${cx + 20.5} 38 l5.5 -7 l5.5 7 Z"/>` +
  `<path class="ep-wall" d="M${cx - 7} 46 V30 h14 V46 Z"/><path class="ep-roof" d="M${cx - 9} 30 l9 -9 l9 9 Z"/><path class="ep-gate" d="M${cx - 4} 58 V52 Q${cx} 48 ${cx + 4} 52 V58 Z"/>` +
  banner(cx, 21, color, 10);
function miniature(p: EventPage, v: PlayerView): string {
  const r = rnd(p.seed), out: string[] = [];
  const dusk = p.kind === 'fall' || p.kind === 'war';
  out.push(`<rect class="ep-sky${dusk ? ' dusk' : ''}" x="0" y="0" width="120" height="72"/>`);
  if (p.kind === 'founding' || p.kind === 'wonder') out.push(`<g class="ep-rays">${Array.from({ length: 16 }, (_, i) => { const a = Math.PI + (i / 15) * Math.PI; return `<path d="M${f(60 + Math.cos(a) * 16)} ${f(40 + Math.sin(a) * 16)} L${f(60 + Math.cos(a) * 60)} ${f(40 + Math.sin(a) * 60)}"/>`; }).join('')}</g>`);
  else out.push(`<path class="ep-cloud" d="M${f(10 + r() * 20)} 14 q4 -5 9 -1 q5 -4 9 1 q4 0 3 3 h-22 q-2 -3 1 -3 Z M${f(78 + r() * 20)} 10 q3 -4 7 -1 q4 -3 7 1 q3 0 2 2 h-17 q-1 -2 1 -2 Z"/>`);
  out.push(hills(r, dusk));
  if (p.kind === 'founding') out.push(town(60, p.color), '<path class="ep-road" d="M60 58 Q56 64 62 68 T58 72"/>');
  if (p.kind === 'conquest') out.push(town(60, p.color, true), p.other ? `<g transform="rotate(-62 88 66)">${banner(88, 66, p.other, 16)}</g>` : '', '<path class="ep-smoke" d="M44 30 q-3 -6 2 -10 q-4 -5 1 -10"/>');
  if (p.kind === 'war') {
    out.push(banner(22, 60, p.color, 30), banner(98, 60, p.other ?? '#5a554c', 30, true));
    // crossed swords over the field
    out.push('<g class="ep-swords"><path d="M44 54 L74 22 l3 -1 l-1 3 L46 56 Z M76 54 L46 22 l-3 -1 l1 3 L74 56 Z"/><path d="M46 49 l5 5 M74 49 l-5 5"/></g>');
    out.push('<path class="ep-l thin" d="M30 60 V40 M34 61 V43 M86 60 V40 M90 61 V42"/>');
  }
  if (p.kind === 'wonder') {
    out.push('<circle class="ep-roundel" cx="60" cy="36" r="24"/>');
    const pic = p.building && v.buildings[p.building] ? buildingPicture(v, p.building) : '';
    out.push(pic ? pic.replace('<svg ', '<svg x="42" y="17" width="36" height="36" ') : '<path class="ep-wall" d="M50 56 V30 l10 -10 l10 10 V56 Z"/>');
  }
  if (p.kind === 'fall') {
    out.push('<path class="ep-ruin" d="M40 58 V34 l4 -3 v-4 l3 4 V40 l5 -3 V58 Z M66 58 V44 l3 -2 l2 3 l3 -5 V58 Z"/><path class="ep-l thin" d="M44 44 l3 4 l-2 3 M70 50 l2 3"/>');
    out.push(`<g transform="rotate(18 86 56)"><path class="ep-crown" d="M76 60 V52 l4 3 l4 -6 l4 6 l4 -3 V60 Z"/><circle cx="84" cy="56.6" r="1.6" style="fill:${p.color}"/></g>`);
    out.push('<path class="ep-crow" d="M24 22 c2 -2 4 -1.6 4.8 0 c.8 -1.6 2.8 -2 4.8 0 c-1.9 -.8 -3.5 0 -4.8 1.6 c-1.3 -1.6 -2.9 -2.3 -4.8 -1.6 Z"/>');
  }
  out.push('<rect class="ep-edge" x=".8" y=".8" width="118.4" height="70.4"/>');
  return `<svg class="ep-mini" viewBox="0 0 120 72" aria-hidden="true">${out.join('')}</svg>`;
}

// ---------------------------------------------------------------- showing a page, and the pages at the end
export const pageMiniature = (p: EventPage, v: PlayerView): string => miniature(p, v);
const queue: { p: EventPage; v: PlayerView }[] = [];
function pageHTML(p: EventPage, v: PlayerView): string {
  const initial = p.text.charAt(0);
  // Wonder illustrations: a wonder's page carries its large engraving instead of the miniature
  const pic = p.kind === 'wonder' && lookOn('wonderArt', v) ? wonderEngraving(p.about, p.color, p.seed) : miniature(p, v);
  return `<div class="ep-kicker">${esc(`Turn ${p.turn}`)}</div><h2>${esc(p.title)}</h2>${pic}
    <p class="ep-text"><span class="dropcap" aria-hidden="true">${esc(initial)}</span><span class="sr-only">${esc(initial)}</span>${esc(p.text.slice(1))}</p>
    <div class="ep-close">Tap to close</div>`;
}
/** One page over the map; tap anywhere to close it. More pages wait their turn. It never ends a turn or blocks the game. */
export function showPage(p: EventPage, v: PlayerView, again = false) {
  if (document.querySelector('.event-page') && !again) { queue.push({ p, v }); return; }
  document.querySelectorAll('.event-page').forEach(n => n.remove());
  const el = document.createElement('div');
  el.className = 'event-page';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', p.title);
  el.innerHTML = `<div class="ep-sheet">${pageHTML(p, v)}</div>`;
  const close = () => { el.remove(); document.removeEventListener('keydown', key); const next = queue.shift(); if (next) showPage(next.p, next.v); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); close(); } };
  el.onclick = close;
  document.addEventListener('keydown', key);
  (document.getElementById('app') ?? document.body).appendChild(el);
}
export function showPages(pages: EventPage[], v: PlayerView) { for (const p of pages) showPage(p, v); }
/** Leaving a match: no page from it waits to be shown. */
export function clearPages() { queue.length = 0; document.querySelectorAll('.event-page').forEach(n => n.remove()); }

/** The pages of the match, gathered at its end (the victory screen): each a small card that opens its page. */
export function pagesSection(v: PlayerView): string {
  const pages = pagesOf(v);
  if (!pages.length) return '';
  return `<div class="ep-book"><h3>The pages of this chronicle</h3><div class="ep-cards">${pages.map((p, i) => `<button class="ep-card" data-page="${i}">${miniature(p, v)}<span class="ep-card-title">${esc(p.title)}</span><span class="ep-card-turn">Turn ${p.turn}</span></button>`).join('')}</div></div>`;
}
export function wirePagesSection(root: HTMLElement, v: PlayerView) {
  const pages = pagesOf(v);
  root.querySelectorAll<HTMLButtonElement>('[data-page]').forEach(b => { b.onclick = () => { const p = pages[Number(b.dataset.page)]; if (p) showPage(p, v, true); }; });
}
