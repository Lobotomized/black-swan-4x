// The parchment screens (Screens and effects): the drawn pieces the Inked trees, the City sheet, Wax seals and the
// Woodcut battle results share: wax seals (whole or broken), ribbons, illuminated roundels, small inked buildings and
// the woodcut scene of a battle. Looks only: nothing here changes play.
import type { GameEvent } from '../core/types';
import type { PlayerView } from '../core/view';
import { esc } from './cards';

let uid = 0;
/** An id no other drawing on the page uses (for clip paths and gradients inside inline SVG). */
const nextId = (p: string) => `${p}${++uid}`;

/** The wavy edge of a blot of wax, as polygon points round (cx, cy). */
function waxEdge(cx: number, cy: number, r: number, salt = 0): string {
  const pts: string[] = [];
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2, rr = r * (1 + (i % 2 ? 0.065 : -0.03) + Math.sin(i * 1.7 + salt) * 0.028);
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`);
  }
  return pts.join(' ');
}
/** A wax seal in a realm's colour with its initial: SVG elements to place inside a drawing, centred on (cx, cy). */
export function sealShape(cx: number, cy: number, r: number, color: string, initial: string, salt = 0): string {
  return `<g class="wax-seal"><polygon points="${waxEdge(cx, cy, r, salt)}" fill="${esc(color)}" class="wax-blot"/>
    <circle cx="${cx}" cy="${cy}" r="${(r * 0.7).toFixed(1)}" class="wax-rim"/><circle cx="${cx}" cy="${cy}" r="${(r * 0.58).toFixed(1)}" class="wax-rim thin"/>
    <text x="${cx}" y="${(cy + r * 0.27).toFixed(1)}" font-size="${(r * 0.78).toFixed(1)}" class="wax-initial">${esc(initial)}</text>
    <ellipse cx="${(cx - r * 0.35).toFixed(1)}" cy="${(cy - r * 0.42).toFixed(1)}" rx="${(r * 0.28).toFixed(1)}" ry="${(r * 0.13).toFixed(1)}" class="wax-shine" transform="rotate(-30 ${(cx - r * 0.35).toFixed(1)} ${(cy - r * 0.42).toFixed(1)})"/></g>`;
}
/** A seal broken in two along a jagged crack, the halves pulled apart: war. */
export function brokenSealShape(cx: number, cy: number, r: number, color: string, salt = 0): string {
  const L = nextId('bsl'), R = nextId('bsr');
  // the crack runs top to bottom, zigzagging
  const crack: [number, number][] = [[cx + r * 0.1, cy - r * 1.3], [cx - r * 0.15, cy - r * 0.55], [cx + r * 0.18, cy - r * 0.1], [cx - r * 0.12, cy + r * 0.35], [cx + r * 0.1, cy + r * 0.8], [cx - r * 0.05, cy + r * 1.3]];
  const line = crack.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const left = `${line} ${cx - r * 1.4},${cy + r * 1.3} ${cx - r * 1.4},${cy - r * 1.3}`, right = `${line} ${cx + r * 1.4},${cy + r * 1.3} ${cx + r * 1.4},${cy - r * 1.3}`;
  const half = (clip: string, dx: number, rot: number) => `<g clip-path="url(#${clip})" transform="translate(${dx} ${Math.abs(dx) * 0.3}) rotate(${rot} ${cx} ${cy})">
      <polygon points="${waxEdge(cx, cy, r, salt)}" fill="${esc(color)}" class="wax-blot"/><circle cx="${cx}" cy="${cy}" r="${(r * 0.7).toFixed(1)}" class="wax-rim"/><circle cx="${cx}" cy="${cy}" r="${(r * 0.58).toFixed(1)}" class="wax-rim thin"/></g>
    <polyline points="${line}" transform="translate(${dx} ${Math.abs(dx) * 0.3}) rotate(${rot} ${cx} ${cy})" class="wax-crack"/>`;
  return `<g class="wax-seal broken"><defs><clipPath id="${L}"><polygon points="${left}"/></clipPath><clipPath id="${R}"><polygon points="${right}"/></clipPath></defs>
    ${half(L, -r * 0.22, -9)}${half(R, r * 0.22, 8)}</g>`;
}
/** A seal on its own, as a small inline picture (the diplomacy panel's realms). */
export function sealIcon(color: string, initial: string, broken = false, size = 26): string {
  return `<svg class="seal-icon${broken ? ' broken' : ''}" viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true">${broken ? brokenSealShape(20, 20, 14, color) : sealShape(20, 20, 15, color, initial)}</svg>`;
}

