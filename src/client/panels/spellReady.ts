// The client: the spellbook is never shown before its pictures are. The first time it opens, it waits until everything on its pages can be drawn; then its other pages are drawn once, unseen, so that turning to them for the first time shows them whole.
import { panel } from '../state';

const DATA = /url\("((?:[^"\\]|\\.)*)"\)/g;
/** Pictures already fetched and decoded, by address (kept, so that they stay so). */
const known = new Map<string, { img: HTMLImageElement; done: Promise<void>; ready: boolean }>();
/** Fetch and decode a picture, once. */
export function fetchPicture(src: string): Promise<void> {
  const url = new URL(src, location.href).href;
  let k = known.get(url);
  if (!k) {
    const img = new Image(), entry = { img, ready: false, done: Promise.resolve() };
    img.src = url;
    entry.done = img.decode().catch(() => {}).then(() => { entry.ready = true; });
    known.set(url, k = entry);
  }
  return k.done;
}
/** Every picture that these show: their own, and the ones the stylesheet gives them. */
function picturesOf(roots: Element[]): Set<string> {
  const out = new Set<string>();
  for (const root of roots) for (const el of [root, ...root.querySelectorAll('*')]) {
    if (el instanceof HTMLImageElement) out.add(el.src);
    if (!(el instanceof HTMLElement)) continue;
    for (const part of [undefined, '::before', '::after']) {
      const s = getComputedStyle(el, part);
      if (part && s.content === 'none') continue;
      for (const m of `${s.backgroundImage} ${s.borderImageSource} ${s.maskImage}`.matchAll(DATA)) out.add(m[1].replace(/\\(.)/g, '$1'));
    }
  }
  return out;
}
const frames = (n: number) => new Promise<void>(ok => { const next = () => (n-- > 0 ? void requestAnimationFrame(next) : ok()); next(); });
/** Everything in these can be drawn at once (or has had long enough: a picture that will not come must not keep the book shut). */
export function drawable(...roots: Element[]): Promise<unknown> {
  const imgs = roots.flatMap(x => [...x.querySelectorAll('img')]);
  return Promise.race([
    Promise.all([...picturesOf(roots)].map(fetchPicture)).then(() => Promise.all(imgs.map(x => x.decode().catch(() => {})))),
    new Promise(ok => setTimeout(ok, 3000)),
  ]);
}
let shown = false, drawn = false;
/** The book was just drawn: the first time, keep it out of sight until it is whole, then draw its `others` (pages not open) once, too faint to see. */
export async function firstOpening(others: () => string) {
  if (drawn) return;
  drawn = true;
  if (!shown) {
    shown = true;
    document.body.classList.add('sb-wait');
    await drawable(panel); await frames(2);
    document.body.classList.remove('sb-wait');
  }
  const warm = document.createElement('div');
  warm.className = 'sb-warm'; warm.inert = true; warm.setAttribute('aria-hidden', 'true');
  if (panel.classList.contains('spellbook') && !panel.hidden) {
    warm.innerHTML = others();
    warm.querySelectorAll('[id]').forEach(x => x.removeAttribute('id'));
    panel.append(warm);
    await drawable(warm); await frames(3);
  }
  if (!warm.isConnected) drawn = false; // (the book was closed or turned meanwhile: do it the next time it is drawn)
  warm.remove();
}
