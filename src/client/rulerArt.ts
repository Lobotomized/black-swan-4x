// Ruler portraits (start menu look, with Characters on): an inked portrait for every member of your family and every
// rival ruler, in an oval medallion, in the Characters panel and its family tree. Made from the person, so each keeps
// the same face all their life: their name and house pick the face, hair and colours; their age makes them a child,
// grown or grey; their stats show (mail for great Valor, a book for Wisdom, a jewel for Charisma, a chain of office for
// Stewardship); a crown for whoever reigns or reigned, a circlet for the heir. The dead are drawn faded, with a black mourning
// band. A look only: nothing here changes play.

import { agePicture, royalPortrait } from './royalArt';
import { KINGS, QUEENS } from './royals';

/** What a portrait is made from: a family member (CharacterView) or a rival ruler. */
export interface Sitter {
  name: string; house: string; age: number;
  born?: number; died?: number | null;
  stats: number[];
  /** a man or a woman, when the match records it: drawn as one of the hundred of royals.ts */
  sex?: 'm' | 'f';
  /** reigns now ('ruler'), reigned once ('reigned'), the heir, or none */
  rank?: 'ruler' | 'reigned' | 'heir' | 'regent' | null;
}

function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h; }

const SKINS = ['#f1d6b6', '#e3bd94', '#c99a70', '#a87650', '#7e5638'];
const HAIRS = ['#1f150c', '#3e2814', '#6a4420', '#9a6a32', '#c9a15a', '#7a2e16'];
const GREY = '#b9b3a8', WHITE = '#e8e4dc';
/** A house's colours: its garment and its trim. */
const HOUSE_CLOTH = ['#7a2a24', '#2a4a6e', '#3c5e34', '#5e3a6e', '#8a6a24', '#2e5a5a', '#6e3a24', '#3a3a5e'];
const EYES = ['#3a2a1a', '#2e4a5e', '#3e5a34', '#5a4a2a'];

/** A sitter's portrait as SVG (40 × 48, an oval medallion). `color`: the garment's colour (a rival's realm colour);
 *  by default their house's. `cls`: extra classes on the svg. */
