// Minimap (start menu look, in Map pieces and frame): a small parchment overview of the world in a corner. It shows only
// what the player knows (unexplored land stays blank paper, land out of sight is faded), cities and units in their
// realm's colour, and a box for what is on screen; a click or a drag on it moves the view. A look only.
// It sits bottom left on a computer and top right (under the top bar) on a phone, and the camera's fit leaves room for
// it, so it never covers a tile when the match opens; the − button folds it away to a small button.
import { Grid, type Point } from '../core/grid';
import type { PlayerView } from '../core/view';
import { INK, LAND_FILL, PAPER_LIGHT, SEPIA, TERRAIN_FILL } from './ink';
import { mapLookOn } from './mapLooks';

const FOLD_KEY = 'blackswan.minimapFolded';
/** Phones and narrow windows (the stylesheet's own break). */
const narrow = (w: number) => w <= 760;
/** The minimap's largest size in CSS pixels: wide and short on a computer, smaller on a phone. */
const boxSize = (w: number) => (narrow(w) ? { w: 132, h: 96 } : { w: 220, h: 150 });
/** Space between the minimap and the screen's edge (and the map). */
const GAP = 10;

// on a phone it starts folded away (the map comes first), until the player opens it
let folded = (() => {
  const phone = typeof window !== 'undefined' && narrow(window.innerWidth);
  try { const k = localStorage.getItem(FOLD_KEY); return k === null ? phone : k === '1'; } catch { return phone; }
})();

/** Whether the minimap is shown for a match (and not folded away). */
export const minimapOpen = (seed: number) => mapLookOn('minimap', seed) && !folded;

/** How much room the camera's fit leaves for the minimap, in CSS pixels: a strip on the left on a computer,
 *  one at the top (under the top bar) on a phone. Nothing when it is off or folded. */
export function minimapRoom(seed: number, w: number, _h: number): { left: number; top: number } {
  // (photo mode hides it, so a fit there uses the whole screen)
  if (!minimapOpen(seed) || (typeof document !== 'undefined' && document.body.classList.contains('photo-mode'))) return { left: 0, top: 0 };
  const b = boxSize(w);
  if (!narrow(w)) return { left: b.w + GAP * 2, top: 0 };
  const top = typeof document === 'undefined' ? 0 : parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top')) || 76;
  return { left: 0, top: top + b.h + GAP };
}

interface Camera { lookAt(p: Point): void; onScreen(): { x: number; y: number; w: number; h: number } }

/** The minimap element, its cached drawing of the known world, and the view box drawn over it each frame. */
export class Minimap {
  private box = document.createElement('div');
  private canvas = document.createElement('canvas');
  private fold = document.createElement('button');
  private open = document.createElement('button');
  private base = document.createElement('canvas');
  private baseFor: PlayerView | null = null;
  private baseKey = '';
  /** world units → minimap CSS pixels, and the world's corner */
  private k = 1; private ox = 0; private oy = 0;
  private dpr = 1;
  private dragging = false;

  constructor(host: HTMLElement, private cam: Camera, private isFolded = () => folded) {
    this.box.className = 'minimap';
    this.box.setAttribute('aria-label', 'Minimap: click or drag to move the view');
    this.box.hidden = true;
    this.canvas.className = 'minimap-map';
    this.fold.className = 'minimap-fold'; this.fold.type = 'button'; this.fold.textContent = '−'; this.fold.title = 'Fold the minimap away';
    this.open.className = 'minimap-open ink-btn small'; this.open.type = 'button'; this.open.textContent = '▣ Map'; this.open.title = 'Show the minimap'; this.open.hidden = true;
    this.box.append(this.canvas, this.fold);
    // straight after the map, so the panel, screens and menus all sit over it
    host.after(this.box, this.open);
    this.fold.onclick = () => this.setFolded(true);
    this.open.onclick = () => this.setFolded(false);
    const go = (e: PointerEvent) => this.cam.lookAt({ x: (e.offsetX - this.ox) / this.k, y: (e.offsetY - this.oy) / this.k });
    this.canvas.addEventListener('pointerdown', e => { e.preventDefault(); this.dragging = true; this.canvas.setPointerCapture(e.pointerId); go(e); });
    this.canvas.addEventListener('pointermove', e => { if (this.dragging) go(e); });
    const stop = () => { this.dragging = false; };
    this.canvas.addEventListener('pointerup', stop);
    this.canvas.addEventListener('pointercancel', stop);
  }

  private setFolded(f: boolean) {
    folded = f;
    try { localStorage.setItem(FOLD_KEY, f ? '1' : '0'); } catch { /* kept for this page */ }
    this.baseKey = '';
  }

