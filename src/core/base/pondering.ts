// The core game: pondering. Split from engine.ts; engine.ts re-exports everything.
import { wideFactor } from '../base/costs';
import { applyToUnit, onePowerOn } from '../base/effects';
import { cloneDie, event, mechanicOn } from '../base/helpers';
import { withRng } from '../base/random';
import { freeTileNear } from './placement';
import { spawnUnit } from './naming';
import { applyToCity } from '../base/verbs';
import { citiesOf, cityTiles, playerUnitStats, territory, unitsOf } from '../base/world';
import { civEmbarkOn } from '../mech/civEmbark';
import { civTechId } from '../mech/civTechYields';
import { LANE, inLane, techLane, topicUseful } from '../mech/lanes';
import { CIV_CAPITAL_SCIENCE, civTechOn, scienceOn } from '../mech/science';
import { knownSpells, refineSpell } from '../mech/spells';
import { paceMul } from '../mech/tradeRoutes';
import { workersOn } from '../mech/workers';
import { neighbourhoodOn } from '../mech/works';
import { isStartBuild } from '../mech/startBuilds';
import { runHooks } from '../rules';
import { type Action, type Content, type Die, type Domain, type GameState, type KnowledgeDef, type PlayerState, TERRAINS, type Topic, type Unit } from '../types';

// ---------------------------------------------------------------- pondering

