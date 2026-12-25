// Shapes of building for the big sets of the three schools (holy.ts, death.ts, nature.ts). Each takes one thing, the
// subject of the building, and gives it a house: on the roof, in the doorway, on a tower and so on. The thing is drawn
// standing on 0, 0: about 8 to each side and 14 up. How a building differs from the next of its shape (colours,
// windows, door) follows from its own drawing, so changing one never changes another.
import { arch, bare, box, cren, dome, ellipse, hip, l, own, sea, starry, tri } from './kit';

export const snow = '#f7f4ea', gold = '#d6a93a', sky = '#5f8fc0', red = '#c0392b', cream = '#efe4c8', skin = '#f0cfa8', wood = '#a98a5c', plank = '#c29a63', oak = '#6a4a32', bark = '#8c6038',
  stone = '#b9b2a4', rock = '#8d8678', iron = '#6b6f75', steel = '#cfd3d6', dark = '#3a2f28', night = '#4a4250', leaf = '#7f9650', pine = '#4f6f45', grass = '#a3b06a', deep = '#4d7a5a', moss = '#5f7f45',
  sand = '#d9b283', straw = '#d8b45a', pink = '#d98a9a', rose = '#eeb4c4', plum = '#7a5aa8', lilac = '#b48ad0', fire = '#d9772b', ember = '#d9572b', blue = '#33507a', aqua = '#8fb4c8', teal = '#5f9a94',
  bone = '#efe8d4', crypt = '#6a6274', pale = '#a79fae', ghoul = '#8fc06a', ghost = '#d6e4e0', blood = '#a8322a', black = '#1c1820', brown = '#8a5a36', tan = '#c99a60', grey = '#9a9690', lemon = '#f0d060', wine = '#7a2a44', soil = '#8a6544';

// ---------------------------------------------------------------- what a thing is drawn with
export const o = own, b = bare, k = l;
/** A tiny shape gets a thinner outline, or it would turn black. */
export const thin = (c: string, d: string, r: number) => r < 1.4 ? `<path class="f" style="fill:${c};stroke-width:.6" d="${d}"/>` : own(c, d);
/** An oval in a colour. */
export const e = (c: string, x: number, y: number, r: number, s = r) => thin(c, ellipse(x, y, r, s), Math.min(r, s));
/** A stroke in a colour of its own, with no outline. */
export const i = (c: string, d: string, t = 1.1) => `<path class="l" style="stroke:${c};stroke-width:${t}" d="${d}"/>`;
/** A thick stroke with an outline: a stem, a neck, a snake. */
export const tube = (c: string, d: string, t = 2.4) => i('#2a1d12', d, t + 1.6) + i(c, d, t);
export const eye = (x: number, y: number, r = .6, c = dark) => bare(c, ellipse(x, y, r, r * 1.15));
export const eyes = (x: number, y: number, r = .6, c = dark) => bare(c, ellipse(-x, y, r, r * 1.15) + ellipse(x, y, r, r * 1.15));
export const star = (c: string, x: number, y: number, r: number, n = 5, dip = .42) => thin(c, starry(x, y, r, n, dip), r / 2);
export const slab = (c: string, x: number, y: number, X: number, Y = 0) => own(c, box(x, y, X, Y));
/** The same drawing mirrored across the middle, with itself. */
export const both = (art: string) => `${art}<g transform="scale(-1 1)">${art}</g>`;
export const turn = (t: number, x: number, y: number, art: string) => `<g transform="rotate(${t} ${x} ${y})">${art}</g>`;
export const put = (x: number, y: number, s: number, art: string) => `<g transform="translate(${x} ${y}) scale(${s})">${art}</g>`;
/** A beast from the side, looking right, without its head: `t` the height of its back, `w` half its length. */
export const beast = (c: string, t = 9, w = 5.4, leg = 4) => own(c, `M${-w} 0 L${-w - .4} ${-t + 2} Q${-w} ${-t} ${-w + 2} ${-t} H${w - 1} Q${w + .6} ${-t} ${w} ${-leg - 1} V0 H${w - 1.8} V${-leg} Q0 ${-leg + 1} ${-w + 2.2} ${-leg} L${-w + 1.9} 0 Z`);
/** A bird from the side, looking right: the body, with its middle at 0, -y. */
export const bird = (c: string, wing: string, y = 6, s = 1) => own(c, `M${-7 * s} ${-y - 2 * s} L${-2 * s} ${-y - 1.4 * s} Q${1 * s} ${-y - 3 * s} ${1.4 * s} ${-y - 5 * s} Q${2 * s} ${-y - 7.4 * s} ${4.2 * s} ${-y - 7 * s} Q${6.6 * s} ${-y - 6.4 * s} ${6 * s} ${-y - 3.6 * s} Q${6 * s} ${-y + 3 * s} ${0} ${-y + 3 * s} Q${-4 * s} ${-y + 3 * s} ${-7 * s} ${-y - 2 * s} Z`) + own(wing, `M${-4.4 * s} ${-y - .6 * s} Q0 ${-y - 2.6 * s} ${3 * s} ${-y - .6 * s} Q${1 * s} ${-y + 2.4 * s} ${-4.4 * s} ${-y - .6 * s} Z`) + eye(4.2 * s, -y - 5 * s, .6);
/** Two thin legs under a bird. */
export const legs = (y = 3, x = 1, c = fire) => i(c, `M${-x} ${-y} V0 M${x + .4} ${-y} V0`, 1.2);
/** Somebody in a robe, facing us. */
export const folk = (robe: string, face = skin, t = 13) => own(robe, `M-4.6 0 L-2.4 ${-t + 5} Q0 ${-t + 3.6} 2.4 ${-t + 5} L4.6 0 Z`) + own(face, ellipse(0, -t + 2.6, 2.5, 2.7));
/** A fish from the side, looking right, its middle at 0, -y. */
export const fish = (c: string, y = 6, s = 1) => own(c, `M${-7.4 * s} ${-y - 3 * s} L${-3.6 * s} ${-y - .6 * s} Q${1 * s} ${-y - 5 * s} ${7 * s} ${-y} Q${1 * s} ${-y + 5 * s} ${-3.6 * s} ${-y + .6 * s} L${-7.4 * s} ${-y + 3 * s} L${-6 * s} ${-y} Z`) + eye(4 * s, -y - .7 * s, .6);

