// Map renderer: a cached terrain layer plus per-frame overlays (borders, cities, units, orders).
import { Grid, type Point } from '../core/grid';
import type { PlayerView, ViewUnit } from '../core/view';
import {
  INK, PAPER_LIGHT, SEPIA, TERRAIN_FILL, drawSigil, drawTerrainGlyph, makePaper, roughLine, roughPolygon, seeded, sigilSpec,
} from './ink';

export interface Camera { x: number; y: number; scale: number } // screen = (world - cam) * scale

interface Anim { from: Point; to: Point; start: number; dur: number }
interface Ghost { unit: ViewUnit; at: Point; start: number; color: string }
interface FloatText { text: string; at: Point; start: number; color: string }

export class MapRenderer {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  grid: Grid | null = null;
  view: PlayerView | null = null;
  cam: Camera = { x: 0, y: 0, scale: 40 };
  private terrainLayer: HTMLCanvasElement | null = null;
  private layerKey = '';
  private readonly LAYER_SCALE = 44; // px per grid unit in cached layer
  private paper: HTMLCanvasElement | null = null;
  private anims = new Map<number, Anim>();
  private ghosts: Ghost[] = [];
  private floats: FloatText[] = [];
  selectedUnit: number | null = null;
  selectedCity: number | null = null;
  plannedPaths = new Map<number, number[]>();
  reachable = new Set<number>();
  hoverTile: number | null = null;
  private dpr = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
  }

  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.paper = makePaper(Math.min(2048, this.canvas.width), Math.min(2048, this.canvas.height));
  }

  setView(v: PlayerView, animate: boolean) {
    const prev = this.view;
    if (!this.grid || this.grid.shape !== v.grid.shape || this.grid.width !== v.grid.width || this.grid.height !== v.grid.height) {
      this.grid = new Grid(v.grid);
      this.edgeCache.clear();
      this.fit();
    }
    const now = performance.now();
    if (animate && prev && prev.me === v.me) {
      const g = this.grid;
      const newIds = new Set(v.units.map(u => u.id));
      for (const u of v.units) {
        const old = prev.units.find(o => o.id === u.id);
        if (old && old.tile !== u.tile) this.anims.set(u.id, { from: g.center(old.tile), to: g.center(u.tile), start: now, dur: 450 });
      }
      for (const old of prev.units) {
        if (newIds.has(old.id)) continue;
        // vanished: died, or simply out of sight. Only ghost if the tile is still visible.
        if (v.visible[old.tile]) this.ghosts.push({ unit: old, at: g.center(old.tile), start: now, color: v.players[old.owner].color });
      }
      for (const e of v.events) {
        if (e.tile === undefined || !v.visible[e.tile]) continue;
        if (e.kind === 'combat' || e.kind === 'siege') {
          const d = e.data as { ra?: number; rb?: number } | undefined;
          const txt = e.kind === 'siege' ? '⚔ siege' : d?.ra !== undefined ? `⚔ ${d.ra} vs ${d.rb}` : '⚔';
          this.floats.push({ text: txt, at: g.center(e.tile), start: now + 350, color: '#8c2b1e' });
        }
        if (e.kind === 'city') this.floats.push({ text: '✦ new city', at: g.center(e.tile), start: now, color: INK });
      }
    }
    this.view = v;
  }

  fit() {
    if (!this.grid) return;
    const b = this.grid.bounds();
    const w = this.canvas.width / this.dpr, h = this.canvas.height / this.dpr;
    const scale = Math.min(w / (b.w + 1), h / (b.h + 1));
    this.cam = { scale, x: -(w / scale - b.w) / 2, y: -(h / scale - b.h) / 2 };
  }

  toWorld(sx: number, sy: number): Point { return { x: sx / this.cam.scale + this.cam.x, y: sy / this.cam.scale + this.cam.y }; }
  toScreen(p: Point): Point { return { x: (p.x - this.cam.x) * this.cam.scale, y: (p.y - this.cam.y) * this.cam.scale }; }

  tileAt(sx: number, sy: number): number | null {
    if (!this.grid) return null;
    const w = this.toWorld(sx, sy);
    let best: number | null = null, bd = 1e9;
    for (let i = 0; i < this.grid.size; i++) {
      const c = this.grid.center(i);
      const d = (c.x - w.x) ** 2 + (c.y - w.y) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    if (best === null) return null;
    return pointInPoly(w, this.grid.polygon(best)) || bd < 0.5 ? best : null;
  }

  zoomAt(sx: number, sy: number, factor: number) {
    const before = this.toWorld(sx, sy);
    this.cam.scale = Math.max(12, Math.min(160, this.cam.scale * factor));
    const after = this.toWorld(sx, sy);
    this.cam.x += before.x - after.x;
    this.cam.y += before.y - after.y;
  }

  pan(dx: number, dy: number) { this.cam.x -= dx / this.cam.scale; this.cam.y -= dy / this.cam.scale; }

  centerOn(tile: number) {
    if (!this.grid) return;
    const c = this.grid.center(tile);
    const w = this.canvas.width / this.dpr, h = this.canvas.height / this.dpr;
    this.cam.x = c.x - w / 2 / this.cam.scale;
    this.cam.y = c.y - h / 2 / this.cam.scale;
  }

  // ------------------------------------------------------------ terrain layer

  private buildTerrainLayer() {
    const v = this.view!, g = this.grid!;
    const key = v.terrain.map(t => (t ? t[0] : '_')).join('') + '|' + v.visible.map(b => (b ? 1 : 0)).join('') + v.me;
    if (key === this.layerKey && this.terrainLayer) return;
    this.layerKey = key;
    const b = g.bounds();
    const S = this.LAYER_SCALE;
    const c = this.terrainLayer ?? document.createElement('canvas');
    c.width = Math.ceil((b.w + 0.5) * S); c.height = Math.ceil((b.h + 0.5) * S);
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    const ts = g.tileScale() * S;
    for (let i = 0; i < g.size; i++) {
      const t = v.terrain[i];
      const poly = g.polygon(i).map(p => ({ x: p.x * S, y: p.y * S }));
      const rng = seeded(i * 31 + v.seed);
      if (!t) {
        ctx.setLineDash([2, 5]);
        roughPolygon(ctx, poly, rng, 0);
        ctx.strokeStyle = SEPIA; ctx.globalAlpha = 0.35; ctx.lineWidth = 0.8; ctx.stroke();
        ctx.setLineDash([]); ctx.globalAlpha = 1;
        continue;
      }
      roughPolygon(ctx, poly, rng, S * 0.035);
      ctx.fillStyle = TERRAIN_FILL[t]; ctx.globalAlpha = 0.95; ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = INK; ctx.lineWidth = 1.1; ctx.stroke();
      const cc = g.center(i);
      drawTerrainGlyph(ctx, t, { x: cc.x * S, y: cc.y * S }, ts, rng);
      if (!v.visible[i]) {
        // remembered but not currently seen: sepia wash with hatching
        roughPolygon(ctx, poly, seeded(i), 0);
        ctx.fillStyle = 'rgba(120, 90, 50, 0.22)'; ctx.fill();
      }
    }
    // Terra incognita label over the biggest unexplored area
    const unknown = [...Array(g.size).keys()].filter(i => !v.terrain[i]);
    if (unknown.length > g.size * 0.15) {
      // place the label on the unknown tile farthest from anything explored
      const known = [...Array(g.size).keys()].filter(i => v.terrain[i]);
      let best = unknown[0], bd = -1;
      for (const i of unknown) { const d = Math.min(...known.map(k => g.distance(i, k))); if (d > bd) { bd = d; best = i; } }
      const bc = g.center(best);
      const cx = bc.x * S, cy = bc.y * S;
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(-0.25);
      ctx.font = `italic ${Math.round(S * 0.7)}px Georgia, serif`;
      ctx.fillStyle = SEPIA; ctx.globalAlpha = 0.55; ctx.textAlign = 'center';
      ctx.fillText('Terra Incognita', 0, 0);
      ctx.restore();
    }
    this.terrainLayer = c;
  }

  // ------------------------------------------------------------ frame

  draw(now: number) {
    const ctx = this.ctx;
    const W = this.canvas.width, H = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.paper) ctx.drawImage(this.paper, 0, 0, W, H); else { ctx.fillStyle = '#eadcb8'; ctx.fillRect(0, 0, W, H); }
    if (!this.view || !this.grid) return;
    this.buildTerrainLayer();
    const s = this.cam.scale * this.dpr;
    ctx.setTransform(s, 0, 0, s, -this.cam.x * s, -this.cam.y * s);
    const S = this.LAYER_SCALE;
    ctx.drawImage(this.terrainLayer!, 0, 0, this.terrainLayer!.width / S, this.terrainLayer!.height / S);

    const v = this.view, g = this.grid;
    const unitScale = g.tileScale();
    // world units → px: lineWidth in world units
    const px = 1 / this.cam.scale;

    // territory borders
    const cityOwner = new Map(v.cities.map(c => [c.id, c.owner]));
    ctx.setLineDash([7 * px, 4 * px]);
    ctx.lineWidth = 2.2 * px;
    for (let i = 0; i < g.size; i++) {
      const cid = v.owner[i];
      if (cid < 0) continue;
      const owner = cityOwner.get(cid);
      if (owner === undefined) continue;
      const poly = g.polygon(i);
      const ctr = g.center(i);
      ctx.strokeStyle = v.players[owner].color;
      ctx.globalAlpha = 0.85;
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k], b = poly[(k + 1) % poly.length];
        // neighbor across this edge
        const nb = this.edgeNeighbor(i, k);
        const nbOwner = nb === undefined ? undefined : cityOwner.get(v.owner[nb]);
        if (nbOwner === owner) continue;
        const ins = 0;
        ctx.beginPath();
        ctx.moveTo(a.x + (ctr.x - a.x) * ins, a.y + (ctr.y - a.y) * ins);
        ctx.lineTo(b.x + (ctr.x - b.x) * ins, b.y + (ctr.y - b.y) * ins);
        ctx.stroke();
      }
    }
    ctx.setLineDash([]); ctx.globalAlpha = 1;

    // reachable tiles + hover
    if (this.reachable.size) {
      ctx.fillStyle = 'rgba(140, 43, 30, 0.10)';
      for (const t of this.reachable) { ctx.beginPath(); polyPath(ctx, g.polygon(t)); ctx.fill(); }
    }
    if (this.hoverTile !== null) {
      ctx.beginPath(); polyPath(ctx, g.polygon(this.hoverTile));
      ctx.strokeStyle = INK; ctx.lineWidth = 2 * px; ctx.globalAlpha = 0.5; ctx.stroke(); ctx.globalAlpha = 1;
    }

    // cities
    for (const c of v.cities) this.drawCity(c, v.players[c.owner].color, unitScale, px, c.id === this.selectedCity);

    // planned paths
    for (const [uid, path] of this.plannedPaths) {
      const u = v.units.find(x => x.id === uid);
      if (!u || !path.length) continue;
      const pts = [g.center(u.tile), ...path.map(t => g.center(t))];
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
      ctx.setLineDash([2 * px, 5 * px]); ctx.lineCap = 'round';
      ctx.strokeStyle = v.players[u.owner].color; ctx.lineWidth = 2.2 * px; ctx.stroke(); ctx.setLineDash([]);
      const a = pts[pts.length - 2], b = pts[pts.length - 1];
      const ang = Math.atan2(b.y - a.y, b.x - a.x), L = 0.22;
      ctx.beginPath();
      ctx.moveTo(b.x - Math.cos(ang - 0.5) * L, b.y - Math.sin(ang - 0.5) * L); ctx.lineTo(b.x, b.y);
      ctx.lineTo(b.x - Math.cos(ang + 0.5) * L, b.y - Math.sin(ang + 0.5) * L);
      ctx.stroke();
    }

    // units
    for (const u of v.units) {
      let at = g.center(u.tile);
      const an = this.anims.get(u.id);
      if (an) {
        const t = Math.min(1, (now - an.start) / an.dur);
        const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
        at = { x: an.from.x + (an.to.x - an.from.x) * e, y: an.from.y + (an.to.y - an.from.y) * e };
        if (t >= 1) this.anims.delete(u.id);
      }
      const type = v.unitTypes[u.type];
      if (!type) continue;
      const r = 0.36 * unitScale;
      if (u.id === this.selectedUnit) {
        ctx.beginPath(); ctx.arc(at.x, at.y, r * 1.85, 0, Math.PI * 2);
        ctx.strokeStyle = INK; ctx.lineWidth = 1.5 * px; ctx.setLineDash([3 * px, 3 * px]); ctx.stroke(); ctx.setLineDash([]);
      }
      drawSigil(ctx, { x: at.x, y: at.y - r * 0.15 }, r, sigilSpec({ ...type, attack: u.attack, defense: u.defense, movement: u.movement }), v.players[u.owner].color);
      if (!u.mine && (u.attack.some(f => !f) || u.defense.some(f => !f))) {
        ctx.font = `bold ${r * 0.9}px Georgia, serif`; ctx.fillStyle = v.players[u.owner].color;
        ctx.fillText('?', at.x + r * 1.05, at.y - r * 0.9);
      }
      if (u.shield) { ctx.beginPath(); ctx.arc(at.x, at.y - r * 0.15, r * 1.25, 0, Math.PI * 2); ctx.strokeStyle = '#8a7a3a'; ctx.lineWidth = 1.4 * px; ctx.stroke(); }
      if (u.mine && u.ponder) {
        ctx.font = `${r * 0.8}px Georgia, serif`; ctx.fillStyle = INK; ctx.fillText('∴', at.x - r * 1.6, at.y - r * 0.8);
      }
    }

    // ghosts of fallen units
    this.ghosts = this.ghosts.filter(gh => now - gh.start < 900);
    for (const gh of this.ghosts) {
      const t = (now - gh.start) / 900;
      const type = v.unitTypes[gh.unit.type];
      if (type) drawSigil(ctx, gh.at, 0.36 * unitScale, sigilSpec({ ...type, attack: gh.unit.attack, defense: gh.unit.defense, movement: gh.unit.movement }), gh.color, 1 - t);
      const r = 0.4 * unitScale;
      ctx.beginPath(); ctx.moveTo(gh.at.x - r, gh.at.y - r); ctx.lineTo(gh.at.x + r, gh.at.y + r); ctx.moveTo(gh.at.x + r, gh.at.y - r); ctx.lineTo(gh.at.x - r, gh.at.y + r);
      ctx.strokeStyle = '#8c2b1e'; ctx.lineWidth = 3 * px; ctx.globalAlpha = 1 - t; ctx.stroke(); ctx.globalAlpha = 1;
    }

    // floating notes
    this.floats = this.floats.filter(f => now - f.start < 1800);
    for (const f of this.floats) {
      const t = (now - f.start) / 1800;
      if (t < 0) continue;
      ctx.font = `italic ${14 * px}px Georgia, serif`; ctx.textAlign = 'center';
      ctx.globalAlpha = t < 0.8 ? 1 : (1 - t) * 5;
      ctx.lineWidth = 3 * px; ctx.strokeStyle = PAPER_LIGHT; ctx.strokeText(f.text, f.at.x, f.at.y - 0.6 - t * 0.5);
      ctx.fillStyle = f.color; ctx.fillText(f.text, f.at.x, f.at.y - 0.6 - t * 0.5);
      ctx.globalAlpha = 1; ctx.textAlign = 'start';
    }
  }

  private edgeCache = new Map<string, number | undefined>();
  /** The tile sharing edge k of tile i (both endpoints), if any. */
  private edgeNeighbor(i: number, k: number): number | undefined {
    const key = `${i}:${k}`;
    if (this.edgeCache.has(key)) return this.edgeCache.get(key);
    const g = this.grid!;
    const poly = g.polygon(i);
    const a = poly[k], b = poly[(k + 1) % poly.length];
    const near = (p: Point, q: Point) => Math.abs(p.x - q.x) < 1e-3 && Math.abs(p.y - q.y) < 1e-3;
    const nb = g.neighbors(i).find(n => { const pp = g.polygon(n); return pp.some(p => near(p, a)) && pp.some(p => near(p, b)); });
    this.edgeCache.set(key, nb);
    return nb;
  }

  get animating(): boolean { return this.anims.size > 0 || this.ghosts.length > 0 || this.floats.length > 0; }

  private drawCity(c: PlayerView['cities'][number], color: string, sc: number, px: number, selected: boolean) {
    const ctx = this.ctx;
    const g = this.grid!;
    const p = g.center(c.tile);
    const r = 0.42 * sc;
    const rng = seeded(c.id * 13);
    ctx.save();
    ctx.lineWidth = 1.6 * px; ctx.strokeStyle = INK;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fillStyle = '#efe4c6'; ctx.fill(); ctx.stroke();
    // crenellations
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.save(); ctx.translate(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r); ctx.rotate(a);
      ctx.fillStyle = '#efe4c6'; ctx.fillRect(-r * 0.12, -r * 0.12, r * 0.24, r * 0.24);
      ctx.lineWidth = 1 * px; ctx.strokeRect(-r * 0.12, -r * 0.12, r * 0.24, r * 0.24);
      ctx.restore();
    }
    // roofs
    const n = 3 + Math.min(3, c.buildings.length);
    for (let i = 0; i < n; i++) {
      const a = rng.next() * Math.PI * 2, d = rng.next() * r * 0.45;
      const x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d, w = r * 0.18;
      ctx.fillStyle = '#e3d3aa'; ctx.fillRect(x - w, y - w * 0.4, w * 2, w * 1.5);
      ctx.lineWidth = 0.8 * px; ctx.strokeRect(x - w, y - w * 0.4, w * 2, w * 1.5);
      ctx.beginPath(); ctx.moveTo(x - w * 1.2, y - w * 0.4); ctx.lineTo(x, y - w * 1.6); ctx.lineTo(x + w * 1.2, y - w * 0.4); ctx.closePath();
      ctx.fillStyle = color; ctx.fill(); ctx.stroke();
    }
    if (c.capital) {
      ctx.beginPath(); ctx.moveTo(p.x, p.y - r * 0.3); ctx.lineTo(p.x, p.y - r * 1.6); ctx.lineWidth = 1.4 * px; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x, p.y - r * 1.6); ctx.lineTo(p.x + r * 0.7, p.y - r * 1.38); ctx.lineTo(p.x, p.y - r * 1.15); ctx.closePath();
      ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 1 * px; ctx.stroke();
    }
    if (selected) { ctx.beginPath(); ctx.arc(p.x, p.y, r * 1.55, 0, Math.PI * 2); ctx.setLineDash([3 * px, 3 * px]); ctx.stroke(); ctx.setLineDash([]); }
    // name scroll
    const fs = Math.max(11, Math.min(16, 13 * this.cam.scale / 40)) * px;
    ctx.font = `italic ${fs}px Georgia, serif`;
    const tw = ctx.measureText(c.name).width + fs * 1.6;
    const y = p.y + r * 1.25, h = fs * 1.45;
    ctx.beginPath();
    ctx.moveTo(p.x - tw / 2, y); ctx.lineTo(p.x + tw / 2, y); ctx.lineTo(p.x + tw / 2 - h * 0.35, y + h / 2); ctx.lineTo(p.x + tw / 2, y + h);
    ctx.lineTo(p.x - tw / 2, y + h); ctx.lineTo(p.x - tw / 2 + h * 0.35, y + h / 2); ctx.closePath();
    ctx.fillStyle = PAPER_LIGHT; ctx.fill(); ctx.lineWidth = 1 * px; ctx.strokeStyle = INK; ctx.stroke();
    ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.fillText(c.name, p.x, y + h * 0.72); ctx.textAlign = 'start';
    ctx.restore();
    void roughLine;
  }
}

function polyPath(ctx: CanvasRenderingContext2D, pts: Point[]) {
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function pointInPoly(p: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