export const TIER_COST = [0, 8, 16, 28, 42, 58, 76, 96, 118];
export function topicFactor(topic: Topic): number {
  if (topic === 'everything') return 1.4;
  if (topic.startsWith('knowledge:')) return 0.8;
  return 1;
}
export function techFor(content: Content, topic: Topic, level: number) {
  return content.techs[topic]?.[level];
}
/** Can this player ponder this topic? Targets must be seen or remembered. */
export function topicKnownToPlayer(state: GameState, p: PlayerState, topic: Topic): boolean {
  const [kind, id] = topic.split(':');
  switch (kind) {
    // only land (or water) inside your own territory can be pondered
    case 'terrain': {
      if (!(TERRAINS as readonly string[]).includes(id)) return false;
      const terr = territory(state);
      return citiesOf(state, p.id).some(c => cityTiles(state, c, terr).some(t => state.terrain[t] === id));
    }
    case 'unit': return canBuildUnit(state, p, id); // only your own kinds of unit, never a foe's
    case 'building': return Object.values(state.cities).some(c => c.buildings.includes(id) && (c.owner === p.id || p.explored[c.tile]));
    case 'knowledge': return p.known.includes(id);
    case 'spell': return knownSpells(state, p).includes(id);
  }
  return false;
}
export const canPonder = topicKnownToPlayer;
/** A topic to fall back on: land you hold (stored thought first), then something you know. '' when there is nothing. */
export function defaultTopic(state: GameState, p: PlayerState): Topic {
  const opts: Topic[] = [...TERRAINS.map(t => `terrain:${t}`), ...p.known.map(k => `knowledge:${k}`)].filter(t => canPonder(state, p, t) && topicUseful(state, p, t));
  return opts.find(t => (p.ponder[t]?.progress ?? 0) > 0) ?? opts[0] ?? '';
}
export interface PonderPart { label: string; amount: number }
/** The player's ponder power and where it comes from. Never below 0. */
export function ponderBreakdown(state: GameState, p: PlayerState): { total: number; parts: PonderPart[] } {
  const parts: PonderPart[] = [];
  const cities = citiesOf(state, p.id);
  if (civTechOn(state)) {
    // Civ 5 science: 1 a citizen, and 3 more in the capital
    const pop = cities.reduce((s, x) => s + Math.max(1, x.size ?? 1), 0);
    parts.push({ label: `${pop} ${pop === 1 ? 'citizen' : 'citizens'}`, amount: pop });
    if (cities.some(x => x.capital)) parts.push({ label: 'capital', amount: CIV_CAPITAL_SCIENCE });
  } else parts.push({ label: `${cities.length} ${cities.length === 1 ? 'city' : 'cities'}`, amount: cities.length * state.settings.cityPonderPower });
  const group = new Map<string, number>();
  // buildings, works, units, specialists, abilities, rulers, faith, city-states...: see the hooks at the end
  runHooks(state, 'thought', p, cities, (label, n) => { if (n) group.set(label, (group.get(label) ?? 0) + n); });
  for (const [label, amount] of group) parts.push({ label, amount });
  const total = Math.max(0, parts.reduce((s, x) => s + x.amount, 0));
  return { total, parts };
}
export const ponderPowerOf = (state: GameState, p: PlayerState) => ponderBreakdown(state, p).total;
export function tierAllowed(p: PlayerState, tier: number): boolean {
  return p.known.length >= (tier - 1) * 3;
}
/** Roll the hidden next result for a topic. Weighted toward knowledge related to what the player knows. */
/** What pondering a topic can find next, each with its weight (the roll picks one in proportion). */
export function ponderCandidates(state: GameState, p: PlayerState, topic: Topic): { id: string; w: number; tier: number }[] {
  const c = state.content;
  const knownSet = new Set(p.known);
  const cands: { id: string; w: number; tier: number }[] = [];
  for (const k of Object.values(c.knowledge)) {
    if ((knownSet.has(k.id) && !k.repeatableUnit) || !inLane(k) || k.partOf) continue; // a bundle's member comes only with its bundle
    if (!k.sources.includes(topic)) continue;
    if (!tierAllowed(p, k.tier)) continue;
    if (!requirementsKnown(state, p, k)) continue;
    const relatedKnown = k.related.filter(r => knownSet.has(r)).length;
    let w = 1 + 3 * relatedKnown;
    cands.push({ id: k.id, w, tier: k.tier });
  }
  const lvl = p.techLevels[topic] ?? 0;
  const tech = techFor(c, topic, lvl);
  if (tech && techLane(state, topic) === LANE && ownsTechSubject(state, p, tech.subject)) cands.push({ id: `tech:${topic}:${lvl}`, w: 2.5, tier: Math.min(4, 1 + lvl) });
  return cands;
}
/** The chance that pondering a topic finds each thing next (discovery id or tech:…), from 0 to 1. */
export function ponderOdds(state: GameState, p: PlayerState, topic: Topic): Map<string, number> {
  const cands = ponderCandidates(state, p, topic), total = cands.reduce((s, x) => s + Math.max(0, x.w), 0);
  return new Map(total > 0 ? cands.map(x => [x.id, Math.max(0, x.w) / total]) : []);
}
export function rollPonder(state: GameState, p: PlayerState, topic: Topic): { result: string; threshold: number } {
  const cands = ponderCandidates(state, p, topic);
  const pick = withRng(state, r => r.weighted(cands, x => x.w));
  const wide = wideFactor(state, p.id);
  if (!pick) return { result: 'none', threshold: Math.round(TIER_COST[1] * topicFactor(topic) * wide * paceMul(state)) };
  return { result: pick.id, threshold: Math.round(TIER_COST[pick.tier] * topicFactor(topic) * wide * paceMul(state)) };
}
/** A unit or building can only be discovered once every resource it needs is known. */
export function requirementsKnown(state: GameState, p: PlayerState, k: KnowledgeDef): boolean {
  return knowledgeNeeds(state, k.id).every(n => p.known.includes(n));
}
export const strictOrderOn = (state: GameState) => mechanicOn(state, 'strictOrder');
export const needsCache = new WeakMap<object, Map<string, string[]>>();
/**
 * The discoveries that must be known before this one can be learned. Always: the resources a unit or
 * building is made of. Learn in order: also everything its effect names (resources it costs, yields or
 * checks, units it acts on, discoveries its conditions ask about), so nothing is learned before it can work.
 */
