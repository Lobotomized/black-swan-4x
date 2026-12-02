// The deterministic rules engine. Pure TypeScript, no DOM.
// All players' orders resolve at the same time: every phase applies to everyone at once,
// and nothing ever depends on player index or the order orders were submitted in.
import { Grid } from './grid';
import { Rng } from './rng';
import type {
  Action, City, Condition, Content, Die, Effect, Face, GameEvent, GameState, Orders,
  PlayerState, Terrain, Topic, Trigger, Unit,
} from './types';

// ---------------------------------------------------------------- helpers

const gridCache = new WeakMap<object, Grid>();
export function gridOf(state: GameState): Grid {
  let g = gridCache.get(state.grid);
  if (!g) { g = new Grid(state.grid); gridCache.set(state.grid, g); }
  return g;
}

export const cloneDie = (d: Die): Die => d.map(f => ({ ...f }));
export const dieMean = (d: Die): number => d.reduce((s, f) => s + f.value, 0) / Math.max(1, d.length);

export function isPassable(state: GameState, tile: number): boolean {
  return state.terrain[tile] !== 'water';
}

export function unitAt(state: GameState, tile: number): Unit | undefined {
  for (const id in state.units) if (state.units[id].tile === tile) return state.units[id];
  return undefined;
}
export function cityAt(state: GameState, tile: number): City | undefined {
  for (const id in state.cities) if (state.cities[id].tile === tile) return state.cities[id];
  return undefined;
}
export const unitsOf = (state: GameState, p: number) => Object.values(state.units).filter(u => u.owner === p);
export const citiesOf = (state: GameState, p: number) => Object.values(state.cities).filter(c => c.owner === p);

/** Which city owns each tile (closest city within its radius; older city wins ties). */
export function territory(state: GameState): Int32Array {
  const grid = gridOf(state);
  const owner = new Int32Array(grid.size).fill(-1);
  const dist = new Int32Array(grid.size).fill(1 << 20);
  const cities = Object.values(state.cities).sort((a, b) => a.founded - b.founded || a.id - b.id);
  for (const c of cities) {
    for (const t of grid.within(c.tile, c.radius)) {
      const d = grid.distance(c.tile, t);
      if (d < dist[t]) { dist[t] = d; owner[t] = c.id; }
    }
  }
  return owner;
}

export function cityTiles(state: GameState, city: City, terr = territory(state)): number[] {
  const grid = gridOf(state);
  return grid.within(city.tile, city.radius).filter(t => terr[t] === city.id);
}

export function playerUnitStats(state: GameState, p: PlayerState, typeId: string) {
  const mod = p.unitMods[typeId];
  const def = state.content.units[typeId];
  return mod ?? { attack: def.attack, defense: def.defense, movement: def.movement };
}

export function visibleTiles(state: GameState, playerId: number): Set<number> {
  const grid = gridOf(state);
  const vis = new Set<number>();
  for (const u of unitsOf(state, playerId)) for (const t of grid.within(u.tile, state.settings.vision)) vis.add(t);
  for (const c of citiesOf(state, playerId)) for (const t of grid.within(c.tile, c.radius + state.settings.cityVision)) vis.add(t);
  return vis;
}

function event(state: GameState, kind: string, text: string, players: number[], tile?: number, data?: Record<string, unknown>) {
  const e: GameEvent = { kind, turn: state.turn, players, tile, text, data };
  state.events.push(e);
}

// ---------------------------------------------------------------- rng plumbing

function withRng<T>(state: GameState, fn: (rng: Rng) => T): T {
  const rng = new Rng(0);
  rng.state = state.rng;
  const out = fn(rng);
  state.rng = rng.state;
  return out;
}

// ---------------------------------------------------------------- effects

interface Ctx {
  player: number;
  unit?: Unit;
  city?: City;
  enemy?: Unit;
  enemyCity?: City;
  tile?: number;
  combat?: CombatFlags;
  depth: number;
}
interface CombatFlags { escaped: Set<number>; pushed: Set<number>; capture: Set<number> }

const UNIT_SCOPE = new Set(['self', 'adjacentFriendly', 'enemy', 'owner']);
const CITY_SCOPE = new Set(['thisCity']);
const PLAYER_SCOPE = new Set(['owner', 'allCities', 'unitsOfType']);

function effectsForCtx(state: GameState, ctx: Ctx, trigger?: Trigger): Effect[] {
  const c = state.content;
  const out: Effect[] = [];
  const p = state.players[ctx.player];
  // global effects fire once per matching context: at turn start, unit-targeted ones per unit,
  // city-targeted ones per city, player-wide ones once per player.
  const scope = trigger === 'turnStart'
    ? (ctx.unit ? new Set(['self', 'adjacentFriendly']) : ctx.city ? CITY_SCOPE : PLAYER_SCOPE)
    : ctx.unit ? UNIT_SCOPE : ctx.city ? new Set([...CITY_SCOPE, 'owner', 'allCities']) : PLAYER_SCOPE;
  for (const id of p.globalEffects) { const e = c.effects[id]; if (e && scope.has(e.target)) out.push(e); }
  if (ctx.unit) for (const id of c.units[ctx.unit.type].effects) out.push(c.effects[id]);
  if (ctx.city) for (const b of ctx.city.buildings) for (const id of c.buildings[b].effects) out.push(c.effects[id]);
  return out;
}

function ctxTile(state: GameState, ctx: Ctx): number | undefined {
  return ctx.tile ?? ctx.unit?.tile ?? ctx.city?.tile;
}

function checkCondition(state: GameState, ctx: Ctx, cond: Condition): boolean {
  const grid = gridOf(state);
  const tile = ctxTile(state, ctx);
  const p = state.players[ctx.player];
  switch (cond.kind) {
    case 'terrain': return tile !== undefined && state.terrain[tile] === cond.terrain;
    case 'adjacent': {
      if (tile === undefined) return false;
      for (const n of grid.neighbors(tile)) {
        if (cond.what === 'city' && cityAt(state, n)) return true;
        const u = unitAt(state, n);
        if (u && cond.what === 'enemy' && u.owner !== ctx.player) return true;
        if (u && cond.what === 'friendly' && u.owner === ctx.player && u.id !== ctx.unit?.id) return true;
      }
      return false;
    }
    case 'unitTag': return !!ctx.unit && state.content.units[ctx.unit.type].tags.includes(cond.tag);
    case 'knows': return p.known.includes(cond.knowledge);
    case 'resourceAtLeast': return (p.resources[cond.resource] ?? 0) >= cond.amount;
    case 'moved': return !!ctx.unit && ctx.unit.moved;
    case 'stayed': return !!ctx.unit && !ctx.unit.moved;
  }
}

