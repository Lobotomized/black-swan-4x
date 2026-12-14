// Abstract grid. Rules only use neighbors()/distance()/within(); never the shape.
export type GridShape = 'square' | 'hex' | 'tri' | 'pent' | 'hept' | 'oct';
/** Every grid shape, in the order a Random grid picks from. */
export const GRID_SHAPES: readonly GridShape[] = ['square', 'hex', 'tri', 'pent', 'hept', 'oct'];
/**
 * A grid of width × height cells, once per plane. Two worlds: a second plane drawn beside the first, its tiles
 * numbered after the first plane's; the only ways between them are portals (pairs of tiles that are neighbours).
 */
export interface GridSpec { shape: GridShape; width: number; height: number; planes?: number; portals?: [number, number][] }
export interface Point { x: number; y: number }

const SQRT3 = Math.sqrt(3);
// Cairo pentagonal tiling: equal-sided pentagons when 3s² + 2s − 2 = 0
const CAIRO_S = (-2 + Math.sqrt(28)) / 6;
const CAIRO_K = 1.12;
// octagons: a square grid of side OCT, corners cut; the small diamond gaps join diagonal neighbors
const OCT = 1.65, OCT_CUT = OCT / (2 + Math.SQRT2);
// heptagons: hexes whose east-west edge (between columns 2k and 2k+1) is bent into the odd tile
const HEPT_BEND = 0.4;
const CAIRO_K_UNUSED = 0; // scale so a pentagon covers about as much ground as a hex

/**
 * Pentagons of the Cairo tiling. A checkerboard of 2x2 cells, each split by a short segment
 * (horizontal on even cells, vertical on odd ones). Every pentagon straddles the side shared by
 * two cells: tile (x, y) with x = 2i + k is the top side of cell (i, y) when k = 0, its right side when k = 1.
 */
function cairoPolygon(x: number, y: number): Point[] {
  const s = CAIRO_S;
  const i = Math.floor(x / 2), k = x % 2;
  type Side = 'top' | 'bottom' | 'left' | 'right';
  // points strictly between the side's two corners, ordered from the first corner to the second
  const between = (ci: number, cj: number, side: Side): Point[] => {
    const cx = 2 * ci + 1, cy = 2 * cj + 1, horiz = (ci + cj) % 2 === 0;
    const L = { x: cx - s, y: cy }, R = { x: cx + s, y: cy }, B = { x: cx, y: cy - s }, T = { x: cx, y: cy + s };
    // corners: top/bottom go left -> right, left/right go low y -> high y
    if (side === 'top') return horiz ? [L, R] : [T];
    if (side === 'bottom') return horiz ? [L, R] : [B];
    if (side === 'left') return horiz ? [L] : [B, T];
    return horiz ? [R] : [B, T];
  };
  let pts: Point[];
  if (k === 0) {
    // between cell (i, y) below and (i, y + 1) above; corners (2i, 2y+2) and (2i+2, 2y+2)
    const c1 = { x: 2 * i, y: 2 * y + 2 }, c2 = { x: 2 * i + 2, y: 2 * y + 2 };
    pts = [c1, ...between(i, y, 'top'), c2, ...between(i, y + 1, 'bottom').reverse()];
  } else {
    // between cell (i, y) and (i + 1, y); corners (2i+2, 2y) and (2i+2, 2y+2)
    const c1 = { x: 2 * i + 2, y: 2 * y }, c2 = { x: 2 * i + 2, y: 2 * y + 2 };
    pts = [c1, ...between(i, y, 'right'), c2, ...between(i + 1, y, 'left').reverse()];
  }
  return pts.map(p => ({ x: p.x * CAIRO_K, y: p.y * CAIRO_K }));
}

export class Grid {
  readonly shape: GridShape;
  readonly width: number;
  readonly height: number;
  readonly size: number;
  /** tiles per plane (= size with one world) */
  readonly cells: number;
  readonly planes: number;
  readonly portals: [number, number][];
  private readonly nbrs: number[][];
  private planeDx = -1;
  private readonly distCache = new Map<number, Int16Array>();

  constructor(spec: GridSpec) {
    this.shape = spec.shape;
    this.width = spec.width;
    this.height = spec.height;
    this.cells = spec.width * spec.height;
    this.planes = Math.max(1, spec.planes ?? 1);
    this.portals = spec.portals ?? [];
    this.size = this.cells * this.planes;
    const base: number[][] = [];
    if (this.shape === 'pent') base.push(...this.sharedEdgeNeighbors());
    else for (let id = 0; id < this.cells; id++) base.push(this.computeNeighbors(id));
    this.nbrs = [];
    for (let p = 0; p < this.planes; p++) for (const ns of base) this.nbrs.push(ns.map(n => n + p * this.cells));
    for (const [a, b] of this.portals) { this.nbrs[a] = [...this.nbrs[a], b]; this.nbrs[b] = [...this.nbrs[b], a]; }
  }

  get spec(): GridSpec { return { shape: this.shape, width: this.width, height: this.height, ...(this.planes > 1 ? { planes: this.planes, portals: this.portals } : {}) }; }

