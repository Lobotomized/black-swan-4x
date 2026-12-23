// The client: the turning page of the spellbook. As another school is opened, the old page lifts off and swings over the spine with the new one on its back; on a phone, where one page shows at a time, it swings away from (or back onto) the book's left edge.
import { panel } from '../state';

/** The open pages as they were before a turn: what they looked like and how far they were scrolled. */
export interface OldPages { pages: HTMLElement; cover: HTMLElement | null; at: number[] }
const PARTS = ['.sb-title', '.sb-list'];
const scrolls = (pages: Element) => [pages, ...PARTS.map(p => pages.querySelector(p)!)].map(x => x.scrollTop);
/** A lifeless copy, for show only. */
function copy(el: Element): HTMLElement {
  const c = el.cloneNode(true) as HTMLElement;
  c.removeAttribute('id'); c.removeAttribute('role');
  return c;
}
/** Remember the open pages (call it before the book is drawn at its new page). */
export function keepPages(): OldPages | null {
  const pages = panel.querySelector('.sb-pages');
  if (!pages || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const cover = panel.querySelector('.sb-corners');
  return { pages: copy(pages), cover: cover && copy(cover), at: scrolls(pages) };
}
/** Turn from the kept pages to the ones now drawn: `on` to a later page, else back to an earlier one. */
export function turnPage(old: OldPages | null, on: boolean) {
  const now = panel.querySelector<HTMLElement>('.sb-pages');
  if (!old || !now) return;
  const stage = document.createElement('div'); stage.className = 'sb-turn'; stage.setAttribute('aria-hidden', 'true'); stage.inert = true;
  const next = { pages: copy(now), at: scrolls(now) }, single = innerWidth <= 760, later: (() => void)[] = [];
  /** One side of the leaf, or a page lying still: a copy of the pages that shows the title page (0), the spells (1) or all of it. */
  const sheet = (from: { pages: HTMLElement; at: number[] }, part: 0 | 1 | null, cls: string) => {
    const box = document.createElement('div'); box.className = `sb-sheet ${cls}${part === null ? '' : part ? ' right' : ' left'}`;
    const pages = from.pages.cloneNode(true) as HTMLElement;
    if (part !== null) pages.querySelector(PARTS[1 - part])!.remove();
    box.append(pages);
    later.push(() => { pages.scrollTop = from.at[0]; PARTS.forEach((p, i) => { const el = pages.querySelector(p); if (el) el.scrollTop = from.at[i + 1]; }); });
    return box;
  };
  const leaf = document.createElement('div'); leaf.className = `sb-leaf ${single ? 'single ' : ''}${on ? 'on' : 'back'}`;
  if (single) {
    // on: the old page swings off the new one; back: the new page swings in over the old one
    if (!on) stage.append(sheet(old, null, 'still'));
    leaf.append(sheet(on ? old : next, null, 'front'));
  } else {
    // the side the leaf comes down on keeps its old page until then
    stage.append(sheet(old, on ? 0 : 1, 'still'));
    leaf.append(sheet(on ? old : next, 1, 'front'), sheet(on ? next : old, 0, 'behind'));
  }
  stage.append(leaf);
  panel.querySelector('.sb-corners')!.before(stage);
  if (old.cover) { old.cover.classList.add('sb-leaving'); panel.append(old.cover); }
  later.forEach(f => f());
  const clear = () => { stage.remove(); old.cover?.remove(); };
  leaf.addEventListener('animationend', e => { if (e.target === leaf) clear(); });
}
