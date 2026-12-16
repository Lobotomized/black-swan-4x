// Black Swan client: menus, input, orders and panels on top of the ink map.
// This file wires the page up (buttons, pointer and keys) and starts the menu; the rest lives beside it:
// state.ts (what the client changes as it runs), menu.ts and options.ts (the start menu), sidepanel.ts and panels/ (one panel per mechanic),
// topbar.ts, screens.ts, input.ts, orders.ts, game.ts (the session).
import { effectText, wireFaceTips } from './cards';
import { frame, resize, startSession } from './game';
import { clearTargetTip, depositTip, focusTile, nextIdleUnit, pointers, previewTo, showDepositTip, showLegendTip, showRoute, up } from './input';
import { lastBattle } from './fieldNotes';
import { showMenu } from './menu';
import { watchPanels } from './panelMotion';
import { closeScreen, toggleScreen } from './screens';
import { RemoteSession } from './session';
import { exitMapMode, renderPanel } from './sidepanel';
import { $, canvas, overlay, renderer, ui } from './state';
import { hideToast, toast } from './toast';
import { enterPhoto, leavePhoto, photoAllowed, photoOn, togglePhoto } from './photo';
import { buildOrders, drawTop, endTurn, openTree } from './topbar';
import { chronicleOpen, closeChronicle, openChronicle, recordChronicle } from './chronicle';

