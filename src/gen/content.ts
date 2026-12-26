// Generates all per-match content: resources, units, buildings, effects, knowledge graph, techs.
import { Rng } from '../core/rng';
import type {
  Action, Adjacency, BranchDef, BuildingDef, CardDef, CivicDef, CardKind, GovernmentDef, SlotKind, PolicyDef, Content, Die, Domain, Effect, KnowledgeDef, ResourceDef, SpellDef, SpellTarget, TechDef, Terrain, TraitDef, UnitTypeDef, WorkDef,
} from '../core/types';
import { AXES, clampTree, DEFAULT_MECHANICS, LAND_TERRAINS, TERRAINS, type Mechanics, type SkillTree, type TreeShape } from '../core/types';
import { knowledgeNeedsIn, simplifyDie } from '../core/engine';
import { matchTrees, type TreeDef } from '../core/treeDefs';
import { actionText, describeEffect, makeAction, makeEffect, mechanicAllows, validateEffect, type GenCtx, type Namer } from './effects';
import { applyTheme, type TreeTheme } from './themes';
import { CIV6_CIVICS, CIV6_CIVIC_ERA } from './civ6civics';
import { CIV6_CARD_NAMES, CIV6_GOVERNMENTS } from './civ6governments';
import { ADJ, BUILDING_NOUNS, CONCEPTS, MONSTER_NOUNS, ROLE_NOUNS, SPELL_NOUNS, WORK_NOUNS, BRANCH_NOUNS, POLICY_NOUNS, WONDER_NOUNS, GOVERNMENT_NOUNS, CARD_NOUNS, NATURAL_NOUNS, resourceName, root, uniqueName } from './names';

export const UNIT_BUDGET = (tier: number) => 7.5 + tier * 2.6;

type Role = 'striker' | 'guard' | 'runner' | 'sage' | 'hybrid';
/** budget value of one point of ponder power on a unit */
const PONDER_POINT = 1.1;

function makeDie(rng: Rng, mean: number, faces = 6): Die {
  // spread values around mean, keep within 1..10
  const d: Die = [];
  const spread = rng.range(1, 3);
  for (let i = 0; i < faces; i++) {
    const offset = Math.round(((i / (faces - 1)) * 2 - 1) * spread);
    d.push({ value: Math.max(1, Math.min(10, Math.round(mean + offset + (rng.next() - 0.5)))) });
  }
  return d.sort((a, b) => a.value - b.value);
}

/** Dice come in many sizes. Small dice are steadier on the page; big ones hold more surprises (and room for effect faces). */
const FACE_COUNTS = [4, 5, 6, 8, 10, 12];
const FACE_WEIGHTS = [16, 8, 30, 24, 14, 8];
function pickFaces(rng: Rng): number {
  let r = rng.next() * FACE_WEIGHTS.reduce((a, b) => a + b, 0);
  for (let i = 0; i < FACE_COUNTS.length; i++) { r -= FACE_WEIGHTS[i]; if (r < 0) return FACE_COUNTS[i]; }
  return 6;
}

const dieMean = (d: Die) => d.reduce((s, f) => s + f.value, 0) / d.length;

