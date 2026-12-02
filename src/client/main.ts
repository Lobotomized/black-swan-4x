// Black Swan client: menus, input, orders and panels on top of the ink map.
import { Grid } from '../core/grid';
import type { GridShape } from '../core/grid';
import type { Orders, Topic } from '../core/types';
import type { PlayerView, ViewCity, ViewUnit } from '../core/view';
import { PLAYER_COLORS, PLAYER_NAMES } from '../gen/game';
import { faceSVG, sigilSVG, sigilSpec } from './ink';
import { MapRenderer } from './render';
import { LocalSession, RemoteSession, type Session, type SessionEvent } from './session';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

const canvas = $<HTMLCanvasElement>('map');
const renderer = new MapRenderer(canvas);
const panel = $('panel');
const overlay = $('overlay');
const topbar = $('topbar');

let session: Session | null = null;
let view: PlayerView | null = null;
let grid: Grid | null = null;

// ---------------------------------------------------------------- orders kept by the client
const goals = new Map<number, number>(); // unit → destination tile (kept across turns)
const paths = new Map<number, number[]>();
const found = new Set<number>();
const unitPonder = new Map<number, Topic | null>();
const cityBuild = new Map<number, string | null>();
const cityPonder = new Map<number, Topic>();
let submitted = false;

type Selection = { kind: 'unit'; id: number } | { kind: 'city'; id: number } | { kind: 'tile'; tile: number } | { kind: 'book' } | { kind: 'log' } | null;
let selection: Selection = null;

// ---------------------------------------------------------------- loop
function frame(now: number) {
  renderer.draw(now);
  requestAnimationFrame(frame);
}
function resize() { renderer.resize(); }
window.addEventListener('resize', resize);
resize();
requestAnimationFrame(frame);

// ---------------------------------------------------------------- session wiring
function startSession(s: Session) {
  session?.close?.();
  session = s;
  goals.clear(); paths.clear(); found.clear(); unitPonder.clear(); cityBuild.clear(); cityPonder.clear();
  view = null;
  s.subscribe(onSessionEvent);
}

function onSessionEvent(e: SessionEvent) {
  if (e.type === 'view') return applyView(e.view);
  if (e.type === 'handoff') return showHandoff(e.name, e.color);
  if (e.type === 'waiting') return toast(`Waiting for ${e.waitingFor.join(', ')}…`, 0);
  if (e.type === 'lobby') return showLobby(e);
  if (e.type === 'error') return toast(e.message, 5000);
}

function applyView(v: PlayerView) {
  const animate = !!view && view.me === v.me && v.turn !== view.turn;
  const newTurn = !view || v.turn !== view.turn || v.me !== view.me;
  view = v;
  grid = new Grid(v.grid);
  overlay.hidden = true;
  topbar.hidden = false;
  renderer.setView(v, animate);
  if (newTurn) {
    submitted = false;
    paths.clear(); found.clear(); unitPonder.clear(); cityBuild.clear(); cityPonder.clear();
    // keep marching toward stored destinations
    for (const [uid, goal] of [...goals]) {
      const u = v.units.find(x => x.id === uid && x.mine);
      if (!u || u.tile === goal) { goals.delete(uid); continue; }
      const p = planPath(u, goal);
      if (p.length) paths.set(uid, p); else goals.delete(uid);
    }
    if (!renderer.selectedUnit && !renderer.selectedCity) {
      const cap = v.cities.find(c => c.mine && c.capital);
      if (cap && v.turn <= 1) { renderer.cam.scale = Math.max(renderer.cam.scale, Math.min(70, window.innerWidth / 12)); renderer.centerOn(cap.tile); }
    }
    hideToast();
  }
  const sel = selection;
  if (sel?.kind === 'unit' && !v.units.some(u => u.id === sel.id)) selection = null;
  if (sel?.kind === 'city' && !v.cities.some(c => c.id === sel.id)) selection = null;
  renderer.plannedPaths = paths;
  drawTop();
  if (newTurn && v.events.length && v.turn > 1) selection = selection ?? { kind: 'log' };
  renderPanel();
  if (v.winner !== null) showGameOver();
  else if (!v.players[v.me].alive) showDefeat();
}

