// Wonder illustrations (start menu look): when your realm finishes a wonder, a large engraved plate of it fills the
// screen for a moment, and every city that holds a wonder carries a small gilt mark on the map. The plate is drawn
// from the wonder's name the way the buildings' pictures are: its kind (a tower, a colossus, a temple, a pyramid, a
// wall, gardens, a cathedral, an observatory ...) picks the monument, and the rest of the name picks the sky, the land,
// the light and the figures in front. Everything is in engraved ink: hatching for shade, ruled lines for the sky.
// A look only: nothing here changes play. Off: no plate, no mark, and the event page keeps its small miniature.
import type { Grid } from '../core/grid';
import type { PlayerView } from '../core/view';
import { esc } from './cards';
import { lookOn } from './looks';
import { reducedMotion } from './motion';

function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h; }
function rnd(seed: number) { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x6d2b79f5) >>> 0; s ^= s >>> 13; return (s >>> 0) / 4294967296; }; }
const f = (n: number) => n.toFixed(1);

export type Monument = 'tower' | 'colossus' | 'temple' | 'pyramid' | 'cathedral' | 'wall' | 'gardens' | 'observatory' | 'palace' | 'bridge' | 'obelisk' | 'stones' | 'bell';
/** The words of a wonder's name that pick its monument (checked from the end of the name). */
const KINDS: [Monument, RegExp][] = [
  ['tower', /\b(tower|lighthouse|pharos|beacon|spire|minaret|lantern|needle of light)\b/],
  ['colossus', /\b(colossus|statue|sphinx|idol|giant|guardian|effigy|titan|venus|liberty|christ)\b/],
  ['pyramid', /\b(pyramids?|ziggurat|tomb|mausoleum|barrow|mound|terrace of kings|teocalli)\b/],
  ['cathedral', /\b(cathedral|basilica|abbey|minster|church|chapel|sophia|hagia|dome of|duomo)\b/],
  ['temple', /\b(temple|parthenon|oracle|shrine|sanctuary|pantheon|fane|altar|mahabodhi|artemis|zeus)\b/],
  ['wall', /\b(wall|gate|rampart|bulwark|ramparts|great wall)\b/],
  ['gardens', /\b(gardens?|terraces|grove|orchard|park|eden|hanging)\b/],
  ['observatory', /\b(observatory|library|academy|university|archive|lyceum|museum|school|athenaeum|college|sankore)\b/],
  ['palace', /\b(palace|castle|citadel|fortress|forbidden|court|alhambra|kremlin|keep|hall)\b/],
  ['bridge', /\b(bridge|aqueduct|canal|causeway|arches|viaduct)\b/],
  ['obelisk', /\b(obelisk|column|pillar|needle|monolith|stele|totem)\b/],
  ['stones', /\b(stones|henge|stonehenge|circle|menhirs?|dolmen|cromlech)\b/],
  ['bell', /\b(bell|clock|carillon|gong|chime)\b/],
];
const ALL: Monument[] = ['tower', 'colossus', 'temple', 'pyramid', 'cathedral', 'wall', 'gardens', 'observatory', 'palace', 'bridge', 'obelisk', 'stones', 'bell'];
export function monumentOf(name: string): Monument {
  const n = name.toLowerCase();
  // the last word decides first ("Temple of the Bell" is a temple: the earliest match in the name wins)
  let best: Monument | null = null, at = Infinity;
  for (const [m, re] of KINDS) { const hit = re.exec(n); if (hit && hit.index < at) { best = m; at = hit.index; } }
  return best ?? ALL[hash(n) % ALL.length];
}

