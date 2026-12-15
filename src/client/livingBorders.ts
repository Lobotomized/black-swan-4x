// Living borders (start menu, Map section): a city's border ripples for a moment when it changes: the city gains or
// loses land, builds, grows, or changes hands. A look only. Off (the default) moves borders as before.
import type { Grid, Point } from '../core/grid';
import type { PlayerView } from '../core/view';

export const RIPPLE_MS = 1100;
export interface Ripple { city: number; start: number; color: string }

/** What about a city makes its border ripple: its land, its buildings, its size, its owner and its radius. */
const signature = (v: PlayerView, c: PlayerView['cities'][number], land: number[]) =>
  `${c.owner}|${c.radius}|${c.buildings.length}|${c.pop?.size ?? 0}|${land.join(',')}`;

/** The cities in sight (now) whose border changed between two views of the same seat. */
export function changedBorders(prev: PlayerView, v: PlayerView): number[] {
  const landOf = (w: PlayerView) => {
    const m = new Map<number, number[]>();
    w.owner.forEach((o, i) => { if (o >= 0) { const l = m.get(o); if (l) l.push(i); else m.set(o, [i]); } });
    return m;
  };
  const before = landOf(prev), after = landOf(v);
  const out: number[] = [];
  for (const c of v.cities) {
    if (!v.visible[c.tile]) continue;
    const old = prev.cities.find(x => x.id === c.id);
    if (!old) continue; // a new city: its founding is shown elsewhere
    if (signature(prev, old, before.get(c.id) ?? []) !== signature(v, c, after.get(c.id) ?? [])) out.push(c.id);
  }
  return out;
}

/** The outer edges of a city's land that the player can see: each with its two ends and the way out of the land. */
export function borderEdges(g: Grid, v: PlayerView, city: number, edgeOf: (i: number, k: number) => number | undefined): { a: Point; b: Point; out: Point }[] {
  const edges: { a: Point; b: Point; out: Point }[] = [];
  for (let i = 0; i < v.owner.length; i++) {
    if (v.owner[i] !== city || !v.visible[i]) continue;
    const poly = g.polygon(i), c = g.center(i);
    for (let k = 0; k < poly.length; k++) {
      const nb = edgeOf(i, k);
      if (nb !== undefined && v.owner[nb] === city) continue;
      const a = poly[k], b = poly[(k + 1) % poly.length];
      const mx = (a.x + b.x) / 2 - c.x, my = (a.y + b.y) / 2 - c.y, d = Math.hypot(mx, my) || 1;
      edges.push({ a, b, out: { x: mx / d, y: my / d } });
    }
  }
  return edges;
}

/**
 * Draws a ripple along a border: a wave that runs along every edge and fades, over a soft glow. `still` (Animations off
 * or reduce motion): only the glow, fading.
 */
export function drawRipple(ctx: CanvasRenderingContext2D, edges: { a: Point; b: Point; out: Point }[], r: Ripple, now: number, px: number, unit: number, still: boolean) {
  const t = (now - r.start) / RIPPLE_MS;
  if (t < 0 || t >= 1 || !edges.length) return;
  const fade = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = r.color;
  // the glow
  ctx.globalAlpha = 0.4 * fade; ctx.lineWidth = (still ? 10 : 8) * px;
  ctx.beginPath();
  for (const e of edges) { ctx.moveTo(e.a.x, e.a.y); ctx.lineTo(e.b.x, e.b.y); }
  ctx.stroke();
  if (!still) {
    // the wave: pushed out of the land and back, travelling along each edge
    // and a fainter echo further out, a little behind it
    const N = 10;
    for (const [lag, alpha, width] of [[0, 0.95, 3], [0.18, 0.5, 1.8]] as const) {
      const tt = Math.max(0, t - lag), amp = unit * 0.11 * (1 - tt);
      ctx.globalAlpha = alpha * fade; ctx.lineWidth = width * px;
      ctx.beginPath();
      for (const e of edges) {
        for (let j = 0; j <= N; j++) {
          const u = j / N, x = e.a.x + (e.b.x - e.a.x) * u, y = e.a.y + (e.b.y - e.a.y) * u;
          const w = Math.sin(u * Math.PI) * Math.sin(u * Math.PI * 2 - tt * Math.PI * 8) * amp * 0.6 + amp * Math.sin(tt * Math.PI) * (1 + lag * 3);
          if (j) ctx.lineTo(x + e.out.x * w, y + e.out.y * w); else ctx.moveTo(x + e.out.x * w, y + e.out.y * w);
        }
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}
