// Fifty queens and fifty kings (royals.ts holds who they are), each drawn at five ages: child, young, grown, middle-aged
// and old. One person keeps the same bones, skin, eyes, nose, marks and way of wearing their hair all their life; the
// years change the shape of the head, the beard, the lines and the colour of the hair. Drawn as inked SVG, 100 x 120.
// A look only: nothing here changes play.
import { KINGS, QUEENS, type Royal } from './royals';

const INK = '#2b1d12';
export const AGE_NAMES = ['child', 'young', 'grown', 'middle-aged', 'old'] as const;
/** Which of the five pictures shows someone of this age. */
export const agePicture = (years: number): number => (years < 14 ? 0 : years < 25 ? 1 : years < 40 ? 2 : years < 56 ? 3 : 4);
export type RoyalRank = 'ruler' | 'reigned' | 'heir' | 'regent' | null | undefined;

const mix = (a: string, b: string, t: number) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
const n = (x: number) => String(Math.round(x * 10) / 10);
/** Numbers in a path template, rounded. */
const d = (s: TemplateStringsArray, ...v: number[]) => s.reduce((o, t, i) => o + t + (i < v.length ? n(v[i]) : ''), '');
const shape = (path: string, fill: string, w = 1, stroke = INK) => `<path d="${path}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
const line = (path: string, w = 0.8, stroke = INK, o = 1) => `<path d="${path}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${o < 1 ? ` opacity="${o}"` : ''}/>`;
const wash = (path: string, fill: string, o = 1) => `<path d="${path}" fill="${fill}"${o < 1 ? ` opacity="${o}"` : ''}/>`;
const dot = (x: number, y: number, r: number, fill: string, w = 0) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}"${w ? ` stroke="${INK}" stroke-width="${w}"` : ''}/>`;
/** The same marks on both sides of the face. */
const both = (f: (s: 1 | -1) => string) => f(-1) + f(1);

const SKIN = { pale: '#f6dfc8', fair: '#efcfae', rose: '#f0c6a8', tan: '#d9a878', olive: '#c99c6c', bronze: '#b27a4e', brown: '#8d5b3a', deep: '#66402a' } as const;
const HAIR = { black: '#2a211d', raven: '#2d2f3a', brown: '#5a3a22', chestnut: '#7d4524', auburn: '#94401f', red: '#c0572a', gold: '#d3a24a', flax: '#e6cd8c', ash: '#8f8068', sand: '#b08a56' } as const;
const EYE = { blue: '#4a78a0', green: '#5a8050', brown: '#5e3c20', dark: '#33231a', grey: '#76828a', hazel: '#8a6a30', amber: '#b07820', violet: '#75609a' } as const;
export type Skin = keyof typeof SKIN; export type Hair = keyof typeof HAIR; export type Eye = keyof typeof EYE;

/** The measures of a head at each age: half width, top of the skull, hairline, eyes, chin. */
interface Head { W: number; T: number; H: number; E: number; C: number; jaw: number; chin: number; eye: number }
const FACES: Record<Royal['face'], [number, number, number, number]> = { // half width, jaw, chin width, length
  oval: [18.5, 13, 5, 0], round: [20.5, 16, 7, -2], long: [17, 12.5, 5.5, 3], square: [19.5, 17, 9, 0], heart: [19.8, 11.5, 4, 0], gaunt: [17.5, 11.5, 6, 2],
};
function headOf(p: Royal, sex: 'm' | 'f', a: number): Head {
  const [w, j, c, len] = FACES[p.face], king = sex === 'm';
  if (a === 0) return { W: 17.4 + (w - 18.5) * 0.4, T: 35, H: 48, E: 64, C: 83.4 + len * 0.3, jaw: 13.4 + (j - 13) * 0.3, chin: 5.4, eye: 1.2 };
  const grow = a === 1 ? -0.8 : a === 3 ? 0.7 : 0;
  return {
    W: w + grow + (king ? 0.4 : -0.4), T: 28.5, H: 42 - (a === 4 && king ? 3 : 0), E: 57.5, C: 84 + len + (king ? 0.8 : -1) + (a === 1 ? -0.8 : a === 4 ? 0.6 : 0),
    jaw: j + (king ? 1 : -0.6) + (a === 1 ? -0.8 : a === 3 ? 1.3 : a === 4 ? 0.4 : 0), chin: c + (king ? 0.8 : -0.3), eye: a === 1 ? 1.06 : a === 4 ? 0.9 : 1,
  };
}
function facePath(h: Head): string {
  const { W, H, E, C, jaw, chin } = h, x = 50;
  return d`M${x - W} ${E - 4} C${x - W - 0.4} ${E + 6} ${x - jaw - 2.4} ${C - 13} ${x - jaw + 0.6} ${C - 8} C${x - jaw + 3} ${C - 3.4} ${x - chin} ${C} ${x} ${C} C${x + chin} ${C} ${x + jaw - 3} ${C - 3.4} ${x + jaw - 0.6} ${C - 8} C${x + jaw + 2.4} ${C - 13} ${x + W + 0.4} ${E + 6} ${x + W} ${E - 4} C${x + W + 0.4} ${H - 9} ${x + W * 0.55} ${H - 13} ${x} ${H - 13} C${x - W * 0.55} ${H - 13} ${x - W - 0.4} ${H - 9} ${x - W} ${E - 4} Z`;
}

