// City placement "Blended" (start menu): a city is drawn into its tile instead of on a cream plot. The town stands on a
// clearing of trodden earth ringed in the realm's colour, and the tile's own terrain (trees, hills, peaks, dunes, reeds,
// grass) is drawn round it, and between its houses in a wood. A look only; "On top" keeps cities as they were.
import type { Point } from '../core/grid';
import { INK, SEPIA, WATER_INK, seeded } from './ink';

export type CityPlacement = 'top' | 'blended' | 'random';
/** Whether a match blends its cities in: Random is settled by the match seed, so a match always keeps its look. */
export const placementLook = (style: CityPlacement, seed: number): boolean => (style === 'random' ? seeded(seed + 0xb1e7).next() < 0.5 : style === 'blended');

/** The tile a blended city stands on. */
export interface Blend { /** the tile's kind of land when there is one, else its terrain */ terrain: string; /** the tile's inner radius, in the same units as the town */ tileR: number; /** Inked map style (hatched trees) or Classic */ inkedMap: boolean }

type Feature = (ctx: CanvasRenderingContext2D, x: number, y: number, h: number, inked: boolean, px: number, k: number) => void;
/** How a kind of land dresses a town: what stands round it, how close together, and whether it stands between the houses too. */
export interface Dressing {
  draw: Feature;
  /** size of one feature, in tiles */ size: number;
  /** spacing, in feature sizes */ gap: number;
  /** may stand inside the town, between the houses (the houses then stand a little apart) */ inside: boolean;
  /** only behind the town (peaks would hide it) */ backOnly: boolean;
  /** a hamlet or village keeps its ploughed fields */ fields: boolean;
  /** big features (hills, peaks, palms): set in a ring round the town rather than on a grid */ ring: boolean;
}

const lineW = (h: number, px: number) => Math.max(0.7 * px, h * 0.12);

