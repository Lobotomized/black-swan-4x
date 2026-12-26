// Effect grammar generator, cost model, validator and describer.
import type { Rng } from '../core/rng';
import type { Action, Condition, Content, Domain, Effect, Mechanics, Target, Terrain, Trigger } from '../core/types';
import { AXES, LAND_TERRAINS, SEASONS, STATS } from '../core/types';
import { ADJ, CONCEPTS } from './names';

export type Host = 'unit' | 'face' | 'building' | 'global';

type ActionKind = Action['kind'];
type Combo = { trigger: Trigger; target: Target; actions: ActionKind[] };

const UNIT_COMBAT: Combo[] = [
  { trigger: 'enterTile', target: 'self', actions: ['movement', 'shield', 'razeTerrain'] },
  { trigger: 'enterTile', target: 'owner', actions: ['reveal', 'produce'] },
  { trigger: 'combatStart', target: 'self', actions: ['retreat', 'shield', 'captureInstead', 'reroll', 'swapDice', 'trimLowest', 'mirror', 'swap', 'phase'] },
  { trigger: 'combatStart', target: 'enemy', actions: ['removeHighestFace', 'reroll', 'blind'] },
  { trigger: 'combatStart', target: 'owner', actions: ['truce', 'envoy'] },
  { trigger: 'combatWin', target: 'self', actions: ['improveFace', 'movement', 'stealFace', 'razeTerrain', 'heal'] },
  { trigger: 'combatWin', target: 'owner', actions: ['produce', 'harvest', 'ponderBoost', 'ponderPower', 'stealThought', 'forget', 'tribute', 'spoil', 'predict', 'scry', 'stealLore', 'barter', 'eureka', 'blight', 'zeal', 'plunder'] },
  { trigger: 'combatWin', target: 'adjacentFriendly', actions: ['shield'] },
  { trigger: 'combatLose', target: 'self', actions: ['teleport', 'split', 'sacrifice'] },
  { trigger: 'combatLose', target: 'owner', actions: ['produce', 'harvest', 'ponderBoost', 'reveal', 'inspire', 'spoil', 'envoy'] },
  { trigger: 'combatLose', target: 'adjacentFriendly', actions: ['shield', 'improveFace'] },
  { trigger: 'combatLose', target: 'enemy', actions: ['shiftFaces'] }, // never rolled: Holy, Death and Nature's Plague Doctor
  { trigger: 'combatTie', target: 'self', actions: ['shield'] },
  { trigger: 'combatTie', target: 'owner', actions: ['ponderBoost'] },
];

export const COMBOS: Record<Host, Combo[]> = {
  unit: [
    { trigger: 'passive', target: 'self', actions: ['carry', 'unload', 'island', 'raise', 'canAttackWater', 'ranged', 'aid', 'breach', 'waterMovement', 'explode', 'convert', 'upkeep', 'ambush', 'forage', 'siege', 'sight', 'veil', 'toughness', 'pierce', 'regenerate', 'bane', 'tame', 'perennial', 'delve', 'bounty'] },
    { trigger: 'passive', target: 'owner', actions: ['harvest', 'treePower'] },
    { trigger: 'passive', target: 'adjacentFriendly', actions: ['rollAura'] },
    { trigger: 'turnStart', target: 'self', actions: ['movement', 'ponderBoost', 'shield', 'fog', 'summon', 'decoy', 'plague', 'heal', 'beckon'] },
    { trigger: 'turnStart', target: 'adjacentFriendly', actions: ['movement', 'shield'] },
    { trigger: 'turnStart', target: 'owner', actions: ['produce', 'reveal', 'inspire', 'barter'] },
    ...UNIT_COMBAT,
  ],
  face: [
    { trigger: 'faceRolled', target: 'self', actions: ['retreat', 'shield', 'captureInstead', 'improveFace', 'explode', 'teleport', 'phase'] },
    { trigger: 'faceRolled', target: 'enemy', actions: ['push', 'removeHighestFace', 'curseFace', 'reroll', 'blind'] },
    { trigger: 'faceRolled', target: 'owner', actions: ['ponderBoost', 'produce', 'harvest', 'truce', 'stealThought', 'spoil', 'envoy'] },
  ],
  building: [
    { trigger: 'turnStart', target: 'thisCity', actions: ['ponderBoost', 'produce', 'summon', 'heal', 'beckon'] },
    { trigger: 'passive', target: 'thisCity', actions: ['harvest', 'sight', 'tariff', 'ward', 'culture', 'amplify', 'mana', 'treePower', 'grow', 'command', 'charter', 'coin', 'shelter', 'delight', 'marvel', 'buildingSlots'] }, // buildingSlots: never rolled, only hand-made (City planning)
    { trigger: 'turnStart', target: 'adjacentFriendly', actions: ['shield', 'movement'] },
    { trigger: 'buildingBuilt', target: 'thisCity', actions: ['cityRadius', 'cityDefense', 'coastalDefense', 'flood', 'drain', 'fog'] },
    { trigger: 'buildingBuilt', target: 'allCities', actions: ['cityDefense'] },
    { trigger: 'buildingBuilt', target: 'owner', actions: ['reveal', 'predict', 'scry', 'prolong', 'barter', 'acclaim', 'eureka', 'channel', 'zeal', 'hasten', 'rouse', 'sway', 'tutor', 'winMatch'] },
  ],
  global: [
    { trigger: 'passive', target: 'owner', actions: ['ponderPower', 'echo', 'harvest', 'sight', 'tariff', 'scholars', 'bane', 'mentor', 'attune', 'culture', 'amplify', 'mana', 'treePower', 'delve', 'command', 'bounty', 'coin', 'shelter', 'delight', 'buildingSlots'] },
    { trigger: 'turnStart', target: 'self', actions: ['movement', 'shield'] },
    { trigger: 'turnStart', target: 'thisCity', actions: ['ponderBoost', 'produce'] },
    ...UNIT_COMBAT,
    { trigger: 'ponderComplete', target: 'owner', actions: ['produce', 'harvest', 'scry', 'prolong', 'barter', 'acclaim', 'channel', 'zeal', 'plunder', 'hasten', 'rouse', 'sway', 'tutor'] },
    { trigger: 'ponderComplete', target: 'allCities', actions: ['ponderBoost', 'cityDefense'] },
    { trigger: 'ponderComplete', target: 'unitsOfType', actions: ['improveFace', 'shield', 'growDie', 'shrinkDie', 'heal'] },
    { trigger: 'cityFounded', target: 'thisCity', actions: ['cityRadius', 'cityDefense', 'ponderBoost', 'flood', 'drain'] },
    { trigger: 'cityFounded', target: 'owner', actions: ['produce', 'harvest', 'ponderPower', 'prolong', 'eureka'] },
    { trigger: 'cityCaptured', target: 'thisCity', actions: ['cityDefense'] },
    { trigger: 'cityCaptured', target: 'owner', actions: ['produce', 'harvest', 'ponderBoost', 'tribute', 'spoil', 'forget', 'stealThought', 'stealLore', 'acclaim', 'zeal', 'plunder'] },
    { trigger: 'buildingBuilt', target: 'thisCity', actions: ['ponderBoost', 'produce', 'cityDefense'] },
  ],
};

