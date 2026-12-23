// The client: the turning page of the spellbook. As another school is opened, the old page lifts off and swings over the spine with the new one on its back; on a phone, where one page shows at a time, it swings away from (or back onto) the book's left edge.
import { panel } from '../state';
import { hideMotes, keepMotes } from './spellLife';
import { drawable } from './spellReady';

/** The open pages taken out of the book before a turn (the very ones on the screen, so that they can cover it until the turn is ready), and how far they were scrolled. */
export interface OldPages { pages: HTMLElement; cover: HTMLElement | null; folds: HTMLElement | null; motes: HTMLElement | null; at: number[] }
const PARTS = ['.sb-title', '.sb-list'];
const scrolls = (pages: Element) => [pages, ...PARTS.map(p => pages.querySelector(p)!)].map(x => x.scrollTop);
/** A lifeless copy, for show only. */
function copy(el: Element): HTMLElement {
  const c = el.cloneNode(true) as HTMLElement;
  c.removeAttribute('id'); c.removeAttribute('role');
  return c;
}
/** Take the open pages out of the book (call it before the book is drawn at its new page). */
export function keepPages(): OldPages | null {
  const pages = panel.querySelector<HTMLElement>('.sb-pages'), cover = panel.querySelector<HTMLElement>('.sb-corners'), folds = panel.querySelector<HTMLElement>('.sb-folds');
  if (!pages || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const at = scrolls(pages), motes = keepMotes();
  const ribbon = cover?.querySelector<HTMLElement>('.sb-ribbon');
  if (ribbon) ribbon.style.background = getComputedStyle(ribbon).background; // (it keeps its colour in the next page's cover)
  folds?.querySelectorAll('.sb-fold').forEach(x => x.classList.remove('rising', 'flat')); // (or they would curl up once more)
  pages.remove(); cover?.remove(); folds?.remove();
  return { pages, cover, folds, motes, at };
}
/** Dark (or, where the paper catches the light, bright) over a piece of the sheet that stands at this angle: 0 lies on the right page, half a turn on the left. The light comes from above, a little from the left. */
function shade(angle: number, back: boolean): string {
  const lit = (0.42 * Math.sin(angle) + 0.9 * Math.cos(angle)) * (back ? -1 : 1) + (back ? 0.84 * Math.sin(angle) * 0.35 : 0), off = 0.9 - lit;
  return off < 0 ? `rgba(255,248,226,${Math.min(0.16, -off * 1.2).toFixed(3)})` : `rgba(18,9,2,${Math.min(0.72, off * 0.55).toFixed(3)})`;
}
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (p: number) => p * p * p * (p * (p * 6 - 15) + 10);
/** Turn from the kept pages to the ones now drawn: `on` to a later page, else back to an earlier one. The sheet is cut in upright strips, each at its own angle, so that it bends: its free edge lifts first and comes down last. */
export function turnPage(old: OldPages | null, on: boolean) {
  const now = panel.querySelector<HTMLElement>('.sb-pages'), corners = panel.querySelector<HTMLElement>('.sb-corners'), curls = [...panel.querySelectorAll<HTMLElement>('.sb-folds > .sb-fold')];
  if (!old || !now || !corners) return;
  const next: OldPages = { pages: copy(now), cover: null, folds: null, motes: null, at: scrolls(now) }, single = innerWidth <= 760, later: (() => void)[] = [];
  const div = (cls: string, into?: Element) => { const d = document.createElement('div'); d.className = cls; into?.append(d); return d; };
  // under the frame: the old page the sheet comes down on, and the sheet's shadow; over it: the sheet itself, lifting off the book
  const under = div('sb-turn'), over = div(`sb-turn over${corners.classList.contains('sb-framed') ? ' framed' : ''}`);
  for (const x of [under, over]) { x.setAttribute('aria-hidden', 'true'); x.inert = true; }
  /** A copy of the pages that shows the title page (0), the spells (1) or all of it. */
  const sheet = (from: OldPages, part: 0 | 1 | null, into: Element) => {
    const pages = copy(from.pages);
    if (part !== null) pages.querySelector(PARTS[1 - part])!.remove();
    into.append(pages);
    later.push(() => { pages.scrollTop = from.at[0]; PARTS.forEach((p, i) => { const el = pages.querySelector(p); if (el) el.scrollTop = from.at[i + 1]; }); });
  };
  if (!single) sheet(old, on ? 0 : 1, div(`sb-still ${on ? 'left' : 'right'}`, under)); else if (!on) sheet(old, null, div('sb-still', under));
  // the page that is not turned keeps its curled corner, until the sheet comes down on it
  const lifted = (x: Element) => (single ? on : x.classList.contains(on ? 'next' : 'prev'));
  if (old.folds) { const kept = copy(old.folds); kept.querySelectorAll('.sb-fold').forEach(x => { if (lifted(x)) x.remove(); }); under.append(kept); }
  const cast = div('sb-cast', under);
  corners.before(under); corners.after(over);
  // the book's frame stays as it is, and only its ribbon changes colour
  const same = !!old.cover?.classList.contains('sb-framed') && corners.classList.contains('sb-framed'), was = same ? old.cover!.querySelector<HTMLElement>('.sb-ribbon') : null;
  // (a cover in the school's own colours gives way to the next one instead). While the sheet lies flat it is under the frame: a second copy of the frame lies over it then, and fades as it lifts and comes back as it lands.
  const above = (from: HTMLElement | null, cls: string) => { if (!from) return null; const c = copy(from); c.classList.add(cls); over.after(c); return c; };
  if (was) corners.append(was);
  const topNew = above(corners, 'sb-top'), topOld = same ? null : above(old.cover, 'sb-top'), ribbons = was ? [was, topNew!.querySelector<HTMLElement>('.sb-ribbon:last-child')!] : [];
  if (old.cover && !same) { old.cover.classList.add('sb-leaving'); corners.after(old.cover); }
  // until everything is ready to be drawn, the pages that were on the screen stay there, over it all
  const hold = div('sb-turn hold'); hold.setAttribute('aria-hidden', 'true'); hold.inert = true; hold.append(old.pages); over.after(hold);
  // the light and the dust of the old page fade as it lifts; those of the new one come once it lies open
  if (old.motes) { old.motes.classList.add('was'); hold.after(old.motes); }
  hideMotes(true);
  if (old.folds) { old.folds.querySelectorAll('.sb-fold').forEach(x => { if (lifted(x)) x.classList.add('going'); }); hold.append(old.folds); }
  later.push(() => { old.pages.scrollTop = old.at[0]; PARTS.forEach((p, i) => { const el = old.pages.querySelector(p); if (el) el.scrollTop = old.at[i + 1]; }); });

  const W = over.clientWidth / (single ? 1 : 2), full = under.clientWidth / (single ? 1 : 2), trim = (full - W) / (single ? 2 : 1), count = single ? 9 : 14, w = W / count, LAP = 1.6; // (the strips overlap a little, so that no seam shows)
  const strips = Array.from({ length: count }, (_, i) => {
    const strip = div('sb-strip', over); strip.style.width = `${w + LAP}px`;
    const faces = [true, false].map(front => {
      const face = div(`sb-face${front ? '' : ' behind'}`, strip), page = div('sb-print', face);
      page.style.cssText = `width:${full}px;top:${-trim}px;bottom:${-trim}px;left:${front ? -i * w - (single ? trim : 0) : -(full - (i + 1) * w) + LAP}px`;
      if (front) sheet(on ? old : next, single ? null : 1, page);
      else if (!single) sheet(on ? next : old, 0, page);
      else page.className += ` blank${(on ? old : next).pages.className.replace('sb-pages', '')}`;
      return div('sb-shade', face);
    });
    return { strip, faces };
  });
  later.forEach(f => f());
  const reach = single ? 0.52 : 1; // (on a phone the sheet stands on its edge there, and only its blank back would follow)
  const LAST = single ? 700 : 1000, hinge = single ? 0 : W;
  const pose = (p: number) => {
    const turned = Math.PI * smooth(p), bend = 1.25 * Math.sin(2 * Math.PI * p) * smooth(clamp(Math.min(p, 1 - p) / 0.25)), at = (u: number) => Math.max(0, Math.min(Math.PI, turned + bend * u * u ** 0.4));
    let x = 0, z = 0;
    strips.forEach(({ strip, faces }, i) => {
      const a = at((i + 0.5) / count), a0 = at(i / count), a1 = at((i + 1) / count);
      strip.style.transform = `translate3d(${(hinge + x).toFixed(2)}px,0,${(z + 0.5).toFixed(2)}px) rotateY(${-a}rad)`;
      faces[0].style.background = `linear-gradient(90deg,${shade(a0, false)},${shade(a1, false)})`;
      faces[1].style.background = `linear-gradient(270deg,${shade(a0, true)},${shade(a1, true)})`;
      x += w * Math.cos(a); z += w * Math.sin(a);
    });
    // the shadow under the sheet reaches a little past its free edge, and fades as that edge rises
    const mid = single ? 0 : full, tip = mid + x, soft = 24 + z * 0.35, dark = 0.5 * Math.min(1, Math.sin(Math.PI * p) * 2.2) * (1 - (z / W) * 0.45);
    const [a, b] = x > 0 ? [mid, tip + soft] : [tip - soft, mid];
    cast.style.cssText = `left:${a}px;width:${b - a}px;background:linear-gradient(${x > 0 ? 90 : 270}deg,rgba(14,6,0,${dark}),rgba(14,6,0,${dark * 0.8}) ${100 * Math.max(0, 1 - (2 * soft) / (b - a))}%,transparent)`;
    // on a phone the sheet leaves the screen on the left
    if (single) over.style.opacity = String(1 - Math.max(0, Math.min(1, (p - 0.46) / 0.05)));
  };
  /** The frames, at this share of the turn. */
  const frames = (q: number) => {
    for (const x of ribbons) x.style.opacity = String(1 - smooth(clamp((q - 0.2) / 0.6)));
    if (old.motes) old.motes.style.opacity = String(1 - smooth(clamp(q / 0.4)));
    // (the second copy of the frame covers only the page the sheet lies on, or the frame's soft shadow would fall twice on the other)
    if (hold.isConnected) topNew!.style.clipPath = '';
    else if (single) topNew!.style.visibility = (q < 0.5) === on ? '' : 'hidden';
    else topNew!.style.clipPath = (q < 0.5) === on ? 'inset(-30px -30px -60px 50%)' : 'inset(-30px 50% -60px -30px)';
    if (same) { topNew!.style.opacity = String(Math.max(1 - clamp((q - 0.06) / 0.12), clamp((q - 0.84) / 0.12))); return; }
    corners.style.opacity = String(old.cover ? smooth(clamp((q - 0.1) / 0.3)) : 1);
    if (old.cover) old.cover.style.opacity = String(1 - smooth(clamp((q - 0.4) / 0.5)));
    if (topOld) topOld.style.opacity = String(1 - clamp((q - 0.06) / 0.12));
    if (topNew) topNew.style.opacity = String(clamp((q - 0.84) / 0.12));
  };
  pose(on ? 0 : reach); frames(0);
  // of the new pages, the one that comes down with the sheet lies flat until then, and its corner curls up; the one under the sheet is curled already
  const landing = curls.filter(x => (single ? !on : x.classList.contains(on ? 'prev' : 'next')));
  landing.forEach(x => x.classList.add('flat'));
  const clear = () => { landing.forEach(x => x.classList.replace('flat', 'rising')); corners.style.opacity = ''; hideMotes(false); for (const x of [old.motes, under, over, hold, was, old.cover, topOld, topNew]) x?.remove(); };
  let start = 0, drawn = 0;
  const step = (t: number) => {
    if (!over.isConnected) return;
    if (++drawn < 4) { requestAnimationFrame(step); return; } // (drawn once under the old pages)
    if (!start) { start = t; hold.remove(); }
    const q = Math.min(1, (t - start) / LAST);
    if (q === 1) { clear(); return; }
    pose(reach * (on ? q : 1 - q)); frames(q); requestAnimationFrame(step);
  };
  void drawable(now, under, over).then(() => requestAnimationFrame(step));
}