/** The gold of an illuminated roundel: put once in a drawing's defs. */
export const ILLUM_DEFS = `<defs><radialGradient id="illum-gold" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#fff2b8"/><stop offset=".45" stop-color="#e0b445"/><stop offset="1" stop-color="#9a6b14"/></radialGradient>
  <linearGradient id="branch-ink" x1="0" x2="1"><stop offset="0" stop-color="#3a2614"/><stop offset="1" stop-color="#5a3a1e"/></linearGradient></defs>`;
/** An illuminated roundel for a discovery: gold leaf round its kind's colour, its sign in cream. Unknown ones are a plain inked ring. */
export function roundel(x: number, y: number, color: string, glyph: string, lit: boolean): string {
  if (!lit) return `<g class="roundel dim"><circle cx="${x}" cy="${y}" r="11" class="rd-ring"/><text x="${x}" y="${y + 4.5}" text-anchor="middle" font-size="13" fill="${esc(color)}">${glyph}</text></g>`;
  const dots = Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2 + 0.39; return `<circle cx="${(x + Math.cos(a) * 11.2).toFixed(1)}" cy="${(y + Math.sin(a) * 11.2).toFixed(1)}" r=".9" class="rd-dot"/>`; }).join('');
  return `<g class="roundel lit"><circle cx="${x}" cy="${y}" r="12.6" fill="url(#illum-gold)" class="rd-gold"/>${dots}<circle cx="${x}" cy="${y}" r="8.9" fill="${esc(color)}" class="rd-field"/>
    <path d="M${x - 6} ${y - 3.6} Q${x} ${y - 8.8} ${x + 6} ${y - 3.6}" class="rd-gloss"/><text x="${x}" y="${y + 4.2}" text-anchor="middle" font-size="11.5" class="rd-glyph">${glyph}</text></g>`;
}

/** A small inked picture for a building or a thing a city can make (24 × 24). */
export function buildIcon(kind: 'house' | 'tower' | 'hall' | 'mill' | 'wonder' | 'nature' | 'unit' | 'route' | 'work' | 'district'): string {
  const P: Record<typeof kind, string> = {
    house: '<path d="M4 21 V11 L12 4 L20 11 V21 Z" class="bi-fill"/><path d="M2.5 12 L12 3.5 L21.5 12" class="bi-line"/><path d="M10 21 V15 H14 V21" class="bi-line"/><path d="M6 13 L9 13 M15 13 L18 13" class="bi-hatch"/>',
    tower: '<path d="M7 22 V8 H17 V22 Z" class="bi-fill"/><path d="M6 8 V4.5 H8.5 V6.5 H10.8 V4.5 H13.2 V6.5 H15.5 V4.5 H18 V8 Z" class="bi-fill"/><path d="M11 22 V17 Q12 15 13 17 V22" class="bi-line"/><path d="M11.4 11 V13.5 M12.6 11 V13.5" class="bi-line"/><path d="M8 16 L16 16 M8 19 L10 19" class="bi-hatch"/>',
    hall: '<path d="M3 21 V12 H21 V21 Z" class="bi-fill"/><path d="M2 12 L12 5 L22 12 Z" class="bi-fill"/><path d="M6 21 V14 M10 21 V14 M14 21 V14 M18 21 V14" class="bi-line"/><path d="M2 21.5 H22" class="bi-line"/>',
    mill: '<path d="M8 22 L9.5 10 H14.5 L16 22 Z" class="bi-fill"/><path d="M12 9.5 L5 3 M12 9.5 L19 3 M12 9.5 L5 16 M12 9.5 L19 16" class="bi-line"/><circle cx="12" cy="9.5" r="1.4" class="bi-fill"/><path d="M11 22 V18 H13 V22" class="bi-line"/>',
    wonder: '<path d="M3 21.5 H21 M4 19.5 H20" class="bi-line"/><path d="M3.5 10 L12 5.5 L20.5 10 Z" class="bi-fill"/><path d="M6 19 V11 M10 19 V11 M14 19 V11 M18 19 V11" class="bi-line"/><path d="M12 1 L12.9 3 L15 3.1 L13.3 4.3 L13.9 6.3 L12 5.1 L10.1 6.3 L10.7 4.3 L9 3.1 L11.1 3 Z" class="bi-gold"/>',
    nature: '<path d="M12 3 C6 5 5 11 8 13 C5 15 7 19 12 18 C17 19 19 15 16 13 C19 11 18 5 12 3 Z" class="bi-fill"/><path d="M12 22 V9 M12 14 L9 11 M12 12 L15 9.5" class="bi-line"/><path d="M8 22 H16" class="bi-line"/>',
    unit: '<path d="M7 7 C7 7 12 5.5 17 7 V13 C17 17 12 20.5 12 20.5 C12 20.5 7 17 7 13 Z" class="bi-fill"/><path d="M12 7 V20 M7.5 11.5 H16.5" class="bi-line"/><path d="M19.5 2.5 L15 7 M19.5 2.5 L17.4 2.8 M19.5 2.5 L19.2 4.6" class="bi-line"/>',
    route: '<path d="M3 9 H18 M15 6 L18 9 L15 12 M21 15 H6 M9 12 L6 15 L9 18" class="bi-line"/>',
    work: '<path d="M4 20 L14 10" class="bi-line thick"/><path d="M10 4 C14 4 18 6 20 10 C17 8.5 14 8 11.5 8.5 Z" class="bi-fill"/>',
    district: '<path d="M3 20 L9 15 H21 L15 20 Z" class="bi-fill"/><path d="M8 15 V9 H11 V15 M13 15 V6 H16 V15" class="bi-line"/>',
  };
  return `<svg class="build-icon" viewBox="0 0 24 24" aria-hidden="true">${P[kind]}</svg>`;
}
/** Which picture a building gets: a wonder, a natural one, or one of four plain kinds picked by its name. */
export function buildingKind(name: string, wonder?: boolean, natural?: boolean): Parameters<typeof buildIcon>[0] {
  if (wonder) return 'wonder';
  if (natural) return 'nature';
  const kinds = ['house', 'tower', 'hall', 'mill'] as const;
  let h = 0; for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return kinds[h % kinds.length];
}