const UNIT_TRIGGERS: Trigger[] = ['passive', 'turnStart', 'enterTile', 'combatStart', 'faceRolled', 'combatWin', 'combatLose', 'combatTie'];
const ONE_SHOT: Trigger[] = ['buildingBuilt', 'cityFounded', 'cityCaptured'];
/** Verbs the generator never rolls at random: only hand-made content (the Great Library, custom sets) carries them. */
export const NEVER_ROLLED: ActionKind[] = ['winMatch', 'shiftFaces', 'cityWard', 'blessAll', 'curseFoes', 'spoilFood', 'slay', 'rollAura', 'trimLowest', 'buildingSlots', 'unload', 'island', 'raise'];
/** Verbs that make the unit they touch stronger, and ones that make it weaker: the first never aim at a foe, the second only at one. */
export const HELPS: ActionKind[] = ['removeLowestFace', 'trimLowest', 'shrinkDie', 'improveFace', 'addFace', 'growDie', 'shield', 'heal', 'movement', 'explode'];
export const HURTS: ActionKind[] = ['removeHighestFace', 'crushDie', 'curseFace', 'blind'];
const STACKING: ActionKind[] = ['addFace', 'improveFace', 'cityRadius', 'cityDefense', 'coastalDefense', 'stealFace', 'growDie', 'shrinkDie'];
const WATER_ONLY: ActionKind[] = ['carry', 'waterMovement'];
/** passives the generator may roll at random (water ones and drawbacks are handed out on purpose) */
const RANDOM_PASSIVE: ActionKind[] = ['explode', 'convert', 'ambush', 'echo', 'harvest', 'forage', 'siege', 'sight', 'veil', 'tariff', 'scholars', 'toughness', 'pierce', 'regenerate', 'bane', 'mentor', 'attune', 'culture', 'perennial', 'amplify', 'mana', 'treePower', 'grow', 'delve', 'command', 'bounty', 'charter', 'coin', 'shelter', 'delight', 'marvel'];
const NEEDS_FOE: ActionKind[] = ['blight', 'stealThought', 'forget', 'tribute', 'spoil', 'stealFace', 'envoy', 'stealLore'];
const COMBAT_TRIGGERS: Trigger[] = ['combatStart', 'faceRolled', 'combatWin', 'combatLose', 'combatTie'];

const FREQ: Record<Trigger, number> = {
  turnStart: 1, enterTile: 0.6, combatStart: 0.5, faceRolled: 1, combatWin: 0.4, combatLose: 0.4,
  combatTie: 0.2, ponderComplete: 0.5, cityFounded: 0.8, cityCaptured: 0.4, buildingBuilt: 1, passive: 1,
};

export function actionValue(a: Action): number {
  switch (a.kind) {
    case 'addFace': return a.value / 2 + (a.effect ? 1 : 0);
    case 'improveFace': return a.amount * 1.2;
    case 'removeLowestFace': case 'removeHighestFace': return 1.5;
    case 'movement': return a.temporary ? a.amount : a.amount * 3;
    case 'produce': return a.amount;
    case 'harvest': return a.turns > 0 ? a.amount * a.turns * 0.35 : a.amount * 2.5;
    case 'spoil': return a.amount * a.turns * 0.35;
    case 'forage': return 1.2;
    case 'siege': return 1.2 * a.amount;
    case 'ponderBoost': return a.amount * 0.6;
    case 'reveal': return 0.8;
    case 'retreat': return 2;
    case 'push': return 2;
    case 'shield': return 2.5;
    case 'captureInstead': return 3;
    case 'cityRadius': return 4 * a.amount;
    case 'cityDefense': return a.value / 2;
    case 'truce': return 2;
    case 'ponderPower': return a.turns > 0 ? a.amount * a.turns * 0.25 : a.amount * 1.5;
    case 'grantAmphibious': return 3;
    case 'carry': return 2 * a.amount;
    case 'unload': return 0.5;
    case 'island': return 4;
    case 'raise': return 2;
    case 'canAttackWater': return 1.5;
    // a strong bonus, less the price of never fighting in the field
    case 'breach': return Math.max(0.3, 0.5 * a.amount - 1.2);
    case 'ranged': return 1.5 + a.range * 0.8;
    case 'waterMovement': return 1.5 * a.amount;
    case 'coastalDefense': return a.amount;
    case 'reroll': return 1.5;
    case 'swapDice': return 1;
    case 'trimLowest': return 1.2 * a.amount;
    case 'stealFace': return 2.5;
    case 'curseFace': return 0.6 + 0.3 * a.turns;
    case 'explode': return 1.4;
    case 'mirror': return a.offset > 0 ? 3 : 1.2;
    case 'growDie': return 1;
    case 'shrinkDie': case 'crushDie': return 2;
    case 'stealThought': return a.amount * 0.5;
    case 'echo': return a.amount * 0.8;
    case 'forget': return 0.4 * a.turns;
    case 'inspire': return a.turns;
    case 'teleport': return 3.5;
    case 'swap': return 1;
    case 'phase': return 2;
    case 'razeTerrain': return 0.3;
    case 'cityWard': case 'blessAll': case 'curseFoes': case 'spoilFood': case 'slay': return 0; // spells only (hand-made)
    case 'flood': return 0.5;
    case 'drain': return 0.8;
    case 'fog': return 0.3 * a.turns;
    case 'sight': return 0.8 * a.amount;
    case 'blind': return 0.4 * a.turns;
    case 'scry': return 0.3 * a.turns;
    case 'veil': return 1.5;
    case 'prolong': return 0.2 * a.turns;
    case 'envoy': return 0.3 * a.turns;
    case 'tariff': return 1.5 * a.amount;
    case 'barter': return 0.6 * a.amount;
    case 'scholars': return 1.2 * a.amount;
    case 'stealLore': return 4;
    case 'heal': return 0.5 * a.amount;
    case 'toughness': return 0.6 * a.amount;
    case 'pierce': return 1.5 * a.amount;
    case 'regenerate': return 1.2 * a.amount;
    case 'acclaim': return 0.5 * a.amount;
    case 'winMatch': return 50;
    case 'shiftFaces': return 2.5 * a.amount;
    case 'bane': return 0.8 * a.amount;
    case 'eureka': return 1.5 * a.tier;
    case 'smite': return 0.5 * a.power;
    case 'blight': return 0.6 * a.amount;
    case 'attune': return 1.2 * a.amount;
    case 'channel': return 2;
    case 'empower': return 1;
    case 'mentor': return 0.8 * a.amount;
    case 'tame': return 2.5;
    case 'ward': return 1.2 * a.radius;
    case 'fortify': return 1.2 * a.amount;
    case 'culture': return 1.4 * a.amount;
    case 'amplify': return 0.12 * a.amount;
    case 'mana': return 1.4 * a.amount;
    case 'treePower': return 1.4 * a.amount;
    case 'grow': return 1.2 * a.amount;
    case 'delve': return 1.5;
    case 'command': return 1.6 * a.amount;
    case 'charter': return 2 * a.amount;
    case 'buildingSlots': return 2.5 * a.amount;
    case 'coin': return 0.6 * a.amount;
    case 'shelter': return 0.9 * a.amount;
    case 'marvel': return 1.1 * a.amount;
    case 'aid': return 1.2 * a.amount;
    case 'rollAura': return 1.2 * a.amount;
    case 'sway': return 0.5 * a.amount;
    case 'tutor': return 0.8 * a.amount;
    case 'delight': return 1.3 * a.amount;
    case 'plunder': return 0.08 * a.amount;
    case 'beckon': return 2.5;
    case 'rouse': return 0.9 * a.turns;
    case 'bounty': return 0.4 * a.amount;
    case 'hasten': return 1.2 * a.amount;
    case 'perennial': return 1.5;
    case 'zeal': return 0.35 * a.amount;
    case 'industry': return 1.3 * a.amount;
    case 'split': return 3;
    case 'summon': return 0.8 * a.turns;
    case 'convert': return a.chance * 6;
    case 'sacrifice': return 1.2;
    case 'upkeep': return -1.2 * a.amount;
    case 'tribute': return a.amount * 0.8;
    case 'plague': return 1.5;
    case 'ambush': return 2;
    case 'predict': return 0.3 * a.turns;
    case 'decoy': return 0.3 * a.turns;
  }
}

export function effectCost(e: Pick<Effect, 'trigger' | 'conditions' | 'action' | 'chance' | 'target'>): number {
  let c = actionValue(e.action) * FREQ[e.trigger] * e.chance;
  for (let i = 0; i < e.conditions.length; i++) c *= 0.6;
  if (e.target === 'adjacentFriendly' || e.target === 'allCities' || e.target === 'unitsOfType') c *= 1.5;
  return Math.round(c * 100) / 100;
}

export interface GenCtx {
  /** optional mechanics in play: verbs of a mechanic that is off are never rolled */
  mechanics?: Mechanics;
  resources: string[]; // resource ids
  unitTypes: string[];
  knowledge: string[];
  tags: string[];
  /** Skill trees: the start menu's trees whose power the treePower verb can make, and the tree being generated */
  trees?: { id: string; name: string }[];
  tree?: string;
}

