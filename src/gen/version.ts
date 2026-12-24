// Versions of the game, for the version editor: a version is a custom set (custom.ts) copied from a ready-made mode, with
// its own units, buildings, spells, trees and painted maps. Everything here is a change to such a set, with no screen:
// each function keeps the set whole, so that nothing in it ever points at something that is gone.
import type { Action, BuildingDef, Content, Effect, KnowledgeBonus, KnowledgeDef, SettingChoice, SkillTree, SpellDef, SpellTarget, Terrain, UnitTypeDef } from '../core/types';
import { PRESETS, presetMechanics, presetTree } from '../core/presets';
import { DEFAULT_MECHANICS } from '../core/types';
import { SCIENCE_FACTOR } from '../core/mech/science';
import { mechanicAllows, describeEffect, namerOf, validateEffect } from './effects';
import { CUSTOM_FORMAT, freshId, type CustomSet } from './custom';
import { createGame, type NewGameOptions, type PlayerSetup } from './game';
import { numberOptions } from './setupOptions';
import type { PaintedMap } from './paintedMap';

// ---------------------------------------------------------------- versions

/** The modes a version can be copied from: the ones whose trees are laid out by hand, so they can be edited by hand. */
export const BASES = ['schools', 'schoolspells', 'starter'] as const;
/** The seed a mode is copied from (only names and resources of its land come from it). */
const COPY_SEED = 7;
const FOR_COPY: PlayerSetup[] = [{ isAI: true }, { isAI: true }];

export function copyMode(id: string, name: string): CustomSet {
  const p = PRESETS.find(x => x.id === id)!;
  const numbers = { ...(p.settings ?? {}) } as Record<string, SettingChoice>;
  const s = createGame({ seed: COPY_SEED, players: FOR_COPY, prebuilt: presetTree(p), mechanics: presetMechanics(p), ...numberOptions(numbers) });
  const content = structuredClone(s.content);
  content.mechanics = { ...DEFAULT_MECHANICS, ...s.settings.mechanics };
  sweepEffects(content, true);
  return { format: CUSTOM_FORMAT, version: 1, name, base: id, content, numbers, ...(s.settings.trees?.length ? { trees: structuredClone(s.settings.trees) } : {}) };
}
/** A version with nothing in it but the Settler and one empty tree. */
export function emptyVersion(name: string): CustomSet {
  const set = copyMode('schools', name), c = set.content;
  c.units = { [c.settler]: c.units[c.settler] };
  c.buildings = {}; c.knowledge = {}; c.effects = Object.fromEntries(c.units[c.settler].effects.map(e => [e, c.effects[e]])); c.techs = {};
  for (const id of ['altarNature', 'altarDeath', 'altarHoly'] as const) c.mechanics![id] = false;
  set.trees = [];
  addTree(set, 'My tree');
  return set;
}
/** What a match on this version is made with (the start menu does the same with its own numbers). */
export function versionOptions(set: CustomSet, seed: number, players: PlayerSetup[], map?: PaintedMap): NewGameOptions {
  return { seed, players, custom: set, ...numberOptions(set.numbers ?? {}), shapes: PRESETS.find(p => p.id === set.base)?.shapes, ...(map ? { map } : {}) };
}

// ---------------------------------------------------------------- trees

export const treesOf = (set: CustomSet): SkillTree[] => [
  // the Knowledge tree shows while anything is on it, or while the version has no other
  ...(Object.values(set.content.knowledge).some(k => !k.tree) || !set.trees?.length ? [{ id: '', name: 'Knowledge', mark: '☉', color: '#6b4a2b' }] : []),
  ...(set.trees ?? []),
];
export const inTree = (c: Content, tree: string) => Object.values(c.knowledge).filter(k => (k.tree ?? '') === tree && !k.partOf);
export const parentsOf = (k: KnowledgeDef) => k.sources.filter(s => s.startsWith('knowledge:')).map(s => s.slice(10));
export const childrenOf = (c: Content, id: string) => Object.values(c.knowledge).filter(k => parentsOf(k).includes(id));
/** Research is paid in the tree's power, at Science's factor over the stored cost. */
export const learnCost = (k: KnowledgeDef) => Math.round((k.cost ?? 10) * SCIENCE_FACTOR);
export const setLearnCost = (k: KnowledgeDef, n: number) => { k.cost = Math.max(2, Math.round(n)) / SCIENCE_FACTOR; };

const TREE_MARKS = ['❖', '♆', '✧', '⚘', '❂', '☀', '☾', '⚒', '♜', '☄'];
const TREE_COLORS = ['#1f5f7a', '#8a2f3a', '#6a3a7a', '#7a4a2a', '#2a6a5a', '#3a4a8a', '#9a7414', '#2f6a34'];
export { TREE_MARKS, TREE_COLORS };
export function addTree(set: CustomSet, name: string): SkillTree {
  const trees = (set.trees ??= []);
  let n = 1; while (trees.some(t => t.id === `t${n}`)) n++;
  const t: SkillTree = { id: `t${n}`, name, gather: 'Research', cityPower: 2, mark: TREE_MARKS.find(m => !trees.some(x => x.mark === m)) ?? TREE_MARKS[0], color: TREE_COLORS.find(c => !trees.some(x => x.color === c)) ?? TREE_COLORS[0] };
  trees.push(t);
  return t;
}
export function renameTree(set: CustomSet, t: SkillTree, name: string) {
  t.name = name;
  // abilities that make this tree's power name it
  for (const e of Object.values(set.content.effects)) if (e.action.kind === 'treePower' && e.action.tree === t.id) { e.action.name = name; e.name = name; e.text = powerText(e.action.amount, name); }
  refreshTexts(set);
}
export function removeTree(set: CustomSet, id: string) {
  const c = set.content;
  for (const k of inTree(c, id)) removeDiscovery(set, k.id, false);
  set.trees = set.trees?.filter(t => t.id !== id);
  // what made its power makes nothing now
  const gone = new Set(Object.values(c.effects).filter(e => e.action.kind === 'treePower' && e.action.tree === id).map(e => e.id));
  for (const x of [...Object.values(c.units), ...Object.values(c.buildings)]) x.effects = x.effects.filter(e => !gone.has(e));
  for (const e of gone) delete c.effects[e];
  const keep = (b: KnowledgeBonus) => b.tree !== id;
  for (const x of [...Object.values(c.buildings), ...Object.values(c.knowledge)]) if (x.bonuses) x.bonuses = x.bonuses.filter(keep);
  for (const s of Object.values(c.spells ?? {})) if (s.tree === id) removeSpell(set, s.id);
  refreshTexts(set);
}

