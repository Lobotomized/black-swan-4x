// The client: what moves in the spellbook. Faint things drift over the pages of a school with a painting (embers, dust in sunlight, mist and needles), and a cast spell burns off its page. Only for the eye: nothing here touches the match.
import { panel } from '../state';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
interface Mote { x: number; y: number; vx: number; vy: number; r: number; age: number; life: number; turn: number; spin: number }
const canvas = document.createElement('canvas');
canvas.className = 'sb-motes'; canvas.setAttribute('aria-hidden', 'true');
let motes: Mote[] = [], kind = '', frame = 0, last = 0;
/** A soft round glow, drawn once for each colour. */
const glows = new Map<string, HTMLCanvasElement>();
function glow(rgb: string): HTMLCanvasElement {
  let c = glows.get(rgb);
  if (!c) {
    c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!, f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    f.addColorStop(0, `rgba(${rgb},1)`); f.addColorStop(0.25, `rgba(${rgb},.5)`); f.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = f; g.fillRect(0, 0, 64, 64); glows.set(rgb, c);
  }
  return c;
}
/** How many motes a page holds, and a new one: anywhere on the page as the book opens (`first`), else where its kind comes in. */
const COUNT: Record<string, number> = { death: 26, holy: 40, nature: 12 };
function mote(w: number, h: number, first: boolean): Mote {
  const m: Mote = { x: rand(0, w), y: rand(0, h), vx: 0, vy: 0, r: 1, age: 0, life: 1, turn: rand(0, 6.3), spin: rand(-1, 1) };
  if (kind === 'death') Object.assign(m, { y: first ? m.y : h + 6, vx: rand(-6, 6), vy: rand(-34, -14), r: rand(0.8, 2.1), life: rand(9, 20) });
  else if (kind === 'holy') Object.assign(m, { vx: rand(-5, 3), vy: rand(-3, 6), r: rand(0.7, 1.8), life: rand(7, 15) });
  else Object.assign(m, { y: first ? m.y : -10, vx: rand(4, 14), vy: rand(12, 24), r: rand(6, 10), life: 80 });
  if (first) m.age = rand(0, m.life * 0.7);
  return m;
}
/** The sunlight of the Holy page, falling from its upper left. */
function shafts(g: CanvasRenderingContext2D, w: number, h: number, t: number) {
  for (let i = 0; i < 4; i++) {
    const x = w * (0.02 + i * 0.2) + Math.sin(t * 0.13 + i * 2) * 14, wide = w * (0.05 + (i % 2) * 0.04), a = 0.13 + 0.07 * Math.sin(t * 0.37 + i * 1.7);
    const f = g.createLinearGradient(x, 0, x + h * 0.55, h);
    f.addColorStop(0, `rgba(255,236,170,${a * 1.7})`); f.addColorStop(0.75, 'rgba(255,240,190,0)');
    g.fillStyle = f; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + wide, 0); g.lineTo(x + wide * 2 + h * 0.55, h); g.lineTo(x + h * 0.55, h); g.fill();
  }
}
function mist(g: CanvasRenderingContext2D, w: number, h: number, t: number) {
  for (let i = 0; i < 6; i++) {
    const r = h * (0.32 + (i % 3) * 0.09), span = w + r * 2, x = ((i * 0.37 * span + t * (7 + i * 1.6)) % span) - r, y = h * (0.12 + ((i * 0.29) % 0.8)) + Math.sin(t * 0.2 + i) * 12;
    g.globalAlpha = 0.2 + 0.06 * Math.sin(t * 0.3 + i * 2); g.drawImage(glow('250,248,232'), x - r, y - r * 0.45, r * 2, r * 0.9);
  }
  g.globalAlpha = 1;
}
function draw(now: number) {
  if (!canvas.isConnected) { frame = 0; return; }
  frame = requestAnimationFrame(draw);
  if (now - last < 32) return; // thirty times a second is plenty for dust
  const dt = Math.min(0.1, (now - last) / 1000), t = now / 1000; last = now;
  const box = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio, 1.5), w = box.width, h = box.height;
  if (!w) return;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  const want = Math.round(COUNT[kind] * Math.max(0.5, Math.min(1.4, (w * h) / 700000)));
  if (!motes.length) motes = Array.from({ length: want }, () => mote(w, h, true));
  const g = canvas.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  if (kind === 'holy') shafts(g, w, h, t); else if (kind === 'nature') mist(g, w, h, t);
  motes.forEach((m, i) => {
    m.age += dt; m.x += (m.vx + Math.sin(t * 0.9 + m.turn) * 7) * dt; m.y += m.vy * dt;
    if (m.age > m.life || m.y < -14 || m.y > h + 14 || m.x > w + 20) { motes[i] = mote(w, h, kind === 'holy'); motes[i].age = 0; return; }
    const seen = Math.min(1, m.age / 1.5, (m.life - m.age) / 1.5);
    if (kind === 'nature') {
      g.save(); g.translate(m.x, m.y); g.rotate(m.turn + t * m.spin * 0.7); g.globalAlpha = 0.45 * seen; g.strokeStyle = i % 4 ? '#4a5a26' : '#8a6a2c'; g.lineWidth = 1.2; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-m.r, 0); g.quadraticCurveTo(0, 1.6, m.r, 0); g.moveTo(-m.r, 0); g.quadraticCurveTo(0, -2.4, m.r * 0.9, -3); g.stroke(); g.restore();
    } else {
      const flick = 0.65 + 0.35 * Math.sin(t * (kind === 'death' ? 7 : 1.6) + m.turn * 5), r = m.r * (kind === 'death' ? 4.2 : 2.6);
      g.globalCompositeOperation = kind === 'death' ? 'lighter' : 'source-over'; g.globalAlpha = seen * flick * (kind === 'death' ? 0.8 : 0.75);
      g.drawImage(glow(kind === 'death' ? '255,112,34' : '196,142,38'), m.x - r, m.y - r, r * 2, r * 2);
      if (kind === 'death') { g.fillStyle = '#ffd9a0'; g.beginPath(); g.arc(m.x, m.y, m.r * 0.6, 0, 6.3); g.fill(); }
      g.globalCompositeOperation = 'source-over';
    }
    g.globalAlpha = 1;
  });
}
/** The motes as they are now, on a sheet of their own. */
export function keepMotes(): HTMLCanvasElement | null {
  if (!canvas.isConnected || !canvas.width) return null;
  const c = document.createElement('canvas');
  c.className = 'sb-motes'; c.width = canvas.width; c.height = canvas.height; c.getContext('2d')!.drawImage(canvas, 0, 0);
  return c;
}
/** Keep the motes out of sight while a page turns; called with false, they drift in again. */
export const hideMotes = (away: boolean) => { canvas.classList.toggle('away', away); };
/** Lay the drifting motes of this school over the open pages (called each time the book is drawn; a school without a painting has none). */
export function livePages(school: string) {
  const pages = panel.querySelector('.sb-pages');
  canvas.classList.remove('away');
  if (!pages || !COUNT[school] || still()) { canvas.remove(); return; }
  if (kind !== school) { kind = school; motes = []; canvas.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height); }
  pages.after(canvas);
  if (!frame) { last = performance.now(); frame = requestAnimationFrame(draw); }
}

