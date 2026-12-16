// Map surface looks (start menu): terrain blending, school marks on land, worn roads, weather, water reflections,
// a day and season tint, and battle scars. Each is its own Off / On / Random choice, Off by default.
// Looks only: they read the view (and what this browser has watched happen) and draw over the map; play is unchanged.
// Weather, reflections and scars follow fog of war (weather and reflections only where you see now; marks, roads and
// scars only on land you know), and anything that moves holds still when the device asks for reduced motion.
import type { Grid, Point } from '../core/grid';
import type { PlayerView } from '../core/view';
import { SCHOOL_BUILDINGS } from '../gen/schooltrees';
import { INK, seeded } from './ink';

export type SurfaceStyle = 'off' | 'on' | 'random';
export const SURFACE_IDS = ['blend', 'schoolMarks', 'roads', 'weather', 'reflections', 'dayTint', 'scars', 'rivers', 'fogWash', 'aging'] as const;
export type SurfaceId = (typeof SURFACE_IDS)[number];

/** The menu rows, in order: title, what the row is about, and what On does. `salt` keeps each Random roll apart. */
export const SURFACE_LOOKS: Record<SurfaceId, { title: string; help: string; on: string; salt: number }> = {
  blend: { title: 'Terrain blending', help: 'Soft edges between kinds of land. Only the look changes.', salt: 0xb1e4,
    on: 'Neighbouring lands bleed softly into each other instead of meeting at a hard ink line, and a pale shoal runs along every coast. Works with Classic and Inked maps.' },
  schoolMarks: { title: 'School marks', help: 'Holy, Death and Nature leave their look on the land of cities with their schools. Only the look changes.', salt: 0x5c40,
    on: 'Land of a city with a Holy school or temple gets gilded edges and glints; Death leaves ashen cracks; Nature sends creeping vines along its edges. A city with several takes the look of the one it gets most power from (the first built, on a tie). Nothing shows in matches without those buildings.' },
  roads: { title: 'Worn roads', help: 'Paths that wear in where units travel. Only the look changes.', salt: 0x70ad,
    on: 'Each time a unit you can see walks from one land tile to the next, the way between them wears a little: first a faint dotted track, then a firm inked road, most of all between your cities. Kept in this browser for the match.' },
  weather: { title: 'Weather', help: 'Rain, snow or mist drifting over parts of the map. Only the look changes.', salt: 0x3ea7,
    on: 'A few weather fronts drift across the land you can see, moving on each turn: rain, snow (more in winter and on mountains) and mist. With reduce motion set on your device, they hold still.' },
  reflections: { title: 'Water reflections', help: 'Coastal cities and ships mirrored in the sea. Only the look changes.', salt: 0x4ef1,
    on: 'A city by the sea is mirrored, faintly and upside down, in the water below it, and ships float over their own reflection, broken by small ripples. Only where you see now.' },
  dayTint: { title: 'Day and season tint', help: 'A subtle colour shift as turns pass. Only the look changes.', salt: 0xd7a1,
    on: 'Each turn is a time of day (morning, noon, evening, night) and the year turns through spring, summer, autumn and winter (the Seasons option\'s own season when it is on), each with its own faint light over the land.' },
  scars: { title: 'Battle scars', help: 'Marks left where fights happened, fading over the turns. Only the look changes.', salt: 0x5ca2,
    on: 'A tile where a fight you saw took place keeps scorched or trampled ground, fading away over 8 turns.' },
  rivers: { title: 'Inked rivers', help: 'Rivers that wind across the land, with bridges where roads cross them. Only the look changes.', salt: 0x41e5,
    on: 'Inked rivers wind down from high ground across the land, widening as they go, and end in a small delta at the sea or a pond inland. Wherever a road or railroad (or, with Worn roads, a firm worn way) crosses one, a plank bridge carries it over. A river shows only on land you know, and always runs the same way in a match. Rivers are drawn only: they change no move, yield or battle.' },
  fogWash: { title: 'Watercolour fog', help: 'Newly explored land bleeds in like a wash of watercolour. Only the look changes.', salt: 0xa7c1,
    on: 'Land you explore no longer simply appears: its colours bleed in from the middle of each tile like wet watercolour on paper, with a darker rim where the pigment pools, spreading outward from the land you knew before (about a second). Works with Classic and Sketch fog. With reduce motion set on your device the land appears at once, as before.' },
  aging: { title: 'Aging map', help: 'The parchment grows old as the years of the match pass. Only the look changes.', salt: 0x0a9e,
    on: 'The map starts fresh and ages with the turns: the paper browns toward its edges, folds crease it (the first after 15 turns, more later, worn pale where they cross), foxing spots creep in, and a coffee ring appears around turn 40 (another around turn 115). It is fully aged after about 200 turns.' },
};
export const SURFACE_KEY = (id: SurfaceId) => `blackswan.surface.${id}`;
/** Whether a match shows a surface look: Random is settled by the match seed, so a match always keeps it or not. */
export const surfaceLook = (id: SurfaceId, style: SurfaceStyle, seed: number): boolean => (style === 'random' ? seeded(seed + SURFACE_LOOKS[id].salt).next() < 0.5 : style === 'on');
export const offLooks = (): Record<SurfaceId, SurfaceStyle> => Object.fromEntries(SURFACE_IDS.map(id => [id, 'off'])) as Record<SurfaceId, SurfaceStyle>;

