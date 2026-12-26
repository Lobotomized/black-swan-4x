// The version editor: make a version of the game by copying a mode, then change its units, buildings, knowledge trees,
// spells and maps on one screen each. Every change is saved as it is made and can be undone. Versions are kept with the
// custom sets of the Content editor (editor.ts), so either can open what the other made.
import { checkCustomSet, parseCustomSet, type CustomSet } from '../../gen/custom';
import { makeTrial, type TrialOf } from '../../gen/trial';
import { copyMode, emptyVersion, hints, treesOf } from '../../gen/version';
import { esc } from '../cards';
import { loadSets, storeSets, uniqueName } from '../editor';
import { startSession } from '../game';
import { showOverlay } from '../overlays';
import { LocalSession } from '../session';
import { $, overlay, panel, renderer, topbar, ui } from '../state';
import { clearPages } from '../eventPages';
import { applyLooks } from '../looks';
import { closeScreen } from '../screens';
import { renderPanel } from '../sidepanel';
import { hideToast, toast } from '../toast';
import { openTree } from '../topbar';
import { clearPlates } from '../wonderArt';
import { ask, btn, closeDialog, dialogOpen, fieldOptions, pick, type Page, type Studio, type Tab } from './shared';
import { buildingsPage } from './buildings';
import { mapsPage } from './maps';
import { rulesPage } from './rules';
import { spellsPage } from './spells';
import { treesPage } from './trees';
import { unitsPage } from './units';

export interface StudioDeps {
  /** back to the start menu */
  back: () => void;
  /** choose this version on the start menu */
  choose: (name: string) => void;
  /** open it in the full Content editor */
  full: (name: string) => void;
}
const PAGES: Record<Tab, Page> = { units: unitsPage, buildings: buildingsPage, trees: treesPage, spells: spellsPage, maps: mapsPage, rules: rulesPage };
const TABS: [Tab, string][] = [['units', 'Units'], ['buildings', 'Buildings'], ['trees', 'Trees'], ['spells', 'Spells'], ['maps', 'Maps'], ['rules', 'Rules']];
const START: [string, string, string][] = [
  ['schools', 'Holy, Death and Nature', 'The three school trees with their units and buildings.'],
  ['schoolspells', 'Holy, Death and Nature: Spellbook', 'The same, with their spells and shrines.'],
  ['starter', 'Starter', 'One small Knowledge tree with a few classic units.'],
  ['empty', 'Nothing', 'Only the Settler and one empty tree. You make the rest.'],
];

let deps: StudioDeps;
let sets: CustomSet[] = [];
let at = -1;
let undo: { json: string; run: string }[] = [];
let hintsOpen = false;
let saveError = '';
/** what is on screen now, so that a new page opens at its top and the same page stays where it was */
let place = '';

const st: Studio = {
  get set() { return sets[at]; }, set set(s) { sets[at] = s; },
  open: {}, tab: 'units', tree: '', root: null as unknown as HTMLElement,
  change(fn, run = '') {
    const json = JSON.stringify(sets[at]);
    fn();
    if (JSON.stringify(sets[at]) !== json) {
      // steps of the same number in a row are one change to undo
      if (!run || undo.at(-1)?.run !== run) undo.push({ json, run });
      if (undo.length > 60) undo.shift();
      save();
    }
    st.render();
  },
  render,
  go(tab, id) { st.tab = tab; if (id !== undefined) st.open[tab] = id; if (tab === 'trees' && id) st.tree = sets[at].content.knowledge[id]?.tree ?? ''; undoRunEnds(); render(); },
  say: msg => toast(msg, 4500),
  tryIt,
};
const undoRunEnds = () => { const u = undo.at(-1); if (u) u.run = ''; };
function save() { saveError = storeSets(sets) ?? ''; }
function stepBack() {
  const u = undo.pop(); if (!u) return;
  const back = parseCustomSet(JSON.parse(u.json));
  if (typeof back === 'object') sets[at] = back;
  save(); render();
}

