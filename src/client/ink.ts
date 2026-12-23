// Cartographer's ink drawing primitives (canvas + SVG). Everything is seeded, so it looks hand-drawn
// but never flickers between frames.
import { Rng } from '../core/rng';
import type { Terrain } from '../core/types';
import type { MapResourceId } from '../core/mech/mapResources';
import type { TokenFig } from './tokens';

export const INK = '#2a1d12';
export const SEPIA = '#6b4a2b';
export const PAPER = '#eadcb8';
export const PAPER_LIGHT = '#f3e9cf';
export const WATER_INK = '#24406b';

export const TERRAIN_FILL: Record<Terrain, string> = {
  water: '#c9d3c6', plains: '#e6d8b0', forest: '#d9d4ab', hills: '#e0cfa2', mountains: '#dccaa0', desert: '#efdcab',
};

/** Kinds of land: a fill for each (the terrain's glyph is drawn over it). */
export const LAND_FILL: Record<string, string> = {
  grassland: '#d3ddae', plains: '#e6d8b0', tundra: '#dcd8c6', snow: '#f1efe8', marsh: '#c9d2b2', forest: '#d9d4ab', jungle: '#c3d29f',
  hills: '#e0cfa2', mountains: '#dccaa0', desert: '#efdcab', floodplain: '#e4dc9e', oasis: '#d6dfa8', coast: '#c9d3c6', ocean: '#b3c4be',
};

type P = { x: number; y: number };

export function seeded(n: number): Rng { return new Rng((n * 2654435761) >>> 0); }

/** Hand-drawn-looking polygon: each edge is a slightly bowed quadratic curve. */
export function roughPolygon(ctx: CanvasRenderingContext2D, pts: P[], rng: Rng, wobble: number) {
  ctx.beginPath();
  const j = (v: number) => v + (rng.next() - 0.5) * wobble;
  const first = { x: j(pts[0].x), y: j(pts[0].y) };
  ctx.moveTo(first.x, first.y);
  let prev = first;
  for (let i = 1; i <= pts.length; i++) {
    const q = i === pts.length ? first : { x: j(pts[i].x), y: j(pts[i].y) };
    const mx = (prev.x + q.x) / 2 + (rng.next() - 0.5) * wobble * 1.5;
    const my = (prev.y + q.y) / 2 + (rng.next() - 0.5) * wobble * 1.5;
    ctx.quadraticCurveTo(mx, my, q.x, q.y);
    prev = q;
  }
  ctx.closePath();
}

export function roughLine(ctx: CanvasRenderingContext2D, a: P, b: P, rng: Rng, wobble: number) {
  ctx.moveTo(a.x, a.y);
  ctx.quadraticCurveTo((a.x + b.x) / 2 + (rng.next() - 0.5) * wobble, (a.y + b.y) / 2 + (rng.next() - 0.5) * wobble, b.x, b.y);
}

/** Paper texture, generated once. */
/** mist: the paper of the Mist colours look (a cool grey with slate blotches). */
export function makePaper(w: number, h: number, mist = false): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = mist ? '#e8e5dc' : PAPER;
  ctx.fillRect(0, 0, w, h);
  const rng = seeded(7);
  const blot = mist ? '78,96,120' : '140,100,50';
  // blotches
  for (let i = 0; i < 60; i++) {
    const x = rng.next() * w, y = rng.next() * h, r = 40 + rng.next() * 160;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${blot},${0.03 + rng.next() * 0.05})`);
    g.addColorStop(1, `rgba(${blot},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // specks
  const img = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rng.next() - 0.5) * 18;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += mist ? n : n * 0.8;
  }
  ctx.putImageData(img, 0, 0);
  // vignette
  const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
  const vig = mist ? '24,30,40' : '58,36,16';
  v.addColorStop(0, `rgba(${vig},0)`);
  v.addColorStop(1, `rgba(${vig},0.35)`);
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
  return c;
}

