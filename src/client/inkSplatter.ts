// Ink splatter (start menu, Map section): a few ink blots and spatters, and small doodles in the cartographer's hand, on
// the empty parchment around the map and on far, unknown land. A look only, settled by the match seed; nothing here
// ever covers a tile the player knows.
import type { Grid, Point } from '../core/grid';
import type { PlayerView } from '../core/view';
import { INK, SEPIA, seeded } from './ink';

export type Doodle = 'ship' | 'creature' | 'hand' | 'vine' | 'sun';
export const DOODLES: Doodle[] = ['ship', 'creature', 'hand', 'vine', 'sun'];
export interface Blot { at: Point; r: number; seed: number; tile?: number }
export interface DoodleSite { at: Point; kind: Doodle; size: number; tilt: number; flip: boolean }
export interface SplatterSites { blots: Blot[]; doodles: DoodleSite[] }

/** Where the blots and doodles go: a ring of parchment around the world, and unknown tiles three or more tiles from
 *  anything known. The margin's marks depend only on the seed and the map's size, so they stay put all match. */
export function splatterSites(g: Grid, v: PlayerView): SplatterSites {
  const b = g.bounds(), rng = seeded(v.seed + 0x5b1a);
  const blots: Blot[] = [], doodles: DoodleSite[] = [];
  // a spot in the margin: just outside one of the four sides
  const marginSpot = (): Point => {
    const side = Math.floor(rng.next() * 4), off = 0.55 + rng.next() * 0.9;
    const u = 0.08 + rng.next() * 0.84;
    return side === 0 ? { x: b.w * u, y: -off } : side === 1 ? { x: b.w + off, y: b.h * u } : side === 2 ? { x: b.w * u, y: b.h + off } : { x: -off, y: b.h * u };
  };
  const far = (p: Point, list: { at: Point }[], d: number) => list.every(q => Math.hypot(q.at.x - p.x, q.at.y - p.y) > d);
  const nBlots = 3 + Math.floor(rng.next() * 3), nDoodles = 2 + Math.floor(rng.next() * 3);
  for (let k = 0; k < nBlots * 4 && blots.length < nBlots; k++) {
    const at = marginSpot();
    if (far(at, blots, 2.5)) blots.push({ at, r: 0.14 + rng.next() * 0.2, seed: Math.floor(rng.next() * 1e9) });
  }
  const kinds = [...DOODLES];
  for (let k = kinds.length - 1; k > 0; k--) { const j = Math.floor(rng.next() * (k + 1)); [kinds[k], kinds[j]] = [kinds[j], kinds[k]]; }
  for (let k = 0; k < nDoodles * 4 && doodles.length < nDoodles; k++) {
    const at = marginSpot();
    if (far(at, doodles, 3) && far(at, blots, 1)) doodles.push({ at, kind: kinds[doodles.length % kinds.length], size: 0.42 + rng.next() * 0.2, tilt: (rng.next() - 0.5) * 0.5, flip: rng.next() < 0.5 });
  }
  // unknown land: now and then a blot, on a tile far from everything the player knows
  const known = (i: number) => v.terrain[i] !== null && v.terrain[i] !== undefined;
  for (let i = 0; i < g.size; i++) {
    if (known(i)) continue;
    const r = seeded(i * 131 + v.seed).next();
    if (r > 0.035) continue;
    if (g.within(i, 3).some(known)) continue;
    const c = g.center(i);
    blots.push({ at: c, r: 0.1 + r * 3, seed: i * 31 + v.seed, tile: i });
  }
  return { blots, doodles };
}

