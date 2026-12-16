// Realm inks and heraldry (start menu, Map section): each realm's colour becomes an ink (vermilion, indigo, verdigris,
// murex, orpiment and madder) and each realm carries a heraldic banner made from the match seed, flown over its cities,
// on its units and beside its name in the diplomacy panel. A look only: Off keeps the realm colours and marks as before.
import type { PlayerView } from '../core/view';
import { PLAYER_COLORS } from '../gen/game';
import { esc } from './cards';
import { INK, seeded } from './ink';

/** The inks, one for each of the six realm colours (city-states keep theirs). */
export const REALM_INKS: { name: string; color: string }[] = [
  { name: 'Vermilion', color: '#c0381f' },
  { name: 'Indigo', color: '#2a3c8e' },
  { name: 'Verdigris', color: '#23806c' },
  { name: 'Murex', color: '#76286f' },
  { name: 'Orpiment', color: '#c28a0e' },
  { name: 'Madder', color: '#b03f63' },
];

/** The view with each realm in its ink. The view is copied; nothing in it but the colours changes. */
export function inkedView(v: PlayerView): PlayerView {
  return { ...v, players: v.players.map(p => { const k = PLAYER_COLORS.indexOf(p.color); return k >= 0 ? { ...p, color: REALM_INKS[k].color } : p; }) };
}

// ---------------------------------------------------------------- heraldry

const DIVISIONS = ['plain', 'perPale', 'perFess', 'perBend', 'chevron', 'quarterly', 'pale', 'fess', 'saltire', 'chief'] as const;
const CHARGES = ['star', 'cross', 'crescent', 'roundel', 'lozenge', 'tower', 'swan', 'sun'] as const;
export interface Arms { field: string; metal: string; division: (typeof DIVISIONS)[number]; charge: (typeof CHARGES)[number] }
const OR = '#d9b44a', ARGENT = '#f4eedc';

/** A realm's arms for a match: its ink for the field, gold or silver for the metal, and a division and a charge drawn
 *  from the seed so that no two realms of the match share both. */
export function armsOf(seed: number, id: number, color: string): Arms {
  const rng = seeded(seed + 0xa7a5);
  const divs = [...DIVISIONS], chs = [...CHARGES];
  for (let k = divs.length - 1; k > 0; k--) { const j = rng.int(k + 1); [divs[k], divs[j]] = [divs[j], divs[k]]; }
  for (let k = chs.length - 1; k > 0; k--) { const j = rng.int(k + 1); [chs[k], chs[j]] = [chs[j], chs[k]]; }
  const metalRoll = seeded(seed + id * 7919 + 0x0e7a).next();
  return { field: color, metal: metalRoll < 0.5 ? OR : ARGENT, division: divs[id % divs.length], charge: chs[(id * 3) % chs.length] };
}

/** The banner's cloth, in a 100 by 130 box: a square top with a swallowtail below. */
const CLOTH = 'M0 0 H100 V112 L74 130 L50 112 L26 130 L0 112 Z';
/** The shapes of the arms, as SVG paths in the same box: [path, which tincture]. */
function parts(a: Arms): [string, 'field' | 'metal'][] {
  const out: [string, 'field' | 'metal'][] = [[CLOTH, 'field']];
  const D: Record<Arms['division'], string> = {
    plain: '',
    perPale: 'M50 0 H100 V130 H50 Z',
    perFess: 'M0 60 H100 V130 H0 Z',
    perBend: 'M0 0 H100 V130 Z',
    chevron: 'M0 86 L50 44 L100 86 V108 L50 66 L0 108 Z',
    quarterly: 'M50 0 H100 V60 H50 Z M0 60 H50 V130 H0 Z',
    pale: 'M36 0 H64 V130 H36 Z',
    fess: 'M0 46 H100 V74 H0 Z',
    saltire: 'M0 0 L14 0 L50 46 L86 0 L100 0 L100 14 L60 60 L100 106 L100 130 L86 130 L50 74 L14 130 L0 130 L0 106 L40 60 L0 14 Z',
    chief: 'M0 0 H100 V30 H0 Z',
  };
  if (D[a.division]) out.push([D[a.division], 'metal']);
  return out;
}
/** The charge, centred at (50, 62) in the banner's box. */
function chargePath(c: Arms['charge']): string {
  switch (c) {
    case 'star': { let d = ''; for (let k = 0; k < 10; k++) { const r = k % 2 ? 9 : 22, a = -Math.PI / 2 + (k * Math.PI) / 5; d += `${k ? 'L' : 'M'}${(50 + Math.cos(a) * r).toFixed(1)} ${(62 + Math.sin(a) * r).toFixed(1)} `; } return d + 'Z'; }
    case 'cross': return 'M44 40 H56 V56 H72 V68 H56 V86 H44 V68 H28 V56 H44 Z';
    case 'crescent': return 'M50 40 A22 22 0 1 0 50 84 A17 17 0 1 1 50 40 Z';
    case 'roundel': return 'M50 42 A20 20 0 1 1 49.9 42 Z';
    case 'lozenge': return 'M50 38 L68 62 L50 86 L32 62 Z';
    case 'tower': return 'M34 86 V52 H38 V46 H44 V52 H47 V46 H53 V52 H56 V46 H62 V52 H66 V86 H56 V72 A6 6 0 0 0 44 72 V86 Z';
    case 'swan': return 'M30 74 C30 64 44 62 54 68 C56 58 52 50 54 44 C56 38 64 38 66 42 L72 42 L66 46 C62 46 60 52 62 60 C64 70 64 80 50 84 C40 86 32 82 30 74 Z';
    case 'sun': { let d = ''; for (let k = 0; k < 24; k++) { const r = k % 2 ? 14 : 23, a = (k * Math.PI) / 12; d += `${k ? 'L' : 'M'}${(50 + Math.cos(a) * r).toFixed(1)} ${(62 + Math.sin(a) * r).toFixed(1)} `; } return d + 'Z'; }
  }
}
/** The charge's tincture: metal on the field, or the field on metal where the division puts metal under it. */
function chargeOnMetal(a: Arms): boolean { return a.division === 'pale' || a.division === 'fess'; }

