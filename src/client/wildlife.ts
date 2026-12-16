// Wildlife (start menu, Map section): small inked deer grazing in some of the forests and meadows in sight, and now and
// then a whale surfacing in open sea, blowing a spout and diving with a flick of its tail. A look only: it reads the view
// and draws over the map, and changes nothing in play. Never on a tile with a city, a district, a ruin, a natural wonder or a unit, and only where
// the player sees now. With Animations off, or reduce motion set on the device, everything holds still.
import type { Grid, Point } from '../core/grid';
import type { PlayerView } from '../core/view';
import { INK, seeded } from './ink';

/** At most this many herds and whales, so a huge map stays cheap to draw. */
export const MAX_HERDS = 60, MAX_WHALES = 8;
/** Share of forests and of meadows (plains) in sight that hold a herd. */
const FOREST_SHARE = 0.3, MEADOW_SHARE = 0.16;
/** One whale for about this many tiles of open sea in sight. */
const SEA_PER_WHALE = 22;

export interface Deer { dx: number; dy: number; dir: 1 | -1; stag: boolean; phase: number; speed: number }
export interface Herd { tile: number; at: Point; deer: Deer[] }
export interface Whale { tile: number; at: Point; dir: 1 | -1; period: number; phase: number }
export interface WildSites { herds: Herd[]; whales: Whale[] }

/** Where the animals are, from what the player sees now. The same view always gives the same animals. */
export function wildSites(g: Grid, v: PlayerView): WildSites {
  const herds: Herd[] = [], whales: Whale[] = [];
  const busy = new Set<number>([...v.cities.map(c => c.tile), ...v.units.map(u => u.tile), ...(v.districts?.tiles.map(d => d.tile) ?? []), ...(v.ruins ?? []), ...(v.naturalWonders?.map(w => w.tile) ?? [])]);
  const s = g.tileScale();
  for (let i = 0; i < g.size; i++) {
    if (!v.visible[i] || busy.has(i)) continue;
    const t = v.terrain[i];
    const rng = seeded(i * 4481 + v.seed * 7 + 0xdee5);
    const c = g.center(i);
    if ((t === 'forest' || t === 'plains') && herds.length < MAX_HERDS) {
      if (rng.next() >= (t === 'forest' ? FOREST_SHARE : MEADOW_SHARE)) continue;
      const n = 1 + rng.int(t === 'forest' ? 2 : 3), deer: Deer[] = [];
      // in the lower part of the tile, clear of the terrain's own drawing in the middle
      const bx = (rng.next() - 0.5) * 0.3 * s, by = (0.18 + rng.next() * 0.08) * s;
      for (let k = 0; k < n; k++) deer.push({ dx: bx + (k - (n - 1) / 2) * 0.17 * s + (rng.next() - 0.5) * 0.05 * s, dy: by + (rng.next() - 0.5) * 0.08 * s, dir: rng.next() < 0.5 ? 1 : -1, stag: k === 0 && rng.next() < 0.6, phase: rng.next(), speed: 0.08 + rng.next() * 0.08 });
      herds.push({ tile: i, at: c, deer });
    } else if (t === 'water' && whales.length < MAX_WHALES) {
      // open sea only: water all round
      if (!g.neighbors(i).every(n => v.terrain[n] === 'water')) continue;
      if (rng.next() >= 1 / SEA_PER_WHALE) continue;
      whales.push({ tile: i, at: { x: c.x + (rng.next() - 0.5) * 0.2 * s, y: c.y + (rng.next() - 0.5) * 0.2 * s }, dir: rng.next() < 0.5 ? 1 : -1, period: 14 + rng.next() * 10, phase: rng.next() });
    }
  }
  return { herds, whales };
}

const inRect = (p: Point, r: { x0: number; y0: number; x1: number; y1: number }, pad: number) => p.x > r.x0 - pad && p.x < r.x1 + pad && p.y > r.y0 - pad && p.y < r.y1 + pad;

