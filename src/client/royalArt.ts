// Fifty queens and fifty kings (royals.ts holds who they are), each painted at five ages: child, young, grown,
// middle-aged and old. One person keeps the same bones, skin, eyes, nose, marks and way of wearing their hair all their
// life; the years change the shape of the head, the beard, the lines and the colour of the hair. Painted in SVG,
// 100 x 120, the way of an old court portrait: soft light from the left, hair and fur strand by strand, metal and stones
// that shine, a dark ground and a carved frame. A look only: nothing here changes play.
import { KINGS, QUEENS, type Royal } from './royals';

const DARK = '#1a0f0b';
export const AGE_NAMES = ['child', 'young', 'grown', 'middle-aged', 'old'] as const;
/** Which of the five pictures shows someone of this age. */
export const agePicture = (years: number): number => (years < 14 ? 0 : years < 25 ? 1 : years < 40 ? 2 : years < 56 ? 3 : 4);
export type RoyalRank = 'ruler' | 'reigned' | 'heir' | 'regent' | null | undefined;

const mix = (a: string, b: string, t: number) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
/** How light a colour is, 0 to 1. */
const light = (c: string) => (parseInt(c.slice(1, 3), 16) * 0.3 + parseInt(c.slice(3, 5), 16) * 0.59 + parseInt(c.slice(5, 7), 16) * 0.11) / 255;
const n = (x: number) => String(Math.round(x * 10) / 10);
const n2 = (x: number) => String(Math.round(x * 100) / 100);
/** Numbers in a path template, rounded. */
const d = (s: TemplateStringsArray, ...v: number[]) => s.reduce((o, t, i) => o + t + (i < v.length ? n2(v[i]) : ''), '');
const fill = (path: string, c: string, o = 1, more = '') => `<path d="${path}" fill="${c}"${o < 1 ? ` opacity="${n2(o)}"` : ''}${more}/>`;
const line = (path: string, w: number, c: string, o = 1, more = '') => `<path d="${path}" fill="none" stroke="${c}" stroke-width="${n2(w)}" stroke-linecap="round" stroke-linejoin="round"${o < 1 ? ` opacity="${n2(o)}"` : ''}${more}/>`;
const oval = (x: number, y: number, rx: number, ry: number, c: string, o = 1, more = '') => `<ellipse cx="${n2(x)}" cy="${n2(y)}" rx="${n2(rx)}" ry="${n2(ry)}" fill="${c}"${o < 1 ? ` opacity="${n2(o)}"` : ''}${more}/>`;
/** A row of round beads along a path. */
const beads = (path: string, size: number, gap: number, c: string, o = 1) => line(path, size, c, o, ` stroke-dasharray="0 ${n2(gap)}"`);
/** The same on both sides of the face. */
const both = (f: (s: 1 | -1) => string) => f(-1) + f(1);

