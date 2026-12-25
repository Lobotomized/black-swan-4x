// The client: the side panel.
import type { CityFocus, Gift, GreatKind } from '../core/types';
import type { PlayerView, ViewCity, ViewUnit } from '../core/view';
import { DISTRICT_MARK, DOES_NOTHING_ALONE, WORK_MARK, districtCard, buildingCard, diceRow, esc, foodCard, foodChip, knowledgeCard, knowledgeDoes, resChips, resourceCard, unitCard, workCard } from './cards';
import { resourceSVG } from './ink';
import { battleMath, isWaiting, lastBattle, waitUnit, wakeUnit } from './fieldNotes';
import { clearTargetTip, drawIdle, focusTile, reachableFrom, showRoute } from './input';
import { discoveryCities, importantEvents, settlementPreview } from './turnHelp';
import { type Selection, canOrder, cityBuild, cityBuy, cityBuyTile, cityFocus, cityShots, found, foundName, goals, instant, laneV, lanesHere, paths, pendingCivics, promoOrder, levelOrder, joinOrder, faithOrder, setLane, shots, workOrder } from './orders';
import { NECROMANCER_SKILLS } from '../core/mech/schoolTrees';
import { moodSection } from './panels/amenities';
import { minorsPanel } from './panels/cityStates';
import { civicsPanel } from './panels/civics';
import { governorsPanel } from './panels/governors';
import { diploPanel, wireDiplo } from './panels/diplomacy';
import { dealPanel } from './panels/draft';
import { dynastyPanel } from './panels/dynasty';
import { goldRange, goldSection } from './panels/gold';
import { fits, govCards, govSlots, governmentPanel, setGov } from './panels/governments';
import { greatsPanel } from './panels/greatPeople';
import { policyPanel } from './panels/policies';
import { popSection } from './panels/population';
import { faithPanel } from './panels/religion';
import { sizeBook, spellPanel, wireSpells } from './panels/spells';
import { victoryPanel } from './panels/victory';
import { askCityName, namingCities } from './cityName';
import { routeTo, specialStep, turnWord, turnsFor } from './pathing';
import { goalPath, laneTabs, renderScreen, showScreenCard, wireLaneTabs } from './screens';
import { $, panel, renderer, ui } from './state';
import { lookOn } from './looks';
import { battleSides, buildIcon, woodcutScene } from './parchment';
import { buildingPicture } from './buildingArt';
import { unitPortrait } from './unitArt';
import { hideToast, toast } from './toast';
import { currentTopic, drawTop, goalLabel, laneNeedingPick, needsPonder, targetName } from './topbar';
import { incomeGuide, incomeLines, optionIncome } from './treeIncome';

// ---------------------------------------------------------------- panels
export function openCard(key: string) {
  const back = ui.selection?.kind === 'card' ? ui.selection.back : ui.selection;
  ui.selection = { kind: 'card', key, back };
  renderPanel();
}
function mapMode(): { hint: string; exit: () => void; preview?: boolean } | undefined {
  if (ui.sitePreview) return { hint: 'Highlighted tiles show the proposed city territory. Tap another tile to compare; no city is founded.', preview: true, exit: () => { ui.sitePreview = null; } };
  if (ui.aiming) return { hint: `Choose a target for ${ui.view?.spells?.find(s => s.id === ui.aiming)?.name ?? 'the spell'}. It will be cast ${instant() ? 'at once' : 'at turn end'}.`, exit: () => { ui.aiming = null; ui.selection = { kind: 'spells' }; } };
  if (ui.placing) {
    const { city, next } = ui.placing;
    return { hint: `Tap a highlighted site for the ${next ? 'queued' : 'current'} project.`, exit: () => { ui.placing = null; ui.selection = { kind: 'city', id: city }; } };
  }
  if (ui.buyingTile) {
    const { city } = ui.buyingTile;
    return { hint: 'Highlighted tiles are available to buy. Tap one to order the purchase.', exit: () => { ui.buyingTile = null; ui.selection = { kind: 'city', id: city }; } };
  }
  if (ui.marching) return { hint: 'Tap a destination for the group march.', exit: () => { ui.marching = false; } };
  if (ui.unloading !== null) return { hint: 'Unload: tap a highlighted land tile next to the ship to set the unit aboard down there. Any other tile says why it can\'t.', exit: () => { ui.unloading = null; } };
  if (ui.raising) return { hint: `${NECROMANCER_SKILLS.find(s => s.type === ui.raising?.type)?.label ?? 'Summon'}: choose a highlighted empty tile beside the caster.`, exit: () => { ui.raising = null; } };
  if (ui.shooting !== null) return { hint: 'Red rings mark enemies in range. Tap one to attack.', exit: () => { ui.shooting = null; } };
}

export function exitMapMode(): boolean {
  const mode = mapMode();
  if (!mode) return false;
  mode.exit(); hideToast(); renderPanel(); return true;
}