// ---------------------------------------------------------------- the woodcut scene of a battle
const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]], 2: [[-6, -6], [6, 6]], 3: [[-6, -6], [0, 0], [6, 6]], 4: [[-6, -6], [6, -6], [-6, 6], [6, 6]],
  5: [[-6, -6], [6, -6], [0, 0], [-6, 6], [6, 6]], 6: [[-6, -7], [6, -7], [-6, 0], [6, 0], [-6, 7], [6, 7]],
};
function woodDie(x: number, y: number, face: number, total: number, won: boolean, side: 'a' | 'b'): string {
  const pips = PIPS[face] ? PIPS[face].map(([dx, dy]) => `<circle cx="${x + dx}" cy="${y + dy}" r="2.4" class="wd-pip"/>`).join('') : `<text x="${x}" y="${y + 6}" class="wd-num">${face}</text>`;
  return `<g class="wd-die ${side}${won ? ' won' : ''}" style="transform-origin:${x}px ${y}px"><rect x="${x - 17}" y="${y - 17}" width="34" height="34" rx="5" class="wd-body"/>${pips}
    ${total !== face ? `<text x="${x}" y="${y + 32}" class="wd-total">= ${total}</text>` : ''}</g>`;
}
/** A soldier cut in wood, facing right (mirror it for the other side), standing on (x, y). */
function soldier(x: number, y: number, flip: boolean, fallen: boolean, fill: string): string {
  const t = fallen ? `translate(${x + (flip ? -40 : 40)} ${y - 7}) rotate(${flip ? 90 : -90}) scale(${flip ? -1.3 : 1.3} 1.3)` : `translate(${x} ${y}) scale(${flip ? -1.3 : 1.3} 1.3)`;
  return `<g transform="${t}" class="wc-figure${fallen ? ' fallen' : ''}">
    <path d="M-9 0 L-5 -26 L-12 -26 L-9 -44 C-6 -50 6 -50 9 -44 L12 -26 L5 -26 L9 0 L3 0 L0 -18 L-3 0 Z" fill="url(#${fill})" class="wc-body"/>
    <circle cx="0" cy="-55" r="7" fill="url(#${fill})" class="wc-body"/><path d="M-8 -57 Q0 -68 8 -57 Z" class="wc-helm"/>
    <path d="M16 6 L22 -78" class="wc-spear"/><path d="M22 -78 L19.5 -70 L24.2 -69.5 Z" class="wc-tip"/>
    <path d="M4 -46 C18 -46 20 -24 6 -20 C10 -28 10 -38 4 -46 Z" class="wc-shield"/><path d="M9 -42 L11 -26" class="wc-shield-line"/></g>`;
}
function tower(x: number, y: number, fallen: boolean, fill: string): string {
  return `<g transform="translate(${x} ${y}) scale(1.3)${fallen ? ' rotate(4) translate(0 4)' : ''}" class="wc-figure${fallen ? ' fallen' : ''}"><path d="M-22 0 V-48 H-26 V-60 H-19 V-54 H-12 V-60 H-5 V-54 H2 V-60 H9 V-54 H16 V-60 H22 V-48 H18 V0 Z" fill="url(#${fill})" class="wc-body"/>
    <path d="M-6 0 V-14 Q-2 -22 2 -14 V0" class="wc-gate"/><path d="M-12 -38 V-30 M8 -38 V-30" class="wc-gate"/></g>`;
}
export interface SceneSide { name: string; color: string; face: number; total: number; city?: boolean }
/** The two sides of a fight cut in wood, their dice between them, and the outcome: the loser falls. */
export function woodcutScene(a: SceneSide, b: SceneSide, out: 'a' | 'b' | 'tie'): string {
  const hatch = nextId('wch'), ground = nextId('wcg'), far = nextId('wcf');
  const sky = Array.from({ length: 9 }, (_, i) => `<path d="M${6 + (i % 2) * 14} ${10 + i * 7} H${294 - (i % 3) * 18}" class="wc-sky"/>`).join('');
  const grass = Array.from({ length: 26 }, (_, i) => { const x = 8 + i * 11.2; return `<path d="M${x} 128 l2 -5 M${x + 4} 128 l-1 -4" class="wc-grass"/>`; }).join('');
  const figA = a.city ? tower(64, 128, out === 'b', hatch) : soldier(64, 128, false, out === 'b', hatch);
  const figB = b.city ? tower(236, 128, out === 'a', hatch) : soldier(236, 128, true, out === 'a', hatch);
  return `<svg class="woodcut" viewBox="0 0 300 160" role="img" aria-label="${esc(`${a.name} rolled ${a.total}, ${b.name} rolled ${b.total}`)}">
    <defs><pattern id="${hatch}" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="4" height="4" fill="#1c140c"/><path d="M0 2 H4" stroke="#e9dbb7" stroke-width=".7"/></pattern>
       <pattern id="${far}" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="#efe4c8"/><path d="M0 2.5 H5" stroke="#1c140c" stroke-width=".8"/></pattern>
      <pattern id="${ground}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-20)"><rect width="6" height="6" fill="#1c140c"/><path d="M0 3 H6" stroke="#e9dbb7" stroke-width=".9"/></pattern></defs>
    <rect x="2" y="2" width="296" height="156" class="wc-paper"/>${sky}
    <path d="M2 126 C60 118 110 132 150 124 C200 116 240 130 298 122 V158 H2 Z" fill="url(#${ground})" class="wc-ground"/>${grass}
    <path d="M2 104 C40 84 80 92 120 100 C160 108 200 78 250 86 C270 89 285 96 298 98 V130 H2 Z" fill="url(#${far})" class="wc-hills"/>
    <circle cx="150" cy="30" r="13" class="wc-sun"/>${Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return `<path d="M${(150 + Math.cos(a) * 17).toFixed(1)} ${(30 + Math.sin(a) * 17).toFixed(1)} L${(150 + Math.cos(a) * 23).toFixed(1)} ${(30 + Math.sin(a) * 23).toFixed(1)}" class="wc-ray"/>`; }).join('')}
    ${figA}${figB}
    <rect x="${64 - 30}" y="136" width="60" height="16" rx="2" fill="${esc(a.color)}" class="wc-banner"/><text x="64" y="148" class="wc-name">${esc(a.name.length > 11 ? a.name.slice(0, 10) + '…' : a.name)}</text>
    <rect x="${236 - 30}" y="136" width="60" height="16" rx="2" fill="${esc(b.color)}" class="wc-banner"/><text x="236" y="148" class="wc-name">${esc(b.name.length > 11 ? b.name.slice(0, 10) + '…' : b.name)}</text>
    ${woodDie(126, 78, a.face, a.total, out === 'a', 'a')}${woodDie(174, 78, b.face, b.total, out === 'b', 'b')}
    <text x="150" y="82" class="wc-vs">vs</text>
    <rect x="2" y="2" width="296" height="156" class="wc-frame"/></svg>`;
}