// ---------------------------------------------------------------- the face
function eyes(p: Royal, sex: 'm' | 'f', h: Head, a: number, lid: string): string {
  const k = h.eye, gap = p.face === 'round' ? 8.8 : 8.2;
  const [ew, eh, tilt] = ({ round: [4.7, 3, 0], almond: [5.2, 2.5, -0.7], narrow: [5.3, 1.8, -0.4], sad: [4.9, 2.4, 0.9], wide: [5.5, 3.1, -0.2] } as const)[p.eyes];
  const w = ew * (a === 0 ? 0.98 : 1), t = eh * k * (a === 4 ? 0.85 : 1), y = h.E;
  return both(s => {
    const cx = 50 + s * gap, out = cx + s * w, inn = cx - s * w, yo = y + tilt;
    let o = wash(d`M${inn} ${y + 0.5} Q${cx - s * 0.6} ${y - t * 1.5} ${out} ${yo} Q${cx + s * 0.4} ${y + t * 1.15} ${inn} ${y + 0.5} Z`, '#fbf6ea');
    const r = Math.min(2.7, t * 1.05) * (a === 0 ? 1.06 : 1);
    o += dot(cx, y - 0.1, r, EYE[p.eye]) + dot(cx, y - 0.1, r * 0.5, '#17100b') + dot(cx - 0.8, y - 1, 0.6, '#fff');
    // the lid over the top of the iris
    o += wash(d`M${inn} ${y + 0.5} Q${cx - s * 0.6} ${y - t * 1.5} ${out} ${yo} L${out} ${y - t * 1.6} Q${cx} ${y - t * 2.1} ${inn} ${y - t * 0.9} Z`, lid);
    o += line(d`M${inn} ${y + 0.5} Q${cx - s * 0.6} ${y - t * 1.5} ${out} ${yo}`, sex === 'f' && a > 0 ? 1.5 : 1.2);
    o += line(d`M${inn + s * 1.4} ${y + 1.1} Q${cx + s * 0.4} ${y + t * 1.15} ${out - s * 0.8} ${yo + 0.5}`, 0.5, INK, 0.7);
    if (sex === 'f' && a > 0 && a < 4) o += line(d`M${out - s * 0.2} ${yo} l${s * 1.8} ${-1.3} M${out - s * 1.5} ${yo - 0.9} l${s * 1.2} ${-1.4}`, 0.8);
    if (a > 0) o += line(d`M${inn + s * 1.8} ${y - t * 1.05 - 1.1} Q${cx} ${y - t * 1.5 - 1.8} ${out - s * 0.6} ${yo - t * 0.6 - 1.2}`, 0.45, INK, 0.6);
    // the years: bags under the eyes, then crow's feet and a heavy lid
    if (a >= 3) o += line(d`M${inn + s * 1.5} ${y + t + 1.6} Q${cx} ${y + t + 3} ${out - s * 1} ${y + t + 1.2}`, 0.5, INK, 0.55);
    if (a >= 3) o += line(d`M${out + s * 1.7} ${yo - 0.6} l${s * 2.2} ${-1} M${out + s * 1.8} ${yo + 0.9} l${s * 2.3} ${0.7}`, 0.45, INK, 0.6);
    if (a === 4) o += line(d`M${out + s * 1.4} ${yo + 2.2} l${s * 1.8} ${1.6} M${inn + s * 2} ${y + t + 3.2} Q${cx} ${y + t + 4.8} ${out - s * 1} ${y + t + 2.8}`, 0.45, INK, 0.5);
    return o;
  });
}
function brows(p: Royal, sex: 'm' | 'f', h: Head, a: number, col: string): string {
  const thick = ({ thin: 0.9, soft: 1.5, heavy: 2.5, arched: 1.4, stern: 2, flat: 1.8 } as const)[p.brows] * (sex === 'f' ? 0.75 : 1) * (a === 0 ? 0.65 : a === 4 && sex === 'm' ? 1.25 : 1);
  const [i, m, o] = ({ thin: [0, -1.6, -0.4], soft: [0, -1.5, 0.3], heavy: [0.4, -1, 0.4], arched: [0.6, -2.9, 0.4], stern: [2, -0.6, -1.2], flat: [0, -0.5, 0] } as const)[p.brows];
  const y = h.E - 6.6 * (a === 0 ? 1.02 : 1) - (p.eyes === 'wide' ? 0.7 : 0);
  return both(s => { const a1 = 50 + s * 3.6, b = 50 + s * 9, c = 50 + s * 14.4; return shape(d`M${a1} ${y + i - thick * 0.45} Q${b} ${y + m - thick * 0.75} ${c} ${y + o} Q${b} ${y + m + thick * 0.55} ${a1} ${y + i + thick * 0.55} Z`, col, 0.5, mix(col, INK, 0.45)); });
}
function nose(p: Royal, h: Head, a: number): string {
  const top = h.E + 0.5, k = a === 0 ? 0.62 : a === 1 ? 0.94 : a === 4 ? 1.1 : 1, y = h.E + (h.C - h.E) * 0.42 * (a === 0 ? 0.92 : 1);
  const [w, drop, bump] = ({ straight: [3.2, 0, 0], hooked: [3.2, 1.8, 1.4], button: [2.7, -1.2, 0], broad: [4.8, 0, 0], long: [3, 2, 0.3], roman: [3.5, 0.8, 1.9], snub: [3.6, -1.6, -0.4] } as const)[p.nose];
  const b = y + drop * k, W = w * (a === 0 ? 0.8 : k);
  let o = a === 0 ? '' : line(d`M${52.6} ${top - 1} C${52.4 + bump} ${top + 3} ${52 + bump * 1.2} ${b - 6} ${50 + W * 0.75} ${b - 2.6}`, 0.7, INK, 0.75);
  o += line(d`M${50 + W * 0.75} ${b - 2.4} Q${50 + W * 1.35} ${b - 0.8} ${50 + W * 0.85} ${b + 0.6} M${50 - W * 0.75} ${b - 2} Q${50 - W * 1.3} ${b - 0.6} ${50 - W * 0.8} ${b + 0.6}`, a === 0 ? 0.6 : 0.85);
  o += line(d`M${50 - W * 0.62} ${b + 0.5} Q${50 - W * 0.3} ${b - 0.2} ${50} ${b + 1.1} Q${50 + W * 0.3} ${b - 0.2} ${50 + W * 0.62} ${b + 0.5}`, 0.95);
  return o;
}
function mouth(p: Royal, sex: 'm' | 'f', h: Head, a: number, skin: string): string {
  const [w, full, curve] = ({ full: [5.6, 2.1, 0.3], thin: [5.4, 0.9, 0], smile: [6.2, 1.4, 1.6], stern: [5.6, 1.2, -1.2], small: [4.2, 1.8, 0.3], wry: [5.8, 1.3, 0.8] } as const)[p.mouth];
  const W = w * (a === 0 ? 0.76 : 1), F = full * (a === 0 ? 0.8 : a === 4 ? 0.65 : 1) * (sex === 'f' ? 1.2 : 0.85), y = h.E + (h.C - h.E) * (a === 0 ? 0.68 : 0.7), c = curve + (a === 0 ? 0.5 : 0);
  const lip = mix(skin, sex === 'f' && a > 0 ? '#a8322e' : '#a04a3a', sex === 'f' && a > 0 ? 0.55 : 0.32), up = p.mouth === 'wry' ? 1.2 : 0;
  let o = wash(d`M${50 - W} ${y - c * 0.6} Q${50 - W * 0.4} ${y - F * 1.05} ${50} ${y - F * 0.55} Q${50 + W * 0.4} ${y - F * 1.05} ${50 + W} ${y - c * 0.6 - up} Q${50 + W * 0.3} ${y + F * 1.9 + c} ${50} ${y + F * 1.6 + c * 0.8} Q${50 - W * 0.3} ${y + F * 1.9 + c} ${50 - W} ${y - c * 0.6} Z`, lip);
  o += line(d`M${50 - W} ${y - c * 0.6} Q${50 - W * 0.45} ${y + c * 0.7} ${50} ${y + c * 0.7} Q${50 + W * 0.45} ${y + c * 0.7} ${50 + W} ${y - c * 0.6 - up}`, 1);
  if (a > 0) o += line(d`M${50 - 2.4} ${y + F * 1.6 + c * 0.8 + 2} Q50 ${y + F * 1.6 + c * 0.8 + 2.8} ${52.4} ${y + F * 1.6 + c * 0.8 + 2}`, 0.5, INK, 0.45);
  // the lines from the nose to the corners of the mouth
  const ny = h.E + (h.C - h.E) * 0.4;
  if (a >= 3) o += both(s => line(d`M${50 + s * 5.6} ${ny} Q${50 + s * 9.6} ${ny + 3.6} ${50 + s * (W + 2.6)} ${y + (a === 4 ? 2.4 : 0)}`, a === 4 ? 0.75 : 0.6, INK, 0.65));
  if (a === 4) o += line(d`M${50 - W + 1.6} ${y - F - 2.6} v1.4 M${50 - 1.6} ${y - F - 3} v1.4 M${50 + 1.8} ${y - F - 3} v1.4 M${50 + W - 1.6} ${y - F - 2.6} v1.4`, 0.4, INK, 0.4) + both(s => line(d`M${50 + s * (W + 1)} ${y + 3} Q${50 + s * (W + 2.6)} ${y + 6} ${50 + s * (W + 1.4)} ${y + 8.4}`, 0.5, INK, 0.5));
  return o;
}
function marks(p: Royal, h: Head, a: number): string {
  const E = h.E, m = p.mark;
  if (m === 'freckles') return [[-11, 6], [-8, 7.6], [-13.4, 8.4], [-6, 5.4], [-10, 10], [11, 6], [8, 7.6], [13.4, 8.4], [6, 5.4], [10, 10], [-1, 5], [1.6, 7]].map(([x, y]) => dot(50 + x, E + y, 0.55, '#8a4a24')).join('');
  if (m === 'mole') return dot(58.4, E + 14, 0.95, '#4a2a1a');
  if (m === 'browMole') return dot(43, E - 10, 0.9, '#4a2a1a');
  if (m === 'scar' && a >= 2) return line(d`M${60.5} ${E - 9.5} L${57.4} ${E + 10}`, 1.5, '#b8604c') + line(d`M${60} ${E - 6} l2 .6 M${58.2} ${E + 5} l2 .6 M${57.7} ${E + 8} l2 .6`, 0.5, '#8a3a2a');
  if (m === 'cheekScar' && a >= 2) return line(d`M${36} ${E + 7} L${43} ${E + 13.6}`, 1.4, '#b8604c') + line(d`M${38} ${E + 10} l1.4 -1.6 M${40.6} ${E + 12.4} l1.4 -1.6`, 0.5, '#8a3a2a');
  if (m === 'patch' && a >= 2) return line(d`M${50 - h.W} ${E - 8.6} L${50 + h.W} ${E + 2.4}`, 1.4, '#1d1613') + shape(d`M${52.4} ${E - 4} Q${58.6} ${E - 6.4} ${64.4} ${E - 2.2} Q${64} ${E + 5.4} ${58.6} ${E + 5.8} Q${53} ${E + 5} ${52.4} ${E - 4} Z`, '#2a201c', 0.8);
  if (m === 'paint' && a >= 1) return both(s => line(d`M${50 + s * 7} ${E + 7} L${50 + s * 14} ${E + 5} M${50 + s * 7.6} ${E + 9.6} L${50 + s * 13.4} ${E + 8}`, 1.5, '#3f6a8a', 0.85));
  if (m === 'chinMark' && a >= 1) return line(d`M50 ${h.C - 6} v3.6 M48 ${h.C - 5} v2.2 M52 ${h.C - 5} v2.2`, 0.9, '#3a4a5a', 0.85);
  if (m === 'brand' && a >= 1) return line(d`M50 ${h.H + 1.5} v5 M48 ${h.H + 3.2} h4`, 0.9, '#9a5a2a', 0.9);
  return '';
}

