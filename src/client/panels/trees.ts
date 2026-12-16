// The client: the start menu's skill trees. The Knowledge tree (with its Prebuilt skills list) and every other tree,
// each with its resource, gathering, shape, city yield, rules and usable effects; trees are added and removed here.
import { PREBUILT_SKILLS, TREE_BLUEPRINTS, blueprintOf, skillOf } from '../../core/trees';
import { type CityYield, type FxKind, type SettingChoice, type SkillTreeSetup, type ToggleChoice, isChoice } from '../../core/types';
import { cleanTreeSetups } from '../../gen/game';
import { esc } from '../cards';
import { setPrebuilt, settingRow, toggleRow, toggles, TOGGLE_KEY } from '../menu';
import { SETTINGS } from '../options';
import { ui } from '../state';

export const TREES_KEY = 'blackswan.trees';
/** The trees besides Knowledge, as set on the menu (remembered). The first time, the Culture and Magic switches decide. */
let list: SkillTreeSetup[] | undefined;
export function treeSetups(): SkillTreeSetup[] {
  if (list) return list;
  try { const saved = cleanTreeSetups(JSON.parse(localStorage.getItem(TREES_KEY) ?? 'null')); if (saved) return (list = saved); } catch { /* from the switches */ }
  list = [];
  for (const [base, id] of [['culture', 'cultureTree'], ['magic', 'magicTree']] as const) if (toggles[id] !== false) list.push({ base, ...(toggles[id] === 'random' ? { inPlay: 'random' as const } : {}) });
  return list;
}
export const saveTrees = () => localStorage.setItem(TREES_KEY, JSON.stringify(treeSetups()));
export function setTrees(l: SkillTreeSetup[]) { list = structuredClone(l); saveTrees(); }

// ---------------------------------------------------------------- Prebuilt skills (the Knowledge tree's list)
interface Entry { id: string; name: string; blurb: string }
function knowledgeEntries(): Entry[] {
  return [
    { id: 'generated', name: 'Generated', blurb: 'A new tree every match, made from the seed (the standard).' },
    ...TREE_BLUEPRINTS.map(b => ({ id: b.id, name: b.name, blurb: `${b.blurb} ${b.depth} tiers, breadth ×${b.breadth}.` })),
    ...PREBUILT_SKILLS.map(s => ({ id: s.id, name: s.name, blurb: s.blurb })),
    { id: 'any', name: 'Random', blurb: 'Any of these, chosen when the match starts.' },
  ];
}
/** The Knowledge tree's entry as the menu stands (older menus kept the Civ options as switches). */
function knowledgeNow(): string {
  if (ui.prebuilt === 'random') return 'any';
  if (skillOf(ui.prebuilt) || ui.prebuilt === 'any') return ui.prebuilt;
  if (toggles.civTech === true) return toggles.civTree === true ? 'civ5' : toggles.civ6Tree === true ? 'civ6' : ui.prebuilt === 'generated' || !ui.prebuilt ? 'civ5costs' : ui.prebuilt;
  return blueprintOf(ui.prebuilt) ? ui.prebuilt : 'generated';
}
function pickKnowledge(id: string) {
  const sk = skillOf(id);
  // the list stands for the Civ options: they follow the entry chosen
  Object.assign(toggles, { civTech: false, civTree: false, civ6Tree: false, starterTree: false, schoolTrees: false }, sk ? { ...sk.mechanics, openTree: true, science: true } : {});
  localStorage.setItem(TOGGLE_KEY, JSON.stringify(toggles));
  setPrebuilt(id);
}
/** The Culture tree's list: generated, or Civ 6's civics. */
const CULTURE_ENTRIES: Entry[] = [
  { id: 'generated', name: 'Generated', blurb: 'A Culture tree generated like the Knowledge tree.' },
  { id: 'civ6Civics', name: 'Civ 6 civics', blurb: 'Civilization VI\'s 61 civics in their places, with their prerequisites and culture costs, under names of our own. Needs a Civ 5 or Civ 6 tech tree or Civ 5 tech costs.' },
  { id: 'random', name: 'Random', blurb: 'Either, chosen when the match starts.' },
];
const cultureNow = () => (toggles.civ6Civics === true ? 'civ6Civics' : toggles.civ6Civics === 'random' ? 'random' : 'generated');
function pickCulture(id: string) {
  toggles.civ6Civics = id === 'civ6Civics' ? true : id === 'random' ? 'random' : false;
  localStorage.setItem(TOGGLE_KEY, JSON.stringify(toggles));
}
/** A list you can open or type in to find an entry. */
function combo(key: string, entries: Entry[], now: string, disabled = false): string {
  const cur = entries.find(e => e.id === now) ?? entries[0];
  return `<div class="setting ${disabled ? 'disabled-setting' : ''}"><div class="setting-head"><span class="setting-title">Prebuilt skills</span><span class="setting-help">A tree made by the match, or ready-made data: open the list or type to find one.</span></div>
    <input class="ink combo" list="dl-${key}" data-combo="${key}" value="${esc(cur.name)}" aria-label="Prebuilt skills" autocomplete="off" />
    <datalist id="dl-${key}">${entries.map(e => `<option value="${esc(e.name)}"></option>`).join('')}</datalist>
    <div class="setting-now">${esc(cur.name)}: ${esc(cur.blurb)}</div></div>`;
}