/** Terrain glyphs at center c with tile scale s (px for a "radius 1" tile). */
export function drawTerrainGlyph(ctx: CanvasRenderingContext2D, t: Terrain, c: P, s: number, rng: Rng) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const lw = Math.max(0.7, s * 0.028);
  const spread = s * 0.55;
  switch (t) {
    case 'forest': {
      const n = s > 25 ? 5 : 3;
      for (let i = 0; i < n; i++) {
        const x = c.x + (rng.next() - 0.5) * spread * 1.3, y = c.y + (rng.next() - 0.5) * spread;
        const h = s * 0.22;
        ctx.beginPath();
        ctx.moveTo(x, y + h * 0.9); ctx.lineTo(x, y + h * 0.2);
        ctx.strokeStyle = INK; ctx.lineWidth = lw; ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x - h * 0.55, y + h * 0.3);
        ctx.quadraticCurveTo(x - h * 0.65, y - h * 0.7, x, y - h * 0.9);
        ctx.quadraticCurveTo(x + h * 0.65, y - h * 0.7, x + h * 0.55, y + h * 0.3);
        ctx.closePath();
        ctx.fillStyle = '#a9b08a'; ctx.fill(); ctx.stroke();
      }
      break;
    }
    case 'hills': {
      for (let i = 0; i < 3; i++) {
        const x = c.x + (i - 1) * s * 0.4 + (rng.next() - 0.5) * s * 0.1, y = c.y + (rng.next() - 0.5) * s * 0.3;
        const w = s * 0.25;
        ctx.beginPath();
        ctx.moveTo(x - w, y + w * 0.45);
        ctx.quadraticCurveTo(x, y - w * 0.8, x + w, y + w * 0.45);
        ctx.moveTo(x - w * 0.3, y + w * 0.1); ctx.lineTo(x + w * 0.1, y + w * 0.35);
        ctx.strokeStyle = INK; ctx.lineWidth = lw * 1.1; ctx.stroke();
      }
      break;
    }
    case 'mountains': {
      for (let i = 0; i < 2; i++) {
        const x = c.x + (i ? s * 0.25 : -s * 0.2), y = c.y + (i ? s * 0.12 : -s * 0.05);
        const h = s * (i ? 0.42 : 0.55), w = s * 0.3;
        ctx.beginPath();
        ctx.moveTo(x - w, y + h * 0.45); ctx.lineTo(x, y - h * 0.55); ctx.lineTo(x + w, y + h * 0.45);
        ctx.fillStyle = '#d8c9a3'; ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = lw * 1.2; ctx.stroke();
        // hatching on the shadow side
        ctx.beginPath();
        for (let k = 1; k < 5; k++) {
          const f = k / 5;
          ctx.moveTo(x + w * f * 0.2, y - h * 0.55 + h * f * 0.9);
          ctx.lineTo(x + w * f * 0.9, y + h * 0.4);
        }
        ctx.lineWidth = lw * 0.6; ctx.globalAlpha = 0.6; ctx.stroke(); ctx.globalAlpha = 1;
      }
      break;
    }
    case 'water': {
      ctx.strokeStyle = WATER_INK; ctx.lineWidth = lw; ctx.globalAlpha = 0.7;
      for (let i = 0; i < 3; i++) {
        const y = c.y - s * 0.22 + i * s * 0.22, x = c.x - s * 0.36 + (rng.next() - 0.5) * s * 0.1;
        const w = s * 0.12;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let k = 0; k < 3; k++) { ctx.quadraticCurveTo(x + w * (k * 2 + 0.5), y - w * 0.7, x + w * (k * 2 + 1), y); ctx.quadraticCurveTo(x + w * (k * 2 + 1.5), y + w * 0.7, x + w * (k * 2 + 2), y); }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      break;
    }
    case 'plains': {
      ctx.strokeStyle = SEPIA; ctx.lineWidth = lw * 0.85;
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const x = c.x + (rng.next() - 0.5) * spread * 1.4, y = c.y + (rng.next() - 0.5) * spread * 1.1;
        const h = s * 0.1;
        ctx.moveTo(x - h * 0.3, y); ctx.lineTo(x - h * 0.6, y - h);
        ctx.moveTo(x, y); ctx.lineTo(x, y - h * 1.1);
        ctx.moveTo(x + h * 0.3, y); ctx.lineTo(x + h * 0.5, y - h);
      }
      ctx.stroke();
      break;
    }
    case 'desert': {
      ctx.fillStyle = SEPIA; ctx.globalAlpha = 0.7;
      for (let i = 0; i < 22; i++) {
        ctx.beginPath();
        ctx.arc(c.x + (rng.next() - 0.5) * spread * 1.6, c.y + (rng.next() - 0.5) * spread * 1.3, Math.max(0.5, s * 0.018 * (1 + rng.next())), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      break;
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------- sigils

import type { UnitClass } from '../core/view';
import { lookupUnitIcon, type UnitIcon } from '../core/unitIcons';
export type { UnitClass };

export interface SigilSpec { blades: number; rings: number; chevrons: number; core: number; icon?: UnitIcon; ponder: boolean; settler: boolean; naval: boolean; cls: UnitClass;
  /** Unit tokens (start menu look): a drawn figure in place of the core mark, and its school's ring */
  token?: TokenFig }
/** The seal's paper: token figures cut their details out in it. */
const SEAL_PAPER = '#f4ead0';

export function sigilSpec(t: { attack: ({ value: number } | null)[]; defense: ({ value: number } | null)[]; movement: number; sigil: number; icon?: UnitIcon; ponderPower: number; canFound: boolean; canWork?: boolean; domain?: string; cls?: UnitClass }): SigilSpec {
  const mean = (d: ({ value: number } | null)[]) => { const k = d.filter(Boolean) as { value: number }[]; return k.length ? k.reduce((s, f) => s + f.value, 0) / k.length : 3; };
  return {
    blades: Math.max(0, Math.min(7, Math.round(mean(t.attack) - 1))),
    rings: Math.max(1, Math.min(3, Math.round(mean(t.defense) / 2))),
    chevrons: Math.min(4, t.movement),
    core: t.sigil,
    icon: t.icon,
    ponder: t.ponderPower > 0,
    settler: t.canFound,
    naval: t.domain === 'water',
    cls: t.cls ?? (t.canFound || t.canWork ? 'civilian' : t.domain === 'water' ? 'naval' : 'melee'),
  };
}

/** Each unit class's token outline, in unit coords (radius about 1, centred on 0,0); SVG path data. Civilians keep the round seal. */
export const CLASS_OUTLINE: Record<UnitClass, string | null> = {
  civilian: null,
  // a heater shield
  melee: 'M-0.92,-0.9 L0.92,-0.9 L0.92,0.05 Q0.92,0.72 0,1.12 Q-0.92,0.72 -0.92,0.05 Z',
  // a diamond, like an arrowhead seen point-on
  ranged: 'M0,-1.22 L1.12,0 L0,1.22 L-1.12,0 Z',
  // a pennant-shaped triangle, point up
  mounted: 'M0,-1.3 L1.16,0.72 L-1.16,0.72 Z',
  // a squat tower with battlements
  siege: 'M-0.95,-0.95 L-0.57,-0.95 L-0.57,-0.68 L-0.19,-0.68 L-0.19,-0.95 L0.19,-0.95 L0.19,-0.68 L0.57,-0.68 L0.57,-0.95 L0.95,-0.95 L0.95,0.9 L-0.95,0.9 Z',
  // a wide hexagon, like a plated hull
  armor: 'M-1.2,0 L-0.62,-0.88 L0.62,-0.88 L1.2,0 L0.62,0.88 L-0.62,0.88 Z',
  // an open eye
  recon: 'M-1.3,0 Q0,-1.4 1.3,0 Q0,1.4 -1.3,0 Z',
  // a ship's hull
  naval: 'M-1.25,-0.55 L1.25,-0.55 Q1.05,0.78 0,0.9 Q-1.05,0.78 -1.25,-0.55 Z',
};

/** Names of the classes, for cards and keys. */
export const CLASS_NAME: Record<UnitClass, string> = {
  melee: 'foot', ranged: 'ranged', mounted: 'mounted', siege: 'siege', armor: 'armour', recon: 'scout', naval: 'naval', civilian: 'civilian',
};

/** Core mark: a small generated glyph from 2-3 strokes, in unit coords (-1..1). Returns SVG path data. */
export function corePath(seed: number): string {
  const rng = seeded(seed);
  const parts: string[] = [];
  const pick = rng.int(6);
  const f = (v: number) => v.toFixed(2);
  if (pick === 0) parts.push(`M-0.6,0.5 L0,-0.6 L0.6,0.5 M-0.35,0.1 L0.35,0.1`);
  if (pick === 1) parts.push(`M-0.55,0 A0.55,0.55 0 1,1 0.55,0`, `M0,-0.6 L0,0.6`);
  if (pick === 2) parts.push(`M-0.5,-0.5 L0.5,0.5 M0.5,-0.5 L-0.5,0.5`);
  if (pick === 3) parts.push(`M-0.6,0.3 Q0,-0.8 0.6,0.3`, `M0,-0.25 L0,0.6`);
  if (pick === 4) parts.push(`M0,-0.6 L0.55,0 L0,0.6 L-0.55,0 Z`);
  if (pick === 5) parts.push(`M-0.6,-0.3 L0.6,-0.3 M-0.4,0.15 L0.4,0.15 M0,-0.6 L0,0.6`);
  // a seeded flourish
  const a = rng.next() * Math.PI * 2;
  if (rng.chance(0.6)) parts.push(`M${f(Math.cos(a) * 0.2)},${f(Math.sin(a) * 0.2)} L${f(Math.cos(a) * 0.62)},${f(Math.sin(a) * 0.62)}`);
  if (rng.chance(0.4)) parts.push(`M${f(-0.18)},${f(0.6)} A0.18,0.18 0 1,0 ${f(0.18)},${f(0.6)}`);
  return parts.join(' ');
}

const pathCache = new Map<string, Path2D>();
const emblemCache = new Map<string, string>();
function emblemPath(spec: SigilSpec) {
  if (!spec.icon) return undefined;
  const key = `${spec.icon}:${spec.core}`;
  const cached = emblemCache.get(key);
  if (cached) return cached;
  const d = lookupUnitIcon(spec.icon, spec.core)?.path;
  if (d) {
    if (emblemCache.size >= 1024) emblemCache.clear();
    emblemCache.set(key, d);
  }
  return d;
}
function path2d(d: string): Path2D {
  let p = pathCache.get(d);
  if (!p) { p = new Path2D(d); pathCache.set(d, p); }
  return p;
}

export function drawSigil(ctx: CanvasRenderingContext2D, c: P, r: number, spec: SigilSpec, color: string, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(c.x, c.y);
  // blades
  for (let i = 0; i < spec.blades; i++) {
    const a = -Math.PI / 2 + (i / Math.max(1, spec.blades)) * Math.PI * 2;
    const x1 = Math.cos(a) * r, y1 = Math.sin(a) * r, x2 = Math.cos(a) * r * 1.5, y2 = Math.sin(a) * r * 1.5;
    const px = Math.cos(a + Math.PI / 2) * r * 0.18, py = Math.sin(a + Math.PI / 2) * r * 0.18;
    ctx.beginPath(); ctx.moveTo(x1 + px, y1 + py); ctx.lineTo(x2, y2); ctx.lineTo(x1 - px, y1 - py); ctx.closePath();
    ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = r * 0.05; ctx.stroke();
  }
  // seal: its outline is the unit's class
  const outline = CLASS_OUTLINE[spec.cls];
  const shape = (k: number, fill: string | null, stroke: string, lw: number) => {
    if (!outline) { ctx.beginPath(); ctx.arc(0, 0, r * k, 0, Math.PI * 2); if (fill) { ctx.fillStyle = fill; ctx.fill(); } ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); return; }
    ctx.save(); ctx.scale(r * k, r * k); ctx.lineJoin = 'round';
    const p = path2d(outline);
    if (fill) { ctx.fillStyle = fill; ctx.fill(p); }
    ctx.strokeStyle = stroke; ctx.lineWidth = lw / (r * k); ctx.stroke(p);
    ctx.restore();
  };
  // a thin ink edge outside the realm's colour, so the shape holds on any terrain
  if (outline) shape(1, null, INK, r * 0.2);
  shape(1, '#f4ead0', color, r * 0.12);
  for (let i = 0; i < spec.rings; i++) {
    ctx.globalAlpha = alpha * 0.8; shape(0.8 - i * 0.16, null, color, r * 0.05); ctx.globalAlpha = alpha;
  }
  // Unit tokens: the school's ring just inside the edge
  if (spec.token?.school) shape(0.9, null, spec.token.school, r * 0.14);
  // core
  ctx.save();
  const k = r * 0.48;
  ctx.scale(k, k);
  ctx.strokeStyle = INK; ctx.lineWidth = 0.22; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const icon = emblemPath(spec);
  if (spec.token) {
    // Unit tokens: the figure, a little larger than an emblem, its details cut out in the seal's paper
    ctx.save(); ctx.scale(0.112, 0.112); ctx.translate(-12, -12.4);
    for (const l of spec.token.layers) { ctx.fillStyle = l.paper ? SEAL_PAPER : INK; ctx.fill(path2d(l.d), l.evenodd ? 'evenodd' : 'nonzero'); }
    ctx.restore();
  } else if (icon) {
    ctx.save(); ctx.scale(0.1, 0.1); ctx.translate(-12, -12);
    ctx.fillStyle = INK; ctx.fill(path2d(icon), 'evenodd'); ctx.restore();
  } else if (spec.settler) {
    ctx.stroke(path2d('M-0.6,0.5 L-0.6,-0.1 L0,-0.6 L0.6,-0.1 L0.6,0.5 Z M-0.15,0.5 L-0.15,0.1 L0.15,0.1 L0.15,0.5'));
  } else ctx.stroke(path2d(corePath(spec.core)));
  if (spec.ponder) { ctx.beginPath(); ctx.arc(0.62, -0.62, 0.16, 0, Math.PI * 2); ctx.fillStyle = INK; ctx.fill(); }
  ctx.restore();
  if (spec.naval) {
    // a ship: waves beneath the seal
    ctx.beginPath();
    for (let w = 0; w < 2; w++) {
      const y = r * (0.98 + w * 0.2);
      ctx.moveTo(-r * 1.1, y);
      for (let k = 0; k < 4; k++) ctx.quadraticCurveTo(-r * 1.1 + (k + 0.5) * r * 0.55, y - r * 0.16 * (k % 2 ? -1 : 1), -r * 1.1 + (k + 1) * r * 0.55, y);
    }
    ctx.strokeStyle = WATER_INK; ctx.lineWidth = r * 0.08; ctx.stroke();
  }
  // chevrons (movement)
  ctx.beginPath();
  for (let i = 0; i < spec.chevrons; i++) {
    const y = r * (spec.naval ? 1.45 : 1.22) + i * r * 0.22;
    ctx.moveTo(-r * 0.28, y); ctx.lineTo(0, y + r * 0.18); ctx.lineTo(r * 0.28, y);
  }
  ctx.strokeStyle = INK; ctx.lineWidth = r * 0.08; ctx.stroke();
  ctx.restore();
}

export function sigilSVG(spec: SigilSpec, color: string, size = 56): string {
  const r = 12, cx = 28, cy = 24;
  const out: string[] = [`<svg width="${size}" height="${size}" viewBox="0 0 56 56" xmlns="http://www.w3.org/2000/svg">`];
  for (let i = 0; i < spec.blades; i++) {
    const a = -Math.PI / 2 + (i / Math.max(1, spec.blades)) * Math.PI * 2;
    const x1 = cx + Math.cos(a) * r, y1 = cy + Math.sin(a) * r, x2 = cx + Math.cos(a) * r * 1.5, y2 = cy + Math.sin(a) * r * 1.5;
    const px = Math.cos(a + Math.PI / 2) * r * 0.18, py = Math.sin(a + Math.PI / 2) * r * 0.18;
    out.push(`<path d="M${x1 + px},${y1 + py} L${x2},${y2} L${x1 - px},${y1 - py} Z" fill="${color}" stroke="${INK}" stroke-width="0.6"/>`);
  }
  const outline = CLASS_OUTLINE[spec.cls];
  const shape = (k: number, attrs: string) => outline
    ? `<path transform="translate(${cx},${cy}) scale(${r * k})" d="${outline}" vector-effect="non-scaling-stroke" stroke-linejoin="round" ${attrs}/>`
    : `<circle cx="${cx}" cy="${cy}" r="${r * k}" ${attrs}/>`;
  if (outline) out.push(shape(1, `fill="none" stroke="${INK}" stroke-width="2.6"`));
  out.push(shape(1, `fill="#f4ead0" stroke="${color}" stroke-width="1.6"`));
  for (let i = 0; i < spec.rings; i++) out.push(shape(0.8 - i * 0.16, `fill="none" stroke="${color}" stroke-width="0.7" opacity="0.8"`));
  if (spec.token?.school) out.push(shape(0.9, `fill="none" stroke="${spec.token.school}" stroke-width="1.7"`));
  const d = spec.settler ? 'M-0.6,0.5 L-0.6,-0.1 L0,-0.6 L0.6,-0.1 L0.6,0.5 Z M-0.15,0.5 L-0.15,0.1 L0.15,0.1 L0.15,0.5' : corePath(spec.core);
  const icon = emblemPath(spec);
  const core = spec.token ? `<g transform="scale(.112) translate(-12 -12.4)">${spec.token.layers.map(l => `<path d="${l.d}" fill="${l.paper ? SEAL_PAPER : INK}"${l.evenodd ? ' fill-rule="evenodd"' : ''}/>`).join('')}</g>`
    : icon ? `<path transform="scale(.1) translate(-12 -12)" d="${icon}" fill="${INK}" fill-rule="evenodd"/>`
    : `<path d="${d}" fill="none" stroke="${INK}" stroke-width="0.32" stroke-linecap="round" stroke-linejoin="round"/>`;
  out.push(`<g transform="translate(${cx},${cy}) scale(${r * 0.48})">${core}${spec.ponder ? '<circle cx="0.62" cy="-0.62" r="0.16" fill="' + INK + '"/>' : ''}</g>`);
  if (spec.naval) for (let w = 0; w < 2; w++) { const y = cy + r * (0.98 + w * 0.2); let d = `M${cx - r * 1.1},${y}`; for (let k = 0; k < 4; k++) d += ` Q${cx - r * 1.1 + (k + 0.5) * r * 0.55},${y - r * 0.16 * (k % 2 ? -1 : 1)} ${cx - r * 1.1 + (k + 1) * r * 0.55},${y}`; out.push(`<path d="${d}" fill="none" stroke="${WATER_INK}" stroke-width="1"/>`); }
  for (let i = 0; i < spec.chevrons; i++) { const y = cy + r * (spec.naval ? 1.45 : 1.22) + i * r * 0.22; out.push(`<path d="M${cx - r * 0.28},${y} L${cx},${y + r * 0.18} L${cx + r * 0.28},${y}" fill="none" stroke="${INK}" stroke-width="1"/>`); }
  out.push('</svg>');
  return out.join('');
}

// ---------------------------------------------------------------- dice faces (DOM/SVG)

const EFFECT_MARKS: Record<string, string> = {
  retreat: 'M5,-6 L-4,0 L5,6 M-4,0 L7,0',
  push: 'M-7,0 L7,0 M3,-4 L7,0 L3,4 M-3,-4 L-7,0 L-3,4',
  shield: 'M0,-7 L6,-4 L5,3 L0,7 L-5,3 L-6,-4 Z',
  captureInstead: 'M-6,-2 A3,3 0 1,1 0,-2 M0,2 A3,3 0 1,0 6,2 M-2,0 L2,0',
  reveal: 'M-7,0 Q0,-7 7,0 Q0,7 -7,0 M0,0 m-1.6,0 a1.6,1.6 0 1,0 3.2,0 a1.6,1.6 0 1,0 -3.2,0',
  ponderBoost: 'M0,0 m-1,0 a1,1 0 1,1 2,0 a3,3 0 1,1 -5,0 a5,5 0 1,1 9,0',
  produce: 'M0,-6 L5,0 L0,6 L-5,0 Z',
  improveFace: 'M-5,3 L0,-3 L5,3',
  removeLowestFace: 'M-5,-3 L0,3 L5,-3',
  truce: 'M-6,5 Q0,-8 6,5 M-3,1 L-6,-2 M3,1 L6,-2',
  movement: 'M-6,4 L0,-2 L6,4 M-6,0 L0,-6 L6,0',
  addFace: 'M-5,0 L5,0 M0,-5 L0,5',
  cityRadius: 'M0,0 m-6,0 a6,6 0 1,0 12,0 a6,6 0 1,0 -12,0',
  cityDefense: 'M-6,6 L-6,-3 L-3,-3 L-3,-6 L3,-6 L3,-3 L6,-3 L6,6 Z',
  ponderPower: 'M0,-6 L0,6 M-5,-3 L5,3 M5,-3 L-5,3',
  reroll: 'M-5,-2 A5,5 0 1,1 -2,5 M-5,-2 L-6,-6 M-5,-2 L-1,-3',
  explode: 'M0,-7 L1.5,-2 L7,-2 L2.5,1 L4,7 L0,3.5 L-4,7 L-2.5,1 L-7,-2 L-1.5,-2 Z',
  curseFace: 'M-5,-5 L5,5 M5,-5 L-5,5',
  mirror: 'M0,-7 L0,7 M-6,-3 L-2,0 L-6,3 M6,-3 L2,0 L6,3',
  stealFace: 'M-6,0 L4,0 M0,-4 L4,0 L0,4 M6,-5 L6,5',
  teleport: 'M0,0 m-2,0 a2,2 0 1,1 4,0 a4,4 0 1,1 -7,0 a6,6 0 1,1 11,0',
  phase: 'M-7,0 L7,0 M3,-4 L7,0 L3,4 M-3,-6 L-3,6',
  split: 'M0,-6 L0,0 L-5,6 M0,0 L5,6',
  ambush: 'M-6,6 L0,-6 L6,6 M-3,1 L3,1',
  fog: 'M-7,-2 Q-3,-5 0,-2 Q3,1 7,-2 M-7,3 Q-3,0 0,3 Q3,6 7,3',
  sight: 'M-7,0 Q0,-6 7,0 Q0,6 -7,0 M0,-7 L0,-4 M-5,-6 L-4,-3 M5,-6 L4,-3',
  blind: 'M-7,0 Q0,-7 7,0 Q0,7 -7,0 M-6,6 L6,-6',
  scry: 'M0,0 m-4,0 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0 M3,3 L7,7',
  veil: 'M-7,-5 Q0,-1 7,-5 L7,4 Q0,0 -7,4 Z',
  decoy: 'M0,-6 L6,0 L0,6 L-6,0 Z M0,-2 L0,2',
  plague: 'M0,0 m-2,0 a2,2 0 1,0 4,0 a2,2 0 1,0 -4,0 M0,-7 L0,-4 M0,4 L0,7 M-7,0 L-4,0 M4,0 L7,0',
  carry: 'M-7,1 L7,1 L4,5 L-4,5 Z M0,1 L0,-6 L4,-2 L0,-2',
  unload: 'M-7,2 L1,2 L-1,6 L-7,6 Z M2,-5 L7,-5 L7,6 M4,0 L7,-5 L7,6',
  waterMovement: 'M-7,2 Q-3.5,-2 0,2 Q3.5,6 7,2',
  canAttackWater: 'M-6,4 Q-3,1 0,4 Q3,7 6,4 M0,0 L0,-7 M-3,-4 L0,-7 L3,-4',
  coastalDefense: 'M-6,6 L-6,-1 L6,-1 L6,6 M-7,-3 Q-3.5,-6 0,-3 Q3.5,0 7,-3',
  grantAmphibious: 'M-7,3 Q-3.5,0 0,3 Q3.5,6 7,3 M-4,-1 L0,-6 L4,-1',
};

/** A resource's mark: a small seeded emblem, in -1..1 coords (SVG path data). */
export function resourcePath(glyph: number): string {
  const rng = seeded(glyph + 7);
  const kind = glyph % 6;
  const parts: string[] = [];
  if (kind === 0) parts.push('M0,-0.8 L0.7,0 L0,0.8 L-0.7,0 Z');
  if (kind === 1) parts.push('M-0.7,0.6 L0,-0.75 L0.7,0.6 Z');
  if (kind === 2) parts.push('M0,-0.75 A0.75,0.75 0 1,1 -0.01,-0.75 Z');
  if (kind === 3) parts.push('M-0.65,-0.65 L0.65,-0.65 L0.65,0.65 L-0.65,0.65 Z');
  if (kind === 4) parts.push('M0,-0.8 L0.25,-0.25 L0.8,0 L0.25,0.25 L0,0.8 L-0.25,0.25 L-0.8,0 L-0.25,-0.25 Z');
  if (kind === 5) parts.push('M-0.75,0 Q-0.35,-0.7 0,0 Q0.35,0.7 0.75,0');
  const inner = rng.int(4);
  if (inner === 0) parts.push('M-0.3,0 L0.3,0');
  if (inner === 1) parts.push('M0,-0.3 L0,0.3');
  if (inner === 2) parts.push('M-0.12,0 A0.12,0.12 0 1,0 0.12,0 A0.12,0.12 0 1,0 -0.12,0');
  return parts.join(' ');
}
const RES_COLORS = ['#7a3b16', '#3e5a2a', '#2c4a6e', '#6b3d74', '#8a6a12', '#2f6e6a'];
export const resourceColor = (glyph: number) => RES_COLORS[(glyph >> 3) % RES_COLORS.length];

/** A fish, swimming right, in -1..1 coords: body, tail and fins as one shape (SVG path data). */
export const FISH_PATH = 'M-0.62 0 Q-0.2 -0.42 0.32 -0.3 Q0.66 -0.2 0.86 0 Q0.66 0.2 0.32 0.3 Q-0.2 0.42 -0.62 0 Z M-0.56 0 L-0.95 -0.36 L-0.86 0 L-0.95 0.36 Z M0 -0.34 L0.14 -0.56 L0.3 -0.3 Z';
export const FISH_FILL = '#5f8fa3';
/** Food deposit mark: a sheaf on a pale disc, or a fish when the deposit lies in water (spent ones are not drawn). */
export function drawFood(ctx: CanvasRenderingContext2D, c: P, r: number, low: boolean, water = false) {
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.beginPath(); ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2); ctx.fillStyle = PAPER_LIGHT; ctx.fill();
  ctx.lineWidth = r * 0.12; ctx.strokeStyle = low ? '#b02a1a' : INK; ctx.stroke();
  ctx.scale(r, r);
  if (water) {
    const p = path2d(FISH_PATH);
    ctx.fillStyle = FISH_FILL; ctx.fill(p); ctx.lineWidth = 0.1; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.stroke(p);
    ctx.beginPath(); ctx.arc(0.52, -0.06, 0.07, 0, Math.PI * 2); ctx.fillStyle = INK; ctx.fill();
    ctx.restore();
    return;
  }
  ctx.strokeStyle = '#9a6a12'; ctx.lineWidth = 0.2; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0.8); ctx.lineTo(0, -0.6);
  ctx.moveTo(0, 0.1); ctx.lineTo(-0.45, -0.45); ctx.moveTo(0, 0.1); ctx.lineTo(0.45, -0.45);
  ctx.moveTo(0, -0.2); ctx.lineTo(-0.35, -0.75); ctx.moveTo(0, -0.2); ctx.lineTo(0.35, -0.75);
  ctx.stroke();
  ctx.restore();
}