// ---------------------------------------------------------------- top bar
function drawTop() {
  if (!view) return;
  const me = view.players[view.me];
  $('turn').innerHTML = `${esc(me.name)} · turn ${view.turn}`;
  $('turn').style.color = me.color;
  const res = Object.values(view.resources).map(r => `<span class="chip" title="${esc(r.name)}, from ${r.terrains.join(' & ')}">${esc(r.name)} <b>${r.amount}</b></span>`).join('');
  $('resources').innerHTML = `<span class="chip" title="Units / supply limit">Units <b>${view.supply.used}/${view.supply.cap}</b></span>` + (res || '<span class="chip"><i>no resources known yet</i></span>');
  const end = $<HTMLButtonElement>('btn-end');
  end.disabled = submitted || view.winner !== null || !me.alive;
  end.textContent = submitted ? 'Waiting…' : 'End turn';
}

$('btn-end').onclick = () => endTurn();
$('btn-book').onclick = () => { selection = selection?.kind === 'book' ? null : { kind: 'book' }; renderPanel(); };
$('btn-log').onclick = () => { selection = selection?.kind === 'log' ? null : { kind: 'log' }; renderPanel(); };

function endTurn() {
  if (!view || !session || submitted) return;
  const orders: Orders = { player: view.me, units: [], cities: [] };
  for (const u of view.units) {
    if (!u.mine) continue;
    const o: Orders['units'][number] = { unit: u.id };
    if (found.has(u.id)) o.found = true;
    else if (paths.get(u.id)?.length) o.path = paths.get(u.id);
    if (unitPonder.has(u.id)) o.ponder = unitPonder.get(u.id)!;
    orders.units.push(o);
  }
  for (const c of view.cities) {
    if (!c.mine) continue;
    const o: Orders['cities'][number] = { city: c.id };
    if (cityBuild.has(c.id)) o.build = cityBuild.get(c.id)!;
    if (cityPonder.has(c.id)) o.ponder = cityPonder.get(c.id)!;
    orders.cities.push(o);
  }
  submitted = true;
  drawTop();
  session.submit(orders);
}

// ---------------------------------------------------------------- pathing (client side, on known land)
function planPath(u: ViewUnit, goal: number): number[] {
  if (!view || !grid) return [];
  const v = view;
  const p = grid.path(u.tile, goal, t => v.terrain[t] !== 'water' && !v.cities.some(c => c.tile === t && !c.mine));
  return p ? p.slice(0, u.movement) : [];
}

function reachableFrom(u: ViewUnit): Set<number> {
  const out = new Set<number>();
  if (!grid || !view) return out;
  let frontier = [u.tile];
  const seen = new Set([u.tile]);
  for (let d = 0; d < u.movement; d++) {
    const next: number[] = [];
    for (const t of frontier) for (const n of grid.neighbors(t)) {
      if (seen.has(n) || view.terrain[n] === 'water') continue;
      seen.add(n); out.add(n); next.push(n);
    }
    frontier = next;
  }
  return out;
}

// ---------------------------------------------------------------- input: pan, zoom, tap
const pointers = new Map<number, { x: number; y: number }>();
let dragged = false;
let pinchDist = 0;
let downAt = { x: 0, y: 0 };

canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) { dragged = false; downAt = { x: e.clientX, y: e.clientY }; }
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinchDist = Math.hypot(a.x - b.x, a.y - b.y); }
});
canvas.addEventListener('pointermove', e => {
  const prev = pointers.get(e.pointerId);
  if (!prev) {
    const r = canvas.getBoundingClientRect();
    renderer.hoverTile = e.pointerType === 'mouse' ? renderer.tileAt(e.clientX - r.left, e.clientY - r.top) : null;
    return;
  }
  const cur = { x: e.clientX, y: e.clientY };
  if (pointers.size === 1) {
    if (Math.hypot(cur.x - downAt.x, cur.y - downAt.y) > 6) dragged = true;
    if (dragged) renderer.pan(cur.x - prev.x, cur.y - prev.y);
  } else if (pointers.size === 2) {
    pointers.set(e.pointerId, cur);
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    const r = canvas.getBoundingClientRect();
    if (pinchDist) renderer.zoomAt((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, d / pinchDist);
    pinchDist = d; dragged = true;
    return;
  }
  pointers.set(e.pointerId, cur);
});
const up = (e: PointerEvent) => {
  const had = pointers.has(e.pointerId);
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchDist = 0;
  if (had && pointers.size === 0 && !dragged) {
    const r = canvas.getBoundingClientRect();
    const t = renderer.tileAt(e.clientX - r.left, e.clientY - r.top);
    if (t !== null) onTap(t);
  }
};
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); pinchDist = 0; });
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const r = canvas.getBoundingClientRect();
  renderer.zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.12 : 1 / 1.12);
}, { passive: false });
window.addEventListener('keydown', e => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  if (e.key === 'Enter') endTurn();
  if (e.key === 'Escape') { selection = null; renderPanel(); }
});

function onTap(tile: number) {
  if (!view) return;
  const v = view;
  const unit = v.units.find(u => u.tile === tile);
  const city = v.cities.find(c => c.tile === tile);
  if (selection?.kind === 'unit') {
    const sel = v.units.find(u => u.id === (selection as { id: number }).id);
    if (sel && sel.mine && tile !== sel.tile && !(unit && unit.mine) && !submitted) {
      // order a move
      found.delete(sel.id);
      const p = planPath(sel, tile);
      if (p.length) { paths.set(sel.id, p); goals.set(sel.id, tile); }
      else toast('No known way there.', 2000);
      renderPanel();
      return;
    }
    if (sel && tile === sel.tile && city?.mine) { selection = { kind: 'city', id: city.id }; renderPanel(); return; }
  }
  if (unit) selection = { kind: 'unit', id: unit.id };
  else if (city) selection = { kind: 'city', id: city.id };
  else selection = { kind: 'tile', tile };
  renderPanel();
}

// ---------------------------------------------------------------- panels
function renderPanel() {
  renderer.selectedUnit = selection?.kind === 'unit' ? selection.id : null;
  renderer.selectedCity = selection?.kind === 'city' ? selection.id : null;
  renderer.reachable = new Set();
  if (!view || !selection) { panel.hidden = true; return; }
  panel.hidden = false;
  let html = '<button class="close" id="pclose" aria-label="Close">×</button>';
  if (selection.kind === 'unit') {
    const u = view.units.find(x => x.id === (selection as { id: number }).id);
    if (!u) { panel.hidden = true; return; }
    if (u.mine && !submitted) renderer.reachable = reachableFrom(u);
    html += unitPanel(u);
  } else if (selection.kind === 'city') {
    const c = view.cities.find(x => x.id === (selection as { id: number }).id);
    if (!c) { panel.hidden = true; return; }
    html += cityPanel(c);
  } else if (selection.kind === 'tile') html += tilePanel(selection.tile);
  else if (selection.kind === 'book') html += bookPanel();
  else if (selection.kind === 'log') html += logPanel();
  panel.innerHTML = html;
  $('pclose').onclick = () => { selection = null; renderPanel(); };
  wirePanel();
  keepSelectionVisible();
}

/** On phones the panel is a bottom sheet: slide the map so the selected thing stays above it. */
function keepSelectionVisible() {
  if (!view || !grid || window.innerWidth > 760) return;
  const sel = selection;
  const tile = sel?.kind === 'unit' ? view.units.find(u => u.id === sel.id)?.tile : sel?.kind === 'city' ? view.cities.find(c => c.id === sel.id)?.tile : sel?.kind === 'tile' ? sel.tile : undefined;
  if (tile === undefined) return;
  const top = panel.getBoundingClientRect().top;
  const p = renderer.toScreen(grid.center(tile));
  if (p.y > top - 60) renderer.pan(0, (top * 0.45) - p.y);
}