// ---------------------------------------------------------------- hair
interface Locks { back: string; front: string }
/** Hair over the top of the head, down to `side` below the eyes at each temple, with this hairline (from the right temple to the left). */
function cap(h: Head, col: string, side: number, inner: string, puff = 0, strands = ''): string {
  const { W, T, E } = h, X = W + 2 + puff;
  return shape(d`M${50 - X} ${E + side} C${50 - X - 2.4} ${T + 13} ${50 - W * 0.8 - puff} ${T - puff} ${50} ${T - puff} C${50 + W * 0.8 + puff} ${T - puff} ${50 + X + 2.4} ${T + 13} ${50 + X} ${E + side} ` + inner + ' Z', col, 1) + (strands ? line(strands, 0.55, mix(col, INK, 0.55), 0.8) : '');
}
const inner = {
  /** parted in the middle */ mid: (h: Head, s: number) => d`L${50 + h.W - 0.4} ${h.E + s} C${50 + h.W - 0.5} ${h.H + 4} ${50 + h.W * 0.5} ${h.H + 0.5} 50 ${h.H - 6} C${50 - h.W * 0.5} ${h.H + 0.5} ${50 - h.W + 0.5} ${h.H + 4} ${50 - h.W + 0.4} ${h.E + s}`,
  /** parted on one side */ side: (h: Head, s: number) => d`L${50 + h.W - 0.4} ${h.E + s} C${50 + h.W} ${h.H + 6} ${50 + h.W * 0.7} ${h.H - 1} ${50 + 8} ${h.H - 5.4} C${50 - 2} ${h.H + 3} ${50 - h.W + 1} ${h.H + 2} ${50 - h.W + 0.4} ${h.E + s}`,
  /** combed back */ back: (h: Head, s: number) => d`L${50 + h.W - 0.4} ${h.E + s} C${50 + h.W - 0.4} ${h.H + 5} ${50 + h.W * 0.8} ${h.H} ${50 + h.W * 0.5} ${h.H - 2} Q50 ${h.H - 5} ${50 - h.W * 0.5} ${h.H - 2} C${50 - h.W * 0.8} ${h.H} ${50 - h.W + 0.4} ${h.H + 5} ${50 - h.W + 0.4} ${h.E + s}`,
  /** a point in the middle of the brow */ peak: (h: Head, s: number) => d`L${50 + h.W - 0.4} ${h.E + s} C${50 + h.W} ${h.H + 5} ${50 + h.W * 0.7} ${h.H - 6} ${50 + 6} ${h.H - 4} L50 ${h.H + 1.6} L${50 - 6} ${h.H - 4} C${50 - h.W * 0.7} ${h.H - 6} ${50 - h.W} ${h.H + 5} ${50 - h.W + 0.4} ${h.E + s}`,
  /** cut straight over the brow */ fringe: (h: Head, s: number) => d`L${50 + h.W - 1.6} ${h.E + s} L${50 + h.W - 2.4} ${h.H + 6} Q50 ${h.H + 8.4} ${50 - h.W + 2.4} ${h.H + 6} L${50 - h.W + 1.6} ${h.E + s}`,
};
/** A row of round curls along an arc round the head. */
function curls(h: Head, col: string, r: number, from: number, to: number, out: number, count: number): string {
  let o = '';
  for (let i = 0; i <= count; i++) { const t = (from + (to - from) * i / count) * Math.PI / 180, x = 50 + Math.cos(t) * (h.W + out), y = h.H + 7 - Math.sin(t) * (h.H - h.T + 6.6 + out); o += dot(x, y, r * (i % 2 ? 1 : 0.9), col, 0.8) + line(d`M${x - r * 0.4} ${y} q${r * 0.4} ${-r * 0.6} ${r * 0.8} 0`, 0.45, mix(col, INK, 0.55), 0.7); }
  return o;
}
/** A braid hanging from (x, y) down to `to`. */
function braid(x: number, y: number, to: number, col: string, w: number, lean = 0): string {
  let o = '';
  const k = Math.max(2, Math.round((to - y) / (w * 1.15)));
  for (let i = 0; i < k; i++) { const t = i / k, cx = x + lean * t, cy = y + (to - y) * t, s = i % 2 ? 1 : -1; o += shape(d`M${cx - w * 0.9} ${cy} Q${cx + s * w * 1.5} ${cy + w * 0.3} ${cx + w * 0.8} ${cy + w * 1.5} Q${cx - w * 1.2} ${cy + w * 1.4} ${cx - w * 0.9} ${cy} Z`, col, 0.7); }
  return o + shape(d`M${x + lean - w * 0.7} ${to} h${w * 1.4} l${w * 0.2} ${w * 1.6} h${-w * 1.8} Z`, col, 0.7) + line(d`M${x + lean - w * 0.8} ${to + 0.2} h${w * 1.6}`, 1.6, '#c9a43a');
}
/** Hair falling behind the shoulders to `to`, straight or in waves. */
function fall(h: Head, col: string, to: number, wide: number, wavy = false): string {
  const X = h.W + 2.5, y = h.T + 12, w = wide, i = X - 6; // (it starts hidden under the hair on top)
  const p = wavy
    ? d`M${50 - i} ${y} C${50 - X - 5} ${h.E} ${50 - X - w} ${h.E + 8} ${50 - X - w * 0.4} ${h.E + 18} C${50 - X - w * 1.6} ${h.E + 27} ${50 - X - w * 0.6} ${to - 6} ${50 - X - w * 0.9} ${to} Q${50 - X + 4} ${to + 3} ${50 - X + 9} ${to - 1} H${50 + X - 9} Q${50 + X - 4} ${to + 3} ${50 + X + w * 0.9} ${to} C${50 + X + w * 0.6} ${to - 6} ${50 + X + w * 1.6} ${h.E + 27} ${50 + X + w * 0.4} ${h.E + 18} C${50 + X + w} ${h.E + 8} ${50 + X + 5} ${h.E} ${50 + i} ${y} Z`
    : d`M${50 - i} ${y} C${50 - X - 3} ${h.E} ${50 - X - w * 0.6} ${h.C} ${50 - X - w * 0.5} ${to} H${50 + X + w * 0.5} C${50 + X + w * 0.6} ${h.C} ${50 + X + 3} ${h.E} ${50 + i} ${y} Z`;
  const ln = both(s => line(d`M${50 + s * (X - 0.5)} ${h.E + 8} Q${50 + s * (X + w * 0.5)} ${h.C} ${50 + s * (X + w * 0.1)} ${to - 1} M${50 + s * (X - 4)} ${h.C - 4} Q${50 + s * (X - 2)} ${h.C + 8} ${50 + s * (X - 4)} ${to - 1}`, 0.55, mix(col, INK, 0.55), 0.8));
  return shape(p, mix(col, INK, 0.12), 1) + ln;
}
function hairOf(p: Royal, sex: 'm' | 'f', h: Head, a: number, col: string): Locks {
  const { W, T, H, E, C } = h, dark = mix(col, INK, 0.55);
  const combed = both(s => d`M${50 + s * 3} ${T + 3} Q${50 + s * (W * 0.7)} ${T + 6} ${50 + s * W} ${H + 4} M${50 + s * 8} ${T + 2.6} Q${50 + s * (W + 0.4)} ${T + 9} ${50 + s * (W + 0.8)} ${E - 6}`);
  const up = d`M${50 - 9} ${H - 3} Q${50 - 8} ${T + 5} ${50 - 4} ${T + 2} M50 ${H - 5} V${T + 2} M${50 + 9} ${H - 3} Q${50 + 8} ${T + 5} ${50 + 4} ${T + 2}`;
  let style = p.hair;
  // children wear their hair more simply
  if (a === 0) style = ({ bald: 'cropped', slick: 'side', topknot: 'side', highBun: 'pigtails', crownBraid: 'pigtails', horns: 'bob', veil: 'long', ringlets: 'waves', sideBraid: 'braids', swept: 'side' } as Partial<Record<Royal['hair'], Royal['hair']>>)[style] ?? style;
  // some kings lose the hair on top with age
  if (sex === 'm' && p.balds && a === 4) style = 'bald';
  if (sex === 'm' && p.balds && a === 1 && style === 'bald') style = 'cropped';
  const thin = sex === 'm' && p.balds && a === 3;
  const long = a === 0 ? C + 9 : 108;
  switch (style) {
    case 'bald': return { back: '', front: !p.balds || a < 3 ? both(s => wash(d`M${50 + s * (W + 0.6)} ${E + 1} Q${50 + s * (W + 1.4)} ${H + 2} ${50 + s * (W - 2)} ${H - 4} Q${50 + s * (W - 2.4)} ${H + 6} ${50 + s * (W - 0.6)} ${E + 1} Z`, col, 0.35)) : both(s => shape(d`M${50 + s * (W - 0.6)} ${E + 6} Q${50 + s * (W + 6)} ${E + 4} ${50 + s * (W + 4.4)} ${E - 6} Q${50 + s * (W + 3.6)} ${H + 3} ${50 + s * (W - 1)} ${H + 2} Q${50 + s * (W - 0.4)} ${E - 4} ${50 + s * (W - 0.6)} ${E + 6} Z`, col, 0.9)) + line(d`M${44} ${H - 9} q5 -2 10 -.6`, 0.5, INK, 0.3) };
    case 'cropped': return { back: '', front: cap(h, col, -2, (thin ? inner.peak : inner.back)(h, -2), -0.8, d`M${50 - 10} ${T + 6} l-1.6 3 M${50 - 4} ${T + 4} l-.8 3.4 M${50 + 3} ${T + 4} l.8 3.4 M${50 + 10} ${T + 6} l1.6 3 M${50 - W + 1} ${H} l-.6 3 M${50 + W - 1} ${H} l.6 3`) };
    case 'side': return { back: '', front: cap(h, col, 0, inner.side(h, 0), 0.6, d`M${58} ${H - 5.4} Q${52} ${T + 5} ${44} ${T + 3} M${56} ${H - 4} Q${44} ${T + 9} ${35} ${H} M${60} ${H - 5} Q${64} ${T + 8} ${50 + W} ${H + 6}`) };
    case 'swept': return { back: fall(h, col, C + 2, 2), front: cap(h, col, 3, inner.back(h, 3), 1, up + combed) };
    case 'slick': return { back: '', front: cap(h, col, 0, inner.peak(h, 0), 0, up + combed) };
    case 'bowl': return { back: fall(h, col, C - 3, 2), front: cap(h, col, 13, inner.fringe(h, 13), 1.6, d`M50 ${T} V${H + 7} M${42} ${T + 2} Q${39} ${H} ${40} ${H + 6.6} M${58} ${T + 2} Q${61} ${H} ${60} ${H + 6.6} M${50 - W} ${H} V${E + 10} M${50 + W} ${H} V${E + 10}`) };
    case 'curly': return { back: a > 0 ? fall(h, col, C + 1, 3, true) : '', front: cap(h, col, 6, inner.back(h, 6), 1) + curls(h, col, 4.6, 200, -20, 1.6, 11) + curls(h, col, 3.6, 155, 25, -6, 5) };
    case 'long': return { back: fall(h, col, long, 5), front: cap(h, col, 14, inner.mid(h, 14), 0.8, combed + d`M50 ${T} V${H - 6}`) };
    case 'waves': return { back: fall(h, col, long, 6, true), front: cap(h, col, 12, inner.side(h, 12), 1.6, d`M58 ${H - 5.4} Q${46} ${T + 6} ${34} ${H + 2} M${58} ${H - 6} Q${50} ${T + 4} ${40} ${T + 4} M60 ${H - 5} Q${66} ${T + 9} ${50 + W + 1} ${E}`) };
    case 'topknot': return { back: shape(d`M${45} ${T + 2} Q${41} ${T - 9} 50 ${T - 10} Q${59} ${T - 9} ${55} ${T + 2} Z`, col) + line(d`M46 ${T - 1} Q50 ${T - 7} ${54} ${T - 1}`, 0.55, dark), front: cap(h, col, 0, inner.back(h, 0), 0, up + combed) + line(d`M${45.4} ${T + 0.6} Q50 ${T + 2.4} ${54.6} ${T + 0.6}`, 2, '#c9a43a') };
    case 'braids': return { back: fall(h, col, C + 2, 2), front: cap(h, col, 8, inner.mid(h, 8), 0.6, combed + d`M50 ${T} V${H - 6}`) + both(s => braid(50 + s * (W + 1.6), E + 9, a === 0 ? C + 6 : 106, col, a === 0 ? 2.4 : 3, s * 1.6)) };
    case 'coils': return { back: `<ellipse cx="50" cy="${n(H + 2)}" rx="${n(W + 9)}" ry="${n(H - T + 11)}" fill="${col}" stroke="${INK}" stroke-width="1"/>` + curls(h, col, 4.2, 215, -35, 7, 17), front: cap(h, col, -3, inner.back(h, -3), 1) + curls(h, col, 3, 165, 15, -4, 8) };
    case 'locs': return { back: both(s => [0, 1, 2, 3].map(i => shape(d`M${50 + s * (W - 5 + i * 2.6)} ${H} Q${50 + s * (W + 1 + i * 2.8)} ${E + 6} ${50 + s * (W - 4 + i * 3.6)} ${(a === 0 ? C : 101) - i * 3} l${s * 3.2} ${-0.4} Q${50 + s * (W + 6 + i * 2.8)} ${E + 4} ${50 + s * (W - 1 + i * 2)} ${H} Z`, col, 0.7)).join('')), front: cap(h, col, 2, inner.back(h, 2), 1.4, up + combed) + [-12, -6, 0, 6, 12].map(x => line(d`M${50 + x * 0.6} ${T} Q${50 + x} ${T + 5} ${50 + x * 1.05} ${H - 3.4}`, 1, dark, 0.7)).join('') };
    case 'bob': return { back: fall(h, col, C - 1, 5), front: cap(h, col, 18, (a === 0 ? inner.fringe : inner.side)(h, 18), 1.6, d`M58 ${H - 5.4} Q${46} ${T + 6} ${34} ${H + 2} M${50 - W - 1} ${H + 4} V${E + 15} M${50 + W + 1} ${H + 4} V${E + 15}`) };
    case 'highBun': return { back: `<ellipse cx="50" cy="${n(T - 5)}" rx="10.5" ry="8.4" fill="${col}" stroke="${INK}"/>` + line(d`M${42} ${T - 5} Q50 ${T - 13} ${58} ${T - 5} M${44} ${T - 1.6} Q50 ${T - 8} ${56} ${T - 1.6}`, 0.55, dark), front: cap(h, col, 2, inner.back(h, 2), 0.4, up + combed) + both(s => line(d`M${50 + s * (W + 0.6)} ${E} q${s * 2.4} 5 ${-s * 0.4} 10`, 1.1, col)) };
    case 'crownBraid': return { back: '', front: cap(h, col, 3, inner.mid(h, 3), 0.4, combed) + Array.from({ length: 11 }, (_, i) => { const t = Math.PI * (0.04 + 0.92 * i / 10), x = 50 - Math.cos(t) * (W + 1.6), y = H + 5 - Math.sin(t) * (H - T + 7); return `<ellipse cx="${n(x)}" cy="${n(y)}" rx="4.4" ry="2.9" transform="rotate(${n(90 - i * 18 + (i % 2 ? 28 : -14))} ${n(x)} ${n(y)})" fill="${col}" stroke="${INK}" stroke-width=".7"/>`; }).join('') };
    case 'sideBraid': return { back: fall(h, col, C - 2, 2), front: cap(h, col, 10, inner.side(h, 10), 1, d`M58 ${H - 5.4} Q${46} ${T + 6} ${34} ${H + 2} M60 ${H - 5} Q${66} ${T + 9} ${50 + W + 1} ${E}`) + braid(50 - W + 1, C - 3, 109, col, 4, 2) };
    case 'horns': return { back: '', front: cap(h, col, 2, inner.mid(h, 2), 0.4, combed + d`M50 ${T} V${H - 6}`) + both(s => { const x = 50 + s * (W + 5), y = E - 1; return dot(x, y, 7, col, 1) + line(d`M${x + s * 4.4} ${y} a4.4 4.4 0 1 0 ${-s * 4.4} ${4.4} M${x + s * 1.6} ${y} a2 2 0 1 0 ${-s * 2} 2`, 0.6, dark); }) };
    case 'ringlets': return { back: fall(h, col, C, 4, true), front: cap(h, col, 6, inner.mid(h, 6), 1.4, combed) + both(s => [0, 1, 2, 3, 4].map(i => `<ellipse cx="${n(50 + s * (W + 3 + (i % 2)))}" cy="${n(E + 8 + i * 7)}" rx="4.4" ry="4.2" fill="${col}" stroke="${INK}" stroke-width=".8"/>` + line(d`M${50 + s * (W + 3) - 3} ${E + 8 + i * 7} q3 -2.6 6 0`, 0.5, dark)).join('')) };
    case 'pigtails': return { back: both(s => shape(d`M${50 + s * W} ${E + 4} Q${50 + s * (W + 13)} ${E + 6} ${50 + s * (W + 9)} ${C + 9} Q${50 + s * (W + 3)} ${C + 4} ${50 + s * (W - 1)} ${E + 9} Z`, col, 0.9)), front: cap(h, col, 5, inner.mid(h, 5), 0.6, combed + d`M50 ${T} V${H - 6}`) + both(s => dot(50 + s * (W + 1.6), E + 7, 1.9, '#a5453a', 0.6)) };
    case 'veil': return { back: shape(d`M${50 - W - 5} ${E} C${50 - W - 8} ${T - 3} ${50 - 14} ${T - 5} 50 ${T - 5} C${50 + 14} ${T - 5} ${50 + W + 8} ${T - 3} ${50 + W + 5} ${E} C${50 + W + 8} ${C} ${50 + W + 15} 104 ${50 + W + 16} 114 H${50 - W - 16} C${50 - W - 15} 104 ${50 - W - 8} ${C} ${50 - W - 5} ${E} Z`, p.trim, 1), front: cap(h, col, -4, inner.mid(h, -4), -0.4, combed) + shape(d`M${50 - W - 3} ${C + 8} C${50 - W - 6.4} ${E} ${50 - W - 5} ${T - 3} 50 ${T - 4} C${50 + W + 5} ${T - 3} ${50 + W + 6.4} ${E} ${50 + W + 3} ${C + 8} L${50 + W - 1} ${C + 2} C${50 + W + 2.4} ${E} ${50 + W - 1} ${T + 4.4} 50 ${T + 3.6} C${50 - W + 1} ${T + 4.4} ${50 - W - 2.4} ${E} ${50 - W + 1} ${C + 2} Z`, p.trim, 1) + line(d`M${50 - W - 1} ${C} Q${50 - W - 4} ${E} ${50 - W + 1} ${H - 2} M${50 + W + 1} ${C} Q${50 + W + 4} ${E} ${50 + W - 1} ${H - 2}`, 0.5, INK, 0.5) };
    default: return { back: '', front: '' };
  }
}
function beardOf(p: Royal, h: Head, a: number, col: string): string {
  if (a === 0 || p.beard === 'none' || !p.beard) return '';
  const { W, E, C, jaw } = h, my = E + (C - E) * 0.7, by = E + (C - E) * 0.52, dark = mix(col, INK, 0.5);
  // a young man's beard has only begun
  if (a === 1) return p.beard === 'stubble' ? '' : wash(d`M${50 - 5.6} ${my - 1.8} Q50 ${my - 5} ${55.6} ${my - 1.8} Q50 ${my - 3.2} ${44.4} ${my - 1.8} Z`, col, 0.75);
  const lip = d`M${50 - 7.4} ${my + 0.4} Q${50 - 5} ${my - 4.6} 50 ${my - 3.4} Q${55} ${my - 4.6} ${57.4} ${my + 0.4} Q${54} ${my - 1.4} 50 ${my - 1.1} Q${46} ${my - 1.4} ${42.6} ${my + 0.4} Z`;
  const down = a === 4 ? 5 : a === 3 ? 2 : 0;
  // a full beard from ear to ear, its end at `to`, round or with its own end
  const full = (to: number, end: string, wide = 0) => shape(d`M${50 - W + 0.4} ${E + 3} C${50 - W + 0.6} ${by + 4} ${50 - 14} ${by + 2} ${50 - 8.4} ${my - 2.4} Q50 ${my - 6.2} ${58.4} ${my - 2.4} C${64} ${by + 2} ${50 + W - 0.6} ${by + 4} ${50 + W - 0.4} ${E + 3} C${50 + W + 1 + wide} ${C - 8} ${50 + jaw + 1 + wide} ${C} ${50 + jaw * 0.6 + wide} ${to - 3} ` + end + d` C${50 - jaw - 1 - wide} ${C} ${50 - W - 1 - wide} ${C - 8} ${50 - W + 0.4} ${E + 3} Z`, col, 1)
    + line(d`M${50 - 11} ${my + 4} Q${50 - 10} ${C} ${50 - 6} ${to - 4} M${50 - 5} ${my + 6} Q${50 - 5} ${C + 1} ${50 - 2.6} ${to - 3} M${50 + 5} ${my + 6} Q${50 + 5} ${C + 1} ${50 + 2.6} ${to - 3} M${50 + 11} ${my + 4} Q${50 + 10} ${C} ${50 + 6} ${to - 4} M${50 - W + 2} ${E + 10} l2.4 6 M${50 + W - 2} ${E + 10} l-2.4 6`, 0.55, dark, 0.8)
    + `<ellipse cx="50" cy="${n(my + 0.6)}" rx="5" ry="2" fill="${mix('#a04a3a', INK, 0.15)}"/>` + line(d`M45 ${my + 0.5} Q50 ${my + 1.3} 55 ${my + 0.5}`, 0.9) + shape(lip, col, 0.7);
  const round = (to: number, wide = 0) => full(to, d`Q${50 + 5} ${to + 1} 50 ${to + 1} Q${50 - 5} ${to + 1} ${50 - jaw * 0.6 - wide} ${to - 3}`, wide);
  switch (p.beard) {
    case 'stubble': return a === 4 ? round(C + 2) : wash(d`M${50 - W + 1} ${E + 6} C${50 - W + 1} ${by + 4} ${50 - 14} ${by + 4} ${50 - 8} ${my - 3} Q50 ${my - 6} 58 ${my - 3} C64 ${by + 4} ${50 + W - 1} ${by + 4} ${50 + W - 1} ${E + 6} C${50 + W - 1.4} ${C - 10} ${50 + jaw} ${C - 7} ${50 + 8} ${C - 1.6} Q50 ${C + 0.4} ${42} ${C - 1.6} C${50 - jaw} ${C - 7} ${50 - W + 1.4} ${C - 10} ${50 - W + 1} ${E + 6} Z`, col, 0.3);
    case 'moustache': return shape(d`M${50 - 10} ${my + 2 + down * 0.4} Q${50 - 6} ${my - 5} 50 ${my - 3.4} Q${56} ${my - 5} ${60} ${my + 2 + down * 0.4} Q${54.6} ${my - 0.6} 50 ${my - 1} Q${45.4} ${my - 0.6} ${40} ${my + 2 + down * 0.4} Z`, col, 0.8);
    case 'handlebar': return shape(d`M${50 - 14} ${my - 4} Q${50 - 12} ${my + 1} ${50 - 8} ${my - 1} Q${50 - 5} ${my - 5} 50 ${my - 3.2} Q${55} ${my - 5} ${58} ${my - 1} Q${62} ${my + 1} ${64} ${my - 4} Q${64.6} ${my + 4} ${57} ${my + 1.8} Q${53} ${my - 0.4} 50 ${my - 0.8} Q${47} ${my - 0.4} ${43} ${my + 1.8} Q${35.4} ${my + 4} ${36} ${my - 4} Z`, col, 0.8);
    case 'goatee': return shape(d`M${50 - 5} ${my + 4.4} Q50 ${my + 6.4} 55 ${my + 4.4} Q${56.4} ${C + 2} 50 ${C + 7 + down} Q${43.6} ${C + 2} 45 ${my + 4.4} Z`, col, 0.9) + line(d`M48.6 ${my + 7} L49.4 ${C + 4} M51.6 ${my + 7} L50.8 ${C + 4}`, 0.5, dark) + shape(lip, col, 0.7);
    case 'chops': return both(s => shape(d`M${50 + s * (W - 0.4)} ${E - 1} C${50 + s * (W + 1.6)} ${by + 4} ${50 + s * (jaw + 3)} ${C - 4} ${50 + s * (jaw - 3)} ${C - 4.6} Q${50 + s * (jaw - 4)} ${my - 1} ${50 + s * (W - 4)} ${E + 4} Z`, col, 0.9) + line(d`M${50 + s * (W - 1.4)} ${E + 6} l${-s} 5 M${50 + s * (jaw)} ${my} l${-s * 1} 5`, 0.5, dark)) + shape(lip, col, 0.7);
    case 'short': return round(C + 2.4 + down * 0.6);
    case 'full': return round(C + 9 + down, 0.6);
    case 'long': return full(C + 23 + down, d`Q${50 + 3} ${C + 24 + down} 50 ${C + 27 + down} Q${50 - 3} ${C + 24 + down} ${50 - jaw * 0.6 - 1} ${C + 20 + down}`, 1);
    case 'forked': return full(C + 13 + down, d`L${50 + 5} ${C + 18 + down} Q${52} ${C + 12} 50 ${C + 6} Q${48} ${C + 12} ${45} ${C + 18 + down} L${50 - jaw * 0.6} ${C + 10 + down}`);
    case 'plaited': return round(C + 6) + braid(50, C + 4, C + 20 + down, col, 3.2);
    default: return '';
  }
}

