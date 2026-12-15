// Zoom detail (start menu look): zoomed far out, the map reads as a clean atlas (flat colours, clear coasts, no
// glyphs); zoomed in close, fine pencil work appears on each tile (grass tufts, extra trees, hill contours, ripples,
// dunes). A look only. Both fade in over a range of zoom, so nothing jumps.
import type { Grid, Point } from '../core/grid';
import type { Terrain } from '../core/types';
import type { PlayerView } from '../core/view';
import { INK, LAND_FILL, SEPIA, WATER_INK, seeded } from './ink';

/** Camera scales (screen px per tile) where the atlas is full, and where it is gone. */
export const ATLAS_FULL = 18, ATLAS_NONE = 30;
/** Camera scales where the pencil detail starts, and where it is full. */
export const SKETCH_START = 70, SKETCH_FULL = 110;

const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How much of the atlas shows at a camera scale (0..1). */
export const atlasAmount = (scale: number) => 1 - smooth(ATLAS_FULL, ATLAS_NONE, scale);
/** How much pencil detail shows at a camera scale (0..1). */
export const sketchAmount = (scale: number) => smooth(SKETCH_START, SKETCH_FULL, scale);

const ATLAS_FILL: Record<Terrain, string> = { water: '#a9c4cc', plains: '#e3d49c', forest: '#b8c98e', hills: '#d6be86', mountains: '#c4ad8a', desert: '#ecd794' };

