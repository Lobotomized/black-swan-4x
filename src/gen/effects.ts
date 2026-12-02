// Effect grammar generator, cost model, validator and describer.
import type { Rng } from '../core/rng';
import type { Action, Condition, Effect, Target, Terrain, Trigger } from '../core/types';
import { LAND_TERRAINS } from '../core/types';
import { ADJ, CONCEPTS } from './names';

export type Host = 'unit' | 'face' | 'building' | 'global';

type ActionKind = Action['kind'];
type Combo = { trigger: Trigger; target: Target; actions: ActionKind[] };

const UNIT_COMBAT: Combo[] = [
  { trigger: 'enterTile', target: 'self', actions: ['movement', 'shield'] },
  { trigger: 'enterTile', target: 'owner', actions: ['reveal', 'produce'] },
  { trigger: 'combatStart', target: 'self', actions: ['retreat', 'shield', 'captureInstead'] },
  { trigger: 'combatStart', target: 'enemy', actions: ['removeLowestFace'] },
  { trigger: 'combatStart', target: 'owner', actions: ['reveal', 'truce'] },
  { trigger: 'combatWin', target: 'self', actions: ['improveFace', 'movement'] },
  { trigger: 'combatWin', target: 'owner', actions: ['produce', 'ponderBoost'] },
  { trigger: 'combatWin', target: 'adjacentFriendly', actions: ['shield'] },
  { trigger: 'combatLose', target: 'owner', actions: ['produce', 'ponderBoost', 'reveal'] },
  { trigger: 'combatLose', target: 'adjacentFriendly', actions: ['shield', 'improveFace'] },
  { trigger: 'combatTie', target: 'self', actions: ['shield'] },
  { trigger: 'combatTie', target: 'owner', actions: ['ponderBoost'] },
];

export const COMBOS: Record<Host, Combo[]> = {
  unit: [
    { trigger: 'turnStart', target: 'self', actions: ['movement', 'ponderBoost', 'shield'] },
    { trigger: 'turnStart', target: 'adjacentFriendly', actions: ['movement', 'shield'] },
    { trigger: 'turnStart', target: 'owner', actions: ['produce', 'reveal'] },
    ...UNIT_COMBAT,
  ],
  face: [
    { trigger: 'faceRolled', target: 'self', actions: ['retreat', 'shield', 'captureInstead', 'improveFace'] },
    { trigger: 'faceRolled', target: 'enemy', actions: ['push', 'removeLowestFace'] },
    { trigger: 'faceRolled', target: 'owner', actions: ['reveal', 'ponderBoost', 'produce', 'truce'] },
  ],
  building: [
    { trigger: 'turnStart', target: 'thisCity', actions: ['ponderBoost', 'produce'] },
    { trigger: 'turnStart', target: 'adjacentFriendly', actions: ['shield', 'movement'] },
    { trigger: 'buildingBuilt', target: 'thisCity', actions: ['cityRadius', 'cityDefense'] },
    { trigger: 'buildingBuilt', target: 'allCities', actions: ['cityDefense'] },
    { trigger: 'buildingBuilt', target: 'owner', actions: ['reveal'] },
  ],
  global: [
    { trigger: 'turnStart', target: 'self', actions: ['movement', 'shield'] },
    { trigger: 'turnStart', target: 'thisCity', actions: ['ponderBoost', 'produce'] },
    ...UNIT_COMBAT,
    { trigger: 'ponderComplete', target: 'owner', actions: ['produce'] },
    { trigger: 'ponderComplete', target: 'allCities', actions: ['ponderBoost', 'cityDefense'] },
    { trigger: 'ponderComplete', target: 'unitsOfType', actions: ['improveFace', 'shield'] },
    { trigger: 'cityFounded', target: 'thisCity', actions: ['cityRadius', 'cityDefense', 'ponderBoost'] },
    { trigger: 'cityFounded', target: 'owner', actions: ['produce'] },
    { trigger: 'cityCaptured', target: 'thisCity', actions: ['cityDefense'] },
    { trigger: 'cityCaptured', target: 'owner', actions: ['produce', 'ponderBoost'] },
    { trigger: 'buildingBuilt', target: 'thisCity', actions: ['ponderBoost', 'produce', 'cityDefense'] },
  ],
};

