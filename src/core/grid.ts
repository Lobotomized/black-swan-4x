// Abstract grid. Rules only use neighbors()/distance()/within(); never the shape.
export type GridShape = 'square' | 'hex' | 'tri';
export interface GridSpec { shape: GridShape; width: number; height: number }
export interface Point { x: number; y: number }

const SQRT3 = Math.sqrt(3);

export class Grid {
  readonly shape: GridShape;
  readonly width: number;
  readonly height: number;
  readonly size: number;
  private readonly nbrs: number[][];
  private readonly distCache = new Map<number, Int16Array>();

  constructor(spec: GridSpec) {
    this.shape = spec.shape;
    this.width = spec.width;
    this.height = spec.height;
    this.size = spec.width * spec.height;
    this.nbrs = [];
    for (let id = 0; id < this.size; id++) this.nbrs.push(this.computeNeighbors(id));
  }

  get spec(): GridSpec { return { shape: this.shape, width: this.width, height: this.height }; }

  xy(id: number): [number, number] { return [id % this.width, Math.floor(id / this.width)]; }
  id(x: number, y: number): number { return y * this.width + x; }
  inBounds(x: number, y: number): boolean { return x >= 0 && y >= 0 && x < this.width && y < this.height; }

  private computeNeighbors(id: number): number[] {
    const [x, y] = this.xy(id);
    let offs: [number, number][];
    if (this.shape === 'square') {
      offs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    } else if (this.shape === 'hex') {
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
  center(id: number): Point {
    const [x, y] = this.xy(id);
    if (this.shape === 'square') return { x: x * 1.6 + 0.8, y: y * 1.6 + 0.8 };
    if (this.shape === 'hex') return { x: (x + 0.5 * (y % 2) + 0.5) * SQRT3, y: y * 1.5 + 1 };
    const s = 2.1, h = (s * SQRT3) / 2;
    const up = (x + y) % 2 === 0;
    return { x: (x * s) / 2 + s / 2, y: y * h + (up ? (2 * h) / 3 : h / 3) };
  }

  polygon(id: number): Point[] {
    const [x, y] = this.xy(id);
    if (this.shape === 'square') {
      const x0 = x * 1.6, y0 = y * 1.6;
      return [{ x: x0, y: y0 }, { x: x0 + 1.6, y: y0 }, { x: x0 + 1.6, y: y0 + 1.6 }, { x: x0, y: y0 + 1.6 }];
    }
    if (this.shape === 'hex') {
      const c = this.center(id);
      const pts: Point[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 180) * (60 * i - 30);
        pts.push({ x: c.x + Math.cos(a), y: c.y + Math.sin(a) });
      }
      return pts;
    }
    const s = 2.1, h = (s * SQRT3) / 2;
    const up = (x + y) % 2 === 0;
    const x0 = (x * s) / 2, y0 = y * h;
    return up
      ? [{ x: x0 + s / 2, y: y0 }, { x: x0 + s, y: y0 + h }, { x: x0, y: y0 + h }]
      : [{ x: x0, y: y0 }, { x: x0 + s, y: y0 }, { x: x0 + s / 2, y: y0 + h }];
  }

  /** Size of the drawing in grid units. */
  bounds(): { w: number; h: number } {
    let w = 0, h = 0;
    for (let i = 0; i < this.size; i++) for (const p of this.polygon(i)) { if (p.x > w) w = p.x; if (p.y > h) h = p.y; }
    return { w, h };
  }

  /** Visual scale factor of one tile relative to hex (for sizing glyphs). */
  tileScale(): number { return this.shape === 'tri' ? 0.62 : this.shape === 'square' ? 0.85 : 0.9; }
}