export function generateContent(seed: number, treeShape?: Partial<TreeShape>, mech: Partial<Mechanics> = {}, theme?: TreeTheme, trees?: SkillTree[]): Content {
  const c = generateRaw(seed, treeShape, mech, trees);
  return theme ? applyTheme(c, theme) : c;
}
function generateRaw(seed: number, treeShape?: Partial<TreeShape>, mech: Partial<Mechanics> = {}, skillTrees?: SkillTree[]): Content {
  const mechanics: Mechanics = { ...DEFAULT_MECHANICS, ...mech };
  // Skill trees: the trees besides Knowledge, and the new ones whose power the grammar can make (treePower)
  const treeDefs = matchTrees(id => !!mechanics[id], skillTrees);
  const powerTrees = treeDefs.filter(t => t.power === 'treePower').map(t => ({ id: t.id, name: t.name }));
  const food = mechanics.food;
  const tree = clampTree(treeShape);
  const { depth, breadth } = tree;
  /** how many things land in each tier: tier 1 gets `first`, middle tiers `rest`, all scaled by breadth */
  const perTier = (n: number) => Math.max(1, Math.round(n * breadth));
  /** tier of the i-th item when tiers 1..top hold perTier(first), perTier(rest), ...; the remainder goes to the top tier */
  const tierOf = (i: number, first: number, rest: number, top: number) => {
    let edge = perTier(first);
    for (let t = 1; t < top; t++) { if (i < edge) return t; edge += perTier(rest); }
    return top;
  };
  const rng = Rng.derive(seed, 'content');
  const usedNames = new Set<string>();
  const effects: Record<string, Effect> = {};
  let effN = 0;

  // ---------------- resources
  const nRes = rng.range(4, 6);
  const resources: Record<string, ResourceDef> = {};
  const terrainResources = Object.fromEntries(TERRAINS.map(t => [t, [] as string[]])) as Record<Terrain, string[]>;
  const lands = rng.shuffle([...LAND_TERRAINS]);
  for (let i = 0; i < nRes; i++) {
    const id = `r${i}`;
    const ts: Terrain[] = [lands[i % lands.length]];
    if (rng.chance(0.45)) {
      const extra = rng.pick(LAND_TERRAINS.filter(t => !ts.includes(t)));
      ts.push(extra);
    }
    resources[id] = { id, name: resourceName(rng, usedNames), terrains: ts, glyph: rng.int(1e6) };
    for (const t of ts) terrainResources[t].push(id);
  }
  for (const t of LAND_TERRAINS) if (!terrainResources[t].length) {
    const r = resources[rng.pick(Object.keys(resources))];
    r.terrains.push(t);
    terrainResources[t].push(r.id);
  }
  // water-only resources
  const nWaterRes = rng.range(1, 2);
  for (let i = 0; i < nWaterRes; i++) {
    const id = `r${nRes + i}`;
    resources[id] = { id, name: resourceName(rng, usedNames), terrains: ['water'], glyph: rng.int(1e6) };
    terrainResources.water.push(id);
  }
  const resIds = Object.keys(resources);
  const landResIds = resIds.filter(r => !resources[r].terrains.includes('water'));
  const waterResIds = resIds.filter(r => resources[r].terrains.includes('water'));

  const namer: Namer = {
    resource: id => resources[id]?.name ?? id,
    unit: id => units[id]?.name ?? id,
    knowledge: id => knowledge[id]?.name ?? id,
  };

  const baseCtx = (): GenCtx => ({ mechanics, resources: resIds, unitTypes: Object.keys(units).filter(u => u !== 'settler'), knowledge: Object.keys(knowledge), tags: ['swift', 'stalwart', 'fierce', 'learned'], ...(powerTrees.length ? { trees: powerTrees } : {}) });
  const newEffect = (host: Parameters<typeof makeEffect>[1], tier: number, budget?: number, force?: Parameters<typeof makeEffect>[6], domain?: Domain) => {
    const e = makeEffect(rng, host, tier, baseCtx(), `e${effN++}`, budget, force, domain);
    if (e) effects[e.id] = e;
    return e;
  };

  // ---------------- units
  const units: Record<string, UnitTypeDef> = {};
  const settler: UnitTypeDef = {
    id: 'settler', name: 'Settler', attack: [{ value: 1 }, { value: 1 }, { value: 2 }, { value: 2 }], defense: [{ value: 1 }, { value: 2 }, { value: 2 }, { value: 3 }],
    movement: 2, ponderPower: 0, canFound: true, domain: 'land', cost: 14, resources: {}, food: 1, tags: [], effects: [], tier: 0, sigil: 1,
  };
  units.settler = settler;

  const knowledge: Record<string, KnowledgeDef> = {};
  let kN = 0;
  const addK = (k: Omit<KnowledgeDef, 'id'>) => { const id = `k${kN++}`; knowledge[id] = { id, ...k }; return knowledge[id]; };

  // resource knowledge (tier 1), from its terrains
  const resK: Record<string, KnowledgeDef> = {};
  for (const r of Object.values(resources)) {
    resK[r.id] = addK({
      name: `${r.name} Lore`, tier: 1, kind: 'resource', unlocks: { resource: r.id }, related: [],
      sources: r.terrains.map(t => `terrain:${t}`), text: `Reveals ${r.name}, found in ${r.terrains.join(' and ')} land.`,
    });
  }

  // land units: 4 in tier 1, 3 in each middle tier, and a few (or none) at the top (standard: 9-13 in 4 tiers)
  let below = perTier(4);
  for (let t = 2; t < depth; t++) below += perTier(3);
  const extra = Math.round((rng.range(9, 13) - 10) * breadth);
  // a custom depth always reaches its top tier; the standard tree keeps its old 9-13 (sometimes no tier-4 unit)
  const nUnits = Math.max(depth, below + (depth === 4 && breadth === 1 ? extra : Math.max(1, extra)));
  const roles: Role[] = ['striker', 'guard', 'runner', 'sage', 'hybrid'];
  interface Plan { tier: number; role: Role; domain: Domain; home?: 'land' | 'water' }
  const plans: Plan[] = [];
  for (let i = 0; i < nUnits; i++) {
    const tier = tierOf(i, 4, 3, depth);
    const role: Role = i < roles.length ? roles[(i + rng.int(5)) % 5] : rng.pick(roles);
    plans.push({ tier, role, domain: 'land' });
  }
  // ships: 2-3 of them, tier 2+; a carrier (runner) is common but not guaranteed
  const nShips = Math.max(1, Math.round(rng.range(2, 3) * breadth));
  const shipRoles: Role[] = rng.chance(0.75) ? ['runner', rng.pick(['striker', 'guard'] as Role[])] : [rng.pick(['striker', 'guard'] as Role[]), 'hybrid'];
  while (shipRoles.length < nShips) shipRoles.push(rng.pick(['striker', 'guard', 'hybrid'] as Role[]));
  shipRoles.length = Math.max(1, Math.min(shipRoles.length, nShips));
  for (const role of shipRoles) { const hi = 3 + (rng.chance(0.3) ? 1 : 0); plans.push({ tier: rng.range(2, Math.min(depth, hi)), role, domain: 'water' }); }
  if (rng.chance(0.6)) plans.push({ tier: rng.range(2, Math.min(3, depth)), role: rng.pick(['striker', 'hybrid', 'runner'] as Role[]), domain: 'amphibious', home: 'land' });

  plans.forEach((plan, i) => {
    const { tier, role, domain } = plan;
    const budget = UNIT_BUDGET(tier);
    let move = role === 'runner' ? 3 : role === 'sage' ? 1 : rng.chance(0.3) ? 2 : 1;
    if (domain === 'water') move += 1;
    if (tier >= 3 && rng.chance(0.3)) move += 1;
    // ponder power: sages add it; some strong units drain it as the price of better dice (never tier 1)
    let ponderPower = 0;
    if (role === 'sage') ponderPower = tier >= 3 ? 2 : rng.range(1, 2);
    else if (role === 'hybrid' && rng.chance(0.3)) ponderPower = 1;
    else if (tier >= 2 && (role === 'striker' || role === 'hybrid') && rng.chance(0.45)) ponderPower = -rng.range(1, tier >= 3 ? 2 : 1);
    let rem = budget - move * 1.2 - ponderPower * PONDER_POINT;
    const abilityBudget = role === 'hybrid' ? rem * 0.3 : rem * 0.15;
    rem -= abilityBudget;
    const atkShare = role === 'striker' ? 0.65 : role === 'guard' ? 0.35 : role === 'sage' ? 0.4 : 0.5;
    const atkMean = Math.max(1.5, rem * atkShare), defMean = Math.max(1.5, rem * (1 - atkShare));
    const attack = makeDie(rng, atkMean, pickFaces(rng));
    const defense = makeDie(rng, defMean, pickFaces(rng));
    const id = `u${i}`;
    const tags: string[] = [];
    if (move >= 3) tags.push('swift');
    if (dieMean(defense) > dieMean(attack) + 1) tags.push('stalwart');
    if (dieMean(attack) > dieMean(defense) + 1) tags.push('fierce');
    if (ponderPower > 0) tags.push('learned');
    if (domain === 'water') tags.push('naval');
    const nounRole = domain === 'water' ? 'ship' : role;
    const name = uniqueName(rng, usedNames, () => `${rng.pick(ADJ)} ${rng.pick(ROLE_NOUNS[nounRole])}`);
    const req: Record<string, number> = {};
    const pool = domain === 'water' && waterResIds.length && rng.chance(0.7) ? waterResIds : landResIds;
    const r1 = rng.pick(pool);
    req[r1] = 2 + tier * 2;
    if (tier >= 3 && resIds.length > 1 && domain !== 'water') { const r2 = rng.pick(resIds.filter(r => r !== r1)); req[r2] = tier * 2; }
    // Food: most units eat 1 from the realm's Food limit; the heaviest eat 2
    const food = tier >= 3 && rng.chance(0.6) ? 2 : 1;
    units[id] = {
      id, name, attack, defense, movement: move, ponderPower, canFound: false, domain, home: plan.home,
      cost: 8 + tier * 5 + (domain === 'water' ? 2 : 0), resources: req, food, tags, effects: [], tier, sigil: rng.int(1e9),
    };
    // deliberate water abilities
    let ab = abilityBudget;
    if (domain === 'water' && role === 'runner') { const e = newEffect('unit', tier, 99, 'carry', domain); if (e) { units[id].effects.push(e.id); ab -= e.cost * 0.5; } }
    else if (domain === 'water' && rng.chance(0.3)) { const e = newEffect('unit', tier, 99, 'waterMovement', domain); if (e) { units[id].effects.push(e.id); ab -= e.cost; } }
    if (domain === 'land' && tier >= 2 && rng.chance(0.15)) { const e = newEffect('unit', tier, 99, 'canAttackWater', domain); if (e) { units[id].effects.push(e.id); ab -= e.cost; } }
    // a drawback that pays for more: strong land units may eat their own resource every turn
    if (tier >= 2 && domain !== 'water' && rng.chance(0.25)) { const e = newEffect('unit', tier, 99, 'upkeep', domain); if (e) { units[id].effects.push(e.id); ab -= e.cost; } }
    // Food traits: foragers live off the land abroad, besiegers starve the cities they stand by
    if (food && domain !== 'water' && rng.chance(0.2)) { const e = newEffect('unit', tier, 99, rng.chance(0.55) ? 'forage' : 'siege', domain); if (e) { units[id].effects.push(e.id); ab -= e.cost; } }
    // health battles: some units are tougher, hit harder or mend themselves (never rolled when health battles are off)
    if (mechanics.health && mechanics.sequential && rng.chance(0.3)) { const e = newEffect('unit', tier, 99, rng.pick(['toughness', 'pierce', 'regenerate'] as const), domain); if (e) { units[id].effects.push(e.id); ab -= e.cost * 0.5; } }
    // abilities
    for (let k = 0; k < 2 && ab > 0.6; k++) {
      const e = newEffect('unit', tier, ab, undefined, domain);
      if (!e) break;
      units[id].effects.push(e.id);
      ab -= e.cost;
    }
    // effect faces: tier 2+ often have one
    if (tier >= 2 || rng.chance(0.3)) {
      const fe = newEffect('face', tier, 3, undefined, domain);
      if (fe) {
        const die = rng.chance(0.5) ? attack : defense;
        die[rng.int(die.length)].effect = fe.id;
      }
    }
  });
  const unitIds = Object.keys(units).filter(u => u !== 'settler');

  // ---------------- buildings
  const buildings: Record<string, BuildingDef> = {};
  const nB = Math.max(6, Math.round(rng.range(8, 11) * breadth));
  const nHarbor = Math.max(1, Math.round(rng.range(1, 2) * Math.min(1.5, breadth)));
  const topB = Math.max(1, depth - 1);
  const bTypes = (food ? ['producer', 'granary', 'study', 'defense', 'growth', 'drill'] : ['producer', 'study', 'defense', 'growth', 'drill']) as ('producer' | 'granary' | 'study' | 'defense' | 'growth' | 'drill')[];
  for (let i = 0; i < nB + nHarbor; i++) {
    const tier = tierOf(i, 4, 4, topB);
    if (i >= nB) {
      // harbor family: coastal cities only
      const id = `b${i}`;
      const res = rng.pick(waterResIds.length ? waterResIds : resIds);
      const b: BuildingDef = {
        id, name: uniqueName(rng, usedNames, () => `${rng.pick(ADJ)} ${rng.pick(BUILDING_NOUNS.harbor)}`), cost: 12 + tier * 5,
        resources: { [res]: 2 + tier * 2 }, produces: {}, ponderPower: 0, effects: [], tier: Math.max(1, tier - 1), glyph: rng.int(1e9), coastal: true,
      };
      const variant = rng.pick(['yield', 'yard', 'study', 'walls'] as const);
      if (variant === 'yield') { b.waterProduction = 2; if (waterResIds.length) b.produces[rng.pick(waterResIds)] = 1; }
      if (variant === 'yard') b.navalDiscount = 0.3;
      if (variant === 'study') b.ponderPower = 2;
      if (variant === 'walls') { const e = newEffect('building', tier, 99, 'coastalDefense'); if (e) b.effects.push(e.id); b.waterProduction = 3; }
      buildings[id] = b;
      continue;
    }
    const kind = i < bTypes.length ? bTypes[i] : rng.pick(bTypes);
    const res = rng.pick(resIds);
    const id = `b${i}`;
    const b: BuildingDef = {
      id, name: '', cost: 10 + tier * 6, resources: { [res]: 2 + tier * 2 }, produces: {}, ponderPower: 0, effects: [], tier, glyph: rng.int(1e9),
    };
    const prefix = rng.pick(ADJ);
    // names never embed a resource name: the building may be known before the resource is
    if (kind === 'producer') { const pr = rng.pick(resIds); b.produces[pr] = 1 + tier; b.name = uniqueName(rng, usedNames, () => `${rng.pick(ADJ)} ${rng.pick(BUILDING_NOUNS.producer)}`); }
    else b.name = uniqueName(rng, usedNames, () => `${prefix} ${rng.pick(BUILDING_NOUNS[kind])}`);
    if (kind === 'study') b.ponderPower = 1 + tier;
    // granaries raise the realm's Food limit
    if (kind === 'granary') b.produces.food = 1 + tier;
    if (kind === 'defense') { const e = newEffect('building', tier, 99, 'cityDefense'); if (e) b.effects.push(e.id); }
    if (kind === 'growth') { const e = newEffect('building', tier, 99, rng.chance(0.6) ? 'cityRadius' : 'produce'); if (e) b.effects.push(e.id); }
    if (kind === 'drill') { const e = newEffect('building', tier, 99, rng.chance(0.5) ? 'shield' : 'movement'); if (e) b.effects.push(e.id); }
    if (rng.chance(0.3)) { const e = newEffect('building', tier, 2); if (e) b.effects.push(e.id); }
    buildings[id] = b;
  }
  const bIds = Object.keys(buildings);

  // ---------------- knowledge: units and buildings
  const terrainTopics = [...LAND_TERRAINS.map(t => `terrain:${t}`), 'terrain:water'];
  const unitK: Record<string, KnowledgeDef> = {};
  for (const u of Object.values(units)) {
    if (u.id === 'settler') continue;
    const resNode = resK[Object.keys(u.resources)[0]];
    const sources = new Set<string>([`knowledge:${resNode.id}`]);
    // terrain of its resource
    for (const t of resources[Object.keys(u.resources)[0]].terrains) sources.add(`terrain:${t}`);
    if (u.tier <= 1) sources.add('unit:settler');
    if (u.domain !== 'land') sources.add('terrain:water');
    // counters: pondering some other enemy unit can lead here
    const counterOf = unitIds.filter(o => o !== u.id && units[o].tier <= u.tier + 1 && dieMean(u.attack) > dieMean(units[o].defense));
    for (const o of rng.shuffle([...counterOf]).slice(0, 2)) sources.add(`unit:${o}`);
    unitK[u.id] = addK({
      name: `The ${u.name}`, tier: Math.max(1, u.tier), kind: 'unit', unlocks: { unit: u.id }, related: [resNode.id], sources: [...sources],
      text: `Lets your cities train the ${u.name}.`,
    });
  }
  const bK: Record<string, KnowledgeDef> = {};
  for (const b of Object.values(buildings)) {
    const res = Object.keys(b.resources)[0];
    const sources = new Set<string>([`knowledge:${resK[res].id}`, b.coastal ? 'terrain:water' : rng.pick(terrainTopics), rng.pick(terrainTopics)]);
    bK[b.id] = addK({
      name: b.name, tier: b.tier, kind: 'building', unlocks: { building: b.id }, related: [resK[res].id], sources: [...sources],
      text: `Lets your cities raise a ${b.name}.`,
    });
  }
  // knowing a unit or building points you at the resources it needs
  for (const [hostId, k] of [...Object.entries(unitK), ...Object.entries(bK)]) {
    const req = (units[hostId] ?? buildings[hostId]).resources;
    for (const r of Object.keys(req)) {
      const rk = resK[r];
      // studying a foe's unit or building can show you what it is made of
      const topic = units[hostId] ? `unit:${hostId}` : `building:${hostId}`;
      if (!rk.sources.includes(topic)) rk.sources.push(topic);
      if (!rk.related.includes(k.id)) rk.related.push(k.id);
    }
  }
  // derived: units lead to buildings and other units
  for (const b of Object.values(buildings)) {
    const near = rng.shuffle([...unitIds]).slice(0, 2);
    for (const u of near) { bK[b.id].sources.push(`knowledge:${unitK[u].id}`, `unit:${u}`); bK[b.id].related.push(unitK[u].id); }
    bK[b.id].sources.push(`building:${rng.pick(bIds)}`);
  }
  for (const u of unitIds) {
    const k = unitK[u];
    const prev = unitIds.filter(o => o !== u && units[o].tier === units[u].tier - 1);
    for (const o of rng.shuffle([...prev]).slice(0, 2)) { k.sources.push(`knowledge:${unitK[o].id}`); k.related.push(unitK[o].id); }
    if (rng.chance(0.5)) k.sources.push(`building:${rng.pick(bIds)}`);
  }

  // ---------------- bonus knowledge: global effects (new mechanics)
  const nBonus = Math.max(3, Math.round(rng.range(8, 12) * breadth));
  const allK = () => Object.keys(knowledge);
  for (let i = 0; i < nBonus; i++) {
    const tier = 1 + Math.min(depth - 1, Math.floor(i / perTier(3)));
    const e = newEffect('global', tier, 1.5 + tier * 1.2);
    if (!e) continue;
    const name = uniqueName(rng, usedNames, () => `${rng.pick(ADJ)} ${rng.pick(CONCEPTS)}`);
    e.name = name;
    const rel = rng.shuffle(allK()).slice(0, 2);
    const sources = new Set<string>([rng.pick(terrainTopics), rng.pick(terrainTopics)]);
    for (const r of rel) sources.add(`knowledge:${r}`);
    if (rng.chance(0.5)) sources.add(`unit:${rng.pick(unitIds)}`);
    addK({ name, tier, kind: 'bonus', unlocks: { effects: [e.id] }, related: rel, sources: [...sources], text: '' });
  }

  // ---------------- diplomacy: each part in play brings one discovery that works its deals (none when off)
  const DIPLO_BONUS: [keyof Mechanics, Parameters<typeof makeEffect>[6]][] = [['peace', 'prolong'], ['trade', 'tariff'], ['lore', 'scholars'], ['winScore', 'acclaim'], ['science', 'mentor'], ['spells', 'attune'], ['seasons', 'hasten']];
  for (const [part, verb] of DIPLO_BONUS) {
    if (!mechanics[part]) continue;
    const tier = Math.min(depth, 2);
    const e = newEffect('global', tier, 99, verb);
    if (!e) continue;
    const name = uniqueName(rng, usedNames, () => `${rng.pick(ADJ)} ${rng.pick(CONCEPTS)}`);
    e.name = name;
    const rel = rng.shuffle(allK()).slice(0, 2);
    addK({ name, tier, kind: 'bonus', unlocks: { effects: [e.id] }, related: rel, sources: [rng.pick(terrainTopics), ...rel.map(r => `knowledge:${r}`)], text: '' });
  }

  // describe effects now that names exist
  for (const e of Object.values(effects)) e.text = describeEffect(e, namer);
  for (const k of Object.values(knowledge)) if (k.kind === 'bonus') k.text = k.unlocks.effects!.map(id => effects[id].text).join(' ');
  // symmetric relations
  for (const k of Object.values(knowledge)) for (const r of k.related) if (!knowledge[r].related.includes(k.id)) knowledge[r].related.push(k.id);

  // ---------------- techs (upgrades)
  const techs: Record<string, TechDef[]> = {};
  let tN = 0;
  const unitTechActions = (u: UnitTypeDef): Action[] => {
    const acts: Action[] = [
      { kind: 'improveFace', die: dieMean(u.attack) >= dieMean(u.defense) ? 'attack' : 'defense', amount: 2 },
      { kind: 'improveFace', die: dieMean(u.attack) >= dieMean(u.defense) ? 'defense' : 'attack', amount: 2 },
      u.domain === 'land' && u.id !== 'settler' && rng.chance(0.15) ? { kind: 'grantAmphibious' }
        : rng.chance(0.5) ? { kind: 'movement', amount: 1, temporary: false } : { kind: 'addFace', die: 'attack', value: Math.round(dieMean(u.attack)) + 2 },
    ];
    return acts;
  };
  const techName = (base: string, lvl: number) => `${base} ${['I', 'II', 'III', 'IV'][lvl]}`;
  const techText = (a: Action, subj: string): string => {
    switch (a.kind) {
      case 'improveFace': return `${subj}: lowest ${a.die === 'attack' ? 'Attack' : 'Defense'} face +${a.amount}.`;
      case 'movement': return `${subj}: +${a.amount} movement.`;
      case 'addFace': return `${subj}: gains a ${a.value} face on its ${a.die === 'attack' ? 'Attack' : 'Defense'} Die.`;
      case 'produce': return `+${a.amount} ${resources[a.resource].name} each turn.`;
      case 'harvest': return `+${a.amount} Food.`;
      case 'ponderBoost': return `Every city's pondering advances ${a.amount} more each turn.`;
      case 'ponderPower': return `+${a.amount} ponder power.`;
      case 'grantAmphibious': return `${subj}: can enter water (−1 on every face there).`;
      case 'cityDefense': return `All your cities add a ${a.value} face to their walls.`;
      case 'coastalDefense': return `All your cities' walls roll +${a.amount} against attacks from the water.`;
      default: return subj;
    }
  };
  for (const u of Object.values(units)) {
    const acts = unitTechActions(u);
    const list: TechDef[] = acts.map((action, lvl) => ({ id: `t${tN++}`, name: techName(u.name, lvl), topic: `unit:${u.id}`, level: lvl, subject: { unit: u.id }, action, text: techText(action, u.name) }));
    techs[`unit:${u.id}`] = list;
    if (unitK[u.id]) techs[`knowledge:${unitK[u.id].id}`] = unitTechActions(u).map((action, lvl) => ({ id: `t${tN++}`, name: techName(`${u.name} Drill`, lvl), topic: `knowledge:${unitK[u.id].id}`, level: lvl, subject: { unit: u.id }, action, text: techText(action, u.name) }));
  }
  for (const b of Object.values(buildings)) {
    const acts: Action[] = [
      b.produces.food ? { kind: 'harvest', amount: 1, turns: 0 }
        : Object.keys(b.produces).length ? { kind: 'produce', resource: Object.keys(b.produces)[0], amount: 1 }
        : b.effects.some(e => effects[e].action.kind === 'cityDefense') ? { kind: 'cityDefense', value: 4 }
        : b.coastal ? { kind: 'coastalDefense', amount: 1 } : { kind: 'ponderPower', amount: 1, turns: 0 },
      { kind: 'ponderPower', amount: 1, turns: 0 },
    ];
    techs[`building:${b.id}`] = acts.map((action, lvl) => ({ id: `t${tN++}`, name: techName(b.name, lvl), topic: `building:${b.id}`, level: lvl, subject: { building: b.id }, action, text: techText(action, b.name) }));
  }
  for (const r of Object.values(resources)) {
    const k = resK[r.id];
    techs[`knowledge:${k.id}`] = [1, 2].map((amt, lvl) => {
      const action: Action = { kind: 'produce', resource: r.id, amount: amt };
      return { id: `t${tN++}`, name: techName(`${r.name} Craft`, lvl), topic: `knowledge:${k.id}`, level: lvl, subject: { resource: r.id }, action, text: techText(action, r.name) };
    });
  }

  // Food techs: pondering a kind of land can teach you to farm, fish or herd it better
  const FOOD_CRAFT: Record<Terrain, string> = { plains: 'Furrow', forest: 'Forage', hills: 'Terrace', mountains: 'Herding', desert: 'Oasis', water: 'Fishing' };
  if (food) for (const t of TERRAINS) {
    techs[`terrain:${t}`] = [0, 1].map(lvl => {
      const action: Action = { kind: 'harvest', amount: 1, turns: 0 };
      return { id: `t${tN++}`, name: techName(`${FOOD_CRAFT[t]} Lore`, lvl), topic: `terrain:${t}`, level: lvl, subject: { resource: 'food' }, action, text: techText(action, 'Food') };
    });
  }

  // ---------------- roaming monsters: generated last, from their own seed, so they never change anything else
  const roam: Domain[] = [(mechanics.monstersLand || mechanics.twoWorlds) && 'land', mechanics.monstersWater && 'water', mechanics.monstersAmphibious && 'amphibious'].filter(Boolean) as Domain[];
  if (roam.length) {
    const mr = Rng.derive(seed, 'monsters');
    const mctx = (): GenCtx => ({ ...baseCtx(), unitTypes: Object.keys(units).filter(u => u !== 'settler' && !units[u].monster) });
    let mN = 0;
    const mEffect = (host: Parameters<typeof makeEffect>[1], tier: number, budget?: number, force?: Parameters<typeof makeEffect>[6], domain?: Domain) => {
      const e = makeEffect(mr, host, tier, mctx(), `me${mN++}`, budget, force, domain);
      if (e) { effects[e.id] = e; e.text = describeEffect(e, namer); }
      return e;
    };
    // the beasts: one or two of each kind at every strength (tier 1-5)
    for (const domain of roam) for (let tier = 1; tier <= 5; tier++) for (let j = 0; j < (tier <= 3 ? 2 : 1); j++) {
      const id = `m${domain[0]}${tier}${j}`;
      const name = uniqueName(mr, usedNames, () => `${mr.pick(ADJ)} ${mr.pick(MONSTER_NOUNS[domain as 'land'])}`);
      const def: UnitTypeDef = {
        id, name, attack: makeDie(mr, 1.8 + tier * 1.1, pickFaces(mr)), defense: makeDie(mr, 1.6 + tier * 1.0, pickFaces(mr)),
        movement: domain === 'land' ? (mr.chance(0.4) ? 2 : 1) : 2, ponderPower: 0, canFound: false, domain, home: domain === 'amphibious' ? 'land' : undefined,
        cost: 0, resources: {}, food: 1, tags: ['monster'], effects: [], tier, sigil: mr.int(1e9), monster: true,
      };
      units[id] = def;
      // some beasts have a gift from the grammar
      if (mr.chance(0.5)) { const e = mEffect('unit', tier, 1 + tier, undefined, domain); if (e) def.effects.push(e.id); }
    }
    // the realms' answers: a few units are born tamers, a building keeps monsters off, and one discovery makes beast-hunters
    const tamers = Object.values(units).filter(u => !u.monster && !u.canFound && u.domain !== 'water' && u.tier >= 2);
    if (tamers.length) { const u = mr.pick(tamers); const e = mEffect('unit', u.tier, 99, 'tame', u.domain); if (e) u.effects.push(e.id); }
    const bs = Object.values(buildings);
    if (bs.length) { const b = mr.pick(bs); const e = mEffect('building', b.tier, 99, 'ward'); if (e) b.effects.push(e.id); }
    const e = mEffect('global', 1, 99, 'bane');
    if (e) {
      const name = uniqueName(mr, usedNames, () => `${mr.pick(ADJ)} ${mr.pick(CONCEPTS)}`);
      e.name = name;
      const rel = mr.shuffle(Object.keys(knowledge).filter(k => knowledge[k].tier <= 2)).slice(0, 2);
      const k = addK({ name, tier: 2, kind: 'bonus', unlocks: { effects: [e.id] }, related: rel, sources: [`terrain:${mr.pick([...LAND_TERRAINS])}`, ...rel.map(r => `knowledge:${r}`)], text: e.text });
      for (const r of rel) knowledge[r].related.push(k.id);
    }
    // more ways with monsters: a building that calls one over, one that rouses them against rivals, a unit that hunts them for a bounty.
    // From their own seed, so the beasts above stay as they were
    const vr = Rng.derive(seed, 'monsterverbs');
    const vEffect = (host: Parameters<typeof makeEffect>[1], tier: number, force: Parameters<typeof makeEffect>[6], domain?: Domain) => {
      const e = makeEffect(vr, host, tier, mctx(), `mv${mN++}`, 99, force, domain);
      if (e) { effects[e.id] = e; e.text = describeEffect(e, namer); }
      return e;
    };
    const vb = vr.shuffle(Object.values(buildings).filter(b => !b.wonder));
    if (vb[0]) { const e = vEffect('building', vb[0].tier, 'beckon'); if (e) vb[0].effects.push(e.id); }
    if (vb[1]) { const e = vEffect('building', vb[1].tier, 'rouse'); if (e) vb[1].effects.push(e.id); }
    const hunters = Object.values(units).filter(u => !u.monster && !u.canFound && u.domain !== 'water');
    if (hunters.length) { const u = vr.pick(hunters); const e = vEffect('unit', u.tier, 'bounty', u.domain); if (e) u.effects.push(e.id); }
  }

  // ---------------- Global Effects: the spellbook. Generated last, from its own seed; learned and refined like anything else
  // (Skill trees: a tree with usable effects gets a spellbook of its own, made the same way from its own seed, below)
  let spells: Record<string, SpellDef> | undefined;
  const spellbook = (sr: Rng, depth: number, breadth: number, ok: (k: Action['kind']) => boolean, tree?: string, P = '') => {
    spells ??= {};
    const sctx = baseCtx();
    const VERBS: Record<Exclude<SpellTarget, 'ownCity'>, Action['kind'][]> = {
      foeUnit: ['smite', 'smite', 'curseFace', 'removeHighestFace', 'crushDie', 'blind'],
      ownUnit: ['improveFace', 'addFace', 'shield', 'movement', 'heal', 'growDie'],
      army: ['shield', 'improveFace', 'movement', 'heal'],
      tile: ['summon', 'summon', 'fog', 'reveal', 'razeTerrain'],
      foeCity: ['blight', 'tribute', 'stealThought', 'spoil'],
      realm: ['produce', 'harvest', 'ponderBoost', 'acclaim', 'eureka'],
    };
    const targets = sr.shuffle(Object.keys(VERBS) as (keyof typeof VERBS)[]);
    const n = Math.max(3, Math.round(depth * 1.5 * breadth));
    let sN = 0;
    const own = tree ? { tree } : {};
    const learnedBy: string[] = [];
    for (let i = 0; i < n; i++) {
      const tier = Math.min(depth, 1 + Math.floor((i * depth) / n));
      // the first few cover every kind of target
      const target = i < targets.length ? targets[i] : sr.pick(targets);
      const verbs = VERBS[target].filter(ok);
      if (!verbs.length) continue;
      const kind = sr.pick(verbs);
      const action = kind === 'smite' ? { kind: 'smite' as const, power: 4 + tier * 2 } : makeAction(sr, kind, sctx, tier);
      if (!action) continue;
      // a spell is worth its price: stronger than the same verb on a unit or building
      if (action.kind === 'movement') action.amount = 1 + Math.floor(tier / 2);
      if (action.kind === 'produce') action.amount = 6 + tier * 4;
      if (action.kind === 'ponderBoost') action.amount = 4 + tier * 3;
      if (action.kind === 'acclaim') action.amount = 2 + tier;
      if (action.kind === 'blight') action.amount = 2 + tier * 2;
      if (action.kind === 'tribute') action.amount = 3 + tier * 2;
      if (action.kind === 'stealThought') action.amount = 4 + tier * 3;
      if (action.kind === 'heal') action.amount = 3 + tier;
      if (action.kind === 'improveFace') action.amount = 1 + Math.floor(tier / 2);
      if (action.kind === 'harvest') { action.amount = 1 + Math.floor(tier / 2); action.turns = 3 + tier; }
      if (action.kind === 'summon') action.turns = 2 + tier;
      if (action.kind === 'curseFace') action.turns = 2 + tier;
      if (action.kind === 'removeLowestFace' || action.kind === 'removeHighestFace' || action.kind === 'improveFace' || action.kind === 'addFace' || action.kind === 'growDie') action.die = target === 'foeUnit' ? 'defense' : 'attack';
      const id = `${P}s${sN++}`;
      const res = sr.shuffle(landResIds.filter(r => action.kind !== 'produce' || r !== action.resource)).slice(0, tier >= 3 ? 2 : 1);
      const cost = Object.fromEntries(res.map(r => [r, 2 + tier * 2]));
      const radius = (target === 'foeUnit' || target === 'ownUnit') && tier >= 3 && sr.chance(0.4) ? 1 : 0;
      const name = uniqueName(sr, usedNames, () => `${sr.pick(ADJ)} ${sr.pick(SPELL_NOUNS[target])}`);
      const tgt = { foeUnit: 'the foe\'s unit', ownUnit: 'your unit', army: 'every unit of yours', tile: 'there', foeCity: 'you', realm: 'you' }[target];
      const body = action.kind === 'summon' ? `a unit answers your call there for ${action.turns} turns` : action.kind === 'fog' ? `fog covers the land there for ${action.turns} turns` : action.kind === 'reveal' ? 'the land around it is revealed' : action.kind === 'razeTerrain' ? `the land there becomes ${action.to}` : actionText(action, tgt, namer);
      const aim = { foeUnit: 'Cast on a foe\'s unit you can see', ownUnit: 'Cast on one of your units', army: 'Cast on your whole army', tile: 'Cast on a tile you can see', foeCity: 'Cast on a foe\'s city you can see', realm: 'Cast on your realm' }[target];
      const text = `${aim}${radius ? ' (and all around it)' : ''}: ${body}.`;
      spells[id] = { id, name, tier, target, ...own, action, cost, cooldown: 2 + sr.int(3) + (target === 'army' || target === 'realm' ? 2 : 0) + Math.floor(tier / 2), radius, text };
      // the discovery that teaches it: from the land, a related discovery, or a lesser spell
      const rel = sr.shuffle(Object.keys(knowledge).filter(k => knowledge[k].tier < Math.max(2, tier) && knowledge[k].kind !== 'spell' && (!tree || knowledge[k].tree === tree))).slice(0, 2);
      const sources = [...sr.shuffle([...LAND_TERRAINS]).slice(0, 3).map(t => `terrain:${t}`), ...rel.map(r => `knowledge:${r}`)];
      if (learnedBy.length && tier > 1) sources.push(`spell:${spells![sr.pick(learnedBy)].id}`);
      const k = addK({ name, tier, kind: 'spell', unlocks: { spell: id }, related: rel, sources, text, ...own });
      for (const r of rel) knowledge[r].related.push(k.id);
      learnedBy.push(id);
      // refinements: three of power, cost, reach, cooldown; pondering the spell (or research) finds them
      const whats = sr.shuffle((['power', 'cheaper', 'quicker', ...(target === 'foeUnit' || target === 'ownUnit' ? ['radius'] : [])] as ('power' | 'cheaper' | 'quicker' | 'radius')[])).slice(0, 3);
      const word = { power: 'stronger', cheaper: 'costs a quarter less', quicker: 'ready a turn sooner', radius: 'reaches one tile farther' } as const;
      techs[`spell:${id}`] = whats.map((what, lvl) => ({ id: `t${tN++}`, name: `${name} ${['I', 'II', 'III'][lvl]}`, topic: `spell:${id}`, level: lvl, subject: { spell: id }, action: { kind: 'empower', what }, text: `${name}: ${word[what]}.` }));
    }
  };
  if (mechanics.spells) spellbook(Rng.derive(seed, 'spells'), depth, breadth, k => mechanicAllows(mechanics, k));

  // ---------------- Buildings outside cities: works raised on a city's land. Generated last, from their own seed
  let works: Record<string, WorkDef> | undefined;
  if (mechanics.works) {
    works = {};
    const wr = Rng.derive(seed, 'works');
    const wctx = baseCtx();
    const kinds = (['industry', 'fortify', 'produce', 'produce', 'ponderPower', 'harvest', 'sight', 'ward'] as const).filter(k => mechanicAllows(mechanics, k));
    const WHERE: Record<string, Terrain[]> = {
      harvest: ['plains', 'forest', 'hills', 'water'], ponderPower: ['mountains', 'hills', 'desert'], industry: ['forest', 'hills', 'mountains'],
      fortify: ['hills', 'mountains', 'forest', 'plains'], sight: ['hills', 'mountains', 'plains'], ward: [...LAND_TERRAINS],
    };
    const top = Math.max(1, Math.min(3, depth - 1));
    const n = Math.max(kinds.length, Math.round((3 + depth) * breadth));
    for (let i = 0; i < n; i++) {
      // the first few cover every kind (fortify and industry always appear)
      const kind = i < kinds.length ? kinds[i] : wr.pick(kinds);
      const tier = Math.min(top, 1 + Math.floor((i * top) / n));
      let action = makeAction(wr, kind, wctx, tier);
      if (!action) continue;
      let terrains: Terrain[];
      if (action.kind === 'produce') {
        const r = wr.pick(resIds);
        action = { kind: 'produce', resource: r, amount: 1 + Math.floor(tier / 2) };
        terrains = [...resources[r].terrains];
      } else terrains = wr.shuffle([...WHERE[kind]]).slice(0, 2);
      if (action.kind === 'harvest') action.turns = 0;
      if (action.kind === 'ponderPower') action.turns = 0;
      if (action.kind === 'sight') action.amount = Math.max(1, action.amount);
      const id = `w${i}`;
      const name = uniqueName(wr, usedNames, () => `${wr.pick(ADJ)} ${wr.pick(WORK_NOUNS[kind])}`);
      const costRes = tier > 1 ? wr.pick(landResIds) : undefined;
      const body = action.kind === 'ward' ? `monsters will not come within ${action.radius} ${action.radius === 1 ? 'tile' : 'tiles'} of it`
        : action.kind === 'produce' ? `yields ${action.amount} ${resources[action.resource].name} each turn (once you know it)`
        : action.kind === 'sight' ? `you see ${1 + action.amount} tiles around it` : actionText(action, 'it', namer);
      const text = `Raised on ${terrains.join(' or ')} in a city's land: ${body}.`;
      works[id] = { id, name, tier, cost: 8 + tier * 5, resources: costRes ? { [costRes]: tier * 2 } : {}, terrains, action, text, glyph: wr.int(1e9) };
      // the discovery that teaches it: the land it stands on, and what it is made of or yields
      const rel = new Set<string>();
      if (costRes) rel.add(resK[costRes].id);
      if (action.kind === 'produce') rel.add(resK[action.resource].id);
      const lower = Object.keys(knowledge).filter(k => knowledge[k].tier < Math.max(2, tier) && knowledge[k].kind !== 'spell');
      if (lower.length) rel.add(wr.pick(lower));
      const sources = [...terrains.map(t => `terrain:${t}`), ...[...rel].map(r => `knowledge:${r}`)];
      const k = addK({ name, tier, kind: 'work', unlocks: { work: id }, related: [...rel], sources, text });
      for (const r of rel) knowledge[r].related.push(k.id);
    }
  }

  // ---------------- Neighbourhood: what buildings and works gain from the tiles next to them. From its own seed
  if (mechanics.neighbourhood) {
    const nr = Rng.derive(seed, 'neighbourhood');
    const per = (near: Adjacency['near']) => (near === 'plains' || near === 'water' ? 2 : 1);
    const nearOpts = (extra: Adjacency['near'][]): Adjacency['near'][] => [...LAND_TERRAINS, 'water', ...(mechanics.works ? extra : [])];
    for (const b of Object.values(buildings)) {
      const near = b.coastal || b.waterProduction ? 'water' : nr.pick(nearOpts(['work']));
      const gives = Object.keys(b.produces).find(r => r !== 'food') ?? (b.ponderPower > 0 ? 'ponder' : b.produces.food && food ? 'food' : 'production');
      b.adjacency = { near, per: per(near), gives };
    }
    for (const w of Object.values(works ?? {})) {
      const a = w.action;
      const near = nr.pick(nearOpts(['work', 'work', 'city']));
      const gives = a.kind === 'produce' ? a.resource : a.kind === 'harvest' ? 'food' : a.kind === 'ponderPower' ? 'ponder' : 'production';
      w.adjacency = { near, per: per(near), gives };
    }
  }

  // ---------------- Social policies: themed branches of policies, from the effect grammar. From their own seed
  let policies: Content['policies'];
  if (mechanics.policies) {
    const pr = Rng.derive(seed, 'policies');
    const pctx = baseCtx();
    let pN = 0;
    const pEffect = (host: Parameters<typeof makeEffect>[1], tier: number, budget: number, verbs: Action['kind'][], name: string) => {
      // a verb of the branch's theme if one fits, otherwise anything the grammar allows for the realm
      for (const v of pr.shuffle([...verbs])) {
        const e = makeEffect(pr, host, tier, pctx, `pe${pN}`, budget, v as never);
        if (e) { pN++; e.name = name; e.text = describeEffect(e, namer); effects[e.id] = e; return e; }
      }
      const e = makeEffect(pr, host, tier, pctx, `pe${pN++}`, budget);
      if (e) { e.name = name; e.text = describeEffect(e, namer); effects[e.id] = e; }
      return e;
    };
    const THEMES: Action['kind'][][] = [
      ['culture', 'zeal', 'ponderPower', 'acclaim'],
      ['improveFace', 'shield', 'movement', 'captureInstead', 'stealFace', 'bane'],
      ['produce', 'harvest', 'barter', 'tariff', 'tribute'],
      ['ponderPower', 'echo', 'ponderBoost', 'mentor', 'scholars', 'eureka'],
      ['cityDefense', 'cityRadius', 'sight', 'prolong', 'acclaim', 'heal'],
    ];
    const nB = Math.max(3, Math.min(6, Math.round(4 * breadth)));
    const order = [0, ...pr.shuffle([1, 2, 3, 4])];
    const branches: Record<string, BranchDef> = {}, pols: Record<string, PolicyDef> = {};
    for (let i = 0; i < nB; i++) {
      const theme = THEMES[order[i % order.length]];
      const id = `pb${i}`;
      const name = uniqueName(pr, usedNames, () => `The ${pr.pick(ADJ)} ${pr.pick(BRANCH_NOUNS)}`);
      const opener = pEffect('global', 1, 2.5, theme, name);
      const ids: string[] = [];
      for (let j = 0; j < 4; j++) {
        const pid = `p${i}_${j}`;
        const pname = uniqueName(pr, usedNames, () => `${pr.pick(ADJ)} ${pr.pick(POLICY_NOUNS)}`);
        const e = pEffect('global', 1 + Math.floor(j / 2), 2 + j * 0.8, theme, pname);
        if (!e) continue;
        pols[pid] = { id: pid, name: pname, branch: id, effect: e.id, ...(j >= 2 && ids.length && pr.chance(0.6) ? { requires: pr.pick(ids) } : {}) };
        ids.push(pid);
      }
      const crown = pEffect('global', Math.min(depth, 3), 6, theme, `${name}: the crown`);
      if (!opener || !crown || !ids.length) continue;
      branches[id] = { id, name, text: '', opener: opener.id, crown: crown.id, policies: ids, minKnown: i < 2 ? 0 : 3 * i };
    }
    // two of the later branches may shut each other out
    const later = Object.keys(branches).filter(b => branches[b].minKnown > 0);
    if (later.length >= 2 && pr.chance(0.7)) { const [a, b] = pr.shuffle(later).slice(0, 2); branches[a].excludes = b; branches[b].excludes = a; }
    // one building makes culture, so cities can grow it
    const firsts = Object.values(buildings).filter(b => b.tier <= 2 && !b.coastal);
    if (firsts.length) { const b = pr.pick(firsts); const e = makeEffect(pr, 'building', b.tier, pctx, `pe${pN++}`, 99, 'culture'); if (e) { e.text = describeEffect(e, namer); effects[e.id] = e; b.effects.push(e.id); } }
    policies = { branches, policies: pols };
  }

  // ---------------- Wonders: great buildings, one city in the world each. From their own seed
  if (mechanics.wonders) {
    const wr = Rng.derive(seed, 'wonders');
    const wctx = baseCtx();
    const n = Math.max(3, Math.round((2 + depth) * breadth));
    const FORCE: Parameters<typeof makeEffect>[6][] = ['cityDefense', 'cityRadius', 'acclaim', 'eureka', 'ponderBoost', 'produce', 'harvest', 'summon', 'culture', 'ward', 'sight', 'hasten', 'prolong', 'scry', 'channel'];
    for (let i = 0; i < n; i++) {
      const tier = Math.min(depth, 1 + Math.floor((i * depth) / n));
      const id = `wd${i}`;
      const rs = wr.shuffle([...landResIds]).slice(0, 2);
      const b: BuildingDef = {
        id, name: uniqueName(wr, usedNames, () => `The ${wr.pick(ADJ)} ${wr.pick(WONDER_NOUNS)}`), cost: 24 + tier * 12,
        resources: Object.fromEntries(rs.map((r, j) => [r, Math.max(1, 2 + tier * 2 - j * 2)])), produces: {}, ponderPower: 0, effects: [], tier, glyph: wr.int(1e9), wonder: true,
      };
      // a great yield, and two effects (one of them a strong, rarely-seen one)
      const kind = wr.pick(['ponder', 'produce', ...(food ? ['food'] : [])] as const);
      if (kind === 'ponder') b.ponderPower = 2 + tier;
      else if (kind === 'food') b.produces.food = 2 + tier;
      else b.produces[wr.pick(resIds)] = 2 + tier;
      for (const force of [...wr.shuffle(FORCE.filter(f => mechanicAllows(mechanics, f!)))].slice(0, 3)) {
        const e = makeEffect(wr, 'building', tier + 1, wctx, `wde${i}_${b.effects.length}`, 99, force);
        if (e) { e.text = describeEffect(e, namer); effects[e.id] = e; b.effects.push(e.id); }
        if (b.effects.length >= 2) break;
      }
      buildings[id] = b;
      const rel = rs.map(r => resK[r].id);
      const lower = Object.keys(knowledge).filter(k => knowledge[k].tier < tier && knowledge[k].kind !== 'spell');
      if (lower.length) rel.push(wr.pick(lower));
      const k = addK({ name: b.name, tier, kind: 'building', unlocks: { building: id }, related: rel, sources: [...wr.shuffle(terrainTopics).slice(0, 2), ...rel.map(r => `knowledge:${r}`)], text: `Lets one of your cities raise ${b.name}, a wonder: only one city in the world can have it.` });
      for (const r of rel) knowledge[r].related.push(k.id);
    }
  }

  // ---------------- Production: a building or two that amplify their city's production. From their own seed
  if (mechanics.production) {
    const ar = Rng.derive(seed, 'production');
    const pool = Object.values(buildings).filter(b => !b.wonder && b.tier <= 3);
    for (const b of ar.shuffle(pool).slice(0, 2)) {
      const e = makeEffect(ar, 'building', b.tier, baseCtx(), `am${b.id}`, 99, 'amplify');
      if (e && e.target === 'thisCity') { e.text = describeEffect(e, namer); effects[e.id] = e; b.effects.push(e.id); }
    }
  }

  // ---------------- Seasons: a unit or two that ignore the season. From their own seed
  if (mechanics.seasons) {
    const sr = Rng.derive(seed, 'seasons');
    const land = Object.values(units).filter(u => !u.monster && !u.canFound && u.domain !== 'water');
    for (const u of sr.shuffle(land).slice(0, 2)) {
      const e = makeEffect(sr, 'unit', u.tier, baseCtx(), `se${u.id}`, 99, 'perennial', u.domain);
      if (e) { e.text = describeEffect(e, namer); effects[e.id] = e; u.effects.push(e.id); }
    }
  }

  // ---------------- Population: a building or two that feed their city's growth. From their own seed
  if (mechanics.population) {
    const gr = Rng.derive(seed, 'population');
    const pool = Object.values(buildings).filter(b => !b.wonder && b.tier <= 2);
    for (const b of gr.shuffle(pool).slice(0, 2)) {
      const e = makeEffect(gr, 'building', b.tier, baseCtx(), `gr${b.id}`, 99, 'grow');
      if (e && e.target === 'thisCity') { e.text = describeEffect(e, namer); effects[e.id] = e; b.effects.push(e.id); }
    }
  }

  // ---------------- More trees (Culture, Magic, ... see TREE_DEFS): knowledge of their own. From their own seeds, after everything else.
  // Each is a tree like the Knowledge tree (same depth and breadth), pondered or researched with its own power.
  const laneTree = (def: TreeDef) => {
    const lane = def.id, P = def.prefix;
    const lr = Rng.derive(seed, def.seed);
    const lctx: GenCtx = { ...baseCtx(), tree: lane };
    let n = 0;
    // a skill tree set on the start menu has its own depth and breadth (up to 8 tiers); else the Knowledge tree's, up to 6
    const tiers = def.skill?.depth !== undefined ? Math.max(2, Math.min(def.skill.depth, 8)) : Math.max(2, Math.min(depth, 6));
    const per = Math.max(2, Math.round(3 * (def.skill?.breadth ?? breadth)));
    const nouns = def.nouns;
    const bnouns = def.buildingNouns;
    const power = def.power;
    const THEME = def.theme;
    const ids: string[][] = [];
    const branchIds = Object.keys(policies?.branches ?? {});
    // without social policies (culture) or the spellbook (magic), a building of the Knowledge tree learns to make the power
    const firsts = Object.values(buildings).filter(b => b.tier <= 2 && !b.coastal && !b.wonder && !b.effects.some(e => effects[e]?.action.kind === power));
    if (firsts.length) { const b = lr.pick(firsts); const e = makeEffect(lr, 'building', b.tier, lctx, `${P}l${n++}`, 99, power as never); if (e) { e.text = describeEffect(e, namer); effects[e.id] = e; b.effects.push(e.id); } }
    const themed = (host: Parameters<typeof makeEffect>[1], tier: number, budget: number) => {
      for (const v of lr.shuffle(THEME.filter(k => mechanicAllows(mechanics, k)))) { const e = makeEffect(lr, host, tier, lctx, `${P}l${n}`, budget, v as never); if (e) { n++; return e; } }
      return makeEffect(lr, host, tier, lctx, `${P}l${n++}`, budget);
    };
    for (let tier = 1; tier <= tiers; tier++) {
      const row: string[] = [];
      const kinds = ['bonus', ...lr.shuffle(['building', 'bonus', def.policies && branchIds.length ? 'policy' : 'bonus', 'building', 'bonus'])].slice(0, per);
      for (const kind of kinds) {
        const name = uniqueName(lr, usedNames, () => `${lr.pick(ADJ)} ${lr.pick(nouns)}`);
        const prev = ids[tier - 2] ?? [];
        const rel = prev.length ? lr.shuffle([...prev]).slice(0, prev.length > 1 && lr.chance(0.4) ? 2 : 1) : [];
        const sources = [...(tier === 1 || lr.chance(0.4) ? lr.shuffle([...terrainTopics]).slice(0, tier === 1 ? 2 : 1) : []), ...rel.map(r => `knowledge:${r}`)];
        let k: KnowledgeDef | undefined;
        if (kind === 'building') {
          const bid = `${P}b${n++}`;
          const b: BuildingDef = { id: bid, name: uniqueName(lr, usedNames, () => `${lr.pick(ADJ)} ${lr.pick(bnouns)}`), cost: 14 + tier * 8, resources: {}, produces: {}, ponderPower: 0, effects: [], tier, glyph: lr.int(1e9) };
          const c = makeEffect(lr, 'building', tier, lctx, `${P}l${n++}`, 99, power as never);
          if (c) { c.text = describeEffect(c, namer); effects[c.id] = c; b.effects.push(c.id); }
          const e = makeEffect(lr, 'building', tier, lctx, `${P}l${n++}`, 1 + tier * 0.8);
          if (e) { e.text = describeEffect(e, namer); effects[e.id] = e; b.effects.push(e.id); }
          if (b.effects.length) { buildings[bid] = b; k = addK({ name: b.name, tier, kind: 'building', unlocks: { building: bid }, related: [...rel], sources, text: `Lets your cities build ${b.name}.`, tree: lane }); }
        } else if (kind === 'policy') {
          const e = makeEffect(lr, 'global', Math.min(3, tier), lctx, `${P}l${n++}`, 2 + tier * 0.8);
          if (e) {
            const pid = `pc${P}${n++}`;
            const pname = uniqueName(lr, usedNames, () => `${lr.pick(ADJ)} ${lr.pick(POLICY_NOUNS)}`);
            const branch = lr.pick(branchIds);
            e.name = pname; e.text = describeEffect(e, namer); effects[e.id] = e;
            k = addK({ name, tier, kind: 'bonus', unlocks: { policy: pid }, related: [...rel], sources, text: `Opens a new policy in ${policies!.branches[branch].name}: ${pname}.`, tree: lane });
            policies!.policies[pid] = { id: pid, name: pname, branch, effect: e.id, culture: k.id };
            policies!.branches[branch].policies.push(pid);
          }
        }
        if (!k) {
          const seen = new Set(Object.values(knowledge).filter(x => x.tree === lane && x.unlocks.effects).map(x => effects[x.unlocks.effects![0]]?.text));
          let e = themed('global', Math.min(3, tier), 1.5 + tier);
          for (let t = 0; t < 6 && e && seen.has(describeEffect(e, namer)); t++) e = themed('global', Math.min(3, tier), 1.5 + tier);
          if (!e) continue;
          e.name = name; e.text = describeEffect(e, namer); effects[e.id] = e;
          k = addK({ name, tier, kind: 'bonus', unlocks: { effects: [e.id] }, related: [...rel], sources, text: e.text, tree: lane });
        }
        for (const r of rel) knowledge[r].related.push(k.id);
        row.push(k.id);
      }
      ids.push(row);
    }
  };
  for (const def of treeDefs) {
    // discoveries of the kinds it claims (spells, for the Magic tree) belong to it
    if (def.claims) for (const k of Object.values(knowledge)) if (!k.tree && def.claims.includes(k.kind)) k.tree = def.id;
    laneTree(def);
    // usable effects: a spellbook of the tree's own (its spells are discoveries of the tree)
    if (def.skill?.spells) spellbook(Rng.derive(seed, `spells:${def.id}`), def.skill.depth ?? depth, def.skill.breadth ?? breadth, k => mechanicAllows({ ...mechanics, spells: true }, k), def.id, def.prefix);
  }

  // ---------------- Action points: a building or two that add orders each turn. From their own seed, after everything else
  if (mechanics.actionPoints) {
    const ar = Rng.derive(seed, 'actionpoints');
    const pool = Object.values(buildings).filter(b => !b.wonder && b.tier <= 3);
    for (const b of ar.shuffle(pool).slice(0, 2)) {
      const e = makeEffect(ar, 'building', b.tier, baseCtx(), `ap${b.id}`, 99, 'command');
      if (e) { e.text = describeEffect(e, namer); effects[e.id] = e; b.effects.push(e.id); }
    }
  }

  // ---------------- Ranged attacks: an archer-like land unit in each tier, and a warship or two. From their own seed, after everything else
  if (mechanics.ranged) {
    const qr = Rng.derive(seed, 'ranged');
    const give = (u: UnitTypeDef) => {
      const e = makeEffect(qr, 'unit', u.tier, baseCtx(), `rg${u.id}`, 99, 'ranged', u.domain);
      if (e) { e.text = describeEffect(e, namer); effects[e.id] = e; u.effects.push(e.id); }
    };
    const land = Object.values(units).filter(u => !u.monster && !u.canFound && u.domain === 'land');
    for (let t = 1; t <= depth; t++) {
      const here = land.filter(u => u.tier === t);
      // archers are neither the swift riders nor the shield walls, if the tier has a choice; the best Attack die shoots
      const pref = here.filter(u => !u.tags.includes('swift') && !u.tags.includes('stalwart'));
      const pick = (pref.length ? pref : here).sort((a, b) => dieMean(b.attack) - dieMean(a.attack) || a.id.localeCompare(b.id));
      if (pick.length) give(pick[0]);
    }
    const ships = Object.values(units).filter(u => !u.monster && u.domain === 'water' && !u.effects.some(e => effects[e]?.action.kind === 'carry')).sort((a, b) => a.id.localeCompare(b.id));
    for (const s of qr.shuffle(ships).slice(0, 2)) give(s);
  }

  // ---------------- Ruins: a unit or two that know how to search them. From their own seed, after everything else
  if (mechanics.ruins) {
    const rr = Rng.derive(seed, 'ruins');
    const pool = Object.values(units).filter(u => !u.monster && !u.canFound && u.domain !== 'water' && u.tier <= 2);
    for (const u of rr.shuffle(pool).slice(0, 1)) {
      const e = makeEffect(rr, 'unit', u.tier, baseCtx(), `rv${u.id}`, 99, 'delve');
      if (e) { e.text = describeEffect(e, namer); effects[e.id] = e; u.effects.push(e.id); }
    }
  }

  // ---------------- Governments: forms of rule with slots, and policy cards for them, from the effect grammar. From their own seed, after everything else
  let governments: Content['governments'];
  if (mechanics.governments) {
    const gr = Rng.derive(seed, 'governments');
    const gctx = baseCtx();
    let gN = 0;
    // effects that keep working while held (no one-time triggers), so swapping a card in and out gains nothing
    const gEffect = (tier: number, budget: number, verbs: Action['kind'][], name: string) => {
      const ok = (e: ReturnType<typeof makeEffect>) => !!e && !['buildingBuilt', 'cityFounded', 'cityCaptured'].includes(e.trigger);
      for (const v of gr.shuffle([...verbs])) {
        for (let t = 0; t < 3; t++) {
          const e = makeEffect(gr, 'global', tier, gctx, `gv${gN}`, budget, v as never);
          if (ok(e)) { gN++; e!.name = name; e!.text = describeEffect(e!, namer); effects[e!.id] = e!; return e!; }
        }
      }
      for (let t = 0; t < 10; t++) {
        const e = makeEffect(gr, 'global', tier, gctx, `gv${gN}`, budget);
        if (ok(e)) { gN++; e!.name = name; e!.text = describeEffect(e!, namer); effects[e!.id] = e!; return e!; }
      }
      return null;
    };
    const VERBS: Record<CardKind, Action['kind'][]> = {
      military: ['improveFace', 'shield', 'movement', 'captureInstead', 'stealFace', 'bane', 'toughness', 'heal', 'pierce'],
      economic: ['produce', 'harvest', 'amplify', 'tariff', 'barter', 'grow', 'ponderPower'],
      diplomatic: ['prolong', 'envoy', 'scholars', 'sight', 'culture', 'acclaim', 'echo', 'mentor'],
    };
    // (only when their options are on, so the rest of the deal is the same without them)
    if (mechanics.housing) VERBS.economic.push('shelter');
    if (mechanics.amenities) VERBS.diplomatic.push('delight');
    const KINDS: CardKind[] = ['military', 'economic', 'diplomatic'];
    const govs: Record<string, GovernmentDef> = {}, cards: Record<string, CardDef> = {};
    const nG = mechanics.civ6Governments && mechanics.civ6Civics && mechanics.cultureTree ? 0 : Math.max(4, Math.min(6, Math.round(3 + depth * 0.5)));
    if (!nG) {
      // Civ 6 governments: Civ 6's governments and policy cards, each with the civic that brings it (resolved to the
      // civic's discovery by the Civ 6 civics pass); their bonuses come from the grammar
      const eraOfCivic = new Map(CIV6_CIVICS.map(t => [t.civ, CIV6_CIVIC_ERA[t.col]]));
      CIV6_GOVERNMENTS.forEach((g, i) => {
        const era = eraOfCivic.get(g.civic) ?? 1;
        const e = g.civ === 'Chiefdom' ? null : gEffect(Math.min(4, era), 1.5 + era * 0.8, g.verbs, g.name);
        let effect = e?.id;
        if (!effect) { const x = makeEffect(gr, 'global', 1, gctx, `gv${gN++}`, 1.2, 'produce'); if (!x) return; x.name = g.name; x.text = describeEffect(x, namer); effects[x.id] = x; effect = x.id; }
        govs[`gov${i}`] = { id: `gov${i}`, name: g.name, effect, slots: { ...g.slots }, minKnown: 0, civic: g.civic, model: g.civ };
      });
      let j = 0;
      for (const t of CIV6_CIVICS) for (const [model, slot] of t.cards ?? []) {
        const era = CIV6_CIVIC_ERA[t.col], kind: CardKind = slot === 'wildcard' ? 'economic' : slot, id = `card_c6${j++}`;
        const name = CIV6_CARD_NAMES[model] ?? model;
        const e = gEffect(Math.min(4, era), 1.5 + era * 0.6, VERBS[kind], name);
        if (!e) continue;
        cards[id] = { id, name, kind, effect: e.id, minKnown: 0, civic: t.civ, model, ...(slot === 'wildcard' ? { wild: true } : {}) };
      }
    }
    for (let i = 0; i < nG; i++) {
      const id = `gov${i}`;
      const lean = i === 0 ? gr.pick(KINDS) : KINDS[(i - 1) % 3];
      const name = uniqueName(gr, usedNames, () => `${gr.pick(ADJ)} ${gr.pick(GOVERNMENT_NOUNS)}`);
      const total = Math.min(7, 2 + i);
      const wild = i >= 4 ? 2 : i >= 2 ? 1 : 0;
      const slots: Record<SlotKind, number> = { military: 0, economic: 0, diplomatic: 0, wildcard: wild };
      slots[lean]++;
      const order = [lean, ...gr.shuffle(KINDS.filter(k => k !== lean))];
      for (let s = 1; s < total - wild; s++) slots[order[s % 3]]++;
      const e = gEffect(1 + Math.floor(i / 2), 2 + i * 0.8, VERBS[lean], name);
      if (!e) continue;
      govs[id] = { id, name, effect: e.id, slots, minKnown: i === 0 ? 0 : Math.round(i * (2 + depth * 0.6)) };
    }
    const perKind = nG ? Math.max(4, Math.min(8, Math.round(5 * breadth))) : 0;
    for (const kind of KINDS) for (let j = 0; j < perKind; j++) {
      const id = `card_${kind[0]}${j}`;
      const name = uniqueName(gr, usedNames, () => `${gr.pick(ADJ)} ${gr.pick(CARD_NOUNS[kind])}`);
      const e = gEffect(1 + Math.floor(j / 2), 1.8 + j * 0.7, VERBS[kind], name);
      if (!e) continue;
      cards[id] = { id, name, kind, effect: e.id, minKnown: j < 2 ? 0 : (j - 1) * 3 };
    }
    // one building (not a wonder) adds a wildcard slot while its city stands
    const mids = Object.values(buildings).filter(b => !b.wonder && !b.coastal && b.tier >= 2 && b.tier <= 3).sort((a, b) => a.id.localeCompare(b.id));
    const pool = mids.length ? mids : Object.values(buildings).filter(b => !b.wonder).sort((a, b) => a.id.localeCompare(b.id));
    if (pool.length && nG) { const b = gr.pick(pool); const e = makeEffect(gr, 'building', b.tier, gctx, `gv${gN++}`, 99, 'charter'); if (e) { e.text = describeEffect(e, namer); effects[e.id] = e; b.effects.push(e.id); } }
    governments = { governments: govs, cards };
  }

  // ---------------- Housing: a building or two that house more citizens. From their own seed, after everything else
  if (mechanics.housing && mechanics.population) {
    const hr = Rng.derive(seed, 'housing');
    const pool = Object.values(buildings).filter(b => !b.wonder && b.tier <= 3).sort((a, b) => a.id.localeCompare(b.id));
    for (const b of hr.shuffle(pool).slice(0, 2)) {
      const e = makeEffect(hr, 'building', b.tier, baseCtx(), `hs${b.id}`, 99, 'shelter');
      if (e) { e.text = describeEffect(e, namer); effects[e.id] = e; b.effects.push(e.id); }
    }
  }
  // ---------------- Amenities: a building or two, and every wonder, that bring amenities. From their own seed, after everything else
  if (mechanics.amenities) {
    const ar2 = Rng.derive(seed, 'amenities');
    const pool = Object.values(buildings).filter(b => !b.wonder && b.tier <= 3).sort((a, b) => a.id.localeCompare(b.id));
    for (const b of [...ar2.shuffle(pool).slice(0, 2), ...Object.values(buildings).filter(b => b.wonder).sort((a, b) => a.id.localeCompare(b.id))]) {
      const e = makeEffect(ar2, 'building', b.tier, baseCtx(), `am${b.id}`, 99, 'delight');
      if (e) { e.text = describeEffect(e, namer); effects[e.id] = e; b.effects.push(e.id); }
    }
  }

  // ---------------- Gold: a market or two that make gold, and a raider that plunders. From their own seed, after everything else
  if (mechanics.gold) {
    const or = Rng.derive(seed, 'gold');
    const pool = Object.values(buildings).filter(b => !b.wonder && b.tier <= 2).sort((a, b) => a.id.localeCompare(b.id));
    for (const b of or.shuffle(pool).slice(0, 2)) {
      const e = makeEffect(or, 'building', b.tier, baseCtx(), `gd${b.id}`, 99, 'coin');
      if (e) { e.text = describeEffect(e, namer); effects[e.id] = e; b.effects.push(e.id); }
    }
    const raiders = Object.values(units).filter(u => !u.monster && !u.canFound && u.domain === 'land').sort((a, b) => a.id.localeCompare(b.id));
    for (const u of or.shuffle(raiders).slice(0, 1)) {
      const e = makeEffect(or, 'unit', u.tier, baseCtx(), `gd${u.id}`, 99, 'plunder');
      if (e) { e.text = describeEffect(e, namer); effects[e.id] = e; u.effects.push(e.id); }
    }
  }

  // ---------------- Support units: in each of the first three tiers, the weakest fighter of the tier (when it has
  // two or more) becomes a support unit: it never attacks, joins a combat unit and lends it its abilities (the aid
  // verb, and one more from the grammar that fires through the unit it escorts). From their own seed, after everything else
  if (mechanics.support) {
    const sr2 = Rng.derive(seed, 'support');
    for (let t = 1; t <= Math.min(3, depth); t++) {
      const here = Object.values(units).filter(u => !u.monster && !u.canFound && u.domain === 'land' && u.tier === t && !u.effects.some(e => effects[e]?.action.kind === 'ranged')).sort((a, b) => a.id.localeCompare(b.id));
      if (here.length < 2) continue;
      const u = [...here].sort((a, b) => dieMean(a.attack) - dieMean(b.attack) || a.id.localeCompare(b.id))[0];
      u.support = true;
      u.attack = u.attack.map(() => ({ value: 0 }));
      const aid = makeEffect(sr2, 'unit', t, baseCtx(), `sp${u.id}`, 99, 'aid', 'land');
      if (aid) { aid.text = describeEffect(aid, namer); effects[aid.id] = aid; u.effects.push(aid.id); }
      // one more ability, one that fires (through the unit it escorts) rather than a passive of its own
      for (let i = 0; i < 12; i++) {
        const e = makeEffect(sr2, 'unit', t, baseCtx(), `sx${u.id}`, 3, undefined, 'land');
        if (e && e.trigger !== 'passive' && e.trigger !== 'enterTile') { e.text = describeEffect(e, namer); effects[e.id] = e; u.effects.push(e.id); break; }
      }
    }
  }

  // ---------------- Civics: decisions between two lasting options, and the effects of each ideology pole. From their own seed, after everything else
  let civics: Content['civics'];
  if (mechanics.civics) {
    const cr = Rng.derive(seed, 'civics');
    const cctx = baseCtx();
    let cN = 0;
    // each pole leans on a few verbs; anything the grammar allows if none of them fits
    const POLE_VERBS: Action['kind'][][][] = [
      [['cityDefense', 'shield', 'heal', 'prolong'], ['movement', 'sight', 'echo', 'tariff']],
      [['culture', 'zeal', 'acclaim', 'harvest'], ['ponderPower', 'eureka', 'mentor', 'scholars', 'ponderBoost']],
      [['produce', 'cityDefense', 'harvest', 'amplify'], ['barter', 'tariff', 'envoy', 'sight', 'prolong']],
      [['harvest', 'grow', 'culture', 'heal'], ['improveFace', 'stealFace', 'plunder', 'acclaim']],
    ];
    const POLE_ADJ: string[][][] = [
      [['Ordered', 'Lawful', 'Sworn'], ['Free', 'Open', 'Unbound']],
      [['Ancestral', 'Customary', 'Old'], ['Reformed', 'Learned', 'New']],
      [['Rooted', 'Walled', 'Homebound'], ['Seafaring', 'Wide', 'Welcoming']],
      [['Common', 'Shared', 'Kindred'], ['Proud', 'Self-Made', 'Private']],
    ];
    const TOPICS = ['Markets', 'Laws', 'Faith', 'Schools', 'Borders', 'Roads', 'Harvests', 'Armies', 'Councils', 'Guilds', 'Temples', 'Oaths', 'Heirs', 'Tongues'];
    const cEffect = (tier: number, budget: number, verbs: Action['kind'][], name: string) => {
      for (const v of cr.shuffle([...verbs])) {
        const e = makeEffect(cr, 'global', tier, cctx, `cv${cN}`, budget, v as never);
        if (e) { cN++; e.name = name; e.text = describeEffect(e, namer); effects[e.id] = e; return e; }
      }
      const e = makeEffect(cr, 'global', tier, cctx, `cv${cN++}`, budget);
      if (e) { e.name = name; e.text = describeEffect(e, namer); effects[e.id] = e; }
      return e;
    };
    const poles: [string, string][][] = AXES.map((ax, a) => ax.map((pole, k) => {
      let lo = cEffect(1, 2.5, POLE_VERBS[a][k], `${pole}`), hi = cEffect(2, 4.5, POLE_VERBS[a][k], `${pole}, deeply held`);
      // the deeper hold is the stronger one
      if (lo && hi && lo.cost > hi.cost) { [lo, hi] = [hi, lo]; [lo.name, hi.name] = [hi.name, lo.name]; }
      return [lo?.id ?? '', hi?.id ?? ''] as [string, string];
    }) as [string, string][]);
    const list: Record<string, CivicDef> = {};
    const n = Math.max(6, Math.min(12, 4 + depth * 2));
    const topics = cr.shuffle([...TOPICS]);
    for (let i = 0; i < n; i++) {
      const id = `cv${i}`, axis = i % AXES.length, topic = topics[i % topics.length];
      const other = (axis + 1 + cr.int(AXES.length - 1)) % AXES.length;
      const opts = ([0, 1] as const).map(k => {
        const name = `${cr.pick(POLE_ADJ[axis][k])} ${topic}`;
        const e = cEffect(1 + Math.floor(i / 4), 2 + i * 0.3, POLE_VERBS[axis][k], name);
        const shifts = [{ axis, amount: (k === 0 ? -1 : 1) * cr.range(2, 3) }];
        if (cr.chance(0.5)) shifts.push({ axis: other, amount: cr.chance(0.5) ? 1 : -1 });
        return e ? { name, effect: e.id, shifts } : null;
      });
      if (!opts[0] || !opts[1]) continue;
      // the first few open with discoveries; some with a realm's size instead
      const byCities = i >= 2 && cr.chance(0.3);
      list[id] = { id, name: `The question of ${topic.toLowerCase()}`, minKnown: byCities ? 0 : i === 0 ? 1 : Math.round(i * (1.5 + depth * 0.4)), minCities: byCities ? 2 + Math.floor(i / 3) : 0, options: [opts[0], opts[1]] };
    }
    // one building sways the realm's ideology when it is raised
    const pool = Object.values(buildings).filter(b => !b.wonder && b.tier <= 3).sort((a, b) => a.id.localeCompare(b.id));
    if (pool.length) { const b = cr.pick(pool); const e = makeEffect(cr, 'building', b.tier, cctx, `cv${cN++}`, 99, 'sway'); if (e) { e.text = describeEffect(e, namer); effects[e.id] = e; b.effects.push(e.id); } }
    civics = { civics: list, poles };
  }

  // ---------------- Natural wonders: six landmarks, each with a gift for nearby cities and a find for the first realm. From their own seed, after everything else
  let naturalWonders: Content['naturalWonders'];
  if (mechanics.naturalWonders) {
    const nr2 = Rng.derive(seed, 'naturalWonders');
    const nctx = baseCtx();
    naturalWonders = {};
    const FIND: Action['kind'][] = ['ponderBoost', 'produce', 'eureka', 'acclaim', 'zeal', 'plunder', 'reveal', 'prolong'];
    for (let i = 0; i < 6; i++) {
      const id = `nw${i}`, bid = `nwb${i}`;
      const name = uniqueName(nr2, usedNames, () => `The ${nr2.pick(ADJ)} ${nr2.pick(NATURAL_NOUNS)}`);
      const b: BuildingDef = { id: bid, name, cost: 0, resources: {}, produces: {}, ponderPower: 0, effects: [], tier: 2, glyph: nr2.int(1e9), wonder: true, natural: true };
      const m = makeEffect(nr2, 'building', 2, nctx, `nm${i}`, 99, 'marvel');
      if (m) { m.text = describeEffect(m, namer); effects[m.id] = m; b.effects.push(m.id); }
      for (let t = 0; t < 10; t++) {
        const e = makeEffect(nr2, 'building', 2, nctx, `nx${i}`, 3.5);
        if (e && e.trigger !== 'buildingBuilt') { e.text = describeEffect(e, namer); effects[e.id] = e; b.effects.push(e.id); break; }
      }
      // what the first realm to find it gains, at once
      let find: Effect | null = null;
      for (const v of nr2.shuffle([...FIND])) { find = makeEffect(nr2, 'global', 4, nctx, `nf${i}`, 99, v as never); if (find) break; }
      if (!find) continue;
      find.conditions = []; find.chance = 1; find.name = name;
      // a find is a great moment: three times the usual amount
      if ('amount' in find.action && typeof find.action.amount === 'number') (find.action as { amount: number }).amount *= 3;
      find.text = describeEffect(find, namer);
      effects[find.id] = find;
      buildings[bid] = b;
      naturalWonders[id] = { id, name, building: bid, find: find.id, findText: actionText(find.action, 'you', namer) };
    }
  }

  // ---------------- Characters: ruler traits (each an effect held while that ruler reigns), and names for people and houses. From their own seed, after everything else
  let characters: Content['characters'];
  if (mechanics.characters) {
    const chr = Rng.derive(seed, 'characters');
    const chctx = baseCtx();
    const TRAITS: [string[], Action['kind'][]][] = [
      [['Bold', 'Fierce', 'Brave'], ['movement', 'shield', 'improveFace']],
      [['Scholarly', 'Bookish', 'Curious'], ['ponderPower', 'echo', 'scholars']],
      [['Industrious', 'Builder', 'Tireless'], ['produce', 'amplify', 'coin']],
      [['Pious', 'Devout', 'Zealous'], ['culture', 'zeal', 'mana']],
      [['Shrewd', 'Merchant', 'Grasping'], ['tariff', 'barter', 'coin', 'plunder']],
      [['Diplomat', 'Gracious', 'Silver-Tongued'], ['prolong', 'envoy', 'acclaim']],
      [['Hunter', 'Woodsman', 'Tracker'], ['bane', 'harvest', 'bounty', 'sight']],
      [['Wise', 'Learned', 'Sage'], ['eureka', 'mentor', 'ponderBoost']],
      [['Steward', 'Frugal', 'Careful'], ['harvest', 'grow', 'shelter']],
      [['Cheerful', 'Generous', 'Beloved'], ['delight', 'acclaim', 'culture']],
      [['Watchful', 'Cunning', 'Wary'], ['sight', 'reveal', 'scry']],
      [['Stalwart', 'Stubborn', 'Steadfast'], ['cityDefense', 'heal', 'shield']],
    ];
    const traits: Record<string, TraitDef> = {};
    // a trait is the ruler's own way: a lasting effect or one that fires in the realm's life, never one tied to a single building
    const BAD_TRIGGER = new Set(['buildingBuilt', 'cityCaptured']);
    const texts = new Set<string>();
    const fits = (e: Effect | null, verbs?: Action['kind'][]) => !!e && !BAD_TRIGGER.has(e.trigger) && (!verbs || verbs.includes(e.action.kind)) && !texts.has(describeEffect(e, namer));
    // verbs any match has, for when a trait's own verbs belong to options that are off
    const ALWAYS: Action['kind'][] = ['ponderPower', 'ponderBoost', 'produce', 'shield', 'movement', 'cityDefense'];
    TRAITS.forEach(([names, verbs], i) => {
      const id = `tr${i}`, name = chr.pick(names);
      let e: Effect | null = null;
      for (const v of [...chr.shuffle([...verbs]), ...chr.shuffle([...ALWAYS])]) {
        for (let t = 0; t < 6 && !fits(e, [v]); t++) e = makeEffect(chr, 'global', 2, chctx, `ch${i}`, 3.5, v as never);
        if (fits(e, [v])) break;
        e = null;
      }
      for (let t = 0; t < 20 && !fits(e); t++) e = makeEffect(chr, 'global', 2, chctx, `ch${i}`, 3.5);
      if (!e || !fits(e)) return;
      texts.add(describeEffect(e, namer));
      e.name = name; e.text = describeEffect(e, namer); effects[e.id] = e;
      traits[id] = { id, name, effect: e.id };
    });
    const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
    const used = new Set<string>();
    const names: string[] = [];
    for (let i = 0; i < 90; i++) { const n = uniqueName(chr, used, () => cap(root(chr, chr.chance(0.6) ? 2 : 1))); names.push(n); }
    const houses: string[] = [];
    for (let i = 0; i < 16; i++) houses.push(uniqueName(chr, used, () => cap(root(chr, 2))));
    // one building teaches the heir when it is raised
    const pool = Object.values(buildings).filter(b => !b.wonder && b.tier <= 3).sort((a, b) => a.id.localeCompare(b.id));
    if (pool.length) { const b = chr.pick(pool); const e = makeEffect(chr, 'building', b.tier, chctx, 'chtutor', 99, 'tutor'); if (e) { e.conditions = []; e.chance = 1; e.text = describeEffect(e, namer); effects[e.id] = e; b.effects.push(e.id); } }
    characters = { traits, names, houses };
  }

  // ---------------- Siege engines: in each tier with two fighters or more, the hardest-hitting land fighter can attack only cities, and hits them hard. From their own seed, after everything else
  if (mechanics.siegeEngines) {
    const sg = Rng.derive(seed, 'siegeEngines');
    const has = (u: UnitTypeDef) => u.effects.some(e => effects[e]?.action.kind === 'breach');
    const fighters = Object.values(units).filter(u => !u.monster && !u.support && !u.canFound && u.domain === 'land' && u.ponderPower <= 0 && !u.effects.some(e => ['carry', 'ranged'].includes(effects[e]?.action.kind ?? '')));
    const tiers = [...new Set(fighters.map(u => u.tier))].sort((a, b) => a - b);
    // every tier with two fighters or more (one always stays a field fighter)
    for (const t of tiers.filter(x => fighters.filter(u => u.tier === x).length >= 2)) {
      const pick = fighters.filter(u => u.tier === t && !has(u)).sort((a, b) => dieMean(b.attack) - dieMean(a.attack) || a.id.localeCompare(b.id))[0];
      if (!pick || fighters.some(u => u.tier === t && has(u))) continue;
      const e = makeEffect(sg, 'unit', t, baseCtx(), `sg${pick.id}`, 99, 'breach', 'land');
      if (e) { e.text = describeEffect(e, namer); effects[e.id] = e; pick.effects.push(e.id); }
    }
  }

  // ---------------- Even eras: ideas fill every thin tier of the knowledge tree up to the average (own seed, so nothing else changes)
  if (mechanics.evenEras && depth > 1) {
    const er = Rng.derive(seed, 'evenEras');
    const base = () => Object.values(knowledge).filter(k => !k.tree);
    const target = Math.round(base().length / depth);
    let eN = 0;
    for (let t = 2; t <= depth; t++) {
      const have = base().filter(k => k.tier === t).length;
      for (let j = have; j < target; j++) {
        const e = makeEffect(er, 'global', t, baseCtx(), `ee${eN++}`, 1.5 + t * 1.2);
        if (!e) continue;
        const name = uniqueName(er, usedNames, () => `${er.pick(ADJ)} ${er.pick(CONCEPTS)}`);
        e.name = name; e.text = describeEffect(e, namer); effects[e.id] = e;
        // like a tech: it follows one or two discoveries of the era before
        const prev = base().filter(k => k.tier === t - 1).sort((a, b) => a.id.localeCompare(b.id));
        const rel = er.shuffle(prev.map(k => k.id)).slice(0, 2);
        addK({ name, tier: t, kind: 'bonus', unlocks: { effects: [e.id] }, related: rel, sources: rel.map(r => `knowledge:${r}`), text: e.text });
      }
    }
  }

  // ---------------- Several unlocks a discovery: each tier's discoveries are bundled in twos and threes, like the techs of a history tree.
  // The leader stands for the bundle: it takes every member's sources and links, and learning it learns them all (own seed).
  if (mechanics.bundles) {
    const br = Rng.derive(seed, 'bundles');
    // what each discovery needs first (resources a unit is made of, or with Learn in order all it names), and its depth in
    // that chain: bundles only join discoveries of one tier and one depth, so no bundle ever needs itself
    const tmp = { knowledge, units, buildings, effects, resources, works, spells } as unknown as Content;
    const level = new Map<string, number>();
    const lv = (id: string, seen = new Set<string>()): number => {
      if (level.has(id)) return level.get(id)!;
      if (seen.has(id)) return 0;
      seen.add(id);
      const n = knowledgeNeedsIn(tmp, id, !!mechanics.strictOrder, !!mechanics.neighbourhood).filter(x => knowledge[x]);
      const out = n.length ? 1 + Math.max(...n.map(x => lv(x, seen))) : 0;
      level.set(id, out);
      return out;
    };
    const keys: [number, number][] = [];
    for (const k of Object.values(knowledge)) if (!k.tree) { const key: [number, number] = [k.tier, lv(k.id)]; if (!keys.some(x => x[0] === key[0] && x[1] === key[1])) keys.push(key); }
    keys.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const [t, l] of keys) {
      const here = br.shuffle(Object.values(knowledge).filter(k => !k.tree && k.tier === t && level.get(k.id) === l).map(k => k.id).sort());
      for (let i = 0; i < here.length;) {
        const left = here.length - i, size = left <= 3 ? left : br.chance(0.5) ? 2 : 3;
        const group = here.slice(i, i + size); i += size;
        if (group.length < 2) continue;
        // an idea or a unit leads (its name reads like a tech); then anything
        const lead = group.find(id => knowledge[id].kind === 'bonus') ?? group.find(id => knowledge[id].kind === 'unit') ?? group[0];
        const L = knowledge[lead], members = group.filter(id => id !== lead);
        L.bundle = members;
        for (const m of members) {
          const M = knowledge[m];
          M.partOf = lead;
          for (const src of M.sources) if (!L.sources.includes(src) && src !== `knowledge:${lead}`) L.sources.push(src);
          for (const r of M.related) if (!L.related.includes(r) && r !== lead && !group.includes(r)) L.related.push(r);
        }
        L.sources = L.sources.filter(src => !group.some(g => src === `knowledge:${g}`));
      }
    }
  }

  // every die in its simplest form (2 2 6 6 8 8 rolls as 2 6 8)
  for (const u of Object.values(units)) { simplifyDie(u.attack); simplifyDie(u.defense); }

  return {
    tree, mechanics, resources, units, buildings, effects, knowledge, techs, terrainResources, settler: 'settler',
    cityDefense: [{ value: 1 }, { value: 2 }, { value: 3 }, { value: 4 }, { value: 5 }, { value: 6 }],
    ...(spells ? { spells } : {}),
    ...(works ? { works } : {}),
    ...(policies ? { policies } : {}),
    ...(governments ? { governments } : {}),
    ...(naturalWonders ? { naturalWonders } : {}),
    ...(civics ? { civics } : {}),
    ...(characters ? { characters } : {}),
  };
}