/** One portrait's paints: its gradients, blurs and patterns (each named for this drawing), and its own run of chance. */
class Brush {
  private defs: string[] = []; private known = new Map<string, string>(); private s: number;
  /** `fine`: with every hair and thread; without, a lighter drawing for a small picture, where they could not be seen. */
  constructor(readonly id: string, seed: number, readonly fine = true) { this.s = seed >>> 0; }
  rnd(): number { this.s = (this.s + 0x6d2b79f5) >>> 0; let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  /** From -k to k. */
  off(k: number): number { return (this.rnd() * 2 - 1) * k; }
  private def(key: string, make: (id: string) => string): string {
    let id = this.known.get(key);
    if (!id) { id = `${this.id}x${this.known.size}`; this.known.set(key, id); this.defs.push(make(id)); }
    return id;
  }
  private stops(c: string[]) { return c.map((x, i) => `<stop offset="${n2(i / (c.length - 1))}" stop-color="${x.slice(0, 7)}"${x.length > 7 ? ` stop-opacity="${n2(parseInt(x.slice(7), 16) / 255)}"` : ''}/>`).join(''); }
  /** A gradient over the shape it fills, from (x1,y1) to (x2,y2) in shares of it. */
  lin(c: string[], x1 = 0, y1 = 0, x2 = 1, y2 = 0): string { return `url(#${this.def(`l${c}${x1},${y1},${x2},${y2}`, id => `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${this.stops(c)}</linearGradient>`)})`; }
  rad(c: string[], x = 0.5, y = 0.5, r = 0.5): string { return `url(#${this.def(`r${c}${x},${y},${r}`, id => `<radialGradient id="${id}" cx="${x}" cy="${y}" r="${r}">${this.stops(c)}</radialGradient>`)})`; }
  blur(k: number): string { return !this.fine && k < 0.6 ? '' : ` filter="url(#${this.def(`b${k}`, id => `<filter id="${id}" filterUnits="userSpaceOnUse" x="-25" y="-10" width="150" height="150"><feGaussianBlur stdDeviation="${k}"/></filter>`)})"`; }
  /** What lies above throws a soft shadow down and to the right. */
  cast(inner: string, k = 1, o = 0.5): string { return !this.fine && k < 0.8 ? inner : inner ? `<g filter="url(#${this.def(`s${k},${o}`, id => `<filter id="${id}" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="${n2(k * 0.5)}" dy="${n2(k * 0.9)}" stdDeviation="${k}" flood-color="#140806" flood-opacity="${o}"/></filter>`)})">${inner}</g>` : ''; }
  tile(w: number, h: number, inner: string): string { return `url(#${this.def(`p${w},${h}${inner}`, id => `<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse">${inner}</pattern>`)})`; }
  clip(path: string, inner: string, holes = false): string { return `<g clip-path="url(#${this.def(`c${path}`, id => `<clipPath id="${id}"><path d="${path}"${holes ? ' clip-rule="evenodd"' : ''}/></clipPath>`)})">${inner}</g>`; }
  get all(): string { return `<defs>${this.defs.join('')}</defs>`; }
}

const SKIN = { pale: '#f6dfc8', fair: '#efcfae', rose: '#f0c6a8', tan: '#d9a878', olive: '#c99c6c', bronze: '#b27a4e', brown: '#8d5b3a', deep: '#66402a' } as const;
const HAIR = { black: '#2a211d', raven: '#2d2f3a', brown: '#5a3a22', chestnut: '#7d4524', auburn: '#94401f', red: '#c0572a', gold: '#d3a24a', flax: '#e6cd8c', ash: '#8f8068', sand: '#b08a56' } as const;
const EYE = { blue: '#4a78a0', green: '#5a8050', brown: '#5e3c20', dark: '#33231a', grey: '#76828a', hazel: '#8a6a30', amber: '#b07820', violet: '#75609a' } as const;
export type Skin = keyof typeof SKIN; export type Hair = keyof typeof HAIR; export type Eye = keyof typeof EYE;
const GOLD = '#dcae3e', PALE = '#efe6d2';
const METALS = {
  gold: ['#8a5a18', '#f0cc62', '#fff4c4', '#d9a336', '#8c5c18', '#e2b144', '#6e4410'],
  steel: ['#4c5258', '#b4bcc2', '#f6fafc', '#99a1a8', '#565d64', '#b0b8be', '#3e444a'],
  silver: ['#7e8694', '#dfe4ec', '#ffffff', '#bcc4d0', '#808896', '#d8dee8', '#6a7280'],
  bone: ['#9a8a68', '#ece2c6', '#fffaea', '#d8cba8', '#a49470', '#e4d9ba', '#7e6e50'],
  bronze: ['#4e3018', '#a87844', '#d8ac74', '#8e602e', '#54341a', '#94683a', '#3c2410'],
} as const;
type Metal = keyof typeof METALS;
const metal = (b: Brush, m: Metal, slope = 0.25) => b.lin([...METALS[m]], 0, 0, 1, slope);
const rim = (m: Metal) => ({ gold: '#4e2e0a', steel: '#23282d', silver: '#3e4450', bone: '#5a4a30', bronze: '#2a180a' })[m];

/** The measures of a head at each age: half width, top of the skull, hairline, eyes, chin. */
interface Head { W: number; T: number; H: number; E: number; C: number; jaw: number; chin: number; eye: number }
const FACES: Record<Royal['face'], [number, number, number, number]> = { // half width, jaw, chin width, length
  oval: [18.5, 13, 5, 0], round: [19.8, 14.6, 6.4, -1.6], long: [17, 12.5, 5.5, 3], square: [18.8, 14.8, 7, 0.8], heart: [18.9, 12.4, 4.6, 0], gaunt: [17.5, 11.5, 6, 2],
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

// ---------------------------------------------------------------- strands
/** A cubic curve: start, two controls, end. */
type Curve = [number, number, number, number, number, number, number, number];
type Pt = [number, number];
const at = (c: Curve, t: number): Pt => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, e = 3 * u * t * t, f = t * t * t; return [a * c[0] + b * c[2] + e * c[4] + f * c[6], a * c[1] + b * c[3] + e * c[5] + f * c[7]]; };
const between = (a: Curve, b: Curve, t: number) => a.map((x, i) => x + (b[i] - x) * t) as Curve;
/** The same curve on the other side of the face. */
const flip = (c: Curve, s: 1 | -1): Curve => (s > 0 ? c : c.map((x, i) => (i % 2 ? x : 100 - x)) as Curve);
const path = (c: Curve, start = 'M') => start + d`${c[0]} ${c[1]}C${c[2]} ${c[3]} ${c[4]} ${c[5]} ${c[6]} ${c[7]}`;
const back = (c: Curve): Curve => [c[6], c[7], c[4], c[5], c[2], c[3], c[0], c[1]];
/** A smooth line through points. */
const smooth = (p: Pt[], start = 'M') => { let o = start + d`${p[0][0]} ${p[0][1]}`; for (let i = 1; i < p.length - 1; i++) o += d`Q${p[i][0]} ${p[i][1]} ${(p[i][0] + p[i + 1][0]) / 2} ${(p[i][1] + p[i + 1][1]) / 2}`; const l = p[p.length - 1]; return o + d`L${l[0]} ${l[1]}`; };

/** The tones of a head of hair, dark to bright. */
interface Tones { deep: string; low: string; mid: string; high: string; gloss: string }
function tonesOf(col: string): Tones {
  const l = light(col), dull = [1, 3, 5].map(i => parseInt(col.slice(i, i + 2), 16)), shine = l < 0.2 ? '#8c93ab' : l > 0.7 ? '#ffffff' : Math.max(...dull) - Math.min(...dull) < 46 ? '#f0ece6' : '#ffdf9e';
  return { deep: mix(col, DARK, l > 0.7 ? 0.5 : 0.68), low: mix(col, DARK, l > 0.7 ? 0.22 : 0.36), mid: col, high: mix(col, shine, l < 0.2 ? 0.26 : 0.34), gloss: mix(col, shine, l < 0.2 ? 0.5 : 0.66) };
}
/** Many strokes in the tones of the hair: more light ones where `lit` is near 1. */
class Strands {
  private by: Record<keyof Tones, string> = { deep: '', low: '', mid: '', high: '', gloss: '' };
  private seen = 0;
  constructor(private b: Brush, private t: Tones, private w = 0.5) {}
  add(p: string, lit = 0.5): void { if (!this.b.fine && ++this.seen % 3) return; const r = this.b.rnd() * 0.75 + lit * 0.5 - 0.12; this.by[r < 0.2 ? 'deep' : r < 0.45 ? 'low' : r < 0.68 ? 'mid' : r < 0.94 ? 'high' : 'gloss'] += p; }
  toString(): string { return (['deep', 'low', 'mid', 'high', 'gloss'] as const).map((k, i) => (this.by[k] ? line(this.by[k], this.w * (this.b.fine ? 1 : 1.7) * [1.2, 1.1, 1, 0.85, 0.65][i], this.t[k], [0.75, 0.8, 0.85, 0.8, 0.75][i]) : '')).join(''); }
}
interface Lay { n?: number; w?: number; wave?: number; turns?: number; lit?: number; dim?: number; ragged?: number }
/** A lock of hair between two guide curves, its strands running along them. */
function lock(b: Brush, t: Tones, a: Curve, z: Curve, o: Lay = {}): string {
  const count = o.n ?? 34, wave = o.wave ?? 0, lit = o.lit ?? 0.5, ph = b.rnd() * 6;
  const wavy = (c: Curve, k: number, j = 0): Pt[] => Array.from({ length: 10 }, (_, i) => { const u = i / 9, p = at(c, u); return [p[0] + Math.sin(u * (o.turns ?? 3) * Math.PI + ph * 0.3 + k * 0.7) * wave * Math.min(1, u * 2.4) + j * u, p[1]]; });
  const edge = wave ? smooth(wavy(a, 0)) + smooth(wavy(z, 1).reverse(), 'L') + 'Z' : path(a) + path(back(z), 'L') + 'Z';
  const base = o.dim ? mix(t.mid, DARK, o.dim) : t.mid, s = new Strands(b, o.dim ? { deep: mix(t.deep, DARK, o.dim), low: mix(t.low, DARK, o.dim), mid: mix(t.mid, DARK, o.dim), high: mix(t.high, DARK, o.dim), gloss: mix(t.high, DARK, o.dim) } : t, o.w ?? 0.5);
  for (let i = 0; i < count; i++) {
    const k = (i + 0.5 + b.off(0.45)) / count, c = between(a, z, k), end = b.off(o.ragged ?? 1.6);
    c[7] += end; c[2] += b.off(0.8); c[4] += b.off(0.8);
    s.add(wave ? smooth(wavy(c, k, b.off(0.8))) : path(c), lit * (0.45 + 1.1 * Math.sin(Math.PI * Math.min(1, k * 1.05))));
  }
  return fill(edge, b.lin([mix(base, t.high, 0.12), base, mix(base, t.deep, 0.45)], 0.1, 0, 0.6, 1)) + line(edge, 0.45, t.deep, 0.7) + s;
}
/** Hair combed from one edge to another, its strands crossing between them. */
function comb(b: Brush, t: Tones, from: Curve, to: Curve, o: Lay & { lift?: number; ahead?: number } = {}): string {
  const count = o.n ?? 40, s = new Strands(b, t, o.w ?? 0.5), edge = path(from) + path(back(to), 'L') + 'Z';
  for (let i = 0; i < count; i++) {
    const k = (i + 0.5 + b.off(0.5)) / count, p = at(from, k), q = at(to, Math.min(1, Math.max(0, k + (o.ahead ?? 0) + b.off(0.02))));
    s.add(d`M${p[0]} ${p[1]}Q${(p[0] + q[0]) / 2 + b.off(0.5)} ${(p[1] + q[1]) / 2 - (o.lift ?? 1.4)} ${q[0]} ${q[1]}`, (o.lit ?? 0.5) * (0.6 + 0.8 * Math.sin(Math.PI * k)));
  }
  return fill(edge, b.lin([t.high, t.mid, mix(t.mid, t.deep, 0.5)], 0.2, 0, 0.8, 1)) + line(edge, 0.4, t.deep, 0.6) + s;
}
/** One round curl. */
function curl(b: Brush, t: Tones, x: number, y: number, r: number, lit = 0.5): string {
  const s = new Strands(b, t, r * 0.13), a0 = b.rnd() * 6.3;
  for (let i = 0; i < 6; i++) { const q = r * (0.92 - i * 0.14), a = a0 + i * 0.5, e = a + 3.4 + b.off(0.6); s.add(d`M${x + Math.cos(a) * q} ${y + Math.sin(a) * q}A${q} ${q} 0 1 1 ${x + Math.cos(e) * q} ${y + Math.sin(e) * q}`, lit + (i < 3 ? 0.1 : -0.15)); }
  return oval(x, y, r, r * 0.95, b.rad([t.high, t.mid, t.low, t.deep], 0.36, 0.3, 0.75)) + s;
}
/** Curls along an arc round the head. */
function curls(b: Brush, t: Tones, h: Head, r: number, from: number, to: number, out: number, count: number): string {
  let o = '';
  for (let i = 0; i <= count; i++) { const g = (from + (to - from) * i / count) * Math.PI / 180, x = 50 + Math.cos(g) * (h.W + out) + b.off(0.7), y = h.H + 7 - Math.sin(g) * (h.H - h.T + 6.6 + out) + b.off(0.7); o += curl(b, t, x, y, r * (0.88 + b.rnd() * 0.24), 0.62 - (x - 50) / 90); }
  return o;
}
/** A braid hanging from (x, y) down to `to`, tied with gold. */
function braid(b: Brush, t: Tones, x: number, y: number, to: number, w: number, lean = 0): string {
  let o = '';
  const k = Math.max(3, Math.round((to - y) / (w * 1.05))), wd = (i: number) => w * (1 - 0.25 * i / k);
  for (let i = 0; i < k; i++) {
    const u = i / k, cx = x + lean * u, cy = y + (to - y) * u, s = i % 2 ? 1 : -1, q = wd(i), st = new Strands(b, t, 0.36);
    const lobe = d`M${cx - s * q} ${cy - q * 0.1}C${cx + s * q * 0.1} ${cy - q * 0.5} ${cx + s * q * 1.5} ${cy + q * 0.1} ${cx + s * q * 1.05} ${cy + q * 1.2}C${cx + s * q * 0.7} ${cy + q * 2} ${cx - s * q * 0.5} ${cy + q * 1.5} ${cx - s * q} ${cy - q * 0.1}Z`;
    for (let j = 0; j < 5; j++) { const m = j / 4; st.add(d`M${cx - s * q * 0.85} ${cy + q * 0.05}Q${cx + s * q * (0.9 - m * 0.75)} ${cy + q * (0.05 + m * 0.75)} ${cx + s * q * (0.95 - m * 0.75)} ${cy + q * (1.2 + m * 0.25)}`, 0.62); }
    o += fill(lobe, b.lin([t.high, t.mid, t.deep], 0.2, 0, 0.7, 1)) + line(lobe, 0.35, t.deep, 0.8) + st;
  }
  const s = new Strands(b, t, 0.4), e = x + lean, q = wd(k);
  for (let i = 0; i < 12; i++) s.add(d`M${e + b.off(q * 0.5)} ${to + 1}Q${e + b.off(q)} ${to + q * 1.2} ${e + b.off(q * 0.7)} ${to + q * 2.2}`);
  return o + s + fill(d`M${e - q * 0.85} ${to - 0.2}h${q * 1.7}v1.9h${-q * 1.7}Z`, metal(b, 'gold')) + line(d`M${e - q * 0.85} ${to + 0.7}h${q * 1.7}`, 0.25, rim('gold'), 0.7);
}

// ---------------------------------------------------------------- the face
interface Flesh { base: string; lit: string; shade: string; deep: string; blush: string }
function fleshOf(skin: string): Flesh {
  const l = light(skin);
  return { base: skin, lit: mix(skin, l < 0.45 ? '#ffd0a0' : '#fff3de', l < 0.45 ? 0.36 : 0.55), shade: mix(skin, l < 0.45 ? '#2a100c' : '#8a4028', l < 0.45 ? 0.42 : 0.4), deep: mix(skin, '#3a120c', l < 0.45 ? 0.68 : 0.66), blush: l < 0.45 ? '#a03820' : '#d4543e' };
}
interface Look { p: Royal; king: boolean; h: Head; a: number; f: Flesh; b: Brush }

function eyes({ p, king, h, a, f, b }: Look): string {
  const gap = p.face === 'round' ? 8.5 : 8.1, y = h.E, girl = !king && a > 0;
  const [ew, eh, tilt] = ({ round: [4.5, 2.75, -0.1], almond: [4.9, 2.35, -0.8], narrow: [4.9, 1.75, -0.6], sad: [4.7, 2.3, 0.75], wide: [5, 2.9, -0.4] } as const)[p.eyes];
  const w = ew * 1.06 * (a === 0 ? 1.02 : a === 4 ? 0.95 : 1) * (king && a > 0 ? 0.95 : 1), t = eh * (king ? 0.93 : 0.88) * h.eye * (a === 4 ? 0.88 : 1) * (king && a > 1 ? 0.88 : 1) * (a === 0 ? 1.06 : 1);
  const iris = EYE[p.eye], r = Math.min(2.8, Math.max(2.2, t * 1.2)) * (a === 0 ? 1.08 : 1);
  return both(s => {
    const cx = 50 + s * gap, out = cx + s * w, inn = cx - s * w, yi = y + 0.7, yo = y + tilt;
    const top = (dy: number, g = 0) => d`C${cx - s * w * 0.55} ${y - t * 1.35 + dy} ${cx + s * (w * 0.5 + g)} ${y - t * 1.42 + dy + tilt * 0.4} ${out + s * g} ${yo + dy * 0.35}`;
    const white = d`M${inn} ${yi}` + top(0) + d`C${cx + s * w * 0.5} ${y + t * 1.12} ${cx - s * w * 0.35} ${y + t * 1.08} ${inn} ${yi}Z`;
    const ix = cx - s * 0.1, iy = y - t * 0.16;
    let o = '';
    // the socket: warm shade over and under the eye
    o += oval(cx + s * 0.4, y - t - 1.4, w * 1.05, 2.3, f.shade, a === 0 ? 0.35 : king ? 0.62 : 0.5, b.blur(1)) + oval(cx - s * (w - 0.6), y - 1, 1.9, 2.6, f.shade, a === 0 ? 0.25 : 0.55, b.blur(1));
    if (girl && a < 4) o += oval(cx + s * 1.2, y - t - 0.5, w, 1.5, mix(p.gem, f.shade, 0.6), 0.4, b.blur(0.6));
    o += oval(cx, y + t + 1.5, w * 0.85, 0.9, a >= 3 ? f.shade : f.lit, a >= 3 ? 0.5 : 0.45, b.blur(0.6));
    // the ball of the eye, shaded under the lid
    o += fill(white, b.lin(['#8e7f76', '#e2dad0', '#f1ebe2', '#c9bbae'], 0, 0, 0, 1));
    const spokes = Array.from({ length: 14 }, (_, i) => { const g = i / 14 * 6.283 + b.off(0.12); return d`M${ix + Math.cos(g) * r * 0.45} ${iy + Math.sin(g) * r * 0.45}L${ix + Math.cos(g) * r * 0.88} ${iy + Math.sin(g) * r * 0.88}`; }).join('');
    o += b.clip(white, oval(ix, iy, r, r, b.rad([mix(iris, '#ffffff', 0.35), mix(iris, '#ffffff', 0.12), iris, mix(iris, DARK, 0.75)], 0.5, 0.62, 0.52)) + line(spokes, 0.22, mix(iris, '#fff2c8', 0.55), 0.55) + oval(ix, iy, r * 0.46, r * 0.46, '#0d0807')
      + line(d`M${ix - r * 0.6} ${iy + r * 0.55}Q${ix} ${iy + r * 0.98} ${ix + r * 0.6} ${iy + r * 0.5}`, 0.45, mix(iris, '#ffffff', 0.55), 0.6)
      + fill(d`M${inn} ${yi}` + top(0) + d`L${out} ${y - t * 2}L${inn} ${y - t * 2}Z`, DARK, 1) + line(d`M${inn} ${yi}` + top(0.6), 1.9, '#2a1410', 0.55, b.blur(0.4))
      + oval(inn + s * 0.5, yi - 0.1, 0.75, 0.55, '#d08a78', 0.85));
    o += oval(ix - 0.8, iy - 0.75, 0.48, 0.55, '#ffffff', 0.95) + oval(ix + 0.9, iy + 0.95, 0.3, 0.3, '#ffffff', 0.6);
    // lids: the fold, the lashes, the lower rim
    const fold = a === 4 ? 1 : p.eyes === 'narrow' ? 1.15 : 1.6;
    o += line(d`M${inn + s * 0.7} ${y - t * 0.55 - fold * 0.6}C${cx - s * w * 0.4} ${y - t * 1.35 - fold} ${cx + s * w * 0.5} ${y - t * 1.42 - fold} ${out + s * 0.7} ${yo - fold * 0.45}`, 0.42, f.deep, a === 0 ? 0.5 : 0.75);
    o += line(d`M${cx - s * 1.8} ${y - t * 1.08 - fold * 0.45}Q${cx} ${y - t * 1.2 - fold * 0.5} ${cx + s * 2} ${y - t * 1.06 - fold * 0.45}`, 0.6, f.lit, 0.5, b.blur(0.3));
    o += fill(d`M${inn - s * 0.2} ${yi + 0.1}` + top(0.1, 0.5) + d`C${cx + s * w * 0.55} ${y - t * 1.42 - (girl ? 1.05 : 0.7)} ${cx - s * w * 0.5} ${y - t * 1.35 - 0.45} ${inn - s * 0.2} ${yi + 0.1}Z`, a === 4 ? '#3a2018' : '#1c0e0a');
    o += line(d`M${inn + s * 1.2} ${yi + 0.5}C${cx - s * w * 0.3} ${y + t * 1.15} ${cx + s * w * 0.5} ${y + t * 1.18} ${out} ${yo + 0.1}`, 0.35, f.deep, 0.8);
    if (girl) o += line([0.5, 0.62, 0.73, 0.83, 0.92, 1].map((k, i) => { const q = at([inn, yi, cx - s * w * 0.55, y - t * 1.35, cx + s * w * 0.5, y - t * 1.42 + tilt * 0.4, out, yo], k), l = (a === 4 ? 0.45 : 0.8) + i * 0.12; return d`M${q[0]} ${q[1]}q${s * l * 0.35} ${-l * 0.75} ${s * l * (0.35 + i * 0.16)} ${-l * (1.1 - i * 0.1)}`; }).join(''), 0.34, '#1c0e0a', 0.95) + line([0.35, 0.55, 0.75, 0.9].map(k => { const q = at([inn, yi, cx - s * w * 0.35, y + t * 1.08, cx + s * w * 0.5, y + t * 1.12, out, yo], k); return d`M${q[0]} ${q[1]}l${s * 0.3} 0.5`; }).join(''), 0.2, '#1c0e0a', 0.45);
    // the years: folds under the eyes, crow's feet
    if (a >= 3) o += crease(b, f, d`M${inn + s * 1} ${y + t + 1.1}Q${cx - s * 0.5} ${y + t + 3.1} ${out - s * 1} ${y + t + 1.7}`, a === 4 ? 0.8 : 0.5) + crease(b, f, d`M${out + s * 1.5} ${yo - 0.5}q${s * 1.6} -.9 ${s * 2.8} -1.4M${out + s * 1.6} ${yo + 0.6}q${s * 1.6} .2 ${s * 3} .5`, a === 4 ? 0.7 : 0.45);
    if (a === 4) o += crease(b, f, d`M${out + s * 1.2} ${yo + 1.7}q${s * 1.4} 1 ${s * 2.5} 2.3M${inn + s * 1.8} ${y + t + 3}Q${cx} ${y + t + 5.2} ${out} ${y + t + 3.3}`, 0.5) + fill(d`M${cx - s * 1} ${y - t * 1.05 - 1.3}Q${out - s * 1} ${y - t - 1.6} ${out + s * 1.2} ${yo + 0.7}Q${out - s * 1.2} ${y - t * 0.8} ${cx - s * 1} ${y - t * 1.05 - 1.3}Z`, f.base, 0.8);
    return o;
  });
}
/** A line in the skin: a soft dark furrow with a lit edge under it. */
const crease = (b: Brush, f: Flesh, p: string, o = 0.6) => line(p, 1.1, f.shade, o * 0.9, b.blur(0.35)) + line(p, 0.32, f.deep, o) + line(p, 0.4, f.lit, o * 0.55, ' transform="translate(0 .7)"');
function brows({ p, king, h, a, b }: Look, col: string): string {
  const thick = ({ thin: 0.9, soft: 1.4, heavy: 2.3, arched: 1.3, stern: 1.9, flat: 1.7 } as const)[p.brows] * (king ? 1.05 : 0.78) * (a === 0 ? 0.62 : a === 4 && king ? 1.3 : 1);
  const [i, m, o] = ({ thin: [0, -1.7, -0.2], soft: [0, -1.6, 0.4], heavy: [0.3, -1.1, 0.5], arched: [0.5, -2.8, 0.5], stern: [1.7, -0.9, -0.9], flat: [0, -0.7, 0.2] } as const)[p.brows];
  const y = h.E - 6.4 - (p.eyes === 'wide' ? 0.6 : 0), t = tonesOf(col);
  return both(s => {
    const c: Curve = [50 + s * 3.7, y + i, 50 + s * 7, y + i * 0.4 + m * 0.75, 50 + s * 11, y + m * 1.15, 50 + s * 14.3, y + o + 0.4], st = new Strands(b, { ...t, gloss: t.high }, king ? 0.42 : 0.34);
    let under = '';
    for (let k = 0; k < 34; k++) { const u = k / 33, q = at(c, u), v = thick * (u < 0.15 ? 0.6 + u * 2.6 : 1 - (u - 0.15) * 0.85), z = b.off(v * 0.5); st.add(d`M${q[0]} ${q[1] + z + 0.3}q${s * (0.5 + u * 0.5)} ${-0.75 + u * 1} ${s * (1.1 + u * 0.8)} ${-1.05 + u * 1.7 - z * 0.3}`, 0.25); if (k % 11 === 0) under += (k ? 'L' : 'M') + d`${q[0]} ${q[1]}`; }
    return line(under, thick * 0.95, col, king ? 0.55 : 0.45, b.blur(0.4)) + st;
  });
}
function nose({ p, king, h, a, f, b }: Look): string {
  const k = a === 0 ? 0.66 : a === 1 ? 0.94 : a === 4 ? 1.12 : 1, y = h.E + (h.C - h.E) * 0.45 * (a === 0 ? 0.9 : 1);
  const [w, drop, bump] = ({ straight: [3.1, 0, 0], hooked: [3.1, 1.7, 1.1], button: [2.8, -1.2, 0], broad: [4.4, 0, 0], long: [3, 1.9, 0.2], roman: [3.4, 0.8, 1.3], snub: [3.4, -1.5, -0.3] } as const)[p.nose];
  const by = y + drop * k, W = w * (a === 0 ? 0.82 : k) * (king ? 1.06 : 0.94), top = h.E - 3, br = 1.5 + bump * 0.25, strong = a === 0 ? 0.45 : king ? 1 : 0.8;
  let o = fill(d`M${50 + br} ${top}C${50 + br + bump * 0.7} ${top + 5} ${50 + br + bump + 0.2} ${by - 7} ${50 + W * 0.95} ${by - 2.4}Q${50 + W * 1.7} ${by - 0.6} ${50 + W * 1.25} ${by + 1.1}L${50 + W * 0.3} ${by - 1}C${50 + 0.5 + bump * 0.5} ${by - 6} ${50 + 0.6} ${top + 4} ${50 + br} ${top}Z`, f.shade, 0.72 * strong, b.blur(0.65));
  o += fill(d`M${50 - br - 0.4} ${top + 1}Q${50 - br - 0.6} ${by - 7} ${50 - W * 1.1} ${by - 2.2}Q${50 - W * 0.8} ${by - 6} ${50 - br + 0.3} ${top + 1}Z`, f.shade, 0.45 * strong, b.blur(0.6));
  // under the tip, and the shadow it throws on the lip
  o += oval(50 + 0.4, by + 1.5, W * 1.15, 1.1, f.deep, 0.45 * (a === 0 ? 0.7 : 1), b.blur(0.6));
  o += both(s => line(d`M${50 + s * W * 0.95} ${by - 2.3}C${50 + s * W * 1.5} ${by - 1.6} ${50 + s * W * 1.5} ${by + 0.5} ${50 + s * W * 0.95} ${by + 0.75}`, a === 0 ? 0.5 : 0.8, f.deep, s > 0 ? 0.6 : 0.38, b.blur(0.25)) + `<ellipse cx="${n2(50 + s * W * 0.5)}" cy="${n2(by + 0.55)}" rx="${n2(W * 0.27)}" ry="${a === 0 ? 0.42 : 0.55}" transform="rotate(${s * -16} ${n2(50 + s * W * 0.5)} ${n2(by + 0.55)})" fill="${mix(f.deep, DARK, 0.45)}" opacity=".85"/>`);
  o += line(d`M${50 - W * 0.35} ${by + 0.75}Q50 ${by + 1.5} ${50 + W * 0.35} ${by + 0.75}`, 0.35, f.deep, 0.6);
  // light down the ridge and on the tip
  return o + line(d`M${49.5} ${top + 1.5}C${49.5 + bump * 0.6} ${top + 6} ${49.4 + bump * 0.5} ${by - 6} 49.4 ${by - 3}`, 1.25, f.lit, a === 0 ? 0.45 : 0.75, b.blur(0.45)) + oval(49.3, by - 1.7, W * 0.42, 1.05, f.lit, 0.8, b.blur(0.45)) + oval(49, by - 2, 0.55, 0.45, '#ffffff', 0.5, b.blur(0.2));
}
function mouth({ p, king, h, a, f, b }: Look): string {
  const [w, full, curve] = ({ full: [6.2, 1.95, 0.3], thin: [6.2, 1, 0.1], smile: [6.9, 1.4, 1.3], stern: [6.2, 1.2, -0.6], small: [5.1, 1.65, 0.3], wry: [6.4, 1.3, 0.6] } as const)[p.mouth];
  const W = w * (a === 0 ? 0.76 : 1), F = full * (a === 0 ? 0.82 : a === 4 ? 0.7 : 1) * (king ? 0.85 : 0.94), y = h.E + (h.C - h.E) * (a === 0 ? 0.68 : 0.715), c = curve + (a === 0 ? 0.4 : 0.25), up = p.mouth === 'wry' ? 1 : 0;
  const red = mix(f.base, king ? '#9c4438' : a === 0 ? '#c4504a' : '#b02a34', king ? 0.42 : a === 0 ? 0.42 : a === 4 ? 0.45 : 0.62), yl = y - c * 0.6, yr = yl - up, ym = y + c * 0.55;
  const seam = d`M${50 - W} ${yl}C${50 - W * 0.6} ${ym - 0.1} ${50 - 1.6} ${ym - 0.5} 50 ${ym + 0.15}C${51.6} ${ym - 0.5} ${50 + W * 0.6} ${ym - 0.1} ${50 + W} ${yr}`, end = 'C' + d`${50 + W * 0.6} ${ym - 0.1} 51.6 ${ym - 0.5} 50 ${ym + 0.15}C48.4 ${ym - 0.5} ${50 - W * 0.6} ${ym - 0.1} ${50 - W} ${yl}Z`;
  const over = d`M${50 - W} ${yl}C${50 - W * 0.6} ${y - F * 0.75} ${50 - W * 0.4} ${y - F * 1.25} ${50 - 1.1} ${y - F * 1.2}Q50 ${y - F * 0.85} ${51.1} ${y - F * 1.2}C${50 + W * 0.4} ${y - F * 1.25} ${50 + W * 0.6} ${y - F * 0.75 - up * 0.5} ${50 + W} ${yr}` + end;
  const low = y + F * 1.75 + c * 0.6, under = d`M${50 - W} ${yl}C${50 - W * 0.55} ${low + 0.2} ${50 - W * 0.3} ${low + 0.3} 50 ${low}C${50 + W * 0.3} ${low + 0.3} ${50 + W * 0.55} ${low + 0.2} ${50 + W} ${yr}` + end;
  let o = oval(50, low + 1.5, W * 0.62, 0.95, f.shade, a === 0 ? 0.5 : 0.85, b.blur(0.55)) + both(s => oval(50 + s * (W + 0.4), (s < 0 ? yl : yr) + 0.2, 0.9, 1, f.shade, 0.75, b.blur(0.45)));
  o += line(d`M49 ${y - F * 1.3 - 3}L49 ${y - F * 1.3 - 0.5}`, 0.7, f.shade, 0.4, b.blur(0.3)) + line(d`M50.4 ${y - F * 1.3 - 3}L50.6 ${y - F * 1.3 - 0.5}`, 0.8, f.lit, 0.5, b.blur(0.3));
  o += fill(over, b.lin([mix(red, f.lit, 0.12), mix(red, '#4a0c10', 0.28)], 0, 0, 0, 1)) + fill(under, b.lin([mix(red, '#4a0c10', 0.18), red, mix(red, f.lit, 0.3)], 0, 0, 0, 1));
  o += line(d`M${50 - W * 0.4} ${ym + F * 0.85}Q${50 - 0.6} ${ym + F * 1.15} ${50 + W * 0.25} ${ym + F * 0.85}`, king ? 0.5 : 0.75, '#fff0e6', king ? 0.3 : 0.62, b.blur(0.3)) + line(seam, 0.42, mix('#3a0c0c', DARK, 0.3), 0.92);
  if (a >= 3) o += both(s => crease(b, f, d`M${50 + s * 5.2} ${h.E + (h.C - h.E) * 0.4}Q${50 + s * 8.8} ${h.E + (h.C - h.E) * 0.52} ${50 + s * (W + 2.7)} ${y + (a === 4 ? 2 : -0.6)}`, a === 4 ? 0.85 : 0.6));
  if (a === 4) o += line([-0.7, -0.35, 0.05, 0.4, 0.72].map(k => d`M${50 + k * W} ${y - F - 2.5}l${-k * 0.4} 1.7`).join(''), 0.3, f.deep, 0.45) + both(s => crease(b, f, d`M${50 + s * (W + 0.9)} ${y + 2.4}Q${50 + s * (W + 2.2)} ${y + 5} ${50 + s * (W + 1)} ${y + 7.6}`, 0.6));
  return o;
}
function marks({ p, h, a, f, b }: Look): string {
  const E = h.E, m = p.mark, scar = (q: string, ticks: string) => line(q, 1.7, f.shade, 0.8, b.blur(0.35)) + line(q, 0.8, mix(f.lit, '#e08a78', 0.45)) + line(ticks, 0.3, f.deep, 0.7);
  if (m === 'freckles') return Array.from({ length: 46 }, () => { const s = b.rnd() < 0.5 ? -1 : 1, x = s * (1 + Math.sqrt(b.rnd()) * 14), y = 6.6 + b.off(3.4) + (Math.abs(x) < 4 ? -1 : 0); return oval(50 + x, E + y, 0.24 + b.rnd() * 0.24, 0.24 + b.rnd() * 0.2, '#9a5228', 0.35 + b.rnd() * 0.4); }).join('');
  if (m === 'mole') return oval(58.4, E + 14, 0.75, 0.7, '#3c1e14', 0.92) + oval(58.2, E + 13.8, 0.2, 0.2, '#c89a84', 0.8);
  if (m === 'browMole') return oval(43, E - 9.8, 0.7, 0.66, '#3c1e14', 0.92) + oval(42.8, E - 10, 0.2, 0.2, '#c89a84', 0.8);
  if (m === 'scar' && a >= 2) return scar(d`M60.8 ${E - 10}Q59 ${E - 4} 59.4 ${E - 2.6}M58.4 ${E + 4}L57.2 ${E + 10.5}`, d`M60 ${E - 8}l1.4 .3M59.2 ${E - 5}l1.4 .3M57.6 ${E + 6}l1.4 .2M57 ${E + 8.4}l1.3 .2`);
  if (m === 'cheekScar' && a >= 2) return scar(d`M35.6 ${E + 7}Q39 ${E + 11} 43 ${E + 13.4}`, d`M37 ${E + 9.6}l1 -1.4M39 ${E + 11.4}l1 -1.5M41 ${E + 12.9}l.8 -1.5`);
  if (m === 'patch' && a >= 2) { const q = d`M52.6 ${E - 3.4}Q58.6 ${E - 6} 64 ${E - 2}Q63.8 ${E + 5} 58.6 ${E + 5.8}Q53.2 ${E + 4.8} 52.6 ${E - 3.4}Z`, strap = d`M${50 - h.W} ${E - 9}Q48 ${E - 8} 54 ${E - 3}M62 ${E - 3}L${50 + h.W} ${E - 5}`; return b.cast(line(strap, 1.3, '#1d1210') + line(strap, 0.3, '#6a4a38', 0.8) + fill(q, b.rad(['#5a3e30', '#2c1b15', '#120a08'], 0.35, 0.3, 0.8)) + line(q, 0.3, '#8a6448', 0.8, ` stroke-dasharray=".7 .6" transform="translate(5.83 ${n2(E * 0.1)}) scale(.9)"`), 0.6); }
  if (m === 'paint' && a >= 1) return both(s => line(d`M${50 + s * 6.6} ${E + 7.6}Q${50 + s * 10} ${E + 7} ${50 + s * 14.4} ${E + 4.6}M${50 + s * 7.2} ${E + 10}Q${50 + s * 10} ${E + 9.6} ${50 + s * 13.8} ${E + 7.6}`, 1.35, '#2e5c80', 0.72) + line(d`M${50 + s * 7} ${E + 7.4}Q${50 + s * 10} ${E + 6.8} ${50 + s * 14} ${E + 4.5}`, 0.3, '#9cc4dc', 0.6));
  if (m === 'chinMark' && a >= 1) return line(d`M50 ${h.C - 5.6}v3.4M48.2 ${h.C - 4.8}v2M51.8 ${h.C - 4.8}v2`, 0.7, '#2c4256', 0.75);
  if (m === 'brand' && a >= 1) return line(d`M50 ${h.H + 1.6}v5M48.2 ${h.H + 3.3}h3.6M48.8 ${h.H + 5.2}h2.4`, 0.7, '#a8641e', 0.9) + line(d`M49.8 ${h.H + 1.6}v5`, 0.22, '#ffd890', 0.9);
  return '';
}
/** The modelling of the head: light on the brow, cheeks and chin from the left, shade down the right and under the bones. */
function modelling({ p, king, h, a, f, b }: Look, face: string): string {
  const { W, H, E, C, jaw } = h, bony = (p.face === 'gaunt' ? 0.75 : p.face === 'round' ? 0.25 : 0.42) * (a === 0 ? 0 : a === 1 ? 0.7 : a === 4 ? 1.35 : 1) * (king ? 1.1 : 0.9);
  return b.clip(face,
    fill(d`M${50 + W * 0.7} ${H - 16}C${50 + W * 0.74} ${E - 4} ${50 + W * 0.86} ${E + 8} ${50 + jaw * 0.4} ${C + 2}L${50 + W + 6} ${C + 3}V${H - 16}Z`, f.shade, 0.85, b.blur(2.2))
    + fill(d`M${50 - W - 3} ${H - 16}H${50 - W * 0.93}C${50 - W * 0.95} ${E + 4} ${50 - jaw - 1} ${C - 8} ${50 - jaw * 0.5} ${C + 2}H${50 - W - 3}Z`, f.shade, 0.6, b.blur(1.4))
    + oval(50, H - 11, W, 6, f.shade, 0.6, b.blur(2))
    + oval(44, H + 4.4, 8.5, 5, f.lit, a === 4 ? 0.5 : 0.75, b.blur(2.2)) + oval(50, E - 5, 3, 2.2, f.lit, 0.3, b.blur(1))
    // cheeks: colour, light on the bone, hollow under it
    + both(s => oval(50 + s * 11, E + 8.6, a === 0 ? 5.4 : 4.8, 3.4, f.blush, (a === 0 ? 0.34 : a === 1 ? (king ? 0.2 : 0.28) : king ? 0.14 : a === 4 ? 0.15 : 0.25) * (s < 0 ? 1 : 0.85), b.blur(1.7)) + oval(50 + s * 10.4 - 0.8, E + 6, 3.6, 1.7, f.lit, s < 0 ? 0.72 : 0.35, b.blur(1.1))
      + (bony ? fill(d`M${50 + s * (W + 1)} ${E + 7}Q${50 + s * 12.5} ${E + 11.5} ${50 + s * 8.4} ${E + 17}Q${50 + s * 13} ${E + 16.5} ${50 + s * (W + 1)} ${C - 5}Z`, f.shade, Math.min(1, bony * (s > 0 ? 1.2 : 0.95)), b.blur(1.5)) : ''))
    + oval(49, C - 3.8, 4, 2.2, f.lit, 0.6, b.blur(1)) + oval(50, C + 0.6, jaw * 0.8, 1.7, f.shade, 0.75, b.blur(0.9))
    + (king && a > 1 && p.face === 'square' ? line(d`M50 ${C - 4}V${C - 1}`, 0.8, f.shade, 0.6, b.blur(0.4)) : '')
    + (king && a > 1 ? fill(d`M${50 - W} ${E + 12}Q${50 - 9} ${E + 14} 50 ${E + 13}Q59 ${E + 14} ${50 + W} ${E + 12}V${C + 2}H${50 - W}Z`, '#4a4640', 0.1, b.blur(1.6)) : '')
    // light thrown back on the dark side
    + line(d`M${50 + W - 0.8} ${E + 2}C${50 + W - 0.8} ${E + 9} ${50 + jaw + 1.4} ${C - 12} ${50 + jaw - 1.4} ${C - 7}`, 1, mix(f.base, p.ground, 0.4), 0.55, b.blur(0.5))
    + (a >= 3 ? crease(b, f, d`M41 ${H + 4.6}Q50 ${H + 3} 59 ${H + 4.6}` + (a === 4 ? d`M40 ${H + 7.4}Q50 ${H + 5.9} 60 ${H + 7.3}M43 ${H + 2.1}Q50 ${H + 1} 57 ${H + 2.1}` : ''), a === 4 ? 0.62 : 0.42) + crease(b, f, d`M48.7 ${E - 6.4}q.5 1.6 .2 3.2M51.4 ${E - 6.6}q-.5 1.7 -.1 3.3`, a === 4 ? 0.65 : 0.45) : '')
    + (a === 4 ? both(s => crease(b, f, d`M${50 + s * (jaw - 1)} ${C - 8.6}Q${50 + s * (jaw - 3.4)} ${C - 3.4} ${50 + s * (jaw - 6)} ${C - 3}`, 0.45)) + [[-13, 2], [12.4, 12], [-11, -12], [14, -6], [9, -13]].map(([x, y]) => oval(50 + x, E + y, 0.7 + b.rnd() * 0.5, 0.6, f.shade, 0.55, b.blur(0.2))).join('') : ''));
}

// ---------------------------------------------------------------- hair
interface Locks { back: string; front: string }
function hairOf(l: Look, col: string): Locks {
  const { p, king, h, a, b } = l, { W, T, H, E, C } = h, t = tonesOf(col), kid = a === 0;
  /** Hair falling to each side of a parting at x = px, to `side` below the eyes. */
  const parted = (px: number, side: number, puff = 0, taper = false) => both(s => {
    const X = W + 2 + puff, ex = 50 + s * (W - 0.8), far = Math.abs(ex - px);
    return lock(b, t, [px, H - 6, px + s * far * 0.5, H - 5 + far * 0.1, 50 + s * (W - 0.6), H + 4, ex, E + side], [px, T - puff, px + s * Math.abs(50 + s * X - px) * (far > W + 3 ? 0.84 : 0.62), T - puff - (far > W + 3 ? 1.6 : 0), 50 + s * (X + 1.8), T + (far > W + 3 ? 10 : 13), 50 + s * (taper ? W + 0.4 : X), E + side + (taper ? 5 : 0)], { n: Math.round(20 + far * 1.5), lit: s < 0 ? 0.62 : 0.45 });
  }) + line(d`M${px} ${H - 6}L${px} ${T - puff + 1}`, 0.55, t.deep, 0.75);
  /** Combed back from the brow; `peak`: with a point in the middle, thin at the temples. */
  const combed = (side: number, puff = 0, peak = 0) => both(s => {
    const X = W + 1.6 + puff;
    return comb(b, t, flip([50 + W - 0.6, E + side, 50 + W - 0.4, H + 4 - peak * 2, 50 + W * (peak ? 0.66 : 0.74), H - 3.4 - peak * 4.6, 50, H - 4.4 + peak * 4.4], s), flip([50 + X, E + side, 50 + X + 2, T + 13, 50 + W * 0.8 + puff, T - puff, 50, T - puff], s), { n: 58, ahead: 0.05, lit: s < 0 ? 0.62 : 0.46 });
  });
  const fringe = (side: number, puff = 0) => parted(50, side, puff) + comb(b, t, [50 - W - 0.4, H + 1, 50 - W * 0.8, T - 1, 50 + W * 0.8, T - 1, 50 + W + 0.4, H + 1], [50 - W + 0.6, H + 6.4, 50 - W * 0.4, H + 8.6, 50 + W * 0.4, H + 8.6, 50 + W - 0.6, H + 6.4], { n: 74, lift: 0, lit: 0.55 });
  /** Hair behind the shoulders. */
  const fall = (to: number, wide: number, wave = 0) => both(s => { const X = W + 2; return lock(b, t, flip([51, T + 12, 52, E, 53, C, 52, to], s), flip([50 + X - 5, T + 15, 50 + X + 1.6, E - 2, 50 + X + wide * 0.9, C, 50 + X + wide * 0.75, to], s), { n: 40, dim: 0.3, lit: s < 0 ? 0.5 : 0.36, wave, ragged: 2.6 }); });
  /** A lock over the shoulder in front. */
  const front = (from: number, to: number, w: number, wave = 0) => both(s => lock(b, t, flip([50 + W - 1, E + from, 50 + W - 1.6, C - 6, 50 + W - 4.4, C + 8, 50 + W - 5.4 + w * 0.3, to], s), flip([50 + W + 2.4, E + from - 5, 50 + W + 4.4 + w * 0.3, C - 8, 50 + W + w, C + 8, 50 + W - 3 + w * 0.7, to + 1.5], s), { n: 30, wave, lit: s < 0 ? 0.68 : 0.48, ragged: 2.4 }));
  const wisps = (k = 7) => { const s = new Strands(b, t, 0.28); for (let i = 0; i < k; i++) both(q => { const y = H - 4 + b.rnd() * 14; s.add(d`M${50 + q * (W + 1)} ${y}q${q * (1 + b.rnd() * 1.6)} ${1 + b.rnd() * 3} ${q * b.rnd() * 1.2} ${5 + b.rnd() * 4}`); return ''; }); return String(s); };
  /** Light lying across the crown of the hair. */
  const sheen = (o = 0.4) => line(d`M${50 - W * 0.78} ${H - 5}Q${50 - W * 0.45} ${T + 5} ${50 - 2} ${T + 4.4}`, 2.6, t.gloss, o, b.blur(1.1));

  let style = p.hair;
  // children wear their hair more simply
  if (kid) style = ({ bald: 'cropped', slick: 'side', topknot: 'side', highBun: 'pigtails', crownBraid: 'pigtails', horns: 'bob', veil: 'long', ringlets: 'waves', sideBraid: 'braids', swept: 'side' } as Partial<Record<Royal['hair'], Royal['hair']>>)[style] ?? style;
  // some kings lose the hair on top with age
  if (king && p.balds && a === 4) style = 'bald';
  if (king && p.balds && a === 1 && style === 'bald') style = 'cropped';
  const thin = king && p.balds && a === 3 ? 1 : 0, long = kid ? C + 10 : 116;
  switch (style) {
    case 'bald': {
      if (!p.balds || a < 3) return { back: '', front: both(s => fill(d`M${50 + s * (W + 0.4)} ${E}Q${50 + s * (W + 1)} ${H + 2} ${50 + s * (W - 3)} ${H - 5}Q${50 + s * (W - 3)} ${H + 5} ${50 + s * (W - 1)} ${E}Z`, col, 0.35, b.blur(0.7))) + oval(43, T + 5.6, 5, 2.2, '#ffffff', 0.35, b.blur(1.2)) };
      return { back: '', front: both(s => comb(b, t, flip([50 + W - 1, E + 6, 50 + W - 0.6, E - 2, 50 + W - 0.4, H + 6, 50 + W - 2.4, H], s), flip([50 + W + 2.6, E + 7, 50 + W + 5.6, E, 50 + W + 4.4, H + 3, 50 + W - 1.6, H - 1.4], s), { n: 34, lift: -1.6, lit: 0.55 })) + oval(43, T + 6, 5, 2.2, '#ffffff', 0.35, b.blur(1.2)) };
    }
    case 'cropped': {
      const s = new Strands(b, t, 0.36);
      for (let i = 0; i < 150; i++) { const g = Math.PI * b.rnd(), k = 0.7 + b.rnd() * 0.25, x = 50 - Math.cos(g) * (W + 1) * k, y = H + 6 - Math.sin(g) * (H - T + 6) * k; if (y > H - 5 - thin * 3 + Math.abs(x - 50) * 0.12 && Math.abs(x - 50) < W - 1.4) continue; s.add(d`M${x} ${y}q${(x - 50) * 0.03} -1 ${(x - 50) * 0.08 + b.off(0.4)} ${-1.7}`, x < 50 ? 0.62 : 0.4); }
      return { back: '', front: combed(-2, -0.9, thin) + s + sheen(0.22) };
    }
    case 'side': return { back: '', front: parted(58, 0, 0.8) + sheen() + wisps(3) };
    case 'swept': return { back: fall(C + 5, 3.4), front: combed(3, 1) + sheen() + wisps() };
    case 'slick': return { back: '', front: combed(0, -0.2, king ? 1 : 0.25) + sheen(0.65) };
    case 'bowl': return { back: fall(C - 2, 2.4), front: fringe(13, 1.6) + sheen(0.5) };
    case 'curly': {
      let o = '';
      for (let i = 0; i < 20; i++) { const g = Math.PI * (0.04 + 0.92 * b.rnd()), k = 0.7 + b.rnd() * 0.26; o += curl(b, t, 50 - Math.cos(g) * W * k * 0.96, H + 1.6 - Math.sin(g) * (H - T + 1.4) * k, 3.1, 0.6); }
      return { back: kid ? '' : both(s => [5, 4, 3, 2, 1, 0].map(k => (king && k > 3 ? '' : curl(b, t, 50 + s * (W - 1 + (k % 2) * 3.4), E + 7 + k * 4.4, 4.2, s < 0 ? 0.55 : 0.4) + curl(b, t, 50 + s * (W + 4.4 - (k % 2) * 2 - k * 0.3), E + 5 + k * 4.4, 4, s < 0 ? 0.62 : 0.42))).join('')) + curls(b, t, h, 4.2, 206, -26, 4.6, 14), front: combed(4, 1) + curls(b, t, h, 4.3, 190, -10, 2, 14) + o };
    }
    case 'long': return { back: fall(long, 7), front: front(10, kid ? C + 6 : 112, 5) + parted(50, 14, 0.8, true) + sheen(0.5) + wisps(4) };
    case 'waves': return { back: fall(long, 8, 1.7), front: front(8, kid ? C + 7 : 113, 6, 1.5) + parted(57, 12, 1.8, true) + sheen(0.5) + wisps() };
    case 'topknot': return { back: comb(b, t, [44, T + 3, 40, T - 6, 44, T - 11, 50, T - 11], [56, T + 3, 60, T - 6, 56, T - 11, 50, T - 11], { n: 26, lift: 3 }), front: combed(0) + sheen(0.5) + fill(d`M44.8 ${T - 1}Q50 ${T + 1.4} 55.2 ${T - 1}V${T + 1.4}Q50 ${T + 3.8} 44.8 ${T + 1.4}Z`, metal(b, 'gold')) + line(d`M44.8 ${T + 0.2}Q50 ${T + 2.6} 55.2 ${T + 0.2}`, 0.3, rim('gold'), 0.8) };
    case 'braids': return { back: fall(C + 3, 3), front: parted(50, 8, 0.6, true) + sheen(0.45) + both(s => braid(b, t, 50 + s * (W + 1), E + 8, kid ? C + 5 : 107, kid ? 2.4 : 3.1, s * (kid ? 1 : -0.6))) + wisps(5) };
    case 'coils': {
      const rx = W + 9, ry = H - T + 12, cy = H + 2, s = new Strands(b, t, 0.42);
      let puffs = '';
      for (let i = 0; i <= 26; i++) { const g = Math.PI * (-0.16 + 1.32 * i / 26); puffs += oval(50 - Math.cos(g) * (rx - 2), cy - Math.sin(g) * (ry - 2), 3.4, 3.2, b.rad([t.mid, t.low, t.deep], 0.4, 0.3, 0.7)); }
      for (let i = 0; i < 330; i++) { const g = Math.PI * (-0.18 + 1.36 * b.rnd()), k = 0.5 + 0.54 * Math.sqrt(b.rnd()), x = 50 - Math.cos(g) * rx * k, y = cy - Math.sin(g) * ry * k; if (Math.abs(x - 50) < W - 0.4 && y > H - 5 + Math.abs(x - 50) ** 2 * 0.016) continue; const q = 0.65 + b.rnd() * 0.5; s.add(d`M${x} ${y}a${q} ${q} 0 1 1 ${q * 0.9} ${q}q${b.off(0.8)} .7 ${b.off(1)} .9`, 0.62 - (x - 50) / 70 - (y - cy + ry * 0.4) / 90); }
      return { back: puffs + oval(50, cy, rx, ry, b.rad([t.mid, t.low, t.deep], 0.36, 0.2, 0.75)), front: combed(-3, 1) + s };
    }
    case 'locs': {
      const rope = (c: Curve, w: number) => { const q = path(c), s = new Strands(b, t, 0.3); for (let i = 1; i < 15; i++) { const k = at(c, i / 15); s.add(d`M${k[0] - w * 0.4} ${k[1] + 0.35}q${w * 0.4} -.7 ${w * 0.8} -.5`, 0.75); } return line(q, w, t.deep) + line(q, w * 0.72, t.low) + line(q, w * 0.34, t.high, 0.6, ` transform="translate(${n2(-w * 0.14)} 0)"`) + s; };
      const hang = (i: number, s: 1 | -1, to: number) => rope(flip([50 + W - 5 + i, H + i * 1.6, 50 + W + 1 + i * 2, E, 50 + W - 1 + i * 2.6, C, 50 + W - 4 + i * 2.7 + b.off(0.8), to], s), 2.5);
      const over = [-14, -9.4, -4.8, 0, 4.8, 9.4, 14].map(x => rope([50 + x * 1.08, H - 3.6 + x * x * 0.012, 50 + x * 1.12, T + 8, 50 + x * 0.8, T + 2, 50 + x * 0.45, T - 0.4], 3)).join('');
      return { back: both(s => [4, 3, 2, 1, 0].map(i => hang(i, s, (kid ? C + 2 : 110) - i * 2)).join('')), front: combed(0, 1.2) + over + both(s => [0, 1.4].map(i => hang(i + 0.6, s, (kid ? C + 4 : 108) - i * 4)).join('') + (kid ? '' : fill(d`M${50 + s * (W - 1)} ${C + 1}h${s * 3}v2.4h${s * -3}Z`, metal(b, 'gold')))) };
    }
    case 'bob': return { back: fall(C, 5.4), front: (kid ? fringe(18, 1.6) : parted(57, 18, 2)) + sheen(0.6) };
    case 'highBun': return { back: '', front: both(s => comb(b, t, flip([50, T + 2, 60, T + 3, 64, T - 9, 50, T - 13], s), flip([49.6, T + 1, 49.4, T - 3, 49.4, T - 10, 49.6, T - 13], s), { n: 26, lift: 2, lit: s < 0 ? 0.65 : 0.42 })) + combed(2, 0.4) + sheen(0.5) + beads(d`M42.6 ${T + 0.6}Q50 ${T + 3.4} 57.4 ${T + 0.6}`, 1.3, 1.5, '#f4ecdc') + both(s => lock(b, t, flip([50 + W - 0.4, E, 50 + W + 2.4, E + 5, 50 + W - 1, E + 10, 50 + W + 1, E + 16], s), flip([50 + W + 0.8, E - 1, 50 + W + 3.8, E + 5, 50 + W + 0.4, E + 10, 50 + W + 1.2, E + 16], s), { n: 6 })) + wisps() };
    case 'crownBraid': {
      let o = '';
      for (let i = 0; i < 15; i++) { const g = Math.PI * (0.02 + 0.96 * i / 14), x = 50 - Math.cos(g) * (W + 1.2), y = H + 6 - Math.sin(g) * (H - T + 7.4), s = new Strands(b, t, 0.36); for (let j = -2; j <= 2; j++) s.add(d`M-3.7 ${j * 0.7}Q0 ${j * 1.05 - 0.7} 3.7 ${j * 0.45}`, 0.62); o += `<g transform="translate(${n2(x)} ${n2(y)}) rotate(${n2(g * 57.3 - 90 + (i % 2 ? 38 : -30))})">` + oval(0, 0, 4, 2.3, b.lin([t.high, t.mid, t.deep], 0, 0, 0.3, 1), 1, ` stroke="${t.deep}" stroke-width=".35"`) + s + '</g>'; }
      return { back: '', front: parted(50, 3, 0.2) + sheen(0.35) + b.cast(o, 0.6) + wisps() };
    }
    case 'sideBraid': return { back: fall(C - 1, 3), front: parted(58, 10, 1, true) + sheen(0.45) + braid(b, t, 50 - W + 0.6, C - 5, 111, 4.2, 1.6) + wisps() };
    case 'horns': return { back: '', front: parted(50, 2, 0.4) + sheen(0.45) + both(s => { const x = 50 + s * (W + 4.4), y = E - 0.6; let o = ''; for (let i = 0; i < 9; i++) { const g = i / 9 * 6.283, q = new Strands(b, t, 0.34); for (let j = 0; j < 3; j++) q.add(d`M-2.6 ${j * 0.7 - 0.7}Q0 ${j * 0.9 - 1.5} 2.6 ${j * 0.6 - 0.6}`, 0.62); o += `<g transform="translate(${n2(x + Math.cos(g) * 4.4)} ${n2(y + Math.sin(g) * 4.8)}) rotate(${n2(g * 57.3 + 62)})">` + oval(0, 0, 2.9, 1.8, b.lin([t.high, t.mid, t.deep], 0, 0, 0.3, 1), 1, ` stroke="${t.deep}" stroke-width=".3"`) + q + '</g>'; } return oval(x, y, 6.6, 7, t.low) + o + curl(b, t, x, y, 3.4) + oval(x, y, 0.9, 0.9, metal(b, 'gold')); }) + wisps(4) };
    case 'ringlets': return { back: fall(C + 2, 4.4, 1.4), front: parted(50, 6, 1.4) + sheen(0.5) + both(s => [2.6, 0].map((q, k) => Array.from({ length: k ? 8 : 7 }, (_, i) => { const x = 50 + s * (W + 1.4 + q) + (i % 2 ? 0.5 : -0.5), y = E + 6 + k * 2 + i * 4.7, w = 3.3 - i * 0.1, st = new Strands(b, t, 0.34); for (let j = 0; j < 5; j++) st.add(d`M${x - w} ${y - 1 + j * 0.7}Q${x} ${y + 2.2 + j * 0.8} ${x + w} ${y - 1.6 + j * 0.75}`, 0.75 - j * 0.09); return fill(d`M${x - w} ${y - 1.4}Q${x} ${y - 3} ${x + w} ${y - 2}Q${x + w + 0.5} ${y + 1.4} ${x + w * 0.8} ${y + 2.4}Q${x} ${y + 5.4} ${x - w} ${y + 2.4}Q${x - w - 0.5} ${y} ${x - w} ${y - 1.4}Z`, b.lin([t.mid, t.high, t.mid, t.deep], 0, 0, 1, 0.3)) + st; }).join('')).join('')) };
    case 'pigtails': return { back: both(s => lock(b, t, flip([50 + W - 1, E + 5, 50 + W + 4, E + 8, 50 + W, C, 50 + W + 5, C + 11], s), flip([50 + W, E + 1, 50 + W + 13, E + 2, 50 + W + 12, C, 50 + W + 6, C + 11], s), { n: 30, lit: 0.6 })), front: parted(50, 5, 0.6) + sheen(0.5) + both(s => { const x = 50 + s * (W + 1.8), y = E + 4.6, c = '#b04038'; return fill(d`M${x} ${y}q-4.6 -3.4 -4.8 .3q.2 3 4.8 -.3q4.6 -3.4 4.8 .3q-.2 3 -4.8 -.3Z`, b.lin([mix(c, '#ffffff', 0.3), c, mix(c, DARK, 0.5)], 0, 0, 0.2, 1)) + oval(x, y, 1, 1.1, mix(c, '#ffffff', 0.15)); }) + wisps(4) };
    case 'veil': {
      const c = p.trim, hem = d`M${50 - W + 1.4} ${C + 4}C${50 - W - 2.4} ${E} ${50 - W + 1} ${T + 4.6} 50 ${T + 3.8}C${50 + W - 1} ${T + 4.6} ${50 + W + 2.4} ${E} ${50 + W - 1.4} ${C + 4}`;
      const behind = d`M${50 - W - 3} ${E}C${50 - W - 8} ${T - 3} 36 ${T - 5} 50 ${T - 5}C64 ${T - 5} ${50 + W + 8} ${T - 3} ${50 + W + 3} ${E}C${50 + W + 8} ${C} ${50 + W + 17} 104 ${50 + W + 18} 134H${50 - W - 18}C${50 - W - 17} 104 ${50 - W - 8} ${C} ${50 - W - 3} ${E}Z`;
      const over = d`M${50 - W - 5} 112C${50 - W - 9} ${E} ${50 - W - 5} ${T - 4} 50 ${T - 4.6}C${50 + W + 5} ${T - 4} ${50 + W + 9} ${E} ${50 + W + 5} 112L${50 + W - 5} 110Q${50 + W - 0.4} ${C + 12} ${50 + W - 1.4} ${C + 4}C${50 + W + 2.4} ${E} ${50 + W - 1} ${T + 4.6} 50 ${T + 3.8}C${50 - W + 1} ${T + 4.6} ${50 - W - 2.4} ${E} ${50 - W + 1.4} ${C + 4}Q${50 - W + 0.4} ${C + 12} ${50 - W + 5} 110Z`;
      const pleats = both(s => [1.2, 3, 4.8].map(k => line(d`M${50 + s * (W * 0.5 + k)} ${T + 1 + k * 0.6}C${50 + s * (W + k + 0.6)} ${H + 6} ${50 + s * (W + k)} ${C} ${50 + s * (W - 3 + k * 1.9)} 111`, 0.9, k === 3 ? mix(c, '#ffffff', 0.6) : mix(c, DARK, 0.55), 0.55, b.blur(0.4))).join(''));
      return { back: fill(behind, b.lin([mix(c, DARK, 0.35), mix(c, DARK, 0.62)], 0, 0, 0.6, 1)), front: parted(50, -4, -0.4) + b.cast(fill(over, b.lin([mix(c, '#ffffff', 0.35), c, mix(c, DARK, 0.35)], 0, 0, 1, 0.3)) + b.clip(over, pleats) + line(over, 0.35, mix(c, DARK, 0.7), 0.7) + line(hem, 1.1, metal(b, 'gold')) + beads(hem, 0.6, 1.6, '#fffaf0'), 1) };
    }
    default: return { back: '', front: '' };
  }
}
/** Hair on the face: strokes from its upper edge to its lower edge, by how far across the face (-1 to 1) each grows. */
function beardOf({ p, h, a, b }: Look, col: string): string {
  if (a === 0 || p.beard === 'none' || !p.beard) return '';
  const { W, E, C, jaw } = h, my = E + (C - E) * 0.715, t = tonesOf(col), down = a === 4 ? 5 : a === 3 ? 2 : 0;
  const lerp = (x: number, pts: [number, number][]) => { for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], k = (x - x0) / (x1 - x0), e = k * k * (3 - 2 * k); return y0 + (y1 - y0) * e; } return pts[pts.length - 1][1]; };
  const upper = (u: number) => lerp(Math.abs(u), [[0, my + 4.2], [0.26, my + 3.6], [0.38, my - 0.6], [0.6, E + 14], [0.85, E + 9.5], [1, E + 1]]);
  const edge = (u: number) => lerp(Math.abs(u), [[0, C], [0.3, C - 0.6], [0.62, C - 5.4], [0.85, C - 13], [1, E + 6]]);
  /** x on the face for a share across it, narrowing to the jaw below. */
  const across = (u: number, y: number) => 50 + u * (y < E + 8 ? W : W + (jaw + 1 - W) * Math.min(1, (y - E - 8) / Math.max(1, C - 8 - E - 8)));
  const moustache = (w: number, drop: number, thick = 1, tip = 0) => both(s => comb(b, t, flip([50.2, my - 3.8, 50 + w * 0.4, my - 5 * thick, 50 + w * 0.8, my - 2.6, 50 + w, my + drop - tip], s), flip([50.2, my - 1.3, 50 + w * 0.4, my - 1.2 + drop * 0.1, 50 + w * 0.7, my + drop * 0.7, 50 + w, my + drop + 0.4 - tip], s), { n: 30, ahead: 0.16, lift: 0.4, w: 0.42 }));
  /** From `lo` to `hi` across each cheek, down to `bottom`. */
  const grow = (lo: number, hi: number, bottom: (u: number) => number, count: number, len: number, spread = 0) => {
    const s = new Strands(b, t, 0.45), side = (q: 1 | -1) => { const top: Pt[] = [], low: Pt[] = []; for (let i = 0; i <= 10; i++) { const u = q * (lo + (hi - lo) * i / 10); top.push([across(u, upper(u)), upper(u)]); low.push([across(u * 0.97, bottom(u)) + u * spread, bottom(u)]); } return smooth(top) + smooth(low.reverse(), 'L') + 'Z'; };
    const shape = lo ? side(1) + side(-1) : (() => { const top: Pt[] = [], low: Pt[] = []; for (let i = 0; i <= 20; i++) { const u = hi * (i / 10 - 1); top.push([across(u, upper(u)), upper(u)]); low.push([across(u * 0.97, bottom(u)) + u * spread, bottom(u)]); } return smooth(top) + smooth(low.reverse(), 'L') + 'Z'; })();
    const rows: [number, string, number][] = [];
    for (let i = 0; i < count; i++) {
      const u = (lo + (hi - lo) * b.rnd()) * (b.rnd() < 0.5 ? -1 : 1), v = b.rnd(), y0 = upper(u) + (bottom(u) - upper(u)) * v * 0.94, x0 = across(u, y0) + u * spread * v, l = len * (0.7 + b.rnd() * 0.6), y1 = Math.min(bottom(u) + 1.6, y0 + l), pull = y0 > C - 2 ? -u * l * 0.32 : -u * l * 0.1;
      rows.push([v, d`M${x0} ${y0}Q${x0 + u * 0.7 + b.off(0.5)} ${(y0 + y1) / 2} ${x0 + pull + b.off(0.7)} ${y1}`, 0.6 - u * 0.22 - (v > 0.75 ? 0.15 : 0)]);
    }
    rows.sort((x, y) => x[0] - y[0]).forEach(r => s.add(r[1], r[2]));
    return fill(shape, t.low, 0.8, b.blur(0.8)) + b.cast(fill(shape, b.lin([t.mid, t.low, t.deep], 0.2, 0, 0.75, 1), 0.9, b.blur(0.45)) + s, 0.7, 0.4);
  };
  const lipless = fill(d`M46.6 ${my + 3.4}Q50 ${my + 5.4} 53.4 ${my + 3.4}Q52 ${my + 7} 50 ${my + 7.2}Q48 ${my + 7} 46.6 ${my + 3.4}Z`, t.low, 0.75, b.blur(0.4));
  const full = (to: number, k = 1.7, len = 6, count = 300, spread = 0) => grow(0, 1, u => { const e = edge(u); return e + (to - C) * Math.max(0, 1 - Math.abs(u) ** k); }, count, len, spread) + lipless;
  // a young man's beard has only begun
  if (a === 1) return p.beard === 'stubble' ? '' : both(s => { const q = new Strands(b, t, 0.3); for (let i = 0; i < 22; i++) { const u = i / 22; q.add(d`M${50 + s * (0.5 + u * 5.6)} ${my - 3.6 + u * 1.7}q${s * 0.6} .8 ${s * 1.1} 1.3`, 0.3); } return `<g opacity=".55">${q}</g>`; });
  const down2 = down * 0.6;
  switch (p.beard) {
    case 'stubble': {
      if (a === 4) return full(C + 2.4, 1.7, 3.6, 320) + moustache(7.6, 1.2);
      const s = new Strands(b, t, 0.3); for (let i = 0; i < 330; i++) { const u = b.off(1), y = upper(u) - 1 + (edge(u) - upper(u) + 1) * b.rnd(), x = across(u, y); s.add(d`M${x} ${y}l${-u * 0.2} .8`, 0.2); } for (let i = 0; i < 70; i++) { const x = b.off(7); s.add(d`M${50 + x} ${my - 4 + Math.abs(x) * 0.2 + b.rnd() * 2}l${x * 0.03} .8`, 0.2); }
      return `<g opacity=".72">${s}</g>`;
    }
    case 'moustache': return moustache(9.6, 3 + down2, 1.1);
    case 'handlebar': return moustache(10, 1.4, 1.05) + both(s => line(d`M${50 + s * 9} ${my + 0.9}C${50 + s * 12} ${my + 2.4} ${50 + s * 15} ${my} ${50 + s * 13.4} ${my - 2.8}`, 1.3, t.low) + line(d`M${50 + s * 9} ${my + 0.6}C${50 + s * 12} ${my + 2} ${50 + s * 14.6} ${my} ${50 + s * 13.2} ${my - 2.6}`, 0.5, t.high));
    case 'goatee': return grow(0, 0.36, u => C + 6 + down - Math.abs(u) * 17, 110, 5) + lipless + moustache(7.4, 2);
    case 'chops': return grow(0.52, 1, u => edge(u) + 1, 170, 3.8) + moustache(8, 1.6);
    case 'short': return full(C + 3 + down2, 1.8, 4, 340) + moustache(7.8, 1.6);
    case 'full': return full(C + 11 + down, 1.8, 6.4, 340, 1.4) + moustache(8.6, 2.4, 1.1);
    case 'long': return full(C + 28 + down, 1.35, 10, 340, 0.6) + moustache(9.4, 4, 1.15);
    case 'forked': return grow(0, 1, u => { const v = Math.abs(u); return edge(u) + (17 + down) * Math.max(0, 1 - (Math.abs(v - 0.3) / 0.5) ** 1.5) + (v < 0.3 ? -5 * (1 - v / 0.3) : 0); }, 340, 7.4) + lipless + moustache(8.8, 2.6, 1.1);
    case 'plaited': return full(C + 6, 1.8, 5, 320) + braid(b, t, 50, C + 4, C + 21 + down, 3) + moustache(8.6, 2.8, 1.1);
    default: return '';
  }
}

