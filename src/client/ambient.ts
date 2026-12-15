// Ambient life (start menu): birds over forests, waves along coasts and smoke from big cities.
// A look only: it reads the view and draws over the map, and changes nothing in play.
// Only tiles the player can see right now get it (fog of war), and with "reduce motion" it holds still.
import type { Grid, Point } from '../core/grid';
import type { PlayerView } from '../core/view';
import { INK, WATER_INK, seeded } from './ink';

export type AmbientStyle = 'off' | 'on' | 'random';
/** Whether a match shows ambient life: Random is settled by the match seed, so a match always keeps it or not. */
export const ambientLook = (style: AmbientStyle, seed: number): boolean => (style === 'random' ? seeded(seed + 0xa3b1).next() < 0.5 : style === 'on');

/** A city counts as big (and smokes) from this many buildings; capitals always do. */
export const BIG_CITY_BUILDINGS = 2;
/** At most this many flocks, wave lines and chimneys, so a huge map stays cheap to draw. */
const MAX_FLOCKS = 60, MAX_WAVES = 400, MAX_SMOKES = 40;

export interface Flock { tile: number; at: Point; phase: number; birds: number; radius: number; dir: 1 | -1 }
export interface Wave { a: Point; b: Point; toward: Point; phase: number }
export interface Smoke { city: number; at: Point; phase: number; puffs: number }
export interface AmbientSites { flocks: Flock[]; waves: Wave[]; smokes: Smoke[] }

/** Where ambient life goes, from what the player sees now: one flock over about a third of the forests in sight,
 *  a ripple line along each seen coast edge (on the water side), and smoke over big cities in sight. */
export function ambientSites(g: Grid, v: PlayerView, edgeNeighbor: (i: number, k: number) => number | undefined): AmbientSites {
  const flocks: Flock[] = [], waves: Wave[] = [], smokes: Smoke[] = [];
  const isWater = (i: number) => v.terrain[i] === 'water';
  const isLand = (i: number) => v.terrain[i] != null && v.terrain[i] !== 'water';
  for (let i = 0; i < g.size; i++) {
    if (!v.visible[i]) continue;
    const rng = seeded(i * 7919 + v.seed);
    if (v.terrain[i] === 'forest' && flocks.length < MAX_FLOCKS && rng.next() < 0.34) {
      const c = g.center(i), s = g.tileScale();
      flocks.push({ tile: i, at: { x: c.x + (rng.next() - 0.5) * 0.2 * s, y: c.y - 0.1 * s }, phase: rng.next() * Math.PI * 2, birds: 2 + Math.floor(rng.next() * 3), radius: (0.18 + rng.next() * 0.1) * s, dir: rng.next() < 0.5 ? 1 : -1 });
    }
    if (isWater(i)) {
      const poly = g.polygon(i), c = g.center(i);
      for (let k = 0; k < poly.length && waves.length < MAX_WAVES; k++) {
        const nb = edgeNeighbor(i, k);
        if (nb === undefined || !isLand(nb)) continue;
        waves.push({ a: poly[k], b: poly[(k + 1) % poly.length], toward: c, phase: rng.next() * Math.PI * 2 });
      }
    }
  }
  for (const c of v.cities) {
    if (smokes.length >= MAX_SMOKES || !v.visible[c.tile]) continue;
    if (!c.capital && c.buildings.length < BIG_CITY_BUILDINGS) continue;
    const p = g.center(c.tile), s = g.tileScale();
    smokes.push({ city: c.id, at: { x: p.x + 0.12 * s, y: p.y - 0.18 * s }, phase: seeded(c.id * 31 + 5).next() * 10, puffs: Math.min(5, 3 + Math.floor(c.buildings.length / 3)) });
  }
  return { flocks, waves, smokes };
}

export interface ViewRect { x0: number; y0: number; x1: number; y1: number }
const inRect = (p: Point, r: ViewRect, pad: number) => p.x > r.x0 - pad && p.x < r.x1 + pad && p.y > r.y0 - pad && p.y < r.y1 + pad;

