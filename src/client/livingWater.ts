// Living water (start menu, Map section): light glints and shimmers across the sea in sight, and white surf swells and
// breaks along every shore. A look only: it reads the view and draws over the water, and changes nothing in play.
// Only water the player sees right now gets it (fog of war). With Animations off, or reduce motion set on the device,
// the glints and the surf are drawn once, at rest. On a phone fewer glints are drawn, to keep the map clean and quick.
import type { Grid, Point } from '../core/grid';
import type { PlayerView } from '../core/view';
import { seeded } from './ink';

/** At most this many glinting tiles and surf edges, so a huge ocean stays cheap to draw. */
export const MAX_GLINT_TILES = 500, MAX_SURF = 400;

export interface Glint { tile: number; at: Point; marks: { dx: number; dy: number; len: number; phase: number; speed: number }[] }
export interface Surf { a: Point; b: Point; toward: Point; phase: number }
export interface WaterSites { glints: Glint[]; surf: Surf[] }

/** Where the water lives, from what the player sees now: a few glints on each water tile in sight, and a line of surf
 *  along each edge where water in sight meets land. `phone`: fewer glints a tile. */
export function waterSites(g: Grid, v: PlayerView, edgeNeighbor: (i: number, k: number) => number | undefined, phone = false): WaterSites {
  const glints: Glint[] = [], surf: Surf[] = [];
  const s = g.tileScale();
  for (let i = 0; i < g.size; i++) {
    if (!v.visible[i] || v.terrain[i] !== 'water') continue;
    const rng = seeded(i * 6151 + v.seed * 3 + 0x5eaf);
    const c = g.center(i);
    if (glints.length < MAX_GLINT_TILES) {
      const n = (phone ? 2 : 3) + rng.int(phone ? 2 : 3), marks: Glint['marks'] = [];
      for (let k = 0; k < n; k++) marks.push({ dx: (rng.next() - 0.5) * 0.62 * s, dy: (rng.next() - 0.5) * 0.5 * s, len: (0.1 + rng.next() * 0.12) * s, phase: rng.next(), speed: 0.18 + rng.next() * 0.22 });
      glints.push({ tile: i, at: c, marks });
    }
    const poly = g.polygon(i), surfRng = seeded(i * 4099 + v.seed * 5 + 0x5f0a);
    for (let k = 0; k < poly.length && surf.length < MAX_SURF; k++) {
      const nb = edgeNeighbor(i, k);
      if (nb === undefined || !v.terrain[nb] || v.terrain[nb] === 'water') continue;
      surf.push({ a: poly[k], b: poly[(k + 1) % poly.length], toward: c, phase: surfRng.next() });
    }
  }
  return { glints, surf };
}

const inRect = (p: Point, r: { x0: number; y0: number; x1: number; y1: number }, pad: number) => p.x > r.x0 - pad && p.x < r.x1 + pad && p.y > r.y0 - pad && p.y < r.y1 + pad;

/** Draws living water at time `now` (ms). `still`: everything at rest. `inked`: the Inked map (finer, cooler strokes).
 *  Only what lies in `rect` is drawn. */
