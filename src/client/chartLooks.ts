// Three map surface looks (start menu, each Off / On / Random, Off by default): inked rivers with bridges, the
// watercolour fog (newly explored land bleeds in like a wash) and the aging map (the parchment creases, spots and
// takes coffee rings as the years pass). Looks only: they read the view and draw over the map; play is unchanged.
//
// Rivers are worked out in this browser from the match seed and the grid alone, never from the land the player has
// not seen, so a river always runs the same way and only shows where its tiles are known (it never gives away land).
import type { Grid, Point } from '../core/grid';
import type { PlayerView } from '../core/view';
import { INK, PAPER, WATER_INK, seeded } from './ink';

type EdgeOf = (i: number, k: number) => number | undefined;
export interface ViewRect { x0: number; y0: number; x1: number; y1: number }
const inRect = (p: Point, r: ViewRect, pad: number) => p.x > r.x0 - pad && p.x < r.x1 + pad && p.y > r.y0 - pad && p.y < r.y1 + pad;
const isLand = (v: PlayerView, i: number) => !!v.terrain[i] && v.terrain[i] !== 'water';

// ------------------------------------------------------------ inked rivers

/** A river: its tiles from the source down, and the edge it crosses from each tile into the next (`edges[k]` is the
 *  index of the edge of `tiles[k]` shared with `tiles[k + 1]`). */
export interface River { tiles: number[]; edges: number[]; joins: boolean }

/** A seeded height for every tile: a few broad hills and hollows over the map, and a little jitter so no two tiles tie. */
export function riverHeights(g: Grid, seed: number): number[] {
  const rng = seeded(seed * 17 + 0x7a3);
  const b = g.bounds(), ts = g.tileScale();
  const bumps = Array.from({ length: Math.max(6, Math.round(g.size / 22)) }, () => ({
    x: rng.next() * b.w, y: rng.next() * b.h, r: ts * (2 + rng.next() * 4), a: rng.next() * 2 - 0.8,
  }));
  const h: number[] = [];
  for (let i = 0; i < g.size; i++) {
    const c = g.center(i);
    let n = 0;
    for (const p of bumps) { const d2 = ((c.x - p.x) ** 2 + (c.y - p.y) ** 2) / (p.r * p.r); if (d2 < 9) n += p.a * Math.exp(-d2); }
    h.push(n + seeded(seed + i * 131).next() * 0.05);
  }
  return h;
}

/** The rivers of a match: each starts on high ground and runs down to the lowest neighbour across a shared edge until
 *  it can fall no further (a pond) or meets another river. Only the seed and the grid decide them. */
export function riversFor(g: Grid, seed: number, edgeOf: EdgeOf): River[] {
  const h = riverHeights(g, seed);
  const rng = seeded(seed * 29 + 0x51e);
  const want = Math.max(3, Math.round(g.size / 28));
  const order = [...Array(g.size).keys()].sort((a, b) => h[b] - h[a]);
  const onRiver = new Set<number>();
  const rivers: River[] = [];
  const sources: number[] = [];
  for (const start of order.slice(0, Math.max(want * 4, Math.round(g.size * 0.35)))) {
    if (rivers.length >= want) break;
    if (rng.next() < 0.45 || onRiver.has(start) || sources.some(s => g.distance(s, start) < 4)) continue;
    const tiles = [start], edges: number[] = [];
    let at = start, joins = false;
    for (let step = 0; step < 30; step++) {
      const poly = g.polygon(at);
      let best = -1, bestK = -1;
      for (let k = 0; k < poly.length; k++) {
        const nb = edgeOf(at, k);
        if (nb === undefined || g.plane(nb) !== g.plane(at)) continue;
        if (h[nb] < h[at] && (best < 0 || h[nb] < h[best])) { best = nb; bestK = k; }
      }
      if (best < 0) break;
      edges.push(bestK); tiles.push(best); at = best;
      if (onRiver.has(best)) { joins = true; break; } // joins a river already drawn
    }
    if (tiles.length < 4) continue;
    sources.push(start);
    for (const t of tiles) onRiver.add(t);
    rivers.push({ tiles, edges, joins });
  }
  return rivers;
}