window.addEventListener('resize', resize);
resize();
requestAnimationFrame(frame);
$('btn-end').onclick = () => endTurn();
$('btn-photo').onclick = () => enterPhoto();
$('btn-chronicle').onclick = () => { if (!ui.view) return; if (chronicleOpen()) closeChronicle(); else { recordChronicle(ui.view); openChronicle(ui.view); } };
$('btn-book').onclick = () => openTree('knowledge');
$('btn-march').onclick = () => {
  if (!ui.view || ui.submitted) return;
  ui.marching = !ui.marching;
  if (ui.marching) { ui.selection = null; renderPanel(); toast('Tap a tile on the map: all your units, settlers too, head there turn after turn (a settler told to found a city stays). Esc to cancel.', 0); }
  else { hideToast(); renderPanel(); }
  drawTop();
};
$('btn-idle').onclick = () => nextIdleUnit();
$('btn-battle').onclick = () => {
  const e = ui.view && lastBattle(ui.view.me);
  if (e?.tile === undefined) return;
  clearTargetTip(); ui.aiming = null; ui.shooting = null; ui.placing = null; ui.buyingTile = null; ui.marching = false;
  if (ui.openScreen) closeScreen();
  ui.selection = { kind: 'battle' }; renderPanel(); focusTile(e.tile);
};
$('btn-tech').onclick = () => toggleScreen('tech');
$('btn-diplo').onclick = () => toggleScreen('diplo');
$('btn-world').onclick = () => { renderer.otherWorld(); drawTop(); };
$('btn-spells').onclick = () => { ui.aiming = null; ui.selection = ui.selection?.kind === 'spells' ? null : { kind: 'spells' }; renderPanel(); };
$('btn-policies').onclick = () => { ui.selection = ui.selection?.kind === 'policies' ? null : { kind: 'policies' }; renderPanel(); };
$('btn-dynasty').onclick = () => { ui.selection = ui.selection?.kind === 'dynasty' ? null : { kind: 'dynasty' }; renderPanel(); };
$('btn-governors').onclick = () => { ui.selection = ui.selection?.kind === 'governors' ? null : { kind: 'governors' }; renderPanel(); };
$('btn-civics').onclick = () => { ui.selection = ui.selection?.kind === 'civics' ? null : { kind: 'civics' }; renderPanel(); };
$('btn-government').onclick = () => { ui.selection = ui.selection?.kind === 'government' ? null : { kind: 'government' }; renderPanel(); };
$('btn-victory').onclick = () => { ui.selection = ui.selection?.kind === 'victory' ? null : { kind: 'victory' }; renderPanel(); };
$('btn-log').onclick = () => { ui.selection = ui.selection?.kind === 'log' ? null : { kind: 'log' }; renderPanel(); };
setInterval(() => {
  const el = $('clock');
  if (!ui.view || !ui.clockTick || ui.view.winner !== null) { el.hidden = true; return; }
  const left = Math.max(0, Math.ceil((ui.clockEndsAt - Date.now()) / 1000));
  el.hidden = false;
  el.textContent = `⧗ ${left}s`;
  el.classList.toggle('urgent', left <= 3);
  if (!ui.submitted && ui.session?.draft && ui.view.players[ui.view.me].alive) ui.session.draft(buildOrders());
}, 250);
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) { ui.dragged = false; ui.downAt = { x: e.clientX, y: e.clientY }; }
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; ui.pinchDist = Math.hypot(a.x - b.x, a.y - b.y); }
});
canvas.addEventListener('pointermove', e => {
  const prev = pointers.get(e.pointerId);
  if (!prev) {
    const r = canvas.getBoundingClientRect();
    renderer.hoverTile = e.pointerType === 'mouse' ? renderer.tileAt(e.clientX - r.left, e.clientY - r.top) : null;
    if (e.pointerType === 'mouse') { if (renderer.hoverTile !== null) previewTo(renderer.hoverTile); else showRoute(); }
    if (renderer.hoverTile !== null || e.pointerType !== 'mouse' || !showLegendTip(e.clientX, e.clientY)) showDepositTip(renderer.hoverTile, e.clientX, e.clientY);
    return;
  }
  const cur = { x: e.clientX, y: e.clientY };
  if (pointers.size === 1) {
    if (Math.hypot(cur.x - ui.downAt.x, cur.y - ui.downAt.y) > 6) ui.dragged = true;
    if (ui.dragged) renderer.pan(cur.x - prev.x, cur.y - prev.y);
    if (ui.dragged) depositTip.hidden = true;
  } else if (pointers.size === 2) {
    pointers.set(e.pointerId, cur);
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    const r = canvas.getBoundingClientRect();
    if (ui.pinchDist) renderer.zoomAt((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, d / ui.pinchDist);
    ui.pinchDist = d; ui.dragged = true;
    return;
  }
  pointers.set(e.pointerId, cur);
});
canvas.addEventListener('pointerleave', e => { renderer.hoverTile = null; showDepositTip(null, 0, 0); if (e.pointerType === 'mouse') showRoute(); });
/** Hovering a tile with a known resource deposit names the resource and says who works it. */
wireFaceTips();
depositTip.className = 'map-tip';
depositTip.hidden = true;
document.body.appendChild(depositTip);
// Photo mode: a tap only pans and zooms, it never selects or orders
canvas.addEventListener('pointerup', e => { if (photoOn()) { pointers.delete(e.pointerId); if (pointers.size < 2) ui.pinchDist = 0; return; } up(e); });
canvas.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); ui.pinchDist = 0; });
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const r = canvas.getBoundingClientRect();
  renderer.zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.12 : 1 / 1.12);
}, { passive: false });
window.addEventListener('keydown', e => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  // Photo mode: Esc returns to the game, and no other key acts on the hidden interface; P opens and closes it
  if (photoOn()) { if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') { e.preventDefault(); leavePhoto(); } return; }
  if ((e.key === 'p' || e.key === 'P') && !e.ctrlKey && !e.metaKey && !e.altKey && photoAllowed() && overlay.hidden && !ui.openScreen && !(e.target as HTMLElement).closest?.('textarea,select')) { togglePhoto(); return; }
  if (e.key === 'Enter' && !ui.openScreen && !(e.target as HTMLElement).closest('button,[role="button"],select,textarea')) endTurn();
  if (e.key === 'Tab' && ui.view && overlay.hidden && !ui.openScreen && !(e.target as HTMLElement).closest?.('#panel, #screen')) { e.preventDefault(); nextIdleUnit(e.shiftKey); return; }
  if (e.key === 'Escape' && ui.pendingMove !== null) { clearTargetTip(); hideToast(); showRoute(); return; }
  if (e.key === 'Escape') clearTargetTip();
  if (e.key === 'Escape') {
    if (ui.openScreen) closeScreen();
    else if (!exitMapMode()) { ui.selection = null; renderPanel(); }
  }
});
void effectText;
// Opening panels: panels that open slide or unfurl into place (a look only)
watchPanels();
// resume an online game after a reload
const remote = (() => { try { return JSON.parse(localStorage.getItem('blackswan.remote') ?? 'null'); } catch { return null; } })();
const params = new URLSearchParams(location.search);
if (params.get('rejoin') === '1' && remote) startSession(new RemoteSession(remote.url, { t: 'rejoin', code: remote.code, token: remote.token }));
else showMenu();
if ('serviceWorker' in navigator && location.protocol !== 'file:' && import.meta.env.PROD) navigator.serviceWorker.register('sw.js').catch(() => {});
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__bs = { renderer, get view() { return ui.view; }, get session() { return ui.session; } };
