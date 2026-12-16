// Siege camps (start menu, Map section): a city under siege is ringed by the besiegers' camp: tents, campfires and an
// earthwork siege line on the sides they hold. A look only: it reads what you can already see on the map.
import type { Grid, Point } from '../core/grid';
import type { PlayerView } from '../core/view';
import { seeded } from './ink';

type City = PlayerView['cities'][number];

/** One besieged city: the tiles beside it where hostile fighters stand (their camps), and who holds each. */
export interface SiegeSite { city: number; tile: number; camps: { tile: number; owner: number }[] }

/** At most this many camps around one city, so a crowd of units stays readable. */
export const MAX_CAMPS = 4;

/** Two realms at peace (a truce) never besiege each other. */
const atPeace = (v: PlayerView, a: number, b: number) => v.diplomacy?.relations.some(r => (r.a === a && r.b === b) || (r.a === b && r.b === a)) ?? false;

/** A unit that can fight (not a civilian, and with an attack). */
function fighter(v: PlayerView, u: PlayerView['units'][number]) {
  const t = v.unitTypes[u.type];
  if (t?.cls === 'civilian') return false;
  return u.attack.some(f => f && f.value > 0);
}

/**
 * The cities you can see that are under siege: a hostile fighter you can see stands next to the city, or a siege was
 * fought at it this turn or the last (when its besiegers are out of sight, the camp stands on the side of the fight).
 */
export function siegeSites(g: Grid, v: PlayerView): SiegeSite[] {
  const out: SiegeSite[] = [];
  const byTile = new Map<number, PlayerView['units']>();
  for (const u of v.units) {
    if (u.carriedBy !== undefined || !v.visible[u.tile]) continue;
    const list = byTile.get(u.tile); if (list) list.push(u); else byTile.set(u.tile, [u]);
  }
  for (const c of v.cities) {
    if (!v.visible[c.tile]) continue;
    const camps: SiegeSite['camps'] = [];
    for (const n of g.neighbors(c.tile)) {
      const foe = byTile.get(n)?.find(u => u.owner !== c.owner && !atPeace(v, u.owner, c.owner) && fighter(v, u));
      if (foe && v.terrain[n] !== 'water') camps.push({ tile: n, owner: foe.owner });
    }
    if (!camps.length) {
      // a fresh siege report on this city: camp on the side its attacker came from, if we know it
      const e = v.events.find(e => e.kind === 'siege' && e.tile === c.tile && e.turn >= v.turn - 1);
      if (e) {
        const by = e.players.find(p => p !== c.owner);
        const from = typeof e.data?.from === 'number' ? e.data.from as number : undefined;
        const n = from !== undefined && g.neighbors(c.tile).includes(from) ? from : g.neighbors(c.tile).find(t => v.terrain[t] && v.terrain[t] !== 'water');
        if (n !== undefined && by !== undefined) camps.push({ tile: n, owner: by });
      }
    }
    if (camps.length) out.push({ city: c.id, tile: c.tile, camps: camps.slice(0, MAX_CAMPS) });
  }
  return out;
}

/** Draws the camps of every besieged city. `still`: no flicker or drifting smoke. */
export function drawSiegeCamps(ctx: CanvasRenderingContext2D, g: Grid, v: PlayerView, sites: SiegeSite[], now: number, px: number, still: boolean,
  rect: { x0: number; y0: number; x1: number; y1: number }, inked: boolean) {
  const unit = g.tileScale(), t = still ? 0 : now / 1000;
  const ink = inked ? '#3a2a1a' : '#4a3a2a';
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const s of sites) {
    const p = g.center(s.tile);
    if (p.x < rect.x0 - unit * 2 || p.x > rect.x1 + unit * 2 || p.y < rect.y0 - unit * 2 || p.y > rect.y1 + unit * 2) continue;
    for (const camp of s.camps) {
      const q = g.center(camp.tile);
      const a = Math.atan2(q.y - p.y, q.x - p.x), dist = Math.hypot(q.x - p.x, q.y - p.y);
      const col = v.players[camp.owner]?.color ?? '#7a2a1a';
      const rng = seeded(s.city * 131 + camp.tile * 7 + 1);
      // the siege line: an earthwork arc with stakes, on the camp's side of the city
      const R = dist * 0.46, span = 0.55;
      ctx.strokeStyle = 'rgba(92, 64, 36, 0.75)'; ctx.lineWidth = Math.max(2 * px, unit * 0.045);
      ctx.beginPath(); ctx.arc(p.x, p.y, R, a - span, a + span); ctx.stroke();
      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1 * px, unit * 0.012);
      for (let k = 0; k <= 6; k++) {
        const b = a - span + (2 * span * k) / 6;
        const x0 = p.x + Math.cos(b) * R, y0 = p.y + Math.sin(b) * R;
        const x1 = p.x + Math.cos(b) * (R - unit * 0.07), y1 = p.y + Math.sin(b) * (R - unit * 0.07) - unit * 0.02;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
      // the camp: two tents in the besieger's colour and a campfire between them, past the line
      const cx = p.x + Math.cos(a) * dist * 0.62, cy = p.y + Math.sin(a) * dist * 0.62;
      const side = { x: -Math.sin(a), y: Math.cos(a) };
      for (const k of [-1, 1]) {
        const w = unit * (0.11 + rng.next() * 0.03), h = w * 0.95;
        const tx = cx + side.x * k * unit * 0.2, ty = cy + side.y * k * unit * 0.2;
        tent(ctx, { x: tx, y: ty }, w, h, col, ink, px, unit);
      }
      campfire(ctx, { x: cx, y: cy + unit * 0.04 }, unit, px, t, rng.next() * 10, still);
    }
  }
  ctx.restore();
}