/** The part of a river to draw for this player: from its source to the first coast it reaches, where it runs into the
 *  sea (`mouth`, with `edges` holding the edge it leaves the last tile by); each piece only over known land. A river
 *  whose source is in the sea, or on the coast itself, is not drawn. */
export function riverShown(r: River, v: PlayerView, edgeOf: EdgeOf, sides: (i: number) => number): { tiles: number[]; edges: number[]; mouth: boolean } {
  const none = { tiles: [], edges: [], mouth: false };
  const tiles: number[] = [], edges: number[] = [];
  for (let k = 0; k < r.tiles.length; k++) {
    const t = r.tiles[k];
    if (v.terrain[t] === 'water') return k === 0 ? none : { tiles, edges, mouth: tiles.length > 0 };
    tiles.push(t);
    // the first coast: the river leaves by its own way if that is the sea, else by the nearest edge onto the sea
    const own = k < r.edges.length ? r.edges[k] : -1;
    const sea = [...Array(sides(t)).keys()].filter(e => v.terrain[edgeOf(t, e) ?? -1] === 'water');
    if (sea.length) {
      if (k === 0) return none;
      const out = sea.includes(own) ? own : sea.sort((a, b) => Math.abs(a - own) - Math.abs(b - own))[0];
      edges.push(out);
      return { tiles, edges, mouth: true };
    }
    if (own >= 0) edges.push(own);
  }
  return { tiles, edges, mouth: false };
}

/** Where roads cross rivers: tiles on a shown river (not its source or last tile, nor a city) holding a road or railroad, or an end of
 *  a way worn firm by walking (Worn roads). */
export function bridgeTiles(v: PlayerView, rivers: River[], edgeOf: EdgeOf, sides: (i: number) => number, wornEnds: Set<number> = new Set()): Set<number> {
  const road = new Set<number>([...(v.roads ?? []).filter(r => r.level > 0).map(r => r.tile), ...wornEnds]);
  const cities = new Set(v.cities.map(c => c.tile));
  const out = new Set<number>();
  for (const r of rivers) {
    const s = riverShown(r, v, edgeOf, sides);
    for (let k = 1; k < Math.min(s.tiles.length, s.edges.length); k++) { const t = s.tiles[k]; if (road.has(t) && !cities.has(t) && isLand(v, t)) out.add(t); }
  }
  return out;
}

/** Draws the rivers in ink: a dark bank line and a blue-grey stream that widens downstream, winding through the edge
 *  between each pair of tiles, a small delta where it meets the sea, a pond where it ends inland, and a plank bridge
 *  wherever a road crosses it. Rivers on land you remember but do not see now are drawn fainter. */