/** The banner as an inline SVG (for panels), `h` pixels tall. */
export function bannerSvg(a: Arms, h = 26, title = ''): string {
  const w = Math.round((h * 100) / 130), id = `bn${Math.floor(Math.random() * 1e9)}`;
  const tinct = (t: 'field' | 'metal') => (t === 'field' ? a.field : a.metal);
  const body = parts(a).map(([d, t]) => `<path d="${d}" fill="${tinct(t)}"/>`).join('');
  const charge = `<path d="${chargePath(a.charge)}" fill="${chargeOnMetal(a) ? a.field : a.metal}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`;
  return `<svg class="realm-banner" width="${w}" height="${h}" viewBox="-4 -4 108 138" aria-hidden="true"${title ? ` data-title="${esc(title)}"` : ''}><defs><clipPath id="${id}"><path d="${CLOTH}"/></clipPath></defs><g clip-path="url(#${id})">${body}${charge}</g><path d="${CLOTH}" fill="none" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/></svg>`;
}

const pathCache = new Map<string, Path2D>();
const P = (d: string) => { let p = pathCache.get(d); if (!p) { p = new Path2D(d); pathCache.set(d, p); } return p; };

/** The banner on the map: hung from a staff whose foot is at (x, y), the cloth `h` tall to the right of the staff.
 *  `wave` (Animated banners): the phase of a ripple that runs along the cloth from the staff to the fly, in radians;
 *  left out, the cloth hangs still, as before. `strips`: how finely the rippling cloth is cut (fewer on a phone). */