/** Stone: a big cracked boulder with a small rock beside it (unit coords, -1..1). Shared by the map and the tooltip. */
export const STONE_PATH = 'M-0.85 0.7 L-0.9 0.15 L-0.6 -0.45 L-0.1 -0.7 L0.35 -0.55 L0.55 -0.1 L0.5 0.7 Z M0.4 0.72 L0.48 0.2 L0.75 0.05 L0.95 0.3 L0.95 0.72 Z';
/** The boulder's cracks: open strokes, drawn without a fill. */
export const STONE_CRACKS = 'M-0.35 -0.55 L-0.2 -0.2 L-0.3 0.1 M0.05 -0.1 L0.2 0.3 M-0.6 0.3 L-0.4 0.45';
export const STONE_FILL = '#9a958c';
/** Altars: a stone altar (slab on a pedestal) with its school's sign above it (unit coords, -1..1). */
const ALTAR_PATH = 'M-0.8 0.05 L0.8 0.05 L0.74 0.3 L-0.74 0.3 Z M-0.45 0.3 L0.45 0.3 L0.52 0.82 L-0.52 0.82 Z';
const LEAF_PATH = 'M0 0 Q-0.55 -0.45 0 -0.98 Q0.55 -0.45 0 0 Z';
const SKULL_PATH = 'M-0.21 -0.2 L-0.3 -0.38 A0.34 0.34 0 1 1 0.3 -0.38 L0.21 -0.2 L0.21 0 L-0.21 0 Z';
const SKULL_EYES = 'M-0.2 -0.5 A0.08 0.08 0 1 0 -0.04 -0.5 A0.08 0.08 0 1 0 -0.2 -0.5 Z M0.04 -0.5 A0.08 0.08 0 1 0 0.2 -0.5 A0.08 0.08 0 1 0 0.04 -0.5 Z';
const CROSS_PATH = 'M-0.09 -0.98 L0.09 -0.98 L0.09 -0.74 L0.3 -0.74 L0.3 -0.57 L0.09 -0.57 L0.09 0 L-0.09 0 L-0.09 -0.57 L-0.3 -0.57 L-0.3 -0.74 L-0.09 -0.74 Z';
/** Shrines: a small temple (roof, two pillars, a step) with its school's sign in the doorway (unit coords, -1..1). */
const SHRINE_WALL = 'M-0.66 -0.26 L0.66 -0.26 L0.66 0.62 L-0.66 0.62 Z';
const SHRINE_ROOF = 'M-0.9 -0.26 L0 -0.95 L0.9 -0.26 Z M-0.85 0.62 L0.85 0.62 L0.85 0.84 L-0.85 0.84 Z';
const SHRINE_LEAF = 'M0 0.55 Q-0.5 0.22 0 -0.2 Q0.5 0.22 0 0.55 Z';
const SHRINE_SKULL = 'M-0.16 0.3 L-0.24 0.18 A0.28 0.28 0 1 1 0.24 0.18 L0.16 0.3 L0.16 0.5 L-0.16 0.5 Z';
const SHRINE_CROSS = 'M-0.09 -0.18 L0.09 -0.18 L0.09 0.02 L0.28 0.02 L0.28 0.18 L0.09 0.18 L0.09 0.55 L-0.09 0.55 L-0.09 0.18 L-0.28 0.18 L-0.28 0.02 L-0.09 0.02 Z';
/** How each map resource is drawn: layers of a path and its fill, on a pale disc. Shared by the map and the tooltip. */
/** Each mark's layers; a layer with fill 'none' is pen lines only, drawn at width `w` (default 0.12). */
export const MAP_RESOURCE_LOOKS: Record<MapResourceId, { d: string; fill: string; w?: number }[]> = {
  stone: [{ d: STONE_PATH, fill: STONE_FILL }, { d: STONE_CRACKS, fill: 'none', w: 0.08 }],
  altarNature: [{ d: ALTAR_PATH, fill: STONE_FILL }, { d: LEAF_PATH, fill: '#3f8a3a' }],
  altarDeath: [{ d: ALTAR_PATH, fill: STONE_FILL }, { d: SKULL_PATH, fill: '#5a4766' }, { d: SKULL_EYES, fill: PAPER_LIGHT }],
  altarHoly: [{ d: ALTAR_PATH, fill: STONE_FILL }, { d: CROSS_PATH, fill: '#d4a520' }],
  shrineNature: [{ d: SHRINE_WALL, fill: PAPER_LIGHT }, { d: SHRINE_ROOF, fill: '#3f8a3a' }, { d: SHRINE_LEAF, fill: '#3f8a3a', w: 0.08 }],
  shrineDeath: [{ d: SHRINE_WALL, fill: PAPER_LIGHT }, { d: SHRINE_ROOF, fill: '#5a4766' }, { d: SHRINE_SKULL, fill: '#5a4766', w: 0.08 }],
  shrineHoly: [{ d: SHRINE_WALL, fill: PAPER_LIGHT }, { d: SHRINE_ROOF, fill: '#d4a520' }, { d: SHRINE_CROSS, fill: '#d4a520', w: 0.08 }],
};
export function drawMapResource(ctx: CanvasRenderingContext2D, c: P, r: number, id: MapResourceId) {
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.beginPath(); ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2); ctx.fillStyle = PAPER_LIGHT; ctx.fill();
  ctx.lineWidth = r * 0.12; ctx.strokeStyle = INK; ctx.stroke();
  ctx.scale(r, r);
  for (const l of MAP_RESOURCE_LOOKS[id] ?? []) {
    const p = path2d(l.d);
    if (l.fill !== 'none') { ctx.fillStyle = l.fill; ctx.fill(p); }
    ctx.lineWidth = l.w ?? 0.12; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.stroke(p);
  }
  ctx.restore();
}