export function drawRivers(ctx: CanvasRenderingContext2D, g: Grid, v: PlayerView, rivers: River[], edgeOf: EdgeOf, bridges: Set<number>, px: number, ts: number, rect: ViewRect, mist: boolean) {
  const stream = mist ? '#a8b8c4' : '#9dbacb';
  const bank = mist ? '#2c3540' : WATER_INK;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const wiggle = (t: number): Point => { const c = g.center(t), r = seeded(v.seed * 7 + t * 977); return { x: c.x + (r.next() - 0.5) * ts * 0.4, y: c.y + (r.next() - 0.5) * ts * 0.4 }; };
  const mid = (t: number, k: number): Point => {
    const p = g.polygon(t), a = p[k], b = p[(k + 1) % p.length], r = seeded(v.seed * 13 + t * 31 + k).next() * 0.4 + 0.3;
    return { x: a.x + (b.x - a.x) * r, y: a.y + (b.y - a.y) * r };
  };
  interface Piece { a: Point; c: Point; b: Point; w: number; fade: number; tile: number; amp: number; ph: number }
  // each piece meanders: points along its curve pushed side to side by a seeded wave that is still at both ends, so
  // the pieces still meet at the tile edges (a bridge's piece runs straight through the tile's centre, where the road is)
  const pointOn = (p: Piece, u: number): Point => {
    const w = 1 - u;
    const x = w * w * p.a.x + 2 * w * u * p.c.x + u * u * p.b.x, y = w * w * p.a.y + 2 * w * u * p.c.y + u * u * p.b.y;
    const tx = 2 * w * (p.c.x - p.a.x) + 2 * u * (p.b.x - p.c.x), ty = 2 * w * (p.c.y - p.a.y) + 2 * u * (p.b.y - p.c.y), tl = Math.hypot(tx, ty) || 1;
    const off = p.amp * Math.sin(Math.PI * u) * Math.sin(Math.PI * 2 * u + p.ph);
    return { x: x - (ty / tl) * off, y: y + (tx / tl) * off };
  };
  const all: Piece[] = [], host = new Map<number, Piece>(), ends: { at: Point; w: number; fade: number; kind: 'mouth' | 'pond'; dir: Point }[] = [];
  for (const r of rivers) {
    const s = riverShown(r, v, edgeOf, i => g.polygon(i).length);
    const n = s.tiles.length;
    if (!n) continue;
    const width = (k: number) => ts * Math.min(0.16, 0.06 + 0.011 * k);
    const mids = s.edges.map((k, j) => mid(s.tiles[j], k));
    for (let k = 0; k < n; k++) {
      const t = s.tiles[k];
      if (!isLand(v, t)) continue;
      let c = wiggle(t);
      const fade = v.visible[t] ? 1 : 0.6;
      const a = k === 0 ? c : mids[k - 1];
      let b = k < mids.length ? mids[k] : c;
      const rng = seeded(t * 613 + v.seed), ph = rng.next() * Math.PI * 2;
      let amp = ts * (0.05 + rng.next() * 0.05);
      // a bridge tile: the stream bends through the tile's centre, where the road runs
      if (bridges.has(t) && k > 0 && k < mids.length) { const o = g.center(t); c = { x: 2 * o.x - (a.x + b.x) / 2, y: 2 * o.y - (a.y + b.y) / 2 }; amp = 0; }
      // joining another river: run into it, at the middle of its bend in this tile (a pond, if that river is not drawn)
      const into = r.joins && k === n - 1 && n === r.tiles.length && k > 0 ? host.get(t) : undefined;
      if (into) { b = pointOn(into, 0.5); c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
      const piece = { a, c, b, w: width(k), fade, tile: t, amp, ph };
      all.push(piece);
      if (!host.has(t)) host.set(t, piece);
      if (k === n - 1) {
        const dir = { x: b.x - a.x, y: b.y - a.y };
        if (s.mouth && k < mids.length) ends.push({ at: mids[k], w: width(k), fade, kind: 'mouth', dir });
        else if (!s.mouth && !into && n === r.tiles.length) ends.push({ at: c, w: width(k), fade, kind: 'pond', dir });
      }
    }
  }
  const pieces = all.filter(p => inRect(p.c, rect, ts * 1.5));
  const path = (p: Piece) => {
    ctx.beginPath(); ctx.moveTo(p.a.x, p.a.y);
    for (let s = 1; s <= 14; s++) { const q = pointOn(p, s / 14); ctx.lineTo(q.x, q.y); }
  };
  // the banks first, all of them, then the water over them, so the pieces join without seams
  for (const p of pieces) { path(p); ctx.strokeStyle = bank; ctx.globalAlpha = 0.85 * p.fade; ctx.lineWidth = p.w + 2.4 * px; ctx.stroke(); }
  for (const e of ends) if (e.kind === 'pond') { ctx.beginPath(); ctx.ellipse(e.at.x, e.at.y, ts * 0.2 + 1.2 * px, ts * 0.13 + 1.2 * px, 0.3, 0, Math.PI * 2); ctx.fillStyle = bank; ctx.globalAlpha = 0.85 * e.fade; ctx.fill(); }
  for (const p of pieces) { path(p); ctx.strokeStyle = stream; ctx.globalAlpha = p.fade; ctx.lineWidth = p.w; ctx.stroke(); }
  for (const e of ends) {
    ctx.globalAlpha = e.fade;
    if (e.kind === 'pond') {
      ctx.beginPath(); ctx.ellipse(e.at.x, e.at.y, ts * 0.2, ts * 0.13, 0.3, 0, Math.PI * 2); ctx.fillStyle = stream; ctx.fill();
      ctx.strokeStyle = bank; ctx.lineWidth = 0.8 * px; ctx.globalAlpha = 0.5 * e.fade;
      ctx.beginPath(); ctx.moveTo(e.at.x - ts * 0.08, e.at.y); ctx.lineTo(e.at.x + ts * 0.06, e.at.y); ctx.stroke();
    } else {
      // a delta: the stream splits into three short arms as it reaches the sea
      const l = Math.hypot(e.dir.x, e.dir.y) || 1, dx = e.dir.x / l, dy = e.dir.y / l;
      for (const turn of [-0.55, 0, 0.55]) {
        const cx = dx * Math.cos(turn) - dy * Math.sin(turn), cy = dx * Math.sin(turn) + dy * Math.cos(turn);
        ctx.beginPath(); ctx.moveTo(e.at.x, e.at.y); ctx.lineTo(e.at.x + cx * ts * 0.16, e.at.y + cy * ts * 0.16);
        ctx.strokeStyle = bank; ctx.globalAlpha = 0.7 * e.fade; ctx.lineWidth = e.w * 0.5 + 1.6 * px; ctx.stroke();
        ctx.strokeStyle = stream; ctx.globalAlpha = e.fade; ctx.lineWidth = e.w * 0.5; ctx.stroke();
      }
    }
  }
  // bridges: a plank deck across the stream with a rail on each side, at the middle of the river's bend in that tile
  for (const p of pieces) {
    if (!bridges.has(p.tile) || p.a === p.c || p.b === p.c) continue;
    const at = g.center(p.tile);
    const fx = p.b.x - p.a.x, fy = p.b.y - p.a.y, fl = Math.hypot(fx, fy) || 1;
    const ux = fx / fl, uy = fy / fl; // along the stream
    const nx = -uy, ny = ux; // across it
    const half = p.w * 0.5 + ts * 0.1, deck = ts * 0.085;
    ctx.globalAlpha = p.fade;
    ctx.beginPath();
    ctx.moveTo(at.x - nx * half - ux * deck, at.y - ny * half - uy * deck); ctx.lineTo(at.x + nx * half - ux * deck, at.y + ny * half - uy * deck);
    ctx.lineTo(at.x + nx * half + ux * deck, at.y + ny * half + uy * deck); ctx.lineTo(at.x - nx * half + ux * deck, at.y - ny * half + uy * deck); ctx.closePath();
    ctx.fillStyle = '#b58e5c'; ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.1 * px;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(at.x - nx * half + ux * deck * side, at.y - ny * half + uy * deck * side);
      ctx.quadraticCurveTo(at.x + ux * deck * side * 1.6, at.y + uy * deck * side * 1.6, at.x + nx * half + ux * deck * side, at.y + ny * half + uy * deck * side);
      ctx.stroke();
    }
    ctx.lineWidth = 0.6 * px; ctx.globalAlpha = 0.7 * p.fade;
    for (let j = 1; j < 4; j++) {
      const o = -half + (2 * half * j) / 4;
      ctx.beginPath(); ctx.moveTo(at.x + nx * o - ux * deck * 0.8, at.y + ny * o - uy * deck * 0.8); ctx.lineTo(at.x + nx * o + ux * deck * 0.8, at.y + ny * o + uy * deck * 0.8); ctx.stroke();
    }
  }
  ctx.restore();
}