export function drawBanner(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, a: Arms, px: number, wave?: number, staff = true, strips = 10) {
  const k = h / 130, top = y - h * (staff ? 1.55 : 1);
  ctx.save();
  if (staff) {
    // the staff, with a gilt finial
    ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.2 * px, h * 0.06); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, top - h * 0.08); ctx.stroke();
    ctx.fillStyle = OR; ctx.beginPath(); ctx.arc(x, top - h * 0.1, h * 0.07, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = Math.max(0.6 * px, h * 0.02); ctx.stroke();
  }
  ctx.translate(x + (staff ? h * 0.03 : 0), top);
  ctx.scale(k, k);
  const outline = Math.max(4, (1.2 * px) / k);
  if (wave === undefined) { drawCloth(ctx, a, outline); ctx.restore(); return; }
  // Animated banners: the cloth is cut into upright strips, each lifted by a travelling wave that grows from nothing at
  // the staff to its fullest at the fly, and lit or shaded by its slope, so the cloth seems to ripple in the wind.
  // The cloth is painted once into a picture and the strips are cut from that, so no seam shows between them.
  const n = Math.max(3, strips), w = 100 / n;
  const t = ctx.getTransform?.(), img = t && clothPicture(a, outline, Math.hypot(t.a, t.b));
  const strip = (j: number, paint: (x0: number, x1: number) => void) => {
    // each strip is sheared to meet its neighbours, so the edges stay one unbroken line
    const x0 = j * w, x1 = x0 + w, m = (lift(x1, wave) - lift(x0, wave)) / w;
    ctx.save();
    ctx.beginPath(); ctx.rect(x0 - (img ? 0.6 : 0), -20, w + (img ? 1.2 : 0), 180); ctx.clip();
    ctx.transform(1, m, 0, 1, 0, lift(x0, wave) - m * x0);
    paint(x0, x1);
    ctx.restore();
  };
  if (img) for (let j = 0; j < n; j++) strip(j, () => ctx.drawImage(img.canvas, -img.pad, -img.pad, 100 + img.pad * 2, 130 + img.pad * 2));
  else for (let j = 0; j < n; j++) strip(j, () => drawCloth(ctx, a, outline));
  // the light on the folds, in a second pass so each strip's light meets the next one's
  for (let j = 0; j < n; j++) strip(j, (x0, x1) => {
    ctx.clip(P(CLOTH));
    const tone = (z: number) => { const l = sheen(z, wave); return l > 0 ? `rgba(255,255,255,${(0.16 * l).toFixed(3)})` : `rgba(0,0,0,${(-0.2 * l).toFixed(3)})`; };
    const g = ctx.createLinearGradient(x0, 0, x1, 0);
    g.addColorStop(0, tone(x0)); g.addColorStop(1, tone(x1));
    ctx.fillStyle = g; ctx.fillRect(x0, 0, x1 - x0, 130);
  });
  ctx.restore();
}

/** Pictures of banner cloths, by arms and size on screen, so a rippling banner is painted once and cut into strips. */
const clothPictures = new Map<string, { canvas: HTMLCanvasElement; pad: number }>();
function clothPicture(a: Arms, outline: number, perUnit: number): { canvas: HTMLCanvasElement; pad: number } | undefined {
  if (typeof document === 'undefined' || !(perUnit > 0)) return undefined;
  const scale = Math.max(0.05, Math.ceil(perUnit * 20) / 20), pad = Math.ceil(outline);
  const key = `${a.field}|${a.metal}|${a.division}|${a.charge}|${scale}|${outline.toFixed(2)}`;
  let pic = clothPictures.get(key);
  if (!pic) {
    if (clothPictures.size > 48) clothPictures.clear();
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil((100 + pad * 2) * scale); canvas.height = Math.ceil((130 + pad * 2) * scale);
    const c = canvas.getContext('2d');
    if (!c) return undefined;
    c.scale(canvas.width / (100 + pad * 2), canvas.height / (130 + pad * 2)); c.translate(pad, pad);
    drawCloth(c, a, outline);
    pic = { canvas, pad };
    clothPictures.set(key, pic);
  }
  return pic;
}

/** How far the rippling cloth is lifted at `z` (0 at the staff, 100 at the fly), in the banner's units. */
const lift = (z: number, wave: number) => Math.sin((z / 100) * Math.PI * 2.2 - wave) * 9 * (z / 100);

/** How the rippling cloth catches the light at `z`: from -1 (in shadow) to 1 (lit), none at the staff. */
const sheen = (z: number, wave: number) => Math.cos((z / 100) * Math.PI * 2.2 - wave) * (z / 100);

/** The cloth with its arms, its fold shading and its ink edge, in the 100 by 130 box. */
function drawCloth(ctx: CanvasRenderingContext2D, a: Arms, outline: number) {
  ctx.save();
  ctx.clip(P(CLOTH));
  for (const [d, t] of parts(a)) { ctx.fillStyle = t === 'field' ? a.field : a.metal; ctx.fill(P(d)); }
  const ch = P(chargePath(a.charge));
  ctx.fillStyle = chargeOnMetal(a) ? a.field : a.metal; ctx.fill(ch);
  ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.stroke(ch);
  // a soft fold shading across the cloth
  const fold = ctx.createLinearGradient(0, 0, 100, 0);
  fold.addColorStop(0, 'rgba(255,255,255,0.10)'); fold.addColorStop(0.45, 'rgba(0,0,0,0)'); fold.addColorStop(0.7, 'rgba(0,0,0,0.12)'); fold.addColorStop(1, 'rgba(255,255,255,0.06)');
  ctx.fillStyle = fold; ctx.fillRect(0, 0, 100, 130);
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = outline; ctx.lineJoin = 'round'; ctx.stroke(P(CLOTH));
}