export function rulerPortrait(p: Sitter, color?: string, cls = ''): string {
  // Dynasties of Holy, Death and Nature: one of the fifty kings or fifty queens, by name, at this age
  if (p.sex) {
    const at = (p.sex === 'f' ? QUEENS : KINGS).findIndex(x => x.name === p.name);
    return royalPortrait(p.sex, at >= 0 ? at : hash(p.name), agePicture(p.age), { rank: p.rank === 'regent' ? 'ruler' : p.rank, color, dead: p.died !== null && p.died !== undefined, cls, small: cls.includes('rp-small') });
  }
  const h = hash(`${p.name}|${p.house}|${p.born ?? ''}`), hh = hash(p.house);
  const age = p.age, child = age < 14, young = age < 22, old = age >= 55, elder = age >= 70;
  const dead = p.died !== null && p.died !== undefined;
  const skin = SKINS[h % SKINS.length];
  const baseHair = HAIRS[(h >>> 3) % HAIRS.length];
  const hair = elder ? WHITE : old ? GREY : baseHair;
  const cloth = color ?? HOUSE_CLOTH[hh % HOUSE_CLOTH.length];
  const trim = (hh >>> 4) % 2 ? '#c9a43a' : '#d8d2c4';
  const eye = EYES[(h >>> 6) % EYES.length];
  const style = (h >>> 9) % 4; // 0 short, 1 long, 2 tied back, 3 curled
  const beard = !child && !young && ((h >>> 12) % 3 === 0);
  const face = (h >>> 14) % 3; // 0 oval, 1 round, 2 long
  const [wis, val, cha, ste] = [p.stats[0] ?? 0, p.stats[1] ?? 0, p.stats[2] ?? 0, p.stats[3] ?? 0];
  // the head: smaller and lower for a child
  const hx = 20, hy = child ? 23 : 20.5, rx = child ? 6.4 : face === 1 ? 7 : face === 2 ? 6 : 6.5, ry = child ? 6.8 : face === 2 ? 8.4 : 7.8;
  const o: string[] = [];
  const clip = `rp${h.toString(36)}`;
  o.push(`<defs><clipPath id="${clip}"><ellipse cx="20" cy="24" rx="18" ry="22"/></clipPath></defs>`);
  o.push(`<ellipse class="rp-ground" cx="20" cy="24" rx="18" ry="22"/>`);
  o.push(`<g clip-path="url(#${clip})">`);
  // a hatched background, darker to the right (the light falls from the left)
  o.push(`<path class="rp-hatch" d="${Array.from({ length: 9 }, (_, i) => `M${24 + i * 2.4} 2 L${14 + i * 2.4} 46`).join(' ')}"/>`);
  // long hair falls behind the shoulders
  if (style === 1 && !(old && (h >>> 16) % 2)) o.push(`<path class="rp-hair" style="fill:${hair}" d="M${hx - rx - 1.2} ${hy - 1} Q${hx - rx - 2.4} ${hy + 12} ${hx - rx + 0.6} ${hy + 15} L${hx + rx - 0.6} ${hy + 15} Q${hx + rx + 2.4} ${hy + 12} ${hx + rx + 1.2} ${hy - 1} Z"/>`);
  // shoulders and garment, or mail for great Valor
  const sy = child ? 36 : 33.5;
  o.push(`<path class="rp-cloth" style="fill:${cloth}" d="M3 48 C3 ${sy + 3} 9 ${sy} 20 ${sy} C31 ${sy} 37 ${sy + 3} 37 48 Z"/>`);
  if (val >= 7) {
    o.push(`<path class="rp-mail" d="M5 48 C5 ${sy + 4} 10 ${sy + 1.4} 20 ${sy + 1.4} C30 ${sy + 1.4} 35 ${sy + 4} 35 48 Z"/>`);
    o.push(`<path class="rp-line thin" d="${Array.from({ length: 5 }, (_, i) => `M${7 + i * 6.5} ${sy + 4} q1 1.4 2 0 q1 1.4 2 0`).join(' ')}"/>`);
    o.push(`<path class="rp-plate" d="M4.6 ${sy + 5} Q7 ${sy + 0.6} 12 ${sy + 1} L11 ${sy + 6} Z M35.4 ${sy + 5} Q33 ${sy + 0.6} 28 ${sy + 1} L29 ${sy + 6} Z"/>`);
  }
  // the collar in the house's trim
  o.push(`<path class="rp-trim" style="fill:${trim}" d="M14 ${sy + 0.4} Q20 ${sy + 5} 26 ${sy + 0.4} L24.6 ${sy - 0.6} Q20 ${sy + 2.4} 15.4 ${sy - 0.6} Z"/>`);
  // Stewardship: a chain of office; Charisma: a jewel at the throat
  if (ste >= 7) o.push(`<path class="rp-chain" d="M11 ${sy + 1.4} Q20 ${sy + 11} 29 ${sy + 1.4}"/><circle class="rp-gold" cx="20" cy="${sy + 6.6}" r="1.6"/>`);
  if (cha >= 7) o.push(`<path class="rp-jewel" d="M20 ${sy + 1.4} l1.3 1.5 l-1.3 1.5 l-1.3 -1.5 Z"/>`);
  // neck and head
  o.push(`<path class="rp-skin" style="fill:${skin}" d="M${hx - 2.6} ${hy + ry - 2} H${hx + 2.6} V${sy + 1} Q${hx} ${sy + 2.6} ${hx - 2.6} ${sy + 1} Z"/>`);
  o.push(`<ellipse class="rp-skin" style="fill:${skin}" cx="${hx}" cy="${hy}" rx="${rx}" ry="${ry}"/>`);
  // shade on the right cheek
  o.push(`<path class="rp-shade" d="M${hx + rx * 0.35} ${hy - ry * 0.7} Q${hx + rx * 1.05} ${hy} ${hx + rx * 0.3} ${hy + ry * 0.85} Q${hx + rx * 0.75} ${hy} ${hx + rx * 0.35} ${hy - ry * 0.7} Z"/>`);
  // the face: brows, eyes, nose, mouth (a smile for Charisma), lines for the old
  const ey = hy - ry * 0.08, ex = rx * 0.42;
  o.push(`<path class="rp-line" d="M${hx - ex - 1.6} ${ey - 2} q1.6 -${old ? 0.4 : 0.9} 3.2 0 M${hx + ex - 1.6} ${ey - 2} q1.6 -${old ? 0.4 : 0.9} 3.2 0"/>`);
  o.push(`<circle cx="${hx - ex}" cy="${ey}" r="${child ? 0.95 : 0.8}" style="fill:${eye}"/><circle cx="${hx + ex}" cy="${ey}" r="${child ? 0.95 : 0.8}" style="fill:${eye}"/>`);
  o.push(`<path class="rp-line thin" d="M${hx + 0.2} ${ey + 0.6} Q${hx + 1.4} ${ey + ry * 0.38} ${hx - 0.4} ${ey + ry * 0.42}"/>`);
  const my = hy + ry * 0.52;
  o.push(`<path class="rp-mouth" d="M${hx - 2} ${my} Q${hx} ${my + (cha >= 7 ? 1.5 : cha <= 2 ? -0.6 : 0.6)} ${hx + 2} ${my}"/>`);
  if (old) o.push(`<path class="rp-line thin faint" d="M${hx - ex - 2.4} ${ey + 0.4} l-1 .8 M${hx + ex + 2.4} ${ey + 0.4} l1 .8 M${hx - 3} ${my - 1.6} q-.6 1.2 0 2.4 M${hx + 3} ${my - 1.6} q.6 1.2 0 2.4"/>`);
  // a beard (white or grey with age)
  if (beard) o.push(`<path class="rp-hair" style="fill:${hair}" d="M${hx - rx + 0.6} ${hy + 1} Q${hx - rx + 1} ${hy + ry + 3.2} ${hx} ${hy + ry + 3.6} Q${hx + rx - 1} ${hy + ry + 3.2} ${hx + rx - 0.6} ${hy + 1} Q${hx + 2} ${my + 2.6} ${hx} ${my + 1.4} Q${hx - 2} ${my + 2.6} ${hx - rx + 0.6} ${hy + 1} Z"/><path class="rp-mouth" d="M${hx - 2} ${my} Q${hx} ${my + 0.6} ${hx + 2} ${my}"/>`);
  // hair on top
  const top = hy - ry;
  if (!(old && style === 0 && (h >>> 18) % 2)) {
    if (style === 3) o.push(`<path class="rp-hair" style="fill:${hair}" d="M${hx - rx - 0.8} ${hy + 1} Q${hx - rx - 2} ${top - 1} ${hx} ${top - 1.6} Q${hx + rx + 2} ${top - 1} ${hx + rx + 0.8} ${hy + 1} Q${hx + rx - 0.6} ${top + 3} ${hx} ${top + 2.6} Q${hx - rx + 0.6} ${top + 3} ${hx - rx - 0.8} ${hy + 1} Z"/><path class="rp-line thin" d="M${hx - 4} ${top + 0.6} q1 -1 2 0 q1 -1 2 0 q1 -1 2 0 q1 -1 2 0"/>`);
    else o.push(`<path class="rp-hair" style="fill:${hair}" d="M${hx - rx - 0.4} ${hy + (style === 1 ? 4 : 0)} Q${hx - rx - 0.6} ${top - 1} ${hx} ${top - 1.2} Q${hx + rx + 0.6} ${top - 1} ${hx + rx + 0.4} ${hy + (style === 1 ? 4 : 0)} Q${hx + rx - 1} ${top + 2.6} ${hx + 1} ${top + 2.2} Q${hx - 3} ${top + 3.4} ${hx - rx - 0.4} ${hy + (style === 1 ? 4 : 0)} Z"/>`);
    if (style === 2) o.push(`<circle class="rp-hair" style="fill:${hair}" cx="${hx + rx + 0.6}" cy="${hy - 1}" r="2"/>`);
  } else o.push(`<path class="rp-line thin faint" d="M${hx - rx + 0.6} ${hy - 2} Q${hx - rx} ${hy - 4} ${hx - rx + 1.2} ${hy - 5} M${hx + rx - 0.6} ${hy - 2} Q${hx + rx} ${hy - 4} ${hx + rx - 1.2} ${hy - 5}"/>`);
  // headwear: a crown for whoever reigns (smaller for one who reigned), a circlet for the heir, a plain cap for a regent
  if (p.rank === 'ruler' || p.rank === 'reigned') {
    const cw = rx + (p.rank === 'ruler' ? 1.6 : 0.6), cy = top + 1.4, tall = p.rank === 'ruler' ? 4.6 : 3.2;
    o.push(`<path class="rp-crown" d="M${hx - cw} ${cy} L${hx - cw} ${cy - tall * 0.55} L${hx - cw * 0.5} ${cy - tall * 0.25} L${hx} ${cy - tall} L${hx + cw * 0.5} ${cy - tall * 0.25} L${hx + cw} ${cy - tall * 0.55} L${hx + cw} ${cy} Z"/>`);
    o.push(`<circle class="rp-jewel" cx="${hx}" cy="${cy - 1}" r=".8"/>`);
  } else if (p.rank === 'heir') o.push(`<path class="rp-chain" d="M${hx - rx - 0.2} ${top + 2.8} Q${hx} ${top + 0.6} ${hx + rx + 0.2} ${top + 2.8}"/><circle class="rp-gold" cx="${hx}" cy="${top + 1.6}" r=".9"/>`);
  else if (p.rank === 'regent') o.push(`<path class="rp-cap" d="M${hx - rx - 0.6} ${top + 2.8} Q${hx} ${top - 4} ${hx + rx + 0.6} ${top + 2.8} Q${hx} ${top + 1} ${hx - rx - 0.6} ${top + 2.8} Z"/>`);
  // Wisdom: a book held at the chest
  if (wis >= 7) o.push(`<path class="rp-book" d="M24.4 ${sy + 5.4} l6 -1.4 l1.4 6 l-6 1.4 Z"/><path class="rp-line thin" d="M25.4 ${sy + 6.2} l4.4 -1"/>`);
  // a mourning band across the lower corner for the dead
  if (dead) o.push('<path class="rp-ribbon" d="M22 48 L40 30 L40 36.5 L28.5 48 Z"/>');
  o.push('</g>');
  // the medallion's rim, gilt for whoever reigns; and the dead's mourning band above
  o.push(`<ellipse class="rp-rim${p.rank === 'ruler' || p.rank === 'reigned' ? ' gilt' : ''}" cx="20" cy="24" rx="18" ry="22"/>`);
  return `<svg class="ruler-portrait${dead ? ' dead' : ''}${cls ? ` ${cls}` : ''}" viewBox="0 0 40 48" aria-hidden="true">${o.join('')}</svg>`;
}

/** The same portrait placed inside another SVG (the family tree): at (x, y), `h` tall. */
export function rulerPortraitAt(p: Sitter, x: number, y: number, h: number, color?: string): string {
  const svg = rulerPortrait(p, color, p.sex ? 'rp-small' : ''), cls = /class="([^"]*)"/.exec(svg)![1];
  const box = /viewBox="([^"]*)"/.exec(svg)![1], inner = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
  return `<svg x="${x}" y="${y}" width="${(h * 40 / 48).toFixed(1)}" height="${h}" viewBox="${box}" aria-hidden="true"><g class="${cls}">${inner}</g></svg>`;
}
