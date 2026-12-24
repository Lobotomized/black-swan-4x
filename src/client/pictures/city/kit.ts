// What the three hundred building drawings of this folder are put together from. The square and the classes are those of
// moreBuildings.ts: 32 x 32, standing on y = 29, the top right corner left light for the banner.
import { a, dot, f, g, h, l, own, w } from '../../moreBuildings';

export { a, dot, f, g, h, l, own, w };
/** Materials with a colour of their own, whatever the building's walls and banner are. */
export const STONE = '#b9b2a4', ROCK = '#8d8678', DARK = '#3a2f28', WOOD = '#a98a5c', PLANK = '#c29a63', TILE = '#b8623f', SLATE = '#6f7f8c', THATCH = '#d8b45a', LEAF = '#7f9650', PINE = '#4f6f45',
  GRASS = '#a3b06a', SAND = '#d9b283', GLASS = '#a9c6cf', SNOW = '#f7f4ea', BONE = '#efe8d4', IRON = '#6b6f75', WATER = '#8fb4c8', FIRE = '#d9772b', BRICK = '#b9694c', SOIL = '#8a6544', PINK = '#d98a9a', SMOKE = '#cfc7b4', NIGHT = '#4a4250';

const n = (x: number) => +x.toFixed(2);
// ---------------------------------------------------------------- outlines, to give to f, a, own ...
export const box = (x: number, y: number, X: number, Y = 29) => `M${x} ${y} H${X} V${Y} H${x} Z`;
/** A gable: from x to X at y, up to `top`. */
export const tri = (x: number, X: number, y: number, top: number, at = (x + X) / 2) => `M${x} ${y} L${n(at)} ${top} L${X} ${y} Z`;
/** A roof with a flat ridge, `d` in from each end. */
export const hip = (x: number, X: number, y: number, top: number, d = 4) => `M${x} ${y} L${n(x + d)} ${top} H${n(X - d)} L${X} ${y} Z`;
export const dome = (x: number, X: number, y: number, top: number) => { const c = n(y - (y - top) * 4 / 3); return `M${x} ${y} C${x} ${c} ${X} ${c} ${X} ${y} Z`; };
/** An onion: a dome that swells and comes to a point. */
export const onion = (x: number, X: number, y: number, top: number) => { const m = (x + X) / 2, r = (X - x) / 2, t = y - top; return `M${x} ${y} C${n(x - r * .5)} ${n(y - t * .45)} ${n(m - r * .3)} ${n(y - t * .6)} ${n(m)} ${top} C${n(m + r * .3)} ${n(y - t * .6)} ${n(X + r * .5)} ${n(y - t * .45)} ${X} ${y} Z`; };
/** A doorway: `q` to each side of x, its round top at y. */
export const arch = (x: number, q: number, y: number, Y = 29) => `M${n(x - q)} ${Y} V${n(y + q)} A${q} ${q} 0 0 1 ${n(x + q)} ${n(y + q)} V${Y} Z`;
/** Battlements standing on y, with `k` teeth. */
export const cren = (x: number, X: number, y: number, k = 4, t = 2.4) => { const s = (X - x) / (2 * k - 1); let d = `M${x} ${y} V${n(y - t)}`; for (let i = 0; i < k; i++) d += ` H${n(x + s * (2 * i + 1))}${i < k - 1 ? ` V${n(y - t / 2.4)} H${n(x + s * (2 * i + 2))} V${n(y - t)}` : ''}`; return `${d} V${y} Z`; };
export const cols = (y: number, Y: number, ...xs: number[]) => xs.map(x => `M${x} ${y} V${Y}`).join(' ');
export const rows = (x: number, X: number, ...ys: number[]) => ys.map(y => `M${x} ${y} H${X}`).join(' ');
export const hill = (x: number, X: number, top: number, y = 29) => `M${x} ${y} Q${n(x + (X - x) * .18)} ${top} ${n((x + X) / 2)} ${top} Q${n(X - (X - x) * .18)} ${top} ${X} ${y} Z`;
export const ellipse = (x: number, y: number, r: number, s: number) => `M${n(x - r)} ${y} A${r} ${s} 0 1 0 ${n(x + r)} ${y} A${r} ${s} 0 1 0 ${n(x - r)} ${y} Z`;
export const starry = (x: number, y: number, r: number, k = 5, dip = .42) => `M${Array.from({ length: k * 2 }, (_, i) => { const t = Math.PI * i / k - Math.PI / 2, q = i % 2 ? r * dip : r; return `${n(x + Math.cos(t) * q)} ${n(y + Math.sin(t) * q)}`; }).join(' L')} Z`;
export const moonOf = (x: number, y: number, r: number) => `M${n(x + r * .45)} ${n(y - r * .9)} A${r} ${r} 0 1 0 ${n(x + r * .45)} ${n(y + r * .9)} A${n(r * .85)} ${n(r * .85)} 0 1 1 ${n(x + r * .45)} ${n(y - r * .9)} Z`;

