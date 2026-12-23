// The client: the painted parts of the spellbook, all drawn as SVG: a plate for each school and an emblem for each spell.
import { Rng } from '../../core/rng';

const GOLD = '#d9ab45', PALE = '#f8e3a0', DARK_GOLD = '#8a6418', INK = '#1c1210';
const n = (x: number) => Math.round(x * 10) / 10;
/** The colours of a plate: its sky from top to horizon, the ground, and the panel around the arch. */
interface Palette { sky: [string, string, string]; ground: string; panel: string }
const PALETTES: Record<string, Palette> = {
  holy: { sky: ['#1d3a74', '#6b8fc4', '#fbe3a6'], ground: '#2c3a5c', panel: '#7a1f22' },
  death: { sky: ['#150f24', '#4b3868', '#b892a4'], ground: '#17101f', panel: '#2b1d3a' },
  nature: { sky: ['#12463a', '#5f9d5c', '#f4e6a0'], ground: '#17351f', panel: '#1d4a2a' },
  arcane: { sky: ['#0e1a3a', '#2c4478', '#7a86b8'], ground: '#101a34', panel: '#5a2a16' },
};

/** Wedges of light around a point. */
function rays(x: number, y: number, r0: number, r1: number, count: number, fill: string, opacity: number): string {
  let d = '';
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2, w = Math.PI / count / (i % 2 ? 2.6 : 1.7), r = i % 2 ? r1 * 0.8 : r1;
    d += `M${n(x + Math.cos(a - w) * r0)} ${n(y + Math.sin(a - w) * r0)}L${n(x + Math.cos(a) * r)} ${n(y + Math.sin(a) * r)}L${n(x + Math.cos(a + w) * r0)} ${n(y + Math.sin(a + w) * r0)}Z`;
  }
  return `<path d="${d}" fill="${fill}" opacity="${opacity}"/>`;
}
/** Small stars scattered over the sky. */
function stars(rng: Rng, count: number, fill: string, toY: number): string {
  let out = '';
  for (let i = 0; i < count; i++) {
    const x = 34 + rng.next() * 232, y = 30 + rng.next() * toY, r = 0.8 + rng.next() * 1.9;
    out += r > 2 ? `<path d="${star(x, y, r * 2.4, r * 0.6, 4)}" fill="${fill}"/>` : `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}" opacity=".8"/>`;
  }
  return out;
}
function star(x: number, y: number, r: number, inner: number, points: number): string {
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const a = (i / points) * Math.PI - Math.PI / 2, q = i % 2 ? inner : r;
    d += `${i ? 'L' : 'M'}${n(x + Math.cos(a) * q)} ${n(y + Math.sin(a) * q)}`;
  }
  return `${d}Z`;
}
/** A wing of layered feathers, spreading to the right from (0, 0). */
function wing(fill: string, line: string): string {
  let out = '';
  for (const [count, len, width, from, step] of [[9, 82, 8, -58, 11.5], [8, 58, 7.5, -52, 12], [6, 35, 7, -44, 14]]) {
    for (let i = 0; i < count; i++) {
      const l = len * (1 - i * 0.065);
      out += `<path transform="rotate(${n(from + i * step)})" d="M0 0Q${n(l * 0.45)} ${-width} ${n(l)} 0Q${n(l * 0.5)} ${n(width * 0.7)} 0 0Z" fill="${fill}" stroke="${line}" stroke-width=".8"/>`;
    }
  }
  return out;
}

