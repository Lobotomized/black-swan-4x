// Building scaffolds (start menu, Map section): while one of your cities builds a building, a wonder or a district,
// scaffolding rises beside it, taller as the work goes on, with a small crane swinging its load. When the building
// is finished (or the city turns to something else) the scaffolding comes down. A look only.
import type { Grid } from '../core/grid';
import type { PlayerView } from '../core/view';

type City = PlayerView['cities'][number];

/** How far along a city's building is (0-1), or null when it is not building one (or it is not yours). */
export function scaffoldOf(c: City): number | null {
  if (!c.mine || !c.build) return null;
  const kind = c.build.split(':')[0];
  if (kind !== 'building' && kind !== 'district') return null;
  const cost = c.buildCost ?? 0;
  return cost > 0 ? Math.max(0, Math.min(1, (c.progress ?? 0) / cost)) : 0;
}

/** Draws the scaffolding and crane beside a city whose building is `done` (0-1) along. `still`: the crane holds still. */
export function drawScaffold(ctx: CanvasRenderingContext2D, g: Grid, c: City, done: number, now: number, px: number, still: boolean, inked: boolean) {
  const unit = g.tileScale() * 1.3, p = g.center(c.tile), t = still ? 0 : now / 1000;
  const wood = inked ? '#5a3c1e' : '#6e4a26', rope = 'rgba(50, 36, 20, 0.85)';
  const lw = Math.max(1 * px, unit * 0.013);
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // the scaffold: a frame of poles and boards at the town's lower left, one storey more for each third of the work
  const x0 = p.x - unit * 0.4, base = p.y + unit * 0.14, w = unit * 0.2, storey = unit * 0.1;
  const storeys = 1 + Math.min(2, Math.floor(done * 3));
  const top = base - storeys * storey;
  // the walls going up inside the frame: a pale block that fills as the work is done
  ctx.fillStyle = 'rgba(214, 196, 160, 0.95)';
  const wallH = Math.max(storey * 0.4, (base - top) * (0.25 + 0.75 * done));
  ctx.fillRect(x0 + w * 0.12, base - wallH, w * 0.76, wallH);
  ctx.strokeStyle = 'rgba(90, 70, 50, 0.6)'; ctx.lineWidth = lw * 0.8; ctx.strokeRect(x0 + w * 0.12, base - wallH, w * 0.76, wallH);
  ctx.strokeStyle = wood; ctx.lineWidth = lw;
  ctx.beginPath();
  for (const x of [x0, x0 + w / 2, x0 + w]) { ctx.moveTo(x, base); ctx.lineTo(x, top - storey * 0.25); }
  for (let k = 0; k <= storeys; k++) { const y = base - k * storey; ctx.moveTo(x0 - w * 0.08, y); ctx.lineTo(x0 + w * 1.08, y); }
  // cross braces
  for (let k = 0; k < storeys; k++) { const y = base - k * storey; ctx.moveTo(x0, y); ctx.lineTo(x0 + w / 2, y - storey); ctx.moveTo(x0 + w, y); ctx.lineTo(x0 + w / 2, y - storey); }
  ctx.stroke();
  // the crane: a mast beside the scaffold, a jib that swings slowly, and a load on its rope
  const mx = x0 + w + unit * 0.06, mTop = top - storey * 1.2;
  ctx.lineWidth = lw * 1.2; ctx.strokeStyle = wood;
  ctx.beginPath(); ctx.moveTo(mx, base); ctx.lineTo(mx, mTop); ctx.stroke();
  // a little A-frame foot
  ctx.beginPath(); ctx.moveTo(mx - unit * 0.035, base); ctx.lineTo(mx, base - unit * 0.06); ctx.lineTo(mx + unit * 0.035, base); ctx.stroke();
  const swing = still ? 0.35 : 0.35 + 0.3 * Math.sin(t * 0.6 + c.id);
  const jl = unit * 0.24, jx = mx - Math.cos(swing) * jl, jy = mTop + Math.sin(swing) * jl * 0.15;
  ctx.beginPath(); ctx.moveTo(mx + unit * 0.05, mTop + unit * 0.01); ctx.lineTo(jx, jy); ctx.stroke();
  // stay rope from the mast top to the jib end
  ctx.strokeStyle = rope; ctx.lineWidth = lw * 0.6;
  ctx.beginPath(); ctx.moveTo(mx, mTop - unit * 0.04); ctx.lineTo(jx, jy); ctx.moveTo(mx, mTop - unit * 0.04); ctx.lineTo(mx + unit * 0.05, mTop + unit * 0.01); ctx.stroke();
  // the hoist: the load rises and falls as it is worked
  const lift = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 0.9 + c.id * 2);
  const drop = unit * (0.08 + 0.12 * lift), sway = still ? 0 : Math.sin(t * 1.7 + c.id) * unit * 0.012;
  ctx.beginPath(); ctx.moveTo(jx, jy); ctx.lineTo(jx + sway, jy + drop); ctx.stroke();
  const s = unit * 0.035;
  ctx.fillStyle = '#9a8f80'; ctx.fillRect(jx + sway - s, jy + drop, s * 2, s * 1.4);
  ctx.strokeStyle = 'rgba(50, 40, 30, 0.8)'; ctx.lineWidth = lw * 0.6; ctx.strokeRect(jx + sway - s, jy + drop, s * 2, s * 1.4);
  ctx.restore();
}
