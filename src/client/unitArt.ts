// Unit portraits (start menu look): every unit type has a small inked portrait of its own, made the way the buildings'
// pictures are. What the unit is (its emblem, or the words of its name, or its class) picks the figure: a bust with the
// tool of its trade, or a beast, an engine or a ship drawn whole. The rest of its name picks the headgear, the emblem on
// its tabard, the sky and the land behind it. The tabard is in its realm's colour. The units of the Schools (Holy,
// Death and Nature) get their school's style on top: a halo and gilt; a skull, dusk and a crow; leaves and a green wood.
// A look only: nothing here changes play.
import type { PlayerView, ViewUnitType } from '../core/view';
import { UNIT_ICONS, lookupUnitIcon, type UnitIcon } from '../core/unitIcons';
import { HELD } from './moreFigures';
import { HAND_HELD, PICTURES } from './pictures';
import { painted } from './pictures/paint';
import { TOKEN_FIGURES, tokenFigureId, type TokenFigure } from './tokens';

type Figure = TokenFigure | UnitIcon;
type StyleId = 'nature' | 'death' | 'holy';

/** Figures that are a person: drawn as a bust holding the figure as its tool. The rest are drawn whole. */
const PEOPLE = new Set<Figure>(['sword', 'spear', 'bow', 'musket', 'eye', 'house', 'pick', 'book', 'banner', 'staff', 'crusader', 'chalice', 'elf', 'skeleton', 'boneBow', 'plagueMask', 'scythe', 'angel', ...(Object.keys(HELD) as (keyof typeof HELD)[]).filter(id => id !== 'crown' && id !== 'helm'), ...(HAND_HELD as Figure[])]);
/** Each person's own headgear, when its trade asks for one (else the name picks). */
const HAT_OF: Partial<Record<Figure, number>> = { eye: 2, staff: 2, book: 2, plagueMask: 4, scythe: 2, house: 4, pick: 3, crusader: 1, musket: 3, chalice: 2, angel: 5, elf: 5 };

/** Emblems on a tabard (centred on 0,0, about 5 across). */
const EMBLEMS = [
  'M0 -2.6 L0.8 -0.8 L2.6 -0.6 L1.2 0.6 L1.6 2.5 L0 1.5 L-1.6 2.5 L-1.2 0.6 L-2.6 -0.6 L-0.8 -0.8 Z',
  'M0 -2.6 C1.8 -0.8 1.8 1.6 0 2.6 C-1.8 1.6 -1.8 -0.8 0 -2.6 Z',
  'M1.2 -2.4 A2.6 2.6 0 1 0 1.2 2.4 A2 2 0 1 1 1.2 -2.4 Z',
  'M-0.7 -2.6 H0.7 V-0.7 H2.6 V0.7 H0.7 V2.6 H-0.7 V0.7 H-2.6 V-0.7 H-0.7 Z',
  'M0 -2.6 L2.4 0 L0 2.6 L-2.4 0 Z',
  'M-2.4 2.2 L0 -2.6 L2.4 2.2 Z',
];
/** Skies and lands: a warm day, a pale morning, a grey noon, an evening. */
const SKIES = ['#e9dcb8', '#dfe2cf', '#d8d4c6', '#ecd2ae'];
const LANDS = ['#b9a777', '#a7ad7b', '#b4a28a', '#9fa77f'];
const SKINS = ['#efd2b0', '#d9ae86', '#b98a62', '#8d6446'];
const HAIRS = ['#2a1d12', '#5a3a1e', '#8a6a3a', '#b9b0a0'];

const STYLES: Record<StyleId, { skies: string[]; lands: string[] }> = {
  nature: { skies: ['#d6dfb8', '#cfdcb4'], lands: ['#6f8a45', '#5e7a3c'] },
  death: { skies: ['#b5adb0', '#a39aa2'], lands: ['#6a6058', '#5c544e'] },
  holy: { skies: ['#f2e3b4', '#f4e8c4'], lands: ['#cdb88a', '#c9b27c'] },
};

function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h; }