export function makeAction(rng: Rng, kind: ActionKind, ctx: GenCtx, tier: number): Action | null {
  switch (kind) {
    case 'addFace': return { kind, die: rng.pick(['attack', 'defense'] as const), value: rng.range(3, 4 + tier) };
    case 'improveFace': return { kind, die: rng.pick(['attack', 'defense'] as const), amount: 1 };
    case 'removeLowestFace': case 'removeHighestFace': return { kind, die: rng.pick(['attack', 'defense'] as const) };
    case 'movement': return { kind, amount: 1, temporary: true };
    case 'produce': return ctx.resources.length ? { kind, resource: rng.pick(ctx.resources), amount: rng.range(1, 1 + Math.ceil(tier / 2)) } : null;
    case 'ponderBoost': return { kind, amount: rng.range(1, 1 + tier) };
    case 'reveal': return { kind, what: 'tiles' };
    case 'retreat': case 'push': case 'shield': case 'captureInstead': return { kind };
    case 'cityRadius': return { kind, amount: 1 };
    case 'cityDefense': return { kind, value: rng.range(3, 4 + tier) };
    case 'truce': return { kind, turns: rng.range(3, 6) };
    case 'ponderPower': return { kind, amount: rng.range(1, Math.min(3, 1 + Math.floor(tier / 2))), turns: 0 };
    case 'grantAmphibious': case 'canAttackWater': return { kind };
    case 'breach': return { kind, amount: rng.range(2, 2 + tier) };
    case 'ranged': return { kind, range: tier >= 3 ? 3 : 2 };
    case 'carry': return { kind, amount: rng.chance(0.7) ? 1 : 2 };
    case 'unload': return { kind };
    case 'island': return { kind };
    case 'raise': return { kind, unit: '' }; // never rolled: set by hand-made content
    case 'waterMovement': return { kind, amount: 1 };
    case 'coastalDefense': return { kind, amount: rng.range(1, 1 + Math.ceil(tier / 2)) };
    case 'reroll': return { kind, keep: 'best' }; // set from the target once the combo is known
    case 'stealFace': return { kind, die: rng.pick(['attack', 'defense'] as const) };
    case 'curseFace': return { kind, die: rng.pick(['attack', 'defense'] as const), turns: rng.range(2, 4) };
    case 'mirror': return { kind, offset: rng.chance(0.3) ? 1 : 0 };
    case 'growDie': return { kind, die: rng.pick(['attack', 'defense'] as const), size: rng.range(8, 12) };
    case 'shrinkDie': case 'crushDie': return { kind, die: rng.pick(['attack', 'defense'] as const), size: rng.range(4, 5) };
    case 'stealThought': return { kind, amount: rng.range(2, 2 + tier * 2) };
    case 'echo': return { kind, amount: rng.range(1, 1 + tier) };
    case 'forget': return { kind, turns: rng.range(2, 4) };
    case 'inspire': return { kind, turns: rng.range(1, 3) };
    case 'razeTerrain': return { kind, to: rng.pick(LAND_TERRAINS) as Terrain };
    case 'spoilFood': case 'slay': return { kind };
    case 'cityWard': case 'blessAll': case 'curseFoes': return { kind, amount: 1, turns: 2 }; // never rolled: no list of verbs holds it
    case 'fog': return { kind, turns: rng.range(2, 3), radius: 1 };
    case 'sight': return { kind, amount: rng.chance(0.75) ? 1 : 2 };
    case 'blind': return { kind, turns: rng.range(1, 3) };
    case 'scry': return { kind, turns: rng.range(2, 4) };
    case 'prolong': return { kind, turns: rng.range(2, 5) };
    case 'envoy': return { kind, turns: rng.range(4, 8) };
    case 'tariff': return { kind, amount: 1 };
    case 'barter': return { kind, amount: rng.range(2, 2 + tier * 2) };
    case 'scholars': return { kind, amount: rng.range(2, 2 + tier * 2) };
    case 'stealLore': return { kind };
    case 'heal': return { kind, amount: rng.range(2, 3 + tier) };
    case 'toughness': return { kind, amount: rng.range(2, 2 + tier * 2) };
    case 'pierce': return { kind, amount: rng.range(1, 1 + Math.floor(tier / 2)) };
    case 'regenerate': return { kind, amount: rng.range(1, 2) };
    case 'acclaim': return { kind, amount: rng.range(1, 1 + tier) };
    case 'bane': return { kind, amount: rng.range(1, 2) };
    case 'eureka': return { kind, tier: Math.max(1, Math.min(3, tier)) };
    case 'smite': return { kind, power: 4 + tier * 2 };
    case 'blight': return { kind, amount: rng.range(1, 1 + tier) };
    case 'attune': return { kind, amount: rng.range(1, 2) };
    case 'channel': return { kind };
    case 'empower': return { kind, what: 'power' };
    case 'mentor': return { kind, amount: rng.range(2, 4) };
    case 'tame': return { kind };
    case 'ward': return { kind, radius: rng.range(1, 2) };
    case 'fortify': return { kind, amount: rng.range(1, 1 + Math.ceil(tier / 2)) };
    case 'culture': return { kind, amount: rng.range(1, 1 + Math.floor(tier / 2)) };
    case 'amplify': return { kind, amount: 5 * rng.range(2, 3 + tier) };
    case 'mana': return { kind, amount: rng.range(1, 1 + Math.floor(tier / 2)) };
    case 'treePower': {
      // Skill trees: the power of one of the start menu's trees (the tree being generated, else any of them)
      const t = ctx.trees?.find(x => x.id === ctx.tree) ?? (ctx.trees?.length ? rng.pick(ctx.trees) : undefined);
      return t ? { kind, tree: t.id, name: t.name, amount: rng.range(1, 1 + Math.floor(tier / 2)) } : null;
    }
    case 'grow': return { kind, amount: rng.range(1, 1 + Math.ceil(tier / 2)) };
    case 'delve': return { kind };
    case 'command': return { kind, amount: rng.range(1, 1 + Math.floor(tier / 2)) };
    case 'charter': return { kind, amount: 1 };
    case 'buildingSlots': return { kind, amount: 1 };
    case 'coin': return { kind, amount: rng.range(1, 2 + tier) };
    case 'shelter': return { kind, amount: rng.range(1, 1 + tier) };
    case 'marvel': return { kind, amount: rng.range(1, 1 + tier) };
    case 'aid': return { kind, amount: tier >= 3 ? 2 : 1 };
    case 'rollAura': return { kind, amount: 1 };
    case 'tutor': return { kind, stat: rng.int(STATS.length), amount: rng.range(1, 1 + Math.ceil(tier / 2)) };
    case 'sway': return { kind, axis: rng.int(AXES.length), pole: rng.chance(0.5) ? 1 : 0, amount: rng.range(1, 2) };
    case 'delight': return { kind, amount: rng.range(1, 1 + Math.ceil(tier / 2)) };
    case 'plunder': return { kind, amount: rng.range(5, 10) * tier };
    case 'beckon': return { kind };
    case 'rouse': return { kind, turns: rng.range(2, 3 + Math.floor(tier / 2)) };
    case 'bounty': return { kind, amount: rng.range(2, 3 + tier) };
    case 'hasten': return { kind, amount: rng.range(1, 2) };
    case 'perennial': return { kind };
    case 'zeal': return { kind, amount: rng.range(2, 3 + tier * 2) };
    case 'industry': return { kind, amount: rng.range(1, 1 + Math.ceil(tier / 2)) };
    case 'summon': return { kind, turns: rng.range(2, 3) };
    case 'convert': return { kind, chance: rng.pick([0.25, 0.35, 0.5]) };
    case 'upkeep': return { kind, amount: rng.range(1, Math.min(2, Math.max(1, tier - 1))) };
    case 'tribute': return { kind, amount: rng.range(2, 2 + tier * 2) };
    case 'harvest': return { kind, amount: rng.range(1, 1 + Math.ceil(tier / 2)), turns: 0 }; // turns set from the trigger
    case 'spoil': return { kind, amount: rng.range(1, 2), turns: rng.range(2, 4) };
    case 'siege': return { kind, amount: rng.range(1, 2) };
    case 'predict': return { kind, turns: rng.range(3, 6) };
    case 'decoy': return { kind, turns: rng.range(2, 3) };
    case 'swapDice': case 'explode': case 'teleport': case 'swap': case 'phase': case 'flood': case 'drain':
    case 'split': case 'sacrifice': case 'plague': case 'ambush': case 'forage': case 'veil': case 'winMatch': return { kind };
    case 'shiftFaces': return { kind, amount: 1 };
    case 'trimLowest': return { kind, amount: 1 };
  }
}