/** Fire all effects with this trigger in this context. */
export function fire(state: GameState, trigger: Trigger, ctx: Ctx, only?: Effect[]) {
  if (ctx.depth > 3) return; // loop guard
  const list = only ?? effectsForCtx(state, ctx, trigger).filter(e => e.trigger === trigger);
  for (const eff of list) {
    if (eff.trigger !== trigger) continue;
    if (!eff.conditions.every(c => checkCondition(state, ctx, c))) continue;
    if (eff.chance < 1 && !withRng(state, r => r.chance(eff.chance))) continue;
    applyEffect(state, eff, ctx);
  }
}

function addFace(die: Die, face: Face) { if (die.length < 10) die.push({ ...face }); }
export const MAX_FACE = 12;
function improveFace(die: Die, amount: number) {
  let lo = 0;
  for (let i = 1; i < die.length; i++) if (die[i].value < die[lo].value) lo = i;
  die[lo].value = Math.min(MAX_FACE, die[lo].value + amount);
}
function removeLowest(die: Die) {
  if (die.length <= 2) return;
  let lo = 0;
  for (let i = 1; i < die.length; i++) if (die[i].value < die[lo].value) lo = i;
  die.splice(lo, 1);
}

function applyToUnit(state: GameState, u: Unit, a: Action, ctx: Ctx) {
  switch (a.kind) {
    case 'addFace': addFace(a.die === 'attack' ? u.attack : u.defense, { value: Math.min(MAX_FACE, a.value), effect: a.effect }); break;
    case 'improveFace': improveFace(a.die === 'attack' ? u.attack : u.defense, a.amount); break;
    case 'removeLowestFace': removeLowest(a.die === 'attack' ? u.attack : u.defense); break;
    case 'movement': if (a.temporary) u.tempMove += a.amount; else u.movement = Math.max(1, u.movement + a.amount); break;
    case 'shield': u.shield = Math.min(1, u.shield + 1); break;
    case 'retreat': if (ctx.combat) ctx.combat.escaped.add(u.id); else bounce(state, u); break;
    case 'push': if (ctx.combat) ctx.combat.pushed.add(u.id); else pushAway(state, u, ctxTile(state, ctx)); break;
    case 'captureInstead': if (ctx.combat) ctx.combat.capture.add(u.id); break;
    case 'ponderBoost': if (u.ponder) addPonder(state, state.players[u.owner], u.ponder, a.amount); break;
    case 'reveal': {
      const viewer = state.players[ctx.player];
      if (a.what === 'faces' && u.owner !== ctx.player) revealFaces(viewer, u);
      if (a.what === 'tiles') revealAround(state, viewer, u.tile, 3);
      break;
    }
    default: break;
  }
}

function applyToCity(state: GameState, c: City, a: Action) {
  const p = state.players[c.owner];
  switch (a.kind) {
    case 'cityRadius': c.radius = Math.min(4, Math.max(1, c.radius + a.amount)); break;
    case 'cityDefense': addFace(c.defense, { value: a.value }); break;
    case 'ponderBoost': addPonder(state, p, c.ponder, a.amount); break;
    case 'produce': if (a.resource in p.resources) p.resources[a.resource] += a.amount; break;
    case 'reveal': if (a.what === 'tiles') revealAround(state, p, c.tile, c.radius + 3); break;
    default: break;
  }
}

function applyToOwner(state: GameState, a: Action, ctx: Ctx) {
  const p = state.players[ctx.player];
  switch (a.kind) {
    case 'produce': if (p.known.some(k => state.content.knowledge[k].unlocks.resource === a.resource)) p.resources[a.resource] = Math.max(0, (p.resources[a.resource] ?? 0) + a.amount); break;
    case 'ponderBoost': {
      const t = ctx.unit?.ponder ?? ctx.city?.ponder;
      if (t) addPonder(state, p, t, a.amount);
      break;
    }
    case 'reveal': {
      const tile = ctxTile(state, ctx);
      if (a.what === 'tiles' && tile !== undefined) revealAround(state, p, tile, 4);
      if (a.what === 'faces' && ctx.enemy) revealFaces(p, ctx.enemy);
      break;
    }
    case 'truce': {
      const other = ctx.enemy?.owner ?? ctx.enemyCity?.owner;
      if (other !== undefined && other !== ctx.player && !(p.truces[other] > state.turn) && !((p.truceCooldown[other] ?? 0) > state.turn)) {
        const until = state.turn + a.turns;
        p.truces[other] = until;
        state.players[other].truces[ctx.player] = until;
        p.truceCooldown[other] = until + 12;
        state.players[other].truceCooldown[ctx.player] = until + 12;
        event(state, 'truce', `A truce holds between ${p.name} and ${state.players[other].name} until turn ${until}.`, []);
      }
      break;
    }
    default: break;
  }
}

function applyEffect(state: GameState, eff: Effect, ctx: Ctx) {
  const a = eff.action;
  const sub: Ctx = { ...ctx, depth: ctx.depth + 1 };
  switch (eff.target) {
    case 'self':
      if (ctx.unit && state.units[ctx.unit.id]) applyToUnit(state, ctx.unit, a, sub);
      else if (ctx.city) applyToCity(state, ctx.city, a);
      break;
    case 'enemy':
      if (ctx.enemy && state.units[ctx.enemy.id]) applyToUnit(state, ctx.enemy, a, sub);
      break;
    case 'adjacentFriendly': {
      const t = ctxTile(state, ctx);
      if (t === undefined) break;
      for (const n of gridOf(state).neighbors(t)) {
        const u = unitAt(state, n);
        if (u && u.owner === ctx.player) applyToUnit(state, u, a, { ...sub, combat: undefined });
      }
      break;
    }
    case 'unitsOfType':
      for (const u of unitsOf(state, ctx.player)) if (u.type === eff.unitType) applyToUnit(state, u, a, { ...sub, combat: undefined });
      break;
    case 'thisCity': {
      const c = ctx.city ?? (ctx.unit ? cityAt(state, ctx.unit.tile) : undefined);
      if (c && c.owner === ctx.player) applyToCity(state, c, a);
      break;
    }
    case 'allCities':
      for (const c of citiesOf(state, ctx.player)) applyToCity(state, c, a);
      break;
    case 'owner':
      applyToOwner(state, a, sub);
      break;
  }
}