  /** Which world a tile is in (0 = the first). */
  plane(id: number): number { return Math.floor(id / this.cells); }
  /** The other end of a portal, if this tile is one. */
  portalOf(id: number): number | undefined { for (const [a, b] of this.portals) { if (a === id) return b; if (b === id) return a; } return undefined; }

  xy(id: number): [number, number] { const c = id % this.cells; return [c % this.width, Math.floor(c / this.width)]; }
  id(x: number, y: number): number { return y * this.width + x; }
  inBounds(x: number, y: number): boolean { return x >= 0 && y >= 0 && x < this.width && y < this.height; }

  private computeNeighbors(id: number): number[] {
    const [x, y] = this.xy(id);
    let offs: [number, number][];
    if (this.shape === 'square') {
      offs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    } else if (this.shape === 'oct') {
      offs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    } else if (this.shape === 'hex' || this.shape === 'hept') {
      // pointy-top, odd rows shifted right
      offs = y % 2
        ? [[1, 0], [-1, 0], [0, -1], [1, -1], [0, 1], [1, 1]]
        : [[1, 0], [-1, 0], [-1, -1], [0, -1], [-1, 1], [0, 1]];
    } else {
      const up = (x + y) % 2 === 0;
      offs = [[1, 0], [-1, 0], up ? [0, 1] : [0, -1]];
    }
    const out: number[] = [];
    for (const [dx, dy] of offs) {
      const nx = x + dx, ny = y + dy;
      if (this.inBounds(nx, ny)) out.push(this.id(nx, ny));
    }
    return out;
  }

  /** Neighbors are tiles sharing a whole edge (two corners). */
  private sharedEdgeNeighbors(): number[][] {
    const key = (p: Point) => `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)}`;
    const at = new Map<string, number[]>();
    for (let id = 0; id < this.cells; id++) for (const p of this.polygon(id)) { const k = key(p); (at.get(k) ?? at.set(k, []).get(k)!).push(id); }
    return Array.from({ length: this.cells }, (_, id) => {
      const count = new Map<number, number>();
      for (const p of this.polygon(id)) for (const o of at.get(key(p))!) if (o !== id) count.set(o, (count.get(o) ?? 0) + 1);
      return [...count].filter(([, n]) => n >= 2).map(([o]) => o).sort((a, b) => a - b);
    });
  }

  neighbors(id: number): readonly number[] { return this.nbrs[id]; }

  isAdjacent(a: number, b: number): boolean { return this.nbrs[a].includes(b); }

  /** Graph distance in steps (ignores terrain). */
  distance(a: number, b: number): number {
    let row = this.distCache.get(a);
    if (!row) {
      row = new Int16Array(this.size).fill(-1);
      row[a] = 0;
      const q = [a];
      for (let i = 0; i < q.length; i++) {
        const c = q[i];
        for (const n of this.nbrs[c]) if (row[n] < 0) { row[n] = row[c] + 1; q.push(n); }
      }
      this.distCache.set(a, row);
    }
    return row[b];
  }

  within(id: number, r: number): number[] {
    const out: number[] = [];
    const seen = new Set([id]);
    let frontier = [id];
    out.push(id);
    for (let d = 0; d < r; d++) {
      const next: number[] = [];
      for (const c of frontier) for (const n of this.nbrs[c]) if (!seen.has(n)) { seen.add(n); next.push(n); out.push(n); }
      frontier = next;
    }
    return out;
  }

  /** Shortest path (list of tiles excluding start) through tiles allowed by `passable`. */
  path(from: number, to: number, passable: (id: number) => boolean, maxLen = 999): number[] | null {
    if (from === to) return [];
    const prev = new Map<number, number>([[from, -1]]);
    let frontier = [from];
    for (let d = 0; d < maxLen && frontier.length; d++) {
      const next: number[] = [];
      for (const c of frontier) {
        for (const n of this.nbrs[c]) {
          if (prev.has(n)) continue;
          if (n !== to && !passable(n)) continue;
          prev.set(n, c);
          if (n === to) {
            const p = [n];
            let k = c;
            while (k !== from) { p.push(k); k = prev.get(k)!; }
            return p.reverse();
          }
          next.push(n);
        }
      }
      frontier = next;
    }
    return null;
  }

