// Spell effects (start menu, Map section): spells and the units of Holy, Death and Nature light up the map when they act.
// A look only: it reads the view and changes nothing in play. Off (the default) shows the usual marks only.
//
// It is data-driven. A recipe (FxRecipe: kind, colour, motion, duration) can sit on a spell, on a unit type or on a
// skill tree (set in the content editor or on the start menu's Skill trees). What one leaves out comes from the next:
// the spell, then the unit, then its school, then a plain ink effect. Game events fire hooks (cast, hit, heal, buff,
// death, summon); each hook lays a few reusable building blocks (particles, rings, rays, trails, a tint flash) over the
// tile, clipped to its polygon where it matters, so every effect works on every tile shape.
import type { Point } from '../core/grid';
import { cleanFx, type FxRecipe } from '../core/types';
import type { ViewUnitType } from '../core/view';
import { UNIT_ICONS } from '../core/unitIcons';
import { seeded } from './ink';

export type FxHook = 'cast' | 'hit' | 'heal' | 'buff' | 'death' | 'summon';
export const FX_HOOKS: FxHook[] = ['cast', 'hit', 'heal', 'buff', 'death', 'summon'];
export type FullFx = Required<FxRecipe>;

/** The plain effect, for a spell or a unit with no look of its own and no school: ink-blue sparks. */
export const NEUTRAL_FX: FullFx = { kind: 'sparks', color: '#3b5f9a', motion: 'burst', ms: 900 };
/** The three schools: Holy light rays, Death smoke tendrils, Nature petal swirls. */
export const SCHOOL_FX: Record<string, FxRecipe> = {
  holy: { kind: 'rays', color: '#e2b33c', motion: 'rise', ms: 1150 },
  death: { kind: 'smoke', color: '#5d4370', motion: 'spiral', ms: 1350 },
  nature: { kind: 'petals', color: '#4e9a45', motion: 'spiral', ms: 1250 },
};
/** A unit's school, from its emblem's family (as for the school ring on unit tokens). */
const FAMILY_SCHOOL: Record<string, string> = { Holy: 'holy', Necromancy: 'death', Nature: 'nature' };
export function schoolOf(t: Pick<ViewUnitType, 'icon'> | undefined): string | undefined {
  return t?.icon ? FAMILY_SCHOOL[UNIT_ICONS[t.icon]?.family ?? ''] : undefined;
}

/** Fills a recipe in from the layers after it, field by field (the first that sets a field wins), ending in the plain effect. */
export function resolveFx(...layers: (FxRecipe | undefined)[]): FullFx {
  const out = { ...NEUTRAL_FX } as FullFx;
  // a recipe from a file or the editor is kept to what it may hold
  const clean = layers.map(cleanFx);
  for (const k of ['kind', 'color', 'motion', 'ms'] as const) {
    const l = clean.find(x => x?.[k] !== undefined);
    if (l) (out as Record<string, unknown>)[k] = l[k];
  }
  return out;
}
/** A unit's look: its own, else its school's; undefined when it has neither (a plain unit shows no effect when it acts). */
export function unitFx(t: ViewUnitType | undefined): FxRecipe | undefined {
  if (!t) return undefined;
  const school = schoolOf(t);
  if (!t.fx && !school) return undefined;
  return resolveFx(t.fx, school ? SCHOOL_FX[school] : undefined);
}

/** One effect playing on the map. */
export interface Fx { hook: FxHook; at: Point; poly: readonly Point[]; from?: Point; recipe: FullFx; start: number; seed: number }
/** How long an effect plays: its recipe's duration, a little shorter for a hit, longer for a death. */
export const fxMs = (f: Pick<Fx, 'hook' | 'recipe'>) => f.recipe.ms * (f.hook === 'hit' ? 0.8 : f.hook === 'death' ? 1.25 : 1);
export const fxDone = (f: Fx, now: number) => now - f.start >= fxMs(f);
/** At most this many effects at once (a mass spell over a big army stays cheap). */
export const MAX_FX = 40;

// ---------------------------------------------------------------- the building blocks

