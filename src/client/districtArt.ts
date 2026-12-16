// Inked districts and ruins (start menu, Map section): each district drawn as a small quarter in ink with a light wash
// and its realm's colour on the roofs, and each ruin not yet searched as a broken stone arch overgrown with ivy, in the
// style of Inked altars and resources. A look only. Every stroke is seeded by the tile, so the drawings never flicker.
// Drawings are made in a box about 2 wide (x from -1 to 1) and 2 high (y from -1 to 1, the ground at about 0.7).
import type { Rng } from '../core/rng';
import { INK, PAPER_LIGHT, seeded } from './ink';

type P = { x: number; y: number };
type Ctx = CanvasRenderingContext2D;
const WALL = PAPER_LIGHT, STONE = '#cbbf9f', STONE_DARK = '#8d877b', WOOD = '#9a7146', WATER = '#7fa6b4', LEAF = '#5f8a3f', LEAF_DARK = '#3d6a2c';

/** The district kinds drawn here (anything else gets a few houses). */
export const DISTRICT_ART_KINDS = ['campus', 'holySite', 'encampment', 'commercialHub', 'harbor', 'theater', 'entertainment', 'aqueduct', 'industrialZone', 'govPlaza', 'neighborhood'] as const;

const stroke = (ctx: Ctx, w = 0.07) => { ctx.strokeStyle = INK; ctx.lineWidth = w; ctx.stroke(); };
const fillStroke = (ctx: Ctx, fill: string, w = 0.07) => { ctx.fillStyle = fill; ctx.fill(); stroke(ctx, w); };