function effectText(id?: string) { return id && view?.effects[id] ? view.effects[id].text : ''; }

function diceRow(faces: ({ value: number; effect?: string } | null)[]) {
  return `<div class="dice">${faces.map(f => `<span title="${f?.effect ? esc(effectText(f.effect)) : ''}">${faceSVG(f, f?.effect ? view!.effects[f.effect]?.kind : undefined)}</span>`).join('')}</div>`;
}

function unitPanel(u: ViewUnit): string {
  const v = view!;
  const t = v.unitTypes[u.type];
  const owner = v.players[u.owner];
  const spec = sigilSpec({ ...t, attack: u.attack, defense: u.defense, movement: u.movement });
  let h = `<div class="headrow">${sigilSVG(spec, owner.color)}<div><h2>${esc(t.name)}</h2><div class="meta">${u.mine ? 'yours' : esc(owner.name)} · movement ${u.movement}${t.canPonder ? ' · can ponder' : ''}${u.shield ? ' · warded' : ''}</div></div></div>`;
  h += `<h3>Attack die</h3>${diceRow(u.attack)}<h3>Defense die</h3>${diceRow(u.defense)}`;
  const faceEffects = [...u.attack, ...u.defense].filter(f => f?.effect).map(f => f!.effect!);
  const abil = [...t.effects, ...new Set(faceEffects)].map(e => effectText(e)).filter(Boolean);
  if (abil.length) h += `<h3>Abilities</h3><ul class="abilities">${abil.map(a => `<li>${esc(a)}</li>`).join('')}</ul>`;
  if (!u.mine) {
    const hidden = [...u.attack, ...u.defense].filter(f => !f).length;
    if (hidden) h += `<p class="muted">${hidden} faces unknown. Watch it fight, or ponder on it to learn more.</p>`;
    return h;
  }
  h += `<h3>Orders</h3>`;
  const p = paths.get(u.id);
  h += `<p class="muted">${found.has(u.id) ? 'Will found a city here.' : p?.length ? `Marching ${p.length} step${p.length > 1 ? 's' : ''}${goals.get(u.id) !== p[p.length - 1] ? ' toward its destination' : ''}.` : 'Holding. Tap a tile to move.'}</p>`;
  h += `<div class="row">`;
  if (p?.length) h += `<button class="ink-btn small" id="u-hold">Hold</button>`;
  if (t.canFound) h += `<button class="ink-btn small" id="u-found" ${u.canFoundHere ? '' : 'disabled title="Too close to another city, or water"'}>Found city here</button>`;
  h += `</div>`;
  if (t.canPonder && u.canPonderTopics) {
    const cur = unitPonder.has(u.id) ? unitPonder.get(u.id) : u.ponder;
    h += `<h3>Ponder</h3><select class="ink" id="u-ponder"><option value="">Not pondering</option>${u.canPonderTopics.map(o => `<option value="${esc(o.topic)}" ${o.topic === cur ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
    h += `<p class="muted">Pondering only advances on turns the unit does not move.</p>`;
  }
  return h;
}

function cityPanel(c: ViewCity): string {
  const v = view!;
  const owner = v.players[c.owner];
  let h = `<h2 style="color:${owner.color}">${esc(c.name)}</h2><div class="meta">${c.capital ? 'capital · ' : ''}${c.mine ? 'yours' : esc(owner.name)} · reach ${c.radius}</div>`;
  h += `<h3>Walls</h3>${diceRow(c.defense)}`;
  if (c.buildings.length) h += `<h3>Buildings</h3><ul class="abilities">${c.buildings.map(b => { const d = v.buildings[b]; return `<li><b>${esc(d?.name ?? b)}</b>${d ? buildingDesc(d) : ''}</li>`; }).join('')}</ul>`;
  if (!c.mine) return h;
  const build = cityBuild.has(c.id) ? cityBuild.get(c.id) : c.build;
  h += `<h3>Production · ${c.production}/turn</h3>`;
  if (c.build && c.buildCost) h += `<div class="bar"><div style="width:${Math.min(100, (100 * (c.progress ?? 0)) / c.buildCost)}%"></div></div><p class="muted">${c.progress}/${c.buildCost}</p>`;
  h += `<div class="opts">`;
  for (const o of c.buildOptions ?? []) {
    const res = Object.entries(o.resources).map(([r, n]) => `${n} ${esc(v.resources[r]?.name ?? '?')}`).join(', ');
    h += `<button class="opt ${o.id === build ? 'sel' : ''} ${o.affordable ? '' : 'unaff'}" data-build="${esc(o.id)}"><span>${o.kind === 'building' ? '⌂ ' : ''}${esc(o.label)}</span><span class="cost">${o.cost}⚒${res ? ' · ' + res : ''}</span></button>`;
  }
  h += `<button class="opt ${!build ? 'sel' : ''}" data-build=""><span class="muted">Nothing</span></button></div>`;
  if (build) {
    const [kind, id] = build.split(':');
    if (kind === 'unit' && v.unitTypes[id]) { const t = v.unitTypes[id]; h += `<p class="muted">${esc(t.name)}: attack ${t.attack.map(f => f?.value ?? '?').join('·')}, defense ${t.defense.map(f => f?.value ?? '?').join('·')}, move ${t.movement}${t.effects.length ? '. ' + t.effects.map(e => esc(effectText(e))).join(' ') : ''}</p>`; }
    if (kind === 'building' && v.buildings[id]) h += `<p class="muted">${buildingDesc(v.buildings[id])}</p>`;
  }
  const ponder = cityPonder.get(c.id) ?? c.ponder;
  h += `<h3>Ponder · ${c.ponderPower}/turn</h3><select class="ink" id="c-ponder">${(c.ponderTopics ?? []).map(o => `<option value="${esc(o.topic)}" ${o.topic === ponder ? 'selected' : ''}>${esc(o.label)}${v.barren.some(b => b.topic === o.topic) ? ' (nothing found last time)' : ''}</option>`).join('')}</select>`;
  const prog = v.pondering.find(p => p.topic === ponder);
  h += `<p class="muted">${prog ? `${prog.progress} thought invested. How much more it needs is unknowable.` : 'A fresh topic.'}</p>`;
  return h;
}

function buildingDesc(d: PlayerView['buildings'][string]): string {
  const parts: string[] = [];
  if (d.ponderPower) parts.push(`+${d.ponderPower} pondering`);
  for (const [r, n] of Object.entries(d.produces)) parts.push(`+${n} ${view!.resources[r]?.name ?? 'an unknown resource'}`);
  for (const e of d.effects) parts.push(effectText(e));
  return parts.length ? `: ${esc(parts.join('. '))}` : '';
}

function tilePanel(tile: number): string {
  const v = view!;
  const t = v.terrain[tile];
  if (!t) return `<h2>Terra Incognita</h2><p class="muted">No one you know has seen this place.</p>`;
  const res = Object.values(v.resources).filter(r => r.terrains.includes(t)).map(r => r.name);
  const cid = v.owner[tile];
  const city = v.cities.find(c => c.id === cid);
  return `<h2>${t[0].toUpperCase() + t.slice(1)}</h2><div class="meta">${city ? `land of ${esc(city.name)}` : 'unclaimed'}${v.visible[tile] ? '' : ' · remembered'}</div>` +
    `<p>${t === 'water' ? 'Impassable water.' : res.length ? `Yields ${esc(res.join(', '))} to a city that owns it.` : 'You know of nothing this land yields. Ponder on it to find out.'}</p>`;
}

function bookPanel(): string {
  const v = view!;
  let h = `<h2>Knowledge</h2><div class="meta">${v.knowledge.length} discoveries. The rest is unknown to everyone.</div>`;
  if (!v.knowledge.length) h += `<p class="muted">Nothing yet. Set your cities to ponder on the land around them, or on Everything.</p>`;
  const kinds: [string, string][] = [['resource', 'Resources'], ['unit', 'Units'], ['building', 'Buildings'], ['bonus', 'Insights']];
  for (const [k, label] of kinds) {
    const ks = v.knowledge.filter(x => x.kind === k);
    if (!ks.length) continue;
    h += `<h3>${label}</h3><ul class="abilities">${ks.map(x => `<li><b>${esc(x.name)}</b>. ${esc(x.text)}</li>`).join('')}</ul>`;
  }
  if (v.pondering.length) h += `<h3>Being pondered</h3><ul class="abilities">${v.pondering.map(p => `<li>${esc(p.label)}: ${p.progress} thought</li>`).join('')}</ul>`;
  if (v.barren.length) h += `<h3>Yielded nothing (for now)</h3><p class="muted">${v.barren.map(b => esc(b.label)).join(', ')}</p>`;
  return h;
}

function logPanel(): string {
  const v = view!;
  const evs = v.events.filter(e => e.kind !== 'erosion' || true);
  return `<h2>Chronicle</h2><div class="meta">what happened at the end of turn ${v.turn - 1}</div><div class="log">${evs.length ? evs.map(e => `<p>${esc(e.text)}</p>`).join('') : '<p class="muted">A quiet turn.</p>'}</div>`;
}

function wirePanel() {
  const v = view!;
  const hold = document.getElementById('u-hold');
  if (hold && selection?.kind === 'unit') { const id = selection.id; hold.onclick = () => { paths.delete(id); goals.delete(id); renderPanel(); }; }
  const fb = document.getElementById('u-found');
  if (fb && selection?.kind === 'unit') { const id = selection.id; fb.onclick = () => { found.add(id); paths.delete(id); goals.delete(id); renderPanel(); }; }
  const up = document.getElementById('u-ponder') as HTMLSelectElement | null;
  if (up && selection?.kind === 'unit') { const id = selection.id; up.onchange = () => { unitPonder.set(id, up.value || null); if (up.value) { paths.delete(id); goals.delete(id); } renderPanel(); }; }
  const cp = document.getElementById('c-ponder') as HTMLSelectElement | null;
  if (cp && selection?.kind === 'city') { const id = selection.id; cp.onchange = () => { cityPonder.set(id, cp.value); renderPanel(); }; }
  if (selection?.kind === 'city') {
    const id = selection.id;
    panel.querySelectorAll<HTMLButtonElement>('[data-build]').forEach(b => { b.onclick = () => { cityBuild.set(id, b.dataset.build || null); renderPanel(); }; });
  }
  void v;
}

// ---------------------------------------------------------------- toasts
let toastTimer = 0;
function toast(msg: string, ms = 2500) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  if (ms) toastTimer = window.setTimeout(() => { t.hidden = true; }, ms);
}
function hideToast() { $('toast').hidden = true; }