function holyScene(rng: Rng): string {
  let clouds = '';
  for (let i = 0; i < 26; i++) {
    const x = 14 + i * 11 + rng.next() * 6, side = Math.abs(x - 150) / 150, r = 11 + side * 12 + rng.next() * 6;
    clouds += `<circle cx="${n(x)}" cy="${n(236 - side * 26 + rng.next() * 8)}" r="${n(r)}" fill="${i % 3 ? '#fdf3d6' : '#f2dcae'}"/>`;
  }
  const spire = (x: number, w: number, top: number, roof: number) => `<path d="M${x - w} 340V${top}L${x} ${top - roof}L${x + w} ${top}V340Z"/><path d="M${x} ${top - roof - 13}V${top - roof + 2}M${x - 4} ${top - roof - 8}H${x + 4}" stroke="${PALE}" stroke-width="1.8" fill="none"/>`;
  const lancet = (x: number, y: number, h: number) => `<path d="M${x - 3} ${y + h}V${y}Q${x - 3} ${y - 5} ${x} ${y - 8}Q${x + 3} ${y - 5} ${x + 3} ${y}V${y + h}Z" fill="#ffd873"/>`;
  return `${stars(rng, 22, PALE, 90)}${rays(150, 122, 30, 210, 28, '#fff0b8', 0.42)}
    <circle cx="150" cy="122" r="66" fill="#fff3c4" opacity=".35"/><circle cx="150" cy="122" r="47" fill="#ffe9a4" opacity=".6"/>
    <circle cx="150" cy="122" r="56" fill="none" stroke="${GOLD}" stroke-width="2"/><circle cx="150" cy="122" r="61" fill="none" stroke="${GOLD}" stroke-width="1.2" stroke-dasharray="1 4.5" stroke-linecap="round"/>
    <g transform="translate(158 124)">${wing('#fffaf0', '#a98a52')}</g><g transform="translate(142 124) scale(-1 1)">${wing('#fffaf0', '#a98a52')}</g>
    <path d="M144 70H156L154 104H176V116H154L157 190H143L146 116H124V104H146Z" fill="url(#sb-gold)" stroke="${DARK_GOLD}" stroke-width="1.6"/><circle cx="150" cy="110" r="5" fill="#b3262c" stroke="${PALE}" stroke-width="1.2"/>
    ${clouds}
    <g fill="#33466f" stroke="#1c2946" stroke-width="1.2">${spire(74, 9, 268, 30)}${spire(226, 9, 268, 30)}${spire(108, 13, 250, 40)}${spire(192, 13, 250, 40)}<path d="M121 340V262L150 226L179 262V340Z"/></g>
    <circle cx="150" cy="264" r="12" fill="#ffd873" stroke="#1c2946" stroke-width="1.5"/><path d="M150 252V276M138 264H162M141.500 255.5L158.500 272.5M158.500 255.5L141.500 272.5" stroke="#33466f" stroke-width="1.5"/>
    ${lancet(108, 274, 14)}${lancet(192, 274, 14)}${lancet(74, 288, 11)}${lancet(226, 288, 11)}${lancet(134, 294, 14)}${lancet(166, 294, 14)}
    <path d="M141 340V304Q141 294 150 288Q159 294 159 304V340Z" fill="#ffe9a4" stroke="#1c2946" stroke-width="1.5"/>
    <path d="M10 340V318Q60 304 118 326H182Q240 304 290 318V340Z" fill="#2c3a5c"/>`;
}