// ---------------------------------------------------------------- the buildings
export interface Look { walls: string[]; roofs: string[]; trims: string[]; base: string; hollow: string; door: string; light: string; ground: string }
const hash = (s: string) => { let v = 7; for (let q = 0; q < s.length; q++) v = (v * 31 + s.charCodeAt(q)) >>> 0; return v; };

export function frames(z: Look) {
  const pick = (art: string) => {
    const v = hash(art), of = (list: string[], n: number) => list[Math.floor(v / n) % list.length];
    return { v, wall: of(z.walls, 1), roof: of(z.roofs, 13), trim: of(z.trims, 101), n: (m: number, d = 1009) => Math.floor(v / d) % m };
  };
  const door = (x: number, q = 1.9, y = 23.6) => own(z.door, arch(x, q, y));
  const lights = (y: number, n: number, ...xs: number[]) => own(z.light, xs.map(x => n === 0 ? arch(x, 1.2, y, y + 4) : n === 1 ? box(x - 1.2, y, x + 1.2, y + 3) : ellipse(x, y + 1.8, 1.4, 1.5)).join(' '));
  return {
    /** Standing on a plinth. */
    plinth: (art: string) => { const p = pick(art); return own(z.base, [box(6, 23, 24) + box(3.4, 26, 26.6), 'M7 29 L9 23 H21 L23 29 Z', box(9, 24, 21) + box(5, 22, 25, 25)][p.n(3)]) + put(15, [23, 23, 22][p.n(3)], 1.22, art); },
    /** On the roof of a low house. */
    roof: (art: string, wall?: string, roof?: string) => { const p = pick(art); return own(wall ?? p.wall, box(4, 20.6, 28)) + own(roof ?? p.roof, p.n(2) ? hip(2, 30, 21, 16.4, 3) : box(2.4, 17, 29.6, 20.8)) + put(14.6, p.n(2) ? 16.6 : 17.2, 1.08, art) + door(p.n(2, 77) ? 16 : 10, 2, 23.6) + lights(23, p.n(3, 31), ...(p.n(2, 77) ? [8, 24] : [17, 23])); },
    /** In the great doorway of a hall. */
    niche: (art: string, wall?: string, roof?: string) => { const p = pick(art); return own(wall ?? p.wall, box(4, 12.4, 28)) + own(roof ?? p.roof, [tri(1.6, 30.4, 12.8, 1), hip(1.6, 30.4, 12.8, 5, 5), dome(3, 29, 12.8, 2)][p.n(3)]) + own(z.hollow, p.n(2, 57) ? arch(16, 9, 10.4, 28) : box(7, 14, 25, 28)) + put(16, 28, .92, art) + own(z.base, box(3, 27.6, 29)); },
    /** On the top of a tower. */
    tower: (art: string, wall?: string) => { const p = pick(art); return own(wall ?? p.wall, p.n(2) ? box(10.6, 16, 20.4) : 'M9.4 29 L11 16 H20 L21.6 29 Z') + own(p.trim, p.n(2, 57) ? cren(8.6, 22.4, 17, 4, 2.6) : box(8.4, 14.6, 22.6, 17)) + put(15.5, p.n(2, 57) ? 15.4 : 14.6, 1, art) + door(15.5, 1.8, 24) + lights(18.6, p.n(3, 31), 15.5); },
    /** On a dome. */
    dome: (art: string, wall?: string, roof?: string) => { const p = pick(art); return own(wall ?? p.wall, box(4.4, 22.4, 27.6)) + own(roof ?? p.roof, dome(5, 27, 22.6, 15)) + put(15.4, 15.8, 1.02, art) + (p.n(2) ? own(z.door, [8, 13.4, 18.8, 24].map(x => arch(x, 1.5, 24)).join(' ')) : door(16, 2.2, 23.8) + lights(24, 1, 8.6, 23.4)); },
    /** Over a gateway. */
    gate: (art: string, wall?: string) => { const p = pick(art); return own(z.hollow, box(8, 18, 24)) + own(wall ?? p.wall, box(3, 17, 9) + box(23, 17, 29)) + own(p.trim, p.n(2) ? box(1.6, 14.8, 30.4, 18.4) : 'M1 14 Q16 17 31 14 L30 18.6 H2 Z') + put(15, p.n(2) ? 14.8 : 15.6, 1, art) + (p.n(2, 57) ? k('M12 18.6 V29 M16 18.6 V29 M20 18.6 V29') : own(z.door, box(9, 20, 15.8) + box(16.2, 20, 23))) + lights(21, p.n(3, 31), 6, 26); },
    /** Under a roof on posts. */
    shrine: (art: string, roof?: string) => { const p = pick(art); return own(z.base, box(2.4, 26, 29.6)) + own(p.trim, box(4, 10, 6.2, 26) + box(25.8, 10, 28, 26)) + own(roof ?? p.roof, [tri(1, 31, 11, .6), 'M.6 11.6 Q9 9 16 .4 Q23 9 31.4 11.6 Z', hip(1, 31, 11, 4.6, 6)][p.n(3)]) + put(16, 26, 1.02, art); },
    /** On a great round sign before a house. */
    sign: (art: string, wall?: string, roof?: string) => { const p = pick(art); return own(p.wall, box(4, 17, 28)) + own(roof ?? p.roof, hip(2, 30, 18, 11, 4)) + own(wall ?? p.trim, p.n(2) ? ellipse(15, 11.4, 9.6, 9.6) : 'M5.4 2 H24.6 V12 Q24 18.6 15 21.6 Q6 18.6 5.4 12 Z') + put(15, 17.4, .86, art) + door(15, 1.8, 23.8) + lights(23.4, p.n(3, 31), 8, 23); },
    /** Beside a small house, as big as it is. */
    yard: (art: string, wall?: string, roof?: string) => { const p = pick(art); return own(wall ?? p.wall, box(2, 16, 14)) + own(roof ?? p.roof, [tri(.4, 15.6, 16.4, 6), hip(.4, 15.6, 16.4, 9, 3), dome(1.4, 14.6, 16.4, 7)][p.n(3)]) + door(8, 1.9, 22.6) + lights(17.6, p.n(3, 31), 8) + own(z.ground, 'M14 29.4 Q22.6 26.6 31.6 29.4 Z') + put(22.6, 28.4, 1.08, art); },
    /** In a wide window. */
    window: (art: string, pane?: string) => { const p = pick(art); return own(p.wall, box(3, 9, 29)) + own(p.roof, p.n(2) ? hip(1.4, 30.6, 9.4, 3.6, 4) : box(1.6, 5.6, 30.4, 9.4)) + own(pane ?? z.hollow, box(6.4, 12, 25.6, 26)) + put(16, 25.6, .88, art) + own(p.trim, box(5, 25.4, 27, 27.4)); },
    /** On an altar or a counter with a cloth. */
    altar: (art: string, cloth?: string) => { const p = pick(art); return own(z.base, box(5, 20, 27)) + own(cloth ?? p.roof, p.n(2) ? 'M3.6 18 H28.4 V21 L25.4 24 L22.3 21 L19.2 24 L16 21 L12.8 24 L9.7 21 L6.6 24 L3.6 21 Z' : box(3.6, 18, 28.4, 20.8) + box(12, 20.8, 20, 26.6)) + put(15, 18, 1.12, art); },
    /** Out on the water. */
    isle: (art: string) => { const p = pick(art); return own(z.ground, 'M3 27 Q6 21.4 16 21 Q26 21.4 29 27 Z') + put(15, 22.4, 1.18, art) + (p.n(2) ? own(z.base, box(23.6, 21, 26, 27)) : '') + sea(25.6); },
    /** On the door flaps of a tent. */
    tent: (art: string, cloth?: string) => { const p = pick(art); return own(cloth ?? p.roof, 'M1 29 L6 13 L16 2 L26 13 L31 29 Z') + own(p.trim, 'M6 13 L16 2 L26 13 L23.4 15 L21 12.8 L18.6 15 L16 12.8 L13.4 15 L11 12.8 L8.6 15 Z') + own(z.hollow, 'M6.6 29 L9 16.4 H23 L25.4 29 Z') + put(16, 28.6, .86, art); },
    /** In the mouth of a cave. */
    cave: (art: string) => { const p = pick(art); return own(z.base, ['M1 29 L3 14 L9 5 L17 3 L25 7 L30 17 L31 29 Z', 'M.6 29 Q1 5 16 4 Q31 5 31.4 29 Z'][p.n(2)]) + own(z.hollow, arch(16, 9.6, 9)) + put(16, 28.6, .96, art); },
    /** The thing is the building. */
    self: (art: string) => put(16, 29, 1.24, art),
  };
}
