// Golden ages and hard times (start menu, Map section): your cities show how they fare. In a golden age they hang
// bunting and glow with gilt light; when they are unhappy or starving they turn grey, with thin smoke over them.
// A look only: it reads what the match already tells you about your own realm.
import type { Grid, Point } from '../core/grid';
import type { PlayerView } from '../core/view';
import { seeded } from './ink';

type City = PlayerView['cities'][number];
export type Fortune = 'golden' | 'hard';

/** A city's own troubles: unhappy (Amenities) or starving (its Food). */
function cityTroubles(c: City): string | null {
  const mood = c.amenities?.mood;
  if (mood === 'displeased' || mood === 'unrest') return 'unhappy';
  if (c.pop) { const plan = c.pop.plans[c.pop.focus]; if (plan && plan.net < 0) return 'starving'; }
  return null;
}

/** The whole realm's troubles: more mouths than Food, unhappiness, or a dark age. */
function realmTroubles(v: PlayerView): string | null {
  if (v.food && v.food.used > v.food.cap) return 'starving';
  if (v.happiness && v.happiness.total < 0) return 'unhappy';
  if (v.age?.kind === 'dark') return 'dark age';
  return null;
}

/** Why a city of yours is in hard times, or null when it is not. */
export function hardTimes(v: PlayerView, c: City): string | null {
  return c.mine ? cityTroubles(c) ?? realmTroubles(v) : null;
}

/** Whether your realm is in a golden age (Happiness, or the ages of Civ 6, a heroic age included). */
export const goldenAge = (v: PlayerView) => (v.happiness?.golden ?? 0) > 0 || v.age?.kind === 'golden' || v.age?.kind === 'heroic';

/** How a city fares: golden, hard, or neither (null). Only your own cities; a city's own troubles outweigh a golden age. */
export function fortuneOf(v: PlayerView, c: City): Fortune | null {
  if (!c.mine) return null;
  if (cityTroubles(c)) return 'hard';
  if (goldenAge(v)) return 'golden';
  return realmTroubles(v) ? 'hard' : null;
}