const UNIT_TRIGGERS: Trigger[] = ['turnStart', 'enterTile', 'combatStart', 'faceRolled', 'combatWin', 'combatLose', 'combatTie'];
const ONE_SHOT: Trigger[] = ['buildingBuilt', 'cityFounded', 'cityCaptured'];
const STACKING: ActionKind[] = ['addFace', 'improveFace', 'cityRadius', 'cityDefense'];

const FREQ: Record<Trigger, number> = {
  turnStart: 1, enterTile: 0.6, combatStart: 0.5, faceRolled: 1, combatWin: 0.4, combatLose: 0.4,
  combatTie: 0.2, ponderComplete: 0.5, cityFounded: 0.8, cityCaptured: 0.4, buildingBuilt: 1,
};

export function actionValue(a: Action): number {
  switch (a.kind) {
    case 'addFace': return a.value / 2 + (a.effect ? 1 : 0);
    case 'improveFace': return a.amount * 1.2;
    case 'removeLowestFace': return 1.5;
    case 'movement': return a.temporary ? a.amount : a.amount * 3;
    case 'produce': return a.amount;
    case 'ponderBoost': return a.amount * 0.6;
    case 'reveal': return 0.8;
    case 'retreat': return 2;
    case 'push': return 2;
    case 'shield': return 2.5;
    case 'captureInstead': return 3;
    case 'cityRadius': return 4 * a.amount;
    case 'cityDefense': return a.value / 2;
    case 'truce': return 2;
  }
}

export function effectCost(e: Pick<Effect, 'trigger' | 'conditions' | 'action' | 'chance' | 'target'>): number {
  let c = actionValue(e.action) * FREQ[e.trigger] * e.chance;
  for (let i = 0; i < e.conditions.length; i++) c *= 0.6;
  if (e.target === 'adjacentFriendly' || e.target === 'allCities' || e.target === 'unitsOfType') c *= 1.5;
  return Math.round(c * 100) / 100;
}

export interface GenCtx {
  resources: string[]; // resource ids
  unitTypes: string[];
  knowledge: string[];
  tags: string[];
}

function makeAction(rng: Rng, kind: ActionKind, ctx: GenCtx, tier: number): Action | null {
  switch (kind) {
    case 'addFace': return { kind, die: rng.pick(['attack', 'defense'] as const), value: rng.range(3, 4 + tier) };
    case 'improveFace': return { kind, die: rng.pick(['attack', 'defense'] as const), amount: 1 };
    case 'removeLowestFace': return { kind, die: rng.pick(['attack', 'defense'] as const) };
    case 'movement': return { kind, amount: 1, temporary: true };
    case 'produce': return ctx.resources.length ? { kind, resource: rng.pick(ctx.resources), amount: rng.range(1, 1 + Math.ceil(tier / 2)) } : null;
    case 'ponderBoost': return { kind, amount: rng.range(1, 1 + tier) };
    case 'reveal': return { kind, what: rng.pick(['faces', 'tiles'] as const) };
    case 'retreat': case 'push': case 'shield': case 'captureInstead': return { kind };
    case 'cityRadius': return { kind, amount: 1 };
    case 'cityDefense': return { kind, value: rng.range(3, 4 + tier) };
    case 'truce': return { kind, turns: rng.range(3, 6) };
  }
}

function makeConditions(rng: Rng, trigger: Trigger, ctx: GenCtx, host: Host): Condition[] {
  if (!rng.chance(host === 'face' ? 0.15 : 0.4)) return [];
  const opts: (() => Condition | null)[] = [];
  const unitT = UNIT_TRIGGERS.includes(trigger);
  if (trigger !== 'ponderComplete') {
    opts.push(() => ({ kind: 'terrain', terrain: rng.pick(LAND_TERRAINS) as Terrain }));
    opts.push(() => ({ kind: 'adjacent', what: rng.pick(['enemy', 'friendly', 'city'] as const) }));
  }
  if (unitT && trigger !== 'turnStart') opts.push(() => rng.chance(0.5) ? { kind: 'moved' } : { kind: 'stayed' });
  if (unitT && host === 'global' && ctx.tags.length) opts.push(() => ({ kind: 'unitTag', tag: rng.pick(ctx.tags) }));
  if (ctx.knowledge.length) opts.push(() => ({ kind: 'knows', knowledge: rng.pick(ctx.knowledge) }));
  if (ctx.resources.length) opts.push(() => ({ kind: 'resourceAtLeast', resource: rng.pick(ctx.resources), amount: rng.range(3, 10) }));
  if (!opts.length) return [];
  const c = rng.pick(opts)();
  return c ? [c] : [];
}