export function knowledgeNeeds(state: GameState, kid: string): string[] {
  return knowledgeNeedsIn(state.content, kid, strictOrderOn(state), neighbourhoodOn(state));
}
/** knowledgeNeeds, from the content alone (used to check generated content). */
export function knowledgeNeedsIn(c: Content, kid: string, strict: boolean, nbhd: boolean): string[] {
  // Several unlocks a discovery: a bundle needs what all its members need, asked of the bundles they are in
  const k0 = c.knowledge[kid];
  if (k0?.partOf) return knowledgeNeedsIn(c, k0.partOf, strict, nbhd);
  if (k0?.bundle?.length) {
    const group = new Set([kid, ...k0.bundle]), out: string[] = [];
    for (const m of group) for (const n of needsOne(c, m, strict, nbhd)) { const lead = c.knowledge[n]?.partOf ?? n; if (!group.has(lead) && !out.includes(lead)) out.push(lead); }
    return out;
  }
  return needsOne(c, kid, strict, nbhd).map(n => c.knowledge[n]?.partOf ?? n).filter((n, i, a) => n !== kid && a.indexOf(n) === i);
}
export function needsOne(c: Content, kid: string, strict: boolean, nbhd: boolean): string[] {
  let cache = needsCache.get(c);
  if (!cache) needsCache.set(c, cache = new Map());
  const key = `${strict ? 1 : 0}${nbhd ? 1 : 0}${kid}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const k = c.knowledge[kid];
  const res = new Set<string>(), units = new Set<string>(), know = new Set<string>();
  const u = k.unlocks.unit ? c.units[k.unlocks.unit] : undefined, b = k.unlocks.building ? c.buildings[k.unlocks.building] : undefined;
  for (const r of Object.keys(u?.resources ?? b?.resources ?? {})) res.add(r);
  if (strict) {
    const w = k.unlocks.work ? c.works?.[k.unlocks.work] : undefined, sp = k.unlocks.spell ? c.spells?.[k.unlocks.spell] : undefined;
    for (const r of Object.keys(w?.resources ?? sp?.cost ?? {})) res.add(r);
    for (const r of Object.keys(b?.produces ?? {})) if (r !== 'food') res.add(r);
    const actions: Action[] = [];
    if (w) actions.push(w.action);
    if (sp) actions.push(sp.action);
    const adj = (b ?? w)?.adjacency;
    if (adj && nbhd && c.resources[adj.gives]) res.add(adj.gives);
    const effects = [...(u?.effects ?? []), ...(u ? [...u.attack, ...u.defense].map(f => f.effect).filter((x): x is string => !!x) : []), ...(b?.effects ?? []), ...(k.unlocks.effects ?? [])];
    for (const id of effects) {
      const e = c.effects[id];
      if (!e) continue;
      actions.push(e.action);
      for (const cond of e.conditions) {
        if (cond.kind === 'knows') know.add(cond.knowledge);
        if (cond.kind === 'resourceAtLeast') res.add(cond.resource);
      }
      if (e.target === 'unitsOfType' && e.unitType) units.add(e.unitType);
    }
    for (const a of actions) if (a.kind === 'produce') res.add(a.resource);
  }
  const out = new Set<string>(know);
  const ks = Object.values(c.knowledge);
  for (const r of res) { const rk = ks.find(x => x.unlocks.resource === r)?.id; if (rk) out.add(rk); }
  for (const t of units) { const uk = ks.find(x => x.unlocks.unit === t)?.id; if (uk) out.add(uk); }
  out.delete(kid);
  // standard game: the resources in the order the unit or building lists them (as before this option existed)
  const list = strict ? [...out].sort() : [...out];
  cache.set(key, list);
  return list;
}
export function ownsTechSubject(state: GameState, p: PlayerState, s: { unit?: string; building?: string; resource?: string; spell?: string }) {
  const c = state.content;
  if (s.unit) return s.unit === c.settler || isBasicUnit(state, s.unit) || p.known.some(k => c.knowledge[k].unlocks.unit === s.unit);
  if (s.building) return p.known.some(k => c.knowledge[k].unlocks.building === s.building);
  if (s.spell) return p.known.some(k => c.knowledge[k].unlocks.spell === s.spell);
  if (s.resource === 'food') return true; // Food: everyone has it
  if (s.resource) return p.known.some(k => c.knowledge[k].unlocks.resource === s.resource);
  return false;
}
export function ensurePonder(state: GameState, p: PlayerState, topic: Topic) {
  if (!p.ponder[topic]) {
    const r = rollPonder(state, p, topic);
    p.ponder[topic] = { progress: 0, ...r };
  }
  return p.ponder[topic];
}
export function addPonder(state: GameState, p: PlayerState, topic: Topic, amount: number) {
  // Science: every bit of thought goes to the research at hand
  if (scienceOn(state)) { if (p.alive && amount > 0) (p.research ??= { target: '', progress: 0 }).progress += amount; return; }
  if (!p.alive || amount <= 0 || !topic) return;
  const ps = ensurePonder(state, p, topic);
  ps.progress += amount;
}
export function knows(state: GameState, p: PlayerState, kid: string) { return p.known.includes(kid); }
/** Basic units: kinds anyone can build from the start, without the discovery that unlocks them. */
export function isBasicUnit(state: GameState, unitId: string): boolean {
  return !!state.settings.mechanics?.basicUnits && !!state.settings.basicUnits?.includes(unitId);
}
export function canBuildUnit(state: GameState, p: PlayerState, unitId: string) {
  const c = state.content;
  return unitId === c.settler || isBasicUnit(state, unitId) || isStartBuild(state, unitId) || (!!c.units[unitId]?.canWork && workersOn(state)) || p.known.some(k => c.knowledge[k].unlocks.unit === unitId);
}
export function canBuildBuilding(state: GameState, p: PlayerState, bId: string) {
  // Holy, Death and Nature: the Schools need no discovery
  if (state.content.buildings[bId]?.basic) return true;
  return p.known.some(k => state.content.knowledge[k].unlocks.building === bId);
}
export function knownResources(state: GameState, p: PlayerState): string[] {
  return p.known.map(k => state.content.knowledge[k].unlocks.resource).filter((x): x is string => !!x);
}
function deliverDiscoveryUnit(state: GameState, p: PlayerState, type: string): boolean {
  const def = state.content.units[type];
  if (!def) return false;
  const sites = citiesOf(state, p.id).flatMap(city => {
    const tile = freeTileNear(state, city.tile, { owner: p.id, domain: def.domain, id: -1 }, 1);
    return tile === undefined ? [] : [{ city, tile }];
  });
  if (!sites.length) return false;
  const { city, tile } = withRng(state, rng => rng.pick(sites));
  const unit = spawnUnit(state, p.id, type, tile);
  event(state, 'unit', `${city.name} received ${def.name} from a discovery.`, [p.id], tile, { unit: unit.id, reward: type });
  return true;
}

export function deliverWaitingDiscoveryUnits(state: GameState, p: PlayerState) {
  if (!p.pendingDiscoveryUnits) return;
  p.pendingDiscoveryUnits = p.pendingDiscoveryUnits.filter(type => !deliverDiscoveryUnit(state, p, type));
  if (!p.pendingDiscoveryUnits.length) delete p.pendingDiscoveryUnits;
}

function rewardDiscovery(state: GameState, p: PlayerState, k: KnowledgeDef) {
  if (k.repeatableUnit && !deliverDiscoveryUnit(state, p, k.repeatableUnit)) {
    (p.pendingDiscoveryUnits ??= []).push(k.repeatableUnit);
    event(state, 'unit', `${state.content.units[k.repeatableUnit].name} is waiting for space at one of your cities.`, [p.id], undefined, { waiting: k.repeatableUnit });
  }
}

export function grantKnowledge(state: GameState, p: PlayerState, kid: string, topic: Topic) {
  const k = state.content.knowledge[kid];
  rewardDiscovery(state, p, k);
  if (p.known.includes(kid)) return;
  p.known.push(kid);
  p.found[kid] = { from: topic, turn: state.turn };
  if (p.known.length % 3 === 0) p.barren = [];
  if (k.unlocks.resource) p.resources[k.unlocks.resource] ??= 0;
  // Embarking: learning Optics lets the realm's land units out on the water
  if (civEmbarkOn(state) && kid === civTechId(state, 'Optics')) for (const u of unitsOf(state, p.id)) if (u.domain === 'land') u.domain = 'amphibious';
  if (k.unlocks.effects) for (const e of k.unlocks.effects) if (!p.globalEffects.includes(e)) p.globalEffects.push(e);
  if (k.unlocks.unit && !p.seenUnitTypes.includes(k.unlocks.unit)) p.seenUnitTypes.push(k.unlocks.unit);
  if (k.unlocks.unit) {
    const u = state.content.units[k.unlocks.unit];
    p.seenFaces[u.id] = { attack: u.attack.map((_, i) => i), defense: u.defense.map((_, i) => i) };
  }
  const pondered = !!topic && topic !== 'science' && !topic.startsWith('deal:');
  const along = (k.bundle ?? []).filter(m => !p.known.includes(m) && state.content.knowledge[m]);
  event(state, 'discovery', `${p.name} discovered ${k.name}${along.length ? ` (with ${along.map(m => state.content.knowledge[m].name).join(', ')})` : ''}${pondered ? ` by pondering ${topicLabel(state, topic)}` : ''}.`, [p.id], undefined, { knowledge: kid, topic, ...(pondered ? { via: topicLabel(state, topic) } : {}), ...(along.length ? { along } : {}) });
  // Several unlocks a discovery: the rest of the bundle comes with it (quietly: the event above names them)
  for (const m of along) grantMember(state, p, m, topic);
  runHooks(state, 'learned', p, kid);
}
/** A bundle's member, learned along with its bundle. */
export function grantMember(state: GameState, p: PlayerState, kid: string, topic: Topic) {
  const k = state.content.knowledge[kid];
  if (p.known.includes(kid)) return;
  rewardDiscovery(state, p, k);
  p.known.push(kid);
  p.found[kid] = { from: topic, turn: state.turn };
  if (k.unlocks.resource) p.resources[k.unlocks.resource] ??= 0;
  if (k.unlocks.effects) for (const e of k.unlocks.effects) if (!p.globalEffects.includes(e)) p.globalEffects.push(e);
  if (k.unlocks.unit && !p.seenUnitTypes.includes(k.unlocks.unit)) p.seenUnitTypes.push(k.unlocks.unit);
  if (k.unlocks.unit) { const u = state.content.units[k.unlocks.unit]; p.seenFaces[u.id] = { attack: u.attack.map((_, i) => i), defense: u.defense.map((_, i) => i) }; }
}
export function dieName(d: 'attack' | 'defense') { return d === 'attack' ? 'Attack' : 'Defense'; }
/** Human-readable differences between two stat blocks. */
export function statChanges(before: { attack: Die; defense: Die; movement: number; domain: Domain }, after: { attack: Die; defense: Die; movement: number; domain: Domain }, onePower = false): string[] {
  const out: string[] = [];
  // One Power die: the two dice are one, named Power
  for (const k of onePower ? ['attack'] as const : ['attack', 'defense'] as const) {
    const a = before[k], b = after[k], name = onePower ? 'Power' : dieName(k);
    if (b.length > a.length) for (const f of b.slice(a.length)) out.push(`${name} gains a ${f.value} face`);
    else if (b.length < a.length) out.push(`${name} loses a face`);
    else for (let i = 0; i < a.length; i++) if (a[i].value !== b[i].value) out.push(`${name} face ${a[i].value} → ${b[i].value}`);
  }
  if (after.movement !== before.movement) out.push(`Movement ${before.movement} → ${after.movement}`);
  if (after.domain !== before.domain) out.push(after.domain === 'amphibious' ? 'Can now enter water' : `Now ${after.domain}`);
  return out;
}
export function grantTech(state: GameState, p: PlayerState, topic: Topic, level: number) {
  const tech = techFor(state.content, topic, level);
  if (!tech) return;
  p.techLevels[topic] = level + 1;
  const s = tech.subject;
  let changes: string[] = [tech.text];
  if (s.unit) {
    const cur = playerUnitStats(state, p, s.unit);
    const mod = { attack: cloneDie(cur.attack), defense: cloneDie(cur.defense), movement: cur.movement, domain: cur.domain };
    const fake: Unit = { id: -1, owner: p.id, type: s.unit, tile: 0, attack: mod.attack, defense: mod.defense, movement: mod.movement, tempMove: 0, shield: 0, startTile: 0, moved: false, domain: mod.domain, upgrades: 0 };
    if (tech.action.kind === 'grantAmphibious') { if (mod.domain === 'land') mod.domain = 'amphibious'; }
    else applyToUnit(state, fake, tech.action, { player: p.id, depth: 0 });
    mod.movement = fake.movement;
    changes = statChanges(cur, mod, onePowerOn(state));
    if (!changes.length) changes = [tech.text];
    p.unitMods[s.unit] = mod;
    for (const u of unitsOf(state, p.id)) if (u.type === s.unit) {
      if (tech.action.kind === 'grantAmphibious') { if (u.domain === 'land') u.domain = 'amphibious'; }
      else applyToUnit(state, u, tech.action, { player: p.id, depth: 0 });
      u.upgrades += 1;
    }
  } else if (s.spell && tech.action.kind === 'empower') {
    refineSpell(state, p, s.spell, tech.action.what);
  } else if (tech.action.kind === 'cityDefense' || tech.action.kind === 'cityRadius' || tech.action.kind === 'coastalDefense') {
    // one-time upgrade to every city the player holds
    for (const c of citiesOf(state, p.id)) applyToCity(state, c, tech.action);
  } else if (tech.action.kind === 'ponderPower') {
    p.ponderMods.push({ amount: tech.action.amount, until: 0, source: tech.name });
  } else if (tech.action.kind === 'harvest') {
    (p.foodMods ??= []).push({ amount: tech.action.amount, until: 0, source: tech.name });
  } else if (s.building || s.resource) {
    // building/resource techs become permanent per-turn effects for the player
    const effId = `tech:${topic}:${level}`;
    if (!state.content.effects[effId]) {
      state.content.effects[effId] = {
        id: effId, name: tech.name, trigger: 'turnStart', conditions: [], action: tech.action,
        target: tech.action.kind === 'produce' ? 'owner' : 'allCities', chance: 1, cost: 0, text: tech.text,
      };
    }
    p.globalEffects.push(effId);
  }
  p.upgrades.push({ topic, level, name: tech.name, text: tech.text, turn: state.turn, subject: { ...s }, changes });
  event(state, 'tech', `${p.name} refined ${tech.name}${topic ? ` by pondering ${topicLabel(state, topic)}` : ''}.`, [p.id], undefined, { topic, level, via: topicLabel(state, topic) });
}
export function completePonder(state: GameState, p: PlayerState, topic: Topic) {
  const ps = p.ponder[topic];
  const result = ps.result;
  delete p.ponder[topic];
  if (result === 'none') {
    if (!p.barren.includes(topic)) p.barren.push(topic);
    event(state, 'ponder-empty', `${p.name} found nothing new in ${topicLabel(state, topic)}.`, [p.id], undefined, { topic });
  } else if (result.startsWith('tech:')) {
    const level = Number(result.split(':').pop());
    grantTech(state, p, topic, level);
  } else grantKnowledge(state, p, result, topic);
  if (result !== 'none' && LANE === 'knowledge') {
    // echo: other realms hear of it
    for (const q of state.players) {
      if (q.id === p.id || !q.alive || !q.ponderTopic) continue;
      for (const id of q.globalEffects) { const e = state.content.effects[id]; if (e?.trigger === 'passive' && e.action.kind === 'echo') addPonder(state, q, q.ponderTopic, e.action.amount); }
    }
  }
  // pondering a unit type of your own leaves it fully known
  if (topic.startsWith('unit:')) {
    const u = state.content.units[topic.slice(5)];
    p.seenFaces[u.id] = { attack: u.attack.map((_, i) => i), defense: u.defense.map((_, i) => i) };
    if (!p.studied.includes(u.id)) p.studied.push(u.id);
  }
}
export function topicLabel(state: GameState, topic: Topic): string {
  if (!topic) return 'Nothing';
  if (topic === 'everything') return 'Everything';
  const [kind, id] = topic.split(':');
  const c = state.content;
  if (kind === 'terrain') return id[0].toUpperCase() + id.slice(1);
  if (kind === 'unit') return c.units[id]?.name ?? id;
  if (kind === 'building') return c.buildings[id]?.name ?? id;
  if (kind === 'knowledge') return c.knowledge[id]?.name ?? id;
  if (kind === 'spell') return c.spells?.[id]?.name ?? id;
  if (kind === 'deal') return `a deal with ${state.players[Number(id)]?.name ?? 'a rival'}`;
  return topic;
}