function deathScene(rng: Rng): string {
  // bare branches reaching in from both sides
  const branch = (x: number, y: number, a: number, len: number, w: number): string => {
    if (w < 0.7) return '';
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    const own = `<path d="M${n(x)} ${n(y)}Q${n((x + x2) / 2 + (rng.next() - 0.5) * 10)} ${n((y + y2) / 2 + (rng.next() - 0.5) * 10)} ${n(x2)} ${n(y2)}" stroke-width="${n(w)}"/>`;
    return own + branch(x2, y2, a - 0.25 - rng.next() * 0.4, len * 0.76, w * 0.64) + branch(x2, y2, a + 0.2 + rng.next() * 0.5, len * 0.7, w * 0.6);
  };
  const bat = (x: number, y: number, s: number) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 -2L2 -5L3 -1Q9 -9 20 -6Q15 -2 15 3Q10 0 7 4Q3 2 0 7Q-3 2 -7 4Q-10 0 -15 3Q-15 -2 -20 -6Q-9 -9 -3 -1L-2 -5Z" fill="${INK}"/>`;
  const stone = (x: number, y: number, h: number, tilt: number) => `<g transform="translate(${x} ${y}) rotate(${tilt})"><path d="M-10 0V${-h}Q-10 ${-h - 11} 0 ${-h - 11}Q10 ${-h - 11} 10 ${-h}V0Z" fill="#5f5374" stroke="${INK}" stroke-width="1.4"/><path d="M0 ${-h - 5}V${-h + 8}M-4 ${-h - 1}H4" stroke="${INK}" stroke-width="1.6"/></g>`;
  const cross = (x: number, y: number, tilt: number) => `<path transform="translate(${x} ${y}) rotate(${tilt})" d="M-3 0V-22H-11V-28H-3V-38H3V-28H11V-22H3V0Z" fill="#4d4163" stroke="${INK}" stroke-width="1.4"/>`;
  const bone = (turn: number) => `<g transform="translate(150 146) rotate(${turn})"><path d="M-78 -6A8 8 0 1 0 -84 4A8 8 0 1 0 -74 8L74 6A8 8 0 1 0 84 4A8 8 0 1 0 78 -6Z" fill="#e9dcc0" stroke="${INK}" stroke-width="1.8"/></g>`;
  return `${stars(rng, 30, '#e9dcf4', 150)}<circle cx="150" cy="128" r="94" fill="#cdb7d6" opacity=".16"/><circle cx="150" cy="128" r="80" fill="#f3e6d2"/><circle cx="150" cy="128" r="80" fill="url(#sb-moon)"/>
    <g fill="#bda6b4" opacity=".45"><circle cx="104" cy="96" r="9"/><circle cx="196" cy="86" r="7"/><circle cx="208" cy="142" r="10"/><circle cx="96" cy="152" r="6"/></g>
    ${bone(24)}${bone(-24)}
    <path d="M150 74C114 74 100 98 102 124C103 137 110 143 115 149C118 153 118 160 120 166Q121 171 128 171V181Q150 191 172 181V171Q179 171 180 166C182 160 182 153 185 149C190 143 197 137 198 124C200 98 186 74 150 74Z" fill="#fbf3df" stroke="${INK}" stroke-width="2.4"/>
    <path d="M112 100Q122 82 142 80M190 128Q188 140 180 147" fill="none" stroke="#b9a27c" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M114 128Q118 115 132 118Q143 122 141 135Q137 147 125 146Q113 142 114 128ZM186 128Q182 115 168 118Q157 122 159 135Q163 147 175 146Q187 142 186 128Z" fill="${INK}"/><circle cx="129" cy="132" r="3.6" fill="#b98cf0"/><circle cx="171" cy="132" r="3.6" fill="#b98cf0"/>
    <path d="M150 143L142 159Q146 162 150 157Q154 162 158 159Z" fill="${INK}"/><path d="M128 171Q150 178 172 171M135 173V184M142.500 175V186M150 175V187M157.500 175V186M165 173V184" fill="none" stroke="${INK}" stroke-width="1.8"/>
    ${bat(66, 74, 0.8)}${bat(238, 62, 0.65)}${bat(222, 194, 0.55)}
    <g stroke="${INK}" fill="none" stroke-linecap="round">${branch(12, 300, -1.25, 48, 9)}${branch(288, 300, -1.9, 48, 9)}</g>
    <path d="M10 340V276Q70 250 150 268Q230 250 290 276V340Z" fill="#33274a"/>${cross(112, 270, -6)}${stone(196, 272, 16, 5)}
    <path d="M10 340V300Q80 278 160 300Q230 282 290 304V340Z" fill="#17101f"/>${stone(76, 304, 20, -7)}${cross(232, 304, 8)}${stone(150, 312, 22, 2)}
    <path d="M10 306Q80 292 150 306T290 304" fill="none" stroke="#c9b4d8" stroke-width="7" opacity=".22" stroke-linecap="round"/><path d="M10 324Q90 312 170 324T290 322" fill="none" stroke="#c9b4d8" stroke-width="9" opacity=".18"/>`;
}