// ---------------------------------------------------------------- knowledge helpers

function revealFaces(p: PlayerState, u: Unit) {
  const s = (p.seenFaces[u.type] ??= { attack: [], defense: [] });
  s.attack = u.attack.map((_, i) => i);
  s.defense = u.defense.map((_, i) => i);
  if (!p.seenUnitTypes.includes(u.type)) p.seenUnitTypes.push(u.type);
}
function revealAround(state: GameState, p: PlayerState, tile: number, r: number) {
  for (const t of gridOf(state).within(tile, r)) p.explored[t] = true;
}
function seeFace(p: PlayerState, u: Unit, die: 'attack' | 'defense', index: number) {
  const s = (p.seenFaces[u.type] ??= { attack: [], defense: [] });
  if (!s[die].includes(index)) s[die].push(index);
}

// ---------------------------------------------------------------- pondering

export const TIER_COST = [0, 8, 16, 28, 42];

export function topicFactor(topic: Topic): number {
  if (topic === 'everything') return 1.4;
  if (topic.startsWith('knowledge:')) return 0.8;
  return 1;
}

export function techFor(content: Content, topic: Topic, level: number) {
  return content.techs[topic]?.[level];
}

/** Can this player ponder this topic at all (ignoring who ponders)? */
export function topicKnownToPlayer(state: GameState, p: PlayerState, topic: Topic): boolean {
  if (topic === 'everything') return true;
  const [kind, id] = topic.split(':');
  switch (kind) {
    case 'terrain': return true;
    case 'unit': return p.seenUnitTypes.includes(id);
    case 'building': return Object.values(state.cities).some(c => c.buildings.includes(id) && (c.owner === p.id || p.explored[c.tile]));
    case 'knowledge': return p.known.includes(id);
  }
  return false;
}

/** Is the topic reachable from this ponderer's location? Terrain must be nearby. */
export function canPonderFrom(state: GameState, p: PlayerState, topic: Topic, tile: number, reach: number): boolean {
  if (!topicKnownToPlayer(state, p, topic)) return false;
  if (topic.startsWith('terrain:')) {
    const t = topic.slice(8) as Terrain;
    return gridOf(state).within(tile, reach).some(x => state.terrain[x] === t);
  }
  return true;
}

export function tierAllowed(p: PlayerState, tier: number): boolean {
  return p.known.length >= (tier - 1) * 3;
}

/** Roll the hidden next result for a topic. Weighted toward knowledge related to what the player knows. */
function rollPonder(state: GameState, p: PlayerState, topic: Topic): { result: string; threshold: number } {
  const c = state.content;
  const knownSet = new Set(p.known);
  const cands: { id: string; w: number; tier: number }[] = [];
  for (const k of Object.values(c.knowledge)) {
    if (knownSet.has(k.id)) continue;
    if (topic !== 'everything' && !k.sources.includes(topic)) continue;
    if (!tierAllowed(p, k.tier)) continue;
    const relatedKnown = k.related.filter(r => knownSet.has(r)).length;
    let w = 1 + 3 * relatedKnown;
    if (topic === 'everything') w *= 1 / k.tier;
    cands.push({ id: k.id, w, tier: k.tier });
  }
  const lvl = p.techLevels[topic] ?? 0;
  const tech = techFor(c, topic, lvl);
  if (tech && ownsTechSubject(state, p, tech.subject)) cands.push({ id: `tech:${topic}:${lvl}`, w: 2.5, tier: Math.min(4, 1 + lvl) });
  const pick = withRng(state, r => r.weighted(cands, x => x.w));
  if (!pick) return { result: 'none', threshold: Math.round(TIER_COST[1] * topicFactor(topic)) };
  return { result: pick.id, threshold: Math.round(TIER_COST[pick.tier] * topicFactor(topic)) };
}

function ownsTechSubject(state: GameState, p: PlayerState, s: { unit?: string; building?: string; resource?: string }) {
  const c = state.content;
  if (s.unit) return s.unit === c.settler || p.known.some(k => c.knowledge[k].unlocks.unit === s.unit);
  if (s.building) return p.known.some(k => c.knowledge[k].unlocks.building === s.building);
  if (s.resource) return p.known.some(k => c.knowledge[k].unlocks.resource === s.resource);
  return false;
}

function ensurePonder(state: GameState, p: PlayerState, topic: Topic) {
  if (!p.ponder[topic]) {
    const r = rollPonder(state, p, topic);
    p.ponder[topic] = { progress: 0, ...r };
  }
  return p.ponder[topic];
}

function addPonder(state: GameState, p: PlayerState, topic: Topic, amount: number) {
  const ps = ensurePonder(state, p, topic);
  ps.progress += amount;
}

export function knows(state: GameState, p: PlayerState, kid: string) { return p.known.includes(kid); }

export function canBuildUnit(state: GameState, p: PlayerState, unitId: string) {
  const c = state.content;
  return unitId === c.settler || p.known.some(k => c.knowledge[k].unlocks.unit === unitId);
}
export function canBuildBuilding(state: GameState, p: PlayerState, bId: string) {
  return p.known.some(k => state.content.knowledge[k].unlocks.building === bId);
}
export function knownResources(state: GameState, p: PlayerState): string[] {
  return p.known.map(k => state.content.knowledge[k].unlocks.resource).filter((x): x is string => !!x);
}

