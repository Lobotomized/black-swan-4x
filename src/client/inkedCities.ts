// City style "Inked" (start menu): cities drawn as small inked towns that grow with their buildings,
// and territory borders painted as watercolour brush lines in each realm's colour. A look only.
import type { Grid, Point } from '../core/grid';
import type { PlayerView } from '../core/view';
import { INK, PAPER_LIGHT, roughLine, roughPolygon, seeded } from './ink';

export type CityStyle = 'classic' | 'inked' | 'random';
/** The city look a match uses: Random is settled by the match seed, so a match always keeps its look. */
export const cityLook = (style: CityStyle, seed: number): 'classic' | 'inked' => (style === 'random' ? (seeded(seed + 0xc17e).next() < 0.5 ? 'classic' : 'inked') : style);

export interface House { x: number; y: number; w: number; h: number; tower: boolean; /** roof shade: -1 darker .. 1 lighter */ shade: number; chimney: boolean }
/** How a town looks at its size: 0 hamlet (no buildings), 1 village (1), 2 town with a palisade (2-3), 3 walled city (4 or more, the standard building slots). */
export interface TownPlan { tier: 0 | 1 | 2 | 3; radius: number; houses: House[]; spire: boolean; trees: { x: number; y: number; r: number }[]; gate: number }

/** The town's layout, in tiles (relative to the tile centre, before scaling): more buildings, more houses and a wider town. */
export function townPlan(buildings: number, capital: boolean, id: number): TownPlan {
  const b = Math.max(0, buildings);
  const tier = (b >= 4 ? 3 : b >= 2 ? 2 : b >= 1 ? 1 : 0) as TownPlan['tier'];
  const radius = 0.33 + 0.06 * tier + (capital ? 0.07 : 0);
  const count = Math.min(16, 3 + Math.round(b * 1.5) + (capital ? 1 : 0));
  const spire = capital || tier >= 2;
  const rng = seeded(id * 131 + 17);
  const houses: House[] = [];
  const turn = rng.next() * Math.PI * 2;
  // a loose spiral from the square out (golden angle), so every new house lands on the town's edge;
  // the middle is kept for the church or keep when there is one
  const inner = capital ? 0.6 : spire ? 0.45 : 0.12;
  for (let i = 0; i < count; i++) {
    const a = turn + i * 2.39996 + (rng.next() - 0.5) * 0.4;
    const d = radius * (inner + (0.8 - inner) * Math.sqrt((i + 0.5) / count)) + (rng.next() - 0.5) * 0.02;
    const tower = tier >= 3 && i % 7 === 5;
    const w = (0.1 + rng.next() * 0.035) * (tier >= 2 ? 0.92 : 1);
    houses.push({ x: Math.cos(a) * d, y: Math.sin(a) * d * 0.8, w, h: w * (0.6 + rng.next() * 0.15), tower, shade: rng.next() * 2 - 1, chimney: rng.next() < 0.4 });
  }
  houses.sort((p, q) => p.y - q.y); // back rows first
  // a few trees in the gardens around a small town
  const trees: TownPlan['trees'] = [];
  const nTrees = tier <= 1 ? 4 : tier === 2 ? 3 : 0;
  for (let i = 0; i < nTrees; i++) {
    const a = turn + 1.3 + i * 1.9 + rng.next() * 0.6, d = radius * (0.95 + rng.next() * 0.25);
    trees.push({ x: Math.cos(a) * d, y: Math.sin(a) * d * 0.8, r: 0.035 + rng.next() * 0.015 });
  }
  return { tier, radius, houses, spire, trees, gate: Math.PI / 2 + (rng.next() - 0.5) * 0.6 };
}

/** A colour mixed toward another (t 0..1); '#rrggbb' only, anything else is returned as it was. */
function mix(c: string, to: string, t: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(c) || !/^#[0-9a-f]{6}$/i.test(to)) return c;
  const n = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return '#' + [0, 1, 2].map(i => Math.round(n(c, i) + (n(to, i) - n(c, i)) * t).toString(16).padStart(2, '0')).join('');
}
/** '#rrggbb' at an alpha, as rgba(). */
const rgba = (c: string, a: number) => (/^#[0-9a-f]{6}$/i.test(c) ? `rgba(${parseInt(c.slice(1, 3), 16)}, ${parseInt(c.slice(3, 5), 16)}, ${parseInt(c.slice(5, 7), 16)}, ${a})` : c);
const WALL = '#f2e8cc', WALL_SHADE = '#d9c8a0', STONE = '#ddcca2';

/** Blended cities: the tile the city stands on, so the town is drawn into its terrain instead of on a cream plot. */
export interface Blend { terrain: string; /** the tile's inner radius, in the same units as the town */ tileR: number; /** Inked map style (hatched trees) or Classic */ inkedMap: boolean }
type Spot = { x: number; y: number; r: number; h: number };

/** A forest tree as the map draws it, so the town's trees match the woods around it. */
function forestTree(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, inked: boolean, px: number) {
  const lw = Math.max(0.7 * px, h * (inked ? 0.13 : 0.12));
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = INK;
  ctx.beginPath(); ctx.moveTo(x, y + h * 0.95); ctx.lineTo(x, y + h * 0.25); ctx.lineWidth = lw; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - h * 0.55, y + h * 0.3);
  ctx.quadraticCurveTo(x - h * 0.68, y - h * 0.7, x, y - h * 0.92);
  ctx.quadraticCurveTo(x + h * 0.68, y - h * 0.7, x + h * 0.55, y + h * 0.3); ctx.closePath();
  ctx.fillStyle = inked ? '#b9bb93' : '#a9b08a'; ctx.fill(); ctx.stroke();
  if (inked) {
    ctx.save(); ctx.clip(); ctx.beginPath();
    for (let k = 0; k < 4; k++) { const hx = x + h * (0.05 + k * 0.16); ctx.moveTo(hx, y + h * 0.35); ctx.lineTo(hx + h * 0.3, y - h * 0.55); }
    ctx.lineWidth = lw * 0.55; ctx.globalAlpha = 0.7; ctx.stroke(); ctx.restore();
  }
  ctx.restore();
}

