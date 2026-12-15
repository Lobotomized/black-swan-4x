// Unit wear (start menu, Map section): units show what they have been through. A look only: it reads the view and what
// this browser has watched happen in the match, and changes nothing in play. Off (the default) draws every seal as before.
//  - wounded (Health battles): cracks, torn edges and ink stains that grow as the unit loses health;
//  - scars: one small stitched scar for each fight the unit came through;
//  - veterans: gold stripes, from its second win (or one for each promotion it took).
import type { Point } from '../core/grid';
import type { GameEvent } from '../core/types';
import type { PlayerView, ViewUnit } from '../core/view';
import { INK, seeded } from './ink';

/** What this browser has watched of each unit: fights it came through, and the ones it won. */
export interface WearMemory { fights: Record<number, number>; wins: Record<number, number> }
export const emptyWear = (): WearMemory => ({ fights: {}, wins: {} });
export const wearKey = (seed: number, me: number) => `blackswan.unitWear.${seed}.${me}`;

/** Adds the fights in `fresh` (combat events the player has just seen) to the memory. Returns whether anything changed. */
export function rememberFights(mem: WearMemory, fresh: GameEvent[], v: PlayerView): boolean {
  let changed = false;
  const alive = new Set(v.units.map(u => u.id));
  for (const e of fresh) {
    if (e.kind !== 'combat' || !e.data) continue;
    const d = e.data as { a?: number; b?: number; out?: string };
    for (const [id, side] of [[d.a, 'a'], [d.b, 'b']] as const) {
      if (typeof id !== 'number' || !alive.has(id)) continue;
      mem.fights[id] = (mem.fights[id] ?? 0) + 1;
      if (d.out === side) mem.wins[id] = (mem.wins[id] ?? 0) + 1;
      changed = true;
    }
  }
  // forget units that are gone, so the memory stays small over a long match
  for (const k of Object.keys(mem.fights)) if (!alive.has(+k)) { delete mem.fights[+k]; delete mem.wins[+k]; changed = true; }
  return changed;
}

/** How worn a unit is: damage (0 whole to 1 nearly dead), scars (fights survived) and veteran stripes (0-3). */
export interface Wear { damage: number; scars: number; stripes: number }
export function wearOf(u: ViewUnit, mem: WearMemory | null): Wear {
  const damage = u.maxHp ? Math.max(0, Math.min(1, 1 - (u.hp ?? u.maxHp) / u.maxHp)) : 0;
  const fights = mem?.fights[u.id] ?? 0, wins = mem?.wins[u.id] ?? 0;
  const byWins = wins >= 7 ? 3 : wins >= 4 ? 2 : wins >= 2 ? 1 : 0;
  const stripes = Math.min(3, Math.max(byWins, u.promos?.length ?? 0));
  return { damage, scars: Math.min(4, fights), stripes };
}
export const worn = (w: Wear) => w.damage > 0.02 || w.scars > 0 || w.stripes > 0;

/**
 * Draws a unit's wear over its seal (centre `at`, radius `r`): cracks, torn edges and stains for damage, scars, and
 * veteran stripes. Seeded by the unit's id, so every crack stays where it was from frame to frame.
 */