const rgba = (hex: string, a: number) => {
  let h = hex.replace('#', '');
  if (h.length === 3 || h.length === 4) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, Math.min(1, a))})`;
};
const easeOut = (t: number) => 1 - (1 - t) ** 3;
/** How an effect fades in quickly and out slowly. */
const envelope = (t: number) => (t < 0.12 ? t / 0.12 : 1 - ((t - 0.12) / 0.88) ** 1.6);

/** A tint flash: the tile washed in the colour for a moment (clipped to its shape). */
export function tintFlash(ctx: CanvasRenderingContext2D, poly: readonly Point[], color: string, a: number) {
  if (a <= 0.01) return;
  ctx.beginPath(); poly.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
  ctx.fillStyle = rgba(color, a); ctx.fill();
}
/** A ring: grows out from the middle (or closes in on it). */
export function ring(ctx: CanvasRenderingContext2D, at: Point, r: number, t: number, color: string, px: number, inward = false) {
  const k = inward ? 1 - easeOut(t) : easeOut(t);
  ctx.beginPath(); ctx.arc(at.x, at.y, Math.max(0.001, r * (0.25 + k * 1.05)), 0, Math.PI * 2);
  ctx.strokeStyle = rgba(color, 0.9 * (1 - t)); ctx.lineWidth = (4.5 - 3 * t) * px; ctx.stroke();
}
/** Rays: shafts of light fanning up and out from the tile. */
export function rays(ctx: CanvasRenderingContext2D, at: Point, r: number, t: number, color: string, seed: number) {
  const rng = seeded(seed), n = 7, a = envelope(t);
  ctx.save();
  for (let k = 0; k < n; k++) {
    const ang = -Math.PI / 2 + (k - (n - 1) / 2) * 0.32 + (rng.next() - 0.5) * 0.12, len = r * (1.1 + rng.next() * 0.7) * (0.5 + 0.5 * easeOut(t)), w = r * (0.09 + rng.next() * 0.06);
    const ex = at.x + Math.cos(ang) * len, ey = at.y + Math.sin(ang) * len;
    const g = ctx.createLinearGradient(at.x, at.y, ex, ey);
    g.addColorStop(0, rgba(color, 0.8 * a)); g.addColorStop(0.6, rgba(color, 0.35 * a)); g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(at.x + Math.cos(ang + Math.PI / 2) * w * 0.4, at.y + Math.sin(ang + Math.PI / 2) * w * 0.4);
    ctx.lineTo(ex + Math.cos(ang + Math.PI / 2) * w, ey + Math.sin(ang + Math.PI / 2) * w);
    ctx.lineTo(ex - Math.cos(ang + Math.PI / 2) * w, ey - Math.sin(ang + Math.PI / 2) * w);
    ctx.lineTo(at.x - Math.cos(ang + Math.PI / 2) * w * 0.4, at.y - Math.sin(ang + Math.PI / 2) * w * 0.4);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
/** A trail: the effect flying from where it was sent to where it lands (the first part of a hit from afar). */
export function trail(ctx: CanvasRenderingContext2D, from: Point, to: Point, t: number, color: string, px: number) {
  const u = Math.min(1, t / 0.45);
  if (u >= 1) return;
  const d = Math.hypot(to.x - from.x, to.y - from.y);
  const at = (s: number) => ({ x: from.x + (to.x - from.x) * s, y: from.y + (to.y - from.y) * s - Math.sin(Math.PI * s) * d * 0.25 });
  ctx.lineCap = 'round';
  for (let k = 8; k >= 0; k--) {
    const s = Math.max(0, u - k * 0.03), p = at(s), q = at(Math.max(0, s - 0.03));
    ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(p.x, p.y);
    ctx.strokeStyle = rgba(color, 0.9 * (1 - k / 9)); ctx.lineWidth = (4 - k * 0.35) * px; ctx.stroke();
  }
}
/** Where particle `i` of `n` is at time t (0-1) for a motion, around `at` within about `r`. */
export function particleAt(motion: FullFx['motion'], i: number, n: number, t: number, at: Point, r: number, rng: () => number): { p: Point; spin: number } {
  const a0 = (i / n) * Math.PI * 2 + rng() * 0.6, j = rng(), e = easeOut(t);
  switch (motion) {
    case 'rise': return { p: { x: at.x + (j - 0.5) * r * 1.2 + Math.sin(t * 6 + i) * r * 0.08, y: at.y + r * 0.45 - e * r * (1.2 + j * 0.6) }, spin: t * 3 + i };
    case 'burst': return { p: { x: at.x + Math.cos(a0) * r * (0.15 + e * (0.9 + j * 0.5)), y: at.y + Math.sin(a0) * r * (0.15 + e * (0.9 + j * 0.5)) }, spin: a0 };
    case 'spiral': { const a = a0 + t * Math.PI * 3, d = r * (0.2 + e * (0.85 + j * 0.3)); return { p: { x: at.x + Math.cos(a) * d, y: at.y + Math.sin(a) * d * 0.75 - e * r * 0.35 }, spin: a + Math.PI / 2 }; }
    case 'sweep': { const x = -1.2 + t * 2.4 + (j - 0.5) * 0.5; return { p: { x: at.x + x * r, y: at.y + Math.sin(x * 3 + i) * r * 0.25 + (j - 0.5) * r * 0.6 }, spin: t * 4 }; }
  }
}
/** Particles: rays of light, wisps of smoke, petals or sparks, each moving by the recipe's motion. */
export function particles(ctx: CanvasRenderingContext2D, f: Pick<Fx, 'at' | 'seed'>, kind: FullFx['kind'], motion: FullFx['motion'], color: string, t: number, r: number, px: number, n: number) {
  const rng = seeded(f.seed), next = () => rng.next();
  const a = envelope(t);
  ctx.save();
  for (let i = 0; i < n; i++) {
    const delay = next() * 0.25, local = Math.max(0, Math.min(1, (t - delay) / (1 - delay)));
    const { p, spin } = particleAt(motion, i, n, local, f.at, r, next);
    const size = r * (0.11 + next() * 0.09), al = a * (local > 0 ? 1 : 0);
    if (al <= 0.01) continue;
    switch (kind) {
      case 'rays': {
        // a short upright streak of light with a bright head
        ctx.strokeStyle = rgba(color, 0.9 * al); ctx.lineWidth = Math.max(px, size * 0.5); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.x, p.y + size * 3); ctx.lineTo(p.x, p.y); ctx.stroke();
        ctx.strokeStyle = rgba('#8a5a10', 0.5 * al); ctx.lineWidth = Math.max(0.6 * px, size * 0.15);
        ctx.beginPath(); ctx.moveTo(p.x - size * 0.9, p.y); ctx.lineTo(p.x + size * 0.9, p.y); ctx.stroke();
        ctx.fillStyle = rgba('#fff3c4', 0.9 * al); ctx.beginPath(); ctx.arc(p.x, p.y, size * 0.45, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'smoke': {
        // a soft puff that swells as it goes, with a curling tendril behind it
        const s = size * (1.4 + local * 2.4);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, s);
        g.addColorStop(0, rgba(color, 0.6 * al)); g.addColorStop(1, rgba(color, 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, s, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = rgba('#241a2c', 0.5 * al); ctx.lineWidth = Math.max(1 * px, size * 0.28); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.x, p.y);
        ctx.bezierCurveTo(p.x + Math.cos(spin) * s, p.y + s * 0.8, p.x - Math.cos(spin) * s, p.y + s * 1.2, p.x + Math.sin(spin) * s * 0.4, p.y + s * 1.9);
        ctx.stroke();
        break;
      }
      case 'petals': {
        // a small two-toned petal, turning as it drifts
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(spin);
        ctx.beginPath(); ctx.ellipse(0, 0, size * 1.3, size * 0.6, 0, 0, Math.PI * 2);
        ctx.fillStyle = rgba(i % 3 === 0 ? '#e7a3b4' : color, 0.85 * al); ctx.fill();
        ctx.strokeStyle = rgba('#2a1d12', 0.35 * al); ctx.lineWidth = 0.7 * px; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-size * 1.1, 0); ctx.lineTo(size * 1.1, 0); ctx.stroke();
        ctx.restore();
        break;
      }
      case 'sparks': {
        // a four-pointed glint
        const s = size * 1.1;
        ctx.fillStyle = rgba(color, 0.9 * al);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s * 1.6); ctx.lineTo(p.x + s * 0.3, p.y - s * 0.3); ctx.lineTo(p.x + s * 1.6, p.y); ctx.lineTo(p.x + s * 0.3, p.y + s * 0.3);
        ctx.lineTo(p.x, p.y + s * 1.6); ctx.lineTo(p.x - s * 0.3, p.y + s * 0.3); ctx.lineTo(p.x - s * 1.6, p.y); ctx.lineTo(p.x - s * 0.3, p.y - s * 0.3);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = rgba('#ffffff', 0.8 * al); ctx.beginPath(); ctx.arc(p.x, p.y, s * 0.35, 0, Math.PI * 2); ctx.fill();
        break;
      }
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------- the hooks

/** The motion a hook plays with: a cast and a summon keep the recipe's own; a hit bursts, a heal and a death rise, a buff spirals. */
export function hookMotion(hook: FxHook, recipe: FullFx): FullFx['motion'] {
  return hook === 'hit' ? 'burst' : hook === 'heal' || hook === 'death' ? 'rise' : hook === 'buff' ? 'spiral' : recipe.motion;
}

/**
 * Draws one effect at time `now`. `r` is a unit's radius on the map. `still` (Animations off, or reduce motion): nothing
 * moves; a tint and a ring appear in place and fade.
 */
export function drawFx(ctx: CanvasRenderingContext2D, f: Fx, now: number, r: number, px: number, still: boolean) {
  const dur = fxMs(f), t = (now - f.start) / dur;
  if (t < 0 || t >= 1) return;
  const { color, kind } = f.recipe;
  ctx.save();
  if (still) {
    const a = 1 - t;
    tintFlash(ctx, f.poly, color, 0.32 * a);
    ctx.beginPath(); ctx.arc(f.at.x, f.at.y, r * 1.1, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(color, 0.8 * a); ctx.lineWidth = 2.4 * px; ctx.stroke();
    particles(ctx, f, kind, f.recipe.motion, color, 0.45, r, px, 6);
    ctx.restore();
    return;
  }
  const motion = hookMotion(f.hook, f.recipe);
  // a hit from afar first flies to its target
  let land = t;
  if (f.hook === 'hit' && f.from) {
    trail(ctx, f.from, f.at, t, color, px);
    if (t < 0.45) { ctx.restore(); return; }
    land = (t - 0.45) / 0.55;
  }
  // a soft glow in the effect's colour
  const glowR = r * (f.hook === 'summon' ? 2 : 1.6), ga = envelope(land) * (f.hook === 'hit' || f.hook === 'heal' || f.hook === 'buff' ? 0.3 : 0.45);
  const glow = ctx.createRadialGradient(f.at.x, f.at.y, 0, f.at.x, f.at.y, glowR);
  glow.addColorStop(0, rgba(color, ga)); glow.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(f.at.x, f.at.y, glowR, 0, Math.PI * 2); ctx.fill();
  const flash = f.hook === 'cast' || f.hook === 'summon' || f.hook === 'death' ? 0.38 : f.hook === 'hit' ? 0.3 : 0.2;
  tintFlash(ctx, f.poly, color, flash * (1 - land) * Math.min(1, land * 8));
  if (f.hook !== 'heal') ring(ctx, f.at, r * (f.hook === 'summon' ? 1.4 : 1.1), land, color, px, false);
  else ring(ctx, f.at, r * 1.2, land, color, px, true);
  if (kind === 'rays' && f.hook !== 'hit') rays(ctx, f.at, r * 2.6, land, color, f.seed);
  const n = f.hook === 'cast' || f.hook === 'summon' ? 22 : f.hook === 'death' ? 18 : 14;
  particles(ctx, { at: f.at, seed: f.seed }, kind, motion, color, land, r * (f.hook === 'summon' ? 2 : f.hook === 'cast' ? 1.9 : f.hook === 'death' ? 1.7 : 1.4), px, n);
  ctx.restore();
}