/** The two sides of a fight from its event (unit, city or monster), or null when it carries no dice. */
export function battleSides(e: GameEvent, v: PlayerView, prev?: PlayerView | null): { a: SceneSide; b: SceneSide; out: 'a' | 'b' | 'tie' } | null {
  const d = e.data;
  if (!d || typeof d.faceA !== 'number' || typeof d.faceB !== 'number' || typeof d.ra !== 'number' || typeof d.rb !== 'number') return null;
  const unitName = (id: unknown, type: unknown) => {
    const t = typeof type === 'string' ? type : (v.units.find(u => u.id === id) ?? prev?.units.find(u => u.id === id))?.type;
    return (t && (v.unitTypes[t]?.name ?? prev?.unitTypes[t]?.name)) || 'A unit';
  };
  const cityName = (id: unknown) => (v.cities.find(c => c.id === id) ?? prev?.cities.find(c => c.id === id))?.name ?? 'A city';
  const color = (p: number | undefined) => (p !== undefined && v.players[p]?.color) || '#5a4a3a';
  const aOwner = typeof d.aOwner === 'number' ? d.aOwner : e.players[0], bOwner = typeof d.bOwner === 'number' ? d.bOwner : e.players[1];
  // an ambush is told with the ambusher's roll second: the ambusher is the one who strikes
  const ambush = d.mode === 'ambush';
  const a: SceneSide = d.fromCity !== undefined ? { name: cityName(d.fromCity), color: color(aOwner), face: d.faceA, total: d.ra, city: true } : { name: unitName(d.a, d.aType), color: color(aOwner), face: d.faceA, total: d.ra };
  const b: SceneSide = d.city !== undefined && d.fromCity === undefined ? { name: cityName(d.city), color: color(bOwner), face: d.faceB, total: d.rb, city: true } : { name: unitName(d.b, d.bType), color: color(bOwner), face: d.faceB, total: d.rb };
  let out: 'a' | 'b' | 'tie' = d.out === 'a' ? 'a' : d.out === 'b' ? 'b' : d.out === 'tie' || d.out === 'escape' ? 'tie' : typeof d.win === 'boolean' ? (d.win ? 'a' : 'b') : d.ra > d.rb ? 'a' : d.ra < d.rb ? 'b' : 'tie';
  if (ambush) return { a: b, b: a, out: out === 'a' ? 'b' : out === 'b' ? 'a' : 'tie' };
  return { a, b, out };
}
/** Woodcut battle results: the scene pops up at the bottom of the screen for a few seconds; a tap closes it. Never blocks the map. */
export function showBattleScene(e: GameEvent, v: PlayerView, prev: PlayerView | null, lively: boolean) {
  const s = battleSides(e, v, prev);
  if (!s) return;
  document.querySelectorAll('.battle-scene').forEach(n => n.remove());
  const el = document.createElement('div');
  el.className = `battle-scene${lively ? ' lively' : ''}`;
  el.setAttribute('role', 'status');
  const text = e.text.length > 160 ? e.text.slice(0, 157) + '…' : e.text;
  el.innerHTML = `${woodcutScene(s.a, s.b, s.out)}<p class="wc-caption">${esc(text)}</p>`;
  el.onclick = () => el.remove();
  (document.getElementById('app') ?? document.body).appendChild(el);
  setTimeout(() => el.classList.add('going'), 5200);
  setTimeout(() => el.remove(), 5700);
}