export function drawWear(ctx: CanvasRenderingContext2D, at: Point, r: number, w: Wear, id: number, px: number, paper: string) {
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (w.damage > 0.02) {
    const rng = seeded(id * 7349 + 11);
    // a bruise: the whole seal dulled a little as it weakens
    ctx.beginPath(); ctx.arc(at.x, at.y, r * 0.86, 0, Math.PI * 2);
    ctx.fillStyle = '#4a2c14'; ctx.globalAlpha = 0.12 + w.damage * 0.3; ctx.fill();
    // ink stains: soft blots on the seal, darker as it fades
    const stains = Math.ceil(w.damage * 3);
    for (let k = 0; k < stains; k++) {
      const a = rng.next() * Math.PI * 2, d = rng.next() * r * 0.6;
      ctx.beginPath(); ctx.ellipse(at.x + Math.cos(a) * d, at.y + Math.sin(a) * d, r * (0.16 + rng.next() * 0.14), r * (0.1 + rng.next() * 0.1), rng.next() * Math.PI, 0, Math.PI * 2);
      ctx.fillStyle = '#3a2614'; ctx.globalAlpha = 0.12 + w.damage * 0.22; ctx.fill();
    }
    // cracks: jagged lines from the rim toward the middle, more and longer the worse the wound
    ctx.globalAlpha = 0.7 + w.damage * 0.3; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.3 * px, r * 0.09);
    const cracks = Math.ceil(w.damage * 4);
    for (let k = 0; k < cracks; k++) {
      const a = rng.next() * Math.PI * 2, len = r * (0.35 + w.damage * 0.5);
      let x = at.x + Math.cos(a) * r * 0.82, y = at.y + Math.sin(a) * r * 0.82;
      ctx.beginPath(); ctx.moveTo(x, y);
      const steps = 3 + Math.floor(rng.next() * 2);
      for (let j = 1; j <= steps; j++) {
        const t = j / steps, jit = (rng.next() - 0.5) * r * 0.35;
        x = at.x + Math.cos(a) * (r * 0.82 - len * t) + Math.cos(a + Math.PI / 2) * jit;
        y = at.y + Math.sin(a) * (r * 0.82 - len * t) + Math.sin(a + Math.PI / 2) * jit;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // torn edges: bites out of the rim, in the colour of the paper
    const tears = w.damage > 0.3 ? Math.ceil(w.damage * 4) : 0;
    ctx.globalAlpha = 1; ctx.fillStyle = paper;
    for (let k = 0; k < tears; k++) {
      const a = rng.next() * Math.PI * 2, s = r * (0.16 + rng.next() * 0.12);
      const ex = at.x + Math.cos(a) * r * 0.9, ey = at.y + Math.sin(a) * r * 0.9;
      ctx.beginPath();
      ctx.moveTo(ex + Math.cos(a + 1.3) * s, ey + Math.sin(a + 1.3) * s);
      ctx.lineTo(ex - Math.cos(a) * s * 0.9, ey - Math.sin(a) * s * 0.9);
      ctx.lineTo(ex + Math.cos(a - 1.3) * s, ey + Math.sin(a - 1.3) * s);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 0.8 * px; ctx.globalAlpha = 0.6; ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
  // scars: short stitched slashes along the upper left of the seal
  if (w.scars > 0) {
    ctx.globalAlpha = 0.9; ctx.strokeStyle = '#7a2a1c';
    for (let k = 0; k < w.scars; k++) {
      const a = Math.PI * (1.05 + k * 0.16), cx = at.x + Math.cos(a) * r * 0.62, cy = at.y + Math.sin(a) * r * 0.62;
      const dx = Math.cos(a + 0.9) * r * 0.24, dy = Math.sin(a + 0.9) * r * 0.24;
      ctx.lineWidth = Math.max(0.9 * px, r * 0.07);
      ctx.beginPath(); ctx.moveTo(cx - dx, cy - dy); ctx.lineTo(cx + dx, cy + dy); ctx.stroke();
      ctx.lineWidth = Math.max(0.6 * px, r * 0.035);
      for (const t of [-0.5, 0, 0.5]) {
        const sx = cx + dx * t, sy = cy + dy * t, nx = -dy * 0.35, ny = dx * 0.35;
        ctx.beginPath(); ctx.moveTo(sx - nx, sy - ny); ctx.lineTo(sx + nx, sy + ny); ctx.stroke();
      }
    }
  }
  // veteran stripes: gold chevrons over the foot of the seal
  if (w.stripes > 0) {
    ctx.globalAlpha = 1;
    for (let k = 0; k < w.stripes; k++) {
      const y = at.y + r * (0.82 - k * 0.22), hw = r * 0.36, hh = r * 0.17;
      ctx.beginPath(); ctx.moveTo(at.x - hw, y - hh); ctx.lineTo(at.x, y); ctx.lineTo(at.x + hw, y - hh);
      ctx.strokeStyle = INK; ctx.lineWidth = r * 0.17; ctx.stroke();
      ctx.strokeStyle = '#d6a632'; ctx.lineWidth = r * 0.1; ctx.stroke();
    }
  }
  ctx.restore();
}