/** The school a unit belongs to: its emblem's family, else (with the Schools on) the words of its name. */
function styleOf(t: ViewUnitType, schools: boolean): StyleId | null {
  const fam = t.icon ? UNIT_ICONS[t.icon]?.family : undefined;
  if (fam === 'Nature') return 'nature';
  if (fam === 'Necromancy') return 'death';
  if (fam === 'Holy') return 'holy';
  if (!schools) return null;
  const n = t.name.toLowerCase();
  if (/\b(druid|ranger|elf|elves|ent|treant|dryad|faer\w*|boar|wolf|bear|beast\w*|grove|thorn|moon\w*|nature)\b/.test(n)) return 'nature';
  if (/\b(skelet\w*|bone\w*|necro\w*|grave|ghoul|wraith|reaper|plague|lich|cerber\w*|golem|death)\b/.test(n)) return 'death';
  if (/\b(priest|paladin|crusad\w*|templar|angel|seraph|monk|cleric|acolyte|holy|saint)\b/.test(n)) return 'holy';
  return null;
}

/** A figure's layers in its 24 × 24 box, ink or cut out in paper. */
function layersOf(fig: Figure, sigil: number): { d: string; paper?: boolean; evenodd?: boolean }[] {
  if (Object.prototype.hasOwnProperty.call(UNIT_ICONS, fig)) return [{ d: lookupUnitIcon(fig as UnitIcon, sigil)!.path, evenodd: true }];
  return TOKEN_FIGURES[fig as TokenFigure];
}
const drawLayers = (fig: Figure, sigil: number, transform: string) => Object.prototype.hasOwnProperty.call(PICTURES, fig) ? `<g transform="${transform}">${painted(PICTURES[fig])}</g>` :
  `<g transform="${transform}">${layersOf(fig, sigil).map(l => `<path class="${l.paper ? 'up-cut' : 'up-ink'}" d="${l.d}"${l.evenodd ? ' fill-rule="evenodd"' : ''}/>`).join('')}</g>`;

/** Headgear, drawn over a head centred on (16, 18). */
const HATS = [
  // kettle helm
  '<path class="up-metal" d="M10.2 16.6 Q16 8.4 21.8 16.6 Z"/><path class="up-line" d="M8.8 16.7 H23.2"/>',
  // crested helm with a nasal
  '<path class="a" d="M12.2 11.8 Q15.5 5.2 21.4 9.6 Q17 8.6 13.6 12.2 Z"/><path class="up-metal" d="M11.4 17.2 Q11.4 11 16 11 Q20.6 11 20.6 17.2 Z"/><path class="up-line" d="M16 17 V20.4"/>',
  // a hood, falling to the shoulders
  '<path class="up-hood" d="M10.2 25 Q9.2 12.8 16 11.2 Q22.8 12.8 21.8 25 Q20.4 19 16 13.8 Q11.6 19 10.2 25 Z"/>',
  // a cap with a feather
  '<path class="a" d="M11.4 15.8 Q16 10.6 20.6 15.8 Z"/><path class="up-line" d="M19.4 13.2 Q22.4 8.6 24.4 8.8 Q22.4 11 20.6 14.4"/>',
  // a wide-brimmed hat
  '<path class="up-hood" d="M8.4 15.6 Q16 13.4 23.6 15.6 Q16 17.4 8.4 15.6 Z M12.4 15 Q12.6 10.4 16 10.2 Q19.4 10.4 19.6 15 Z"/>',
  // hair and a gold circlet
  '<path class="up-hair" d="M11.6 18 Q11.2 12.4 16 12.4 Q20.8 12.4 20.4 18 Q19.4 14.8 16 14.9 Q12.6 14.8 11.6 18 Z"/><path class="up-gold" d="M11.8 15.4 Q16 13.6 20.2 15.4"/>',
];