/** Put a discovery's links in order: `related` follows `sources`, both ways. */
function relate(c: Content) {
  for (const k of Object.values(c.knowledge)) k.related = [...new Set([...parentsOf(k), ...childrenOf(c, k.id).map(x => x.id)])];
}
/** Is `id` learned after `from`, by any chain of links? */
export function comesAfter(c: Content, id: string, from: string, seen = new Set<string>()): boolean {
  if (seen.has(id)) return false;
  seen.add(id);
  return parentsOf(c.knowledge[id]).some(p => p === from || (!!c.knowledge[p] && comesAfter(c, p, from, seen)));
}
/** Every discovery stands to the right of what it follows, and no two on one spot. `fixed` keeps its row. */
export function settleTree(c: Content, tree: string, fixed?: string) {
  const list = inTree(c, tree), ids = new Set(list.map(k => k.id));
  for (let pass = 0; pass <= list.length; pass++) {
    let moved = false;
    for (const k of list) { const need = Math.max(0, ...parentsOf(k).filter(p => ids.has(p)).map(p => (c.knowledge[p].col ?? 0) + 1)); if ((k.col ?? 0) < need) { k.col = need; moved = true; } }
    if (!moved) break;
  }
  const taken = new Set<string>();
  for (const k of [...list].sort((a, b) => Number(b.id === fixed) - Number(a.id === fixed) || (a.row ?? 0) - (b.row ?? 0))) {
    const row = k.row ?? 0;
    let at = row;
    for (let d = 0; taken.has(`${k.col}:${at}`); d++) { const up = row - d - 1; at = up >= 0 && !taken.has(`${k.col}:${up}`) ? up : row + d + 1; }
    k.row = at; k.col ??= 0; k.tier = k.col + 1;
    taken.add(`${k.col}:${at}`);
  }
  if (c.tree) c.tree.depth = Math.min(8, Math.max(1, ...Object.values(c.knowledge).map(k => k.tier)));
}
/** Lead from one discovery to another. Returns why not, or ''. */
export function link(set: CustomSet, from: string, to: string): string {
  const c = set.content, a = c.knowledge[from], b = c.knowledge[to];
  if (from === to) return 'A discovery cannot lead to itself.';
  if ((a.tree ?? '') !== (b.tree ?? '')) return 'Both must be on the same tree.';
  if (parentsOf(b).includes(from)) return `${a.name} already leads to ${b.name}.`;
  if (comesAfter(c, from, to)) return `${a.name} already comes after ${b.name}, so it cannot also lead to it.`;
  b.sources = [...b.sources.filter(s => s !== 'everything'), `knowledge:${from}`];
  if (parentsOf(b).length > 1) b.needsAll ??= true;
  relate(c); settleTree(c, b.tree ?? '', to);
  return '';
}
export function unlink(set: CustomSet, from: string, to: string) {
  const c = set.content, b = c.knowledge[to];
  b.sources = b.sources.filter(s => s !== `knowledge:${from}`);
  if (!b.sources.length) b.sources = ['everything'];
  if (parentsOf(b).length < 2) delete b.needsAll;
  relate(c);
}
export function moveDiscovery(set: CustomSet, id: string, col: number, row: number) {
  const k = set.content.knowledge[id];
  k.col = Math.max(0, col); k.row = Math.max(0, row);
  settleTree(set.content, k.tree ?? '', id);
}
export type Gift = { unit: string } | { building: string } | { spell: string } | { freeUnit: string } | null;
export const giftOf = (k: KnowledgeDef): Gift => (k.repeatableUnit ? { freeUnit: k.repeatableUnit } : k.unlocks.unit ? { unit: k.unlocks.unit } : k.unlocks.building ? { building: k.unlocks.building } : k.unlocks.spell ? { spell: k.unlocks.spell } : null);
/** What learning it gives (besides its improvements). */
export function setGift(set: CustomSet, k: KnowledgeDef, g: Gift) {
  delete k.repeatableUnit;
  k.unlocks = { ...(k.unlocks.effects ? { effects: k.unlocks.effects } : {}) };
  k.kind = 'bonus';
  if (g && 'unit' in g) { k.unlocks.unit = g.unit; k.kind = 'unit'; delete set.content.units[g.unit].basic; }
  else if (g && 'building' in g) { k.unlocks.building = g.building; k.kind = 'building'; delete set.content.buildings[g.building].basic; }
  else if (g && 'spell' in g) {
    k.unlocks.spell = g.spell; k.kind = 'spell';
    const s = set.content.spells![g.spell];
    if (k.tree) s.tree = k.tree; else delete s.tree;
    // learned in one place only: its cost is paid in that tree's power
    for (const o of Object.values(set.content.knowledge)) if (o !== k && o.unlocks.spell === g.spell) { delete o.unlocks.spell; o.kind = 'bonus'; o.text = discoveryText(set, o); }
  } else if (g && 'freeUnit' in g) k.repeatableUnit = g.freeUnit;
  k.text = discoveryText(set, k);
}
export function addDiscovery(set: CustomSet, tree: string, name: string, at?: { col: number; row: number }): KnowledgeDef {
  const c = set.content, id = freshId(c.knowledge, 'k');
  const here = inTree(c, tree);
  const k: KnowledgeDef = {
    id, name, tier: 1, kind: 'bonus', ...(tree ? { tree } : {}), unlocks: { effects: [] }, related: [], sources: ['everything'], text: '',
    col: at?.col ?? 0, row: at?.row ?? Math.max(-1, ...here.filter(x => (x.col ?? 0) === (at?.col ?? 0)).map(x => x.row ?? 0)) + 1, cost: 30 / SCIENCE_FACTOR,
  };
  c.knowledge[id] = k;
  k.text = discoveryText(set, k);
  settleTree(c, tree, id);
  return k;
}
/** Take a discovery away; what followed it then follows what it followed (`mend`), so no branch is cut off. */
export function removeDiscovery(set: CustomSet, id: string, mend = true) {
  const c = set.content, k = c.knowledge[id];
  if (!k) return;
  const before = parentsOf(k);
  for (const child of childrenOf(c, id)) {
    child.sources = [...new Set([...child.sources.filter(s => s !== `knowledge:${id}`), ...(mend ? before.map(p => `knowledge:${p}`) : [])])];
    if (!child.sources.length) child.sources = ['everything'];
    if (parentsOf(child).length < 2) delete child.needsAll;
  }
  delete c.knowledge[id];
  delete c.techs[`knowledge:${id}`];
  for (const e of Object.values(c.effects)) e.conditions = e.conditions.filter(x => !(x.kind === 'knows' && x.knowledge === id));
  relate(c);
}

// ---------------------------------------------------------------- where a unit or a building comes from

export type Source = { from: 'start' } | { from: 'discovery'; id: string; free?: boolean } | { from: 'nowhere' };
export function sourceOf(c: Content, kind: 'unit' | 'building' | 'spell', id: string): Source {
  if (kind !== 'spell' && (kind === 'unit' ? c.units[id]?.basic || c.settler === id : c.buildings[id]?.basic)) return { from: 'start' };
  const k = Object.values(c.knowledge).find(x => x.unlocks[kind] === id || (kind === 'unit' && x.repeatableUnit === id));
  return k ? { from: 'discovery', id: k.id, ...(k.repeatableUnit === id ? { free: true } : {}) } : { from: 'nowhere' };
}
/** Any city can make it from the first turn; the discoveries that taught it teach nothing then. */
export function makeBasic(set: CustomSet, kind: 'unit' | 'building', id: string) {
  const c = set.content;
  for (const k of Object.values(c.knowledge)) if (k.unlocks[kind] === id) { delete k.unlocks[kind]; k.kind = 'bonus'; k.text = discoveryText(set, k); }
  (kind === 'unit' ? c.units : c.buildings)[id].basic = true;
}
/** Teach it on a tree: a new discovery named after it, in the first column after `after` (or at the start of the tree). */
export function teach(set: CustomSet, kind: 'unit' | 'building' | 'spell', id: string, tree: string, after?: string): KnowledgeDef {
  const c = set.content, name = (kind === 'unit' ? c.units : kind === 'building' ? c.buildings : c.spells!)[id].name;
  const old = sourceOf(c, kind, id);
  if (old.from === 'discovery') { const k = c.knowledge[old.id]; if (!k.bonuses?.length && !k.unlocks.effects?.length) removeDiscovery(set, old.id); else setGift(set, k, null); }
  const p = after ? c.knowledge[after] : undefined;
  const k = addDiscovery(set, tree, name, p ? { col: (p.col ?? 0) + 1, row: p.row ?? 0 } : undefined);
  setGift(set, k, { [kind]: id } as Gift);
  if (p) link(set, p.id, k.id);
  return k;
}