/** Draws ambient life at time `now` (ms). `still` (reduce motion): every mark is drawn once, at rest.
 *  `inked`: the Inked map look (waves in the chart's blue ink, finer lines). Only what lies in `rect` is drawn. */
export function drawAmbient(ctx: CanvasRenderingContext2D, sites: AmbientSites, now: number, px: number, unitScale: number, rect: ViewRect, still: boolean, inked: boolean) {
  const t = still ? 0 : now / 1000;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  // waves: two short strokes along the shore that drift in and out and fade, one after the other
  ctx.strokeStyle = inked ? WATER_INK : '#4c6a78';
  ctx.lineWidth = (inked ? 1.2 : 1.4) * px;
  for (const w of sites.waves) {
    const mid = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 };
    if (!inRect(mid, rect, unitScale)) continue;
    const dx = w.toward.x - mid.x, dy = w.toward.y - mid.y, dl = Math.hypot(dx, dy) || 1;
    const nx = dx / dl, ny = dy / dl; // into the water
    for (let j = 0; j < 2; j++) {
      const ph = still ? 0.5 + j * 0.25 : ((t * 0.18 + w.phase / (Math.PI * 2) + j * 0.5) % 1);
      const off = (0.05 + ph * 0.12) * unitScale;
      const alpha = Math.sin(ph * Math.PI) * 0.65;
      if (alpha < 0.03) continue;
      const shrink = 0.22 + ph * 0.12; // shorter than the edge, so corners stay clean
      const ax = w.a.x + (w.b.x - w.a.x) * shrink + nx * off, ay = w.a.y + (w.b.y - w.a.y) * shrink + ny * off;
      const bx = w.b.x + (w.a.x - w.b.x) * shrink + nx * off, by = w.b.y + (w.a.y - w.b.y) * shrink + ny * off;
      const bulge = 0.03 * unitScale;
      ctx.globalAlpha = alpha;
      ctx.beginPath(); ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo((ax + bx) / 2 - nx * bulge, (ay + by) / 2 - ny * bulge, bx, by);
      ctx.stroke();
    }
  }

  // smoke: soft puffs that rise, drift with the wind, swell and fade
  for (const s of sites.smokes) {
    if (!inRect(s.at, rect, unitScale)) continue;
    for (let j = 0; j < s.puffs; j++) {
      const ph = still ? (j + 0.5) / s.puffs : ((t * 0.22 + s.phase + j / s.puffs) % 1);
      const x = s.at.x + ph * 0.22 * unitScale + Math.sin(ph * 5 + s.phase) * 0.025 * unitScale;
      const y = s.at.y - ph * 0.55 * unitScale;
      const r = (0.045 + ph * 0.09) * unitScale;
      ctx.globalAlpha = (1 - ph) * (inked ? 0.55 : 0.5) * Math.min(1, ph * 6);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      if (inked) { ctx.strokeStyle = INK; ctx.lineWidth = 1.1 * px; ctx.stroke(); }
      else { ctx.fillStyle = '#7d7469'; ctx.fill(); }
    }
  }

  // birds: a few small ink "v"s wheeling slowly over the trees, wings beating
  ctx.strokeStyle = INK;
  ctx.lineWidth = (inked ? 1.2 : 1.4) * px;
  for (const f of sites.flocks) {
    if (!inRect(f.at, rect, unitScale)) continue;
    for (let j = 0; j < f.birds; j++) {
      const a = f.phase + f.dir * t * 0.35 + j * 0.55;
      const x = f.at.x + Math.cos(a) * f.radius;
      const y = f.at.y + Math.sin(a) * f.radius * 0.45 - j * 0.02 * unitScale;
      const span = 0.075 * unitScale;
      const flap = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 7 + j * 1.7 + f.phase);
      const lift = span * (0.2 + 0.5 * flap);
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.moveTo(x - span, y - lift); ctx.quadraticCurveTo(x - span * 0.4, y - lift * 0.4, x, y);
      ctx.quadraticCurveTo(x + span * 0.4, y - lift * 0.4, x + span, y - lift);
      ctx.stroke();
    }
  }
  ctx.restore();
}