/** Validate an effect for a host. Returns a list of problems (empty = valid). */
export function validateEffect(e: Effect, host: Host): string[] {
  const errs: string[] = [];
  const combo = COMBOS[host].find(c => c.trigger === e.trigger && c.target === e.target);
  if (!combo) errs.push(`trigger ${e.trigger} with target ${e.target} is impossible for ${host}`);
  else if (!combo.actions.includes(e.action.kind)) errs.push(`action ${e.action.kind} makes no sense for ${e.trigger}/${e.target}`);
  const kinds = e.conditions.map(c => c.kind);
  if (kinds.includes('moved') && kinds.includes('stayed')) errs.push('contradictory moved/stayed');
  const terrains = e.conditions.filter(c => c.kind === 'terrain');
  if (terrains.length > 1) errs.push('two terrain conditions');
  if (e.trigger === 'turnStart' && (kinds.includes('moved') || kinds.includes('stayed'))) errs.push('moved/stayed is always false at turn start');
  if (e.trigger === 'ponderComplete' && kinds.some(k => k === 'terrain' || k === 'adjacent' || k === 'moved' || k === 'stayed')) errs.push('ponderComplete has no location');
  // no-ops
  const a = e.action;
  if ((a.kind === 'movement' || a.kind === 'produce' || a.kind === 'ponderBoost' || a.kind === 'improveFace' || a.kind === 'cityRadius') && a.amount <= 0) errs.push('no-op amount');
  // unbounded stacking on repeating triggers
  if (STACKING.includes(a.kind) && !ONE_SHOT.includes(e.trigger) && (a.kind !== 'improveFace' || e.chance > 0.35)) errs.push('permanent stacking on a repeating trigger');
  // loops: movement-causing actions on enterTile
  if (e.trigger === 'enterTile' && (a.kind === 'push' || a.kind === 'retreat')) errs.push('enterTile loop');
  if (e.target === 'unitsOfType' && !e.unitType) errs.push('unitsOfType without type');
  const COMBAT: Trigger[] = ['combatStart', 'faceRolled', 'combatWin', 'combatLose', 'combatTie'];
  if (a.kind === 'reveal' && a.what === 'faces' && !COMBAT.includes(e.trigger)) errs.push('revealing faces needs a foe');
  if (a.kind === 'truce' && !COMBAT.includes(e.trigger)) errs.push('a truce needs a foe');
  if (e.chance <= 0 || e.chance > 1) errs.push('bad chance');
  return errs;
}

export function makeEffect(rng: Rng, host: Host, tier: number, ctx: GenCtx, id: string, budget = 99, forceAction?: ActionKind): Effect | null {
  for (let attempt = 0; attempt < 40; attempt++) {
    const combos = forceAction ? COMBOS[host].filter(c => c.actions.includes(forceAction)) : COMBOS[host];
    if (!combos.length) return null;
    const combo = rng.pick(combos);
    const kind = forceAction ?? rng.pick(combo.actions);
    const action = makeAction(rng, kind, ctx, tier);
    if (!action) continue;
    let chance = 1;
    if (STACKING.includes(kind) && !ONE_SHOT.includes(combo.trigger)) chance = 0.3;
    else if (kind === 'truce') chance = 0.25;
    else if (kind === 'retreat' && combo.trigger === 'combatStart') chance = 0.3;
    else if (kind === 'captureInstead' && combo.trigger === 'combatStart') chance = 0.35;
    else if (kind === 'shield' && combo.trigger === 'turnStart') chance = 0.25;
    const e: Effect = {
      id, trigger: combo.trigger, conditions: makeConditions(rng, combo.trigger, ctx, host), action, target: combo.target,
      chance, cost: 0, text: '', name: '',
    };
    if (e.target === 'unitsOfType') { if (!ctx.unitTypes.length) continue; e.unitType = rng.pick(ctx.unitTypes); }
    if (validateEffect(e, host).length) continue;
    e.cost = effectCost(e);
    if (e.cost > budget) continue;
    e.name = `${rng.pick(ADJ)} ${rng.pick(CONCEPTS)}`;
    return e;
  }
  return null;
}