function makeConditions(rng: Rng, trigger: Trigger, ctx: GenCtx, host: Host, domain?: Domain): Condition[] {
  if (trigger === 'passive') return [];
  if (!rng.chance(host === 'face' ? 0.15 : 0.4)) return [];
  const opts: (() => Condition | null)[] = [];
  const unitT = UNIT_TRIGGERS.includes(trigger);
  if (trigger !== 'ponderComplete') {
    if (domain !== 'water') opts.push(() => ({ kind: 'terrain', terrain: rng.pick(LAND_TERRAINS) as Terrain }));
    opts.push(() => ({ kind: 'adjacent', what: rng.pick(['enemy', 'friendly', 'city'] as const) }));
  }
  if (unitT && trigger !== 'turnStart') opts.push(() => rng.chance(0.5) ? { kind: 'moved' } : { kind: 'stayed' });
  if (trigger !== 'ponderComplete' && host !== 'building' && domain !== 'water' && domain !== 'land') opts.push(() => rng.chance(0.5) ? { kind: 'onWater' } : { kind: 'onLand' });
  if (trigger !== 'ponderComplete' && domain !== 'water') opts.push(() => ({ kind: 'adjacentToWater' }));
  if (host === 'building' || (host === 'global' && trigger !== 'ponderComplete')) opts.push(() => ({ kind: 'inCoastalCity' }));
  if (COMBAT_TRIGGERS.includes(trigger)) opts.push(() => ({ kind: 'targetIsNaval' }));
  if (unitT && host === 'global' && ctx.tags.length) opts.push(() => ({ kind: 'unitTag', tag: rng.pick(ctx.tags) }));
  if (ctx.knowledge.length) opts.push(() => ({ kind: 'knows', knowledge: rng.pick(ctx.knowledge) }));
  if (ctx.resources.length) opts.push(() => ({ kind: 'resourceAtLeast', resource: rng.pick(ctx.resources), amount: rng.range(3, 10) }));
  if (ctx.mechanics?.fog !== false && unitT && host !== 'building') opts.push(() => ({ kind: 'unseen' }));
  if (ctx.mechanics?.peace) opts.push(() => ({ kind: 'atPeace' }));
  if (ctx.mechanics?.health && ctx.mechanics?.sequential && (unitT || host === 'building') && trigger !== 'ponderComplete') opts.push(() => ({ kind: 'wounded' }));
  if (ctx.mechanics?.winCentre && unitT && host !== 'building') opts.push(() => ({ kind: 'nearCentre' }));
  if ((ctx.mechanics?.monstersLand || ctx.mechanics?.monstersWater || ctx.mechanics?.monstersAmphibious) && trigger !== 'ponderComplete') opts.push(() => ({ kind: 'nearMonster' }));
  if (ctx.mechanics?.works && unitT && host !== 'building') opts.push(() => ({ kind: 'nearWork' }));
  // seasons: abilities that only work in one season (weighted, so they show up often)
  if (ctx.mechanics?.seasons) for (let i = 0; i < 3; i++) opts.push(() => ({ kind: 'season', season: rng.pick([...SEASONS]) }));
  if (ctx.mechanics?.policies) opts.push(() => ({ kind: 'policiesAtLeast', amount: rng.range(2, 6) }));
  if (ctx.mechanics?.food !== false) opts.push(() => rng.chance(0.6) ? { kind: 'foodSpare', amount: rng.range(1, 4) } : { kind: 'hungry' });
  if (!opts.length) return [];
  const c = rng.pick(opts)();
  return c ? [c] : [];
}