/** A deer seen from the side, facing `dir`; `graze` 0 (head up) to 1 (head down to the grass); `size` about its length. */
function drawDeer(ctx: CanvasRenderingContext2D, at: Point, size: number, dir: 1 | -1, stag: boolean, graze: number, px: number) {
  ctx.save(); ctx.translate(at.x, at.y); ctx.scale(dir * size, size);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const lw = Math.max(0.05, (0.9 * px) / size);
  // shadow
  ctx.beginPath(); ctx.ellipse(0, 0.02, 0.5, 0.07, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(60, 42, 24, 0.2)'; ctx.fill();
  // legs
  ctx.beginPath();
  for (const x of [-0.3, -0.2, 0.2, 0.3]) { ctx.moveTo(x, -0.36); ctx.lineTo(x + (x > 0 ? 0.02 : -0.02), 0); }
  ctx.strokeStyle = INK; ctx.lineWidth = lw * 1.1; ctx.stroke();
  // neck and head: swing down to graze
  const a = -0.95 + graze * 1.45; // angle of the neck from the shoulder, forward
  const nx = 0.3 + Math.cos(a) * 0.32, ny = -0.48 + Math.sin(a) * 0.32;
  ctx.beginPath(); ctx.moveTo(0.22, -0.5); ctx.lineTo(0.36, -0.42); ctx.lineTo(nx + 0.05, ny + 0.03); ctx.lineTo(nx - 0.04, ny - 0.04); ctx.closePath();
  ctx.fillStyle = '#a8733f'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = lw; ctx.stroke();
  ctx.save(); ctx.translate(nx, ny); ctx.rotate(a * 0.5 + 0.3);
  ctx.beginPath(); ctx.ellipse(0.08, 0, 0.13, 0.07, 0, 0, Math.PI * 2); ctx.fillStyle = '#a8733f'; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-0.02, -0.05); ctx.lineTo(-0.06, -0.15); ctx.lineTo(0.02, -0.07); ctx.fill(); ctx.stroke();
  if (stag) {
    ctx.beginPath(); ctx.moveTo(0, -0.06); ctx.lineTo(-0.05, -0.3); ctx.moveTo(-0.03, -0.18); ctx.lineTo(0.06, -0.27); ctx.moveTo(-0.045, -0.26); ctx.lineTo(-0.14, -0.34);
    ctx.lineWidth = lw * 0.9; ctx.stroke();
  }
  ctx.restore();
  // body, with a pale belly and a white tail
  ctx.beginPath(); ctx.ellipse(0, -0.45, 0.36, 0.14, 0, 0, Math.PI * 2); ctx.fillStyle = '#a8733f'; ctx.fill(); ctx.lineWidth = lw; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(0, -0.39, 0.24, 0.05, 0, 0, Math.PI); ctx.fillStyle = '#e8d6b4'; ctx.fill();
  ctx.beginPath(); ctx.ellipse(-0.37, -0.52, 0.05, 0.035, -0.6, 0, Math.PI * 2); ctx.fillStyle = '#f6efe0'; ctx.fill(); ctx.stroke();
  ctx.restore();
}

