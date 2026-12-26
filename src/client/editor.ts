// The content editor: make, edit, check, save and load custom content sets (knowledge tree, units and their dice,
// abilities, spells, buildings, techs, and the rules they are played with), then start a match with one from the menu.
// Sets live in this browser (localStorage) and travel as JSON files.
import type { Action, Condition, Content, Effect, KnowledgeDef, Mechanics, SpellDef, TechDef, UnitTypeDef, BuildingDef, Face } from '../core/types';
import { DEFAULT_MECHANICS, FX_KINDS, FX_MOTIONS, MECHANIC_IDS, SEASONS, TERRAINS, type FxRecipe } from '../core/types';
import { ACTION_TEMPLATES, CONDITION_TEMPLATES, TARGETS, TRIGGERS, checkCustomSet, effectText, freshId, newCustomSet, parseCustomSet, trialRun, type Check, type CustomSet } from '../gen/custom';
import { createGame, resolveSetup, type NewGameOptions } from '../gen/game';
import { validateEffect } from '../gen/effects';
import { MANA_SKILLS } from '../gen/mana';
import { formatProgression, parseProgression } from '../gen/levels';
import { decideOrders } from '../ai/ai';
import { esc } from './cards';
import { TREE_DEFS } from '../core/treeDefs';
import { UNIT_ICONS } from '../core/unitIcons';
import { SEPIA, sigilSpec, sigilSVG } from './ink';

const STORE = 'blackswan.custom.sets';

export function loadSets(): CustomSet[] {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) ?? '[]');
    return Array.isArray(raw) ? raw.map(parseCustomSet).filter((s): s is CustomSet => typeof s === 'object') : [];
  } catch { return []; }
}
export function storeSets(list: CustomSet[]): string | null {
  try { localStorage.setItem(STORE, JSON.stringify(list)); return null; } catch { return 'This browser\'s storage is full: export the set to a file, or delete a set you no longer need.'; }
}
export const uniqueName = (name: string, list: CustomSet[], self?: CustomSet) => {
  let n = name.trim() || 'Custom set', i = 2;
  const base = n;
  while (list.some(s => s !== self && s.name === n)) n = `${base} (${i++})`;
  return n;
};

type Tab = 'rules' | 'knowledge' | 'units' | 'effects' | 'spells' | 'buildings' | 'techs' | 'json';
const TABS: [Tab, string][] = [['rules', 'Set & rules'], ['knowledge', 'Discoveries'], ['units', 'Units'], ['effects', 'Abilities'], ['spells', 'Spells'], ['buildings', 'Buildings'], ['techs', 'Techs'], ['json', 'Raw JSON']];

export interface EditorDeps {
  root: HTMLElement;
  /** back to the start menu */
  back: () => void;
  /** mechanic names and help, as the menu shows them */
  labels: Record<keyof Mechanics, { title: string; help: string }>;
  /** the start menu's current choices (a new set can start from its rules) */
  menuChoices: () => Pick<NewGameOptions, 'tree' | 'mechanics'>;
  /** select the set on the start menu */
  choose: (name: string) => void;
}

let deps: EditorDeps;
let sets: CustomSet[] = [];
let cur = -1;
let tab: Tab = 'rules';
const sel: Partial<Record<Tab, string>> = {};
let filter = '';
let check: Check | null = null;
let trial: string | null = null;
let status = '';
let jsonSection = 'units';
let confirmKey = '';

const set = () => sets[cur] as CustomSet | undefined;
const C = () => set()!.content;

export function openEditor(d: EditorDeps, pick?: string) {
  deps = d;
  sets = loadSets();
  cur = pick ? sets.findIndex(s => s.name === pick) : -1;
  if (cur < 0) cur = sets.length ? 0 : -1;
  tab = 'rules'; trial = null; status = ''; confirmKey = '';
  recheck();
  render();
}

function recheck() { check = set() ? checkCustomSet(set()!) : null; }
function persist(msg = '') {
  const err = storeSets(sets);
  status = err ?? msg;
  recheck();
}

