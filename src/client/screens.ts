// The client: full screens: the knowledge tree and tech.
import type { Topic } from '../core/types';
import { diceRow, esc, rewardOutcome } from './cards';
import { type UILane, diploAnswers, laneV, lanesHere, setLane, topicOf } from './orders';
import { cardHTML, incomeNotice, renderPanel, wireCards, wireIncomeNotice } from './sidepanel';
import { $, renderer, screen, ui } from './state';
import { currentTopic, drawTop } from './topbar';
import { type TreeInk, atlasSVG, buildTree, enablePanZoom, focusAtlas, treeSVG } from './tree';
import { lookOn } from './looks';
import { knowledgeVignette } from './vignettes';
import { mapLookOn } from './mapLooks';
import { armsOf, bannerSvg } from './realmInks';
import { brokenSealShape, sealIcon, sealShape } from './parchment';
import { backdropCSS, backdropFor } from './treeBackdrops';

// ---------------------------------------------------------------- full screens: knowledge tree, tech
export function toggleScreen(which: 'tree' | 'tech' | 'diplo') { if (ui.openScreen === which) closeScreen(); else { ui.openScreen = which; renderScreen(); } }
export function closeScreen() { ui.openScreen = null; screen.hidden = true; screen.innerHTML = ''; screen.className = ''; if (ui.view) renderPanel(); }
export function renderScreen() {
  if (!ui.view || !ui.openScreen) return;
  const v = ui.view, L = laneV();
  const laneKnown = v.knowledge.filter(k => (k.lane ?? 'knowledge') === ui.uiLane), laneUps = v.upgrades.filter(u => (u.lane ?? 'knowledge') === ui.uiLane);
  screen.hidden = false;
  if (ui.openScreen === 'diplo') { if (v.diplomacy) renderDiploScreen(); else closeScreen(); return; }
  const title = ui.openScreen === 'tree' ? (ui.uiLane === 'knowledge' ? 'Knowledge' : `${L.name} tree`) : 'Tech';
  const sub = ui.openScreen === 'tree' ? (L.atlas && ui.treeTab === 'atlas' ? `Every discovery in this ${ui.uiLane === 'knowledge' ? 'match' : 'tree'}: you know ${L.atlas.filter(n => n.known).length} of ${L.atlas.length}. ${L.research ? 'Tap any to make it your goal: the whole way there lights up, and research learns it step by step.' : 'Bold ones are within reach of your pondering.'}` : `${laneKnown.length} ${laneKnown.length === 1 ? 'discovery' : 'discoveries'}${laneUps.length || ui.uiLane === 'knowledge' ? `, ${laneUps.length} ${laneUps.length === 1 ? 'upgrade' : 'upgrades'}` : ''} in this tree. Only what you know is drawn.`) : 'Your units and the upgrades you have made for them';
  const switcher = ui.openScreen === 'tree' && lanesHere().length > 1
    ? `<div class="tree-switch" role="tablist" aria-label="Trees">${lanesHere().map(l => { const lv = laneV(l); return `<button class="tree-switch-btn lane-${l} ${l === ui.uiLane ? 'on' : ''}"${lv.color ? ` style="--lane:${lv.color}"` : ''} role="tab" aria-selected="${l === ui.uiLane}" data-lane-tab="${l}"><span class="mark">${l === 'knowledge' ? '∴' : lv.mark}</span> ${l === 'knowledge' ? 'Knowledge tree' : `${lv.name} tree`}${topicOf(l) ? '' : ' <small>(nothing chosen)</small>'}</button>`; }).join('')}</div>`
    : '';
  screen.className = ui.openScreen === 'tree' ? `tree-screen lane-${ui.uiLane}${L.color ? ' lane-tree' : ''}` : '';
  if (ui.openScreen === 'tree' && L.color) screen.style.setProperty('--lane', L.color); else screen.style.removeProperty('--lane');
  // Tree backdrops: a faint picture of the tree's own behind it (a look only)
  if (ui.openScreen === 'tree' && lookOn('treeBackdrops', v)) { screen.classList.add('tree-backdrop'); screen.style.setProperty('--tree-backdrop', backdropCSS(backdropFor(ui.uiLane, L.name, L.color ?? ''), ui.uiLane)); } else screen.style.removeProperty('--tree-backdrop');
  screen.innerHTML = `<div class="screen-head"><h1>${ui.openScreen === 'tree' && ui.uiLane !== 'knowledge' ? `${L.mark} ` : ''}${title}${ui.openScreen === 'tree' && ui.uiLane === 'knowledge' && lanesHere().length > 1 ? ' tree' : ''}</h1><span class="muted">${sub}</span><button class="ink-btn small" id="s-close">Close</button>${switcher}</div><div class="screen-body"><div class="screen-main" id="s-main"></div><aside class="screen-card" id="s-card" hidden></aside></div>`;
  $('s-close').onclick = closeScreen;
  const head = screen.querySelector<HTMLElement>('.screen-head')!;
  if (ui.openScreen === 'tree') {
    head.insertAdjacentHTML('beforeend', incomeNotice());
    wireIncomeNotice(head, closeScreen);
  }
  wireLaneTabs(head);
  const main = $('s-main');
  if (ui.openScreen === 'tree' && L.atlas && ui.treeTab === 'atlas') {
    const goal = L.research ? currentTopic() : '';
    const path = L.research ? goalPath(goal) : [];
    main.innerHTML = `${treeTabs()}<div class="tree-box" id="tree-box">${atlasSVG({ ...v, atlas: L.atlas, research: L.research, ponder: L.ponder }, goal, path, treeInk(false))}</div>`;
    wireTreeTabs();
    const box = $('tree-box');
    const pz = enablePanZoom(box, box.querySelector('svg')!);
    ui.atlasFocus = null;
    // hovering a discovery shows its own links; leaving it goes back to the one whose card is open, after a moment,
    // so that moving from one discovery to the next swaps the focus instead of flashing the whole tree back and forth.
    // A drag (a button held) pans the tree and leaves the focus alone.
    box.querySelectorAll<SVGGElement>('[data-atlas]').forEach(n => {
      n.addEventListener('pointerenter', e => { if (e.pointerType !== 'mouse' || e.buttons) return; clearTimeout(ui.atlasHoverOut); setAtlasFocus(n.dataset.atlas!); });
      n.addEventListener('pointerleave', e => { if (e.pointerType !== 'mouse' || e.buttons) return; clearTimeout(ui.atlasHoverOut); ui.atlasHoverOut = window.setTimeout(() => setAtlasFocus(ui.atlasFocus), 180); });
    });
    box.querySelectorAll<SVGGElement>('[data-atlas]').forEach(n => n.addEventListener('click', () => {
      if (pz.wasDrag()) return;
      const id = n.dataset.atlas!, node = L.atlas!.find(x => x.id === id);
      // Science: a click on a discovery you can reach makes it your goal; the whole way there lights up
      if (L.research && node && (!node.known || node.rewardUnitName) && node.path && !ui.submitted && currentTopic() !== id) { setGoal(id); return; }
      showAtlasCard(id);
    }));
    markPondered();
  } else if (ui.openScreen === 'tree') {
    const empty = `<p class="muted pad">Nothing in this tree yet. ${ui.uiLane === 'knowledge' ? 'Choose something to ponder from the ∴ chip at the top.' : `Choose what this tree works on from its ${L.mark} chip at the top.`}</p>`;
    if (!laneKnown.length && !laneUps.length) { main.innerHTML = `${L.atlas ? treeTabs() : ''}${empty}`; if (L.atlas) wireTreeTabs(); return; }
    main.innerHTML = `${L.atlas ? treeTabs() : ''}<div class="tree-box" id="tree-box">${treeSVG(v, buildTree(v, ui.uiLane), treeInk(true))}</div>`;
    if (L.atlas) wireTreeTabs();
    const box = $('tree-box');
    const pz = enablePanZoom(box, box.querySelector('svg')!);
    box.querySelectorAll<SVGGElement>('.tnode.click').forEach(n => n.addEventListener('click', () => { if (!pz.wasDrag()) showScreenCard(n.dataset.card!); }));
    markPondered();
  } else {
    main.innerHTML = techHTML();
    wireCards(main);
  }
}
/** The diplomacy screen: every realm you have met around a table, the peaces between them, and your deals. */
export function renderDiploScreen() {
  const v = ui.view!, d = v.diplomacy!;
  const met = d.realms.filter(r => r.met && r.alive);
  const unmet = d.realms.filter(r => !r.met && r.alive).length;
  if (ui.diploFocus !== null && !met.some(r => r.id === ui.diploFocus)) ui.diploFocus = null;
  const seats = [v.me, ...met.map(r => r.id)];
  const R = 150, C = 200;
  // you sit at the bottom; the others around the table
  const pos = new Map(seats.map((id, i) => { const a = Math.PI / 2 + (2 * Math.PI * i) / seats.length; return [id, { x: C + R * Math.cos(a), y: C + R * Math.sin(a) }]; }));
  const left = (until: number) => until - v.turn;
  // Diplomacy, Wax seals: every realm a seal, a peace a ribbon with a small seal of its turns, a war a broken seal
  const waxed = lookOn('diploSeals', v);
  let svg = `<svg class="council${waxed ? ' waxed' : ''}" viewBox="-30 -20 460 450" role="img" aria-label="Realms and the peaces between them"><circle cx="${C}" cy="${C}" r="${R - 62}" class="table" />`;
  if (waxed) {
    const peace = (x: number, y: number) => d.relations.some(r => (r.a === x && r.b === y) || (r.a === y && r.b === x));
    for (let i = 0; i < seats.length; i++) for (let j = i + 1; j < seats.length; j++) {
      const x = seats[i], y = seats[j];
      const a = pos.get(x)!, b = pos.get(y)!, lit = ui.diploFocus === null || x === ui.diploFocus || y === ui.diploFocus;
      if (!v.players[x] || !v.players[y]) continue;
      if (peace(x, y)) {
        const rel = d.relations.find(r => (r.a === x && r.b === y) || (r.a === y && r.b === x))!;
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, nx = -(b.y - a.y) * 0.06, ny = (b.x - a.x) * 0.06;
        svg += `<g class="treaty ${lit ? '' : 'dim'}"><path d="M${a.x},${a.y} Q${mx + nx},${my + ny} ${b.x},${b.y}" class="ribbon"/><path d="M${a.x},${a.y} Q${mx + nx},${my + ny} ${b.x},${b.y}" class="ribbon-edge"/>
          ${sealShape(mx + nx / 2, my + ny / 2, 15, '#9a6b14', '')}<text x="${mx + nx / 2}" y="${my + ny / 2 + 4}" class="treaty-turns">${left(rel.until)}</text><text x="${mx + nx / 2}" y="${my + ny / 2 + 27}" class="treaty-word">${left(rel.until) === 1 ? 'turn' : 'turns'}</text></g>`;
      } else {
        // two wars across the middle of the table would meet in its centre: those seals sit off the centre
        const mid = Math.hypot((a.x + b.x) / 2 - C, (a.y + b.y) / 2 - C) < 24, t = mid ? ((i + j) % 2 ? 0.36 : 0.64) : 0.5;
        const mx = a.x + (b.x - a.x) * t, my = a.y + (b.y - a.y) * t;
        svg += `<g class="war ${lit ? '' : 'dim'}"><line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="war-line"/>${brokenSealShape(mx, my, 12, '#6a1e14', i + j)}</g>`;
      }
    }
  }
  if (!waxed) for (const rel of d.relations) {
    const a = pos.get(rel.a), b = pos.get(rel.b);
    if (!a || !b) continue; // only realms seated at the table get a line
    const lit = ui.diploFocus === null || rel.a === ui.diploFocus || rel.b === ui.diploFocus;
    svg += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="peace-line ${lit ? '' : 'dim'}" />`;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    svg += `<g class="peace-tag ${lit ? '' : 'dim'}"><rect x="${mx - 30}" y="${my - 11}" width="60" height="22" rx="11" /><text x="${mx}" y="${my + 4}">${left(rel.until)} ${left(rel.until) === 1 ? 'turn' : 'turns'}</text></g>`;
  }
  // Realm inks and banners: each realm's banner flies beside its seat
  const banners = mapLookOn('realmInks', v.seed);
  const flag = (id: number, x: number, y: number) => (banners ? `<g transform="translate(${x} ${y})" pointer-events="none">${bannerSvg(armsOf(v.seed, id, v.players[id].color), 44)}</g>` : '');
  for (const id of seats) {
    const p = pos.get(id)!, pl = v.players[id];
    if (!pl) continue;
    svg += flag(id, p.x + (waxed ? 34 : 27), p.y - (waxed ? 52 : 46));
    if (waxed) {
      svg += `<g class="wseat ${id === v.me ? 'me' : 'click'} ${ui.diploFocus === id ? 'on' : ''}" ${id === v.me ? '' : `data-realm="${id}" tabindex="0" role="button" aria-label="${esc(pl.name)}"`}>
        <circle cx="${p.x}" cy="${p.y}" r="38" class="wseat-ring"/>${sealShape(p.x, p.y, 31, pl.color, pl.name.slice(0, 1).toUpperCase(), id)}
        <path d="M${p.x - 46},${p.y + 40} h92 l-6 8 l6 8 h-92 l6 -8 Z" class="name-ribbon"/><text x="${p.x}" y="${p.y + 52}" class="seal-name">${esc(pl.name)}${id === v.me ? ' (you)' : ''}</text></g>`;
      continue;
    }
    svg += `<g class="seal ${id === v.me ? 'me' : 'click'} ${ui.diploFocus === id ? 'on' : ''}" ${id === v.me ? '' : `data-realm="${id}" tabindex="0" role="button"`}>
      <circle cx="${p.x}" cy="${p.y}" r="30" style="fill:${pl.color}" /><text x="${p.x}" y="${p.y + 6}" class="initial">${esc(pl.name.slice(0, 1))}</text>
      <text x="${p.x}" y="${p.y + 48}" class="seal-name">${esc(pl.name)}${id === v.me ? ' (you)' : ''}</text></g>`;
  }
  svg += `</svg>`;
  const name = (id: number) => `<b style="color:${v.players[id].color}">${esc(v.players[id].name)}</b>`;
  const peaceWith = (id: number) => d.relations.filter(r => r.a === id || r.b === id).map(r => ({ other: r.a === id ? r.b : r.a, until: r.until }));
  let side = '';
  if (ui.diploFocus !== null) {
    const ps = peaceWith(ui.diploFocus), mine = ps.find(x => x.other === v.me), others = ps.filter(x => x.other !== v.me);
    const pf = v.players[ui.diploFocus];
    side += `<div class="realm-card"><h2>${waxed ? sealIcon(pf.color, pf.name.slice(0, 1).toUpperCase(), false, 30) : ''}${banners ? bannerSvg(armsOf(v.seed, ui.diploFocus, pf.color), 30) : ''}${name(ui.diploFocus)}</h2>
      <p>${mine ? `At peace with you until turn ${mine.until} (${left(mine.until)} turns left).` : 'At war with you.'}</p>
      <p>${others.length ? `Also at peace with ${others.map(x => `${name(x.other)} (until turn ${x.until})`).join(', ')}.` : 'At peace with no other realm you know.'}</p>
      <div class="chips tight"><button class="ink-btn small primary" id="ds-offer" data-to="${ui.diploFocus}">Make an offer…</button><button class="ink-btn small" id="ds-all">Show all deals</button></div></div>`;
  } else side += `<p class="muted">Pick a realm on the table to see only your deals with it.</p>`;
  const deals = d.history.filter(x => x.outcome === 'accepted' && (ui.diploFocus === null || x.from === ui.diploFocus || x.to === ui.diploFocus));
  side += `<h3>Your deals${ui.diploFocus !== null ? ` with ${name(ui.diploFocus)}` : ''}</h3>`;
  side += deals.length ? `<ul class="deal-log">${deals.map(x => `<li>${waxed ? '<span class="deal-seal" aria-hidden="true"></span>' : ''}<span class="when">T${x.closed}</span> ${x.from === v.me ? `You → ${name(x.to)}` : `${name(x.from)} → you`}: ${esc(x.text)}</li>`).join('')}</ul>` : `<p class="muted">No deals agreed yet.</p>`;
  const waiting = d.incoming.filter(x => !diploAnswers.has(x.id)).length;
  screen.innerHTML = `<div class="screen-head"><h1>Diplomacy</h1><span class="muted">${met.length ? `${met.length} ${met.length === 1 ? 'realm' : 'realms'} met` : 'You have met no one yet'}${unmet ? `, ${unmet} not yet met` : ''}. ${waxed ? 'A ribbon is a peace, with a seal of the turns it has left; a broken seal is a war.' : 'A line is a peace, with the turns it has left; no line means war.'}</span>
    <button class="ink-btn small ${waiting ? 'must-ponder' : ''}" id="ds-offers">Offers${waiting ? ` (${waiting})` : ''}</button><button class="ink-btn small" id="s-close">Close</button></div>
    <div class="screen-body diplo-screen"><div class="screen-main council-box">${svg}</div><aside class="diplo-side">${side}</aside></div>`;
  $('s-close').onclick = closeScreen;
  $('ds-offers').onclick = () => { closeScreen(); ui.selection = { kind: 'diplo' }; renderPanel(); };
  screen.querySelectorAll<SVGGElement>('[data-realm]').forEach(g => {
    const pick = () => { const id = Number(g.dataset.realm); ui.diploFocus = ui.diploFocus === id ? null : id; renderDiploScreen(); };
    g.addEventListener('click', pick);
    g.addEventListener('keydown', e => { if ((e as KeyboardEvent).key === 'Enter') pick(); });
  });
  const all = document.getElementById('ds-all');
  if (all) all.onclick = () => { ui.diploFocus = null; renderDiploScreen(); };
  const off = document.getElementById('ds-offer');
  if (off) off.onclick = () => { ui.offerTo = Number(off.dataset.to); closeScreen(); ui.selection = { kind: 'diplo' }; renderPanel(); };
}
/** Knowledge and school trees, Inked: what was learned last turn grows into place, once per turn and tree (and only with Animations on). */
const grown = new Set<string>();
function treeInk(history: boolean): TreeInk {
  const v = ui.view!;
  // Knowledge vignettes: the tree's tooltips carry each discovery's picture, in this tree's style
  const vig = lookOn('vignettes', v) ? { lane: ui.uiLane, tint: v.lanes.find(l => l.id === ui.uiLane)?.color } : undefined;
  return { ...treeInkOnly(history), ...(vig ? { vig } : {}) };
}
function treeInkOnly(history: boolean): TreeInk {
  const v = ui.view!;
  if (!lookOn('treeInk', v)) return { inked: false };
  const key = `${v.seed}:${v.me}:${v.turn}:${ui.uiLane}:${history ? 'h' : 'a'}`;
  if (!renderer.lively(v) || grown.has(key)) return { inked: true };
  grown.add(key);
  const fresh = v.knowledge.filter(k => (k.lane ?? 'knowledge') === ui.uiLane && k.turn >= v.turn - 1);
  return { inked: true, grow: new Set(fresh.map(k => history ? `k:${k.id}` : k.id)) };
}
/** Science: the steps to a goal, in order: the server's plan for the goal in play, the atlas's plan for a new one. */
export function goalPath(goal: string): string[] {
  if (!ui.view || !goal) return [];
  const v = laneV();
  if (!v.research) return [];
  if (goal === v.research.target && ui.researchChoice === null) return v.research.path;
  return v.atlas?.find(n => n.id === goal)?.path ?? (goal === v.research.target ? v.research.path : [goal]);
}
/** Science: make this the research goal, redraw the tree with its path, and show its card. */
export function setGoal(id: string) {
  ui.researchChoice = id;
  drawTop();
  if (ui.selection?.kind === 'ponder') renderPanel();
  if (ui.openScreen === 'tree') { renderScreen(); if (laneV().atlas?.some(n => n.id === id)) showAtlasCard(id); }
}
export const treeTabs = () => `<div class="chips tight tree-tabs"><button class="chip-opt ${ui.treeTab === 'atlas' ? 'on' : ''}" data-tree-tab="atlas">The whole tree</button><button class="chip-opt ${ui.treeTab === 'history' ? 'on' : ''}" data-tree-tab="history">What you found</button></div>`;
export function wireTreeTabs() { screen.querySelectorAll<HTMLButtonElement>('[data-tree-tab]').forEach(b => { b.onclick = () => { ui.treeTab = b.dataset.treeTab as 'atlas' | 'history'; renderScreen(); }; }); wireLaneTabs(screen); }
/** Three trees: tabs to switch between the Knowledge, Culture and Magic trees (none when there is only one). */
export function laneTabs(): string {
  if (!ui.view?.lanes.length) return '';
  return `<div class="chips tight lane-tabs">${lanesHere().map(l => { const lv = laneV(l); return `<button class="chip-opt ${l === ui.uiLane ? 'on' : ''} ${topicOf(l) ? '' : 'unset'}" data-lane-tab="${l}">${l === 'knowledge' ? '∴' : lv.mark} ${lv.name}</button>`; }).join('')}</div>`;
}
export function wireLaneTabs(root: HTMLElement) {
  root.querySelectorAll<HTMLButtonElement>('[data-lane-tab]').forEach(b => { b.onclick = () => { setLane(b.dataset.laneTab as UILane); drawTop(); if (ui.openScreen) renderScreen(); if (ui.selection?.kind === 'ponder') renderPanel(); }; });
}
export function setAtlasFocus(id: string | null) {
  const svg = document.querySelector<SVGSVGElement>('#tree-box svg.atlas');
  if (svg) focusAtlas(svg, id);
}
export function showAtlasCard(id: string) {
  const v = { ...ui.view!, ...laneV() }, n = v.atlas!.find(x => x.id === id)!;
  const c = $('s-card');
  c.hidden = false;
  const kindWord: Record<string, string> = { resource: 'A resource', unit: 'A unit', building: 'A building', bonus: 'An insight', work: 'A work (a building outside the city)', spell: 'A spell' };
  const from = n.sources.map(s => s.via ? `<a href="#" data-atlas-go="${esc(s.via)}">${esc(s.label)}</a>` : esc(s.label)).join(', ');
  let h = `<button class="close" id="sc-close" aria-label="Close">×</button><h2>${esc(n.name)}</h2><div class="meta">${kindWord[n.kind] ?? 'A discovery'} · tier ${n.tier}${n.known ? ' · known' : n.open ? ' · open now' : ''}</div>`;
  // Knowledge vignettes: the discovery's picture, in its tree's style
  if (lookOn('vignettes', v)) h += `<div class="kv-card">${knowledgeVignette(n.name, n.kind, ui.uiLane, v.lanes.find(l => l.id === ui.uiLane)?.color)}</div>`;
  if (n.rewardUnitName) h += `<p><b>Repeatable reward:</b> ${esc(rewardOutcome(n.rewardUnitName))}</p>`;
  for (const item of n.productionCosts ?? []) h += `<p><b>${item.kind === 'unit' ? 'Unlocks training' : 'Unlocks construction'}:</b> ${esc(item.name)} (${item.cost} base production).</p>`;
  const leadText = !n.rewardUnitName && (!n.productionCosts?.length || n.kind === 'unit') && n.text;
  if (leadText) h += `<p>${esc(leadText)}</p>`;
  if (!v.research) h += ponderButton(`atlas:${id}`);
  if (n.detail) h += `<p>${esc(n.detail)}</p>`;
  // Several unlocks a discovery: everything that comes with it
  if (n.bundle?.length) h += `<h3>Comes with</h3><ul class="abilities">${n.bundle.map(m => `<li><b>${esc(m.name)}</b>${m.detail ? ` ${esc(m.detail)}` : m.text ? ` ${esc(m.text)}` : ''}</li>`).join('')}</ul>`;
  // a unit's dice, drawn as dice (hover or tap a face with an ability to read it)
  if (n.dice) { const dv = { ...ui.view!, effects: { ...n.dice.faceEffects, ...ui.view!.effects } }; h += ui.view!.mechanics.onePower ? `<h3>Power die <span class="dsz">${n.dice.attack.length} faces</span></h3>${diceRow(dv, n.dice.attack)}` : `<h3>Attack die <span class="dsz">${n.dice.attack.length} faces</span></h3>${diceRow(dv, n.dice.attack)}<h3>Defense die <span class="dsz">${n.dice.defense.length} faces</span></h3>${diceRow(dv, n.dice.defense)}`; }
  if (!leadText && n.text && n.text !== n.detail) h += `<p>${esc(n.text)}</p>`;
  const abilities = n.does?.filter(line => !leadText || !leadText.includes(line.replace(/^[^:]+: /, '')));
  if (abilities?.length) h += `<h3>What it does</h3><ul class="abilities">${abilities.map(d => `<li>${esc(d)}</li>`).join('')}</ul>`;
  h += `<p class="muted">Comes from: ${from || 'anywhere'}.</p>`;
  const leads = v.atlas!.filter(x => x.id !== n.id && x.sources.some(s => s.via === n.id));
  if (leads.length) h += `<p class="muted">Leads to: ${leads.map(x => `<a href="#" data-atlas-go="${esc(x.id)}">${esc(x.name)}</a>${x.known ? ' ✓' : ''}`).join(', ')}.</p>`;
  h += `<p class="muted small"><span class="lk in">━</span> lines lead here, <span class="lk out">━</span> lines lead on.</p>`;
  if (n.boost) h += `<p class="muted">${n.boost.name}: ${esc(n.boost.text)} (${n.boost.done ? 'done: 40% cheaper' : `${n.boost.have}/${n.boost.need}; makes it 40% cheaper`}).</p>`;
  if (n.needs?.length) h += `<p class="muted">Learned only after: ${n.needs.map(x => `<a href="#" data-atlas-go="${esc(x.id)}">${esc(x.name)}</a>${x.known ? ' ✓' : ''}`).join(', ')}.</p>`;
  if (v.research && (!n.known || n.rewardUnitName)) {
    const isGoal = currentTopic() === n.id;
    if (n.path) {
      const steps = n.path, total = steps.reduce((s, id) => s + (v.atlas!.find(x => x.id === id)?.cost ?? 0), 0);
      const pace = v.research.power > 0 ? ` · about ${Math.max(1, Math.ceil(total / v.research.power))} turns at ${v.research.power} a turn` : '';
      h += `<h3>The way there</h3><ol class="small path-steps">${steps.map(id => { const s = v.atlas!.find(x => x.id === id); return `<li><a href="#" data-atlas-go="${esc(id)}">${esc(s?.name ?? id)}</a> <span class="muted">${s?.cost ?? ''} research</span></li>`; }).join('')}</ol>`;
      h += `<p class="muted small">${steps.length} ${steps.length === 1 ? 'step' : 'steps'}, ${total} research${pace}. They are learned one after the other.</p>`;
      const top = Math.max(...steps.map(id => v.atlas!.find(x => x.id === id)?.tier ?? 1));
      const need = (top - 1) * 3, have = ui.view!.knowledge.length;
      if (n.col === undefined && need > have + steps.length - 1) h += `<p class="muted small">Tier ${top} opens once you know ${need} discoveries (you know ${have}): until then research also takes the cheapest open discoveries, and the full route shows in the research panel from next turn.</p>`;
      h += isGoal ? `<p><b>★ This is your goal.</b> <button class="ink-btn small" id="ac-clear" ${ui.submitted ? 'disabled' : ''}>Clear the goal</button></p>` : `<button class="ink-btn small primary" id="ac-goal" ${ui.submitted ? 'disabled' : ''}>Make this my goal</button>`;
    } else h += `<p class="muted">${n.cost} research. Out of reach for now: the way to it is shut (a resource or discovery it needs can't be researched yet).</p>`;
  } else if ((!n.known || n.rewardUnitName) && !v.research) {
    h += `<p class="muted">${n.open ? 'You could find it now by pondering one of the things it comes from.' : 'Not within reach yet: it needs more of what you know first.'}</p>`;
    // the things it comes from that you can ponder now: pick one here
    // with the chance each one gives of finding it on the next pondering, best first
    const pct = (x: number) => x >= 0.995 ? '100%' : x < 0.01 ? '<1%' : `${Math.round(x * 100)}%`;
    const from = n.odds?.length ? n.odds.map(o => ({ t: o.topic, label: o.label, ch: o.chance as number | undefined }))
      : (n.open ? [...new Set(n.sources.map(s => s.topic))].filter(t => v.ponder.topics.some(x => x.topic === t)).map(t => ({ t, label: v.ponder.topics.find(x => x.topic === t)!.label, ch: undefined as number | undefined })) : []);
    if (n.odds?.length) h += `<h3>Chance when pondering</h3>`;
    if (from.length) h += `<p class="ponder-here">${from.map(({ t, label, ch }) => { const odd = ch !== undefined ? ` <b class="odds">${pct(ch)}</b>` : ''; return currentTopic() === t ? `<span class="chip-opt on">∴ ${esc(label)}${odd} (pondering)</span>` : `<button class="ink-btn small" data-ponder-topic="${esc(t)}" ${ui.submitted ? 'disabled' : ''}>∴ Ponder ${esc(label)}${odd}</button>`; }).join(' ')}</p>`;
    if (n.odds?.length) h += `<p class="muted small">The chance this is what a pondering of that topic turns up next.</p>`;
  }
  c.innerHTML = h;
  ui.atlasFocus = id; setAtlasFocus(id);
  $('sc-close').onclick = () => { c.hidden = true; ui.atlasFocus = null; setAtlasFocus(null); };
  c.querySelectorAll<HTMLAnchorElement>('[data-atlas-go]').forEach(a => { a.onclick = e => { e.preventDefault(); showAtlasCard(a.dataset.atlasGo!); }; });
  const g = document.getElementById('ac-goal');
  if (g) g.onclick = () => setGoal(n.id);
  const cl = document.getElementById('ac-clear');
  if (cl) cl.onclick = () => { setGoal(''); };
  wirePonderButton(c, () => showAtlasCard(id));
}
/** Pondering from the tree: the topic a tree node stands for (a discovery, the unit or building it brings, a kind of land), if it can be pondered now. */
export function ponderTopicOf(key: string): Topic | null {
  const L = laneV();
  if (L.research) return null;
  const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  const cands: string[] = [];
  if (kind === 'know' || kind === 'atlas') {
    cands.push(`knowledge:${id}`);
    const k = ui.view!.knowledge.find(x => x.id === id);
    if (k?.unlocks.unit) cands.push(`unit:${k.unlocks.unit}`);
    if (k?.unlocks.building) cands.push(`building:${k.unlocks.building}`);
  } else if (kind === 'topic') cands.push(id);
  else if (kind === 'unit' || kind === 'building') cands.push(key);
  return cands.find(t => L.ponder.topics.some(x => x.topic === t)) ?? null;
}
/** The "Ponder this" line on a tree card: pick it as the realm's topic, or say that it is the topic already. */
export function ponderButton(key: string): string {
  const t = ponderTopicOf(key);
  if (!t) return '';
  if (currentTopic() === t) return `<p class="ponder-here"><b>∴ Your realm ponders this.</b></p>`;
  const stored = laneV().ponder.topics.find(x => x.topic === t)?.progress ?? 0;
  return `<p class="ponder-here"><button class="ink-btn small primary" data-ponder-topic="${esc(t)}" ${ui.submitted ? 'disabled' : ''}>∴ Ponder this</button>${stored ? ` <span class="muted small">${stored} thought stored</span>` : ''}</p>`;
}
export function wirePonderButton(root: HTMLElement, again: () => void) {
  root.querySelectorAll<HTMLButtonElement>('[data-ponder-topic]').forEach(b => { b.onclick = () => {
    ui.ponderChoice = b.dataset.ponderTopic!;
    drawTop();
    if (ui.selection?.kind === 'ponder') renderPanel();
    markPondered();
    again();
  }; });
}
/** The tree node(s) for the topic being pondered get a mark. */
export function markPondered() {
  const box = document.getElementById('tree-box');
  if (!box) return;
  const t = currentTopic();
  box.querySelectorAll('.tnode.pondered').forEach(n => n.classList.remove('pondered'));
  if (!t) return;
  box.querySelectorAll<SVGGElement>('[data-atlas]').forEach(n => { if (ponderTopicOf(`atlas:${n.dataset.atlas}`) === t) n.classList.add('pondered'); });
  box.querySelectorAll<SVGGElement>('.tnode[data-card]').forEach(n => { const k = n.dataset.card ?? ''; if (k && ponderTopicOf(k) === t) n.classList.add('pondered'); });
}
export function showScreenCard(key: string) {
  const c = $('s-card');
  c.hidden = false;
  c.innerHTML = `<button class="close" id="sc-close" aria-label="Close">×</button>` + cardHTML(key) + (ui.openScreen === 'tree' ? ponderButton(key) : '');
  $('sc-close').onclick = () => { c.hidden = true; };
  wireCards(c);
  wirePonderButton(c, () => showScreenCard(key));
}
export function techHTML(): string {
  const v = ui.view!;
  const mine = Object.values(v.unitTypes).filter(t => t.known).sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name));
  const groups: [string, typeof mine][] = [['Land', mine.filter(t => t.domain === 'land')], ['Flying', mine.filter(t => t.flying)], ['Amphibious', mine.filter(t => t.domain === 'amphibious' && !t.flying)], ['Ships', mine.filter(t => t.domain === 'water')]];
  let h = '';
  for (const [label, list] of groups) {
    if (!list.length) continue;
    h += `<h3>${label}</h3><div class="tech-grid">`;
    for (const t of list) {
      const ups = t.upgrades ?? [];
      h += `<div class="tech-row ${ups.length ? 'has-up' : ''}"><div class="tr-head"><a href="#" data-card="unit:${esc(t.id)}"><b>${esc(t.name)}</b></a> <span class="muted">tier ${t.tier} · ${t.alive ?? 0} alive</span>${ups.length ? ` <span class="badge">${ups.length} upgrade${ups.length > 1 ? 's' : ''}</span>` : ''}</div>`;
      if (t.base) {
        const changed = ups.length > 0;
        // drawn as dice; faces an upgrade changed are ringed (hover or tap one to see what it was)
        const why = ups.at(-1)?.name;
        h += `<div class="tech-dice">${v.mechanics.onePower ? `<span class="td-l">Power</span>${diceRow(v, t.attack, changed ? t.base.attack : undefined, why)}` : `<span class="td-l">Attack</span>${diceRow(v, t.attack, changed ? t.base.attack : undefined, why)}<span class="td-l">Defense</span>${diceRow(v, t.defense, changed ? t.base.defense : undefined, why)}`}<span class="td-l">Move</span><span class="td-m">${t.movement}${changed && t.movement !== t.base.movement ? ` <span class="muted small">(was ${t.base.movement})</span>` : ''}</span></div>`;
      }
      if (ups.length) h += `<ol class="ups">${ups.map(u => `<li><b>${esc(u.name)}</b> <span class="muted">turn ${u.turn}</span>: ${esc(u.changes.join('; '))}</li>`).join('')}</ol>`;
      else h += `<p class="muted small">No upgrades yet. Ponder this unit (or its lore) to refine it.</p>`;
      h += `</div>`;
    }
    h += `</div>`;
  }
  const other = v.upgrades.map((u, i) => ({ u, i })).filter(x => !x.u.subject.unit);
  if (other.length) {
    h += `<h3>Buildings and resources</h3><ol class="ups">${other.map(({ u, i }) => `<li><a href="#" data-card="tech:${i}"><b>${esc(u.name)}</b></a> <span class="muted">turn ${u.turn}</span>: ${esc(u.changes.join('; '))}</li>`).join('')}</ol>`;
  }
  return h || '<p class="muted pad">You can only train settlers so far.</p>';
}
