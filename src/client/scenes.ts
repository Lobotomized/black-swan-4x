// Three short scenes on the map, each its own look on the start menu (Map section), tied to what happens in a match
// rather than to any one unit, so they play for every unit with the same ability:
// - Island rising: a unit with Turn to island becomes an island. The sea rings out, a shell rises from the water, grass
//   and trees spread over it, and the new city appears on it (about two seconds). Afterwards the island keeps the shape
//   of what it was, with a head and flippers at the shore (see remains.ts).
// - Raising the dead: any summoned unit climbs into the world in its school's way: out of cracked earth with a bony hand
//   for Death, out of a sapling's roots for Nature, down a column of light for the Holy, out of an ink swirl otherwise.
//   Death leaves a grave mound behind for a few turns.
// - Arrival from the sky: a unit given by a discovery (the Angel each time the skill is learned) or found in ruins
//   comes down a shaft of light onto its city or tile and lands with a puff of dust.
// Looks only: they read the view's events and change nothing in play. With Animations off, or reduce motion set on the
// device, no scene plays: the unit simply stands there (the grave mound and the island's shape still show).
import type { Point } from '../core/grid';
import { type School, SCHOOL_INK } from './unitKinds';
import { leaf } from './unitLife';

export type SceneKind = 'island' | 'rise' | 'descend';
export interface Scene { kind: SceneKind; tile: number; at: Point; poly: readonly Point[]; unit?: number; school?: School; start: number; seed: number }
export const SCENE_MS: Record<SceneKind, number> = { island: 2200, rise: 1600, descend: 1700 };
export const MAX_SCENES = 12;
export const sceneDone = (s: Scene, now: number) => now - s.start >= SCENE_MS[s.kind];
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** How a unit in a scene is drawn: an offset (in units of its radius), its opacity, and (rising) the ground line it climbs out of. */
export interface ScenePose { dy: number; alpha: number; clipBelow?: number }
export function scenePose(s: Scene, now: number): ScenePose | null {
  const t = clamp((now - s.start) / SCENE_MS[s.kind]);
  if (s.kind === 'rise') {
    // hidden in the ground at first, then climbs out over the middle of the scene
    const k = ease(clamp((t - 0.25) / 0.55));
    return { dy: (1 - k) * 1.9, alpha: 1, clipBelow: 0.75 };
  }
  if (s.kind === 'descend') {
    const k = ease(clamp((t - 0.1) / 0.7));
    return { dy: -(1 - k) * 5, alpha: clamp(t * 3) };
  }
  // the island: the city appears in the last third
  return null;
}

/** Drawn under the units: what happens on the ground. `r` is a unit's radius on the map. */
export function drawSceneGround(ctx: CanvasRenderingContext2D, s: Scene, now: number, r: number, px: number) {
  const t = clamp((now - s.start) / SCENE_MS[s.kind]);
  const { at } = s, col = SCHOOL_INK[s.school ?? 'plain'];
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (s.kind === 'island') drawIslandRise(ctx, s, t, r, px);
  else if (s.kind === 'rise') {
    const open = clamp(t / 0.3) * (t > 0.85 ? clamp((1 - t) / 0.15) * 0.6 + 0.4 : 1);
    if (s.school === 'death') {
      // the earth cracks open, dark and jagged
      ctx.globalAlpha = open;
      ctx.beginPath(); ctx.ellipse(at.x, at.y + r * 0.6, r * 0.95 * open, r * 0.3 * open, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#3a2c22'; ctx.fill();
      ctx.strokeStyle = '#1c140e'; ctx.lineWidth = 1.2 * px;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + s.seed % 7, len = r * (1.1 + (k % 3) * 0.25) * open;
        ctx.beginPath(); ctx.moveTo(at.x + Math.cos(a) * r * 0.6, at.y + r * 0.6 + Math.sin(a) * r * 0.2);
        ctx.lineTo(at.x + Math.cos(a + 0.15) * len * 0.8, at.y + r * 0.6 + Math.sin(a + 0.15) * len * 0.3);
        ctx.lineTo(at.x + Math.cos(a - 0.05) * len, at.y + r * 0.6 + Math.sin(a - 0.05) * len * 0.36);
        ctx.stroke();
      }
      // a bony hand claws up first, before the rest follows
      const hk = clamp((t - 0.08) / 0.2) * (1 - clamp((t - 0.35) / 0.12));
      if (hk > 0) drawHand(ctx, { x: at.x + r * 0.45, y: at.y + r * 0.55 }, r * 0.55 * hk, px);
    } else if (s.school === 'nature') {
      // roots spread from the spot and a sapling springs up
      ctx.globalAlpha = open; ctx.strokeStyle = '#5a4026'; ctx.lineWidth = 1.4 * px;
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2, len = r * 1.2 * clamp(t / 0.4);
        ctx.beginPath(); ctx.moveTo(at.x, at.y + r * 0.6);
        ctx.quadraticCurveTo(at.x + Math.cos(a + 0.5) * len * 0.5, at.y + r * 0.6 + Math.sin(a + 0.5) * len * 0.2, at.x + Math.cos(a) * len, at.y + r * 0.6 + Math.sin(a) * len * 0.35);
        ctx.stroke();
      }
      for (let k = 0; k < 4; k++) leaf(ctx, at.x + Math.cos(k * 1.7) * r * 0.9 * clamp(t / 0.5), at.y + r * 0.4 - clamp(t / 0.5) * r * (0.3 + k * 0.15), r * 0.16, k * 1.3 + t * 3, '#7fae4a', px);
    } else {
      // a ring of ink (or light, for the Holy) where it will stand
      ctx.globalAlpha = open * 0.8;
      ctx.beginPath(); ctx.ellipse(at.x, at.y + r * 0.6, r * 1.1, r * 0.34, 0, 0, Math.PI * 2);
      ctx.strokeStyle = col.ink; ctx.lineWidth = 2 * px; ctx.stroke();
      ctx.globalAlpha = open * 0.25; ctx.fillStyle = col.glow; ctx.fill();
    }
  } else {
    // the shadow of what comes down grows on the ground
    const k = clamp(t / 0.8);
    ctx.globalAlpha = 0.25 * k * (t > 0.9 ? (1 - t) * 10 : 1);
    ctx.beginPath(); ctx.ellipse(at.x, at.y + r * 0.75, r * (0.3 + 0.6 * k), r * (0.1 + 0.15 * k), 0, 0, Math.PI * 2);
    ctx.fillStyle = '#2a1d12'; ctx.fill();
  }
  ctx.restore();
}