// ---------------------------------------------------------------- the engraving (320 × 200)
/** Hatching patterns for an engraving: light, shade, deep shade and ground. Ids carry a salt, so two plates on one page never share them. */
function defs(id: string): string {
  const p = (name: string, size: number, d: string, rot: number, w = 0.7) => `<pattern id="${id}-${name}" width="${size}" height="${size}" patternUnits="userSpaceOnUse" patternTransform="rotate(${rot})"><path d="${d}" stroke="#2a1d12" stroke-width="${w}" fill="none"/></pattern>`;
  return `<defs>${p('lt', 4, 'M0 2 H4', 45, 0.45)}${p('sh', 3, 'M0 1.5 H3', 45, 0.7)}${p('dk', 3, 'M0 1.5 H3 M1.5 0 V3', 30, 0.7)}${p('gr', 5, 'M0 2.5 H5', -12, 0.55)}${p('sea', 6, 'M0 3 Q1.5 2 3 3 T6 3', 0, 0.55)}</defs>`;
}
interface Ctx { id: string; r: () => number; color: string; out: string[] }
const lit = (c: Ctx) => `class="we-lit"`;
const shade = (c: Ctx, deep = false) => `fill="url(#${c.id}-${deep ? 'dk' : 'sh'})" class="we-sh"`;
const banner = (c: Ctx, x: number, y: number, h = 18) =>
  `<path class="we-l" d="M${f(x)} ${f(y)} V${f(y - h)}"/><path class="we-flag" style="fill:${c.color}" d="M${f(x)} ${f(y - h)} q6 -2 12 1 q-3 3 0 6 q-6 -3 -12 -1 Z"/>`;
const people = (c: Ctx, xs: number[], y: number) => xs.map(x => `<path class="we-fig" d="M${f(x)} ${f(y)} l1.2 -6 l-1 -3 a1.6 1.6 0 1 1 2.6 0 l-1 3 l1.2 6 Z"/>`).join('');
const birds = (c: Ctx, n: number) => Array.from({ length: n }, () => { const x = 30 + c.r() * 260, y = 18 + c.r() * 40, s = 2 + c.r() * 2.5; return `<path class="we-l thin" d="M${f(x - s)} ${f(y)} q${f(s / 2)} ${f(-s / 2)} ${f(s)} 0 q${f(s / 2)} ${f(-s / 2)} ${f(s)} 0"/>`; }).join('');

function sky(c: Ctx, dusk: boolean, sea: boolean): string {
  const lines: string[] = [];
  // ruled sky: more lines toward the horizon, as an engraver lays them; a break where the sun stands
  const sun = { x: 60 + c.r() * 200, y: 34 + c.r() * 20, r: 16 + c.r() * 8 };
  for (let y = 8; y < 130; y += Math.max(2.2, 7 - y / 24)) {
    const gap = Math.abs(y - sun.y) < sun.r + 6 ? Math.sqrt(Math.max(0, (sun.r + 6) ** 2 - (y - sun.y) ** 2)) : 0;
    if (gap) lines.push(`M6 ${f(y)} H${f(sun.x - gap)} M${f(sun.x + gap)} ${f(y)} H314`); else lines.push(`M6 ${f(y)} H314`);
  }
  const out = [`<rect class="we-paper" x="0" y="0" width="320" height="200"/>`, `<path class="we-sky${dusk ? ' dusk' : ''}" d="${lines.join(' ')}"/>`];
  out.push(`<g class="we-rays">${Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2; return `<path d="M${f(sun.x + Math.cos(a) * (sun.r + 2))} ${f(sun.y + Math.sin(a) * (sun.r + 2))} L${f(sun.x + Math.cos(a) * (sun.r + 7))} ${f(sun.y + Math.sin(a) * (sun.r + 7))}"/>`; }).join('')}</g>`);
  // clouds: paper shapes laid over the ruled sky, with a hatched underside
  for (let i = 0; i < 2; i++) {
    const x = 20 + c.r() * 230, y = 20 + c.r() * 36, w = 40 + c.r() * 30;
    out.push(`<path class="we-cloud" d="M${f(x)} ${f(y + 8)} q${f(w * 0.1)} -10 ${f(w * 0.25)} -5 q${f(w * 0.12)} -10 ${f(w * 0.3)} -2 q${f(w * 0.15)} -6 ${f(w * 0.3)} 2 q${f(w * 0.1)} 2 ${f(w * 0.15)} 5 Z"/><path class="we-l thin" d="M${f(x + 4)} ${f(y + 10)} H${f(x + w - 6)}"/>`);
  }
  // the far land, and the sea where the monument stands by water
  out.push(`<path fill="url(#${c.id}-lt)" class="we-far" d="M0 128 Q40 ${f(108 + c.r() * 8)} 90 120 T190 ${f(112 + c.r() * 10)} T320 120 V140 H0 Z"/>`);
  if (sea) out.push(`<rect fill="url(#${c.id}-sea)" x="0" y="132" width="320" height="30"/>`);
  return out.join('');
}
function ground(c: Ctx, y = 156): string {
  const tufts = Array.from({ length: 22 }, () => { const x = 6 + c.r() * 308, yy = y + 6 + c.r() * 34; return `M${f(x)} ${f(yy)} l-1.5 -4 M${f(x + 2)} ${f(yy)} l0 -5 M${f(x + 4)} ${f(yy)} l1.5 -4`; }).join(' ');
  return `<path fill="url(#${c.id}-gr)" class="we-ground" d="M0 ${y} Q80 ${y - 6} 160 ${y - 2} T320 ${y - 4} V200 H0 Z"/><path class="we-l" d="M0 ${y} Q80 ${y - 6} 160 ${y - 2} T320 ${y - 4}"/><path class="we-l thin" d="${tufts}"/>`;
}

