// Custom content sets: hand-made (or hand-edited) content for testing the engine under particular rules.
// A set is a whole Content (knowledge tree, units and their dice, abilities, spells, buildings, techs, ...) plus the
// optional mechanics it is meant to be played with. The editor makes and edits sets; a match started with a set
// uses its content instead of generating one, and its mechanics instead of the menu's toggles.
// With no set chosen, nothing here runs and matches are made exactly as before.
import type { Action, Condition, Content, Effect, GameState, Mechanics, SettingChoice, SkillTree, TreeShape } from '../core/types';
import { clampTree, DEFAULT_MECHANICS, isChoice, LAND_TERRAINS, MECHANIC_IDS, TERRAINS } from '../core/types';
import { generateContent, validateContent } from './content';
import { describeEffect, namerOf, validateEffect } from './effects';
export { namerOf } from './effects';
import { resolveTurn } from '../core/engine';
import { parseMap, type PaintedMap } from './paintedMap';

export const CUSTOM_FORMAT = 'black-swan-custom';
export interface CustomSet {
  format: typeof CUSTOM_FORMAT;
  version: 1;
  /** shown on the start menu */
  name: string;
  notes?: string;
  /** the whole content of a match; content.mechanics are the rules it is played with */
  content: Content;
  /** a version of the game (the version editor): the mode it was copied from, its trees besides Knowledge, the start menu's
   *  numbers it is meant to be played with (by their keys), and its painted maps */
  base?: string;
  trees?: SkillTree[];
  numbers?: Record<string, SettingChoice>;
  maps?: PaintedMap[];
}

/** A new set, generated from a seed like a normal match, as a starting point to edit. */
export function newCustomSet(name: string, seed: number, tree?: Partial<TreeShape>, mechanics: Partial<Mechanics> = {}): CustomSet {
  const m: Mechanics = { ...DEFAULT_MECHANICS, ...mechanics, draft: false };
  if (m.sequential) m.realtime = false;
  const shape = clampTree(tree);
  let content = generateContent(seed >>> 0, shape, m);
  for (let i = 1; validateContent(content).length && i < 10; i++) content = generateContent((seed + i * 7919) >>> 0, shape, m);
  content.mechanics = { ...m };
  content.tree = shape;
  return { format: CUSTOM_FORMAT, version: 1, name: name.trim() || 'Custom set', content };
}

/** The rules a set is played with (every mechanic named, draft never). */
export function setMechanics(set: CustomSet): Mechanics {
  const m: Mechanics = { ...DEFAULT_MECHANICS, ...(set.content.mechanics ?? {}), draft: false };
  return m;
}

