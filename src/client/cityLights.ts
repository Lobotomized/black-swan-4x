// City lights (start menu, Map section): on evening and night turns, cities in sight glow with lanterns. A look only.
// It keeps the clock of Day and season tint (src/client/surface.ts), so the two agree on when night falls.
import type { Grid, Point } from '../core/grid';
import type { PlayerView } from '../core/view';
import { seeded } from './ink';
import { dayLight } from './surface';

/** How bright the lanterns are on a turn: full at night, half in the evening, none by day. */
export function lightsAt(turn: number, season?: string | null): number {
  const time = dayLight(turn, season).time;
  return time === 'night' ? 1 : time === 'evening' ? 0.55 : 0;
}

/** How many lanterns a city shows: more as it builds and grows; a capital a couple more. */
export const lanternCount = (c: PlayerView['cities'][number]) => Math.min(9, 2 + c.buildings.length + (c.pop ? Math.floor(c.pop.size / 3) : 0) + (c.capital ? 2 : 0));

/** Draws the lights of every city in sight, at strength `k` (0-1). `still`: no flicker. */
export function drawCityLights(ctx: CanvasRenderingContext2D, g: Grid, v: PlayerView, k: number, now: number, px: number, still: boolean,
  rect: { x0: number; y0: number; x1: number; y1: number }) {
  if (k <= 0) return;
  const unit = g.tileScale(), t = now / 1000;
  ctx.save();
  for (const c of v.cities) {
    if (!v.visible[c.tile]) continue;
    const p = g.center(c.tile);
    if (p.x < rect.x0 - unit || p.x > rect.x1 + unit || p.y < rect.y0 - unit || p.y > rect.y1 + unit) continue;
    // a warm pool of light over the tile
    ctx.save();
    ctx.beginPath(); g.polygon(c.tile).forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath(); ctx.clip();
    const pool = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, unit * 0.75);
    pool.addColorStop(0, `rgba(255, 168, 60, ${0.38 * k})`); pool.addColorStop(0.55, `rgba(255, 150, 50, ${0.16 * k})`); pool.addColorStop(1, 'rgba(255, 140, 40, 0)');
    ctx.fillStyle = pool; ctx.fillRect(p.x - unit, p.y - unit, unit * 2, unit * 2);
    ctx.restore();
    // the lanterns: small flames, each with a halo, set about the town
    const rng = seeded(c.id * 977 + 3), n = lanternCount(c);
    for (let j = 0; j < n; j++) {
      const a = rng.next() * Math.PI * 2, d = (0.12 + rng.next() * 0.3) * unit, ph = rng.next() * 10;
      const at: Point = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d * 0.8 };
      const flick = still ? 1 : 0.78 + 0.22 * Math.sin(t * (5 + j) + ph) * Math.sin(t * 2.3 + ph * 2);
      const hr = unit * 0.15;
      const halo = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, hr);
      halo.addColorStop(0, `rgba(255, 200, 90, ${0.8 * k * flick})`); halo.addColorStop(0.4, `rgba(255, 160, 50, ${0.35 * k * flick})`); halo.addColorStop(1, 'rgba(255, 140, 40, 0)');
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(at.x, at.y, hr, 0, Math.PI * 2); ctx.fill();
      // the flame: a small teardrop with a bright heart
      const f = Math.max(1.6 * px, unit * 0.03) * (0.9 + 0.1 * flick);
      ctx.beginPath(); ctx.moveTo(at.x, at.y - f * 1.6);
      ctx.quadraticCurveTo(at.x + f, at.y - f * 0.2, at.x, at.y + f * 0.7); ctx.quadraticCurveTo(at.x - f, at.y - f * 0.2, at.x, at.y - f * 1.6);
      ctx.fillStyle = `rgba(232, 120, 30, ${k})`; ctx.fill();
      ctx.fillStyle = `rgba(255, 236, 150, ${k * flick})`;
      ctx.beginPath(); ctx.arc(at.x, at.y - f * 0.1, f * 0.42, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}