// ---------------------------------------------------------------- units

const TAGS = (u: UnitTypeDef) => { const mean = (d: { value: number }[]) => d.reduce((s, f) => s + f.value, 0) / Math.max(1, d.length); return [...(u.movement >= 4 ? ['swift'] : []), ...(mean(u.attack) > mean(u.defense) ? ['fierce'] : [])]; };
export function touchUnit(set: CustomSet, u: UnitTypeDef) {
  if (!u.canFound && !u.canWork) u.tags = [...u.tags.filter(t => t !== 'swift' && t !== 'fierce'), ...TAGS(u)];
  refreshTexts(set);
}
export function addUnit(set: CustomSet, name: string, from?: string): UnitTypeDef {
  const c = set.content, id = freshId(c.units, 'u'), seed = 9000 + Object.keys(c.units).length * 37;
  const u: UnitTypeDef = from ? { ...structuredClone(c.units[from]), id, name, sigil: seed } : {
    id, name, attack: [1, 2, 3, 4].map(value => ({ value })), defense: [1, 2, 3, 4].map(value => ({ value })), movement: 2, ponderPower: 0, canFound: false, domain: 'land',
    cost: 8, resources: {}, food: 1, tags: [], effects: [], tier: 1, sigil: seed, figure: 'sword', basic: true,
  };
  c.units[id] = u;
  u.basic = true;
  return u;
}
export function removeUnit(set: CustomSet, id: string) {
  const c = set.content;
  if (id === c.settler) return;
  for (const k of Object.values(c.knowledge)) {
    if (k.bonuses) k.bonuses = k.bonuses.map(b => (b.units ? { ...b, units: b.units.filter(u => u !== id) } : b)).filter(b => b.scope !== 'units' || b.units?.length);
    if (k.unlocks.unit === id || k.repeatableUnit === id) { if (k.bonuses?.length || k.unlocks.effects?.length) setGift(set, k, null); else removeDiscovery(set, k.id); }
  }
  for (const s of Object.values(c.spells ?? {})) if (s.action.kind === 'summon' && s.action.unit === id) removeSpell(set, s.id);
  for (const e of Object.values(c.effects)) if (e.unitType === id) dropEffect(c, e.id);
  delete c.units[id];
  delete c.techs[`unit:${id}`];
  for (const t of Object.keys(c.techs)) c.techs[t] = c.techs[t].filter(x => x.subject.unit !== id);
  refreshTexts(set);
}
function dropEffect(c: Content, id: string) {
  for (const x of [...Object.values(c.units), ...Object.values(c.buildings)]) x.effects = x.effects.filter(e => e !== id);
  for (const k of Object.values(c.knowledge)) if (k.unlocks.effects) k.unlocks.effects = k.unlocks.effects.filter(e => e !== id);
  delete c.effects[id];
}