/** What a version adds to a set (trees, numbers, maps), kept to what it may hold: it comes from files and over the wire. */
function versionParts(r: Record<string, unknown>): Pick<CustomSet, 'base' | 'trees' | 'numbers' | 'maps'> {
  const list = (x: unknown) => (Array.isArray(x) ? x : []).filter((t): t is Record<string, unknown> => !!t && typeof t === 'object');
  const plain = (x: unknown, n: number) => String(x ?? '').replace(/[<>&"'`]/g, '').trim().slice(0, n);
  const trees = list(r.trees).slice(0, 8).filter(t => typeof t.id === 'string' && /^[\w-]{1,24}$/.test(t.id) && t.id !== 'knowledge').map((t): SkillTree => ({
    id: t.id as string, name: plain(t.name, 24) || 'Tree', gather: plain(t.gather, 24) || 'Research',
    cityPower: Math.min(20, Math.max(0, Math.round(Number(t.cityPower) || 0))), mark: [...plain(t.mark, 8)][0] ?? '❖', color: /^#[0-9a-f]{6}$/i.test(String(t.color)) ? String(t.color) : '#7a5a1a',
  }));
  const maps = list(r.maps).slice(0, 12).map(parseMap).filter((m): m is PaintedMap => !!m);
  const numbers = Object.fromEntries(Object.entries((r.numbers ?? {}) as Record<string, unknown>).filter((e): e is [string, SettingChoice] => /^\w{1,30}$/.test(e[0]) && isChoice(e[1])));
  return { ...(r.base ? { base: plain(r.base, 30) } : {}), ...(trees.length ? { trees } : {}), ...(Object.keys(numbers).length ? { numbers } : {}), ...(maps.length ? { maps } : {}) };
}

/** Read a set from parsed JSON (an export, or storage). Returns the set, or why it is not one. */
export function parseCustomSet(raw: unknown): CustomSet | string {
  if (!raw || typeof raw !== 'object') return 'Not a JSON object.';
  const r = raw as Record<string, unknown>;
  // a bare Content (say, copied out of a save) is accepted too
  const content = (r.format === CUSTOM_FORMAT ? r.content : 'units' in r && 'knowledge' in r ? r : null) as Content | null;
  if (!content || typeof content !== 'object') return 'No content in it (expected a Black Swan custom set).';
  for (const k of ['resources', 'units', 'buildings', 'effects', 'knowledge', 'techs', 'terrainResources'] as const) {
    if (!content[k] || typeof content[k] !== 'object') return `The content has no "${k}".`;
  }
  if (typeof content.settler !== 'string') return 'The content names no settler unit.';
  if (!Array.isArray(content.cityDefense)) return 'The content has no city defense die.';
  content.mechanics = { ...DEFAULT_MECHANICS, ...(content.mechanics ?? {}), draft: false };
  content.tree = clampTree(content.tree);
  for (const t of TERRAINS) content.terrainResources[t] ??= [];
  return { format: CUSTOM_FORMAT, version: 1, name: String(r.name ?? 'Imported set').slice(0, 60), ...(r.notes ? { notes: String(r.notes) } : {}), content, ...versionParts(r) };
}

/** The generated sentence for an effect, after it was edited. */
export function effectText(c: Content, e: Effect): string {
  try { return describeEffect(e, namerOf(c)); } catch { return e.text; }
}

export interface Check { broken: string[]; warnings: string[] }

/**
 * Check a set. `broken`: things that point at nothing (a match would fail or misbehave), so a match is not started.
 * `warnings`: what the content validator and the effect grammar would reject in a generated tree; a match can
 * still be played with them, which is the point of testing odd rules.
 */
export function checkCustomSet(set: CustomSet): Check {
  const c = set.content, broken: string[] = [], warnings: string[] = [];
  const eff = (id: string, where: string) => { if (!c.effects[id]) broken.push(`${where} has an ability that does not exist (${id})`); };
  const res = (id: string, where: string) => { if (id !== 'food' && !c.resources[id]) broken.push(`${where} names a resource that does not exist (${id})`); };
  if (!c.units[c.settler]) broken.push(`the settler unit (${c.settler}) does not exist`);
  else if (!c.units[c.settler].canFound) warnings.push(`the settler ${c.units[c.settler].name} cannot found cities`);
  if (!c.cityDefense.length) broken.push('the city defense die has no faces');
  for (const t of TERRAINS) for (const r of c.terrainResources[t] ?? []) res(r, `terrain ${t}`);
  for (const u of Object.values(c.units)) {
    const w = `unit ${u.name}`;
    // (no Attack die is fine: such a unit never attacks, as the Giant Sea Turtle)
    if (!u.defense?.length) broken.push(`${w} has an empty die`);
    for (const f of [...(u.attack ?? []), ...(u.defense ?? [])]) {
      if (!Number.isFinite(f.value)) broken.push(`${w} has a face with no number`);
      if (f.effect) { eff(f.effect, `a face of ${w}`); if (c.effects[f.effect]) for (const p of validateEffect(c.effects[f.effect], 'face', u.domain)) warnings.push(`face ability ${c.effects[f.effect].name} on ${u.name}: ${p}`); }
    }
    for (const id of u.effects) { eff(id, w); if (c.effects[id]) for (const p of validateEffect(c.effects[id], 'unit', u.domain)) warnings.push(`ability ${c.effects[id].name} on ${u.name}: ${p}`); }
    // Unit levels: a level that teaches an ability the set does not have teaches nothing
    if (c.mechanics?.unitLevels) for (const step of u.levels ?? []) for (const g of step) if ('skill' in g && !c.effects[g.skill]) warnings.push(`a level of ${u.name} teaches ${g.skill}, which is not an ability of this set: that gain does nothing`);
    // Mana: an ability that costs more mana than its unit can hold never works
    if (c.mechanics?.unitMana && u.mana !== undefined) for (const id of new Set([...u.effects, ...[...(u.attack ?? []), ...(u.defense ?? [])].map(f => f.effect).filter((x): x is string => !!x)])) {
      const cost = c.effects[id]?.mana ?? 0;
      if (cost > u.mana) warnings.push(`ability ${c.effects[id].name} on ${u.name} costs ${cost} mana, but ${u.name} holds ${u.mana ? `at most ${u.mana}` : 'none'}: it never works`);
    }
    for (const r of Object.keys(u.resources)) res(r, w);
  }
  for (const b of Object.values(c.buildings)) {
    const w = `building ${b.name}`;
    for (const id of b.effects) { eff(id, w); if (c.effects[id]) for (const p of validateEffect(c.effects[id], 'building')) warnings.push(`ability ${c.effects[id].name} on ${b.name}: ${p}`); }
    for (const r of [...Object.keys(b.resources), ...Object.keys(b.produces)]) res(r, w);
  }
  const topicOk = (t: string) => {
    if (t === 'everything') return true;
    const [kind, id] = t.split(':');
    if (kind === 'terrain') return (TERRAINS as readonly string[]).includes(id);
    if (kind === 'unit') return !!c.units[id];
    if (kind === 'building') return !!c.buildings[id];
    if (kind === 'knowledge') return !!c.knowledge[id];
    if (kind === 'resource') return !!c.resources[id];
    if (kind === 'spell') return !!c.spells?.[id];
    return true; // other topic kinds the engine knows (lanes) are left to it
  };
  for (const k of Object.values(c.knowledge)) {
    const w = `discovery ${k.name}`, u = k.unlocks;
    if (k.repeatableUnit && !c.units[k.repeatableUnit]) broken.push(`${w} grants a unit that does not exist (${k.repeatableUnit})`);
    if (k.repeatableUnit && k.partOf) broken.push(`${w} is repeatable and must be independently selectable, not a bundle member`);
    if (u.unit && !c.units[u.unit]) broken.push(`${w} unlocks a unit that does not exist (${u.unit})`);
    if (u.building && !c.buildings[u.building]) broken.push(`${w} unlocks a building that does not exist (${u.building})`);
    if (u.resource && !c.resources[u.resource]) broken.push(`${w} reveals a resource that does not exist (${u.resource})`);
    if (u.spell && !c.spells?.[u.spell]) broken.push(`${w} teaches a spell that does not exist (${u.spell})`);
    if (u.work && !c.works?.[u.work]) broken.push(`${w} unlocks a work that does not exist (${u.work})`);
    if (u.policy && !c.policies?.policies[u.policy]) broken.push(`${w} opens a policy that does not exist (${u.policy})`);
    for (const id of u.effects ?? []) { eff(id, w); if (c.effects[id]) for (const p of validateEffect(c.effects[id], 'global')) warnings.push(`ability ${c.effects[id].name} from ${k.name}: ${p}`); }
    for (const id of k.related) if (!c.knowledge[id]) broken.push(`${w} is related to a discovery that does not exist (${id})`);
    for (const t of k.sources) if (!topicOk(t)) broken.push(`${w} is found from a topic that does not exist (${t})`);
    if (!k.sources.length) warnings.push(`${w} has no topic that leads to it`);
  }
  for (const [topic, list] of Object.entries(c.techs)) {
    if (!topicOk(topic)) broken.push(`techs for a topic that does not exist (${topic})`);
    for (const t of list) {
      const s = t.subject;
      if (s.unit && !c.units[s.unit]) broken.push(`tech ${t.name} upgrades a unit that does not exist (${s.unit})`);
      if (s.building && !c.buildings[s.building]) broken.push(`tech ${t.name} upgrades a building that does not exist (${s.building})`);
      if (s.resource) res(s.resource, `tech ${t.name}`);
      if (s.spell && !c.spells?.[s.spell]) broken.push(`tech ${t.name} refines a spell that does not exist (${s.spell})`);
    }
  }
  for (const s of Object.values(c.spells ?? {})) for (const r of Object.keys(s.cost)) res(r, `spell ${s.name}`);
  for (const e of Object.values(c.effects)) {
    if (e.target === 'unitsOfType' && e.unitType && !c.units[e.unitType]) broken.push(`ability ${e.name} names a unit that does not exist (${e.unitType})`);
    for (const cd of e.conditions) {
      if (cd.kind === 'knows' && !c.knowledge[cd.knowledge]) broken.push(`ability ${e.name} needs a discovery that does not exist (${cd.knowledge})`);
      if (cd.kind === 'resourceAtLeast') res(cd.resource, `ability ${e.name}`);
    }
    if (e.action.kind === 'produce') res(e.action.resource, `ability ${e.name}`);
  }
  // what the generator itself would refuse (unreachable discoveries, early ships, bad unit abilities, ...)
  // (only once nothing points at nothing: it follows every reference)
  if (!broken.length) try { for (const p of validateContent(c)) if (!p.includes('has invalid ability')) warnings.push(p); } catch (err) { broken.push(`the content validator failed: ${(err as Error).message}`); }
  for (const t of LAND_TERRAINS) if (!(c.terrainResources[t] ?? []).length && !warnings.some(w => w.includes(`terrain ${t}`))) warnings.push(`terrain ${t} yields nothing`);
  return { broken: [...new Set(broken)], warnings: [...new Set(warnings)] };
}

/** Play a few AI-only turns with the set and report what went wrong (the engine is the final judge). */
export function trialRun(set: CustomSet, turns: number, make: (set: CustomSet) => GameState, decide: (s: GameState, p: number) => import('../core/types').Orders): { ok: boolean; turns: number; message: string } {
  let s: GameState;
  try { s = make(set); } catch (err) { return { ok: false, turns: 0, message: `The match could not be created: ${(err as Error).message}` }; }
  let t = 0;
  try {
    for (; t < turns && s.winner === null; t++) resolveTurn(s, s.players.filter(p => p.alive && !p.wild).map(p => decide(s, p.id)));
  } catch (err) { return { ok: false, turns: t, message: `Turn ${t + 1} failed: ${(err as Error).message}` }; }
  const known = s.players.filter(p => !p.wild).reduce((n, p) => n + p.known.length, 0), units = Object.keys(s.units).length;
  return { ok: true, turns: t, message: `${t} AI turns played without an error${s.winner !== null ? ` (the match ended: ${s.players[s.winner]?.name ?? 'someone'} won)` : ''}; ${known} discoveries made, ${units} units on the map.` };
}

/** A fresh id for a new entry ("u" → "u_c1", "u_c2", ...). */
export function freshId(taken: Record<string, unknown>, prefix: string): string {
  for (let i = 1; ; i++) { const id = `${prefix}_c${i}`; if (!(id in taken)) return id; }
}

/** One sensible example of every verb, as the generator makes them, to start from when the verb is changed. */
export const ACTION_TEMPLATES: Action[] = [
  { kind: 'rollAura', amount: 1 },
  { kind: 'addFace', die: 'attack', value: 4 }, { kind: 'improveFace', die: 'attack', amount: 1 }, { kind: 'removeLowestFace', die: 'attack' }, { kind: 'removeHighestFace', die: 'defense' },
  { kind: 'movement', amount: 1, temporary: true }, { kind: 'produce', resource: 'r0', amount: 2 }, { kind: 'harvest', amount: 1, turns: 3 }, { kind: 'ponderBoost', amount: 1 },
  { kind: 'reveal', what: 'tiles' }, { kind: 'retreat' }, { kind: 'push' }, { kind: 'shield' }, { kind: 'captureInstead' }, { kind: 'cityRadius', amount: 1 }, { kind: 'cityDefense', value: 5 },
  { kind: 'truce', turns: 3 }, { kind: 'ponderPower', amount: 1, turns: 4 }, { kind: 'grantAmphibious' }, { kind: 'carry', amount: 1 }, { kind: 'unload' }, { kind: 'island' }, { kind: 'canAttackWater' }, { kind: 'ranged', range: 2 },
  { kind: 'waterMovement', amount: 1 }, { kind: 'coastalDefense', amount: 1 }, { kind: 'reroll', keep: 'best' }, { kind: 'swapDice' }, { kind: 'trimLowest', amount: 1 }, { kind: 'stealFace', die: 'defense' },
  { kind: 'curseFace', die: 'defense', turns: 3 }, { kind: 'explode' }, { kind: 'mirror', offset: 0 }, { kind: 'growDie', die: 'attack', size: 12 }, { kind: 'shrinkDie', die: 'attack', size: 5 },
  { kind: 'crushDie', die: 'attack', size: 4 }, { kind: 'stealThought', amount: 13 }, { kind: 'echo', amount: 1 }, { kind: 'forget', turns: 2 }, { kind: 'inspire', turns: 3 }, { kind: 'teleport' },
  { kind: 'swap' }, { kind: 'phase' }, { kind: 'razeTerrain', to: 'desert' }, { kind: 'flood' }, { kind: 'drain' }, { kind: 'fog', turns: 2, radius: 1 }, { kind: 'sight', amount: 2 },
  { kind: 'blind', turns: 2 }, { kind: 'scry', turns: 2 }, { kind: 'veil' }, { kind: 'prolong', turns: 3 }, { kind: 'envoy', turns: 5 }, { kind: 'tariff', amount: 1 }, { kind: 'barter', amount: 2 },
  { kind: 'scholars', amount: 2 }, { kind: 'stealLore' }, { kind: 'heal', amount: 3 }, { kind: 'toughness', amount: 5 }, { kind: 'pierce', amount: 2 }, { kind: 'regenerate', amount: 1 },
  { kind: 'smite', power: 12 }, { kind: 'blight', amount: 10 }, { kind: 'attune', amount: 2 }, { kind: 'channel' }, { kind: 'empower', what: 'quicker' }, { kind: 'eureka', tier: 2 },
  { kind: 'mentor', amount: 4 }, { kind: 'bane', amount: 2 }, { kind: 'tame' }, { kind: 'ward', radius: 2 }, { kind: 'beckon' }, { kind: 'rouse', turns: 3 }, { kind: 'bounty', amount: 5 },
  { kind: 'fortify', amount: 1 }, { kind: 'industry', amount: 2 }, { kind: 'breach', amount: 3 }, { kind: 'tutor', stat: 3, amount: 2 }, { kind: 'winMatch' }, { kind: 'shiftFaces', amount: 1 }, { kind: 'sway', axis: 2, pole: 0, amount: 1 },
  { kind: 'aid', amount: 1 }, { kind: 'marvel', amount: 3 }, { kind: 'shelter', amount: 2 }, { kind: 'delight', amount: 3 }, { kind: 'coin', amount: 7 }, { kind: 'plunder', amount: 20 },
  { kind: 'charter', amount: 1 }, { kind: 'buildingSlots', amount: 1 }, { kind: 'command', amount: 1 }, { kind: 'delve' }, { kind: 'grow', amount: 2 }, { kind: 'mana', amount: 2 }, { kind: 'amplify', amount: 15 },
  { kind: 'hasten', amount: 2 }, { kind: 'perennial' }, { kind: 'culture', amount: 1 }, { kind: 'zeal', amount: 5 }, { kind: 'acclaim', amount: 2 }, { kind: 'split' }, { kind: 'summon', turns: 2 },
  { kind: 'convert', chance: 0.5 }, { kind: 'sacrifice' }, { kind: 'upkeep', amount: 1 }, { kind: 'tribute', amount: 9 }, { kind: 'spoil', amount: 1, turns: 4 }, { kind: 'forage' },
  { kind: 'siege', amount: 1 }, { kind: 'plague' }, { kind: 'ambush' }, { kind: 'predict', turns: 4 }, { kind: 'decoy', turns: 2 },
];
/** One example of every condition. */
export const CONDITION_TEMPLATES: Condition[] = [
  { kind: 'terrain', terrain: 'forest' }, { kind: 'adjacent', what: 'enemy' }, { kind: 'unitTag', tag: 'learned' }, { kind: 'knows', knowledge: 'k0' }, { kind: 'resourceAtLeast', resource: 'r0', amount: 5 },
  { kind: 'foodSpare', amount: 1 }, { kind: 'hungry' }, { kind: 'unseen' }, { kind: 'atPeace' }, { kind: 'wounded' }, { kind: 'nearCentre' }, { kind: 'nearMonster' }, { kind: 'nearWork' },
  { kind: 'policiesAtLeast', amount: 4 }, { kind: 'season', season: 'autumn' }, { kind: 'moved' }, { kind: 'stayed' }, { kind: 'onWater' }, { kind: 'onLand' }, { kind: 'adjacentToWater' },
  { kind: 'inCoastalCity' }, { kind: 'targetIsNaval' },
];
export const TRIGGERS = ['turnStart', 'enterTile', 'combatStart', 'faceRolled', 'combatWin', 'combatLose', 'combatTie', 'ponderComplete', 'cityFounded', 'cityCaptured', 'buildingBuilt', 'passive'] as const;
export const TARGETS = ['self', 'adjacentFriendly', 'unitsOfType', 'thisCity', 'allCities', 'enemy', 'owner'] as const;
export { MECHANIC_IDS };
