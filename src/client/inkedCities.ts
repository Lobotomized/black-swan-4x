// City style "Inked" (start menu): cities drawn as small inked towns that grow with their buildings,
// and territory borders painted as watercolour brush lines in each realm's colour. A look only.
import type { Grid, Point } from '../core/grid';
import type { PlayerView } from '../core/view';
import { INK, PAPER_LIGHT, roughLine, roughPolygon, seeded } from './ink';

export type CityStyle = 'classic' | 'inked' | 'random';
/** The city look a match uses: Random is settled by the match seed, so a match always keeps its look. */
export const cityLook = (style: CityStyle, seed: number): 'classic' | 'inked' => (style === 'random' ? (seeded(seed + 0xc17e).next() < 0.5 ? 'classic' : 'inked') : style);

export interface House { x: number; y: number; w: number; h: number; tower: boolean }
/** How a town looks at its size: 0 hamlet (no buildings), 1 village (1), 2 town with a palisade (2-3), 3 walled city (4 or more, the standard building slots). */
export interface TownPlan { tier: 0 | 1 | 2 | 3; radius: number; houses: House[]; spire: boolean }

/** The town's layout, in tiles (relative to the tile centre, before scaling): more buildings, more houses and a wider town. */
export function townPlan(buildings: number, capital: boolean, id: number): TownPlan {
  const b = Math.max(0, buildings);
  const tier = (b >= 4 ? 3 : b >= 2 ? 2 : b >= 1 ? 1 : 0) as TownPlan['tier'];
  const radius = 0.33 + 0.06 * tier + (capital ? 0.03 : 0);
  const count = Math.min(16, 3 + Math.round(b * 1.5) + (capital ? 1 : 0));
  const rng = seeded(id * 131 + 17);
  const houses: House[] = [];
  const turn = rng.next() * Math.PI * 2;
  // a loose spiral from the centre out (golden angle), so every new house lands on the town's edge
  for (let i = 0; i < count; i++) {
    const a = turn + i * 2.39996 + (rng.next() - 0.5) * 0.5;
    const d = radius * 0.72 * Math.sqrt((i + 0.6) / (count + 0.6)) + (rng.next() - 0.5) * 0.02;
    const tower = tier >= 2 && i % 5 === 3;
    houses.push({ x: Math.cos(a) * d, y: Math.sin(a) * d * 0.82, w: 0.09 + rng.next() * 0.03, h: 0.065 + rng.next() * 0.02, tower });
  }
  houses.sort((p, q) => p.y - q.y); // back rows first
  return { tier, radius, houses, spire: capital || tier >= 2 };
}