function natureScene(rng: Rng): string {
  let limbs = '', leaves = '';
  const GREENS = ['#2f7a3a', '#4c9a45', '#76b84f', '#a9d160', '#1f5f33'];
  const grow = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    limbs += `<path d="M${n(x)} ${n(y)}Q${n((x + x2) / 2 + (rng.next() - 0.5) * 9)} ${n((y + y2) / 2)} ${n(x2)} ${n(y2)}" stroke-width="${n(w)}"/>`;
    if (depth <= 3) for (let i = 0; i < 5; i++) {
      const lx = x2 + (rng.next() - 0.5) * 34, ly = y2 + (rng.next() - 0.5) * 28;
      leaves += `<path transform="translate(${n(lx)} ${n(ly)}) rotate(${Math.floor(rng.next() * 360)}) scale(${n(0.8 + rng.next() * 0.6)})" d="M-7 0Q0 -6 7 0Q0 6 -7 0Z" fill="${GREENS[Math.floor(rng.next() * GREENS.length)]}"/>`;
    }
    if (!depth) return;
    grow(x2, y2, a - 0.32 - rng.next() * 0.25, len * 0.8, w * 0.66, depth - 1);
    grow(x2, y2, a + 0.32 + rng.next() * 0.25, len * 0.8, w * 0.66, depth - 1);
  };
  grow(150, 212, -Math.PI / 2 - 0.45, 36, 14, 5); grow(150, 212, -Math.PI / 2 + 0.45, 36, 14, 5); grow(150, 208, -Math.PI / 2, 40, 12, 4);
  const shroom = (x: number, y: number, s: number) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-4 0Q-2 -9 -4 -16H4Q2 -9 4 0Z" fill="#fbf0d4" stroke="#17261a" stroke-width="1.2"/><path d="M-15 -14Q-13 -31 0 -31Q13 -31 15 -14Q0 -9 -15 -14Z" fill="#c23a2c" stroke="#17261a" stroke-width="1.4"/><g fill="#fdf3dc"><circle cx="-6" cy="-20" r="2.5"/><circle cx="3" cy="-25" r="2.2"/><circle cx="8" cy="-18" r="1.9"/></g></g>`;
  const fern = (x: number, y: number, a: number) => {
    let out = `<path d="M0 0Q4 -22 0 -44" fill="none" stroke="#5fa04a" stroke-width="2"/>`;
    for (let i = 1; i < 9; i++) out += `<path d="M${n(i * 0.4)} ${-i * 5}q${14 - i} -8 ${n(18 - i * 1.8)} -2M${n(i * 0.4)} ${-i * 5}q${-14 + i} -8 ${n(-18 + i * 1.8)} -2" fill="none" stroke="#6fb352" stroke-width="2.2" stroke-linecap="round"/>`;
    return `<g transform="translate(${x} ${y}) rotate(${a})">${out}</g>`;
  };
  let flies = '';
  for (let i = 0; i < 16; i++) { const x = n(30 + rng.next() * 240), y = n(190 + rng.next() * 110); flies += `<circle cx="${x}" cy="${y}" r="5" fill="#fff3a0" opacity=".25"/><circle cx="${x}" cy="${y}" r="1.7" fill="#fffbd0"/>`; }
  return `${rays(150, 140, 60, 240, 32, '#fdf6c4', 0.3)}<circle cx="150" cy="140" r="92" fill="#fbf0b0" opacity=".5"/><circle cx="150" cy="140" r="76" fill="#fdf6cf" opacity=".75"/>
    <path d="M10 340V232Q46 206 84 230Q120 204 160 230Q206 200 238 228Q270 212 290 226V340Z" fill="#4d8a58" opacity=".75"/><path d="M10 340V262Q80 238 150 258Q230 236 290 260V340Z" fill="#2f6a3e"/>
    <path d="M137 203Q142 250 130 272Q116 290 88 298Q116 298 134 288Q132 300 124 312Q142 304 149 290Q156 304 176 312Q168 300 166 288Q184 298 212 298Q184 290 170 272Q158 250 163 203Z" fill="#4a2f1b" stroke="#24150c" stroke-width="1.6"/>
    <path d="M146 216Q149 250 142 280M155 214Q153 250 160 282" fill="none" stroke="#24150c" stroke-width="1.5"/><ellipse cx="150.5" cy="244" rx="5" ry="8" fill="#24150c"/>
    <g stroke="#4a2f1b" fill="none" stroke-linecap="round">${limbs}</g>${leaves}
    <path d="M10 340V310Q80 292 150 312Q220 292 290 310V340Z" fill="#17351f"/>${fern(42, 318, -14)}${fern(66, 324, 12)}${fern(256, 318, 14)}${fern(234, 326, -10)}${shroom(94, 322, 0.9)}${shroom(112, 328, 0.6)}${shroom(204, 324, 0.8)}${flies}`;
}