// ---------------------------------------------------------------- the start menu's charter: a sea chart behind it
/** A sea chart for behind the menu: islands with inked coasts and their ripples, rhumb lines from a compass rose, a few soundings.
 *  Every stroke is drawn by its length (pathLength 1), so the stylesheet can draw it in. */
export function menuChartSVG(seed: number): string {
  let s = seed >>> 0 || 1;
  const rnd = () => { s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x6d2b79f5) >>> 0; s ^= s >>> 13; return (s >>> 0) / 4294967296; };
  const W = 1600, H = 1000, out: string[] = [];
  // rhumb lines: 16 rays from the rose, and a second rose's rays faint
  const rose = { x: 260 + rnd() * 160, y: 640 + rnd() * 140 };
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; out.push(`<path pathLength="1" class="mc-rhumb${i % 2 ? ' thin' : ''}" style="--d:${(0.2 + i * 0.05).toFixed(2)}s" d="M${rose.x.toFixed(0)} ${rose.y.toFixed(0)} L${(rose.x + Math.cos(a) * 2000).toFixed(0)} ${(rose.y + Math.sin(a) * 2000).toFixed(0)}"/>`); }
  // islands: a wobbly loop each, its coast, then two ripples outside it
  const isles = [{ x: 1130, y: 300, r: 190 }, { x: 1320, y: 720, r: 120 }, { x: 640, y: 210, r: 110 }, { x: 860, y: 820, r: 80 }];
  isles.forEach((c, k) => {
    const n = 40, ph = rnd() * 6, amp = [0.28 + rnd() * 0.1, 0.14 + rnd() * 0.08, 0.07];
    const loop = (grow: number) => {
      const pts: string[] = [];
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2, r = c.r * (1 + amp[0] * Math.sin(2 * a + ph) + amp[1] * Math.sin(3 * a + ph * 2) + amp[2] * Math.sin(7 * a + ph * 3)) + grow;
        pts.push(`${(c.x + Math.cos(a) * r * 1.25).toFixed(0)} ${(c.y + Math.sin(a) * r * 0.8).toFixed(0)}`);
      }
      return `M${pts.join(' L')} Z`;
    };
    const d0 = 0.9 + k * 0.45;
    out.push(`<path pathLength="1" class="mc-land" style="--d:${d0.toFixed(2)}s" d="${loop(0)}"/>`);
    out.push(`<path pathLength="1" class="mc-coast" style="--d:${d0.toFixed(2)}s" d="${loop(0)}"/>`);
    out.push(`<path pathLength="1" class="mc-ripple" style="--d:${(d0 + 0.5).toFixed(2)}s" d="${loop(14)}"/>`);
    out.push(`<path pathLength="1" class="mc-ripple far" style="--d:${(d0 + 0.7).toFixed(2)}s" d="${loop(30)}"/>`);
    // hills inland: small inked carets
    for (let h = 0; h < Math.round(c.r / 30); h++) { const x = c.x + (rnd() - 0.5) * c.r * 1.2, y = c.y + (rnd() - 0.5) * c.r * 0.6; out.push(`<path pathLength="1" class="mc-hill" style="--d:${(d0 + 0.9 + h * 0.08).toFixed(2)}s" d="M${(x - 12).toFixed(0)} ${(y + 6).toFixed(0)} Q${x.toFixed(0)} ${(y - 12).toFixed(0)} ${(x + 12).toFixed(0)} ${(y + 6).toFixed(0)}"/>`); }
  });
  // soundings: little numbers in the sea
  for (let i = 0; i < 18; i++) out.push(`<text class="mc-sound" style="--d:${(2.6 + i * 0.05).toFixed(2)}s" x="${(rnd() * W).toFixed(0)}" y="${(rnd() * H).toFixed(0)}">${1 + Math.floor(rnd() * 30)}</text>`);
  // the compass rose: a ring, a star of eight points, the north mark
  const R = 74, star = Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? R * 0.22 : i % 4 ? R * 0.62 : R; return `${(rose.x + Math.cos(a) * r).toFixed(1)} ${(rose.y + Math.sin(a) * r).toFixed(1)}`; }).join(' L');
  out.push(`<circle pathLength="1" class="mc-rose-ring" style="--d:.1s" cx="${rose.x.toFixed(0)}" cy="${rose.y.toFixed(0)}" r="${R + 10}"/><circle pathLength="1" class="mc-rose-ring thin" style="--d:.2s" cx="${rose.x.toFixed(0)}" cy="${rose.y.toFixed(0)}" r="${R + 4}"/>`);
  out.push(`<path pathLength="1" class="mc-rose" style="--d:.3s" d="M${star} Z"/><text class="mc-north" style="--d:1.2s" x="${rose.x.toFixed(0)}" y="${(rose.y - R - 18).toFixed(0)}">N</text>`);
  return `<svg class="menu-chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${out.join('')}</svg>`;
}
/** The title of the charter menu: each letter inked in turn, and a swan's neck flourish drawn under it. */
export function menuTitle(text: string): string {
  let i = 0;
  const letters = [...text].map(ch => ch === ' ' ? '<span class="mc-gap"> </span>' : `<span class="mc-l" style="--i:${i++}">${esc(ch)}</span>`).join('');
  return `<h1 class="mc-title" aria-label="${esc(text)}"><span aria-hidden="true">${letters}</span></h1>
    <svg class="mc-flourish" viewBox="0 0 320 40" aria-hidden="true"><path pathLength="1" d="M20 22 C70 22 110 34 150 26 C168 22 172 8 162 6 C150 4 150 20 166 22 C200 26 250 12 300 20"/><circle cx="160" cy="31" r="2.2"/></svg>`;
}