/** A city as a small inked town. Returns its drawn radius (world units), for the name scroll and health bar. */
export function drawInkedTown(ctx: CanvasRenderingContext2D, p: Point, sc: number, px: number, c: PlayerView['cities'][number], color: string): number {
  const plan = townPlan(c.buildings.length, c.capital, c.id);
  const R = plan.radius * sc;
  const rng = seeded(c.id * 977 + 3);
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // the town's ground: a pale plot of paper, its edge left loose
  const ground: Point[] = [];
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2, rr = R * (1.06 + (rng.next() - 0.5) * 0.1); ground.push({ x: p.x + Math.cos(a) * rr, y: p.y + Math.sin(a) * rr * 0.86 }); }
  roughPolygon(ctx, ground, rng, R * 0.06);
  ctx.fillStyle = PAPER_LIGHT; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1;
  if (plan.tier <= 1) { ctx.setLineDash([1.5 * px, 3 * px]); ctx.strokeStyle = INK; ctx.globalAlpha = 0.45; ctx.lineWidth = 0.9 * px; ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; }
  // a hamlet's fields: a small ploughed plot beside it, furrows drawn in ink
  if (plan.tier === 0) {
    const fa = (rng.next() - 0.5) * 0.6, side = rng.next() < 0.5 ? -1 : 1;
    const fx = p.x + side * R * 1.25, fy = p.y + R * 0.55, fw = R * 0.55, fh = R * 0.4;
    ctx.save(); ctx.translate(fx, fy); ctx.rotate(fa);
    ctx.strokeStyle = INK; ctx.lineWidth = 0.7 * px; ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#e8dbb0'; ctx.fillRect(-fw / 2, -fh / 2, fw, fh); ctx.strokeRect(-fw / 2, -fh / 2, fw, fh);
    ctx.beginPath();
    for (let k = 1; k < 5; k++) { const y = -fh / 2 + (fh * k) / 5; ctx.moveTo(-fw / 2 + fw * 0.06, y); ctx.lineTo(fw / 2 - fw * 0.06, y); }
    ctx.stroke(); ctx.restore();
  }
  const ring = (rr: number) => { ctx.beginPath(); ctx.ellipse(p.x, p.y, rr, rr * 0.86, 0, 0, Math.PI * 2); };
  // a town keeps a palisade of stakes; a city has stone walls with towers
  if (plan.tier === 2) {
    ring(R * 1.02); ctx.strokeStyle = INK; ctx.lineWidth = 1.1 * px; ctx.stroke();
    ctx.lineWidth = 0.9 * px;
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * Math.PI * 2, x = p.x + Math.cos(a) * R * 1.02, y = p.y + Math.sin(a) * R * 1.02 * 0.86;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - R * 0.12); ctx.stroke();
    }
  } else if (plan.tier === 3) {
    ring(R * 1.04); ctx.strokeStyle = INK; ctx.lineWidth = R * 0.12; ctx.stroke();
    ctx.strokeStyle = '#efe4c6'; ctx.lineWidth = R * 0.07; ctx.stroke();
    ctx.strokeStyle = INK; ctx.lineWidth = 0.8 * px;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.3, x = p.x + Math.cos(a) * R * 1.04, y = p.y + Math.sin(a) * R * 1.04 * 0.86, t = R * 0.11;
      ctx.fillStyle = '#efe4c6'; ctx.fillRect(x - t, y - t * 1.6, t * 2, t * 2.2); ctx.strokeRect(x - t, y - t * 1.6, t * 2, t * 2.2);
      ctx.beginPath(); ctx.moveTo(x - t, y - t * 1.6); ctx.lineTo(x - t, y - t * 2.1); ctx.lineTo(x - t * 0.3, y - t * 2.1); ctx.lineTo(x - t * 0.3, y - t * 1.6);
      ctx.moveTo(x + t * 0.3, y - t * 1.6); ctx.lineTo(x + t * 0.3, y - t * 2.1); ctx.lineTo(x + t, y - t * 2.1); ctx.lineTo(x + t, y - t * 1.6); ctx.stroke();
    }
  }
  // the houses: ink outlines, walls left as paper, roofs washed in the realm's colour with a hatched shaded side
  for (const hs of plan.houses) {
    const x = p.x + hs.x * sc, y = p.y + hs.y * sc, w = hs.w * sc, h = hs.h * sc;
    if (hs.tower) {
      const tw = w * 0.7, th = h * 2;
      ctx.fillStyle = '#efe4c6'; ctx.fillRect(x - tw / 2, y - th, tw, th);
      ctx.strokeStyle = INK; ctx.lineWidth = 0.8 * px; ctx.strokeRect(x - tw / 2, y - th, tw, th);
      ctx.beginPath(); ctx.moveTo(x - tw * 0.65, y - th); ctx.lineTo(x, y - th - h * 1.3); ctx.lineTo(x + tw * 0.65, y - th); ctx.closePath();
      ctx.fillStyle = color; ctx.fill(); ctx.stroke();
      continue;
    }
    ctx.fillStyle = '#efe4c6'; ctx.fillRect(x - w / 2, y - h, w, h);
    ctx.strokeStyle = INK; ctx.lineWidth = 0.8 * px; ctx.strokeRect(x - w / 2, y - h, w, h);
    // a door
    ctx.beginPath(); ctx.moveTo(x - w * 0.08, y); ctx.lineTo(x - w * 0.08, y - h * 0.45); ctx.lineTo(x + w * 0.12, y - h * 0.45); ctx.lineTo(x + w * 0.12, y); ctx.lineWidth = 0.6 * px; ctx.stroke();
    // the roof
    const rh = h * 0.95;
    ctx.beginPath(); ctx.moveTo(x - w * 0.62, y - h); ctx.lineTo(x, y - h - rh); ctx.lineTo(x + w * 0.62, y - h); ctx.closePath();
    ctx.fillStyle = color; ctx.globalAlpha = 0.9; ctx.fill(); ctx.globalAlpha = 1; ctx.lineWidth = 0.8 * px; ctx.stroke();
    ctx.beginPath();
    for (let k = 1; k <= 2; k++) { const f = k / 3; ctx.moveTo(x + w * 0.62 * f, y - h - rh * (1 - f)); ctx.lineTo(x + w * 0.62 * f - w * 0.1, y - h); }
    ctx.lineWidth = 0.6 * px; ctx.globalAlpha = 0.7; ctx.stroke(); ctx.globalAlpha = 1;
  }
  // a church spire (towns and capitals); the capital flies the realm's banner from it
  if (plan.spire) {
    const sx = p.x, sy = p.y + R * 0.1, sw = R * 0.16, sh = R * 0.5;
    ctx.fillStyle = '#efe4c6'; ctx.fillRect(sx - sw / 2, sy - sh, sw, sh);
    ctx.strokeStyle = INK; ctx.lineWidth = 0.9 * px; ctx.strokeRect(sx - sw / 2, sy - sh, sw, sh);
    ctx.beginPath(); ctx.moveTo(sx - sw * 0.7, sy - sh); ctx.lineTo(sx, sy - sh - R * 0.55); ctx.lineTo(sx + sw * 0.7, sy - sh); ctx.closePath();
    ctx.fillStyle = c.capital ? color : '#b9a983'; ctx.fill(); ctx.stroke();
    if (c.capital) {
      const top = sy - sh - R * 0.55;
      ctx.beginPath(); ctx.moveTo(sx, top); ctx.lineTo(sx, top - R * 0.5); ctx.lineWidth = 1.2 * px; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sx, top - R * 0.5); ctx.quadraticCurveTo(sx + R * 0.3, top - R * 0.55, sx + R * 0.55, top - R * 0.38); ctx.quadraticCurveTo(sx + R * 0.3, top - R * 0.3, sx, top - R * 0.22); ctx.closePath();
      ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 0.9 * px; ctx.stroke();
    }
  }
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