/** Where the tile's trees stand around a town: a loose grid over the tile, skipping anything a house, wall or road needs. */
function woodsAround(p: Point, tileR: number, h: number, seed: number, clear: (x: number, y: number) => boolean, gap = 1.75): Point[] {
  const rng = seeded(seed), out: Point[] = [], d = h * gap;
  for (let j = -6; j <= 6; j++) for (let i = -7; i <= 7; i++) {
    const x = p.x + (i + (j & 1) * 0.5) * d + (rng.next() - 0.5) * d * 0.35, y = p.y + j * d * 0.78 + (rng.next() - 0.5) * d * 0.25;
    if (Math.hypot(x - p.x, (y - p.y) * 1.05) > tileR * 0.9 - h * 0.4) continue;
    if (rng.next() < 0.2 || !clear(x, y)) continue;
    out.push({ x, y });
  }
  return out;
}

/** A cottage seen from above and the front: back roof slope, gable end in shade, front wall with door and window, front roof slope. */
function cottage(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, roof: string, px: number, chimney: boolean) {
  const dx = w * 0.26, dy = -h * 0.42, rh = h * 0.75; // depth (up and to the right) and roof height
  const L = x - w / 2, Rr = x + w / 2, top = y - h;
  const r1 = { x: L + dx / 2, y: top + dy / 2 - rh }, r2 = { x: Rr + dx / 2, y: top + dy / 2 - rh };
  ctx.lineWidth = 0.7 * px; ctx.strokeStyle = INK;
  // a soft shadow on the ground
  ctx.beginPath(); ctx.ellipse(x + w * 0.22, y + h * 0.04, w * 0.72, h * 0.22, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(70, 48, 24, 0.16)'; ctx.fill();
  // back roof slope
  const back = [r1, r2, { x: Rr + dx, y: top + dy }, { x: L + dx, y: top + dy }];
  ctx.beginPath(); ctx.moveTo(back[0].x, back[0].y); for (const q of back.slice(1)) ctx.lineTo(q.x, q.y); ctx.closePath();
  ctx.fillStyle = mix(roof, '#2a1d12', 0.35); ctx.fill(); ctx.stroke();
  if (chimney) {
    const cx = L + w * 0.3 + dx * 0.7, cy = top + dy * 0.7 - rh * 0.5;
    ctx.fillStyle = WALL_SHADE; ctx.fillRect(cx - w * 0.05, cy - h * 0.38, w * 0.1, h * 0.38); ctx.strokeRect(cx - w * 0.05, cy - h * 0.38, w * 0.1, h * 0.38);
  }
  // gable end, in shade
  ctx.beginPath(); ctx.moveTo(Rr, y); ctx.lineTo(Rr, top); ctx.lineTo(r2.x, r2.y); ctx.lineTo(Rr + dx, top + dy); ctx.lineTo(Rr + dx, y + dy); ctx.closePath();
  ctx.fillStyle = WALL_SHADE; ctx.fill(); ctx.stroke();
  // front wall, door and window
  ctx.fillStyle = WALL; ctx.fillRect(L, top, w, h); ctx.strokeRect(L, top, w, h);
  ctx.fillStyle = INK;
  ctx.fillRect(x - w * 0.3, y - h * 0.55, w * 0.14, h * 0.55);
  ctx.globalAlpha = 0.75; ctx.fillRect(x + w * 0.12, top + h * 0.28, w * 0.16, h * 0.22); ctx.globalAlpha = 1;
  // front roof slope, with a hatched ridge shadow
  ctx.beginPath(); ctx.moveTo(L - w * 0.06, top); ctx.lineTo(Rr + w * 0.04, top); ctx.lineTo(r2.x, r2.y); ctx.lineTo(r1.x, r1.y); ctx.closePath();
  ctx.fillStyle = roof; ctx.fill(); ctx.stroke();
  ctx.beginPath();
  for (let k = 1; k <= 4; k++) { const f = k / 5, bx = L + (Rr - L) * f, rx = r1.x + (r2.x - r1.x) * f; ctx.moveTo(bx, top - rh * 0.08); ctx.lineTo(bx + (rx - bx) * 0.45, top + (r1.y - top) * 0.45); }
  ctx.globalAlpha = 0.35; ctx.lineWidth = 0.5 * px; ctx.stroke(); ctx.globalAlpha = 1;
}

/** A round tower: a shaded drum, a coloured cone roof. */
function roundTower(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, hgt: number, roof: string, px: number) {
  ctx.lineWidth = 0.8 * px; ctx.strokeStyle = INK;
  ctx.beginPath(); ctx.ellipse(x + r * 0.3, y + r * 0.1, r * 1.2, r * 0.4, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(70, 48, 24, 0.16)'; ctx.fill();
  const g = ctx.createLinearGradient(x - r, 0, x + r, 0); g.addColorStop(0, WALL); g.addColorStop(0.55, WALL); g.addColorStop(1, WALL_SHADE);
  ctx.beginPath(); ctx.moveTo(x - r, y - hgt); ctx.lineTo(x - r, y); ctx.ellipse(x, y, r, r * 0.35, 0, Math.PI, 0, true); ctx.lineTo(x + r, y - hgt); ctx.closePath();
  ctx.fillStyle = g; ctx.fill(); ctx.stroke();
  ctx.fillStyle = INK; ctx.fillRect(x - r * 0.12, y - hgt * 0.62, r * 0.24, hgt * 0.22);
  ctx.beginPath(); ctx.moveTo(x - r * 1.18, y - hgt); ctx.lineTo(x, y - hgt - r * 1.8); ctx.lineTo(x + r * 1.18, y - hgt); ctx.ellipse(x, y - hgt, r * 1.18, r * 0.38, 0, 0, Math.PI); ctx.closePath();
  ctx.fillStyle = roof; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y - hgt - r * 1.8); ctx.lineTo(x + r * 0.7, y - hgt + r * 0.2); ctx.globalAlpha = 0.4; ctx.lineWidth = 0.5 * px; ctx.stroke(); ctx.globalAlpha = 1;
}

function tree(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, px: number) {
  ctx.lineWidth = 0.7 * px; ctx.strokeStyle = INK;
  ctx.beginPath(); ctx.ellipse(x + r * 0.4, y + r * 0.1, r * 1.1, r * 0.35, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(70, 48, 24, 0.15)'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - r * 0.9); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y - r * 1.5, r, 0, Math.PI * 2); ctx.fillStyle = '#a9b08a'; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(x + r * 0.25, y - r * 1.35, r * 0.6, -0.3, Math.PI * 0.8); ctx.fillStyle = '#8f9870'; ctx.fill();
}

/** A city as a small inked town. Returns its drawn radius (world units), for the name scroll and health bar. */
export function drawInkedTown(ctx: CanvasRenderingContext2D, p: Point, sc: number, px: number, c: PlayerView['cities'][number], color: string, blend?: Blend): number {
  const plan = townPlan(c.buildings.length, c.capital, c.id);
  const woods = blend?.terrain === 'forest';
  const spread = woods ? 1.3 : 1;
  const big = blend ? 1.35 : 1; // blended houses are drawn larger, so the town stands out from the trees // in a wood the houses stand apart, with trees between them
  const R = plan.radius * sc * spread;
  const rng = seeded(c.id * 977 + 3);
  const ry = 0.8; // the town is seen a little from above: its circle is squashed
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // the road out through the gate, toward the edge of the tile
  const gx = Math.cos(plan.gate), gy = Math.sin(plan.gate);
  ctx.beginPath(); ctx.moveTo(p.x + gx * R * 0.3, p.y + gy * R * 0.3 * ry);
  ctx.quadraticCurveTo(p.x + gx * R * 1.35, p.y + gy * R * 1.35 * ry, p.x + gx * R * 1.75 + R * 0.18, p.y + gy * R * 1.65 * ry);
  ctx.strokeStyle = '#c9b48a'; ctx.lineWidth = R * 0.13; ctx.stroke();
  ctx.setLineDash([1 * px, 2.5 * px]); ctx.strokeStyle = INK; ctx.globalAlpha = 0.45; ctx.lineWidth = 0.7 * px; ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  // a hamlet's and a village's fields: ploughed plots beside it, furrows drawn in ink
  if (plan.tier <= 1 && !woods) {
    const plots = plan.tier === 0 ? 1 : 2;
    for (let f = 0; f < plots; f++) {
      const fa = (rng.next() - 0.5) * 0.5, side = f === 0 ? (rng.next() < 0.5 ? -1 : 1) : -1;
      const fx = p.x + side * R * (1.2 + f * 0.1), fy = p.y + R * (f ? -0.35 : 0.5), fw = R * 0.6, fh = R * 0.42;
      ctx.save(); ctx.translate(fx, fy); ctx.rotate(fa);
      ctx.strokeStyle = INK; ctx.lineWidth = 0.7 * px; ctx.globalAlpha = 0.6;
      // strips of crop in two greens and gold
      const crops = f ? ['#cfd39a', '#bfc88c'] : ['#e2cf8e', '#d4c27f'];
      ctx.globalAlpha = 0.9;
      for (let k = 0; k < 5; k++) { ctx.fillStyle = crops[k % 2]; ctx.fillRect(-fw / 2, -fh / 2 + (fh * k) / 5, fw, fh / 5); }
      ctx.globalAlpha = 0.6; ctx.strokeRect(-fw / 2, -fh / 2, fw, fh);
      ctx.beginPath();
      for (let k = 1; k < 5; k++) { const yy = -fh / 2 + (fh * k) / 5; ctx.moveTo(-fw / 2 + fw * 0.06, yy); ctx.lineTo(fw / 2 - fw * 0.06, yy); }
      ctx.lineWidth = 0.5 * px; ctx.stroke(); ctx.restore();
    }
  }
  if (blend) {
    // Blended: no plot of its own, only a little trodden earth round the square; the tile shows through
    // a clearing of trodden earth (the tile still shows through), ringed by a loose brush line in the realm's colour, so the town reads at a glance
    const cl: Point[] = [];
    for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, rr = R * (1.12 + (rng.next() - 0.5) * 0.12); cl.push({ x: p.x + Math.cos(a) * rr, y: p.y + Math.sin(a) * rr * ry }); }
    roughPolygon(ctx, cl, rng, R * 0.06);
    const tg = ctx.createRadialGradient(p.x, p.y, R * 0.1, p.x, p.y, R * 1.15);
    tg.addColorStop(0, 'rgba(214, 186, 132, 0.55)'); tg.addColorStop(0.75, 'rgba(206, 176, 120, 0.45)'); tg.addColorStop(1, 'rgba(196, 164, 108, 0.25)');
    ctx.fillStyle = tg; ctx.fill();
    ctx.strokeStyle = color; ctx.globalAlpha = 0.75; ctx.lineWidth = R * 0.045; ctx.stroke(); ctx.globalAlpha = 1;
  } else {
    // the town's ground: a pale plot with a soft sepia rim
    const ground: Point[] = [];
    for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2, rr = R * (1.08 + (rng.next() - 0.5) * 0.1); ground.push({ x: p.x + Math.cos(a) * rr, y: p.y + Math.sin(a) * rr * ry }); }
    roughPolygon(ctx, ground, rng, R * 0.05);
    const gg = ctx.createRadialGradient(p.x, p.y, R * 0.2, p.x, p.y, R * 1.15);
    gg.addColorStop(0, 'rgba(246, 238, 214, 0.95)'); gg.addColorStop(0.75, 'rgba(240, 228, 196, 0.9)'); gg.addColorStop(1, 'rgba(214, 192, 148, 0.75)');
    ctx.fillStyle = gg; ctx.fill();
    if (plan.tier <= 1) { ctx.setLineDash([1.5 * px, 3 * px]); ctx.strokeStyle = INK; ctx.globalAlpha = 0.4; ctx.lineWidth = 0.8 * px; ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; }
  }
  // streets: a few lanes from the square out (pencil)
  ctx.strokeStyle = '#b9a47c'; ctx.lineWidth = R * 0.05 / spread; ctx.globalAlpha = 0.7;
  for (let k = 0; k < 2 + plan.tier; k++) {
    const a = plan.gate + (k * Math.PI * 2) / (2 + plan.tier);
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.quadraticCurveTo(p.x + Math.cos(a + 0.4) * R * 0.5, p.y + Math.sin(a + 0.4) * R * 0.5 * ry, p.x + Math.cos(a) * R, p.y + Math.sin(a) * R * ry); ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // walls: drawn in two halves (back before the houses, front after), with the towers sorted the same way
  const Rs = R / spread; // sizes stay as they were; only the town's spread grows
  const wallR = R * 1.04;
  const towers: number[] = plan.tier === 3 ? [1, 2, 3, 4, 5].map(k => plan.gate + (k / 6) * Math.PI * 2) : []; // the sixth place is the gate
  const wallArc = (from: number, to: number) => {
    if (plan.tier === 3) {
      // the wall's face (in shade), then its walk on top, then battlements along the outer edge
      const band = (dy: number, w: number, fill: string) => {
        ctx.beginPath(); ctx.ellipse(p.x, p.y + dy, wallR, wallR * ry, 0, from, to);
        ctx.strokeStyle = INK; ctx.lineWidth = w; ctx.stroke();
        ctx.strokeStyle = fill; ctx.lineWidth = w - 1.6 * px; ctx.stroke();
      };
      band(Rs * 0.07, Rs * 0.12, '#c4ad80');
      band(0, Rs * 0.1, '#ece1c2');
      ctx.strokeStyle = INK; ctx.lineWidth = 0.6 * px;
      for (let a = from + 0.04; a < to; a += 0.15) {
        const x = p.x + Math.cos(a) * (wallR + Rs * 0.04), y = p.y + Math.sin(a) * (wallR + Rs * 0.04) * ry;
        ctx.fillStyle = '#ece1c2'; ctx.fillRect(x - Rs * 0.03, y - Rs * 0.05, Rs * 0.06, Rs * 0.05); ctx.strokeRect(x - Rs * 0.03, y - Rs * 0.05, Rs * 0.06, Rs * 0.05);
      }
      // a few courses of stone on the face, hinted
      ctx.globalAlpha = 0.4; ctx.lineWidth = 0.5 * px;
      for (let a = from + 0.08; a < to; a += 0.2) { const x = p.x + Math.cos(a) * wallR, y = p.y + Rs * 0.07 + Math.sin(a) * wallR * ry; ctx.beginPath(); ctx.moveTo(x, y - Rs * 0.04); ctx.lineTo(x, y + Rs * 0.04); ctx.stroke(); }
      ctx.globalAlpha = 1;
    } else if (plan.tier === 2) {
      ctx.beginPath(); ctx.ellipse(p.x, p.y, wallR, wallR * ry, 0, from, to); ctx.strokeStyle = '#8a6a42'; ctx.lineWidth = Rs * 0.05; ctx.stroke();
      ctx.strokeStyle = INK; ctx.lineWidth = 0.8 * px;
      for (let a = from; a < to; a += 0.13) {
        const x = p.x + Math.cos(a) * wallR, y = p.y + Math.sin(a) * wallR * ry, hgt = Rs * (0.13 + 0.03 * Math.sin(a * 7));
        ctx.beginPath(); ctx.moveTo(x - Rs * 0.02, y); ctx.lineTo(x - Rs * 0.02, y - hgt); ctx.lineTo(x, y - hgt - Rs * 0.04); ctx.lineTo(x + Rs * 0.02, y - hgt); ctx.lineTo(x + Rs * 0.02, y); ctx.closePath();
        ctx.fillStyle = '#c9a874'; ctx.fill(); ctx.stroke();
      }
    }
  };
  const isFront = (a: number) => Math.sin(a) > 0;
  const gateHalf = 0.28; // the gap in the wall where the road runs
  const norm = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const g0 = norm(plan.gate);
  if (plan.tier >= 2) {
    wallArc(Math.PI, Math.PI * 2);
    for (const a of towers) if (!isFront(a)) roundTower(ctx, p.x + Math.cos(a) * wallR, p.y + Math.sin(a) * wallR * ry, Rs * 0.1, Rs * 0.22, color, px);
  }
  // Blended in a wood: the tile's trees stand round and between the houses (outside the wall, behind it first)
  const th = sc * (blend?.inkedMap ? 0.19 : 0.21);
  const homes: Spot[] = plan.houses.map(hs => ({ x: p.x + hs.x * sc * spread, y: p.y + hs.y * sc * spread, r: hs.w * sc * big, h: hs.h * sc * big }));
  const gx2 = Math.cos(plan.gate), gy2 = Math.sin(plan.gate);
  const ringD = (x: number, y: number) => Math.hypot(x - p.x, (y - p.y) / ry);
  const woodTrees = woods ? woodsAround(p, blend!.tileR, th, c.id * 41 + 5, (x, y) => {
    if (ringD(x, y) < Rs * (c.capital ? 0.75 : plan.spire ? 0.55 : 0.25)) return false; // the square and its church or keep
    if (homes.some(h => Math.abs(x - h.x) < h.r * 0.8 + th * 0.62 && y - th * 0.95 < h.y + h.h * 0.3 && y + th * 0.95 > h.y - h.h * 2.3)) return false;
    if (plan.tier >= 2 && Math.abs(ringD(x, y) - R * 1.04) < th * 0.75) return false; // the wall
    for (let k = 0.3; k <= 1.8; k += 0.15) if (Math.hypot(x - (p.x + gx2 * R * k), y - (p.y + gy2 * R * k * ry)) < th * 0.8) return false; // the road
    return true;
  }, 1.3) : [];
  const walled = plan.tier >= 2;
  const outside = (q: Point) => walled && ringD(q.x, q.y) > R * 1.04;
  for (const q of woodTrees) if (outside(q) && q.y < p.y) forestTree(ctx, q.x, q.y, th, blend!.inkedMap, px);
  if (!woods) for (const t of plan.trees) if (t.y < 0) tree(ctx, p.x + t.x * sc, p.y + t.y * sc, t.r * sc, px);

  // the houses, and the church (or the capital's keep) on the square
  const roofs = (shade: number) => (shade < 0 ? mix(color, '#2a1d12', -shade * 0.3) : mix(color, '#f3e9cf', shade * 0.3));
  const landmark = () => {
    if (!plan.spire) return;
    if (c.capital) {
      // the keep: a square hall between two round towers, flying the realm's banner
      const kw = Rs * 0.5, kh = Rs * 0.36, ky = p.y + Rs * 0.14;
      cottage(ctx, p.x, ky, kw, kh, mix(color, '#2a1d12', 0.15), px, false);
      roundTower(ctx, p.x - kw * 0.62, ky + Rs * 0.04, Rs * 0.13, Rs * 0.5, color, px);
      roundTower(ctx, p.x + kw * 0.62, ky + Rs * 0.04, Rs * 0.13, Rs * 0.5, color, px);
      const top = ky - Rs * 0.5 - Rs * 0.13 * 1.8 + Rs * 0.02;
      const fx = p.x + kw * 0.62;
      ctx.beginPath(); ctx.moveTo(fx, top + Rs * 0.04); ctx.lineTo(fx, top - Rs * 0.45); ctx.strokeStyle = INK; ctx.lineWidth = 1.1 * px; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(fx, top - Rs * 0.45);
      ctx.bezierCurveTo(fx + Rs * 0.14, top - Rs * 0.52, fx + Rs * 0.22, top - Rs * 0.36, fx + Rs * 0.38, top - Rs * 0.42);
      ctx.lineTo(fx + Rs * 0.32, top - Rs * 0.33); ctx.lineTo(fx + Rs * 0.38, top - Rs * 0.25);
      ctx.bezierCurveTo(fx + Rs * 0.22, top - Rs * 0.18, fx + Rs * 0.14, top - Rs * 0.34, fx, top - Rs * 0.25); ctx.closePath();
      ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 0.8 * px; ctx.stroke();
    } else {
      // the church: a long nave and a bell tower with a spire
      const ky = p.y + Rs * 0.1;
      cottage(ctx, p.x + Rs * 0.08, ky, Rs * 0.4, Rs * 0.2, '#9c8a66', px, false);
      const tx = p.x - Rs * 0.17, tw = Rs * 0.15, th = Rs * 0.42;
      ctx.fillStyle = WALL; ctx.strokeStyle = INK; ctx.lineWidth = 0.8 * px;
      ctx.fillRect(tx - tw / 2, ky - th, tw, th); ctx.strokeRect(tx - tw / 2, ky - th, tw, th);
      ctx.fillStyle = WALL_SHADE; ctx.fillRect(tx + tw / 2, ky - th - tw * 0.2, tw * 0.25, th); ctx.strokeRect(tx + tw / 2, ky - th - tw * 0.2, tw * 0.25, th);
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(tx, ky - th * 0.72, tw * 0.18, Math.PI, 0); ctx.lineTo(tx + tw * 0.18, ky - th * 0.58); ctx.lineTo(tx - tw * 0.18, ky - th * 0.58); ctx.fill();
      ctx.beginPath(); ctx.moveTo(tx - tw * 0.62, ky - th); ctx.lineTo(tx, ky - th - Rs * 0.48); ctx.lineTo(tx + tw * 0.75, ky - th - tw * 0.1); ctx.closePath();
      ctx.fillStyle = '#7d6a48'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(tx, ky - th - Rs * 0.48); ctx.lineTo(tx, ky - th - Rs * 0.6); ctx.moveTo(tx - Rs * 0.035, ky - th - Rs * 0.555); ctx.lineTo(tx + Rs * 0.035, ky - th - Rs * 0.555); ctx.stroke();
    }
  };
  // houses, the landmark and any trees inside the town, back rows first
  const items: { y: number; draw: () => void }[] = [{ y: p.y + 0.02 * sc, draw: landmark }];
  for (const hs of plan.houses) {
    const x = p.x + hs.x * sc * spread, y = p.y + hs.y * sc * spread, w = hs.w * sc * big, h = hs.h * sc * big;
    items.push({ y, draw: () => (hs.tower ? roundTower(ctx, x, y, w * 0.34, h * 1.5, roofs(hs.shade), px) : cottage(ctx, x, y, w, h, roofs(hs.shade), px, hs.chimney)) });
  }
  for (const q of woodTrees) if (!outside(q)) items.push({ y: q.y + th * 0.95, draw: () => forestTree(ctx, q.x, q.y, th, blend!.inkedMap, px) });
  items.sort((u, v) => u.y - v.y);
  for (const it of items) it.draw();
  if (!woods) for (const t of plan.trees) if (t.y >= 0) tree(ctx, p.x + t.x * sc, p.y + t.y * sc, t.r * sc, px);

  if (plan.tier >= 2) {
    // the front of the wall, left open at the gate
    if (Math.sin(g0) > 0) { wallArc(0, g0 - gateHalf); wallArc(g0 + gateHalf, Math.PI); } else wallArc(0, Math.PI);
    for (const a of towers) if (isFront(a)) roundTower(ctx, p.x + Math.cos(a) * wallR, p.y + Math.sin(a) * wallR * ry, Rs * 0.1, Rs * 0.22, color, px);
    if (plan.tier === 3 && Math.sin(g0) > 0) {
      // the gatehouse: two squat towers either side of the road
      for (const s of [-1, 1]) { const a = g0 + s * gateHalf; roundTower(ctx, p.x + Math.cos(a) * wallR, p.y + Math.sin(a) * wallR * ry, Rs * 0.09, Rs * 0.18, color, px); }
    }
  }
  for (const q of woodTrees) if (outside(q) && q.y >= p.y) forestTree(ctx, q.x, q.y, th, blend!.inkedMap, px);
  ctx.restore();
  return R;
}

/**
 * Territory as painted borders: a watercolour wash that bleeds inward from each realm's edge, a brush line
 * along it in the realm's colour, and a pencil seam between two cities of one realm. Every tile shape.
 */
export function paintBorders(ctx: CanvasRenderingContext2D, g: Grid, v: PlayerView, S: number, edgeNeighbor: (i: number, k: number) => number | undefined) {
  const cityOwner = new Map(v.cities.map(c => [c.id, c.owner]));
  const sc = (q: Point) => ({ x: q.x * S, y: q.y * S });
  const realmOf = (t: number | undefined) => (t === undefined ? undefined : cityOwner.get(v.owner[t]));
  const owners = [...new Set(v.cities.map(c => c.owner))];
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H;
  const t = tmp.getContext('2d')!;
  // octagons: a small gap wholly inside one realm is its land too, so the cut corners facing it are no border
  const near = (p: Point, q: Point) => Math.abs(p.x - q.x) < 1e-3 && Math.abs(p.y - q.y) < 1e-3;
  const innerGaps = g.gaps().filter(gap => { const o = realmOf(gap.tiles[0]); return o !== undefined && gap.tiles.every(x => realmOf(x) === o); });
  const facesInnerGap = (a: Point, b: Point) => innerGaps.some(gap => gap.poly.some(q => near(q, a)) && gap.poly.some(q => near(q, b)));
  // outer edges of each realm's land (inset toward the tile centre so neighbours' lines sit side by side)
  const edges = new Map<number, { i: number; k: number; a: Point; b: Point; poly: Point[] }[]>();
  for (let i = 0; i < g.size; i++) {
    const owner = realmOf(i);
    if (owner === undefined) continue;
    const poly = g.polygon(i).map(sc);
    const raw = g.polygon(i);
    for (let k = 0; k < poly.length; k++) {
      if (realmOf(edgeNeighbor(i, k)) === owner) continue;
      if (innerGaps.length && facesInnerGap(raw[k], raw[(k + 1) % raw.length])) continue;
      if (!edges.has(owner)) edges.set(owner, []);
      edges.get(owner)!.push({ i, k, a: poly[k], b: poly[(k + 1) % poly.length], poly });
    }
  }
  for (const owner of owners) {
    const col = v.players[owner].color;
    // a faint flat wash over all the realm's land
    t.clearRect(0, 0, W, H); t.fillStyle = col;
    for (let i = 0; i < g.size; i++) if (realmOf(i) === owner) { t.beginPath(); polyPath(t, g.polygon(i).map(sc)); t.fill(); }
    for (const gap of g.gaps()) if (gap.tiles.every(x => realmOf(x) === owner)) { t.beginPath(); polyPath(t, gap.poly.map(sc)); t.fill(); }
    ctx.globalAlpha = 0.07; ctx.drawImage(tmp, 0, 0); ctx.globalAlpha = 1;
    // the wash pooling along the border, in two depths so it fades inward
    for (const [width, alpha] of [[0.5, 0.13], [0.22, 0.2]] as const) {
      t.clearRect(0, 0, W, H); t.strokeStyle = col; t.lineWidth = S * width; t.lineCap = 'round';
      for (const e of edges.get(owner) ?? []) {
        t.save(); t.beginPath(); polyPath(t, e.poly); t.clip();
        t.beginPath(); t.moveTo(e.a.x, e.a.y); t.lineTo(e.b.x, e.b.y); t.stroke();
        t.restore();
      }
      ctx.globalAlpha = alpha; ctx.drawImage(tmp, 0, 0); ctx.globalAlpha = 1;
    }
  }
  // the brush line: a loaded stroke, then a dry second pass, then a thin ink edge for definition
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [owner, list] of edges) {
    const col = v.players[owner].color;
    for (const e of list) {
      const ctr = sc(g.center(e.i)), ins = 0.08;
      const a = { x: e.a.x + (ctr.x - e.a.x) * ins, y: e.a.y + (ctr.y - e.a.y) * ins };
      const b = { x: e.b.x + (ctr.x - e.b.x) * ins, y: e.b.y + (ctr.y - e.b.y) * ins };
      const rng = seeded(e.i * 53 + e.k * 7 + 11);
      ctx.beginPath(); roughLine(ctx, a, b, rng, S * 0.05);
      ctx.strokeStyle = col; ctx.globalAlpha = 0.78; ctx.lineWidth = S * 0.075; ctx.stroke();
      ctx.beginPath(); roughLine(ctx, { x: a.x + (rng.next() - 0.5) * S * 0.02, y: a.y + (rng.next() - 0.5) * S * 0.02 }, b, rng, S * 0.07);
      ctx.globalAlpha = 0.45; ctx.lineWidth = S * 0.035; ctx.stroke();
      const o = { x: (a.x - ctr.x) * 0.04, y: (a.y - ctr.y) * 0.04 };
      ctx.beginPath(); roughLine(ctx, { x: a.x + o.x, y: a.y + o.y }, { x: b.x + o.x, y: b.y + o.y }, rng, S * 0.03);
      ctx.strokeStyle = '#2a1d12'; ctx.globalAlpha = 0.35; ctx.lineWidth = S * 0.012; ctx.stroke();
    }
  }
  // seams between two cities of one realm: a dotted pencil line, drawn once
  ctx.setLineDash([S * 0.03, S * 0.08]);
  for (let i = 0; i < g.size; i++) {
    const cid = v.owner[i], owner = realmOf(i);
    if (owner === undefined) continue;
    const poly = g.polygon(i).map(sc);
    for (let k = 0; k < poly.length; k++) {
      const nb = edgeNeighbor(i, k);
      if (nb === undefined || realmOf(nb) !== owner || v.owner[nb] === cid || v.owner[nb] < cid) continue;
      ctx.beginPath(); roughLine(ctx, poly[k], poly[(k + 1) % poly.length], seeded(i * 7 + k), S * 0.03);
      ctx.strokeStyle = v.players[owner].color; ctx.globalAlpha = 0.7; ctx.lineWidth = S * 0.03; ctx.stroke();
    }
  }
  ctx.restore();
}