export function renderPanel() {
  clearTargetTip();
  if (ui.view) drawTop();
  renderer.selectedUnit = ui.selection?.kind === 'unit' ? ui.selection.id : null;
  renderer.selectedCity = ui.selection?.kind === 'city' ? ui.selection.id : null;
  renderer.reachable = new Set();
  renderer.sites = new Set(ui.placing?.sites ?? (ui.buyingTile ? Object.keys(ui.buyingTile.prices).map(Number) : []));
  // Ranged attacks: the selected shooter's targets, and every shot planned this turn
  const selU = ui.selection?.kind === 'unit' ? ui.view?.units.find(u => u.id === (ui.selection as { id: number }).id) : undefined;
  if (ui.sitePreview && (selU?.id !== ui.sitePreview.unit || ui.submitted)) ui.sitePreview = null;
  if (ui.sitePreview && ui.grid && ui.view) renderer.sites = new Set(settlementPreview(ui.view, ui.grid, ui.sitePreview.tile).tiles);
  const selC = ui.selection?.kind === 'city' ? ui.view?.cities.find(c => c.id === (ui.selection as { id: number }).id) : undefined;
  // a unit's targets are ringed only while its Ranged attack is picking one (leaving the unit calls it off)
  if (ui.shooting !== null && (ui.submitted || selU?.id !== ui.shooting)) ui.shooting = null;
  if (ui.raising && (ui.submitted || selU?.id !== ui.raising.unit || !selU?.raiseTargets?.length)) ui.raising = null;
  if (ui.raising) renderer.sites = new Set(selU?.raiseTargets);
  if (ui.unloading !== null && (ui.submitted || selU?.id !== ui.unloading || !selU?.unload?.targets.length)) ui.unloading = null;
  if (ui.unloading !== null) renderer.sites = new Set(selU?.unload?.targets);
  const mode = mapMode();
  $('map-legend').hidden = !mode || !ui.view;
  if (mode) {
    $('map-hint').textContent = mode.hint;
    $('map-exit').textContent = mode.preview ? 'Done' : 'Cancel';
    $('map-exit').onclick = exitMapMode;
  }
  renderer.targets = new Set(!ui.submitted ? (selU?.mine ? (ui.shooting === selU.id ? selU.targets : undefined) : selC?.mine ? selC.targets : undefined) ?? [] : []);
  renderer.shots = [...[...shots].map(([id, to]) => ({ from: ui.view?.units.find(u => u.id === id)?.tile ?? -1, to })), ...[...cityShots].map(([id, to]) => ({ from: ui.view?.cities.find(c => c.id === id)?.tile ?? -1, to }))].filter(s => s.from >= 0);
  showRoute(); drawIdle();
  if (!ui.placing && !ui.buyingTile && ui.selection?.kind === 'city') {
    const sc = ui.view?.cities.find(x => x.id === (ui.selection as { id: number }).id);
    if (sc?.pop) renderer.sites = new Set(sc.pop.plans[cityFocus.get(sc.id) ?? sc.pop.focus].worked);
  }
  panel.classList.toggle('spellbook', !!ui.view && ui.selection?.kind === 'spells');
  sizeBook();
  if (!ui.view || !ui.selection) {
    const idle = ui.view && !ui.submitted && !ui.openScreen && !ui.placing && !ui.buyingTile && !ui.aiming && !ui.marching && ui.view.winner === null;
    const hint = idle && lanesHere().includes(ui.uiLane) && currentTopic() ? incomeNotice() : '';
    panel.hidden = !hint;
    if (hint) { panel.innerHTML = hint; wireIncomeNotice(panel); }
    return;
  }
  panel.hidden = false;
  let html = '<button class="close" id="pclose" aria-label="Close">×</button>';
  if (ui.selection.kind === 'unit') {
    const u = ui.view.units.find(x => x.id === (ui.selection as { id: number }).id);
    if (!u) { panel.hidden = true; return; }
    if (u.mine && !ui.submitted && !ui.raising && !ui.sitePreview) renderer.reachable = reachableFrom(u);
    html += unitPanel(u);
  } else if (ui.selection.kind === 'city') {
    const c = ui.view.cities.find(x => x.id === (ui.selection as { id: number }).id);
    if (!c) { panel.hidden = true; return; }
    html += cityPanel(c);
  } else if (ui.selection.kind === 'tile') html += tilePanel(ui.selection.tile);
  else if (ui.selection.kind === 'log') html += logPanel();
  else if (ui.selection.kind === 'battle') {
    const e = lastBattle(ui.view.me);
    const scene = e && lookOn('battleScene', ui.view) ? battleSides(e, ui.view) : null;
    html += e ? `<h2>Last battle</h2><div class="meta">Turn ${e.turn}</div>${scene ? `<div class="battle-plate">${woodcutScene(scene.a, scene.b, scene.out)}</div>` : ''}<p><b>${esc(battleMath(e, !!ui.view.mechanics.civCombat))}</b></p><p>${esc(e.text)}</p>` : '<p>No battle reported yet.</p>';
  }
  else if (ui.selection.kind === 'ponder') html += ponderPanel();
  else if (ui.selection.kind === 'diplo') html += diploPanel();
  else if (ui.selection.kind === 'spells') html += spellPanel();
  else if (ui.selection.kind === 'policies') html += policyPanel();
  else if (ui.selection.kind === 'greats') html += greatsPanel();
  else if (ui.selection.kind === 'faith') html += faithPanel();
  else if (ui.selection.kind === 'minors') html += minorsPanel();
  else if (ui.selection.kind === 'government') html += governmentPanel();
  else if (ui.selection.kind === 'civics') html += civicsPanel();
  else if (ui.selection.kind === 'governors' && ui.view?.governors) html += governorsPanel();
  else if (ui.selection.kind === 'dynasty') html += dynastyPanel();
  else if (ui.selection.kind === 'victory') { html += victoryPanel(); ui.victorySeen = true; drawTop(); }
  else if (ui.selection.kind === 'deal') html += dealPanel();
  else if (ui.selection.kind === 'card') html += cardPanel(ui.selection.key, ui.selection.back);
  panel.innerHTML = html;
  panel.classList.toggle('city-sheet', ui.selection.kind === 'city' && lookOn('citySheet', ui.view));
  $('pclose').onclick = () => { ui.selection = null; renderPanel(); };
  wirePanel();
  keepSelectionVisible();
}
/** On phones the panel is a bottom sheet: slide the map so the selected thing stays above it. */
export function keepSelectionVisible() {
  if (!ui.view || !ui.grid || window.innerWidth > 760) return;
  const sel = ui.selection;
  const tile = sel?.kind === 'unit' ? ui.view.units.find(u => u.id === sel.id)?.tile : sel?.kind === 'city' ? ui.view.cities.find(c => c.id === sel.id)?.tile : sel?.kind === 'tile' ? sel.tile : undefined;
  if (tile === undefined) return;
  const top = panel.getBoundingClientRect().top;
  const p = renderer.toScreen(ui.grid.center(tile));
  if (p.y > top - 60) renderer.pan(0, (top * 0.45) - p.y);
}
export function cardHTML(key: string): string {
  const v = ui.view!;
  const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  if (kind === 'unit') return unitCard(v, id);
  if (kind === 'building') {
    const city = ui.selection?.kind === 'card' && ui.selection.back?.kind === 'city' ? v.cities.find(c => c.id === (ui.selection as { back: { id: number } }).back.id) : undefined;
    return buildingCard(v, id, city && !v.mechanics.civBuildings ? { used: city.buildings.filter(b => !v.buildings[b]?.wonder).length, max: 4 } : undefined);
  }
  if (kind === 'work') return workCard(v, id);
  if (kind === 'district') return districtCard(v, id);
  if (kind === 'res' && id === 'food') return foodCard(v);
  if (kind === 'res') return resourceCard(v, id);
  if (kind === 'know') return knowledgeCard(v, id, cardHTML);
  if (kind === 'topic') {
    const led = v.knowledge.filter(k => k.from === id);
    const label = id.startsWith('terrain:') ? id.slice(8)[0].toUpperCase() + id.slice(9) : id;
    return `<h2>◌ ${esc(label)}</h2><div class="meta">a topic you pondered</div><p>Pondering the ${esc(label.toLowerCase())} itself does nothing. It is a place to look for discoveries.</p>` +
      (led.length ? `<h3>It led to</h3><ul class="abilities">${led.map(k => `<li><a href="#" data-card="know:${esc(k.id)}">${esc(k.name)}</a>: ${esc(knowledgeDoes(v, k.id)[0]?.text ?? DOES_NOTHING_ALONE)}</li>`).join('')}</ul>` : '');
  }
  if (kind === 'tech') {
    const u = v.upgrades[Number(id)];
    if (!u) return '';
    const subj = u.subject.unit ? v.unitTypes[u.subject.unit]?.name : u.subject.building ? v.buildings[u.subject.building]?.name : u.subject.resource ? v.resources[u.subject.resource]?.name : '';
    return `<h2>▲ ${esc(u.name)}</h2><div class="meta">upgrade${subj ? ` of ${esc(subj)}` : ''} · turn ${u.turn}</div><ul class="abilities">${u.changes.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` +
      (u.subject.unit ? `<p><a href="#" data-card="unit:${esc(u.subject.unit)}">See ${esc(subj ?? 'the unit')}</a></p>` : '');
  }
  if (kind === 'effect') {
    const e = v.effects[id];
    if (!e) return '';
    const host = Object.values(v.unitTypes).find(t => t.effects.includes(id) || [...t.attack, ...t.defense].some(f => f?.effect === id));
    const hostB = Object.values(v.buildings).find(b => b.effects.includes(id));
    return `<h2>∴ ${esc(e.name || 'Ability')}</h2><div class="meta">${host ? `ability of ${esc(host.name)}` : hostB ? `effect of ${esc(hostB.name)}` : 'ability'}${e.gatedBy.length ? ` · revealed by ${esc(e.gatedBy.map(g => v.knowledge.find(k => k.id === g)?.name ?? '').join(', '))}` : ''}</div><p>${esc(e.text)}</p>` +
      (host ? `<p><a href="#" data-card="unit:${esc(host.id)}">See ${esc(host.name)}</a></p>` : hostB ? `<p><a href="#" data-card="building:${esc(hostB.id)}">See ${esc(hostB.name)}</a></p>` : '');
  }
  return '';
}
export function cardPanel(key: string, back: Selection): string {
  const backLabel = back?.kind === 'city' ? ui.view!.cities.find(c => c.id === back.id)?.name : back?.kind === 'unit' ? 'unit' : back?.kind === 'tile' ? 'tile' : back?.kind === 'ponder' ? 'pondering' : null;
  return (backLabel ? `<button class="back" id="pback">‹ ${esc(backLabel)}</button>` : '') + cardHTML(key);
}
export function unitPanel(u: ViewUnit): string {
  const v = ui.view!;
  const t = v.unitTypes[u.type];
  let h = unitCard(v, u.type, u);
  if (u.maxHp) h += hpBar(u.hp ?? u.maxHp, u.maxHp);
  if (u.religious) h += `<p class="muted">${u.religious.kind === 'apostle' ? 'An Apostle' : 'A Missionary'}: ${u.religious.charges} ${u.religious.charges === 1 ? 'charge' : 'charges'} left, ${u.religious.zeal}/100 in theological combat. It never fights soldiers.</p>`;
  if (u.formation) h += `<p class="muted">${u.formation === 'Army' || u.formation === 'Armada' ? 'An' : 'A'} ${esc(u.formation)}: ${u.formation === 'Army' || u.formation === 'Armada' ? 'three units joined in one, fighting 28% stronger' : 'two units joined in one, fighting 17% stronger'}.</p>`;
  const hostOf = u.carriedBy !== undefined ? v.units.find(x => x.id === u.carriedBy) : undefined;
  if (u.guarded && hostOf) h += `<p class="muted">Guarded by ${u.mine ? 'your' : 'a'} ${esc(v.unitTypes[hostOf.type]?.name ?? 'fighter')} on its tile: a foe must beat it first. It stays here when the fighter moves on. Tap a tile to move it.</p>`;
  else if (u.support && hostOf && !hostOf.support && hostOf.domain !== 'water') h += `<p class="muted">Escorting ${esc(v.unitTypes[hostOf.type]?.name ?? 'a unit')}: it moves with it, and its abilities work through it. Tap a tile next to it to step away.</p>`;
  else if (u.carriedBy !== undefined) h += `<p class="muted">Aboard a ship. Tap the shore next to it to step off.</p>`;
  if (u.support && u.carriedBy === undefined) h += `<p class="muted">A support unit: it never attacks. Move it onto one of your fighters (or a fighter onto it) to join it: it then moves with it and lends it its abilities. Left alone beside an enemy, it is captured.</p>`;
  if (u.guards !== undefined) { const g = v.units.find(x => x.id === u.guards); h += `<p class="muted">Guarding ${esc(v.unitTypes[g?.type ?? '']?.name ?? 'a civilian')} on its tile.${u.mine ? ' Tap the tile again to pick it.' : ''}</p>`; }
  if (u.escort !== undefined) { const e = v.units.find(x => x.id === u.escort); h += `<p class="muted">Escorted by ${esc(v.unitTypes[e?.type ?? '']?.name ?? 'a support unit')}: its abilities work through this unit.</p>`; }
  if (u.cargo.length) h += `<p class="muted">Carrying ${u.cargo.map(id => esc(v.unitTypes[v.units.find(x => x.id === id)?.type ?? '']?.name ?? 'a unit')).join(', ')}.</p>`;
  if (!u.mine) return h;
  // The orders go in their own block right under the unit's name, so they are seen first
  const head = h.indexOf('<!--unit-head-->') + '<!--unit-head-->'.length;
  const card = h.slice(head);
  const now = instant() && v.turnOrder?.active === v.me;
  const timing = now ? 'now' : 'at turn end';
  const founding = now && !(u.movesLeft !== undefined && u.movesLeft <= 0) ? 'now' : 'at turn end';
  h = h.slice(0, head) + `<section class="unit-orders"><h3>Orders</h3><p class="small">Movement${u.range ? ' and ranged attacks' : ''} ${u.range ? 'resolve' : 'resolves'} ${timing}.${t.canFound ? ` Founding resolves ${founding}.` : ''}</p>`;
  const p = paths.get(u.id);
  if (u.auras?.length) h += '<p class="small">Map labels show allies this unit supports. Hover or tap an empty destination to preview bonus changes on arrival.</p>';
  const last = p?.length ? p[p.length - 1] : undefined;
  const special = last !== undefined ? specialStep(u, last) : null;
  const there = last !== undefined ? v.units.find(x => x.tile === last && x.carriedBy === undefined && x.mine && x.id !== u.id) : undefined;
  const what = there && v.mechanics.civilians && (v.unitTypes[u.type]?.canFound || v.unitTypes[u.type]?.canWork || v.unitTypes[there.type]?.canFound || v.unitTypes[there.type]?.canWork) ? `then share a tile with the ${esc(v.unitTypes[there.type]?.name ?? 'unit')}` : there && (u.support || there.support) ? `then ${u.support ? 'join' : 'take along'} the ${esc(v.unitTypes[there.type]?.name ?? 'unit')}` : special === 'board' ? 'then board the ship' : special === 'strike' ? 'then strike across the shore' : special === 'bombard' ? 'then bombard the city' : '';
  if (u.range) {
    const st = shots.get(u.id);
    h += `<p class="muted">${ui.shooting === u.id ? `<b>Pick a target:</b> tap a foe ringed in red. Tap anywhere else or press Esc to call it off.` : st !== undefined ? `<b>Will shoot at ${esc(targetName(st))}</b> when the turn ends (Hold calls the shot off).` : u.targets?.length ? `Shoots up to ${u.range} tiles. ${u.targets.length} ${u.targets.length === 1 ? 'foe is' : 'foes are'} in range: use Ranged attack to pick one.` : `Shoots up to ${u.range} tiles; no foe in range and in sight now.`}</p>`;
  }
  const busy = !!u.workHere && !p?.length && (workOrder.has(u.id) ? !!workOrder.get(u.id) : !!u.working);
  if (!shots.has(u.id) && !busy && ui.shooting !== u.id) h += `<p class="muted">${found.has(u.id) ? (u.island ? `Will turn to an island here, with ${foundName.has(u.id) ? esc(foundName.get(u.id)!) : 'a city'} on it.` : foundName.has(u.id) ? `Will found ${esc(foundName.get(u.id)!)} here.` : 'Will found a city here.') : p?.length ? `Moving ${p.length} step${p.length > 1 ? 's' : ''}${what ? ', ' + what : goals.get(u.id) !== last ? ' toward its destination' : ''}.` : u.movesLeft !== undefined ? (u.movesLeft > 0 ? `${+u.movesLeft.toFixed(2)} ${u.movesLeft === 1 ? 'move' : 'moves'} left this turn. Tap a tile to move on.` : 'Done for this turn.') : `Holding. Tap a tile to move${t.carry || !u.attack.length ? '' : u.domain === 'water' ? ', or an enemy on the shore to strike it' : ''}.`}</p>`;
  h += `<div class="row">`;
  const gl = goals.get(u.id);
  if (u.mine && gl !== undefined && gl !== u.tile) { const r = routeTo(u, gl); if (r.length) h += `<p class="muted small">Arrives in ${turnWord(turnsFor(u, r))}. The numbered rings on the map show where each turn ends.</p>`; }
  if (p?.length || shots.has(u.id) || ui.raises.has(u.id) || ui.unloads.has(u.id)) h += `<button class="act" id="u-hold"><span class="ic">✋</span>Hold</button>`;
  if (u.raiseTargets) {
    const planned = ui.raises.get(u.id);
    h += `<p class="muted">${ui.raising ? 'Choose a highlighted tile.' : planned ? `${NECROMANCER_SKILLS.find(s => s.type === planned.type)?.label} on tile ${planned.tile} when the turn ends.` : `Summon ${timing} on an empty adjacent land tile. Uses all movement; the caster must not have moved.`}</p>`;
    for (const skill of NECROMANCER_SKILLS) h += `<button class="act" data-raise="${skill.type}" aria-pressed="${ui.raising?.type === skill.type}" ${ui.submitted || !u.raiseTargets.length ? 'disabled' : ''}>${skill.label}</button>`;
  }
  // the Unload skill (a ship's own skill, from the effect grammar): pick it, then the land tile the unit aboard steps onto
  if (u.unload && u.cargo.length) {
    const planned = ui.unloads.get(u.id), aboard = v.units.find(x => x.id === (u.unload!.cargo ?? u.cargo[0]));
    const who = esc(v.unitTypes[aboard?.type ?? '']?.name ?? 'unit');
    h += `<p class="muted">${ui.unloading === u.id ? '<b>Pick a land tile</b> next to the ship (highlighted). Tap anywhere else to hear why not, or press Esc.' : planned !== undefined ? `Will set the ${who} down on the shore when the turn ends (Hold calls it off).` : `Unload sets the ${who} aboard down on land next to the ship, ${timing}.`}</p>`;
    const why = ui.submitted ? 'Your orders are already sent.' : u.unload.why ?? '';
    h += `<span${why ? ` class="why-tip" data-tip="${esc(why)}"` : ''}><button class="act ${ui.unloading === u.id ? 'on' : ''}" id="u-unload" aria-pressed="${ui.unloading === u.id}" ${why ? 'disabled' : ''}><span class="ic">⚓</span>Unload ${who}</button></span>`;
  }
  if (!ui.submitted && u.carriedBy === undefined && !busy && !found.has(u.id)) {
    const waiting = isWaiting(v.me, u.id);
    h += `<button class="act" id="u-wait" aria-pressed="${waiting}">${waiting ? 'Wake unit' : 'Wait until threatened'}</button>`;
    if (waiting) h += '<span class="muted">Waiting: a new enemy in sight returns this unit to Next unit.</span>';
  }
  if (u.workHere) {
    h += '<p class="small">Work orders take effect at turn end.</p>';
    if (u.charges !== undefined) h += `<p class="muted small">${u.charges} ${u.charges === 1 ? 'charge' : 'charges'} left.</p>`;
    const told = workOrder.get(u.id), now = told === undefined ? u.working?.work : told || undefined;
    if (now) { const w = u.workHere.find(x => x.id === now); h += `<p class="muted">${u.working?.work === now ? `Raising the ${esc(u.working.name)}: ${u.working.progress}/${u.working.cost} (${u.charges !== undefined && u.working.work !== 'road' && u.working.work !== 'rail' ? 'done at the end of the round' : '4 a turn'}).` : `Will raise the ${esc(w?.name ?? 'work')} here.`}</p>`; }
    else if (!u.workHere.length) h += `<p class="muted small">No work you know can stand on this tile.</p>`;
    h += `</div><div class="opts">` + u.workHere.map(w => `<div class="opt ${now === w.id ? 'sel' : ''} ${w.blocked ? 'blocked' : ''} ${w.blocked && now !== w.id ? 'why-tip' : ''}"${w.blocked && now !== w.id ? ` data-tip="${esc(w.blocked)}"` : ''}><button class="pick" data-work="${esc(w.id)}" ${w.blocked && now !== w.id ? 'disabled' : ''}><span class="nm">${WORK_MARK[v.works?.types[w.id]?.kind ?? ''] ?? '⚒'} ${now === w.id ? 'Stop raising' : 'Raise'} ${esc(w.name)}</span><span class="cost">${w.cost}⚒ ${resChips(v, w.resources)}</span>${w.blocked ? `<span class="why">${esc(w.blocked)}</span>` : ''}</button><button class="info" data-card="work:${esc(w.id)}" aria-label="What is this?" title="What is this?">ⓘ</button></div>`).join('') + `</div><div class="row">`;
  }
  // Promotions: pick one when it is ready
  if (u.promoChoices?.length) {
    h += `<p class="small">Promotions take effect ${instant() ? 'now' : 'at turn end'}.</p>`;
    const picked = promoOrder.get(u.id);
    h += `</div><p class="muted">${picked ? `Will take ${esc(u.promoChoices.find(x => x.id === picked)?.name ?? picked)} when the turn ends (tap it again to undo).` : 'A promotion is ready: pick one.'}</p><div class="opts">` + u.promoChoices.map(c => `<div class="opt ${picked === c.id ? 'sel' : ''}"><button class="pick" data-promo="${esc(c.id)}"><span class="nm">★ ${esc(c.name)}</span><span class="why">${esc(c.text)}</span></button></div>`).join('') + `</div><div class="row">`;
  }
  // Unit levels: pick the gain of a waiting level (Level-up choice)
  if (u.level?.choices?.length) {
    h += `<p class="small">Level gains take effect ${instant() ? 'now' : 'at turn end'}.</p>`;
    const picked = levelOrder.get(u.id);
    h += `</div><p class="muted">${picked !== undefined ? `Will take ${esc(u.level.choices.find(x => x.i === picked)?.text ?? '')} when the turn ends (tap it again to undo).` : `Level ${u.level.level + 1} is waiting: pick what it gains.`}</p><div class="opts">` + u.level.choices.map(c => `<div class="opt ${picked === c.i ? 'sel' : ''}"><button class="pick" data-level-pick="${c.i}"><span class="nm">⬆ ${esc(c.text)}</span></button></div>`).join('') + `</div><div class="row">`;
  }
  // Religious units: spread the religion to a city next to it, or challenge a foe's religious unit
  if (u.religious?.spread?.length || u.religious?.debate?.length) {
    h += '<p class="small">Religious orders resolve at turn end.</p>';
    const fo = faithOrder.get(u.id);
    h += `</div><p class="muted">${fo ? 'Acts when the turn ends (tap it again to undo).' : 'Can act on what stands next to it.'}</p><div class="opts">`
      + (u.religious.spread ?? []).map(id => `<div class="opt ${fo?.spread === id ? 'sel' : ''}"><button class="pick" data-spread="${id}"><span class="nm">☼ Spread to ${esc(v.cities.find(c => c.id === id)?.name ?? 'the city')}</span><span class="why">uses a charge</span></button></div>`).join('')
      + (u.religious.debate ?? []).map(id => { const x = v.units.find(y => y.id === id); return `<div class="opt ${fo?.debate === id ? 'sel' : ''}"><button class="pick" data-debate="${id}"><span class="nm">✝ Challenge ${esc(v.players[x?.owner ?? 0]?.name ?? '')}'s ${esc(v.unitTypes[x?.type ?? '']?.name ?? 'unit')}</span><span class="why">theological combat</span></button></div>`; }).join('') + `</div><div class="row">`;
  }
  // Corps and armies: join a unit of the same type next to it
  if (u.joinable?.length) {
    h += '<p class="small">Formations join at turn end.</p>';
    const j = joinOrder.get(u.id);
    h += `</div><p class="muted">${j !== undefined ? 'Will join the unit when the turn ends, and be gone into it (tap it again to undo).' : 'Can join a unit of its type next to it into a stronger formation.'}</p><div class="opts">` + u.joinable.map(id => { const x = v.units.find(y => y.id === id); return `<div class="opt ${j === id ? 'sel' : ''}"><button class="pick" data-join="${id}"><span class="nm">⚔ Join the ${esc(x?.formation ?? v.unitTypes[x?.type ?? '']?.name ?? 'unit')}</span><span class="why">${x?.formation ? 'into an Army' : 'into a Corps'}</span></button></div>`; }).join('') + `</div><div class="row">`;
  }
  if (u.range && u.mine) { const why = ui.submitted ? 'Your orders are already sent.' : u.targets?.length ? '' : u.movesLeft !== undefined && u.movesLeft <= 0 ? 'Done for this turn.' : 'No foe in range and in sight.'; const st = shots.get(u.id); h += `<span${why ? ` class="why-tip" data-tip="${esc(why)}"` : ''}><button class="act ${ui.shooting === u.id || st !== undefined ? 'on' : ''}" id="u-shoot" ${why ? 'disabled' : ''}><span class="ic">➶</span>${ui.shooting === u.id ? 'Picking a target' : st !== undefined ? 'Shooting' : 'Ranged attack'}</button></span>`; }
  if (t.canFound && !ui.sitePreview) { const why = u.canFoundHere ? '' : esc(u.foundBlocked ?? 'A city cannot be founded here.'); h += `<span${why ? ` class="why-tip" data-tip="${why}"` : ''}><button class="act ${found.has(u.id) ? 'on' : ''}" id="u-found" ${why ? 'disabled' : ''}><span class="ic">⌂</span>${found.has(u.id) ? 'Founding here' : 'Found city here'}</button></span>`; }
  // the Turn to island skill: the found order, on the water
  if (u.island && u.mine) { const why = ui.submitted ? 'Your orders are already sent.' : u.canFoundHere ? '' : esc(u.foundBlocked ?? 'It cannot turn to an island here.'); h += `<span${why ? ` class="why-tip" data-tip="${why}"` : ''}><button class="act ${found.has(u.id) ? 'on' : ''}" id="u-found" ${why ? 'disabled' : ''}><span class="ic">⛰</span>${found.has(u.id) ? 'Turning to an island here' : 'Turn to island'}</button></span>`; }
  h += `</div></section>`;
  if (t.canFound && !ui.submitted) {
    h += `<button class="ink-btn small" id="site-preview">${ui.sitePreview ? 'Close site preview' : 'Preview city site'}</button>`;
    if (ui.sitePreview && ui.grid) {
      const site = settlementPreview(v, ui.grid, ui.sitePreview.tile);
      const yields = [...site.income].map(([id, n]) => `+${n} ${esc(v.resources[id].name)} per turn`);
      if (site.food) yields.push(`+${site.food} Food limit`);
      h += `<p>Tap another explored tile to compare. This does not move or found a city.</p><p>${site.reason || `${site.tiles.length} known territory tiles highlighted. ${yields.join('; ') || 'No new known deposit income'}.`}</p>`;
    }
  }
  return h + card;
}
export function hpBar(hp: number, max: number): string {
  return `<div class="hp"><span class="hp-label">Health <b>${hp}/${max}</b></span><span class="hp-bar"><i style="width:${Math.round((hp / max) * 100)}%;background:${hp / max > 0.5 ? '#5a7a3a' : hp / max > 0.25 ? '#b08a2e' : '#8b2a1f'}"></i></span></div>`;
}
export function cityPanel(c: ViewCity): string {
  const v = ui.view!;
  const owner = v.players[c.owner];
  // City panel, City sheet: the name on a ribbon, the walls in a framed box, drawn cards for buildings and for what it can make
  const sheet = lookOn('citySheet', v);
  const portraits = lookOn('unitPortraits', v);
  const meta = `<div class="meta">${c.capital ? 'capital · ' : ''}${c.mine ? 'yours' : esc(owner.name)} · reach ${c.radius} (highlighted)${c.coastal ? ' · coastal' : ''}</div>`;
  let h = sheet ? `<div class="cs-head" style="--realm:${owner.color}"><div class="cs-ribbon"><h2>${esc(c.name)}</h2></div>${meta}</div>` : `<h2 style="color:${owner.color}">${esc(c.name)}</h2>${meta}`;
  if (c.maxHp) h += hpBar(c.hp ?? c.maxHp, c.maxHp);
  h += sheet ? `<div class="cs-box"><h3>Walls</h3>${diceRow(v, c.defense)}</div>` : `<h3>Walls</h3>${diceRow(v, c.defense)}`;
  for (const w of c.wards ?? []) h += `<p class="muted">${esc(w.name)}: +${w.amount} on every face until turn ${w.until}.</p>`;
  h += c.coastalDefense ? `<p class="muted">+${c.coastalDefense} against attacks from the water.</p>` : '';
  if (c.range) {
    const st = cityShots.get(c.id);
    h += `<p class="muted">${!c.mine ? `Its walls shoot at foes up to ${c.range} tiles away.` : st !== undefined ? `<b>Will shoot at ${esc(targetName(st))}</b> when the turn ends (tap it again to call the shot off).` : c.targets?.length ? `The walls shoot up to ${c.range} tiles with the wall die. ${c.targets.length} ${c.targets.length === 1 ? 'foe is' : 'foes are'} in range (ringed in red): tap one to shoot.` : `The walls shoot up to ${c.range} tiles; no foe in range and in sight now.`}</p>`;
  }
  if (c.buildings.length && sheet) h += `<h3>Buildings</h3><div class="cs-cards">${c.buildings.map(b => { const bd = v.buildings[b]; return `<button class="cs-card" data-card="building:${esc(b)}" title="${esc(bd?.name ?? b)}">${buildingPicture(v, b)}<span>${esc(bd?.name ?? b)}</span></button>`; }).join('')}</div>`;
  else if (c.buildings.length) h += `<h3>Buildings</h3><div class="opts">${c.buildings.map(b => `<button class="opt" data-card="building:${esc(b)}"><span>${v.buildings[b]?.natural ? '✺' : v.buildings[b]?.wonder ? '★' : '⌂'} ${esc(v.buildings[b]?.name ?? b)}</span><span class="info">ⓘ</span></button>`).join('')}</div>`;
  if (!c.mine) {
    const ponders = v.players[c.owner]?.ponders;
    if (c.foreseen || ponders) h += `<h3>Foresight</h3><p>${c.foreseen ? `Building <b>${esc(c.foreseen)}</b>. ` : 'Building nothing. '}${ponders ? `${esc(v.players[c.owner].name)} ponders <b>${esc(ponders)}</b>.` : ''}</p><p class="muted">You see this until turn ${v.foresight}.</p>`;
    return h;
  }
  const build = cityBuild.has(c.id) ? cityBuild.get(c.id) : c.build;
  if (c.loyalty) { const L = c.loyalty; h += `<p class="${L.share < 100 ? 'warn' : 'muted'}">Loyalty ${L.now}/100 (${esc(L.word)}${L.share < 100 ? `, ${L.share}% production` : ''}), ${L.change >= 0 ? '+' : ''}${L.change} a round${L.parts.length ? `: ${L.parts.map(x => `${esc(x.label)} ${x.amount >= 0 ? '+' : ''}${x.amount}`).join(', ')}` : ''}.</p>`; }
  if (c.districts) h += `<h3>Districts · ${c.districts.filter(d => !v.districts?.types[d.kind]?.housing).length} of ${c.districtCap} specialty</h3>${c.districts.length ? `<ul class="abilities">${c.districts.map(d => `<li><a href="#" data-card="district:${esc(d.kind)}">${DISTRICT_MARK[d.kind] ?? '▣'} ${esc(d.name)}</a>${d.gives ? `: +${d.amount} ${esc(d.gives)} from what lies beside it` : ''}</li>`).join('')}</ul>` : '<p class="muted">None yet: pick one below, then its tile.</p>'}`;
  if (c.extras?.length) h += `<h3>${v.works ? 'Works and neighbourhood' : 'Neighbourhood'}</h3><ul class="abilities">${c.extras.map(x => `<li>${esc(x.label)}: +${x.amount} ${esc(giveWord(v, x.gives))}</li>`).join('')}</ul>`;
  if (c.pop) h += popSection(c);
  if (c.housing || c.amenities) h += moodSection(c);
  if (c.border) h += `<p class="small">⛶ Borders: ${c.border.points}/${c.border.need} culture toward the next tile (+${c.border.perTurn} a turn).</p>`;
  if (c.faith !== undefined || c.pull) h += `<p class="small">☼ ${c.faith !== undefined ? `Follows the religion of ${esc(v.players[c.faith]?.name ?? 'a realm')}${c.holy ? ' (its holy city)' : ''}.` : 'Follows no religion.'}${c.pull ? ` ${esc(v.players[c.pull.by]?.name ?? 'A realm')}'s religion pulls on it: ${c.pull.points}/${c.pull.need}.` : ''}</p>`;
  if (c.routes?.length) h += `<h3>Trade routes</h3>` + c.routes.map(r => `<p class="small">⇄ ${r.out ? `To ${esc(r.to)}` : `From ${esc(r.from)}`}${r.abroad ? ' (abroad)' : ''}: ${r.amount ? `+${r.amount} ${r.gives}${r.out ? '' : ' here'}` : `+production in ${esc(r.to)}`} a turn, ${r.left} ${r.left === 1 ? 'turn' : 'turns'} left</p>`).join('');
  h += `<h3>Production · ${c.production}/turn</h3>`;
  if (c.stone) h += `<p class="muted">Stone in its land: +${c.stone * (v.stoneProduction ?? 1)} production (${c.stone} ${c.stone === 1 ? 'stone' : 'stones'}).</p>`;
  const altars = (v.mapResources ?? []).filter(r => r.id !== 'stone').map(r => ({ r, n: r.tiles.filter(t => v.owner[t] === c.id).length })).filter(x => x.n);
  if (altars.length) h += `<p class="muted">In its land: ${altars.map(({ r, n }) => `${esc(r.name)}${n > 1 ? ` ×${n}` : ''} (+${n * r.each.amount} ${esc(r.each.of)})`).join(', ')} a turn to your realm.</p>`;
  if (c.amp) h += `<p class="muted">${c.amp.base} production × ${c.amp.total}% amplifier${c.amp.parts.length ? ` (100%${c.amp.parts.map(x => ` ${x.amount < 0 ? '−' : '+'}${Math.abs(x.amount)}% ${esc(x.label)}`).join(',')})` : ''}</p>`;
  const queue = ui.buildQueues.get(c.id) ?? c.buildQueue ?? [];
  h += '<p class="muted">Start now chooses what receives production this turn. Add to Queue keeps the current project and its progress.</p>';
  if (c.build && c.buildCost) {
    h += `<div class="bar"><div style="width:${Math.min(100, (100 * (c.progress ?? 0)) / c.buildCost)}%"></div></div><p class="muted">${c.progress}/${c.buildCost}</p>`;
    if (c.stalled) h += `<p class="warn">Stalled: waiting for ${foodShort(v, c.build) ? `Food (it eats ${foodChip(v, buildFood(c.build))}, you have ${v.food ? Math.max(0, v.food.cap - v.food.used) : 0} to spare)` : `resources ${resChips(v, buildReq(c.build))}`}</p>`;
  }
  if (v.gold) h += goldSection(c, build ?? null);
  h += `<div class="opts">`;
  for (const o of c.buildOptions ?? []) {
    const yields = [o.yields, ...incomeLines(v, optionIncome(v, o)).map(l => o.kind === 'building' ? l.description : l.yield)].filter(Boolean).join(' ');
    const here = (o.kind === 'work' || !!o.sites) && !!build && build.startsWith(o.id + ':');
    const cls = `opt ${o.id === build || here ? 'sel' : ''} ${o.blocked ? 'blocked' : ''}`;
    const mark = portraits && o.kind === 'unit' ? unitPortrait(v, o.id.slice(5), v.players[v.me]?.color ?? '#8c2b1e', 'build-icon') : sheet ? (o.kind === 'building' ? buildingPicture(v, o.id.slice(9)) : buildIcon(o.kind === 'unit' || o.kind === 'route' || o.kind === 'work' || o.kind === 'district' ? o.kind : 'hall')) : o.kind === 'route' ? '⇄ ' : o.kind === 'building' ? (v.buildings[o.id.slice(9)]?.wonder ? '★ ' : '⌂ ') : o.kind === 'work' ? `${WORK_MARK[v.works?.types[o.id.slice(5)]?.kind ?? ''] ?? '⚒'} ` : o.kind === 'district' ? `${DISTRICT_MARK[o.id.slice(9)] ?? '▣'} ` : '';
    const duplicate = o.kind === 'building' && [build, ...queue].some(b => b === o.id || b?.startsWith(o.id + ':'));
    const sameSiteProject = c.build?.startsWith(o.id + ':') && o.sites;
    const loss = !o.blocked && c.progress && o.id !== c.build
      ? `<span class="why warn">${sameSiteProject ? 'Changing tiles loses' : 'Switching loses'} ${c.progress} production.</span>` : '';
    const all = allable(o);
    const totalLoss = all ? eligibleBuildCities(o.id).reduce((n, city) => n + (city.build === o.id ? 0 : city.progress ?? 0), 0) : 0;
    h += `<div class="${cls} production-row"><button class="pick" data-build="${esc(o.id)}" ${o.blocked ? 'disabled' : ''}><span class="nm">${mark}${esc(o.label)}${o.kind === 'work' || o.sites ? ` <span class="muted">(${o.kind === 'work' ? 'outside' : 'on a tile'}${here ? ', placed' : ', pick a tile'})</span>` : ''}</span>` +
      `<span class="cost">${o.cost}⚒ ${resChips(v, o.resources)}${o.kind === 'unit' && v.food ? foodChip(v, o.food) : ''}</span><span class="why">${here ? 'Choose site' : build === o.id ? 'Current project' : 'Start now'}</span>${loss}${yields ? `<span class="why">${esc(yields)}</span>` : ''}${o.blocked ? `<span class="why">${esc(o.blocked)}</span>` : ''}</button>` +
      `<button class="queue-add" data-queue-add="${esc(o.id)}" aria-label="Add ${esc(o.label)} to queue" ${ui.submitted || o.blocked || duplicate ? 'disabled' : ''}>Add to Queue</button>` +
      (all ? `<button class="all" data-build-all="${esc(o.id)}" title="Start this in every eligible city">All${totalLoss ? ` (lose ${totalLoss} production)` : ''}</button>` : '') +
      (o.kind === 'route' ? '' : `<button class="info" data-card="${esc(o.id)}" aria-label="What is this?" title="What is this?">ⓘ</button>`) + `</div>`;
  }
  h += `<div class="opt ${!build && cityBuild.has(c.id) ? 'sel' : ''}"><button class="pick" data-build=""><span class="muted">Stop production</span><span class="why">Clears the queue${c.progress ? ` and loses ${c.progress} production` : ''}.</span></button></div></div>`;
  h += `<section class="production-queue"><h3>Production queue</h3>${queue.length ? `<ol>${queue.map((entry, i) => {
    const [kind, key, site] = entry.split(':');
    const label = c.buildOptions?.find(o => o.id === `${kind}:${key}`)?.label ?? key;
    return `<li><span>${esc(label)}${site ? ` <small>(tile ${esc(site)})</small>` : ''}</span><button class="ink-btn small" data-queue-remove="${i}" aria-label="Remove ${esc(label)} from queue" ${ui.submitted ? 'disabled' : ''}>Remove</button></li>`;
  }).join('')}</ol>` : '<p class="muted">Nothing queued.</p>'}</section>`;
  return h;
}
/** Quick order: can this be given to every city at once? (not works, which need a tile, nor wonders, which only one city may raise) */
export function allable(o: { id: string; kind: string; blocked?: string; sites?: number[] }): boolean {
  if (o.kind === 'work' || o.kind === 'district' || o.sites || o.kind === 'route' || o.blocked) return false;
  if (o.kind === 'building' && ui.view?.buildings[o.id.slice(9)]?.wonder) return false;
  return (ui.view?.cities.filter(c => c.mine).length ?? 0) > 1;
}
function eligibleBuildCities(id: string) {
  return ui.view!.cities.filter(c => c.mine && c.buildOptions?.some(o => o.id === id && !o.blocked));
}

