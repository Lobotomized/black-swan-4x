// Inked altars and resources (start menu look): small pen drawings for the altars, stone, Food and farms, in place of
// the flat marks on pale discs. A look only. Every stroke is seeded by the tile, so the drawings never flicker.
import type { MapResourceId } from '../core/mech/mapResources';
import type { Rng } from '../core/rng';
import { INK, PAPER_LIGHT, seeded } from './ink';

type P = { x: number; y: number };
const STONE_WASH = '#b9b3a6', STONE_DARK = '#8d877b';
const SIGN: Record<string, { fill: string; draw: (ctx: CanvasRenderingContext2D) => void }> = {
  altarNature: { fill: '#4f8f45', draw: ctx => { ctx.moveTo(0, 0); ctx.quadraticCurveTo(-0.5, -0.42, 0, -0.95); ctx.quadraticCurveTo(0.5, -0.42, 0, 0); ctx.moveTo(0, -0.08); ctx.lineTo(0, -0.7); } },
  altarDeath: { fill: '#6c5878', draw: ctx => { ctx.moveTo(-0.2, -0.12); ctx.lineTo(-0.28, -0.4); ctx.arc(0, -0.5, 0.3, Math.PI * 0.85, Math.PI * 0.15); ctx.lineTo(0.2, -0.12); ctx.closePath(); } },
  altarHoly: { fill: '#d2a52a', draw: ctx => { ctx.rect(-0.08, -0.98, 0.16, 0.92); ctx.rect(-0.3, -0.76, 0.6, 0.15); } },
};

/** A few short pen strokes across a shape: the shading of an engraving. */
function hatchLines(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, n: number, slant: number, rng: Rng) {
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t + (rng.next() - 0.5) * 0.03;
    ctx.moveTo(x, y0); ctx.lineTo(x + slant, y1);
  }
  ctx.stroke();
}

/** A soft ground shadow under a drawing. */
function groundShadow(ctx: CanvasRenderingContext2D, y: number, w: number) {
  ctx.beginPath(); ctx.ellipse(0, y, w, w * 0.22, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(60, 42, 24, 0.18)'; ctx.fill();
}

/** Stone: a big cracked boulder and a small rock, washed grey with hatched shadow sides. */
function drawBoulders(ctx: CanvasRenderingContext2D, rng: Rng) {
  groundShadow(ctx, 0.78, 0.9);
  ctx.lineJoin = 'round';
  const rock = (pts: [number, number][]) => {
    const p = pts.map(([x, y]) => [x + (rng.next() - 0.5) * 0.06, y + (rng.next() - 0.5) * 0.06]);
    const path = new Path2D();
    p.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y))); path.closePath();
    ctx.fillStyle = STONE_WASH; ctx.fill(path);
    const xs = p.map(q => q[0]), ys = p.map(q => q[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs);
    ctx.save(); ctx.clip(path);
    ctx.strokeStyle = STONE_DARK; ctx.lineWidth = 0.05; hatchLines(ctx, x0 + (x1 - x0) * 0.5, Math.min(...ys), x1, Math.max(...ys), 5, -0.12, rng);
    ctx.restore();
    ctx.strokeStyle = INK; ctx.lineWidth = 0.09; ctx.stroke(path);
  };
  rock([[-0.85, 0.7], [-0.9, 0.15], [-0.6, -0.45], [-0.1, -0.7], [0.35, -0.55], [0.55, -0.1], [0.5, 0.7]]);
  rock([[0.4, 0.72], [0.48, 0.2], [0.75, 0.05], [0.95, 0.3], [0.95, 0.72]]);
  // cracks
  ctx.strokeStyle = INK; ctx.lineWidth = 0.06; ctx.lineCap = 'round';
  ctx.beginPath();
  for (const line of [[[-0.35, -0.55], [-0.2, -0.2], [-0.3, 0.1]], [[0.05, -0.1], [0.2, 0.3]], [[-0.6, 0.3], [-0.4, 0.45]]])
    line.forEach(([x, y], i) => (i ? ctx.lineTo(x + (rng.next() - 0.5) * 0.04, y) : ctx.moveTo(x, y)));
  ctx.stroke();
  ctx.lineCap = 'butt';
}

