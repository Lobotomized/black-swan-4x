// Caravan routes (start menu, Map section): every trade route you can see is drawn as a dotted line from city to city,
// the way an old map marks a road or a sea lane, with a tiny caravan (or a ship, on a route over the sea) walking along
// it. A look only: it reads the view's trade routes and draws over the map, and changes nothing in play. Off (the
// default) draws nothing. With Animations off, or reduce motion set on the device, each caravan stands still halfway.
// Routes need the Trade routes option: without it the view has none, and nothing is drawn.
import type { Grid, Point } from '../core/grid';
import type { PlayerView } from '../core/view';

/** A route ready to draw: the points of its line (smoothed through the tile centres), its length, its realm's colour. */
export interface CaravanLine { pts: Point[]; len: number; sea: boolean; color: string; owner: number; key: string; phase: number; tiles: number[] }

/** The lines for the routes in the view: one for each route (a route both ways between two cities is drawn once). */
export function caravanLines(g: Grid, v: PlayerView): CaravanLine[] {
  const out: CaravanLine[] = [], seen = new Set<string>();
  for (const r of v.tradeWays ?? []) {
    if (r.way.length < 2) continue;
    const key = `${Math.min(r.from, r.to)}-${Math.max(r.from, r.to)}-${r.owner}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const pts = smooth(r.way.map(t => g.center(t)));
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    out.push({ pts, len, sea: r.sea, color: v.players[r.owner]?.color ?? '#6b4a2b', owner: r.owner, key, phase: ((r.from * 7919 + r.to * 104729) % 1000) / 1000, tiles: r.way });
  }
  return out;
}

/** A gentle curve through the tile centres (corners cut by quadratic arcs), sampled into short steps. */
function smooth(c: Point[]): Point[] {
  if (c.length < 3) return c;
  const out: Point[] = [c[0]];
  for (let i = 1; i < c.length - 1; i++) {
    const a = mid(c[i - 1], c[i]), b = mid(c[i], c[i + 1]);
    if (i === 1) out.push(a);
    for (let k = 1; k <= 6; k++) {
      const t = k / 6, u = 1 - t;
      out.push({ x: u * u * a.x + 2 * u * t * c[i].x + t * t * b.x, y: u * u * a.y + 2 * u * t * c[i].y + t * t * b.y });
    }
  }
  out.push(c[c.length - 1]);
  return out;
}
const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Where along a line a caravan is (0 the sending city, 1 the other), and which way it faces. */
export function along(l: CaravanLine, f: number): { at: Point; angle: number } {
  let want = Math.max(0, Math.min(1, f)) * l.len;
  for (let i = 1; i < l.pts.length; i++) {
    const a = l.pts[i - 1], b = l.pts[i], d = Math.hypot(b.x - a.x, b.y - a.y);
    if (want <= d || i === l.pts.length - 1) {
      const t = d ? Math.min(1, want / d) : 0;
      return { at: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, angle: Math.atan2(b.y - a.y, b.x - a.x) };
    }
    want -= d;
  }
  return { at: l.pts[0], angle: 0 };
}

/** The caravan's place at time `now`: there and back again, resting a moment in each city (halfway when `still`). */
export function caravanAt(l: CaravanLine, now: number, still: boolean): { f: number; back: boolean } {
  if (still) return { f: 0.5, back: false };
  // about 1.6 tiles a second, whatever the route's length (unit = the distance between centres)
  const trip = Math.max(2.5, l.tiles.length / 1.6) + 0.8;
  const t = ((now / 1000 / trip + l.phase) % 2 + 2) % 2;
  const back = t >= 1, s = back ? t - 1 : t;
  const f = Math.max(0, Math.min(1, (s * trip - 0.4) / (trip - 0.8)));
  return { f: back ? 1 - f : f, back };
}

const inRect = (p: Point, r: { x0: number; y0: number; x1: number; y1: number }, pad: number) => p.x > r.x0 - pad && p.x < r.x1 + pad && p.y > r.y0 - pad && p.y < r.y1 + pad;

/** Draws every route: a dotted line in the realm's colour over a faint paper halo, and its caravan or ship. A caravan
 *  shows only on a tile you see now (your own always). `inked`: the Inked map (finer, darker ink). */
export function drawCaravans(ctx: CanvasRenderingContext2D, lines: CaravanLine[], v: PlayerView, now: number, px: number, unit: number,
  rect: { x0: number; y0: number; x1: number; y1: number }, still: boolean, inked: boolean) {
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const l of lines) {
    if (!l.pts.some(p => inRect(p, rect, unit))) continue;
    ctx.beginPath(); ctx.moveTo(l.pts[0].x, l.pts[0].y);
    for (let i = 1; i < l.pts.length; i++) ctx.lineTo(l.pts[i].x, l.pts[i].y);
    // a soft paper halo under the dots, so they read on any land
    ctx.setLineDash([]); ctx.strokeStyle = 'rgba(246, 238, 216, 0.55)'; ctx.lineWidth = unit * 0.09; ctx.stroke();
    // the dots: round for a land road, longer dashes for a sea lane; the realm's colour, darkened like ink
    ctx.strokeStyle = l.color; ctx.globalAlpha = inked ? 0.95 : 0.85;
    ctx.lineWidth = unit * (l.sea ? 0.035 : 0.045);
    ctx.setLineDash(l.sea ? [unit * 0.11, unit * 0.09] : [0.001, unit * 0.12]);
    ctx.lineDashOffset = still ? 0 : -(now / 1000) * unit * 0.25;
    ctx.stroke();
    ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.lineDashOffset = 0;
    // the caravan (or ship)
    const pos = caravanAt(l, now, still), { at, angle } = along(l, pos.f);
    const tile = l.tiles[Math.min(l.tiles.length - 1, Math.round(pos.f * (l.tiles.length - 1)))];
    if (l.owner !== v.me && !v.visible[tile]) continue;
    if (!inRect(at, rect, unit)) continue;
    const facing = Math.cos(angle) * (pos.back ? -1 : 1) < 0 ? -1 : 1;
    if (l.sea) drawShip(ctx, at, unit * 0.36, facing, l.color, still ? 0 : now / 1000 + l.phase * 9, px);
    else drawCaravan(ctx, at, unit * 0.36, facing, l.color, still ? 0 : now / 1000 * 6 + l.phase * 9, px);
  }
  ctx.restore();
}

const INK = '#2b1d12', PAPER = '#f4ecd8';

/** A tiny caravan: a pack camel led along, a bale on its back in the realm's colour. `step` swings its legs. */
export function drawCaravan(ctx: CanvasRenderingContext2D, at: Point, s: number, facing: number, color: string, step: number, px: number) {
  ctx.save();
  ctx.translate(at.x, at.y - s * 0.25); ctx.scale(facing * s / 10, s / 10);
  ctx.lineWidth = Math.max(0.7, 1.1 * px * 10 / s); ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // shadow
  ctx.fillStyle = 'rgba(40, 28, 16, 0.18)'; ctx.beginPath(); ctx.ellipse(0, 6.2, 7.5, 1.4, 0, 0, Math.PI * 2); ctx.fill();
  // legs, swinging in pairs
  const sw = Math.sin(step) * 1.4;
  ctx.beginPath();
  ctx.moveTo(-4, 1.5); ctx.lineTo(-4.5 + sw, 6); ctx.moveTo(-2.6, 1.5); ctx.lineTo(-2.4 - sw, 6);
  ctx.moveTo(3, 1.5); ctx.lineTo(2.6 - sw, 6); ctx.moveTo(4.2, 1.5); ctx.lineTo(4.6 + sw, 6);
  ctx.stroke();
  // body with a hump, neck and head
  ctx.beginPath();
  ctx.moveTo(-5.4, 1.8); ctx.quadraticCurveTo(-6, -1.6, -3.4, -2.2); ctx.quadraticCurveTo(-1, -5.4, 1.4, -2.4);
  ctx.quadraticCurveTo(4, -2.4, 5, -0.6); ctx.quadraticCurveTo(6.6, -3.6, 7.2, -5.6); ctx.lineTo(8.8, -5.4); ctx.lineTo(8.6, -4.4);
  ctx.quadraticCurveTo(7.6, -3.6, 6.4, 0.6); ctx.quadraticCurveTo(5.6, 2.2, 4.2, 2); ctx.lineTo(-4.4, 2.2); ctx.closePath();
  ctx.fillStyle = '#c9a66b'; ctx.fill(); ctx.stroke();
  // the bale on its back, in the realm's colour, roped
  ctx.beginPath(); ctx.rect(-3.6, -4.6, 4.2, 2.8); ctx.fillStyle = color; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-1.5, -4.6); ctx.lineTo(-1.5, -1.8); ctx.strokeStyle = PAPER; ctx.lineWidth *= 0.8; ctx.stroke();
  // the driver walking ahead, a stick figure with a staff
  ctx.strokeStyle = INK;
  ctx.beginPath(); ctx.arc(11.6, -3.4, 1.1, 0, Math.PI * 2); ctx.fillStyle = PAPER; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(11.6, -2.3); ctx.lineTo(11.6, 1.6); ctx.moveTo(11.6, 1.6); ctx.lineTo(10.8 - sw * 0.5, 5.8); ctx.moveTo(11.6, 1.6); ctx.lineTo(12.4 + sw * 0.5, 5.8);
  ctx.moveTo(11.6, -1); ctx.lineTo(9, -3.4); ctx.moveTo(13.4, -4.8); ctx.lineTo(13.4, 5.8); ctx.moveTo(11.6, -1); ctx.lineTo(13.4, -0.4);
  ctx.stroke();
  ctx.restore();
}

/** A tiny trading ship: a round hull, one mast, a square sail in the realm's colour. `t` rocks it on the swell. */
export function drawShip(ctx: CanvasRenderingContext2D, at: Point, s: number, facing: number, color: string, t: number, px: number) {
  ctx.save();
  ctx.translate(at.x, at.y - s * 0.2); ctx.rotate(Math.sin(t * 1.7) * 0.08); ctx.scale(facing * s / 10, s / 10);
  ctx.lineWidth = Math.max(0.7, 1.1 * px * 10 / s); ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // wake
  ctx.beginPath(); ctx.moveTo(-9, 4.4); ctx.quadraticCurveTo(-11.5, 4, -13.5, 4.8); ctx.moveTo(-8.4, 5.4); ctx.quadraticCurveTo(-10.6, 5.6, -12.4, 6.6);
  ctx.strokeStyle = 'rgba(43, 29, 18, 0.5)'; ctx.stroke(); ctx.strokeStyle = INK;
  // hull
  ctx.beginPath(); ctx.moveTo(-8.6, 0.4); ctx.lineTo(8.2, 0.4); ctx.quadraticCurveTo(7.6, 4.6, 3.6, 4.8); ctx.lineTo(-5.4, 4.8); ctx.quadraticCurveTo(-8, 4, -8.6, 0.4); ctx.closePath();
  ctx.fillStyle = '#8a5a32'; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-7.6, 2.4); ctx.lineTo(7.4, 2.4); ctx.stroke();
  // mast and sail
  ctx.beginPath(); ctx.moveTo(0, 0.4); ctx.lineTo(0, -10.4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-4.8, -9); ctx.quadraticCurveTo(-0.2, -7.8, 4.8, -9); ctx.quadraticCurveTo(5.8, -5, 4.8, -1.6); ctx.quadraticCurveTo(0, -0.6, -4.8, -1.6); ctx.quadraticCurveTo(-3.8, -5, -4.8, -9); ctx.closePath();
  ctx.fillStyle = color; ctx.fill(); ctx.stroke();
  // pennant
  ctx.beginPath(); ctx.moveTo(0, -10.4); ctx.lineTo(3.6, -11.2); ctx.lineTo(0, -12); ctx.closePath(); ctx.fillStyle = PAPER; ctx.fill(); ctx.stroke();
  ctx.restore();
}