/** The atlas: every known tile a flat colour, alike tiles merged, land and water parted by a firm coastline. */
export function buildAtlas(c: HTMLCanvasElement, g: Grid, v: PlayerView, S: number, edgeNeighbor: (i: number, k: number) => number | undefined, sketchFog: boolean) {
  const b = g.bounds();
  c.width = Math.ceil((b.w + 0.5) * S); c.height = Math.ceil((b.h + 0.5) * S);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.clearRect(0, 0, c.width, c.height);
  const poly = (i: number) => g.polygon(i).map(p => ({ x: p.x * S, y: p.y * S }));
  const path = (pts: Point[]) => { ctx.beginPath(); pts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); };
  for (let i = 0; i < g.size; i++) {
    const t = v.terrain[i];
    if (!t) continue;
    path(poly(i));
    ctx.fillStyle = (t !== 'water' && v.land?.[i] && LAND_FILL[v.land[i]!]) || ATLAS_FILL[t];
    ctx.fill();
    // a hairline of the same colour closes the seams between alike tiles
    ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1.2; ctx.stroke();
  }
  // octagon maps: the small gaps take the colour around them
  for (const gap of g.gaps()) {
    const ts = gap.tiles.map(t => v.terrain[t]);
    if (ts.some(t => !t)) continue;
    const fill = ts.filter(t => t === 'water').length >= 2 ? 'water' : ts.find(t => t !== 'water')!;
    path(gap.poly.map(p => ({ x: p.x * S, y: p.y * S })));
    ctx.fillStyle = ATLAS_FILL[fill as Terrain]; ctx.fill(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1.2; ctx.stroke();
  }
  // fine lines between kinds of land, a firm coastline, and the edge of what is known
  ctx.lineCap = 'round';
  for (let i = 0; i < g.size; i++) {
    const t = v.terrain[i];
    if (!t) continue;
    const pts = poly(i);
    for (let k = 0; k < pts.length; k++) {
      const nb = edgeNeighbor(i, k), u = nb === undefined ? undefined : v.terrain[nb];
      const a = pts[k], z = pts[(k + 1) % pts.length];
      if (u === t || (nb !== undefined && nb < i && u)) continue;
      const coast = u != null && (u === 'water') !== (t === 'water');
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(z.x, z.y);
      if (coast) { ctx.strokeStyle = WATER_INK; ctx.lineWidth = S * 0.07; }
      else if (u) { ctx.strokeStyle = SEPIA; ctx.lineWidth = S * 0.02; ctx.globalAlpha = 0.5; }
      else { ctx.strokeStyle = INK; ctx.lineWidth = S * 0.04; ctx.globalAlpha = 0.6; }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
  // what is not in sight now: a veil (Classic fog) or a fade toward the paper (Sketch fog)
  for (let i = 0; i < g.size; i++) {
    if (!v.terrain[i] || v.visible[i]) continue;
    path(poly(i));
    ctx.fillStyle = sketchFog ? 'rgba(234, 220, 184, 0.55)' : 'rgba(95, 80, 62, 0.38)'; ctx.fill();
  }
}

/** Pencil detail for one tile, in world units: built once per tile and kind of land. */
const detailCache = new Map<string, Path2D>();
function tileDetail(g: Grid, i: number, t: Terrain, seed: number): Path2D {
  const key = `${g.shape}:${g.width}:${i}:${t}:${seed}`;
  let p = detailCache.get(key);
  if (p) return p;
  if (detailCache.size > 6000) detailCache.clear();
  p = new Path2D();
  const c = g.center(i), s = g.tileScale(), rng = seeded(i * 131 + seed);
  const spot = () => ({ x: c.x + (rng.next() - 0.5) * 0.62 * s, y: c.y + (rng.next() - 0.5) * 0.56 * s });
  if (t === 'plains') {
    // grass tufts: three or four blades each
    for (let k = 0; k < 7; k++) {
      const q = spot(), h = 0.05 + rng.next() * 0.04;
      for (const dx of [-0.025, 0, 0.025]) { p.moveTo(q.x, q.y); p.lineTo(q.x + dx * 1.6 + (rng.next() - 0.5) * 0.01, q.y - h); }
    }
  } else if (t === 'forest') {
    // small extra trees: a trunk and a round crown, and stippled undergrowth
    for (let k = 0; k < 4; k++) {
      const q = spot(), r = 0.045 + rng.next() * 0.02;
      p.moveTo(q.x, q.y + r * 2.2); p.lineTo(q.x, q.y + r * 0.6);
      p.moveTo(q.x + r, q.y); p.arc(q.x, q.y, r, 0, Math.PI * 2);
    }
    for (let k = 0; k < 10; k++) { const q = spot(); p.moveTo(q.x, q.y); p.lineTo(q.x + 0.012, q.y + 0.006); }
  } else if (t === 'hills') {
    // contour lines: nested arcs
    for (let k = 0; k < 2; k++) {
      const q = spot();
      for (let j = 1; j <= 3; j++) { const w = 0.05 * j; p.moveTo(q.x - w, q.y + 0.01 * j); p.quadraticCurveTo(q.x, q.y - w * 0.8, q.x + w, q.y + 0.01 * j); }
    }
  } else if (t === 'mountains') {
    // scree: short slanted hatching down the slopes
    for (let k = 0; k < 9; k++) { const q = spot(); p.moveTo(q.x, q.y); p.lineTo(q.x + 0.04, q.y + 0.06); }
  } else if (t === 'desert') {
    // dunes and a scatter of sand
    for (let k = 0; k < 3; k++) { const q = spot(); p.moveTo(q.x - 0.12, q.y); p.bezierCurveTo(q.x - 0.06, q.y - 0.05, q.x + 0.02, q.y + 0.03, q.x + 0.12, q.y - 0.02); }
    for (let k = 0; k < 12; k++) { const q = spot(); p.moveTo(q.x, q.y); p.arc(q.x, q.y, 0.006, 0, Math.PI * 2); }
  } else if (t === 'water') {
    // ripples
    for (let k = 0; k < 4; k++) { const q = spot(), w = 0.06 + rng.next() * 0.05; p.moveTo(q.x - w, q.y); p.quadraticCurveTo(q.x - w / 2, q.y - 0.025, q.x, q.y); p.quadraticCurveTo(q.x + w / 2, q.y + 0.025, q.x + w, q.y); }
  }
  detailCache.set(key, p);
  return p;
}

/** Pencil detail over the known tiles on screen, faded in by `amount`. */
export function drawPencilDetail(ctx: CanvasRenderingContext2D, g: Grid, v: PlayerView, rect: { x0: number; y0: number; x1: number; y1: number }, px: number, amount: number) {
  if (amount <= 0) return;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 0.9 * px;
  for (let i = 0; i < g.size; i++) {
    const t = v.terrain[i];
    if (!t) continue;
    const c = g.center(i);
    if (c.x < rect.x0 - 1 || c.x > rect.x1 + 1 || c.y < rect.y0 - 1 || c.y > rect.y1 + 1) continue;
    ctx.strokeStyle = t === 'water' ? WATER_INK : SEPIA;
    ctx.globalAlpha = amount * (v.visible[i] ? 0.55 : 0.3);
    ctx.stroke(tileDetail(g, i, t, v.seed));
  }
  ctx.restore();
}