// ---------------------------------------------------------------- small form pieces
const P = (path: (string | number)[]) => esc(JSON.stringify(path));
function getAt(path: (string | number)[]): unknown { let o: unknown = C(); for (const k of path) o = (o as Record<string | number, unknown>)?.[k]; return o; }
function setAt(path: (string | number)[], v: unknown) {
  let o = C() as unknown as Record<string | number, unknown>;
  for (const k of path.slice(0, -1)) o = (o[k] ??= {}) as Record<string | number, unknown>;
  const last = path[path.length - 1];
  if (v === undefined) delete o[last]; else o[last] = v;
}
const field = (label: string, inner: string, wide = false) => `<label class="ed-field ${wide ? 'wide' : ''}"><span>${label}</span>${inner}</label>`;
const txt = (label: string, path: (string | number)[], wide = false) => field(label, `<input class="ink" data-path="${P(path)}" data-type="str" value="${esc(String(getAt(path) ?? ''))}" />`, wide);
const area = (label: string, path: (string | number)[]) => field(label, `<textarea class="ink" rows="3" data-path="${P(path)}" data-type="str">${esc(String(getAt(path) ?? ''))}</textarea>`, true);
const num = (label: string, path: (string | number)[], step = 1) => field(label, `<input class="ink" type="number" step="${step}" data-path="${P(path)}" data-type="num" value="${esc(String(getAt(path) ?? 0))}" />`);
/** A number that may be left empty (empty: the default applies). */
const optNum = (label: string, path: (string | number)[], placeholder: string) => field(label, `<input class="ink" type="number" step="1" min="0" data-path="${P(path)}" data-type="optnum" placeholder="${esc(placeholder)}" value="${esc(String(getAt(path) ?? ''))}" />`);
const chk = (label: string, path: (string | number)[]) => `<label class="ed-check"><input type="checkbox" data-path="${P(path)}" data-type="bool" ${getAt(path) ? 'checked' : ''} /> ${label}</label>`;
const opts = (list: (string | [string, string])[], now: unknown) => list.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(now ?? '') === v ? 'selected' : ''}>${esc(l)}</option>`; }).join('');
const pick = (label: string, path: (string | number)[], list: (string | [string, string])[], rerender = false, type = 'str') => field(label, `<select class="ink" data-path="${P(path)}" data-type="${type}" ${rerender ? 'data-rerender="1"' : ''}>${opts(list, getAt(path))}</select>`);

const nameOf = (kind: 'units' | 'buildings' | 'knowledge' | 'effects' | 'resources' | 'spells' | 'works', id: string) => (C()[kind] as Record<string, { name: string }> | undefined)?.[id]?.name ?? id;
const resList = (withFood = false): [string, string][] => [...(withFood ? [['food', 'Food'] as [string, string]] : []), ...Object.values(C().resources).map(r => [r.id, r.name] as [string, string])];
const listOf = <T extends { id: string; name: string; tier?: number }>(rec: Record<string, T> | undefined, none = false): [string, string][] => [...(none ? [['', '(none)'] as [string, string]] : []), ...Object.values(rec ?? {}).sort((a, b) => (a.tier ?? 0) - (b.tier ?? 0) || a.name.localeCompare(b.name)).map(x => [x.id, `${x.tier !== undefined ? `T${x.tier} ` : ''}${x.name}`] as [string, string])];
const effList = (none = false): [string, string][] => [...(none ? [['', '(no ability)'] as [string, string]] : []), ...Object.values(C().effects).sort((a, b) => a.name.localeCompare(b.name)).map(e => [e.id, `${e.name} (${e.action.kind})`] as [string, string])];

/** A resource → amount table. */
function amounts(label: string, path: (string | number)[], withFood = false): string {
  const rec = (getAt(path) ?? {}) as Record<string, number>;
  const rows = Object.entries(rec).map(([r, n]) => `<span class="ed-pill">${esc(r === 'food' ? 'Food' : nameOf('resources', r))} <input class="ink tiny" type="number" data-path="${P([...path, r])}" data-type="num" value="${n}" /><button class="ed-x" data-del="${P([...path, r])}" title="Remove">×</button></span>`).join('');
  const free = resList(withFood).filter(([id]) => !(id in rec));
  return field(label, `<div class="ed-pills">${rows || '<i>none</i>'}${free.length ? `<select class="ink tiny-sel" data-add-amount="${P(path)}"><option value="">+ add</option>${opts(free, '')}</select>` : ''}</div>`, true);
}
/** A list of ids (abilities, related discoveries, topics). */
function idList(label: string, path: (string | number)[], choices: [string, string][], show: (id: string) => string, jump?: Tab): string {
  const list = (getAt(path) ?? []) as string[];
  const rows = list.map((id, i) => `<span class="ed-pill">${jump ? `<a href="#" data-jump="${jump}" data-id="${esc(id)}">${esc(show(id))}</a>` : esc(show(id))}<button class="ed-x" data-remove-at="${P(path)}" data-i="${i}" title="Remove">×</button></span>`).join('');
  const free = choices.filter(([id]) => !list.includes(id));
  return field(label, `<div class="ed-pills">${rows || '<i>none</i>'}${free.length ? `<select class="ink tiny-sel" data-add-to="${P(path)}"><option value="">+ add</option>${opts(free, '')}</select>` : ''}</div>`, true);
}

/** Spell effects (a look only): a spell's or a unit's own look on the map; what is left as "From its school" comes from its tree. */
function fxFields(path: (string | number)[]): string {
  const fx = (getAt(path) ?? {}) as FxRecipe;
  return `<div class="ed-sub"><b>Effect look on the map</b> <small>(with the Spell effects look on; only the look changes)</small><div class="ed-grid">
    ${pick('Kind', [...path, 'kind'], [['', 'From its school'], ...FX_KINDS.map(k => [k, k] as [string, string])], true, 'opt')}
    ${pick('Motion', [...path, 'motion'], [['', 'From its school'], ...FX_MOTIONS.map(k => [k, k] as [string, string])], false, 'opt')}
    ${field('Colour', `<input class="ink" type="color" data-path="${P([...path, 'color'])}" data-type="str" value="${esc(fx.color ?? '#3b5f9a')}" />`)}
    ${optNum('Duration (ms)', [...path, 'ms'], 'from its school')}
  </div></div>`;
}

/** The fields of a verb or a condition, after its kind. */
function enumFor(kind: string, key: string): (string | [string, string])[] | null {
  if (key === 'die') return ['attack', 'defense'];
  if (key === 'keep') return ['best', 'worst'];
  if (key === 'what') return kind === 'reveal' ? ['faces', 'tiles'] : kind === 'empower' ? ['power', 'cheaper', 'radius', 'quicker'] : kind === 'adjacent' ? ['enemy', 'friendly', 'city'] : null;
  if (key === 'to' || key === 'terrain') return [...TERRAINS];
  if (key === 'season') return [...SEASONS];
  if (key === 'resource') return resList(true);
  if (key === 'knowledge') return listOf(C().knowledge);
  if (key === 'effect') return effList(true);
  return null;
}
function verbFields(path: (string | number)[], kinds: string[], what: 'verb' | 'condition'): string {
  const a = getAt(path) as Record<string, unknown>;
  const head = field(what === 'verb' ? 'Verb' : 'Condition', `<select class="ink" data-kind-of="${P(path)}" data-what="${what}">${opts(kinds, a.kind)}</select>`);
  const rest = Object.entries(a).filter(([k]) => k !== 'kind').map(([k, v]) => {
    const en = enumFor(String(a.kind), k);
    if (en) return pick(k, [...path, k], en);
    if (typeof v === 'boolean') return `<label class="ed-field"><span>${k}</span>${chk('', [...path, k])}</label>`;
    if (typeof v === 'number') return num(k, [...path, k], k === 'chance' ? 0.05 : 1);
    return txt(k, [...path, k]);
  }).join('');
  return head + rest;
}

// ---------------------------------------------------------------- the screen
function render() {
  const root = deps.root;
  const s = set();
  const listSel = sets.length ? `<select class="ink" id="ed-set" aria-label="Custom set">${sets.map((x, i) => `<option value="${i}" ${i === cur ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : '';
  const counts = check ? `<button class="ed-badge ${check.broken.length ? 'bad' : check.warnings.length ? 'warn' : 'ok'}" data-tab="rules" title="See the check">${check.broken.length ? `${check.broken.length} broken` : 'Nothing broken'}${check.warnings.length ? ` · ${check.warnings.length} warnings` : ''}</button>` : '';
  const body = !s ? newSetForm(true) : `
    <nav class="ed-tabs chips tight">${TABS.map(([t, l]) => `<button class="chip-opt ${tab === t ? 'on' : ''}" data-tab="${t}">${l}</button>`).join('')}</nav>
    <div class="ed-main">${tabBody()}</div>`;
  root.innerHTML = `<div class="sheet editor">
    <header class="ed-head"><h2>Content editor</h2>${listSel}${counts}
      <span class="ed-head-btns">${s ? '<button class="ink-btn small" id="ed-play">Use on the menu</button>' : ''}<button class="ink-btn small" id="ed-back">Back to menu</button></span></header>
    ${status ? `<div class="ed-status">${esc(status)}</div>` : ''}
    ${body}
  </div>`;
  root.hidden = false;
  wire();
}

function newSetForm(first: boolean): string {
  const m = deps.menuChoices();
  const d = m.tree?.depth, b = m.tree?.breadth;
  return `<section class="menu-sec"><h2>${first ? 'Make your first set' : 'New set'}</h2>
    <div class="setting-help">A set starts from a generated world (a seed, like any match) and is yours to change: every discovery, unit, die face, ability, spell, building and tech, and the rules it is played with. Or load a set from a JSON file.</div>
    <div class="ed-grid">
      ${field('Name', '<input class="ink" id="ed-new-name" value="My rules" />')}
      ${field('Seed', '<input class="ink" id="ed-new-seed" placeholder="random" inputmode="numeric" />')}
      ${field('Tiers (2-8)', `<input class="ink" id="ed-new-depth" type="number" min="2" max="8" value="${typeof d === 'number' ? d : 4}" />`)}
      ${field('Breadth (0.5-3)', `<input class="ink" id="ed-new-breadth" type="number" min="0.5" max="3" step="0.1" value="${typeof b === 'number' ? b : 1}" />`)}
    </div>
    <div class="chips"><label class="chip-opt exact"><input type="radio" name="ed-rules" value="menu" checked /> Rules from the start menu</label><label class="chip-opt exact"><input type="radio" name="ed-rules" value="std" /> Standard rules</label><label class="chip-opt exact"><input type="radio" name="ed-rules" value="all" /> Every mechanic on</label></div>
    <div class="row"><button class="ink-btn primary" id="ed-create">Create set</button><label class="ink-btn">Load JSON file…<input type="file" id="ed-import" accept=".json,application/json" hidden /></label>${first ? '' : '<button class="ink-btn" id="ed-cancel-new">Cancel</button>'}</div>
  </section>`;
}

let makingNew = false;
function tabBody(): string {
  if (makingNew) return newSetForm(false);
  switch (tab) {
    case 'rules': return rulesTab();
    case 'json': return jsonTab();
    case 'techs': return techsTab();
    default: return listTab(tab);
  }
}

// ---------------------------------------------------------------- Set & rules
const MECH_GROUPS: [string, (keyof Mechanics)[]][] = [
  ['Turns and battles', ['sequential', 'instantMoves', 'realtime', 'health', 'civCombat', 'civUnits', 'civ6Combat', 'civDomination', 'ranged', 'actionPoints', 'support', 'siegeEngines', 'razeCities', 'corps']],
  ['Expansion', ['cityNames', 'settlerStart', 'startUnits', 'basicUnits', 'cityCap', 'settlerCost', 'wideCost']],
  ['Map and world', ['civTerrain', 'civPace', 'civBuildings', 'civWorks', 'civWonders', 'strategic', 'fog', 'twoWorlds', 'ruins', 'naturalWonders', 'seasons', 'disasters', 'climate', 'monstersLand', 'monstersWater', 'monstersAmphibious']],
  ['Knowledge', ['evenEras', 'bundles', 'strictOrder', 'openTree', 'science', 'civTech', 'civTree', 'boosts', 'civ6Civics', 'civTechYields', 'civEmbark', 'civRoads', 'civWorkerActions', 'spells', 'cultureTree', 'magicTree']],
  ['Cities', ['food', 'population', 'civGrowth', 'civFood', 'borderGrowth', 'production', 'works', 'workers', 'builderCharges', 'neighbourhood', 'districts', 'wonders', 'tileWonders', 'policies', 'governments', 'civ6Governments', 'civics', 'characters', 'schoolDynasty', 'gold', 'civUpkeep', 'civDeficit', 'housing', 'amenities', 'loyalty', 'governors', 'ages', 'happiness', 'tradeRoutes', 'traderRoads', 'greatPeople', 'religion', 'theology', 'cityStates', 'envoys']],
  ['Diplomacy', ['peace', 'trade', 'lore', 'civPacts', 'grievances', 'alliances', 'emergencies']],
  ['Victory', ['winConquest', 'winDominion', 'winCentre', 'winScore', 'winFood', 'winStock', 'winScience', 'winCulture', 'winDiplo', 'worldCongress', 'winReligion']],
];
function rulesTab(): string {
  const s = set()!, c = C(), m = { ...DEFAULT_MECHANICS, ...c.mechanics };
  const n = (r?: Record<string, unknown>) => Object.keys(r ?? {}).length;
  const mech = MECH_GROUPS.map(([g, ids]) => `<div class="ed-mech"><b>${g}</b><div class="chips tight">${ids.map(id => `<button class="chip-opt ${m[id] ? 'on' : ''}" data-mech="${id}" title="${esc(deps.labels[id]?.help ?? id)}">${esc(id === 'sequential' ? 'Turn by turn' : deps.labels[id]?.title ?? id)}</button>`).join('')}</div></div>`).join('');
  const lines = (xs: string[], cls: string) => xs.length ? `<ul class="ed-problems ${cls}">${xs.slice(0, 60).map(x => `<li>${esc(x)}</li>`).join('')}${xs.length > 60 ? `<li>… and ${xs.length - 60} more</li>` : ''}</ul>` : '';
  return `<section class="menu-sec"><h2>The set</h2>
      <div class="ed-grid"><label class="ed-field"><span>Name</span><input class="ink" id="ed-name" value="${esc(s.name)}" /></label>${num('Tiers (depth)', ['tree', 'depth'])}${num('Breadth', ['tree', 'breadth'], 0.1)}</div>
      <label class="ed-field wide"><span>Notes</span><textarea class="ink" rows="2" id="ed-notes">${esc(s.notes ?? '')}</textarea></label>
      <div class="setting-help">${n(c.knowledge)} discoveries, ${n(c.units)} units, ${n(c.effects)} abilities, ${n(c.spells)} spells, ${n(c.buildings)} buildings, ${Object.values(c.techs).flat().length} techs, ${n(c.resources)} resources.</div>
      <div class="row"><button class="ink-btn small" id="ed-export">Export JSON</button><label class="ink-btn small">Import JSON…<input type="file" id="ed-import" accept=".json,application/json" hidden /></label><button class="ink-btn small" id="ed-new">New set</button><button class="ink-btn small" id="ed-dup">Duplicate</button><button class="ink-btn small" id="ed-del">${confirmKey === 'del' ? 'Click again to delete' : 'Delete set'}</button></div>
    </section>
    <section class="menu-sec"><h2>Rules</h2>
      <div class="setting-help">The mechanics a match with this set is played with. They replace the start menu's toggles; the map, Food abundance, monsters' numbers and victory numbers still come from the menu. A mechanic that brings its own content (spells, the Culture and Magic trees, policies, governments, civics, characters, works, wonders) needs that content in the set: remake the set with the rule on, or add it under Raw JSON.</div>
      ${mech}
      <div class="row"><label class="ed-field"><span>Remake from seed</span><input class="ink" id="ed-remake-seed" placeholder="random" inputmode="numeric" /></label><button class="ink-btn small" id="ed-remake">${confirmKey === 'remake' ? 'Click again: every edit is lost' : 'Remake all content with these rules'}</button></div>
    </section>
    <section class="menu-sec"><h2>Check</h2>
      <div class="setting-help">Broken: something points at nothing (a match is not started until it is fixed). Warnings: what the content validator and the ability grammar would refuse in a generated tree; a match can still be played with them.</div>
      ${check && !check.broken.length && !check.warnings.length ? '<p>Nothing to report.</p>' : ''}
      ${lines(check?.broken ?? [], 'bad')}${lines(check?.warnings ?? [], 'warn')}
      <div class="row"><button class="ink-btn small" id="ed-trial">Trial run: AIs play</button><input class="ink tiny" type="number" id="ed-trial-turns" value="30" min="1" max="300" aria-label="Turns" /> turns</div>
      ${trial ? `<div class="ed-trial">${esc(trial)}</div>` : ''}
    </section>`;
}

// ---------------------------------------------------------------- lists (discoveries, units, abilities, spells, buildings)
type ListTab = 'knowledge' | 'units' | 'effects' | 'spells' | 'buildings';
function recOf(t: ListTab): Record<string, { id: string; name: string; tier?: number }> | undefined {
  return t === 'spells' ? C().spells : (C()[t] as Record<string, { id: string; name: string; tier?: number }>);
}
function listTab(t: Tab): string {
  const lt = t as ListTab;
  const rec = recOf(lt);
  if (!rec) return `<section class="menu-sec"><p>This set has no spells: turn Spells on under Rules and remake the set, or add them under Raw JSON.</p><button class="ink-btn small" data-make-spells="1">Start an empty spellbook</button></section>`;
  const f = filter.toLowerCase();
  const items = Object.values(rec).filter(x => !f || x.name.toLowerCase().includes(f) || x.id.toLowerCase().includes(f)).sort((a, b) => (a.tier ?? 0) - (b.tier ?? 0) || a.name.localeCompare(b.name));
  const id = sel[t] && rec[sel[t]!] ? sel[t]! : undefined;
  const extra = (x: { id: string }) => lt === 'effects' ? ` <small>${esc((x as Effect).action.kind)}</small>` : lt === 'knowledge' ? ` <small>${esc((x as KnowledgeDef).kind)}${(x as KnowledgeDef).tree ? ' · ' + (x as KnowledgeDef).tree : ''}</small>` : lt === 'units' && (x as UnitTypeDef).monster ? ' <small>monster</small>' : '';
  const list = `<div class="ed-list">
      <div class="row"><input class="ink" id="ed-filter" placeholder="Filter" value="${esc(filter)}" /><button class="ink-btn small" data-new="${lt}">+ New</button></div>
      <ul>${items.map(x => `<li><button class="${x.id === id ? 'on' : ''}" data-sel="${esc(x.id)}">${x.tier !== undefined ? `<i>T${x.tier}</i> ` : ''}${esc(x.name)}${extra(x)}</button></li>`).join('')}</ul></div>`;
  const form = !id ? '<div class="ed-form"><p class="setting-help">Pick one from the list, or make a new one.</p></div>' : `<div class="ed-form">${formFor(lt, id)}</div>`;
  return `<div class="ed-split">${list}${form}</div>`;
}

function usedBy(id: string): string[] {
  const c = C(), out: string[] = [];
  for (const u of Object.values(c.units)) { if (u.effects.includes(id)) out.push(`unit ${u.name}`); if ([...u.attack, ...u.defense].some(f => f.effect === id)) out.push(`a face of ${u.name}`); }
  for (const b of Object.values(c.buildings)) if (b.effects.includes(id)) out.push(`building ${b.name}`);
  for (const k of Object.values(c.knowledge)) if (k.unlocks.effects?.includes(id)) out.push(`discovery ${k.name}`);
  return out;
}
function hostsOf(id: string): ['unit' | 'face' | 'building' | 'global', UnitTypeDef['domain'] | undefined][] {
  const c = C(), out: ['unit' | 'face' | 'building' | 'global', UnitTypeDef['domain'] | undefined][] = [];
  for (const u of Object.values(c.units)) { if (u.effects.includes(id)) out.push(['unit', u.domain]); if ([...u.attack, ...u.defense].some(f => f.effect === id)) out.push(['face', u.domain]); }
  if (Object.values(c.buildings).some(b => b.effects.includes(id))) out.push(['building', undefined]);
  if (Object.values(c.knowledge).some(k => k.unlocks.effects?.includes(id))) out.push(['global', undefined]);
  return out;
}
const actions = (t: ListTab, id: string) => `<div class="row ed-actions"><button class="ink-btn small" data-dup="${t}" data-id="${esc(id)}">Duplicate</button><button class="ink-btn small" data-delete="${t}" data-id="${esc(id)}">${confirmKey === `${t}:${id}` ? 'Click again to delete' : 'Delete'}</button></div>`;

function dieEditor(uid: string, die: 'attack' | 'defense'): string {
  const faces = C().units[uid][die];
  const effs = effList(true);
  return `<div class="ed-field wide"><span>${die === 'attack' ? 'Attack die' : 'Defense die'} (${faces.length} faces)</span><div class="ed-faces">${faces.map((f, i) => `<div class="ed-face ${f.effect ? 'ability' : ''}">
      <input class="ink tiny" type="number" data-path="${P(['units', uid, die, i, 'value'])}" data-type="num" value="${f.value}" aria-label="Face value" />
      <select class="ink tiny-sel" data-path="${P(['units', uid, die, i, 'effect'])}" data-type="opt" data-rerender="1" title="${esc(f.effect ? nameOf('effects', f.effect) : 'No ability')}">${opts(effs, f.effect ?? '')}</select>
      <button class="ed-x" data-face-del="${die}" data-i="${i}" title="Remove face">×</button></div>`).join('')}
      <button class="ink-btn small" data-face-add="${die}">+ face</button></div></div>`;
}

function formFor(t: ListTab, id: string): string {
  const c = C();
  if (t === 'units') {
    const u = c.units[id];
    return `<h3>${esc(u.name)} <small>${esc(id)}${id === c.settler ? ' · the settler' : ''}</small></h3>
      <div class="row">${(u.icon ? [u.sigil, u.sigil+1, u.sigil+2] : [u.sigil]).map(sigil => sigilSVG(sigilSpec({ ...u, sigil }), SEPIA, 64)).join('')}${pick('Unit icon motif', ['units', id, 'icon'], [
        ['', 'Default sigil'], ...Object.entries(UNIT_ICONS).map(([key, icon]): [string, string] => [key, `${icon.family}: ${icon.name}`]),
      ], true, 'opt')}</div>
      ${u.icon ? '<div class="setting-help">Three example rolls. Each match seed draws its own version of this motif.</div>' : ''}
      <div class="ed-grid">${txt('Name', ['units', id, 'name'])}${num('Tier', ['units', id, 'tier'])}${pick('Domain', ['units', id, 'domain'], ['land', 'water', 'amphibious'], true)}${u.domain === 'amphibious' ? pick('At home on', ['units', id, 'home'], [['', '(either)'], 'land', 'water'], false, 'opt') : ''}
      ${num('Movement', ['units', id, 'movement'])}${num('Cost (production)', ['units', id, 'cost'])}${num('Food eaten', ['units', id, 'food'])}${num('Ponder power', ['units', id, 'ponderPower'])}${optNum('Vision (tiles)', ['units', id, 'vision'], 'standard (2)')}${c.mechanics?.unitMana ? `${optNum('Mana (most it holds)', ['units', id, 'mana'], 'rolled (0: none)')}${optNum('Mana regen (a turn)', ['units', id, 'manaRegen'], "the match's")}` : ''}</div>
      ${c.mechanics?.unitLevels ? `${field('Level progression', `<input class="ink" data-path="${P(['units', id, 'levels'])}" data-type="levels" placeholder="rolled (none: no levels)" value="${esc(formatProgression(u.levels))}" />`, true)}<div class="setting-help">One level after another, split by <b>;</b>, each level's gains split by <b>|</b> (the first is taken without Level-up choice): attack+1, defense+1, movement+1, health+2, vision+1, mana+2, or skill:<i>ability id</i>. Blank: rolled from the match's settings; none: no levels.</div>` : ''}
      <div class="chips tight">${chk('Flying (land and water)', ['units', id, 'flying'])}${chk('Can found cities', ['units', id, 'canFound'])}${chk('Support unit', ['units', id, 'support'])}${chk('Monster', ['units', id, 'monster'])}</div>
      ${field('Tags (comma separated)', `<input class="ink" data-path="${P(['units', id, 'tags'])}" data-type="csv" value="${esc(u.tags.join(', '))}" />`, true)}
      ${dieEditor(id, 'attack')}${dieEditor(id, 'defense')}
      ${fxFields(['units', id, 'fx'])}
      ${amounts('Resources to build', ['units', id, 'resources'])}
      ${idList('Abilities', ['units', id, 'effects'], effList(), x => `${nameOf('effects', x)}: ${c.effects[x]?.text ?? 'missing'}`, 'effects')}
      <div class="row"><button class="ink-btn small" data-new-effect="unit" data-id="${esc(id)}">+ New ability for this unit</button></div>
      <div class="ed-uses">Unlocked by: ${esc(Object.values(c.knowledge).filter(k => k.unlocks.unit === id).map(k => k.name).join(', ') || (id === c.settler || c.units[id]?.basic ? 'known from the start' : 'nothing (it can never be built)'))}</div>
      ${actions(t, id)}`;
  }
  if (t === 'knowledge') {
    const k = c.knowledge[id];
    const topics: [string, string][] = [['everything', 'Everything'], ...TERRAINS.map(x => [`terrain:${x}`, `land: ${x}`] as [string, string]), ...Object.values(c.units).filter(u => !u.monster).map(u => [`unit:${u.id}`, `unit: ${u.name}`] as [string, string]), ...Object.values(c.buildings).map(b => [`building:${b.id}`, `building: ${b.name}`] as [string, string]), ...Object.values(c.knowledge).filter(x => x.id !== id).map(x => [`knowledge:${x.id}`, `discovery: ${x.name}`] as [string, string]), ...Object.values(c.spells ?? {}).map(x => [`spell:${x.id}`, `spell: ${x.name}`] as [string, string])];
    const topicName = (tp: string) => topics.find(x => x[0] === tp)?.[1] ?? tp;
    return `<h3>${esc(k.name)} <small>${esc(id)}</small></h3>
      <div class="ed-grid">${txt('Name', ['knowledge', id, 'name'])}${num('Tier', ['knowledge', id, 'tier'])}${pick('Kind', ['knowledge', id, 'kind'], ['unit', 'building', 'resource', 'bonus', 'spell', 'work'])}${pick('Tree', ['knowledge', id, 'tree'], [['', 'Knowledge'], ...TREE_DEFS.map(t => t.id)], false, 'opt')}</div>
      ${area('Text', ['knowledge', id, 'text'])}
      <div class="ed-grid">${pick('Unit granted each completion (repeatable)', ['knowledge', id, 'repeatableUnit'], listOf(c.units, true), false, 'opt')}${pick('Unlocks unit', ['knowledge', id, 'unlocks', 'unit'], listOf(c.units, true).filter(([u]) => u !== c.settler), false, 'opt')}${pick('Unlocks building', ['knowledge', id, 'unlocks', 'building'], listOf(c.buildings, true), false, 'opt')}${pick('Reveals resource', ['knowledge', id, 'unlocks', 'resource'], [['', '(none)'], ...resList()], false, 'opt')}
      ${c.spells ? pick('Teaches spell', ['knowledge', id, 'unlocks', 'spell'], listOf(c.spells, true), false, 'opt') : ''}${c.works ? pick('Unlocks work', ['knowledge', id, 'unlocks', 'work'], listOf(c.works, true), false, 'opt') : ''}</div>
      ${idList('Grants abilities (to the realm)', ['knowledge', id, 'unlocks', 'effects'], effList(), x => `${nameOf('effects', x)}: ${c.effects[x]?.text ?? 'missing'}`, 'effects')}
      <div class="row"><button class="ink-btn small" data-new-effect="global" data-id="${esc(id)}">+ New ability for this discovery</button></div>
      ${idList('Found by pondering (sources)', ['knowledge', id, 'sources'], topics, topicName)}
      ${idList('Related discoveries', ['knowledge', id, 'related'], listOf(c.knowledge).filter(([x]) => x !== id), x => nameOf('knowledge', x), 'knowledge')}
      ${actions(t, id)}`;
  }
  if (t === 'effects') {
    const e = c.effects[id];
    const probs = [...new Set(hostsOf(id).flatMap(([h, d]) => validateEffect(e, h, d).map(p => `as a ${h === 'global' ? 'discovery' : h} ability: ${p}`)))];
    const used = usedBy(id);
    return `<h3>${esc(e.name)} <small>${esc(id)}</small></h3>
      <div class="ed-grid">${txt('Name', ['effects', id, 'name'])}${pick('When (trigger)', ['effects', id, 'trigger'], [...TRIGGERS], true)}${pick('On whom (target)', ['effects', id, 'target'], [...TARGETS], true)}${e.target === 'unitsOfType' ? pick('Unit type', ['effects', id, 'unitType'], listOf(c.units), true) : ''}${num('Chance (0-1)', ['effects', id, 'chance'], 0.05)}${num('Power cost (for the AI)', ['effects', id, 'cost'], 0.05)}${c.mechanics?.unitMana && (e.trigger !== 'passive' || MANA_SKILLS.includes(e.action.kind)) ? optNum('Mana cost', ['effects', id, 'mana'], 'rolled (0: free)') : ''}</div>
      <div class="ed-sub"><b>What it does</b><div class="ed-grid">${verbFields(['effects', id, 'action'], ACTION_TEMPLATES.map(a => a.kind), 'verb')}</div></div>
      <div class="ed-sub"><b>Only if</b>${e.conditions.map((_, i) => `<div class="ed-grid ed-cond">${verbFields(['effects', id, 'conditions', i], CONDITION_TEMPLATES.map(x => x.kind), 'condition')}<button class="ed-x" data-cond-del="${i}" title="Remove condition">×</button></div>`).join('') || '<i>always</i>'}
        <select class="ink tiny-sel" data-cond-add="1"><option value="">+ condition</option>${opts(CONDITION_TEMPLATES.map(x => x.kind), '')}</select></div>
      ${area('Text (shown in the game)', ['effects', id, 'text'])}
      <div class="row"><button class="ink-btn small" data-retext="${esc(id)}">Rewrite the text from the rules</button></div>
      ${probs.length ? `<ul class="ed-problems warn">${probs.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
      <div class="ed-uses">Used by: ${esc(used.join(', ') || 'nothing yet')}</div>
      ${actions(t, id)}`;
  }
  if (t === 'spells') {
    const sp = c.spells![id];
    return `<h3>${esc(sp.name)} <small>${esc(id)}</small></h3>
      <div class="ed-grid">${txt('Name', ['spells', id, 'name'])}${num('Tier', ['spells', id, 'tier'])}${pick('Cast on', ['spells', id, 'target'], ['foeUnit', 'ownUnit', 'tile', 'foeCity', 'ownCity', 'realm', 'army'])}${num('Cooldown (turns)', ['spells', id, 'cooldown'])}${num('Radius', ['spells', id, 'radius'])}</div>
      <div class="ed-sub"><b>What it does</b><div class="ed-grid">${verbFields(['spells', id, 'action'], ACTION_TEMPLATES.map(a => a.kind), 'verb')}</div></div>
      ${amounts('Cost of each cast', ['spells', id, 'cost'])}
      ${area('Text', ['spells', id, 'text'])}
      ${fxFields(['spells', id, 'fx'])}
      <div class="ed-uses">Taught by: ${esc(Object.values(c.knowledge).filter(k => k.unlocks.spell === id).map(k => k.name).join(', ') || 'nothing (it can never be learned)')}</div>
      ${actions(t, id)}`;
  }
  const b = c.buildings[id];
  return `<h3>${esc(b.name)} <small>${esc(id)}</small></h3>
    <div class="ed-grid">${txt('Name', ['buildings', id, 'name'])}${num('Tier', ['buildings', id, 'tier'])}${num('Cost (production)', ['buildings', id, 'cost'])}${num('Ponder power', ['buildings', id, 'ponderPower'])}</div>
    <div class="chips tight">${chk('Coastal only', ['buildings', id, 'coastal'])}${chk('Wonder', ['buildings', id, 'wonder'])}</div>
    ${amounts('Resources to build', ['buildings', id, 'resources'])}
    ${amounts('Produces each turn', ['buildings', id, 'produces'], true)}
    ${idList('Abilities', ['buildings', id, 'effects'], effList(), x => `${nameOf('effects', x)}: ${c.effects[x]?.text ?? 'missing'}`, 'effects')}
    <div class="row"><button class="ink-btn small" data-new-effect="building" data-id="${esc(id)}">+ New ability for this building</button></div>
    <div class="ed-uses">Unlocked by: ${esc(Object.values(c.knowledge).filter(k => k.unlocks.building === id).map(k => k.name).join(', ') || 'nothing (it can never be built)')}</div>
    ${actions('buildings', id)}`;
}

// ---------------------------------------------------------------- techs (upgrades, by topic)
function techsTab(): string {
  const c = C();
  const topicName = (tp: string) => { const [k, id] = tp.split(':'); return k === 'unit' ? `Unit: ${nameOf('units', id)}` : k === 'building' ? `Building: ${nameOf('buildings', id)}` : k === 'resource' ? `Resource: ${nameOf('resources', id)}` : k === 'spell' ? `Spell: ${c.spells?.[id]?.name ?? id}` : k === 'knowledge' ? `Discovery: ${nameOf('knowledge', id)}` : k === 'terrain' ? `Land: ${id}` : tp; };
  const f = filter.toLowerCase();
  const topics = Object.keys(c.techs).filter(tp => !f || topicName(tp).toLowerCase().includes(f)).sort((a, b) => topicName(a).localeCompare(topicName(b)));
  const id = sel.techs && c.techs[sel.techs] ? sel.techs : undefined;
  const all: [string, string][] = [...Object.values(c.units).filter(u => !u.monster).map(u => `unit:${u.id}`), ...Object.keys(c.buildings).map(b => `building:${b}`), ...Object.keys(c.resources).map(r => `resource:${r}`), ...Object.keys(c.spells ?? {}).map(s => `spell:${s}`)].filter(tp => !c.techs[tp]).map(tp => [tp, topicName(tp)]);
  const list = `<div class="ed-list"><div class="row"><input class="ink" id="ed-filter" placeholder="Filter" value="${esc(filter)}" /></div>
    ${all.length ? `<select class="ink tiny-sel" id="ed-tech-topic"><option value="">+ upgrades for…</option>${opts(all, '')}</select>` : ''}
    <ul>${topics.map(tp => `<li><button class="${tp === id ? 'on' : ''}" data-sel="${esc(tp)}">${esc(topicName(tp))} <small>${c.techs[tp].length}</small></button></li>`).join('')}</ul></div>`;
  const levels = id ? c.techs[id].map((t: TechDef, i: number) => `<div class="ed-sub"><b>Level ${i + 1}</b> <small>${esc(t.id)}</small><button class="ed-x" data-tech-del="${i}" title="Remove this level">×</button>
      <div class="ed-grid">${txt('Name', ['techs', id, i, 'name'])}${verbFields(['techs', id, i, 'action'], ACTION_TEMPLATES.map(a => a.kind), 'verb')}</div>${area('Text', ['techs', id, i, 'text'])}</div>`).join('') : '';
  const form = id ? `<div class="ed-form"><h3>${esc(topicName(id))}</h3><div class="setting-help">Upgrades found by pondering this topic once its discovery is known, in this order.</div>${levels}<div class="row"><button class="ink-btn small" data-tech-add="1">+ level</button><button class="ink-btn small" data-tech-topic-del="1">${confirmKey === `techs:${id}` ? 'Click again to delete' : 'Delete all upgrades'}</button></div></div>` : '<div class="ed-form"><p class="setting-help">Pick a topic, or add upgrades for a new one.</p></div>';
  return `<div class="ed-split">${list}${form}</div>`;
}

// ---------------------------------------------------------------- raw JSON (everything the forms do not cover)
const JSON_SECTIONS: [string, string][] = [['resources', 'Resources'], ['terrainResources', 'What each land yields'], ['units', 'Units'], ['knowledge', 'Discoveries'], ['effects', 'Abilities'], ['spells', 'Spells'], ['buildings', 'Buildings'], ['techs', 'Techs'], ['works', 'Works'], ['policies', 'Policies'], ['civics', 'Civics'], ['governments', 'Governments'], ['characters', 'Characters'], ['naturalWonders', 'Natural wonders'], ['settler', 'Settler unit id'], ['cityDefense', 'City walls die'], ['*', 'The whole set']];
function jsonTab(): string {
  const v = jsonSection === '*' ? set() : (C() as unknown as Record<string, unknown>)[jsonSection];
  return `<section class="menu-sec"><h2>Raw JSON</h2>
    <div class="setting-help">Edit any part of the set directly, including what the forms do not cover. Apply replaces that part; the check runs again afterwards.</div>
    <div class="row"><select class="ink" id="ed-json-sec">${opts(JSON_SECTIONS, jsonSection)}</select><button class="ink-btn small primary" id="ed-json-apply">Apply</button></div>
    <textarea class="ink ed-json" id="ed-json" spellcheck="false">${esc(v === undefined ? '' : JSON.stringify(v, null, 1))}</textarea></section>`;
}

// ---------------------------------------------------------------- wiring
function newEntity(t: ListTab): string {
  const c = C();
  if (t === 'units') {
    const id = freshId(c.units, 'u');
    c.units[id] = { id, name: 'New unit', attack: [{ value: 1 }, { value: 2 }, { value: 3 }, { value: 4 }], defense: [{ value: 1 }, { value: 2 }, { value: 3 }, { value: 4 }], movement: 1, ponderPower: 0, canFound: false, domain: 'land', cost: 15, resources: {}, food: 1, tags: [], effects: [], tier: 1, sigil: Math.floor(Math.random() * 1e9) } as UnitTypeDef;
    return id;
  }
  if (t === 'buildings') {
    const id = freshId(c.buildings, 'b');
    c.buildings[id] = { id, name: 'New building', cost: 16, resources: {}, produces: {}, ponderPower: 0, effects: [], tier: 1, glyph: Math.floor(Math.random() * 1e6) } as BuildingDef;
    return id;
  }
  if (t === 'knowledge') {
    const id = freshId(c.knowledge, 'k');
    c.knowledge[id] = { id, name: 'New discovery', tier: 1, kind: 'bonus', unlocks: {}, related: [], sources: ['everything'], text: '' } as KnowledgeDef;
    return id;
  }
  if (t === 'spells') {
    c.spells ??= {};
    const id = freshId(c.spells, 's');
    c.spells[id] = { id, name: 'New spell', tier: 1, target: 'foeUnit', action: { kind: 'smite', power: 6 }, cost: {}, cooldown: 3, radius: 0, text: 'A bolt strikes a foe.' } as SpellDef;
    return id;
  }
  return newEffect('unit');
}
function newEffect(host: 'unit' | 'building' | 'global'): string {
  const c = C(), id = freshId(c.effects, 'e');
  const e: Effect = host === 'unit' ? { id, name: 'New ability', trigger: 'combatStart', conditions: [], action: { kind: 'improveFace', die: 'attack', amount: 1 }, target: 'self', chance: 0.25, cost: 0.5, text: '' }
    : host === 'building' ? { id, name: 'New ability', trigger: 'passive', conditions: [], action: { kind: 'ponderPower', amount: 1, turns: 0 }, target: 'thisCity', chance: 1, cost: 0.5, text: '' }
      : { id, name: 'New ability', trigger: 'passive', conditions: [], action: { kind: 'ponderPower', amount: 1, turns: 0 }, target: 'owner', chance: 1, cost: 0.5, text: '' };
  e.text = effectText(c, e);
  c.effects[id] = e;
  return id;
}
function template<T extends { kind: string }>(list: T[], kind: string): T {
  const c = C();
  const t = structuredClone(list.find(x => x.kind === kind) ?? ({ kind } as T)) as unknown as Record<string, unknown>;
  if ('resource' in t) t.resource = Object.keys(c.resources)[0] ?? 'food';
  if ('knowledge' in t) t.knowledge = Object.keys(c.knowledge)[0] ?? '';
  return t as unknown as T;
}
/** after an ability's rules change, its text follows if it was the generated one */
function retextIfGenerated(id: string, before: string) { const e = C().effects[id]; if (e && (!e.text || e.text === before)) e.text = effectText(C(), e); }
function effectOfPath(path: (string | number)[]): string | null { return path[0] === 'effects' ? String(path[1]) : null; }

function download(name: string, data: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function importFile(inp: HTMLInputElement) {
  const f = inp.files?.[0];
  if (!f) return;
  f.text().then(txt => {
    let parsed: unknown;
    try { parsed = JSON.parse(txt); } catch { status = 'That file is not JSON.'; render(); return; }
    const s = parseCustomSet(parsed);
    if (typeof s === 'string') { status = s; render(); return; }
    s.name = uniqueName(s.name, sets);
    sets.push(s); cur = sets.length - 1; makingNew = false; tab = 'rules';
    persist(`Loaded ${s.name}.`); render();
  });
}

function wire() {
  const root = deps.root;
  const q = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s);
  const all = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelectorAll<T>(s);
  q('#ed-back')!.onclick = () => { deps.back(); };
  const play = q('#ed-play'); if (play) play.onclick = () => { deps.choose(set()!.name); deps.back(); };
  const setSel = q<HTMLSelectElement>('#ed-set'); if (setSel) setSel.onchange = () => { cur = Number(setSel.value); makingNew = false; trial = null; status = ''; confirmKey = ''; recheck(); render(); };
  all('[data-tab]').forEach(b => { b.onclick = () => { tab = b.dataset.tab as Tab; makingNew = false; filter = ''; confirmKey = ''; render(); }; });
  // new set
  const create = q('#ed-create');
  if (create) create.onclick = () => {
    const name = uniqueName(q<HTMLInputElement>('#ed-new-name')!.value, sets);
    const sv = q<HTMLInputElement>('#ed-new-seed')!.value.trim();
    const seed = sv ? Number(sv.replace(/\D/g, '')) || 1 : Math.floor(Math.random() * 2 ** 31);
    const tree = { depth: Number(q<HTMLInputElement>('#ed-new-depth')!.value) || 4, breadth: Number(q<HTMLInputElement>('#ed-new-breadth')!.value) || 1 };
    const how = root.querySelector<HTMLInputElement>('input[name="ed-rules"]:checked')?.value;
    let mech: Partial<Mechanics> = {};
    if (how === 'menu') mech = resolveSetup({ seed, mechanics: deps.menuChoices().mechanics }).mechanics;
    if (how === 'all') { mech = Object.fromEntries(MECHANIC_IDS.map(id => [id, true])); mech.realtime = false; }
    status = 'Generating…'; render();
    setTimeout(() => {
      const s = newCustomSet(name, seed, tree, mech);
      s.notes = `Started from seed ${seed}.`;
      sets.push(s); cur = sets.length - 1; makingNew = false; tab = 'rules';
      persist(`Made ${s.name}.`); render();
    }, 20);
  };
  all<HTMLInputElement>('#ed-import').forEach(inp => { inp.onchange = () => importFile(inp); });
  const cancel = q('#ed-cancel-new'); if (cancel) cancel.onclick = () => { makingNew = false; render(); };
  if (!set()) return;
  const s = set()!;
  // set & rules
  const name = q<HTMLInputElement>('#ed-name'); if (name) name.onchange = () => { s.name = uniqueName(name.value, sets, s); persist('Saved.'); render(); };
  const notes = q<HTMLTextAreaElement>('#ed-notes'); if (notes) notes.onchange = () => { s.notes = notes.value; persist('Saved.'); };
  const exp = q('#ed-export'); if (exp) exp.onclick = () => download(`${s.name.replace(/[^\w-]+/g, '_')}.blackswan.json`, JSON.stringify(s, null, 1));
  const nw = q('#ed-new'); if (nw) nw.onclick = () => { makingNew = true; render(); };
  const dup = q('#ed-dup'); if (dup) dup.onclick = () => { const c = structuredClone(s); c.name = uniqueName(`${s.name} copy`, sets); sets.push(c); cur = sets.length - 1; persist(`Made ${c.name}.`); render(); };
  const del = q('#ed-del'); if (del) del.onclick = () => { if (confirmKey !== 'del') { confirmKey = 'del'; render(); return; } confirmKey = ''; const gone = s.name; sets.splice(cur, 1); cur = sets.length ? 0 : -1; persist(`Deleted ${gone}.`); render(); };
  all('[data-mech]').forEach(b => { b.onclick = () => { const id = b.dataset.mech as keyof Mechanics; const m = { ...DEFAULT_MECHANICS, ...s.content.mechanics }; m[id] = !m[id]; if (id === 'sequential' && m.sequential) m.realtime = false; if (id === 'realtime' && m.realtime) m.sequential = false; s.content.mechanics = m; persist('Saved.'); render(); }; });
  const remake = q('#ed-remake'); if (remake) remake.onclick = () => {
    if (confirmKey !== 'remake') { confirmKey = 'remake'; render(); return; }
    confirmKey = '';
    const sv = q<HTMLInputElement>('#ed-remake-seed')!.value.trim();
    const seed = sv ? Number(sv.replace(/\D/g, '')) || 1 : Math.floor(Math.random() * 2 ** 31);
    const fresh = newCustomSet(s.name, seed, s.content.tree, s.content.mechanics);
    s.content = fresh.content; s.notes = `${s.notes ? s.notes + '\n' : ''}Remade from seed ${seed}.`;
    persist('Remade.'); render();
  };
  const tr = q('#ed-trial'); if (tr) tr.onclick = () => {
    const turns = Math.max(1, Math.min(300, Number(q<HTMLInputElement>('#ed-trial-turns')!.value) || 30));
    if (check?.broken.length) { trial = 'Fix what is broken first.'; render(); return; }
    trial = 'Playing…'; render();
    setTimeout(() => { const r = trialRun(s, turns, x => createGame({ seed: Math.floor(Math.random() * 2 ** 31), players: [{ isAI: true }, { isAI: true }, { isAI: true }], custom: x }), decideOrders); trial = r.message; render(); }, 20);
  };
  // lists
  const fl = q<HTMLInputElement>('#ed-filter'); if (fl) fl.oninput = () => { filter = fl.value; const pos = fl.selectionStart; render(); const again = q<HTMLInputElement>('#ed-filter')!; again.focus(); again.setSelectionRange(pos, pos); };
  all('[data-sel]').forEach(b => { b.onclick = () => { sel[tab] = b.dataset.sel!; confirmKey = ''; render(); q('.ed-form')?.scrollIntoView({ block: 'nearest' }); }; });
  all('[data-new]').forEach(b => { b.onclick = () => { const t = b.dataset.new as ListTab; sel[t] = newEntity(t); filter = ''; persist('Added.'); render(); }; });
  all('[data-make-spells]').forEach(b => { b.onclick = () => { C().spells = {}; persist('Saved.'); render(); }; });
  all('[data-jump]').forEach(a => { a.onclick = ev => { ev.preventDefault(); tab = a.dataset.jump as Tab; sel[tab] = a.dataset.id!; filter = ''; render(); }; });
  all('[data-dup]').forEach(b => { b.onclick = () => {
    const t = b.dataset.dup as ListTab, from = b.dataset.id!, rec = recOf(t)! as Record<string, { id: string; name: string }>;
    const id = freshId(rec, t === 'units' ? 'u' : t === 'buildings' ? 'b' : t === 'knowledge' ? 'k' : t === 'spells' ? 's' : 'e');
    rec[id] = { ...structuredClone(rec[from]), id, name: `${rec[from].name} copy` };
    sel[t] = id; persist('Duplicated.'); render();
  }; });
  all('[data-delete]').forEach(b => { b.onclick = () => {
    const t = b.dataset.delete as ListTab, id = b.dataset.id!;
    if (confirmKey !== `${t}:${id}`) { confirmKey = `${t}:${id}`; render(); return; }
    confirmKey = '';
    delete recOf(t)![id]; sel[t] = undefined;
    persist('Deleted. The check lists anything that still pointed at it.'); render();
  }; });
  // fields
  all<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('[data-path]').forEach(inp => {
    inp.onchange = () => {
      const path = JSON.parse(inp.dataset.path!) as (string | number)[];
      const type = inp.dataset.type;
      const eid = effectOfPath(path), before = eid ? effectText(C(), C().effects[eid]) : '';
      let v: unknown = (inp as HTMLInputElement).value;
      if (type === 'num') { const n = Number(v); if (!Number.isFinite(n) || v === '') return; v = n; }
      if (type === 'optnum') { const n = Number(v); if (v === '') v = undefined; else if (!Number.isFinite(n) || n < 0) return; else v = Math.round(n); }
      if (type === 'bool') v = (inp as HTMLInputElement).checked;
      if (type === 'csv') v = String(v).split(',').map(x => x.trim()).filter(Boolean);
      if (type === 'levels') v = parseProgression(String(v));
      if (type === 'opt' && v === '') v = undefined;
      if (path[0] === 'tree') v = path[1] === 'depth' ? Math.max(2, Math.min(8, Math.round(v as number))) : Math.max(0.5, Math.min(3, v as number));
      setAt(path, v);
      if (eid && path[2] !== 'text' && path[2] !== 'name') retextIfGenerated(eid, before);
      persist('Saved.');
      if (inp.dataset.rerender || (eid && path[2] !== 'text')) render();
      else refreshBadge();
    };
  });
  all<HTMLSelectElement>('[data-kind-of]').forEach(sl => { sl.onchange = () => {
    const path = JSON.parse(sl.dataset.kindOf!) as (string | number)[];
    const eid = effectOfPath(path), before = eid ? effectText(C(), C().effects[eid]) : '';
    setAt(path, sl.dataset.what === 'verb' ? template<Action>(ACTION_TEMPLATES, sl.value) : template<Condition>(CONDITION_TEMPLATES, sl.value));
    if (eid) retextIfGenerated(eid, before);
    persist('Saved.'); render();
  }; });
  all('[data-del]').forEach(b => { b.onclick = () => { setAt(JSON.parse(b.dataset.del!), undefined); persist('Saved.'); render(); }; });
  all<HTMLSelectElement>('[data-add-amount]').forEach(sl => { sl.onchange = () => { if (!sl.value) return; setAt([...JSON.parse(sl.dataset.addAmount!), sl.value], 1); persist('Saved.'); render(); }; });
  all<HTMLSelectElement>('[data-add-to]').forEach(sl => { sl.onchange = () => { if (!sl.value) return; const path = JSON.parse(sl.dataset.addTo!); const list = ((getAt(path) as string[] | undefined) ?? []).slice(); list.push(sl.value); setAt(path, list); persist('Saved.'); render(); }; });
  all('[data-remove-at]').forEach(b => { b.onclick = () => { const path = JSON.parse(b.dataset.removeAt!); const list = ((getAt(path) as string[]) ?? []).slice(); list.splice(Number(b.dataset.i), 1); setAt(path, list); persist('Saved.'); render(); }; });
  // dice
  const uid = sel.units;
  all('[data-face-add]').forEach(b => { b.onclick = () => { const die = C().units[uid!][b.dataset.faceAdd as 'attack' | 'defense']; die.push({ value: die.length ? die[die.length - 1].value : 1 } as Face); persist('Saved.'); render(); }; });
  all('[data-face-del]').forEach(b => { b.onclick = () => { C().units[uid!][b.dataset.faceDel as 'attack' | 'defense'].splice(Number(b.dataset.i), 1); persist('Saved.'); render(); }; });
  // abilities
  all('[data-new-effect]').forEach(b => { b.onclick = () => {
    const host = b.dataset.newEffect as 'unit' | 'building' | 'global', owner = b.dataset.id!, id = newEffect(host);
    if (host === 'unit') C().units[owner].effects.push(id);
    else if (host === 'building') C().buildings[owner].effects.push(id);
    else (C().knowledge[owner].unlocks.effects ??= []).push(id);
    tab = 'effects'; sel.effects = id; filter = ''; persist('Added.'); render();
  }; });
  const eid = sel.effects;
  all('[data-cond-del]').forEach(b => { b.onclick = () => { const e = C().effects[eid!], before = effectText(C(), e); e.conditions.splice(Number(b.dataset.condDel), 1); retextIfGenerated(eid!, before); persist('Saved.'); render(); }; });
  all<HTMLSelectElement>('[data-cond-add]').forEach(sl => { sl.onchange = () => { if (!sl.value) return; const e = C().effects[eid!], before = effectText(C(), e); e.conditions.push(template<Condition>(CONDITION_TEMPLATES, sl.value)); retextIfGenerated(eid!, before); persist('Saved.'); render(); }; });
  all('[data-retext]').forEach(b => { b.onclick = () => { const e = C().effects[b.dataset.retext!]; e.text = effectText(C(), e); persist('Saved.'); render(); }; });
  // techs
  const topic = sel.techs;
  const tt = q<HTMLSelectElement>('#ed-tech-topic'); if (tt) tt.onchange = () => { if (!tt.value) return; C().techs[tt.value] = []; sel.techs = tt.value; addTechLevel(tt.value); persist('Added.'); render(); };
  all('[data-tech-add]').forEach(b => { b.onclick = () => { addTechLevel(topic!); persist('Added.'); render(); }; });
  all('[data-tech-del]').forEach(b => { b.onclick = () => { const l = C().techs[topic!]; l.splice(Number(b.dataset.techDel), 1); l.forEach((t, i) => { t.level = i; }); persist('Saved.'); render(); }; });
  all('[data-tech-topic-del]').forEach(b => { b.onclick = () => { if (confirmKey !== `techs:${topic}`) { confirmKey = `techs:${topic}`; render(); return; } confirmKey = ''; delete C().techs[topic!]; sel.techs = undefined; persist('Deleted.'); render(); }; });
  // raw JSON
  const js = q<HTMLSelectElement>('#ed-json-sec'); if (js) js.onchange = () => { jsonSection = js.value; render(); };
  const ja = q('#ed-json-apply'); if (ja) ja.onclick = () => {
    let v: unknown;
    try { v = JSON.parse(q<HTMLTextAreaElement>('#ed-json')!.value); } catch (err) { status = `Not valid JSON: ${(err as Error).message}`; render(); return; }
    if (jsonSection === '*') {
      const ns = parseCustomSet(v);
      if (typeof ns === 'string') { status = ns; render(); return; }
      ns.name = uniqueName(ns.name, sets, s); sets[cur] = ns;
    } else (C() as unknown as Record<string, unknown>)[jsonSection] = v;
    persist('Applied.'); render();
  };
}
function addTechLevel(topic: string) {
  const c = C(), list = c.techs[topic];
  const ids = new Set(Object.values(c.techs).flat().map(t => t.id));
  let n = 1; while (ids.has(`t_c${n}`)) n++;
  const [kind, id] = topic.split(':');
  const subject = kind === 'unit' ? { unit: id } : kind === 'building' ? { building: id } : kind === 'resource' ? { resource: id } : kind === 'spell' ? { spell: id } : {};
  const action: Action = kind === 'unit' ? { kind: 'improveFace', die: 'attack', amount: 1 } : kind === 'resource' ? { kind: 'produce', resource: id, amount: 1 } : kind === 'spell' ? { kind: 'empower', what: 'power' } : { kind: 'ponderPower', amount: 1, turns: 0 };
  list.push({ id: `t_c${n}`, name: `Upgrade ${list.length + 1}`, topic, level: list.length, subject, action, text: 'An upgrade.' });
}
function refreshBadge() {
  const b = deps.root.querySelector<HTMLElement>('.ed-badge');
  if (b && check) { b.className = `ed-badge ${check.broken.length ? 'bad' : check.warnings.length ? 'warn' : 'ok'}`; b.textContent = `${check.broken.length ? `${check.broken.length} broken` : 'Nothing broken'}${check.warnings.length ? ` · ${check.warnings.length} warnings` : ''}`; }
  const st = deps.root.querySelector<HTMLElement>('.ed-status');
  if (st) st.textContent = status;
}

/** The menu's view of the sets: names, and the check of one. */
export function setNames(): string[] { return loadSets().map(s => s.name); }
export function setNamed(name: string): CustomSet | undefined { return loadSets().find(s => s.name === name); }
export type { Content };