// ---------------------------------------------------------------- overlays: menu, handoff, lobby, game over
function showOverlay(html: string) { overlay.innerHTML = `<div class="sheet">${html}</div>`; overlay.hidden = false; }

function showHandoff(name: string, color: string) {
  topbar.hidden = true; panel.hidden = true;
  view = null;
  renderer.view = null;
  showOverlay(`<h1 style="color:${color}">${esc(name)}</h1><div class="tag">Pass the device to ${esc(name)}. Others, look away.</div><div class="center"><button class="ink-btn primary" id="h-go">I am ${esc(name)}</button></div>`);
  $('h-go').onclick = () => (session as LocalSession).reveal();
}

function showLobby(e: Extract<SessionEvent, { type: 'lobby' }>) {
  showOverlay(`<h1>LOBBY</h1><div class="tag">Share this code: <b style="font-size:22px;letter-spacing:3px">${esc(e.code)}</b></div>
    <div class="stack">${e.seats.map((s, i) => `<div class="seat"><span class="swatch" style="background:${PLAYER_COLORS[i]}"></span>${esc(s.name)} ${s.isAI ? '<i class="muted">(AI)</i>' : s.taken ? (i === e.you ? '<i>(you)</i>' : '<i>joined</i>') : '<i class="muted">waiting…</i>'}</div>`).join('')}</div>
    <p class="muted center">The game starts when every seat is filled.</p>`);
}