/** Validate an effect for a host. Returns a list of problems (empty = valid). */
export function validateEffect(e: Effect, host: Host, domain?: Domain): string[] {
  const errs: string[] = [];
  const combo = COMBOS[host].find(c => c.trigger === e.trigger && c.target === e.target);
  if (!combo) errs.push(`trigger ${e.trigger} with target ${e.target} is impossible for ${host}`);
  else if (!combo.actions.includes(e.action.kind)) errs.push(`action ${e.action.kind} makes no sense for ${e.trigger}/${e.target}`);
  // never a gift to the foe, nor a curse on your own
  if (e.target === 'enemy' && HELPS.includes(e.action.kind)) errs.push(`${e.action.kind} would help the foe`);
  if (e.target !== 'enemy' && HURTS.includes(e.action.kind)) errs.push(`${e.action.kind} would hurt your own`);
  const kinds = e.conditions.map(c => c.kind);
  if (kinds.includes('moved') && kinds.includes('stayed')) errs.push('contradictory moved/stayed');
  const terrains = e.conditions.filter(c => c.kind === 'terrain');
  if (terrains.length > 1) errs.push('two terrain conditions');
  if (e.trigger === 'turnStart' && (kinds.includes('moved') || kinds.includes('stayed'))) errs.push('moved/stayed is always false at turn start');
  if (e.trigger === 'ponderComplete' && kinds.some(k => k === 'terrain' || k === 'adjacent' || k === 'moved' || k === 'stayed')) errs.push('ponderComplete has no location');
  // no-ops
  const a = e.action;
  if (a.kind === 'rollAura' && (!Number.isSafeInteger(a.amount) || a.amount < 1)) errs.push('roll aura needs a positive whole-number bonus');
  if ((a.kind === 'movement' || a.kind === 'produce' || a.kind === 'harvest' || a.kind === 'ponderBoost' || a.kind === 'improveFace' || a.kind === 'cityRadius') && a.amount <= 0) errs.push('no-op amount');
  // unbounded stacking on repeating triggers
  if (STACKING.includes(a.kind) && !ONE_SHOT.includes(e.trigger) && (!['improveFace', 'stealFace', 'growDie', 'shrinkDie'].includes(a.kind) || e.chance > 0.35)) errs.push('permanent stacking on a repeating trigger');
  // loops: movement-causing actions on enterTile
  if (e.trigger === 'enterTile' && (a.kind === 'push' || a.kind === 'retreat')) errs.push('enterTile loop');
  if (e.target === 'unitsOfType' && !e.unitType) errs.push('unitsOfType without type');
  if (a.kind === 'reveal' && a.what === 'faces') errs.push('enemy dice are already visible, so revealing faces is not a verb');
  if (a.kind === 'truce' && !COMBAT_TRIGGERS.includes(e.trigger)) errs.push('a truce needs a foe');
  if (e.chance <= 0 || e.chance > 1) errs.push('bad chance');
  // passive abilities: always on, no conditions or chance
  if (e.trigger === 'passive' && (e.conditions.length || e.chance !== 1)) errs.push('passive effects are unconditional');
  if (a.kind === 'ponderPower') {
    if (!a.amount || Math.abs(a.amount) > 3) errs.push('ponder power must be ±1..3');
    if (e.trigger === 'passive' && a.turns !== 0) errs.push('passive ponder power has no duration');
    if (e.trigger !== 'passive' && a.turns <= 0) errs.push('triggered ponder power must expire');
  }
  // Food
  if (a.kind === 'harvest') {
    if (e.trigger === 'passive' && a.turns !== 0) errs.push('passive harvest has no duration');
    if (e.trigger !== 'passive' && a.turns <= 0) errs.push('triggered harvest must expire');
    if (a.amount > 3) errs.push('harvest is +1..3 Food');
  }
  if (a.kind === 'spoil' && (a.turns <= 0 || a.amount <= 0)) errs.push('spoil needs an amount and a duration');
  if (['forage', 'siege'].includes(a.kind) && (e.trigger !== 'passive' || host !== 'unit')) errs.push(`${a.kind} is a unit trait`);
  if (a.kind === 'siege' && domain === 'water') errs.push('ships cannot besiege a city from the land side');
  // Fog of war
  if (['sight', 'veil'].includes(a.kind) && e.trigger !== 'passive') errs.push(`${a.kind} is always on`);
  if (a.kind === 'veil' && host !== 'unit') errs.push('only units slip through the fog');
  if (a.kind === 'sight' && (a.amount < 1 || a.amount > 2)) errs.push('sight is +1..2 tiles');
  if (a.kind === 'blind' && (a.turns < 1 || e.target !== 'enemy')) errs.push('blinding needs a foe and a duration');
  if (a.kind === 'scry' && (a.turns < 1 || e.target !== 'owner')) errs.push('scrying is done by a realm, for a while');
  if (kinds.includes('unseen') && !UNIT_TRIGGERS.includes(e.trigger)) errs.push('unseen needs a unit on the map');
  // Health battles
  if (['toughness', 'pierce', 'regenerate', 'tame'].includes(a.kind) && (e.trigger !== 'passive' || host !== 'unit')) errs.push(`${a.kind} is a unit trait`);
  if (a.kind === 'ward' && (e.trigger !== 'passive' || host !== 'building')) errs.push('a ward belongs to a building');
  if (a.kind === 'bane' && e.trigger !== 'passive') errs.push('bane is always on');
  if (a.kind === 'eureka' && COMBAT_TRIGGERS.includes(e.trigger) && e.chance > 0.3) errs.push('a eureka in battle is rare');
  if (a.kind === 'heal' && a.amount < 1) errs.push('no-op heal');
  if (kinds.includes('wounded') && e.trigger === 'ponderComplete') errs.push('wounded needs a unit or a city');
  // Diplomacy
  if (['tariff', 'scholars'].includes(a.kind) && e.trigger !== 'passive') errs.push(`${a.kind} is always on`);
  if (a.kind === 'scholars' && host !== 'global') errs.push('scholars come with a discovery');
  if (a.kind === 'stealLore' && e.trigger !== 'cityCaptured' && e.chance > 0.3) errs.push('stealing lore is rare');
  if (a.kind === 'envoy' && e.chance > 0.3) errs.push('envoys are rare');
  if (a.kind === 'barter' && e.trigger === 'turnStart' && e.chance > 0.35) errs.push('bartering every turn is too much');
  if (kinds.includes('atPeace') && a.kind === 'envoy') errs.push('an envoy is sent in war');
  if (kinds.includes('hungry') && kinds.includes('foodSpare')) errs.push('hungry and well fed at once');
  if (kinds.includes('hungry') && a.kind === 'harvest' && e.trigger !== 'passive') errs.push('a harvest that only comes when hungry flickers');
  // water
  if (WATER_ONLY.includes(a.kind) && host === 'unit' && domain !== 'water' && domain !== 'amphibious') errs.push('water ability on a unit that never swims');
  if (a.kind === 'carry' && domain !== 'water') errs.push('only ships carry');
  if (a.kind === 'unload' && (e.trigger !== 'passive' || host !== 'unit' || domain !== 'water')) errs.push('only a ship sets its cargo down');
  if (a.kind === 'island' && (e.trigger !== 'passive' || host !== 'unit' || domain !== 'water')) errs.push('only a unit of the water turns into an island');
  if (a.kind === 'raise' && (e.trigger !== 'passive' || host !== 'unit' || !a.unit)) errs.push('a unit summons a named unit type beside it');
  if (a.kind === 'canAttackWater' && domain !== 'land') errs.push('only land units need a shore strike');
  if (a.kind === 'breach' && domain !== 'land') errs.push('only land units are siege engines');
  if (host === 'unit' && domain === 'land' && kinds.includes('onWater')) errs.push('a land unit is never on water');
  if (host === 'unit' && domain === 'water' && (kinds.includes('onLand') || kinds.includes('terrain'))) errs.push('a ship is never on land');
  if (kinds.includes('onWater') && kinds.includes('onLand')) errs.push('contradictory water/land');
  if (kinds.includes('targetIsNaval') && !COMBAT_TRIGGERS.includes(e.trigger)) errs.push('naval target needs a fight');
  if (kinds.includes('onWater') && terrains.length) errs.push('terrain and water conditions clash');
  // the new verbs
  if (a.kind === 'reroll' && a.keep !== (e.target === 'enemy' ? 'worst' : 'best')) errs.push('a reroll helps you and hurts the foe');
  if (NEEDS_FOE.includes(a.kind) && !COMBAT_TRIGGERS.includes(e.trigger) && e.trigger !== 'cityCaptured') errs.push(`${a.kind} needs a foe`);
  if (a.kind === 'curseFace' && e.target === 'enemy' && !COMBAT_TRIGGERS.includes(e.trigger)) errs.push('a curse needs a foe');
  if (['explode'].includes(a.kind) && e.trigger !== 'passive' && e.trigger !== 'faceRolled') errs.push('explode works on a roll');
  if (['swap', 'swapDice', 'mirror', 'trimLowest'].includes(a.kind) && e.trigger !== 'combatStart') errs.push(`${a.kind} must be set before the roll`);
  if (['split', 'sacrifice'].includes(a.kind) && e.trigger !== 'combatLose') errs.push(`${a.kind} happens on a lost fight`);
  if (a.kind === 'teleport' && e.trigger !== 'combatLose' && e.trigger !== 'faceRolled') errs.push('teleport is an escape');
  if ((a.kind === 'teleport' || a.kind === 'split') && e.trigger === 'combatLose' && e.chance > 0.35) errs.push('cheating death is rare');
  if (a.kind === 'phase' && e.trigger !== 'combatStart' && e.trigger !== 'faceRolled') errs.push('phase happens in a fight');
  if (['convert', 'upkeep', 'ambush', 'echo', 'forage', 'siege'].includes(a.kind) && e.trigger !== 'passive') errs.push(`${a.kind} is always on`);
  if (a.kind === 'upkeep' && (host !== 'unit' || a.amount < 1)) errs.push('upkeep is a unit drawback');
  if ((a.kind === 'flood' || a.kind === 'drain') && !ONE_SHOT.includes(e.trigger)) errs.push('reshaping the coast happens once');
  if (a.kind === 'razeTerrain' && (domain === 'water' || e.chance > 0.3)) errs.push('razing land is rare and needs land');
  if (a.kind === 'summon' && e.trigger === 'turnStart' && e.chance > 0.25) errs.push('summons are rare');
  if (a.kind === 'decoy' && e.chance > 0.3) errs.push('decoys are rare');
  if (a.kind === 'fog' && (e.trigger === 'turnStart' || e.trigger === 'enterTile') && e.chance > 0.15) errs.push('fog rolls in rarely');
  if (a.kind === 'mirror' && a.offset > 0 && e.chance > 0.3) errs.push('a winning mirror is rare');
  if (a.kind === 'forget' && e.chance > 0.35 && e.trigger !== 'cityCaptured') errs.push('forgetting is rare');
  if ((a.kind === 'phase' || a.kind === 'swap') && e.trigger === 'combatStart' && e.chance > 0.35) errs.push('slipping out of a fight is rare');
  return errs;
}