function polyPath(ctx: CanvasRenderingContext2D, pts: Point[]) {
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

/** Classic city: a round walled city seen from above, a few cottages inside and, for a capital, the realm's banner. Returns its radius. */
export function drawClassicCity(ctx: CanvasRenderingContext2D, p: Point, sc: number, px: number, c: PlayerView['cities'][number], color: string, blend?: Blend): number {
  const woods = blend?.terrain === 'forest';
  const r = 0.42 * sc;
  const rng = seeded(c.id * 13);
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // Blended in a wood: the tile's trees crowd up to the walls (those behind the city now, those in front at the end)
  const th = sc * (blend?.inkedMap ? 0.19 : 0.21);
  const woodTrees = woods ? woodsAround(p, blend!.tileR, th, c.id * 41 + 5, (x, y) => Math.hypot(x - p.x, y + th * 0.3 - p.y) > r * 1.2 + th * 0.7) : [];
  for (const q of woodTrees) if (q.y < p.y) forestTree(ctx, q.x, q.y, th, blend!.inkedMap, px);
  if (blend) {
    // Blended: no cream disc; inside the walls the tile's own ground, a little trodden
    ctx.beginPath(); ctx.ellipse(p.x + r * 0.12, p.y + r * 0.16, r * 1.08, r * 1.02, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(60, 40, 20, 0.16)'; ctx.fill();
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fillStyle = 'rgba(206, 176, 120, 0.5)'; ctx.fill();
  } else {
    // shadow on the ground
    ctx.beginPath(); ctx.ellipse(p.x + r * 0.12, p.y + r * 0.16, r * 1.08, r * 1.02, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(60, 40, 20, 0.18)'; ctx.fill();
    // the ground inside the walls
    const gg = ctx.createRadialGradient(p.x - r * 0.2, p.y - r * 0.25, r * 0.1, p.x, p.y, r);
    gg.addColorStop(0, '#f7efd8'); gg.addColorStop(1, '#e4d3a8');
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fillStyle = gg; ctx.fill();
  }
  // the wall: a stone band with ink edges, and a thin ring of the realm's colour inside it
  ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.93, 0, Math.PI * 2);
  ctx.strokeStyle = INK; ctx.lineWidth = r * 0.17; ctx.stroke();
  ctx.strokeStyle = '#e6d6ae'; ctx.lineWidth = r * 0.17 - 2.2 * px; ctx.stroke();
  ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.93, Math.PI * 0.75, Math.PI * 1.75); ctx.strokeStyle = 'rgba(255, 250, 235, 0.6)'; ctx.lineWidth = r * 0.05; ctx.stroke();
  ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.8, 0, Math.PI * 2); ctx.strokeStyle = color; ctx.globalAlpha = 0.7; ctx.lineWidth = 1.4 * px; ctx.stroke(); ctx.globalAlpha = 1;
  // battlements between the towers
  ctx.lineWidth = 0.7 * px; ctx.strokeStyle = INK;
  for (let i = 0; i < 24; i++) {
    if (i % 4 === 0) continue;
    const a = (i / 24) * Math.PI * 2;
    ctx.save(); ctx.translate(p.x + Math.cos(a) * r * 1.02, p.y + Math.sin(a) * r * 1.02); ctx.rotate(a);
    ctx.fillStyle = '#e6d6ae'; ctx.fillRect(-r * 0.05, -r * 0.07, r * 0.1, r * 0.14); ctx.strokeRect(-r * 0.05, -r * 0.07, r * 0.1, r * 0.14);
    ctx.restore();
  }
  // six round towers on the wall, capped in the realm's colour
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, x = p.x + Math.cos(a) * r * 0.95, y = p.y + Math.sin(a) * r * 0.95, tr = r * 0.17;
    ctx.beginPath(); ctx.arc(x + tr * 0.25, y + tr * 0.3, tr, 0, Math.PI * 2); ctx.fillStyle = 'rgba(60, 40, 20, 0.2)'; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, tr, 0, Math.PI * 2); ctx.fillStyle = '#e6d6ae'; ctx.fill(); ctx.lineWidth = 0.9 * px; ctx.stroke();
    const cg = ctx.createRadialGradient(x - tr * 0.3, y - tr * 0.35, tr * 0.05, x, y, tr * 0.75);
    cg.addColorStop(0, mix(color, '#ffffff', 0.45)); cg.addColorStop(1, color);
    ctx.beginPath(); ctx.arc(x, y, tr * 0.7, 0, Math.PI * 2); ctx.fillStyle = cg; ctx.fill(); ctx.lineWidth = 0.7 * px; ctx.stroke();
  }
  // the cottages inside, back rows first
  const n = 3 + Math.min(3, c.buildings.length);
  const spots: Point[] = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + rng.next() * 0.8, d = r * (0.2 + rng.next() * 0.28); spots.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d * 0.85 + r * 0.14 }); }
  spots.sort((a, b) => a.y - b.y);
  const inner: { y: number; draw: () => void }[] = spots.map((q, i) => ({ y: q.y, draw: () => { const w = r * (0.24 + (i % 3) * 0.03); cottage(ctx, q.x, q.y, w, w * 0.62, i % 2 ? mix(color, '#2a1d12', 0.15) : color, px, i % 3 === 1); } }));
  if (woods) {
    // a couple of trees left standing between the cottages
    const th2 = th * 0.8;
    for (let k = 0; k < 14 && inner.length < spots.length + 1; k++) {
      const a = rng.next() * Math.PI * 2, d = r * (0.25 + rng.next() * 0.4), x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d * 0.85;
      if (spots.some(q => Math.hypot(x - q.x, (y - q.y) * 1.4) < r * 0.3) || Math.hypot(x - p.x, y - p.y) > r * 0.65) continue;
      inner.push({ y: y + th2 * 0.95, draw: () => forestTree(ctx, x, y, th2, blend!.inkedMap, px) });
    }
  }
  inner.sort((a, b) => a.y - b.y).forEach(it => it.draw());
  if (c.capital) {
    // the realm's banner over the city
    const fx = p.x, top = p.y - r * 1.3;
    ctx.beginPath(); ctx.moveTo(fx, p.y - r * 0.15); ctx.lineTo(fx, top); ctx.strokeStyle = INK; ctx.lineWidth = 1.4 * px; ctx.stroke();
    ctx.beginPath(); ctx.arc(fx, top, 1.6 * px, 0, Math.PI * 2); ctx.fillStyle = '#b08a2e'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(fx, top + r * 0.04);
    ctx.bezierCurveTo(fx + r * 0.18, top - r * 0.06, fx + r * 0.32, top + r * 0.1, fx + r * 0.55, top + r * 0.03);
    ctx.lineTo(fx + r * 0.46, top + r * 0.15); ctx.lineTo(fx + r * 0.55, top + r * 0.28);
    ctx.bezierCurveTo(fx + r * 0.32, top + r * 0.35, fx + r * 0.18, top + r * 0.19, fx, top + r * 0.28); ctx.closePath();
    ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 1 * px; ctx.stroke();
  }
  for (const q of woodTrees) if (q.y >= p.y) forestTree(ctx, q.x, q.y, th, blend!.inkedMap, px);
  ctx.restore();
  return r;
}
