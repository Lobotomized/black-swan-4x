// The client: pointer and keyboard input on the map.
import type { ViewUnit } from '../core/view';
import { attackPreview, isWaiting, wakeUnit } from './fieldNotes';
import { WORK_MARK, esc, foodSVG, mapResourceSVG } from './cards';
import type { MapResourceId } from '../core/mech/mapResources';
import { resourceSVG } from './ink';
import { legendNote } from './mapLegend';
import { mapLookOn } from './mapLooks';
import { landNameAt } from './namedLands';
import { acting, canOrder, cityShots, foeOn, found, goals, instant, moveNowAll, paths, shots, workOrder } from './orders';
import { buyTileAt } from './panels/gold';
import { aimAt } from './panels/spells';
import { stepsThisTurn } from './turnplan';
import { canJoin, canStand, planPath, routeTiles, routeTo, specialStep, turnWord, turnsFor } from './pathing';
import { closeScreen, renderScreen } from './screens';
import { placeAt, renderPanel } from './sidepanel';
import { $, canvas, panel, renderer, topbar, ui } from './state';
import { hideToast, toast } from './toast';
import { drawTop, targetName } from './topbar';

// ---------------------------------------------------------------- route preview
/** The selected unit of yours that a tap on this tile would send moving, if any. */
export function moverFor(tile: number): ViewUnit | null {
  if (ui.raising || ui.unloading !== null || ui.sitePreview) return null;
  if (!ui.view || ui.submitted || ui.aiming || ui.shooting !== null || ui.placing || ui.buyingTile || ui.marching || ui.selection?.kind !== 'unit') return null;
  const sid = ui.selection.id;
  const sel = ui.view.units.find(u => u.id === sid);
  if (!sel || !sel.mine || tile === sel.tile) return null;
  const unit = ui.view.units.find(u => u.tile === tile && u.carriedBy === undefined);
  const boarding = unit?.mine && specialStep(sel, tile) === 'board';
  return !unit?.mine || boarding || canJoin(sel, unit) ? sel : null;
}
/** Show the route the selected unit already follows (to its destination), or nothing. */
export function showRoute() {
  renderer.preview = null;
  if (!ui.view || ui.selection?.kind !== 'unit') return;
  const sid = ui.selection.id;
  const u = ui.view.units.find(x => x.id === sid);
  const gl = u && goals.get(u.id);
  if (!u || !u.mine || gl === undefined || gl === u.tile) return;
  const r = routeTo(u, gl);
  if (r.length) renderer.preview = { unit: u.id, path: r, perTurn: u.movement, first: stepsThisTurn(u), firm: true };
}
/** Preview the way to a tile for the selected unit (on hover, or on a first tap). Returns the route. */
export function previewTo(tile: number): number[] {
  const u = moverFor(tile);
  if (!u) { showRoute(); return []; }
  const r = routeTo(u, tile);
  if (r.length) renderer.preview = { unit: u.id, path: r, perTurn: u.movement, first: stepsThisTurn(u), firm: false };
  else showRoute();
  return r;
}
// ---------------------------------------------------------------- next idle unit
/** Centre a tile in the part of the map the panel and top bar leave open (the panel is a bottom sheet on a phone, a side card on a desktop). */
export function focusTile(t: number) {
  if (!ui.grid) return;
  renderer.centerOn(t);
  const cr = canvas.getBoundingClientRect(), pr = panel.hidden ? null : panel.getBoundingClientRect();
  let x0 = cr.left, x1 = cr.right, y1 = cr.bottom;
  const y0 = Math.max(cr.top, topbar.getBoundingClientRect().bottom);
  if (pr && pr.width) {
    if (pr.top > cr.top + cr.height * 0.3) y1 = Math.min(y1, pr.top);
    else if (pr.left > cr.left + cr.width / 2) x1 = Math.min(x1, pr.left);
    else x0 = Math.max(x0, pr.right);
  }
  renderer.pan((x0 + x1) / 2 - (cr.left + cr.width / 2), (y0 + y1) / 2 - (cr.top + cr.height / 2));
}
/** Your units with nothing to do this turn: no move, no destination, not founding a city. */
export function idleUnits(): ViewUnit[] {
  if (!ui.view) return [];
  return ui.view.units.filter(u => u.mine && !ui.raises.has(u.id) && !isWaiting(ui.view!.me, u.id) && (u.carriedBy === undefined || u.guarded) && u.movement > 0 && !(u.movesLeft !== undefined && u.movesLeft <= 0) && !found.has(u.id) && !workOrder.get(u.id) && !(u.working && !workOrder.has(u.id)) && !shots.has(u.id) && !paths.get(u.id)?.length && !goals.has(u.id)).sort((a, b) => a.id - b.id);
}
export function drawIdle() {
  const b = $<HTMLButtonElement>('btn-idle');
  const n = ui.view && !ui.submitted && ui.view.players[ui.view.me]?.alive ? idleUnits().length : 0;
  b.hidden = n === 0;
  b.textContent = `◎ Next unit (${n})`;
}
/** Select the next (or, going back, the previous) unit with no orders and bring it into view. */
export function nextIdleUnit(back = false) {
  if (!ui.view) return;
  const list = idleUnits();
  if (!list.length) { toast('Every unit has its orders.', 1800); return; }
  const cur = ui.selection?.kind === 'unit' ? ui.selection.id : back ? Infinity : -1;
  const u = back ? [...list].reverse().find(x => x.id < cur) ?? list[list.length - 1] : list.find(x => x.id > cur) ?? list[0];
  ui.aiming = null; ui.shooting = null; ui.placing = null; ui.buyingTile = null; ui.marching = false; ui.pendingMove = null; hideToast();
  ui.selection = { kind: 'unit', id: u.id };
  renderPanel(); drawTop();
  focusTile(u.tile);
}
export function reachableFrom(u: ViewUnit): Set<number> {
  const out = new Set<number>();
  if (!ui.grid || !ui.view) return out;
  let frontier = [u.tile];
  const tiles = routeTiles(u);
  const seen = new Set([u.tile]);
  for (let d = 0; d < u.movement; d++) {
    const next: number[] = [];
    for (const t of frontier) for (const n of ui.grid.neighbors(t)) {
      if (seen.has(n)) continue;
      seen.add(n);
      if (tiles.through(n)) { out.add(n); next.push(n); }
      else if (tiles.end(n)) out.add(n);
    }
    frontier = next;
  }
  return out;
}
// ---------------------------------------------------------------- input: pan, zoom, tap
export const pointers = new Map<number, { x: number; y: number }>();
export const depositTip = document.createElement('div');
let touchTarget = '', tipTimer = 0;
export function clearTargetTip() {
  touchTarget = ''; ui.pendingMove = null;
  window.clearTimeout(tipTimer); depositTip.hidden = true;
}
function tipAt(text: string, x: number, y: number) {
  depositTip.textContent = text;
  depositTip.style.whiteSpace = 'pre-line';
  depositTip.classList.remove('legend-tip');
  depositTip.hidden = false;
  depositTip.style.left = `${Math.max(4, Math.min(x + 12, innerWidth - depositTip.offsetWidth - 6))}px`;
  depositTip.style.top = `${Math.max(4, y - depositTip.offsetHeight - 16)}px`;
}
/** The Unload skill: why the ship can't set its unit down on this tile. */
export function unloadWhy(ship: ViewUnit, tile: number): string {
  const v = ui.view!, un = ship.unload!;
  if (un.blocked[tile]) return un.blocked[tile];
  const cargo = v.units.find(x => x.id === (un.cargo ?? ship.cargo[0]));
  const who = v.unitTypes[cargo?.type ?? '']?.name ?? 'unit', shipName = v.unitTypes[ship.type]?.name ?? 'ship';
  if (un.why && !un.cargo) return un.why;
  if (tile === ship.tile) return `The ${who} is already here, aboard the ${shipName}. Pick a land tile next to it.`;
  if (v.terrain[tile] === 'water') return `That is water: the ${who} can only be set down on land.`;
  return `Too far: the ${who} can only step off onto land next to the ${shipName}.`;
}
function tileTip(tile: number, text: string) {
  const p = renderer.toScreen(ui.grid!.center(tile)), rect = canvas.getBoundingClientRect();
  tipAt(text, p.x + rect.left, p.y + rect.top);
  window.clearTimeout(tipTimer); tipTimer = window.setTimeout(() => { depositTip.hidden = true; }, 4500);
}
function targetInfo(tile: number) {
  const v = ui.view, s = ui.selection;
  if (!v || !s || ui.submitted || ui.aiming || ui.placing || ui.buyingTile || ui.marching) return;
  const u = s.kind === 'unit' ? v.units.find(x => x.id === s.id && x.mine) : undefined;
  const c = s.kind === 'city' ? v.cities.find(x => x.id === s.id && x.mine && x.range) : undefined;
  const actor = u ?? c;
  if (!actor || tile === actor.tile) return;
  const foe = v.units.find(x => x.tile === tile && !x.mine && x.carriedBy === undefined);
  const city = v.cities.find(x => x.tile === tile && !x.mine);
  const shot = Boolean(c || ui.shooting === u?.id);
  if (!foe && !city && !u) return;
  if (!foe && !city && ui.shooting === null && !moverFor(tile)) return;
  const owner = foe?.owner ?? city?.owner, truce = owner === undefined ? undefined : v.players[owner]?.truceUntil;
  const reason = truce !== undefined && truce > v.turn ? `At peace with ${v.players[owner!].name}.`
    : u?.movesLeft !== undefined && u.movesLeft <= 0 ? 'Out of moves this turn.'
    : u && v.ap && !acting().includes(u.id) && acting().length >= v.ap.total ? 'No action points left this turn.'
    : foe && u?.breach !== undefined && !city ? 'Siege engines can only attack cities or their garrisons.'
    : (foe || city) && u?.support ? 'Support units cannot attack.'
    : (foe || city) && u && !u.attack.length ? `The ${v.unitTypes[u.type]?.name ?? 'unit'} has no Attack die: it never attacks.`
    : shot && !actor.targets?.includes(tile) ? (!foe && !city ? 'No enemy target here.' : ui.grid && ui.grid.distance(actor.tile, tile) > (actor.range ?? 0) ? `Out of range: this shot reaches ${actor.range} tiles.` : 'No shot available at this target this turn.')
    : '';
  return { reason, preview: foe || city ? attackPreview(v, actor, tile, shot) : '', key: `${s.kind}:${actor.id}:${shot}:${tile}` };
}
function confirmTarget(tile: number, info: NonNullable<ReturnType<typeof targetInfo>>) {
  if (!info.preview || ui.lastPointer === 'mouse' || touchTarget === info.key) return true;
  touchTarget = info.key;
  tileTip(tile, `${info.preview}\nTap this target again to attack.`);
  return false;
}
/** Map legend: over (or, on a touch screen, tapping) an entry, a tip says what it does in this match. */
export function showLegendTip(x: number, y: number, touch = false): boolean {
  const v = ui.view, r = canvas.getBoundingClientRect();
  const e = v && renderer.legendAt(x - r.left, y - r.top);
  if (!v || !e) return false;
  const lines = legendNote(v, e);
  depositTip.style.whiteSpace = '';
  depositTip.innerHTML = `<b>${esc(e.label)}</b>${lines.map(l => `<br>${esc(l)}`).join('')}`;
  depositTip.classList.add('legend-tip'); // the map legend's tip: larger type, easy to read
  depositTip.hidden = false;
  const w = depositTip.offsetWidth, ht = depositTip.offsetHeight;
  depositTip.style.left = `${Math.max(4, Math.min(x + 14, window.innerWidth - w - 8))}px`;
  depositTip.style.top = `${Math.max(4, Math.min(touch ? y - ht - 16 : y + 14, window.innerHeight - ht - 8))}px`;
  window.clearTimeout(tipTimer);
  if (touch) tipTimer = window.setTimeout(() => { depositTip.hidden = true; }, 6000);
  return true;
}
/** A land's name as a tip's heading: "The Grey Fells". */
const landTitle = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);
export function showDepositTip(tile: number | null, x: number, y: number) {
  const v = ui.view;
  const info = tile !== null && targetInfo(tile);
  const targetText = info && (info.reason || info.preview);
  depositTip.style.whiteSpace = '';
  const d = v && tile !== null ? v.deposits[tile] : null;
  const r = v && d ? v.resources[d] : undefined;
  const food = v && tile !== null ? v.foodDeposits[tile] : 0;
  const stone = v && tile !== null ? v.mapResources?.find(r => r.tiles.includes(tile)) : undefined;
  if (targetText && !r && !food && !stone) { tipAt(targetText, x, y); return; }
  const nw = v && tile !== null ? v.naturalWonders?.find(x => x.tile === tile) : undefined;
  const work = v && tile !== null ? v.works?.tiles.find(x => x.tile === tile) : undefined;
  // Named lands (a look): the name of the land the tile lies in heads the tip, or stands alone
  const land = v && tile !== null && mapLookOn('namedLands', v.seed) ? landNameAt(renderer.namedLands(), tile) : undefined;
  if (targetText && land && !r && !food && !stone && !nw && !work) { tipAt(`${landTitle(land)}\n${targetText}`, x, y); return; }
  if (v && tile !== null && land && !r && !food && !stone && !nw && !work) { tipAt(landTitle(land), x, y); return; }
  if (!v || tile === null || (!r && !food && !stone && !nw && !work)) { depositTip.hidden = true; return; }
  const city = v.cities.find(c => c.id === v.owner[tile]);
  const who = city?.mine ? `Gathered by ${esc(city.name)}` : city ? `Held by ${esc(v.players[city.owner].name)}` : 'Unclaimed';
  const prefix = city?.mine ? 'In your territory' : 'If in your territory';
  let html = '';
  if (r) {
    const slots = v.strategicSlotsPerDeposit;
    const capacity = slots === undefined ? '' : `; +${slots} ${esc(r.name)} unit slot${slots === 1 ? '' : 's'}`;
    const need = r.neededBy.length ? `<br><span class="muted">Needed by ${r.neededBy.map(n => esc(n.name)).join(', ')}</span>` : '';
    html += `${resourceSVG(r.glyph, 16)} <b>${esc(r.name)}</b> deposit<br>${prefix}: +${v.resourcePerDeposit} ${esc(r.name)} per turn${capacity}.<br><span class="muted">${who}. You have ${r.amount}.</span>${need}`;
  }
  if (food) {
    const left = city ? `${food} turn${food === 1 ? '' : 's'} of harvest left${v.visible[tile] ? '' : ' when last seen'}` : `${food} turns of harvest; it runs down only while a city works it`;
    html += `${r ? '<hr>' : ''}${foodSVG(16, food <= 5)} <b>Food</b> deposit<br>${prefix}: +${v.foodPerDeposit} Food limit until exhausted.<br><span class="muted">${who}. ${left}.</span>`;
  }
  if (stone) {
    const held = city?.mine ? (stone.id === 'stone' ? `${esc(city.name)} gets it` : `In ${esc(city.name)}'s land, so your realm gets it`) : city ? `Held by ${esc(v.players[city.owner].name)}` : 'Unclaimed';
    html += `${html ? '<hr>' : ''}${mapResourceSVG(stone.id as MapResourceId, 16)} <b>${esc(stone.name)}</b><br>${esc(stone.gives)}.<br><span class="muted">${held}.</span>`;
  }
  if (work) {
    // a work (farm, mine, ...): what it gives here
    const wt = v.works!.types[work.id];
    html = `${WORK_MARK[wt?.kind ?? ''] ?? '⚒'} <b>${esc(wt?.name ?? 'A work')}</b>${work.owner >= 0 ? ` of ${esc(v.players[work.owner].name)}` : ''}<br><span class="muted">${esc(work.bonus)}.</span>${html ? '<hr>' + html : ''}`;
  }
  if (nw) html = `✺ <b>${esc(nw.name)}</b>, a natural wonder<br><span class="muted">${nw.foundBy !== null ? `Found by ${esc(v.players[nw.foundBy]?.name ?? 'a realm')}` : `The first to come near gains: ${esc(nw.find)}`}. Cities beside it gain: ${nw.gift.map(esc).join(' ')}</span>${html ? '<hr>' + html : ''}`;
  if (land) html = `<i>${esc(landTitle(land))}</i><hr>${html}`;
  depositTip.innerHTML = targetText ? `${esc(targetText).replace(/\n/g, '<br>')}<hr>${html}` : html;
  depositTip.classList.remove('legend-tip');
  depositTip.hidden = false;
  const w = depositTip.offsetWidth, ht = depositTip.offsetHeight;
  depositTip.style.left = `${Math.min(x + 14, window.innerWidth - w - 8)}px`;
  depositTip.style.top = `${Math.min(y + 14, window.innerHeight - ht - 8)}px`;
}
export const up = (e: PointerEvent) => {
  const had = pointers.has(e.pointerId);
  pointers.delete(e.pointerId);
  if (pointers.size < 2) ui.pinchDist = 0;
  if (had && pointers.size === 0 && !ui.dragged) {
    const r = canvas.getBoundingClientRect();
    const t = renderer.tileAt(e.clientX - r.left, e.clientY - r.top);
    ui.lastPointer = e.pointerType;
    if (t !== null) onTap(t);
    else showLegendTip(e.clientX, e.clientY, e.pointerType !== 'mouse');
  }
};
/** Quick order: every unit of yours (settlers too, but not a unit told to found a city) heads for this tile, and keeps going on the turns after. */
export function marchAll(tile: number) {
  const v = ui.view!;
  ui.marching = false;
  let sent = 0, stuck = 0, noPoints = 0;
  const ap = v.ap;
  for (const u of v.units.filter(x => x.mine && x.carriedBy === undefined && !found.has(x.id) && !shots.has(x.id) && x.tile !== tile).sort((a, b) => a.id - b.id)) {
    const p = planPath(u, tile);
    if (!p.length) { stuck++; continue; }
    wakeUnit(v.me, u.id);
    // Moves at once: a unit that has moved this turn sets off next turn
    if (u.movesLeft !== undefined && u.movesLeft <= 0) { if (canStand(u, tile)) goals.set(u.id, tile); noPoints++; continue; }
    if (ap && !acting().includes(u.id) && acting().length >= ap.total) { noPoints++; goals.set(u.id, tile); continue; }
    paths.set(u.id, p);
    ui.raises.delete(u.id);
    if (canStand(u, tile) && !(instant() && foeOn(tile))) goals.set(u.id, tile); else goals.delete(u.id);
    sent++;
  }
  if (instant()) moveNowAll([...paths].filter(([id, p]) => p.length && v.units.some(u => u.id === id && u.mine && !(u.movesLeft !== undefined && u.movesLeft <= 0))).map(([unit, path]) => ({ unit, path })));
  toast(`${sent} ${sent === 1 ? 'unit heads' : 'units head'} there${noPoints ? `; ${noPoints} more set off as action points allow` : ''}${stuck ? `; ${stuck} can't find a way` : ''}.`, 4000);
  drawTop(); renderPanel();
}
/** An attack on a city-state or realm you are at peace with: no order; say so, and open the City-states panel or the diplomacy screen on that party. */
function atPeaceTarget(tile: number): boolean {
  const v = ui.view!;
  const foe = v.units.find(x => x.tile === tile && !x.mine && x.carriedBy === undefined)?.owner ?? v.cities.find(c => c.tile === tile && !c.mine)?.owner;
  const until = foe !== undefined ? v.players[foe]?.truceUntil : undefined;
  if (foe === undefined || until === undefined || until <= v.turn) return false;
  if (ui.pendingMove !== null) { ui.pendingMove = null; hideToast(); }
  toast(`You are at peace with ${v.players[foe].name}${until < 1e8 ? ` until turn ${until}` : ''}: no attacks on them.`, 4000);
  if (v.cityStates?.list.some(m => m.id === foe)) {
    if (ui.openScreen) closeScreen();
    ui.selection = { kind: 'minors' }; renderPanel();
    const card = panel.querySelector<HTMLElement>(`[data-minor="${foe}"]`);
    if (card) { card.classList.add('focus'); card.scrollIntoView({ block: 'center' }); }
  } else if (v.diplomacy) {
    ui.diploFocus = foe; ui.openScreen = 'diplo'; renderScreen();
  }
  return true;
}
export function onTap(tile: number) {
  if (!ui.view) return;
  const v = ui.view;
  if (ui.sitePreview) { ui.sitePreview.tile = tile; renderPanel(); return; }
  if (ui.aiming) { aimAt(tile); return; }
  if (ui.placing) { placeAt(tile); return; }
  if (ui.buyingTile) { buyTileAt(tile); return; }
  if (ui.marching) { marchAll(tile); return; }
  // the Unload skill: the next tap picks the land tile the unit aboard steps onto; any other tile says why it can't
  if (ui.unloading !== null) {
    const id = ui.unloading;
    const ship = v.units.find(u => u.id === id && u.mine);
    if (ui.submitted || ui.selection?.kind !== 'unit' || ui.selection.id !== id || !ship?.unload) { ui.unloading = null; renderPanel(); return; }
    if (!ship.unload.targets.includes(tile)) { tileTip(tile, unloadWhy(ship, tile)); return; }
    if (!canOrder(id)) return;
    ui.unloading = null; hideToast(); wakeUnit(v.me, id);
    if (instant() && v.turnOrder?.active === v.me) ui.session!.move!({ player: v.me, units: [{ unit: id, unload: tile }], cities: [] });
    else ui.unloads.set(id, tile);
    renderPanel(); return;
  }
  if (ui.raising) {
    const { unit: id, type } = ui.raising;
    const caster = v.units.find(u => u.id === id && u.mine);
    if (ui.submitted || ui.selection?.kind !== 'unit' || ui.selection.id !== id || !caster) {
      ui.raising = null; renderPanel(); return;
    }
    if (!caster.raiseTargets?.includes(tile)) { toast('Choose a highlighted empty land tile next to the Necromancer, or press Esc.', 3000); return; }
    if (!canOrder(id)) return;
    ui.raising = null; hideToast(); wakeUnit(v.me, id);
    paths.delete(id); goals.delete(id); shots.delete(id); found.delete(id);
    if (instant() && v.turnOrder?.active === v.me) ui.session!.move!({ player: v.me, units: [{ unit: id, raise: { type, tile } }], cities: [] });
    else ui.raises.set(id, { type, tile });
    renderPanel(); return;
  }
  const unit = v.units.find(u => u.tile === tile && u.carriedBy === undefined);
  const city = v.cities.find(c => c.tile === tile);
  const info = targetInfo(tile);
  if (touchTarget !== info?.key) touchTarget = '';
  if (info?.reason && (ui.shooting !== null || !unit?.mine && (ui.selection?.kind === 'unit' || city && !city.mine || unit))) {
    if (ui.shooting !== null && !foeOn(tile)) { ui.shooting = null; hideToast(); renderPanel(); }
    if (info.reason.startsWith('At peace')) atPeaceTarget(tile);
    tileTip(tile, info.reason); return;
  }
  if (info?.preview && (ui.shooting !== null || ui.selection?.kind === 'city') && !confirmTarget(tile, info)) return;
  // Ranged attacks: after the unit's Ranged attack button, the next tap picks the target.
  // A marked foe in range is shot; any other tile calls the aiming off. Without the button, a tap moves as usual.
  if (ui.shooting !== null) {
    const sid = ui.shooting, su = v.units.find(u => u.id === sid);
    ui.shooting = null; clearTargetTip(); hideToast();
    if (ui.submitted || ui.selection?.kind !== 'unit' || ui.selection.id !== sid || !su?.mine) { renderPanel(); return; }
    if (!su.targets?.includes(tile)) { toast('No target there: ranged attack called off.', 1800); renderPanel(); return; }
    wakeUnit(v.me, su.id);
    if (instant() && v.turnOrder?.active === v.me) {
      // Moves at once: the shot is fired now
      if (!canOrder(su.id)) { renderPanel(); return; }
      shots.delete(su.id); paths.delete(su.id); goals.delete(su.id); found.delete(su.id);
      ui.session!.move!({ player: v.me, units: [{ unit: su.id, shoot: tile }], cities: [] });
      return;
    }
    if (!canOrder(su.id)) { renderPanel(); return; }
    shots.set(su.id, tile); paths.delete(su.id); goals.delete(su.id); found.delete(su.id);
    toast(`${v.unitTypes[su.type]?.name ?? 'It'} will shoot at ${targetName(tile)} when the turn ends (instead of moving).`, 3000);
    renderPanel(); return;
  }
  if (!ui.submitted && ui.selection?.kind === 'city') {
    const cid = ui.selection.id, sc = v.cities.find(c => c.id === cid);
    if (sc?.mine && sc.targets?.includes(tile)) {
      clearTargetTip();
      if (instant() && v.turnOrder?.active === v.me) {
        cityShots.delete(sc.id);
        ui.session!.move!({ player: v.me, units: [], cities: [{ city: sc.id, shoot: tile }] });
        return;
      }
      if (cityShots.get(sc.id) === tile) { cityShots.delete(sc.id); toast('Shot called off.', 1500); }
      else { cityShots.set(sc.id, tile); toast(`${sc.name} will shoot at ${targetName(tile)} when the turn ends.`, 3000); }
      renderPanel(); return;
    }
  }
  if (ui.selection?.kind === 'unit') {
    const sel = v.units.find(u => u.id === (ui.selection as { id: number }).id);
    const boarding = sel && unit?.mine && specialStep(sel, tile) === 'board';
    const joining = sel && unit && canJoin(sel, unit);
    if (sel && sel.mine && tile !== sel.tile && (!(unit && unit.mine) || boarding || joining) && !ui.submitted) {
      // no attack on a realm you are at peace with: say so, and open what diplomacy offers with it
      if (atPeaceTarget(tile)) return;
      // order a move; on a touch screen the first tap shows the way and how long it takes
      if (ui.lastPointer !== 'mouse' && ui.pendingMove !== tile) {
        const r = previewTo(tile);
        if (r.length) { ui.pendingMove = tile; if (info?.preview) tileTip(tile, `${info.preview}\nTap again to attack.`); else toast(`${turnWord(turnsFor(sel, r))} to get there. Tap again to go.`, 0); }
        else { ui.pendingMove = null; tileTip(tile, sel.domain === 'water' ? 'No known waterway there.' : 'No known way there.'); }
        return;
      }
      if (ui.pendingMove !== null) { clearTargetTip(); hideToast(); }
      if (!canOrder(sel.id)) return;
      const p = planPath(sel, tile);
      if (p.length) ui.raises.delete(sel.id);
      // Moves at once: an attack is a one-off, not a destination to keep marching on next turn
      if (p.length) { found.delete(sel.id); workOrder.delete(sel.id); wakeUnit(v.me, sel.id); paths.set(sel.id, p); if (canStand(sel, tile) && !(instant() && foeOn(tile))) goals.set(sel.id, tile); else goals.delete(sel.id); if (instant()) moveNowAll([{ unit: sel.id, path: p }]); }
      else tileTip(tile, sel.domain === 'water' ? 'No known waterway there.' : 'No known way there.');
      renderPanel();
      return;
    }
    // Civilians stack: tapping a shared tile again picks the other unit on it
    if (sel && tile === sel.tile && v.mechanics.civilians) {
      const other = sel.guards !== undefined ? v.units.find(x => x.id === sel.guards && x.mine) : sel.guarded ? v.units.find(x => x.id === sel.carriedBy) : undefined;
      if (other) { ui.selection = { kind: 'unit', id: other.id }; renderPanel(); return; }
    }
    if (sel && tile === sel.tile && city?.mine) { ui.selection = { kind: 'city', id: city.id }; renderPanel(); return; }
  }
  if (ui.pendingMove !== null) { ui.pendingMove = null; hideToast(); }
  if (unit) ui.selection = { kind: 'unit', id: unit.id };
  else if (city) ui.selection = { kind: 'city', id: city.id };
  else ui.selection = { kind: 'tile', tile };
  renderPanel();
}