interface Portrait { fig: Figure; style: StyleId | null; hat: number; emblem: number; sky: string; land: string; skin: string; hair: string; beard: boolean; sun: number; terrain: number }
const cache = new Map<string, Portrait>();
function portraitOf(v: PlayerView, t: ViewUnitType): Portrait {
  const key = `${v.seed}:${t.id}:${t.name}:${t.icon ?? ""}:${t.figure ?? ""}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const fig = tokenFigureId({ ...t, cls: t.cls });
  const style = styleOf(t, !!v.mechanics?.schoolTrees);
  const h = hash(t.name.toLowerCase()), g = hash(`${t.id}:${v.seed}`);
  const st = style ? STYLES[style] : null;
  const p: Portrait = {
    fig, style,
    hat: HAT_OF[fig] ?? h % HATS.length,
    emblem: (h >>> 3) % EMBLEMS.length,
    sky: st ? st.skies[(h >>> 6) % st.skies.length] : SKIES[(h >>> 6) % SKIES.length],
    land: st ? st.lands[(h >>> 8) % st.lands.length] : LANDS[(h >>> 8) % LANDS.length],
    skin: SKINS[(g >>> 2) % SKINS.length], hair: HAIRS[(g >>> 5) % HAIRS.length], beard: ((h >>> 11) & 3) === 0,
    sun: (h >>> 13) % 3, terrain: t.domain === 'water' ? 2 : (h >>> 15) % 2,
  };
  if (cache.size > 400) cache.clear();
  cache.set(key, p);
  return p;
}

const NICHE = 'M2 35 V14 A14 14 0 0 1 30 14 V35 Z';

/** A unit type's portrait (32 × 36, an arched niche): `color` is its realm's colour, for its tabard and pennant. */
export function unitPortrait(v: PlayerView, typeId: string, color: string, cls = ''): string {
  const t = v.unitTypes[typeId];
  if (!t) return '';
  const p = portraitOf(v, t);
  const out: string[] = [];
  out.push(`<path class="up-sky" d="${NICHE}"/>`);
  // the sky: a sun, a moon or a few birds
  if (p.style === 'holy') out.push(`<g class="up-rays">${Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return `<path d="M${(16 + Math.cos(a) * 7).toFixed(1)} ${(15 + Math.sin(a) * 7).toFixed(1)} L${(16 + Math.cos(a) * 13).toFixed(1)} ${(15 + Math.sin(a) * 13).toFixed(1)}"/>`; }).join('')}</g>`);
  else if (p.sun === 0) out.push('<circle class="up-sun" cx="24.5" cy="10" r="2.6"/>');
  else if (p.sun === 1) out.push('<path class="up-moon" d="M7.8 7.6 A2.8 2.8 0 1 0 10.6 11.8 A2.2 2.2 0 1 1 7.8 7.6 Z"/>');
  else out.push('<path class="up-line thin" d="M6 9.4 q1.2 -1.2 2.4 0 q1.2 -1.2 2.4 0 M21.4 7 q1 -1 2 0 q1 -1 2 0"/>');
  // the land behind: hills, a wood, or the sea
  if (p.terrain === 2) out.push('<path class="up-sea" d="M2 26 H30 V35 H2 Z"/><path class="up-wave" d="M3 28.6 q2 -1.2 4 0 t4 0 t4 0 t4 0 t4 0 t4 0 M5 31.6 q2 -1.2 4 0 t4 0 t4 0 t4 0 t4 0"/>');
  else {
    out.push('<path class="up-land" d="M2 27.4 Q8 22.2 15 25.6 Q22 23 30 25.8 V35 H2 Z"/>');
    if (p.terrain === 1 || p.style === 'nature') out.push('<path class="up-tree" d="M5 26 L7 20.6 L9 26 Z M24.6 25.4 L26.4 20.2 L28.2 25.4 Z M21.8 25.8 L23.2 22.2 L24.6 25.8 Z"/>');
  }
  // the school's mark behind the figure: a halo for the Holy
  const person = PEOPLE.has(p.fig);
  if (p.style === 'holy' && person) out.push('<circle class="up-halo" cx="16" cy="16.6" r="7.2"/>');
  if (person) {
    // a pennant behind the shoulder in the realm's colour
    out.push('<path class="up-line" d="M7 33 V9.6"/><path class="a" d="M7.4 9.8 H13 L11.2 12 L13 14.2 H7.4 Z"/>');
    // the shoulders in a tabard, its emblem, the neck and the head
    out.push('<path class="a" d="M4.6 35 C4.6 27.4 9 24.6 16 24.6 C23 24.6 27.4 27.4 27.4 35 Z"/>');
    out.push(`<path class="up-emblem" transform="translate(16 30.2) scale(.95)" d="${EMBLEMS[p.emblem]}"/>`);
    const deathly = p.style === 'death' && (p.fig === 'skeleton' || p.fig === 'boneBow' || p.fig === 'scythe');
    out.push(`<path class="${deathly ? 'up-bone' : 'up-skin'}" d="M14.3 21.4 H17.7 V25.2 H14.3 Z"/>`);
    if (deathly) {
      // a skull for a face
      out.push('<path class="up-bone" d="M16 12.6 C11.6 12.6 11 16.4 11.6 18.6 C12 20 13 20.4 13.4 21 V22.6 H18.6 V21 C19 20.4 20 20 20.4 18.6 C21 16.4 20.4 12.6 16 12.6 Z"/><path class="up-socket" d="M13.4 17.6 a1.3 1.4 0 1 0 2.6 0 a1.3 1.4 0 1 0 -2.6 0 Z M16 17.6 a1.3 1.4 0 1 0 2.6 0 a1.3 1.4 0 1 0 -2.6 0 Z M15.4 20.4 L16 19.4 L16.6 20.4 Z"/><path class="up-line thin" d="M14.4 22.6 V21.6 M15.6 22.6 V21.6 M16.8 22.6 V21.6 M17.8 22.6 V21.6"/>');
    } else {
      out.push(`<ellipse class="up-skin" cx="16" cy="18.2" rx="4.3" ry="4.9"/>`);
      if (p.beard) out.push('<path class="up-hair" d="M12 18.8 Q12.6 24.6 16 24.4 Q19.4 24.6 20 18.8 Q18.6 21.6 16 21.6 Q13.4 21.6 12 18.8 Z"/>');
      out.push('<path class="up-face" d="M14.2 17.8 h.9 M16.9 17.8 h.9 M16 18.4 Q15.6 19.8 16.4 20 M15 21.2 Q16 21.7 17 21.2"/>');
    }
    if (p.style === 'nature') out.push('<path class="up-leaf" d="M11.4 14.8 c-1.6 -1.8 -.6 -3.4 1.2 -2.6 c-.1 1.1 -.5 2 -1.2 2.6 Z M14.2 12.6 c-.8 -2.2 .6 -3.4 2 -2.2 c-.5 1 -1.1 1.7 -2 2.2 Z M17.8 12.6 c.8 -2.2 -.6 -3.4 -2 -2.2 c.5 1 1.1 1.7 2 2.2 Z M20.6 14.8 c1.6 -1.8 .6 -3.4 -1.2 -2.6 c.1 1.1 .5 2 1.2 2.6 Z"/>');
    else out.push(HATS[p.hat]);
    // the tool of its trade, held at its side
    out.push(drawLayers(p.fig, t.sigil, 'translate(19.4 17.4) scale(.52)'));
  } else {
    // a beast, an engine or a ship, drawn whole, with the realm's pennant on a staff behind it
    out.push('<path class="up-line" d="M5.4 33 V8.6"/><path class="a" d="M5.8 8.8 H11.4 L9.6 11 L11.4 13.2 H5.8 Z"/>');
    out.push(drawLayers(p.fig, t.sigil, `translate(5 ${p.terrain === 2 ? 8.4 : 10}) scale(.92)`));
  }
  // the school's mark over it: a crow and cracks for Death, ivy for Nature, a gilt rim for the Holy
  if (p.style === 'death') out.push('<path class="up-crow" d="M21.6 4.6 c1.4 -1.4 2.8 -1.1 3.3 0 c.6 -1.1 1.9 -1.4 3.3 0 c-1.3 -.6 -2.4 0 -3.3 1.1 c-.9 -1.1 -2 -1.6 -3.3 -1.1 Z"/><path class="up-crack" d="M2.6 20 l2 1.6 l-1 2 l1.6 1.8 M29.4 16 l-1.6 1.2 l.8 1.8"/>');
  if (p.style === 'nature') out.push('<path class="up-vine" d="M2.4 34 C4 29 1.8 24 3.6 19 C5 15 4 12 7 8 M29.6 34 C28 30 30.2 26 28.6 22"/><path class="up-leaf" d="M3.6 19 c-2.2 -.4 -2.4 -2.2 -.6 -2.6 c.7 .9 .9 1.8 .6 2.6 Z M5.6 11.4 c2 -.9 3.3 .4 2 1.6 c-.9 -.2 -1.6 -.7 -2 -1.6 Z M3 27 c2 -.6 2.9 .9 1.5 1.8 c-.7 -.4 -1.3 -.9 -1.5 -1.8 Z M28.6 22 c2 -.7 2.9 .7 1.5 1.8 c-.7 -.4 -1.3 -1.1 -1.5 -1.8 Z"/>');
  out.push(`<path class="up-frame${p.style === 'holy' ? ' gilt' : ''}" d="${NICHE}"/>`);
  return `<svg class="unit-portrait${p.style ? ` st-${p.style}` : ''}${cls ? ` ${cls}` : ''}" viewBox="0 0 32 36" style="--up-tint:${color};--up-sky:${p.sky};--up-land:${p.land};--up-skin:${p.skin};--up-hair:${p.hair}" aria-hidden="true">${out.join('')}</svg>`;
}
