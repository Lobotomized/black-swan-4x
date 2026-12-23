// The client: the painted parts of the spellbook, a picture for each school (a classic painting, or a plate drawn as SVG) and a painting or a star for each spell.
import { Rng } from '../../core/rng';
import { esc } from '../cards';

const GOLD = '#d9ab45', PALE = '#f8e3a0', DARK_GOLD = '#8a6418', INK = '#1c1210';
const n = (x: number) => Math.round(x * 10) / 10;
/** The colours of a plate: its sky from top to horizon, the ground, and the panel around the arch. */
interface Palette { sky: [string, string, string]; ground: string; panel: string }
const PALETTES: Record<string, Palette> = {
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
/** The schools whose page hangs a classic painting (public domain, bundled in public/art) and takes its colours from it. */
const PAINTINGS: Record<string, { credit: string; pictures: { src: string; alt: string; w: number; h: number }[] }> = {
  holy: { credit: 'Michelangelo, The Creation of Adam, about 1511', pictures: [
    { src: '/art/adam.jpg', alt: 'The Creation of Adam: God, borne by angels, reaches out to Adam', w: 1000, h: 454 },
    { src: '/art/adam-hands.jpg', alt: 'The two hands, almost touching', w: 760, h: 352 }] },
  death: { credit: 'Francisco Goya, Saturn Devouring His Son, about 1820', pictures: [
    { src: '/art/saturn.jpg', alt: 'Saturn Devouring His Son: a wild-eyed giant eats a body out of the dark', w: 620, h: 1139 }] },
};
/** The look of a school's page when it follows a painting. */
export const pageLook = (school: string) => (PAINTINGS[school] ? ` sb-look-${school}` : '');
const plates = new Map<string, string>();
/** The picture of a school: its painting in a gilt frame, or a drawn plate (any other spellbook gets the stars). */
export function spellPlate(school: string): string {
  const hung = PAINTINGS[school];
  if (hung) return `<figure class="sb-painting"><div class="sb-frame">${hung.pictures.map(p => `<img src="${p.src}" alt="${p.alt}" width="${p.w}" height="${p.h}">`).join('')}</div><figcaption>${hung.credit}</figcaption></figure>`;
  const id = PALETTES[school] ? school : 'arcane';
  let svg = plates.get(id);
  if (!svg) {
    const p = PALETTES[id], rng = new Rng(77), scene = id === 'nature' ? natureScene : arcaneScene;
    svg = `<svg class="sb-plate" viewBox="0 0 300 340" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><defs>
      <linearGradient id="sb-sky" x1="0" y1="0" x2="0" y2="1">${p.sky.map((c, i) => `<stop offset="${i * 0.42}" stop-color="${c}"/>`).join('')}</linearGradient>
      <linearGradient id="sb-gold" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="300" y2="340"><stop offset="0" stop-color="${PALE}"/><stop offset=".3" stop-color="${GOLD}"/><stop offset=".5" stop-color="#fff0bd"/><stop offset=".7" stop-color="${GOLD}"/><stop offset="1" stop-color="#b07f28"/></linearGradient>
      <clipPath id="sb-arch"><path d="M20 322V130Q20 20 150 20Q280 20 280 130V322Z"/></clipPath></defs>
      <g clip-path="url(#sb-arch)"><rect width="300" height="340" fill="url(#sb-sky)"/>${scene(rng)}</g>${frame(p)}</svg>`;
    plates.set(id, svg);
  }
  return svg;
}

/** The spells that show a detail of a classic work (public domain, from The Met's open access collection; bundled in public/art/spells). */
const SPELL_ART: Record<string, { file: string; credit: string }> = {
  hdnFishesBreads: { file: 'fishes-breads', credit: 'Jacopo Tintoretto, The Miracle of the Loaves and Fishes' },
  hdnHolyCrusade: { file: 'holy-crusade', credit: 'Carlo Crivelli, Saint George' },
  hdnAngelBlessing: { file: 'angels', credit: 'Guido Reni, The Immaculate Conception' },
  hdnPlagueSpell: { file: 'plague', credit: 'Albrecht Dürer, The Four Horsemen of the Apocalypse' },
  hdnHellOnEarth: { file: 'hell', credit: "Follower of Hieronymus Bosch, Christ's Descent into Hell" },
  hdnDeath: { file: 'death', credit: 'Jan van Eyck, The Last Judgment' },
  hdnLifeFromNothing: { file: 'boar', credit: 'Peter Paul Rubens, Atalanta and Meleager' },
  hdnWallOfThorns: { file: 'thorns', credit: 'El Greco, View of Toledo' },
  hdnNatureMilitant: { file: 'ent', credit: 'Théodore Rousseau, The Edge of the Woods at Monts-Girard' },
};
/** A spell's picture: its painting in a small gilt frame; any other spell shows a star in a round emblem. */
export function spellEmblem(id: string): string {
  const art = SPELL_ART[id];
  if (art) return `<span class="sb-spell-art"><img src="/art/spells/${art.file}.jpg" alt="Detail of ${esc(art.credit)}" title="${esc(art.credit)}" width="368" height="464"></span>`;
  let beads = '';
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; beads += `<circle cx="${n(32 + Math.cos(a) * 28.8)}" cy="${n(32 + Math.sin(a) * 28.8)}" r="1"/>`; }
  return `<svg class="sb-spell-mark" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="31.2" fill="${GOLD}" stroke="${DARK_GOLD}"/><g fill="#fff3c4">${beads}</g><circle cx="32" cy="32" r="26" fill="var(--school)" stroke="${DARK_GOLD}" stroke-width="1.2"/><circle cx="32" cy="26" r="20" fill="#fff" opacity=".13"/><path d="${star(32, 32, 20, 5, 8)}" fill="#fff0bd" stroke="${INK}"/><circle cx="32" cy="32" r="4" fill="#fffaf0" stroke="${INK}"/></svg>`;
}
