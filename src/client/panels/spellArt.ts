// The client: the painted parts of the spellbook, a picture for each school (a classic painting, or a plate of stars drawn as SVG) and a painting or a star for each spell.
import { PICTURES } from '../pictures';
import { SPELL_SIGNS } from '../spellSigns';
import { Rng } from '../../core/rng';
import { esc } from '../cards';
import { fetchPicture } from './spellReady';

const GOLD = '#d9ab45', PALE = '#f8e3a0', DARK_GOLD = '#8a6418', INK = '#1c1210';
const n = (x: number) => Math.round(x * 10) / 10;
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
function arcaneScene(rng: Rng): string {
  let ticks = '';
  for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, r = i % 4 ? 100 : 94; ticks += `M${n(150 + Math.cos(a) * r)} ${n(160 + Math.sin(a) * r)}L${n(150 + Math.cos(a) * 106)} ${n(160 + Math.sin(a) * 106)}`; }
  return `${stars(rng, 60, PALE, 280)}<g fill="none" stroke="${GOLD}"><circle cx="150" cy="160" r="110" stroke-width="2.5"/><circle cx="150" cy="160" r="90" stroke-width="1.5"/><path d="${ticks}" stroke-width="1.3"/><ellipse cx="150" cy="160" rx="90" ry="34" transform="rotate(30 150 160)" stroke-width="1.5"/><ellipse cx="150" cy="160" rx="90" ry="34" transform="rotate(-30 150 160)" stroke-width="1.5"/><ellipse cx="150" cy="160" rx="90" ry="34" transform="rotate(90 150 160)" stroke-width="1.5"/></g>
    ${rays(150, 160, 14, 84, 16, '#fff0b8', 0.35)}<path d="${star(150, 160, 58, 13, 8)}" fill="url(#sb-gold)" stroke="${DARK_GOLD}" stroke-width="1.5"/><circle cx="150" cy="160" r="11" fill="#fff8dc" stroke="${DARK_GOLD}" stroke-width="1.5"/>
    <path d="M10 340V306Q60 270 96 300Q140 262 184 302Q230 270 290 308V340Z" fill="#101a34"/>`;
}