// ---------------------------------------------------------------- descriptions

export interface Namer { resource(id: string): string; unit(id: string): string; knowledge(id: string): string }

const TRIGGER_TEXT: Record<Trigger, string> = {
  turnStart: 'At the start of each turn',
  enterTile: 'When it enters a tile',
  combatStart: 'When a fight begins',
  faceRolled: 'When this face is rolled',
  combatWin: 'After winning a fight',
  combatLose: 'After losing a fight',
  combatTie: 'After a standoff',
  ponderComplete: 'Whenever pondering bears fruit',
  cityFounded: 'When a city is founded',
  cityCaptured: 'When a city is captured',
  buildingBuilt: 'When built',
};

function condText(c: Condition, n: Namer): string {
  switch (c.kind) {
    case 'terrain': return `on ${c.terrain}`;
    case 'adjacent': return `next to ${c.what === 'enemy' ? 'an enemy' : c.what === 'friendly' ? 'a friend' : 'a city'}`;
    case 'unitTag': return `if it is ${c.tag}`;
    case 'knows': return `if you know ${n.knowledge(c.knowledge)}`;
    case 'resourceAtLeast': return `if you hold ${c.amount}+ ${n.resource(c.resource)}`;
    case 'moved': return 'if it moved';
    case 'stayed': return 'if it held its ground';
  }
}

function targetText(t: Target, e: Effect, n: Namer): string {
  switch (t) {
    case 'self': return 'it';
    case 'adjacentFriendly': return 'adjacent friendly units';
    case 'unitsOfType': return `every ${n.unit(e.unitType!)}`;
    case 'thisCity': return 'this city';
    case 'allCities': return 'all your cities';
    case 'enemy': return 'the foe';
    case 'owner': return 'you';
  }
}

function actionText(a: Action, tgt: string, n: Namer): string {
  const die = (d: string) => (d === 'attack' ? 'Attack' : 'Defense');
  switch (a.kind) {
    case 'addFace': return `${tgt} gains a ${a.value} face on its ${die(a.die)} Die`;
    case 'improveFace': return `${tgt}: lowest ${die(a.die)} face +${a.amount}`;
    case 'removeLowestFace': return `${tgt} loses its lowest ${die(a.die)} face`;
    case 'movement': return `${tgt} gets +${a.amount} movement${a.temporary ? ' this turn' : ''}`;
    case 'produce': return `${tgt === 'you' ? 'you gain' : tgt + ' yields'} ${a.amount} ${n.resource(a.resource)}`;
    case 'ponderBoost': return `${tgt === 'you' ? 'your' : tgt + "'s"} current pondering advances by ${a.amount}`;
    case 'reveal': return a.what === 'faces' ? `${tgt === 'you' ? 'you see' : tgt + ' sees'} all the foe's faces` : 'nearby land is revealed';
    case 'retreat': return `${tgt} slips away instead of fighting`;
    case 'push': return `${tgt} is thrown back`;
    case 'shield': return `${tgt} is warded against the next defeat`;
    case 'captureInstead': return `${tgt} captures the loser instead of killing it`;
    case 'cityRadius': return `${tgt} claims land ${a.amount} tile further`;
    case 'cityDefense': return `${tgt} adds a ${a.value} face to its walls`;
    case 'truce': return `${tgt} and the foe's people hold a truce for ${a.turns} turns`;
  }
}

export function describeEffect(e: Effect, n: Namer): string {
  const conds = e.conditions.map(c => condText(c, n)).join(', ');
  const chance = e.chance < 1 ? ` (${Math.round(e.chance * 100)}% chance)` : '';
  const body = actionText(e.action, targetText(e.target, e, n), n);
  return `${TRIGGER_TEXT[e.trigger]}${conds ? ' ' + conds : ''}: ${body}${chance}.`;
}

/** Short glyph id for effect faces (used by the renderer to draw a mark). */
export function faceGlyph(e: Effect): string {
  return e.action.kind;
}