export function openStudio(d: StudioDeps, name?: string) {
  deps = d; sets = loadSets(); saveError = '';
  at = name ? sets.findIndex(s => s.name === name) : -1;
  if (at < 0) { undo = []; st.open = {}; }
  show();
}
function show() {
  endTrial();
  applyLooks(null);
  topbar.hidden = true; panel.hidden = true; $('rules').hidden = true; ui.rulesKey = '';
  showOverlay('', 'studio');
  st.root = overlay.querySelector<HTMLElement>('.sheet')!;
  st.root.addEventListener('click', onClick);
  st.root.addEventListener('change', onChange);
  // what is typed here never reaches the match's own keys
  st.root.addEventListener('keydown', e => e.stopPropagation());
  st.root.addEventListener('st-full', () => { closeKeys(); deps.full(sets[at].name); });
  window.addEventListener('keydown', onKey, true);
  place = '';
  render();
}
const closeKeys = () => { closeDialog(); window.removeEventListener('keydown', onKey, true); };
function leave() { closeKeys(); deps.back(); }

// ---------------------------------------------------------------- the screen
const counts = (s: CustomSet) => { const c = s.content, n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`; return [n(Object.values(c.units).filter(u => !u.monster).length, 'unit'), n(treesOf(s).length, 'tree'), n(Object.keys(c.spells ?? {}).length, 'spell'), n(s.maps?.length ?? 0, 'map')].join(' · '); };
function home(): string {
  // sets of the Content editor whose trees are not laid out by hand can only be edited there
  const mine = (s: CustomSet) => !!s.base;
  return `<header class="st-head"><h1>Versions of the game</h1>${btn('leave', 'Back to the menu')}</header>
    ${sets.length ? `<h3>Your versions</h3><div class="st-versions">${sets.map((s, i) => `<article class="st-version"><b>${esc(s.name)}</b><small>${mine(s) ? counts(s) : 'Made in the Content editor'}</small>${s.notes ? `<p>${esc(s.notes)}</p>` : ''}<div class="row">${mine(s) ? btn(`edit:${i}`, 'Edit', 'primary') : btn(`full:${i}`, 'Open in the Content editor')}${btn(`play:${i}`, 'Play')}${btn(`more:${i}`, 'More…')}</div></article>`).join('')}</div>` : ''}
    <h3>Make a new version</h3><p class="st-note">Start from a game that works and change what you like. The game you start from stays as it is.</p>
    <div class="st-cards wide">${START.map(([id, l, h]) => `<button type="button" class="st-card" data-a="start:${id}"><span class="st-card-words"><b>${esc(l)}</b><small>${esc(h)}</small></span></button>`).join('')}</div>
    <div class="row">${btn('import', 'Open a version from a file')}<input type="file" accept=".json,application/json" hidden></div>`;
}
function editor(): string {
  const s = st.set, broken = checkCustomSet(s).broken, todo = hints(s), n = todo.length + broken.length;
  const count: Partial<Record<Tab, number>> = { units: Object.values(s.content.units).filter(u => !u.monster).length, buildings: Object.values(s.content.buildings).filter(b => !b.natural).length, trees: treesOf(s).length, spells: Object.keys(s.content.spells ?? {}).length, maps: s.maps?.length ?? 0 };
  return `<header class="st-head">${btn('home', '← Versions')}<input class="ink st-title" data-version value="${esc(s.name)}" maxlength="40" aria-label="Name of this version"><span class="st-saved ${saveError ? 'bad' : ''}">${esc(saveError || 'Saved')}</span><span class="st-grow"></span>${btn('undo', '↶ Undo', '', `title="Undo (Ctrl+Z)" ${undo.length ? '' : 'disabled'}`)}${btn('playNow', '▶ Play this version', 'primary')}</header>
    <nav class="st-tabs" aria-label="Pages">${TABS.map(([id, l]) => `<button type="button" class="${st.tab === id ? 'on' : ''}" aria-current="${st.tab === id ? 'page' : 'false'}" data-a="tab:${id}">${l}${count[id] !== undefined ? ` <small>${count[id]}</small>` : ''}</button>`).join('')}</nav>
    ${n ? `<details class="st-hints" ${hintsOpen ? 'open' : ''}><summary>${n === 1 ? 'One thing is' : `${n} things are`} not finished</summary><ul>${broken.map(b => `<li class="st-bad">${esc(b[0].toUpperCase() + b.slice(1))}.</li>`).join('')}${todo.slice(0, 12).map((h, i) => `<li>${esc(h.text)} <button type="button" class="st-link" data-a="hint:${i}">Show me</button></li>`).join('')}</ul></details>` : ''}
    <div class="st-body">${PAGES[st.tab].html(st)}</div>`;
}
function render() {
  const root = st.root, here = `${at}:${st.tab}:${st.tab === 'trees' ? st.tree : st.open[st.tab] ?? ''}`, same = here === place;
  place = here;
  // the same page keeps its scroll, and the control in hand
  const keep = same ? [root.scrollTop, ...['.st-sheet', '.st-panel'].flatMap(q => { const x = root.querySelector<HTMLElement>(q); return [x?.scrollLeft ?? 0, x?.scrollTop ?? 0]; })] : null;
  const f = document.activeElement as HTMLElement | null, focus = same && f && root.contains(f) ? focusKey(f) : null;
  root.innerHTML = at < 0 ? home() : editor();
  if (keep) { root.scrollTop = keep[0]; ['.st-sheet', '.st-panel'].forEach((q, i) => { const x = root.querySelector<HTMLElement>(q); if (x) { x.scrollLeft = keep[1 + i * 2]; x.scrollTop = keep[2 + i * 2]; } }); } else root.scrollTop = 0;
  if (at >= 0) PAGES[st.tab].shown?.(st);
  if (focus) root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  root.querySelector<HTMLDetailsElement>('.st-hints')?.addEventListener('toggle', e => { hintsOpen = (e.target as HTMLDetailsElement).open; });
  const file = root.querySelector<HTMLInputElement>('input[type=file]');
  if (file) file.onchange = () => void importFile(file.files?.[0]);
}
/** How to find the same control again after the page is drawn anew. */
function focusKey(f: HTMLElement): string | null {
  const q = (s: string) => CSS.escape(s), num = f.closest<HTMLElement>('.st-num');
  if (num) return `.st-num[data-h="${q(num.dataset.h!)}"][data-k="${q(num.dataset.k!)}"] ${f.dataset.step ? `[data-step="${f.dataset.step}"]` : 'input'}`;
  if (f.dataset.a) return `[data-a="${q(f.dataset.a)}"]`;
  if (f.dataset.slot) return `[data-slot][data-h="${q(f.dataset.h!)}"][data-k="${q(f.dataset.k!)}"]`;
  if (f.dataset.node) return `[data-node="${q(f.dataset.node)}"]`;
  return null;
}

// ---------------------------------------------------------------- what the buttons do
const shell: Record<string, (arg: string) => void> = {
  leave, home: () => { at = -1; undo = []; st.open = {}; render(); }, undo: stepBack,
  tab: t => st.go(t as Tab, ''),
  hint: i => { const h = hints(st.set)[Number(i)]; if (h) st.go(h.go.tab, h.go.id ?? ''); },
  edit: i => { at = Number(i); undo = []; st.open = {}; st.tab = 'units'; render(); },
  full: i => { closeKeys(); deps.full(sets[Number(i)].name); },
  start: id => {
    const name = uniqueName('My version', sets);
    sets.push(id === 'empty' ? emptyVersion(name) : copyMode(id, name));
    at = sets.length - 1; undo = []; st.open = {}; st.tab = 'units'; save(); render();
    const t = st.root.querySelector<HTMLInputElement>('.st-title'); t?.focus(); t?.select();
    st.say('Your version is ready. Give it a name, then change what you like. It saves by itself.');
  },
  play: i => play(Number(i)), playNow: () => play(at),
  more: i => {
    const n = Number(i), s = sets[n];
    pick(st, s.name, [{ id: 'copy', label: 'Make a copy' }, { id: 'file', label: 'Save to a file', sub: 'To keep it safe, or to send it to someone' }, { id: 'del', label: 'Delete' }], id => {
      if (id === 'copy') { sets.push({ ...structuredClone(s), name: uniqueName(`${s.name} copy`, sets) }); save(); render(); }
      else if (id === 'file') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(s)], { type: 'application/json' })); a.download = `${s.name.replace(/[^\w -]/g, '') || 'version'}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
      else ask(st, `Delete ${s.name}?`, 'This version and its maps are gone for good. Save it to a file first if you may want it back.', 'Delete', () => { sets.splice(n, 1); save(); render(); });
    });
  },
  import: () => st.root.querySelector<HTMLInputElement>('input[type=file]')?.click(),
};
/** To the start menu with this version chosen. */
function play(i: number) {
  const s = sets[i], broken = checkCustomSet(s).broken;
  if (broken.length) { st.say(`${s.name} can't be played yet: ${broken[0]}.`); return; }
  closeKeys(); deps.choose(s.name); deps.back();
}
async function importFile(f?: File) {
  if (!f) return;
  let got: CustomSet | string;
  try { got = parseCustomSet(JSON.parse(await f.text())); } catch { got = 'It is not a saved version.'; }
  if (typeof got === 'string') { st.say(`That file can't be opened. ${got}`); render(); return; }
  got.name = uniqueName(got.name, sets); sets.push(got); save(); render(); st.say(`${got.name} is added to your versions.`);
}
function onClick(e: Event) {
  const el = e.target as HTMLElement;
  const step = el.closest<HTMLElement>('[data-step]');
  if (step) { const b = step.closest<HTMLElement>('.st-num')!; setNumber(b, Number(b.querySelector('input')!.value) + Number(step.dataset.step)); return; }
  const slot = el.closest<HTMLElement>('[data-slot]');
  if (slot) { const { slot: kind, h, k } = slot.dataset; const now = fieldOptions(st, kind!); pick(st, 'Pick one', now, id => PAGES[st.tab].field?.(st, h!, k!, id), now.find(o => o.label === slot.textContent)?.id); return; }
  const b = el.closest<HTMLElement>('[data-a]');
  if (!b || (b as HTMLButtonElement).disabled) return;
  const i = b.dataset.a!.indexOf(':'), name = i < 0 ? b.dataset.a! : b.dataset.a!.slice(0, i), arg = i < 0 ? '' : b.dataset.a!.slice(i + 1);
  const act = at >= 0 ? PAGES[st.tab].acts[name] : undefined;
  if (act) { undoRunEnds(); act(st, arg, b); } else shell[name]?.(arg);
}
function setNumber(b: HTMLElement, n: number) {
  const min = Number(b.dataset.min), max = Number(b.dataset.max);
  PAGES[st.tab].field?.(st, b.dataset.h!, b.dataset.k!, Math.min(max, Math.max(min, Math.round(Number.isFinite(n) ? n : min))));
}
function onChange(e: Event) {
  const el = e.target as HTMLInputElement, num = el.closest<HTMLElement>('.st-num');
  if (num) { if (el.value.trim() === '' || !Number.isFinite(Number(el.value))) { render(); return; } setNumber(num, Number(el.value)); return; }
  if (el.dataset.version !== undefined) { const v = el.value.replace(/[<>&"'`]/g, '').trim(); st.change(() => { if (v) st.set.name = uniqueName(v, sets, st.set); }); return; }
  if (el.dataset.in) { const [name, arg = ''] = el.dataset.in.split(':'); PAGES[st.tab].inputs?.[name]?.(st, arg, el.value); }
}
/** Keys belong to the editor while it is open (the match behind it must not hear them). */
function onKey(e: KeyboardEvent) {
  if (overlay.hidden || !st.root.isConnected) { window.removeEventListener('keydown', onKey, true); return; }
  const typing = /^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement).tagName);
  if (e.key === 'Escape' && dialogOpen()) { e.stopPropagation(); closeDialog(); return; }
  if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !typing && at >= 0) { e.preventDefault(); e.stopPropagation(); stepBack(); return; }
  if (e.key === 'Enter' && typing && (e.target as HTMLElement).tagName === 'INPUT' && !dialogOpen()) (e.target as HTMLElement).blur();
  if (!st.root.contains(e.target as Node)) e.stopPropagation();
}