export function drawResource(ctx: CanvasRenderingContext2D, c: P, r: number, glyph: number) {
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.beginPath(); ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2); ctx.fillStyle = PAPER_LIGHT; ctx.fill();
  ctx.lineWidth = r * 0.12; ctx.strokeStyle = INK; ctx.stroke();
  ctx.scale(r * 0.8, r * 0.8);
  const col = resourceColor(glyph);
  const p = path2d(resourcePath(glyph));
  ctx.fillStyle = col; ctx.globalAlpha = 0.85; ctx.fill(p); ctx.globalAlpha = 1;
  ctx.lineWidth = 0.14; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.stroke(p);
  ctx.restore();
}

export function resourceSVG(glyph: number | null, size = 16, missing = false): string {
  if (glyph === null) return `<svg width="${size}" height="${size}" viewBox="-1.3 -1.3 2.6 2.6"><circle r="1.15" fill="${PAPER_LIGHT}" stroke="${SEPIA}" stroke-width="0.12" stroke-dasharray="0.3 0.2"/><text y="0.45" text-anchor="middle" font-size="1.3" fill="${SEPIA}" font-family="Georgia,serif">?</text></svg>`;
  return `<svg width="${size}" height="${size}" viewBox="-1.3 -1.3 2.6 2.6"><circle r="1.15" fill="${PAPER_LIGHT}" stroke="${missing ? '#b02a1a' : INK}" stroke-width="${missing ? 0.24 : 0.12}"/><g transform="scale(0.8)"><path d="${resourcePath(glyph)}" fill="${resourceColor(glyph)}" fill-opacity="0.85" stroke="${INK}" stroke-width="0.14" stroke-linejoin="round"/></g></svg>`;
}

