// Photo mode (start menu look, in Map pieces and frame): the Photo button (or P) hides every panel and button so only the
// map is left; the player pans and zooms to frame a shot, and Save image downloads it as a PNG with a small cartouche
// giving the map's name and the turn. Esc or Back returns to the game. A look only: nothing about the match changes,
// and the picture shows only what the player knows (it is the map as drawn for them).
import { INK, PAPER_LIGHT, SEPIA } from './ink';
import { mapName } from './mapFrame';
import { mapLookOn } from './mapLooks';
import { canvas, renderer, ui } from './state';
import { renderPanel } from './sidepanel';
import { hideToast } from './toast';

let bar: HTMLDivElement | null = null;

export const photoOn = () => document.body.classList.contains('photo-mode');
/** Whether the match offers photo mode (the Photo button and the P key). */
export const photoAllowed = () => !!ui.view && mapLookOn('photoMode', ui.view.seed);

export function enterPhoto() {
  if (photoOn() || !photoAllowed()) return;
  // a clean map: no selection, hover, planned routes or notes over it
  ui.selection = null; renderPanel(); hideToast();
  renderer.photo = true;
  document.body.classList.add('photo-mode');
  bar = document.createElement('div');
  bar.className = 'photo-bar';
  bar.innerHTML = `<span class="photo-hint">Drag to pan, scroll or pinch to zoom</span>
    <button class="ink-btn primary" type="button" data-photo="save">Save image</button>
    <button class="ink-btn" type="button" data-photo="back">Back</button>`;
  bar.querySelector<HTMLButtonElement>('[data-photo="save"]')!.onclick = () => savePhoto();
  bar.querySelector<HTMLButtonElement>('[data-photo="back"]')!.onclick = () => leavePhoto();
  (document.getElementById('app') ?? document.body).appendChild(bar);
}

export function leavePhoto() {
  if (!photoOn()) return;
  document.body.classList.remove('photo-mode');
  renderer.photo = false;
  bar?.remove(); bar = null;
}

export const togglePhoto = () => (photoOn() ? leavePhoto() : enterPhoto());

/** The picture: the map as it is on screen now, at the screen's full resolution, with a cartouche in its corner. */
export function photoImage(): HTMLCanvasElement {
  const v = ui.view!;
  const out = document.createElement('canvas');
  out.width = canvas.width; out.height = canvas.height;
  const ctx = out.getContext('2d')!;
  renderer.draw(performance.now());
  ctx.drawImage(canvas, 0, 0);
  // the cartouche: the map's name and the turn, bottom right
  const s = out.width / Math.max(1, canvas.getBoundingClientRect().width);
  const title = mapName(v.seed), sub = `${v.players[v.me]?.name ?? ''} · turn ${v.turn}`;
  ctx.font = `${17 * s}px Georgia, serif`;
  const w = Math.max(ctx.measureText(title).width, (ctx.font = `italic ${12 * s}px Georgia, serif`, ctx.measureText(sub).width)) + 32 * s, h = 50 * s;
  const x = out.width - w - 14 * s, y = out.height - h - 14 * s;
  ctx.fillStyle = PAPER_LIGHT; ctx.globalAlpha = 0.94; ctx.fillRect(x, y, w, h); ctx.globalAlpha = 1;
  ctx.strokeStyle = INK; ctx.lineWidth = 1.5 * s; ctx.strokeRect(x, y, w, h);
  ctx.lineWidth = 0.8 * s; ctx.strokeRect(x + 4 * s, y + 4 * s, w - 8 * s, h - 8 * s);
  ctx.textAlign = 'center'; ctx.fillStyle = INK;
  ctx.font = `${17 * s}px Georgia, serif`; ctx.fillText(title, x + w / 2, y + 24 * s);
  ctx.font = `italic ${12 * s}px Georgia, serif`; ctx.fillStyle = SEPIA; ctx.fillText(sub, x + w / 2, y + 40 * s);
  return out;
}

export function savePhoto() {
  if (!ui.view) return;
  const turn = ui.view.turn;
  photoImage().toBlob(blob => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `black-swan-turn-${turn}.png`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }, 'image/png');
}