/** Grammar verbs that belong to an optional mechanic. */
export const MECHANIC_VERBS: Record<keyof Mechanics, ActionKind[]> = {
  food: ['harvest', 'spoil', 'forage', 'siege'],
  fog: ['reveal', 'fog', 'sight', 'blind', 'scry', 'veil'],
  peace: ['prolong', 'envoy'],
  trade: ['tariff', 'barter'],
  lore: ['scholars', 'stealLore'],
  sequential: [],
  instantMoves: [], shootAfterMove: [],
  onePower: [], terrainDefense: [], flanking: [], unitVision: [], fortifying: [], promotions: [], generals: [],
  realtime: [],
  health: ['heal', 'toughness', 'pierce', 'regenerate'],
  winConquest: [], winDominion: [], winScore: ['acclaim'], winCentre: [], winFood: [], winStock: [],
  monstersLand: ['bane', 'tame', 'ward', 'beckon', 'rouse', 'bounty'], monstersWater: ['bane', 'tame', 'ward', 'beckon', 'rouse', 'bounty'], monstersAmphibious: ['bane', 'tame', 'ward', 'beckon', 'rouse', 'bounty'],
  openTree: [], science: ['eureka', 'mentor'], spells: ['smite', 'blight', 'attune', 'channel', 'empower'],
  works: ['fortify', 'industry'], neighbourhood: [], razeCities: [], strictOrder: [], policies: ['culture', 'zeal'], seasons: ['hasten', 'perennial'], wonders: [], production: ['amplify'], cultureTree: ['culture', 'zeal'], magicTree: ['mana'], population: ['grow'], ruins: ['delve'], actionPoints: ['command'], twoWorlds: ['bane', 'tame', 'ward', 'beckon', 'rouse', 'bounty'], draft: [], ranged: ['ranged'], governments: ['charter'], gold: ['coin', 'plunder'], housing: ['shelter'], amenities: ['delight'], naturalWonders: ['marvel'], support: ['aid'], civics: ['sway'], characters: ['tutor'], siegeEngines: ['breach'],
  cityCap: [], settlerCost: [], startUnits: [], basicUnits: [], wideCost: [], settlerStart: [], winScience: [], winCulture: [], winDiplo: [], evenEras: [], strategic: [], bundles: [], happiness: [], tradeRoutes: [], workers: [], greatPeople: [], religion: [], cityStates: [], worldCongress: [], civGrowth: [], borderGrowth: [], civTerrain: [], civCombat: [], civUnits: [], civTech: [], civBuildings: [], civWorks: [], civDomination: [], civWonders: [], civPace: [], civFood: [], civTree: [], civTechYields: [], civEmbark: [], civRoads: [], civWorkerActions: [], civPacts: [], civUpkeep: [], civDeficit: [], starterTree: [], winWonder: ['winMatch'], schoolTrees: ['shiftFaces'], botPersonalities: [], stone: [], altarNature: [], altarDeath: [], altarHoly: [], shrineNature: [], shrineDeath: [], shrineHoly: [], schoolDynasty: [], cityNames: [],
  civ6Tree: [],
  civ6Units: [],
  civ6Combat: [],
  civ6Buildings: [],
  civ6Wonders: [],
  districts: [],
  builderCharges: [],
  boosts: [],
  civ6Civics: [],
  civ6Governments: [],
  loyalty: [],
  governors: [],
  ages: [],
  envoys: [],
  grievances: [],
  alliances: [],
  emergencies: [],
  corps: [],
  traderRoads: [],
  tileWonders: [],
  winReligion: [],
  theology: [],
  disasters: [],
  climate: [],
  civilians: [],
  diceClassBonus: [],
  highGround: [],
  unitMana: [], unitLevels: [], levelChoice: [], levelShared: [],
};
/** Grammar conditions that belong to an optional mechanic. */
export const MECHANIC_CONDITIONS: Record<keyof Mechanics, Condition['kind'][]> = {
  food: ['foodSpare', 'hungry'],
  fog: ['unseen'],
  peace: ['atPeace'],
  trade: [],
  lore: [],
  sequential: [],
  instantMoves: [], shootAfterMove: [],
  onePower: [], terrainDefense: [], flanking: [], unitVision: [], fortifying: [], promotions: [], generals: [],
  realtime: [],
  health: ['wounded'],
  winConquest: [], winDominion: [], winScore: [], winCentre: ['nearCentre'], winFood: [], winStock: [],
  monstersLand: ['nearMonster'], monstersWater: ['nearMonster'], monstersAmphibious: ['nearMonster'],
  openTree: [], science: [], spells: [],
  works: ['nearWork'], neighbourhood: [], razeCities: [], strictOrder: [], policies: ['policiesAtLeast'], seasons: ['season'], wonders: [], production: [], cultureTree: [], magicTree: [], population: [], ruins: [], actionPoints: [], twoWorlds: ['nearMonster'], draft: [], ranged: [], governments: [], gold: [], housing: [], amenities: [], naturalWonders: [], support: [], civics: [], characters: [], siegeEngines: [],
  cityCap: [], settlerCost: [], startUnits: [], basicUnits: [], wideCost: [], settlerStart: [], winScience: [], winCulture: [], winDiplo: [], evenEras: [], strategic: [], bundles: [], happiness: [], tradeRoutes: [], workers: [], greatPeople: [], religion: [], cityStates: [], worldCongress: [], civGrowth: [], borderGrowth: [], civTerrain: [], civCombat: [], civUnits: [], civTech: [], civBuildings: [], civWorks: [], civDomination: [], civWonders: [], civPace: [], civFood: [], civTree: [], civTechYields: [], civEmbark: [], civRoads: [], civWorkerActions: [], civPacts: [], civUpkeep: [], civDeficit: [], starterTree: [], winWonder: [], schoolTrees: [], botPersonalities: [], stone: [], altarNature: [], altarDeath: [], altarHoly: [], shrineNature: [], shrineDeath: [], shrineHoly: [], schoolDynasty: [], cityNames: [],
  civ6Tree: [],
  civ6Units: [],
  civ6Combat: [],
  civ6Buildings: [],
  civ6Wonders: [],
  districts: [],
  builderCharges: [],
  boosts: [],
  civ6Civics: [],
  civ6Governments: [],
  loyalty: [],
  governors: [],
  ages: [],
  envoys: [],
  grievances: [],
  alliances: [],
  emergencies: [],
  corps: [],
  traderRoads: [],
  tileWonders: [],
  winReligion: [],
  theology: [],
  disasters: [],
  climate: [],
  civilians: [],
  diceClassBonus: [],
  highGround: [],
  unitMana: [], unitLevels: [], levelChoice: [], levelShared: [],
};
export function mechanicAllows(m: Mechanics | undefined, k: ActionKind): boolean {
  if (!m) return true;
  // a verb that belongs to several mechanics (monsters of any kind) needs one of them on
  const owners = (Object.keys(MECHANIC_VERBS) as (keyof Mechanics)[]).filter(id => MECHANIC_VERBS[id].includes(k));
  return !owners.length || owners.some(id => m[id]);
}

export function makeEffect(rng: Rng, host: Host, tier: number, ctx: GenCtx, id: string, budget = 99, forceAction?: ActionKind, domain?: Domain): Effect | null {
  for (let attempt = 0; attempt < 40; attempt++) {
    // passive water abilities are handed out deliberately by the generator, not rolled at random
    const allowed = (k: ActionKind) => mechanicAllows(ctx.mechanics, k) && (k !== 'treePower' || !!ctx.trees?.length) && (forceAction === k || !NEVER_ROLLED.includes(k));
    if (forceAction && !allowed(forceAction)) return null;
    const combos = forceAction
      ? COMBOS[host].filter(c => c.actions.includes(forceAction))
      : COMBOS[host].map(c => ({ ...c, actions: c.actions.filter(k => allowed(k) && (c.trigger !== 'passive' || RANDOM_PASSIVE.includes(k))) })).filter(c => c.actions.length);
    if (!combos.length) return null;
    const combo = rng.pick(combos);
    const kind = forceAction ?? rng.pick(combo.actions);
    const action = makeAction(rng, kind, ctx, tier);
    if (!action) continue;
    if (action.kind === 'ponderPower' && combo.trigger !== 'passive') action.turns = rng.range(2, 4);
    if (action.kind === 'harvest' && combo.trigger !== 'passive') action.turns = rng.range(2, 5);
    if (action.kind === 'reroll') action.keep = combo.target === 'enemy' ? 'worst' : 'best';
    let chance = 1;
    if (STACKING.includes(kind) && !ONE_SHOT.includes(combo.trigger)) chance = 0.3;
    else if (kind === 'truce') chance = 0.25;
    else if (kind === 'retreat' && combo.trigger === 'combatStart') chance = 0.3;
    else if (kind === 'captureInstead' && combo.trigger === 'combatStart') chance = 0.35;
    else if (kind === 'shield' && combo.trigger === 'turnStart') chance = 0.25;
    else if (kind === 'razeTerrain') chance = 0.25;
    else if ((kind === 'teleport' || kind === 'split') && combo.trigger === 'combatLose') chance = 0.35;
    else if (kind === 'summon' && combo.trigger === 'turnStart') chance = 0.15;
    else if (kind === 'beckon') chance = 0.25;
    else if (kind === 'decoy') chance = 0.25;
    else if (kind === 'mirror' && action.kind === 'mirror' && action.offset > 0) chance = 0.25;
    else if (kind === 'forget' && combo.trigger !== 'cityCaptured') chance = 0.2;
    else if ((kind === 'phase' || kind === 'swap') && combo.trigger === 'combatStart') chance = 0.3;
    else if (kind === 'plague' && combo.trigger === 'turnStart') chance = 0.3;
    else if (kind === 'stealLore' && combo.trigger !== 'cityCaptured') chance = 0.2;
    else if (kind === 'envoy') chance = 0.25;
    else if (kind === 'eureka' && COMBAT_TRIGGERS.includes(combo.trigger)) chance = 0.25;
    else if (kind === 'barter' && combo.trigger === 'turnStart') chance = 0.3;
    else if (kind === 'fog' && (combo.trigger === 'turnStart' || combo.trigger === 'enterTile')) chance = 0.12;
    const e: Effect = {
      id, trigger: combo.trigger, conditions: makeConditions(rng, combo.trigger, ctx, host, domain), action, target: combo.target,
      chance, cost: 0, text: '', name: '',
    };
    if (e.target === 'unitsOfType') { if (!ctx.unitTypes.length) continue; e.unitType = rng.pick(ctx.unitTypes); }
    if (validateEffect(e, host, domain).length) continue;
    e.cost = effectCost(e);
    if (e.cost > budget) continue;
    e.name = `${rng.pick(ADJ)} ${rng.pick(CONCEPTS)}`;
    return e;
  }
  return null;
}