function arcaneScene(rng: Rng): string {
  let ticks = '';
  for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, r = i % 4 ? 100 : 94; ticks += `M${n(150 + Math.cos(a) * r)} ${n(160 + Math.sin(a) * r)}L${n(150 + Math.cos(a) * 106)} ${n(160 + Math.sin(a) * 106)}`; }
  return `${stars(rng, 60, PALE, 280)}<g fill="none" stroke="${GOLD}"><circle cx="150" cy="160" r="110" stroke-width="2.5"/><circle cx="150" cy="160" r="90" stroke-width="1.5"/><path d="${ticks}" stroke-width="1.3"/><ellipse cx="150" cy="160" rx="90" ry="34" transform="rotate(30 150 160)" stroke-width="1.5"/><ellipse cx="150" cy="160" rx="90" ry="34" transform="rotate(-30 150 160)" stroke-width="1.5"/><ellipse cx="150" cy="160" rx="90" ry="34" transform="rotate(90 150 160)" stroke-width="1.5"/></g>
    ${rays(150, 160, 14, 84, 16, '#fff0b8', 0.35)}<path d="${star(150, 160, 58, 13, 8)}" fill="url(#sb-gold)" stroke="${DARK_GOLD}" stroke-width="1.5"/><circle cx="150" cy="160" r="11" fill="#fff8dc" stroke="${DARK_GOLD}" stroke-width="1.5"/>
    <path d="M10 340V306Q60 270 96 300Q140 262 184 302Q230 270 290 308V340Z" fill="#101a34"/>`;
}