// ---------------------------------------------------------------- clothes and crowns
const GOLD = '#dcae3e', PALE = '#efe6d2', STEEL = '#aeb2b4', FUR = '#f3ecdc';
function clothes(p: Royal, sex: 'm' | 'f', a: number, main: string): string {
  const y = 93, wide = (sex === 'm' ? 41 : 35) * (a === 0 ? 0.76 : a === 1 ? 0.93 : a === 4 ? 0.95 : 1), X = (k: number) => 50 + k * wide / 41;
  const body = (c: string) => shape(d`M${X(-41)} 121 C${X(-41)} 106 ${X(-33)} ${y + 5} ${X(-12)} ${y} Q50 ${y + 8} ${X(12)} ${y} C${X(33)} ${y + 5} ${X(41)} 106 ${X(41)} 121 Z`, c, 1.1);
  const trim = p.trim, folds = line(d`M${X(-26)} ${y + 9} Q${X(-23)} 112 ${X(-25)} 121 M${X(26)} ${y + 9} Q${X(23)} 112 ${X(25)} 121 M${X(-33)} ${y + 12} Q${X(-32)} 114 ${X(-34)} 121 M${X(33)} ${y + 12} Q${X(32)} 114 ${X(34)} 121`, 0.6, INK, 0.45);
  const vee = (dp: number, c: string) => shape(d`M${X(-12)} ${y} L50 ${y + dp} L${X(12)} ${y} L${X(16)} ${y + 1.4} L50 ${y + dp + 6} L${X(-16)} ${y + 1.4} Z`, c, 0.8);
  switch (p.garb) {
    case 'ermine': return body(main) + folds + shape(d`M${X(-13)} ${y - 2} Q50 ${y + 9} ${X(13)} ${y - 2} L${X(27)} ${y + 5} Q${X(20)} ${y + 20} 50 ${y + 22} Q${X(-20)} ${y + 20} ${X(-27)} ${y + 5} Z`, FUR, 1) + [[-17, 7], [-10, 12], [-3, 16], [5, 11], [12, 13], [18, 7], [0, 10], [-20, 11], [20, 12]].map(([x, z]) => wash(d`M${X(x)} ${y + z} l-1 2.6 l1 .8 l1 -.8 Z`, '#2a1f1a')).join('') + (a ? dot(50, y + 20, 2.6, GOLD, 0.7) : '');
    case 'plate': return body(STEEL) + both(s => shape(d`M${X(s * 14)} ${y + 1} Q${X(s * 40)} ${y + 1} ${X(s * 43)} 118 Q${X(s * 32)} 111 ${X(s * 21)} 114 Q${X(s * 18)} ${y + 9} ${X(s * 14)} ${y + 1} Z`, mix(STEEL, '#ffffff', 0.28), 1) + line(d`M${X(s * 19)} ${y + 6} Q${X(s * 35)} ${y + 7} ${X(s * 38)} 115 M${X(s * 21)} ${y + 11} Q${X(s * 32)} ${y + 12} ${X(s * 34)} 113`, 0.7, INK, 0.7)) + shape(d`M${X(-13)} ${y - 5} Q50 ${y + 4} ${X(13)} ${y - 5} L${X(14)} ${y + 3} Q50 ${y + 12} ${X(-14)} ${y + 3} Z`, mix(STEEL, INK, 0.12), 1) + line(d`M50 ${y + 9} V121`, 0.8) + wash(d`M${X(-20)} 121 L${X(-15)} ${y + 12} Q${X(-12)} 112 ${X(-14)} 121 Z`, '#ffffff', 0.35) + shape(d`M50 ${y + 12} l4.6 5 l-4.6 6 l-4.6 -6 Z`, main, 0.8);
    case 'mail': return body(mix(STEEL, INK, 0.1)) + Array.from({ length: 5 }, (_, r) => line(Array.from({ length: 11 }, (_, i) => d`M${X(-36 + i * 7 + (r % 2) * 3)} ${y + 9 + r * 4.6} q2.4 2.6 4.8 0`).join(' '), 0.55, INK, 0.6)).join('') + shape(d`M${X(-20)} ${y + 4} Q50 ${y + 14} ${X(20)} ${y + 4} L${X(18)} 121 H${X(-18)} Z`, main, 1) + shape(d`M50 ${y + 13} l3 3.6 h4 l-2.4 4 l1.6 4 h-12.4 l1.6 -4 l-2.4 -4 h4 Z`, trim, 0.7);
    case 'collar': return body(main) + folds + shape(d`M${X(-13)} ${y + 3} L${X(-19)} ${y - 13} Q${X(-12)} ${y - 8} ${X(-9)} ${y - 5} L50 ${y + 11} L${X(9)} ${y - 5} Q${X(12)} ${y - 8} ${X(19)} ${y - 13} L${X(13)} ${y + 3} L50 ${y + 18} Z`, trim, 1) + line(d`M50 ${y + 18} V121`, 0.8) + dot(50, y + 21, 1.2, GOLD, 0.5);
    case 'fur': return body(main) + folds + shape(Array.from({ length: 17 }, (_, i) => { const t = i / 16, x = X(-33 + 66 * t), z = y + 4 + Math.abs(t - 0.5) * 6; return `${i ? 'L' : 'M'}${n(x)} ${n(z + 11 + (i % 2 ? 4 : 0))}`; }).join(' ') + d` L${X(24)} ${y - 1} Q50 ${y + 10} ${X(-24)} ${y - 1} Z`, trim, 1) + line(d`M${X(-22)} ${y + 5} l-2 5 M${X(-13)} ${y + 6} l-1 5 M${X(-4)} ${y + 8} v5 M${X(6)} ${y + 8} v5 M${X(14)} ${y + 6} l1 5 M${X(23)} ${y + 5} l2 5`, 0.6, INK, 0.6);
    case 'stole': return body(main) + folds + both(s => shape(d`M${X(s * 11)} ${y} L${X(s * 19)} ${y + 3} L${X(s * 13)} 121 H${X(s * 4)} L${X(s * 5)} ${y + 11} Z`, trim, 0.9) + line(d`M${X(s * 9.6)} ${y + 12} v7 M${X(s * 6.6)} ${y + 15} h${s * 6}`, 1.1, GOLD));
    case 'doublet': return body(main) + shape(d`M${X(-10)} ${y + 1} L${X(-6)} 121 H${X(6)} L${X(10)} ${y + 1} Q50 ${y + 9} ${X(-10)} ${y + 1} Z`, PALE, 0.8) + line(d`M${X(-7)} ${y + 9} L${X(6)} ${y + 13} M${X(7)} ${y + 9} L${X(-6)} ${y + 13} M${X(-6)} ${y + 16} L${X(6)} ${y + 20} M${X(6)} ${y + 16} L${X(-6)} ${y + 20}`, 0.9, trim) + both(s => shape(d`M${X(s * 22)} ${y + 3} Q${X(s * 40)} ${y + 6} ${X(s * 42)} 121 H${X(s * 31)} Q${X(s * 30)} ${y + 14} ${X(s * 22)} ${y + 3} Z`, mix(main, INK, 0.2), 0.9) + line(d`M${X(s * 28)} ${y + 9} L${X(s * 35)} 121 M${X(s * 33)} ${y + 9} L${X(s * 39)} 121`, 1.2, trim));
    case 'ruff': return body(main) + folds + shape(Array.from({ length: 21 }, (_, i) => { const t = Math.PI * i / 20, r = i % 2 ? 24 : 20.6; return `${i ? 'L' : 'M'}${n(50 - Math.cos(t) * r * wide / 41)} ${n(y - 5 + Math.sin(t) * r * 0.62)}`; }).join(' ') + d` Q50 ${y + 3} ${50 - 21 * wide / 41} ${y - 5} Z`, '#fbf7ec', 0.9) + line(Array.from({ length: 9 }, (_, i) => { const t = Math.PI * (i + 1) / 10; return d`M${50 - Math.cos(t) * 11 * wide / 41} ${y - 3 + Math.sin(t) * 6} L${50 - Math.cos(t) * 20 * wide / 41} ${y - 5 + Math.sin(t) * 12.6}`; }).join(' '), 0.5, INK, 0.55);
    case 'gown': return body(main) + folds + shape(d`M${X(-17)} ${y + 1.6} L${X(-14)} ${y + 15} H${X(14)} L${X(17)} ${y + 1.6} L${X(20)} ${y + 2.4} L${X(17)} ${y + 18.4} H${X(-17)} L${X(-20)} ${y + 2.4} Z`, trim, 0.8) + 'NECK' + (a ? line(d`M${X(-12)} ${y + 1} Q50 ${y + 15} ${X(12)} ${y + 1}`, 1.1, GOLD) + shape(d`M50 ${y + 7} l2.4 3 l-2.4 3.4 l-2.4 -3.4 Z`, trim, 0.6) : '');
    case 'brooch': return body(mix(main, INK, 0.18)) + shape(d`M${X(-14)} ${y - 1} C${X(-34)} ${y + 3} ${X(-43)} 108 ${X(-43)} 121 H${X(14)} Q${X(6)} ${y + 13} ${X(16)} ${y + 6} L${X(12)} ${y} Q50 ${y + 7} ${X(-14)} ${y - 1} Z`, main, 1) + line(d`M${X(10)} ${y + 6} Q${X(-10)} ${y + 13} ${X(-26)} 119 M${X(12)} ${y + 8} Q${X(-2)} ${y + 15} ${X(-10)} 120 M${X(6)} ${y + 4} Q${X(-16)} ${y + 7} ${X(-32)} 112`, 0.65, INK, 0.55) + dot(X(13), y + 6.4, 4, GOLD, 0.8) + dot(X(13), y + 6.4, 1.8, trim, 0.5);
    case 'leaves': return body(main) + folds + both(s => [[8, 6, 60], [15, 5, 40], [22, 6.4, 25], [29, 9, 10], [12, 12, 65], [20, 12.6, 40]].map(([x, z, r]) => `<path d="M0 0 Q4 -5 10 0 Q4 5 0 0 Z M1 0 H8" transform="translate(${n(X(s * x))} ${n(y + z)}) rotate(${s > 0 ? r : 180 - r})" fill="${trim}" stroke="${INK}" stroke-width=".7"/>`).join('')) + vee(8, mix(main, INK, 0.25));
    case 'shroud': return body(mix(main, INK, 0.3)) + shape(d`M${X(-15)} ${y - 4} Q50 ${y + 7} ${X(15)} ${y - 4} L${X(30)} ${y + 6} L${X(25)} ${y + 12} L${X(27)} ${y + 19} L${X(17)} ${y + 15} L${X(12)} ${y + 24} L${X(5)} ${y + 16} L50 ${y + 26} L${X(-6)} ${y + 16} L${X(-13)} ${y + 24} L${X(-18)} ${y + 15} L${X(-27)} ${y + 19} L${X(-25)} ${y + 12} L${X(-30)} ${y + 6} Z`, main, 1) + (a ? shape(d`M46.6 ${y + 8.6} a3.6 3.6 0 1 1 6.8 0 l-.8 3 h-5.2 Z`, PALE, 0.8) + dot(48.6, y + 7.6, 0.8, INK) + dot(51.4, y + 7.6, 0.8, INK) : '');
    case 'robe': return body(main) + folds + shape(d`M${X(-13)} ${y - 1} L${X(-19)} ${y + 2.4} L${X(4)} 121 H${X(14)} L${X(-8)} ${y + 6} Z`, trim, 0.9) + shape(d`M${X(13)} ${y - 1} L${X(19)} ${y + 2.4} L${X(-6)} 121 H${X(-16)} L${X(9)} ${y + 5} Z`, trim, 0.9);
    default: return body(main) + folds + vee(9, trim);
  }
}
/** The bare skin a low neckline leaves, drawn over the garment. */
const neckline = (skin: string, a: number) => { const w = (a === 0 ? 0.65 : a === 1 ? 0.8 : 0.854), X = (k: number) => 50 + k * w; return shape(d`M${X(-17)} 94.6 L${X(-14)} 108 H${X(14)} L${X(17)} 94.6 Q50 90 ${X(-17)} 94.6 Z`, skin, 0.8) + line(d`M${X(-10)} 99 Q${X(-5)} 100.6 ${X(-3)} 102 M${X(10)} 99 Q${X(5)} 100.6 ${X(3)} 102`, 0.5, INK, 0.45); };
function crownOf(p: Royal, h: Head, gem: string): string {
  const { W } = h, y = h.H - 4.6, X = (k: number) => 50 + k * (W + 2.4), hair = '#5a3e10';
  const band = (c: string, t = 5) => shape(d`M${X(-1)} ${y + 1} Q50 ${y - 5} ${X(1)} ${y + 1} L${X(1)} ${y - t + 1} Q50 ${y - t - 5} ${X(-1)} ${y - t + 1} Z`, c, 0.9, hair);
  const top = (k: number) => y - 4.2 - (1 - k * k) * 2.8, g = (k: number, r = 1.3, c = gem) => dot(X(k), y - 2.4 - (1 - k * k) * 2.6, r, c, 0.5);
  const points = (ks: number[], tall: number, tip: (x: number, z: number) => string, c = GOLD) => ks.map(k => { const x = X(k), z = top(k); return shape(d`M${x - 4.6} ${z + 1.4} Q${x - 1.6} ${z - tall * 0.3} ${x} ${z - tall} Q${x + 1.6} ${z - tall * 0.3} ${x + 4.6} ${z + 1.4} Z`, c, 0.9, hair) + tip(x, z - tall); }).join('');
  const gems = g(0, 1.7) + both(s => g(s * 0.5) + g(s * 0.86, 1));
  switch (p.crown) {
    case 'points': return points([-0.88, -0.45, 0, 0.45, 0.88], 10, (x, z) => dot(x, z - 0.8, 1.5, GOLD, 0.6)) + band(GOLD) + gems;
    case 'lilies': return [-0.86, 0, 0.86].map(k => { const x = X(k), z = top(k) + 1, s = k ? 0.82 : 1; return `<path d="M0 0 C-2 -4 -3 -8 0 -13 C3 -8 2 -4 0 0 Z M-1 -2 C-7 -2 -8 -8 -4.6 -9 C-5 -6 -2 -5 -1 -2 Z M1 -2 C7 -2 8 -8 4.6 -9 C5 -6 2 -5 1 -2 Z" transform="translate(${n(x)} ${n(z)}) scale(${s})" fill="${GOLD}" stroke="${hair}" stroke-width=".9" stroke-linejoin="round"/>`; }).join('') + points([-0.43, 0.43], 5, (x, z) => dot(x, z, 1.1, PALE, 0.5)) + band(GOLD) + gems;
    case 'arched': return shape(d`M${X(-0.9)} ${y - 4} C${X(-1)} ${y - 21} ${X(-0.3)} ${y - 21} 50 ${y - 18} C${X(0.3)} ${y - 21} ${X(1)} ${y - 21} ${X(0.9)} ${y - 4} Z`, gem, 0.9) + line(d`M${X(-0.9)} ${y - 4} C${X(-0.96)} ${y - 20} ${X(-0.3)} ${y - 21} 50 ${y - 18} C${X(0.3)} ${y - 21} ${X(0.96)} ${y - 20} ${X(0.9)} ${y - 4} M50 ${y - 18} V${y - 6}`, 3.4, hair) + line(d`M${X(-0.9)} ${y - 4} C${X(-0.96)} ${y - 20} ${X(-0.3)} ${y - 21} 50 ${y - 18} C${X(0.3)} ${y - 21} ${X(0.96)} ${y - 20} ${X(0.9)} ${y - 4} M50 ${y - 18} V${y - 6}`, 2, GOLD) + dot(50, y - 20, 2.3, GOLD, 0.7) + line(d`M50 ${y - 27} v6 M47.4 ${y - 25} h5.2`, 1.6, '#9a7420') + band(GOLD) + gems;
    case 'iron': return points([-0.8, -0.27, 0.27, 0.8], 7, () => '', '#7c8084') + band('#8c9094', 6) + both(s => dot(X(s * 0.75), y - 4, 1, '#4a4e52') + dot(X(s * 0.25), y - 5.6, 1, '#4a4e52'));
    case 'laurel': return both(s => [0.98, 0.84, 0.66, 0.46, 0.25].map((k, i) => `<path d="M0 0 Q4.5 -4.4 10 -1 Q5 3.4 0 0 Z" transform="translate(${n(X(s * k))} ${n(y - 1.4 - (1 - k * k) * 3)}) rotate(${s > 0 ? -118 + i * -9 : -62 + i * 9})" fill="${i % 2 ? '#c99a30' : GOLD}" stroke="${hair}" stroke-width=".7"/>`).join('')) + dot(50, y - 4.8, 1.9, gem, 0.6);
    case 'antlers': return both(s => line(d`M${X(s * 0.5)} ${y - 5} C${X(s * 0.8)} ${y - 13} ${X(s * 1.3)} ${y - 13} ${X(s * 1.25)} ${y - 26} M${X(s * 0.8)} ${y - 11.6} L${X(s * 0.62)} ${y - 21} M${X(s * 1.14)} ${y - 14.6} L${X(s * 1.62)} ${y - 21}`, 4, INK) + line(d`M${X(s * 0.5)} ${y - 5} C${X(s * 0.8)} ${y - 13} ${X(s * 1.3)} ${y - 13} ${X(s * 1.25)} ${y - 26} M${X(s * 0.8)} ${y - 11.6} L${X(s * 0.62)} ${y - 21} M${X(s * 1.14)} ${y - 14.6} L${X(s * 1.62)} ${y - 21}`, 2.4, '#c8a878')) + band('#7a5a34', 4) + [-0.7, -0.35, 0, 0.35, 0.7].map(k => `<ellipse cx="${n(X(k))}" cy="${n(y - 2.6 - (1 - k * k) * 2.6)}" rx="3.3" ry="1.9" transform="rotate(${n(k * 40)} ${n(X(k))} ${n(y - 3)})" fill="#6f8f4c" stroke="${INK}" stroke-width=".6"/>`).join('');
    case 'bone': return points([-0.88, -0.45, 0, 0.45, 0.88], 13, () => '', '#e8dfc8') + band('#e8dfc8', 4.6) + shape(d`M46.4 ${y - 5.4} a3.8 3.8 0 1 1 7.2 0 l-.9 3.2 h-5.4 Z`, '#f6f0de', 0.8) + dot(48.4, y - 6, 0.9, INK) + dot(51.6, y - 6, 0.9, INK) + both(s => g(s * 0.6, 1.1));
    case 'rays': return Array.from({ length: 13 }, (_, i) => { const t = Math.PI * (0.08 + 0.84 * i / 12), l = i % 2 ? 7 : 12, c = [50 - Math.cos(t) * (W + 2), y - 1 - Math.sin(t) * 9], e = [50 - Math.cos(t) * (W + 2 + l), y - 1 - Math.sin(t) * (9 + l)]; return shape(d`M${c[0] - Math.sin(t) * 1.9} ${c[1] + Math.cos(t) * 1.9} L${e[0]} ${e[1]} L${c[0] + Math.sin(t) * 1.9} ${c[1] - Math.cos(t) * 1.9} Z`, i % 2 ? '#f0d890' : GOLD, 0.7, hair); }).join('') + band(GOLD, 5) + gems;
    case 'flowers': return [-0.95, -0.7, -0.38, 0, 0.38, 0.7, 0.95].map((k, i) => { const x = X(k), z = y - 2.6 - (1 - k * k) * 3.4, c = i % 2 ? PALE : gem; return `<path d="M0 0 Q3 -3.4 7 -.6 Q3 2.4 0 0 Z" transform="translate(${n(x)} ${n(z)}) rotate(${n(k * 60 - 60)})" fill="#6f8f4c" stroke="${INK}" stroke-width=".6"/>` + [0, 72, 144, 216, 288].map(r => dot(x + Math.cos(r / 57.3) * 2.1, z + Math.sin(r / 57.3) * 2.1, 1.7, c, 0.5)).join('') + dot(x, z, 1.2, GOLD, 0.4); }).join('');
    case 'tiara': return shape(d`M${X(-0.95)} ${y} Q${X(-0.6)} ${y - 8} ${X(-0.3)} ${y - 8.6} Q50 ${y - 12} 50 ${y - 20} Q50 ${y - 12} ${X(0.3)} ${y - 8.6} Q${X(0.6)} ${y - 8} ${X(0.95)} ${y} Q50 ${y - 6} ${X(-0.95)} ${y} Z`, '#d6d9de', 0.9) + dot(50, y - 9, 2.3, gem, 0.6) + both(s => dot(X(s * 0.34), y - 5.8, 1.4, gem, 0.5) + dot(X(s * 0.64), y - 4, 1.1, gem, 0.4)) + dot(50, y - 20.4, 1.5, PALE, 0.5);
    case 'fan': return shape(d`M${X(-1.06)} ${y + 1} C${X(-1.2)} ${y - 13} ${X(-0.5)} ${y - 20} 50 ${y - 22} C${X(0.5)} ${y - 20} ${X(1.2)} ${y - 13} ${X(1.06)} ${y + 1} Q50 ${y - 6} ${X(-1.06)} ${y + 1} Z`, gem, 1) + line(d`M${X(-0.96)} ${y - 2} C${X(-1)} ${y - 11} ${X(-0.4)} ${y - 17} 50 ${y - 18.6} C${X(0.4)} ${y - 17} ${X(1)} ${y - 11} ${X(0.96)} ${y - 2}`, 1.5, GOLD) + [[-0.6, 7], [0.6, 7], [-0.3, 11], [0.3, 11], [0, 8.6]].map(([k, z]) => dot(X(k), y - z, 1.5, k ? PALE : GOLD, 0.5)).join('') + band(GOLD, 3.4);
    case 'spires': return [[-0.8, 9], [-0.4, 15], [0, 21], [0.4, 15], [0.8, 9]].map(([k, t]) => { const x = X(k), z = top(k) + 1.4; return shape(d`M${x - 3.2} ${z} L${x - 2} ${z - t * 0.6} L${x} ${z - t} L${x + 2} ${z - t * 0.6} L${x + 3.2} ${z} Z`, '#b9bec6', 0.9) + line(d`M${x} ${z - 1.6} V${z - t * 0.7}`, 0.6, INK, 0.5); }).join('') + band('#c9cdd4', 4.6) + gems;
    case 'turban': return shape(d`M${X(-1.1)} ${y + 3} C${X(-1.5)} ${y - 13} ${X(-0.6)} ${y - 21} 50 ${y - 21} C${X(0.6)} ${y - 21} ${X(1.5)} ${y - 13} ${X(1.1)} ${y + 3} Q50 ${y - 6} ${X(-1.1)} ${y + 3} Z`, p.trim, 1) + line(d`M${X(-1.1)} ${y + 2} Q${X(-0.2)} ${y - 9} ${X(1.1)} ${y - 11} M${X(1.1)} ${y + 2} Q${X(0.2)} ${y - 9} ${X(-1.1)} ${y - 11} M${X(-0.9)} ${y - 14} Q50 ${y - 14} ${X(0.86)} ${y - 15}`, 0.8, INK, 0.7) + dot(50, y - 7, 2.8, GOLD, 0.7) + dot(50, y - 7, 1.5, gem, 0.5) + shape(d`M50 ${y - 10} Q${46} ${y - 19} 50 ${y - 27} Q${54.6} ${y - 19} 50 ${y - 10} Z`, PALE, 0.8);
    default: return band(GOLD) + gems;
  }
}
/** The heir's circlet: a thin gold band with one stone. */
const circlet = (h: Head, gem: string) => { const y = h.H - 1.6, x = h.W + 1.4; return line(d`M${50 - x} ${y + 3} Q50 ${y - 7} ${50 + x} ${y + 3}`, 2.6, '#5a3e10') + line(d`M${50 - x} ${y + 3} Q50 ${y - 7} ${50 + x} ${y + 3}`, 1.5, GOLD) + shape(d`M50 ${y - 4.6} l2.2 2.8 l-2.2 3 l-2.2 -3 Z`, gem, 0.6); };