// ---------------------------------------------------------------- descriptions

export interface Namer { resource(id: string): string; unit(id: string): string; knowledge(id: string): string }
export const namerOf = (c: Content): Namer => ({
  resource: id => (id === 'food' ? 'Food' : c.resources[id]?.name ?? id),
  unit: id => c.units[id]?.name ?? id,
  knowledge: id => c.knowledge[id]?.name ?? id,
});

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
  passive: 'Always',
};

function condText(c: Condition, n: Namer): string {
  switch (c.kind) {
    case 'terrain': return `on ${c.terrain}`;
    case 'adjacent': return `next to ${c.what === 'enemy' ? 'an enemy' : c.what === 'friendly' ? 'a friend' : 'a city'}`;
    case 'unitTag': return `if it is ${c.tag}`;
    case 'knows': return `if you know ${n.knowledge(c.knowledge)}`;
    case 'resourceAtLeast': return `if you hold ${c.amount}+ ${n.resource(c.resource)}`;
    case 'foodSpare': return `if you have ${c.amount}+ Food to spare`;
    case 'hungry': return 'while your realm is at its Food limit';
    case 'unseen': return 'while no foe can see it';
    case 'atPeace': return 'while you hold a peace with anyone';
    case 'wounded': return 'while wounded';
    case 'nearCentre': return 'at or next to the centre';
    case 'nearMonster': return 'with a monster within two tiles';
    case 'nearWork': return 'on or next to one of your works';
    case 'policiesAtLeast': return `if you have adopted ${c.amount}+ policies`;
    case 'season': return `in ${c.season}`;
    case 'moved': return 'if it moved';
    case 'stayed': return 'if it held its ground';
    case 'onWater': return 'on water';
    case 'onLand': return 'on land';
    case 'adjacentToWater': return 'by the water';
    case 'inCoastalCity': return 'in a coastal city';
    case 'targetIsNaval': return 'against a ship';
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

export function actionText(a: Action, tgt: string, n: Namer): string {
  const die = (d: string) => (d === 'attack' ? 'Attack' : 'Defense');
  switch (a.kind) {
    case 'addFace': return `${tgt} gains a ${a.value} face on its ${die(a.die)} Die`;
    case 'improveFace': return `${tgt}: lowest ${die(a.die)} face +${a.amount}`;
    case 'removeLowestFace': return `${tgt} loses its lowest ${die(a.die)} face`;
    case 'removeHighestFace': return `${tgt} loses its highest ${die(a.die)} face`;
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
    case 'ponderPower': return `${a.amount > 0 ? '+' : '−'}${Math.abs(a.amount)} ponder power${a.turns > 0 ? ` for ${a.turns} turns` : ''}`;
    case 'grantAmphibious': return `${tgt} can enter water`;
    case 'carry': return `${tgt} carries ${a.amount} land unit${a.amount > 1 ? 's' : ''}`;
    case 'unload': return `${tgt} can set a unit it carries down on land next to it (the Unload skill)`;
    case 'raise': return `${tgt} can summon a ${n.unit(a.unit)} on an empty land tile next to it, using all its movement (it must not have moved)`;
    case 'island': return `${tgt} can turn into an island where it stands on the water, and a city of yours rises on it (the Turn to island skill)`;
    case 'canAttackWater': return `${tgt} can strike units on adjacent water`;
    case 'breach': return `${tgt} can attack only cities (and the units in them), never units in the field; +${a.amount} against cities`;
    case 'ranged': return `${tgt} shoots at foes up to ${a.range} tiles away instead of moving; the target cannot strike back`;
    case 'waterMovement': return `${tgt} gets +${a.amount} movement on water`;
    case 'coastalDefense': return `${tgt}'s walls roll +${a.amount} against attacks from the water`;
    case 'reroll': return a.keep === 'best' ? `${tgt} rolls twice and keeps the better` : `${tgt} rolls twice and keeps the worse`;
    case 'swapDice': return `${tgt} rolls its other die this fight`;
    case 'trimLowest': return `${tgt} sets aside its ${a.amount === 1 ? 'weakest face' : `${a.amount} weakest faces`} from its Attack and Defense dice for this fight`;
    case 'stealFace': return `${tgt} takes the foe's best ${die(a.die)} face`;
    case 'curseFace': return `${tgt} gets a 1 face on its ${die(a.die)} Die for ${a.turns} turns`;
    case 'explode': return tgt === 'it' ? 'when its highest face comes up, it rolls again and adds' : `${tgt} rolls again and adds`;
    case 'mirror': return a.offset > 0 ? `${tgt} rolls the foe's number plus ${a.offset}` : `${tgt} rolls exactly the foe's number`;
    case 'growDie': return `${tgt}'s ${die(a.die)} Die grows to ${a.size} faces`;
    case 'shrinkDie': return `${tgt}'s ${die(a.die)} Die sheds its lowest faces down to ${a.size}`;
    case 'crushDie': return `${tgt}'s ${die(a.die)} Die loses its highest faces down to ${a.size}`;
    case 'stealThought': return `${tgt === 'you' ? 'you take' : tgt + ' takes'} up to ${a.amount} thought from the foe's pondering`;
    case 'echo': return `whenever a foe discovers something, your pondering advances by ${a.amount}`;
    case 'forget': return `the foe forgets one discovery for ${a.turns} turns`;
    case 'inspire': return `your ponder power gains a city's worth for ${a.turns} turn${a.turns > 1 ? 's' : ''}`;
    case 'teleport': return `${tgt} vanishes to your nearest city instead (a dying unit escapes this way only once)`;
    case 'swap': return `${tgt} trades places with an adjacent friend, who fights instead`;
    case 'phase': return `${tgt} slips past the foe to the tile beyond`;
    case 'razeTerrain': return `the land beneath ${tgt} becomes ${a.to}`;
    case 'slay': return `${tgt} is destroyed`;
    case 'spoilFood': return 'the Food resource there is destroyed';
    case 'curseFoes': return `every enemy unit gets -${a.amount} on every face of its Defense die for ${a.turns} turns`;
    case 'blessAll': return `all your units and cities get +${a.amount} on every face of their dice for ${a.turns} turns`;
    case 'cityWard': return `that city gets +${a.amount} on every face of its defence die for ${a.turns} turns`;
    case 'flood': return `a tile next to ${tgt} sinks into water`;
    case 'drain': return `a water tile next to ${tgt} is drained into plains`;
    case 'fog': return `a fog hides the land around ${tgt} from foes for ${a.turns} turns`;
    case 'sight': return tgt === 'you' ? `your units and cities see ${a.amount} tile${a.amount > 1 ? 's' : ''} further` : `${tgt} sees ${a.amount} tile${a.amount > 1 ? 's' : ''} further`;
    case 'blind': return `${tgt} is blinded for ${a.turns} turn${a.turns > 1 ? 's' : ''}: it sees only its own tile`;
    case 'scry': return `${tgt === 'you' ? 'you watch' : tgt + ' watches'} the land around the nearest foe city for ${a.turns} turns`;
    case 'veil': return 'foes see it only from right next to it';
    case 'heal': return `${tgt} mends ${a.amount} health`;
    case 'toughness': return `it has ${a.amount} more health`;
    case 'pierce': return `every blow it lands does ${a.amount} more damage`;
    case 'regenerate': return `it mends ${a.amount} health every round, wherever it stands`;
    case 'acclaim': return `${tgt === 'you' ? 'your' : tgt + "'s"} score rises by ${a.amount} for good`;
    case 'winMatch': return `${tgt === 'you' ? 'you win' : tgt + ' wins'} the match`;
    case 'shiftFaces': return `every face of ${tgt === 'you' ? 'your units\'' : tgt + '\'s'} ${a.die ? `${a.die === 'attack' ? 'Attack' : 'Defense'} die` : 'Attack and Defense dice'} ${a.amount < 0 ? `drops by ${-a.amount}` : `rises by ${a.amount}`}${a.turns ? ` for ${a.turns} turns` : ', for good'}`;
    case 'bane': return `${tgt === 'you' ? 'your units roll' : tgt + ' rolls'} ${a.amount} higher against monsters`;
    case 'tame': return 'a monster it beats is tamed and joins you';
    case 'eureka': return `a eureka: your current research step is learned at once if it is tier ${a.tier} or lower (otherwise it gains a tier-${a.tier} step's worth)`;
    case 'mentor': return `discoveries related to ones you know cost ${a.amount} less research`;
    case 'smite': return `a bolt strikes ${tgt} (1-${a.power} against its defense; a hit destroys it)`;
    case 'blight': return `the foe loses ${a.amount} of every resource it holds`;
    case 'attune': return `your spells cost ${a.amount} less of each resource`;
    case 'channel': return 'every spell of yours is ready to cast again';
    case 'empower': return ({ power: 'the spell grows stronger', cheaper: 'the spell costs less', radius: 'the spell reaches farther', quicker: 'the spell is ready sooner' } as const)[a.what];
    case 'culture': return `+${a.amount} culture each turn`;
    case 'mana': return `+${a.amount} magic each turn`;
    case 'treePower': return `+${a.amount} ${a.name.toLowerCase()} each turn`;
    case 'grow': return `+${a.amount} Food for this city's growth each turn`;
    case 'beckon': return tgt === 'this city' ? 'a monster within 2 tiles of this city leaves the Wilds and joins you' : 'a monster next to it leaves the Wilds and joins you';
    case 'rouse': return `the monsters turn on your rivals for ${a.turns} turns: they hunt their units, raid their cities, and leave yours alone`;
    case 'bounty': return `${tgt === 'you' ? 'every monster your units slay brings' : 'every monster it slays brings'} ${a.amount} thought`;
    case 'sway': return `your realm leans ${a.amount} toward ${AXES[a.axis][a.pole]}`;
    case 'tutor': return `your heir gains +${a.amount} ${STATS[a.stat]} (your ruler, if there is no heir)`;
    case 'aid': return `the unit it escorts rolls +${a.amount} in every fight`;
    case 'rollAura': return `other friendly units on adjacent tiles get +${a.amount} to attack, defense, and ranged rolls. Only the strongest such bonus applies`;
    case 'marvel': return tgt === 'you' ? `+${a.amount} production in every city of yours` : `+${a.amount} production each turn`;
    case 'shelter': return tgt === 'you' ? `+${a.amount} housing in every city of yours` : `+${a.amount} housing in ${tgt}`;
    case 'delight': return tgt === 'you' ? `+${a.amount} ${a.amount === 1 ? 'amenity' : 'amenities'} in every city of yours` : `+${a.amount} ${a.amount === 1 ? 'amenity' : 'amenities'} in ${tgt}`;
    case 'coin': return tgt === 'you' ? `+${a.amount} gold each turn` : `+${a.amount} gold each turn in ${tgt}`;
    case 'plunder': return `you gain ${a.amount} gold`;
    case 'buildingSlots': return `+${a.amount} building ${a.amount === 1 ? 'slot' : 'slots'} in ${tgt === 'you' ? 'every city of yours' : tgt}`;
    case 'charter': return `+${a.amount} wildcard policy ${a.amount === 1 ? 'slot' : 'slots'} for your government`;
    case 'command': return `+${a.amount} ${a.amount === 1 ? 'action point' : 'action points'} each turn`;
    case 'delve': return tgt === 'you' ? 'your units spring no traps in ruins, and find more there' : 'springs no traps in ruins, and finds more there';
    case 'amplify': return tgt === 'you' ? `+${a.amount}% production in every city of yours` : `+${a.amount}% production in ${tgt}`;
    case 'hasten': return `the season turns ${a.amount === 1 ? 'one season' : `${a.amount} seasons`} ahead, for everyone`;
    case 'perennial': return 'its seasonal abilities work in every season';
    case 'zeal': return `${tgt === 'you' ? 'you gain' : tgt + ' gains'} ${a.amount} culture`;
    case 'fortify': return `your units on it or next to it roll ${a.amount} higher when defending`;
    case 'industry': return `the city whose land it stands on gets +${a.amount} production`;
    case 'ward': return `monsters will not come within ${a.radius} ${a.radius === 1 ? 'tile' : 'tiles'} of this city's land`;
    case 'prolong': return `every peace you hold lasts ${a.turns} turns longer`;
    case 'envoy': return `an envoy offers the foe peace for ${a.turns} turns`;
    case 'tariff': return `every resource you receive in a deal comes with ${a.amount} extra`;
    case 'barter': return `you swap up to ${a.amount} of your most plentiful resource for your scarcest`;
    case 'scholars': return `every discovery you receive in a deal advances your pondering by ${a.amount}`;
    case 'stealLore': return `${tgt === 'you' ? 'you learn' : tgt + ' learns'} one discovery the foe knows and you don't`;
    case 'split': return `${tgt} leaves a weaker copy of itself behind`;
    case 'summon': return `a unit answers ${tgt === 'you' ? 'your' : 'the'} call nearby for ${a.turns} turns`;
    case 'convert': return `foes beaten next to it may join you (${Math.round(a.chance * 100)}%)`;
    case 'sacrifice': return `${tgt} passes its best faces to an adjacent friend`;
    case 'upkeep': return `it eats ${a.amount} of the resource it is made from each turn; unfed, it is slowed`;
    case 'tribute': return `${tgt === 'you' ? 'you take' : tgt + ' takes'} up to ${a.amount} of the foe's most plentiful resource`;
    case 'harvest': return `your Food limit rises by ${a.amount}${a.turns > 0 ? ` for ${a.turns} turns` : ''}`;
    case 'spoil': return `the foe loses ${a.amount} Food for ${a.turns} turns`;
    case 'forage': return 'it eats no Food outside your territory';
    case 'siege': return `enemy cities next to it give ${a.amount} less Food`;
    case 'plague': return `foes next to ${tgt} get a 1 face on both dice this turn`;
    case 'ambush': return 'when a foe moves onto it while it holds still, it strikes first';
    case 'predict': return `you see what foes build and ponder for ${a.turns} turns`;
    case 'decoy': return `a false ${tgt === 'it' ? 'copy of it' : 'unit'} shows up nearby to foes for ${a.turns} turns`;
  }
}

export function describeEffect(e: Effect, n: Namer): string {
  if (e.trigger === 'passive') {
    const t = actionText(e.action, 'it', n);
    return t[0].toUpperCase() + t.slice(1) + '.';
  }
  const conds = e.conditions.map(c => condText(c, n)).join(', ');
  const chance = e.chance < 1 ? ` (${Math.round(e.chance * 100)}% chance)` : '';
  const body = actionText(e.action, targetText(e.target, e, n), n);
  return `${TRIGGER_TEXT[e.trigger]}${conds ? ' ' + conds : ''}: ${body}${chance}.`;
}

/** Short glyph id for effect faces (used by the renderer to draw a mark). */
export function faceGlyph(e: Effect): string {
  return e.action.kind;
}