function showGameOver() {
  const v = view!;
  const won = v.winner === v.me;
  const w = v.winner !== null && v.winner >= 0 ? v.players[v.winner] : null;
  setTimeout(() => {
    showOverlay(`<h1>${won ? 'VICTORY' : 'THE END'}</h1><div class="tag">${w ? `${esc(w.name)} stands alone after ${v.turn - 1} turns.` : 'No one remains.'}</div>
      <p class="center muted">The map is now fully revealed. A new match will hold a world and a body of knowledge no one has seen before.</p>
      <div class="center row" style="justify-content:center"><button class="ink-btn" id="g-look">Look at the map</button><button class="ink-btn primary" id="g-new">New match</button></div>`);
    $('g-look').onclick = () => { overlay.hidden = true; };
    $('g-new').onclick = () => showMenu();
  }, 900);
}

function showDefeat() {
  showOverlay(`<h1>DEFEAT</h1><div class="tag">Your capital has fallen.</div><div class="center row" style="justify-content:center">
    ${session?.kind === 'local' ? '<button class="ink-btn" id="d-watch">Watch the rest</button>' : ''}<button class="ink-btn primary" id="d-new">New match</button></div>`);
  const w = document.getElementById('d-watch');
  if (w) w.onclick = () => { overlay.hidden = true; session?.autoplay?.(); };
  $('d-new').onclick = () => showMenu();
}

