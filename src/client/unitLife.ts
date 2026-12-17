// Living units (start menu, Map section): unit pieces stir while they stand still, each in the way of its body (see
// unitKinds.ts): fliers hover over their shadow, tree-folk sway and drop a leaf now and then, the undead rattle, beasts
// breathe, ships and swimmers bob, machines glow at the seams, and soldiers shift their weight. A unit of a school adds
// its colour: a halo over a Holy flier, a glitter trail behind a Nature one, a wisp of smoke from the Death. A ghost of
// a thing (the Ghost Ship) is see-through, with a lantern. A look only: it reads the view and changes nothing in play.
// With Animations off, or reduce motion set on the device, everything holds still (the halo and the lantern stay).
import type { Point } from '../core/grid';
import { type School, SCHOOL_INK, type UnitBody } from './unitKinds';

/** How a standing piece is posed this frame: an offset (in units of its radius), a tilt, a squash and its opacity. */
export interface Pose { dx: number; dy: number; rot: number; sy: number; alpha: number }
const REST: Pose = { dx: 0, dy: 0, rot: 0, sy: 1, alpha: 1 };

/** Each piece keeps its own time, so a stack of soldiers never moves in step. */
const phaseOf = (id: number) => ((id * 2654435761) >>> 0) / 4294967296;

/** The pose of a standing unit of this body at time `now` (ms). Ghosts are see-through even when still. */
export function idlePose(body: UnitBody, id: number, now: number, still: boolean, ghost = false): Pose {
  const alpha = ghost ? 0.62 : 1;
  if (still) return { ...REST, dy: body === 'flier' ? -0.18 : 0, alpha };
  const ph = phaseOf(id), t = now / 1000 + ph * 10, s = (f: number) => Math.sin(t * f * Math.PI * 2);
  switch (body) {
    case 'flier': return { ...REST, dy: -0.18 + s(0.45) * 0.09, rot: s(0.3) * 0.03, alpha };
    case 'ship': return { ...REST, dy: s(0.35) * 0.04, rot: s(0.28) * 0.06, alpha };
    case 'swimmer': return { ...REST, dy: s(0.22) * 0.05, rot: s(0.18) * 0.04, alpha };
    case 'tree': return { ...REST, rot: s(0.2) * 0.045, alpha };
    case 'beast': return { ...REST, sy: 1 + s(0.5) * 0.025, alpha };
    case 'undead': {
      // a rattle of about a fifth of a second, every three seconds or so
      const k = (t / 3.1) % 1, shake = k < 0.07 ? Math.sin(k / 0.07 * Math.PI * 6) * 0.05 : 0;
      return { ...REST, dx: shake, rot: shake * 0.6, alpha };
    }
    case 'machine': return { ...REST, alpha };
    case 'civilian': return { ...REST, dy: s(0.4) * 0.012, alpha };
    default: return { ...REST, dx: s(0.16) * 0.025, alpha };
  }
}

/** Where a flier's shadow lies, below the piece (it stays on the ground while the piece hovers). */
export const hovers = (body: UnitBody) => body === 'flier';