/** The ground the quarter stands on: a pale trodden patch with a soft shadow. */
function ground(ctx: Ctx, w = 0.95) {
  ctx.beginPath(); ctx.ellipse(0, 0.72, w, w * 0.26, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(214, 196, 152, 0.75)'; ctx.fill();
  ctx.strokeStyle = 'rgba(60, 42, 24, 0.35)'; ctx.lineWidth = 0.04; ctx.stroke();
}

/** A gabled house: walls, a roof in `roof`, a door. */
function house(ctx: Ctx, x: number, base: number, w: number, h: number, roof: string) {
  ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.rect(x - w / 2, base - h, w, h); fillStroke(ctx, WALL);
  ctx.beginPath(); ctx.moveTo(x - w / 2 - 0.05, base - h); ctx.lineTo(x, base - h - w * 0.55); ctx.lineTo(x + w / 2 + 0.05, base - h); ctx.closePath(); fillStroke(ctx, roof);
  ctx.beginPath(); ctx.rect(x - w * 0.12, base - h * 0.5, w * 0.24, h * 0.5); fillStroke(ctx, WOOD, 0.04);
}

/** A tree: a round crown on a short trunk. */
function tree(ctx: Ctx, x: number, base: number, r: number, rng: Rng) {
  ctx.beginPath(); ctx.moveTo(x, base); ctx.lineTo(x, base - r * 1.1); stroke(ctx, 0.08);
  ctx.beginPath();
  for (let k = 0; k <= 7; k++) { const a = (k / 7) * Math.PI * 2, rr = r * (0.85 + rng.next() * 0.25); const px = x + Math.cos(a) * rr, py = base - r * 1.5 + Math.sin(a) * rr * 0.9; if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
  ctx.closePath(); fillStroke(ctx, LEAF, 0.06);
}

/** A pennant on a pole. */
function flag(ctx: Ctx, x: number, base: number, h: number, color: string) {
  ctx.beginPath(); ctx.moveTo(x, base); ctx.lineTo(x, base - h); stroke(ctx, 0.06);
  ctx.beginPath(); ctx.moveTo(x, base - h); ctx.lineTo(x + h * 0.45, base - h * 0.88); ctx.lineTo(x, base - h * 0.76); ctx.closePath(); fillStroke(ctx, color, 0.04);
}

/** A row of columns under a pediment (a temple front, a campus hall). */
function columns(ctx: Ctx, x0: number, x1: number, top: number, base: number, n: number) {
  ctx.beginPath(); ctx.rect(x0, top, x1 - x0, base - top); ctx.fillStyle = WALL; ctx.fill();
  ctx.beginPath();
  for (let k = 0; k < n; k++) { const x = x0 + ((k + 0.5) / n) * (x1 - x0); ctx.moveTo(x, top); ctx.lineTo(x, base); }
  stroke(ctx, 0.06);
  ctx.beginPath(); ctx.rect(x0 - 0.04, base - 0.04, x1 - x0 + 0.08, 0.08); fillStroke(ctx, STONE, 0.05);
  ctx.beginPath(); ctx.rect(x0 - 0.04, top - 0.06, x1 - x0 + 0.08, 0.08); fillStroke(ctx, STONE, 0.05);
}

const DRAW: Record<string, (ctx: Ctx, color: string, rng: Rng) => void> = {
  // Scholars' quarter: a domed hall with columns, and a small tower with a star-gazer's globe
  campus: (ctx, color) => {
    ground(ctx);
    columns(ctx, -0.55, 0.35, -0.05, 0.68, 5);
    ctx.beginPath(); ctx.arc(-0.1, -0.11, 0.34, Math.PI, 0); ctx.closePath(); fillStroke(ctx, color);
    ctx.beginPath(); ctx.moveTo(-0.1, -0.45); ctx.lineTo(-0.1, -0.6); stroke(ctx, 0.05);
    ctx.beginPath(); ctx.rect(0.45, -0.25, 0.3, 0.93); fillStroke(ctx, STONE);
    ctx.beginPath(); ctx.arc(0.6, -0.4, 0.15, 0, Math.PI * 2); fillStroke(ctx, WATER, 0.05);
    ctx.beginPath(); ctx.ellipse(0.6, -0.4, 0.2, 0.06, -0.4, 0, Math.PI * 2); stroke(ctx, 0.035);
  },
  // Sacred grove: a small temple among trees
  holySite: (ctx, color, rng) => {
    ground(ctx);
    tree(ctx, -0.68, 0.7, 0.26, rng); tree(ctx, 0.7, 0.7, 0.24, rng);
    columns(ctx, -0.38, 0.38, 0.12, 0.68, 4);
    ctx.beginPath(); ctx.moveTo(-0.46, 0.08); ctx.lineTo(0, -0.22); ctx.lineTo(0.46, 0.08); ctx.closePath(); fillStroke(ctx, color);
    ctx.beginPath(); ctx.moveTo(0, -0.22); ctx.lineTo(0, -0.5); ctx.moveTo(-0.1, -0.4); ctx.lineTo(0.1, -0.4); stroke(ctx, 0.06);
    tree(ctx, 0.05, 0.85, 0.15, rng);
  },
  // Garrison grounds: two tents, a palisade and a flag
  encampment: (ctx, color) => {
    ground(ctx);
    const tent = (x: number, w: number) => {
      ctx.beginPath(); ctx.moveTo(x - w, 0.68); ctx.lineTo(x, 0.68 - w * 1.3); ctx.lineTo(x + w, 0.68); ctx.closePath(); fillStroke(ctx, WALL);
      ctx.beginPath(); ctx.moveTo(x - w * 0.5, 0.68 - w * 0.65); ctx.lineTo(x, 0.68 - w * 1.3); ctx.lineTo(x + w * 0.5, 0.68 - w * 0.65); ctx.closePath(); fillStroke(ctx, color, 0.04);
      ctx.beginPath(); ctx.moveTo(x, 0.68); ctx.lineTo(x - w * 0.18, 0.68 - w * 0.5); ctx.lineTo(x + w * 0.18, 0.68 - w * 0.5); ctx.closePath(); ctx.fillStyle = INK; ctx.fill();
    };
    tent(-0.38, 0.4); tent(0.3, 0.34);
    ctx.beginPath();
    for (let k = 0; k < 9; k++) { const x = -0.9 + k * 0.225; ctx.moveTo(x, 0.86); ctx.lineTo(x, 0.62); ctx.lineTo(x + 0.04, 0.56); }
    ctx.strokeStyle = WOOD; ctx.lineWidth = 0.07; ctx.stroke();
    flag(ctx, 0.8, 0.68, 0.95, color);
  },
  // Market quarter: stalls with striped awnings and crates
  commercialHub: (ctx, color) => {
    ground(ctx);
    const stall = (x: number, w: number, base: number) => {
      ctx.beginPath(); ctx.rect(x - w / 2, base - 0.28, w, 0.28); fillStroke(ctx, WOOD, 0.05);
      ctx.beginPath(); ctx.moveTo(x - w / 2, base - 0.28); ctx.lineTo(x - w / 2, base - 0.6); ctx.moveTo(x + w / 2, base - 0.28); ctx.lineTo(x + w / 2, base - 0.6); stroke(ctx, 0.05);
      const n = 4, top = base - 0.72, bot = base - 0.55;
      for (let k = 0; k < n; k++) {
        const a = x - w / 2 - 0.06 + (k / n) * (w + 0.12), b = x - w / 2 - 0.06 + ((k + 1) / n) * (w + 0.12);
        ctx.beginPath(); ctx.moveTo(a + 0.03, top); ctx.lineTo(b + 0.03, top); ctx.lineTo(b, bot); ctx.quadraticCurveTo((a + b) / 2, bot + 0.07, a, bot); ctx.closePath();
        ctx.fillStyle = k % 2 ? WALL : color; ctx.fill();
      }
      ctx.beginPath(); ctx.moveTo(x - w / 2 - 0.03, top); ctx.lineTo(x + w / 2 + 0.09, top); ctx.lineTo(x + w / 2 + 0.06, bot); ctx.lineTo(x - w / 2 - 0.06, bot); ctx.closePath(); stroke(ctx, 0.05);
      // wares on the counter
      for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(x - w * 0.28 + k * w * 0.28, base - 0.32, 0.06, 0, Math.PI * 2); fillStroke(ctx, ['#c58b2a', '#a0442c', '#6f8a3a'][k], 0.03); }
    };
    stall(-0.42, 0.62, 0.58); stall(0.4, 0.56, 0.78);
    ctx.beginPath(); ctx.rect(0.62, 0.3, 0.22, 0.2); fillStroke(ctx, WOOD, 0.04);
  },
  // Docks: a plank pier into the water, a boat moored at it and a warehouse
  harbor: (ctx, color) => {
    ctx.beginPath(); ctx.ellipse(0.1, 0.72, 0.95, 0.24, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(127, 166, 180, 0.55)'; ctx.fill();
    ctx.beginPath();
    for (let k = 0; k < 3; k++) { const y = 0.62 + k * 0.1; ctx.moveTo(-0.2 + k * 0.1, y); ctx.quadraticCurveTo(0.2, y - 0.05, 0.6 - k * 0.1, y); }
    ctx.strokeStyle = '#24406b'; ctx.lineWidth = 0.035; ctx.stroke();
    house(ctx, -0.6, 0.62, 0.5, 0.4, color);
    ctx.beginPath(); ctx.rect(-0.35, 0.44, 1.1, 0.1); fillStroke(ctx, WOOD, 0.05);
    ctx.beginPath(); for (let k = 0; k < 5; k++) { const x = -0.3 + k * 0.26; ctx.moveTo(x, 0.54); ctx.lineTo(x, 0.74); } stroke(ctx, 0.05);
    // the boat
    ctx.beginPath(); ctx.moveTo(0.05, 0.62); ctx.quadraticCurveTo(0.35, 0.86, 0.78, 0.62); ctx.closePath(); fillStroke(ctx, WOOD);
    ctx.beginPath(); ctx.moveTo(0.4, 0.62); ctx.lineTo(0.4, -0.3); stroke(ctx, 0.05);
    ctx.beginPath(); ctx.moveTo(0.43, -0.26); ctx.quadraticCurveTo(0.78, 0.1, 0.43, 0.5); ctx.closePath(); fillStroke(ctx, WALL, 0.05);
    ctx.beginPath(); ctx.moveTo(0.4, -0.3); ctx.lineTo(0.58, -0.25); ctx.lineTo(0.4, -0.2); ctx.closePath(); fillStroke(ctx, color, 0.03);
  },
  // Arts quarter: an open-air theatre, its tiers round a stage
  theater: (ctx, color) => {
    ground(ctx);
    for (let k = 0; k < 4; k++) {
      const r = 0.82 - k * 0.17;
      ctx.beginPath(); ctx.ellipse(0, 0.55, r, r * 0.62, 0, Math.PI, 0); ctx.lineTo(r - 0.12, 0.55); ctx.ellipse(0, 0.55, r - 0.12, (r - 0.12) * 0.62, 0, 0, Math.PI, true); ctx.closePath();
      fillStroke(ctx, k % 2 ? STONE : WALL, 0.05);
    }
    ctx.beginPath(); ctx.rect(-0.5, 0.55, 1, 0.16); fillStroke(ctx, WOOD, 0.05);
    ctx.beginPath(); ctx.rect(-0.3, 0.3, 0.6, 0.25); fillStroke(ctx, color, 0.05);
    // two masks
    for (const [x, smile] of [[-0.12, 1], [0.12, -1]] as const) {
      ctx.beginPath(); ctx.ellipse(x, 0.42, 0.08, 0.1, 0, 0, Math.PI * 2); fillStroke(ctx, WALL, 0.03);
      ctx.beginPath(); ctx.arc(x, 0.44 - smile * 0.02, 0.04, smile > 0 ? 0.2 : Math.PI + 0.2, smile > 0 ? Math.PI - 0.2 : -0.2); stroke(ctx, 0.025);
    }
  },
  // Pleasure grounds: an oval arena hung with banners
  entertainment: (ctx, color) => {
    ground(ctx);
    ctx.beginPath(); ctx.ellipse(0, 0.32, 0.82, 0.36, 0, 0, Math.PI * 2); fillStroke(ctx, STONE);
    ctx.beginPath(); ctx.rect(-0.82, 0.32, 1.64, 0.36); ctx.fillStyle = STONE; ctx.fill();
    ctx.beginPath(); ctx.moveTo(-0.82, 0.32); ctx.lineTo(-0.82, 0.68); ctx.ellipse(0, 0.68, 0.82, 0.2, 0, Math.PI, 0, true); ctx.lineTo(0.82, 0.32); stroke(ctx);
    ctx.beginPath(); for (let k = 0; k < 7; k++) { const x = -0.66 + k * 0.22; ctx.moveTo(x, 0.66); ctx.arc(x, 0.52, 0.07, Math.PI, 0); ctx.lineTo(x + 0.07, 0.68); } stroke(ctx, 0.04);
    ctx.beginPath(); ctx.ellipse(0, 0.3, 0.58, 0.2, 0, 0, Math.PI * 2); fillStroke(ctx, '#d6c498', 0.05);
    for (const x of [-0.6, 0, 0.6]) flag(ctx, x, x ? 0.0 : -0.06, 0.5, color);
  },
  // Water channel: a row of stone arches carrying a channel of water
  aqueduct: (ctx, color) => {
    ground(ctx);
    ctx.beginPath(); ctx.rect(-0.92, -0.05, 1.84, 0.73); ctx.fillStyle = STONE; ctx.fill();
    ctx.beginPath(); ctx.moveTo(-0.92, 0.68); ctx.lineTo(-0.92, -0.05); ctx.lineTo(0.92, -0.05); ctx.lineTo(0.92, 0.68); stroke(ctx);
    for (let k = 0; k < 4; k++) {
      const x = -0.69 + k * 0.46;
      ctx.beginPath(); ctx.moveTo(x - 0.16, 0.7); ctx.lineTo(x - 0.16, 0.3); ctx.arc(x, 0.3, 0.16, Math.PI, 0); ctx.lineTo(x + 0.16, 0.7); ctx.closePath(); fillStroke(ctx, 'rgba(214, 196, 152, 0.95)', 0.05);
    }
    ctx.beginPath(); ctx.rect(-0.98, -0.16, 1.96, 0.12); fillStroke(ctx, STONE_DARK, 0.05);
    ctx.beginPath(); ctx.rect(-0.95, -0.22, 1.9, 0.06); ctx.fillStyle = WATER; ctx.fill();
    ctx.beginPath(); ctx.rect(-0.12, -0.3, 0.24, 0.14); fillStroke(ctx, color, 0.04);
  },
  // Works quarter: a saw-tooth workshop with two smoking chimneys
  industrialZone: (ctx, color) => {
    ground(ctx);
    ctx.beginPath(); ctx.rect(0.32, -0.5, 0.16, 1.18); fillStroke(ctx, '#a0442c');
    ctx.beginPath(); ctx.rect(-0.62, -0.2, 0.13, 0.88); fillStroke(ctx, '#a0442c');
    ctx.beginPath(); ctx.moveTo(-0.85, 0.68); ctx.lineTo(-0.85, 0.15);
    for (let k = 0; k < 3; k++) { const x = -0.85 + k * 0.56; ctx.lineTo(x + 0.4, -0.12); ctx.lineTo(x + 0.4, 0.15); ctx.lineTo(x + 0.56, 0.15); }
    ctx.lineTo(0.83, 0.68); ctx.closePath(); fillStroke(ctx, WALL);
    ctx.beginPath(); for (let k = 0; k < 3; k++) { const x = -0.85 + k * 0.56; ctx.moveTo(x, 0.15); ctx.lineTo(x + 0.4, -0.12); ctx.lineTo(x + 0.4, 0.15); ctx.closePath(); } ctx.fillStyle = color; ctx.fill(); stroke(ctx, 0.05);
    ctx.beginPath(); ctx.rect(-0.2, 0.4, 0.3, 0.28); fillStroke(ctx, WOOD, 0.04);
    ctx.fillStyle = 'rgba(110, 100, 92, 0.45)';
    for (const [x, y] of [[0.4, -0.5], [-0.555, -0.2]]) for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(x + k * 0.1, y - 0.12 - k * 0.15, 0.08 + k * 0.03, 0, Math.PI * 2); ctx.fill(); }
  },
  // Seat of government: a domed palace with a portico and the realm's flag
  govPlaza: (ctx, color) => {
    ground(ctx);
    ctx.beginPath(); ctx.rect(-0.86, 0.12, 1.72, 0.56); fillStroke(ctx, WALL);
    ctx.beginPath(); for (let k = 0; k < 6; k++) { const x = -0.74 + k * 0.296; ctx.rect(x, 0.26, 0.1, 0.16); } stroke(ctx, 0.04);
    columns(ctx, -0.3, 0.3, 0.12, 0.68, 4);
    ctx.beginPath(); ctx.moveTo(-0.38, 0.08); ctx.lineTo(0, -0.12); ctx.lineTo(0.38, 0.08); ctx.closePath(); fillStroke(ctx, STONE);
    ctx.beginPath(); ctx.rect(-0.22, -0.3, 0.44, 0.18); fillStroke(ctx, WALL, 0.05);
    ctx.beginPath(); ctx.arc(0, -0.3, 0.26, Math.PI, 0); ctx.closePath(); fillStroke(ctx, color);
    flag(ctx, 0, -0.56, 0.4, color);
  },
  // Residential ward: a row of houses
  neighborhood: (ctx, color) => {
    ground(ctx);
    house(ctx, -0.55, 0.62, 0.42, 0.42, color);
    house(ctx, 0.0, 0.72, 0.46, 0.5, '#a0442c');
    house(ctx, 0.55, 0.62, 0.4, 0.38, color);
  },
};

/** A district as a small quarter: `r` is about half its width; `color` the realm's colour on its roofs and flags. */
export function drawDistrict(ctx: Ctx, kind: string, c: P, r: number, color: string, tile: number) {
  ctx.save(); ctx.translate(c.x, c.y); ctx.scale(r, r);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const rng = seeded(tile * 131 + 17);
  (DRAW[kind] ?? DRAW.neighborhood)(ctx, color, rng);
  ctx.restore();
}

/** A ruin not yet searched: a broken stone arch, one pier standing and one fallen, overgrown with ivy and grass. */
export function drawRuin(ctx: Ctx, c: P, r: number, tile: number) {
  const rng = seeded(tile * 211 + 3);
  const flip = rng.next() < 0.5;
  ctx.save(); ctx.translate(c.x, c.y); ctx.scale(flip ? -r : r, r);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // the ground and its shadow
  ctx.beginPath(); ctx.ellipse(0, 0.74, 0.95, 0.22, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(60, 42, 24, 0.18)'; ctx.fill();
  // the standing pier and the half of the arch it still carries
  const arch = new Path2D();
  arch.moveTo(-0.7, 0.72); arch.lineTo(-0.7, -0.1);
  arch.arc(0, -0.1, 0.7, Math.PI, Math.PI * 1.62);
  // the broken end: a jagged break
  const bx = Math.cos(Math.PI * 1.62) * 0.7, by = -0.1 + Math.sin(Math.PI * 1.62) * 0.7;
  arch.lineTo(bx + 0.02, by + 0.24); arch.lineTo(bx - 0.08, by + 0.2); arch.lineTo(bx - 0.1, by + 0.3);
  arch.arc(0, -0.1, 0.42, Math.PI * 1.52, Math.PI, true);
  arch.lineTo(-0.42, 0.72); arch.closePath();
  ctx.fillStyle = STONE; ctx.fill(arch);
  ctx.save(); ctx.clip(arch);
  ctx.strokeStyle = STONE_DARK; ctx.lineWidth = 0.04; ctx.beginPath();
  for (let y = 0.6; y > -0.1; y -= 0.16) { ctx.moveTo(-0.7, y); ctx.lineTo(-0.42, y); const x = -0.56 + ((Math.round(y * 10) % 2) ? 0.07 : -0.07); ctx.moveTo(x, y); ctx.lineTo(x, y - 0.16); }
  for (let k = 1; k < 4; k++) { const a = Math.PI + k * 0.17; ctx.moveTo(Math.cos(a) * 0.42, -0.1 + Math.sin(a) * 0.42); ctx.lineTo(Math.cos(a) * 0.7, -0.1 + Math.sin(a) * 0.7); }
  ctx.stroke(); ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 0.08; ctx.stroke(arch);
  // the other pier, broken off low
  const pier = new Path2D();
  pier.moveTo(0.42, 0.72); pier.lineTo(0.42, 0.18); pier.lineTo(0.52, 0.1); pier.lineTo(0.58, 0.22); pier.lineTo(0.7, 0.14); pier.lineTo(0.7, 0.72); pier.closePath();
  ctx.fillStyle = STONE; ctx.fill(pier); ctx.stroke(pier);
  ctx.beginPath(); ctx.moveTo(0.42, 0.44); ctx.lineTo(0.7, 0.44); ctx.strokeStyle = STONE_DARK; ctx.lineWidth = 0.04; ctx.stroke();
  // fallen blocks
  for (const [x, y, w, a] of [[0.05, 0.62, 0.22, 0.25], [0.86, 0.66, 0.16, -0.3]] as const) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.beginPath(); ctx.rect(-w / 2, -w * 0.35, w, w * 0.7); ctx.fillStyle = STONE; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.06; ctx.stroke();
    ctx.restore();
  }
  // ivy climbing the standing pier and trailing over the arch
  ctx.strokeStyle = LEAF_DARK; ctx.lineWidth = 0.04;
  ctx.beginPath(); ctx.moveTo(-0.62, 0.72);
  ctx.bezierCurveTo(-0.45, 0.4, -0.75, 0.15, -0.55, -0.15); ctx.bezierCurveTo(-0.45, -0.45, -0.2, -0.6, -0.05, -0.68);
  ctx.stroke();
  const leaf = (x: number, y: number, a: number, s: number) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(s * 0.6, -s * 0.5, s, 0); ctx.quadraticCurveTo(s * 0.6, s * 0.5, 0, 0);
    ctx.fillStyle = rng.next() < 0.5 ? LEAF : LEAF_DARK; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.02; ctx.stroke();
    ctx.restore();
  };
  for (let k = 0; k < 11; k++) {
    const t = k / 10;
    const x = t < 0.6 ? -0.62 + Math.sin(t * 9) * 0.1 : -0.55 + (t - 0.6) * 1.3, y = t < 0.6 ? 0.72 - t * 1.45 : -0.15 - (t - 0.6) * 1.3;
    leaf(x, y, rng.next() * Math.PI * 2, 0.13 + rng.next() * 0.06);
  }
  // tufts of grass at the foot
  ctx.strokeStyle = LEAF_DARK; ctx.lineWidth = 0.035; ctx.beginPath();
  for (const x0 of [-0.85, -0.3, 0.3, 0.75]) for (let k = 0; k < 4; k++) { const x = x0 + k * 0.05; ctx.moveTo(x, 0.76); ctx.quadraticCurveTo(x + 0.02, 0.66, x + (k - 1.5) * 0.06, 0.58 - rng.next() * 0.06); }
  ctx.stroke();
  ctx.restore();
}