  /** Called every frame: shows or hides the minimap, redraws the known world when it changed, and the view box. */
  draw(v: PlayerView | null, grid: Grid | null, show: boolean) {
    const on = !!v && !!grid && show && mapLookOn('minimap', v.seed);
    const open = on && !this.isFolded();
    if (this.box.hidden === open) this.box.hidden = !open;
    if (this.open.hidden === (on && !open)) this.open.hidden = !(on && !open);
    if (!open) return;
    const all = grid!.bounds();
    const size = boxSize(window.innerWidth);
    const pad = 4, k = Math.min((size.w - pad * 2) / all.w, (size.h - pad * 2) / all.h);
    const cw = Math.round(all.w * k + pad * 2), ch = Math.round(all.h * k + pad * 2);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const key = `${cw}x${ch}@${dpr}`;
    if (this.baseFor !== v || this.baseKey !== key) {
      this.k = k; this.ox = pad; this.oy = pad; this.dpr = dpr;
      this.canvas.style.width = `${cw}px`; this.canvas.style.height = `${ch}px`;
      this.canvas.width = this.base.width = Math.round(cw * dpr); this.canvas.height = this.base.height = Math.round(ch * dpr);
      drawKnownWorld(this.base, grid!, v!, k * dpr, pad * dpr);
      this.baseFor = v; this.baseKey = key;
    }
    const ctx = this.canvas.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this.base, 0, 0);
    // the view box: what is on screen now
    const s = this.cam.onScreen(), d = this.dpr;
    const x0 = Math.max(0, (s.x * this.k + this.ox) * d), y0 = Math.max(0, (s.y * this.k + this.oy) * d);
    const x1 = Math.min(this.canvas.width, ((s.x + s.w) * this.k + this.ox) * d), y1 = Math.min(this.canvas.height, ((s.y + s.h) * this.k + this.oy) * d);
    if (x1 > x0 && y1 > y0) {
      ctx.lineWidth = 1.5 * d; ctx.strokeStyle = '#8c2b1e';
      ctx.strokeRect(x0 + 0.75 * d, y0 + 0.75 * d, x1 - x0 - 1.5 * d, y1 - y0 - 1.5 * d);
    }
  }
}

/** The world as the player knows it, on parchment: land seen (faded when out of sight), realms' land washed in their
 *  colour, cities as small squares and units (only where the player sees now) as dots. */
function drawKnownWorld(c: HTMLCanvasElement, g: Grid, v: PlayerView, k: number, pad: number) {
  const ctx = c.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = PAPER_LIGHT; ctx.fillRect(0, 0, c.width, c.height);
  ctx.setTransform(k, 0, 0, k, pad, pad);
  const cityOwner = new Map(v.cities.map(x => [x.id, x.owner]));
  const path = (i: number) => { const p = g.polygon(i); ctx.beginPath(); ctx.moveTo(p[0].x, p[0].y); for (let j = 1; j < p.length; j++) ctx.lineTo(p[j].x, p[j].y); ctx.closePath(); };
  for (let i = 0; i < g.size; i++) {
    const t = v.terrain[i];
    if (!t) continue; // never explored: blank paper
    path(i);
    ctx.fillStyle = (v.land?.[i] && LAND_FILL[v.land[i]!]) || TERRAIN_FILL[t];
    ctx.fill();
    ctx.lineWidth = 0.6 / k; ctx.strokeStyle = ctx.fillStyle; ctx.stroke(); // closes the hairline gaps between tiles
    const o = v.owner[i] >= 0 ? cityOwner.get(v.owner[i]) : undefined;
    if (o !== undefined && v.players[o]) { ctx.globalAlpha = 0.38; ctx.fillStyle = v.players[o].color; ctx.fill(); ctx.globalAlpha = 1; }
    if (!v.visible[i]) { ctx.globalAlpha = 0.42; ctx.fillStyle = '#efe4c8'; ctx.fill(); ctx.globalAlpha = 1; }
  }
  const near = (p: Point, q: Point) => Math.abs(p.x - q.x) < 1e-3 && Math.abs(p.y - q.y) < 1e-3;
  // the coast: an ink line where seen land meets water or the unknown
  ctx.lineWidth = 1 / k; ctx.strokeStyle = INK; ctx.globalAlpha = 0.55;
  for (let i = 0; i < g.size; i++) {
    const t = v.terrain[i];
    if (!t || t === 'water') continue;
    const p = g.polygon(i);
    for (let j = 0; j < p.length; j++) {
      const a = p[j], b = p[(j + 1) % p.length];
      // the tile across this edge: the neighbour that shares both its ends
      const across = g.neighbors(i).find(n => { const q = g.polygon(n); return q.some(r => near(r, a)) && q.some(r => near(r, b)); });
      const other = across === undefined ? null : v.terrain[across];
      if (other && other !== 'water') continue;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  // units the player sees now, then cities over them
  for (const u of v.units) {
    if (!v.visible[u.tile] || u.carriedBy !== undefined) continue;
    const at = g.center(u.tile), col = v.players[u.owner]?.color ?? SEPIA;
    ctx.beginPath(); ctx.arc(at.x, at.y, Math.max(0.28, 2 / k), 0, Math.PI * 2);
    ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 0.8 / k; ctx.strokeStyle = PAPER_LIGHT; ctx.stroke();
  }
  for (const city of v.cities) {
    const at = g.center(city.tile), r = Math.max(0.42, (city.capital ? 3.4 : 2.7) / k);
    ctx.fillStyle = v.players[city.owner]?.color ?? SEPIA; ctx.fillRect(at.x - r, at.y - r, r * 2, r * 2);
    ctx.lineWidth = 1 / k; ctx.strokeStyle = INK; ctx.strokeRect(at.x - r, at.y - r, r * 2, r * 2);
  }
}