function grantKnowledge(state: GameState, p: PlayerState, kid: string, topic: Topic) {
  const k = state.content.knowledge[kid];
  if (p.known.includes(kid)) return;
  p.known.push(kid);
  if (p.known.length % 3 === 0) p.barren = [];
  if (k.unlocks.resource) p.resources[k.unlocks.resource] ??= 0;
  if (k.unlocks.effects) for (const e of k.unlocks.effects) if (!p.globalEffects.includes(e)) p.globalEffects.push(e);
  if (k.unlocks.unit && !p.seenUnitTypes.includes(k.unlocks.unit)) p.seenUnitTypes.push(k.unlocks.unit);
  if (k.unlocks.unit) {
    const u = state.content.units[k.unlocks.unit];
    p.seenFaces[u.id] = { attack: u.attack.map((_, i) => i), defense: u.defense.map((_, i) => i) };
  }
  event(state, 'discovery', `${p.name} discovered ${k.name}.`, [p.id], undefined, { knowledge: kid, topic });
}

function grantTech(state: GameState, p: PlayerState, topic: Topic, level: number) {
  const tech = techFor(state.content, topic, level);
  if (!tech) return;
  p.techLevels[topic] = level + 1;
  const s = tech.subject;
  if (s.unit) {
    const cur = playerUnitStats(state, p, s.unit);
    const mod = { attack: cloneDie(cur.attack), defense: cloneDie(cur.defense), movement: cur.movement };
    const fake: Unit = { id: -1, owner: p.id, type: s.unit, tile: 0, attack: mod.attack, defense: mod.defense, movement: mod.movement, tempMove: 0, shield: 0, startTile: 0, moved: false };
    applyToUnit(state, fake, tech.action, { player: p.id, depth: 0 });
    mod.movement = fake.movement;
    p.unitMods[s.unit] = mod;
    for (const u of unitsOf(state, p.id)) if (u.type === s.unit) applyToUnit(state, u, tech.action, { player: p.id, depth: 0 });
  } else if (tech.action.kind === 'cityDefense' || tech.action.kind === 'cityRadius') {
    // one-time upgrade to every city the player holds
    for (const c of citiesOf(state, p.id)) applyToCity(state, c, tech.action);
  } else if (s.building || s.resource) {
    // building/resource techs become permanent per-turn effects for the player
    const effId = `tech:${topic}:${level}`;
    if (!state.content.effects[effId]) {
      state.content.effects[effId] = {
        id: effId, name: tech.name, trigger: 'turnStart', conditions: [], action: tech.action,
        target: tech.action.kind === 'produce' ? 'owner' : 'allCities', chance: 1, cost: 0, text: tech.text,
      };
    }
    if (s.building) {
      // building techs only apply to cities that have that building: modeled as effect on owner with check at turn start
      p.globalEffects.push(effId);
    } else p.globalEffects.push(effId);
  }
  event(state, 'tech', `${p.name} refined ${tech.name}.`, [p.id], undefined, { topic, level });
}

function completePonder(state: GameState, p: PlayerState, topic: Topic) {
  const ps = p.ponder[topic];
  const result = ps.result;
  delete p.ponder[topic];
  if (result === 'none') {
    if (!p.barren.includes(topic)) p.barren.push(topic);
    event(state, 'ponder-empty', `${p.name}'s thinkers found nothing new in ${topicLabel(state, topic)}.`, [p.id], undefined, { topic });
  } else if (result.startsWith('tech:')) {
    const level = Number(result.split(':').pop());
    grantTech(state, p, topic, level);
  } else grantKnowledge(state, p, result, topic);
  // pondering an enemy unit type always reveals its faces
  if (topic.startsWith('unit:')) {
    const u = state.content.units[topic.slice(5)];
    p.seenFaces[u.id] = { attack: u.attack.map((_, i) => i), defense: u.defense.map((_, i) => i) };
  }
}

export function topicLabel(state: GameState, topic: Topic): string {
  if (topic === 'everything') return 'Everything';
  const [kind, id] = topic.split(':');
  const c = state.content;
  if (kind === 'terrain') return id[0].toUpperCase() + id.slice(1);
  if (kind === 'unit') return c.units[id]?.name ?? id;
  if (kind === 'building') return c.buildings[id]?.name ?? id;
  if (kind === 'knowledge') return c.knowledge[id]?.name ?? id;
  return topic;
}

// ---------------------------------------------------------------- unit placement helpers

function freeTileNear(state: GameState, from: number, exclude?: Set<number>): number | undefined {
  const grid = gridOf(state);
  for (let r = 0; r <= 4; r++) {
    for (const t of grid.within(from, r)) {
      if (!isPassable(state, t) || unitAt(state, t) || exclude?.has(t)) continue;
      const c = cityAt(state, t);
      if (c && c.owner !== undefined) {
        // can only stand in own city tiles
        const u0 = unitAt(state, from);
        if (u0 && c.owner !== u0.owner) continue;
      }
      return t;
    }
  }
  return undefined;
}

/** Return a unit to where it started the turn, or the nearest free tile. */
function bounce(state: GameState, u: Unit, prev?: number) {
  const tryTiles = [u.startTile, prev].filter((x): x is number => x !== undefined);
  for (const t of tryTiles) {
    const o = unitAt(state, t);
    const c = cityAt(state, t);
    if ((!o || o.id === u.id) && (!c || c.owner === u.owner)) { u.tile = t; return; }
  }
  const base = u.startTile;
  const grid = gridOf(state);
  for (let r = 1; r <= 4; r++) for (const t of grid.within(base, r)) {
    if (!isPassable(state, t)) continue;
    const o = unitAt(state, t); const c = cityAt(state, t);
    if ((!o || o.id === u.id) && (!c || c.owner === u.owner)) { u.tile = t; return; }
  }
}

function pushAway(state: GameState, u: Unit, from?: number) {
  const grid = gridOf(state);
  const opts = grid.neighbors(u.tile).filter(t => isPassable(state, t) && !unitAt(state, t) && !cityAt(state, t));
  opts.sort((a, b) => (from !== undefined ? grid.distance(from, b) - grid.distance(from, a) : 0) || a - b);
  if (opts.length) u.tile = opts[0];
}

// ---------------------------------------------------------------- combat

export interface Roll { face: Face; index: number }
function roll(state: GameState, die: Die): Roll {
  const index = withRng(state, r => r.int(die.length));
  return { face: die[index], index };
}

