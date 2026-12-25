// The client: the session and the view it sends.
import { Grid } from '../core/grid';
import { clearFieldNotes, updateFieldNotes } from './fieldNotes';
import { clearTargetTip, focusTile } from './input';
import { narrowScreen } from './phone';
import type { PlayerView } from '../core/view';
import { citiesLost, forgetHeldCities } from './cityLoss';
import { collectFound, unseenFound } from './found';
import { acting, cityBuild, cityBuy, cityBuyTile, cityFocus, cityShots, diploAnswers, foeOn, found, foundName, goals, instant, clearLaneChoices, moveNowAll, paths, pendingCivics, promoOrder, levelOrder, joinOrder, faithOrder, setLane, shots, workOrder } from './orders';
import { showDefeat, showGameOver, showHandoff, showLobby } from './overlays';
import { planPath } from './pathing';
import { closeScreen, renderScreen } from './screens';
import type { Session, SessionEvent } from './session';
import { renderPanel } from './sidepanel';
import { overlay, renderer, topbar, ui } from './state';
import { hideToast, toast } from './toast';
import { incomeGuide } from './treeIncome';
import { applyLooks, lookOf, lookOn, showFlourish, showTurnSweep } from './looks';
import { mapLookOn } from './mapLooks';
import { inkedView } from './realmInks';
import { freshMapEvents } from './battleDice';
import { showBattleScene } from './parchment';
import { clearPages, showPages, writePages } from './eventPages';
import { clearPlates, freshPlates, showPlate } from './wonderArt';
import { closeChronicle, recordChronicle } from './chronicle';
import { faithNewlyReady, faithReady, faithReadyText } from './faithready';
import { Minimap } from './minimap';
import { leavePhoto, photoOn } from './photo';
import { drawTop, idleCities, laneNeedingPick, needsPonder } from './topbar';