function tree(fill: string, classicFill: string): Feature {
  return (ctx, x, y, h, inked, px) => {
    const lw = lineW(h, px);
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = INK;
    ctx.beginPath(); ctx.moveTo(x, y + h * 0.95); ctx.lineTo(x, y + h * 0.25); ctx.lineWidth = lw; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - h * 0.55, y + h * 0.3);
    ctx.quadraticCurveTo(x - h * 0.68, y - h * 0.7, x, y - h * 0.92);
    ctx.quadraticCurveTo(x + h * 0.68, y - h * 0.7, x + h * 0.55, y + h * 0.3); ctx.closePath();
    ctx.fillStyle = inked ? fill : classicFill; ctx.fill(); ctx.stroke();
    if (inked) {
      ctx.save(); ctx.clip(); ctx.beginPath();
      for (let k = 0; k < 4; k++) { const hx = x + h * (0.05 + k * 0.16); ctx.moveTo(hx, y + h * 0.35); ctx.lineTo(hx + h * 0.3, y - h * 0.55); }
      ctx.lineWidth = lw * 0.55; ctx.globalAlpha = 0.7; ctx.stroke(); ctx.restore();
    }
    ctx.restore();
  };
}
const pine: Feature = (ctx, x, y, h, inked, px) => {
  ctx.save(); ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = lineW(h, px) * 0.9;
  ctx.beginPath(); ctx.moveTo(x, y + h * 0.95); ctx.lineTo(x, y + h * 0.5); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - h * 0.45, y + h * 0.55); ctx.lineTo(x, y - h * 0.95); ctx.lineTo(x + h * 0.45, y + h * 0.55); ctx.closePath();
  ctx.fillStyle = '#9aa38a'; ctx.fill(); ctx.stroke();
  if (inked) { ctx.beginPath(); ctx.moveTo(x + h * 0.05, y - h * 0.5); ctx.lineTo(x + h * 0.3, y + h * 0.4); ctx.globalAlpha = 0.5; ctx.lineWidth *= 0.6; ctx.stroke(); }
  ctx.restore();
};
const palm: Feature = (ctx, x, y, h, _inked, px) => {
  ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = lineW(h, px);
  ctx.beginPath(); ctx.moveTo(x, y + h); ctx.quadraticCurveTo(x + h * 0.25, y + h * 0.1, x + h * 0.1, y - h * 0.6); ctx.stroke();
  const tx = x + h * 0.1, ty = y - h * 0.6;
  for (const a of [-2.6, -2.0, -1.2, -0.5, 0.1]) {
    ctx.beginPath(); ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(tx + Math.cos(a) * h * 0.5, ty + Math.sin(a) * h * 0.5 - h * 0.15, tx + Math.cos(a) * h * 0.7, ty + Math.sin(a) * h * 0.4 + h * 0.2);
    ctx.lineWidth = lineW(h, px) * 1.6; ctx.strokeStyle = INK; ctx.stroke();
    ctx.lineWidth = lineW(h, px) * 0.7; ctx.strokeStyle = '#8f9870'; ctx.stroke();
  }
  ctx.restore();
};
const ridge: Feature = (ctx, x, y, h, inked, px) => {
  const w = h * 1.2, lw = lineW(h, px);
  ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = INK;
  ctx.beginPath(); ctx.moveTo(x - w, y + w * 0.45); ctx.quadraticCurveTo(x, y - w * 0.85, x + w, y + w * 0.45);
  ctx.fillStyle = 'rgba(224, 207, 162, 0.85)'; ctx.fill(); ctx.lineWidth = lw * 1.1; ctx.stroke();
  ctx.beginPath();
  if (inked) for (let k = 0; k < 4; k++) { const f = 0.15 + k * 0.2, qx = x + w * f, qy = y + w * (-0.2 + 0.65 * f * f); ctx.moveTo(qx, qy + w * 0.08); ctx.lineTo(qx - w * 0.06, qy + w * (0.38 - f * 0.18)); }
  else { ctx.moveTo(x - w * 0.3, y + w * 0.1); ctx.lineTo(x + w * 0.1, y + w * 0.35); }
  ctx.lineWidth = lw * 0.6; ctx.globalAlpha = 0.75; ctx.stroke();
  ctx.restore();
};
const peak: Feature = (ctx, x, y, h, _inked, px) => {
  const w = h * 0.75, top = y - h * 1.1, lw = lineW(h, px);
  ctx.save(); ctx.lineJoin = 'round'; ctx.strokeStyle = INK;
  ctx.beginPath(); ctx.moveTo(x - w, y + h * 0.3); ctx.lineTo(x, top); ctx.lineTo(x + w, y + h * 0.3);
  ctx.fillStyle = '#d8c9a3'; ctx.fill(); ctx.lineWidth = lw * 1.1; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - w * 0.3, top + h * 0.42); ctx.lineTo(x, top); ctx.lineTo(x + w * 0.3, top + h * 0.42); ctx.lineTo(x + w * 0.1, top + h * 0.32); ctx.lineTo(x - w * 0.1, top + h * 0.4); ctx.closePath();
  ctx.fillStyle = '#f6f2e6'; ctx.fill(); ctx.lineWidth = lw * 0.6; ctx.stroke();
  ctx.beginPath();
  for (let k = 1; k < 5; k++) { const f = k / 5; ctx.moveTo(x + w * f * 0.2, top + h * 1.4 * f * 0.9); ctx.lineTo(x + w * f * 0.9, y + h * 0.25); }
  ctx.lineWidth = lw * 0.5; ctx.globalAlpha = 0.55; ctx.stroke();
  ctx.restore();
};
function tuft(colour: string): Feature {
  return (ctx, x, y, h, _inked, px) => {
    ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = colour; ctx.lineWidth = lineW(h, px) * 1.1;
    ctx.beginPath();
    ctx.moveTo(x - h * 0.3, y); ctx.lineTo(x - h * 0.6, y - h);
    ctx.moveTo(x, y); ctx.lineTo(x, y - h * 1.1);
    ctx.moveTo(x + h * 0.3, y); ctx.lineTo(x + h * 0.5, y - h);
    ctx.stroke(); ctx.restore();
  };
}
const dune: Feature = (ctx, x, y, h, _inked, px) => {
  ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = SEPIA; ctx.lineWidth = lineW(h, px);
  ctx.beginPath(); ctx.moveTo(x - h, y + h * 0.2); ctx.quadraticCurveTo(x - h * 0.2, y - h * 0.5, x + h * 0.8, y + h * 0.1); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - h * 0.4, y + h * 0.45); ctx.quadraticCurveTo(x + h * 0.2, y + h * 0.05, x + h * 0.9, y + h * 0.4); ctx.globalAlpha = 0.6; ctx.stroke();
  ctx.restore();
};
const pool: Feature = (ctx, x, y, h, _inked, px) => {
  ctx.save();
  ctx.beginPath(); ctx.ellipse(x, y, h * 0.75, h * 0.32, 0, 0, Math.PI * 2); ctx.fillStyle = '#c3d0c8'; ctx.fill();
  ctx.strokeStyle = WATER_INK; ctx.lineWidth = lineW(h, px) * 0.7; ctx.globalAlpha = 0.8; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - h * 0.35, y); ctx.lineTo(x + h * 0.2, y); ctx.globalAlpha = 0.5; ctx.stroke();
  ctx.restore();
};
const reeds: Feature = (ctx, x, y, h, _inked, px) => {
  ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = lineW(h, px) * 0.8;
  for (const [dx, hh] of [[-0.25, 0.9], [0, 1.15], [0.25, 0.8]] as const) {
    ctx.beginPath(); ctx.moveTo(x + dx * h, y); ctx.lineTo(x + dx * h * 1.3, y - hh * h); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(x + dx * h * 1.25, y - hh * h * 0.85, h * 0.06, h * 0.16, dx, 0, Math.PI * 2); ctx.fillStyle = '#7a5a35'; ctx.fill();
  }
  ctx.beginPath(); ctx.moveTo(x - h * 0.5, y + h * 0.05); ctx.lineTo(x + h * 0.5, y + h * 0.05); ctx.strokeStyle = WATER_INK; ctx.globalAlpha = 0.6; ctx.stroke();
  ctx.restore();
};
const drift: Feature = (ctx, x, y, h, _inked, px) => {
  ctx.save(); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - h * 0.8, y + h * 0.2); ctx.quadraticCurveTo(x - h * 0.2, y - h * 0.45, x + h * 0.7, y + h * 0.2); ctx.closePath();
  ctx.fillStyle = '#fbfaf5'; ctx.fill(); ctx.strokeStyle = '#7d8a96'; ctx.lineWidth = lineW(h, px) * 0.8; ctx.stroke();
  ctx.restore();
};
/** Two features in turn (every third one is the second). */
const mixed = (a: Feature, b: Feature): Feature => (ctx, x, y, h, inked, px, k) => (k % 3 === 0 ? b : a)(ctx, x, y, h, inked, px, k);