/** The gilded frame around a plate: a panel with scrolls in its corners, an arched window and a row of beads. */
function frame(p: Palette): string {
  const scroll = (turn: string) => `<g transform="${turn}" fill="none" stroke="url(#sb-gold)" stroke-linecap="round"><path d="M12 74Q12 14 80 13" stroke-width="2"/><path d="M13 58Q30 54 29 41Q27 32 20 36Q17 41 23 43M62 14Q58 31 45 29Q36 27 40 20Q45 17 47 23" stroke-width="2"/><path d="M17 17Q31 18 36 36Q18 31 17 17Z" fill="${GOLD}" stroke="${DARK_GOLD}" stroke-width="1"/></g>`;
  let beads = '';
  for (let i = 0; i <= 25; i++) beads += `<circle cx="${n(4.5 + i * 11.64)}" cy="4.5" r="1.7"/><circle cx="${n(4.5 + i * 11.64)}" cy="335.5" r="1.7"/>`;
  for (let i = 1; i < 28; i++) beads += `<circle cx="4.5" cy="${n(4.5 + i * 11.82)}" r="1.7"/><circle cx="295.5" cy="${n(4.5 + i * 11.82)}" r="1.7"/>`;
  return `<path fill-rule="evenodd" d="M0 0H300V340H0ZM20 322V130Q20 20 150 20Q280 20 280 130V322Z" fill="${p.panel}"/>
    ${scroll('')}${scroll('translate(300 0) scale(-1 1)')}
    <path d="M20 322V130Q20 20 150 20Q280 20 280 130V322Z" fill="none" stroke="url(#sb-gold)" stroke-width="4"/><path d="M24 318V130Q24 24 150 24Q276 24 276 130V318Z" fill="none" stroke="${INK}" stroke-width="1" opacity=".6"/>
    <rect x="1" y="1" width="298" height="338" fill="none" stroke="url(#sb-gold)" stroke-width="2"/><rect x="9" y="9" width="282" height="322" fill="none" stroke="url(#sb-gold)" stroke-width="1.3"/><g fill="${PALE}">${beads}</g>`;
}
const plates = new Map<string, string>();
/** The painted plate of a school (any other spellbook gets the stars). */
export function spellPlate(school: string): string {
  const id = PALETTES[school] ? school : 'arcane';
  let svg = plates.get(id);
  if (!svg) {
    const p = PALETTES[id], rng = new Rng(77), scene = { holy: holyScene, death: deathScene, nature: natureScene }[id] ?? arcaneScene;
    svg = `<svg class="sb-plate" viewBox="0 0 300 340" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><defs>
      <linearGradient id="sb-sky" x1="0" y1="0" x2="0" y2="1">${p.sky.map((c, i) => `<stop offset="${i * 0.42}" stop-color="${c}"/>`).join('')}</linearGradient>
      <linearGradient id="sb-gold" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="300" y2="340"><stop offset="0" stop-color="${PALE}"/><stop offset=".3" stop-color="${GOLD}"/><stop offset=".5" stop-color="#fff0bd"/><stop offset=".7" stop-color="${GOLD}"/><stop offset="1" stop-color="#b07f28"/></linearGradient>
      <radialGradient id="sb-moon"><stop offset=".6" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#a98cae" stop-opacity=".5"/></radialGradient>
      <clipPath id="sb-arch"><path d="M20 322V130Q20 20 150 20Q280 20 280 130V322Z"/></clipPath></defs>
      <g clip-path="url(#sb-arch)"><rect width="300" height="340" fill="url(#sb-sky)"/>${scene(rng)}</g>${frame(p)}</svg>`;
    plates.set(id, svg);
  }
  return svg;
}