function killUnit(state: GameState, u: Unit) { delete state.units[u.id]; }

type Outcome = 'a' | 'b' | 'tie' | 'escape';

/**
 * Fight between two units. mode 'clash' = both moved in (attack vs attack),
 * 'assault' = b was already there (b defends; ties go to b).
 */
function unitCombat(state: GameState, a: Unit, b: Unit, mode: 'clash' | 'assault', prevA: number, prevB: number): Outcome {
  const flags: CombatFlags = { escaped: new Set(), pushed: new Set(), capture: new Set() };
  const pa = state.players[a.owner], pb = state.players[b.owner];
  for (const p of [pa, pb]) for (const u of [a, b]) if (!p.seenUnitTypes.includes(u.type)) p.seenUnitTypes.push(u.type);
  fire(state, 'combatStart', { player: a.owner, unit: a, enemy: b, combat: flags, depth: 0 });
  fire(state, 'combatStart', { player: b.owner, unit: b, enemy: a, combat: flags, depth: 0 });
  if (!state.units[a.id] || !state.units[b.id]) return state.units[a.id] ? 'a' : 'b';
  const bDie: 'attack' | 'defense' = mode === 'clash' ? 'attack' : 'defense';
  const ra = roll(state, a.attack);
  const rb = roll(state, bDie === 'attack' ? b.attack : b.defense);
  seeFace(pb, a, 'attack', ra.index); seeFace(pa, a, 'attack', ra.index);
  seeFace(pa, b, bDie, rb.index); seeFace(pb, b, bDie, rb.index);
  // face effects
  for (const [u, r, e] of [[a, ra, b], [b, rb, a]] as const) {
    if (r.face.effect) {
      const eff = state.content.effects[r.face.effect];
      if (eff) fire(state, 'faceRolled', { player: u.owner, unit: u, enemy: e, combat: flags, depth: 0 }, [eff]);
    }
  }
  const tile = b.tile;
  let out: Outcome;
  if (flags.escaped.has(a.id) || flags.escaped.has(b.id) || flags.pushed.has(a.id) || flags.pushed.has(b.id)) out = 'escape';
  else if (ra.face.value > rb.face.value) out = 'a';
  else if (rb.face.value > ra.face.value) out = 'b';
  else out = mode === 'assault' ? 'b' : 'tie';

  const names = `${state.content.units[a.type].name} (${pa.name}) vs ${state.content.units[b.type].name} (${pb.name})`;
  const rollText = `${ra.face.value} vs ${rb.face.value}`;
  const data = { a: a.id, b: b.id, ra: ra.face.value, rb: rb.face.value, aType: a.type, bType: b.type, aOwner: a.owner, bOwner: b.owner, mode };

  if (out === 'escape') {
    if (flags.escaped.has(a.id)) bounce(state, a, prevA);
    if (flags.escaped.has(b.id)) bounce(state, b, prevB);
    if (flags.pushed.has(a.id)) { a.tile = prevA; pushAway(state, a, tile); }
    if (flags.pushed.has(b.id)) { b.tile = prevB; pushAway(state, b, tile); }
    // if both still share a tile, the mover falls back
    if (a.tile === b.tile) bounce(state, a, prevA);
    event(state, 'combat', `${names}: ${rollText}, one side slipped away.`, [a.owner, b.owner], tile, { ...data, out });
    return out;
  }
  if (out === 'tie') {
    bounce(state, a, prevA); bounce(state, b, prevB);
    if (a.tile === b.tile) bounce(state, b, prevB);
    fire(state, 'combatTie', { player: a.owner, unit: a, enemy: b, depth: 0 });
    fire(state, 'combatTie', { player: b.owner, unit: b, enemy: a, depth: 0 });
    event(state, 'combat', `${names}: ${rollText}, a standoff; both fell back.`, [a.owner, b.owner], tile, { ...data, out });
    return out;
  }
  const [win, lose, prevLose] = out === 'a' ? [a, b, prevB] : [b, a, prevA];
  fire(state, 'combatWin', { player: win.owner, unit: win, enemy: lose, combat: flags, depth: 0 });
  fire(state, 'combatLose', { player: lose.owner, unit: lose, enemy: win, combat: flags, depth: 0 });
  win.tile = tile;
  let fate = 'was destroyed';
  if (lose.shield > 0) {
    lose.shield -= 1;
    lose.tile = prevLose; bounce(state, lose, prevLose);
    fate = 'was spared by a ward and fell back';
  } else if (flags.capture.has(win.id)) {
    lose.owner = win.owner;
    lose.tile = prevLose; bounce(state, lose, prevLose);
    fate = 'was captured';
  } else killUnit(state, lose);
  if (state.units[lose.id] && lose.tile === win.tile) killUnit(state, lose);
  event(state, 'combat', `${names}: ${rollText}. ${state.content.units[lose.type].name} ${fate}.`, [a.owner, b.owner], tile, { ...data, out });
  return out;
}

function cityAssault(state: GameState, u: Unit, city: City, prev: number): boolean {
  const pa = state.players[u.owner], pd = state.players[city.owner];
  const ra = roll(state, u.attack);
  const rd = roll(state, city.defense);
  seeFace(pd, u, 'attack', ra.index);
  if (!pd.seenUnitTypes.includes(u.type)) pd.seenUnitTypes.push(u.type);
  const win = ra.face.value > rd.face.value; // ties go to the defender
  const text = `${state.content.units[u.type].name} (${pa.name}) assaulted ${city.name}: ${ra.face.value} vs ${rd.face.value}.`;
  if (!win) {
    if (u.shield > 0) { u.shield--; bounce(state, u, prev); } else killUnit(state, u);
    event(state, 'siege', `${text} The walls held.`, [u.owner, city.owner], city.tile, { city: city.id, win: false });
    return false;
  }
  u.tile = city.tile;
  if (city.capital) {
    destroyCapital(state, city, u.owner);
    event(state, 'siege', `${text} The capital fell. ${pd.name} is no more.`, [], city.tile, { city: city.id, win: true, capital: true });
  } else {
    captureCity(state, city, u.owner);
    event(state, 'siege', `${text} ${city.name} was captured.`, [u.owner, pd.id], city.tile, { city: city.id, win: true });
    fire(state, 'cityCaptured', { player: u.owner, unit: u, city, depth: 0 });
  }
  return true;
}