  // ---------- geometry for rendering (unit = tile "radius" 1) ----------
  /** Size of one world's drawing (the first plane). */
  planeBounds(): { w: number; h: number } {
    let w = 0, h = 0;
    for (let i = 0; i < this.cells; i++) for (const p of this.basePolygon(i)) { if (p.x > w) w = p.x; if (p.y > h) h = p.y; }
    return { w, h };
  }
  /** How far right each further plane is drawn. */
  dx(): number {
    if (this.planeDx < 0) { let w = 0; for (let i = 0; i < this.cells; i++) for (const p of this.basePolygon(i)) if (p.x > w) w = p.x; this.planeDx = w + 3; }
    return this.planeDx;
  }
  center(id: number): Point {
    const c = this.baseCenter(id % this.cells), p = this.plane(id);
    return p ? { x: c.x + p * this.dx(), y: c.y } : c;
  }
  polygon(id: number): Point[] {
    const pts = this.basePolygon(id % this.cells), p = this.plane(id);
    if (!p) return pts;
    const d = p * this.dx();
    return pts.map(q => ({ x: q.x + d, y: q.y }));
  }
  private baseCenter(id: number): Point {
    const [x, y] = this.xy(id);
    if (this.shape === 'pent') { const p = cairoPolygon(x, y); return { x: p.reduce((a, q) => a + q.x, 0) / p.length, y: p.reduce((a, q) => a + q.y, 0) / p.length }; }
    if (this.shape === 'square') return { x: x * 1.6 + 0.8, y: y * 1.6 + 0.8 };
    if (this.shape === 'hex' || this.shape === 'hept') return { x: (x + 0.5 * (y % 2) + 0.5) * SQRT3, y: y * 1.5 + 1 };
    if (this.shape === 'oct') return { x: x * OCT + OCT / 2, y: y * OCT + OCT / 2 };
    const s = 2.1, h = (s * SQRT3) / 2;
    const up = (x + y) % 2 === 0;
    return { x: (x * s) / 2 + s / 2, y: y * h + (up ? (2 * h) / 3 : h / 3) };
  }

  private basePolygon(id: number): Point[] {
    const [x, y] = this.xy(id);
    if (this.shape === 'pent') return cairoPolygon(x, y);
    if (this.shape === 'square') {
      const x0 = x * 1.6, y0 = y * 1.6;
      return [{ x: x0, y: y0 }, { x: x0 + 1.6, y: y0 }, { x: x0 + 1.6, y: y0 + 1.6 }, { x: x0, y: y0 + 1.6 }];
    }
    if (this.shape === 'hex' || this.shape === 'hept') {
      const c = this.baseCenter(id);
      const pts: Point[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 180) * (60 * i - 30);
        pts.push({ x: c.x + Math.cos(a), y: c.y + Math.sin(a) });
      }
      if (this.shape === 'hept') {
        // the seventh corner: even columns bulge east, odd columns take the dent on their west side
        const h = SQRT3 / 2;
        if (x % 2 === 0) pts.splice(1, 0, { x: c.x + h + HEPT_BEND, y: c.y });
        else pts.splice(4, 0, { x: c.x - h + HEPT_BEND, y: c.y });
      }
      return pts;
    }
    if (this.shape === 'oct') {
      const x0 = x * OCT, y0 = y * OCT, k = OCT_CUT, e = OCT;
      return [{ x: x0 + k, y: y0 }, { x: x0 + e - k, y: y0 }, { x: x0 + e, y: y0 + k }, { x: x0 + e, y: y0 + e - k },
        { x: x0 + e - k, y: y0 + e }, { x: x0 + k, y: y0 + e }, { x: x0, y: y0 + e - k }, { x: x0, y: y0 + k }];
    }
    const s = 2.1, h = (s * SQRT3) / 2;
    const up = (x + y) % 2 === 0;
    const x0 = (x * s) / 2, y0 = y * h;
    return up
      ? [{ x: x0 + s / 2, y: y0 }, { x: x0 + s, y: y0 + h }, { x: x0, y: y0 + h }]
      : [{ x: x0, y: y0 }, { x: x0 + s, y: y0 }, { x: x0 + s / 2, y: y0 + h }];
  }

  /** Octagon maps only: the small diamonds between four octagons, with those four tiles. */
  gaps(): { poly: Point[]; tiles: number[] }[] {
    if (this.shape !== 'oct') return [];
    const out: { poly: Point[]; tiles: number[] }[] = [];
    const k = OCT_CUT;
    for (let p = 0; p < this.planes; p++) for (let y = 1; y < this.height; y++) for (let x = 1; x < this.width; x++) {
      const cx = x * OCT + (p ? p * this.dx() : 0), cy = y * OCT, o = p * this.cells;
      out.push({ poly: [{ x: cx, y: cy - k }, { x: cx + k, y: cy }, { x: cx, y: cy + k }, { x: cx - k, y: cy }],
        tiles: [this.id(x - 1, y - 1) + o, this.id(x, y - 1) + o, this.id(x - 1, y) + o, this.id(x, y) + o] });
    }
    return out;
  }

  /** Size of the drawing in grid units. */
  bounds(): { w: number; h: number } {
    let w = 0, h = 0;
    for (let i = 0; i < this.size; i++) for (const p of this.polygon(i)) { if (p.x > w) w = p.x; if (p.y > h) h = p.y; }
    return { w, h };
  }

  /** Visual scale factor of one tile relative to hex (for sizing glyphs). */
  tileScale(): number { return this.shape === 'tri' ? 0.62 : this.shape === 'square' ? 0.85 : this.shape === 'pent' ? 0.8 : this.shape === 'oct' ? 0.85 : 0.9; }
}