/** Structural checks on generated content; returns problems (empty = OK). */
export function validateContent(c: Content): string[] {
  const errs: string[] = [];
  const reach = new Set<string>();
  // a knowledge node is reachable if any source is 'everything' or a terrain or settler, or a reachable knowledge/unit/building
  let changed = true;
  const topicReachable = (t: string) => {
    if (t.startsWith('terrain:') || t === 'unit:settler' || t === 'everything') return true;
    const [kind, id] = t.split(':');
    if (kind === 'knowledge') return reach.has(id);
    if (kind === 'unit') return [...reach].some(k => c.knowledge[k].unlocks.unit === id);
    if (kind === 'building') return [...reach].some(k => c.knowledge[k].unlocks.building === id);
    return false;
  };
  while (changed) {
    changed = false;
    for (const k of Object.values(c.knowledge)) {
      if (reach.has(k.id) || !k.sources.some(topicReachable)) continue;
      const req = k.unlocks.unit ? c.units[k.unlocks.unit].resources : k.unlocks.building ? c.buildings[k.unlocks.building].resources : k.unlocks.work ? c.works![k.unlocks.work].resources : {};
      if (!Object.keys(req).every(r => [...reach].some(x => c.knowledge[x].unlocks.resource === r))) continue;
      // Learn in order: everything it needs must be reachable first
      // (not on the Civ 5 tech tree, where a tech needs only its prerequisites)
      if (c.mechanics?.strictOrder && (k.col ?? c.knowledge[k.partOf ?? '']?.col) === undefined && !knowledgeNeedsIn(c, k.id, true, !!c.mechanics.neighbourhood).every(n => reach.has(n))) continue;
      reach.add(k.id); changed = true;
    }
  }
  for (const k of Object.values(c.knowledge)) if (!reach.has(k.id)) errs.push(`unreachable knowledge ${k.name}`);
  for (const u of Object.values(c.units)) for (const r of Object.keys(u.resources)) if (!c.resources[r]) errs.push(`unit ${u.name} needs missing resource`);
  // (Holy, Death and Nature: its undead eat none, as written)
  for (const u of Object.values(c.units)) if (!(u.food >= 1) && !(u.food === 0 && c.mechanics?.schoolTrees)) errs.push(`unit ${u.name} eats no Food`);
  for (const t of LAND_TERRAINS) if (!c.terrainResources[t].length) errs.push(`terrain ${t} yields nothing`);
  for (const u of Object.values(c.units)) if (u.ponderPower < 0 && u.tier < 2) errs.push(`tier-1 unit ${u.name} drains ponder power`);
  for (const u of Object.values(c.units)) if (u.domain === 'water' && u.tier < 2 && !u.monster && !u.basic) errs.push(`ship ${u.name} too early`);
  for (const u of Object.values(c.units)) for (const id of u.effects) if (validateEffect(c.effects[id], 'unit', u.domain).length) errs.push(`unit ${u.name} has invalid ability ${id}`);
  for (const e of Object.values(c.effects)) if (!e.text) errs.push(`effect ${e.id} has no text`);
  return errs;
}