/** An altar: a slab on a stepped plinth, seen a little from above, with its school's sign floating over it in a few rays. */
function drawAltar(ctx: CanvasRenderingContext2D, id: string, rng: Rng) {
  groundShadow(ctx, 0.86, 0.9);
  ctx.lineJoin = 'round';
  // plinth step
  ctx.beginPath(); ctx.moveTo(-0.62, 0.86); ctx.lineTo(-0.56, 0.6); ctx.lineTo(0.56, 0.6); ctx.lineTo(0.62, 0.86); ctx.closePath();
  ctx.fillStyle = STONE_DARK; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.08; ctx.stroke();
  // body
  const body = new Path2D(); body.rect(-0.42, 0.18, 0.84, 0.42);
  ctx.fillStyle = STONE_WASH; ctx.fill(body);
  ctx.save(); ctx.clip(body); ctx.strokeStyle = STONE_DARK; ctx.lineWidth = 0.045; hatchLines(ctx, 0.08, 0.18, 0.42, 0.6, 4, 0, rng); ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 0.08; ctx.stroke(body);
  // slab: its top face lighter
  ctx.beginPath(); ctx.moveTo(-0.72, 0.18); ctx.lineTo(-0.58, -0.02); ctx.lineTo(0.58, -0.02); ctx.lineTo(0.72, 0.18); ctx.closePath();
  ctx.fillStyle = PAPER_LIGHT; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.rect(-0.72, 0.18, 1.44, 0.12); ctx.fillStyle = STONE_WASH; ctx.fill(); ctx.stroke();
  // the sign, and rays around it
  const sign = SIGN[id];
  if (!sign) return;
  ctx.save(); ctx.translate(0, -0.08); ctx.scale(0.82, 0.82);
  ctx.beginPath(); sign.draw(ctx);
  ctx.fillStyle = sign.fill; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.08; ctx.stroke();
  if (id === 'altarDeath') { ctx.beginPath(); ctx.arc(-0.11, -0.5, 0.07, 0, Math.PI * 2); ctx.arc(0.11, -0.5, 0.07, 0, Math.PI * 2); ctx.fillStyle = PAPER_LIGHT; ctx.fill(); }
  ctx.strokeStyle = sign.fill; ctx.lineWidth = 0.05; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let k = 0; k < 7; k++) {
    const a = Math.PI * (1.08 + (k / 6) * 0.84);
    ctx.moveTo(Math.cos(a) * 0.62, -0.48 + Math.sin(a) * 0.62); ctx.lineTo(Math.cos(a) * 0.8, -0.48 + Math.sin(a) * 0.8);
  }
  ctx.stroke();
  ctx.restore();
}

/** A shrine: a small temple on a step, its roof washed in its school's colour, with the school's sign in the doorway and light spilling out. */
function drawShrine(ctx: CanvasRenderingContext2D, id: string, rng: Rng) {
  const school = id.replace('shrine', 'altar'), sign = SIGN[school];
  groundShadow(ctx, 0.86, 0.9);
  ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = 0.08;
  // step
  ctx.beginPath(); ctx.rect(-0.8, 0.66, 1.6, 0.2); ctx.fillStyle = STONE_DARK; ctx.fill(); ctx.stroke();
  // wall, its right side in shadow
  const wall = new Path2D(); wall.rect(-0.62, -0.22, 1.24, 0.88);
  ctx.fillStyle = STONE_WASH; ctx.fill(wall);
  ctx.save(); ctx.clip(wall); ctx.strokeStyle = STONE_DARK; ctx.lineWidth = 0.045; hatchLines(ctx, 0.4, -0.22, 0.62, 0.66, 4, 0, rng); ctx.restore();
  ctx.stroke(wall);
  // doorway
  ctx.beginPath(); ctx.moveTo(-0.38, 0.66); ctx.lineTo(-0.38, 0.14); ctx.arc(0, 0.14, 0.38, Math.PI, 0); ctx.lineTo(0.38, 0.66); ctx.closePath();
  ctx.fillStyle = PAPER_LIGHT; ctx.fill(); ctx.stroke();
  // roof
  ctx.beginPath(); ctx.moveTo(-0.88, -0.22); ctx.lineTo(0, -0.95); ctx.lineTo(0.88, -0.22); ctx.closePath();
  ctx.fillStyle = sign.fill; ctx.fill(); ctx.stroke();
  // the sign in the doorway
  ctx.save(); ctx.translate(0, 0.62); ctx.scale(0.78, 0.78);
  ctx.beginPath(); sign.draw(ctx);
  ctx.fillStyle = sign.fill; ctx.fill(); ctx.lineWidth = 0.07; ctx.stroke();
  if (school === 'altarDeath') { ctx.beginPath(); ctx.arc(-0.11, -0.5, 0.07, 0, Math.PI * 2); ctx.arc(0.11, -0.5, 0.07, 0, Math.PI * 2); ctx.fillStyle = PAPER_LIGHT; ctx.fill(); }
  ctx.restore();
}