// ---------------------------------------------------------------- one tree's settings
const RULES: { k: 'strictOrder' | 'openTree' | 'science' | 'boosts'; title: string; on: string; off: string }[] = [
  { k: 'strictOrder', title: 'Learn in order', on: 'On', off: 'Off' },
  { k: 'openTree', title: 'Visible tree', on: 'On', off: 'Off' },
  { k: 'science', title: 'Discovery', on: 'Science', off: 'Pondering' },
  { k: 'boosts', title: 'Eurekas', on: 'On', off: 'Off' },
];
const YIELDS: { v: CityYield | 'random'; label: string; tip: string }[] = [
  { v: 'small', label: 'Small', tip: 'an eighth of a first-tier discovery\'s cost' },
  { v: 'mid', label: 'Mid', tip: 'a quarter of a first-tier discovery\'s cost' },
  { v: 'lot', label: 'A lot', tip: 'half a first-tier discovery\'s cost' },
  { v: 'random', label: 'Random', tip: 'one of the three' },
];
const chip = (i: number, field: string, v: unknown, label: string, on: boolean, tip = '') =>
  `<button class="chip-opt ${on ? 'on' : ''}" data-tree="${i}" data-field="${field}" data-v='${esc(JSON.stringify(v ?? null))}' ${tip ? `title="${esc(tip)}"` : ''}>${esc(label)}</button>`;
const row = (title: string, help: string, chips: string, now = '') =>
  `<div class="setting"><div class="setting-head"><span class="setting-title">${esc(title)}</span>${help ? `<span class="setting-help">${esc(help)}</span>` : ''}</div><div class="chips">${chips}</div>${now ? `<div class="setting-now">${esc(now)}</div>` : ''}</div>`;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