/** The gilt glow under a golden city (drawn before the city). */
export function drawGoldenGlow(ctx: CanvasRenderingContext2D, g: Grid, c: City, now: number, still: boolean) {
  const unit = g.tileScale(), p = g.center(c.tile);
  const pulse = still ? 1 : 0.85 + 0.15 * Math.sin(now / 1000 * 1.6 + c.id);
  ctx.save();
  const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, unit * 0.62);
  glow.addColorStop(0, `rgba(255, 214, 102, ${0.7 * pulse})`); glow.addColorStop(0.6, `rgba(235, 185, 60, ${0.35 * pulse})`); glow.addColorStop(1, 'rgba(230, 180, 60, 0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(p.x, p.y, unit * 0.62, 0, Math.PI * 2); ctx.fill();
  // a gilt rim around the town
  ctx.strokeStyle = `rgba(214, 168, 48, ${0.75 * pulse})`; ctx.lineWidth = unit * 0.025;
  ctx.beginPath(); ctx.arc(p.x, p.y, unit * 0.5, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

const BUNTING = ['#c9302c', '#e8b923', '#2a5ca8', '#f4ecd8', '#3a8a4a'];

/** Bunting strung across a golden city, and a few gilt motes rising (drawn after the city). */
export function drawBunting(ctx: CanvasRenderingContext2D, g: Grid, c: City, now: number, px: number, still: boolean) {
  const unit = g.tileScale(), p = g.center(c.tile), t = still ? 0 : now / 1000;
  const rng = seeded(c.id * 389 + 11);
  ctx.save();
  ctx.lineCap = 'round';
  // two swags between three poles, sagging a little and swaying in the wind
  const left: Point = { x: p.x - unit * 0.46, y: p.y - unit * 0.3 }, mid: Point = { x: p.x, y: p.y - unit * 0.5 }, right: Point = { x: p.x + unit * 0.46, y: p.y - unit * 0.3 };
  ctx.strokeStyle = '#4a3420'; ctx.lineWidth = Math.max(1.2 * px, unit * 0.016);
  for (const q of [left, mid, right]) { ctx.beginPath(); ctx.moveTo(q.x, q.y + unit * 0.2); ctx.lineTo(q.x, q.y - unit * 0.03); ctx.stroke(); }
  let flag = Math.floor(rng.next() * BUNTING.length);
  for (const [a, b] of [[left, mid], [mid, right]] as const) {
    const sway = still ? 0 : Math.sin(t * 1.8 + c.id + a.x * 0.01) * unit * 0.015;
    const sag = unit * 0.09 + sway;
    const at = (s: number): Point => ({ x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s + sag * 4 * s * (1 - s) });
    ctx.strokeStyle = 'rgba(60, 40, 20, 0.8)'; ctx.lineWidth = Math.max(0.8 * px, unit * 0.008);
    ctx.beginPath(); for (let k = 0; k <= 12; k++) { const q = at(k / 12); if (k) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); } ctx.stroke();
    const n = 6, w = Math.hypot(b.x - a.x, b.y - a.y) / n * 0.5;
    for (let k = 0; k < n; k++) {
      const s0 = (k + 0.15) / n, s1 = (k + 0.85) / n, q0 = at(s0), q1 = at(s1), qm = at((s0 + s1) / 2);
      const flutter = still ? 0 : Math.sin(t * 4 + k + c.id) * w * 0.15;
      ctx.beginPath(); ctx.moveTo(q0.x, q0.y); ctx.lineTo(q1.x, q1.y); ctx.lineTo(qm.x + flutter, qm.y + w * 1.5); ctx.closePath();
      ctx.fillStyle = BUNTING[flag++ % BUNTING.length]; ctx.fill();
      ctx.strokeStyle = 'rgba(60, 40, 20, 0.5)'; ctx.stroke();
    }
  }
  // gilt motes drifting up
  for (let k = 0; k < 5; k++) {
    const ph = rng.next(), life = still ? ph : (t * 0.25 + ph) % 1;
    const x = p.x + (rng.next() - 0.5) * unit * 0.7, y = p.y - unit * 0.1 - life * unit * 0.45;
    ctx.fillStyle = `rgba(255, 220, 110, ${0.85 * (1 - life)})`;
    ctx.beginPath(); ctx.arc(x, y, Math.max(1.2 * px, unit * 0.018), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** A city in hard times: its colour drained to grey, and thin smoke rising from it (drawn after the city). */
export function drawHardTimes(ctx: CanvasRenderingContext2D, g: Grid, c: City, now: number, px: number, still: boolean) {
  const unit = g.tileScale(), p = g.center(c.tile), t = still ? 0 : now / 1000;
  ctx.save();
  // drain the colour within the town (clipped to its tile)
  ctx.beginPath(); g.polygon(c.tile).forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath(); ctx.clip();
  ctx.beginPath(); ctx.arc(p.x, p.y, unit * 0.46, 0, Math.PI * 2);
  ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = 'rgba(128, 128, 128, 0.85)'; ctx.fill();
  ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(96, 96, 100, 0.18)'; ctx.fill();
  ctx.restore();
  // two thin, grey threads of smoke
  ctx.save();
  ctx.lineCap = 'round';
  const rng = seeded(c.id * 557 + 5);
  for (let k = 0; k < 2; k++) {
    const bx = p.x + (k ? 0.16 : -0.12) * unit, by = p.y - unit * 0.2, ph = rng.next() * 10;
    ctx.lineWidth = Math.max(1.5 * px, unit * 0.028);
    // each thread thins and fades as it rises
    const at = (h: number) => ({ x: bx + Math.sin(h * 5 + t * 1.3 + ph) * unit * 0.05 * h + h * unit * 0.08, y: by - h * unit * 0.7 });
    for (let s = 0; s < 10; s++) {
      const a = at(s / 10), b = at((s + 1) / 10);
      ctx.strokeStyle = `rgba(80, 78, 76, ${0.6 * (1 - s / 10)})`;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  ctx.restore();
}
