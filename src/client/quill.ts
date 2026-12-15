// Quill cursor (start menu look): a quill for the pointer over the map, and the tile under it traced in pencil, the
// strokes drawn in as the pointer moves. A look only. With "reduce motion" the trace appears at once.
import type { Point } from '../core/grid';
import { seeded } from './ink';

const QUILL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
<path d="M3 29 L6.5 22.5 Q12 10 29 2 Q25 14 13.5 22 Z" fill="#f4ead0" stroke="#2a1d12" stroke-width="1.2" stroke-linejoin="round"/>
<path d="M6.5 22.5 Q15 13 27 4.5 M10 18.6 L13.2 19.4 M13.4 14.8 L17 15.8 M17 11.4 L20.6 12.2 M20.6 8.4 L23.8 9" fill="none" stroke="#6b4a2b" stroke-width="0.9" stroke-linecap="round"/>
<path d="M3 29 L5.2 24.4 L7.6 25.6 Z" fill="#2a1d12"/></svg>`;
/** The pointer: the quill's nib is its hot spot; a crosshair where custom cursors are not drawn. */
export const QUILL_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(QUILL_SVG)}") 3 29, crosshair`;

/** How long the pencil takes to go round a tile. */
export const TRACE_MS = 280;
const GRAPHITE = '#45434a';

/** The tile under the pointer, traced in pencil: each edge a stroke that runs a little past its corners, gone over twice. */
export function drawPencilTrace(ctx: CanvasRenderingContext2D, poly: Point[], tile: number, since: number, now: number, px: number, still: boolean) {
  const t = still ? 1 : Math.min(1, (now - since) / TRACE_MS);
  ctx.save();
  // a light graphite shading inside, laid down as the trace closes
  ctx.beginPath(); poly.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
  ctx.fillStyle = GRAPHITE; ctx.globalAlpha = 0.07 * t; ctx.fill();
  ctx.strokeStyle = GRAPHITE; ctx.lineCap = 'round';
  for (let pass = 0; pass < 2; pass++) {
    // the second pass starts a little later and wanders a little more
    const f = still ? 1 : Math.max(0, Math.min(1, (t - pass * 0.25) / 0.75));
    if (f <= 0) continue;
    const rng = seeded(tile * 7 + 3 + pass * 101);
    const wob = (pass + 1) * 1.6 * px, over = 0.08 + pass * 0.05;
    const n = poly.length, upto = f * n;
    // a hair inside the tile's own ink edge, so the pencil reads beside it
    const cx = poly.reduce((a, p) => a + p.x, 0) / n, cy = poly.reduce((a, p) => a + p.y, 0) / n, inset = 0.06 + pass * 0.03;
    const pts = poly.map(p => ({ x: p.x + (cx - p.x) * inset, y: p.y + (cy - p.y) * inset }));
    ctx.globalAlpha = pass ? 0.45 : 0.75; ctx.lineWidth = (pass ? 1.3 : 2) * px;
    ctx.beginPath();
    for (let k = 0; k < n && k < upto; k++) {
      const a = pts[k], b = pts[(k + 1) % n], part = Math.min(1, upto - k);
      const ax = a.x - (b.x - a.x) * over, ay = a.y - (b.y - a.y) * over;
      const bx = a.x + (b.x - a.x) * (1 + over), by = a.y + (b.y - a.y) * (1 + over);
      const j = () => (rng.next() - 0.5) * wob;
      const ex = ax + (bx - ax) * part, ey = ay + (by - ay) * part;
      ctx.moveTo(ax + j(), ay + j());
      ctx.quadraticCurveTo((ax + ex) / 2 + j(), (ay + ey) / 2 + j(), ex + j(), ey + j());
    }
    ctx.stroke();
  }
  ctx.restore();
}