function shapeRow(i: number, t: SkillTreeSetup, k: 'depth' | 'breadth'): string {
  const d = SETTINGS[k], c = t[k];
  const exact = typeof c === 'number' && !d.presets.some(p => same(p.value, c));
  const val = typeof c === 'number' ? c : Array.isArray(c) ? c[0] : d.full[0];
  const now = c === undefined ? 'As the Knowledge tree.' : c === 'random' ? `Random: anywhere in ${d.range(d.full[0], d.full[1])}.` : Array.isArray(c) ? `Rolled in ${d.range(c[0], c[1])} when the match starts.` : `Exactly ${d.fmt(c)}.`;
  return `<div class="setting"><div class="setting-head"><span class="setting-title">${d.title}</span></div><div class="chips">${chip(i, k, null, 'As Knowledge', c === undefined)}${d.presets.map(p => chip(i, k, p.value, p.label, same(p.value, c), p.tip)).join('')}${chip(i, k, 'random', 'Random', c === 'random')}
    <label class="chip-opt exact ${exact ? 'on' : ''}">Exact <input type="number" data-tree-exact="${i}" data-field="${k}" min="${d.full[0]}" max="${d.full[1]}" step="${d.step}" value="${val}" /></label></div><div class="setting-now">${esc(now)}</div></div>`;
}
function treeCard(t: SkillTreeSetup, i: number): string {
  const kind = t.base === 'culture' ? 'Culture tree' : t.base === 'magic' ? 'Magic tree' : 'New tree';
  const name = t.name ?? (t.base === 'culture' ? 'Culture' : t.base === 'magic' ? 'Magic' : '');
  const tog = (field: string, c: ToggleChoice | undefined, on = 'On', off = 'Off', like = true) =>
    `${like ? chip(i, field, null, 'As Knowledge', c === undefined) : ''}${chip(i, field, true, on, c === true)}${chip(i, field, false, off, c === false)}${chip(i, field, 'random', 'Random', c === 'random')}`;
  return `<div class="tree-card">
    <div class="tree-card-head"><b>${esc(kind)}</b><button class="ink-btn small" data-tree-del="${i}" aria-label="Remove this tree">Remove</button></div>
    <div class="tree-names">
      <label>Resource name <input class="ink" data-tree-text="${i}" data-field="name" value="${esc(name)}" placeholder="${t.base ? esc(name) : 'Lore'}" maxlength="24" /></label>
      <label>Gathering name <input class="ink" data-tree-text="${i}" data-field="gather" value="${esc(t.gather ?? '')}" placeholder="${t.base ? 'Pondering' : 'Study'}" maxlength="24" /></label>
    </div>
    ${row('In play', 'On, or left to chance when the match starts.', `${chip(i, 'inPlay', true, 'On', t.inPlay !== 'random')}${chip(i, 'inPlay', 'random', 'Random', t.inPlay === 'random')}`)}
    ${t.base === 'culture' ? combo('culture', CULTURE_ENTRIES, cultureNow()) : ''}
    ${shapeRow(i, t, 'depth')}${shapeRow(i, t, 'breadth')}
    ${row('Cities give per turn', 'How much of this tree\'s resource every city makes, measured against what a first-tier discovery costs (buildings, units and abilities that make it add more).', `${chip(i, 'cityYield', null, t.base ? 'As now (1)' : 'Like Knowledge (1)', t.cityYield === undefined)}${YIELDS.map(y => chip(i, 'cityYield', y.v, y.label, t.cityYield === y.v, y.tip)).join('')}`)}
    ${RULES.map(r => row(r.title, '', tog(r.k, t[r.k], r.on, r.off))).join('')}
    ${row('Usable effects', 'A spellbook of this tree\'s own: spells learned in this tree and cast for resources.', tog('spells', t.spells, 'On', 'Off', false))}
    ${fxRow(i, t)}
    ${t.spells !== undefined && t.spells !== false ? `<div class="tree-names"><label>Spellbook name <input class="ink" data-tree-text="${i}" data-field="spellbook" value="${esc(t.spellbook ?? '')}" placeholder="${esc(`${name || 'Lore'} book`)}" maxlength="24" /></label></div>` : ''}
  </div>`;
}

/** Spell effects (a look only): how this tree's spells and units look when they act on the map. */
const FX_LABELS: [FxKind | '', string][] = [['', 'Plain'], ['rays', 'Light rays'], ['smoke', 'Smoke'], ['petals', 'Petals'], ['sparks', 'Sparks']];
function fxRow(i: number, t: SkillTreeSetup): string {
  const k = t.fx?.kind ?? '';
  const chips = FX_LABELS.map(([v, label]) => `<button class="chip-opt ${k === v ? 'on' : ''}" data-tree-fx="${i}" data-v="${v}">${label}</button>`).join('');
  const colour = k ? `<label class="chip-opt exact">Colour <input type="color" data-tree-fx-color="${i}" value="${esc(t.fx?.color ?? '#3b5f9a')}" /></label>` : '';
  return row('Spell effect look', 'With the Spell effects look on: how this tree\'s spells and the units it unlocks look when they act on the map. Plain: ink-blue sparks. Only the look changes.', chips + colour);
}