export interface ViewRect { x0: number; y0: number; x1: number; y1: number }
const inRect = (p: Point, r: ViewRect, pad: number) => p.x > r.x0 - pad && p.x < r.x1 + pad && p.y > r.y0 - pad && p.y < r.y1 + pad;
type EdgeOf = (i: number, k: number) => number | undefined;
const isLand = (v: PlayerView, i: number | undefined) => i !== undefined && !!v.terrain[i] && v.terrain[i] !== 'water';

// ------------------------------------------------------------ terrain blending

/** Terrain blending, drawn into the cached terrain layer under the glyphs (scale S): each land tile takes on a soft band
 *  of its neighbour's colour along every edge where the two differ, and water along a coast gets a pale shoal. `alpha` is
 *  the fill strength of the map style (Classic fills nearly solid, Inked thin washes). */
export function blendTerrain(ctx: CanvasRenderingContext2D, g: Grid, v: PlayerView, S: number, edgeOf: EdgeOf, fillOf: (i: number) => string, alpha: number) {
  const depth = g.tileScale() * S * 0.36;
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < g.size; i++) {
    if (!v.terrain[i]) continue;
    const poly = g.polygon(i).map(p => ({ x: p.x * S, y: p.y * S }));
    const mine = fillOf(i), water = v.terrain[i] === 'water';
    const bands: { a: Point; b: Point; color: string }[] = [];
    for (let k = 0; k < poly.length; k++) {
      const nb = edgeOf(i, k);
      if (nb === undefined || !v.terrain[nb]) continue;
      const nbWater = v.terrain[nb] === 'water';
      if (water && !nbWater) bands.push({ a: poly[k], b: poly[(k + 1) % poly.length], color: '#e4e2c4' }); // shoal: sand under shallow water
      else if (!water && !nbWater && fillOf(nb) !== mine) bands.push({ a: poly[k], b: poly[(k + 1) % poly.length], color: fillOf(nb) });
    }
    if (!bands.length) continue;
    ctx.save();
    ctx.beginPath(); ctx.moveTo(poly[0].x, poly[0].y); for (const p of poly.slice(1)) ctx.lineTo(p.x, p.y); ctx.closePath(); ctx.clip();
    // a band is a few strokes along the edge, each narrower than the last: strongest at the edge, gone by mid tile
    for (const band of bands) {
      ctx.strokeStyle = band.color;
      const steps = 5;
      for (let s = 0; s < steps; s++) {
        ctx.lineWidth = depth * 2 * (1 - s / steps);
        ctx.globalAlpha = alpha * (water ? 0.2 : 0.22);
        ctx.beginPath(); ctx.moveTo(band.a.x, band.a.y); ctx.lineTo(band.b.x, band.b.y); ctx.stroke();
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Classic map with blending on: the coastlines keep their ink (the other tile edges are drawn faint). */
export function inkCoasts(ctx: CanvasRenderingContext2D, g: Grid, v: PlayerView, S: number, edgeOf: EdgeOf) {
  ctx.save();
  ctx.strokeStyle = INK; ctx.lineWidth = 1.3; ctx.lineCap = 'round'; ctx.globalAlpha = 0.9;
  ctx.beginPath();
  for (let i = 0; i < g.size; i++) {
    if (!isLand(v, i)) continue;
    const poly = g.polygon(i);
    for (let k = 0; k < poly.length; k++) {
      const nb = edgeOf(i, k);
      if (nb === undefined || v.terrain[nb] !== 'water') continue;
      const a = poly[k], b = poly[(k + 1) % poly.length];
      ctx.moveTo(a.x * S, a.y * S); ctx.lineTo(b.x * S, b.y * S);
    }
  }
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------ school marks

export type School = 'holy' | 'death' | 'nature';
const SCHOOLS: School[] = ['holy', 'death', 'nature'];
const SCHOOL_POWER = new Map(SCHOOL_BUILDINGS.filter(b => b.power).map(b => [b.id, b.power!]));
/** The schools a city follows, strongest first: the power its buildings make for each (the Schools, a Temple, a
 *  Moonwell, ...), ties going to the one it built first. */
export function citySchools(c: PlayerView['cities'][number], v: PlayerView): School[] {
  const power = new Map<School, { n: number; first: number }>();
  c.buildings.forEach((b, k) => {
    const made: Partial<Record<string, number>> = { ...(v.buildings[b]?.treeIncome ?? {}), ...(SCHOOL_POWER.get(b) ?? {}) };
    for (const s of SCHOOLS) { const n = made[s] ?? 0; if (n > 0) { const p = power.get(s); power.set(s, { n: (p?.n ?? 0) + n, first: p?.first ?? k }); } }
  });
  return [...power.entries()].sort((a, b) => b[1].n - a[1].n || a[1].first - b[1].first).map(e => e[0]);
}
export interface SchoolMark { tile: number; school: School; seen: boolean; poly: Point[]; c: Point; edges: [Point, Point][] }
/** Where school marks go: every known land tile of a city with a school, in the city's strongest school, and the
 *  edges where its mark meets other ground (gilding and vines run along those). */
export function schoolMarks(g: Grid, v: PlayerView, edgeOf: EdgeOf): SchoolMark[] {
  const schoolOf = new Map<number, School>();
  for (const c of v.cities) { const s = citySchools(c, v); if (s.length) schoolOf.set(c.id, s[0]); }
  if (!schoolOf.size) return [];
  const schoolAt = (i: number): School | undefined => (isLand(v, i) ? schoolOf.get(v.owner[i]) : undefined);
  const out: SchoolMark[] = [];
  for (let i = 0; i < g.size; i++) {
    const school = schoolAt(i);
    if (!school) continue;
    const poly = g.polygon(i), edges: [Point, Point][] = [];
    for (let k = 0; k < poly.length; k++) {
      const nb = edgeOf(i, k);
      if (nb !== undefined && schoolAt(nb) === school && v.owner[nb] === v.owner[i]) continue;
      edges.push([poly[k], poly[(k + 1) % poly.length]]);
    }
    out.push({ tile: i, school, seen: v.visible[i], poly, c: g.center(i), edges });
  }
  return out;
}
const GILT = '#b08a24', GILT_LIGHT = '#e9d27c', ASH = '#3d3836', VINE = '#3d6b34', LEAF = '#5f8f45';
/** Draws school marks: Holy gilded edges and glints, Death ashen cracks, Nature creeping vines. */
export function drawSchoolMarks(ctx: CanvasRenderingContext2D, marks: SchoolMark[], px: number, ts: number, rect: ViewRect) {
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const m of marks) {
    if (!inRect(m.c, rect, ts)) continue;
    const fade = m.seen ? 1 : 0.6;
    const rng = seeded(m.tile * 389 + 7);
    const inset = (p: Point, k: number) => ({ x: p.x + (m.c.x - p.x) * k, y: p.y + (m.c.y - p.y) * k });
    if (m.school === 'holy') {
      // a faint golden wash, a double gilt line along the edges, and a few four-pointed glints
      ctx.beginPath(); ctx.moveTo(m.poly[0].x, m.poly[0].y); for (const p of m.poly.slice(1)) ctx.lineTo(p.x, p.y); ctx.closePath();
      ctx.fillStyle = GILT_LIGHT; ctx.globalAlpha = 0.16 * fade; ctx.fill();
      for (const [a, b] of m.edges) {
        const a1 = inset(a, 0.1), b1 = inset(b, 0.1), a2 = inset(a, 0.17), b2 = inset(b, 0.17);
        ctx.globalAlpha = 0.85 * fade; ctx.strokeStyle = GILT; ctx.lineWidth = 2.2 * px;
        ctx.beginPath(); ctx.moveTo(a1.x, a1.y); ctx.lineTo(b1.x, b1.y); ctx.stroke();
        ctx.globalAlpha = 0.7 * fade; ctx.strokeStyle = GILT_LIGHT; ctx.lineWidth = 1 * px;
        ctx.beginPath(); ctx.moveTo(a1.x, a1.y); ctx.lineTo(b1.x, b1.y); ctx.stroke();
        ctx.globalAlpha = 0.55 * fade; ctx.strokeStyle = GILT; ctx.lineWidth = 0.8 * px;
        ctx.beginPath(); ctx.moveTo(a2.x, a2.y); ctx.lineTo(b2.x, b2.y); ctx.stroke();
      }
      const glints = 1 + rng.int(2);
      for (let k = 0; k < glints; k++) {
        const x = m.c.x + (rng.next() - 0.5) * ts * 0.6, y = m.c.y + (rng.next() - 0.5) * ts * 0.5, r = ts * (0.05 + rng.next() * 0.03);
        ctx.globalAlpha = 0.9 * fade; ctx.fillStyle = GILT;
        ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.25, y - r * 0.25); ctx.lineTo(x + r, y); ctx.lineTo(x + r * 0.25, y + r * 0.25);
        ctx.lineTo(x, y + r); ctx.lineTo(x - r * 0.25, y + r * 0.25); ctx.lineTo(x - r, y); ctx.lineTo(x - r * 0.25, y - r * 0.25); ctx.closePath(); ctx.fill();
      }
    } else if (m.school === 'death') {
      // a grey ash over the ground, and branching cracks
      ctx.beginPath(); ctx.moveTo(m.poly[0].x, m.poly[0].y); for (const p of m.poly.slice(1)) ctx.lineTo(p.x, p.y); ctx.closePath();
      ctx.fillStyle = '#6e6862'; ctx.globalAlpha = 0.2 * fade; ctx.fill();
      ctx.strokeStyle = ASH; ctx.globalAlpha = 0.8 * fade;
      const cracks = 2 + rng.int(2);
      for (let k = 0; k < cracks; k++) {
        let x = m.c.x + (rng.next() - 0.5) * ts * 0.5, y = m.c.y + (rng.next() - 0.5) * ts * 0.45;
        let ang = rng.next() * Math.PI * 2;
        const pts: Point[] = [{ x, y }];
        for (let s = 0; s < 4; s++) { ang += (rng.next() - 0.5) * 1.1; const len = ts * (0.08 + rng.next() * 0.07); x += Math.cos(ang) * len; y += Math.sin(ang) * len; pts.push({ x, y }); }
        ctx.lineWidth = 1.8 * px;
        ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y); ctx.stroke();
        // a fork off the middle, finer
        const f = pts[2], fa = ang + (rng.next() < 0.5 ? 1 : -1) * (0.7 + rng.next() * 0.5), fl = ts * (0.06 + rng.next() * 0.05);
        ctx.lineWidth = 0.9 * px;
        ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x + Math.cos(fa) * fl, f.y + Math.sin(fa) * fl); ctx.stroke();
      }
    } else {
      // a vine creeping along each edge, curling in and out, with small leaves
      for (const [a0, b0] of m.edges) {
        const a = inset(a0, 0.13), b = inset(b0, 0.13);
        const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
        const waves = 2, amp = ts * 0.035, ph = rng.next() * Math.PI;
        ctx.strokeStyle = VINE; ctx.lineWidth = 1.3 * px; ctx.globalAlpha = 0.85 * fade;
        ctx.beginPath();
        const N = 14;
        for (let s = 0; s <= N; s++) {
          const t = 0.08 + (s / N) * 0.84, w = Math.sin(t * Math.PI * 2 * waves + ph) * amp;
          const x = a.x + dx * t + nx * w, y = a.y + dy * t + ny * w;
          if (s) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        }
        ctx.stroke();
        ctx.fillStyle = LEAF;
        for (let s = 0; s < 3; s++) {
          const t = 0.2 + s * 0.3, w = Math.sin(t * Math.PI * 2 * waves + ph) * amp, side = s % 2 ? 1 : -1;
          const x = a.x + dx * t + nx * w, y = a.y + dy * t + ny * w, r = ts * 0.035;
          const ang = Math.atan2(dy, dx) + side * 0.9;
          ctx.beginPath(); ctx.ellipse(x + Math.cos(ang) * r, y + Math.sin(ang) * r, r, r * 0.5, ang, 0, Math.PI * 2); ctx.fill();
        }
      }
      if (rng.next() < 0.5) {
        // a sprig in the open ground
        const x = m.c.x + (rng.next() - 0.5) * ts * 0.4, y = m.c.y + ts * 0.15;
        ctx.strokeStyle = VINE; ctx.lineWidth = 1 * px; ctx.globalAlpha = 0.75 * fade;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + ts * 0.04, y - ts * 0.08, x - ts * 0.01, y - ts * 0.14); ctx.stroke();
        ctx.fillStyle = LEAF;
        ctx.beginPath(); ctx.ellipse(x + ts * 0.03, y - ts * 0.08, ts * 0.03, ts * 0.014, -0.6, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(x - ts * 0.025, y - ts * 0.11, ts * 0.028, ts * 0.013, 0.6, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  ctx.restore();
}

// ------------------------------------------------------------ what this browser remembers: worn ways and battles

/** A scar: where a fight was seen, on which turn, and how it marked the ground. */
export interface Scar { tile: number; turn: number; kind: 'burnt' | 'trampled' }
/** Worn ways (the count of seen walks over each land edge, "a-b" with a < b) and battle scars, for one seat of one match. */
export interface SurfaceMemory { wear: Record<string, number>; scars: Scar[] }
/** Battle scars fade away over this many turns. */
export const SCAR_TURNS = 8;
/** A way is a firm road after this many walks over it. */
export const WORN_AT = 6;
const MAX_WAYS = 4000;
export const wayKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** Adds what a new view shows: the steps units took between land tiles both in sight (`moves`: each unit's way, tile by
 *  tile), and fights on known land this turn. Returns whether anything changed. */
export function remember(mem: SurfaceMemory, v: PlayerView, moves: number[][]): boolean {
  let changed = false;
  for (const way of moves) {
    for (let k = 1; k < way.length; k++) {
      const a = way[k - 1], b = way[k];
      if (a === b || !isLand(v, a) || !isLand(v, b) || !v.visible[a] || !v.visible[b]) continue;
      const key = wayKey(a, b);
      if (!(key in mem.wear) && Object.keys(mem.wear).length >= MAX_WAYS) continue;
      mem.wear[key] = (mem.wear[key] ?? 0) + 1; changed = true;
    }
  }
  for (const e of v.events) {
    if ((e.kind !== 'combat' && e.kind !== 'siege') || e.tile === undefined || !isLand(v, e.tile)) continue;
    if (mem.scars.some(s => s.tile === e.tile && s.turn >= e.turn)) continue;
    const d = e.data as { bombard?: boolean } | undefined;
    const city = v.cities.some(c => c.tile === e.tile);
    const kind = e.kind === 'siege' || d?.bombard || city || seeded(e.tile * 71 + e.turn).next() < 0.35 ? 'burnt' : 'trampled';
    mem.scars = mem.scars.filter(s => s.tile !== e.tile);
    mem.scars.push({ tile: e.tile, turn: e.turn, kind }); changed = true;
  }
  const before = mem.scars.length;
  mem.scars = mem.scars.filter(s => v.turn - s.turn < SCAR_TURNS);
  return changed || mem.scars.length !== before;
}

/** Worn roads: a wavering track between the centres of each worn pair of known land tiles, dotted while faint and
 *  a firm line once worn in. `inked`: the Inked map's ink, else Classic's brown. */
export function drawWornRoads(ctx: CanvasRenderingContext2D, g: Grid, v: PlayerView, wear: Record<string, number>, px: number, ts: number, rect: ViewRect, inked: boolean) {
  ctx.save();
  ctx.lineCap = 'round';
  const color = inked ? INK : '#6b4f2e';
  for (const [key, n] of Object.entries(wear)) {
    const [a, b] = key.split('-').map(Number);
    if (!isLand(v, a) || !isLand(v, b) || a >= g.size || b >= g.size) continue;
    const pa = g.center(a), pb = g.center(b);
    if (!inRect(pa, rect, ts) && !inRect(pb, rect, ts)) continue;
    const worn = Math.min(1, n / WORN_AT);
    const rng = seeded(a * 7349 + b * 13);
    const mx = (pa.x + pb.x) / 2 + (rng.next() - 0.5) * ts * 0.18, my = (pa.y + pb.y) / 2 + (rng.next() - 0.5) * ts * 0.18;
    ctx.strokeStyle = color;
    ctx.globalAlpha = (0.4 + 0.45 * worn) * (v.visible[a] || v.visible[b] ? 1 : 0.7);
    ctx.lineWidth = (1.4 + 2 * worn) * px;
    ctx.setLineDash(worn < 0.5 ? [1.5 * px, 4 * px] : worn < 1 ? [6 * px, 3 * px] : []);
    ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.quadraticCurveTo(mx, my, pb.x, pb.y); ctx.stroke();
    if (worn >= 1) {
      // a well-trodden road: a second, finer rut beside the first
      const dx = pb.x - pa.x, dy = pb.y - pa.y, l = Math.hypot(dx, dy) || 1, o = ts * 0.04;
      ctx.globalAlpha *= 0.55; ctx.lineWidth = 0.9 * px;
      ctx.beginPath(); ctx.moveTo(pa.x - dy / l * o, pa.y + dx / l * o); ctx.quadraticCurveTo(mx - dy / l * o, my + dx / l * o, pb.x - dy / l * o, pb.y + dx / l * o); ctx.stroke();
    }
  }
  ctx.setLineDash([]);
  ctx.restore();
}

/** Battle scars: scorched earth (a dark blotch with soot) or trampled ground (churned strokes), fading with the turns. */
export function drawScars(ctx: CanvasRenderingContext2D, g: Grid, v: PlayerView, scars: Scar[], px: number, ts: number, rect: ViewRect) {
  ctx.save();
  ctx.lineCap = 'round';
  for (const s of scars) {
    if (s.tile >= g.size || !isLand(v, s.tile)) continue;
    const c = g.center(s.tile);
    if (!inRect(c, rect, ts)) continue;
    const fade = Math.max(0, 1 - (v.turn - s.turn) / SCAR_TURNS) * (v.visible[s.tile] ? 1 : 0.6);
    if (fade <= 0) continue;
    const rng = seeded(s.tile * 911 + s.turn * 37);
    const cx = c.x + (rng.next() - 0.5) * ts * 0.15, cy = c.y + ts * 0.12;
    if (s.kind === 'burnt') {
      const R = ts * 0.32, n = 14;
      ctx.beginPath();
      for (let k = 0; k <= n; k++) { const a = (k / n) * Math.PI * 2, r = R * (0.7 + rng.next() * 0.45); const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.7; if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.closePath();
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.1);
      grad.addColorStop(0, 'rgba(30, 20, 14, 0.6)'); grad.addColorStop(0.6, 'rgba(58, 38, 24, 0.35)'); grad.addColorStop(1, 'rgba(90, 60, 36, 0)');
      ctx.fillStyle = grad; ctx.globalAlpha = fade; ctx.fill();
      ctx.fillStyle = '#1e1510';
      for (let k = 0; k < 7; k++) { const a = rng.next() * Math.PI * 2, r = R * (0.9 + rng.next() * 0.5); ctx.globalAlpha = 0.6 * fade; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.7, ts * 0.012 + rng.next() * ts * 0.01, 0, Math.PI * 2); ctx.fill(); }
    } else {
      ctx.strokeStyle = '#5a3f26'; ctx.lineWidth = 1.2 * px;
      for (let k = 0; k < 12; k++) {
        const x = cx + (rng.next() - 0.5) * ts * 0.55, y = cy + (rng.next() - 0.5) * ts * 0.32, a = rng.next() * Math.PI, l = ts * (0.03 + rng.next() * 0.04);
        ctx.globalAlpha = (0.4 + rng.next() * 0.4) * fade;
        ctx.beginPath(); ctx.moveTo(x - Math.cos(a) * l, y - Math.sin(a) * l); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
      }
      // hoof and boot prints: small open arcs
      for (let k = 0; k < 5; k++) {
        const x = cx + (rng.next() - 0.5) * ts * 0.5, y = cy + (rng.next() - 0.5) * ts * 0.3;
        ctx.globalAlpha = 0.55 * fade; ctx.beginPath(); ctx.arc(x, y, ts * 0.018, 0.3, Math.PI * 2 - 0.3); ctx.stroke();
      }
    }
  }
  ctx.restore();
}

// ------------------------------------------------------------ weather

export type WeatherKind = 'rain' | 'snow' | 'mist';
export interface WeatherFront { kind: WeatherKind; centre: number; tiles: { tile: number; at: Point; near: number }[]; wind: Point }
/** Weather spells last this many turns; within one, each front drifts a tile with the wind every turn. */
const SPELL = 3;
/** The weather fronts over the land in sight this turn: a few per match (more on big maps), each a patch of tiles
 *  around a centre that walks with the wind, a new spell of weather every few turns. Winter (Seasons) and mountains bring snow. */
export function weatherFronts(g: Grid, v: PlayerView): WeatherFront[] {
  const land: number[] = [];
  for (let i = 0; i < g.size; i++) if (v.terrain[i] && v.terrain[i] !== 'water') land.push(i);
  if (!land.length) return [];
  const spell = Math.floor(Math.max(0, v.turn - 1) / SPELL), step = Math.max(0, v.turn - 1) % SPELL;
  const rng = seeded(v.seed * 31 + spell * 7919 + 101);
  const windA = rng.next() * Math.PI * 2, wind = { x: Math.cos(windA), y: Math.sin(windA) };
  const count = Math.min(4, 1 + Math.floor(g.size / 160));
  const winter = v.season?.name === 'winter', summer = v.season?.name === 'summer';
  const out: WeatherFront[] = [];
  for (let f = 0; f < count; f++) {
    // the front's start is any tile of the map, so it does not follow what the player knows
    let centre = rng.int(g.size);
    for (let s = 0; s < step; s++) {
      const c = g.center(centre);
      let best = centre, bd = -Infinity;
      for (const n of g.neighbors(centre)) { const q = g.center(n), d = (q.x - c.x) * wind.x + (q.y - c.y) * wind.y; if (d > bd) { bd = d; best = n; } }
      centre = best;
    }
    const roll = rng.next(), radius = 1 + rng.int(2);
    const t = v.terrain[centre];
    const kind: WeatherKind = winter || t === 'mountains' ? (roll < 0.75 ? 'snow' : 'mist') : summer ? (roll < 0.5 ? 'mist' : 'rain') : t === 'desert' ? 'mist' : roll < 0.6 ? 'rain' : roll < 0.85 ? 'mist' : 'snow';
    const tiles: WeatherFront['tiles'] = [];
    for (let i = 0; i < g.size; i++) {
      if (!v.visible[i] || !v.terrain[i]) continue;
      const d = g.distance(i, centre);
      if (d > radius) continue;
      tiles.push({ tile: i, at: g.center(i), near: 1 - d / (radius + 1) });
    }
    if (tiles.length) out.push({ kind, centre, tiles, wind });
  }
  return out;
}
/** Draws the weather at time `now` (ms); `still` (reduce motion) holds every drop and flake at rest. */
export function drawWeather(ctx: CanvasRenderingContext2D, fronts: WeatherFront[], now: number, px: number, ts: number, rect: ViewRect, still: boolean) {
  const t = still ? 0 : now / 1000;
  ctx.save();
  ctx.lineCap = 'round';
  const box = ts * 0.9;
  for (const f of fronts) {
    for (const tl of f.tiles) {
      if (!inRect(tl.at, rect, ts)) continue;
      const rng = seeded(tl.tile * 4271 + f.centre);
      // each mark loops through the tile's box; it fades in and out at the box's edges so nothing pops
      const place = (x0: number, y0: number, vx: number, vy: number) => {
        const fx = (((x0 + t * vx) % 1) + 1) % 1, fy = (((y0 + t * vy) % 1) + 1) % 1;
        return { x: tl.at.x + (fx - 0.5) * box, y: tl.at.y + (fy - 0.5) * box, a: Math.sin(fx * Math.PI) * Math.sin(fy * Math.PI) };
      };
      if (f.kind === 'rain') {
        ctx.strokeStyle = '#4a5f73'; ctx.lineWidth = 1.2 * px;
        const slant = f.wind.x * 0.35;
        for (let k = 0; k < 9; k++) {
          const p = place(rng.next(), rng.next(), slant * 0.6, 1.1);
          ctx.globalAlpha = 0.7 * p.a * (0.5 + 0.5 * tl.near);
          const l = ts * 0.09;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + slant * l, p.y + l); ctx.stroke();
        }
      } else if (f.kind === 'snow') {
        for (let k = 0; k < 10; k++) {
          const sway = Math.sin(t * 1.3 + k) * 0.04;
          const p = place(rng.next() + sway, rng.next(), f.wind.x * 0.06, 0.16);
          const r = ts * (0.014 + rng.next() * 0.01);
          ctx.globalAlpha = 0.95 * p.a * (0.5 + 0.5 * tl.near);
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.strokeStyle = 'rgba(42, 29, 18, 0.35)'; ctx.lineWidth = 0.6 * px; ctx.stroke();
        }
      } else {
        for (let k = 0; k < 2; k++) {
          const p = place(rng.next(), 0.3 + k * 0.4, f.wind.x * 0.04 + 0.02, 0);
          const w = ts * 0.42, h = ts * 0.13;
          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, w);
          grad.addColorStop(0, 'rgba(250, 248, 240, 0.75)'); grad.addColorStop(1, 'rgba(250, 248, 240, 0)');
          ctx.fillStyle = grad; ctx.globalAlpha = (0.5 + 0.5 * p.a) * (0.45 + 0.55 * tl.near);
          ctx.save(); ctx.translate(p.x, p.y); ctx.scale(1, h / w); ctx.beginPath(); ctx.arc(0, 0, w, 0, Math.PI * 2); ctx.restore(); ctx.fill();
        }
      }
    }
  }
  ctx.restore();
}

// ------------------------------------------------------------ reflections

/** The water tiles in sight right below a coastal city in sight, each with the shore line (y) the city is mirrored about. */
export function reflectionWaters(g: Grid, v: PlayerView, city: PlayerView['cities'][number]): { tile: number; shore: number }[] {
  if (!v.visible[city.tile]) return [];
  const p = g.center(city.tile), ts = g.tileScale();
  const out: { tile: number; shore: number }[] = [];
  for (const n of g.neighbors(city.tile)) {
    if (v.terrain[n] !== 'water' || !v.visible[n]) continue;
    const q = g.center(n);
    if (q.y - p.y < ts * 0.3 || Math.abs(q.x - p.x) > ts * 0.9) continue;
    out.push({ tile: n, shore: (p.y + q.y) / 2 });
  }
  return out;
}
/** Ripples over a reflection: short strokes in the water's colour that break it up, drifting unless `still`. */
export function drawRipples(ctx: CanvasRenderingContext2D, at: Point, w: number, h: number, now: number, px: number, color: string, still: boolean, seed: number) {
  const t = still ? 0 : now / 1000, rng = seeded(seed);
  ctx.save();
  ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.lineWidth = 1.6 * px;
  for (let k = 0; k < 5; k++) {
    const y = at.y + (k / 5) * h + h * 0.08, drift = Math.sin(t * 1.2 + k * 1.7 + rng.next() * 6) * w * 0.12;
    const x = at.x + (rng.next() - 0.5) * w * 0.7 + drift, l = w * (0.25 + rng.next() * 0.3);
    ctx.globalAlpha = 0.8;
    ctx.beginPath(); ctx.moveTo(x - l / 2, y); ctx.lineTo(x + l / 2, y); ctx.stroke();
  }
  ctx.restore();
}

// ------------------------------------------------------------ day and season tint

export const TIMES_OF_DAY = ['morning', 'noon', 'evening', 'night'] as const;
/** Without the Seasons option, the year turns every this many turns (4 seasons of 4 turns). */
export const YEAR_TURNS = 16;
const SEASON_LIGHT: Record<string, [number, number, number, number]> = {
  spring: [168, 204, 140, 0.10], summer: [246, 206, 120, 0.10], autumn: [214, 140, 80, 0.12], winter: [150, 172, 210, 0.14],
};
const DAY_LIGHT: Record<(typeof TIMES_OF_DAY)[number], [number, number, number, number]> = {
  morning: [250, 196, 160, 0.10], noon: [255, 255, 255, 0], evening: [230, 150, 90, 0.14], night: [70, 88, 140, 0.26],
};
/** A turn's light: its time of day and season, and the two tints (rgb and strength) laid over the map with "multiply". */
export function dayLight(turn: number, season: string | null | undefined) {
  const time = TIMES_OF_DAY[((turn - 1) % 4 + 4) % 4];
  const s = season ?? ['spring', 'summer', 'autumn', 'winter'][Math.floor(((turn - 1) % YEAR_TURNS + YEAR_TURNS) % YEAR_TURNS / (YEAR_TURNS / 4))];
  return { time, season: s, tints: [SEASON_LIGHT[s] ?? SEASON_LIGHT.spring, DAY_LIGHT[time]] };
}
/** A tint as a colour to multiply with: white blended toward the tint by its strength. */
export const tintColor = ([r, g, b, a]: [number, number, number, number]): [number, number, number] => [255 + (r - 255) * a, 255 + (g - 255) * a, 255 + (b - 255) * a];
