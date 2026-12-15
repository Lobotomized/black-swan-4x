// Map frame (start menu look): an old-map border around the world, a compass rose, a cartouche with the map's name and
// the turn, and sea serpents in open water the player has seen. A look only. The rose and the cartouche sit in the
// bottom corner with the least land in it and under the bottom border, beneath the cities and units, so nothing in play is hidden.
import type { Grid, Point } from '../core/grid';
import type { PlayerView } from '../core/view';
import { root } from '../gen/names';
import { INK, PAPER_LIGHT, SEPIA, WATER_INK, seeded } from './ink';
import { TOKEN_FIGURES } from './tokens';

/** How far outside the tiles the border runs, in tile widths (the camera's fit leaves about half a tile). */
export const FRAME_MARGIN = 0.32;
/** Room the camera leaves under the map for the cartouche, in tile widths. */
export const FRAME_BOTTOM = 1.25;

export interface FrameSites {
  /** the world's box, inside the border */
  box: { x0: number; y0: number; x1: number; y1: number };
  rose: { at: Point; r: number };
  cartouche: { at: Point; w: number; h: number };
  serpents: { tile: number; at: Point; size: number; flip: boolean; tilt: number }[];
  name: string;
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
/** The map's name: settled by the match seed, so every player of a match sees the same one. */
export function mapName(seed: number): string {
  const rng = seeded(seed + 0x6a7e);
  const forms = [(n: string) => `The Lands of ${n}`, (n: string) => `A Chart of ${n}`, (n: string) => `The ${n} Reaches`, (n: string) => `Mappa ${n}ica`];
  return rng.pick(forms)(cap(root(rng, 2)));
}

/** Where the frame's pieces go, from what the player knows: worked out only when that changes. */
export function frameSites(g: Grid, v: PlayerView): FrameSites {
  const all = g.bounds(), m = FRAME_MARGIN;
  const box = { x0: -m, y0: -m, x1: all.w + m, y1: all.h + m };
  // Two worlds: the border runs round both; the rose and the cartouche belong to the first, which the camera fits
  const b = g.planeBounds();
  const scale = Math.min(b.w, b.h);
  const roseR = Math.max(0.9, Math.min(2.2, scale * 0.09));
  const cartW = Math.max(3.2, Math.min(6.5, b.w * 0.3)), cartH = Math.min(FRAME_BOTTOM * 1.05, cartW * 0.3);
  // how much known land lies under a box: the corner with the least of it gets the piece
  const landUnder = (x0: number, y0: number, x1: number, y1: number) => {
    let n = 0;
    for (let i = 0; i < g.size; i++) {
      const t = v.terrain[i];
      if (!t || t === 'water') continue;
      const c = g.center(i);
      if (c.x >= x0 && c.x <= x1 && c.y >= y0 && c.y <= y1) n += 1 + (v.cities.some(k => k.tile === i) ? 6 : 0);
    }
    return n;
  };
  const pad = 0.25;
  // the rose in the bottom corner with less land under it (the top corners are under the game's bars)
  const roseAt = [{ x: roseR + pad, y: b.h - roseR - pad }, { x: b.w - roseR - pad, y: b.h - roseR - pad }]
    .map(p => ({ p, n: landUnder(p.x - roseR, p.y - roseR, p.x + roseR, p.y + roseR) }))
    .sort((a, z) => a.n - z.n)[0].p;
  // the cartouche hangs from the middle of the bottom border, mostly outside the map
  const cartAt = { x: b.w / 2, y: box.y1 + cartH * 0.38 };
  // serpents: open water seen, two tiles from any land, well apart from each other and from the rose and cartouche
  const serpents: FrameSites['serpents'] = [];
  const rng = seeded(v.seed + 0x5e4);
  const open: number[] = [];
  let water = 0;
  for (let i = 0; i < g.size; i++) {
    if (v.terrain[i] !== 'water') continue;
    water++;
    if (g.within(i, 2).every(n => v.terrain[n] === 'water' || v.terrain[n] === null)) open.push(i);
  }
  const want = Math.min(4, Math.floor(water / 45));
  const rose = roseAt, cart = cartAt;
  for (let k = 0; k < open.length * 2 && serpents.length < want; k++) {
    const i = open[Math.floor(rng.next() * open.length)];
    const c = g.center(i);
    if (serpents.some(s => g.distance(s.tile, i) < 6)) continue;
    if (Math.hypot(c.x - rose.x, c.y - rose.y) < roseR + 1.2) continue;
    if (Math.abs(c.x - cart.x) < cartW / 2 + 1 && Math.abs(c.y - cart.y) < cartH / 2 + 1) continue;
    serpents.push({ tile: i, at: c, size: g.tileScale() * 1.25, flip: rng.next() < 0.5, tilt: (rng.next() - 0.5) * 0.4 });
  }
  return { box, rose: { at: rose, r: roseR }, cartouche: { at: cart, w: cartW, h: cartH }, serpents, name: mapName(v.seed) };
}

/** The border: a heavy outer rule, a band of alternating ink and paper bars (a scale of degrees), a fine inner rule, and corner squares. */
export function drawBorder(ctx: CanvasRenderingContext2D, f: FrameSites, px: number) {
  const { x0, y0, x1, y1 } = f.box;
  const band = 0.16, out = band + 0.06;
  ctx.save();
  ctx.lineJoin = 'miter';
  // the paper of the band
  ctx.beginPath(); ctx.rect(x0 - out, y0 - out, x1 - x0 + out * 2, y1 - y0 + out * 2); ctx.rect(x0, y0, x1 - x0, y1 - y0);
  ctx.fillStyle = PAPER_LIGHT; ctx.fill('evenodd');
  // degree bars: ink on every other one, along each side
  const step = 0.5;
  ctx.fillStyle = INK;
  for (const [ax, ay, bx, by, horiz] of [[x0, y0 - band, x1, y0 - band, 1], [x0, y1, x1, y1, 1], [x0 - band, y0, x0 - band, y1, 0], [x1, y0, x1, y1, 0]] as const) {
    const len = horiz ? bx - ax : by - ay, n = Math.floor(len / step);
    for (let k = 0; k < n; k += 2) {
      if (horiz) ctx.fillRect(ax + k * step, ay + 0.035, step, band - 0.07);
      else ctx.fillRect(ax + 0.035, ay + k * step, band - 0.07, step);
    }
  }
  // rules
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(0.05, 2.6 * px); ctx.strokeRect(x0 - out, y0 - out, x1 - x0 + out * 2, y1 - y0 + out * 2);
  ctx.lineWidth = Math.max(0.012, 1 * px); ctx.strokeRect(x0 - band, y0 - band, x1 - x0 + band * 2, y1 - y0 + band * 2);
  ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  // corner squares with a small diamond
  for (const [cx, cy] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) {
    const s = out + 0.02, x = cx < (x0 + x1) / 2 ? cx - s : cx, y = cy < (y0 + y1) / 2 ? cy - s : cy;
    ctx.fillStyle = PAPER_LIGHT; ctx.fillRect(x, y, s, s); ctx.strokeRect(x, y, s, s);
    ctx.beginPath(); ctx.moveTo(x + s / 2, y + s * 0.15); ctx.lineTo(x + s * 0.85, y + s / 2); ctx.lineTo(x + s / 2, y + s * 0.85); ctx.lineTo(x + s * 0.15, y + s / 2); ctx.closePath();
    ctx.fillStyle = '#8c2b1e'; ctx.fill();
  }
  ctx.restore();
}

/** A compass rose: sixteen points, the four great ones halved in ink and paper, a ring of ticks, and N for north. */
export function drawRose(ctx: CanvasRenderingContext2D, f: FrameSites, px: number) {
  const { at, r } = f.rose;
  ctx.save(); ctx.translate(at.x, at.y);
  ctx.globalAlpha = 0.92;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.98, 0, Math.PI * 2); ctx.fillStyle = 'rgba(243, 233, 207, 0.78)'; ctx.fill();
  ctx.lineWidth = Math.max(0.02, 1.4 * px); ctx.strokeStyle = INK; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2); ctx.lineWidth = Math.max(0.01, 0.8 * px); ctx.stroke();
  // ticks
  ctx.beginPath();
  for (let k = 0; k < 64; k++) { const a = (k / 64) * Math.PI * 2, l = k % 4 ? 0.06 : 0.1; ctx.moveTo(Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88); ctx.lineTo(Math.cos(a) * r * (0.88 + l), Math.sin(a) * r * (0.88 + l)); }
  ctx.stroke();
  const point = (a: number, len: number, w: number, dark: string, light: string) => {
    const tip = { x: Math.cos(a) * len, y: Math.sin(a) * len };
    const l = { x: Math.cos(a - Math.PI / 2) * w, y: Math.sin(a - Math.PI / 2) * w }, rr = { x: Math.cos(a + Math.PI / 2) * w, y: Math.sin(a + Math.PI / 2) * w };
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(l.x, l.y); ctx.lineTo(tip.x, tip.y); ctx.closePath(); ctx.fillStyle = light; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(rr.x, rr.y); ctx.lineTo(tip.x, tip.y); ctx.closePath(); ctx.fillStyle = dark; ctx.fill(); ctx.stroke();
  };
  ctx.lineWidth = Math.max(0.01, 0.7 * px); ctx.lineJoin = 'round';
  for (let k = 0; k < 8; k++) point(-Math.PI / 2 + Math.PI / 8 + (k * Math.PI) / 4, r * 0.5, r * 0.06, SEPIA, PAPER_LIGHT);
  for (let k = 0; k < 4; k++) point(-Math.PI / 4 + (k * Math.PI) / 2, r * 0.62, r * 0.1, INK, PAPER_LIGHT);
  for (let k = 0; k < 4; k++) point(-Math.PI / 2 + (k * Math.PI) / 2, r * 0.86, r * 0.13, k === 0 ? '#8c2b1e' : INK, PAPER_LIGHT);
  ctx.beginPath(); ctx.arc(0, 0, r * 0.07, 0, Math.PI * 2); ctx.fillStyle = PAPER_LIGHT; ctx.fill(); ctx.stroke();
  // N above the north point
  ctx.font = `bold ${r * 0.26}px Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#8c2b1e';
  ctx.fillText('N', 0, -r * 1.12);
  ctx.restore();
}

/** The cartouche: a scrolled panel with curled ends, the map's name, and the turn under a rule. */
export function drawCartouche(ctx: CanvasRenderingContext2D, f: FrameSites, turn: number, px: number) {
  const { at, w, h } = f.cartouche;
  ctx.save(); ctx.translate(at.x, at.y);
  ctx.globalAlpha = 0.95;
  const x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2, curl = h * 0.32;
  ctx.lineWidth = Math.max(0.02, 1.3 * px); ctx.strokeStyle = INK; ctx.lineJoin = 'round';
  // scroll ends rolled under
  for (const s of [-1, 1]) {
    const x = s < 0 ? x0 : x1;
    ctx.beginPath(); ctx.ellipse(x, y0 + curl * 0.9, curl * 0.55, curl * 0.9, 0, 0, Math.PI * 2); ctx.fillStyle = '#e2d2a8'; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(x, y1 - curl * 0.9, curl * 0.55, curl * 0.9, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  // the panel, its sides bowed in
  ctx.beginPath();
  ctx.moveTo(x0, y0); ctx.quadraticCurveTo(0, y0 - h * 0.1, x1, y0);
  ctx.quadraticCurveTo(x1 - curl * 0.7, 0, x1, y1);
  ctx.quadraticCurveTo(0, y1 + h * 0.1, x0, y1);
  ctx.quadraticCurveTo(x0 + curl * 0.7, 0, x0, y0); ctx.closePath();
  ctx.fillStyle = PAPER_LIGHT; ctx.fill(); ctx.stroke();
  ctx.lineWidth = Math.max(0.008, 0.7 * px);
  ctx.beginPath(); ctx.rect(x0 + curl * 0.9, y0 + h * 0.12, w - curl * 1.8, h * 0.76); ctx.stroke();
  // the name, sized to fit, and the turn
  let fs = h * 0.3;
  ctx.font = `italic ${fs}px Georgia, serif`;
  const room = w - curl * 2.4;
  if (ctx.measureText(f.name).width > room) { fs *= room / ctx.measureText(f.name).width; ctx.font = `italic ${fs}px Georgia, serif`; }
  ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(f.name, 0, -h * 0.1);
  ctx.beginPath(); ctx.moveTo(-w * 0.18, h * 0.1); ctx.lineTo(w * 0.18, h * 0.1); ctx.stroke();
  ctx.font = `${h * 0.17}px Georgia, serif`; ctx.fillStyle = SEPIA;
  ctx.fillText(`~ Turn ${turn} ~`, 0, h * 0.25);
  ctx.restore();
}

/** Sea serpents in open water: drawn in the chart's blue ink, skipped where a unit now floats. */
export function drawSerpents(ctx: CanvasRenderingContext2D, f: FrameSites, v: PlayerView) {
  const busy = new Set(v.units.map(u => u.tile));
  ctx.save();
  for (const s of f.serpents) {
    if (busy.has(s.tile)) continue;
    ctx.save(); ctx.translate(s.at.x, s.at.y); ctx.rotate(s.tilt);
    const k = s.size / 24; ctx.scale(s.flip ? -k : k, k); ctx.translate(-12, -13);
    ctx.globalAlpha = 0.72;
    for (const l of TOKEN_FIGURES.serpent) { ctx.fillStyle = l.paper ? PAPER_LIGHT : WATER_INK; ctx.fill(new Path2D(l.d)); }
    // ripples where the coils break the water
    ctx.strokeStyle = WATER_INK; ctx.lineWidth = 0.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 18); ctx.quadraticCurveTo(3, 16.6, 6, 18); ctx.moveTo(9, 19.6); ctx.quadraticCurveTo(12, 18.2, 15, 19.6); ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}
