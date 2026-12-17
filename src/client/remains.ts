// What stays on the map after a scene or a fall, kept in this browser for the match (like worn roads and unit wear):
// - islands raised by a unit with Turn to island keep its shape: a sea turtle's head and flippers at the shore (Island rising);
// - a grave mound where the dead were raised, for a few turns (Raising the dead);
// - what a fallen unit leaves, by its body (Fitting deaths): the undead a pile of bones, tree-folk a stump that sprouts
//   after two turns, fliers a few feathers (which first drift down), machines wreckage, ships and swimmers flotsam,
//   beasts bones and soldiers a dropped shield. They fade over a few turns.
// Looks only: nothing here changes play.
import type { Grid, Point } from '../core/grid';
import type { UnitBody } from './unitKinds';
import { leaf } from './unitLife';

export type RemainKind = 'bones' | 'stump' | 'feathers' | 'wreck' | 'flotsam' | 'shield' | 'grave';
export interface Remain { tile: number; kind: RemainKind; turn: number; color?: string; dx: number; dy: number }
export interface IslandMark { tile: number; shape: 'turtle' | 'plain'; facing: number }
export interface RemainsMemory { islands: IslandMark[]; remains: Remain[] }
export const emptyRemains = (): RemainsMemory => ({ islands: [], remains: [] });
export const remainsKey = (seed: number, me: number) => `blackswan.remains.${seed}.${me}`;
/** How many turns each kind of remains lasts (the last one fading). */
export const REMAIN_TURNS: Record<RemainKind, number> = { bones: 5, stump: 8, feathers: 3, wreck: 6, flotsam: 3, shield: 4, grave: 3 };
/** At most this many remains are kept; the oldest go first. */
export const MAX_REMAINS = 80;
/** A stump sends up a sapling this many turns after its tree fell. */
export const SPROUT_TURNS = 2;

/** What a fallen unit of this body leaves. */
export function remainOf(body: UnitBody): RemainKind | null {
  switch (body) {
    case 'undead': case 'beast': return 'bones';
    case 'tree': return 'stump';
    case 'flier': return 'feathers';
    case 'machine': return 'wreck';
    case 'ship': case 'swimmer': return 'flotsam';
    case 'soldier': return 'shield';
    default: return null; // a settler or worker leaves nothing
  }
}

/** Adds remains (the newest replaces an older one on the same tile) and drops those that have run their time. */
export function addRemain(mem: RemainsMemory, r: Remain, turn: number) {
  mem.remains = mem.remains.filter(x => x.tile !== r.tile && turn - x.turn < REMAIN_TURNS[x.kind]);
  mem.remains.push(r);
  if (mem.remains.length > MAX_REMAINS) mem.remains.splice(0, mem.remains.length - MAX_REMAINS);
}
/** The remains still showing this turn, with how faded each is (1: fresh, near 0: about to go). */
export function liveRemains(mem: RemainsMemory, turn: number): { r: Remain; fade: number }[] {
  return mem.remains.flatMap(r => {
    const age = turn - r.turn, n = REMAIN_TURNS[r.kind];
    if (age < 0 || age >= n) return [];
    return [{ r, fade: age < n - 1 ? 1 : 0.5 }];
  });
}