function captureCity(state: GameState, city: City, to: number) {
  city.owner = to;
  city.build = null;
  city.progress = 0;
  city.ponder = 'everything';
}

function destroyCapital(state: GameState, city: City, by: number) {
  const loser = city.owner;
  delete state.cities[city.id];
  const p = state.players[loser];
  p.alive = false;
  p.eliminatedTurn = state.turn;
  for (const u of unitsOf(state, loser)) killUnit(state, u);
  for (const c of citiesOf(state, loser)) captureCity(state, c, by);
}

// ---------------------------------------------------------------- orders validation

export function validPath(state: GameState, u: Unit, path: number[]): number[] {
  const grid = gridOf(state);
  const out: number[] = [];
  let cur = u.tile;
  const max = u.movement + u.tempMove;
  for (const t of path) {
    if (out.length >= max) break;
    if (!grid.isAdjacent(cur, t) || !isPassable(state, t)) break;
    out.push(t);
    cur = t;
  }
  return out;
}

export function canFoundAt(state: GameState, tile: number): boolean {
  if (!isPassable(state, tile)) return false;
  const grid = gridOf(state);
  for (const c of Object.values(state.cities)) if (grid.distance(c.tile, tile) < 3) return false;
  return true;
}

// ---------------------------------------------------------------- city naming

const CITY_A = ['Os', 'Ve', 'Ka', 'Lu', 'Dra', 'Mir', 'Tha', 'Sel', 'Or', 'Ny', 'Bel', 'Cor', 'Ish', 'Val', 'Ul', 'Zen', 'Ar', 'Hal'];
const CITY_B = ['tra', 'mo', 'ri', 'ven', 'da', 'lor', 'ka', 'ne', 'shi', 'ba', 'te', 'gal', 'mu', 'dro'];
const CITY_C = ['vel', 'nor', 'heim', 'grad', 'mere', 'ost', 'ra', 'dun', 'is', 'ar', 'eth', 'ion'];
export function cityName(state: GameState): string {
  return withRng(state, r => r.pick(CITY_A) + r.pick(CITY_B) + r.pick(CITY_C));
}

export function foundCity(state: GameState, owner: number, tile: number, capital: boolean): City {
  const id = state.nextId++;
  const city: City = {
    id, owner, tile, name: cityName(state), capital, radius: 1, buildings: [], build: null, progress: 0,
    ponder: 'everything', defense: cloneDie(state.content.cityDefense), founded: state.turn,
  };
  if (capital) city.defense.push({ value: 6 });
  state.cities[id] = city;
  revealAround(state, state.players[owner], tile, city.radius + state.settings.cityVision);
  return city;
}

export function spawnUnit(state: GameState, owner: number, typeId: string, tile: number): Unit {
  const p = state.players[owner];
  const st = playerUnitStats(state, p, typeId);
  const id = state.nextId++;
  const u: Unit = {
    id, owner, type: typeId, tile, attack: cloneDie(st.attack), defense: cloneDie(st.defense), movement: st.movement,
    tempMove: 0, shield: 0, startTile: tile, moved: false,
  };
  state.units[id] = u;
  if (!p.seenUnitTypes.includes(typeId)) p.seenUnitTypes.push(typeId);
  p.seenFaces[typeId] = { attack: u.attack.map((_, i) => i), defense: u.defense.map((_, i) => i) };
  return u;
}

// ---------------------------------------------------------------- the turn

