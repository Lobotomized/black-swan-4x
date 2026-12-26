// Small tools for the hand-drawn figures (moreFigures.ts, spellSigns.ts): shapes as SVG paths in a 24 x 24 box, each its
// own layer, filled in ink or cut out in the paper behind.
import type { Material } from './pictures/paint';

/** `m` (what it is made of) and `back` (drawn behind the rest) only matter where a picture is shown in colour: pictures/paint.ts. */
export type Layer = { d: string; paper?: boolean; evenodd?: boolean; m?: Material; back?: boolean };
type Shape = string | string[];

const r = (n: number) => +n.toFixed(2);
export const ink = (...shapes: Shape[]): Layer[] => shapes.flat().map(d => ({ d }));
/** In ink, and of one material where it is shown in colour. */
export const of = (m: Material, ...shapes: Shape[]): Layer[] => shapes.flat().map(d => ({ d, m }));
export const cut = (...shapes: Shape[]): Layer[] => shapes.flat().map(d => ({ d, paper: true }));
/** With holes where its parts overlap. */
export const holed = (...parts: string[]): Layer[] => [{ d: parts.join(''), evenodd: true }];

export const poly = (...xy: number[]) => `M${xy.map(r).join(' ')}Z`;
export const oval = (x: number, y: number, w: number, h = w) => `M${r(x - w)} ${r(y)}a${w} ${h} 0 1 0 ${2 * w} 0a${w} ${h} 0 1 0 ${-2 * w} 0Z`;
/** An oval turned by `deg`. */
export function tilted(x: number, y: number, w: number, h: number, deg: number): string {
  const t = deg * Math.PI / 180, xy: number[] = [];
  for (let i = 0; i < 28; i++) { const a = i / 14 * Math.PI, px = w * Math.cos(a), py = h * Math.sin(a); xy.push(x + px * Math.cos(t) - py * Math.sin(t), y + px * Math.sin(t) + py * Math.cos(t)); }
  return poly(...xy);
}
export function star(x: number, y: number, radius: number, points: number, inner = 0.45): string {
  const xy: number[] = [];
  for (let i = 0; i < points * 2; i++) { const a = Math.PI * (i / points - 0.5), q = i % 2 ? radius * inner : radius; xy.push(x + q * Math.cos(a), y + q * Math.sin(a)); }
  return poly(...xy);
}
/** A straight bar `w` thick. */
export function bar(x1: number, y1: number, x2: number, y2: number, w: number): string {
  const l = Math.hypot(x2 - x1, y2 - y1) || 1, nx = (y1 - y2) / l * w / 2, ny = (x2 - x1) / l * w / 2;
  return poly(x1 + nx, y1 + ny, x2 + nx, y2 + ny, x2 - nx, y2 - ny, x1 - nx, y1 - ny);
}
/** Bars from point to point with round joints. */
export function tube(xy: number[], w: number): string[] {
  const out = [oval(xy[0], xy[1], w / 2)];
  for (let i = 2; i < xy.length; i += 2) out.push(bar(xy[i - 2], xy[i - 1], xy[i], xy[i + 1], w), oval(xy[i], xy[i + 1], w / 2));
  return out;
}
function ribbon(at: (t: number) => [number, number], w0: number, w1: number, steps: number): string {
  const a: number[] = [], b: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, [x, y] = at(t), [x0, y0] = at(Math.max(0, t - 0.01)), [x1, y1] = at(Math.min(1, t + 0.01));
    const l = Math.hypot(x1 - x0, y1 - y0) || 1, w = (w0 + (w1 - w0) * t) / 2, nx = (y0 - y1) / l * w, ny = (x1 - x0) / l * w;
    a.push(x + nx, y + ny); b.unshift(x - nx, y - ny);
  }
  return poly(...a, ...b);
}
/** A curved limb from one point to another, bent toward a third, `w0` thick at its start and `w1` at its end. */
export const limb = (x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, w0: number, w1 = w0) =>
  ribbon(t => [(1 - t) ** 2 * x0 + 2 * t * (1 - t) * cx + t * t * x1, (1 - t) ** 2 * y0 + 2 * t * (1 - t) * cy + t * t * y1], w0, w1, 14);
/** A spiral round (x, y), from radius `r0` at `a0` degrees to `r1` at `a1`. */
export const coil = (x: number, y: number, r0: number, r1: number, a0: number, a1: number, w0: number, w1: number) =>
  ribbon(t => { const a = (a0 + (a1 - a0) * t) * Math.PI / 180, q = r0 + (r1 - r0) * t; return [x + q * Math.cos(a), y + q * Math.sin(a)]; }, w0, w1, 44);

/** A path mirrored left to right about x = 12. Knows the commands used here: M L H V Q C and Z, and the ovals above. */
export function mirror(d: string): string {
  let n = -1, cmd = '';
  return d.replace(/[A-Za-z]|-?\d*\.?\d+/g, t => {
    if (/[A-Za-z]/.test(t)) { cmd = t; n = -1; return t; }
    n++;
    const v = Number(t);
    if (cmd === 'a') return n % 7 === 5 ? ` ${r(-v)}` : n % 7 === 4 ? ` ${1 - v}` : ` ${v}`;
    if (cmd === 'H' || (cmd !== 'V' && n % 2 === 0)) return ` ${r(24 - v)}`;
    return ` ${v}`;
  });
}
/** Each shape and its mirror image. */
export const both = (...shapes: Shape[]): string[] => shapes.flat().flatMap(d => [d, mirror(d)]);
/** A shape turned `n` times round the middle, from points. */
export function round(n: number, shape: (turn: (x: number, y: number) => [number, number]) => string[]): string[] {
  return Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return shape((x, y) => [12 + (x - 12) * c - (y - 12) * s, 12 + (x - 12) * s + (y - 12) * c]); }).flat();
}
/** A spoked wheel, set off from what is behind it. */
export const wheel = (x: number, y: number, q: number): Layer[] => [
  { d: oval(x, y, q + 0.7), paper: true, m: 'xx' }, ...of('wo', oval(x, y, q)), { d: oval(x, y, r(q * 0.7)), paper: true, m: 'sy' },
  ...of('wo', ...[0, 45, 90, 135].map(g => { const a = g * Math.PI / 180, c = Math.cos(a) * q * 0.85, s = Math.sin(a) * q * 0.85; return bar(x - c, y - s, x + c, y + s, Math.max(0.6, q * 0.16)); }), oval(x, y, r(q * 0.26))),
];