/** One number (or choice) of an ability, a spell or an improvement. */
export interface Field { key: string; kind: 'number' | 'terrain' | 'tree' | 'unit' | 'building' | 'die' | 'land'; min?: number; max?: number; dflt: number | string }
export type Values = Record<string, number | string>;
export interface AbilityKind {
  id: string; label: string;
  /** a sentence; {key} is where a field stands */
  text: string;
  fields: Field[];
  make: (v: Values) => Pick<Effect, 'trigger' | 'target' | 'action'> & Partial<Pick<Effect, 'conditions' | 'chance'>>;
  read: (e: Effect) => Values | null;
  only?: 'land' | 'water';
}
const num = (key: string, dflt: number, min = 1, max = 9): Field => ({ key, kind: 'number', dflt, min, max });
const passive = (action: Action, target: Effect['target'] = 'self') => ({ trigger: 'passive' as const, target, action });
const plainKind = (id: string, label: string, text: string, trigger: Effect['trigger'], target: Effect['target'], action: Action, extra: Partial<AbilityKind> & { chance?: number } = {}): AbilityKind => ({
  id, label, text, fields: [], make: () => ({ trigger, target, action, ...(extra.chance ? { chance: extra.chance } : {}) }), read: e => (e.action.kind === action.kind && e.trigger === trigger && e.target === target ? {} : null), ...(extra.only ? { only: extra.only } : {}),
});
const amountKind = (id: string, label: string, text: string, field: Field, trigger: Effect['trigger'], target: Effect['target'], make: (n: number) => Action, get: (a: Action) => number | undefined, extra: Partial<AbilityKind> & { chance?: number } = {}): AbilityKind => ({
  id, label, text, fields: [field], make: v => ({ trigger, target, action: make(Number(v[field.key])), ...(extra.chance ? { chance: extra.chance } : {}) }),
  read: e => { if (e.trigger !== trigger || e.target !== target || e.conditions.length) return null; const n = get(e.action); return n === undefined ? null : { [field.key]: n }; }, ...(extra.only ? { only: extra.only } : {}),
});
/** The abilities the editor offers, each one that the game's units already know how to use. (Flying and shooting are on the unit itself.) */
export const ABILITIES: AbilityKind[] = [
  amountKind('rollAura', 'Inspires its neighbours', 'Your other units next to it get {n} more on every attack and defence roll.', num('n', 1, 1, 5), 'passive', 'adjacentFriendly', n => ({ kind: 'rollAura', amount: n }), a => (a.kind === 'rollAura' ? a.amount : undefined)),
  { id: 'power', label: 'Makes power for a tree', text: 'While it lives it makes {n} {tree} each turn.', fields: [num('n', 1), { key: 'tree', kind: 'tree', dflt: '' }],
    make: v => passive({ kind: 'treePower', tree: String(v.tree), name: '', amount: Number(v.n) }, 'owner'), read: e => (e.action.kind === 'treePower' && e.target === 'owner' ? { n: e.action.amount, tree: e.action.tree } : null) },
  { id: 'home', label: 'Fights better on one kind of land', text: 'In a fight on {land} it sets aside its {n} weakest faces.', fields: [{ key: 'land', kind: 'terrain', dflt: 'forest' }, num('n', 1, 1, 3)], only: 'land',
    make: v => ({ trigger: 'combatStart', target: 'self', conditions: [{ kind: 'terrain', terrain: v.land as Terrain }], action: { kind: 'trimLowest', amount: Number(v.n) } }),
    read: e => (e.action.kind === 'trimLowest' && e.conditions.length === 1 && e.conditions[0].kind === 'terrain' ? { land: e.conditions[0].terrain, n: e.action.amount } : null) },
  amountKind('curse', 'Curses the foe that kills it', 'When it dies in battle, every face of the dice of the foe that killed it drops by {n}, for good.', num('n', 2, 1, 6), 'combatLose', 'enemy', n => ({ kind: 'shiftFaces', amount: -n }), a => (a.kind === 'shiftFaces' && !a.die ? -a.amount : undefined)),
  plainKind('reroll', 'Lucky', 'It rolls twice in every fight and keeps the better roll.', 'combatStart', 'self', { kind: 'reroll', keep: 'best' }),
  plainKind('unlucky', 'Unsettles its foe', 'Its foe rolls twice in every fight and keeps the worse roll.', 'combatStart', 'enemy', { kind: 'reroll', keep: 'worst' }),
  plainKind('explode', 'Fury', 'When it rolls its highest face, it rolls again and adds.', 'passive', 'self', { kind: 'explode' }),
  plainKind('capture', 'Takes prisoners', 'When it wins a fight, the loser may join you instead of dying (about 1 time in 3).', 'combatStart', 'self', { kind: 'captureInstead' }, { chance: 0.35 }),
  amountKind('grow', 'Learns from winning', 'After a win its weakest Attack face may rise by {n} (about 1 time in 3).', num('n', 1, 1, 4), 'combatWin', 'self', n => ({ kind: 'improveFace', die: 'attack', amount: n }), a => (a.kind === 'improveFace' && a.die === 'attack' ? a.amount : undefined), { chance: 0.3 }),
  amountKind('charge', 'Keeps going after a win', 'After a win it can move {n} more this turn.', num('n', 1, 1, 4), 'combatWin', 'self', n => ({ kind: 'movement', amount: n, temporary: true }), a => (a.kind === 'movement' ? a.amount : undefined)),
  plainKind('escape', 'Cheats death', 'When it loses a fight it may reappear in your nearest city (about 1 time in 3, once).', 'combatLose', 'self', { kind: 'teleport' }, { chance: 0.35 }),
  plainKind('plague', 'Sickens foes next to it', 'At the start of your turn, foes next to it may get a 1 face on both dice for that turn (about 1 time in 3).', 'turnStart', 'self', { kind: 'plague' }, { chance: 0.3 }),
  plainKind('veil', 'Hidden', 'Foes see it only from right next to it.', 'passive', 'self', { kind: 'veil' }),
  plainKind('forage', 'Lives off the land', 'It eats no Food outside your own land.', 'passive', 'self', { kind: 'forage' }),
  amountKind('siege', 'Starves cities', 'Enemy cities next to it give {n} less Food.', num('n', 1, 1, 5), 'passive', 'self', n => ({ kind: 'siege', amount: n }), a => (a.kind === 'siege' ? a.amount : undefined), { only: 'land' }),
  plainKind('shore', 'Strikes ships from the shore', 'From land it can attack units on the water next to it.', 'passive', 'self', { kind: 'canAttackWater' }, { only: 'land' }),
  amountKind('carry', 'Carries units', 'It carries {n} land units; they go down with it.', num('n', 1, 1, 6), 'passive', 'self', n => ({ kind: 'carry', amount: n }), a => (a.kind === 'carry' ? a.amount : undefined), { only: 'water' }),
  plainKind('unload', 'Sets units ashore', 'It can set a unit it carries down on land next to it.', 'passive', 'self', { kind: 'unload' }, { only: 'water' }),
  plainKind('island', 'Turns into an island', 'Once, it can turn into an island where it stands, with a new city of yours on it.', 'passive', 'self', { kind: 'island' }, { only: 'water' }),
];
export const abilityOf = (e: Effect): { kind: AbilityKind; values: Values } | null => { for (const kind of ABILITIES) { const values = kind.read(e); if (values) return { kind, values }; } return null; };
/** Abilities this unit can be given: its element and the version's rules allow them, and it has none of the kind yet. */
export function abilitiesFor(set: CustomSet, u: UnitTypeDef): AbilityKind[] {
  const has = u.effects.map(id => set.content.effects[id]).filter(Boolean).map(e => abilityOf(e)?.kind.id);
  return ABILITIES.filter(a => (!a.only || a.only === (u.domain === 'water' ? 'water' : 'land')) && !has.includes(a.id) && (a.id !== 'power' || !!set.trees?.length)
    && mechanicAllows(set.content.mechanics, a.make(dflts(a.fields, set)).action.kind));
}
/** Every field at its usual value (a tree or a unit: the first the version has). */
export function dflts(fields: Field[], set: CustomSet): Values {
  const first: Partial<Record<Field['kind'], string>> = { tree: set.trees?.[0]?.id, unit: Object.values(set.content.units).find(u => !u.canFound && !u.monster)?.id, building: Object.keys(set.content.buildings)[0] };
  return Object.fromEntries(fields.map(f => [f.key, f.dflt === '' ? first[f.kind] ?? '' : f.dflt]));
}
const powerText = (n: number, tree: string) => `+${n} ${tree} each turn.`;
const LAND_WORD: Record<Terrain, string> = { plains: 'plains', forest: 'forest', hills: 'hills', mountains: 'mountains', desert: 'desert', water: 'water' };
export { LAND_WORD };
/** A sentence with its fields filled in, as plain words. */
export function sentence(set: CustomSet, text: string, fields: Field[], v: Values): string {
  const c = set.content;
  const out = text.replace(/\{(\w+)\}/g, (_, key: string) => { const f = fields.find(x => x.key === key)!; return fieldWord(set, f, v[key]); });
  void c;
  return out.replace(/\b1 land units; they go/, '1 land unit; it goes').replace(/\bits 1 weakest faces/, 'its weakest face').replace(/\b1 (turns|tiles)\b/g, (_, w: string) => `1 ${w.slice(0, -1)}`);
}
export const DIE_WORD: Record<string, string> = { attack: 'Attack die', defense: 'Defence die', both: 'Attack and Defence dice' };
export const LAND_PICK: Record<string, string> = { any: 'any tile you can see', food: 'any Food resource', plains: 'any free plains', forest: 'any free forest', hills: 'any free hills', mountains: 'any free mountains', desert: 'any free desert' };
export function fieldWord(set: CustomSet, f: Field, v: number | string): string {
  const c = set.content;
  switch (f.kind) {
    case 'number': return String(v);
    case 'terrain': return LAND_WORD[v as Terrain] ?? String(v);
    case 'tree': return set.trees?.find(t => t.id === v)?.name ?? 'Knowledge';
    case 'unit': return c.units[v]?.name ?? '(no unit)';
    case 'building': return c.buildings[v]?.name ?? '(no building)';
    case 'die': return DIE_WORD[v] ?? String(v);
    case 'land': return LAND_PICK[v] ?? String(v);
  }
}
/** The effect of an ability with these values: one shared by every unit that has just the same. */
export function abilityEffect(set: CustomSet, kind: AbilityKind, v: Values): string {
  const c = set.content, id = `ab_${kind.id}${kind.fields.map(f => `_${v[f.key]}`).join('')}`, m = kind.make(v);
  if (m.action.kind === 'treePower') m.action.name = fieldWord(set, { key: '', kind: 'tree', dflt: '' }, m.action.tree);
  c.effects[id] = { id, name: kind.label, conditions: [], chance: 1, cost: 2, ...m, text: sentence(set, kind.text, kind.fields, v) };
  return id;
}
/** Put an ability on a unit, or change the numbers of one it has (`old`). */
export function setAbility(set: CustomSet, u: UnitTypeDef, kind: AbilityKind, v: Values, old?: string) {
  const id = abilityEffect(set, kind, v), i = old ? u.effects.indexOf(old) : -1;
  if (i >= 0) u.effects[i] = id; else if (!u.effects.includes(id)) u.effects.push(id);
  sweepEffects(set.content);
  touchUnit(set, u);
}
/** How far it shoots (0: it does not), with its own die for it. */
export function setRange(set: CustomSet, u: UnitTypeDef, range: number) {
  const c = set.content;
  u.effects = u.effects.filter(e => c.effects[e]?.action.kind !== 'ranged');
  if (range > 0) {
    c.mechanics!.ranged = true;
    const id = `ab_ranged_${range}`;
    c.effects[id] = { id, name: 'Ranged', trigger: 'passive', target: 'self', conditions: [], chance: 1, cost: 3, action: { kind: 'ranged', range }, text: `It shoots at foes up to ${range} ${range === 1 ? 'tile' : 'tiles'} away instead of moving, rolling its Ranged die; the target cannot strike back.` };
    u.effects.unshift(id);
    u.shot ??= structuredClone(u.attack.length ? u.attack : [{ value: 2 }, { value: 3 }]);
  } else delete u.shot;
  sweepEffects(c); touchUnit(set, u);
}
export const rangeOf = (c: Content, u: UnitTypeDef): number => { for (const id of u.effects) { const a = c.effects[id]?.action; if (a?.kind === 'ranged') return a.range; } return 0; };
/** Where it goes: on land, on water, or over both. */
export function setElement(set: CustomSet, u: UnitTypeDef, to: 'land' | 'water' | 'air') {
  const c = set.content;
  if (to === 'air') { u.flying = true; u.domain = 'amphibious'; } else { delete u.flying; u.domain = to; }
  delete u.home;
  // an ability that means nothing there goes
  u.effects = u.effects.filter(id => { const e = c.effects[id], a = e && abilityOf(e); return e && !(a?.kind.only && a.kind.only !== (u.domain === 'water' ? 'water' : 'land')) && !validateEffect(e, 'unit', u.domain).length; });
  sweepEffects(c); touchUnit(set, u);
}
/** The editor's own effects that nothing uses any more go (`all`: any such effect, left over from the tree a mode took away). */
function sweepEffects(c: Content, all = false) {
  const used = new Set([...Object.values(c.units).flatMap(u => [...u.effects, ...[...u.attack, ...u.defense, ...(u.shot ?? [])].map(f => f.effect ?? '')]), ...Object.values(c.buildings).flatMap(b => b.effects), ...Object.values(c.knowledge).flatMap(k => k.unlocks.effects ?? [])]);
  for (const id of Object.keys(c.effects)) if ((all || id.startsWith('ab_')) && !used.has(id)) delete c.effects[id];
}

