// Map lighting (start menu, Map section): a paper grain under the tiles, soft shadows under units and cities, and a
// gentle vignette with a warm light from the top left. A look only: Off draws the map as before.
import { seeded } from './ink';

/** Paper grain over the drawn tiles of a cached terrain layer: fibres, specks and faint pooled washes, laid only where the
 *  layer already has paint ("source-atop"), so the blank parchment and the unknown land keep their own look. */
export function grainLayer(ctx: CanvasRenderingContext2D, w: number, h: number, S: number, seed: number) {
  const rng = seeded(seed * 13 + 0x9a9e);
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  // pooled washes: the watercolour gathers darker in some places and thins in others
  const pools = Math.ceil((w * h) / (S * S * 3));
  for (let k = 0; k < pools; k++) {
    const x = rng.next() * w, y = rng.next() * h, r = S * (0.6 + rng.next() * 1.4), dark = rng.next() < 0.55;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, dark ? `rgba(92, 64, 30, ${0.05 + rng.next() * 0.05})` : `rgba(255, 250, 235, ${0.06 + rng.next() * 0.06})`);
    g.addColorStop(1, dark ? 'rgba(92, 64, 30, 0)' : 'rgba(255, 250, 235, 0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // fibres: short, faint curved strokes in every direction
  ctx.lineCap = 'round';
  const fibres = Math.ceil((w * h) / (S * S) * 9);
  for (let k = 0; k < fibres; k++) {
    const x = rng.next() * w, y = rng.next() * h, a = rng.next() * Math.PI, l = S * (0.05 + rng.next() * 0.12);
    ctx.strokeStyle = rng.next() < 0.7 ? 'rgba(70, 48, 24, 0.10)' : 'rgba(255, 252, 240, 0.16)';
    ctx.lineWidth = 0.5 + rng.next() * 0.6;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(a + 0.4) * l * 0.5, y + Math.sin(a + 0.4) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  // specks of tooth in the paper
  const specks = Math.ceil((w * h) / (S * S) * 22);
  for (let k = 0; k < specks; k++) {
    const x = rng.next() * w, y = rng.next() * h;
    ctx.fillStyle = rng.next() < 0.6 ? 'rgba(60, 40, 20, 0.13)' : 'rgba(255, 252, 240, 0.2)';
    ctx.fillRect(x, y, 0.8 + rng.next(), 0.8 + rng.next());
  }
  ctx.restore();
}

/** A soft shadow on the ground: an ellipse that fades out from its middle, offset down and right (the light is top left). */
export function softShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, strength = 1) {
  if (rx <= 0 || ry <= 0) return;
  ctx.save();
  ctx.translate(x, y); ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx);
  g.addColorStop(0, `rgba(42, 26, 12, ${0.34 * strength})`);
  g.addColorStop(0.55, `rgba(42, 26, 12, ${0.16 * strength})`);
  g.addColorStop(1, 'rgba(42, 26, 12, 0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** The light over the whole screen: a warm glow from the top left and a gentle vignette that darkens the edges.
 *  `mist`: the Mist colours (a cool grey vignette instead of a brown one). Drawn in screen pixels. */
export function drawLight(ctx: CanvasRenderingContext2D, W: number, H: number, mist: boolean) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const m = Math.min(W, H), M = Math.max(W, H);
  // warm light: a soft glow over the upper left
  const lx = W * 0.22, ly = H * 0.15;
  const light = ctx.createRadialGradient(lx, ly, 0, lx, ly, M * 0.75);
  light.addColorStop(0, mist ? 'rgba(255, 255, 250, 0.10)' : 'rgba(255, 236, 190, 0.12)');
  light.addColorStop(1, 'rgba(255, 236, 190, 0)');
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = light; ctx.fillRect(0, 0, W, H);
  // vignette: clear over most of the screen, darker toward the corners (gentler on a small screen)
  ctx.globalCompositeOperation = 'source-over';
  const small = m < 700 ? 0.7 : 1;
  const vig = ctx.createRadialGradient(W / 2, H * 0.48, m * 0.42, W / 2, H * 0.48, Math.hypot(W, H) * 0.62);
  const tone = mist ? '22, 28, 38' : '48, 28, 10';
  vig.addColorStop(0, `rgba(${tone}, 0)`);
  vig.addColorStop(0.6, `rgba(${tone}, ${0.10 * small})`);
  vig.addColorStop(1, `rgba(${tone}, ${0.30 * small})`);
  ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);
  ctx.restore();
}