/** The menu's Skill trees section. */
export function skillTreesSection(): string {
  const know = knowledgeNow(), sk = skillOf(know), bp = blueprintOf(know);
  const has = (b: string) => treeSetups().some(t => t.base === b);
  return `<section class="menu-sec"><h2>Skill trees</h2>
    <div class="setting-help">The Knowledge tree is always in play. Add more trees, each with its own resource and rules; a tree's setting left "As Knowledge" follows the Knowledge tree.</div>
    <div class="tree-card know">
      <div class="tree-card-head"><b>Knowledge tree</b></div>
      <div class="${ui.customChoice ? 'disabled-setting' : ''}">${combo('knowledge', knowledgeEntries(), know)}</div>
      <div class="${bp || sk?.tree || ui.customChoice ? 'disabled-setting' : ''}">${settingRow('depth')}${settingRow('breadth')}</div>
      ${toggleRow('seaTurtle')}
      ${toggleRow('evenEras')}${toggleRow('bundles')}${toggleRow('strictOrder')}${toggleRow('openTree')}${toggleRow('science')}${toggleRow('boosts')}${toggleRow('spells')}
      ${toggleRow('civTechYields')}${toggleRow('civEmbark')}${toggleRow('civRoads')}${toggleRow('civWorkerActions')}
    </div>
    <div class="${ui.customChoice ? 'disabled-setting' : ''}">${treeSetups().map(treeCard).join('')}</div>
    <div class="chips"><button class="ink-btn small" data-tree-add="new">+ Add skill tree</button>${has('culture') ? '' : '<button class="ink-btn small" data-tree-add="culture">+ Culture tree</button>'}${has('magic') ? '' : '<button class="ink-btn small" data-tree-add="magic">+ Magic tree</button>'}</div>
  </section>`;
}
export function wireSkillTrees(root: HTMLElement, draw: () => void) {
  // (a text field's change can fire while the menu is being redrawn, as it loses focus: redraw after that)
  const later = () => setTimeout(draw, 0), redraw = draw;
  root.querySelectorAll<HTMLInputElement>('[data-combo]').forEach(inp => {
    const entries = inp.dataset.combo === 'knowledge' ? knowledgeEntries() : CULTURE_ENTRIES;
    inp.onfocus = () => inp.select();
    inp.onchange = () => {
      const q = inp.value.trim().toLowerCase();
      const e = entries.find(x => x.name.toLowerCase() === q) ?? entries.find(x => x.name.toLowerCase().includes(q));
      if (e) (inp.dataset.combo === 'knowledge' ? pickKnowledge : pickCulture)(e.id);
      later();
    };
  });
  root.querySelectorAll<HTMLButtonElement>('[data-tree]').forEach(b => { b.onclick = () => {
    const t = treeSetups()[Number(b.dataset.tree)] as Record<string, unknown>, v = JSON.parse(b.dataset.v!);
    if (v === null || (b.dataset.field === 'inPlay' && v === true)) delete t[b.dataset.field!]; else t[b.dataset.field!] = v;
    saveTrees(); redraw();
  }; });
  root.querySelectorAll<HTMLInputElement>('[data-tree-text]').forEach(inp => { inp.onchange = () => {
    const t = treeSetups()[Number(inp.dataset.treeText)] as Record<string, unknown>, v = inp.value.trim();
    if (v) t[inp.dataset.field!] = v; else delete t[inp.dataset.field!];
    saveTrees(); later();
  }; });
  root.querySelectorAll<HTMLInputElement>('[data-tree-exact]').forEach(inp => { inp.onchange = () => {
    const k = inp.dataset.field as 'depth' | 'breadth', d = SETTINGS[k], n = Number(inp.value);
    if (!Number.isFinite(n) || inp.value === '') return;
    const v: SettingChoice = Math.round(Math.round(Math.min(d.full[1], Math.max(d.full[0], n)) / d.step) * d.step * 100) / 100;
    if (isChoice(v)) treeSetups()[Number(inp.dataset.treeExact)][k] = v;
    saveTrees(); later();
  }; });
  root.querySelectorAll<HTMLButtonElement>('[data-tree-fx]').forEach(b => { b.onclick = () => {
    const t = treeSetups()[Number(b.dataset.treeFx)], v = b.dataset.v as FxKind | '';
    if (!v) delete t.fx; else t.fx = { ...(t.fx ?? {}), kind: v };
    saveTrees(); redraw();
  }; });
  root.querySelectorAll<HTMLInputElement>('[data-tree-fx-color]').forEach(inp => { inp.onchange = () => {
    const t = treeSetups()[Number(inp.dataset.treeFxColor)];
    if (t.fx && /^#[0-9a-fA-F]{6}$/.test(inp.value)) t.fx.color = inp.value;
    saveTrees(); later();
  }; });
  root.querySelectorAll<HTMLButtonElement>('[data-tree-del]').forEach(b => { b.onclick = () => { treeSetups().splice(Number(b.dataset.treeDel), 1); saveTrees(); redraw(); }; });
  root.querySelectorAll<HTMLButtonElement>('[data-tree-add]').forEach(b => { b.onclick = () => {
    const a = b.dataset.treeAdd!;
    treeSetups().push(a === 'culture' || a === 'magic' ? { base: a } : { name: `Lore ${treeSetups().filter(t => !t.base).length + 1}`, gather: 'Study' });
    saveTrees(); redraw();
  }; });
}