// ---------------------------------------------------------------- improvements (what a discovery or a building brings)

export interface BonusKind { id: string; label: string; text: string; fields: Field[]; for: 'discovery' | 'building' | 'both'; make: (v: Values) => Omit<KnowledgeBonus, 'text'>; read: (b: KnowledgeBonus) => Values | null }
/** Just these keys are set on it (besides its text), so a sentence never hides a part of it. */
const only = (b: KnowledgeBonus, ...keys: (keyof KnowledgeBonus)[]) => (Object.keys(b) as (keyof KnowledgeBonus)[]).every(k => k === 'text' || k === 'scope' || b[k] === undefined || keys.includes(k));
const cityBonus = (id: string, label: string, what: string, field: Field, make: (n: number) => Partial<KnowledgeBonus>, get: (b: KnowledgeBonus) => number | undefined, keys: (keyof KnowledgeBonus)[]): BonusKind[] => [
  { id: `each_${id}`, label: `Every city: ${label}`, text: `Every city of yours: ${what}.`, fields: [field], for: 'discovery', make: v => ({ scope: 'perCity', ...make(Number(v.n)) }), read: b => { const n = b.scope === 'perCity' && only(b, ...keys) ? get(b) : undefined; return n === undefined ? null : { n }; } },
  { id: `with_${id}`, label: `Cities with a certain building: ${label}`, text: `Every city with a {building}: ${what}.`, fields: [{ key: 'building', kind: 'building', dflt: '' }, field], for: 'discovery', make: v => ({ scope: 'building', building: String(v.building), ...make(Number(v.n)) }), read: b => { const n = b.scope === 'building' && b.building && only(b, 'building', ...keys) ? get(b) : undefined; return n === undefined ? null : { n, building: b.building! }; } },
  { id: `own_${id}`, label, text: `Its city: ${what}.`, fields: [field], for: 'building', make: v => ({ scope: 'building', ...make(Number(v.n)) }), read: b => { const n = only(b, 'building', ...keys) ? get(b) : undefined; return n === undefined ? null : { n }; } },
];
const unitBonus = (id: string, label: string, what: string, fields: Field[], make: (v: Values) => Partial<KnowledgeBonus>, read: (b: KnowledgeBonus) => Values | null, keys: (keyof KnowledgeBonus)[]): BonusKind => ({
  id: `unit_${id}`, label: `One kind of unit: ${label}`, text: `Every {unit} of yours: ${what}.`, fields: [{ key: 'unit', kind: 'unit', dflt: '' }, ...fields], for: 'discovery',
  make: v => ({ scope: 'units', units: [String(v.unit)], ...make(v) }), read: b => { if (b.scope !== 'units' || b.units?.length !== 1 || !only(b, 'units', 'die', ...keys)) return null; const v = read(b); return v && { unit: b.units[0], ...v }; },
});
const DIE: Field = { key: 'die', kind: 'die', dflt: 'both' };
export const BONUSES: BonusKind[] = [
  ...cityBonus('food', '+Food', '+{n} Food', num('n', 1, 1, 30), n => ({ resource: 'food', amount: n }), b => (b.resource === 'food' ? b.amount : undefined), ['resource', 'amount']),
  ...cityBonus('production', '+production', '+{n} production', num('n', 1, 1, 30), n => ({ production: n }), b => b.production, ['production']),
  ...cityBonus('raise', 'stronger defence die', '+{n} on every face of its defence die', num('n', 1, 1, 10), n => ({ raise: n }), b => b.raise, ['raise']),
  ...cityBonus('radius', 'more land', 'its land reaches {n} tiles further', num('n', 1, 1, 3), n => ({ radius: n }), b => b.radius, ['radius']),
  { id: 'each_power', label: 'Every city: +power for a tree', text: 'Every city of yours: +{n} {tree} each turn.', fields: [num('n', 1, 1, 30), { key: 'tree', kind: 'tree', dflt: '' }], for: 'discovery', make: v => ({ scope: 'perCity', tree: String(v.tree), amount: Number(v.n) }), read: b => (b.scope === 'perCity' && b.tree && b.amount && only(b, 'tree', 'amount') ? { n: b.amount, tree: b.tree } : null) },
  { id: 'with_power', label: 'Cities with a certain building: +power for a tree', text: 'Every city with a {building}: +{n} {tree} each turn.', fields: [{ key: 'building', kind: 'building', dflt: '' }, num('n', 1, 1, 30), { key: 'tree', kind: 'tree', dflt: '' }], for: 'discovery', make: v => ({ scope: 'building', building: String(v.building), tree: String(v.tree), amount: Number(v.n) }), read: b => (b.scope === 'building' && b.building && b.tree && b.amount && only(b, 'building', 'tree', 'amount') ? { building: b.building, n: b.amount, tree: b.tree } : null) },
  unitBonus('raise', 'stronger dice', '+{n} on every face of its {die}', [num('n', 1, 1, 10), DIE], v => ({ raise: Number(v.n), die: v.die as KnowledgeBonus['die'] }), b => (b.raise ? { n: b.raise, die: b.die ?? 'both' } : null), ['raise']),
  unitBonus('move', 'faster', '+{n} movement', [num('n', 1, 1, 6)], v => ({ movement: Number(v.n), die: 'both' }), b => (b.movement ? { n: b.movement } : null), ['movement']),
  unitBonus('drop', 'loses its weakest face', 'it loses the weakest face of its {die}', [DIE], v => ({ removeLowest: true, die: v.die as KnowledgeBonus['die'] }), b => (b.removeLowest ? { die: b.die ?? 'both' } : null), ['removeLowest']),
  unitBonus('face', 'gains a new face', 'it gains a {n} face on its {die}', [num('n', 6, 1, 20), DIE], v => ({ face: Number(v.n), die: v.die as KnowledgeBonus['die'] }), b => (b.face ? { n: b.face, die: b.die ?? 'both' } : null), ['face']),
];
export const bonusesFor = (set: CustomSet, host: 'discovery' | 'building') => BONUSES.filter(b => (b.for === host || b.for === 'both')
  && b.fields.every(f => dflts([f], set)[f.key] !== '' ) && (!b.id.endsWith('_food') || !!set.content.mechanics?.food));