// ------------------------------------------------------------ watercolour fog

/** A tile washing in: when it starts (ms) and how long the wash takes. */
export interface Wash { tile: number; start: number; dur: number }
export const WASH_MS = 1100;
/** The tiles a new view explores (unknown before, known now), each delayed by how far it lies from land known before,
 *  so the wash spreads outward from what was already drawn. At most `cap` of them; none for another seat or map. */
export function newWashes(g: Grid, prev: PlayerView, v: PlayerView, now: number, cap = 240): Wash[] {
  if (prev.me !== v.me || prev.seed !== v.seed || prev.terrain.length !== v.terrain.length) return [];
  const fresh = new Set<number>();
  for (let i = 0; i < v.terrain.length; i++) if (!prev.terrain[i] && v.terrain[i]) fresh.add(i);
  if (!fresh.size || fresh.size > cap) return [];
  // rings outward from the land known before
  const ring = new Map<number, number>();
  let frontier = [...fresh].filter(i => g.neighbors(i).some(n => !!prev.terrain[n]));
  if (!frontier.length) frontier = [...fresh].slice(0, 1);
  for (const i of frontier) ring.set(i, 0);
  while (frontier.length) {
    const next: number[] = [];
    for (const i of frontier) for (const n of g.neighbors(i)) if (fresh.has(n) && !ring.has(n)) { ring.set(n, ring.get(i)! + 1); next.push(n); }
    frontier = next;
  }
  return [...fresh].map(tile => ({ tile, start: now + Math.min(700, (ring.get(tile) ?? 0) * 140) + seeded(tile * 7 + v.turn).next() * 120, dur: WASH_MS }));
}