// ---------------------------------------------------------------- clothes
/** A stone, cut and set in metal. */
function stone(b: Brush, x: number, y: number, r: number, c: string, m: Metal | null = 'gold'): string {
  const hi = mix(c, '#ffffff', 0.6), lo = mix(c, DARK, 0.6);
  return (m ? oval(x, y, r * 1.38, r * 1.38, metal(b, m), 1, ` stroke="${rim(m)}" stroke-width=".25"`) : '') + oval(x, y, r, r, b.rad([mix(c, '#ffffff', 0.45), c, lo], 0.6, 0.72, 0.75))
    + fill(d`M${x - r * 0.5} ${y - r * 0.45}h${r}l${r * 0.3} ${r * 0.45}l${-r * 0.8} ${r * 0.8}l${-r * 0.8} ${-r * 0.8}Z`, hi, 0.22) + oval(x - r * 0.32, y - r * 0.38, r * 0.3, r * 0.2, '#ffffff', 0.9);
}
const pearl = (b: Brush, x: number, y: number, r: number) => oval(x, y, r, r, b.rad(['#ffffff', '#f6efe2', '#cbbfae', '#8a7c70'], 0.36, 0.32, 0.72));
/** Fur between two edges: tufts from the inner one out, the outer one ragged. */
function fur(b: Brush, a: Curve, z: Curve, c: string, count = 210): string {
  const l = light(c), t: Tones = { deep: mix(c, DARK, l > 0.7 ? 0.42 : 0.7), low: mix(c, DARK, l > 0.7 ? 0.2 : 0.4), mid: c, high: mix(c, '#ffffff', 0.35), gloss: mix(c, '#ffffff', 0.65) }, s = new Strands(b, t, 0.4);
  const rows: [number, string, number][] = [];
  for (let i = 0; i < count; i++) { const k = b.rnd(), v = b.rnd(), p = at(a, k), q = at(z, k), x = p[0] + (q[0] - p[0]) * v, y = p[1] + (q[1] - p[1]) * v, dx = q[0] - p[0], dy = q[1] - p[1], g = Math.hypot(dx, dy) || 1, m = 2.2 + b.rnd() * 1.6; rows.push([v, d`M${x} ${y}q${dx / g * m * 0.5 + b.off(0.6)} ${dy / g * m * 0.5 + b.off(0.4)} ${dx / g * m + b.off(0.8)} ${dy / g * m + 0.4}`, 0.66 - (x - 50) / 110 - Math.abs(v - 0.45) * 0.4]); }
  rows.sort((x, y) => y[0] - x[0]).forEach(r => s.add(r[1], r[2]));
  const e = path(a) + path(back(z), 'L') + 'Z';
  return b.cast(fill(e, b.lin([t.high, c, t.low], 0.2, 0, 0.8, 1)) + s, 1, 0.55);
}
/** The weave of a cloth: one of four figures, in thread a little lighter. */
function weave(b: Brush, c: string, which: number, gold: boolean): string {
  if (!b.fine) return 'none';
  const k = gold ? '#e8c060' : mix(c, light(c) > 0.6 ? '#7a5a30' : '#ffeccc', 0.42), w = 8.4, h = 10.4;
  const figure = [
    'M0 -3.4C1.6 -1.6 1.4 0 0 1.2C-1.4 0 -1.6 -1.6 0 -3.4ZM-.5 1.2C-2.8 1 -3.2 -1.4 -1.8 -1.8M.5 1.2C2.8 1 3.2 -1.4 1.8 -1.8M0 1.2V3',
    'M0 -3L2 0L0 3L-2 0ZM0 -1.3L.8 0L0 1.3L-.8 0Z',
    'M0 -3C2.4 -2.4 2.4 1.4 0 3C-2.4 1.4 -2.4 -2.4 0 -3ZM0 -1.6V1.6M-1 -.4L0 .6L1 -.4',
    'M0 -2.4C.7 -.8 .8 -.7 2.4 0C.8 .7 .7 .8 0 2.4C-.7 .8 -.8 .7 -2.4 0C-.8 -.7 -.7 -.8 0 -2.4Z',
  ][which % 4];
  const g = (x: number, y: number) => `<path d="${figure}" transform="translate(${n2(x)} ${n2(y)})" fill="${k}" fill-opacity=".22" stroke="${k}" stroke-width=".32"/>`;
  return b.tile(w, h, g(w / 2, h / 2) + g(0, 0) + g(w, 0) + g(0, h) + g(w, h));
}
const neckScale = (king: boolean, a: number) => (a === 0 ? 0.62 : a === 1 ? 0.8 : 0.85) * (king ? 1.2 : 1);
/** The skin a gown leaves bare. */
const chestPath = (king: boolean, a: number) => { const S = (k: number) => 50 + k * neckScale(king, a), y = 92; return d`M${S(-17)} ${y - 1}Q${S(-16)} ${y + 8} ${S(-14)} ${y + 17}Q50 ${y + 14.6} ${S(14)} ${y + 17}Q${S(16)} ${y + 8} ${S(17)} ${y - 1}Q50 ${y - 7} ${S(-17)} ${y - 1}Z`; };
function clothes({ p, king, a, f, b }: Look, main: string, seed: number): string {
  const y = 92, wide = (king ? 47 : 39) * (a === 0 ? 0.72 : a === 1 ? 0.93 : a === 4 ? 0.95 : 1), X = (k: number) => 50 + k * wide / 41;
  const torso = d`M${X(-46)} 136C${X(-45)} 112 ${X(-40)} ${y + 8} ${X(-27)} ${y + 4.6}Q${X(-17)} ${y + 2} ${X(-12)} ${y - 2}Q50 ${y + 9} ${X(12)} ${y - 2}Q${X(17)} ${y + 2} ${X(27)} ${y + 4.6}C${X(40)} ${y + 8} ${X(45)} 112 ${X(46)} 136Z`;
  const cloth = (c: string) => b.lin([mix(c, '#fff0d0', 0.2), c, mix(c, DARK, 0.3), mix(c, DARK, 0.62)], 0.1, 0, 0.9, 0.7);
  const folds = (c: string) => { const lo = mix(c, DARK, 0.65), hi = mix(c, '#fff0d8', 0.5); return both(s => [[31, 24, 33], [22, 17, 20], [38, 35, 41]].map(([x0, x1, x2], i) => line(d`M${X(s * x0)} ${y + 9 + i}Q${X(s * x1)} ${y + 20} ${X(s * x2)} 134`, 2.4, lo, 0.55, b.blur(1)) + line(d`M${X(s * x0 - 3)} ${y + 9 + i}Q${X(s * x1 - 3)} ${y + 20} ${X(s * x2 - 3)} 134`, 1.2, hi, s < 0 ? 0.4 : 0.2, b.blur(0.7))).join('')); };
  const body = (c: string, plain = false) => fill(torso, cloth(c)) + (plain ? '' : b.clip(torso, fill(torso, weave(b, c, seed, seed % 3 === 0)) + folds(c))) + line(torso, 0.4, mix(c, DARK, 0.8), 0.8);
  const trim = p.trim, soft = (q: string, c: string, m: string | null = GOLD) => b.cast(fill(q, cloth(c)) + (m ? line(q, 0.7, metal(b, 'gold')) : line(q, 0.35, mix(c, DARK, 0.7))), 0.7, 0.45);
  const chain = (dy: number) => { const c: Curve = [X(-15), y + 2, X(-11), y + dy, X(11), y + dy, X(15), y + 2]; return b.cast(line(path(c), 0.6, '#8a5c18') + beads(path(c), 1.5, 2.1, '#f0cc62') + beads(path(c), 0.6, 2.1, '#fff6cc'), 0.4); };
  const jewel = (jy: number, r = 2) => b.cast(stone(b, 50, jy, r, p.gem) + pearl(b, 50, jy + r * 1.38 + 1.1, 1), 0.5);
  switch (p.garb) {
    case 'ermine': {
      const spots = [[-22, 9], [-15, 7], [-15, 14], [-8, 11.6], [-7, 18], [0, 14], [1, 20.6], [8, 11.6], [8, 18], [15, 7.4], [15, 14], [22, 9.4], [-26, 13.4], [26, 13.4]].map(([x, z]) => line(d`M${X(x)} ${y + z}l${-0.3} 2.6M${X(x) - 0.5} ${y + z + 0.4}l-.2 1.8M${X(x) + 0.5} ${y + z + 0.4}l0 1.8`, 0.75, '#1c1310', 0.92)).join('');
      return body(main) + fur(b, [X(-14), y - 4, X(-7), y + 5, X(7), y + 5, X(14), y - 4], [X(-33), y + 10, X(-16), y + 30, X(16), y + 30, X(33), y + 10], '#f4eee0', 300) + spots + (a ? chain(26) + jewel(y + 20.6, 2.2) : '');
    }
    case 'plate': {
      const s0 = b.lin([...METALS.steel], 0, 0, 0.7, 1), pauldron = (s: 1 | -1, k: number) => { const q = d`M${X(s * (15 + k * 3))} ${y + 2 + k * 3.4}C${X(s * 26)} ${y - 1 + k * 4} ${X(s * 43)} ${y + 3 + k * 5} ${X(s * 47)} ${y + 21 + k * 7}Q${X(s * 34)} ${y + 13 + k * 6} ${X(s * (19 + k * 3))} ${y + 14 + k * 5}Q${X(s * (15 + k * 3))} ${y + 8 + k * 4} ${X(s * (15 + k * 3))} ${y + 2 + k * 3.4}Z`; return b.cast(fill(q, s0) + line(q, 0.75, metal(b, 'gold')) + line(d`M${X(s * (18 + k * 3))} ${y + 5 + k * 4}C${X(s * 28)} ${y + 2.4 + k * 4} ${X(s * 38)} ${y + 6 + k * 5} ${X(s * 43)} ${y + 15 + k * 6}`, 0.8, '#ffffff', s < 0 ? 0.65 : 0.35, b.blur(0.4)) + oval(X(s * (20 + k * 3)), y + 10.4 + k * 4.6, 0.8, 0.8, metal(b, 'gold')), 0.7); };
      const gorget = d`M${X(-13)} ${y - 6}Q50 ${y + 3} ${X(13)} ${y - 6}L${X(16)} ${y + 3.6}Q50 ${y + 14} ${X(-16)} ${y + 3.6}Z`;
      return fill(torso, s0) + b.clip(torso, line(d`M50 ${y + 8}V136`, 5, '#20262c', 0.4, b.blur(1.6)) + line(d`M48.6 ${y + 10}V136`, 1.4, '#ffffff', 0.7, b.blur(0.5)) + both(s => line(d`M${X(s * 4)} ${y + 13}C${X(s * 12)} ${y + 18} ${X(s * 6)} ${y + 25} ${X(s * 13)} ${y + 33}M${X(s * 7)} ${y + 17}c${s * 3} -1.4 ${s * 4.6} .6 ${s * 3} 2.6`, 0.55, metal(b, 'gold')))) + both(s => pauldron(s, 1) + pauldron(s, 0)) + b.cast(fill(gorget, s0) + line(gorget, 0.8, metal(b, 'gold')) + line(d`M${X(-12)} ${y - 1.6}Q50 ${y + 7} ${X(12)} ${y - 1.6}`, 0.35, '#2a3036', 0.8) + beads(d`M${X(-13.4)} ${y + 2.4}Q50 ${y + 11.6} ${X(13.4)} ${y + 2.4}`, 0.7, 2.4, '#ecd080'), 0.8) + (a ? b.cast(fill(d`M50 ${y + 12}l5 2v5q-1 4 -5 6q-4 -2 -5 -6v-5Z`, cloth(main)) + line(d`M50 ${y + 12}l5 2v5q-1 4 -5 6q-4 -2 -5 -6v-5Z`, 0.6, metal(b, 'gold')) + stone(b, 50, y + 17.6, 1.5, p.gem), 0.5) : '');
    }
    case 'mail': {
      const rings = b.tile(2.6, 2.6, '<rect width="2.6" height="2.6" fill="#3e444a"/><path d="M0 .9a1.3 1.1 0 0 0 2.6 0M-1.3 2.2a1.3 1.1 0 0 0 2.6 0M1.3 2.2a1.3 1.1 0 0 0 2.6 0" fill="none" stroke="#b6bec4" stroke-width=".5"/><path d="M.7 1.8q.6 .3 1.2 0" fill="none" stroke="#fff" stroke-width=".25"/>');
      const coat = d`M${X(-22)} ${y + 5}Q50 ${y + 17} ${X(22)} ${y + 5}L${X(21)} 136H${X(-21)}Z`, coif = d`M${X(-12)} ${y - 6}Q50 ${y + 3} ${X(12)} ${y - 6}L${X(19)} ${y + 4}Q50 ${y + 17} ${X(-19)} ${y + 4}Z`;
      return fill(torso, rings) + b.clip(torso, fill(torso, b.lin(['#ffffff40', '#00000000', '#00000099'], 0.1, 0, 0.9, 0.5)) + both(s => line(d`M${X(s * 30)} ${y + 8}Q${X(s * 40)} ${y + 18} ${X(s * 38)} 134`, 3, '#101418', 0.45, b.blur(1.3)))) + soft(coat, main) + b.clip(coat, fill(coat, weave(b, main, seed, false)) + line(d`M${X(-10)} ${y + 15}L${X(-12)} 134M${X(12)} ${y + 15}L${X(11)} 134`, 1.8, mix(main, DARK, 0.6), 0.5, b.blur(0.8))) + b.cast(fill(coif, rings) + fill(coif, b.lin(['#ffffff30', '#00000000', '#00000088'], 0, 0, 1, 0)), 0.8)
        + b.cast(fill(d`M50 ${y + 14.6}C52 ${y + 17} 52.6 ${y + 19} 50 ${y + 22}C47.4 ${y + 19} 48 ${y + 17} 50 ${y + 14.6}ZM49 ${y + 22}C43 ${y + 22} 42.6 ${y + 16.6} 46 ${y + 16.4}C45 ${y + 19} 47.6 ${y + 19.6} 49 ${y + 22}ZM51 ${y + 22}C57 ${y + 22} 57.4 ${y + 16.6} 54 ${y + 16.4}C55 ${y + 19} 52.4 ${y + 19.6} 51 ${y + 22}ZM46.6 ${y + 22.4}h6.8v1.3h-6.8ZM49 ${y + 23.7}h2l1 4.3h-4Z`, metal(b, 'gold')), 0.3);
    }
    case 'collar': {
      const wing = (s: 1 | -1) => d`M50 ${y + 12}L${X(s * 9)} ${y - 6}Q${X(s * 14)} ${y - 11} ${X(s * 23)} ${y - 15}Q${X(s * 20)} ${y - 3} ${X(s * 17)} ${y + 4}Q${X(s * 9)} ${y + 13} 50 ${y + 20}Z`;
      return body(main) + line(d`M50 ${y + 20}V134`, 0.6, mix(main, DARK, 0.75)) + both(s => soft(wing(s), trim) + line(d`M${X(s * 10.4)} ${y - 3}Q${X(s * 14)} ${y - 8} ${X(s * 20)} ${y - 11}Q${X(s * 17)} ${y + 1} ${X(s * 14)} ${y + 4}Q${X(s * 8)} ${y + 11} ${50 + s * 1.6} ${y + 16}`, 0.4, mix(trim, '#6a3e10', 0.55), 0.8)) + [22.4, 27.4].map(z => pearl(b, 50, y + z, 1.2)).join('') + (a ? jewel(y + 15.4, 1.7) : '');
    }
    case 'fur': return body(main) + fur(b, [X(-14), y - 5, X(-7), y + 6, X(7), y + 6, X(14), y - 5], [X(-42), y + 14, X(-17), y + 26, X(17), y + 26, X(42), y + 14], trim, 420) + (a ? chain(25) + b.cast(stone(b, X(-15), y + 5, 1.8, p.gem) + stone(b, X(15), y + 5, 1.8, p.gem), 0.5) : '');
    case 'stole': return body(main) + both(s => { const q = d`M${X(s * 10)} ${y - 3}L${X(s * 20)} ${y + 3.4}Q${X(s * 17)} ${y + 20} ${X(s * 16)} 136H${X(s * 4)}Q${X(s * 4.6)} ${y + 20} ${X(s * 3)} ${y + 10}Z`; return soft(q, trim) + b.clip(q, fill(q, weave(b, trim, seed + 1, false))) + line(d`M${X(s * 10.6)} ${y + 11}v7.4M${X(s * 7.6)} ${y + 14}h${s * 6}`, 1.4, '#5a3a10') + line(d`M${X(s * 10.6)} ${y + 11}v7.4M${X(s * 7.6)} ${y + 14}h${s * 6}`, 0.9, metal(b, 'gold')) + stone(b, X(s * 10.6), y + 14, 0.8, p.gem, null); }) + (a ? b.cast(line(d`M50 ${y + 14}v10M46.4 ${y + 17.4}h7.2`, 2, '#6a4410') + line(d`M50 ${y + 14}v10M46.4 ${y + 17.4}h7.2`, 1.3, '#f0cc62') + stone(b, 50, y + 17.4, 0.9, p.gem, null), 0.5) : '');
    case 'doublet': {
      const shirt = d`M${X(-11)} ${y - 1}L${X(-6)} 136H${X(6)}L${X(11)} ${y - 1}Q50 ${y + 9} ${X(-11)} ${y - 1}Z`;
      return body(main) + soft(shirt, '#f2ead8') + b.clip(shirt, line(d`M${X(-3)} ${y + 6}L${X(-2)} 134M${X(3.4)} ${y + 6}L${X(3)} 134`, 1, '#8a7a68', 0.5, b.blur(0.5))) + line(d`M${X(-8)} ${y + 8}L${X(7)} ${y + 13}M${X(8)} ${y + 8}L${X(-7)} ${y + 13}M${X(-7)} ${y + 15}L${X(6)} ${y + 20}M${X(7)} ${y + 15}L${X(-6)} ${y + 20}M${X(-6)} ${y + 22}L${X(6)} ${y + 27}`, 0.75, mix(trim, DARK, 0.2)) + both(s => [8, 15, 22].map(z => oval(X(s * (8.6 - z * 0.08)), y + z, 0.7, 0.7, metal(b, 'gold'))).join('') + [0, 1, 2].map(i => { const q = d`M${X(s * (24 + i * 7))} ${y + 5 + i * 1.6}Q${X(s * (31 + i * 7))} ${y + 14} ${X(s * (31 + i * 6))} 136H${X(s * (27 + i * 6))}Q${X(s * (27 + i * 6.4))} ${y + 15} ${X(s * (24 + i * 7))} ${y + 5 + i * 1.6}Z`; return fill(q, cloth(trim)) + line(q, 0.3, mix(main, DARK, 0.7)); }).join(''));
    }
    case 'ruff': {
      const lap = (R: number, count: number, c: string[]) => Array.from({ length: count }, (_, i) => { const g = Math.PI * (0.02 + 0.96 * i / (count - 1)), x = 50 - Math.cos(g) * R * wide / 41, z = y - 5 + Math.sin(g) * R * 0.62, r = 90 - g * 57.3; return `<g transform="translate(${n2(x)} ${n2(z)}) rotate(${n2(r)})">` + oval(0, 0, 2.3, 5.6, b.lin(c, 0, 0, 1, 0)) + oval(0, 3.6, 1.2, 1.5, '#8a8078', 0.75) + line('M-2.2 1.6Q-2.2 5.4 0 5.6Q2.2 5.4 2.2 1.6', 0.35, '#ffffff', 0.9) + '</g>'; }).join('');
      return body(main) + (a ? line(d`M50 ${y + 12}V134`, 0.5, mix(main, DARK, 0.75)) + [15, 20, 25].map(z => oval(50, y + z, 1, 1, metal(b, 'gold'))).join('') : '') + b.cast(lap(22, 21, ['#cfc6ba', '#fffdf6', '#e8e0d2', '#9a9086']) + lap(16.4, 17, ['#d8d0c4', '#ffffff', '#efe8dc', '#a89e94']), 1.1, 0.6);
    }
    case 'gown': {
      const S = (k: number) => 50 + k * neckScale(king, a), chest = chestPath(king, a);
      const edge = d`M${S(-17.6)} ${y + 0.4}Q${S(-16.4)} ${y + 9} ${S(-14)} ${y + 17}Q50 ${y + 14.6} ${S(14)} ${y + 17}Q${S(16.4)} ${y + 9} ${S(17.6)} ${y + 0.4}`;
      return b.clip('M0 60H100V140H0Z' + chest, body(main), true) + b.clip(chest,  both(s => line(d`M${50 + s * 2.4} ${y + 5.4}Q${50 + s * 8} ${y + 2.6} ${50 + s * 14} ${y + 3.4}`, 1.1, f.shade, 0.65, b.blur(0.5)) + line(d`M${50 + s * 3} ${y + 4.4}Q${50 + s * 8} ${y + 1.6} ${50 + s * 13} ${y + 2.3}`, 0.8, f.lit, 0.65, b.blur(0.45)))) + b.cast(line(edge, 3, mix(trim, DARK, 0.45)) + line(edge, 2.4, trim) + beads(edge, 1, 2.6, '#f2cc64') + line(edge, 0.3, '#fff2c4', 0.7, ' transform="translate(0 -1)"'), 0.7)
        + (a ? (() => { const c: Curve = [S(-10), y - 3, S(-7), y + 8.4, S(7), y + 8.4, S(10), y - 3]; return b.cast((p.earring === 'pearl' ? beads(path(c), 1.4, 1.5, '#cbbfae') + beads(path(c), 1, 1.5, '#fffdf6') : line(path(c), 0.8, '#8a5c18') + beads(path(c), 0.7, 1.1, '#ffe08a')) + jewel(y + 7.6, 1.8), 0.5); })() : '');
    }
    case 'brooch': {
      const cloak = d`M${X(-14)} ${y - 4}C${X(-36)} ${y + 1} ${X(-47)} 110 ${X(-48)} 136H${X(17)}Q${X(5)} ${y + 16} ${X(17)} ${y + 6}L${X(12)} ${y - 3}Q50 ${y + 6} ${X(-14)} ${y - 4}Z`;
      const lo = mix(main, DARK, 0.65), hi = mix(main, '#fff0d8', 0.45), pl = [[-4, 7, -34, 118], [-1, 11, -24, 126], [3, 15, -12, 132], [7, 19, 0, 134]];
      return body(mix(main, DARK, 0.32)) + b.cast(fill(cloak, cloth(main)) + b.clip(cloak, fill(cloak, weave(b, main, seed, false)) + pl.map(([, z, x2, y2]) => line(d`M${X(13)} ${y + 5}Q${X(-4)} ${y + z} ${X(x2)} ${y2}`, 1.8, lo, 0.65, b.blur(0.7)) + line(d`M${X(12)} ${y + 4}Q${X(-6)} ${y + z - 1.6} ${X(x2 - 4)} ${y2 - 2}`, 0.9, hi, 0.5, b.blur(0.45))).join('')) + line(d`M${X(-14)} ${y - 4}Q50 ${y + 6} ${X(12)} ${y - 3}`, 1.6, trim) + beads(d`M${X(-14)} ${y - 4}Q50 ${y + 6} ${X(12)} ${y - 3}`, 0.6, 1.5, '#ffe9a8'), 1)
        + b.cast(oval(X(13), y + 5.4, 4.3, 4.3, metal(b, 'gold', 0.8), 1, ` stroke="${rim('gold')}" stroke-width=".3"`) + beads(d`M${X(13) - 3.5} ${y + 5.4}a3.5 3.5 0 1 1 7 0a3.5 3.5 0 1 1 -7 0`, 0.8, 1.57, '#fff0b8') + stone(b, X(13), y + 5.4, 1.9, p.gem), 0.6);
    }
    case 'leaves': {
      const leaf = (x: number, z: number, r: number, k: number, i: number) => { const c = mix(trim, i % 3 === 0 ? '#c8b050' : i % 3 === 1 ? '#2e4a1e' : trim, 0.28); return `<g transform="translate(${n2(x)} ${n2(z)}) rotate(${n2(r)}) scale(${n2(k)})">` + fill('M0 0C2 -4 8 -4.4 12 0C8 3.4 3 3.4 0 0Z', b.lin([mix(c, '#f4ffc0', 0.35), c, mix(c, DARK, 0.5)], 0.2, 0, 0.6, 1)) + line('M.5 0Q6 -.8 11 0M3 -.3L4.6 -2M5.4 -.5L7.4 -2.4M4 0L5.6 1.6M6.6 0L8.4 1.4', 0.28, mix(c, DARK, 0.6), 0.8) + '</g>'; };
      const row = (r0: number, z0: number, k: number, count: number) => Array.from({ length: count }, (_, i) => { const u = i / (count - 1) * 2 - 1, s = u < 0 ? -1 : 1; return leaf(X(u * r0), y + z0 - 5 * u * u + Math.abs(u) * 6, s > 0 ? 72 - Math.abs(u) * 44 + b.off(9) : 108 + Math.abs(u) * 44 + b.off(9), k, i); }).join('');
      return body(main) + b.cast(row(38, 11, 1.1, 15) + row(28, 7, 1, 13) + row(18, 4.6, 0.85, 11), 0.7, 0.5) + (a ? [[-9, 11], [11, 10], [0, 15]].map(([x, z]) => [0, 1, 2].map(i => oval(X(x) + [0, 1.5, -1][i], y + z + [0, 0.8, 1.4][i], 0.95, 0.95, b.rad([mix(p.gem, '#ffffff', 0.55), p.gem, mix(p.gem, DARK, 0.5)], 0.35, 0.3, 0.7))).join('')).join('') : '');
    }
    case 'shroud': {
      const rag = (r: number, dp: number, jag: number) => { const pts: string[] = []; for (let i = 0; i <= 18; i++) { const u = i / 9 - 1; pts.push(d`L${X(u * r) + b.off(0.8)} ${y + dp - 9 * u * u + (i % 2 ? jag : 0) + b.off(1)}`); } return d`M${X(-15)} ${y - 6}` + pts.join('') + d`L${X(15)} ${y - 6}Q50 ${y + 6} ${X(-15)} ${y - 6}Z`; };
      const veiled = (q: string, c: string) => b.cast(fill(q, cloth(c)) + b.clip(q, [-24, -15, -7, 1, 9, 17, 26].map(x => line(d`M${X(x * 0.45)} ${y - 1}Q${X(x * 0.8)} ${y + 10} ${X(x)} ${y + 32}`, 1.2, mix(c, DARK, 0.7), 0.6, b.blur(0.5)) + line(d`M${X(x * 0.45 - 1)} ${y - 1}Q${X(x * 0.8 - 2)} ${y + 10} ${X(x - 2.4)} ${y + 32}`, 0.5, mix(c, '#e8e0f0', 0.4), 0.45, b.blur(0.3))).join('')) + line(q, 0.3, mix(c, '#e8e0f0', 0.3), 0.6), 0.9);
      return body(mix(main, DARK, 0.5)) + veiled(rag(40, 28, 7), mix(main, DARK, 0.25)) + veiled(rag(29, 18, 5), main) + (a ? chain(20) + b.cast(fill(d`M46.2 ${y + 13.4}a3.9 4 0 1 1 7.6 0q0 1.6 -1.3 2.2l-.3 2.4h-4.4l-.3 -2.4q-1.3 -.6 -1.3 -2.2Z`, b.rad(['#fffaf0', '#e6dcc4', '#9a8a6c'], 0.35, 0.25, 0.8)) + both(s => oval(50 + s * 1.6, y + 13.2, 1.05, 1.15, '#1c100c')) + fill(d`M50 ${y + 14.4}l.6 1.4h-1.2Z`, '#1c100c') + line(d`M49 ${y + 16.4}v1.4M50 ${y + 16.4}v1.4M51 ${y + 16.4}v1.4`, 0.25, '#4a3a2a'), 0.5) : '');
    }
    case 'robe': {
      const lapel = (s: 1 | -1) => d`M${X(s * 13)} ${y - 4}L${X(s * 21)} ${y + 3.6}Q${X(s * 12)} ${y + 18} ${X(-s * 10)} 136H${X(-s * 20)}Q${X(s * 4)} ${y + 16} ${X(s * 9)} ${y + 2}Z`;
      return body(main) + [1 as const, -1 as const].map(s => soft(lapel(s), trim) + b.clip(lapel(s), fill(lapel(s), weave(b, trim, seed + 2, true)))).join('') + (a ? b.cast(stone(b, X(-1), y + 15.4, 2, p.gem), 0.5) : '');
    }
    default: { const v = d`M${X(-13)} ${y - 3}L50 ${y + 12}L${X(13)} ${y - 3}L${X(18)} ${y + 1.6}L50 ${y + 20}L${X(-18)} ${y + 1.6}Z`; return body(main) + soft(v, trim) + b.clip(v, fill(v, weave(b, trim, seed + 1, false))) + (a ? jewel(y + 16, 1.8) : ''); }
  }
}