export const bonusOf = (b: KnowledgeBonus, host: 'discovery' | 'building') => { for (const kind of BONUSES) { if (kind.for !== host) continue; const values = kind.read(b); if (values) return { kind, values }; } return null; };
export function setBonus(set: CustomSet, host: KnowledgeDef | BuildingDef, kind: BonusKind, v: Values, at?: number) {
  const made = kind.make(v) as KnowledgeBonus;
  if (kind.for === 'building') made.building = host.id;
  made.text = sentence(set, kind.text, kind.fields, v);
  const list = (host.bonuses ??= []);
  if (at === undefined) list.push(made); else list[at] = made;
  refreshTexts(set);
  if ('unlocks' in host) host.text = discoveryText(set, host);
}
export function dropBonus(set: CustomSet, host: KnowledgeDef | BuildingDef, at: number) {
  host.bonuses!.splice(at, 1);
  if (!host.bonuses!.length) delete host.bonuses;
  if ('unlocks' in host) host.text = discoveryText(set, host);
}

/** What the tree says about a discovery, from what it gives. */
export function discoveryText(set: CustomSet, k: KnowledgeDef): string {
  const c = set.content, g = giftOf(k), out: string[] = [];
  if (g && 'unit' in g) { const u = c.units[g.unit]; out.push(`Lets your ${u?.domain === 'water' ? 'coastal cities' : 'cities'} train the ${u?.name}.`, ...(u?.effects ?? []).map(e => c.effects[e]?.text ?? '')); }
  if (g && 'building' in g) { const b = c.buildings[g.building]; out.push(`Lets your cities build the ${b?.name}${b ? buildingWords(set, b, ': ') : ''}.`); }
  if (g && 'spell' in g) out.push(c.spells?.[g.spell]?.text ?? '');
  if (g && 'freeUnit' in g) out.push(`Each time you learn this, a ${c.units[g.freeUnit]?.name} joins you at one of your cities.`);
  for (const id of k.unlocks.effects ?? []) out.push(c.effects[id]?.text ?? '');
  for (const b of k.bonuses ?? []) out.push(b.text);
  return out.filter(Boolean).join(' ');
}
/** What a building does, in a few words. */
export function buildingWords(set: CustomSet, b: BuildingDef, lead = ''): string {
  const parts = [...Object.entries(b.produces).filter(([, n]) => n).map(([r, n]) => `+${n} ${r === 'food' ? 'Food' : set.content.resources[r]?.name ?? r}`),
    ...b.effects.map(e => (set.content.effects[e]?.text ?? '').replace(/\.$/, '')), ...(b.bonuses ?? []).map(x => x.text.replace(/^(Its city|Each city with [^:]+): /, '').replace(/\.$/, ''))].filter(Boolean);
  return parts.length ? lead + parts.join(', ') : '';
}
/** Names and numbers changed: every sentence the editor wrote is written again. Sentences written by hand stay. */
export function refreshTexts(set: CustomSet) {
  const c = set.content;
  for (const id of Object.keys(c.effects)) if (id.startsWith('ab_')) { const a = abilityOf(c.effects[id]); if (a) c.effects[id].text = sentence(set, a.kind.text, a.kind.fields, a.values); }
  for (const s of Object.values(c.spells ?? {})) if (s.id.startsWith('sp_')) s.text = spellText(set, s);
  for (const x of [...Object.values(c.knowledge), ...Object.values(c.buildings)]) for (const b of x.bonuses ?? []) { const r = bonusOf(b, 'unlocks' in x ? 'discovery' : 'building'); if (r && b.text === lastText.get(b)) b.text = sentence(set, r.kind.text, r.kind.fields, r.values); lastText.set(b, b.text); }
  for (const k of Object.values(c.knowledge)) if (k.id.startsWith('k_')) k.text = discoveryText(set, k);
}
const lastText = new WeakMap<KnowledgeBonus, string>();

// ---------------------------------------------------------------- buildings

export function addBuilding(set: CustomSet, name: string): BuildingDef {
  const c = set.content, id = freshId(c.buildings, 'b');
  return c.buildings[id] = { id, name, cost: 10, resources: {}, produces: {}, ponderPower: 0, effects: [], tier: 1, glyph: 9000 + Object.keys(c.buildings).length * 41, basic: true };
}
export function removeBuilding(set: CustomSet, id: string) {
  const c = set.content;
  for (const k of Object.values(c.knowledge)) {
    if (k.bonuses) k.bonuses = k.bonuses.filter(b => b.building !== id);
    if (k.unlocks.building === id) { if (k.bonuses?.length || k.unlocks.effects?.length) setGift(set, k, null); else removeDiscovery(set, k.id); }
  }
  delete c.buildings[id];
  delete c.techs[`building:${id}`];
  for (const t of Object.keys(c.techs)) c.techs[t] = c.techs[t].filter(x => x.subject.building !== id);
  refreshTexts(set);
}
/** The power a building makes for each tree, as one line a tree. */
export const powerOf = (c: Content, b: BuildingDef): { tree: string; n: number; id: string }[] => b.effects.flatMap(id => { const a = c.effects[id]?.action; return a?.kind === 'treePower' ? [{ tree: a.tree, n: a.amount, id }] : []; });
export function setPower(set: CustomSet, b: BuildingDef, tree: string, n: number, old?: string) {
  const c = set.content, name = set.trees?.find(t => t.id === tree)?.name ?? tree;
  if (old) b.effects = b.effects.filter(e => e !== old);
  if (n > 0) {
    const id = `ab_make_${tree}_${n}`;
    c.effects[id] = { id, name, trigger: 'passive', target: 'thisCity', conditions: [], chance: 1, cost: 1.4 * n, action: { kind: 'treePower', tree, name, amount: n }, text: powerText(n, name) };
    b.effects = [...b.effects.filter(e => !(c.effects[e]?.action.kind === 'treePower' && (c.effects[e].action as { tree: string }).tree === tree)), id];
  }
  sweepEffects(c); refreshTexts(set);
}