/** Draws each tile still washing in: the blank paper over it, with an uneven hole that grows from the middle like
 *  wet pigment spreading, a darker rim of pooled colour along the wet edge, and a soft feathered border. */
export function drawWashes(ctx: CanvasRenderingContext2D, g: Grid, v: PlayerView, washes: Wash[], now: number, px: number, rect: ViewRect, rim: (i: number) => string, mist: boolean) {
  const paper = mist ? '#e8e5dc' : PAPER, ts = g.tileScale();
  ctx.save();
  for (const w of washes) {
    const c = g.center(w.tile);
    if (!inRect(c, rect, ts)) continue;
    const k = Math.max(0, Math.min(1, (now - w.start) / w.dur));
    if (k >= 1) continue;
    const e = 1 - (1 - k) ** 2.2; // the colour runs fast at first, then slows as the paper drinks it
    const poly = g.polygon(w.tile);
    const rng = seeded(w.tile * 53 + v.seed);
    const ph = [rng.next() * 6.28, rng.next() * 6.28, rng.next() * 6.28];
    const ox = c.x + (rng.next() - 0.5) * ts * 0.2, oy = c.y + (rng.next() - 0.5) * ts * 0.2;
    const R = ts * 0.95 * e;
    const blob = (scale: number) => {
      ctx.moveTo(ox + R * scale, oy);
      for (let s = 1; s <= 28; s++) {
        const a = (s / 28) * Math.PI * 2, r = R * scale * (1 + 0.16 * Math.sin(3 * a + ph[0]) + 0.1 * Math.sin(5 * a + ph[1]) + 0.06 * Math.sin(9 * a + ph[2]));
        ctx.lineTo(ox + Math.cos(a) * r, oy + Math.sin(a) * r);
      }
      ctx.closePath();
    };
    ctx.save();
    ctx.beginPath(); ctx.moveTo(poly[0].x, poly[0].y); for (const p of poly.slice(1)) ctx.lineTo(p.x, p.y); ctx.closePath(); ctx.clip();
    // paper outside the wash: solid beyond the feathered edge, half-strength just inside it
    ctx.fillStyle = paper;
    for (const [scale, alpha] of [[1.12, 1], [1, 0.5], [0.9, 0.25]] as const) {
      ctx.beginPath(); ctx.rect(c.x - ts * 2, c.y - ts * 2, ts * 4, ts * 4); if (R > 0) blob(scale);
      ctx.globalAlpha = alpha * (k < 0.85 ? 1 : (1 - k) / 0.15); ctx.fill('evenodd');
    }
    // the wet edge: pigment pooled along the rim, fading as it dries
    if (R > 0) {
      ctx.beginPath(); blob(1.02);
      ctx.strokeStyle = rim(w.tile); ctx.lineWidth = 2.6 * px; ctx.globalAlpha = 0.55 * (1 - k); ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

// ------------------------------------------------------------ the aging map

/** How old the map looks on a turn, from 0 (fresh) to 1 (after about 200 turns), in steps of 5 turns. */
export const ageStage = (turn: number) => Math.min(40, Math.floor(Math.max(0, turn - 1) / 5));
export const AGE_FULL = 40;
/** When each mark of age appears (in turns), and where: folds across the sheet, foxing spots and coffee rings. */
export function agingMarks(seed: number, w: number, h: number) {
  const rng = seeded(seed * 41 + 0xa9e);
  const folds = [
    { at: 15, vertical: true, pos: 0.5 }, { at: 30, vertical: false, pos: 0.5 },
    { at: 60, vertical: true, pos: 0.25 }, { at: 75, vertical: true, pos: 0.75 },
    { at: 110, vertical: false, pos: 0.25 }, { at: 130, vertical: false, pos: 0.75 },
  ].map(f => ({ ...f, pos: f.pos + (rng.next() - 0.5) * 0.03, tilt: (rng.next() - 0.5) * 0.02 }));
  const spots = Array.from({ length: 46 }, (_, k) => ({ at: 8 + Math.round((k / 46) * 190 + rng.next() * 6), x: rng.next() * w, y: rng.next() * h, r: 0.15 + rng.next() * 0.45, n: rng.next() }));
  const rings = [
    { at: 40, x: (0.15 + rng.next() * 0.7) * w, y: (0.15 + rng.next() * 0.7) * h, r: 1.1 + rng.next() * 0.4, arc: Math.PI * 2, from: rng.next() * 6.28 },
    { at: 115, x: (0.1 + rng.next() * 0.8) * w, y: (0.1 + rng.next() * 0.8) * h, r: 1 + rng.next() * 0.4, arc: Math.PI * (1.1 + rng.next() * 0.5), from: rng.next() * 6.28 },
  ];
  return { folds, spots, rings };
}

/** Paints the marks of age a map has gathered by `turn` onto a layer (wpx × hpx pixels, scale S, tile size ts in world
 *  units) that holds the map with `pad` pixels of bare paper round it: the paper browning toward the map's edges, folds
 *  as a shadowed crease with a light ridge beside it (worn where two meet), foxing spots, and coffee rings. Each fades in
 *  over some turns after it first appears, and everything fades out into the bare paper beyond the map. */
export function paintAging(ctx: CanvasRenderingContext2D, wpx: number, hpx: number, pad: number, S: number, ts: number, seed: number, turn: number, mist: boolean) {
  const t = ageStage(turn) * 5 + 1, age = ageStage(turn) / AGE_FULL;
  const brown = mist ? '70,74,82' : '110,72,30', coffee = mist ? '70,60,58' : '118,70,28';
  const grow = (at: number, over = 25) => Math.max(0, Math.min(1, (t - at) / over));
  const iw = wpx - pad * 2, ih = hpx - pad * 2, T = ts * S;
  ctx.save();
  // browning along each edge of the map: strongest at the edge, gone two tiles in, and fading out into the paper beyond
  if (age > 0) {
    const edge = (x0: number, y0: number, x1: number, y1: number) => {
      const g = ctx.createLinearGradient(x0, y0, x1, y1), inner = pad / (pad + T * 2);
      g.addColorStop(0, `rgba(${brown},0)`); g.addColorStop(inner, `rgba(${brown},${0.2 * age})`); g.addColorStop(1, `rgba(${brown},0)`);
      ctx.fillStyle = g;
    };
    const d = pad + T * 2;
    edge(0, 0, d, 0); ctx.fillRect(0, 0, d, hpx);
    edge(wpx, 0, wpx - d, 0); ctx.fillRect(wpx - d, 0, d, hpx);
    edge(0, 0, 0, d); ctx.fillRect(0, 0, wpx, d);
    edge(0, hpx, 0, hpx - d); ctx.fillRect(0, hpx - d, wpx, d);
  }
  const m = agingMarks(seed, iw, ih);
  ctx.translate(pad, pad);
  // foxing: small brown spots, a darker core in a paler halo
  for (const s of m.spots) {
    const k = grow(s.at, 20);
    if (!k) continue;
    const r = T * s.r * (0.6 + 0.4 * k);
    const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
    g.addColorStop(0, `rgba(${brown},${0.3 * k})`); g.addColorStop(0.35, `rgba(${brown},${0.16 * k})`); g.addColorStop(1, `rgba(${brown},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.fill();
    if (s.n < 0.35) { ctx.fillStyle = `rgba(${brown},${0.35 * k})`; ctx.beginPath(); ctx.arc(s.x + r * 0.2, s.y - r * 0.1, Math.max(1, r * 0.12), 0, Math.PI * 2); ctx.fill(); }
  }
  // coffee rings: a faint stain inside and a darker uneven rim where the coffee dried, with a drip or two
  for (const ring of m.rings) {
    const k = grow(ring.at, 10);
    if (!k) continue;
    const R = ring.r * T, rng = seeded(seed + ring.at);
    if (ring.arc >= Math.PI * 2) {
      const g = ctx.createRadialGradient(ring.x, ring.y, 0, ring.x, ring.y, R);
      g.addColorStop(0, `rgba(${coffee},${0.05 * k})`); g.addColorStop(0.9, `rgba(${coffee},${0.09 * k})`); g.addColorStop(1, `rgba(${coffee},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(ring.x, ring.y, R, 0, Math.PI * 2); ctx.fill();
    }
    ctx.lineCap = 'round';
    const steps = 60;
    for (let s = 0; s < steps; s++) {
      const a0 = ring.from + (s / steps) * ring.arc, a1 = ring.from + ((s + 1) / steps) * ring.arc;
      ctx.strokeStyle = `rgba(${coffee},${(0.2 + rng.next() * 0.22) * k})`;
      ctx.lineWidth = T * (0.03 + rng.next() * 0.04);
      ctx.beginPath(); ctx.arc(ring.x, ring.y, R * (1 + (rng.next() - 0.5) * 0.02), a0, a1); ctx.stroke();
    }
    // a second, fainter rim where the cup was set down again a little off
    ctx.strokeStyle = `rgba(${coffee},${0.12 * k})`; ctx.lineWidth = T * 0.025;
    ctx.beginPath(); ctx.arc(ring.x + R * 0.08, ring.y - R * 0.05, R * 0.97, ring.from + 0.6, ring.from + 0.6 + ring.arc * 0.55); ctx.stroke();
    for (let d = 0; d < 3; d++) {
      const a = rng.next() * 6.28, r = R * (1.08 + rng.next() * 0.25);
      ctx.fillStyle = `rgba(${coffee},${0.25 * k})`; ctx.beginPath(); ctx.arc(ring.x + Math.cos(a) * r, ring.y + Math.sin(a) * r, T * (0.02 + rng.next() * 0.03), 0, Math.PI * 2); ctx.fill();
    }
  }
  // folds: a soft shadow along the crease and a light ridge beside it, running out into the paper past the map
  const live = m.folds.filter(f => grow(f.at) > 0);
  for (const f of live) {
    const k = grow(f.at), rng = seeded(seed + f.at * 3);
    const len = f.vertical ? hpx : wpx, inner = pad / len;
    const fadeEnds = (rgb: string, a: number) => {
      const g = f.vertical ? ctx.createLinearGradient(0, -pad, 0, ih + pad) : ctx.createLinearGradient(-pad, 0, iw + pad, 0);
      g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(inner, `rgba(${rgb},${a})`); g.addColorStop(1 - inner, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
      return g;
    };
    const jit = Array.from({ length: 25 }, () => (rng.next() - 0.5) * S * 0.04);
    const line = (off: number) => {
      ctx.beginPath();
      for (let s = 0; s <= 24; s++) {
        const u = s / 24;
        const x = f.vertical ? f.pos * iw + (u - 0.5) * f.tilt * iw + off + jit[s] : -pad + u * wpx;
        const y = f.vertical ? -pad + u * hpx : f.pos * ih + (u - 0.5) * f.tilt * ih + off + jit[s];
        if (s) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
    };
    line(0); ctx.strokeStyle = fadeEnds(brown, 0.2 * k); ctx.lineWidth = S * 0.09; ctx.stroke();
    line(0); ctx.strokeStyle = fadeEnds(brown, 0.3 * k); ctx.lineWidth = S * 0.025; ctx.stroke();
    line(S * 0.06); ctx.strokeStyle = fadeEnds('255,250,236', 0.45 * k); ctx.lineWidth = S * 0.035; ctx.stroke();
  }
  // where two folds cross the paper wears thin: a pale rubbed spot
  for (const a of live.filter(f => f.vertical)) for (const b of live.filter(f => !f.vertical)) {
    const x = a.pos * iw, y = b.pos * ih, r = T * 0.35, k = Math.min(grow(a.at), grow(b.at));
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,250,236,${0.4 * k})`); g.addColorStop(1, 'rgba(255,250,236,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
}