/** A whale in its surfacing, `w` from 0 to 1: its back rises, it blows a spout, sinks, and its tail lifts as it dives. */
function drawWhale(ctx: CanvasRenderingContext2D, at: Point, size: number, dir: 1 | -1, w: number, px: number, inked: boolean) {
  ctx.save(); ctx.translate(at.x, at.y); ctx.scale(dir * size, size);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const lw = Math.max(0.03, (0.9 * px) / size), body = '#4f5d6b', sea = inked ? '#24406b' : '#3f6476';
  const ease = (x: number) => Math.max(0, Math.min(1, x)) ** 0.7;
  // how far the back is out of the water, and the tail
  const back = w < 0.15 ? ease(w / 0.15) : w < 0.55 ? 1 : w < 0.72 ? 1 - ease((w - 0.55) / 0.17) : 0;
  const tail = w < 0.68 ? 0 : w < 0.84 ? ease((w - 0.68) / 0.16) : 1 - ease((w - 0.84) / 0.16);
  // rings on the water where it breaks the surface
  const ring = Math.max(back, tail);
  if (ring > 0.02) {
    ctx.beginPath(); ctx.ellipse(tail > back ? -0.3 : 0, 0, 0.55 + (1 - ring) * 0.3, 0.12, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 255, 250, ${0.7 * ring})`; ctx.lineWidth = lw * 1.6; ctx.stroke();
    ctx.strokeStyle = sea; ctx.globalAlpha = 0.5 * ring; ctx.lineWidth = lw; ctx.stroke(); ctx.globalAlpha = 1;
  }
  if (back > 0.02) {
    ctx.save(); ctx.beginPath(); ctx.rect(-1, -1, 2, 1); ctx.clip();
    ctx.beginPath(); ctx.ellipse(0, 0.25 - back * 0.25, 0.5, 0.26, 0, Math.PI, 0); ctx.closePath();
    ctx.fillStyle = body; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = lw; ctx.stroke();
    // a small dorsal fin and a highlight along the back
    ctx.beginPath(); ctx.moveTo(-0.2, -back * 0.24 + 0.04); ctx.lineTo(-0.28, -back * 0.24 - 0.06); ctx.lineTo(-0.12, -back * 0.24 + 0.02); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0.05, 0.25 - back * 0.25, 0.36, 0.17, 0, Math.PI * 1.2, Math.PI * 1.7); ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = lw * 0.9; ctx.stroke();
    ctx.restore();
  }
  // the spout: a fan of spray over its blowhole
  if (w > 0.18 && w < 0.52) {
    const k = (w - 0.18) / 0.34, rise = Math.min(1, k * 2.5), fade = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
    ctx.strokeStyle = `rgba(255, 255, 250, ${0.95 * fade})`; ctx.lineWidth = lw * 1.4;
    ctx.beginPath();
    for (const a of [-0.5, -0.2, 0.2, 0.5]) { ctx.moveTo(0.28, -0.22); ctx.quadraticCurveTo(0.28 + a * 0.15, -0.22 - 0.5 * rise, 0.28 + a * 0.35 * rise, -0.22 - 0.42 * rise); }
    ctx.stroke();
    ctx.fillStyle = `rgba(255, 255, 250, ${0.9 * fade})`;
    for (const a of [-0.6, -0.25, 0.1, 0.45, 0.7]) { ctx.beginPath(); ctx.arc(0.28 + a * 0.38 * rise, -0.22 - (0.42 - Math.abs(a) * 0.12) * rise, 0.035, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = `rgba(63, 100, 118, ${0.5 * fade})`; ctx.lineWidth = lw * 0.7; ctx.stroke();
  }
  // the tail: flukes rising out of the water as it dives
  if (tail > 0.02) {
    ctx.save(); ctx.beginPath(); ctx.rect(-1.5, -1.5, 3, 1.5); ctx.clip();
    ctx.translate(-0.3, 0.5 - tail * 0.95); ctx.scale(1.4, 1.4);
    ctx.beginPath();
    ctx.moveTo(-0.05, 0.4); ctx.lineTo(-0.04, 0.06);
    ctx.quadraticCurveTo(-0.2, 0.0, -0.32, -0.12); ctx.quadraticCurveTo(-0.15, -0.06, 0, -0.02);
    ctx.quadraticCurveTo(0.15, -0.06, 0.32, -0.12); ctx.quadraticCurveTo(0.2, 0.0, 0.04, 0.06);
    ctx.lineTo(0.05, 0.4); ctx.closePath();
    ctx.fillStyle = body; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = lw; ctx.stroke();
    // water running off the flukes
    ctx.strokeStyle = 'rgba(255, 255, 250, 0.8)'; ctx.lineWidth = lw * 0.8; ctx.beginPath();
    for (const x of [-0.26, -0.14, 0.14, 0.26]) { ctx.moveTo(x, -0.04); ctx.lineTo(x, 0.12); }
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/** Draws the animals at time `now` (ms). `still`: everything at rest (deer heads up, each whale's back just showing). */
export function drawWildlife(ctx: CanvasRenderingContext2D, sites: WildSites, now: number, px: number, unit: number,
  rect: { x0: number; y0: number; x1: number; y1: number }, still: boolean, inked: boolean) {
  const t = now / 1000;
  for (const h of sites.herds) {
    if (!inRect(h.at, rect, unit)) continue;
    for (const d of h.deer) {
      // graze most of the time, lift the head now and then to look round
      const ph = still ? 0.85 : (t * d.speed + d.phase) % 1;
      const graze = still ? 0 : ph < 0.55 ? 1 : ph < 0.62 ? 1 - (ph - 0.55) / 0.07 : ph < 0.9 ? 0 : (ph - 0.9) / 0.1;
      drawDeer(ctx, { x: h.at.x + d.dx, y: h.at.y + d.dy }, unit * 0.16, d.dir, d.stag, graze, px);
    }
  }
  for (const w of sites.whales) {
    if (!inRect(w.at, rect, unit)) continue;
    // surfaces for about a quarter of its cycle, stays down the rest
    const k = still ? 0.35 : ((t / w.period + w.phase) % 1) / 0.28;
    if (k >= 1) continue;
    drawWhale(ctx, w.at, unit * 0.5, w.dir, k, px, inked);
  }
}