// ---------------------------------------------------------------- spells

export interface SpellKind {
  id: string; target: SpellTarget; label: string; text: string; fields: Field[];
  /** it can also reach units around its target */
  reach?: boolean;
  make: (v: Values) => { action: Action; land?: SpellDef['land'] };
  read: (s: SpellDef) => Values | null;
  needs?: 'food' | 'fog';
}
const T = num('t', 5, 1, 30);
export const AIMS: [SpellTarget, string, string][] = [
  ['ownUnit', 'one of your units', 'Cast on one of your units'], ['foeUnit', 'an enemy unit', 'Cast on an enemy unit you can see'], ['army', 'your whole army', 'Cast on every unit of yours'],
  ['ownCity', 'one of your cities', 'Cast on one of your cities'], ['foeCity', 'an enemy city', 'Cast on an enemy city you can see'], ['realm', 'your whole realm', 'Cast on your realm'], ['tile', 'a tile of the map', 'Cast on'],
];
const simple = (id: string, target: SpellTarget, label: string, text: string, action: Action, extra: Partial<SpellKind> = {}): SpellKind => ({ id, target, label, text, fields: [], make: () => ({ action }), read: s => (s.target === target && s.action.kind === action.kind ? {} : null), ...extra });
const withN = (id: string, target: SpellTarget, label: string, text: string, fields: Field[], make: (v: Values) => Action, read: (a: Action) => Values | null, extra: Partial<SpellKind> = {}): SpellKind => ({ id, target, label, text, fields, make: v => ({ action: make(v) }), read: s => (s.target === target ? read(s.action) : null), ...extra });
const N = (d = 1, max = 20) => num('n', d, 1, max);
/** Every spell the editor can write: a target and what happens to it. Each is one the game already knows how to cast. */
export const SPELLS: SpellKind[] = [
  withN('strengthen', 'ownUnit', 'Stronger die', '+{n} on every face of its {die} for {t} turns', [N(), { key: 'die', kind: 'die', dflt: 'attack' }, T], v => ({ kind: 'shiftFaces', amount: Number(v.n), turns: Number(v.t), ...(v.die === 'both' ? {} : { die: v.die as 'attack' }) }), a => (a.kind === 'shiftFaces' && a.turns ? { n: a.amount, die: a.die ?? 'both', t: a.turns } : null), { reach: true }),
  withN('haste', 'ownUnit', 'Moves further', 'it can move {n} further this turn', [N(2, 10)], v => ({ kind: 'movement', amount: Number(v.n), temporary: true }), a => (a.kind === 'movement' ? { n: a.amount } : null), { reach: true }),
  simple('ward', 'ownUnit', 'Survives a defeat', 'it survives the next fight it loses', { kind: 'shield' }, { reach: true }),
  simple('recall', 'ownUnit', 'Comes home', 'it returns to your nearest city at once', { kind: 'teleport' }),
  simple('slay', 'foeUnit', 'Destroyed', 'it is destroyed', { kind: 'slay' }, { reach: true }),
  withN('bolt', 'foeUnit', 'Struck by a bolt', 'a bolt rolls 1 to {n} against its Defence die, and a higher roll destroys it', [N(8, 40)], v => ({ kind: 'smite', power: Number(v.n) }), a => (a.kind === 'smite' ? { n: a.power } : null), { reach: true }),
  withN('wither', 'foeUnit', 'Weakened for good', 'every face of its Attack and Defence dice drops by {n}, for good', [N(1, 10)], v => ({ kind: 'shiftFaces', amount: -Number(v.n) }), a => (a.kind === 'shiftFaces' && a.amount < 0 && !a.die ? { n: -a.amount } : null), { reach: true }),
  withN('blind', 'foeUnit', 'Blinded', 'it sees only its own tile for {t} turns', [num('t', 3, 1, 20)], v => ({ kind: 'blind', turns: Number(v.t) }), a => (a.kind === 'blind' ? { t: a.turns } : null), { reach: true, needs: 'fog' }),
  withN('march', 'army', 'Moves further', 'each can move {n} further this turn', [N(1, 10)], v => ({ kind: 'movement', amount: Number(v.n), temporary: true }), a => (a.kind === 'movement' ? { n: a.amount } : null)),
  simple('wardAll', 'army', 'Survives a defeat', 'each survives the next fight it loses', { kind: 'shield' }),
  withN('wall', 'ownCity', 'Stronger defence', '+{n} on every face of its defence die for {t} turns', [N(3), T], v => ({ kind: 'cityWard', amount: Number(v.n), turns: Number(v.t) }), a => (a.kind === 'cityWard' ? { n: a.amount, t: a.turns } : null)),
  withN('famine', 'foeCity', 'Famine', 'its realm loses {n} Food for {t} turns', [N(4, 50), T], v => ({ kind: 'spoil', amount: Number(v.n), turns: Number(v.t) }), a => (a.kind === 'spoil' ? { n: a.amount, t: a.turns } : null), { needs: 'food' }),
  withN('feast', 'realm', 'Food', '+{n} Food for {t} turns', [N(10, 100), T], v => ({ kind: 'harvest', amount: Number(v.n), turns: Number(v.t) }), a => (a.kind === 'harvest' ? { n: a.amount, t: a.turns } : null), { needs: 'food' }),
  withN('bless', 'realm', 'Bless everyone', 'every unit and city you have gets +{n} on every face of all its dice for {t} turns', [N(1, 10), T], v => ({ kind: 'blessAll', amount: Number(v.n), turns: Number(v.t) }), a => (a.kind === 'blessAll' ? { n: a.amount, t: a.turns } : null)),
  withN('curse', 'realm', 'Curse every enemy', 'every enemy unit on the map gets -{n} on every face of its Defence die for {t} turns', [N(1, 10), T], v => ({ kind: 'curseFoes', amount: Number(v.n), turns: Number(v.t) }), a => (a.kind === 'curseFoes' ? { n: a.amount, t: a.turns } : null)),
  { id: 'summon', target: 'tile', label: 'Call a unit', text: 'a {unit} appears there and is yours for good', fields: [{ key: 'land', kind: 'land', dflt: 'any' }, { key: 'unit', kind: 'unit', dflt: '' }],
    make: v => ({ action: { kind: 'summon', turns: 0, unit: String(v.unit) }, ...(v.land === 'any' ? {} : { land: v.land as Terrain }) }), read: s => (s.target === 'tile' && s.action.kind === 'summon' && s.action.unit && !s.action.turns && !s.action.to ? { land: s.land ?? 'any', unit: s.action.unit } : null) },
  { id: 'summonFor', target: 'tile', label: 'Call a unit for a while', text: 'a {unit} appears there and is yours for {t} turns', fields: [{ key: 'land', kind: 'land', dflt: 'any' }, { key: 'unit', kind: 'unit', dflt: '' }, T],
    make: v => ({ action: { kind: 'summon', turns: Number(v.t), unit: String(v.unit) }, ...(v.land === 'any' ? {} : { land: v.land as Terrain }) }), read: s => (s.target === 'tile' && s.action.kind === 'summon' && s.action.unit && s.action.turns && !s.action.to ? { land: s.land ?? 'any', unit: s.action.unit, t: s.action.turns } : null) },
  { id: 'summonTo', target: 'tile', label: 'Turn land into a unit', text: 'the land there becomes {to} and a {unit} appears, yours for good', fields: [{ key: 'land', kind: 'land', dflt: 'forest' }, { key: 'to', kind: 'terrain', dflt: 'plains' }, { key: 'unit', kind: 'unit', dflt: '' }],
    make: v => ({ action: { kind: 'summon', turns: 0, unit: String(v.unit), to: v.to as Terrain }, ...(v.land === 'any' ? {} : { land: v.land as Terrain }) }), read: s => (s.target === 'tile' && s.action.kind === 'summon' && s.action.unit && s.action.to && !s.action.turns ? { land: s.land ?? 'any', unit: s.action.unit, to: s.action.to } : null) },
  { id: 'reshape', target: 'tile', label: 'Change the land', text: 'it becomes {to}', fields: [{ key: 'land', kind: 'land', dflt: 'any' }, { key: 'to', kind: 'terrain', dflt: 'forest' }],
    make: v => ({ action: { kind: 'razeTerrain', to: v.to as Terrain }, ...(v.land === 'any' ? {} : { land: v.land as Terrain }) }), read: s => (s.target === 'tile' && s.action.kind === 'razeTerrain' ? { land: s.land ?? 'any', to: s.action.to } : null) },
  { id: 'spoilFood', target: 'tile', label: 'Destroy a Food resource', text: 'it is destroyed for good', fields: [], needs: 'food', make: () => ({ action: { kind: 'spoilFood' }, land: 'food' }), read: s => (s.action.kind === 'spoilFood' ? {} : null) },
  { id: 'fog', target: 'tile', label: 'Fog', text: 'fog hides the land around it from your foes for {t} turns', fields: [T], needs: 'fog', make: v => ({ action: { kind: 'fog', turns: Number(v.t), radius: 1 } }), read: s => (s.action.kind === 'fog' ? { t: s.action.turns } : null) },
];
export const spellKindsFor = (set: CustomSet, target?: SpellTarget) => SPELLS.filter(k => (!target || k.target === target) && (!k.needs || !!set.content.mechanics?.[k.needs]));
export const spellKindOf = (s: SpellDef): { kind: SpellKind; values: Values } | null => { for (const kind of SPELLS) { const values = kind.read(s); if (values) return { kind, values }; } return null; };
/** "Cast on one of your units: +1 on every face of its Attack die for 5 turns." */
export function spellText(set: CustomSet, s: SpellDef): string {
  const r = spellKindOf(s);
  if (!r) return s.text;
  const aim = s.target === 'tile' ? `Cast on ${s.land ? LAND_PICK[s.land] + (s.land === 'food' ? '' : ' you have explored') : LAND_PICK.any}` : AIMS.find(a => a[0] === s.target)![2];
  return `${aim}${s.radius ? `, and every such unit within ${s.radius} ${s.radius === 1 ? 'tile' : 'tiles'} of it` : ''}: ${sentence(set, r.kind.text, r.kind.fields, r.values)}.`;
}
export function setSpell(set: CustomSet, s: SpellDef, kind: SpellKind, v: Values) {
  const m = kind.make(v);
  s.target = kind.target; s.action = m.action;
  if (m.land) s.land = m.land; else delete s.land;
  if (!kind.reach) s.radius = 0;
  s.text = spellText(set, s);
  refreshTexts(set); spellNodes(set, s);
}
const spellNodes = (set: CustomSet, s: SpellDef) => { for (const k of Object.values(set.content.knowledge)) if (k.unlocks.spell === s.id) k.text = discoveryText(set, k); };
export function addSpell(set: CustomSet, name: string, tree: string): SpellDef {
  const c = set.content;
  c.mechanics!.spells = true;
  const id = freshId(c.spells ??= {}, 'sp');
  const s: SpellDef = { id, name, tier: 1, target: 'ownUnit', ...(tree ? { tree } : {}), action: { kind: 'shiftFaces', amount: 1, die: 'attack', turns: 5 }, cost: {}, ...(tree ? { treeCost: 20 } : {}), cooldown: 1, radius: 0, text: '' };
  c.spells[id] = s;
  s.text = spellText(set, s);
  teach(set, 'spell', id, tree);
  return s;
}
export function removeSpell(set: CustomSet, id: string) {
  const c = set.content;
  for (const k of Object.values(c.knowledge)) if (k.unlocks.spell === id) { if (k.bonuses?.length || k.unlocks.effects?.length) setGift(set, k, null); else removeDiscovery(set, k.id); }
  delete c.spells?.[id];
  delete c.techs[`spell:${id}`];
  for (const t of Object.keys(c.techs)) c.techs[t] = c.techs[t].filter(x => x.subject.spell !== id);
}

