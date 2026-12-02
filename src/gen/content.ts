// Generates all per-match content: resources, units, buildings, effects, knowledge graph, techs.
import { Rng } from '../core/rng';
import type {
  Action, BuildingDef, Content, Die, Effect, KnowledgeDef, ResourceDef, TechDef, Terrain, UnitTypeDef,
} from '../core/types';
import { LAND_TERRAINS, TERRAINS } from '../core/types';
import { describeEffect, makeEffect, type GenCtx, type Namer } from './effects';
import { ADJ, BUILDING_NOUNS, CONCEPTS, ROLE_NOUNS, resourceName, uniqueName } from './names';

export const UNIT_BUDGET = (tier: number) => 7.5 + tier * 2.6;

type Role = 'striker' | 'guard' | 'runner' | 'thinker' | 'hybrid';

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

const dieMean = (d: Die) => d.reduce((s, f) => s + f.value, 0) / d.length;

export function generateContent(seed: number): Content {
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
  const resIds = Object.keys(resources);

  const namer: Namer = {
    resource: id => resources[id]?.name ?? id,
    unit: id => units[id]?.name ?? id,
    knowledge: id => knowledge[id]?.name ?? id,
  };

  const baseCtx = (): GenCtx => ({ resources: resIds, unitTypes: Object.keys(units).filter(u => u !== 'settler'), knowledge: Object.keys(knowledge), tags: ['swift', 'stalwart', 'fierce', 'learned'] });
  const newEffect = (host: Parameters<typeof makeEffect>[1], tier: number, budget?: number, force?: Parameters<typeof makeEffect>[6]) => {
    const e = makeEffect(rng, host, tier, baseCtx(), `e${effN++}`, budget, force);
    if (e) effects[e.id] = e;
    return e;
  };

  // ---------------- units
  const units: Record<string, UnitTypeDef> = {};
  const settler: UnitTypeDef = {
    id: 'settler', name: 'Settler', attack: [{ value: 1 }, { value: 1 }, { value: 2 }, { value: 2 }], defense: [{ value: 1 }, { value: 2 }, { value: 2 }, { value: 3 }],
    movement: 2, canPonder: false, ponderPower: 0, canFound: true, cost: 14, resources: {}, tags: [], effects: [], tier: 0, sigil: 1,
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
      sources: [...r.terrains.map(t => `terrain:${t}`), 'everything'], text: `Reveals ${r.name}, found in ${r.terrains.join(' and ')} land.`,
    });
  }

  const nUnits = rng.range(9, 13);
  const roles: Role[] = ['striker', 'guard', 'runner', 'thinker', 'hybrid'];
  const tiers: number[] = [];
  for (let i = 0; i < nUnits; i++) tiers.push(i < 4 ? 1 : i < 7 ? 2 : i < 10 ? 3 : 4);
  for (let i = 0; i < nUnits; i++) {
    const tier = tiers[i];
    const role: Role = i < roles.length ? roles[(i + rng.int(5)) % 5] : rng.pick(roles);
    const budget = UNIT_BUDGET(tier);
    let move = role === 'runner' ? 3 : role === 'thinker' ? 1 : rng.chance(0.3) ? 2 : 1;
    if (tier >= 3 && rng.chance(0.3)) move += 1;
    const canPonder = role === 'thinker' || (role === 'hybrid' && rng.chance(0.5)) || rng.chance(0.1);
    const ponderPower = canPonder ? (role === 'thinker' ? 2 + tier : 1 + Math.floor(tier / 2)) : 0;
    // split remaining budget into attack/defense means and abilities
    let rem = budget - move * 1.2 - ponderPower * 0.5;
    const abilityBudget = role === 'hybrid' ? rem * 0.3 : rem * 0.15;
    rem -= abilityBudget;
    const atkShare = role === 'striker' ? 0.65 : role === 'guard' ? 0.35 : role === 'thinker' ? 0.45 : 0.5;
    const atkMean = Math.max(1.5, rem * atkShare), defMean = Math.max(1.5, rem * (1 - atkShare));
    const attack = makeDie(rng, atkMean);
    const defense = makeDie(rng, defMean);
    const id = `u${i}`;
    const tags: string[] = [];
    if (move >= 3) tags.push('swift');
    if (dieMean(defense) > dieMean(attack) + 1) tags.push('stalwart');
    if (dieMean(attack) > dieMean(defense) + 1) tags.push('fierce');
    if (canPonder) tags.push('learned');
    const name = uniqueName(rng, usedNames, () => `${rng.pick(ADJ)} ${rng.pick(ROLE_NOUNS[role])}`);
    const req: Record<string, number> = {};
    const r1 = rng.pick(resIds);
    req[r1] = 2 + tier * 2;
    if (tier >= 3 && resIds.length > 1) { const r2 = rng.pick(resIds.filter(r => r !== r1)); req[r2] = tier * 2; }
    units[id] = {
      id, name, attack, defense, movement: move, canPonder, ponderPower, canFound: false,
      cost: 8 + tier * 5, resources: req, tags, effects: [], tier, sigil: rng.int(1e9),
    };
    // abilities
    let ab = abilityBudget;
    for (let k = 0; k < 2 && ab > 0.6; k++) {
      const e = newEffect('unit', tier, ab);
      if (!e) break;
      units[id].effects.push(e.id);
      ab -= e.cost;
    }
    // effect faces: tier 2+ often have one
    if (tier >= 2 || rng.chance(0.3)) {
      const fe = newEffect('face', tier, 3);
      if (fe) {
        const die = rng.chance(0.5) ? attack : defense;
        die[rng.int(die.length)].effect = fe.id;
      }
    }
  }
  const unitIds = Object.keys(units).filter(u => u !== 'settler');

  // ---------------- buildings
  const buildings: Record<string, BuildingDef> = {};
  const nB = rng.range(8, 11);
  const bTypes = ['producer', 'study', 'defense', 'growth', 'drill'] as const;
  for (let i = 0; i < nB; i++) {
    const kind = i < bTypes.length ? bTypes[i] : rng.pick(bTypes);
    const tier = i < 4 ? 1 : i < 8 ? 2 : 3;
    const res = rng.pick(resIds);
    const id = `b${i}`;
    const b: BuildingDef = {
      id, name: '', cost: 10 + tier * 6, resources: { [res]: 2 + tier * 2 }, produces: {}, ponderPower: 0, effects: [], tier, glyph: rng.int(1e9),
    };
    const prefix = kind === 'producer' ? resources[rng.pick(resIds)].name : rng.pick(ADJ);
    if (kind === 'producer') { const pr = rng.pick(resIds); b.produces[pr] = 1 + tier; b.name = uniqueName(rng, usedNames, () => `${resources[pr].name} ${rng.pick(BUILDING_NOUNS.producer)}`); }
    else b.name = uniqueName(rng, usedNames, () => `${prefix} ${rng.pick(BUILDING_NOUNS[kind])}`);
    if (kind === 'study') b.ponderPower = 2 + tier;
    if (kind === 'defense') { const e = newEffect('building', tier, 99, 'cityDefense'); if (e) b.effects.push(e.id); }
    if (kind === 'growth') { const e = newEffect('building', tier, 99, rng.chance(0.6) ? 'cityRadius' : 'produce'); if (e) b.effects.push(e.id); }
    if (kind === 'drill') { const e = newEffect('building', tier, 99, rng.chance(0.5) ? 'shield' : 'movement'); if (e) b.effects.push(e.id); }
    if (rng.chance(0.3)) { const e = newEffect('building', tier, 2); if (e) b.effects.push(e.id); }
    buildings[id] = b;
  }
  const bIds = Object.keys(buildings);

  // ---------------- knowledge: units and buildings
  const terrainTopics = LAND_TERRAINS.map(t => `terrain:${t}`);
  const unitK: Record<string, KnowledgeDef> = {};
  for (const u of Object.values(units)) {
    if (u.id === 'settler') continue;
    const resNode = resK[Object.keys(u.resources)[0]];
    const sources = new Set<string>([`knowledge:${resNode.id}`]);
    // terrain of its resource
    for (const t of resources[Object.keys(u.resources)[0]].terrains) sources.add(`terrain:${t}`);
    if (u.tier <= 1) sources.add('unit:settler');
    // counters: pondering some other enemy unit can lead here
    const counterOf = unitIds.filter(o => o !== u.id && units[o].tier <= u.tier + 1 && dieMean(u.attack) > dieMean(units[o].defense));
    for (const o of rng.shuffle([...counterOf]).slice(0, 2)) sources.add(`unit:${o}`);
    sources.add('everything');
    unitK[u.id] = addK({
      name: `The ${u.name}`, tier: Math.max(1, u.tier), kind: 'unit', unlocks: { unit: u.id }, related: [resNode.id], sources: [...sources],
      text: `Lets your cities train the ${u.name}.`,
    });
  }
  const bK: Record<string, KnowledgeDef> = {};
  for (const b of Object.values(buildings)) {
    const res = Object.keys(b.resources)[0];
    const sources = new Set<string>([`knowledge:${resK[res].id}`, rng.pick(terrainTopics), 'everything']);
    bK[b.id] = addK({
      name: b.name, tier: b.tier, kind: 'building', unlocks: { building: b.id }, related: [resK[res].id], sources: [...sources],
      text: `Lets your cities raise a ${b.name}.`,
    });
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
  const nBonus = rng.range(8, 12);
  const allK = () => Object.keys(knowledge);
  for (let i = 0; i < nBonus; i++) {
    const tier = 1 + Math.min(3, Math.floor(i / 3));
    const e = newEffect('global', tier, 1.5 + tier * 1.2);
    if (!e) continue;
    const name = uniqueName(rng, usedNames, () => `${rng.pick(ADJ)} ${rng.pick(CONCEPTS)}`);
    e.name = name;
    const rel = rng.shuffle(allK()).slice(0, 2);
    const sources = new Set<string>(['everything', rng.pick(terrainTopics)]);
    for (const r of rel) sources.add(`knowledge:${r}`);
    if (rng.chance(0.5)) sources.add(`unit:${rng.pick(unitIds)}`);
    addK({ name, tier, kind: 'bonus', unlocks: { effects: [e.id] }, related: rel, sources: [...sources], text: '' });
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
      rng.chance(0.5) ? { kind: 'movement', amount: 1, temporary: false } : { kind: 'addFace', die: 'attack', value: Math.round(dieMean(u.attack)) + 2 },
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
      case 'ponderBoost': return `Every city's pondering advances ${a.amount} more each turn.`;
      case 'cityDefense': return `All your cities add a ${a.value} face to their walls.`;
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
      Object.keys(b.produces).length ? { kind: 'produce', resource: Object.keys(b.produces)[0], amount: 1 }
        : b.effects.some(e => effects[e].action.kind === 'cityDefense') ? { kind: 'cityDefense', value: 4 } : { kind: 'ponderBoost', amount: 1 },
      { kind: 'ponderBoost', amount: 1 },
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

  return {
    resources, units, buildings, effects, knowledge, techs, terrainResources, settler: 'settler',
    cityDefense: [{ value: 1 }, { value: 2 }, { value: 3 }, { value: 4 }, { value: 5 }, { value: 6 }],
  };
}

/** Structural checks on generated content; returns problems (empty = OK). */
export function validateContent(c: Content): string[] {
  const errs: string[] = [];
  const reach = new Set<string>();
  // a knowledge node is reachable if any source is 'everything' or a terrain or settler, or a reachable knowledge/unit/building
  let changed = true;
  const topicReachable = (t: string) => {
    if (t === 'everything' || t.startsWith('terrain:') || t === 'unit:settler') return true;
    const [kind, id] = t.split(':');
    if (kind === 'knowledge') return reach.has(id);
    if (kind === 'unit') return [...reach].some(k => c.knowledge[k].unlocks.unit === id);
    if (kind === 'building') return [...reach].some(k => c.knowledge[k].unlocks.building === id);
    return false;
  };
  while (changed) {
    changed = false;
    for (const k of Object.values(c.knowledge)) if (!reach.has(k.id) && k.sources.some(topicReachable)) { reach.add(k.id); changed = true; }
  }
  for (const k of Object.values(c.knowledge)) if (!reach.has(k.id)) errs.push(`unreachable knowledge ${k.name}`);
  for (const u of Object.values(c.units)) for (const r of Object.keys(u.resources)) if (!c.resources[r]) errs.push(`unit ${u.name} needs missing resource`);
  for (const t of LAND_TERRAINS) if (!c.terrainResources[t].length) errs.push(`terrain ${t} yields nothing`);
  for (const e of Object.values(c.effects)) if (!e.text) errs.push(`effect ${e.id} has no text`);
  return errs;
}