const DRAW: Record<Monument, (c: Ctx) => string> = {
  tower: c => `<path ${lit(c)} d="M146 156 L150 52 H170 L174 156 Z"/><path ${shade(c)} d="M162 52 H170 L174 156 H162 Z"/>` +
    `<path ${lit(c)} d="M144 52 H176 V44 H144 Z"/><path ${lit(c)} d="M148 44 V30 H172 V44 Z"/><path class="we-gild" d="M153 42 V33 H167 V42 Z"/><path ${lit(c)} d="M146 30 L160 16 L174 30 Z"/>` +
    `<path class="we-l thin" d="M148 80 H172 M147 108 H173 M146 134 H174"/><path class="we-fire" d="M160 40 q-4 -4 0 -8 q4 4 0 8 Z"/>` +
    `<g class="we-beams"><path d="M176 37 L300 20 M176 40 L300 58 M144 37 L20 20 M144 40 L20 58"/></g>` +
    `<path ${lit(c)} d="M120 156 H200 V150 H120 Z"/>` + banner(c, 160, 16, 12),
  colossus: c => `<path ${lit(c)} d="M128 156 V140 H192 V156 Z"/><path ${shade(c)} d="M176 140 H192 V156 H176 Z"/>` +
    // a standing figure: legs apart, a raised arm holding a torch, a mantle
    `<path ${lit(c)} d="M144 140 L150 98 L146 70 Q148 56 160 54 Q172 56 174 70 L170 98 L176 140 H166 L161 104 H159 L154 140 Z"/>` +
    `<path ${shade(c)} d="M160 54 Q172 56 174 70 L170 98 L176 140 H166 L161 104 Z"/>` +
    `<circle ${lit(c)} cx="160" cy="45" r="8"/><path class="we-gild" d="M152 41 l2 -7 l3 5 l3 -7 l3 7 l3 -5 l2 7 Z"/>` +
    `<path ${lit(c)} d="M172 64 L188 30 L193 32 L178 68 Z"/><path class="we-fire" d="M190 30 q-5 -6 1 -12 q5 6 -1 12 Z"/>` +
    `<path ${lit(c)} d="M148 66 L136 92 L141 94 L152 72 Z"/><path class="we-l thin" d="M150 98 Q160 104 170 98 M152 80 Q160 84 168 80"/>`,
  temple: c => {
    const cols = Array.from({ length: 8 }, (_, i) => 104 + i * 16);
    return `<path ${lit(c)} d="M92 156 H228 V150 H96 V144 H224 V150 Z"/><path ${lit(c)} d="M96 144 H224 V138 H96 Z"/>` +
      cols.map(x => `<path ${lit(c)} d="M${x} 138 V82 H${x + 8} V138 Z"/><path ${shade(c)} d="M${x + 5} 138 V82 H${x + 8} V138 Z"/>`).join('') +
      `<path ${shade(c, true)} d="M112 82 H216 V138 H112 Z" opacity=".35"/>` +
      `<path ${lit(c)} d="M98 82 H222 V74 H98 Z"/><path ${lit(c)} d="M96 74 L160 46 L224 74 Z"/><path class="we-gild" d="M150 68 L160 56 L170 68 Z"/>` +
      `<path class="we-l thin" d="M100 78 H220"/>` + people(c, [70, 76, 246], 158) + banner(c, 160, 46, 12);
  },
  pyramid: c => `<path ${lit(c)} d="M70 156 L160 40 L250 156 Z"/><path ${shade(c)} d="M160 40 L250 156 H180 Z"/>` +
    `<path class="we-l thin" d="${Array.from({ length: 10 }, (_, i) => { const y = 52 + i * 10.4, half = (y - 40) * 90 / 116; return `M${f(160 - half)} ${f(y)} H${f(160 + half)}`; }).join(' ')}"/>` +
    `<path class="we-gild" d="M152 50 L160 40 L168 50 Z"/><path ${lit(c)} d="M154 156 V140 H166 V156 Z"/><path class="we-dark" d="M157 156 V144 H163 V156 Z"/>` +
    `<path ${lit(c)} d="M236 156 L262 122 L288 156 Z"/><path ${shade(c)} d="M262 122 L288 156 H268 Z"/>` + people(c, [96, 102, 108], 160),
  cathedral: c => `<path ${lit(c)} d="M112 156 V86 H208 V156 Z"/><path ${shade(c)} d="M190 86 H208 V156 H190 Z"/>` +
    `<path ${lit(c)} d="M100 156 V60 H124 V156 Z M196 156 V60 H220 V156 Z"/><path ${lit(c)} d="M98 60 L112 18 L126 60 Z M194 60 L208 18 L222 60 Z"/>` +
    `<path ${shade(c)} d="M112 18 L126 60 H112 Z M208 18 L222 60 H208 Z"/><path ${lit(c)} d="M112 86 L160 52 L208 86 Z"/>` +
    `<circle ${lit(c)} cx="160" cy="104" r="15"/><circle class="we-gild" cx="160" cy="104" r="5"/><path class="we-l thin" d="${Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; return `M${f(160 + Math.cos(a) * 5)} ${f(104 + Math.sin(a) * 5)} L${f(160 + Math.cos(a) * 15)} ${f(104 + Math.sin(a) * 15)}`; }).join(' ')}"/>` +
    `<path class="we-dark" d="M150 156 V136 Q160 124 170 136 V156 Z"/><path class="we-l thin" d="M106 76 V140 M118 76 V140 M202 76 V140 M214 76 V140"/>` +
    `<path class="we-gild" d="M110 18 h4 M112 16 v4 M206 18 h4 M208 16 v4"/>` + people(c, [140, 182, 188], 160),
  wall: c => {
    const d = 'M0 128 Q60 108 110 118 T210 104 T320 112';
    const merlons = Array.from({ length: 26 }, (_, i) => { const x = 4 + i * 12.2, y = 112 + Math.sin(i * 0.7) * 7 - (i > 12 ? 4 : 0); return `M${f(x)} ${f(y)} v-5 h5 v5`; }).join(' ');
    return `<path ${lit(c)} d="${d} V140 Q210 130 110 136 T0 146 Z"/><path ${shade(c)} d="M0 136 Q60 130 110 132 T210 124 T320 126 V140 Q210 130 110 136 T0 146 Z"/>` +
      `<path class="we-l thin" d="${merlons}"/>` +
      [50, 140, 236].map((x, i) => `<path ${lit(c)} d="M${x} ${118 - i * 6} V${82 - i * 6} H${x + 22} V${118 - i * 6} Z"/><path ${shade(c)} d="M${x + 14} ${118 - i * 6} V${82 - i * 6} H${x + 22} V${118 - i * 6} Z"/><path class="we-l thin" d="M${x} ${82 - i * 6} v-5 h5 v5 h6 v-5 h5 v5 h6 v-5"/>`).join('') +
      banner(c, 151, 70, 16);
  },
  gardens: c => {
    const tiers = [0, 1, 2, 3].map(i => { const w = 170 - i * 36, y = 156 - i * 24, x = 160 - w / 2; return `<path ${lit(c)} d="M${x} ${y} V${y - 22} H${x + w} V${y} Z"/><path ${shade(c)} d="M${x + w - 14} ${y} V${y - 22} H${x + w} V${y} Z"/><path class="we-dark" d="${Array.from({ length: Math.floor(w / 18) }, (_, k) => `M${x + 8 + k * 18} ${y} v-10 q4 -6 8 0 v10 Z`).join(' ')}"/>`; }).join('');
    const trees = Array.from({ length: 12 }, () => { const t = Math.floor(c.r() * 4), w = 170 - t * 36, x = 160 - w / 2 + 6 + c.r() * (w - 12), y = 156 - t * 24 - 22; return `<path class="we-l thin" d="M${f(x)} ${f(y)} v-6"/><circle fill="url(#${c.id}-dk)" class="we-leaf" cx="${f(x)}" cy="${f(y - 9)}" r="${f(4 + c.r() * 3)}"/>`; }).join('');
    const vines = Array.from({ length: 8 }, () => { const x = 82 + c.r() * 156, y = 116 + c.r() * 30; return `M${f(x)} ${f(y)} q2 6 -1 12 q3 3 0 8`; }).join(' ');
    return tiers + trees + `<path class="we-l thin" d="${vines}"/>` + people(c, [70, 250], 160);
  },
  observatory: c => `<path ${lit(c)} d="M100 156 V100 H220 V156 Z"/><path ${shade(c)} d="M196 100 H220 V156 H196 Z"/>` +
    Array.from({ length: 6 }, (_, i) => `<path class="we-dark" d="M${110 + i * 18} 146 V120 q4 -6 8 0 V146 Z"/>`).join('') +
    `<path ${lit(c)} d="M96 100 H224 V92 H96 Z"/><path ${lit(c)} d="M120 92 Q120 50 160 46 Q200 50 200 92 Z"/><path ${shade(c)} d="M160 46 Q200 50 200 92 H170 Z"/>` +
    `<path class="we-l thin" d="M136 92 Q136 60 160 54 M184 92 Q184 60 160 54"/><path ${lit(c)} d="M164 58 L214 28 L218 34 L168 64 Z"/><circle class="we-gild" cx="216" cy="31" r="3"/>` +
    `<g class="we-stars">${Array.from({ length: 6 }, () => { const x = 200 + c.r() * 100, y = 14 + c.r() * 30; return `<path d="M${f(x - 2.5)} ${f(y)} H${f(x + 2.5)} M${f(x)} ${f(y - 2.5)} V${f(y + 2.5)}"/>`; }).join('')}</g>` + people(c, [76, 84], 160),
  palace: c => `<path ${lit(c)} d="M70 156 V104 H250 V156 Z"/><path ${shade(c)} d="M226 104 H250 V156 H226 Z"/>` +
    `<path ${lit(c)} d="M128 104 V70 H192 V104 Z"/><path ${lit(c)} d="M124 70 Q160 30 196 70 Z"/><path ${shade(c)} d="M160 44 Q182 50 196 70 H164 Z"/><path class="we-gild" d="M158 44 h4 v-10 h-4 Z"/>` +
    [70, 230].map(x => `<path ${lit(c)} d="M${x} 104 V72 H${x + 20} V104 Z"/><path ${lit(c)} d="M${x - 2} 72 Q${x + 10} 50 ${x + 22} 72 Z"/>`).join('') +
    Array.from({ length: 8 }, (_, i) => `<path class="we-dark" d="M${92 + i * 18} 146 V126 q4 -6 8 0 V146 Z"/>`).join('') +
    `<path class="we-l thin" d="M70 116 H250"/>` + banner(c, 160, 34, 14) + people(c, [150, 156, 166], 162),
  bridge: c => `<rect fill="url(#${c.id}-sea)" x="0" y="140" width="320" height="22"/>` +
    `<path ${lit(c)} d="M10 100 H310 V116 H10 Z"/><path ${lit(c)} d="M10 116 ${Array.from({ length: 6 }, (_, i) => `H${30 + i * 50} V150 H${44 + i * 50} V136 Q${55 + i * 50} 124 ${66 + i * 50} 136 V150 H${80 + i * 50}`).join(' ')} V116 Z"/>` +
    `<path ${shade(c)} d="M10 112 H310 V116 H10 Z"/><path class="we-l thin" d="M10 96 H310 M10 100 V96 M60 100 V96 M110 100 V96 M160 100 V96 M210 100 V96 M260 100 V96 M310 100 V96"/>` + people(c, [120, 126, 212], 100) + banner(c, 160, 96, 14),
  obelisk: c => `<path ${lit(c)} d="M136 156 V146 H184 V156 Z"/><path ${lit(c)} d="M142 146 V138 H178 V146 Z"/>` +
    `<path ${lit(c)} d="M150 138 L154 40 L160 28 L166 40 L170 138 Z"/><path ${shade(c)} d="M160 28 L166 40 L170 138 H161 Z"/><path class="we-gild" d="M154 40 L160 28 L166 40 Z"/>` +
    `<path class="we-l thin" d="${Array.from({ length: 7 }, (_, i) => `M155 ${56 + i * 11} h3 m-1.5 -2 v4`).join(' ')}"/>` + people(c, [112, 118, 204], 160),
  stones: c => {
    const n = 7;
    return Array.from({ length: n }, (_, i) => { const a = Math.PI * (0.05 + 0.9 * i / (n - 1)), x = 160 - Math.cos(a) * 110, y = 148 - Math.sin(a) * 14, h = 44 + c.r() * 14; return `<path ${lit(c)} d="M${f(x - 9)} ${f(y)} L${f(x - 8)} ${f(y - h)} Q${f(x)} ${f(y - h - 4)} ${f(x + 8)} ${f(y - h)} L${f(x + 9)} ${f(y)} Z"/><path ${shade(c)} d="M${f(x + 2)} ${f(y)} L${f(x + 2)} ${f(y - h - 1)} Q${f(x + 6)} ${f(y - h - 1)} ${f(x + 8)} ${f(y - h)} L${f(x + 9)} ${f(y)} Z"/>`; }).join('') +
      `<path ${lit(c)} d="M136 96 H184 V88 H136 Z"/><path ${lit(c)} d="M140 140 V96 H150 V140 Z M170 140 V96 H180 V140 Z"/><path class="we-gild" d="M156 140 L160 134 L164 140 Z"/>` + people(c, [158, 162], 160);
  },
  bell: c => `<path ${lit(c)} d="M140 156 V44 H180 V156 Z"/><path ${shade(c)} d="M168 44 H180 V156 H168 Z"/>` +
    `<path ${lit(c)} d="M136 44 L160 14 L184 44 Z"/><path class="we-dark" d="M146 92 V60 Q160 48 174 60 V92 Z"/><path class="we-gild" d="M152 86 Q152 66 160 64 Q168 66 168 86 Z"/><circle class="we-dark" cx="160" cy="88" r="1.8"/>` +
    `<circle ${lit(c)} cx="160" cy="118" r="10"/><path class="we-l thin" d="M160 118 V111 M160 118 L165 121 M142 100 H178 M142 136 H178"/><path class="we-dark" d="M154 156 V144 Q160 138 166 144 V156 Z"/>` +
    `<path ${lit(c)} d="M100 156 V112 H134 V156 Z M186 156 V118 H222 V156 Z"/><path ${lit(c)} d="M98 112 L117 98 L136 112 Z M184 118 L204 104 L224 118 Z"/>` + banner(c, 160, 14, 10) + people(c, [72, 78], 160),
};