/** A map resource (stone, an altar, a shrine) as a small pen drawing. */
export function drawInkedMapResource(ctx: CanvasRenderingContext2D, c: P, r: number, id: MapResourceId, tile: number) {
  ctx.save(); ctx.translate(c.x, c.y); ctx.scale(r * 1.15, r * 1.15);
  const rng = seeded(tile * 97 + 11);
  if (id === 'stone') drawBoulders(ctx, rng); else if (id.startsWith('shrine')) drawShrine(ctx, id, rng); else drawAltar(ctx, id, rng);
  ctx.restore();
}

/** Food in water: two fish, one leaping over the other, with ripples where it broke the surface. A red ripple when nearly spent. */
function drawInkedFish(ctx: CanvasRenderingContext2D, low: boolean, rng: Rng) {
  const fish = (x: number, y: number, k: number, a: number, flip: boolean) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(flip ? -k : k, k);
    ctx.beginPath();
    ctx.moveTo(-0.62, 0); ctx.quadraticCurveTo(-0.2, -0.42, 0.32, -0.3); ctx.quadraticCurveTo(0.66, -0.2, 0.86, 0);
    ctx.quadraticCurveTo(0.66, 0.2, 0.32, 0.3); ctx.quadraticCurveTo(-0.2, 0.42, -0.62, 0); ctx.closePath();
    ctx.moveTo(-0.56, 0); ctx.lineTo(-0.95, -0.36); ctx.lineTo(-0.86, 0); ctx.lineTo(-0.95, 0.36); ctx.closePath();
    ctx.moveTo(0, -0.34); ctx.lineTo(0.14, -0.56); ctx.lineTo(0.3, -0.3); ctx.closePath();
    ctx.fillStyle = '#7fa6b4'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.07 / k; ctx.stroke();
    // scales and gill: a few pen strokes
    ctx.lineWidth = 0.04 / k; ctx.beginPath();
    ctx.moveTo(0.42, -0.22); ctx.quadraticCurveTo(0.34, 0, 0.42, 0.22);
    for (let j = 0; j < 3; j++) { const sx = 0.2 - j * 0.2; ctx.moveTo(sx, -0.14); ctx.quadraticCurveTo(sx - 0.08, 0, sx, 0.14); }
    ctx.stroke();
    ctx.beginPath(); ctx.arc(0.6, -0.06, 0.06, 0, Math.PI * 2); ctx.fillStyle = INK; ctx.fill();
    ctx.restore();
  };
  // ripples on the water line
  ctx.strokeStyle = low ? '#b02a1a' : '#24406b'; ctx.lineWidth = low ? 0.09 : 0.06;
  ctx.beginPath();
  for (let k = 0; k < 2; k++) { const y = 0.62 + k * 0.16, w = 0.75 - k * 0.15; ctx.moveTo(-w, y); ctx.quadraticCurveTo(-w / 2, y - 0.08, 0, y); ctx.quadraticCurveTo(w / 2, y + 0.08, w, y); }
  ctx.stroke();
  const flip = rng.next() < 0.5;
  fish(flip ? 0.12 : -0.12, 0.3, 0.62, 0.15 * (flip ? 1 : -1), flip);
  fish(flip ? -0.1 : 0.1, -0.32, 0.78, -0.5 * (flip ? -1 : 1), !flip);
}

