// The client: the drawn ornament of the spellbook. Vines that climb the page borders, the painted initial of a school, and the gold tooling and brass corners of the cover.
import { esc } from '../cards';

const f = (x: number) => Math.round(x * 10) / 10;
const uri = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, '%27')}")`;
/** The colours and habit of a school's vine: its stem and gold, the leaves in turn, the berries, and whether it is a bare briar. */
interface Vine { stem: string; gold: string; leaves: string[]; berry: string; edge: string; thorns?: boolean }
const VINES: Record<string, Vine> = {
  holy: { stem: '#a67c2a', gold: '#b88a2e', leaves: ['#8f3a34', '#4f6f9c', '#4d8a68'], berry: '#e0b44c', edge: '#5c4015' },
  death: { stem: '#9a8358', gold: '#a5803a', leaves: ['#7c2115', '#5b4a30'], berry: '#c23a22', edge: '#0c0806', thorns: true },
  nature: { stem: '#5d6b2c', gold: '#a8822f', leaves: ['#4b612c', '#7d8f3e', '#b17a26'], berry: '#9c3a22', edge: '#2f3a18' },
};
const PLAIN: Vine = { stem: '#a67c2a', gold: '#b88a2e', leaves: ['#7a3b16', '#c09038'], berry: '#7a3b16', edge: '#5c4015' };
type P = [number, number];
const path = (pts: P[]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)} ${f(y)}`).join('');
/** A leaf (or a thorn) that grows from a point in a direction. */
function leaf(x: number, y: number, a: number, len: number, v: Vine, fill: string): string {
  const at = (d: number, s: number): string => `${f(x + Math.cos(a) * d - Math.sin(a) * s)} ${f(y + Math.sin(a) * d + Math.cos(a) * s)}`;
  if (v.thorns) return `<path d="M${at(0, -1.3)}Q${at(len * .4, -.6)} ${at(len * .8, .8)}Q${at(len * .35, .8)} ${at(0, 1.3)}Z" fill="${v.stem}"/>`;
  return `<path d="M${at(0, 0)}C${at(len * .25, -len * .42)} ${at(len * .7, -len * .36)} ${at(len, 0)}C${at(len * .7, len * .36)} ${at(len * .25, len * .42)} ${at(0, 0)}Z" fill="${fill}" stroke="${v.edge}" stroke-width=".5"/><path d="M${at(len * .1, 0)}L${at(len * .75, 0)}" stroke="#fff" stroke-opacity=".35" stroke-width=".6"/>`;
}
/** A vine that runs from the corner along an edge, throwing out a curl on either side in turn, and thins as it goes. */
function vine(v: Vine): string {
  const stem: P[] = [], mid = 15, wave = 5.2, span = 27, n = 7;
  for (let x = 0; x <= span * n; x += 1.5) stem.push([15 + x, mid + Math.sin((x / span) * Math.PI) * wave * (1 - x / (span * n) * .45)]);
  let lines = `<path d="${path(stem)}" stroke-width="1.7"/>`, over = '';
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1, size = 1 - i / (n * 1.7);
    // it leaves the stem where that crosses the middle, and winds up on itself
    let x = 15 + span * i + 7, y = mid + Math.sin((7 / span) * Math.PI) * wave * -side * (1 - (span * i) / (span * n) * .45), a = side * .15;
    const curl: P[] = [[x, y]], steps = 30;
    for (let k = 0; k < steps; k++) {
      a += side * (.055 + k * .0125); x += Math.cos(a) * 1.55 * size; y += Math.sin(a) * 1.55 * size; curl.push([x, y]);
      if (k === 5 || k === 12) over += leaf(x, y, a - side * 1.05, (k === 5 ? 9 : 7) * size, v, v.leaves[(i + (k === 5 ? 0 : 1)) % v.leaves.length]);
    }
    lines += `<path d="${path(curl)}" stroke-width="${f(1.3 * size)}"/>`;
    over += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(2.5 * size)}" fill="${v.berry}" stroke="${v.edge}" stroke-width=".5"/><circle cx="${f(x - .7)}" cy="${f(y - .7)}" r="${f(.7 * size)}" fill="#fff" opacity=".7"/>`;
  }
  const [ex, ey] = stem[stem.length - 1];
  over += leaf(ex, ey, .25, 10, v, v.leaves[0]) + leaf(ex - 2, ey, -.8, 7, v, v.leaves[1]) + leaf(ex - 2, ey, 1.2, 7, v, v.leaves[1]);
  return `<g fill="none" stroke="${v.stem}" stroke-linecap="round">${lines}</g>${over}`;
}
/** The flower where two borders meet. */
function rosette(v: Vine): string {
  let petals = '';
  for (let i = 0; i < 8; i++) petals += `<ellipse cx="15" cy="${i % 2 ? 7.6 : 6.2}" rx="${i % 2 ? 2.4 : 3.5}" ry="${i % 2 ? 4.6 : 6}" transform="rotate(${i * 45} 15 15)" fill="${i % 2 ? v.gold : v.leaves[0]}" stroke="${v.edge}" stroke-width=".6"/>`;
  return `${petals}<circle cx="15" cy="15" r="4.2" fill="${v.gold}" stroke="${v.edge}" stroke-width=".7"/><circle cx="14" cy="14" r="1.5" fill="#fff" opacity=".6"/>`;
}
const borders = new Map<string, string>();
/** The custom properties that draw a page's border: a vine in each corner, over a ruled gold frame. Pages scroll under it. */
export function pageBorder(school: string): string {
  const v = VINES[school] ?? PLAIN, key = VINES[school] ? school : '';
  let css = borders.get(key);
  if (!css) {
    const S = 222, run = vine(v), art = `${run}<g transform="matrix(0 1 1 0 0 0)">${run}</g>${rosette(v)}`;
    const corner = (sx: number, sy: number) => uri(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}"><g transform="translate(${sx < 0 ? S : 0} ${sy < 0 ? S : 0}) scale(${sx} ${sy})">${art}</g></svg>`);
    const line = `linear-gradient(${v.gold},${v.gold})`, inset = 9;
    const layers: [string, string, string][] = [
      [corner(1, 1), '0 0', `${S}px`], [corner(-1, 1), '100% 0', `${S}px`], [corner(1, -1), '0 100%', `${S}px`], [corner(-1, -1), '100% 100%', `${S}px`],
      ...[[inset, 1.5], [inset + 12, .75]].flatMap(([d, w]): [string, string, string][] => [
        [line, `50% ${d}px`, `calc(100% - ${2 * d}px) ${w}px`], [line, `50% calc(100% - ${d}px)`, `calc(100% - ${2 * d}px) ${w}px`],
        [line, `${d}px 50%`, `${w}px calc(100% - ${2 * d}px)`], [line, `calc(100% - ${d}px) 50%`, `${w}px calc(100% - ${2 * d}px)`]]),
    ];
    const rest = 7; // the page's own layers follow
    css = `--orn:${layers.map(l => l[0]).join(',')};--orn-at:${layers.map(l => l[1]).join(',')}${',0 0'.repeat(rest)};--orn-size:${layers.map(l => l[2]).join(',')}${',auto'.repeat(rest)};--orn-tile:${layers.map(() => 'no-repeat').join(',')}${',repeat'.repeat(rest)}`;
    borders.set(key, css);
  }
  return css;
}
/** A school's name with its first letter painted in a square of gold leaf. */
export function versal(name: string, school: string): string {
  const v = VINES[school] ?? PLAIN, first = [...name][0] ?? '';
  let curls = '';
  for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) curls += `<g transform="translate(32 32) scale(${sx} ${sy}) translate(-32 -32)"><path d="M32 7C22 5 9 8 8 20C7 28 17 30 19 23C20 18 14 17 13 21M8 20C7 25 6 28 7 32M20 8C24 12 20 17 16 14" /><circle cx="24" cy="13" r="1.4"/><circle cx="11" cy="12" r="1.6"/></g>`;
  return `<span class="sr-only">${esc(name)}</span><span aria-hidden="true"><span class="sb-versal"><svg viewBox="0 0 64 64"><defs><linearGradient id="sb-leaf-gold" x2="1" y2="1"><stop stop-color="#fdedb5"/><stop offset=".3" stop-color="#d3a243"/><stop offset=".5" stop-color="#fbe6a2"/><stop offset=".75" stop-color="#b5842c"/><stop offset="1" stop-color="#f0cf78"/></linearGradient></defs><rect x=".8" y=".8" width="62.4" height="62.4" rx="2" fill="url(#sb-leaf-gold)" stroke="${v.edge}" stroke-width="1.2"/><rect x="5" y="5" width="54" height="54" fill="var(--school)" stroke="${v.edge}"/><g fill="none" stroke="#f2d791" stroke-width="1.1" stroke-linecap="round" opacity=".8">${curls}</g></svg><b>${esc(first)}</b></span>${esc(name.slice(first.length))}</span>`;
}
/** The cover: a band of gold tooling pressed into the leather, and pierced brass corners, each with a stone of the open school's colour. */
let cover = '';
export function coverArt(): string {
  if (cover) return cover;
  const G = '#d6a84a', D = '#2a0d08';
  // a border image: corners of 24, and a repeat of 48 between them
  const motif = '<path d="M0 12C6 3 12 3 16 9C18 13 13 16 11 12M48 12C42 3 36 3 32 9C30 13 35 16 37 12M0 12C6 21 12 21 16 15M48 12C42 21 36 21 32 15"/><path d="M24 4L28 12L24 20L20 12Z" fill="currentColor"/><path d="M0 1.2H48M0 22.8H48"/>';
  const side = (t: string) => `<g transform="${t}">${motif}</g>`;
  const all = `${side('translate(24 0)')}${side('translate(24 72)')}${side('translate(24 24) rotate(90)')}${side('translate(96 24) rotate(90)')}<path d="M24 1.2H1.2V24M72 1.2H94.8V24M24 94.8H1.2V72M72 94.8H94.8V72M24 22.8H22.8V24M72 22.8H73.2V24M24 73.2H22.8V72M72 73.2H73.2V72"/>`;
  const band = uri(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96" fill="none" stroke-width="1.3" stroke-linecap="round"><g transform="translate(0 .9)" stroke="${D}" color="${D}" opacity=".75">${all}</g><g stroke="${G}" color="${G}">${all}</g></svg>`);
  const brass = '<defs><linearGradient id="a" x2="1" y2="1"><stop stop-color="#fff0be"/><stop offset=".28" stop-color="#d8a743"/><stop offset=".5" stop-color="#f7dc91"/><stop offset="1" stop-color="#7c5514"/></linearGradient></defs>';
  const piece = 'M2 14Q2 2 14 2H84Q92 4 88 11Q83 15 76 13Q66 11 64 20Q63 29 54 28Q46 27 45 35Q45 44 36 44Q35 45 35 45Q27 46 28 54Q29 63 20 64Q11 66 13 76Q15 83 11 88Q4 92 2 84Z';
  const plate = uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 94 94">${brass}<path d="${piece}" fill="url(#a)" stroke="#3d270a" stroke-width="1.6"/><path d="${piece}" transform="translate(3.4 3.4) scale(.9)" fill="none" stroke="#6d4a12" stroke-width="1"/><g fill="none" stroke="#5a3c0e" stroke-width="1.5" stroke-linecap="round"><path d="M36 11C46 7 52 13 48 18C45 21 41 18 43 15M58 9C66 7 70 9 72 8M11 36C7 46 13 52 18 48C21 45 18 41 15 43M9 58C7 66 9 70 8 72"/></g><circle cx="21" cy="21" r="10.5" fill="#f5d88a" stroke="#4d330c" stroke-width="1.4"/></svg>`);
  return cover = `--band:${band};--plate:${plate}`;
}