function tent(ctx: CanvasRenderingContext2D, at: Point, w: number, h: number, col: string, ink: string, px: number, unit: number) {
  ctx.beginPath(); ctx.moveTo(at.x - w, at.y + h * 0.4); ctx.lineTo(at.x, at.y - h * 0.6); ctx.lineTo(at.x + w, at.y + h * 0.4); ctx.closePath();
  ctx.fillStyle = '#efe4c8'; ctx.fill();
  ctx.save(); ctx.globalAlpha = 0.55; ctx.fillStyle = col; ctx.fill(); ctx.restore();
  ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1 * px, unit * 0.012); ctx.stroke();
  // the door flap and the pennant on the ridge pole
  ctx.beginPath(); ctx.moveTo(at.x, at.y - h * 0.6); ctx.lineTo(at.x - w * 0.18, at.y + h * 0.4); ctx.moveTo(at.x, at.y - h * 0.6); ctx.lineTo(at.x + w * 0.18, at.y + h * 0.4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(at.x, at.y - h * 0.6); ctx.lineTo(at.x, at.y - h * 1.05); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(at.x, at.y - h * 1.05); ctx.lineTo(at.x + w * 0.45, at.y - h * 0.92); ctx.lineTo(at.x, at.y - h * 0.8); ctx.closePath();
  ctx.fillStyle = col; ctx.fill();
}

function campfire(ctx: CanvasRenderingContext2D, at: Point, unit: number, px: number, t: number, ph: number, still: boolean) {
  const f = Math.max(2 * px, unit * 0.04);
  const flick = still ? 1 : 0.8 + 0.2 * Math.sin(t * 9 + ph) * Math.sin(t * 3.7 + ph * 2);
  // glow, logs, flame
  const glow = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, f * 3.2);
  glow.addColorStop(0, `rgba(255, 170, 60, ${0.45 * flick})`); glow.addColorStop(1, 'rgba(255, 150, 40, 0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(at.x, at.y, f * 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#4a2e18'; ctx.lineWidth = Math.max(1.2 * px, f * 0.35);
  ctx.beginPath(); ctx.moveTo(at.x - f, at.y + f * 0.5); ctx.lineTo(at.x + f, at.y + f * 0.1); ctx.moveTo(at.x + f, at.y + f * 0.5); ctx.lineTo(at.x - f, at.y + f * 0.1); ctx.stroke();
  const fh = f * 1.6 * flick;
  ctx.beginPath(); ctx.moveTo(at.x, at.y - fh); ctx.quadraticCurveTo(at.x + f * 0.8, at.y, at.x, at.y + f * 0.3); ctx.quadraticCurveTo(at.x - f * 0.8, at.y, at.x, at.y - fh);
  ctx.fillStyle = '#e8781e'; ctx.fill();
  ctx.fillStyle = '#ffe596'; ctx.beginPath(); ctx.arc(at.x, at.y - f * 0.1, f * 0.35, 0, Math.PI * 2); ctx.fill();
  // a thin plume of smoke rising and leaning with the wind
  for (let k = 0; k < 4; k++) {
    const life = still ? k / 4 : ((t * 0.35 + k / 4 + ph) % 1);
    const sx = at.x + Math.sin(life * 4 + ph) * f * 0.6 + life * f * 2, sy = at.y - fh - life * unit * 0.4;
    ctx.fillStyle = `rgba(120, 112, 104, ${0.35 * (1 - life)})`;
    ctx.beginPath(); ctx.arc(sx, sy, f * (0.4 + life * 0.9), 0, Math.PI * 2); ctx.fill();
  }
}