/** Food: a sheaf of wheat bound with a band, standing on a strip of ploughed field (fish when it lies in water). A red band when nearly spent. */
export function drawInkedFood(ctx: CanvasRenderingContext2D, c: P, r: number, low: boolean, tile: number, water = false) {
  const rng = seeded(tile * 53 + 5);
  ctx.save(); ctx.translate(c.x, c.y); ctx.scale(r * 1.15, r * 1.15);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (water) { drawInkedFish(ctx, low, rng); ctx.restore(); return; }
  // the field strip
  ctx.beginPath(); ctx.moveTo(-0.95, 0.9); ctx.lineTo(-0.7, 0.5); ctx.lineTo(0.95, 0.5); ctx.lineTo(0.75, 0.9); ctx.closePath();
  ctx.fillStyle = '#d9c17a'; ctx.globalAlpha = 0.7; ctx.fill(); ctx.globalAlpha = 1;
  ctx.strokeStyle = '#7a5a2a'; ctx.lineWidth = 0.04;
  ctx.beginPath(); for (let k = 1; k < 4; k++) { const y = 0.5 + k * 0.1; ctx.moveTo(-0.7 - k * 0.06, y); ctx.lineTo(0.95 - k * 0.05, y); } ctx.stroke();
  // stalks, fanned out
  ctx.strokeStyle = '#9a6a12'; ctx.lineWidth = 0.07;
  ctx.beginPath();
  const n = 7;
  for (let k = 0; k < n; k++) {
    const t = k / (n - 1) - 0.5, top = { x: t * 0.95 + (rng.next() - 0.5) * 0.05, y: -0.55 + Math.abs(t) * 0.35 };
    ctx.moveTo(t * 0.35, 0.62); ctx.quadraticCurveTo(t * 0.1, 0.05, top.x, top.y);
  }
  ctx.stroke();
  // ears
  for (let k = 0; k < n; k++) {
    const t = k / (n - 1) - 0.5, x = t * 0.95, y = -0.55 + Math.abs(t) * 0.35;
    ctx.save(); ctx.translate(x, y); ctx.rotate(t * 1.1);
    ctx.beginPath(); ctx.ellipse(0, -0.12, 0.07, 0.17, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#d4a835'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.035; ctx.stroke();
    ctx.restore();
  }
  // the band
  ctx.beginPath(); ctx.moveTo(-0.17, 0.18); ctx.quadraticCurveTo(0, 0.28, 0.17, 0.18);
  ctx.strokeStyle = low ? '#b02a1a' : INK; ctx.lineWidth = low ? 0.12 : 0.08; ctx.stroke();
  ctx.restore();
}

/** A farm (a work that gives Food): a patch of ploughed furrows with a fence post, edged in its owner's colour. */
export function drawInkedFarm(ctx: CanvasRenderingContext2D, c: P, r: number, color: string, tile: number) {
  const rng = seeded(tile * 71 + 3);
  ctx.save(); ctx.translate(c.x, c.y); ctx.scale(r, r);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const pts: P[] = [{ x: -1.05, y: 0.55 }, { x: -0.55, y: -0.55 }, { x: 1.0, y: -0.5 }, { x: 0.75, y: 0.62 }];
  ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
  ctx.fillStyle = '#c9a866'; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1;
  ctx.save(); ctx.clip();
  // furrows, converging a little like a field seen in perspective
  ctx.strokeStyle = '#6b4a22'; ctx.lineWidth = 0.07;
  ctx.beginPath();
  for (let k = 0; k <= 6; k++) {
    const t = k / 6, x0 = -1.05 + t * 1.8, x1 = -0.55 + t * 1.55;
    ctx.moveTo(x0 + (rng.next() - 0.5) * 0.04, 0.6); ctx.lineTo(x1, -0.6);
  }
  ctx.stroke();
  // a few green shoots
  ctx.strokeStyle = '#4f7a35'; ctx.lineWidth = 0.06; ctx.beginPath();
  for (let k = 0; k < 6; k++) { const x = -0.6 + rng.next() * 1.3, y = -0.3 + rng.next() * 0.7; ctx.moveTo(x, y); ctx.lineTo(x - 0.05, y - 0.14); ctx.moveTo(x, y); ctx.lineTo(x + 0.06, y - 0.12); }
  ctx.stroke();
  ctx.restore();
  ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
  ctx.strokeStyle = color; ctx.lineWidth = 0.16; ctx.stroke();
  ctx.strokeStyle = INK; ctx.lineWidth = 0.05; ctx.stroke();
  // fence post and rail at a corner
  ctx.strokeStyle = INK; ctx.lineWidth = 0.08; ctx.beginPath();
  ctx.moveTo(0.78, 0.62); ctx.lineTo(0.78, 0.18); ctx.moveTo(1.02, -0.48); ctx.lineTo(1.02, -0.86); ctx.moveTo(0.78, 0.3); ctx.lineTo(1.02, -0.72);
  ctx.stroke();
  ctx.restore();
}