const FISH = 'M0 0Q8 -7 18 0L24 -5V5L18 0Q8 7 0 0Z';
/** What is drawn in a spell's emblem, on a 64 by 64 field: cream shapes, with the accent of its school. */
const EMBLEMS: Record<string, string> = {
  hdnFishesBreads: `<g fill="#cfe3ee" stroke="${INK}" stroke-width="1.2"><path transform="translate(20 21)" d="${FISH}"/><path transform="translate(44 29) scale(-1 1)" d="${FISH}"/><path transform="translate(20 37)" d="${FISH}"/></g><g fill="#e2a24a" stroke="${INK}" stroke-width="1.2"><ellipse cx="22" cy="46" rx="7" ry="4.5"/><ellipse cx="42" cy="46" rx="7" ry="4.5"/><ellipse cx="32" cy="50" rx="8" ry="5"/></g><path d="M28 48l3 4M32 47l3 4" stroke="${INK}" stroke-width="1.2"/>`,
  hdnHolyCrusade: `<path d="M32 9L35.500 15V38H28.500V15Z" fill="#f4f1e6" stroke="${INK}" stroke-width="1.3"/><path d="M32 13V36" stroke="#9aa3ad" stroke-width="1.2"/><path d="M20 37H44V41.500H20Z" fill="${GOLD}" stroke="${INK}" stroke-width="1.3"/><path d="M30 41.5H34V50H30Z" fill="#7a1f22" stroke="${INK}" stroke-width="1.2"/><circle cx="32" cy="52.5" r="3.2" fill="${GOLD}" stroke="${INK}" stroke-width="1.2"/><path d="M14 20h8M18 16v8M42 20h8M46 16v8" stroke="${PALE}" stroke-width="2"/>`,
  hdnAngelBlessing: `<g transform="translate(34 32) scale(.27)">${wing('#fffaf0', '#6b4a2b')}</g><g transform="translate(30 32) scale(-.27 .27)">${wing('#fffaf0', '#6b4a2b')}</g><path d="M32 25Q38 34 38 48Q32 51 26 48Q26 34 32 25Z" fill="#fffaf0" stroke="${INK}" stroke-width="1.2"/><circle cx="32" cy="23" r="4.5" fill="#f3d3a8" stroke="${INK}" stroke-width="1.2"/><ellipse cx="32" cy="14.5" rx="7.5" ry="2.6" fill="none" stroke="${PALE}" stroke-width="2"/>`,
  hdnPlagueSpell: `<path d="M31 54Q28 36 36 22" fill="none" stroke="#c9b06a" stroke-width="2.2"/><g fill="#d8c077" stroke="${INK}" stroke-width="1">${[0, 1, 2, 3].map(i => `<ellipse cx="${26.5 + i * 1.8}" cy="${38 - i * 5.5}" rx="2.8" ry="5" transform="rotate(-28 ${26.5 + i * 1.8} ${38 - i * 5.5})"/><ellipse cx="${36 + i * 1.8}" cy="${39 - i * 5.5}" rx="2.8" ry="5" transform="rotate(38 ${36 + i * 1.8} ${39 - i * 5.5})"/>`).join('')}</g><g fill="${INK}" stroke="#cbe08a" stroke-width="1"><ellipse cx="18" cy="24" rx="3" ry="2"/><ellipse cx="48" cy="36" rx="3" ry="2"/><ellipse cx="20" cy="45" rx="3" ry="2"/><ellipse cx="47" cy="19" rx="2.6" ry="1.8"/></g><path d="M16 21l-3-3M20 21l2-4M46 33l-3-3M50 33l2-4M18 42l-3-3M22 42l1-4" stroke="#cbe08a" stroke-width="1.2"/>`,
  hdnHellOnEarth: `<path d="M32 9Q35 20 43 26Q51 34 47 44Q43 54 32 54Q21 54 17 44Q14 35 21 28Q22 34 26 35Q24 22 32 9Z" fill="#e2582a" stroke="${INK}" stroke-width="1.3"/><path d="M33 24Q35 32 40 37Q43 44 39 49Q32 55 26 49Q22 43 27 38Q29 41 31 41Q30 32 33 24Z" fill="#f7b23c"/><path d="M32 38Q36 43 35 48Q32 52 29 48Q28 44 32 38Z" fill="#fff0b8"/>`,
  hdnDeath: `<path d="M44 12L26 54" stroke="#a9794a" stroke-width="3.4" stroke-linecap="round"/><path d="M44 12L26 54" stroke="${INK}" stroke-width=".8" opacity=".5"/><path d="M45 13Q26 6 13 25Q27 17 42 21Z" fill="#eef0f2" stroke="${INK}" stroke-width="1.3"/><path d="M41 18Q28 13 18 21" fill="none" stroke="#8f98a3" stroke-width="1.2"/><path d="M31 38L41 33" stroke="#a9794a" stroke-width="3" stroke-linecap="round"/><path d="${star(48, 40, 5, 1.4, 4)}${star(16, 42, 4, 1.1, 4)}" fill="#d9c2f2"/>`,
  hdnLifeFromNothing: `<path d="M17 24L15 11L26 18Q32 15 38 18L49 11L47 24Q51 34 45 43Q40 52 32 52Q24 52 19 43Q13 34 17 24Z" fill="#8a5a36" stroke="${INK}" stroke-width="1.4"/><path d="M27 17L29 10L32 15L35 10L37 17Z" fill="#4a2c18"/><path d="M20 28L28 31M44 28L36 31" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/><circle cx="25" cy="32" r="2" fill="#ffd873"/><circle cx="39" cy="32" r="2" fill="#ffd873"/><ellipse cx="32" cy="43" rx="8.5" ry="6" fill="#d29a78" stroke="${INK}" stroke-width="1.3"/><circle cx="29" cy="43" r="1.7" fill="${INK}"/><circle cx="35" cy="43" r="1.7" fill="${INK}"/><path d="M23 47Q18 46 18 37Q22 41 25 42ZM41 47Q46 46 46 37Q42 41 39 42Z" fill="#fffaf0" stroke="${INK}" stroke-width="1.1"/>`,
  hdnWallOfThorns: `<path d="M19 52V20H24V24H29.500V20H34.500V24H40V20H45V52Z" fill="#cfc7b4" stroke="${INK}" stroke-width="1.4"/><path d="M19 31H45M19 39H45M19 46H45M28 24V31M37 24V31M24 31V39M40 31V39" stroke="#8a806c" stroke-width="1"/><path d="M28 52V44Q28 39 32 39Q36 39 36 44V52Z" fill="${INK}"/><path d="M12 48Q24 26 32 34Q42 42 52 18M12 26Q22 44 34 46Q46 48 52 38" fill="none" stroke="#1f5f33" stroke-width="3.2" stroke-linecap="round"/><path d="M18 38l-5-2M22 32l-1-6M37 37l1 6M44 33l5 3M48 27l-5-3M17 34l4-3M26 43l-1 6M41 46l1-5M48 43l3 4" stroke="#8fd070" stroke-width="1.8" stroke-linecap="round"/>`,
  hdnNatureMilitant: `<path d="M25 54Q28 44 24 36Q17 34 12 26L16 25Q20 30 25 31V22H39V31Q44 30 48 25L52 26Q47 34 40 36Q36 44 39 54Z" fill="#7d5432" stroke="${INK}" stroke-width="1.4"/><g fill="#7cc255" stroke="#174a24" stroke-width="1.1"><circle cx="22" cy="19" r="6.5"/><circle cx="42" cy="19" r="6.5"/><circle cx="32" cy="14.5" r="7.5"/><circle cx="12" cy="24" r="4"/><circle cx="52" cy="24" r="4"/></g><circle cx="28.5" cy="29" r="1.9" fill="#ffe88a"/><circle cx="35.5" cy="29" r="1.9" fill="#ffe88a"/><path d="M28 36Q32 33.5 36 36" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>`,
};
/** A spell's round emblem in its school's colour; a spell without one of its own shows a star. */
export function spellEmblem(id: string): string {
  let beads = '';
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; beads += `<circle cx="${n(32 + Math.cos(a) * 28.8)}" cy="${n(32 + Math.sin(a) * 28.8)}" r="1"/>`; }
  return `<svg class="sb-spell-mark" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="31.2" fill="${GOLD}" stroke="${DARK_GOLD}"/><g fill="#fff3c4">${beads}</g><circle cx="32" cy="32" r="26" fill="var(--school)" stroke="${DARK_GOLD}" stroke-width="1.2"/><circle cx="32" cy="26" r="20" fill="#fff" opacity=".13"/>${EMBLEMS[id] ?? `<path d="${star(32, 32, 20, 5, 8)}" fill="#fff0bd" stroke="${INK}"/><circle cx="32" cy="32" r="4" fill="#fffaf0" stroke="${INK}"/>`}</svg>`;
}