// ---------------------------------------------------------------- loop
/** Minimap (a look): the small overview in a corner, redrawn with the map */
const minimap = new Minimap(renderer.canvas, renderer);
let lastDrawError = '';
export function frame(now: number) {
  // ask for the next frame first: if drawing ever throws, the map keeps redrawing instead of freezing half drawn
  // (terrain and borders shown, the cities and units after them never drawn)
  requestAnimationFrame(frame);
  try { renderer.draw(now); minimap.draw(ui.view, ui.grid, !topbar.hidden && overlay.hidden && !photoOn()); } catch (e) {
    const msg = String((e as Error)?.stack ?? e);
    if (msg !== lastDrawError) { lastDrawError = msg; console.error('Black Swan: drawing the map failed', e); }
  }
}
export function resize() { renderer.resize(); }
// ---------------------------------------------------------------- session wiring
export function startSession(s: Session) {
  ui.session?.close?.();
  ui.session = s;
  leavePhoto();
  incomeGuide.reset();
  ui.sitePreview = null; ui.buildQueues.clear(); ui.marchNews = [];
  ui.raising = null; ui.raises.clear(); ui.unloading = null; ui.unloads.clear();
  clearFieldNotes(); clearTargetTip();
  goals.clear(); paths.clear(); found.clear(); foundName.clear(); workOrder.clear(); promoOrder.clear(); levelOrder.clear(); joinOrder.clear(); faithOrder.clear(); cityBuild.clear(); cityFocus.clear(); ui.ponderChoice = null; ui.researchChoice = null; clearLaneChoices(); ui.pendingCasts = []; ui.pendingMarry.clear(); ui.pendingGreats = []; ui.pendingFaith = null; ui.pendingBuys = []; ui.pendingGifts = []; ui.pendingEnvoys = []; ui.pendingWar = []; ui.aiming = null; ui.shooting = null; ui.placing = null; ui.marching = false; ui.pendingPolicy = null; ui.pendingGov = null; ui.pendingGovernors = []; pendingCivics.clear(); cityBuy.clear(); cityBuyTile.clear(); ui.buyingTile = null;
  ui.view = null; unseenFound.clear(); forgetHeldCities();
  clearPages(); clearPlates(); closeChronicle();
  closeScreen();
  s.subscribe(onSessionEvent);
}
export function onSessionEvent(e: SessionEvent) {
  if (e.type === 'view') { ui.clockTick = e.clock?.tick ?? 0; ui.clockEndsAt = Date.now() + (e.clock?.ms ?? 0); return applyView(e.view); }
  if (e.type === 'handoff') { clearTargetTip(); return showHandoff(e.name, e.color); }
  if (e.type === 'waiting') return toast(`Waiting for ${e.waitingFor.join(', ')}…`, 0);
  if (e.type === 'lobby') return showLobby(e);
  if (e.type === 'error') return toast(e.message, 5000);
}
export function applyView(v: PlayerView) {
  // Realm inks and banners: every screen draws each realm in its ink (a look only; the match itself is untouched)
  if (mapLookOn('realmInks', v.seed)) v = inkedView(v);
  const animate = !!ui.view && ui.view.me === v.me && (v.turn !== ui.view.turn || (!!v.mechanics.sequential && !!v.mechanics.instantMoves));
  const newTurn = !ui.view || v.turn !== ui.view.turn || v.me !== ui.view.me || (v.turnOrder?.step ?? 0) !== (ui.view.turnOrder?.step ?? 0);
  const hadView = !!ui.view;
  // Religion: what faith could buy before this view, to say so when a pantheon or a religion becomes affordable
  const faithBefore = hadView && ui.view!.me === v.me ? faithReady(ui.view!.faith, null) : null;
  // Moves at once: what a move just now led to (a battle, a ruin, a city taken) is told at once
  const told = !newTurn && ui.view && ui.view.me === v.me && v.mechanics.sequential && v.mechanics.instantMoves
    ? v.events.filter(e => !ui.view!.events.some(o => o.text === e.text && o.step === e.step && o.tile === e.tile)) : [];
  // a city of yours was taken (captured, razed, turned by loyalty, any option and turn order): always say so
  const lost = citiesLost(v, hadView);
  // Screens and effects: what was just learned (a flourish), and a new round begun (a sweep); looks only
  const prev = hadView && ui.view!.me === v.me && ui.view!.seed === v.seed ? ui.view! : null;
  const learned = prev && lookOf('flourish', v.seed) === 'on' ? v.knowledge.filter(k => !prev.knowledge.some(o => o.id === k.id)).map(k => k.name) : [];
  // Battle results, Woodcut: the newest fight of yours since the last view, drawn as a small scene
  const fought = prev && lookOn('battleScene', v) ? freshMapEvents(prev.events, v.events).filter(e => (e.kind === 'combat' || e.kind === 'siege') && e.players.includes(v.me) && typeof e.data?.faceA === 'number') : [];
  const swept = !!prev && v.turn > prev.turn && v.winner === null && !(v.mechanics.realtime && !v.mechanics.sequential) ? lookOf('turnSweep', v.seed) : 'off';
  ui.view = v;
  applyLooks(v.seed);
  // Tooltips and End turn, Slips and seal: the seal on End turn is in your realm's colour, and stamps only with Animations on
  document.body.style.setProperty('--realm', v.players[v.me]?.color ?? '#8c2b1e');
  document.body.classList.toggle('look-lively', renderer.lively(v));
  incomeGuide.update(v);
  ui.grid = new Grid(v.grid);
  clearTargetTip();
  const woke = updateFieldNotes(v, ui.grid);
  overlay.hidden = true;
  topbar.hidden = false;
  renderer.setView(v, animate, !hadView);
  if (newTurn) {
    ui.sitePreview = null; ui.buildQueues.clear(); ui.marchNews = [];
    ui.raising = null; ui.raises.clear(); ui.unloading = null; ui.unloads.clear();
    ui.submitted = false;
    paths.clear(); found.clear(); foundName.clear(); workOrder.clear(); promoOrder.clear(); levelOrder.clear(); joinOrder.clear(); faithOrder.clear(); shots.clear(); cityShots.clear(); cityBuild.clear(); cityFocus.clear(); ui.ponderChoice = null; ui.researchChoice = null; clearLaneChoices(); ui.pendingCasts = []; ui.pendingMarry.clear(); ui.pendingGreats = []; ui.pendingFaith = null; ui.pendingBuys = []; ui.pendingGifts = []; ui.pendingEnvoys = []; ui.pendingWar = []; ui.aiming = null; ui.shooting = null; ui.placing = null; ui.marching = false; ui.pendingPolicy = null; ui.pendingGov = null; ui.pendingGovernors = []; pendingCivics.clear(); cityBuy.clear(); cityBuyTile.clear(); ui.buyingTile = null;
    diploAnswers.clear(); ui.draftOffers = [];
    // a pondering found something: say so (not when a saved match is opened)
    if (hadView) collectFound(v);
    // keep marching toward stored destinations
    for (const [uid, goal] of [...goals]) {
      const u = v.units.find(x => x.id === uid && x.mine);
      if (!u || u.tile === goal) { goals.delete(uid); continue; }
      const p = planPath(u, goal);
      if (!p.length) { goals.delete(uid); marchStopped(uid, 'no open route'); continue; }
      if (v.ap && acting().length >= v.ap.total) continue; // no point left this turn: it marches on next turn
      paths.set(uid, p);
    }
    // Moves at once: on your own turn, units marching somewhere carry on at once
    if (instant() && v.turnOrder?.active === v.me && v.winner === null) {
      // a march never walks into a fight on its own: a foe in the way calls it off
      for (const [uid, p] of [...paths]) if (p.some(foeOn)) { paths.delete(uid); goals.delete(uid); marchStopped(uid, 'enemy ahead'); }
      moveNowAll([...paths].filter(([, p]) => p.length).map(([unit, path]) => ({ unit, path })));
    }
    if (!renderer.selectedUnit && !renderer.selectedCity) {
      // the first turn opens on the capital (or, with Start with a settler, on the settler that will found it)
      const home = v.cities.find(c => c.mine && c.capital)?.tile ?? (v.cities.some(c => c.mine) ? undefined : v.units.find(u => u.mine && u.canFoundHere !== undefined)?.tile ?? v.units.find(u => u.mine)?.tile);
      if (home !== undefined && v.turn <= 1) { renderer.cam.scale = Math.max(renderer.cam.scale, Math.min(70, window.innerWidth / 12)); renderer.centerOn(home); if (narrowScreen()) requestAnimationFrame(() => focusTile(home)); }
    }
    hideToast();
  }
  const sel = ui.selection;
  if (sel?.kind === 'unit' && !v.units.some(u => u.id === sel.id)) ui.selection = null;
  if (sel?.kind === 'city' && !v.cities.some(c => c.id === sel.id)) ui.selection = null;
  renderer.plannedPaths = paths;
  drawTop();
  if (lost.length) toast(`⚔ ${lost.join(' ')}${told.length ? ` ${told.map(e => e.text).join(' ')}` : ''}`, 8000);
  else if (told.length) toast(told.map(e => e.text).join(' '), 6000);
  else if (woke.length) toast(`${woke.length === 1 ? 'A waiting unit spotted' : `${woke.length} waiting units spotted`} a new enemy. Check Next unit.`, 4500);
  // Religion: enough faith for a pantheon or a religion is told when it comes, like a finished research
  const faithNow = faithReady(v.faith, ui.pendingFaith), faithNews = newTurn && hadView && faithNewlyReady(faithBefore, faithNow);
  if (faithNews && !told.length && !lost.length) toast(`☼ ${faithReadyText(faithNow!)} Open Faith to choose its gift.`, 6000);
  if (newTurn && v.events.length && v.turn > 1 && (!ui.selection || ui.selection.kind === 'log')) ui.selection = { kind: 'log' };
  // nothing chosen to ponder: ask, and explain how it works
  if (newTurn && v.dealt && v.turn <= 1 && ui.dealSeen !== v.seed) ui.selection = { kind: 'deal' };
  // Start with a settler: before the capital stands, the settler comes first
  else if (newTurn && !v.cities.some(c => c.mine) && v.units.some(u => u.mine && u.canFoundHere !== undefined)) ui.selection = { kind: 'unit', id: v.units.find(u => u.mine && u.canFoundHere !== undefined)!.id };
  else if (newTurn && needsPonder()) { setLane(laneNeedingPick()!); ui.selection = { kind: 'ponder' }; }
  else if (newTurn && v.turn > 1 && idleCities().length && (!ui.selection || ui.selection.kind === 'log')) { const c = idleCities()[0]; ui.selection = { kind: 'city', id: c.id }; }
  else if (faithNews && (!ui.selection || ui.selection.kind === 'log')) ui.selection = { kind: 'faith' };
  renderPanel();
  if (ui.openScreen) renderScreen();
  if (swept !== 'off') showTurnSweep(swept);
  if (learned.length) showFlourish(learned);
  if (fought.length && v.winner === null) showBattleScene(fought[fought.length - 1], v, prev, renderer.lively(v));
  // Event pages: a great moment (a first city, a war, a wonder ...) gets its page, kept for the victory screen
  const pages = writePages(v);
  if (pages.length && v.winner === null && v.players[v.me]?.alive) showPages(pages, v);
  // Wonder illustrations: your finished wonder's engraving (with Event pages on, its page carries the engraving instead)
  const plates = freshPlates(v).filter(w => !pages.some(p => p.kind === 'wonder' && p.about === w.name));
  if (v.winner === null && v.players[v.me]?.alive) for (const w of plates) showPlate(w);
  // Chronicle: the turn's news is written into the match's book
  recordChronicle(v);
  if (v.winner !== null) showGameOver();
  else if (!v.players[v.me].alive) showDefeat();
}

function marchStopped(id: number, why: string) {
  const v = ui.view!, u = v.units.find(x => x.mine && x.id === id);
  if (u) ui.marchNews.push({ kind: 'march', turn: v.turn, players: [v.me], tile: u.tile, data: { unit: id }, text: `${v.unitTypes[u.type].name} stopped marching: ${why}.` });
}