/** A blot: a lumpy pool of ink with a few drops flung around it. */
function drawBlot(ctx: CanvasRenderingContext2D, b: Blot) {
  const rng = seeded(b.seed), n = 11;
  ctx.beginPath();
  for (let k = 0; k <= n; k++) {
    const a = (k / n) * Math.PI * 2, rr = b.r * (0.75 + rng.next() * 0.45);
    const x = b.at.x + Math.cos(a) * rr, y = b.at.y + Math.sin(a) * rr * 0.85;
    if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  ctx.closePath();
  ctx.globalAlpha = 0.62; ctx.fill();
  ctx.globalAlpha = 0.25; ctx.beginPath(); ctx.arc(b.at.x - b.r * 0.2, b.at.y - b.r * 0.2, b.r * 0.35, 0, Math.PI * 2); ctx.fill();
  const drops = 4 + Math.floor(rng.next() * 5);
  ctx.globalAlpha = 0.6;
  for (let k = 0; k < drops; k++) {
    const a = rng.next() * Math.PI * 2, d = b.r * (1.3 + rng.next() * 1.6), rr = b.r * (0.05 + rng.next() * 0.12);
    ctx.beginPath(); ctx.arc(b.at.x + Math.cos(a) * d, b.at.y + Math.sin(a) * d, rr, 0, Math.PI * 2); ctx.fill();
  }
}

/** A doodle, drawn in a size of 1 about (0, 0). */
function drawDoodle(ctx: CanvasRenderingContext2D, kind: Doodle) {
  ctx.beginPath();
  switch (kind) {
    case 'ship':
      ctx.moveTo(-0.5, 0.1); ctx.quadraticCurveTo(0, 0.42, 0.5, 0.1); ctx.lineTo(-0.5, 0.1);
      ctx.moveTo(0, 0.18); ctx.lineTo(0, -0.5);
      ctx.moveTo(0, -0.45); ctx.quadraticCurveTo(0.3, -0.22, 0.02, 0.04);
      ctx.moveTo(0, -0.42); ctx.quadraticCurveTo(-0.26, -0.2, -0.02, 0.0);
      ctx.moveTo(0, -0.5); ctx.lineTo(0.14, -0.55); ctx.lineTo(0, -0.6);
      ctx.moveTo(-0.62, 0.32); ctx.quadraticCurveTo(-0.45, 0.24, -0.3, 0.32); ctx.quadraticCurveTo(-0.15, 0.4, 0, 0.32);
      ctx.quadraticCurveTo(0.15, 0.24, 0.3, 0.32); ctx.quadraticCurveTo(0.45, 0.4, 0.62, 0.32);
      break;
    case 'creature':
      ctx.moveTo(-0.6, 0.15); ctx.bezierCurveTo(-0.4, -0.35, -0.15, 0.35, 0.05, -0.05); ctx.bezierCurveTo(0.2, -0.35, 0.4, -0.3, 0.5, -0.1);
      ctx.moveTo(0.5, -0.1); ctx.lineTo(0.62, -0.16); ctx.moveTo(0.5, -0.1); ctx.lineTo(0.6, -0.02);
      ctx.moveTo(-0.32, -0.12); ctx.lineTo(-0.26, -0.28); ctx.lineTo(-0.18, -0.1);
      ctx.moveTo(0.12, -0.18); ctx.lineTo(0.2, -0.34); ctx.lineTo(0.28, -0.2);
      ctx.moveTo(-0.6, 0.15); ctx.quadraticCurveTo(-0.7, 0.3, -0.55, 0.32);
      ctx.moveTo(-0.7, 0.42); ctx.quadraticCurveTo(-0.35, 0.34, 0, 0.42); ctx.quadraticCurveTo(0.35, 0.5, 0.7, 0.42);
      break;
    case 'hand':
      // a manicule: a cuff, a fist and a pointing finger
      ctx.rect(-0.62, -0.14, 0.16, 0.3);
      ctx.moveTo(-0.46, -0.16); ctx.quadraticCurveTo(-0.2, -0.24, -0.02, -0.1); ctx.lineTo(0.55, -0.1); ctx.quadraticCurveTo(0.62, -0.03, 0.55, 0.03); ctx.lineTo(0.0, 0.03);
      ctx.moveTo(0.0, 0.03); ctx.quadraticCurveTo(0.08, 0.1, 0.0, 0.16); ctx.lineTo(-0.1, 0.16); ctx.quadraticCurveTo(-0.02, 0.22, -0.1, 0.28);
      ctx.lineTo(-0.22, 0.28); ctx.quadraticCurveTo(-0.38, 0.28, -0.46, 0.16);
      break;
    case 'vine':
      ctx.moveTo(-0.6, 0.2); ctx.bezierCurveTo(-0.3, -0.3, 0.1, 0.4, 0.45, -0.1);
      ctx.moveTo(0.45, -0.1); ctx.arc(0.36, -0.1, 0.09, 0, Math.PI * 1.6);
      for (const [x, y, a] of [[-0.42, -0.02, -0.8], [-0.12, 0.08, 0.9], [0.16, 0.1, -0.7]] as const) {
        ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * 0.16 - 0.05, y + Math.sin(a) * 0.16, x + Math.cos(a) * 0.2, y + Math.sin(a) * 0.2);
        ctx.quadraticCurveTo(x + Math.cos(a) * 0.12 + 0.05, y + Math.sin(a) * 0.04, x, y);
      }
      break;
    case 'sun':
      ctx.arc(0, 0, 0.22, 0, Math.PI * 2);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2, r1 = 0.3, r2 = k % 2 ? 0.42 : 0.52;
        ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.lineTo(Math.cos(a + 0.12) * r2, Math.sin(a + 0.12) * r2);
      }
      ctx.moveTo(-0.09, -0.05); ctx.arc(-0.08, -0.05, 0.012, 0, Math.PI * 2);
      ctx.moveTo(0.1, -0.05); ctx.arc(0.08, -0.05, 0.012, 0, Math.PI * 2);
      ctx.moveTo(-0.08, 0.07); ctx.quadraticCurveTo(0, 0.13, 0.08, 0.07);
      break;
  }
  ctx.stroke();
}

/** Draws the blots and doodles in `rect`; a blot on a tile the player has since come to know is left out. */
export function drawSplatter(ctx: CanvasRenderingContext2D, s: SplatterSites, v: PlayerView, px: number, rect: { x0: number; y0: number; x1: number; y1: number }) {
  const inRect = (p: Point, pad: number) => p.x > rect.x0 - pad && p.x < rect.x1 + pad && p.y > rect.y0 - pad && p.y < rect.y1 + pad;
  ctx.save();
  ctx.fillStyle = INK;
  for (const b of s.blots) {
    if (!inRect(b.at, 2) || (b.tile !== undefined && v.terrain[b.tile] !== null && v.terrain[b.tile] !== undefined)) continue;
    drawBlot(ctx, b);
  }
  ctx.globalAlpha = 0.7; ctx.strokeStyle = SEPIA; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const d of s.doodles) {
    if (!inRect(d.at, 1)) continue;
    ctx.save();
    ctx.translate(d.at.x, d.at.y); ctx.rotate(d.tilt); ctx.scale(d.flip ? -d.size : d.size, d.size);
    ctx.lineWidth = (1.3 * px) / d.size;
    drawDoodle(ctx, d.kind);
    ctx.restore();
  }
  ctx.restore();
}