/** The filter that eats the ink away: grainy holes that open as `keep` falls, with a glowing rim. */
const BURN = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="sb-burn" x="-2%" y="-10%" width="104%" height="120%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency=".035 .05" numOctaves="4" seed="7"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0" result="grain"/>
  <feComponentTransfer in="grain" result="ink"><feFuncA type="linear" slope="14" intercept="0"/></feComponentTransfer>
  <feComponentTransfer in="grain" result="rim"><feFuncA type="linear" slope="14" intercept="2"/></feComponentTransfer>
  <feComposite in="SourceGraphic" in2="ink" operator="in" result="left"/>
  <feFlood flood-color="#ff7a1c"/><feComposite in2="SourceAlpha" operator="in"/><feComposite in2="rim" operator="in" result="hot"/><feGaussianBlur stdDeviation="2.5" result="heat"/>
  <feMerge><feMergeNode in="heat"/><feMergeNode in="hot"/><feMergeNode in="left"/></feMerge></filter></svg>`;
let burning = false;
export const isBurning = () => burning;
/** The casting moment: the spell's picture glows and its ink burns away; then `done`. If the book was closed or redrawn meanwhile, `done` is told so. */
export function burnSpell(entry: HTMLElement, done: (whole: boolean) => void) {
  if (still()) { done(true); return; }
  burning = true; entry.classList.add('casting'); entry.insertAdjacentHTML('beforeend', BURN);
  const ink = entry.querySelector('#sb-burn feComponentTransfer[result="ink"] feFuncA')!, rim = entry.querySelector('#sb-burn feComponentTransfer[result="rim"] feFuncA')!;
  const LAST = 1250, start = performance.now();
  const step = (now: number) => {
    const p = Math.min(1, (now - start) / LAST), eaten = Math.max(0, p - 0.25) / 0.75; // the picture kindles first
    ink.setAttribute('intercept', String(-1.5 - eaten * 10)); rim.setAttribute('intercept', String((p < 0.25 ? 0 : 1.4) - 1.5 - eaten * 10.5));
    if (p < 1 && entry.isConnected) { requestAnimationFrame(step); return; }
    burning = false; done(entry.isConnected);
  };
  requestAnimationFrame(step);
}
