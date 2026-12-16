// Ship wakes (start menu, Map section): a ship that moves leaves a short V of white foam behind it, which spreads and
// fades. A look only: it follows the path the ship is drawn along and changes nothing in play. Only on water the player
// sees now. With Animations off, or reduce motion set on the device, the foam still shows and fades, but does not spread.
import type { Point } from '../core/grid';

/** How long a stretch of foam lasts after the ship passed it (ms). */
export const WAKE_MS = 2200;
/** The trail is sampled every this many ms of sailing. */
const SPACING_MS = 24;
/** At most this many wakes at once, so a big fleet stays cheap. */
export const MAX_WAKES = 40;

/** A ship's run: the points it is drawn through, when it set off, and how long each hop takes. */
export interface Wake { pts: Point[]; tiles: number[]; start: number; step: number; eased: boolean }

/** A wake that follows a ship drawn hop by hop (each hop eased in and out, as the renderer's walks are).
 *  `tiles[k]` is the tile at `pts[k]`, so foam is laid only over water the player sees. */
export function makeWake(pts: Point[], tiles: number[], start: number, step: number, eased = true): Wake { return { pts, tiles, start, step, eased }; }

export const wakeEnd = (w: Wake) => w.start + w.step * Math.max(1, w.pts.length - 1) + WAKE_MS;

/** Where the ship is `ms` after it set off, and which way it is heading. */
function along(w: Wake, ms: number): { at: Point; ang: number; tile: number } {
  const steps = Math.max(1, w.pts.length - 1);
  const t = Math.min(steps - 1e-6, Math.max(0, ms / w.step));
  const k = Math.floor(t), f = t - k, kb = Math.min(k + 1, w.pts.length - 1);
  const a = w.pts[k], b = w.pts[kb];
  const e = !w.eased ? f : f < 0.5 ? 2 * f * f : 1 - (-2 * f + 2) ** 2 / 2;
  return { at: { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e }, ang: Math.atan2(b.y - a.y, b.x - a.x), tile: w.tiles[e < 0.5 ? k : kb] };
}

/** A point of the trail: where the ship was, its heading there, and the foam's age from 0 (just left) to 1 (gone). */
export interface Foam { at: Point; ang: number; age: number; tile: number }

/** The trail of a wake at time `now`: a point for every stretch the ship has already sailed, the oldest first, ending
 *  where the ship is now. */
export function wakeFoam(w: Wake, now: number): Foam[] {
  const sailed = now - w.start, total = w.step * Math.max(1, w.pts.length - 1);
  if (sailed <= 0) return [];
  const out: Foam[] = [];
  // the eased hops slow at each tile; only lay foam where the ship was moving at speed
  const upTo = Math.min(sailed, total);
  for (let ms = 0; ms <= upTo + SPACING_MS - 1e-6; ms += SPACING_MS) {
    const at = Math.min(ms, upTo), age = (now - (w.start + at)) / WAKE_MS;
    if (age >= 1) continue;
    const p = along(w, at);
    out.push({ at: p.at, ang: p.ang, age: Math.max(0, age), tile: p.tile });
  }
  return out;
}

/** Draws a wake's foam: two arms of a V that widen behind the ship, white crests over a thin shadow so they read on pale
 *  paper, and churned water along the middle. `size`: a seal's radius; `water`: whether a tile is water in sight;
 *  `still`: no spreading (Animations off or reduce motion). `inked`: the Inked map's cooler ink. */
export function drawWake(ctx: CanvasRenderingContext2D, w: Wake, now: number, size: number, px: number, water: (tile: number) => boolean, still: boolean, inked: boolean) {
  const trail = wakeFoam(w, now);
  if (trail.length < 2) return;
  const shade = inked ? '36, 64, 107' : '63, 100, 118';
  // the waterline under the seal, where the hull would meet the water
  const drop = size * 0.62;
  // how far back along the trail each point lies from the ship: the V opens with it, and spreads a little more as it ages
  const back: number[] = new Array(trail.length).fill(0);
  for (let k = trail.length - 2; k >= 0; k--) back[k] = back[k + 1] + Math.hypot(trail[k + 1].at.x - trail[k].at.x, trail[k + 1].at.y - trail[k].at.y);
  const halfOf = (k: number) => size * (0.1 + Math.min(1.1, back[k] / (size * 3.2)) * 0.62 + (still ? 0 : trail[k].age * 0.35));
  const arm = (k: number, side: number) => {
    const f = trail[k], half = halfOf(k);
    const nx = -Math.sin(f.ang), ny = Math.cos(f.ang);
    return { x: f.at.x + nx * half * side, y: f.at.y + drop + ny * half * side * 0.7 };
  };
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (let k = 1; k < trail.length; k++) {
    const a = trail[k - 1], b = trail[k];
    if (!water(a.tile) || !water(b.tile)) continue;
    const fade = (1 - (a.age + b.age) / 2) ** 1.3;
    if (fade < 0.02) continue;
    for (const side of [-1, 1]) {
      const p = arm(k - 1, side), q = arm(k, side);
      ctx.beginPath(); ctx.moveTo(p.x, p.y + 1.1 * px); ctx.lineTo(q.x, q.y + 1.1 * px);
      ctx.strokeStyle = `rgba(${shade}, ${0.4 * fade})`; ctx.lineWidth = 1.5 * px; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y);
      ctx.strokeStyle = `rgba(255, 255, 250, ${0.95 * fade})`; ctx.lineWidth = (2.8 - 1.4 * a.age) * px; ctx.stroke();
    }
    // churned water down the middle, fading sooner
    const churn = Math.max(0, 1 - a.age * 2.2);
    if (churn > 0.02) {
      ctx.beginPath(); ctx.moveTo(a.at.x, a.at.y + drop); ctx.lineTo(b.at.x, b.at.y + drop);
      ctx.strokeStyle = `rgba(255, 255, 250, ${0.6 * churn})`; ctx.lineWidth = (4 + a.age * 6) * px; ctx.stroke();
    }
  }
  ctx.restore();
}