export function drawLivingWater(ctx: CanvasRenderingContext2D, sites: WaterSites, now: number, px: number, unit: number,
  rect: { x0: number; y0: number; x1: number; y1: number }, still: boolean, inked: boolean) {
  const t = still ? 0 : now / 1000;
  ctx.save();
  ctx.lineCap = 'round';

  // glints: short ripple lines in the water's ink, each with a bright edge of light above it, that sharpen and fade in
  // turn as the light plays on the water (the dark line makes the light read on pale paper)
  const dark = inked ? '#24406b' : '#3f6476';
  for (const gl of sites.glints) {
    if (!inRect(gl.at, rect, unit)) continue;
    for (const m of gl.marks) {
      const ph = still ? m.phase : (t * m.speed + m.phase) % 1;
      const a = still ? 0.5 : Math.max(0, Math.sin(ph * Math.PI * 2)) ** 1.5;
      if (a < 0.04) continue;
      const drift = still ? 0 : Math.sin(t * 0.5 + m.phase * 6) * 0.03 * unit;
      const x = gl.at.x + m.dx + drift, y = gl.at.y + m.dy, l = m.len * (0.6 + 0.4 * a), bow = l * 0.22;
      ctx.globalAlpha = 0.55 * a; ctx.strokeStyle = dark; ctx.lineWidth = (inked ? 1 : 1.2) * px;
      ctx.beginPath(); ctx.moveTo(x - l / 2, y + 1.2 * px); ctx.quadraticCurveTo(x, y + 1.2 * px - bow, x + l / 2, y + 1.2 * px); ctx.stroke();
      ctx.globalAlpha = 0.95 * a; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = (inked ? 1.6 : 2) * px;
      ctx.beginPath(); ctx.moveTo(x - l * 0.35, y - 0.6 * px); ctx.quadraticCurveTo(x, y - 0.6 * px - bow * 0.8, x + l * 0.35, y - 0.6 * px); ctx.stroke();
    }
  }

  // surf: a white crest rolls in toward the shore, swells, breaks into foam on the sand and drains away
  for (const w of sites.surf) {
    const mid = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 };
    if (!inRect(mid, rect, unit)) continue;
    const dx = w.toward.x - mid.x, dy = w.toward.y - mid.y, dl = Math.hypot(dx, dy) || 1;
    const nx = dx / dl, ny = dy / dl; // from the shore into the water
    const ph = still ? 0.55 : (t * 0.16 + w.phase) % 1; // 0: far out, 1: broken on the shore
    const off = (0.2 - 0.17 * ph) * unit;
    const sh = (2 + 1.6 * ph) * px; // the crest's shadow, just seaward of it
    const a = still ? 0.7 : Math.sin(Math.min(1, ph * 1.15) * Math.PI) ** 0.7;
    if (a < 0.03) continue;
    const shrink = 0.14 + 0.1 * (1 - ph);
    const ax = w.a.x + (w.b.x - w.a.x) * shrink + nx * off, ay = w.a.y + (w.b.y - w.a.y) * shrink + ny * off;
    const bx = w.b.x + (w.a.x - w.b.x) * shrink + nx * off, by = w.b.y + (w.a.y - w.b.y) * shrink + ny * off;
    const bulge = (0.02 + 0.03 * ph) * unit;
    // the crest
    ctx.globalAlpha = 0.85 * a;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = (1.8 + 1.8 * ph) * px;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo((ax + bx) / 2 - nx * bulge, (ay + by) / 2 - ny * bulge, bx, by); ctx.stroke();
    // a faint shadow under it, so the white reads on pale paper
    ctx.globalAlpha = 0.5 * a;
    ctx.strokeStyle = dark; ctx.lineWidth = 1 * px;
    ctx.beginPath(); ctx.moveTo(ax + nx * sh, ay + ny * sh); ctx.quadraticCurveTo((ax + bx) / 2 - nx * (bulge - sh), (ay + by) / 2 - ny * (bulge - sh), bx + nx * sh, by + ny * sh); ctx.stroke();
    // foam: a few dots left on the sand as the wave breaks
    if (ph > 0.7 || still) {
      const k = still ? 0.5 : (ph - 0.7) / 0.3;
      ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.8 * (1 - k * 0.8);
      const rng = seeded(Math.round(mid.x * 977 + mid.y * 131));
      for (let j = 0; j < 4; j++) {
        const f = 0.2 + rng.next() * 0.6, sp = rng.next() * 0.04 * unit * (0.5 + k);
        const x = w.a.x + (w.b.x - w.a.x) * f + nx * (0.03 * unit + sp), y = w.a.y + (w.b.y - w.a.y) * f + ny * (0.03 * unit + sp);
        ctx.beginPath(); ctx.arc(x, y, (0.01 + rng.next() * 0.01) * unit, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  ctx.restore();
}