interface SeatSetup { name: string; isAI: boolean }
let seats: SeatSetup[] = [{ name: PLAYER_NAMES[0], isAI: false }, { name: PLAYER_NAMES[1], isAI: true }];
let shape: GridShape | 'random' = 'random';

function defaultServer(): string {
  const saved = localStorage.getItem('blackswan.server');
  if (saved) return saved;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  // in development the client runs on Vite and the server on 8787; in production the server serves the client
  return import.meta.env.DEV || !location.host ? `${proto}://${location.hostname || 'localhost'}:8787` : `${proto}://${location.host}`;
}

function showMenu() {
  topbar.hidden = true; panel.hidden = true;
  const saved = LocalSession.saved();
  const seatHtml = seats.map((s, i) => `<div class="seat"><span class="swatch" style="background:${PLAYER_COLORS[i]}"></span>
    <input class="ink" data-seat-name="${i}" value="${esc(s.name)}" maxlength="16" />
    <span class="seg"><button data-seat-kind="${i}" data-ai="0" class="${s.isAI ? '' : 'on'}">Human</button><button data-seat-kind="${i}" data-ai="1" class="${s.isAI ? 'on' : ''}">AI</button></span>
    ${seats.length > 2 ? `<button class="ink-btn small" data-seat-del="${i}" aria-label="Remove">×</button>` : ''}</div>`).join('');
  showOverlay(`<h1>BLACK SWAN</h1><div class="tag">a chart of what cannot be known</div>
    ${saved && saved.winner === null ? `<div class="center"><button class="ink-btn primary" id="m-continue">Continue saved match (turn ${saved.turn})</button></div>` : ''}
    <h3>Players</h3>${seatHtml}
    ${seats.length < 6 ? '<button class="ink-btn small" id="m-add">+ Add player</button>' : ''}
    <h3>Grid</h3><span class="seg">${(['random', 'hex', 'square', 'tri'] as const).map(s => `<button data-shape="${s}" class="${shape === s ? 'on' : ''}">${s === 'tri' ? 'triangles' : s}</button>`).join('')}</span>
    <h3>Seed</h3><input class="ink" id="m-seed" placeholder="random" inputmode="numeric" style="width:140px" />
    <div class="row" style="margin-top:18px;justify-content:center"><button class="ink-btn primary" id="m-start">Start on this device</button></div>
    <p class="muted center" style="font-size:12.5px">Two or more humans here play hotseat, passing the device each turn.</p>
    <h3>Online</h3>
    <div class="row"><input class="ink" id="m-server" value="${esc(defaultServer())}" style="flex:1;min-width:180px" /></div>
    <div class="row"><button class="ink-btn" id="m-host">Host these seats online</button><input class="ink" id="m-code" placeholder="code" style="width:90px;text-transform:uppercase" /><input class="ink" id="m-name" placeholder="your name" style="width:120px" /><button class="ink-btn" id="m-join">Join</button></div>
    <p class="muted" style="font-size:12.5px">Online play needs the Black Swan server running (npm run server).</p>`);
  overlay.querySelectorAll<HTMLInputElement>('[data-seat-name]').forEach(inp => { inp.oninput = () => { seats[Number(inp.dataset.seatName)].name = inp.value; }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-seat-kind]').forEach(b => { b.onclick = () => { seats[Number(b.dataset.seatKind)].isAI = b.dataset.ai === '1'; showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-seat-del]').forEach(b => { b.onclick = () => { seats.splice(Number(b.dataset.seatDel), 1); showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-shape]').forEach(b => { b.onclick = () => { shape = b.dataset.shape as GridShape | 'random'; showMenu(); }; });
  document.getElementById('m-add')?.addEventListener('click', () => { seats.push({ name: PLAYER_NAMES[seats.length], isAI: true }); showMenu(); });
  document.getElementById('m-continue')?.addEventListener('click', () => startSession(new LocalSession({ resume: saved! })));
  const seedOf = () => { const s = ($<HTMLInputElement>('m-seed')).value.trim(); return s ? Number(s.replace(/\D/g, '')) || hashStr(s) : Math.floor(Math.random() * 2 ** 31); };
  $('m-start').onclick = () => {
    if (!seats.some(s => !s.isAI)) seats[0].isAI = false;
    startSession(new LocalSession({ seed: seedOf(), players: seats.map(s => ({ name: s.name || undefined, isAI: s.isAI })), shape: shape === 'random' ? undefined : shape }));
  };
  const server = () => { const u = $<HTMLInputElement>('m-server').value.trim(); localStorage.setItem('blackswan.server', u); return u; };
  $('m-host').onclick = () => startSession(new RemoteSession(server(), { t: 'create', seed: seedOf(), shape: shape === 'random' ? undefined : shape, players: seats.map(s => ({ name: s.name, isAI: s.isAI })) }));
  $('m-join').onclick = () => startSession(new RemoteSession(server(), { t: 'join', code: $<HTMLInputElement>('m-code').value.trim().toUpperCase(), name: $<HTMLInputElement>('m-name').value.trim() || 'Guest' }));
}

function hashStr(s: string) { let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) >>> 0; return h; }

// resume an online game after a reload
const remote = (() => { try { return JSON.parse(localStorage.getItem('blackswan.remote') ?? 'null'); } catch { return null; } })();
const params = new URLSearchParams(location.search);
if (params.get('rejoin') === '1' && remote) startSession(new RemoteSession(remote.url, { t: 'rejoin', code: remote.code, token: remote.token }));
else showMenu();

if ('serviceWorker' in navigator && location.protocol !== 'file:' && import.meta.env.PROD) navigator.serviceWorker.register('sw.js').catch(() => {});
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__bs = { renderer, get view() { return view; }, get session() { return session; } };
