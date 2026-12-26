// Colours for the pictures, where a unit's portrait shows them (its card, and what a city can make): each shape of a
// drawing gets a material, and shapes of one material that lie together are outlined as one. Emblems and pickers keep ink.
import type { Layer } from '../figureTools';

/** What things are made of. Two letters, so that a drawing's colours fit on a line. */
const MATERIALS = {
  ti: 'var(--up-tint)', sy: 'var(--up-sky)', la: 'var(--up-land)', sk: 'var(--up-skin)', ha: 'var(--up-hair)', in: 'var(--ink)', cr: '#f7ecd0', wh: '#f3efe4', bo: '#e9dfc4',
  st: '#b9bcb8', ds: '#7d8588', go: '#d9a93c', br: '#a8752f', co: '#b5643a', wo: '#9a6b3f', dw: '#6b4a2e', le: '#8a5a34', ta: '#c9a676',
  fu: '#8f6a48', df: '#5c4433', lf: '#c89a62', fo: '#c4682d', gy: '#9a9890', dg: '#625f5c', bl: '#3b3836', sn: '#dfe6e6',
  gr: '#6f8f45', dn: '#47683a', lg: '#a5b862', mo: '#7f8752', ye: '#e6c34f', or: '#dd8a35', re: '#b5382c', dr: '#7c2622', pi: '#dc9a93', pu: '#7a5a86', dp: '#4b3a57',
  bu: '#5580a0', db: '#34546f', lb: '#a9c8d2', te: '#5f9a92', gh: '#d5e0dc', zo: '#9fab7c', ro: '#a59f92', dk: '#77736a', ea: '#7b5c3f', sa: '#dcc48e',
};
export type Material = keyof typeof MATERIALS | 'xx';

/**
 * Colour a set of drawings. A line is the main material, then shapes by number that differ: `fu 3-5bo 7,9in 2<wo` (`<`
 * draws the shape behind the rest, `xx` leaves it out). Shapes taken from a drawing coloured before keep their colour.
 */
export function dye(set: Record<string, Layer[][]>, lines: string): Record<string, Layer[][]> {
  const wrong: string[] = [];
  for (const line of lines.trim().split('\n')) {
    const [id, main, ...rest] = line.trim().split(/\s+/);
    const flat = set[id]?.flat();
    if (!flat) { wrong.push(`no picture ${id}`); continue; }
    const out = flat.map(l => ({ ...l, m: l.m ?? (l.paper ? undefined : main as Material) }));
    for (const w of rest) {
      const [, which, back, m] = /^([\d,-]+)(<?)([a-z]{2})$/.exec(w) ?? [];
      if (!m) { wrong.push(`${id}: ${w}`); continue; }
      for (const part of which.split(',')) {
        const [a, b = a] = part.split('-').map(Number);
        for (let i = a; i <= b; i++) if (out[i]) out[i] = { ...out[i], m: m as Material, back: !!back }; else wrong.push(`${id}: no shape ${i}`);
      }
    }
    for (const l of out) if (l.m && l.m !== 'xx' && !(l.m in MATERIALS)) wrong.push(`${id}: no material ${l.m}`);
    set[id] = [out];
  }
  if (wrong.length) throw new Error(wrong.join('; '));
  return set;
}

/** The middle, size and rough thickness of a path, from its points. */
function measure(d: string) {
  const xs: number[] = [], ys: number[] = [];
  let x = 0, y = 0;
  const at = (p: number, q: number) => { xs.push(p); ys.push(q); };
  for (const [, cmd, rest] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const v = (rest.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    if (cmd === 'H') for (const n of v) at(x = n, y);
    else if (cmd === 'V') for (const n of v) at(x, y = n);
    else if (cmd === 'a') for (let i = 0; i < v.length; i += 7) { const [w, h] = v.slice(i), up = i % 14 ? -1 : 1; at(x + v[i + 5] / 2, y + v[i + 6] / 2 + h * up); x += v[i + 5]; y += v[i + 6]; at(x, y); void w; }
    else for (let i = 0; i + 1 < v.length; i += 2) at(x = v[i], y = v[i + 1]);
  }
  let area = 0, round = 0;
  xs.forEach((p, i) => { const j = (i + 1) % xs.length; area += p * ys[j] - xs[j] * ys[i]; round += Math.hypot(xs[j] - p, ys[j] - ys[i]); });
  const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
  return { x: (l + r) / 2, y: (t + b) / 2, w: r - l, h: b - t, thick: Math.abs(area) / (round || 1) };
}
/** What a cut-out nobody chose a colour for becomes: a line or a dot in ink, a pale patch, or nothing where it only set two dark shapes apart. */
function cutMaterial(ls: Layer[], i: number): Material {
  const a = measure(ls[i].d), next = ls.slice(i + 1).find(l => !l.paper);
  if (next) { const b = measure(next.d); if (Math.hypot(a.x - b.x, a.y - b.y) < 1 && a.w > b.w && a.w - b.w < 2.6 && a.h - b.h < 2.6 && a.h > b.h && a.w > 4) return 'xx'; }
  return a.thick < 0.75 ? 'in' : 'cr';
}

/** A drawing in colour, as SVG in its 24 x 24 box. */
export function painted(layers: Layer[]): string {
  const all = layers.map((l, i) => ({ d: l.d, back: l.back, m: l.m ?? (l.paper ? cutMaterial(layers, i) : 'in' as Material), evenodd: l.evenodd })).filter(l => l.m !== 'xx');
  const ls = [...all.filter(l => l.back), ...all.filter(l => !l.back)];
  let out = '';
  for (let i = 0, j = 0; i < ls.length; i = j) {
    while (j < ls.length && ls[j].m === ls[i].m) j++;
    const m = ls[i].m as keyof typeof MATERIALS, shapes = ls.slice(i, j).map(l => `<path d="${l.d}"${l.evenodd ? ' fill-rule="evenodd"' : ''}/>`).join('');
    if (m !== 'in' && m !== 'la') out += `<g class="up-edge">${shapes}</g>`;
    out += `<g fill="${MATERIALS[m]}">${shapes}</g>`;
  }
  return out;
}