export function effectMark(kind: string): string { return EFFECT_MARKS[kind] ?? EFFECT_MARKS.addFace; }

export function faceSVG(face: { value: number; effect?: string } | null, effectKind?: string, size = 34): string {
  const body = `<rect x="1.5" y="1.5" width="37" height="37" rx="5" fill="#faf3e0" stroke="${INK}" stroke-width="1.3"/>`;
  let inner: string;
  if (!face) inner = `<text x="20" y="27" text-anchor="middle" font-size="19" fill="${SEPIA}" font-family="Georgia,serif">?</text>`;
  else if (face.effect) inner = `<text x="14" y="26" text-anchor="middle" font-size="16" fill="${INK}" font-family="Georgia,serif">${face.value}</text><g transform="translate(29,20) scale(0.9)"><path d="${effectMark(effectKind ?? '')}" fill="none" stroke="#8c2b1e" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  else inner = `<text x="20" y="27" text-anchor="middle" font-size="19" fill="${INK}" font-family="Georgia,serif">${face.value}</text>`;
  return `<svg width="${size}" height="${size}" viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg">${body}${inner}</svg>`;
}

// ---------------------------------------------------------------- Inked map style

/** Inked map style: the terrain glyph engraved in ink. Forests and hills get hatched shading; water is left to the ruled
 *  lines and coastal ripples drawn with the tile; the rest keep their usual marks. */