let drawn = 0;
/** One of the hundred at one of the five ages (0 child to 4 old), as SVG. `color`: the colour of their clothes (a rival's realm colour). */
export function royalPortrait(sex: 'm' | 'f', index: number, a: number, o: { rank?: RoyalRank; color?: string; dead?: boolean; cls?: string } = {}): string {
  const list = sex === 'f' ? QUEENS : KINGS, p = list[((index % list.length) + list.length) % list.length];
  const h = headOf(p, sex, a), skin = a === 4 ? mix(SKIN[p.skin], '#d8c8b8', 0.14) : SKIN[p.skin], shade = mix(skin, '#5a2c18', 0.24), base = HAIR[p.tone];
  const col = a === 0 ? mix(base, '#ffe9b8', p.tone === 'black' || p.tone === 'raven' ? 0.04 : 0.12) : a === 3 ? mix(base, '#bdb6aa', p.greys ? 0.5 : 0.2) : a === 4 ? (p.greys ? '#ece8df' : mix(base, '#d3cec4', 0.78)) : base;
  const locks = hairOf(p, sex, h, a, col), id = `ry${drawn++}`, { W, E, C } = h, main = o.color ?? p.cloth;
  const neckW = a === 0 ? 5.6 : sex === 'm' ? 9.4 : 6.8, ear = a === 4 ? 1.15 : 1;
  const face = facePath(h), garb = clothes(p, sex, a, main);
  const covered = p.hair === 'veil' && a > 0;
  const streaks = a === 3 && !covered && p.hair !== 'bald' ? both(s => line(d`M${50 + s * (W + 0.8)} ${E - 3} Q${50 + s * (W + 1.4)} ${h.H + 2} ${50 + s * (W - 3)} ${h.H - 5} M${50 + s * (W - 0.4)} ${E - 6} Q${50 + s * (W - 0.4)} ${h.H + 1} ${50 + s * (W - 5.6)} ${h.H - 6}`, 0.9, '#e6e1d6', 0.85)) : '';
  const crowned = o.rank === 'ruler' || o.rank === 'reigned';
  const seat = a === 4 && sex === 'm' ? { ...h, H: h.H + 2.4 } : h; // (a crown sits as low as ever on a bare brow)
  const hat = crowned ? (a === 0 ? `<g transform="translate(50 ${n(h.H - 3)}) scale(.84) translate(-50 ${n(-h.H + 3)})">${crownOf(p, h, p.gem)}</g>` : crownOf(p, seat, p.gem)) : o.rank === 'heir' ? circlet(h, p.gem) : '';
  const s = [
    `<ellipse cx="50" cy="60" rx="46" ry="56" fill="${mix(p.ground, '#f1e6c9', 0.62)}"/>`,
    line(Array.from({ length: 20 }, (_, i) => d`M${34 + i * 5} 2 L${2 + i * 5} 70`).join(' '), 0.45, INK, 0.16),
    locks.back,
    // the neck behind the chin, in shade
    shape(d`M${50 - neckW} ${C - 12} L${50 - neckW - 0.6} 95 Q50 104 ${50 + neckW + 0.6} 95 L${50 + neckW} ${C - 12} Z`, shade, 0.9),
    wash(d`M${50 - neckW + 1.4} ${C + 4} Q50 ${C + 9} ${50 + neckW - 1.4} ${C + 4} L${50 + neckW - 0.4} 95 Q50 103 ${50 - neckW + 0.4} 95 Z`, skin),
    a === 4 ? line(d`M${50 - 3} ${C + 4} Q${50 - 4} 92 ${50 - 2} 97 M${50 + 3} ${C + 4} Q${50 + 4} 92 ${50 + 2} 97`, 0.55, INK, 0.5) : '',
    garb.replace('NECK', neckline(skin, a)),
    covered ? '' : both(k => shape(d`M${50 + k * (W - 0.6)} ${E - 3.4} Q${50 + k * (W + 5 * ear)} ${E - 6} ${50 + k * (W + 4 * ear)} ${E + 2} Q${50 + k * (W + 3)} ${E + 7.4 * ear} ${50 + k * (W - 1)} ${E + 6.4} Z`, skin, 0.9) + line(d`M${50 + k * (W + 2.8)} ${E - 2.4} Q${50 + k * (W + 0.8)} ${E} ${50 + k * (W + 2)} ${E + 3}`, 0.5, INK, 0.6) + (p.earring && a > 0 ? dot(50 + k * (W + 2.2), E + 8.6, 1.5, p.earring === 'gold' ? GOLD : PALE, 0.5) : '')),
    `<clipPath id="${id}f"><path d="${face}"/></clipPath>`,
    `<path d="${face}" fill="${skin}"/>`,
    // the light falls from the left: shade on the right of the face, warmth on the cheeks
    `<g clip-path="url(#${id}f)">` + wash(d`M${50 + W * 0.62} ${h.H - 14} Q${50 + W * 1.02} ${E + 4} ${50 + W * 0.3} ${C + 1} L${50 + W + 4} ${C + 2} V${h.H - 14} Z`, shade, 0.5) + wash(d`M${50 - W} ${h.H - 13} H${50 + W} V${h.H - 1} Q50 ${h.H - 8} ${50 - W} ${h.H + 3} Z`, shade, 0.4)
      + both(k => `<ellipse cx="${n(50 + k * 11)}" cy="${n(E + 9)}" rx="${a === 0 ? 5 : 4.4}" ry="3" fill="#c8503a" opacity="${a === 0 ? 0.26 : a === 1 ? 0.2 : sex === 'f' ? 0.17 : 0.1}"/>`)
      + ((p.face === 'gaunt' && a > 1) || a === 4 ? both(k => wash(d`M${50 + k * W} ${E + 7} Q${50 + k * (W - 6)} ${E + 11} ${50 + k * (W - 6.6)} ${C - 7} L${50 + k * W} ${C - 6} Z`, shade, 0.55)) : '') + '</g>',
    `<path d="${face}" fill="none" stroke="${INK}" stroke-width="1.15" stroke-linejoin="round"/>`,
    a >= 3 ? line(d`M${42} ${h.H + 5} Q50 ${h.H + 3.6} 58 ${h.H + 5}` + (a === 4 ? d` M${40.6} ${h.H + 7.8} Q50 ${h.H + 6.4} 59.4 ${h.H + 7.8} M${43} ${h.H + 2.4} Q50 ${h.H + 1.2} 57 ${h.H + 2.4}` : ''), 0.5, INK, 0.5) + line(d`M48.8 ${E - 6.4} v3 M51.2 ${E - 6.4} v3`, 0.45, INK, 0.45) : '',
    eyes(p, sex, h, a, a === 0 ? skin : mix(skin, sex === 'f' && a < 4 ? '#7a4a50' : '#5a2c18', 0.2)), brows(p, sex, h, a, mix(col, INK, a === 4 ? 0.08 : 0.25)), nose(p, h, a), mouth(p, sex, h, a, skin),
    marks(p, h, a), sex === 'm' ? beardOf(p, h, a, a === 3 && p.greys ? mix(col, '#e6e1d6', 0.2) : col) : '', locks.front, streaks, hat,
  ].join('');
  const gilt = crowned;
  return `<svg class="ruler-portrait royal${o.dead ? ' dead' : ''}${o.cls ? ` ${o.cls}` : ''}" viewBox="0 0 100 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><clipPath id="${id}"><path d="M4 60 A46 56 0 0 1 96 60 L96 60 A46 56 0 0 1 4 60 Z"/></clipPath><g clip-path="url(#${id})">${s}${o.dead ? wash('M54 120 L100 74 V90 L70 120 Z', '#1a1410', 0.85) : ''}</g><ellipse cx="50" cy="60" rx="46" ry="56" fill="none" stroke="${gilt ? '#7a5a18' : INK}" stroke-width="${gilt ? 5 : 3}"/>${gilt ? `<ellipse cx="50" cy="60" rx="46" ry="56" fill="none" stroke="${GOLD}" stroke-width="3"/>` : ''}</svg>`;
}