/** The engraved plate of a wonder, 320 × 200 (in the realm's colour where its banner flies). */
export function wonderEngraving(name: string, color = '#8c2b1e', salt = 0): string {
  const m = monumentOf(name), h = hash(name);
  const c: Ctx = { id: `we${(h ^ salt).toString(36)}`, r: rnd(h), color, out: [] };
  const sea = m === 'tower' || m === 'colossus' || m === 'bridge';
  const body = DRAW[m](c);
  const extra = birds(c, 3 + Math.floor(c.r() * 3));
  return `<svg class="wonder-engraving" viewBox="0 0 320 200" data-monument="${m}" aria-hidden="true">${defs(c.id)}${sky(c, false, sea)}${m === 'bridge' ? '' : ground(c)}${body}${m === 'bridge' ? ground(c, 172) : ''}${extra}` +
    `<rect class="we-frame" x="3" y="3" width="314" height="194"/><rect class="we-frame thin" x="7" y="7" width="306" height="186"/></svg>`;
}

// ---------------------------------------------------------------- the plate shown when your wonder is finished
const KEY = 'blackswan.wonderPlates';
const seen = new Map<string, Set<string>>();
function seenOf(k: string): Set<string> {
  if (seen.has(k)) return seen.get(k)!;
  let got: string[] = [];
  try { got = (typeof localStorage === 'undefined' ? {} : JSON.parse(localStorage.getItem(KEY) ?? '{}'))[k] ?? []; } catch { /* none kept */ }
  const s = new Set(got); seen.set(k, s); return s;
}
function keep(k: string, s: Set<string>) {
  if (typeof localStorage === 'undefined') return;
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, string[]>;
    delete all[k]; all[k] = [...s];
    const keys = Object.keys(all);
    for (const old of keys.slice(0, Math.max(0, keys.length - 8))) delete all[old];
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch { /* kept for this visit */ }
}
export interface WonderNews { name: string; city: string; realm: string; mine: boolean; turn: number; color: string }
/** Wonders raised as told by this view's news (everyone is told of every wonder). */
export function wondersRaised(v: PlayerView): WonderNews[] {
  const me = v.players[v.me];
  return v.events.flatMap(e => {
    const w = e.kind === 'building' ? /^(.*) raised a wonder: (.*), in (.*)\.$/.exec(e.text) : null;
    if (!w) return [];
    const [, realm, name, city] = w;
    const who = v.players.find(p => p.name === realm);
    return [{ name, city, realm, mine: realm === me?.name, turn: e.turn, color: who?.color ?? me?.color ?? '#8c2b1e' }];
  });
}
/** Your wonders finished since the last look, each once (Off: none). */
export function freshPlates(v: PlayerView): WonderNews[] {
  if (!lookOn('wonderArt', v)) return [];
  const k = `${v.seed}:${v.me}`, s = seenOf(k);
  const out = wondersRaised(v).filter(w => w.mine && !s.has(w.name));
  if (out.length) { for (const w of out) s.add(w.name); keep(k, s); }
  return out;
}