export function drawInkedGlyph(ctx: CanvasRenderingContext2D, t: Terrain, c: P, s: number, rng: Rng) {
  if (t === 'water') return;
  if (t !== 'forest' && t !== 'hills') { drawTerrainGlyph(ctx, t, c, s, rng); return; }
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  const lw = Math.max(0.7, s * 0.026);
  if (t === 'forest') {
    // a small wood: trees on a loose grid, drawn back to front, each crown shaded on its right with hatching
    const cols = s > 25 ? 3 : 2, rows = s > 25 ? 2 : 2;
    const trees: P[] = [];
    for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
      if (rng.next() < 0.15) continue;
      trees.push({ x: c.x + ((k + 0.5) / cols - 0.5) * s * 0.9 + (r % 2 ? s * 0.1 : -s * 0.05) + (rng.next() - 0.5) * s * 0.1,
        y: c.y + ((r + 0.5) / rows - 0.5) * s * 0.6 + (rng.next() - 0.5) * s * 0.08 });
    }
    if (!trees.length) trees.push({ ...c });
    trees.sort((a, b) => a.y - b.y);
    const h = s * (s > 25 ? 0.19 : 0.24);
    for (const { x, y } of trees) {
      ctx.beginPath(); ctx.moveTo(x, y + h * 0.95); ctx.lineTo(x, y + h * 0.25);
      ctx.lineWidth = lw; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - h * 0.55, y + h * 0.3);
      ctx.quadraticCurveTo(x - h * 0.68, y - h * 0.7, x, y - h * 0.92);
      ctx.quadraticCurveTo(x + h * 0.68, y - h * 0.7, x + h * 0.55, y + h * 0.3);
      ctx.closePath();
      ctx.fillStyle = '#b9bb93'; ctx.fill(); ctx.stroke();
      ctx.save(); ctx.clip();
      ctx.beginPath();
      for (let k = 0; k < 4; k++) { const hx = x + h * (0.05 + k * 0.16); ctx.moveTo(hx, y + h * 0.35); ctx.lineTo(hx + h * 0.3, y - h * 0.55); }
      ctx.lineWidth = lw * 0.55; ctx.globalAlpha = 0.7; ctx.stroke();
      ctx.restore();
      // a tuft of ground under the trunk
      ctx.beginPath(); ctx.moveTo(x - h * 0.3, y + h * 0.97); ctx.lineTo(x + h * 0.3, y + h * 0.97);
      ctx.lineWidth = lw * 0.6; ctx.globalAlpha = 0.6; ctx.stroke(); ctx.globalAlpha = 1;
    }
  } else {
    // hills: three ridges, each with hachures running down its shaded right flank
    for (let i = 0; i < 3; i++) {
      const x = c.x + (i - 1) * s * 0.36 + (rng.next() - 0.5) * s * 0.08, y = c.y + (i === 1 ? -s * 0.1 : s * 0.06) + (rng.next() - 0.5) * s * 0.12;
      const w = s * 0.22;
      ctx.beginPath();
      ctx.moveTo(x - w, y + w * 0.45);
      ctx.quadraticCurveTo(x, y - w * 0.85, x + w, y + w * 0.45);
      ctx.lineWidth = lw * 1.15; ctx.stroke();
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const f = 0.15 + k * 0.17; // along the arc, from the crest toward the right foot
        const px = x + w * f, py = y + w * (-0.2 + 0.65 * f * f); // on the ridge's curve
        ctx.moveTo(px, py + w * 0.08); ctx.lineTo(px - w * 0.06, py + w * (0.38 - f * 0.18));
      }
      ctx.lineWidth = lw * 0.6; ctx.globalAlpha = 0.75; ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
}