export function resolveTurn(state: GameState, allOrders: Orders[]): GameState {
  if (state.winner !== null) return state;
  state.events = [];
  const grid = gridOf(state);
  const byPlayer = new Map<number, Orders>();
  // canonical order (by player id) so the outcome never depends on submission order
  for (const o of [...allOrders].sort((a, b) => a.player - b.player)) if (state.players[o.player]?.alive) byPlayer.set(o.player, o);

  // ---- phase 1: standing orders (ponder topics, builds)
  const paths = new Map<number, number[]>();
  const founders: Unit[] = [];
  for (const [pid, o] of byPlayer) {
    const p = state.players[pid];
    for (const co of o.cities) {
      const c = state.cities[co.city];
      if (!c || c.owner !== pid) continue;
      if (co.build !== undefined) {
        if (co.build === null) { c.build = null; c.progress = 0; }
        else if (isBuildable(state, p, c, co.build) && co.build !== c.build) { c.build = co.build; c.progress = 0; }
      }
      if (co.ponder && canPonderFrom(state, p, co.ponder, c.tile, c.radius + 1)) c.ponder = co.ponder;
    }
    for (const uo of [...o.units].sort((a, b) => a.unit - b.unit)) {
      const u = state.units[uo.unit];
      if (!u || u.owner !== pid) continue;
      if (uo.ponder !== undefined) {
        const def = state.content.units[u.type];
        u.ponder = uo.ponder && def.canPonder && canPonderFrom(state, p, uo.ponder, u.tile, 2) ? uo.ponder : undefined;
      }
      if (uo.found && state.content.units[u.type].canFound) founders.push(u);
      else if (uo.path && uo.path.length) {
        const vp = validPath(state, u, uo.path);
        if (vp.length) paths.set(u.id, vp);
      }
    }
  }

  // ---- phase 2: founding (simultaneous; conflicting sites both fail)
  founders.sort((a, b) => a.id - b.id);
  const sites = founders.filter(u => canFoundAt(state, u.tile));
  const okSites = sites.filter(u => !sites.some(v => v !== u && grid.distance(v.tile, u.tile) < 3));
  for (const u of okSites) {
    const c = foundCity(state, u.owner, u.tile, false);
    killUnit(state, u);
    event(state, 'city', `${state.players[c.owner].name} founded ${c.name}.`, [], c.tile, { city: c.id });
    fire(state, 'cityFounded', { player: c.owner, city: c, depth: 0 });
  }

  // ---- phase 3: movement, step by step, all units at once
  resolveMovement(state, paths);

  // ---- phase 4: production and resources
  const terr = territory(state);
  for (const c of Object.values(state.cities).sort((a, b) => a.id - b.id)) {
    const p = state.players[c.owner];
    const tiles = cityTiles(state, c, terr);
    // resources: every owned tile whose terrain yields a known resource gives 1
    const known = new Set(knownResources(state, p));
    for (const t of tiles) for (const r of state.content.terrainResources[state.terrain[t]]) if (known.has(r)) p.resources[r] = (p.resources[r] ?? 0) + 1;
    for (const b of c.buildings) for (const [r, n] of Object.entries(state.content.buildings[b].produces)) if (known.has(r)) p.resources[r] = (p.resources[r] ?? 0) + n;
    if (!c.build) continue;
    c.progress += state.settings.cityBaseProduction + Math.floor(tiles.filter(t => state.terrain[t] !== 'water').length / 3);
    const [kind, id] = c.build.split(':');
    const cost = kind === 'unit' ? state.content.units[id].cost : state.content.buildings[id].cost;
    const res = kind === 'unit' ? state.content.units[id].resources : state.content.buildings[id].resources;
    if (c.progress < cost) continue;
    if (!Object.entries(res).every(([r, n]) => (p.resources[r] ?? 0) >= n)) { c.progress = cost; continue; }
    if (kind === 'unit') {
      if (unitsOf(state, c.owner).length >= supplyCap(state, c.owner)) { c.progress = cost; continue; }
      const t = unitAt(state, c.tile) ? freeTileNear(state, c.tile) : c.tile;
      if (t === undefined) { c.progress = cost; continue; }
      for (const [r, n] of Object.entries(res)) p.resources[r] -= n;
      spawnUnit(state, c.owner, id, t);
      c.progress = 0;
      if (id === state.content.settler) c.build = null;
    } else {
      if (c.buildings.length >= state.settings.buildingSlots || c.buildings.includes(id)) { c.build = null; c.progress = 0; continue; }
      for (const [r, n] of Object.entries(res)) p.resources[r] -= n;
      c.buildings.push(id);
      c.build = null; c.progress = 0;
      event(state, 'building', `${c.name} completed ${state.content.buildings[id].name}.`, [c.owner], c.tile);
      fire(state, 'buildingBuilt', { player: c.owner, city: c, depth: 0 });
    }
  }

  // ---- phase 5: pondering (all contributions first, then completions)
  const contrib = new Map<string, number>(); // `${player}|${topic}`
  const add = (pid: number, t: Topic, n: number) => contrib.set(`${pid}|${t}`, (contrib.get(`${pid}|${t}`) ?? 0) + n);
  for (const c of Object.values(state.cities)) {
    const p = state.players[c.owner];
    if (!canPonderFrom(state, p, c.ponder, c.tile, c.radius + 1)) c.ponder = 'everything';
    let power = state.settings.cityPonderPower;
    for (const b of c.buildings) power += state.content.buildings[b].ponderPower;
    add(c.owner, c.ponder, power);
  }
  for (const u of Object.values(state.units)) {
    if (!u.ponder || u.moved) continue;
    const def = state.content.units[u.type];
    if (!def.canPonder) continue;
    add(u.owner, u.ponder, def.ponderPower);
  }
  for (const key of [...contrib.keys()].sort()) {
    const [pidS, topic] = [key.slice(0, key.indexOf('|')), key.slice(key.indexOf('|') + 1)];
    const p = state.players[Number(pidS)];
    if (!p.alive) continue;
    addPonder(state, p, topic, contrib.get(key)!);
  }
  for (const p of state.players) {
    if (!p.alive) continue;
    for (const topic of Object.keys(p.ponder).sort()) {
      const ps = p.ponder[topic];
      if (ps && ps.progress >= ps.threshold) {
        completePonder(state, p, topic);
        fire(state, 'ponderComplete', { player: p.id, depth: 0 });
      }
    }
  }

  // ---- phase 6: elimination / victory
  const alive = state.players.filter(p => p.alive);
  if (alive.length <= 1) {
    state.winner = alive[0]?.id ?? -1;
    event(state, 'victory', alive[0] ? `${alive[0].name} stands alone. Victory.` : 'No one remains.', []);
  }

  // ---- late-game pressure: walls crumble
  const st = state.settings;
  if (state.turn >= st.erosionStart && (state.turn - st.erosionStart) % st.erosionEvery === 0) {
    for (const c of Object.values(state.cities)) {
      if (c.defense.length <= 3) continue;
      let hi = 0;
      for (let i = 1; i < c.defense.length; i++) if (c.defense[i].value > c.defense[hi].value) hi = i;
      c.defense.splice(hi, 1);
    }
    event(state, 'erosion', 'Time wears on the walls: every city loses its strongest wall face.', []);
  }

  // ---- phase 7: next turn begins
  state.turn += 1;
  for (const p of state.players) for (const k of Object.keys(p.truces)) if (p.truces[Number(k)] <= state.turn) delete p.truces[Number(k)];
  for (const u of Object.values(state.units)) { u.tempMove = 0; u.startTile = u.tile; }
  for (const u of Object.values(state.units).sort((a, b) => a.id - b.id)) if (state.units[u.id]) fire(state, 'turnStart', { player: u.owner, unit: u, depth: 0 });
  for (const c of Object.values(state.cities).sort((a, b) => a.id - b.id)) fire(state, 'turnStart', { player: c.owner, city: c, depth: 0 });
  for (const p of state.players) if (p.alive) fire(state, 'turnStart', { player: p.id, depth: 0 });
  for (const p of state.players) {
    if (!p.alive) continue;
    for (const t of visibleTiles(state, p.id)) p.explored[t] = true;
    // seeing enemy units makes their type known (as something you can ponder)
    const vis = visibleTiles(state, p.id);
    for (const u of Object.values(state.units)) if (vis.has(u.tile) && !p.seenUnitTypes.includes(u.type)) p.seenUnitTypes.push(u.type);
  }
  for (const u of Object.values(state.units)) u.moved = false;
  return state;
}

export function supplyCap(state: GameState, pid: number): number {
  return citiesOf(state, pid).length * state.settings.unitsPerCity + 2;
}

