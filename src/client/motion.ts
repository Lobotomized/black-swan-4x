// Animations (start menu): a look only. Off keeps the map's old motion (a straight slide, a die that wobbles, a fading
// cross); On walks units tile by tile, throws the battle dice, lunges or shoots at the foe, and washes newly claimed
// land in its owner's colour. Nothing here changes play, and every effect is short so turns are not slowed.
import type { Grid, Point } from '../core/grid';
import { INK, seeded } from './ink';

export type MotionStyle = 'off' | 'on' | 'random';
/** The motion a match uses: Random is settled by the match seed (apart from the map and fog styles' rolls). */
export const motionLook = (style: MotionStyle, seed: number): 'off' | 'on' => (style === 'random' ? (seeded(seed + 0x3a71).next() < 0.5 ? 'off' : 'on') : style);
/** The system's "reduce motion" setting turns the new animations off (the old, quieter ones stay). */
export const reducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The longest a walk may take, whatever its length. */
export const WALK_MAX_MS = 900;
const STEP_MS = 210;
/** A unit's walk: the points it passes through, one hop per tile. */
export interface Walk { pts: Point[]; start: number; step: number; hop: boolean }
/** An attacker's lunge toward its foe and back. */
export interface Lunge { toward: Point; start: number }
/** A shot (archers, a city's guns, a ship's bombardment) flying to its target. */
export interface Shot { from: Point; to: Point; start: number }
export const SHOT_MS = 380;
export const LUNGE_MS = 360;
/** Where a blow lands: inked slashes and a burst. */
export interface Impact { at: Point; start: number }
export const IMPACT_MS = 420;
/** Newly claimed land: a wash spreading over the tile. */
export interface Claim { tile: number; start: number; color: string }
export const CLAIM_MS = 650;
/** A little dust where a hop lands. */
export interface Puff { at: Point; start: number }
const PUFF_MS = 380;

/** The tiles a unit most likely walked: its planned path where that reaches the tile, else the shortest way on the grid. */
export function routeFor(g: Grid, from: number, to: number, planned?: number[]): number[] {
  if (planned) {
    const k = planned.indexOf(to);
    if (k >= 0 && (planned[0] === from || g.neighbors(from).includes(planned[0]))) return planned.slice(planned[0] === from ? 1 : 0, k + 1);
  }
  if (g.distance(from, to) > 8) return [to];
  const prev = new Map<number, number>([[from, from]]);
  let front = [from];
  for (let d = 0; d < 8 && front.length && !prev.has(to); d++) {
    const next: number[] = [];
    for (const t of front) for (const n of g.neighbors(t)) if (!prev.has(n)) { prev.set(n, t); next.push(n); }
    front = next;
  }
  if (!prev.has(to)) return [to];
  const path: number[] = [];
  for (let t = to; t !== from; t = prev.get(t)!) path.unshift(t);
  return path;
}

export function makeWalk(pts: Point[], start: number, hop: boolean): Walk {
  const steps = Math.max(1, pts.length - 1);
  return { pts, start, step: Math.min(STEP_MS, WALK_MAX_MS / steps), hop };
}
export const walkEnd = (w: Walk) => w.start + w.step * Math.max(1, w.pts.length - 1);

/** Where a walking unit is drawn now, and how high it is off the ground (0 to 1). */
export function walkAt(w: Walk, now: number): { at: Point; lift: number; done: boolean } {
  const steps = Math.max(1, w.pts.length - 1);
  const t = Math.max(0, (now - w.start) / w.step);
  if (t >= steps) return { at: w.pts[w.pts.length - 1], lift: 0, done: true };
  const k = Math.floor(t), f = t - k;
  const a = w.pts[k], b = w.pts[Math.min(k + 1, w.pts.length - 1)];
  const e = f < 0.5 ? 2 * f * f : 1 - (-2 * f + 2) ** 2 / 2;
  return { at: { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e }, lift: w.hop ? Math.sin(Math.PI * f) : 0, done: false };
}

/** How far an attacker leans toward its foe: out fast, back slower. */
export function lungeOffset(l: Lunge, from: Point, now: number): Point {
  const t = (now - l.start) / LUNGE_MS;
  if (t < 0 || t >= 1) return { x: 0, y: 0 };
  const k = t < 0.35 ? (t / 0.35) ** 2 : 1 - ((t - 0.35) / 0.65) ** 1.5;
  const dx = l.toward.x - from.x, dy = l.toward.y - from.y, d = Math.hypot(dx, dy) || 1;
  const reach = Math.min(0.42, d * 0.45);
  return { x: (dx / d) * reach * k, y: (dy / d) * reach * k };
}