/** Quick order: every city of yours that is able to builds this. */
export function buildEverywhere(id: string) {
  const v = ui.view!;
  const mine = v.cities.filter(c => c.mine);
  const able = eligibleBuildCities(id);
  for (const c of able) cityBuild.set(c.id, id);
  const name = mine.flatMap(c => c.buildOptions ?? []).find(o => o.id === id)?.label ?? id;
  toast(`${able.length} ${able.length === 1 ? 'city builds' : 'cities build'} ${name}${able.length < mine.length ? `; ${mine.length - able.length} can't` : ''}.`, 3500);
  drawTop(); renderPanel();
}
export function giveWord(v: PlayerView, gives: string): string {
  return gives === 'production' ? 'production' : gives === 'ponder' ? 'ponder power' : gives === 'food' ? 'Food' : v.resources[gives]?.name ?? 'of a resource';
}
/** A tap while a work waits for its tile. */
export function placeAt(tile: number) {
  const pl = ui.placing!;
  if (!pl.sites.includes(tile)) { toast('Pick one of the highlighted tiles of this city\'s land.', 2500); return; }
  const build = `${pl.build ?? `work:${pl.work}`}:${tile}`;
  if (pl.next) appendBuild(ui.view!.cities.find(c => c.id === pl.city)!, build);
  else cityBuild.set(pl.city, build);
  ui.placing = null; hideToast();
  ui.selection = { kind: 'city', id: pl.city }; drawTop(); renderPanel();
}
export function buildFood(build: string): number {
  const [kind, id] = build.split(':');
  return kind === 'unit' ? ui.view!.unitTypes[id]?.food ?? 1 : 0;
}
/** Is a stalled unit waiting on Food (rather than on a resource)? */
export function foodShort(v: PlayerView, build: string): boolean {
  if (!build.startsWith('unit:')) return false;
  const haveRes = Object.entries(buildReq(build)).every(([r, n]) => (v.resources[r]?.amount ?? 0) >= n);
  return !!v.food && haveRes && v.food.cap - v.food.used < buildFood(build);
}
export function buildReq(build: string): Record<string, number> {
  const v = ui.view!;
  const [kind, id] = build.split(':');
  return (kind === 'unit' ? v.unitTypes[id]?.resources : kind === 'work' ? v.works?.types[id]?.resources : kind === 'route' ? {} : v.buildings[id]?.resources) ?? {};
}
export function tilePanel(tile: number): string {
  const v = ui.view!;
  const t = v.terrain[tile];
  if (!t) return `<h2>Terra Incognita</h2><p class="muted">No one you know has seen this place.</p>`;
  const cid = v.owner[tile];
  const city = v.cities.find(c => c.id === cid);
  const lk = v.land?.[tile];
  let h = `<h2>${lk ? esc(v.landNames![lk]) : t[0].toUpperCase() + t.slice(1)}</h2><div class="meta">${city ? `land of ${esc(city.name)}${city.mine ? ' (yours)' : ''}` : 'unclaimed'}${v.visible[tile] ? '' : ' · remembered'}</div>`;
  if (lk) { const [f, p, g] = v.landYield![lk]; h += `<p class="small">A citizen working it gets ${[f && `${f} Food`, p && `${p} production`, g && `${g} gold`].filter(Boolean).join(', ') || 'nothing'}${v.foodDeposits[tile] > 0 ? ' (+1 Food from the deposit)' : ''}${v.deposits[tile] && v.resources[v.deposits[tile]!] ? ' (+1 production from the resource)' : ''}${v.fertile?.[tile] ? ` (${[v.fertile[tile].food && `+${v.fertile[tile].food} Food`, v.fertile[tile].prod && `+${v.fertile[tile].prod} production`].filter(Boolean).join(', ')} from floods or eruptions)` : ''}.</p>`; }
  else if (v.fertile?.[tile]) h += `<p class="small">Richer from floods or eruptions: ${[v.fertile[tile].food && `+${v.fertile[tile].food} Food`, v.fertile[tile].prod && `+${v.fertile[tile].prod} production`].filter(Boolean).join(', ')} for a citizen working it.</p>`;
  const nw = v.naturalWonders?.find(x => x.tile === tile);
  if (nw) h += `<p>✺ <b>${esc(nw.name)}</b>, a natural wonder. No unit may enter it.</p><p class="small"><b>Find</b> (the first realm to come near): ${esc(nw.find)}. ${nw.foundBy !== null ? `Found by ${esc(v.players[nw.foundBy]?.name ?? 'a realm')}.` : 'Not found yet.'}</p><p class="small"><b>Gift</b> to every city whose land holds or borders it: ${nw.gift.map(esc).join(' ')}</p>`;
  const work = v.works?.tiles.find(x => x.tile === tile);
  if (work) {
    const w = v.works!.types[work.id];
    h += `<p>${WORK_MARK[w?.kind ?? ''] ?? '⚒'} <b>${esc(w?.name ?? 'A work')}</b>${work.owner >= 0 ? ` of ${esc(v.players[work.owner].name)}` : ' (no city holds this land: it does nothing)'}. <a href="#" data-card="work:${esc(work.id)}">What it does</a></p>${work.owner >= 0 ? `<p class="small">${esc(work.bonus)}.</p>` : ''}`;
  }
  const d = v.deposits[tile];
  if (d && v.resources[d]) {
    const r = v.resources[d];
    h += `<div class="headrow" style="margin-top:8px">${resourceSVG(r.glyph, 30)}<div><b>${esc(r.name)}</b> deposit<br><span class="muted">${city?.mine ? `${esc(city.name)} gathers it: +2 each turn.` : city ? `${esc(v.players[city.owner].name)} holds it.` : 'No city works it. Bring it inside a city\'s territory to gather it.'}</span></div></div>`;
    if (r.neededBy.length) h += `<h3>Needed by</h3><ul class="abilities">${r.neededBy.map(n => `<li><a href="#" data-card="${n.kind}:${esc(n.id)}">${esc(n.name)}</a>: ${n.amount}</li>`).join('')}</ul>`;
    h += `<p><a href="#" data-card="res:${esc(d)}">About ${esc(r.name)}</a></p>`;
  } else h += `<p class="muted">${t === 'water' ? 'Open water. Ships sail here; land units need a ship to cross.' : 'You know of nothing here. Pondering this land may reveal what it holds.'}</p>`;
  return h;
}
export function incomeNotice(): string {
  const hint = incomeGuide.notice(ui.view!, ui.uiLane, cityBuild);
  if (!hint) return '';
  return `<section aria-label="Research guidance"><b>${esc(hint.title)}</b><p>${esc(hint.text)}</p><div class="chips tight">${hint.city !== undefined && hint.build ? `<button class="ink-btn small" data-income-city="${hint.city}" data-income-build="${esc(hint.build)}">Show in city</button>` : ''}<button class="ink-btn small" data-income-dismiss>Dismiss</button></div></section>`;
}
function appendBuild(c: ViewCity, build: string) {
  ui.buildQueues.set(c.id, [...(ui.buildQueues.get(c.id) ?? c.buildQueue ?? []), build]);
}
export function wireIncomeNotice(root: HTMLElement, beforeOpen?: () => void) {
  const dismiss = root.querySelector<HTMLButtonElement>('[data-income-dismiss]');
  if (dismiss) dismiss.onclick = () => {
    incomeGuide.dismiss(ui.view!.me, ui.uiLane);
    renderPanel();
    if (ui.openScreen) renderScreen();
  };
  const show = root.querySelector<HTMLButtonElement>('[data-income-city]');
  if (!show) return;
  show.onclick = () => {
    beforeOpen?.();
    ui.selection = { kind: 'city', id: Number(show.dataset.incomeCity) };
    renderPanel();
    const pick = panel.querySelector<HTMLButtonElement>(`[data-build="${CSS.escape(show.dataset.incomeBuild!)}"]`);
    pick?.focus({ preventScroll: true });
    pick?.scrollIntoView({ block: 'nearest' });
  };
}
/** Science: the goal, the step at hand, the way there, and refinements. */
export function sciencePanel(): string {
  const v = ui.view!, L = laneV(), r = L.research!;
  const goal = currentTopic();
  const changed = ui.researchChoice !== null && ui.researchChoice !== r.target;
  let h = laneTabs() + `<h2>${ui.uiLane === 'knowledge' ? '⚗ Research' : `${L.mark} ${L.name} tree: research`}</h2><div class="meta">${r.power} ${ui.uiLane === 'knowledge' ? 'research' : L.unit} per turn · pick any discovery in the tree as your goal</div>`;
  if (!goal) h += `<p class="warn">Choose a goal. Open the tree and tap any discovery, however far: the whole way there is chosen, and research learns it step by step.</p>`;
  else {
    h += `<h3>Goal</h3><p><b>${esc(goalLabel(goal))}</b>${changed ? ' <span class="muted">(from next turn)</span>' : ''}</p>`;
    if (changed && goalPath(goal).length > 1) h += `<p class="muted small">The way there: ${goalPath(goal).map(id => esc(goalLabel(id))).join(' → ')}</p>`;
    if (!changed && r.step) {
      const pct = Math.min(100, Math.round(100 * r.progress / Math.max(1, r.cost)));
      h += `<p>Now: <b>${esc(r.stepLabel ?? '')}</b> ${r.progress}/${r.cost}${r.step !== r.target && !r.path.includes(r.step) ? ' <span class="muted">(a higher tier opens after more discoveries; this one fills the wait)</span>' : ''}</p><div class="win-bar"><span style="width:${pct}%;background:#24406b"></span></div>`;
      if (r.path.length > 1) h += `<p class="muted small">The way there: ${r.path.map(id => esc(goalLabel(id))).join(' → ')}</p>`;
      const left = r.path.reduce((s, id) => s + (L.atlas?.find(n => n.id === id)?.cost ?? r.cost), 0) - r.progress;
      if (r.power > 0) h += `<p class="muted small">About ${Math.max(1, Math.ceil(left / r.power))} turns at this pace.</p>`;
    }
  }
  h += incomeNotice();
  h += `<div class="chips tight"><button class="ink-btn small primary" id="r-tree">Open the ${ui.uiLane === 'knowledge' ? (lanesHere().length > 1 ? 'Knowledge tree' : 'tree') : `${L.name} tree`}</button>${goal ? '<button class="ink-btn small" id="r-clear">Clear the goal</button>' : ''}</div>`;
  const open = (L.atlas ?? []).filter(n => n.open).sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));
  if (open.length) h += `<h3>Open now</h3><div class="opts">${open.map(n => `<div class="opt ${n.id === goal ? 'sel' : ''}"><button class="pick" data-goal="${esc(n.id)}"><span class="nm">${esc(n.name)}</span><span class="cost">${n.cost} research · tier ${n.tier}</span></button></div>`).join('')}</div>`;
  if (r.refinements.length) h += `<h3>Refinements</h3><div class="opts">${r.refinements.map(x => `<div class="opt ${x.id === goal ? 'sel' : ''}"><button class="pick" data-goal="${esc(x.id)}" title="${esc(x.text)}"><span class="nm">${esc(x.name)}</span><span class="cost">${x.cost} research · ${esc(x.text)}</span></button></div>`).join('')}</div>`;
  h += `<h3>${ui.uiLane === 'knowledge' ? 'Research' : L.name} per turn</h3><ul class="breakdown">${L.ponder.parts.map(p => `<li><span>${esc(p.label)}</span><b class="${p.amount < 0 ? 'neg' : ''}">${p.amount >= 0 ? '+' : '−'}${Math.abs(p.amount)}</b></li>`).join('')}<li class="tot"><span>Total</span><b>${L.ponder.power}</b></li></ul>`;
  h += `<details class="how"><summary>How Science works</summary><p>Every discovery in the match is on the tree from the start. Pick any of them as your goal. Each turn your research goes into the next missing step on the cheapest way there, and a step is learned as soon as it is paid for. Higher tiers open once you know enough (3 discoveries per tier).</p><p>Research left over carries on to the next step. Effects that add thought add research instead.</p></details>`;
  return h;
}
export function ponderPanel(): string {
  const v = ui.view!;
  const L = laneV();
  if (L.research) return sciencePanel();
  const cur = currentTopic();
  let h = laneTabs() + `<h2>${ui.uiLane === 'knowledge' ? '∴ Pondering' : `${L.mark} ${L.name} tree: ${(L.gather ?? 'pondering').toLowerCase()}`}</h2><div class="meta">one topic at a time · ${L.ponder.power} ${L.unit} per turn</div>`;
  if (!cur) h += `<p class="warn">Choose what your realm ponders${ui.uiLane === 'knowledge' ? '' : ` in the ${L.name} tree`}. Each turn your ${L.unit} adds thought to it, and when enough gathers you discover something linked to it${ui.uiLane === 'knowledge' ? '' : ` in this tree`}.</p>`;
  let power = `<h3>${ui.uiLane === 'knowledge' ? 'Ponder power' : `${L.name} per turn`}</h3><ul class="breakdown">${L.ponder.parts.map(p => `<li><span>${esc(p.label)}</span><b class="${p.amount < 0 ? 'neg' : ''}">${p.amount >= 0 ? '+' : '−'}${Math.abs(p.amount)}</b></li>`).join('')}<li class="tot"><span>Total</span><b>${L.ponder.power}</b></li></ul>`;
  power += incomeNotice();
  let topics = `<h3>Topic</h3><div class="opts">`;
  for (const t of L.ponder.topics) {
    const barren = L.barren.some(b => b.topic === t.topic);
    topics += `<div class="opt ${t.topic === cur ? 'sel' : ''}"><button class="pick" data-topic="${esc(t.topic)}"><span class="nm">${esc(t.label)}</span><span class="cost">${t.progress ? `${t.progress} thought stored` : ''}${barren ? ' · yielded nothing last time' : ''}</span></button></div>`;
  }
  topics += `</div>`;
  // when asking, the choices come first
  h += cur ? power + topics : topics + power;
  h += `<details class="how" ${cur ? '' : 'open'}><summary>How pondering works</summary>
    <p>Pondering is how your realm discovers things: resources, units, buildings, insights and upgrades${v.food ? ' (pondering land can also teach you to grow more Food)' : ''}.</p>
    <p>Choose <b>one topic</b>. Each turn your ponder power is added to it as thought. When enough thought gathers (how much is never shown), you discover something linked to that topic. The topic decides what you can find: the forest leads to things of the forest, your Settler to early units, a discovery to what follows from it.</p>
    <p>Ponder power is 2 for each city, plus or minus some buildings and units. You can switch topics at any time, and the thought already stored in a topic stays there.</p>
    <p>You can ponder the land and water inside your territory, units you can train, buildings you have seen, and anything you have discovered.</p></details>`;
  return h;
}
export function logPanel(): string {
  const v = ui.view!;
  const highlights = importantEvents([...v.events, ...ui.marchNews]);
  return `<h2>Since last turn</h2>${highlights.map(e => `<p>${esc(e.text)} ${turnLinks(v, e)}</p>`).join('') || '<p>No major changes.</p>'}<details><summary>Full chronicle</summary><div class="log">${v.events.length ? v.events.map(e => {
    const kid = e.kind === 'discovery' && typeof e.data?.knowledge === 'string' ? e.data.knowledge : '';
    const does = kid ? knowledgeDoes(v, kid) : [];
    const what = kid ? ` <a href="#" data-card="know:${esc(kid)}">${esc(does.length ? does[0].text : DOES_NOTHING_ALONE)}</a>` : '';
    return `<p class="${e.kind === 'stalled' ? 'warn' : ''}">${esc(e.text)}${what}</p>`;
  }).join('') : '<p class="muted">A quiet turn.</p>'}</div></details>`;
}
export function turnLinks(v: PlayerView, e: PlayerView['events'][number], includeDiscovery = true) {
  const cities = discoveryCities(v, e);
  const buttons = cities.map(c => `<button class="ink-btn small" data-news-city="${c.city}" data-news-build="${esc(c.build)}">${esc(c.name)}: ${esc(c.label)}</button>`);
  if (buttons.length) return `Available in: ${buttons.join(' ')}`;
  if (typeof e.data?.unit === 'number' && v.units.some(u => u.mine && u.id === e.data!.unit))
    return `<button class="ink-btn small" data-news-unit="${e.data.unit}">Show unit</button>`;
  if (e.tile !== undefined && v.terrain[e.tile]) return `<button class="ink-btn small" data-news-tile="${e.tile}">Show on map</button>`;
  if (includeDiscovery && typeof e.data?.knowledge === 'string') return `<button class="ink-btn small" data-card="know:${esc(e.data.knowledge)}">Show discovery</button>`;
  return '';
}
export function wireTurnLinks(root: HTMLElement, before?: () => void) {
  root.querySelectorAll<HTMLButtonElement>('[data-news-city],[data-news-unit],[data-news-tile]').forEach(b => b.onclick = e => {
    e.stopPropagation(); before?.();
    const c = ui.view!.cities.find(x => x.id === Number(b.dataset.newsCity) && x.mine);
    const u = ui.view!.units.find(x => x.id === Number(b.dataset.newsUnit) && x.mine);
    const tile = c?.tile ?? u?.tile ?? Number(b.dataset.newsTile);
    if (!Number.isInteger(tile)) return;
    ui.openScreen = null;
    $('screen').hidden = true;
    ui.selection = c ? { kind: 'city', id: c.id } : u ? { kind: 'unit', id: u.id } : { kind: 'tile', tile };
    renderPanel(); focusTile(tile);
    if (b.dataset.newsBuild) panel.querySelector<HTMLElement>(`[data-build="${CSS.escape(b.dataset.newsBuild)}"]`)?.focus();
  });
}
export function wireCards(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('[data-card]').forEach(b => {
    if (!b.dataset.card) return;
    b.onclick = e => { e.preventDefault(); e.stopPropagation(); if (ui.openScreen) showScreenCard(b.dataset.card!); else openCard(b.dataset.card!); };
  });
  root.querySelectorAll<HTMLElement>('.rchip[data-res]').forEach(b => {
    if (!b.dataset.res) return;
    b.onclick = e => { e.preventDefault(); e.stopPropagation(); if (ui.openScreen) showScreenCard(`res:${b.dataset.res}`); else openCard(`res:${b.dataset.res}`); };
  });
}
export function wirePanel() {
  const preview = document.getElementById('site-preview');
  if (preview && ui.selection?.kind === 'unit') {
    const id = ui.selection.id;
    preview.onclick = () => { ui.sitePreview = ui.sitePreview ? null : { unit: id, tile: ui.view!.units.find(u => u.id === id)!.tile }; renderPanel(); };
  }
  wireTurnLinks(panel);
  const begin = document.getElementById('deal-begin');
  if (begin) begin.onclick = () => {
    ui.dealSeen = ui.view!.seed;
    ui.selection = needsPonder() ? (setLane(laneNeedingPick()!), { kind: 'ponder' }) : null;
    drawTop(); renderPanel();
  };
  if (ui.selection?.kind === 'spells') wireSpells();
  const later = document.getElementById('policy-later');
  if (later) later.onclick = () => { ui.policyLater = ui.view?.turn ?? 0; drawTop(); renderPanel(); };
  const faithLater = document.getElementById('faith-later');
  if (faithLater) faithLater.onclick = () => { ui.faithLater = ui.view?.turn ?? 0; drawTop(); renderPanel(); };
  if (ui.selection?.kind === 'dynasty') {
    // Dynasties: an answer to the suitors, which can change until the turn ends (tap it again to take it back)
    panel.querySelectorAll<HTMLButtonElement>('[data-marry]').forEach(b => { b.onclick = () => {
      const [person, pick] = b.dataset.marry!.split(':').map(Number);
      if (ui.pendingMarry.get(person) === pick) ui.pendingMarry.delete(person); else ui.pendingMarry.set(person, pick);
      const at = panel.scrollTop;
      drawTop(); renderPanel(); panel.scrollTop = at;
    }; });
    const wait = document.getElementById('marry-later');
    if (wait) wait.onclick = () => { ui.marryLater = ui.view?.turn ?? 0; ui.selection = null; drawTop(); renderPanel(); };
    const wrap = panel.querySelector<HTMLElement>('.ft-wrap');
    // keep the tree where it was after a tap; otherwise open it on the ruler
    if (wrap) {
      if (ui.dynastyScroll) { wrap.scrollLeft = ui.dynastyScroll[0]; wrap.scrollTop = ui.dynastyScroll[1]; }
      else { wrap.scrollLeft = Number(wrap.dataset.focusX) - wrap.clientWidth / 2; wrap.scrollTop = Number(wrap.dataset.focusY) - wrap.clientHeight / 2; }
    }
    panel.querySelectorAll<SVGGElement>('[data-person]').forEach(g => { g.onclick = () => { ui.dynastyPick = Number(g.dataset.person); ui.dynastyScroll = wrap ? [wrap.scrollLeft, wrap.scrollTop] : null; renderPanel(); }; });
  } else ui.dynastyScroll = null;
  if (ui.selection?.kind === 'governors') {
    const redo = () => { drawTop(); renderPanel(); };
    panel.querySelectorAll<HTMLButtonElement>('[data-gov-appoint]').forEach(b => { b.onclick = () => { ui.pendingGovernors.push({ appoint: b.dataset.govAppoint! }); redo(); }; });
    panel.querySelectorAll<HTMLButtonElement>('[data-gov-promote]').forEach(b => { b.onclick = () => { ui.pendingGovernors.push({ promote: b.dataset.govPromote! }); redo(); }; });
    panel.querySelectorAll<HTMLButtonElement>('[data-gov-undo]').forEach(b => { b.onclick = () => {
      const [k, id] = b.dataset.govUndo!.split(':');
      ui.pendingGovernors = ui.pendingGovernors.filter(o => (k === 'appoint' ? o.appoint : o.promote) !== id && !(k === 'appoint' && o.assign?.id === id)); redo();
    }; });
    panel.querySelectorAll<HTMLSelectElement>('[data-gov-send]').forEach(s => { s.onchange = () => {
      const id = s.dataset.govSend!;
      ui.pendingGovernors = ui.pendingGovernors.filter(o => o.assign?.id !== id);
      if (s.value) ui.pendingGovernors.push({ assign: { id, city: Number(s.value) } });
      redo();
    }; });
  }
  if (ui.selection?.kind === 'civics') panel.querySelectorAll<HTMLButtonElement>('[data-civic]').forEach(b => { b.onclick = () => {
    const id = b.dataset.civic!, k = Number(b.dataset.choice) as 0 | 1;
    if (pendingCivics.get(id) === k) pendingCivics.delete(id); else pendingCivics.set(id, k);
    drawTop(); renderPanel();
  }; });
  if (ui.selection?.kind === 'government' && ui.view?.governments) {
    panel.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach(b => { b.onclick = () => setGov({ ...(ui.pendingGov?.id ? { id: ui.pendingGov.id } : {}), cards: [...govCards(), b.dataset.slot!] }); });
    panel.querySelectorAll<HTMLButtonElement>('[data-unslot]').forEach(b => { b.onclick = () => setGov({ ...(ui.pendingGov?.id ? { id: ui.pendingGov.id } : {}), cards: govCards().filter(c => c !== b.dataset.unslot) }); });
    panel.querySelectorAll<HTMLButtonElement>('[data-gov]').forEach(b => { b.onclick = () => {
      const id = b.dataset.gov || undefined, slots = govSlots(id ?? ui.view!.governments!.current);
      // the cards that still fit the new slots stay
      const kept: string[] = [];
      for (const c of govCards()) if (fits([...kept, c], slots)) kept.push(c);
      setGov({ ...(id ? { id } : {}), cards: kept });
    }; });
    const undo = document.getElementById('gov-undo');
    if (undo) undo.onclick = () => { ui.pendingGov = null; drawTop(); renderPanel(); };
  }
  if (ui.selection?.kind === 'minors') {
    panel.querySelectorAll<HTMLButtonElement>('[data-gift]').forEach(b => { b.onclick = () => { ui.pendingGifts.push({ to: Number(b.dataset.gift), gold: Number(b.dataset.gold) }); drawTop(); renderPanel(); }; });
    panel.querySelectorAll<HTMLButtonElement>('[data-minor-war]').forEach(b => { b.onclick = () => { const id = Number(b.dataset.minorWar); ui.pendingWar = ui.pendingWar.includes(id) ? ui.pendingWar.filter(x => x !== id) : [...ui.pendingWar, id]; renderPanel(); }; });
    panel.querySelectorAll<HTMLButtonElement>('[data-envoy]').forEach(b => { b.onclick = () => { ui.pendingEnvoys.push(Number(b.dataset.envoy)); drawTop(); renderPanel(); }; });
    panel.querySelectorAll<HTMLButtonElement>('[data-unenvoy]').forEach(b => { b.onclick = () => { const id = Number(b.dataset.unenvoy), i = ui.pendingEnvoys.lastIndexOf(id); if (i >= 0) ui.pendingEnvoys.splice(i, 1); drawTop(); renderPanel(); }; });
    panel.querySelectorAll<HTMLButtonElement>('[data-ungift]').forEach(b => { b.onclick = () => { ui.pendingGifts = ui.pendingGifts.filter(g => g.to !== Number(b.dataset.ungift)); drawTop(); renderPanel(); }; });
  }
  if (ui.selection?.kind === 'unit') { const id = ui.selection.id; panel.querySelectorAll<HTMLButtonElement>('[data-spread],[data-debate]').forEach(b => { b.onclick = () => {
    const o = b.dataset.spread !== undefined ? { spread: Number(b.dataset.spread) } : { debate: Number(b.dataset.debate) }, cur = faithOrder.get(id);
    if (cur && cur.spread === o.spread && cur.debate === o.debate) faithOrder.delete(id); else { faithOrder.set(id, o); paths.delete(id); goals.delete(id); }
    renderPanel();
  }; }); }
  if (ui.selection?.kind === 'faith') panel.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach(b => { b.onclick = () => {
    const unit = b.dataset.buy as 'missionary' | 'apostle', city = Number(b.dataset.buyCity), i = ui.pendingBuys.findIndex(x => x.unit === unit && x.city === city);
    if (i >= 0) ui.pendingBuys.splice(i, 1); else ui.pendingBuys.push({ unit, city });
    drawTop(); renderPanel();
  }; });
  if (ui.selection?.kind === 'faith') panel.querySelectorAll<HTMLButtonElement>('[data-faith]').forEach(b => { b.onclick = () => {
    const what = b.dataset.faith as 'pantheon' | 'found', g = b.dataset.gift as Gift;
    ui.pendingFaith = ui.pendingFaith?.[what] === g ? null : { [what]: g }; drawTop(); renderPanel();
  }; });
  if (ui.selection?.kind === 'greats') {
    panel.querySelectorAll<HTMLButtonElement>('[data-great]').forEach(b => { b.onclick = () => { ui.pendingGreats.push({ kind: b.dataset.great as GreatKind, ...(b.dataset.greatCity ? { city: Number(b.dataset.greatCity) } : {}) }); drawTop(); renderPanel(); }; });
    panel.querySelectorAll<HTMLButtonElement>('[data-great-undo]').forEach(b => { b.onclick = () => { const i = ui.pendingGreats.findIndex(x => x.kind === b.dataset.greatUndo); if (i >= 0) ui.pendingGreats.splice(i, 1); drawTop(); renderPanel(); }; });
  }
  if (ui.selection?.kind === 'policies') panel.querySelectorAll<HTMLButtonElement>('[data-adopt]').forEach(b => { b.onclick = () => { ui.pendingPolicy = ui.pendingPolicy === b.dataset.adopt ? null : b.dataset.adopt!; drawTop(); renderPanel(); }; });
  const vc = document.getElementById('v-centre');
  if (vc && ui.view?.centreTile !== undefined) { const t = ui.view.centreTile; vc.onclick = () => renderer.centerOn(t); }
  const hold = document.getElementById('u-hold');
  const wait = document.getElementById('u-wait');
  if (wait && ui.selection?.kind === 'unit') {
    const id = ui.selection.id;
    wait.onclick = () => {
      const v = ui.view!, u = v.units.find(x => x.id === id && x.mine);
      if (!u || !ui.grid) return;
      if (isWaiting(v.me, id)) wakeUnit(v.me, id);
      else { paths.delete(id); goals.delete(id); shots.delete(id); ui.raises.delete(id); ui.raising = null; joinOrder.delete(id); faithOrder.delete(id); ui.shooting = null; waitUnit(v, ui.grid, u); }
      renderPanel();
    };
  }
  if (hold && ui.selection?.kind === 'unit') { const id = ui.selection.id; hold.onclick = () => { paths.delete(id); goals.delete(id); shots.delete(id); ui.raises.delete(id); ui.raising = null; ui.unloads.delete(id); ui.unloading = null; renderPanel(); }; }
  const unloadBtn = panel.querySelector<HTMLButtonElement>('#u-unload');
  if (unloadBtn && ui.selection?.kind === 'unit') { const id = ui.selection.id; unloadBtn.onclick = () => {
    if (!canOrder(id)) return;
    ui.unloading = ui.unloading === id ? null : id;
    ui.raising = null; ui.shooting = null; ui.aiming = null; ui.placing = null; ui.buyingTile = null; ui.marching = false; ui.pendingMove = null;
    renderPanel();
  }; }
  if (ui.selection?.kind === 'unit') {
    const unit = ui.selection.id;
    panel.querySelectorAll<HTMLButtonElement>('[data-raise]').forEach(b => { b.onclick = () => {
      if (!canOrder(unit)) return;
      const type = b.dataset.raise!;
      ui.raising = ui.raising?.type === type ? null : { unit, type };
      ui.shooting = null; ui.aiming = null; ui.placing = null; ui.buyingTile = null; ui.marching = false; ui.pendingMove = null;
      renderPanel();
    }; });
  }
  if (ui.selection?.kind === 'unit') { const id = ui.selection.id; panel.querySelectorAll<HTMLButtonElement>('[data-work]').forEach(b => { b.onclick = () => {
    if (!canOrder(id, false)) return;
    wakeUnit(ui.view!.me, id);
    const u = ui.view!.units.find(x => x.id === id), told = workOrder.get(id), now = told === undefined ? u?.working?.work : told || undefined;
    if (now === b.dataset.work) workOrder.set(id, ''); else { workOrder.set(id, b.dataset.work!); paths.delete(id); goals.delete(id); shots.delete(id); }
    drawTop(); renderPanel();
  }; }); }
  if (ui.selection?.kind === 'unit') { const id = ui.selection.id; panel.querySelectorAll<HTMLButtonElement>('[data-promo]').forEach(b => { b.onclick = () => {
    const pr = b.dataset.promo!;
    // moves at once: a promotion is taken at once too
    if (instant()) { ui.session!.move!({ player: ui.view!.me, units: [{ unit: id, promote: pr }], cities: [] }); return; }
    if (promoOrder.get(id) === pr) promoOrder.delete(id); else promoOrder.set(id, pr);
    renderPanel();
  }; }); }
  if (ui.selection?.kind === 'unit') { const id = ui.selection.id; panel.querySelectorAll<HTMLButtonElement>('[data-level-pick]').forEach(b => { b.onclick = () => {
    const i = Number(b.dataset.levelPick);
    // moves at once: a level's gain is taken at once too
    if (instant()) { ui.session!.move!({ player: ui.view!.me, units: [{ unit: id, levelPick: i }], cities: [] }); return; }
    if (levelOrder.get(id) === i) levelOrder.delete(id); else levelOrder.set(id, i);
    renderPanel();
  }; }); }
  if (ui.selection?.kind === 'unit') { const id = ui.selection.id; panel.querySelectorAll<HTMLButtonElement>('[data-join]').forEach(b => { b.onclick = () => {
    const to = Number(b.dataset.join);
    if (joinOrder.get(id) === to) joinOrder.delete(id); else joinOrder.set(id, to);
    renderPanel();
  }; }); }
  const sb = document.getElementById('u-shoot');
  if (sb && ui.selection?.kind === 'unit') { const id = ui.selection.id; sb.onclick = () => {
    // Ranged attack: the next tap on the map picks the target (pressing it again calls the aiming off)
    if (ui.shooting === id) { ui.shooting = null; hideToast(); renderPanel(); return; }
    if (!canOrder(id, false)) return;
    ui.aiming = null; ui.placing = null; ui.buyingTile = null; ui.marching = false; ui.pendingMove = null;
    ui.shooting = id; toast('Pick a target ringed in red. Esc to cancel.', 0); renderPanel(); }; }
  const fb = document.getElementById('u-found');
  if (fb && ui.selection?.kind === 'unit') { const id = ui.selection.id; fb.onclick = async () => {
    if (!canOrder(id, false)) return;
    // Name your cities: ask the name first (Cancel calls the founding off)
    let name: string | undefined;
    if (namingCities()) {
      const typed = await askCityName({ suggested: found.has(id) ? foundName.get(id) : undefined, tile: ui.view!.units.find(x => x.id === id)?.tile });
      if (typed === null || !ui.view || !canOrder(id, false)) return;
      name = typed;
    }
    wakeUnit(ui.view!.me, id);
    // Moves at once: a settler with moves left founds its city now
    const u = ui.view!.units.find(x => x.id === id);
    if (u && instant() && ui.view!.turnOrder?.active === ui.view!.me && !(u.movesLeft !== undefined && u.movesLeft <= 0)) {
      found.delete(id); foundName.delete(id); shots.delete(id); paths.delete(id); goals.delete(id);
      ui.selection = { kind: 'tile', tile: u.tile };
      ui.session!.move!({ player: ui.view!.me, units: [{ unit: id, found: true, ...(name ? { name } : {}) }], cities: [] });
      drawTop(); renderPanel(); return;
    }
    found.add(id); if (name) foundName.set(id, name); else foundName.delete(id); shots.delete(id); paths.delete(id); goals.delete(id); renderPanel(); }; }
  const back = document.getElementById('pback');
  if (back && ui.selection?.kind === 'card') { const b = ui.selection.back; back.onclick = () => { ui.selection = b; renderPanel(); }; }
  if (ui.selection?.kind === 'city') {
    const id = ui.selection.id;
    const city = ui.view!.cities.find(c => c.id === id)!;
    panel.querySelectorAll<HTMLButtonElement>('[data-queue-add]').forEach(b => b.onclick = () => {
      const o = city.buildOptions!.find(o => o.id === b.dataset.queueAdd)!;
      if (o.sites?.length) {
        const taken = [cityBuild.has(id) ? cityBuild.get(id) : city.build, ...(ui.buildQueues.get(id) ?? city.buildQueue ?? [])];
        const sites = o.sites.filter(t => !taken.some(entry => entry?.split(':')[2] === String(t)));
        if (!sites.length) { toast('All available sites already have a project planned.', 3000); return; }
        ui.placing = { city: id, work: '', build: o.id, sites, next: true };
        ui.selection = null; toast('Choose a highlighted site for the queued build.', 5000);
      } else appendBuild(city, o.id);
      renderPanel();
    });
    panel.querySelectorAll<HTMLButtonElement>('[data-queue-remove]').forEach(b => b.onclick = () => {
      ui.buildQueues.set(id, (ui.buildQueues.get(id) ?? city.buildQueue ?? []).filter((_, i) => i !== Number(b.dataset.queueRemove)));
      renderPanel();
    });
    panel.querySelectorAll<HTMLButtonElement>('[data-build]').forEach(b => { b.onclick = () => {
      const bid = b.dataset.build || null;
      const opt = ui.view!.cities.find(x => x.id === id)?.buildOptions?.find(o => o.id === bid);
      if ((opt?.kind === 'work' || opt?.kind === 'district' || opt?.kind === 'building') && opt.sites?.length) {
        // the panel steps aside so the map can be tapped; the city's free tiles light up
        ui.placing = { city: id, work: opt.id.slice(opt.id.indexOf(':') + 1), build: opt.id, sites: opt.sites };
        toast(`Tap a highlighted tile for the ${opt.label}. Esc to cancel.`, 8000); ui.selection = null; renderPanel();
        return;
      }
      if (!bid) ui.buildQueues.set(id, []);
      cityBuild.set(id, bid); cityBuy.delete(id); drawTop(); renderPanel();
    }; });
    const cb = document.getElementById('c-buy'); if (cb) cb.onclick = () => { cityBuy.add(id); drawTop(); renderPanel(); };
    const cu = document.getElementById('c-unbuy'); if (cu) cu.onclick = () => { cityBuy.delete(id); drawTop(); renderPanel(); };
    const ct = document.getElementById('c-tile'); if (ct) ct.onclick = () => {
      const prices = ui.view!.cities.find(x => x.id === id)?.buyTiles ?? {};
      ui.buyingTile = { city: id, prices };
      const ps = Object.values(prices);
      toast(`Tap a highlighted tile to buy it (${goldRange(ps)}). Esc to cancel.`, 8000); ui.selection = null; renderPanel();
    };
    const cn = document.getElementById('c-untile'); if (cn) cn.onclick = () => { cityBuyTile.delete(id); drawTop(); renderPanel(); };
    panel.querySelectorAll<HTMLButtonElement>('[data-build-all]').forEach(b => { b.onclick = () => buildEverywhere(b.dataset.buildAll!); });
    panel.querySelectorAll<HTMLButtonElement>('[data-focus]').forEach(b => { b.onclick = () => {
      const f = b.dataset.focus as CityFocus;
      if (ui.view!.cities.find(x => x.id === id)?.pop?.focus === f) cityFocus.delete(id); else cityFocus.set(id, f);
      renderPanel();
    }; });
  }
  if (ui.selection?.kind === 'diplo') wireDiplo();
  if (ui.selection?.kind === 'ponder') {
    wireLaneTabs(panel);
    wireIncomeNotice(panel);
    panel.querySelectorAll<HTMLButtonElement>('[data-topic]').forEach(b => { b.onclick = () => { ui.ponderChoice = b.dataset.topic!; drawTop(); renderPanel(); }; });
    panel.querySelectorAll<HTMLButtonElement>('[data-goal]').forEach(b => { b.onclick = () => { ui.researchChoice = b.dataset.goal!; drawTop(); renderPanel(); }; });
    const rt = document.getElementById('r-tree'); if (rt) rt.onclick = () => { ui.openScreen = 'tree'; renderScreen(); };
    const rc = document.getElementById('r-clear'); if (rc) rc.onclick = () => { ui.researchChoice = ''; drawTop(); renderPanel(); };
  }
  wireCards(panel);
}