const D = (draw: Feature, size: number, gap: number, more: Partial<Dressing> = {}): Dressing => ({ draw, size, gap, inside: false, backOnly: false, fields: false, ring: false, ...more });
const DRESSING: Record<string, Dressing> = {
  forest: D(tree('#b9bb93', '#a9b08a'), 0.19, 1.3, { inside: true }),
  jungle: D(tree('#9fae80', '#8fa070'), 0.2, 1.15, { inside: true }),
  hills: D(ridge, 0.15, 2.8, { ring: true }),
  mountains: D(peak, 0.24, 1.5, { backOnly: true, ring: true }),
  desert: D(mixed(dune, palm), 0.2, 2.1, { ring: true }),
  plains: D(tuft(SEPIA), 0.11, 2.0, { fields: true }),
  grassland: D(tuft('#5f7037'), 0.11, 1.9, { fields: true }),
  floodplain: D(mixed(tuft('#5f7037'), pool), 0.13, 2.0, { fields: true }),
  tundra: D(mixed(tuft('#7d7a5a'), pine), 0.16, 2.1),
  snow: D(mixed(drift, pine), 0.16, 2.1),
  marsh: D(mixed(reeds, pool), 0.16, 1.8),
  oasis: D(mixed(palm, pool), 0.2, 2.0, { ring: true }),
};
/** The dressing for a kind of land; none on water. */
export const dressingFor = (terrain: string): Dressing | undefined => DRESSING[terrain];

/** Where a tile's features stand round a town: a loose grid over the tile, skipping anything a house, wall or road needs. */
export function scatter(p: Point, tileR: number, h: number, gap: number, seed: number, clear: (x: number, y: number) => boolean): Point[] {
  const rng = seeded(seed), out: Point[] = [], d = h * gap;
  const n = Math.ceil(tileR / d) + 1;
  for (let j = -n; j <= n; j++) for (let i = -n - 1; i <= n + 1; i++) {
    const x = p.x + (i + (j & 1) * 0.5) * d + (rng.next() - 0.5) * d * 0.35, y = p.y + j * d * 0.78 + (rng.next() - 0.5) * d * 0.25;
    if (Math.hypot(x - p.x, (y - p.y) * 1.05) > tileR * 0.9 - h * 0.4) continue;
    if (rng.next() < 0.2 || !clear(x, y)) continue;
    out.push({ x, y });
  }
  return out;
}

/** Where a tile's features stand round a town, for big ones: a ring between the town's edge and the tile's, behind the town only
 *  for features that would hide it (peaks). The same clear() test as scatter(). */
export function ringAround(p: Point, townR: number, tileR: number, h: number, d: Dressing, seed: number, clear: (x: number, y: number) => boolean): Point[] {
  const rng = seeded(seed), out: Point[] = [];
  // halfway between the town's edge and the tile's, kept far enough in that a whole feature stays on the tile
  const rr = Math.min(tileR - h * (d.backOnly ? 0.6 : 1.1), Math.max(townR + h * (d.backOnly ? 1.2 : 0.9), (townR + tileR) / 2 + h * (d.backOnly ? 0.3 : 0.1)));
  const from = d.backOnly ? Math.PI * 1.05 : 0, to = d.backOnly ? Math.PI * 1.95 : Math.PI * 2;
  const n = Math.max(2, Math.floor(((to - from) * rr) / (h * d.gap)));
  const turn = rng.next() * (to - from) / n;
  for (let k = 0; k < n; k++) {
    const a = from + turn + ((to - from) * k) / n + (rng.next() - 0.5) * 0.25, r = rr * (0.92 + rng.next() * 0.16);
    const x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r * (d.backOnly ? 0.85 : 0.95);
    if (Math.hypot(x - p.x, y - p.y) > tileR - h * (d.backOnly ? 0.5 : 1) || !clear(x, y)) continue;
    out.push({ x, y });
  }
  return out;
}

/** The trodden-earth clearing a blended Classic city or Inked town stands on. */
export const CLEARING = { centre: 'rgba(214, 186, 132, 0.55)', mid: 'rgba(206, 176, 120, 0.45)', edge: 'rgba(196, 164, 108, 0.25)', fill: 'rgba(206, 176, 120, 0.5)' };
