// Blessings and curses (start menu, Map section): what a unit's aura gives its friends, and what a lasting curse took
// from a unit, shown on the map all the time instead of only in the dice tooltips.
// - Any aura on friendly units (a Priest's Blessing, a Great General's command) gives the units it covers a faint glow
//   under their piece, in the colour of the unit giving it: gilt for the Holy, a school's own colour, or the realm's.
// - A unit whose dice lost faces for good (the Plague Doctor's Last Curse, or any other lasting drop) carries a small
//   mark of miasma beside its piece. A temporary curse (one that ends on a set turn) shows no mark.
// A look only: it reads the view and changes nothing in play. Auras are only known for your own units, so only your
// blessings show; a curse shows on any unit whose dice you can see.
import type { Grid, Point } from '../core/grid';
import type { PlayerView, ViewUnit } from '../core/view';
import { SCHOOL_INK, unitSchool } from './unitKinds';

/** For each unit covered by a friendly aura: the colour of the glow (the first aura that covers it). */
export function blessedUnits(g: Grid, v: Pick<PlayerView, 'units' | 'unitTypes' | 'players'>): Map<number, string> {
  const out = new Map<number, string>();
  for (const src of v.units) {
    if (!src.auras?.length || src.carriedBy !== undefined) continue;
    const t = v.unitTypes[src.type], school = t ? unitSchool(t) : undefined;
    const color = school ? SCHOOL_INK[school].glow : v.players[src.owner]?.color ?? SCHOOL_INK.plain.glow;
    for (const u of v.units) {
      if (u.owner !== src.owner || u.carriedBy !== undefined || out.has(u.id)) continue;
      if (src.auras.some(a => { const d = g.distance(src.tile, u.tile); return d >= a.minDistance && d <= a.radius; })) out.set(u.id, color);
    }
  }
  return out;
}

/** Has this unit lost faces of its dice for good: a face below the same face of its kind, with no end turn? */
export function cursed(u: Pick<ViewUnit, 'attack' | 'defense'>, t: { attack: ({ value: number } | null)[]; defense: ({ value: number } | null)[] } | undefined): boolean {
  if (!t) return false;
  const lower = (mine: ViewUnit['attack'], base: ({ value: number } | null)[]) => mine.some((f, i) => !!f && f.until === undefined && !!base[i] && f.value < base[i]!.value);
  return lower(u.attack, t.attack) || lower(u.defense, t.defense);
}

/** The glow under a blessed unit's piece: a soft pool of light that breathes slowly (still with Animations off). */
export function drawBlessing(ctx: CanvasRenderingContext2D, at: Point, r: number, color: string, now: number, id: number, still: boolean) {
  const k = still ? 0.8 : 0.65 + 0.35 * Math.sin(now / 1000 * 1.4 + id);
  ctx.save();
  const g = ctx.createRadialGradient(at.x, at.y, r * 0.3, at.x, at.y, r * 1.6);
  g.addColorStop(0, withAlpha(color, 0.6 * k)); g.addColorStop(1, withAlpha(color, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(at.x, at.y + r * 0.1, r * 1.6, r * 1.25, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(at.x, at.y + r * 0.72, r * 1.05, r * 0.28, 0, 0, Math.PI * 2);
  ctx.strokeStyle = withAlpha(color, 0.95 * k); ctx.lineWidth = r * 0.13; ctx.stroke();
  ctx.strokeStyle = withAlpha('#7a5a14', 0.6 * k); ctx.lineWidth = r * 0.03; ctx.stroke();
  ctx.restore();
}

/** The curse's mark: a little cloud of green-grey miasma at the piece's lower left, with a crossed-out face. */
export function drawCurseMark(ctx: CanvasRenderingContext2D, at: Point, r: number, now: number, id: number, still: boolean, px: number) {
  const t = now / 1000 + id;
  const x = at.x - r * 1.25, y = at.y + r * 0.55;
  ctx.save();
  for (let k = 0; k < 4; k++) {
    const dy = still ? k * r * 0.15 : ((t * 0.4 + k / 4) % 1) * r * 0.6, a = still ? 0.6 : 0.75 * (1 - ((t * 0.4 + k / 4) % 1));
    ctx.globalAlpha = a; ctx.fillStyle = k % 2 ? '#7d8f4a' : '#9aa86a';
    ctx.beginPath(); ctx.arc(x + Math.sin(t + k * 1.7) * r * 0.22, y - dy, r * (0.24 + k * 0.04), 0, Math.PI * 2); ctx.fill();
  }
  // a small die with its face struck out
  ctx.globalAlpha = 1;
  const s = r * 0.42;
  ctx.fillStyle = '#e6e2c8'; ctx.strokeStyle = '#3d4a1f'; ctx.lineWidth = Math.max(0.8 * px, r * 0.07);
  ctx.beginPath(); ctx.rect(x - s / 2, y - s / 2, s, s); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - s * 0.3, y - s * 0.3); ctx.lineTo(x + s * 0.3, y + s * 0.3); ctx.moveTo(x + s * 0.3, y - s * 0.3); ctx.lineTo(x - s * 0.3, y + s * 0.3); ctx.stroke();
  ctx.restore();
}

function withAlpha(c: string, a: number) {
  if (!c.startsWith('#') || (c.length !== 7 && c.length !== 4)) return c;
  const h = c.length === 4 ? c.slice(1).split('').map(x => x + x).join('') : c.slice(1);
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