// ---------------------------------------------------------------- Try it
let banner: HTMLElement | null = null;
function tryIt(of?: TrialOf) {
  const s = st.set, broken = checkCustomSet(s).broken;
  if (broken.length) { st.say(`It can't be tried yet: ${broken[0]}.`); return; }
  const m = st.tab === 'maps' ? s.maps?.[Number(st.open.maps) - 1] : undefined;
  let state;
  try { state = makeTrial(structuredClone(s), Math.floor(Math.random() * 2 ** 31), of, m); } catch (err) { st.say(`It can't be tried: ${(err as Error).message}`); return; }
  closeKeys();
  // a try-out never touches the saved match
  startSession(new LocalSession({ resume: state, trial: true }));
  banner = document.createElement('div');
  banner.className = 'st-trial';
  banner.innerHTML = `<span>Trying <b>${esc(s.name)}</b><span></span></span><button type="button" class="ink-btn primary">← Back to the editor</button>`;
  banner.querySelector('button')!.onclick = show;
  document.body.append(banner);
  // the match shows itself first
  queueMicrotask(() => { const say = showTried(of); if (banner && say) banner.querySelector('span span')!.textContent = `. ${say}`; });
}
/** Open the try-out on the thing being tried, and say what to do with it. */
function showTried(of: TrialOf = {}): string {
  clearPages();
  const v = ui.view, c = st.set.content;
  if (!v) return '';
  const unit = v.units.find(u => u.mine), city = v.cities.find(x => x.mine);
  if (of.discovery) { openTree(laneOf(c.knowledge[of.discovery].tree)); return `${c.knowledge[of.discovery].name} is learned.`; }
  if (of.building && city) { ui.selection = { kind: 'city', id: city.id }; renderPanel(); renderer.centerOn(city.tile); return `Your city has the ${c.buildings[of.building].name}.`; }
  if (unit && of.spell) { ui.selection = { kind: 'spells' }; renderPanel(); document.querySelector<HTMLElement>(`#panel [data-chapter="${CSS.escape(c.spells![of.spell].tree ?? '')}"]`)?.click(); renderer.centerOn(unit.tile); return `You know ${c.spells![of.spell].name} and can pay for it. Cast it from the book.`; }
  if (unit && of.unit) { ui.selection = { kind: 'unit', id: unit.id }; renderPanel(); renderer.centerOn(unit.tile); return `Your ${c.units[of.unit].name} is chosen. Tap where it should go, or the foe to attack.`; }
  return '';
}
const laneOf = (tree?: string) => (tree || 'knowledge') as Parameters<typeof openTree>[0];
/** The try-out is over (back in the editor, or on to the start menu). */
export function endTrial() {
  if (!banner) return;
  banner.remove(); banner = null; clearPages(); clearPlates(); hideToast(); ui.aiming = null; ui.shooting = null; closeScreen(); $('map-legend').hidden = true;
  ui.session?.close?.(); ui.session = null; ui.view = null; renderer.view = null; ui.selection = null;
}