/** Things worth fixing before playing, in plain words, each with where to go. */
export interface Hint { text: string; go: { tab: 'units' | 'buildings' | 'trees' | 'spells' | 'maps'; id?: string } }
export function hints(set: CustomSet): Hint[] {
  const c = set.content, out: Hint[] = [];
  const nowhere = (kind: 'unit' | 'building' | 'spell', x: { id: string; name: string }) => sourceOf(c, kind, x.id).from === 'nowhere' && !(kind === 'unit' && Object.values(c.spells ?? {}).some(s => s.action.kind === 'summon' && s.action.unit === x.id));
  for (const u of Object.values(c.units)) if (!u.monster && !u.canWork && !u.religious && nowhere('unit', u)) out.push({ text: `Nobody can get the ${u.name} yet: choose where it comes from.`, go: { tab: 'units', id: u.id } });
  for (const b of Object.values(c.buildings)) if (!b.natural && nowhere('building', b)) out.push({ text: `Nobody can build the ${b.name} yet: choose where it comes from.`, go: { tab: 'buildings', id: b.id } });
  for (const s of Object.values(c.spells ?? {})) if (nowhere('spell', s)) out.push({ text: `Nobody can learn ${s.name} yet: put it on a tree.`, go: { tab: 'spells', id: s.id } });
  for (const k of Object.values(c.knowledge)) if (!giftOf(k) && !k.bonuses?.length && !k.unlocks.effects?.length && !k.unlocks.resource && !k.unlocks.work) out.push({ text: `${k.name} gives nothing yet: choose what it teaches.`, go: { tab: 'trees', id: k.id } });
  for (const t of set.trees ?? []) {
    const makes = (t.cityPower ?? 0) > 0 || Object.values(c.buildings).some(b => b.basic && powerOf(c, b).some(p => p.tree === t.id)) || Object.values(c.units).some(u => u.basic && u.effects.some(e => { const a = c.effects[e]?.action; return a?.kind === 'treePower' && a.tree === t.id; }));
    if (!makes && inTree(c, t.id).length) out.push({ text: `Nothing makes ${t.name} at the start, so its tree cannot be researched: let every city make some, or a building from the start.`, go: { tab: 'trees' } });
  }
  return out;
}
export { describeEffect, namerOf };