// ---------------------------------------------------------------- whole parts
/** A colour with no outline, for details too small to have one. */
export const bare = (c: string, d: string) => `<path style="fill:${c}" d="${d}"/>`;
export const win = (y: number, ...xs: number[]) => a(xs.map(x => box(x, y, n(x + 2.4), n(y + 3))).join(' '));
export const lit = (y: number, ...xs: number[]) => g(xs.map(x => box(x, y, n(x + 2.4), n(y + 3))).join(' '));
export const door = (x: number, q = 1.8, y = 23.4, Y = 29) => own('#6a4a32', arch(x, q, y, Y));
export const cross = (x: number, y: number, s = 1) => l(`M${x} ${y} V${n(y - 4 * s)} M${n(x - 1.3 * s)} ${n(y - 2.7 * s)} H${n(x + 1.3 * s)}`);
export const flag = (x: number, y: number, t = 5) => l(`M${x} ${y} V${n(y - t)}`) + a(`M${x} ${n(y - t)} L${n(x + 4.4)} ${n(y - t + 1.5)} L${x} ${n(y - t + 3)} Z`);
export const smoke = (x: number, y: number) => own(SMOKE, `M${x} ${y} C${n(x - 2.6)} ${n(y - 1)} ${n(x - 1.6)} ${n(y - 3.6)} ${n(x + .4)} ${n(y - 3)} C${n(x + 1)} ${n(y - 5)} ${n(x + 4.4)} ${n(y - 4.6)} ${n(x + 3.8)} ${n(y - 2.4)} C${n(x + 5)} ${n(y - .6)} ${n(x + 2.4)} ${n(y + .6)} ${x} ${y} Z`);
export const puff = (x: number, y: number) => l(`M${x} ${y} C${n(x - 2)} ${n(y - 1.6)} ${n(x + 2)} ${n(y - 2.6)} ${x} ${n(y - 4.4)}`);
export const tree = (x: number, r = 4, y = 29) => own(WOOD, box(n(x - .8), n(y - r * 1.2), n(x + .8), y)) + own(LEAF, `M${n(x - r * .7)} ${n(y - r)} Q${n(x - r * 1.5)} ${n(y - r * 1.9)} ${n(x - r * .6)} ${n(y - r * 2.3)} Q${x} ${n(y - r * 3.3)} ${n(x + r * .6)} ${n(y - r * 2.3)} Q${n(x + r * 1.5)} ${n(y - r * 1.9)} ${n(x + r * .7)} ${n(y - r)} Z`);
export const pine = (x: number, t = 10, y = 29, c = PINE) => own(WOOD, box(n(x - .6), n(y - 2), n(x + .6), y)) + own(c, `M${n(x - t * .32)} ${n(y - 1.8)} L${n(x - t * .14)} ${n(y - t * .45)} H${n(x - t * .24)} L${x} ${n(y - t)} L${n(x + t * .24)} ${n(y - t * .45)} H${n(x + t * .14)} L${n(x + t * .32)} ${n(y - 1.8)} Z`);
export const palm = (x: number, t = 12, y = 29) => { const Y = n(y - t); return own(WOOD, `M${n(x - .9)} ${y} Q${n(x + .4)} ${n(y - t / 2)} ${n(x - .4)} ${Y} H${n(x + .6)} Q${n(x + 1.6)} ${n(y - t / 2)} ${n(x + .9)} ${y} Z`) + own(LEAF, `M${x} ${Y} Q${n(x - 3)} ${n(Y - 3)} ${n(x - 5)} ${n(Y + 1.6)} Q${n(x - 2.4)} ${n(Y - .4)} ${x} ${Y} Q${n(x + 3)} ${n(Y - 3)} ${n(x + 5)} ${n(Y + 1.6)} Q${n(x + 2.4)} ${n(Y - .4)} ${x} ${Y} Q${n(x - 1.6)} ${n(Y - 4.4)} ${n(x - 4)} ${n(Y - 2.6)} Q${n(x - 1.4)} ${n(Y - 2)} ${x} ${Y} Q${n(x + 1.6)} ${n(Y - 4.4)} ${n(x + 4)} ${n(Y - 2.6)} Q${n(x + 1.4)} ${n(Y - 2)} ${x} ${Y} Z`); };
export const bush = (x: number, s = 5, y = 29, c = LEAF) => own(c, `M${x} ${y} Q${n(x - s * .1)} ${n(y - s * .7)} ${n(x + s * .3)} ${n(y - s * .6)} Q${n(x + s * .55)} ${n(y - s)} ${n(x + s * .75)} ${n(y - s * .55)} Q${n(x + s * 1.1)} ${n(y - s * .5)} ${n(x + s)} ${y} Z`);
export const deadTree = (x: number, t = 14, y = 29) => l(`M${x} ${y} V${n(y - t)} M${x} ${n(y - t * .45)} L${n(x - t * .28)} ${n(y - t * .8)} M${x} ${n(y - t * .6)} L${n(x + t * .26)} ${n(y - t * .95)} M${n(x - t * .16)} ${n(y - t * .65)} L${n(x - t * .16)} ${n(y - t * .9)} M${n(x + t * .14)} ${n(y - t * .77)} L${n(x + t * .32)} ${n(y - t * .72)}`);
export const waves = (x: number, X: number, y: number) => { const k = Math.max(2, Math.round((X - x) / 4) & ~1), s = (X - x) / k; let d = `M${x} ${y} Q${n(x + s / 2)} ${n(y - 1.4)} ${n(x + s)} ${y}`; for (let i = 2; i <= k; i++) d += ` T${n(x + s * i)} ${y}`; return w(d); };
export const sea = (y: number, x = 0, X = 32) => own(WATER, `M${x} ${y} Q${n(x + (X - x) * .125)} ${n(y - 1.6)} ${n(x + (X - x) * .25)} ${y} T${n(x + (X - x) * .5)} ${y} T${n(x + (X - x) * .75)} ${y} T${X} ${y} V29.6 H${x} Z`);
export const flame = (x: number, y: number, s = 1) => own(FIRE, `M${x} ${y} Q${n(x - 4 * s)} ${n(y - 1.4 * s)} ${n(x - 2.6 * s)} ${n(y - 5 * s)} Q${n(x - 1.6 * s)} ${n(y - 4 * s)} ${n(x - 1.4 * s)} ${n(y - 5 * s)} Q${n(x - 1.4 * s)} ${n(y - 7.6 * s)} ${n(x + .8 * s)} ${n(y - 9 * s)} Q${n(x + .8 * s)} ${n(y - 6.6 * s)} ${n(x + 2.2 * s)} ${n(y - 5 * s)} Q${n(x + 4 * s)} ${n(y - 1.4 * s)} ${x} ${y} Z`) + g(`M${x} ${n(y - .3 * s)} Q${n(x - 2 * s)} ${n(y - 1.6 * s)} ${x} ${n(y - 4.4 * s)} Q${n(x + 2 * s)} ${n(y - 1.6 * s)} ${x} ${n(y - .3 * s)} Z`);
export const skull = (x: number, y: number, s = 1) => own(BONE, `M${n(x - 2 * s)} ${n(y + 1 * s)} Q${n(x - 3.4 * s)} ${n(y - 3.4 * s)} ${x} ${n(y - 3.4 * s)} Q${n(x + 3.4 * s)} ${n(y - 3.4 * s)} ${n(x + 2 * s)} ${n(y + 1 * s)} L${n(x + 1.4 * s)} ${n(y + 2.8 * s)} H${n(x - 1.4 * s)} Z`) + bare(DARK, [-1.1, 1.1].map(q => ellipse(n(x + q * s), n(y - .5 * s), n(.8 * s), n(.95 * s))).join(' ')) + bare(DARK, box(n(x - .25 * s), n(y + 1.2 * s), n(x + .25 * s), n(y + 2.6 * s)));
export const grave = (x: number, t = 6, q = 1.8, y = 29) => own(STONE, arch(x, q, n(y - t), y));
export const wheel = (x: number, y: number, r: number, k = 4) => own(WOOD, ellipse(x, y, r, r)) + l(Array.from({ length: k }, (_, i) => { const t = Math.PI * i / k; return `M${n(x - Math.cos(t) * r)} ${n(y - Math.sin(t) * r)} L${n(x + Math.cos(t) * r)} ${n(y + Math.sin(t) * r)}`; }).join(' ')) + dot('g', x, y, n(Math.max(.8, r * .22)));
export const barrel = (x: number, y = 29, s = 1) => own(WOOD, `M${n(x - 1.6 * s)} ${y} Q${n(x - 2.6 * s)} ${n(y - 2.6 * s)} ${n(x - 1.6 * s)} ${n(y - 5.2 * s)} H${n(x + 1.6 * s)} Q${n(x + 2.6 * s)} ${n(y - 2.6 * s)} ${n(x + 1.6 * s)} ${y} Z`) + h(`M${n(x - 2 * s)} ${n(y - 1.5 * s)} H${n(x + 2 * s)} M${n(x - 2 * s)} ${n(y - 3.7 * s)} H${n(x + 2 * s)}`);
export const crate = (x: number, s = 4, y = 29, c = WOOD) => own(c, box(x, n(y - s), n(x + s), y)) + h(`M${x} ${n(y - s)} L${n(x + s)} ${y} M${n(x + s)} ${n(y - s)} L${x} ${y}`);
export const rock = (x: number, W: number, H: number, y = 29, c = ROCK) => own(c, `M${x} ${y} L${n(x + W * .12)} ${n(y - H * .6)} L${n(x + W * .42)} ${n(y - H)} L${n(x + W * .8)} ${n(y - H * .72)} L${n(x + W)} ${y} Z`);
export const steps = (x: number, X: number, y: number, k: number, d = 1.4) => f(Array.from({ length: k }, (_, i) => box(n(x - d * i), n(y + (29 - y) / k * i), n(X + d * i), n(y + (29 - y) / k * (i + 1)))).join(' '));
/** Courses of stone or brick over a wall, a scatter of them so the wall stays light. */
export const bricks = (x: number, X: number, y: number, Y: number) => { let d = '', i = 0; for (let q = y + 2.4; q < Y - .8; q += 2.8, i++) for (let p = x + 1.2 + (i % 3) * 2.2; p < X - 2.4; p += 6.4) d += `M${n(p)} ${n(q)} h2.2 `; return h(d); };
export const ladder = (x: number, y: number, Y = 29) => l(`M${x} ${y} V${Y} M${n(x + 2.6)} ${y} V${Y}` + Array.from({ length: Math.floor((Y - y) / 2.4) }, (_, i) => ` M${x} ${n(y + 1.4 + i * 2.4)} h2.6`).join(''));
export const fence = (x: number, X: number, y = 29, t = 4) => l(`M${x} ${n(y - t * .7)} H${X} M${x} ${n(y - t * .3)} H${X}` + Array.from({ length: Math.floor((X - x) / 3) + 1 }, (_, i) => ` M${n(x + i * 3)} ${y} V${n(y - t)}`).join(''));
/** A flower on its stalk. */
export const flower = (x: number, t: number, c = PINK, r = 1.7, y = 29) => l(`M${x} ${y} V${n(y - t)}`) + own(c, starry(x, n(y - t), r, 6, .62)) + dot('g', x, n(y - t), n(r * .36));