/** Small touches drawn over (or under, for the shadow) a standing piece: `at` is where the piece stands, `r` its radius. */
export function drawIdleTouches(ctx: CanvasRenderingContext2D, body: UnitBody, school: School | undefined, ghost: boolean, id: number, at: Point, r: number, now: number, px: number, still: boolean) {
  const ph = phaseOf(id), t = now / 1000 + ph * 10;
  const col = SCHOOL_INK[school ?? 'plain'];
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (body === 'flier' && school === 'holy') {
    // a halo floating over it, catching the light
    const y = at.y - r * 1.25 + (still ? 0 : Math.sin(t * 0.45 * Math.PI * 2) * r * 0.09);
    ctx.beginPath(); ctx.ellipse(at.x, y, r * 0.5, r * 0.16, 0, 0, Math.PI * 2);
    ctx.strokeStyle = col.glow; ctx.lineWidth = r * 0.16; ctx.globalAlpha = 0.55; ctx.stroke();
    ctx.strokeStyle = col.ink; ctx.lineWidth = Math.max(0.8 * px, r * 0.05); ctx.globalAlpha = 0.9; ctx.stroke();
  } else if (body === 'flier' && !still) {
    // a short glitter trail circling behind it (Nature's in green and gold, others in their own colour)
    for (let k = 0; k < 5; k++) {
      const a = t * 1.6 - k * 0.42, rr = r * (1.05 + 0.08 * Math.sin(t + k));
      const x = at.x + Math.cos(a) * rr, y = at.y - r * 0.2 + Math.sin(a) * rr * 0.45;
      const s = r * (0.13 - k * 0.02);
      ctx.globalAlpha = 0.85 - k * 0.16;
      ctx.fillStyle = k % 2 ? '#e9cf6a' : col.glow;
      star(ctx, x, y, s);
    }
  }
  if (body === 'tree' && !still) {
    // a leaf now and then, drifting down from the crown and swinging as it falls (one every five seconds or so)
    const k = (t / 5.3) % 1;
    if (k < 0.45) {
      const f = k / 0.45, x = at.x + r * (0.5 + Math.sin(f * Math.PI * 3) * 0.25), y = at.y - r * 0.7 + f * r * 1.5;
      ctx.globalAlpha = Math.min(1, (1 - f) * 2.5);
      leaf(ctx, x, y, r * 0.16, f * 5 + ph * 6, school === 'nature' ? '#6f9c3f' : '#9c8a3f', px);
    }
  }
  if (body === 'undead' && school === 'death' && !still) {
    // a thin wisp of grave smoke curling up behind it
    const k = (t / 2.6) % 1;
    ctx.globalAlpha = 0.35 * Math.sin(k * Math.PI);
    ctx.strokeStyle = col.ink; ctx.lineWidth = r * 0.12;
    const x0 = at.x - r * 0.75, y0 = at.y + r * 0.1;
    ctx.beginPath(); ctx.moveTo(x0, y0);
    ctx.bezierCurveTo(x0 - r * 0.25, y0 - r * 0.4 * (0.6 + k), x0 + r * 0.2, y0 - r * 0.7 * (0.6 + k), x0 - r * 0.1, y0 - r * (0.6 + k * 0.7));
    ctx.stroke();
  }
  if (body === 'machine') {
    // seams that glow and fade slowly, like an ember breathing
    const glow = still ? 0.35 : 0.2 + 0.3 * (0.5 + 0.5 * Math.sin(t * 0.5 * Math.PI * 2));
    ctx.globalAlpha = glow;
    ctx.strokeStyle = school ? col.glow : '#e2a34a'; ctx.lineWidth = Math.max(0.8 * px, r * 0.07);
    ctx.beginPath(); ctx.arc(at.x, at.y - r * 0.15, r * 1.08, -2.2, -0.9); ctx.stroke();
    ctx.beginPath(); ctx.arc(at.x, at.y - r * 0.15, r * 1.08, 0.9, 2.2); ctx.stroke();
  }
  if (ghost) {
    // a lantern swinging at the bow, in a pale sick green
    const sw = still ? 0 : Math.sin(t * 0.6 * Math.PI * 2) * 0.25;
    const lx = at.x + r * 0.95 + Math.sin(sw) * r * 0.2, ly = at.y - r * 0.85 + Math.cos(sw) * r * 0.1;
    const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, r * 0.6);
    g.addColorStop(0, 'rgba(175, 236, 150, 0.75)'); g.addColorStop(1, 'rgba(175, 236, 150, 0)');
    ctx.globalAlpha = still ? 0.8 : 0.65 + 0.25 * Math.sin(t * 2.3);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(lx, ly, r * 0.6, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1; ctx.fillStyle = '#d9f5c4'; ctx.beginPath(); ctx.arc(lx, ly, r * 0.1, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** A flier's shadow on the ground under it, smaller and fainter as it rises. */
export function drawHoverShadow(ctx: CanvasRenderingContext2D, at: Point, r: number, lift: number) {
  ctx.save();
  ctx.beginPath(); ctx.ellipse(at.x, at.y + r * 0.78, r * (0.75 - lift * 0.4), r * 0.18, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(40, 28, 16, 1)'; ctx.globalAlpha = 0.16 - lift * 0.08; ctx.fill();
  ctx.restore();
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.beginPath();
  ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.3, y - s * 0.3); ctx.lineTo(x + s, y); ctx.lineTo(x + s * 0.3, y + s * 0.3);
  ctx.lineTo(x, y + s); ctx.lineTo(x - s * 0.3, y + s * 0.3); ctx.lineTo(x - s, y); ctx.lineTo(x - s * 0.3, y - s * 0.3);
  ctx.closePath(); ctx.fill();
}
export function leaf(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rot: number, fill: string, px: number) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.beginPath(); ctx.moveTo(-s, 0); ctx.quadraticCurveTo(0, -s * 0.75, s, 0); ctx.quadraticCurveTo(0, s * 0.75, -s, 0); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = '#2f3b1a'; ctx.lineWidth = Math.max(0.4 * px, s * 0.12); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-s * 0.9, 0); ctx.lineTo(s * 0.8, 0); ctx.stroke();
  ctx.restore();
}