/** Drawn over the units: light, dust and sparks. */
export function drawSceneAir(ctx: CanvasRenderingContext2D, s: Scene, now: number, r: number, px: number) {
  const t = clamp((now - s.start) / SCENE_MS[s.kind]);
  const { at } = s, col = SCHOOL_INK[s.school ?? 'plain'];
  ctx.save(); ctx.lineCap = 'round';
  if (s.kind === 'descend' || (s.kind === 'rise' && s.school === 'holy')) {
    // a shaft of light from above, widest as the unit lands, then fading
    const a = Math.sin(clamp(t / 0.95) * Math.PI) * 0.6, top = at.y - r * 9, w = r * (0.7 + 0.5 * Math.sin(t * Math.PI));
    const g = ctx.createLinearGradient(0, top, 0, at.y + r);
    g.addColorStop(0, rgba(col.glow, 0)); g.addColorStop(0.6, rgba(col.glow, a * 0.8)); g.addColorStop(1, rgba(col.glow, a));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(at.x - w * 0.5, top); ctx.lineTo(at.x + w * 0.5, top); ctx.lineTo(at.x + w * 1.2, at.y + r * 0.8); ctx.lineTo(at.x - w * 1.2, at.y + r * 0.8); ctx.closePath(); ctx.fill();
    // motes drifting down the shaft
    ctx.fillStyle = col.glow;
    for (let k = 0; k < 9; k++) {
      const f = ((t * 1.4 + k / 9) % 1), x = at.x + Math.sin(k * 2.3 + t * 4) * w * 0.7, y = top + (at.y - top) * f;
      ctx.globalAlpha = a * (1 - f * 0.4); ctx.beginPath(); ctx.arc(x, y, r * 0.06, 0, Math.PI * 2); ctx.fill();
    }
    // a puff of dust as it lands
    const land = clamp((t - 0.75) / 0.25);
    if (s.kind === 'descend' && land > 0) {
      ctx.globalAlpha = 0.5 * (1 - land); ctx.fillStyle = '#d8c7a0';
      for (let k = 0; k < 6; k++) { const dir = k % 2 ? 1 : -1, d = r * (0.4 + land * 0.9 + k * 0.08); ctx.beginPath(); ctx.arc(at.x + dir * d, at.y + r * 0.75 - land * r * 0.15 * (k % 3), r * (0.16 + land * 0.12), 0, Math.PI * 2); ctx.fill(); }
    }
  } else if (s.kind === 'rise' && s.school !== 'nature') {
    // dust and grave dirt thrown up as it climbs out
    const k = clamp((t - 0.25) / 0.5);
    if (k > 0 && k < 1) {
      ctx.fillStyle = s.school === 'death' ? '#4a3a2c' : col.ink;
      for (let i = 0; i < 8; i++) {
        const a = -Math.PI / 2 + (i - 3.5) * 0.35, d = r * (0.4 + k * 1.1);
        ctx.globalAlpha = 0.6 * (1 - k);
        ctx.beginPath(); ctx.arc(at.x + Math.cos(a) * d, at.y + r * 0.6 + Math.sin(a) * d * 0.8 + k * k * r * 0.8, r * 0.07, 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if (s.kind === 'island') {
    // spray thrown up as the shell breaks the surface
    const k = clamp((t - 0.15) / 0.35);
    if (k > 0 && k < 1) {
      ctx.fillStyle = '#f4f8f8';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2, d = r * (0.9 + k * 1.4);
        ctx.globalAlpha = 0.8 * (1 - k);
        ctx.beginPath(); ctx.arc(at.x + Math.cos(a) * d, at.y + Math.sin(a) * d * 0.5 - Math.sin(k * Math.PI) * r * 0.6, r * 0.08, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  ctx.restore();
}

/** The island scene on the water: rings, the shell rising, grass and trees spreading, then fading into the new land. */
function drawIslandRise(ctx: CanvasRenderingContext2D, s: Scene, t: number, r: number, px: number) {
  const { at, poly } = s;
  // the sea itself stays under the new land until the scene is over, then the land shows through
  const cover = 1 - clamp((t - 0.78) / 0.22);
  ctx.save();
  ctx.beginPath(); poly.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.clip();
  ctx.globalAlpha = cover; ctx.fillStyle = '#9fbac2'; ctx.fill();
  // rings running out over the water
  for (let k = 0; k < 3; k++) {
    const f = clamp((t - k * 0.12) / 0.6);
    if (f <= 0 || f >= 1) continue;
    ctx.globalAlpha = cover * (1 - f) * 0.9;
    ctx.beginPath(); ctx.ellipse(at.x, at.y, r * (0.6 + f * 2.2), r * (0.3 + f * 1.1), 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#f4f8f8'; ctx.lineWidth = 1.6 * px; ctx.stroke();
  }
  // the shell breaks the surface and swells into an island
  const rise = ease(clamp((t - 0.15) / 0.45));
  if (rise > 0) {
    const w = r * (0.6 + rise * 1.6), h = w * 0.62;
    ctx.globalAlpha = cover;
    ctx.beginPath(); ctx.ellipse(at.x, at.y, w, h, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#8a6a3e'; ctx.fill(); ctx.strokeStyle = '#2a1d12'; ctx.lineWidth = 1.4 * px; ctx.stroke();
    // its plates, drawn in ink
    ctx.lineWidth = 0.9 * px; ctx.globalAlpha = cover * 0.7;
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(at.x + Math.cos(a) * w * 0.35, at.y + Math.sin(a) * h * 0.35); ctx.lineTo(at.x + Math.cos(a) * w * 0.85, at.y + Math.sin(a) * h * 0.85); ctx.stroke(); }
    ctx.beginPath(); ctx.ellipse(at.x, at.y, w * 0.35, h * 0.35, 0, 0, Math.PI * 2); ctx.stroke();
    // grass spreading over the shell from the middle, then a few trees
    const grass = ease(clamp((t - 0.45) / 0.35));
    if (grass > 0) {
      ctx.globalAlpha = cover;
      ctx.beginPath(); ctx.ellipse(at.x, at.y - h * 0.05, w * 0.95 * grass, h * 0.9 * grass, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#9fb36a'; ctx.fill();
      for (let k = 0; k < 4; k++) {
        const g = clamp((grass - k * 0.15) / 0.4);
        if (g <= 0) continue;
        const a = k * 1.9 + 0.4, x = at.x + Math.cos(a) * w * 0.55, y = at.y + Math.sin(a) * h * 0.45;
        ctx.beginPath(); ctx.arc(x, y - r * 0.25 * g, r * 0.22 * g, 0, Math.PI * 2);
        ctx.fillStyle = '#4f7a35'; ctx.fill(); ctx.strokeStyle = '#1f2d14'; ctx.lineWidth = 0.8 * px; ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function drawHand(ctx: CanvasRenderingContext2D, at: Point, s: number, px: number) {
  ctx.save(); ctx.translate(at.x, at.y);
  ctx.strokeStyle = '#efe6cf'; ctx.lineWidth = Math.max(1.2 * px, s * 0.14); ctx.lineCap = 'round';
  // a forearm bone, then four fingers clawing
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-s * 0.05, -s * 0.55); ctx.stroke();
  for (let k = 0; k < 4; k++) {
    const a = -Math.PI / 2 + (k - 1.5) * 0.35;
    ctx.beginPath(); ctx.moveTo(-s * 0.05, -s * 0.55);
    ctx.lineTo(-s * 0.05 + Math.cos(a) * s * 0.3, -s * 0.55 + Math.sin(a) * s * 0.3);
    ctx.lineTo(-s * 0.05 + Math.cos(a + 0.5) * s * 0.42, -s * 0.55 + Math.sin(a) * s * 0.42 + s * 0.05);
    ctx.stroke();
  }
  ctx.strokeStyle = '#2a1d12'; ctx.lineWidth = 0.5 * px; ctx.globalAlpha = 0.6;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-s * 0.05, -s * 0.55); ctx.stroke();
  ctx.restore();
}

export function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