export function isBuildable(state: GameState, p: PlayerState, c: City, build: string): boolean {
  const [kind, id] = build.split(':');
  if (kind === 'unit') return !!state.content.units[id] && canBuildUnit(state, p, id);
  if (kind === 'building') return !!state.content.buildings[id] && canBuildBuilding(state, p, id) && !c.buildings.includes(id) && c.buildings.length < state.settings.buildingSlots;
  return false;
}

// ---------------------------------------------------------------- movement

function atWar(state: GameState, a: number, b: number) {
  return a !== b && !(state.players[a].truces[b] > state.turn);
}

function resolveMovement(state: GameState, paths: Map<number, number[]>) {
  const remaining = new Map(paths);
  for (const id of paths.keys()) { const u = state.units[id]; if (u) u.moved = true; }
  const maxSteps = Math.max(0, ...[...paths.values()].map(p => p.length));
  for (let step = 0; step < maxSteps; step++) {
    // intended moves
    const intents = new Map<number, number>(); // unit -> tile
    for (const [id, p] of remaining) {
      const u = state.units[id];
      if (!u || !p.length) { remaining.delete(id); continue; }
      intents.set(id, p[0]);
    }
    if (!intents.size) break;

    // friendly blocking: a unit can't enter a tile held by a friendly unit that isn't leaving,
    // and two friendlies can't enter the same tile (lower id goes first; same player so no bias).
    let changed = true;
    while (changed) {
      changed = false;
      const claims = new Map<number, number[]>();
      for (const [id, t] of intents) (claims.get(t) ?? claims.set(t, []).get(t)!).push(id);
      for (const [id, t] of [...intents]) {
        const u = state.units[id];
        const holder = unitAt(state, t);
        const holderLeaving = holder && intents.has(holder.id);
        if (holder && holder.owner === u.owner && !holderLeaving) { intents.delete(id); remaining.delete(id); changed = true; continue; }
        const c = cityAt(state, t);
        if (c && c.owner !== u.owner && !atWar(state, u.owner, c.owner)) { intents.delete(id); remaining.delete(id); changed = true; continue; }
        const sameOwnerClaims = (claims.get(t) ?? []).filter(o => state.units[o].owner === u.owner).sort((a, b) => a - b);
        if (sameOwnerClaims[0] !== id) { intents.delete(id); remaining.delete(id); changed = true; }
      }
    }

    // swaps: A→B's tile while B→A's tile, enemies → clash
    const prevTile = new Map<number, number>();
    for (const id of intents.keys()) prevTile.set(id, state.units[id].tile);
    const fought = new Set<number>();
    const ids = [...intents.keys()].sort((a, b) => a - b);
    for (const id of ids) {
      if (fought.has(id) || !state.units[id]) continue;
      const u = state.units[id];
      const t = intents.get(id)!;
      const other = unitAt(state, t);
      if (!other || fought.has(other.id) || other.owner === u.owner) continue;
      if (intents.get(other.id) === u.tile) {
        fought.add(id); fought.add(other.id);
        if (!atWar(state, u.owner, other.owner)) { intents.delete(id); intents.delete(other.id); continue; }
        // they meet in the middle: winner ends on the loser's tile
        const tu = u.tile, to = other.tile;
        const res = unitCombat(state, u, other, 'clash', tu, to);
        if (res === 'a' && state.units[u.id]) u.tile = to;
        else if (res === 'b' && state.units[other.id]) other.tile = tu;
        intents.delete(id); intents.delete(other.id);
        remaining.delete(id); remaining.delete(other.id);
      }
    }

    // apply moves
    for (const [id, t] of intents) {
      const u = state.units[id];
      if (!u) continue;
      u.tile = t;
      const p = remaining.get(id);
      if (p) p.shift();
    }

    // collisions per tile
    const byTile = new Map<number, Unit[]>();
    for (const u of Object.values(state.units)) (byTile.get(u.tile) ?? byTile.set(u.tile, []).get(u.tile)!).push(u);
    for (const [tile, us] of [...byTile].sort((a, b) => a[0] - b[0])) {
      const city = cityAt(state, tile);
      const owners = new Set(us.map(u => u.owner));
      if (owners.size > 1) {
        // truce: no fighting, movers fall back
        const movers = us.filter(u => intents.has(u.id));
        const holders = us.filter(u => !intents.has(u.id));
        let holder: Unit | undefined = holders[0];
        const holderStayed = !!holder && !holder.moved;
        const ordered = movers.sort((a, b) => dieMean(b.attack) - dieMean(a.attack) || a.id - b.id);
        for (const m of ordered) {
          if (!state.units[m.id]) continue;
          remaining.delete(m.id);
          if (!holder || !state.units[holder.id]) { holder = m; continue; }
          if (holder.owner === m.owner) { bounce(state, m, prevTile.get(m.id)); continue; }
          if (!atWar(state, m.owner, holder.owner)) { bounce(state, m, prevTile.get(m.id)); continue; }
          const mode = holder === holders[0] && holderStayed ? 'assault' : 'clash';
          const res = unitCombat(state, m, holder, mode, prevTile.get(m.id) ?? m.startTile, prevTile.get(holder.id) ?? holder.startTile);
          if (res === 'a') holder = state.units[m.id];
          else if (res === 'b') holder = state.units[holder.id] ? holder : undefined;
          else holder = state.units[holder.id] && state.units[holder.id].tile === tile ? holder : undefined;
          if (holder) remaining.delete(holder.id);
        }
      }
      // enemy city on this tile: the unit standing here assaults it
      const occupant = us.find(u => state.units[u.id] && state.units[u.id].tile === tile);
      if (city && occupant && occupant.owner !== city.owner && state.cities[city.id]) {
        remaining.delete(occupant.id);
        if (atWar(state, occupant.owner, city.owner)) cityAssault(state, occupant, city, prevTile.get(occupant.id) ?? occupant.startTile);
        else bounce(state, occupant, prevTile.get(occupant.id));
      }
    }

    // enter-tile triggers for units that actually arrived
    for (const [id, t] of intents) {
      const u = state.units[id];
      if (u && u.tile === t) fire(state, 'enterTile', { player: u.owner, unit: u, depth: 0 });
    }
  }
}