/** Draws remains on their tile, under the units. `fresh` (0 to 1) is how far the falling part has got this turn (feathers). */
export function drawRemain(ctx: CanvasRenderingContext2D, rm: Remain, at: Point, s: number, px: number, turn: number, fade: number, fresh = 1) {
  const x = at.x + rm.dx * s, y = at.y + s * 0.55 + rm.dy * s;
  ctx.save(); ctx.globalAlpha = fade; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const ink = '#2a1d12', lw = Math.max(0.7 * px, s * 0.06);
  ctx.strokeStyle = ink; ctx.lineWidth = lw;
  switch (rm.kind) {
    case 'bones': {
      // a small heap: a skull and crossed long bones
      ctx.fillStyle = '#ece3cc';
      for (const [bx, by, a] of [[-0.25, 0.05, 0.5], [0.22, 0.08, -0.4], [0, 0.12, 0.1]] as const) bone(ctx, x + bx * s, y + by * s, s * 0.32, a, lw);
      ctx.beginPath(); ctx.arc(x - s * 0.02, y - s * 0.08, s * 0.16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(x - s * 0.08, y - s * 0.1, s * 0.035, 0, Math.PI * 2); ctx.arc(x + s * 0.04, y - s * 0.1, s * 0.035, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'stump': {
      ctx.fillStyle = '#8a6a42';
      ctx.beginPath(); ctx.moveTo(x - s * 0.22, y + s * 0.08); ctx.lineTo(x - s * 0.18, y - s * 0.16); ctx.lineTo(x + s * 0.18, y - s * 0.16); ctx.lineTo(x + s * 0.22, y + s * 0.08); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#d9c08a'; ctx.beginPath(); ctx.ellipse(x, y - s * 0.16, s * 0.18, s * 0.07, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(x, y - s * 0.16, s * 0.08, s * 0.03, 0, 0, Math.PI * 2); ctx.lineWidth = lw * 0.6; ctx.stroke();
      // roots
      ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(x - s * 0.22, y + s * 0.08); ctx.quadraticCurveTo(x - s * 0.32, y + s * 0.1, x - s * 0.38, y + s * 0.14); ctx.moveTo(x + s * 0.22, y + s * 0.08); ctx.quadraticCurveTo(x + s * 0.32, y + s * 0.1, x + s * 0.38, y + s * 0.13); ctx.stroke();
      if (turn - rm.turn >= SPROUT_TURNS) {
        // a sapling grows from the stump
        ctx.strokeStyle = '#4f6a2a'; ctx.beginPath(); ctx.moveTo(x + s * 0.05, y - s * 0.18); ctx.quadraticCurveTo(x + s * 0.1, y - s * 0.35, x + s * 0.06, y - s * 0.5); ctx.stroke();
        leaf(ctx, x + s * 0.16, y - s * 0.4, s * 0.1, -0.5, '#7fae4a', px); leaf(ctx, x - s * 0.02, y - s * 0.48, s * 0.09, 0.6 + Math.PI, '#8fbe55', px);
      }
      break;
    }
    case 'feathers': {
      for (let k = 0; k < 4; k++) {
        // each feather drifts down, swinging, then lies where it lands
        const fx = x + (k - 1.5) * s * 0.2, land = y + ((k * 7) % 3 - 1) * s * 0.05;
        const f = Math.min(1, fresh * (1.2 - k * 0.1)), fy = land - (1 - f) * s * 1.6, sw = (1 - f) * Math.sin(f * 9 + k) * s * 0.2;
        feather(ctx, fx + sw, fy, s * 0.26, (k - 1.5) * 0.6 + (1 - f) * Math.sin(f * 7) * 0.8, rm.color ?? '#fbf7ec', Math.max(0.5 * px, s * 0.014));
      }
      break;
    }
    case 'wreck': {
      // broken stones and a cog
      ctx.fillStyle = '#9c968a';
      for (const [bx, by, w] of [[-0.22, 0.04, 0.16], [0.1, 0.08, 0.2], [0.26, -0.02, 0.12]] as const) {
        ctx.beginPath(); ctx.moveTo(x + (bx - w / 2) * s, y + by * s); ctx.lineTo(x + (bx - w / 3) * s, y + (by - w * 0.7) * s); ctx.lineTo(x + (bx + w / 2) * s, y + (by - w * 0.4) * s); ctx.lineTo(x + (bx + w / 2) * s, y + by * s); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = '#6f6656'; ctx.beginPath();
      for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, rr = s * (k % 2 ? 0.11 : 0.15); ctx.lineTo(x - s * 0.02 + Math.cos(a) * rr, y - s * 0.12 + Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      break;
    }
    case 'flotsam': {
      // planks and a barrel floating on the water
      ctx.fillStyle = '#9a7748';
      for (const [bx, by, a] of [[-0.2, 0, 0.3], [0.18, 0.06, -0.5]] as const) { ctx.save(); ctx.translate(x + bx * s, y + by * s); ctx.rotate(a); ctx.fillRect(-s * 0.2, -s * 0.04, s * 0.4, s * 0.08); ctx.strokeRect(-s * 0.2, -s * 0.04, s * 0.4, s * 0.08); ctx.restore(); }
      ctx.fillStyle = '#7d5a34'; ctx.beginPath(); ctx.ellipse(x + s * 0.02, y - s * 0.1, s * 0.09, s * 0.07, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(244, 248, 248, 0.8)'; ctx.beginPath(); ctx.ellipse(x, y + s * 0.04, s * 0.42, s * 0.1, 0, 0, Math.PI); ctx.stroke();
      break;
    }
    case 'shield': {
      // a dropped round shield in its realm's colour, and a broken spear
      ctx.beginPath(); ctx.moveTo(x - s * 0.34, y + s * 0.04); ctx.lineTo(x + s * 0.3, y - s * 0.08); ctx.stroke();
      ctx.fillStyle = rm.color ?? '#8c2b1e'; ctx.beginPath(); ctx.ellipse(x, y, s * 0.17, s * 0.11, -0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#d9c08a'; ctx.beginPath(); ctx.arc(x, y, s * 0.04, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'grave': {
      // a low mound of fresh earth with a leaning wooden marker
      ctx.fillStyle = '#6b5236';
      ctx.beginPath(); ctx.ellipse(x, y, s * 0.38, s * 0.14, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#4a3622'; ctx.lineWidth = lw * 1.2;
      ctx.beginPath(); ctx.moveTo(x - s * 0.22, y - s * 0.06); ctx.lineTo(x - s * 0.28, y - s * 0.4); ctx.moveTo(x - s * 0.36, y - s * 0.3); ctx.lineTo(x - s * 0.19, y - s * 0.32); ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

/** An island that was a sea turtle: its head and four flippers showing at the edge of the tile, in the water. */
export function drawIslandShape(ctx: CanvasRenderingContext2D, g: Grid, m: IslandMark, px: number) {
  if (m.shape !== 'turtle') return;
  const c = g.center(m.tile), poly = g.polygon(m.tile);
  const R = Math.min(...poly.map(p => Math.hypot(p.x - c.x, p.y - c.y))) * 0.92, s = R * 0.22;
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.strokeStyle = '#2a1d12'; ctx.lineWidth = Math.max(0.8 * px, s * 0.12); ctx.fillStyle = '#7d8a5a';
  const at = (a: number, d: number) => ({ x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d });
  // four flippers first (under the head), front pair swept forward, back pair back, each a paddle reaching out from the shore
  for (const [da, len, sweep] of [[0.85, 1.2, -0.45], [-0.85, 1.2, 0.45], [2.4, 0.9, 0.4], [-2.4, 0.9, -0.4]] as const) {
    const a = m.facing + da, mid = at(a, R * 0.93 + s * 0.45 * len);
    ctx.beginPath(); ctx.ellipse(mid.x, mid.y, s * 0.95 * len, s * 0.42, a + sweep, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // the paddle's scales, two short strokes
    ctx.beginPath(); for (const k of [-0.3, 0.2]) { const q = { x: mid.x + Math.cos(a + sweep) * s * k * len, y: mid.y + Math.sin(a + sweep) * s * k * len }; ctx.moveTo(q.x + Math.cos(a + sweep + Math.PI / 2) * s * 0.25, q.y + Math.sin(a + sweep + Math.PI / 2) * s * 0.25); ctx.lineTo(q.x - Math.cos(a + sweep + Math.PI / 2) * s * 0.25, q.y - Math.sin(a + sweep + Math.PI / 2) * s * 0.25); } ctx.lineWidth = Math.max(0.5 * px, s * 0.06); ctx.stroke(); ctx.lineWidth = Math.max(0.8 * px, s * 0.12);
  }
  // the head and neck, looking out to sea, with an eye
  const n = at(m.facing, R * 0.92), h = at(m.facing, R * 0.95 + s * 0.95);
  ctx.beginPath(); ctx.moveTo(n.x + Math.cos(m.facing + Math.PI / 2) * s * 0.45, n.y + Math.sin(m.facing + Math.PI / 2) * s * 0.45); ctx.lineTo(h.x + Math.cos(m.facing + Math.PI / 2) * s * 0.35, h.y + Math.sin(m.facing + Math.PI / 2) * s * 0.35); ctx.lineTo(h.x - Math.cos(m.facing + Math.PI / 2) * s * 0.35, h.y - Math.sin(m.facing + Math.PI / 2) * s * 0.35); ctx.lineTo(n.x - Math.cos(m.facing + Math.PI / 2) * s * 0.45, n.y - Math.sin(m.facing + Math.PI / 2) * s * 0.45); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(h.x, h.y, s * 0.75, s * 0.55, m.facing, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  const e = at(m.facing, R * 0.95 + s * 1.2);
  ctx.fillStyle = '#2a1d12';
  for (const side of [1, -1]) { ctx.beginPath(); ctx.arc(e.x + Math.cos(m.facing + Math.PI / 2) * s * 0.28 * side, e.y + Math.sin(m.facing + Math.PI / 2) * s * 0.28 * side, s * 0.09, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

function bone(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, a: number, lw: number) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  ctx.beginPath(); ctx.rect(-len / 2, -len * 0.07, len, len * 0.14); ctx.fill(); ctx.lineWidth = lw; ctx.stroke();
  for (const e of [-1, 1]) for (const o of [-1, 1]) { ctx.beginPath(); ctx.arc(e * len / 2, o * len * 0.08, len * 0.1, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  ctx.restore();
}
function feather(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, a: number, fill: string, lw: number) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  ctx.beginPath(); ctx.moveTo(-s, 0); ctx.quadraticCurveTo(0, -s * 0.45, s, 0); ctx.quadraticCurveTo(0, s * 0.3, -s, 0); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = lw; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-s * 1.15, 0); ctx.lineTo(s, 0); ctx.stroke();
  ctx.restore();
}