const queue: WonderNews[] = [];
/** The large plate over the map; tap anywhere to close it. It never ends a turn. */
export function showPlate(w: WonderNews) {
  if (document.querySelector('.wonder-plate')) { queue.push(w); return; }
  const el = document.createElement('div');
  el.className = `wonder-plate${reducedMotion() ? ' still' : ''}`;
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', `${w.name} is finished`);
  el.innerHTML = `<div class="wp-sheet"><div class="wp-kicker">A wonder of the age</div>${wonderEngraving(w.name, w.color)}
    <div class="wp-ribbon"><span>${esc(w.name)}</span></div>
    <p class="wp-text">Raised in ${esc(w.city)} by ${esc(w.realm)}, in turn ${w.turn}. Its name will stand in the chronicle as long as the world remembers.</p>
    <div class="wp-close">Tap to close</div></div>`;
  const close = () => { el.remove(); document.removeEventListener('keydown', key); const next = queue.shift(); if (next) showPlate(next); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); close(); } };
  el.onclick = close;
  document.addEventListener('keydown', key);
  (document.getElementById('app') ?? document.body).appendChild(el);
}
export function clearPlates() { queue.length = 0; document.querySelectorAll('.wonder-plate').forEach(n => n.remove()); }

// ---------------------------------------------------------------- the mark on the map
/** The cities in sight that hold a wonder, with how many (natural wonders are not raised, so they have no mark). */
export function wonderCities(v: PlayerView): { tile: number; count: number; color: string }[] {
  const raised = new Set((v.wonders ?? []).filter(w => w.city).map(w => w.id));
  const isWonder = (b: string) => (v.buildings[b]?.wonder && !v.buildings[b]?.natural) || raised.has(b);
  const onTiles = new Set((v.wonderTiles ?? []).map(w => w.id));
  return v.cities.filter(c => v.visible[c.tile]).map(c => ({ tile: c.tile, count: c.buildings.filter(b => isWonder(b) && !onTiles.has(b)).length, color: v.players[c.owner]?.color ?? '#6b4a2b' })).filter(x => x.count > 0);
}
/** A small gilt roundel with an inked obelisk, at the lower right of each city with a wonder; a number for more than one. */
export function drawWonderMarks(ctx: CanvasRenderingContext2D, g: Grid, v: PlayerView, unit: number, px: number) {
  const marks = wonderCities(v);
  const tileMarks = (v.wonderTiles ?? []).filter(w => v.visible[w.tile]);
  if (!marks.length && !tileMarks.length) return;
  ctx.save();
  const one = (x: number, y: number, r: number, color: string, count: number) => {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#f6ecd0'; ctx.fill();
    ctx.lineWidth = Math.max(1.4 * px, r * 0.2); ctx.strokeStyle = '#b8892a'; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, r * 0.8, 0, Math.PI * 2); ctx.lineWidth = Math.max(0.7 * px, r * 0.07); ctx.strokeStyle = color; ctx.stroke();
    // the obelisk, on its step
    ctx.beginPath();
    ctx.moveTo(x - r * 0.18, y + r * 0.5); ctx.lineTo(x - r * 0.12, y - r * 0.38); ctx.lineTo(x, y - r * 0.6); ctx.lineTo(x + r * 0.12, y - r * 0.38); ctx.lineTo(x + r * 0.18, y + r * 0.5); ctx.closePath();
    ctx.fillStyle = '#2a1d12'; ctx.fill();
    ctx.fillRect(x - r * 0.38, y + r * 0.46, r * 0.76, r * 0.14);
    ctx.beginPath(); ctx.moveTo(x - r * 0.12, y - r * 0.38); ctx.lineTo(x, y - r * 0.6); ctx.lineTo(x + r * 0.12, y - r * 0.38); ctx.closePath(); ctx.fillStyle = '#d6a93a'; ctx.fill();
    if (count > 1) {
      ctx.font = `bold ${r * 0.9}px Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 3 * px; ctx.strokeStyle = '#f6ecd0'; ctx.strokeText(String(count), x + r * 0.95, y - r * 0.75);
      ctx.fillStyle = '#2a1d12'; ctx.fillText(String(count), x + r * 0.95, y - r * 0.75);
    }
  };
  const r = Math.max(6 * px, unit * 0.19);
  for (const m of marks) { const c = g.center(m.tile); one(c.x + unit * 0.34, c.y + unit * 0.3, r, m.color, m.count); }
  for (const w of tileMarks) { const c = g.center(w.tile); one(c.x + unit * 0.28, c.y - unit * 0.22, r * 0.9, w.owner >= 0 ? v.players[w.owner]?.color ?? '#6b4a2b' : '#6b4a2b', 1); }
  ctx.restore();
}