/** A struck unit shudders for a moment. */
export function shakeOffset(start: number, now: number, r: number): Point {
  const t = (now - start) / 300;
  if (t < 0 || t >= 1) return { x: 0, y: 0 };
  return { x: Math.sin(t * 38) * (1 - t) * r * 0.22, y: 0 };
}

export function drawShot(ctx: CanvasRenderingContext2D, s: Shot, now: number, px: number) {
  const t = (now - s.start) / SHOT_MS;
  if (t < 0 || t >= 1) return;
  const d = Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y);
  const at = (u: number) => ({ x: s.from.x + (s.to.x - s.from.x) * u, y: s.from.y + (s.to.y - s.from.y) * u - Math.sin(Math.PI * u) * d * 0.3 });
  ctx.save();
  ctx.lineCap = 'round';
  // a fading trail of ink behind the shot
  for (let k = 6; k >= 1; k--) {
    const u = Math.max(0, t - k * 0.035), p = at(u), q = at(Math.max(0, u - 0.035));
    ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(p.x, p.y);
    ctx.strokeStyle = INK; ctx.globalAlpha = 0.5 * (1 - k / 7); ctx.lineWidth = (3.2 - k * 0.35) * px; ctx.stroke();
  }
  const p = at(t);
  ctx.globalAlpha = 1; ctx.fillStyle = INK;
  ctx.beginPath(); ctx.arc(p.x, p.y, 3.2 * px, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

export function drawImpact(ctx: CanvasRenderingContext2D, im: Impact, now: number, px: number, r: number) {
  const t = (now - im.start) / IMPACT_MS;
  if (t < 0 || t >= 1) return;
  ctx.save();
  ctx.lineCap = 'round';
  // a burst ring
  ctx.beginPath(); ctx.arc(im.at.x, im.at.y, r * (0.6 + t * 1.1), 0, Math.PI * 2);
  ctx.strokeStyle = '#8c2b1e'; ctx.globalAlpha = (1 - t) * 0.8; ctx.lineWidth = (4 - t * 3) * px; ctx.stroke();
  // three slashes, drawn one after another
  for (let k = 0; k < 3; k++) {
    const f = Math.max(0, Math.min(1, (t - k * 0.08) / 0.3));
    if (!f) continue;
    const off = (k - 1) * r * 0.42;
    const ax = im.at.x - r * 0.75 + off, ay = im.at.y - r * 0.8, bx = im.at.x + r * 0.55 + off, by = im.at.y + r * 0.7;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + (bx - ax) * f, ay + (by - ay) * f);
    ctx.strokeStyle = '#8c2b1e'; ctx.globalAlpha = t < 0.6 ? 1 : (1 - t) / 0.4; ctx.lineWidth = 3 * px; ctx.stroke();
  }
  ctx.restore();
}

export function drawPuff(ctx: CanvasRenderingContext2D, p: Puff, now: number, r: number) {
  const t = (now - p.start) / PUFF_MS;
  if (t < 0 || t >= 1) return;
  ctx.save();
  ctx.fillStyle = '#7a6a4f';
  ctx.globalAlpha = 0.45 * (1 - t);
  for (let k = 0; k < 5; k++) {
    const a = Math.PI * (0.05 + k * 0.225), d = r * (0.55 + t * 0.6);
    ctx.beginPath(); ctx.arc(p.at.x + Math.cos(a) * d * 1.3 * (k % 2 ? 1 : -1) * 0.8, p.at.y + r * 0.75 - Math.sin(a) * d * 0.25, r * 0.12 * (1 - t * 0.5), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

export const puffDone = (p: Puff, now: number) => now - p.start >= PUFF_MS;

/** A claimed tile: its owner's colour spreads from the middle, then settles into the border wash beneath. */
export function drawClaim(ctx: CanvasRenderingContext2D, poly: readonly Point[], center: Point, c: Claim, now: number, px: number) {
  const t = (now - c.start) / CLAIM_MS;
  if (t < 0 || t >= 1) return;
  const reach = Math.max(...poly.map(p => Math.hypot(p.x - center.x, p.y - center.y)));
  const grow = 1 - (1 - Math.min(1, t / 0.6)) ** 3;
  ctx.save();
  ctx.beginPath(); poly.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
  ctx.save(); ctx.clip();
  ctx.beginPath(); ctx.arc(center.x, center.y, reach * grow, 0, Math.PI * 2);
  ctx.fillStyle = c.color; ctx.globalAlpha = 0.42 * (1 - t); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = c.color; ctx.globalAlpha = grow * (1 - t); ctx.lineWidth = 2.4 * px; ctx.stroke();
  ctx.restore();
}