// ---------------------------------------------------------------- crowns
function crownOf({ p, h, b }: Look, gem: string): string {
  const { W } = h, y = h.H - 4.6, X = (k: number) => 50 + k * (W + 2.6), arc = (k: number) => (1 - k * k) * 2.8;
  const ring = (dy: number) => d`M${X(-1)} ${y + 1 + dy}Q50 ${y - 5 + dy} ${X(1)} ${y + 1 + dy}`;
  const band = (m: Metal, t = 5.4) => { const q = d`M${X(-1)} ${y + 1}Q50 ${y - 5} ${X(1)} ${y + 1}L${X(1.02)} ${y - t + 1}Q50 ${y - t - 5} ${X(-1.02)} ${y - t + 1}Z`; return fill(q, metal(b, m)) + line(q, 0.35, rim(m)) + line(ring(-0.7), 0.3, rim(m), 0.6) + line(ring(-t + 0.7), 0.3, rim(m), 0.6) + beads(ring(-0.2), 0.95, 1.25, METALS[m][1]) + beads(ring(-t + 0.1), 0.95, 1.25, METALS[m][2]); };
  const top = (k: number) => y - 4.6 - arc(k), g = (k: number, r = 1.3, c = gem) => stone(b, X(k), y - 2.7 - arc(k), r, c), pl = (k: number, r = 0.85) => pearl(b, X(k), y - 2.7 - arc(k), r);
  const gems = g(0, 1.55) + both(s => pl(s * 0.24) + g(s * 0.47, 1.2) + pl(s * 0.68) + g(s * 0.86, 0.95));
  const point = (k: number, tall: number, m: Metal, wd = 4.6) => { const x = X(k), z = top(k), q = d`M${x - wd} ${z + 1.6}Q${x - wd * 0.3} ${z - tall * 0.3} ${x} ${z - tall}Q${x + wd * 0.3} ${z - tall * 0.3} ${x + wd} ${z + 1.6}Z`; return fill(q, metal(b, m, 0.5)) + line(q, 0.35, rim(m)) + line(d`M${x - 0.5} ${z - tall * 0.8}L${x - 0.7} ${z}`, 0.4, METALS[m][2], 0.8); };
  /** The far side of the crown, dim, seen between its points. */
  const far = (ks: number[], tall: number, m: Metal) => ks.map(k => { const x = X(k), z = top(k) - 1.4; return fill(d`M${x - 4} ${z + 2.4}Q${x - 1} ${z - tall * 0.2} ${x} ${z - tall}Q${x + 1} ${z - tall * 0.2} ${x + 4} ${z + 2.4}Z`, mix(METALS[m][4], DARK, 0.35)); }).join('');
  const lily = (k: number, s: number) => `<g transform="translate(${n2(X(k))} ${n2(top(k) + 1)}) scale(${n2(s)})">` + fill('M0 1C-2.6 -4 -3.4 -8.6 0 -14C3.4 -8.6 2.6 -4 0 1ZM-1 -1.6C-8 -1.6 -9.4 -8.6 -5 -10C-5.6 -6.6 -2 -5.6 -1 -1.6ZM1 -1.6C8 -1.6 9.4 -8.6 5 -10C5.6 -6.6 2 -5.6 1 -1.6Z', metal(b, 'gold', 0.6), 1, ` stroke="${rim('gold')}" stroke-width=".35"`) + line('M-.6 -11Q-1.8 -7 -.6 -2.6M-5.4 -8.6Q-6.4 -4.6 -3 -3M5.6 -8.4Q6.4 -5 3.6 -3.2', 0.4, '#fff6cc', 0.75) + line('M-2.6 -2.2H2.6', 1.1, '#f0cc62') + stone(b, 0, -5.4, 0.8, gem, null) + '</g>';
  const arrange = (() => {
    switch (p.crown) {
      case 'points': return far([-0.66, -0.22, 0.22, 0.66], 7, 'gold') + [-0.88, -0.45, 0, 0.45, 0.88].map(k => point(k, k ? 9.4 : 11.4, 'gold') + pearl(b, X(k), top(k) - (k ? 10 : 12), 1.45)).join('') + band('gold') + gems;
      case 'lilies': return far([-0.66, -0.22, 0.22, 0.66], 5, 'gold') + [-0.43, 0.43].map(k => point(k, 5.4, 'gold', 4) + pearl(b, X(k), top(k) - 5.8, 1.15)).join('') + lily(-0.86, 0.76) + lily(0.86, 0.76) + lily(0, 1) + band('gold') + gems;
      case 'arched': {
        const cap = d`M${X(-0.9)} ${y - 4}C${X(-1.04)} ${y - 21} ${X(-0.3)} ${y - 21} 50 ${y - 17.6}C${X(0.3)} ${y - 21} ${X(1.04)} ${y - 21} ${X(0.9)} ${y - 4}Z`, side = d`M${X(-0.9)} ${y - 4}C${X(-1)} ${y - 20.6} ${X(-0.3)} ${y - 21} 50 ${y - 18}C${X(0.3)} ${y - 21} ${X(1)} ${y - 20.6} ${X(0.9)} ${y - 4}`, mid = d`M50 ${y - 18}V${y - 6}`;
        return fill(cap, b.rad([mix(gem, '#ffffff', 0.35), gem, mix(gem, DARK, 0.65)], 0.33, 0.25, 0.8)) + both(s => line(d`M${X(s * 0.3)} ${y - 6.6}Q${X(s * 0.46)} ${y - 13} ${X(s * 0.24)} ${y - 18.6}`, 1.4, mix(gem, DARK, 0.7), 0.55, b.blur(0.6))) + [side, mid].map(q => line(q, 2.9, rim('gold')) + line(q, 2.3, metal(b, 'gold')).replace(/url\(#\w+\)/, '#d9a336') + beads(q, 1.15, 1.9, '#fffaf0')).join('') + oval(50, y - 20.4, 2.4, 2.4, b.rad(['#fff4c4', '#e2b144', '#7a4c12'], 0.35, 0.3, 0.75)) + line(d`M50 ${y - 28}V${y - 22.6}M47.4 ${y - 25.8}H52.6`, 1.7, rim('gold')) + line(d`M50 ${y - 27.8}V${y - 22.8}M47.6 ${y - 25.8}H52.4`, 1, '#f0cc62') + [-0.44, 0.44].map(k => point(k, 5, 'gold', 3.4)).join('') + band('gold') + gems;
      }
      case 'iron': return far([-0.54, 0, 0.54], 5, 'steel') + [-0.8, -0.27, 0.27, 0.8].map(k => point(k, 8, 'steel', 4.8)).join('') + band('steel', 6.4) + [-0.84, -0.56, -0.28, 0.28, 0.56, 0.84].map(k => oval(X(k), y - 3.2 - arc(k), 0.95, 0.95, b.rad(['#ffffff', '#9aa2a8', '#2c3238'], 0.35, 0.3, 0.75))).join('') + g(0, 1.7);
      case 'laurel': { const leaf = (x: number, z: number, r: number, i: number) => `<g transform="translate(${n2(x)} ${n2(z)}) rotate(${n2(r)})">` + fill('M0 0Q4.5 -4.8 11 -.8Q5 3.6 0 0Z', b.lin([['#fff4c4', '#e2b144', '#94641c'], ['#f0cc62', '#c08c28', '#7a4c12'], ['#ffe9a0', '#d09a30', '#84541a']][i % 3], 0.2, 0, 0.5, 1), 1, ` stroke="${rim('gold')}" stroke-width=".3"`) + line('M.6 0Q5 -1.4 10 -.8', 0.3, '#5e3a0c', 0.8) + '</g>'; return line(ring(-2), 1, '#8a5a18') + both(s => [1.02, 0.86, 0.7, 0.54, 0.38, 0.23].map((k, i) => { const x = X(s * k), z = y - 2.2 - arc(k), tilt = -26 * k; return [[0.6, 24], [-0.6, -34], [0, -6]].map(([dz, turn], j) => leaf(x, z + dz, s < 0 ? tilt + turn : 180 - tilt - turn, i + j)).join(''); }).join('')) + stone(b, 50, y - 5, 1.9, gem); }
      case 'antlers': { const q = (s: 1 | -1) => d`M${X(s * 0.5)} ${y - 5}C${X(s * 0.8)} ${y - 13} ${X(s * 1.3)} ${y - 13} ${X(s * 1.25)} ${y - 27}M${X(s * 0.8)} ${y - 11.6}Q${X(s * 0.6)} ${y - 15} ${X(s * 0.62)} ${y - 22}M${X(s * 1.14)} ${y - 14.6}Q${X(s * 1.5)} ${y - 16} ${X(s * 1.62)} ${y - 22}M${X(s * 1.25)} ${y - 20}Q${X(s * 1.05)} ${y - 22} ${X(s * 1)} ${y - 26}`; return both(s => line(q(s), 3.4, '#2c1a0c') + line(q(s), 2.7, '#a07c4e') + line(q(s), 1.2, '#e6cfa2', 0.9, ' transform="translate(-.4 -.2)"') + line(q(s), 0.25, '#4a3018', 0.6, ' transform="translate(.6 0)"')) + band('bronze', 4.6) + [-0.92, -0.72, -0.5, -0.28, -0.08, 0.14, 0.34, 0.56, 0.76, 0.94].map((k, i) => { const c = ['#6f8f4c', '#4c6e34', '#94a850'][i % 3]; return `<g transform="translate(${n2(X(k))} ${n2(y - 2.4 - arc(k))}) rotate(${n2(k * 50 + (i % 2 ? -36 : 30))})">` + fill('M-3.8 0Q0 -3.4 3.8 0Q0 2.8 -3.8 0Z', b.lin([mix(c, '#f4ffc0', 0.4), c, mix(c, DARK, 0.5)], 0.2, 0, 0.6, 1)) + line('M-3 0H3', 0.25, mix(c, DARK, 0.6)) + '</g>'; }).join('') + [-0.4, 0.02, 0.44].map(k => oval(X(k), y - 2.6 - arc(k), 1, 1, b.rad([mix(gem, '#ffffff', 0.55), gem, mix(gem, DARK, 0.5)], 0.35, 0.3, 0.7))).join(''); }
      case 'bone': return far([-0.66, -0.22, 0.22, 0.66], 9, 'bone') + [-0.88, -0.45, 0, 0.45, 0.88].map(k => point(k, k ? 12.6 : 15, 'bone', 3.8)).join('') + band('bone', 5) + b.cast(fill(d`M45.9 ${y - 5.6}a4.2 4.2 0 1 1 8.2 0q0 1.6 -1.4 2.2l-.3 2.4h-4.8l-.3 -2.4q-1.4 -.6 -1.4 -2.2Z`, b.rad(['#fffaf0', '#ece2c8', '#9a8a6c'], 0.35, 0.25, 0.8)) + both(s => oval(50 + s * 1.7, y - 5.8, 1.15, 1.25, '#1c100c') + oval(50 + s * 1.7, y - 5.6, 0.45, 0.45, gem)) + fill(d`M50 ${y - 4.6}l.6 1.4h-1.2Z`, '#1c100c') + line(d`M49 ${y - 2.6}v1.4M50 ${y - 2.6}v1.4M51 ${y - 2.6}v1.4`, 0.25, '#4a3a2a'), 0.4) + both(s => g(s * 0.5, 1.1) + g(s * 0.84, 0.9));
      case 'rays': return Array.from({ length: 17 }, (_, i) => { const t = Math.PI * (0.06 + 0.88 * i / 16), l = i % 2 ? 7 : 13, c = [50 - Math.cos(t) * (W + 2), y - 1 - Math.sin(t) * 9], e = [50 - Math.cos(t) * (W + 2 + l), y - 1 - Math.sin(t) * (9 + l)], q = d`M${c[0] - Math.sin(t) * 1.7} ${c[1] + Math.cos(t) * 1.7}L${e[0]} ${e[1]}L${c[0] + Math.sin(t) * 1.7} ${c[1] - Math.cos(t) * 1.7}Z`; return fill(q, b.lin(i % 2 ? ['#fff4c4', '#d9a336'] : ['#ffe9a0', '#c08c28'], 0, 0, 1, 1)) + line(q, 0.3, rim('gold')) + line(d`M${c[0]} ${c[1]}L${e[0]} ${e[1]}`, 0.25, '#fffbe0', 0.9); }).join('') + band('gold') + gems;
      case 'flowers': return line(ring(-2), 1.3, '#4c6e34') + [-1, -0.83, -0.62, -0.42, -0.2, 0.2, 0.42, 0.62, 0.83, 1].map((k, i) => { const c = i % 2 ? '#5e8240' : '#7f9e50'; return `<g transform="translate(${n2(X(k))} ${n2(y - 2.2 - arc(k))}) rotate(${n2(k * 60 - 90 + (i % 2 ? 50 : -50))})">` + fill('M0 0Q3.6 -3.6 8 -.4Q3.6 2.8 0 0Z', b.lin([mix(c, '#f4ffc0', 0.4), c, mix(c, DARK, 0.45)], 0.2, 0, 0.6, 1)) + line('M.6 0Q4 -.8 7 -.4', 0.25, mix(c, DARK, 0.6)) + '</g>'; }).join('')
        + [-0.94, -0.72, -0.4, 0, 0.4, 0.72, 0.94].map((k, i) => { const c = i % 2 ? '#f6eedc' : gem, r = k ? 2.5 : 3.1; return b.cast(`<g transform="translate(${n2(X(k))} ${n2(y - 2.8 - arc(k))}) rotate(${i * 25})">` + [0, 72, 144, 216, 288].map(q => `<g transform="rotate(${q})">` + fill(d`M0 0C${-r * 0.9} ${-r * 0.5} ${-r * 0.7} ${-r * 1.4} 0 ${-r * 1.25}C${r * 0.7} ${-r * 1.4} ${r * 0.9} ${-r * 0.5} 0 0Z`, b.rad([mix(c, DARK, 0.35), c, mix(c, '#ffffff', 0.45)], 0.5, 1, 1)) + '</g>').join('') + oval(0, 0, r * 0.36, r * 0.36, b.rad(['#fff0a0', '#d89a28', '#7a4c12'], 0.35, 0.3, 0.8)) + '</g>', 0.3, 0.4); }).join('');
      case 'tiara': { const q = d`M${X(-0.97)} ${y}Q${X(-0.62)} ${y - 8} ${X(-0.3)} ${y - 9}Q48.6 ${y - 11} 50 ${y - 20}Q51.4 ${y - 11} ${X(0.3)} ${y - 9}Q${X(0.62)} ${y - 8} ${X(0.97)} ${y}Q50 ${y - 6} ${X(-0.97)} ${y}Z`; return fill(q, metal(b, 'silver')) + line(q, 0.35, rim('silver')) + line(d`M${X(-0.9)} ${y - 2}Q50 ${y - 7.6} ${X(0.9)} ${y - 2}`, 0.3, rim('silver'), 0.7) + both(s => line(d`M${50 + s * 2.8} ${y - 5}c${s * 1} -3.4 ${s * 4.4} -3.4 ${s * 4} -.6c-.4 1.8 ${-s * 2.4} 1.4 ${-s * 2} 0M${50 + s * 9} ${y - 3.8}c${s * 1} -2.8 ${s * 3.6} -2.4 ${s * 3.2} -.2`, 0.35, '#5a6270', 0.8) + stone(b, X(s * 0.36), y - 6.6, 1.15, gem, null) + stone(b, X(s * 0.64), y - 4.4, 0.95, gem, null)) + beads(d`M${X(-0.97)} ${y}Q50 ${y - 6} ${X(0.97)} ${y}`, 1.1, 1.4, '#ffffff') + stone(b, 50, y - 9, 2.1, gem, 'silver') + pearl(b, 50, y - 20.6, 1.5) + both(s => pearl(b, X(s * 0.3), y - 9.6, 0.9) + pearl(b, X(s * 0.62), y - 7.2, 0.75)); }
      case 'fan': { const q = d`M${X(-1.06)} ${y + 1}C${X(-1.22)} ${y - 13} ${X(-0.5)} ${y - 20} 50 ${y - 22}C${X(0.5)} ${y - 20} ${X(1.22)} ${y - 13} ${X(1.06)} ${y + 1}Q50 ${y - 6} ${X(-1.06)} ${y + 1}Z`, e = d`M${X(-1.03)} ${y - 1}C${X(-1.15)} ${y - 12} ${X(-0.5)} ${y - 19} 50 ${y - 21}C${X(0.5)} ${y - 19} ${X(1.15)} ${y - 12} ${X(1.03)} ${y - 1}`; return fill(q, b.rad([mix(gem, '#ffffff', 0.3), gem, mix(gem, DARK, 0.6)], 0.35, 0.3, 0.85)) + b.clip(q, fill(q, weave(b, gem, 3, true)) + line([-0.8, -0.5, -0.2, 0.2, 0.5, 0.8].map(k => d`M${X(k * 0.7)} ${y - 4}L${X(k)} ${y - 21}`).join(''), 0.45, '#e8c060', 0.85)) + line(e, 2.2, rim('gold')) + line(e, 1.6, '#e2b144') + beads(e, 1.05, 1.7, '#fffaf0') + stone(b, 50, y - 13, 2, mix(gem, '#ffffff', 0.25)) + both(s => stone(b, X(s * 0.5), y - 11, 1.2, mix(gem, '#ffffff', 0.25))) + band('gold', 4); }
      case 'spires': return far([-0.6, -0.2, 0.2, 0.6], 11, 'silver') + [[-0.8, 9.6], [0.8, 9.6], [-0.4, 15.4], [0.4, 15.4], [0, 21]].map(([k, t]) => { const x = X(k), z = top(k) + 1.4, q = d`M${x - 3.4} ${z}L${x - 2.1} ${z - t * 0.6}L${x} ${z - t}L${x + 2.1} ${z - t * 0.6}L${x + 3.4} ${z}Z`; return fill(q, metal(b, 'silver')) + line(q, 0.35, rim('silver')) + fill(d`M${x} ${z - t}L${x + 2.1} ${z - t * 0.6}L${x + 3.4} ${z}H${x}Z`, '#2a3040', 0.28) + line(d`M${x} ${z}V${z - t}`, 0.3, '#ffffff', 0.9) + stone(b, x, z - t * 0.5, 0.75, gem, null); }).join('') + band('silver', 5) + gems;
      case 'turban': {
        const c = p.trim, q = d`M${X(-1.08)} ${y + 3}C${X(-1.5)} ${y - 13} ${X(-0.6)} ${y - 22} 50 ${y - 22}C${X(0.6)} ${y - 22} ${X(1.5)} ${y - 13} ${X(1.08)} ${y + 3}Q50 ${y - 6} ${X(-1.08)} ${y + 3}Z`, lo = mix(c, DARK, 0.6), hi = mix(c, '#ffffff', 0.55);
        const wrap = [0, 1, 2, 3].map(i => { const u = [d`M${X(-1.16)} ${y - i * 5}Q${X(-0.2)} ${y - 10 - i * 3.6} ${X(1.2)} ${y - 12 - i * 3}`, d`M${X(1.16)} ${y - i * 5}Q${X(0.2)} ${y - 10 - i * 3.6} ${X(-1.2)} ${y - 12 - i * 3}`]; return u.map((z, j) => line(z, 1.7, lo, 0.5, b.blur(0.6)) + line(z, 0.8, hi, j ? 0.35 : 0.6, ' transform="translate(0 -1.6)"' + b.blur(0.4))).join(''); }).join('');
        return fill(q, b.rad([mix(c, '#ffffff', 0.45), c, mix(c, DARK, 0.55)], 0.33, 0.28, 0.85)) + b.clip(q, wrap) + line(q, 0.35, lo) + b.cast(fill(d`M50 ${y - 9}Q44.6 ${y - 20} 51 ${y - 30}Q56 ${y - 20} 50 ${y - 9}Z`, b.lin(['#ffffff', '#efe6d2', '#a89a84'], 0, 0, 1, 0.3)) + line(d`M50 ${y - 9}Q49 ${y - 20} 51 ${y - 29}` + Array.from({ length: 9 }, (_, i) => d`M${49.7} ${y - 12 - i * 1.7}l-2.2 -2.6M${49.9} ${y - 12 - i * 1.7}l2.2 -2.6`).join(''), 0.25, '#7a6a54', 0.7), 0.6) + beads(d`M${X(-0.5)} ${y - 6}Q50 ${y - 2.4} ${X(0.5)} ${y - 6}`, 1.3, 1.6, '#fffaf0') + b.cast(stone(b, 50, y - 7, 2.5, gem), 0.5) + pearl(b, 50, y - 2.4, 1.1);
      }
      default: return band('gold') + gems;
    }
  })();
  return arrange;
}
/** The heir's circlet: a thin gold band with one stone. */
const circlet = ({ h, b }: Look, gem: string) => { const y = h.H - 1.6, x = h.W + 0.3, q = d`M${50 - x} ${y + 3}Q50 ${y - 7} ${50 + x} ${y + 3}`; return line(q, 1.9, rim('gold')) + line(q, 1.4, '#d9a336') + line(q, 0.45, '#fff4c4', 0.95, ' transform="translate(0 -.3)"') + stone(b, 50, y - 1.6, 1.6, gem) + both(s => pearl(b, 50 + s * 3.8, y - 1.6, 0.8)); };

let drawn = 0;
/** One of the hundred at one of the five ages (0 child to 4 old), as SVG. `color`: the colour of their clothes (a rival's realm colour); `small`: drawn with less detail, for a picture under about 60 pixels. */
export function royalPortrait(sex: 'm' | 'f', index: number, a: number, o: { rank?: RoyalRank; color?: string; dead?: boolean; cls?: string; small?: boolean } = {}): string {
  const list = sex === 'f' ? QUEENS : KINGS, i = ((index % list.length) + list.length) % list.length, p = list[i], king = sex === 'm';
  const id = `ry${drawn++}`, b = new Brush(id, (king ? 7000 : 9000) + i * 31 + a, !o.small), h = headOf(p, sex, a), skin = a === 4 ? mix(SKIN[p.skin], '#d8c0ac', 0.12) : SKIN[p.skin], f = fleshOf(skin), base = HAIR[p.tone];
  const col = a === 0 ? p.tone === 'black' || p.tone === 'raven' ? base : mix(base, '#ffe9b8', 0.12) : a === 3 ? mix(base, '#b2b0b0', p.greys ? 0.5 : 0.22) : a === 4 ? (p.greys ? '#e6e2da' : mix(base, '#cfcac2', 0.78)) : base;
  const l: Look = { p, king, h, a, f, b }, { W, E, C } = h, locks = hairOf(l, col), covered = p.hair === 'veil' && a > 0, hidden = ['long', 'waves', 'bob', 'bowl', 'ringlets', 'coils', 'locs'].includes(p.hair); // (ears under the hair)
  const crowned = o.rank === 'ruler' || o.rank === 'reigned', seat = a === 4 && king ? { ...l, h: { ...h, H: h.H + 2.4 } } : l; // (a crown sits as low as ever on a bare brow)
  const hat = crowned ? (a === 0 ? `<g transform="translate(50 ${n(h.H - 3)}) scale(.84) translate(-50 ${n(-h.H + 3)})">${crownOf(l, p.gem)}</g>` : crownOf(seat, p.gem)) : o.rank === 'heir' ? circlet(l, p.gem) : '';
  const neckW = a === 0 ? 6.4 : king ? 11 : 7.8, face = facePath(h), ear = a === 4 ? 1.12 : 0.95;
  const neck = d`M${50 - neckW} ${C - 14}C${50 - neckW} ${C + 2} ${50 - neckW - 0.4} 88 ${50 - neckW - 5} 95Q50 108 ${50 + neckW + 5} 95C${50 + neckW + 0.4} 88 ${50 + neckW} ${C + 2} ${50 + neckW} ${C - 14}Z`;
  const grey = a === 3 && !covered && !['bald', 'curly', 'coils', 'locs'].includes(p.hair) ? line(Array.from({ length: 26 }, (_, k) => { const s = k % 2 ? 1 : -1, x = b.rnd() * 3.4; return d`M${50 + s * (W + 1.4 - x * 0.5)} ${E - 7 + b.off(3)}Q${50 + s * (W + 1.4 - x)} ${h.H + 1} ${50 + s * (W - 2 - x * 1.6)} ${h.H - 5 - b.rnd() * 2}`; }).join(''), 0.3, '#f0ece6', 0.6) : '';
  const g = p.ground, figure = [
    locks.back,
    p.garb === 'gown' ? fill(chestPath(king, a), b.lin([mix(f.base, f.lit, 0.3), f.base, f.shade], 0, 0, 1, 0.3)) : '',
    fill(neck, b.lin([f.base, f.base, mix(f.base, f.shade, 0.6)], 0, 0, 1, 0)) + b.clip(neck, fill(d`M30 ${C - 15}H70V${C + 1}Q56 ${C + 11} 46 ${C + 6}Q36 ${C + 2} 30 ${C - 2}Z`, f.deep, 0.72, b.blur(1.5)) + both(s => line(d`M${50 + s * (neckW - 1.6)} ${C}Q${50 + s * neckW * 0.6} 91 ${50 + s * 2} 98`, 1.2, f.shade, king ? 0.75 : 0.45, b.blur(0.6))) + line(d`M${50 - neckW * 0.62} ${C + 5}V95`, 1.7, f.lit, 0.45, b.blur(0.9)) + (king && a > 0 ? oval(50, C + 6.4, 1.7, 2, f.lit, 0.35, b.blur(0.6)) : '')
      + (a === 4 ? crease(b, f, d`M${46.6} ${C + 3}Q${45.6} 92 ${48} 98M${53.4} ${C + 3}Q${54.4} 92 ${52} 98M${42} 90Q50 94 58 90`, 0.6) : a === 3 ? crease(b, f, d`M42 91Q50 94 58 91`, 0.4) : '')),
    b.cast(clothes(l, o.color ?? p.cloth, i), 0.8, 0.5),
    covered ? '' : both(k => { const q = d`M${50 + k * (W - 0.8)} ${E - 3.4}C${50 + k * (W + 2)} ${E - 6.6 * ear} ${50 + k * (W + 5 * ear)} ${E - 5} ${50 + k * (W + 4 * ear)} ${E + 1}C${50 + k * (W + 3.4)} ${E + 5} ${50 + k * (W + 2)} ${E + 8.6 * ear} ${50 + k * (W - 1)} ${E + 6.4}Z`; return (hidden ? '' : fill(q, k < 0 ? f.base : mix(f.base, f.shade, 0.5)) + line(q, 0.35, f.deep, 0.7) + line(d`M${50 + k * (W + 3.3)} ${E - 2.6}Q${50 + k * (W + 1)} ${E - 4.4} ${50 + k * (W + 0.8)} ${E - 0.6}Q${50 + k * (W + 2.6)} ${E + 1} ${50 + k * (W + 1.4)} ${E + 4}`, 0.8, f.shade, 0.9, b.blur(0.3)))
      + (p.earring && a > 0 ? (p.earring === 'gold' ? line(d`M${50 + k * (W + 1.8)} ${E + 6.6}a1.9 2.2 0 1 0 .1 0`, 0.95, '#7a4c12') + line(d`M${50 + k * (W + 1.8)} ${E + 6.6}a1.9 2.2 0 1 0 .1 0`, 0.55, '#ffd870') : oval(50 + k * (W + 1.8), E + 7, 0.6, 0.6, '#e2b144') + pearl(b, 50 + k * (W + 1.8), E + 9.2, 1.7)) : ''); }),
    fill(face, b.rad([mix(f.base, f.lit, 0.4), f.base, mix(f.base, f.shade, 0.45)], 0.4, 0.36, 0.68)), modelling(l, face), line(face, 0.4, f.deep, 0.75),
    mouth(l), nose(l), eyes(l), brows(l, mix(col, DARK, a === 4 ? 0.12 : light(col) > 0.5 ? 0.35 : 0.2)), marks(l),
    king ? beardOf(l, a === 3 && p.greys ? mix(col, '#e6e1d6', 0.2) : col) : '', b.cast(locks.front + grey, 1, 0.55), b.cast(hat, 1, 0.6),
  ].join('');
  const ring = (k: number) => `<ellipse cx="50" cy="60" rx="${n2(46 - k)}" ry="${n2(56 - k)}" fill="none"`, wood = crowned ? 'gold' : 'bronze';
  const frame = `${ring(0)} stroke="${rim(wood)}" stroke-width="6"/>${ring(0)} stroke="${metal(b, wood, 1)}" stroke-width="5.2"/>${ring(-1.7)} stroke="${METALS[wood][2]}" stroke-width=".4" opacity=".8"/>${ring(1)} stroke="${rim(wood)}" stroke-width=".4" opacity=".7"/>`
    + `${ring(-0.4)} stroke="${rim(wood)}" stroke-width="1.7" stroke-linecap="round" stroke-dasharray="0 3.02"/>${ring(-0.3)} stroke="${crowned ? '#fff0b4' : '#c89a5e'}" stroke-width="1.15" stroke-linecap="round" stroke-dasharray="0 3.02"/>${ring(2.3)} stroke="${crowned ? '#ffe9a0' : '#d9a336'}" stroke-width=".7"/>${ring(3)} stroke="#000" stroke-width="1.2" opacity=".45"/>`;
  const oval0 = 'M4 60A46 56 0 0 1 96 60A46 56 0 0 1 4 60Z';
  const picture = b.clip(oval0, `<path d="M0 0H100V120H0Z" fill="${b.rad([mix(g, '#f0dcae', 0.3), mix(g, '#4a3626', 0.35), mix(g, '#1a1210', 0.72), '#140d0b'], 0.4, 0.38, 0.72)}"/><path d="M0 0H100V120H0Z" fill="${weave(b, g, i + 1, false)}" opacity=".3"/>` + oval(36, 44, 22, 26, mix(g, '#fff0c8', 0.55), 0.35, b.blur(9))
    + `<g transform="translate(50 55) scale(.96) translate(-50 -53.5)">${figure}</g>` + `<path d="M0 0H100V120H0Z" fill="${b.rad(['#ffe2a800', '#ffe2a800', '#1a0c0866', '#0c0604cc'], 0.45, 0.42, 0.72)}"/>` + (o.dead ? fill('M54 120L100 74V90L70 120Z', '#0e0908', 0.9) : ''));
  return `<svg class="ruler-portrait royal${o.dead ? ' dead' : ''}${o.cls ? ` ${o.cls}` : ''}" viewBox="0 0 100 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${b.all}${picture}${frame}</svg>`;
}