/** The gilded frame around a plate: a panel with scrolls in its corners, an arched window and a row of beads. */
function frame(panel: string): string {
  const scroll = (turn: string) => `<g transform="${turn}" fill="none" stroke="url(#sb-gold)" stroke-linecap="round"><path d="M12 74Q12 14 80 13" stroke-width="2"/><path d="M13 58Q30 54 29 41Q27 32 20 36Q17 41 23 43M62 14Q58 31 45 29Q36 27 40 20Q45 17 47 23" stroke-width="2"/><path d="M17 17Q31 18 36 36Q18 31 17 17Z" fill="${GOLD}" stroke="${DARK_GOLD}" stroke-width="1"/></g>`;
  let beads = '';
  for (let i = 0; i <= 25; i++) beads += `<circle cx="${n(4.5 + i * 11.64)}" cy="4.5" r="1.7"/><circle cx="${n(4.5 + i * 11.64)}" cy="335.5" r="1.7"/>`;
  for (let i = 1; i < 28; i++) beads += `<circle cx="4.5" cy="${n(4.5 + i * 11.82)}" r="1.7"/><circle cx="295.5" cy="${n(4.5 + i * 11.82)}" r="1.7"/>`;
  return `<path fill-rule="evenodd" d="M0 0H300V340H0ZM20 322V130Q20 20 150 20Q280 20 280 130V322Z" fill="${panel}"/>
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
  nature: { credit: 'Ivan Shishkin, Morning in a Pine Forest, 1889', pictures: [
    { src: '/art/pine-forest.jpg', alt: 'Morning in a Pine Forest: a bear and her three cubs climb on fallen pines in the morning mist', w: 1000, h: 678 }] },
};
/** The look of a school's page when it follows a painting. */
export const pageLook = (school: string) => (PAINTINGS[school] ? ` sb-look-${school}` : '');
let fetched = false;
/** Fetch and decode every picture of the book as the match is shown, so that none is still missing (and blinks) when the book opens or its page is turned to. */
export function loadFrames() {
  if (fetched) return;
  fetched = true;
  const tall = matchMedia('(max-width: 760px)').matches ? '-tall' : '', ids = Object.keys(PAINTINGS);
  const files = [`/art/frames/book${tall}.webp`, ...ids.flatMap(id => ['-small', '-face', '-gem', '-fold'].map(kind => `/art/frames/${id}${kind}.webp`)), ...ids.flatMap(id => PAINTINGS[id].pictures.map(p => p.src)), ...Object.values(SPELL_ART).flatMap(a => [`/art/spells/${a.file}.jpg`, ...(a.whole ? [`/art/spells/${a.file}-whole.jpg`] : [])])];
  for (const src of files) void fetchPicture(src);
}
const figure = (pictures: { src: string; alt: string; w: number; h: number }[], credit: string) => `<figure class="sb-painting"><div class="sb-frame" style="--ratio:${(pictures[0].w / pictures[0].h).toFixed(3)}">${pictures.map(p => `<img decoding="sync" src="${p.src}" alt="${esc(p.alt)}" width="${p.w}" height="${p.h}">`).join('')}</div><figcaption>${esc(credit)}</figcaption></figure>`;
/** The painting that a spell's picture is a detail of, hung on a page of its own. */
export function spellPainting(id: string): string {
  const art = SPELL_ART[id];
  if (!art) return '';
  return figure([{ src: `/art/spells/${art.file}${art.whole ? '-whole' : ''}.jpg`, alt: art.credit, w: art.whole?.w ?? 1000, h: art.whole?.h ?? art.h }], art.credit);
}
let starPlate = '';
/** The picture of a school: its painting in a gilt frame; any other spellbook gets a drawn plate of stars. */
export function spellPlate(school: string): string {
  const hung = PAINTINGS[school];
  if (hung) return figure(hung.pictures, hung.credit);
  return starPlate ||= `<svg class="sb-plate" viewBox="0 0 300 340" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><defs>
      <linearGradient id="sb-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0e1a3a"/><stop offset=".42" stop-color="#2c4478"/><stop offset=".84" stop-color="#7a86b8"/></linearGradient>
      <linearGradient id="sb-gold" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="300" y2="340"><stop offset="0" stop-color="${PALE}"/><stop offset=".3" stop-color="${GOLD}"/><stop offset=".5" stop-color="#fff0bd"/><stop offset=".7" stop-color="${GOLD}"/><stop offset="1" stop-color="#b07f28"/></linearGradient>
      <clipPath id="sb-arch"><path d="M20 322V130Q20 20 150 20Q280 20 280 130V322Z"/></clipPath></defs>
      <g clip-path="url(#sb-arch)"><rect width="300" height="340" fill="url(#sb-sky)"/>${arcaneScene(new Rng(77))}</g>${frame('#5a2a16')}</svg>`;
}

/** The spells that show a detail of a classic work (public domain, from The Met's open access collection; bundled in public/art/spells). */
/** (`at` is the part, across and down, that stays in sight where the page shows less than the whole detail; `h` the height of the detail, which is 1000 wide; `whole` the size of the picture it is taken from, for a spell that can have two pages to itself.) */
const SPELL_ART: Record<string, { file: string; at: string; h: number; credit: string; whole?: { w: number; h: number } }> = {
  hdnFishesBreads: { file: 'fishes-breads', at: '46% 3%', h: 641, credit: 'Jacopo Tintoretto, The Miracle of the Loaves and Fishes' },
  hdnHolyCrusade: { file: 'holy-crusade', at: '46% 16%', h: 803, credit: 'Carlo Crivelli, Saint George' },
  hdnAngelBlessing: { file: 'angels', at: '50% 4%', h: 960, whole: { w: 760, h: 1094 }, credit: 'Guido Reni, The Immaculate Conception' },
  hdnPlagueSpell: { file: 'plague', at: '42% 20%', h: 769, credit: 'Albrecht Dürer, The Four Horsemen of the Apocalypse' },
  hdnHellOnEarth: { file: 'hell', at: '78% 43%', h: 671, credit: "Follower of Hieronymus Bosch, Christ's Descent into Hell" },
  hdnDeath: { file: 'death', at: '50% 0', h: 947, whole: { w: 760, h: 1549 }, credit: 'Jan van Eyck, The Last Judgment' },
  hdnLifeFromNothing: { file: 'boar', at: '55% 60%', h: 449, credit: 'Peter Paul Rubens, Atalanta and Meleager' },
  hdnWallOfThorns: { file: 'thorns', at: '78% 88%', h: 619, credit: 'El Greco, View of Toledo' },
  hdnNatureMilitant: { file: 'ent', at: '55% 2%', h: 848, whole: { w: 1000, h: 644 }, credit: 'Théodore Rousseau, The Edge of the Woods at Monts-Girard' },
};
/** A sign from the version editor, on the emblem's face. */
function signOn(sign: string): string | undefined {
  const has = (o: object) => Object.prototype.hasOwnProperty.call(o, sign);
  const ls = has(SPELL_SIGNS) ? SPELL_SIGNS[sign].layers : has(PICTURES) ? PICTURES[sign] : undefined;
  if (!ls) return undefined;
  const rule = (l: { evenodd?: boolean }) => l.evenodd ? ' fill-rule="evenodd"' : '';
  // the outline lies under every part, so that parts that meet read as one shape
  return `<g transform="translate(15.2 15.2) scale(1.4)"><g fill="${INK}" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round">${ls.filter(l => !l.paper).map(l => `<path d="${l.d}"${rule(l)}/>`).join('')}</g>${ls.map(l => `<path d="${l.d}" fill="${l.paper ? 'var(--school)' : '#fff0bd'}"${rule(l)}/>`).join('')}</g>`;
}
/** Has this spell a painting of its own? */
export const hasPainting = (id: string) => id in SPELL_ART;
/** A spell's picture: the sign picked for it in the version editor, else its painting in a small gilt frame; any other spell shows a star in a round emblem. */
export function spellEmblem(id: string, sign?: string): string {
  const mark = sign ? signOn(sign) : undefined, art = mark ? undefined : SPELL_ART[id];
  if (art) return `<span class="sb-spell-art"><img decoding="sync" src="/art/spells/${art.file}.jpg" alt="Detail of ${esc(art.credit)}" title="${esc(art.credit)}" width="1000" height="${art.h}" style="object-position:${art.at}"></span>`;
  let beads = '';
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; beads += `<circle cx="${n(32 + Math.cos(a) * 28.8)}" cy="${n(32 + Math.sin(a) * 28.8)}" r="1"/>`; }
  return `<svg class="sb-spell-mark" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="31.2" fill="${GOLD}" stroke="${DARK_GOLD}"/><g fill="#fff3c4">${beads}</g><circle cx="32" cy="32" r="26" fill="var(--school)" stroke="${DARK_GOLD}" stroke-width="1.2"/><circle cx="32" cy="26" r="20" fill="#fff" opacity=".13"/>${mark ?? `<path d="${star(32, 32, 20, 5, 8)}" fill="#fff0bd" stroke="${INK}"/><circle cx="32" cy="32" r="4" fill="#fffaf0" stroke="${INK}"/>`}</svg>`;
}
