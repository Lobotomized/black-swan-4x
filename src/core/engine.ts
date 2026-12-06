// The deterministic rules engine. Pure TypeScript, no DOM.
// All players' orders resolve at the same time: every phase applies to everyone at once,
// and nothing ever depends on player index or the order orders were submitted in.
import { Grid } from './grid';
import { CIV_SCALE } from './types';
import { Rng } from './rng';
import { mechanicActive } from './mechanics';
import { applyMods, defineMechanic, runHooks, battleMods as sumBattleMods, type BattleMod } from './rules';
import type {
  Action, Adjacency, City, Condition, Content, Deal, DealRecord, DealTerms, DiploOrder, Die, Domain, Effect, Face, GameEvent, GameState, Mechanics, Orders, Pact, PactKind,
  DieKind, KnowledgeDef, PlayerState, SpellCast, SpellMods, Terrain, Topic, Trigger, Unit, UnitOrder, UnitTypeDef, WorkDef,
} from './types';
import { LAND_YIELD, type MinorKind, GIFTS, type Gift, GREAT_KINDS, type GreatKind, CITY_FOCI, type CityFocus, SEASONS, DEFAULT_SEASON_LENGTH, type Season, type Lane, CULTURE_PER_CITY, CITY_HP, DEFAULT_VICTORY, PEACE_TURNS, TERRAINS, UNIT_HP, GOVERNMENT_COOLDOWN, AXES, AXIS_LIMIT, POLE_STEPS, type CivicDef, GOLD_PER_CITY, GOLD_CAPITAL, GOLD_PER_PRODUCTION, type SlotKind, type Character, STATS, STAT_MAX } from './types';

// ---------------------------------------------------------------- helpers

const gridCache = new WeakMap<object, Grid>();
export function gridOf(state: GameState): Grid {
  let g = gridCache.get(state.grid);
  if (!g) { g = new Grid(state.grid); gridCache.set(state.grid, g); }
  return g;
}

export const cloneDie = (d: Die): Die => d.map(f => ({ ...f }));
export const dieMean = (d: Die): number => d.reduce((s, f) => s + f.value, 0) / Math.max(1, d.length);

/** Land passability (settlers, cities, land units). */
export function isPassable(state: GameState, tile: number): boolean {
  return state.terrain[tile] !== 'water' && !naturalAt(state, tile);
}
const NATURAL_TILES = new WeakMap<object, Set<number>>();
/** Natural wonders: the one standing on this tile (no unit may enter it). */
export function naturalAt(state: GameState, tile: number): { tile: number; id: string; foundBy?: number } | undefined {
  const list = state.naturalWonders;
  if (!list?.length) return undefined;
  let set = NATURAL_TILES.get(list);
  if (!set) { set = new Set(list.map(w => w.tile)); NATURAL_TILES.set(list, set); }
  return set.has(tile) ? list.find(w => w.tile === tile) : undefined;
}
export const isWater = (state: GameState, tile: number) => state.terrain[tile] === 'water';

/** Can a unit of this domain stand on this tile's terrain? */
export function terrainOk(state: GameState, domain: Domain, tile: number): boolean {
  if (state.naturalWonders && naturalAt(state, tile)) return false;
  if (domain === 'amphibious') return true;
  return (state.terrain[tile] === 'water') === (domain === 'water');
}

/** The unit standing on a tile (units riding a carrier don't count). */
export function unitAt(state: GameState, tile: number): Unit | undefined {
  for (const id in state.units) { const u = state.units[id]; if (u.tile === tile && u.carriedBy === undefined) return u; }
  return undefined;
}
export const cargoOf = (state: GameState, carrier: Unit) => Object.values(state.units).filter(u => u.carriedBy === carrier.id && !isEscort(state, u));
// ---------------------------------------------------------------- Support units
// A support unit joins a friendly combat unit (it rides with it, like cargo), lends it its abilities (they fire
// through the unit it escorts) and never attacks. A support unit left alone, or whose escort falls, is
// captured by an enemy that reaches it.
/** Whether an optional mechanic is in play: switched on, with everything it needs (src/core/mechanics.ts). */
export const mechanicOn = (state: GameState, id: keyof Mechanics) => mechanicActive(state.settings.mechanics, id);
export const supportOn = (state: GameState) => mechanicOn(state, 'support');
export const isSupport = (state: GameState, u: { type: string }) => !!state.content.units[u.type]?.support;
/** Is this unit riding along as the escort of a combat unit (not as cargo on a ship)? */
export function isEscort(state: GameState, u: Unit): boolean {
  if (u.carriedBy === undefined || !state.content.units[u.type]?.support) return false;
  const host = state.units[u.carriedBy];
  return !!host && !state.content.units[host.type]?.support && carryCapacity(state, host) === 0;
}
export const escortsOf = (state: GameState, host: Unit) => Object.values(state.units).filter(u => u.carriedBy === host.id && isEscort(state, u));
/** Can this support unit join that unit? (a friendly land fighter without an escort) */
export function canEscort(state: GameState, s: Unit, host: Unit | undefined): boolean {
  if (!host || !supportOn(state) || !isSupport(state, s) || host.owner !== s.owner || host.id === s.id) return false;
  const d = state.content.units[host.type];
  return !!d && !d.support && !d.monster && !d.canFound && !d.canWork && d.domain !== 'water' && carryCapacity(state, host) === 0 && host.carriedBy === undefined && escortsOf(state, host).length === 0;
}
/** The aid verb: how much higher this unit rolls, from its escort. */
function aidOf(state: GameState, u: Unit): number {
  if (!supportOn(state)) return 0;
  let n = 0;
  for (const e of escortsOf(state, u)) for (const a of passives(state, e.type, 'aid')) if (a.kind === 'aid') n += a.amount;
  return n;
}
/** A support unit taken by the enemy: it changes hands where it stands (or the nearest free tile). */
function captureSupport(state: GameState, u: Unit, by: number) {
  const from = state.players[u.owner]?.name ?? 'a realm';
  u.owner = by; u.carriedBy = undefined; u.moved = true;
  const t = placeOk(state, u, u.tile) ? u.tile : freeTileNear(state, u.tile, u);
  if (t === undefined) { killUnit(state, u); return; }
  u.tile = t;
  event(state, 'capture', `${state.players[by].name} captured a ${state.content.units[u.type].name} of ${from}.`, [by], t, { unit: u.id, support: true });
}
/** Support units standing alone next to (or on the tile of) an enemy fighter, with no friendly fighter beside them, are captured. */
export function captureLoneSupport(state: GameState) {
  if (!supportOn(state)) return;
  const grid = gridOf(state);
  for (const u of Object.values(state.units).sort((a, b) => a.id - b.id)) {
    if (!state.units[u.id] || u.carriedBy !== undefined || !isSupport(state, u)) continue;
    const near = [u.tile, ...grid.neighbors(u.tile)];
    const fighter = (x: Unit) => x.carriedBy === undefined && !isSupport(state, x) && !state.content.units[x.type]?.canFound && !state.content.units[x.type]?.canWork;
    const guarded = Object.values(state.units).some(x => x.owner === u.owner && x.id !== u.id && fighter(x) && near.includes(x.tile));
    if (guarded) continue;
    const foe = Object.values(state.units).filter(x => x.owner !== u.owner && fighter(x) && near.includes(x.tile) && atWar(state, x.owner, u.owner) && !state.players[x.owner]?.wild).sort((a, b) => a.id - b.id)[0];
    if (foe) captureSupport(state, u, foe.owner);
  }
}

// ---------------------------------------------------------------- passive abilities

function passives(state: GameState, typeId: string, kind: Action['kind']): Action[] {
  const def = state.content.units[typeId];
  if (!def) return [];
  return def.effects.map(id => state.content.effects[id]).filter(e => e && e.trigger === 'passive' && e.action.kind === kind).map(e => e.action);
}
const typeOf = (u: Unit | UnitTypeDef | { type: string }) => ('type' in u ? u.type : u.id);
export function carryCapacity(state: GameState, u: Unit | UnitTypeDef | { type: string }): number {
  return passives(state, typeOf(u), 'carry').reduce((s, a) => s + (a.kind === 'carry' ? a.amount : 0), 0);
}
export function carrySpace(state: GameState, u: Unit): number {
  return carryCapacity(state, u) - cargoOf(state, u).length;
}
export function canStrikeWater(state: GameState, u: { type: string }): boolean {
  return passives(state, u.type, 'canAttackWater').length > 0 && !cityOnly(state, u);
}
/** Siege engines: units with the breach verb attack only cities (and the units in them), never units in the field. */
export const siegeOn = (state: GameState) => mechanicOn(state, 'siegeEngines');
export function cityOnly(state: GameState, u: { type: string }): boolean {
  return siegeOn(state) && !state.content.units[u.type]?.monster && passives(state, u.type, 'breach').length > 0;
}
/** How much higher a siege engine rolls against a city (its walls, its garrison, or a shot at it). */
export function breachOf(state: GameState, u: { type: string }): number {
  if (!cityOnly(state, u)) return 0;
  return passives(state, u.type, 'breach').reduce((n, a) => n + (a.kind === 'breach' ? a.amount : 0), 0);
}
/** Ranged attacks (turn by turn only): units with the ranged verb, and cities with walls, shoot at foes a few tiles away. */
export const rangedOn = (state: GameState) => mechanicOn(state, 'ranged');
/** How far a unit shoots (0: it can't). */
export function unitRange(state: GameState, u: { type: string }): number {
  if (!rangedOn(state)) return 0;
  return Math.max(0, ...passives(state, u.type, 'ranged').map(a => (a.kind === 'ranged' ? a.range : 0)));
}
/** How far a city shoots: 2 tiles once it has walls (a building that adds wall faces), else 0. */
export function cityRange(state: GameState, c: City): number {
  if (!rangedOn(state)) return 0;
  return c.buildings.some(b => (state.content.buildings[b]?.effects ?? []).some(e => state.content.effects[e]?.action.kind === 'cityDefense')) ? 2 : 0;
}
/** The tiles a shooter at `from` may aim at: a foe's unit or city, at war, in sight, within range. */
export function shotTargets(state: GameState, pid: number, from: number, range: number, vis = visibleTiles(state, pid), citiesOnly = false): number[] {
  if (range <= 0) return [];
  const grid = gridOf(state), out: number[] = [];
  for (const t of grid.within(from, range)) {
    if (t === from || !vis.has(t)) continue;
    const u = unitAt(state, t), c = cityAt(state, t);
    if (citiesOnly && !(c && c.owner !== pid && atWar(state, pid, c.owner))) continue;
    if ((u && u.owner !== pid && atWar(state, pid, u.owner)) || (!u && c && c.owner !== pid && atWar(state, pid, c.owner))) out.push(t);
  }
  return out;
}
export function waterMoveBonus(state: GameState, u: { type: string }): number {
  return passives(state, u.type, 'waterMovement').reduce((s, a) => s + (a.kind === 'waterMovement' ? a.amount : 0), 0);
}
/** Movement this turn, including temporary and water bonuses. */
export function moveAllowance(state: GameState, u: Unit): number {
  return u.movement + u.tempMove + (isWater(state, u.tile) && u.carriedBy === undefined ? waterMoveBonus(state, u) : 0);
}
/** Amphibious units fight at -1 per face away from their home element. */
export function elementPenalty(state: GameState, u: Unit): number {
  if (u.domain !== 'amphibious') return 0;
  const home = state.content.units[u.type].home ?? 'land';
  return (isWater(state, u.tile) ? 'water' : 'land') === home ? 0 : 1;
}
export function isNaval(u: { domain: Domain }) { return u.domain === 'water'; }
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
  // Gold: a bought tile belongs to the city that bought it
  for (const c of cities) for (const t of c.bought ?? []) if (dist[t] > 0) { dist[t] = 0; owner[t] = c.id; }
  return owner;
}

export function cityTiles(state: GameState, city: City, terr = territory(state)): number[] {
  const grid = gridOf(state);
  const own = grid.within(city.tile, city.radius).filter(t => terr[t] === city.id);
  for (const t of city.bought ?? []) if (terr[t] === city.id && !own.includes(t)) own.push(t);
  return own;
}

export function playerUnitStats(state: GameState, p: PlayerState, typeId: string): { attack: Die; defense: Die; movement: number; domain: Domain } {
  const mod = p.unitMods[typeId];
  const def = state.content.units[typeId];
  const out = mod ? { ...mod, domain: mod.domain ?? def.domain } : { attack: def.attack, defense: def.defense, movement: def.movement, domain: def.domain };
  // Embarking: once the realm knows Optics, its land units may go out on the water
  return out.domain === 'land' && embarks(state, p) ? { ...out, domain: 'amphibious' } : out;
}
/**
 * Embarking (with the Civ 5 tech tree): as in Civ 5, once a realm knows Optics its land units may embark and move on
 * the water. Stepping between land and water ends the move; an embarked unit cannot attack, nor can a unit attack
 * across the shore, and it defends at a third of its strength.
 */
export const civEmbarkOn = (state: GameState) => mechanicOn(state, 'civEmbark') && !!state.content.knowledge.cv0?.model;
export function embarks(state: GameState, p: PlayerState): boolean {
  if (!civEmbarkOn(state)) return false;
  const id = civTechId(state, 'Optics');
  return !!id && p.known.includes(id);
}
/** Embarking: a land unit out on the water. */
export function embarked(state: GameState, u: Unit): boolean {
  return civEmbarkOn(state) && state.content.units[u.type]?.domain === 'land' && u.carriedBy === undefined && isWater(state, u.tile);
}

export function isCoastal(state: GameState, city: City, terr = territory(state)): boolean {
  return cityTiles(state, city, terr).some(t => isWater(state, t));
}

export function cityProduction(state: GameState, c: City, tiles: number[]): number {
  if (populationOn(state)) {
    let prod = state.settings.cityBaseProduction + cityCitizens(state, c, tiles).prod;
    if (worksOn(state) || neighbourhoodOn(state)) prod += extraOf(cityExtras(state, c, tiles), 'production');
    return prod + marvelOf(state, c) + rulerProduction(state, c) + civB(state, c, 'prod');
  }
  const land = tiles.filter(t => !isWater(state, t)).length;
  const water = tiles.length - land;
  let prod = state.settings.cityBaseProduction + Math.floor(land / 3) + Math.floor(water / 4);
  for (const b of c.buildings) { const w = state.content.buildings[b].waterProduction; if (w) prod += Math.floor(water / w); }
  if (worksOn(state) || neighbourhoodOn(state)) prod += extraOf(cityExtras(state, c, tiles), 'production');
  return prod + marvelOf(state, c) + rulerProduction(state, c) + civB(state, c, 'prod');
}
/** Civ 5 buildings: the cities' buildings are a fixed set by era with Civ 5's numbers. */
export const civBuildingsOn = (state: GameState) => mechanicOn(state, 'civBuildings');
type CivBKey = 'prod' | 'prodPct' | 'sci' | 'sciPerPop' | 'sciPct' | 'goldPct' | 'faith' | 'happy' | 'defense' | 'keep';
/** Civ 5 buildings: one number summed over a city's buildings (0 when the option is off). */
/** Civ 5 wonders: the world wonders are a fixed set by era with Civ 5's roles. */
export const civWondersOn = (state: GameState) => mechanicOn(state, 'civWonders');
const civFactsOn = (state: GameState) => civBuildingsOn(state) || civWondersOn(state);
export function civB(state: GameState, c: City, key: CivBKey): number {
  if (!civFactsOn(state)) return 0;
  let n = 0;
  for (const b of c.buildings) n += state.content.buildings[b]?.civ?.[key] ?? 0;
  return n;
}
/** Natural wonders: production the marvel verb adds to this city (its buildings, and the gifts of nearby wonders). */
function marvelOf(state: GameState, c: City): number {
  if (!state.settings.mechanics?.naturalWonders) return 0;
  let n = 0;
  for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b]?.effects ?? [], 'marvel')) if (e.action.kind === 'marvel') n += e.action.amount;
  return n;
}

// ---------------------------------------------------------------- Population
// Cities grow in size from Food. Each citizen works one tile of the city's land (Food and production from
// its terrain) or a building (a specialist: ponder power). Citizens eat; a surplus grows the city, a
// shortage shrinks it. What the citizens favour (the city's focus) decides which tiles they pick.
export const populationOn = (state: GameState) => mechanicOn(state, 'population');
const TILE_YIELD: Record<string, [number, number]> = { plains: [2, 0], forest: [1, 1], hills: [0, 2], mountains: [0, 1], desert: [0, 1], water: [2, 0] };
export const CITIZEN_EATS = 2;
export const SPECIALIST_PONDER = 2;
/** Food and production one citizen gets from working a tile (a Food deposit adds Food, a resource adds production). */
export function tileYield(state: GameState, t: number, owner?: number): { food: number; prod: number } {
  const [f, p] = state.land ? LAND_YIELD[state.land[t]] : TILE_YIELD[state.terrain[t]] ?? [0, 0];
  const w = civWorkAt(state, t, owner);
  return { food: f + ((state.foodDeposits?.[t] ?? 0) > 0 ? 1 : 0) + (w?.food ?? 0), prod: p + (state.deposits[t] ? 1 : 0) + (w?.prod ?? 0) };
}
/** Kinds of land: gold a citizen gets from working this tile (coast, ocean, oases). */
export const tileGold = (state: GameState, t: number, owner?: number) => (state.land ? LAND_YIELD[state.land[t]][2] : 0) + (civWorkAt(state, t, owner)?.gold ?? 0);
/** Civ 5 improvements: what the work on this tile adds to its yield (undefined when there is none, or the option is off). */
export const civWorksOn = (state: GameState) => mechanicOn(state, 'civWorks') && worksOn(state);
function civWorkAt(state: GameState, t: number, owner?: number): { food?: number; prod?: number; gold?: number } | undefined {
  if (!state.works || !state.settings.mechanics?.civWorks) return undefined;
  const id = state.works[t];
  const base = id ? state.content.works?.[id]?.civ : undefined;
  if (!base || owner === undefined || !civTechYieldsOn(state)) return base;
  const p = state.players[owner], name = state.content.works![id].name, out = { ...base };
  for (const y of CIV_TECH_YIELDS) {
    if (y.work !== name || !p?.known.includes(civTechId(state, y.tech) ?? '')) continue;
    if (y.water !== undefined && gridOf(state).neighbors(t).some(n => state.terrain[n] === 'water') !== y.water) continue;
    out.food = (out.food ?? 0) + (y.food ?? 0); out.prod = (out.prod ?? 0) + (y.prod ?? 0); out.gold = (out.gold ?? 0) + (y.gold ?? 0);
  }
  return out;
}
/**
 * Civ 5 tech yields (with the Civ 5 tech tree and Civ 5 improvements): techs that raise an improvement's yield, as in Civ 5.
 * Civil Service: +1 Food on farms by fresh water (here: next to water); Fertilizer: +1 Food on the other farms;
 * Economics: +1 Gold on trading posts; Steam Power: +1 production on lumber mills.
 */
export const CIV_TECH_YIELDS: { tech: string; work: string; food?: number; prod?: number; gold?: number; water?: boolean }[] = [
  { tech: 'Civil Service', work: 'Farm', food: 1, water: true },
  { tech: 'Fertilizer', work: 'Farm', food: 1, water: false },
  { tech: 'Economics', work: 'Trading Post', gold: 1 },
  { tech: 'Steam Power', work: 'Lumber Mill', prod: 1 },
];
export const civTechYieldsOn = (state: GameState) => mechanicOn(state, 'civTechYields') && !!state.content.knowledge.cv0?.model;
const civTechIds = new WeakMap<object, Map<string, string>>();
/** Civ 5 tech tree: the discovery that stands for a Civ 5 tech (by its Civ 5 name). */
export function civTechId(state: GameState, model: string): string | undefined {
  let m = civTechIds.get(state.content);
  if (!m) civTechIds.set(state.content, m = new Map(Object.values(state.content.knowledge).filter(k => k.model).map(k => [k.model!, k.id])));
  return m.get(model);
}
export const growthNeed = (size: number, state?: GameState) => state && civGrowthOn(state) ? Math.floor(15 + 6 * (size - 1) + Math.pow(size - 1, 1.8)) : 6 + 4 * size;
/** Steep growth: the Food each new citizen takes rises on a curve (15, 22, 30, 40, 51, ...), and what is left over when a city grows is kept. */
export const civGrowthOn = (state: GameState) => mechanicOn(state, 'civGrowth');
export interface Citizens { size: number; worked: number[]; specialists: number; idle: number; food: number; prod: number; eats: number; net: number; grow: number; growth: number; need: number; focus: CityFocus }
/** Where a city's citizens work and what they make (the city centre works itself: 2 Food, 1 production). */
export function cityCitizens(state: GameState, c: City, tiles: number[]): Citizens {
  const size = Math.max(1, c.size ?? 1), focus = c.focus ?? 'balanced';
  let grow = 0;
  for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b].effects, 'grow')) if (e.action.kind === 'grow') grow += e.action.amount;
  const eats = size * CITIZEN_EATS;
  let food = 2 + grow, prod = 1, specialists = 0, idle = 0;
  const slots = c.buildings.length;
  const open = tiles.filter(t => t !== c.tile).map(t => ({ t, ...tileYield(state, t, c.owner) }));
  const worked: number[] = [];
  for (let i = 0; i < size; i++) {
    const net = food - eats;
    const hungry = net < 0 || (focus === 'balanced' && net < 2) || focus === 'food';
    if (focus === 'knowledge' && !hungry && specialists < slots) { specialists++; continue; }
    let best = -1, bestScore = -1;
    open.forEach((o, j) => {
      const s = hungry ? o.food * 3 + o.prod : o.prod * 3 + o.food;
      if (s > bestScore) { bestScore = s; best = j; }
    });
    if (best >= 0 && bestScore > 0) { const o = open.splice(best, 1)[0]; worked.push(o.t); food += o.food; prod += o.prod; }
    else if (specialists < slots) specialists++;
    else idle++;
  }
  return { size, worked: worked.sort((a, b) => a - b), specialists, idle, food, prod, eats, net: food - eats, grow, growth: c.growth ?? 0, need: growthNeed(size, state), focus };
}
/** Housing and Amenities: what of a city's Food surplus goes to growth (all of it when both are off). */
export function growthShare(state: GameState, c: City, terr = territory(state)): { pct: number; why: string } {
  let pct = 100, why = '';
  if (housingOn(state)) {
    const h = cityHousing(state, c, terr).total, size = Math.max(1, c.size ?? 1);
    if (size >= h) { pct = 0; why = `no room: housing ${h}`; }
    else if (size >= h - 1) { pct = 50; why = `nearly out of housing (${h})`; }
  }
  if (amenitiesOn(state)) {
    const m = cityAmenities(state, c, terr).mood;
    if (m === 'unrest') { pct = 0; why = why || 'unrest'; }
    else if (m === 'displeased') { pct = Math.min(pct, 50); why = why || 'displeased'; }
  }
  return { pct, why };
}
/** Phase 4: every city stores its Food surplus and grows (or shrinks when it goes hungry). */
function growCities(state: GameState, terr: Int32Array) {
  for (const c of Object.values(state.cities).sort((a, b) => a.id - b.id)) {
    const k = cityCitizens(state, c, cityTiles(state, c, terr));
    c.size = k.size;
    const net = k.net > 0 && (housingOn(state) || amenitiesOn(state)) ? Math.floor(k.net * growthShare(state, c, terr).pct / 100) : k.net;
    // Empire-wide happiness: an unhappy realm's cities grow at half the pace
    const mood = happinessOn(state) && net > 0 ? happinessOf(state, c.owner, terr).total : 0;
    const sad = mood < 0;
    // Civ 5 food: unhappy, a quarter of the pace (very unhappy: none); a city training a Settler puts its surplus into it
    const grow = civFoodOn(state) && net > 0 ? (c.build === `unit:${state.content.settler}` || mood <= VERY_UNHAPPY ? 0 : sad ? Math.floor(net / 4) : net) : sad ? Math.floor(net / 2) : net;
    c.growth = (c.growth ?? 0) + grow;
    if (c.growth >= k.need) {
      c.size++; c.growth = (civGrowthOn(state) ? c.growth - k.need : 0) + Math.floor(k.need * Math.min(90, civB(state, c, 'keep')) / 100);
      event(state, 'growth', `${c.name} grew to size ${c.size}.`, [c.owner], c.tile, { city: c.id });
    } else if (c.growth < 0) {
      c.growth = 0;
      if (c.size > 1) { c.size--; event(state, 'growth', `${c.name} went hungry and shrank to size ${c.size}.`, [c.owner], c.tile, { city: c.id }); }
    }
  }
}

// ---------------------------------------------------------------- Natural wonders
// Rare landmark tiles no unit may enter. The first realm to bring a unit within 2 tiles of one, or to hold land
// next to it, finds it and gains its find (once). Every city whose land holds or borders one has its gift: a
// hidden building with the wonder's effects, kept in step with the city's land each turn.
export const naturalWondersOn = (state: GameState) => mechanicOn(state, 'naturalWonders') && !!state.content.naturalWonders;
/** The natural wonders a city's land holds or borders. */
export function naturalNear(state: GameState, c: City, terr = territory(state)): string[] {
  const grid = gridOf(state), own = new Set(cityTiles(state, c, terr));
  return (state.naturalWonders ?? []).filter(w => own.has(w.tile) || grid.neighbors(w.tile).some(n => own.has(n))).map(w => w.id);
}
function updateNatural(state: GameState, terr: Int32Array) {
  const nc = state.content.naturalWonders!, grid = gridOf(state);
  for (const c of Object.values(state.cities).sort((a, b) => a.id - b.id)) {
    const want = naturalNear(state, c, terr).map(id => nc[id].building);
    const had = c.buildings.filter(b => state.content.buildings[b]?.natural);
    for (const b of had) if (!want.includes(b)) c.buildings.splice(c.buildings.indexOf(b), 1);
    for (const b of want) if (!had.includes(b)) { c.buildings.push(b); event(state, 'natural', `${c.name} lies by ${state.content.buildings[b].name}: ${state.content.buildings[b].effects.map(e => state.content.effects[e]?.text).filter(Boolean).join(' ')}`, [c.owner], c.tile, { city: c.id }); }
  }
  for (const w of state.naturalWonders ?? []) {
    if (w.foundBy !== undefined) continue;
    const finder = state.players.filter(p => p.alive && !p.wild).find(p =>
      Object.values(state.units).some(u => u.owner === p.id && grid.distance(u.tile, w.tile) <= 2) || grid.neighbors(w.tile).some(n => terr[n] >= 0 && state.cities[terr[n]]?.owner === p.id));
    if (!finder) continue;
    w.foundBy = finder.id;
    const def = nc[w.id], eff = state.content.effects[def.find];
    event(state, 'natural', `${finder.name} found ${def.name}, a natural wonder: ${def.findText}.`, [], w.tile, { natural: w.id, player: finder.id });
    if (eff) applyEffect(state, eff, { player: finder.id, tile: w.tile, depth: 0 });
  }
}

// ---------------------------------------------------------------- Housing and Amenities
// Housing (with Population): each city houses so many citizens: 3, +2 by the water, plus what its buildings,
// the realm's abilities (the shelter verb) and the works on its land add. Growth halves one short of the cap
// and stops at it. Amenities: a city needs one for every two citizens (without Population: one, and one more
// for every two buildings); it has one of its own (the capital two), one for every three kinds of resource
// the realm gathers, and what buildings, wonders and abilities add (the delight verb). The balance sets its mood.
export const housingOn = (state: GameState) => mechanicOn(state, 'housing');
export const amenitiesOn = (state: GameState) => mechanicOn(state, 'amenities');
export interface CityPart { label: string; amount: number }
export function cityHousing(state: GameState, c: City, terr = territory(state)): { total: number; parts: CityPart[] } {
  const parts: CityPart[] = [{ label: 'the city', amount: 3 }];
  if (isCoastal(state, c, terr)) parts.push({ label: 'by the water', amount: 2 });
  for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b]?.effects ?? [], 'shelter')) if (e.action.kind === 'shelter') parts.push({ label: state.content.buildings[b].name, amount: e.action.amount });
  const p = state.players[c.owner];
  if (p) for (const e of FOOD_PASSIVE(state, p.globalEffects, 'shelter')) if (e.action.kind === 'shelter') parts.push({ label: e.name || 'an ability', amount: e.action.amount });
  if (worksOn(state)) { const n = cityTiles(state, c, terr).filter(t => workAt(state, t)).length; if (n) parts.push({ label: `${n} ${n === 1 ? 'work' : 'works'} on its land`, amount: n }); }
  return { total: parts.reduce((s, x) => s + x.amount, 0), parts };
}
export type Mood = 'ecstatic' | 'happy' | 'content' | 'displeased' | 'unrest';
/** Production change by mood, in percent. */
export const MOOD_PRODUCTION: Record<Mood, number> = { ecstatic: 20, happy: 10, content: 0, displeased: -15, unrest: -35 };
export function cityAmenities(state: GameState, c: City, terr = territory(state)): { have: number; need: number; parts: CityPart[]; mood: Mood } {
  const parts: CityPart[] = [{ label: c.capital ? 'the capital' : 'the city', amount: c.capital ? 2 : 1 }];
  const kinds = Object.values(resourceIncome(state, c.owner, terr)).filter(n => n > 0).length;
  if (kinds >= 3) parts.push({ label: `${kinds} kinds of resource`, amount: Math.floor(kinds / 3) });
  for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b]?.effects ?? [], 'delight')) if (e.action.kind === 'delight') parts.push({ label: state.content.buildings[b].name, amount: e.action.amount });
  const p = state.players[c.owner];
  if (p) for (const e of FOOD_PASSIVE(state, p.globalEffects, 'delight')) if (e.action.kind === 'delight') parts.push({ label: e.name || 'an ability', amount: e.action.amount });
  const have = parts.reduce((s, x) => s + x.amount, 0);
  const need = populationOn(state) ? Math.ceil(Math.max(1, c.size ?? 1) / 2) : 1 + Math.floor(c.buildings.filter(b => !state.content.buildings[b]?.wonder).length / 2);
  const d = have - need;
  const mood: Mood = d >= 3 ? 'ecstatic' : d >= 1 ? 'happy' : d === 0 ? 'content' : d >= -2 ? 'displeased' : 'unrest';
  return { have, need, parts, mood };
}

// ---------------------------------------------------------------- Production (amplifier)
// Every city has a production amplifier: 100% to start, raised by the amplify verb (its buildings, and the
// realm's global effects). What the city builds each turn is its production times the amplifier.
export const productionOn = (state: GameState) => mechanicOn(state, 'production');
export interface AmpPart { label: string; amount: number }
/** A city's production amplifier in percent (100 when the option is off), and where it comes from. */
export function cityAmplifier(state: GameState, c: City): { total: number; parts: AmpPart[] } {
  if (!productionOn(state)) return { total: 100, parts: [] };
  const parts: AmpPart[] = [];
  for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b].effects, 'amplify')) if (e.action.kind === 'amplify') parts.push({ label: state.content.buildings[b].name, amount: e.action.amount });
  const p = state.players[c.owner];
  if (p) for (const e of FOOD_PASSIVE(state, p.globalEffects, 'amplify')) if (e.action.kind === 'amplify') parts.push({ label: e.name, amount: e.action.amount });
  return { total: Math.max(0, 100 + parts.reduce((s, x) => s + x.amount, 0)), parts };
}
// ---------------------------------------------------------------- Empire-wide happiness (optional)
// One mood for the whole realm: luxuries (every resource flowing in), wonders and the capital make it happy; every city
// (and, with Population, every two citizens) weighs on it. Unhappy realms build slower (very unhappy ones raise no
// settlers); a happy realm stores its surplus and, when enough has gathered, has a golden age.
export const happinessOn = (state: GameState) => mechanicOn(state, 'happiness');
export const HAPPY_BASE = 4, HAPPY_LUXURY = 2, HAPPY_WONDER = 1, UNHAPPY_CITY = 2, GOLDEN_TURNS = 8, GOLDEN_PRODUCTION = 25, VERY_UNHAPPY = -10;
export const goldenNeed = (ages: number) => 50 + 50 * ages;
export function happinessOf(state: GameState, pid: number, terr = territory(state)): { total: number; parts: { label: string; amount: number }[] } {
  const cities = citiesOf(state, pid), parts: { label: string; amount: number }[] = [];
  if (!cities.length) return { total: 0, parts };
  parts.push({ label: 'the realm', amount: HAPPY_BASE });
  const lux = Object.entries(resourceIncome(state, pid, terr)).filter(([, n]) => n > 0).length;
  if (lux) parts.push({ label: `${lux} ${lux === 1 ? 'luxury' : 'luxuries'} flowing in`, amount: lux * HAPPY_LUXURY });
  const wonders = cities.reduce((s, c) => s + c.buildings.filter(b => state.content.buildings[b]?.wonder).length, 0);
  if (wonders) parts.push({ label: `${wonders} ${wonders === 1 ? 'wonder' : 'wonders'}`, amount: wonders * HAPPY_WONDER });
  // Civ 5 buildings: arenas, zoos and stadiums cheer their city (no more than it has citizens)
  const happyOf = (c: City, wonder: boolean) => civFactsOn(state) ? c.buildings.reduce((s, b) => s + (!!state.content.buildings[b]?.wonder === wonder ? state.content.buildings[b]?.civ?.happy ?? 0 : 0), 0) : 0;
  const local = cities.reduce((s, c) => s + Math.min(Math.max(1, c.size ?? 1), happyOf(c, false)) + happyOf(c, true), 0);
  if (local) parts.push({ label: 'arenas and the like', amount: local });
  parts.push({ label: `${cities.length} ${cities.length === 1 ? 'city' : 'cities'}`, amount: -UNHAPPY_CITY * cities.length });
  if (populationOn(state)) { const pop = cities.reduce((s, c) => s + (c.size ?? 1), 0); const n = Math.floor(pop / 2); if (n) parts.push({ label: `${pop} citizens`, amount: -n }); }
  return { total: parts.reduce((s, x) => s + x.amount, 0), parts };
}
export const inGoldenAge = (state: GameState, pid: number) => happinessOn(state) && (state.players[pid].golden?.until ?? 0) >= state.turn;
/** The realm-wide change to what its cities build, in percent: a golden age adds, unhappiness takes away (up to half). */
export function happinessProduction(state: GameState, pid: number, terr?: Int32Array): number {
  if (!happinessOn(state)) return 0;
  const h = happinessOf(state, pid, terr).total;
  return (inGoldenAge(state, pid) ? GOLDEN_PRODUCTION : 0) + (h < 0 ? -Math.min(50, 4 * -h) : 0);
}
/** Phase 4: a happy realm stores its surplus; when enough has gathered a golden age begins. */
function updateHappiness(state: GameState, terr: Int32Array) {
  for (const p of state.players) {
    if (!p.alive || p.wild || !citiesOf(state, p.id).length) continue;
    const g = (p.golden ??= { points: 0, ages: 0 });
    const h = happinessOf(state, p.id, terr).total;
    if (inGoldenAge(state, p.id)) continue;
    if (h > 0) g.points += h;
    if (g.points >= goldenNeed(g.ages)) {
      g.points = 0; g.ages++; g.until = state.turn + GOLDEN_TURNS - 1;
      event(state, 'golden', `${p.name} enters a golden age: its cities build ${GOLDEN_PRODUCTION}% faster for ${GOLDEN_TURNS} turns.`, [], undefined, { player: p.id });
    }
  }
}

// ---------------------------------------------------------------- Trade routes (optional)
// A city builds a caravan ('route:<city id>') for another city 3-10 tiles away, its own or a realm at peace with it; the
// route then runs for 30 turns. A route abroad brings its sender gold (production in the sending city without Gold),
// and the city it reaches half as much production; a route at home brings the city it reaches production.
export const tradeRoutesOn = (state: GameState) => mechanicOn(state, 'tradeRoutes');
export const TRADE_COST = 24, TRADE_TURNS = 30, TRADE_MIN = 3, TRADE_MAX = 10;
/** Civ 5 pace: Civilization V's own costs (a Settler 106 production, a caravan 75, research about three times dearer). */
export const civPaceOn = (state: GameState) => mechanicOn(state, 'civPace');
export const CIV_PACE_RESEARCH = 3.1, CIV_CARAVAN = 75;
export const tradeCost = (state: GameState) => civPaceOn(state) ? CIV_CARAVAN : TRADE_COST;
/** Civ 5 pace: what research and pondering cost, times this. */
export const paceMul = (state: GameState) => civPaceOn(state) ? CIV_PACE_RESEARCH : 1;
/** How many routes a realm can run at once: one, and one more for every two cities. */
export const routeSlots = (state: GameState, pid: number) => tradeRoutesOn(state) ? 1 + Math.floor(citiesOf(state, pid).length / 2) : 0;
export const routesOf = (state: GameState, pid: number) => (state.routes ?? []).filter(r => r.owner === pid);
/** What a route brings each turn: 1, one more for every three tiles, and one more abroad. */
export function routeYield(state: GameState, from: City, to: City): number {
  return 1 + Math.floor(gridOf(state).distance(from.tile, to.tile) / 3) + (from.owner !== to.owner ? 1 : 0);
}
/** Why city c can't send a caravan to that city; null if it can. */
export function routeProblem(state: GameState, p: PlayerState, c: City, to: number): string | null {
  const t = state.cities[to];
  if (!tradeRoutesOn(state) || !t || t.id === c.id || p.minor) return 'unknown';
  const o = state.players[t.owner];
  if (!o?.alive || o.wild || !p.explored[t.tile]) return 'unknown';
  if (t.owner !== p.id && atWar(state, p.id, t.owner)) return `you are at war with ${o.name}`;
  const d = gridOf(state).distance(c.tile, t.tile);
  if (d < TRADE_MIN) return 'too close (a route needs 3 tiles or more)';
  if (d > TRADE_MAX) return 'too far (a route runs 10 tiles at most)';
  if (routesOf(state, p.id).some(r => r.from === c.id)) return 'this city already runs a route';
  const used = routesOf(state, p.id).length + citiesOf(state, p.id).filter(x => x.id !== c.id && x.build?.startsWith('route:')).length;
  const slots = routeSlots(state, p.id);
  if (used >= slots) return `all ${slots} of your trade routes are taken`;
  return null;
}
/** The cities this one could send a caravan to (nearest first). */
export function routeTargets(state: GameState, p: PlayerState, c: City): City[] {
  if (!tradeRoutesOn(state)) return [];
  const g = gridOf(state);
  return Object.values(state.cities).filter(t => t.id !== c.id && p.explored[t.tile] && !state.players[t.owner]?.wild && g.distance(c.tile, t.tile) >= TRADE_MIN && g.distance(c.tile, t.tile) <= TRADE_MAX && !(t.owner !== p.id && atWar(state, p.id, t.owner)))
    .sort((a, b) => g.distance(c.tile, a.tile) - g.distance(c.tile, b.tile) || a.id - b.id);
}
/** Production a city gains from routes this turn. */
export function routeProduction(state: GameState, c: City): number {
  let n = 0;
  for (const r of state.routes ?? []) {
    const from = state.cities[r.from], to = state.cities[r.to];
    if (!from || !to) continue;
    const abroad = from.owner !== to.owner, y = routeYield(state, from, to);
    if (r.from === c.id && abroad && !goldOn(state)) n += y;
    if (r.to === c.id) n += abroad ? Math.floor(y / 2) : y;
  }
  return n;
}
/** Gold a realm gains from its routes abroad (with Gold on). */
export function routeGold(state: GameState, pid: number): number {
  if (!goldOn(state)) return 0;
  return routesOf(state, pid).reduce((s, r) => { const from = state.cities[r.from], to = state.cities[r.to]; return s + (from && to && from.owner !== to.owner ? routeYield(state, from, to) : 0); }, 0);
}
/** Routes end when their time is up, when either city changes hands or falls, or when the two realms go to war. */
function updateRoutes(state: GameState) {
  if (!state.routes?.length) return;
  state.routes = state.routes.filter(r => {
    const from = state.cities[r.from], to = state.cities[r.to];
    const why = !from || !to ? 'a city on it is gone' : from.owner !== r.owner ? `${from.name} changed hands` : to.owner !== r.owner && atWar(state, r.owner, to.owner) ? 'war closed it' : state.turn >= r.until ? 'its time is up' : '';
    if (why) event(state, 'trade', `The trade route${from && to ? ` from ${from.name} to ${to.name}` : ''} has ended: ${why}.`, [r.owner], from?.tile);
    return !why;
  });
}

// ---------------------------------------------------------------- Workers (optional)
// With Works on, works are no longer built by cities: a Worker (anyone can train one) stands on a tile of its realm's
// land and raises a work there, putting in 4 production a turn; it stays, and can raise the next.
export const workersOn = (state: GameState) => mechanicOn(state, 'workers') && worksOn(state) && Object.values(state.content.units).some(u => u.canWork);
export const WORKER_RATE = 4;
// ---------------------------------------------------------------- Roads and railroads (optional, Civ 5)
// With the Civ 5 tech tree and Workers: a Worker builds a road (The Wheel) on any land tile but another realm's, and a
// railroad over it (Railroad). Moving from road to road costs half a step (a third with Machinery), from railroad to
// railroad a tenth; a city counts as a road (as a railroad once its realm knows Railroad). A city joined to its capital
// by road earns its realm Gold, as Civ 5's city connections do: 1.1 for every citizen.
export const civRoadsOn = (state: GameState) => mechanicOn(state, 'civRoads') && workersOn(state) && !!state.content.knowledge.cv0?.model;
export const ROAD_COST = 8, RAIL_COST = 16;
export const ROAD_WORKS = ['road', 'rail'] as const;
const knowsCiv = (state: GameState, p: PlayerState | undefined, model: string) => { const id = civTechId(state, model); return !!p && !!id && p.known.includes(id); };
/** Roads: the level of road on a tile for moving through it (0 none, 1 road, 2 railroad); a city counts as one. */
export function roadAt(state: GameState, t: number): number {
  const c = cityAt(state, t);
  if (c) return knowsCiv(state, state.players[c.owner], 'Railroad') ? 2 : 1;
  return state.roads?.[t] ?? 0;
}
/** Roads: what one step costs this unit out of its moves (1 without roads). */
export function stepCost(state: GameState, u: Unit, from: number, to: number): number {
  if (!civRoadsOn(state) || state.content.units[u.type]?.domain === 'water') return 1;
  const lvl = Math.min(roadAt(state, from), roadAt(state, to));
  return lvl >= 2 ? 0.1 : lvl === 1 ? (knowsCiv(state, state.players[u.owner], 'Machinery') ? 1 / 3 : 1 / 2) : 1;
}
/** Roads: why this Worker can't build a road (or railroad) where it stands (null: it can). */
export function roadProblem(state: GameState, u: Unit, kind: 'road' | 'rail', terr = territory(state)): string | null {
  if (!civRoadsOn(state) || !isWorker(state, u) || u.carriedBy !== undefined) return 'unknown';
  const p = state.players[u.owner];
  if (!knowsCiv(state, p, kind === 'road' ? 'The Wheel' : 'Railroad')) return 'not yet known to you';
  if (isWater(state, u.tile)) return 'only on land';
  if (cityAt(state, u.tile)) return 'a city is a road already';
  const c = landCity(state, u.tile, terr);
  if (c && c.owner !== u.owner) return 'not on another realm\'s land';
  const have = state.roads?.[u.tile] ?? 0;
  if (kind === 'road' && have >= 1) return 'a road is already there';
  if (kind === 'rail' && have >= 2) return 'a railroad is already there';
  if (kind === 'rail' && have < 1) return 'needs a road first';
  return null;
}
/** Roads: the cities of a realm joined to its capital by road (through roads and its own cities). */
export function connectedCities(state: GameState, pid: number): City[] {
  if (!civRoadsOn(state)) return [];
  const cities = citiesOf(state, pid), cap = cities.find(c => c.capital);
  if (!cap) return [];
  const grid = gridOf(state), seen = new Set<number>([cap.tile]), queue = [cap.tile];
  while (queue.length) {
    const t = queue.shift()!;
    for (const n of grid.neighbors(t)) if (!seen.has(n) && ((state.roads?.[n] ?? 0) > 0 || cityAt(state, n)?.owner === pid)) { seen.add(n); queue.push(n); }
  }
  return cities.filter(c => !c.capital && seen.has(c.tile));
}
export const connectionGold = (c: City) => Math.round(1.1 * Math.max(1, c.size ?? 1));
// ---------------------------------------------------------------- Civ 5 worker actions (optional)
// With the Civ 5 tech tree and Workers: improvements on resources (pastures, plantations, camps, quarries, oil wells: see
// the works), and clearing: a Worker cuts down a forest (with Mining; its wood gives the city 20 production, on Civ 5's
// scale), clears a jungle (Bronze Working) or drains a marsh (Masonry), on its realm's land.
export const civWorkerActionsOn = (state: GameState) => mechanicOn(state, 'civWorkerActions') && workersOn(state) && !!state.content.knowledge.cv0?.model;
type Clearing = { what: 'forest' | 'jungle' | 'marsh'; tech: string; cost: number };
const CLEARINGS: Clearing[] = [{ what: 'forest', tech: 'Mining', cost: 12 }, { what: 'jungle', tech: 'Bronze Working', cost: 28 }, { what: 'marsh', tech: 'Masonry', cost: 24 }];
/** Civ 5 worker actions: what clearing this tile would take (undefined: nothing here to clear). */
export function clearingAt(state: GameState, t: number): Clearing | undefined {
  const k = state.land?.[t];
  return CLEARINGS.find(c => k ? k === c.what : state.terrain[t] === c.what);
}
export function clearProblem(state: GameState, u: Unit, terr = territory(state)): string | null {
  if (!civWorkerActionsOn(state) || !isWorker(state, u) || u.carriedBy !== undefined) return 'unknown';
  const cl = clearingAt(state, u.tile);
  if (!cl) return 'nothing to clear here';
  if (!knowsCiv(state, state.players[u.owner], cl.tech)) return 'not yet known to you';
  const c = landCity(state, u.tile, terr);
  if (!c || c.owner !== u.owner) return 'only on the land of your cities';
  if (state.works?.[u.tile]) return 'a work stands there';
  return null;
}
function finishClearing(state: GameState, u: Unit, terr: Int32Array) {
  const cl = clearingAt(state, u.tile)!, t = u.tile;
  state.terrain[t] = 'plains';
  if (state.land) state.land[t] = cl.what === 'marsh' ? 'grassland' : 'plains';
  let wood = '';
  if (cl.what === 'forest') {
    const c = landCity(state, t, terr);
    if (c) { const n = Math.max(1, Math.round(20 * (state.content.units[state.content.settler]?.cost ?? 106) / 106)); c.progress += n; wood = ` Its wood gave ${c.name} ${n} production.`; }
  }
  event(state, 'building', `A Worker of ${state.players[u.owner].name} ${cl.what === 'forest' ? 'cut down a forest' : cl.what === 'jungle' ? 'cleared a jungle' : 'drained a marsh'}.${wood}`, [u.owner], t);
}
export function workerDef(): UnitTypeDef {
  return { id: 'worker', name: 'Worker', attack: [{ value: 1 }, { value: 1 }, { value: 1 }, { value: 2 }], defense: [{ value: 1 }, { value: 1 }, { value: 2 }, { value: 2 }],
    movement: 2, ponderPower: 0, canFound: false, canWork: true, domain: 'land', cost: 10, resources: {}, food: 1, tags: [], effects: [], tier: 0, sigil: 2 };
}
export const isWorker = (state: GameState, u: { type: string }) => !!state.content.units[u.type]?.canWork;
/** Why this unit can't raise that work where it stands; null if it can. */
export function workerProblem(state: GameState, u: Unit, workId: string, terr = territory(state)): string | null {
  if (workId === 'road' || workId === 'rail') return roadProblem(state, u, workId, terr);
  if (workId === 'clear') return clearProblem(state, u, terr);
  const w = state.content.works?.[workId];
  if (!workersOn(state) || !w || !isWorker(state, u) || u.carriedBy !== undefined) return 'unknown';
  if (!canBuildWork(state, state.players[u.owner], workId)) return 'not yet known to you';
  const c = landCity(state, u.tile, terr);
  if (!c || c.owner !== u.owner) return 'only on the land of your cities';
  return workSiteProblem(state, c, w, u.tile, terr);
}
/** Each turn: every Worker puts its production into the work it is raising; a finished work stands. */
function updateWorkers(state: GameState, terr: Int32Array) {
  for (const u of Object.values(state.units).sort((a, b) => a.id - b.id)) {
    const job = u.working;
    if (!job) continue;
    if (u.tile !== job.tile || workerProblem(state, u, job.work, terr)) { delete u.working; continue; }
    if (job.work === 'clear') {
      const cost = clearingAt(state, u.tile)!.cost;
      job.progress = Math.min(cost, job.progress + WORKER_RATE);
      if (job.progress < cost) continue;
      finishClearing(state, u, terr);
      delete u.working;
      continue;
    }
    if (job.work === 'road' || job.work === 'rail') {
      const cost = job.work === 'road' ? ROAD_COST : RAIL_COST;
      job.progress = Math.min(cost, job.progress + WORKER_RATE);
      if (job.progress < cost) continue;
      (state.roads ??= {})[u.tile] = job.work === 'road' ? 1 : 2;
      delete u.working;
      event(state, 'building', `A Worker of ${state.players[u.owner].name} built a ${job.work === 'road' ? 'road' : 'railroad'}.`, [u.owner], u.tile);
      continue;
    }
    const w = state.content.works![job.work], p = state.players[u.owner];
    job.progress = Math.min(w.cost, job.progress + WORKER_RATE);
    if (job.progress < w.cost) continue;
    if (Object.entries(w.resources).some(([r, n]) => (p.resources[r] ?? 0) < n)) continue; // waits for the resources
    for (const [r, n] of Object.entries(w.resources)) p.resources[r] -= n;
    (state.works ??= {})[u.tile] = job.work;
    delete u.working;
    event(state, 'building', `A Worker of ${p.name} raised a ${w.name}.`, [u.owner], u.tile);
  }
}

// ---------------------------------------------------------------- Great people (optional)
// Every turn a realm gathers points toward four kinds of great person, from what it does: thought (scholars), production
// (architects), gold or resources (merchants), culture and wonders (artists). The first kind to reach the need is born
// and waits to be used once; each birth raises the need for the next.
export const greatPeopleOn = (state: GameState) => mechanicOn(state, 'greatPeople');
export const GREAT_NAMES: Record<GreatKind, string> = { scholar: 'Great Scholar', architect: 'Great Architect', merchant: 'Great Merchant', artist: 'Great Artist' };
export const greatNeed = (born: number) => 50 + 50 * born;
/** Points a realm gathers each turn toward each kind. */
export function greatRates(state: GameState, p: PlayerState, terr = territory(state)): Record<GreatKind, number> {
  const cities = citiesOf(state, p.id);
  if (!cities.length) return { scholar: 0, architect: 0, merchant: 0, artist: 0 };
  const wonders = cities.reduce((s, c) => s + c.buildings.filter(b => state.content.buildings[b]?.wonder).length, 0);
  const prod = cities.reduce((s, c) => s + cityProduction(state, c, cityTiles(state, c, terr)), 0);
  const trade = goldOn(state) ? Math.max(0, goldBreakdown(state, p).net) : Object.values(resourceIncome(state, p.id, terr)).filter(n => n > 0).length * 2;
  const culture = cultureOn(state) ? cultureBreakdown(state, p).total : 0;
  return {
    scholar: 1 + Math.floor(ponderPowerOf(state, p) / 2),
    architect: 1 + Math.floor(prod / 4),
    merchant: 1 + Math.floor(trade / 2),
    artist: 1 + Math.floor(culture / 2) + 2 * wonders,
  };
}
/** Phase 4: points gather; the first kind to reach the need is born. */
function updateGreats(state: GameState, terr: Int32Array) {
  for (const p of state.players) {
    if (!p.alive || p.wild || p.minor || !citiesOf(state, p.id).length) continue;
    const g = (p.greats ??= { points: { scholar: 0, architect: 0, merchant: 0, artist: 0 }, born: 0, waiting: [] });
    const r = greatRates(state, p, terr);
    for (const k of GREAT_KINDS) g.points[k] += r[k];
    const ready = GREAT_KINDS.filter(k => g.points[k] >= greatNeed(g.born)).sort((a, b) => g.points[b] - g.points[a])[0];
    if (!ready) continue;
    g.points[ready] = 0; g.born++; g.waiting.push(ready);
    event(state, 'great', `A ${GREAT_NAMES[ready]} is born in ${p.name}.`, [p.id], citiesOf(state, p.id).find(c => c.capital)?.tile);
  }
}
/** What using a great person does, in words. */
export function greatText(state: GameState, kind: GreatKind): string {
  return kind === 'scholar' ? 'adds eight turns of thought to your research or pondering at once'
    : kind === 'architect' ? 'puts ten turns of production (at least 30) into what a city builds'
    : kind === 'merchant' ? (goldOn(state) ? 'brings 60 gold, and 10 more for every city' : 'brings 30 production to your capital')
    : happinessOn(state) ? 'begins a golden age' : cultureOn(state) ? 'brings culture worth half your next policy' : 'adds four turns of thought to your research or pondering';
}
/** Use a waiting great person. */
function useGreat(state: GameState, p: PlayerState, kind: GreatKind, cityId?: number) {
  const g = p.greats;
  const i = g?.waiting.indexOf(kind) ?? -1;
  if (!g || i < 0) return;
  const cities = citiesOf(state, p.id), capital = cities.find(c => c.capital) ?? cities[0];
  const terr = territory(state);
  let what = '';
  if (kind === 'architect') {
    const c = cityId !== undefined && state.cities[cityId]?.owner === p.id ? state.cities[cityId] : undefined;
    if (!c?.build) return;
    const add = Math.max(30, 10 * cityOutput(state, c, cityTiles(state, c, terr)));
    c.progress = Math.min(buildCost(state, c, c.build), c.progress + add);
    what = `${c.name} speeds its ${buildLabel(state, c.build).replace(/^(a|the) /, '')}`;
  } else if (kind === 'scholar' || (kind === 'artist' && !happinessOn(state) && !cultureOn(state))) {
    const n = (kind === 'scholar' ? 8 : 4) * Math.max(2, ponderPowerOf(state, p));
    addPonder(state, p, p.ponderTopic, n);
    what = `${n} thought goes to ${scienceOn(state) ? 'research' : 'pondering'}`;
  } else if (kind === 'merchant') {
    if (goldOn(state)) { const n = 60 + 10 * cities.length; p.gold = (p.gold ?? 0) + n; what = `${n} gold`; }
    else if (capital) { capital.progress += 30; what = `30 production in ${capital.name}`; }
  } else if (happinessOn(state)) {
    const gl = (p.golden ??= { points: 0, ages: 0 });
    gl.until = Math.max(gl.until ?? 0, state.turn) + GOLDEN_TURNS - 1 + (inGoldenAge(state, p.id) ? 1 : 0); gl.ages++;
    what = 'a golden age';
  } else {
    const n = Math.ceil(policyCost(state, p) / 2); p.culture = (p.culture ?? 0) + n; what = `${n} culture`;
  }
  g.waiting.splice(i, 1);
  event(state, 'great', `${p.name}'s ${GREAT_NAMES[kind]} is put to work: ${what}.`, [p.id], capital?.tile);
}

// ---------------------------------------------------------------- Religion (optional)
// Cities make faith (1 each, 2 more for every wonder). At 20 a realm takes a pantheon: one gift (+1 production,
// thought, culture or gold) in each of its cities. At 80 more it founds a religion (a few realms only), its capital the
// holy city: every city that follows any religion builds 1 faster, and the founder gains its religion's gift for every
// follower city anywhere. Religions spread on their own: each follower city pulls on cities within 6 tiles (the holy
// city 3, others 1) until they convert (20); after founding, every 50 faith sends a mission that converts the nearest
// city that does not follow it.
export const religionOn = (state: GameState) => mechanicOn(state, 'religion');
export const PANTHEON_COST = 20, FOUND_COST = 80, MISSION_COST = 50, PULL_RANGE = 6, CONVERT_AT = 20;
export const maxReligions = (state: GameState) => Math.floor(state.players.filter(p => !p.wild && !p.minor).length / 2) + 1;
export const religionsFounded = (state: GameState) => state.players.filter(p => p.faith?.founder).length;
/** The gifts a realm can pick: production and thought always; culture and gold when they are in play. */
export const giftsOpen = (state: GameState): Gift[] => GIFTS.filter(g => g === 'production' || g === 'thought' || (g === 'culture' && cultureOn(state)) || (g === 'gold' && goldOn(state)));
export const GIFT_WORDS: Record<Gift, string> = { production: 'production', thought: 'ponder power', culture: 'culture', gold: 'gold' };
/** Faith a realm makes each turn. */
export function faithIncome(state: GameState, pid: number): number {
  const cities = citiesOf(state, pid);
  return cities.length + 2 * cities.reduce((s, c) => s + c.buildings.filter(b => state.content.buildings[b]?.wonder).length, 0) + cities.reduce((s, c) => s + civB(state, c, 'faith'), 0);
}
/** The cities that follow a realm's religion. */
export const followersOf = (state: GameState, pid: number) => Object.values(state.cities).filter(c => c.faith === pid);
/** What a realm's faith gives it of one kind: its pantheon in each of its cities, its religion's gift for each follower city. */
export function faithGift(state: GameState, p: PlayerState, g: Gift): number {
  if (!religionOn(state) || !p.faith) return 0;
  return (p.faith.pantheon === g ? citiesOf(state, p.id).length : 0) + (p.faith.founder === g ? followersOf(state, p.id).length : 0);
}
/** Production religion adds to a city: 1 if it follows a religion. (Production gifts go to the capital, below.) */
export function faithProduction(state: GameState, c: City): number {
  if (!religionOn(state)) return 0;
  const p = state.players[c.owner];
  return (c.faith !== undefined ? 1 : 0) + (p?.faith?.pantheon === 'production' ? 1 : 0) + (c.capital && p?.faith?.founder === 'production' ? followersOf(state, p.id).length : 0);
}
/** Why a realm can't take that pantheon or found that religion now; '' if it can. */
export function faithProblem(state: GameState, p: PlayerState, what: 'pantheon' | 'found', g: Gift): string {
  const f = p.faith ?? { amount: 0 };
  if (p.minor) return 'a city-state keeps no faith of its own';
  if (!giftsOpen(state).includes(g)) return 'not in this game';
  if (what === 'pantheon') return f.pantheon ? 'you already have a pantheon' : f.amount < PANTHEON_COST ? `needs ${PANTHEON_COST} faith` : '';
  if (!f.pantheon) return 'take a pantheon first';
  if (f.founder) return 'you already have a religion';
  if (religionsFounded(state) >= maxReligions(state)) return `all ${maxReligions(state)} religions of this world are founded`;
  if (f.amount < FOUND_COST) return `needs ${FOUND_COST} faith`;
  if (!citiesOf(state, p.id).some(c => c.capital)) return 'needs a capital';
  return '';
}
function takeFaith(state: GameState, p: PlayerState, o: { pantheon?: Gift; found?: Gift }) {
  if (o.pantheon && !faithProblem(state, p, 'pantheon', o.pantheon)) {
    const f = p.faith!; f.amount -= PANTHEON_COST; f.pantheon = o.pantheon;
    event(state, 'faith', `${p.name} takes up a pantheon: +1 ${GIFT_WORDS[o.pantheon]} in each of its cities.`, [p.id]);
  }
  if (o.found && !faithProblem(state, p, 'found', o.found)) {
    const f = p.faith!, holy = citiesOf(state, p.id).find(c => c.capital)!;
    f.amount -= FOUND_COST; f.founder = o.found; f.holy = holy.id; holy.faith = p.id; delete holy.pull;
    event(state, 'faith', `${p.name} founds a religion in ${holy.name}: it gains 1 ${GIFT_WORDS[o.found]} for every city that follows it.`, [], holy.tile);
  }
}
/** Phase 4: faith gathers; religions pull on the cities around their followers; missions convert. */
function updateReligion(state: GameState) {
  const g = gridOf(state);
  for (const p of state.players) if (p.alive && !p.wild && citiesOf(state, p.id).length) (p.faith ??= { amount: 0 }).amount += faithIncome(state, p.id);
  const followers = Object.values(state.cities).filter(c => c.faith !== undefined && state.players[c.faith]?.faith?.founder).sort((a, b) => a.id - b.id);
  if (!followers.length) return;
  const convert = (c: City, by: number, how: string) => {
    c.faith = by; delete c.pull;
    event(state, 'faith', `${c.name} ${how} the religion of ${state.players[by].name}.`, [c.owner, by], c.tile);
  };
  for (const c of Object.values(state.cities).sort((a, b) => a.id - b.id)) {
    const pull = new Map<number, number>();
    for (const f of followers) if (f.id !== c.id && g.distance(f.tile, c.tile) <= PULL_RANGE) pull.set(f.faith!, (pull.get(f.faith!) ?? 0) + (state.players[f.faith!].faith!.holy === f.id ? 3 : 1));
    const own = c.faith !== undefined ? pull.get(c.faith) ?? 0 : 0;
    const top = [...pull].filter(([r]) => r !== c.faith).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    if (!top || top[1] <= own) { delete c.pull; continue; }
    if (c.pull?.by !== top[0]) c.pull = { by: top[0], points: 0 };
    c.pull.points += top[1] - own;
    if (c.pull.points >= CONVERT_AT && state.players[c.faith ?? -1]?.faith?.holy !== c.id) convert(c, top[0], 'turns to');
  }
  // missions: every 50 faith converts the nearest city that does not follow the religion
  for (const p of state.players) {
    const f = p.faith;
    if (!p.alive || !f?.founder || f.amount < MISSION_COST) continue;
    const mine = followersOf(state, p.id);
    const target = Object.values(state.cities).filter(c => c.faith !== p.id && p.explored[c.tile] && !state.players[c.owner]?.wild && state.players[c.faith ?? -1]?.faith?.holy !== c.id)
      .map(c => ({ c, d: Math.min(...mine.map(m => g.distance(m.tile, c.tile))) })).filter(x => x.d <= 10).sort((a, b) => a.d - b.d || a.c.id - b.c.id)[0];
    if (!target) continue;
    f.amount -= MISSION_COST;
    convert(target.c, p.id, 'is won over by a mission to');
  }
}

// ---------------------------------------------------------------- City-states (optional)
// Small one-city realms, at peace with every realm for good, that never expand. Realms win their friendship with gold
// (2 gold a point of influence), trade routes to them (+2 a turn) and their religion in the city (+1 a turn); influence
// fades by 1 a turn and tops out at 120. At 30 a realm is a friend; the realm with the most, at 60 or more, is the ally (twice the gift).
// Cultured city-states give culture (thought without Culture), maritime production in the capital, mercantile gold
// (production without Gold), militaristic a fighter every 12 turns (every 6 for the ally).
export const cityStatesOn = (state: GameState) => mechanicOn(state, 'cityStates');
export const MINOR_PEACE = 1e9, FRIEND_AT = 30, ALLY_AT = 60, MAX_INFLUENCE = 120, GOLD_PER_INFLUENCE = 2;
export const isMinor = (p: PlayerState | undefined) => !!p?.minor;
export const minorsOf = (state: GameState) => state.players.filter(p => p.alive && p.minor);
export const influenceOf = (m: PlayerState, pid: number) => m.minor?.influence[pid] ?? 0;
/** A realm's standing with a city-state: 0 nothing, 1 friend, 2 ally. */
export function standing(m: PlayerState, pid: number): 0 | 1 | 2 {
  if (!m.minor || !m.alive) return 0;
  return m.minor.ally === pid ? 2 : influenceOf(m, pid) >= FRIEND_AT ? 1 : 0;
}
export type MinorGift = 'culture' | 'thought' | 'production' | 'gold' | 'units';
/** What a city-state of this kind gives, in this game. */
export function minorGiftKind(state: GameState, kind: MinorKind): MinorGift {
  return kind === 'cultured' ? (cultureOn(state) ? 'culture' : 'thought') : kind === 'maritime' ? 'production' : kind === 'mercantile' ? (goldOn(state) ? 'gold' : 'production') : 'units';
}
/** What a realm gains of one kind from its city-state friends and allies each turn (2 a friend, 4 an ally). */
export function minorBonus(state: GameState, p: PlayerState, g: MinorGift): number {
  if (!cityStatesOn(state) || p.minor) return 0;
  return minorsOf(state).reduce((s, m) => s + (minorGiftKind(state, m.minor!.kind) === g ? 2 * standing(m, p.id) : 0), 0);
}
/** City-states: a realm goes to war with one. Its influence there is lost; the city-state offers peace after 10 turns. */
export const MINOR_WAR_TURNS = 10;
export function minorWarProblem(state: GameState, p: PlayerState, to: number): string {
  const m = state.players[to];
  if (!cityStatesOn(state) || !m?.minor || !m.alive || p.minor || p.wild) return 'not a city-state';
  if (atWar(state, p.id, to)) return 'already at war';
  if (m.minor.ally === p.id) return 'it is your ally';
  return '';
}
function warOnMinor(state: GameState, p: PlayerState, to: number) {
  if (minorWarProblem(state, p, to)) return;
  const m = state.players[to];
  delete p.truces[to]; delete m.truces[p.id];
  delete m.minor!.influence[p.id];
  (m.minor!.foes ??= {})[p.id] = state.turn + MINOR_WAR_TURNS;
  event(state, 'war', `${p.name} goes to war with the city-state ${m.name}.`, [], citiesOf(state, to)[0]?.tile);
}
/** Gold given to a city-state: influence, then friendship. */
function giveToMinor(state: GameState, p: PlayerState, to: number, gold: number) {
  const m = state.players[to];
  if (!goldOn(state) || !m?.minor || !m.alive || p.minor || p.wild || gold < GOLD_PER_INFLUENCE || (p.gold ?? 0) < gold || atWar(state, p.id, to)) return;
  p.gold = (p.gold ?? 0) - gold;
  m.minor.influence[p.id] = influenceOf(m, p.id) + Math.floor(gold / GOLD_PER_INFLUENCE);
  event(state, 'minor', `${p.name} gives ${gold} gold to ${m.name}: influence ${m.minor.influence[p.id]}.`, [p.id]);
}
/** Phase 4: influence from routes and religion, fading, the ally, and militaristic gifts. */
function updateCityStates(state: GameState) {
  for (const m of minorsOf(state)) {
    const inf = m.minor!.influence, city = citiesOf(state, m.id)[0];
    for (const [k, until] of Object.entries(m.minor!.foes ?? {})) if (state.turn >= until) {
      const pid = Number(k); delete m.minor!.foes![pid];
      if (state.players[pid]?.alive) { state.players[pid].truces[m.id] = MINOR_PEACE; m.truces[pid] = MINOR_PEACE; event(state, 'peace', `${m.name} makes peace with ${state.players[pid].name}.`, [pid], city?.tile); }
    }
    for (const r of state.routes ?? []) if (state.cities[r.to]?.owner === m.id && !state.players[r.owner]?.minor) inf[r.owner] = (inf[r.owner] ?? 0) + 2;
    if (city?.faith !== undefined && state.players[city.faith] && !state.players[city.faith].minor) inf[city.faith] = (inf[city.faith] ?? 0) + 1;
    for (const k of Object.keys(inf)) { const pid = Number(k); inf[pid] = Math.min(MAX_INFLUENCE, Math.max(0, inf[pid] - 1)); if (!inf[pid] || !state.players[pid]?.alive) delete inf[pid]; }
    const top = Object.entries(inf).map(([k, v]) => [Number(k), v] as [number, number]).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    const was = m.minor!.ally;
    const keep = was !== undefined && (inf[was] ?? 0) >= ALLY_AT && (inf[was] ?? 0) >= (top?.[1] ?? 0);
    const ally = keep ? was : top && top[1] >= ALLY_AT ? top[0] : undefined;
    if (ally !== was) {
      if (ally === undefined) delete m.minor!.ally; else m.minor!.ally = ally;
      event(state, 'minor', ally !== undefined ? `${state.players[ally].name} is now the ally of ${m.name}.` : `${m.name} has no ally any more.`, [...(ally !== undefined ? [ally] : []), ...(was !== undefined ? [was] : [])], city?.tile);
    }
    // militaristic: a fighter for every friend now and then, at its capital
    if (m.minor!.kind === 'militaristic') for (const pid of Object.keys(inf).map(Number).sort((a, b) => a - b)) {
      const st = standing(m, pid);
      if (!st || state.turn % (st === 2 ? 6 : 12) !== 0) continue;
      const p = state.players[pid], cap = citiesOf(state, pid).find(c => c.capital);
      const type = Object.values(state.content.units).filter(d => !d.monster && !d.canFound && !d.canWork && !d.support && d.domain === 'land' && canBuildUnit(state, p, d.id)).sort((a, b) => b.tier - a.tier || a.cost - b.cost || a.id.localeCompare(b.id))[0];
      const t = cap && type ? spawnTile(state, cap, type, pid) : undefined;
      if (t === undefined || !type) continue;
      spawnUnit(state, pid, type.id, t);
      event(state, 'minor', `${m.name} sends ${p.name} a ${type.name}.`, [pid], t);
    }
  }
}

// ---------------------------------------------------------------- Growing borders (optional)
// Each city gathers culture of its own (1, +1 for every building that makes culture, +2 for every wonder) and, when it
// has enough (20, then more for every tile it has claimed), takes the best free tile next to its land, out to 3 tiles.
export const borderGrowthOn = (state: GameState) => mechanicOn(state, 'borderGrowth');
export const BORDER_REACH = 3;
export const borderNeed = (claimed: number) => Math.floor(20 + Math.pow(10 * claimed, 1.1));
export function borderCulture(state: GameState, c: City): number {
  let n = 1;
  // each culture building adds what it makes (a Monument 2, an Opera House 3, ...), as Civ 5's borders grow with the city's culture
  for (const b of c.buildings) { const d = state.content.buildings[b]; if (!d) continue; if (d.wonder && !d.natural) n += 2; for (const e of d.effects) { const a = state.content.effects[e]?.action; if (a?.kind === 'culture' && state.content.effects[e].trigger === 'passive') n += Math.max(1, a.amount); } }
  return n;
}
/** The tile a city would claim next (best Food and production, then nearest), or undefined. */
export function nextBorderTile(state: GameState, c: City, terr = territory(state)): number | undefined {
  const g = gridOf(state), own = new Set(cityTiles(state, c, terr));
  let best: number | undefined, bs = -Infinity;
  for (const t of g.within(c.tile, BORDER_REACH)) {
    if (own.has(t) || terr[t] >= 0 || cityAt(state, t) || !g.neighbors(t).some(n => own.has(n))) continue;
    const y = tileYield(state, t), sc = y.food * 2 + y.prod * 2 + (state.deposits[t] ? 3 : 0) - g.distance(c.tile, t) * 0.5;
    if (sc > bs || (sc === bs && t < (best ?? Infinity))) { bs = sc; best = t; }
  }
  return best;
}
function growBorders(state: GameState) {
  for (const c of Object.values(state.cities).sort((a, b) => a.id - b.id)) {
    const b = (c.border ??= { points: 0, claimed: 0 });
    b.points += borderCulture(state, c);
    if (b.points < borderNeed(b.claimed)) continue;
    const t = nextBorderTile(state, c);
    // nothing left to claim: the culture waits (no more than one tile's worth)
    if (t === undefined) { b.points = Math.min(b.points, borderNeed(b.claimed)); continue; }
    b.points -= borderNeed(b.claimed); b.claimed++;
    (c.bought ??= []).push(t);
    revealAround(state, state.players[c.owner], t, 1);
  }
}

/** What a city adds to its build each turn: its production, amplified (just its production when the option is off). */
export function cityOutput(state: GameState, c: City, tiles: number[]): number {
  // trade routes, faith, city-states, Civ 5 food, happiness, amenities, the production amplifier: see the hooks at the end
  return applyMods(state, 'cityOutput', cityProduction(state, c, tiles), c);
}

// ---------------------------------------------------------------- Buildings outside cities, and Neighbourhood
// Works: a city raises them on the tiles of its land; each does one thing from the grammar while it stands.
// Neighbourhood: city buildings and works gain from matching tiles next to them (a kind of land, works, a city).

export const worksOn = (state: GameState) => mechanicOn(state, 'works') && !!state.content.works;
export const neighbourhoodOn = (state: GameState) => mechanicOn(state, 'neighbourhood');
/** The work standing on a tile, if any. */
export function workAt(state: GameState, tile: number): WorkDef | undefined {
  const id = state.works?.[tile];
  return id ? state.content.works?.[id] : undefined;
}
/** The city whose land holds this tile (and so owns any work there). */
export function landCity(state: GameState, tile: number, terr = territory(state)): City | undefined {
  const id = terr[tile];
  return id >= 0 ? state.cities[id] : undefined;
}
export function canBuildWork(state: GameState, p: PlayerState, wId: string) {
  return p.known.some(k => state.content.knowledge[k].unlocks.work === wId);
}
/** How many tiles next to `tile` match what an adjacency looks for. */
export function neighbourCount(state: GameState, adj: Adjacency, tile: number): number {
  return gridOf(state).neighbors(tile).filter(n => adj.near === 'work' ? !!workAt(state, n) : adj.near === 'city' ? !!cityAt(state, n) : state.terrain[n] === adj.near).length;
}
/** What an adjacency gives on this tile (0 when Neighbourhood is off). */
export function adjacencyGain(state: GameState, adj: Adjacency | undefined, tile: number): number {
  if (!adj || !neighbourhoodOn(state)) return 0;
  if (adj.gives === 'food' && !foodOn(state)) return 0;
  return Math.floor(neighbourCount(state, adj, tile) / Math.max(1, adj.per));
}
export interface CityExtra { label: string; gives: string; amount: number; tile: number }
/** What a city's works and neighbourhood bonuses add: 'production', 'ponder', 'food', or a resource id. */
export function cityExtras(state: GameState, c: City, tiles: number[]): CityExtra[] {
  const out: CityExtra[] = [];
  if (worksOn(state)) for (const t of tiles) {
    const w = workAt(state, t);
    if (!w) continue;
    const a = w.action;
    if (a.kind === 'produce') out.push({ label: w.name, gives: a.resource, amount: a.amount, tile: t });
    else if (a.kind === 'harvest' && foodOn(state)) out.push({ label: w.name, gives: 'food', amount: a.amount, tile: t });
    else if (a.kind === 'ponderPower') out.push({ label: w.name, gives: 'ponder', amount: a.amount, tile: t });
    else if (a.kind === 'industry') out.push({ label: w.name, gives: 'production', amount: a.amount, tile: t });
    const n = adjacencyGain(state, w.adjacency, t);
    if (n) out.push({ label: `${w.name} (neighbourhood)`, gives: w.adjacency!.gives, amount: n, tile: t });
  }
  if (neighbourhoodOn(state)) for (const b of c.buildings) {
    const def = state.content.buildings[b];
    const n = adjacencyGain(state, def.adjacency, c.tile);
    if (n) out.push({ label: `${def.name} (neighbourhood)`, gives: def.adjacency!.gives, amount: n, tile: c.tile });
  }
  return out;
}
export const extraOf = (xs: CityExtra[], gives: string) => xs.reduce((s, x) => s + (x.gives === gives ? x.amount : 0), 0);
/** Why this work can't stand on this tile for this city (null = it can). */
export function workSiteProblem(state: GameState, c: City, w: WorkDef, tile: number, terr = territory(state)): string | null {
  if (!Number.isInteger(tile) || tile < 0 || tile >= state.terrain.length) return 'needs a tile';
  if (terr[tile] !== c.id) return 'not this city\'s land';
  if (cityAt(state, tile)) return 'a city stands there';
  if (state.works?.[tile]) return 'a work already stands there';
  if (!w.terrains.includes(state.terrain[tile])) return `only on ${w.terrains.join(' or ')}`;
  if (w.onResource && !w.onResource.includes(state.deposits[tile] ?? '')) return `only on ${w.onResource.map(r => state.content.resources[r]?.name ?? r).join(', ')}`;
  const u = unitAt(state, tile);
  if (u && u.owner !== c.owner && atWar(state, u.owner, c.owner)) return 'a foe stands there';
  return null;
}
/** Passive fortify: how much higher this unit rolls when defending, from its realm's works on or next to its tile. */
function fortifyOf(state: GameState, u: Unit): number {
  if (!worksOn(state) || !state.works) return 0;
  let n = 0;
  for (const t of [u.tile, ...gridOf(state).neighbors(u.tile)]) {
    const w = workAt(state, t);
    if (w?.action.kind === 'fortify' && landCity(state, t)?.owner === u.owner) n += w.action.amount;
  }
  return n;
}
/** Works of one kind of action, with their tiles and owners. */
function worksWith(state: GameState, kind: Action['kind']): { tile: number; w: WorkDef; owner: number | undefined }[] {
  if (!worksOn(state) || !state.works) return [];
  const terr = territory(state);
  const out: { tile: number; w: WorkDef; owner: number | undefined }[] = [];
  for (const k of Object.keys(state.works)) {
    const t = Number(k), w = workAt(state, t);
    if (w?.action.kind === kind) out.push({ tile: t, w, owner: landCity(state, t, terr)?.owner });
  }
  return out;
}
/** Foes at war standing on a work raze it; a work whose land changed under it falls. */
function razeWorks(state: GameState, terr: Int32Array) {
  if (!state.works) return;
  for (const k of Object.keys(state.works).map(Number).sort((a, b) => a - b)) {
    const w = workAt(state, k);
    if (!w || !w.terrains.includes(state.terrain[k]) || cityAt(state, k)) { delete state.works[k]; continue; }
    const c = landCity(state, k, terr), u = unitAt(state, k);
    if (c && u && u.owner !== c.owner && atWar(state, u.owner, c.owner)) {
      delete state.works[k];
      event(state, 'razed', `${state.players[u.owner].wild ? 'A monster' : state.players[u.owner].name} razed the ${w.name} near ${c.name}.`, state.players[u.owner].wild ? [c.owner] : [c.owner, u.owner], k);
    }
  }
}

/** City cap: how many cities a realm may hold before it can build no more settlers (undefined: no cap). */
export function cityCap(state: GameState): number | undefined {
  return state.settings.mechanics?.cityCap ? state.settings.cityCap ?? 5 : undefined;
}
/** Wide empires learn slower: the factor on a discovery's thought or research for a realm with this many cities. */
export function wideFactor(state: GameState, pid: number): number {
  if (!state.settings.mechanics?.wideCost) return 1;
  return 1 + (state.settings.wideCost ?? 5) / 100 * Math.max(0, citiesOf(state, pid).length - 1);
}
/** Growing settler price: % of the base price added for each city past the first (0: off). */
export function settlerGrowth(state: GameState): number {
  return state.settings.mechanics?.settlerCost ? state.settings.settlerGrowth ?? 30 : 0;
}
export function unitCost(state: GameState, c: City | undefined, typeId: string): number {
  const def = state.content.units[typeId];
  let cost = def.cost;
  // a settler costs more for every city its realm already has
  const grow = settlerGrowth(state);
  if (c && grow && typeId === state.content.settler) cost = Math.round(cost * (1 + grow / 100 * Math.max(0, citiesOf(state, c.owner).length - 1)));
  if (c && def.domain === 'water') {
    const disc = Math.max(0, ...c.buildings.map(b => state.content.buildings[b].navalDiscount ?? 0));
    cost = Math.round(cost * (1 - disc));
  }
  return cost;
}
export function buildCost(state: GameState, c: City | undefined, build: string): number {
  const [kind, id] = build.split(':');
  return kind === 'unit' ? unitCost(state, c, id) : kind === 'work' ? state.content.works![id].cost : kind === 'route' ? tradeCost(state) : state.content.buildings[id].cost;
}
export function buildResources(state: GameState, build: string): Record<string, number> {
  const [kind, id] = build.split(':');
  return kind === 'unit' ? state.content.units[id].resources : kind === 'work' ? state.content.works![id].resources : kind === 'route' ? {} : state.content.buildings[id].resources;
}

/** Strategic resources: units hold what they need while they live, and each source supports a few of them. */
export const strategicOn = (state: GameState) => mechanicOn(state, 'strategic');
/** For each resource: how many the realm's living units hold, and how many its sources support (sources: deposits worked, buildings and works, by their yield). */
export function strategicSlots(state: GameState, pid: number, terr = territory(state)): Record<string, { used: number; cap: number }> {
  const per = state.settings.strategicPer ?? 2, out: Record<string, { used: number; cap: number }> = {};
  for (const [r, n] of Object.entries(resourceIncome(state, pid, terr))) out[r] = { used: 0, cap: Math.round(n / DEPOSIT_YIELD * per) };
  // each unit holds one slot of every resource it needs, whatever the amount it lists
  for (const u of unitsOf(state, pid)) for (const r of Object.keys(state.content.units[u.type]?.resources ?? {})) (out[r] ??= { used: 0, cap: 0 }).used += 1;
  return out;
}
/** The resources a unit of this kind would lack, as [resource, needed, free]; with strategic resources, by free slots, else by the stockpile. */
export function unitShortfall(state: GameState, p: PlayerState, typeId: string, slots?: Record<string, { used: number; cap: number }>): [string, number, number][] {
  const res = state.content.units[typeId]?.resources ?? {};
  if (!strategicOn(state)) return Object.entries(res).filter(([r, n]) => (p.resources[r] ?? 0) < n).map(([r, n]) => [r, n, p.resources[r] ?? 0]);
  const sl = slots ?? strategicSlots(state, p.id);
  return Object.keys(res).map((r): [string, number, number] => [r, 1, Math.max(0, (sl[r]?.cap ?? 0) - (sl[r]?.used ?? 0))]).filter(([, n, free]) => free < n);
}
/** Resources each city's territory yields per turn, for a player's known resources. */
export function resourceIncome(state: GameState, pid: number, terr = territory(state)): Record<string, number> {
  const p = state.players[pid];
  const known = new Set(knownResources(state, p));
  const out: Record<string, number> = {};
  for (const c of citiesOf(state, pid)) {
    for (const t of cityTiles(state, c, terr)) { const d = state.deposits[t]; if (d && known.has(d)) out[d] = (out[d] ?? 0) + DEPOSIT_YIELD; }
    for (const b of c.buildings) for (const [r, n] of Object.entries(state.content.buildings[b].produces)) if (known.has(r)) out[r] = (out[r] ?? 0) + n;
    if (worksOn(state) || neighbourhoodOn(state)) for (const x of cityExtras(state, c, cityTiles(state, c, terr))) if (known.has(x.gives)) out[x.gives] = (out[x.gives] ?? 0) + x.amount;
  }
  return out;
}
export const DEPOSIT_YIELD = 2;

// ---------------------------------------------------------------- Food
// One universal resource on top of the generated ones. Food is a limit, not a stockpile: cities, the
// land they hold, granaries and some effects raise it; every city and every unit eats from it.

export interface FoodPart { label: string; amount: number }
/** Is the Food mechanic in play? (older saves have no flag: on) */
export const foodOn = (state: GameState) => state.settings.mechanics?.food !== false && !civFoodOn(state);
/**
 * Civ 5 food (with Population): no realm-wide Food limit. Each city feeds only itself (every citizen eats 2), grows on its
 * own surplus and shrinks when hungry; units eat nothing. A city training a Settler puts its surplus into it instead of
 * growing, and needs 2 citizens to start one. Units past the realm's supply (5, +1 a city, +1 for every 2 citizens) slow
 * every city's production by 10% each (at most 70%). An unhappy realm's cities grow at a quarter of the pace, a very unhappy one's not at all.
 */
export const civFoodOn = (state: GameState) => mechanicOn(state, 'civFood');
export const CIV_SUPPLY_BASE = 5, CIV_SUPPLY_PENALTY = 10, CIV_SUPPLY_MAX_PENALTY = 70;
export function civSupply(state: GameState, pid: number): { supply: number; units: number; penalty: number } {
  const cities = citiesOf(state, pid);
  const supply = CIV_SUPPLY_BASE + cities.length + Math.floor(cities.reduce((s, c) => s + Math.max(1, c.size ?? 1), 0) / 2);
  const units = unitsOf(state, pid).filter(u => u.expires === undefined && u.type !== state.content.settler).length;
  return { supply, units, penalty: Math.min(CIV_SUPPLY_MAX_PENALTY, Math.max(0, units - supply) * CIV_SUPPLY_PENALTY) };
}
/** Civ 5 food: the Food surplus a city training a Settler puts into it (0 otherwise). */
export function settlerFood(state: GameState, c: City, terr = territory(state)): number {
  if (!civFoodOn(state) || c.build !== `unit:${state.content.settler}`) return 0;
  return Math.max(0, cityCitizens(state, c, cityTiles(state, c, terr)).net);
}
/** Without Food: the old supply limit, 4 units per city plus 2. */
export function supplyCap(state: GameState, pid: number): number {
  return citiesOf(state, pid).length * (state.settings.unitsPerCity ?? 4) + 2;
}
const FOOD_PASSIVE = (state: GameState, ids: string[], kind: Action['kind']) =>
  ids.map(id => state.content.effects[id]).filter(e => e && e.trigger === 'passive' && e.action.kind === kind).map(e => e!);

/** Food deposits a city works: those in its territory that still hold some harvest. */
export function cityFoodDeposits(state: GameState, c: City, terr = territory(state)): number[] {
  return cityTiles(state, c, terr).filter(t => (state.foodDeposits?.[t] ?? 0) > 0);
}

/** Food a city gives its realm: base, its Food deposits, buildings; sieges take some away. */
export function cityFood(state: GameState, c: City, terr = territory(state)): { base: number; land: number; buildings: number; nearby: number; siege: number; total: number } {
  const st = state.settings;
  const land = cityFoodDeposits(state, c, terr).length * st.foodPerDeposit;
  let buildings = 0;
  for (const b of c.buildings) {
    const def = state.content.buildings[b];
    buildings += def.produces.food ?? 0;
    for (const e of FOOD_PASSIVE(state, def.effects, 'harvest')) if (e.action.kind === 'harvest') buildings += e.action.amount;
  }
  let siege = 0;
  for (const n of gridOf(state).neighbors(c.tile)) {
    const u = unitAt(state, n);
    if (!u || !atWar(state, u.owner, c.owner)) continue;
    for (const a of passives(state, u.type, 'siege')) if (a.kind === 'siege') siege += a.amount;
  }
  // works and neighbourhood bonuses
  const nearby = worksOn(state) || neighbourhoodOn(state) ? extraOf(cityExtras(state, c, cityTiles(state, c, terr)), 'food') : 0;
  const gross = st.foodPerCity + land + buildings + nearby;
  return { base: st.foodPerCity, land, buildings, nearby, siege: Math.min(siege, gross), total: Math.max(0, gross - siege) };
}

/** Everything that adds to (or takes from) a realm's Food limit. */
export function foodBreakdown(state: GameState, pid: number, terr = territory(state)): { cap: number; parts: FoodPart[] } {
  const p = state.players[pid];
  const c = state.content;
  const parts: FoodPart[] = [];
  const cities = citiesOf(state, pid);
  let base = 0, land = 0, bld = 0, near = 0, siege = 0;
  for (const city of cities) { const f = cityFood(state, city, terr); base += f.base; land += f.land; bld += f.buildings; near += f.nearby; siege += f.siege; }
  if (cities.length) parts.push({ label: `${cities.length} ${cities.length === 1 ? 'city' : 'cities'}`, amount: base });
  if (land) parts.push({ label: 'Food deposits worked', amount: land });
  if (bld) parts.push({ label: 'Buildings', amount: bld });
  if (near) parts.push({ label: worksOn(state) ? 'Works and neighbourhoods' : 'Neighbourhoods', amount: near });
  if (siege) parts.push({ label: 'Cities under siege', amount: -siege });
  const group = new Map<string, number>();
  const addG = (label: string, n: number) => { if (n) group.set(label, (group.get(label) ?? 0) + n); };
  const byType = new Map<string, number>();
  for (const u of unitsOf(state, pid)) for (const a of passives(state, u.type, 'harvest')) if (a.kind === 'harvest') byType.set(u.type, (byType.get(u.type) ?? 0) + a.amount);
  for (const [t, n] of [...byType].sort()) addG(c.units[t].name, n);
  for (const e of FOOD_PASSIVE(state, p.globalEffects, 'harvest')) if (e.action.kind === 'harvest') addG(e.name, e.action.amount);
  for (const m of p.foodMods ?? []) if (m.until === 0 || m.until >= state.turn) addG(m.until ? `${m.source} (until turn ${m.until})` : m.source, m.amount);
  const ruler = rulerOf(state, p);
  if (ruler) addG(`${ruler.name}'s Stewardship`, Math.floor(ruler.stats[3] / 3));
  for (const [label, amount] of group) parts.push({ label, amount });
  return { cap: Math.max(0, parts.reduce((s, x) => s + x.amount, 0)), parts };
}
export const foodCap = (state: GameState, pid: number, terr = territory(state)) => foodBreakdown(state, pid, terr).cap;

/** Food a unit type eats. */
export function typeFood(state: GameState, typeId: string): number {
  return state.content.units[typeId].food ?? 1;
}
/** Food this unit eats right now. Summoned units are free; foragers eat nothing outside your territory. */
export function unitFood(state: GameState, u: Unit, terr = territory(state)): number {
  if (u.expires !== undefined) return 0;
  if (passives(state, u.type, 'forage').length) {
    const cid = terr[u.tile];
    if (cid < 0 || state.cities[cid]?.owner !== u.owner) return 0;
  }
  return typeFood(state, u.type);
}
/** Capitals never starve. */
const cityCanStarve = (c: City) => !c.capital;

/** Food eaten: 1 per city plus what every unit eats. */
export function foodUsed(state: GameState, pid: number, terr = territory(state)): number {
  return citiesOf(state, pid).length + unitsOf(state, pid).reduce((s, u) => s + unitFood(state, u, terr), 0);
}
export const foodSpare = (state: GameState, pid: number, terr = territory(state)) => foodCap(state, pid, terr) - foodUsed(state, pid, terr);

/** Is fog of war in play? Off: everyone sees the whole map. */
export const fogOn = (state: GameState) => state.settings.mechanics?.fog !== false;

/** Fog of war: how much further than usual this unit sees (its own trait + realm-wide sight). */
export function unitSight(state: GameState, u: Unit): number {
  if (!fogOn(state)) return 0;
  let s = 0;
  for (const a of passives(state, u.type, 'sight')) if (a.kind === 'sight') s += a.amount;
  for (const e of FOOD_PASSIVE(state, state.players[u.owner].globalEffects, 'sight')) if (e.action.kind === 'sight') s += e.action.amount;
  return s;
}
/** Fog of war: how much further than usual this city sees (its buildings + realm-wide sight). */
export function citySight(state: GameState, c: City): number {
  if (!fogOn(state)) return 0;
  let s = 0;
  for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b].effects, 'sight')) if (e.action.kind === 'sight') s += e.action.amount;
  for (const e of FOOD_PASSIVE(state, state.players[c.owner].globalEffects, 'sight')) if (e.action.kind === 'sight') s += e.action.amount;
  return s;
}
export const isBlind = (state: GameState, u: Unit) => fogOn(state) && (u.blindUntil ?? 0) > state.turn;
export const isVeiled = (state: GameState, u: Unit) => fogOn(state) && passives(state, u.type, 'veil').length > 0;

export function visibleTiles(state: GameState, playerId: number): Set<number> {
  const grid = gridOf(state);
  if (!fogOn(state)) return new Set(Array.from({ length: grid.size }, (_, i) => i));
  const vis = new Set<number>();
  for (const u of unitsOf(state, playerId)) for (const t of grid.within(u.tile, isBlind(state, u) ? 0 : state.settings.vision + unitSight(state, u))) vis.add(t);
  for (const c of citiesOf(state, playerId)) for (const t of grid.within(c.tile, c.radius + state.settings.cityVision + citySight(state, c))) vis.add(t);
  for (const w of state.watches ?? []) if (w.owner === playerId) for (const t of grid.within(w.tile, w.radius)) vis.add(t);
  // watchtowers and the like (works with sight)
  for (const x of worksWith(state, 'sight')) if (x.owner === playerId && x.w.action.kind === 'sight') for (const t of grid.within(x.tile, 1 + x.w.action.amount)) vis.add(t);
  // fog laid by others hides tiles, except where you stand
  for (const f of state.fog ?? []) {
    if (f.owner === playerId) continue;
    for (const t of grid.within(f.tile, f.radius)) {
      const mine = unitAt(state, t)?.owner === playerId || cityAt(state, t)?.owner === playerId;
      if (!mine) vis.delete(t);
    }
  }
  return vis;
}

/** Can this player see this unit? Its tile must be in sight; a veiled unit shows only to someone right next to it. */
export function unitSeenBy(state: GameState, u: Unit, pid: number, vis = visibleTiles(state, pid)): boolean {
  if (u.owner === pid) return true;
  if (!vis.has(u.tile)) return false;
  if (!isVeiled(state, u)) return true;
  const grid = gridOf(state);
  return [u.tile, ...grid.neighbors(u.tile)].some(t => (unitAt(state, t)?.owner === pid) || cityAt(state, t)?.owner === pid);
}

/** No foe can see this tile (fog of war). */
function unseenByFoes(state: GameState, tile: number, owner: number, self?: Unit): boolean {
  return state.players.every(p => p.id === owner || !p.alive || (self ? !unitSeenBy(state, self, p.id) : !visibleTiles(state, p.id).has(tile)));
}

function event(state: GameState, kind: string, text: string, players: number[], tile?: number, data?: Record<string, unknown>) {
  const e: GameEvent = { kind, turn: state.turn, players, tile, text, data };
  if (state.step !== undefined) e.step = state.step;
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
  /** the trigger being fired (some verbs act differently per trigger) */
  trigger?: Trigger;
  /** the other realm in this event (e.g. a captured city's former owner) */
  foe?: number;
}
interface CombatFlags {
  escaped: Set<number>; pushed: Set<number>; capture: Set<number>;
  reroll: Map<number, 'best' | 'worst'>; swapDice: Set<number>; mirror: Map<number, number>; extraRoll: Set<number>;
  swap: Set<number>; phase: Set<number>; flee: Set<number>; teleport: Set<number>; split: Set<number>; sacrifice: Set<number>;
}
function newFlags(): CombatFlags {
  return { escaped: new Set(), pushed: new Set(), capture: new Set(), reroll: new Map(), swapDice: new Set(), mirror: new Map(), extraRoll: new Set(),
    swap: new Set(), phase: new Set(), flee: new Set(), teleport: new Set(), split: new Set(), sacrifice: new Set() };
}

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
  if (ctx.unit && supportOn(state)) for (const e of escortsOf(state, ctx.unit)) for (const id of c.units[e.type].effects) if (c.effects[id]?.trigger !== 'passive') out.push(c.effects[id]);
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
    case 'foodSpare': return foodSpare(state, p.id) >= cond.amount;
    case 'hungry': return foodSpare(state, p.id) <= 0;
    case 'wounded': {
      if (!healthOn(state)) return false;
      if (ctx.unit) return unitHp(state, ctx.unit) < maxHp(state, ctx.unit);
      const c = ctx.city ?? (tile !== undefined ? cityAt(state, tile) : undefined);
      return !!c && cityHp(state, c) < cityMaxHp(state, c);
    }
    case 'nearCentre': return state.centreTile !== undefined && winOn(state, 'winCentre') && tile !== undefined && gridOf(state).distance(tile, state.centreTile) <= 1;
    case 'nearWork': return tile !== undefined && worksOn(state) && [tile, ...grid.neighbors(tile)].some(n => !!workAt(state, n) && landCity(state, n)?.owner === p.id);
    case 'season': return seasonsOn(state) && (currentSeason(state) === cond.season || (!!ctx.unit && passives(state, ctx.unit.type, 'perennial').length > 0));
    case 'policiesAtLeast': return policiesOn(state) && adoptedCount(p) >= cond.amount;
    case 'nearMonster': return tile !== undefined && state.wild !== undefined && Object.values(state.units).some(u => u.owner === state.wild && grid.distance(u.tile, tile) <= 2);
    case 'atPeace': return diploOn(state, 'peace') && Object.values(p.truces).some(t => t > state.turn);
    case 'unseen': return fogOn(state) && tile !== undefined && unseenByFoes(state, tile, p.id, ctx.unit);
    case 'moved': return !!ctx.unit && ctx.unit.moved;
    case 'stayed': return !!ctx.unit && !ctx.unit.moved;
    case 'onWater': return tile !== undefined && isWater(state, tile);
    case 'onLand': return tile !== undefined && !isWater(state, tile);
    case 'adjacentToWater': return tile !== undefined && grid.neighbors(tile).some(n => isWater(state, n));
    case 'inCoastalCity': {
      const c = ctx.city ?? (tile !== undefined ? cityAt(state, tile) : undefined);
      return !!c && isCoastal(state, c);
    }
    case 'targetIsNaval': return !!ctx.enemy && isNaval(ctx.enemy);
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
    applyEffect(state, eff, { ...ctx, trigger });
  }
}

export const MAX_FACES = 14;
function addFace(die: Die, face: Face) { if (die.length < MAX_FACES) die.push({ ...face }); }
const bestIndex = (die: Die) => die.reduce((b, f, i) => (f.value > die[b].value ? i : b), 0);
const dieOfKind = (u: Unit, d: DieKind) => (d === 'attack' ? u.attack : u.defense);
/** One Power die: each unit has one die (its Power) for attack and defense; its two dice are kept the same. */
export const onePowerOn = (state: GameState) => mechanicOn(state, 'onePower');
/** the die an action or a roll uses: with one Power die, always the Power die (kept as the attack die) */
const dieKind = (state: GameState, d: DieKind): DieKind => (onePowerOn(state) ? 'attack' : d);
/** One Power die: the defense die follows the Power die (in place, so anything holding it sees the change) */
function syncPower(state: GameState, u: Unit | undefined) {
  if (!u || !onePowerOn(state)) return;
  u.defense.splice(0, u.defense.length, ...u.attack.map(f => ({ ...f })));
}
export const MAX_FACE = 12;
function improveFace(die: Die, amount: number) {
  let lo = 0;
  for (let i = 1; i < die.length; i++) if (die[i].value < die[lo].value) lo = i;
  die[lo].value = Math.min(MAX_FACE, die[lo].value + amount);
}
function removeHighest(die: Die) {
  if (die.length <= 2) return;
  let hi = 0;
  for (let i = 1; i < die.length; i++) if (die[i].value > die[hi].value) hi = i;
  die.splice(hi, 1);
}
function removeLowest(die: Die) {
  if (die.length <= 2) return;
  let lo = 0;
  for (let i = 1; i < die.length; i++) if (die[i].value < die[lo].value) lo = i;
  die.splice(lo, 1);
}

function applyToUnit(state: GameState, u: Unit, a: Action, ctx: Ctx) {
  applyToUnitDice(state, u, a, ctx);
  // One Power die: whatever changed the Power die, the defense die follows (the foe's too, for a stolen face)
  if ('die' in a) { syncPower(state, u); syncPower(state, ctx.enemy); }
}
function applyToUnitDice(state: GameState, u: Unit, a: Action, ctx: Ctx) {
  switch (a.kind) {
    case 'addFace': addFace(dieOfKind(u, dieKind(state, a.die)), { value: Math.min(MAX_FACE, a.value), effect: a.effect }); break;
    case 'improveFace': improveFace(dieOfKind(u, dieKind(state, a.die)), a.amount); break;
    case 'removeLowestFace': removeLowest(dieOfKind(u, dieKind(state, a.die))); break;
    case 'removeHighestFace': removeHighest(dieOfKind(u, dieKind(state, a.die))); break;
    case 'movement': if (a.temporary) u.tempMove += a.amount; else u.movement = Math.max(1, u.movement + a.amount); break;
    case 'shield': u.shield = Math.min(1, u.shield + 1); break;
    case 'retreat': if (ctx.combat) ctx.combat.escaped.add(u.id); else bounce(state, u); break;
    case 'push': if (ctx.combat) ctx.combat.pushed.add(u.id); else pushAway(state, u, ctxTile(state, ctx)); break;
    case 'captureInstead': if (ctx.combat) ctx.combat.capture.add(u.id); break;
    case 'ponderBoost': { const p = state.players[u.owner]; addPonder(state, p, p.ponderTopic, a.amount); break; }
    case 'beckon': beckon(state, u.owner, u.tile, 1); break;
    case 'reveal': {
      const viewer = state.players[ctx.player];
      if (a.what === 'faces' && u.owner !== ctx.player) revealFaces(viewer, u);
      if (a.what === 'tiles') revealAround(state, viewer, u.tile, 3);
      break;
    }
    // dice
    case 'reroll': ctx.combat?.reroll.set(u.id, a.keep); break;
    case 'swapDice': ctx.combat?.swapDice.add(u.id); break;
    case 'mirror': ctx.combat?.mirror.set(u.id, a.offset); break;
    case 'explode': ctx.combat?.extraRoll.add(u.id); break;
    case 'stealFace': {
      const foe = ctx.enemy && ctx.enemy.id !== u.id ? ctx.enemy : undefined;
      if (!foe) break;
      const from = dieOfKind(foe, dieKind(state, a.die)), bi = bestIndex(from);
      addFace(dieOfKind(u, dieKind(state, a.die)), { value: from[bi].value });
      if (state.units[foe.id] && from.length > 2) from.splice(bi, 1);
      break;
    }
    case 'curseFace': addFace(dieOfKind(u, dieKind(state, a.die)), { value: 1, until: a.turns > 0 ? state.turn + a.turns : undefined }); break;
    case 'growDie': {
      const d = dieOfKind(u, dieKind(state, a.die));
      const mid = [...d].sort((x, y) => x.value - y.value)[Math.floor(d.length / 2)].value;
      while (d.length < Math.min(a.size, MAX_FACES)) d.push({ value: mid });
      break;
    }
    case 'shrinkDie': { const d = dieOfKind(u, dieKind(state, a.die)); while (d.length > Math.max(2, a.size)) removeLowest(d); break; }
    case 'crushDie': { const d = dieOfKind(u, dieKind(state, a.die)); while (d.length > Math.max(2, a.size)) removeHighest(d); break; }
    // map
    case 'teleport':
      if (ctx.trigger === 'combatLose' && ctx.combat) ctx.combat.teleport.add(u.id);
      else if (ctx.combat) ctx.combat.flee.add(u.id);
      else teleportHome(state, u);
      break;
    case 'swap': ctx.combat?.swap.add(u.id); break;
    case 'phase': ctx.combat?.phase.add(u.id); break;
    case 'razeTerrain': if (!isWater(state, u.tile) && a.to !== 'water' && state.terrain[u.tile] !== a.to) state.terrain[u.tile] = a.to; break;
    case 'fog': addFog(state, u.owner, u.tile, a.radius, a.turns); break;
    case 'heal': if (healthOn(state)) healUnit(state, u, a.amount); break;
    case 'blind': if (fogOn(state)) u.blindUntil = Math.max(u.blindUntil ?? 0, state.turn + a.turns); break;
    // units
    case 'split': ctx.combat?.split.add(u.id); break;
    case 'sacrifice': ctx.combat?.sacrifice.add(u.id); break;
    case 'summon': summonNear(state, u.owner, u.tile, a.turns); break;
    case 'smite': {
      // a bolt from a caster (ctx.player): 1..power against the unit's defense
      const bolt = withRng(state, r => 1 + r.int(Math.max(1, a.power)));
      const def = roll(state, u.defense, elementPenalty(state, u)).value;
      const who = `${state.content.units[u.type].name} (${state.players[u.owner].name})`;
      if (bolt <= def) { event(state, 'spell', `A bolt struck ${who}: ${bolt} vs ${def}, it held.`, [ctx.player, u.owner], u.tile); break; }
      if (u.shield > 0) { u.shield--; event(state, 'spell', `A bolt struck ${who}: ${bolt} vs ${def}; a ward saved it.`, [ctx.player, u.owner], u.tile); break; }
      if (healthOn(state)) { const n = scaleDmg(state, bolt - def); if (wound(state, u, n)) killUnit(state, u); event(state, 'spell', `A bolt struck ${who} for ${n}.`, [ctx.player, u.owner], u.tile); }
      else { killUnit(state, u); event(state, 'spell', `A bolt struck ${who}: ${bolt} vs ${def}. It was destroyed.`, [ctx.player, u.owner], u.tile); }
      break;
    }
    case 'plague':
      for (const n of gridOf(state).neighbors(u.tile)) {
        const o = unitAt(state, n);
        if (o && o.owner !== u.owner && atWar(state, o.owner, u.owner)) { addFace(o.attack, { value: 1, until: state.turn + 1 }); addFace(o.defense, { value: 1, until: state.turn + 1 }); }
      }
      break;
    case 'decoy': placeDecoy(state, u.owner, u.type, u.tile, a.turns); break;
    default: break;
  }
}

// ---------------------------------------------------------------- verb helpers

/** Things that run out at the start of a turn: temporary faces, summons, fog, decoys, forgotten lore. */
function startOfTurnUpkeep(state: GameState) {
  const t = state.turn;
  for (const u of Object.values(state.units)) {
    if (u.expires !== undefined && u.expires <= t) { killUnit(state, u); continue; }
    for (const d of [u.attack, u.defense]) for (let i = d.length - 1; i >= 0; i--) if (d[i].until !== undefined && d[i].until! <= t) d.splice(i, 1);
  }
  if (state.fog) state.fog = state.fog.filter(f => f.until > t);
  if (state.watches) state.watches = state.watches.filter(w => w.until > t);
  if (state.decoys) state.decoys = state.decoys.filter(d => d.until > t && !unitAt(state, d.tile));
  for (const p of state.players) {
    if (!p.forgotten?.length) continue;
    for (const f of p.forgotten.filter(f => f.until <= t)) {
      if (!p.known.includes(f.k)) p.known.push(f.k);
      for (const e of state.content.knowledge[f.k].unlocks.effects ?? []) if (!p.globalEffects.includes(e)) p.globalEffects.push(e);
      event(state, 'remember', `${p.name} remembered ${state.content.knowledge[f.k].name}.`, [p.id]);
    }
    p.forgotten = p.forgotten.filter(f => f.until > t);
  }
}

/** Move a unit to its realm's nearest free city tile. False if there is none. */
function teleportHome(state: GameState, u: Unit): boolean {
  const grid = gridOf(state);
  const cities = citiesOf(state, u.owner).filter(c => placeOk(state, u, c.tile)).sort((a, b) => grid.distance(u.tile, a.tile) - grid.distance(u.tile, b.tile) || a.id - b.id);
  if (!cities.length) return false;
  u.tile = cities[0].tile; u.carriedBy = undefined;
  return true;
}

/** Scry: watch the land around the foe city nearest to the tile (the foe's from this fight, if any). */
function addWatch(state: GameState, owner: number, tile: number | undefined, foe: number | undefined, turns: number) {
  if (!fogOn(state)) return;
  const grid = gridOf(state);
  const from = tile ?? citiesOf(state, owner).find(c => c.capital)?.tile ?? citiesOf(state, owner)[0]?.tile ?? unitsOf(state, owner)[0]?.tile ?? 0;
  const foes = Object.values(state.cities).filter(c => c.owner !== owner && (foe === undefined || c.owner === foe));
  const target = foes.sort((a, b) => grid.distance(from, a.tile) - grid.distance(from, b.tile) || a.id - b.id)[0];
  if (!target) return;
  (state.watches ??= []).push({ owner, tile: target.tile, radius: target.radius + 1, until: state.turn + turns });
  revealAround(state, state.players[owner], target.tile, target.radius + 1);
  event(state, 'scry', `${state.players[owner].name} watches the land around ${target.name}.`, [owner], target.tile);
}

function addFog(state: GameState, owner: number, tile: number, radius: number, turns: number) {
  (state.fog ??= []).push({ owner, tile, radius, until: state.turn + turns });
}

/** The cheapest unit type this realm can train that can stand near the tile. */
function summonNear(state: GameState, owner: number, tile: number, turns: number, onTile = false) {
  const p = state.players[owner];
  const types = Object.values(state.content.units).filter(t => t.id !== state.content.settler && canBuildUnit(state, p, t.id)).sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id));
  for (const t of types) {
    const at = freeTileNear(state, tile, { id: -1, owner, domain: t.domain }, 2);
    if (at === undefined || (at === tile && !onTile)) continue;
    const u = spawnUnit(state, owner, t.id, at);
    u.expires = state.turn + turns;
    event(state, 'summon', `${t.name} answered ${p.name}'s call for ${turns} turns.`, [owner], at);
    return;
  }
}

function placeDecoy(state: GameState, owner: number, type: string, tile: number, turns: number) {
  const at = gridOf(state).neighbors(tile).find(t => terrainOk(state, state.content.units[type].domain, t) && !unitAt(state, t) && !cityAt(state, t) && !(state.decoys ?? []).some(d => d.tile === t));
  if (at === undefined) return;
  (state.decoys ??= []).push({ id: -(state.nextId++), owner, type, tile: at, until: state.turn + turns });
}

/** A unit about to die from a lost fight: teleport, sacrifice, split. Returns the fate text, or null if it simply dies. */
function lastRites(state: GameState, lose: Unit, flags: CombatFlags, prevLose: number): string | null {
  if (flags.teleport.has(lose.id) && !lose.teleported) {
    const from = lose.tile;
    if (teleportHome(state, lose)) { lose.teleported = true; return 'vanished and reappeared in a city'; }
    lose.tile = from;
  }
  const grid = gridOf(state);
  if (flags.sacrifice.has(lose.id)) {
    const friend = grid.neighbors(lose.tile).map(n => unitAt(state, n)).find(o => o && o.owner === lose.owner && o.id !== lose.id);
    if (friend) { addFace(friend.attack, { value: lose.attack[bestIndex(lose.attack)].value }); addFace(friend.defense, { value: lose.defense[bestIndex(lose.defense)].value }); }
  }
  if (flags.split.has(lose.id) && !lose.noSplit) {
    const at = freeTileNear(state, prevLose, lose, 2);
    killUnit(state, lose);
    if (at !== undefined) {
      const id = state.nextId++;
      const weak = (d: Die) => d.map(f => ({ value: Math.max(1, f.value - 1), effect: f.effect }));
      state.units[id] = { ...lose, id, tile: at, attack: weak(lose.attack), defense: weak(lose.defense), shield: 0, carriedBy: undefined, startCarrier: undefined, noSplit: true, general: undefined };
      return 'was destroyed, but a weaker copy split away';
    }
    return null;
  }
  return null;
}

/** Passive 'convert' units of the winner next to the fight tile may turn the loser. */
function converts(state: GameState, winOwner: number, tile: number): boolean {
  for (const n of [tile, ...gridOf(state).neighbors(tile)]) {
    const o = unitAt(state, n);
    if (!o || o.owner !== winOwner) continue;
    for (const a of passives(state, o.type, 'convert')) if (a.kind === 'convert' && withRng(state, r => r.chance(a.chance))) return true;
  }
  return false;
}

function foeOf(ctx: Ctx): number | undefined { return ctx.enemy?.owner ?? ctx.enemyCity?.owner ?? ctx.foe; }

function applyToCity(state: GameState, c: City, a: Action) {
  const p = state.players[c.owner];
  switch (a.kind) {
    case 'cityRadius': c.radius = Math.min(4, Math.max(1, c.radius + a.amount)); break;
    case 'cityDefense': addFace(c.defense, { value: a.value }); break;
    case 'ponderBoost': addPonder(state, p, p.ponderTopic, a.amount); break;
    case 'produce': if (p.known.some(k => state.content.knowledge[k].unlocks.resource === a.resource)) p.resources[a.resource] = (p.resources[a.resource] ?? 0) + a.amount; break;
    case 'coastalDefense': c.coastalDefense += a.amount; break;
    case 'beckon': beckon(state, c.owner, c.tile, 2); break;
    case 'reveal': if (a.what === 'tiles') revealAround(state, p, c.tile, c.radius + 3); break;
    case 'flood': case 'drain': {
      const want = a.kind === 'flood';
      const grid = gridOf(state);
      const t = grid.neighbors(c.tile).find(n => isWater(state, n) !== want && !unitAt(state, n) && !cityAt(state, n));
      if (t !== undefined) {
        state.terrain[t] = want ? 'water' : 'plains';
        event(state, 'terrain', `Near ${c.name} the ${want ? 'land sank beneath the water' : 'water drained into new plains'}.`, [], t);
      }
      break;
    }
    case 'fog': addFog(state, c.owner, c.tile, a.radius, a.turns); break;
    case 'heal': if (healthOn(state)) { healCity(state, c, a.amount); const u = unitAt(state, c.tile); if (u && u.owner === c.owner) healUnit(state, u, a.amount); } break;
    case 'summon': summonNear(state, c.owner, c.tile, a.turns); break;
    default: break;
  }
}

function applyToOwner(state: GameState, a: Action, ctx: Ctx) {
  const p = state.players[ctx.player];
  switch (a.kind) {
    case 'produce': if (p.known.some(k => state.content.knowledge[k].unlocks.resource === a.resource)) p.resources[a.resource] = Math.max(0, (p.resources[a.resource] ?? 0) + a.amount); break;
    case 'ponderBoost': addPonder(state, p, p.ponderTopic, a.amount); break;
    case 'rouse': if (monstersOn(state)) {
      const r = (state.roused ??= {});
      r[p.id] = Math.max(r[p.id] ?? 0, state.turn + a.turns);
      event(state, 'roused', `${p.name} roused the monsters: until turn ${r[p.id]} they hunt ${p.name}'s rivals.`, []);
    } break;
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
    case 'stealThought': {
      const f = foeOf(ctx);
      const fp = f !== undefined && f !== ctx.player ? state.players[f] : undefined;
      const st = fp?.ponderTopic ? fp.ponder[fp.ponderTopic] : undefined;
      if (!fp || !st || !p.ponderTopic) break;
      const take = Math.min(a.amount, st.progress);
      if (take <= 0) break;
      st.progress -= take;
      addPonder(state, p, p.ponderTopic, take);
      event(state, 'thought', `${p.name} took ${take} thought from ${fp.name}.`, [p.id, fp.id]);
      break;
    }
    case 'forget': {
      const f = foeOf(ctx);
      const fp = f !== undefined && f !== ctx.player ? state.players[f] : undefined;
      if (!fp) break;
      const opts = fp.known.filter(k => !state.content.knowledge[k].unlocks.resource);
      if (!opts.length) break;
      const k = withRng(state, rr => rr.pick(opts));
      fp.known = fp.known.filter(x => x !== k);
      const effs = state.content.knowledge[k].unlocks.effects ?? [];
      fp.globalEffects = fp.globalEffects.filter(e => !effs.includes(e));
      (fp.forgotten ??= []).push({ k, until: state.turn + a.turns });
      event(state, 'forget', `${fp.name} forgot ${state.content.knowledge[k].name} until turn ${state.turn + a.turns}.`, [fp.id, p.id]);
      break;
    }
    case 'blight': {
      const f = foeOf(ctx);
      const fp = f !== undefined && f !== ctx.player ? state.players[f] : undefined;
      if (!fp) break;
      let lost = 0;
      for (const r of Object.keys(fp.resources).sort()) { const n = Math.min(a.amount, fp.resources[r]); fp.resources[r] -= n; lost += n; }
      if (lost) event(state, 'blight', `${fp.name}'s stores rot: ${lost} resources lost.`, [p.id, fp.id]);
      break;
    }
    case 'channel': if (spellsOn(state)) p.spellReady = {}; break;
    case 'tribute': {
      const f = foeOf(ctx);
      const fp = f !== undefined && f !== ctx.player ? state.players[f] : undefined;
      if (!fp) break;
      const mine = knownResources(state, p).filter(r => (fp.resources[r] ?? 0) > 0).sort((x, y) => (fp.resources[y] ?? 0) - (fp.resources[x] ?? 0) || x.localeCompare(y));
      if (!mine.length) break;
      const res = mine[0], take = Math.min(a.amount, fp.resources[res]);
      fp.resources[res] -= take; p.resources[res] = (p.resources[res] ?? 0) + take;
      event(state, 'tribute', `${p.name} took ${take} ${state.content.resources[res].name} from ${fp.name}.`, [p.id, fp.id]);
      break;
    }
    case 'prolong': {
      if (!diploOn(state, 'peace')) break;
      for (const [o, until] of Object.entries(p.truces)) {
        const longer = Math.min(until + a.turns, state.turn + PEACE_TURNS[1]); // no peace runs more than 20 turns ahead
        if (until <= state.turn || longer <= until) continue;
        p.truces[Number(o)] = longer; state.players[Number(o)].truces[p.id] = longer;
        p.truceCooldown[Number(o)] = Math.max(p.truceCooldown[Number(o)] ?? 0, longer + PEACE_COOLDOWN);
        state.players[Number(o)].truceCooldown[p.id] = p.truceCooldown[Number(o)];
        event(state, 'peace', `The peace between ${p.name} and ${state.players[Number(o)].name} now lasts until turn ${longer}.`, [p.id, Number(o)]);
      }
      break;
    }
    case 'envoy': {
      const f = foeOf(ctx);
      if (!diploOn(state, 'peace') || f === undefined || f === ctx.player || !atWar(state, p.id, f)) break;
      if ((state.deals ?? []).some(d => d.from === p.id && d.to === f && d.peace)) break;
      addDeal(state, { from: p.id, to: f, peace: a.turns, give: {}, take: {} });
      event(state, 'offer', `${p.name}'s envoy offers ${state.players[f].name} peace for ${a.turns} turns.`, [p.id, f]);
      break;
    }
    case 'barter': {
      if (!diploOn(state, 'trade')) break;
      const known = knownResources(state, p).sort();
      if (known.length < 2) break;
      const rich = [...known].sort((x, y) => (p.resources[y] ?? 0) - (p.resources[x] ?? 0) || x.localeCompare(y))[0];
      const poor = [...known].sort((x, y) => (p.resources[x] ?? 0) - (p.resources[y] ?? 0) || x.localeCompare(y))[0];
      const n = Math.min(a.amount, Math.floor(((p.resources[rich] ?? 0) - (p.resources[poor] ?? 0)) / 2));
      if (rich === poor || n <= 0) break;
      p.resources[rich] -= n; p.resources[poor] = (p.resources[poor] ?? 0) + n;
      event(state, 'barter', `${p.name} bartered ${n} ${state.content.resources[rich].name} for ${n} ${state.content.resources[poor].name}.`, [p.id]);
      break;
    }
    case 'stealLore': {
      const f = foeOf(ctx);
      if (!diploOn(state, 'lore') || f === undefined || f === ctx.player) break;
      const kid = state.players[f].known.filter(k => !p.known.includes(k) && (!strictOrderOn(state) || requirementsKnown(state, p, state.content.knowledge[k]))).sort((x, y) => state.content.knowledge[x].tier - state.content.knowledge[y].tier || x.localeCompare(y))[0];
      if (!kid) break;
      grantKnowledge(state, p, kid, `deal:${f}`);
      event(state, 'stealLore', `${p.name} learned ${state.content.knowledge[kid].name} from ${state.players[f].name}.`, [p.id, f]);
      break;
    }
    case 'hasten': if (seasonsOn(state)) {
      state.seasonShift = (state.seasonShift ?? 0) + a.amount;
      event(state, 'season', `${p.name} hastened the seasons: it is ${currentSeason(state)} now.`, [], undefined, { season: currentSeason(state) });
    } break;
    case 'zeal': if (cultureOn(state)) p.culture = (p.culture ?? 0) + a.amount; break;
    case 'tutor': tutor(state, p, a.stat, a.amount); break;
    case 'sway': if (civicsOn(state)) shiftAxis(state, p, a.axis, a.pole === 0 ? -a.amount : a.amount); break;
    case 'plunder': if (goldOn(state)) p.gold = (p.gold ?? 0) + a.amount; break;
    case 'acclaim': if (winOn(state, 'winScore')) p.acclaim = (p.acclaim ?? 0) + a.amount; break;
    case 'eureka': eureka(state, p, a.tier); break;
    case 'scry': addWatch(state, ctx.player, ctxTile(state, ctx), foeOf(ctx), a.turns); break;
    case 'spoil': {
      const f = foeOf(ctx);
      const fp = f !== undefined && f !== ctx.player ? state.players[f] : undefined;
      if (!fp || !fp.alive) break;
      const until = state.turn + a.turns;
      (fp.foodMods ??= []).push({ amount: -a.amount, until, source: `Spoiled by ${p.name}` });
      event(state, 'spoil', `${p.name} spoiled ${a.amount} of ${fp.name}'s Food until turn ${until}.`, [p.id, fp.id]);
      break;
    }
    case 'predict': p.foresightUntil = Math.max(p.foresightUntil ?? 0, state.turn + a.turns); break;
    case 'inspire': p.ponderMods.push({ amount: state.settings.cityPonderPower, until: state.turn + a.turns, source: 'Inspiration' }); break;
    default: break;
  }
}

function applyEffect(state: GameState, eff: Effect, ctx: Ctx) {
  const a = eff.action;
  const sub: Ctx = { ...ctx, depth: ctx.depth + 1 };
  if (a.kind === 'ponderPower') {
    // always lands on the owner of the effect, whatever the target
    const p = state.players[ctx.player];
    p.ponderMods.push({ amount: a.amount, until: a.turns > 0 ? state.turn + a.turns : 0, source: eff.name || 'an effect' });
    return;
  }
  if (a.kind === 'harvest') {
    // passive harvest is read live by foodBreakdown; triggered harvest lands on the owner for a while
    if (eff.trigger === 'passive') return;
    const p = state.players[ctx.player];
    (p.foodMods ??= []).push({ amount: a.amount, until: a.turns > 0 ? state.turn + a.turns : 0, source: eff.name || 'a harvest' });
    return;
  }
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
export function revealAround(state: GameState, p: PlayerState, tile: number, r: number) {
  for (const t of gridOf(state).within(tile, r)) p.explored[t] = true;
}
function seeFace(state: GameState, p: PlayerState, u: Unit, die: 'attack' | 'defense', index: number) {
  const s = (p.seenFaces[u.type] ??= { attack: [], defense: [] });
  // One Power die: a face seen is seen on both (they are the same die)
  for (const d of onePowerOn(state) ? ['attack', 'defense'] as const : [die]) if (!s[d].includes(index)) s[d].push(index);
}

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
function ponderCandidates(state: GameState, p: PlayerState, topic: Topic): { id: string; w: number; tier: number }[] {
  const c = state.content;
  const knownSet = new Set(p.known);
  const cands: { id: string; w: number; tier: number }[] = [];
  for (const k of Object.values(c.knowledge)) {
    if (knownSet.has(k.id) || !inLane(k) || k.partOf) continue; // a bundle's member comes only with its bundle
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
function rollPonder(state: GameState, p: PlayerState, topic: Topic): { result: string; threshold: number } {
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
const needsCache = new WeakMap<object, Map<string, string[]>>();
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
function needsOne(c: Content, kid: string, strict: boolean, nbhd: boolean): string[] {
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

function ownsTechSubject(state: GameState, p: PlayerState, s: { unit?: string; building?: string; resource?: string; spell?: string }) {
  const c = state.content;
  if (s.unit) return s.unit === c.settler || isBasicUnit(state, s.unit) || p.known.some(k => c.knowledge[k].unlocks.unit === s.unit);
  if (s.building) return p.known.some(k => c.knowledge[k].unlocks.building === s.building);
  if (s.spell) return p.known.some(k => c.knowledge[k].unlocks.spell === s.spell);
  if (s.resource === 'food') return true; // Food: everyone has it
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
  return unitId === c.settler || isBasicUnit(state, unitId) || (!!c.units[unitId]?.canWork && workersOn(state)) || p.known.some(k => c.knowledge[k].unlocks.unit === unitId);
}
export function canBuildBuilding(state: GameState, p: PlayerState, bId: string) {
  return p.known.some(k => state.content.knowledge[k].unlocks.building === bId);
}
export function knownResources(state: GameState, p: PlayerState): string[] {
  return p.known.map(k => state.content.knowledge[k].unlocks.resource).filter((x): x is string => !!x);
}

export function grantKnowledge(state: GameState, p: PlayerState, kid: string, topic: Topic) {
  const k = state.content.knowledge[kid];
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
}
/** A bundle's member, learned along with its bundle. */
function grantMember(state: GameState, p: PlayerState, kid: string, topic: Topic) {
  const k = state.content.knowledge[kid];
  if (p.known.includes(kid)) return;
  p.known.push(kid);
  p.found[kid] = { from: topic, turn: state.turn };
  if (k.unlocks.resource) p.resources[k.unlocks.resource] ??= 0;
  if (k.unlocks.effects) for (const e of k.unlocks.effects) if (!p.globalEffects.includes(e)) p.globalEffects.push(e);
  if (k.unlocks.unit && !p.seenUnitTypes.includes(k.unlocks.unit)) p.seenUnitTypes.push(k.unlocks.unit);
  if (k.unlocks.unit) { const u = state.content.units[k.unlocks.unit]; p.seenFaces[u.id] = { attack: u.attack.map((_, i) => i), defense: u.defense.map((_, i) => i) }; }
}

function dieName(d: 'attack' | 'defense') { return d === 'attack' ? 'Attack' : 'Defense'; }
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

function grantTech(state: GameState, p: PlayerState, topic: Topic, level: number) {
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

function completePonder(state: GameState, p: PlayerState, topic: Topic) {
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

// ---------------------------------------------------------------- Global Effects: the spellbook (optional)

export const spellsOn = (state: GameState) => mechanicOn(state, 'spells') && !!state.content.spells;
/** Spells this realm knows. */
export function knownSpells(state: GameState, p: PlayerState): string[] {
  return p.known.map(k => state.content.knowledge[k].unlocks.spell).filter((x): x is string => !!x);
}
const NO_MODS: SpellMods = { power: 0, cheaper: 0, radius: 0, quicker: 0 };
/** A spell as this realm casts it: refined power, cost, reach and cooldown. */
export function spellFor(state: GameState, p: PlayerState, id: string): { action: Action; cost: Record<string, number>; radius: number; cooldown: number } {
  const sp = state.content.spells![id], m = p.spellMods?.[id] ?? NO_MODS;
  let attune = 0;
  for (const e of FOOD_PASSIVE(state, p.globalEffects, 'attune')) if (e.action.kind === 'attune') attune += e.action.amount;
  const cost = Object.fromEntries(Object.entries(sp.cost).map(([r, n]) => [r, Math.max(1, Math.round(n * Math.pow(0.75, m.cheaper)) - attune)]));
  const a = { ...sp.action } as Action & Record<string, unknown>;
  // power: every number the verb works with grows (a bolt grows by 2)
  for (const k of ['amount', 'value', 'turns', 'power'] as const) if (typeof a[k] === 'number') a[k] = (a[k] as number) + m.power * (k === 'power' ? 2 : 1);
  if (a.kind === 'addFace') a.value = Math.min(MAX_FACE, a.value);
  return { action: a as Action, cost, radius: sp.radius + m.radius, cooldown: Math.max(1, sp.cooldown - m.quicker) };
}
/** Why this cast can't happen now ('' when it can). */
export function castProblem(state: GameState, p: PlayerState, c: SpellCast, vis?: Set<number>): string {
  const sp = state.content.spells?.[c.spell];
  if (!sp || !knownSpells(state, p).includes(c.spell)) return 'unknown spell';
  if ((p.spellReady?.[c.spell] ?? 0) > state.turn) return `ready on turn ${p.spellReady![c.spell]}`;
  const f = spellFor(state, p, c.spell);
  for (const [r, n] of Object.entries(f.cost)) if ((p.resources[r] ?? 0) < n) return `needs ${n} ${state.content.resources[r]?.name ?? r}`;
  if (sp.target === 'realm' || sp.target === 'army') return '';
  if (c.tile === undefined) return 'needs a target';
  if (!(vis ?? visibleTiles(state, p.id)).has(c.tile)) return 'you cannot see there';
  const u = unitAt(state, c.tile), city = cityAt(state, c.tile);
  if (sp.target === 'foeUnit' && !(u && u.owner !== p.id && atWar(state, p.id, u.owner))) return 'needs a foe\'s unit';
  if (sp.target === 'ownUnit' && !(u && u.owner === p.id)) return 'needs one of your units';
  if (sp.target === 'foeCity' && !(city && city.owner !== p.id && atWar(state, p.id, city.owner))) return 'needs a foe\'s city';
  if (sp.target === 'tile' && sp.action.kind === 'summon' && city && city.owner !== p.id) return 'not in a foe\'s city';
  return '';
}
/** Cast the spells in this realm's orders (in order; each spell once a turn). */
function castSpells(state: GameState, pid: number, casts: SpellCast[]) {
  const p = state.players[pid];
  const vis = visibleTiles(state, pid);
  const done = new Set<string>();
  for (const c of casts.slice(0, 8)) {
    if (done.has(c.spell) || castProblem(state, p, c, vis)) continue;
    done.add(c.spell);
    const sp = state.content.spells![c.spell], f = spellFor(state, p, c.spell);
    for (const [r, n] of Object.entries(f.cost)) p.resources[r] -= n;
    (p.spellReady ??= {})[c.spell] = state.turn + f.cooldown;
    event(state, 'spell', `${p.name} cast ${sp.name}.`, [], c.tile);
    const ctx: Ctx = { player: pid, depth: 1, tile: c.tile };
    const grid = gridOf(state);
    const around = c.tile === undefined ? [] : [c.tile, ...grid.within(c.tile, f.radius).filter(t => t !== c.tile)];
    switch (sp.target) {
      case 'foeUnit': for (const t of around) { const u = unitAt(state, t); if (u && u.owner !== pid && atWar(state, pid, u.owner)) applyToUnit(state, u, f.action, { ...ctx, foe: u.owner }); } break;
      case 'ownUnit': for (const t of around) { const u = unitAt(state, t); if (u && u.owner === pid) applyToUnit(state, u, f.action, ctx); } break;
      case 'army': for (const u of unitsOf(state, pid)) applyToUnit(state, u, f.action, ctx); break;
      case 'foeCity': { const city = cityAt(state, c.tile!)!; applyToOwner(state, f.action, { ...ctx, enemyCity: city, foe: city.owner }); break; }
      case 'realm':
        if (f.action.kind === 'harvest') (p.foodMods ??= []).push({ amount: f.action.amount, until: state.turn + Math.max(1, f.action.turns), source: sp.name });
        else applyToOwner(state, f.action, ctx);
        break;
      case 'tile': {
        const a = f.action;
        if (a.kind === 'summon') summonNear(state, pid, c.tile!, a.turns, true);
        else if (a.kind === 'fog') addFog(state, pid, c.tile!, a.radius + f.radius, a.turns);
        else if (a.kind === 'razeTerrain') { if (!isWater(state, c.tile!) && !cityAt(state, c.tile!)) state.terrain[c.tile!] = a.to; }
        else if (a.kind === 'reveal') revealAround(state, p, c.tile!, 2 + f.radius);
        break;
      }
    }
  }
}
/** A spell refinement learned: power, cost, reach or cooldown. */
function refineSpell(state: GameState, p: PlayerState, spell: string, what: keyof SpellMods) {
  const m = ((p.spellMods ??= {})[spell] ??= { ...NO_MODS });
  m[what] += 1;
}

// ---------------------------------------------------------------- visible tree and Science (optional)

export const openTreeOn = (state: GameState) => mechanicOn(state, 'openTree');
export const scienceOn = (state: GameState) => mechanicOn(state, 'science');

/** The discovery that unlocks a unit or building. */
function unlockerOf(state: GameState, key: 'unit' | 'building' | 'resource' | 'spell', id: string): string | undefined {
  const k = Object.values(state.content.knowledge).find(x => x.unlocks[key] === id);
  return k?.partOf ?? k?.id;
}
/** Science aims straight at what it wants (no dead ends, no luck), so each step costs more than a ponder. */
export const SCIENCE_FACTOR = 1.8;
/** Civ 5 tech tree (with Science): Civ 5's tech costs by era, as a multiple of the first era's (Ancient 1 … Information 91) */
export const CIV_ERA_COST = [1, 3.2, 8.8, 17, 29, 43, 62, 91];
export const CIV_CAPITAL_SCIENCE = 3;
export const civTechOn = (state: GameState) => mechanicOn(state, 'civTech');
const civPrereqCache = new WeakMap<object, Map<string, string[]>>();
/**
 * Civ 5 tech tree: a discovery needs every one of its discoveries of an earlier tier (as Civ 5 techs need all their
 * prerequisites); one that names none needs the first discovery of the tier before (its own links first).
 */
export function civPrereqs(state: GameState, id: string): string[] {
  const c = state.content;
  let cache = civPrereqCache.get(c);
  if (!cache) civPrereqCache.set(c, cache = new Map());
  const hit = cache.get(id);
  if (hit) return hit;
  const lead = (x: string) => c.knowledge[x]?.partOf ?? x;
  const k = c.knowledge[lead(id)];
  const group = [k, ...(k.bundle ?? []).map(m => c.knowledge[m]).filter(Boolean)];
  const out = new Set<string>();
  for (const g of group) for (const src of g.sources) {
    if (!src.startsWith('knowledge:')) continue;
    const n = c.knowledge[src.slice(10)];
    // Civ 5 tech tree: a tech's prerequisites are just what leads to it (in its own era too)
    if (n && (k.col !== undefined ? lead(n.id) !== k.id : n.tier < k.tier) && n.tree === k.tree) out.add(lead(n.id));
  }
  if (!out.size && k.tier > 1) {
    const prev = Object.values(c.knowledge).filter(x => x.tier === k.tier - 1 && x.tree === k.tree && !x.partOf);
    const pick = prev.find(x => k.related.includes(x.id)) ?? prev.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))[0];
    if (pick) out.add(pick.id);
  }
  const res = [...out];
  cache.set(id, res);
  return res;
}
/** Civ 5 tech tree: a tier's cost, its era's share of the Civ 5 cost curve (tier 1 costs what it always did). */
export function civTierCost(state: GameState, tier: number): number {
  const depth = Math.max(1, state.content.tree?.depth ?? 8);
  const era = depth === 1 ? 0 : (tier - 1) * 7 / (depth - 1);
  const lo = Math.floor(Math.min(7, Math.max(0, era))), hi = Math.min(7, lo + 1), f = era - lo;
  return TIER_COST[1] * (CIV_ERA_COST[lo] * (1 - f) + CIV_ERA_COST[hi] * f);
}
/** Research a discovery costs (tier cost, less any mentors for related discoveries). Refinements: `tech:topic:level`. */
export function researchCost(state: GameState, p: PlayerState, id: string): number {
  const wide = wideFactor(state, p.id);
  if (id.startsWith('tech:')) return Math.round(TIER_COST[Math.min(4, 1 + Number(id.split(':').pop()))] * SCIENCE_FACTOR * wide * paceMul(state));
  const k = state.content.knowledge[id];
  const own = state.content.knowledge[k.partOf ?? id]?.cost;
  let cost = Math.round((own !== undefined ? own : civTechOn(state) ? civTierCost(state, k.tier) : TIER_COST[k.tier]) * SCIENCE_FACTOR * wide * paceMul(state));
  if (k.related.some(r => p.known.includes(r))) for (const e of FOOD_PASSIVE(state, p.globalEffects, 'mentor')) if (e.action.kind === 'mentor') cost -= e.action.amount;
  return Math.max(2, cost);
}
/** Is one of a discovery's sources open to this realm? Land always is; a discovery, unit or building needs knowing it. */
function sourceOpen(state: GameState, p: PlayerState, topic: Topic): boolean {
  const [kind, id] = topic.split(':');
  if (kind === 'terrain' || topic === 'everything') return true;
  if (kind === 'knowledge') return p.known.includes(id);
  if (kind === 'unit') return canBuildUnit(state, p, id);
  if (kind === 'building') return canBuildBuilding(state, p, id);
  if (kind === 'spell') return knownSpells(state, p).includes(id);
  return false;
}
/** Can this discovery be researched right now? */
export function researchable(state: GameState, p: PlayerState, id: string): boolean {
  if (id.startsWith('tech:')) return refinements(state, p).includes(id);
  const k = state.content.knowledge[id];
  if (!k || p.known.includes(id) || !inLane(k) || k.partOf) return false;
  if (civTechOn(state) && !civPrereqs(state, id).every(n => p.known.includes(n))) return false;
  // Civ 5 tech tree: no tier gate (the prerequisites are the gate)
  return (k.col !== undefined || (tierAllowed(p, k.tier) && requirementsKnown(state, p, k))) && k.sources.some(t => sourceOpen(state, p, t));
}
/** Refinements open to research: the next level of every topic whose subject the realm has. */
export function refinements(state: GameState, p: PlayerState): string[] {
  const out: string[] = [];
  // Civ 5 tech tree: discoveries only, no refinements
  if (civTechOn(state)) return out;
  for (const topic of Object.keys(state.content.techs).sort()) {
    const lvl = p.techLevels[topic] ?? 0;
    const t = techFor(state.content, topic, lvl);
    if (t && techLane(state, topic) === LANE && ownsTechSubject(state, p, t.subject)) out.push(`tech:${topic}:${lvl}`);
  }
  return out;
}
/**
 * The steps to a goal: every discovery still missing on the cheapest way there, prerequisites first, the goal last.
 * null if there is no way (or the goal is already known).
 */
function researchPlanner(state: GameState, p: PlayerState, keepFailures: boolean) {
  const c = state.content;
  const memo = new Map<string, string[] | null>(), civTech = civTechOn(state);
  // a branch cut short by a loop back to a step still being planned says nothing about the step on its own: such results are not kept
  let cuts = 0;
  const plan = (id: string, stack: Set<string>): string[] | null => {
    if (p.known.includes(id)) return [];
    // a bundle's member is reached through its bundle
    const lead = c.knowledge[id]?.partOf;
    if (lead) return plan(lead, stack);
    // a step in another tree can't be researched from this one
    if (!inLane(c.knowledge[id])) return null;
    if (memo.has(id)) return memo.get(id)!;
    if (stack.has(id)) { cuts++; return null; }
    stack.add(id);
    const cutsBefore = cuts;
    const k = c.knowledge[id];
    const parts: string[][] = [];
    // what it needs (the resources a unit or building is made of; with Learn in order, all its effect names) comes first
    let ok = true;
    // (Civ 5 tech tree: a tech needs only its prerequisites; what its units are made of is the units' own business)
    if (k.col === undefined) for (const n of knowledgeNeeds(state, id)) { const pl = plan(n, stack); if (!pl) { ok = false; break; } parts.push(pl); }
    // Civ 5 tech tree: every prerequisite first
    if (ok && civTech) for (const n of civPrereqs(state, id)) { const pl = plan(n, stack); if (!pl) { ok = false; break; } parts.push(pl); }
    // then the cheapest open source (Civ 5 tech tree: only through earlier eras, the way its prerequisites run)
    const down = (n: string | undefined) => !n || (civTech && (k.col !== undefined ? (c.knowledge[n]?.col ?? 0) >= k.col : (c.knowledge[n]?.tier ?? 0) >= k.tier)) ? null : plan(n, stack);
    let best: string[] | null = null;
    if (ok) for (const t of k.sources) {
      const [kind, sid] = t.split(':');
      const via = kind === 'terrain' || t === 'everything' ? [] : kind === 'knowledge' ? down(sid)
        : kind === 'unit' ? (sid === c.settler || isBasicUnit(state, sid) ? [] : down(unlockerOf(state, 'unit', sid)))
        : kind === 'building' ? down(unlockerOf(state, 'building', sid))
        : kind === 'spell' ? down(unlockerOf(state, 'spell', sid)) : null;
      if (via && (!best || cost(via) < cost(best))) best = via;
    }
    stack.delete(id);
    const out = ok && best ? [...new Set([...parts.flat(), ...best, id])] : null;
    if ((out || keepFailures) && (!civTech || cuts === cutsBefore)) memo.set(id, out);
    return out;
  };
  const cost = (ids: string[]) => ids.reduce((s, id) => s + TIER_COST[c.knowledge[id].tier], 0);
  return (id: string) => plan(id, new Set());
}
export function researchPath(state: GameState, p: PlayerState, target: string): string[] | null {
  if (!target) return null;
  if (target.startsWith('tech:')) return researchable(state, p, target) ? [target] : null;
  return researchPlanner(state, p, true)(target);
}
/** Science: the way to every discovery not yet known, planned together (a shared plan of what is reachable). */
export function researchPaths(state: GameState, p: PlayerState): Map<string, string[] | null> {
  const plan = researchPlanner(state, p, false);
  const out = new Map<string, string[] | null>();
  for (const id of Object.keys(state.content.knowledge)) if (!p.known.includes(id) && inLane(state.content.knowledge[id]) && !state.content.knowledge[id].partOf) out.set(id, plan(id));
  return out;
}
/** What the research works on now: the first open step toward the goal, or (while a tier is still closed) the cheapest open discovery. */
/** Science: every step research will take to reach the goal, in order, as things stand (with what fills the wait for a closed tier). */
export function researchRoute(state: GameState, p: PlayerState, goal: string): string[] {
  if (!goal || goal.startsWith('tech:')) return researchPath(state, p, goal) ?? [];
  const sim = { ...p, known: [...p.known], research: { target: goal, progress: 0 } } as PlayerState;
  const out: string[] = [];
  for (let i = 0; i < 80 && !sim.known.includes(goal); i++) {
    const s = researchStep(state, sim);
    if (!s || s.startsWith('tech:') || sim.known.includes(s)) break;
    out.push(s); sim.known.push(s);
  }
  return out;
}
export function researchStep(state: GameState, p: PlayerState): string | undefined {
  const goal = p.research?.target;
  if (!goal) return undefined;
  const path = researchPath(state, p, goal);
  if (!path) return undefined;
  const open = path.find(id => researchable(state, p, id));
  if (open) return open;
  // a higher tier opens after enough discoveries: learn the cheapest open one meanwhile
  const filler = Object.keys(state.content.knowledge).filter(id => researchable(state, p, id))
    .sort((a, b) => researchCost(state, p, a) - researchCost(state, p, b) || a.localeCompare(b));
  return filler[0];
}
/** End of a round, Science: research gathered goes into the current step; a finished step is learned at once. */
function advanceResearch(state: GameState, p: PlayerState) {
  const r = (p.research ??= { target: '', progress: 0 });
  if (r.target && !r.target.startsWith('tech:') && p.known.includes(r.target)) r.target = '';
  if (r.target && !researchPath(state, p, r.target)) r.target = '';
  for (let n = 0; n < 6; n++) {
    const step = researchStep(state, p);
    if (!step) break;
    const cost = researchCost(state, p, step);
    if (r.progress < cost) break;
    r.progress -= cost;
    learn(state, p, step);
    if (step === r.target) { r.target = ''; break; }
  }
}
function learn(state: GameState, p: PlayerState, id: string) {
  if (id.startsWith('tech:')) { const parts = id.split(':'); grantTech(state, p, parts.slice(1, -1).join(':'), Number(parts[parts.length - 1])); }
  else grantKnowledge(state, p, id, 'science');
  fire(state, 'ponderComplete', { player: p.id, depth: 0 });
}
/** eureka: finish the current step at once (if it is of this tier or lower), else push it on. */
function eureka(state: GameState, p: PlayerState, tier: number) {
  if (!scienceOn(state)) return;
  const step = researchStep(state, p);
  if (!step) return;
  const t = step.startsWith('tech:') ? Math.min(4, 1 + Number(step.split(':').pop())) : state.content.knowledge[step].tier;
  if (t <= tier) { learn(state, p, step); if (p.research?.target === step) p.research.target = ''; }
  else (p.research ??= { target: '', progress: 0 }).progress += TIER_COST[tier] * paceMul(state);
}

// ---------------------------------------------------------------- unit placement helpers

/** Can this unit stand here (terrain, other units, foreign cities)? */
function placeOk(state: GameState, u: { id: number; owner: number; domain: Domain }, t: number): boolean {
  if (!terrainOk(state, u.domain, t)) return false;
  const o = unitAt(state, t);
  if (o && o.id !== u.id) return false;
  const c = cityAt(state, t);
  return !c || c.owner === u.owner;
}

function freeTileNear(state: GameState, from: number, u: { id: number; owner: number; domain: Domain }, maxR = 4): number | undefined {
  const grid = gridOf(state);
  for (let r = 0; r <= maxR; r++) for (const t of grid.within(from, r)) if (grid.distance(from, t) === r && placeOk(state, u, t)) return t;
  return undefined;
}

function embark(u: Unit, carrier: Unit) { u.carriedBy = carrier.id; u.tile = carrier.tile; }

/** Return a unit to where it started the turn (or its carrier), else the nearest free tile. */
function bounce(state: GameState, u: Unit, prev?: number) {
  if (u.startCarrier !== undefined) {
    const car = state.units[u.startCarrier];
    if (car && car.owner === u.owner && (u.carriedBy === car.id || carrySpace(state, car) > 0)) { embark(u, car); return; }
  }
  u.carriedBy = undefined;
  // Moves at once: an attacker that doesn't take the tile stays where it struck from (as in Civ 5)
  if (prev !== undefined && instantMovesOn(state) && placeOk(state, u, prev)) { u.tile = prev; return; }
  for (const t of [u.startTile, prev].filter((x): x is number => x !== undefined)) if (placeOk(state, u, t)) { u.tile = t; return; }
  const t = freeTileNear(state, u.startTile, u);
  if (t !== undefined) { u.tile = t; return; }
  if (!terrainOk(state, u.domain, u.tile)) killUnit(state, u); // nowhere to stand
}

function pushAway(state: GameState, u: Unit, from?: number) {
  const grid = gridOf(state);
  const opts = grid.neighbors(u.tile).filter(t => terrainOk(state, u.domain, t) && !unitAt(state, t) && !cityAt(state, t));
  opts.sort((a, b) => (from !== undefined ? grid.distance(from, b) - grid.distance(from, a) : 0) || a - b);
  if (opts.length) u.tile = opts[0];
}

// ---------------------------------------------------------------- health battles (optional, turn by turn only)

export const healthOn = (state: GameState) => mechanicOn(state, 'health');
export function maxHp(state: GameState, u: Unit | { type: string }): number {
  let hp = UNIT_HP;
  for (const a of passives(state, u.type, 'toughness')) if (a.kind === 'toughness') hp += a.amount;
  return civCombatOn(state) ? Math.round(hp * CIV_HP_SCALE) : hp;
}
// ---------------------------------------------------------------- Strength battles (optional, with Health)
// Units have 100 health and cities 200 (the health pools scale by 12.5). In a fight each side's strength is the mean
// of its die plus whatever its rolled modifiers add, less up to a third for its wounds. With R the stronger side's
// strength over the weaker's, the stronger deals (24 to 36) × (((R + 3) / 4)^4 + 1) / 2 and the weaker the same
// base divided by that factor. Both sides take their damage in melee; a shot (or a bombardment) is not answered.
export const civCombatOn = (state: GameState) => mechanicOn(state, 'civCombat');
export const CIV_HP_SCALE = 12.5, CIV_CITY_HP = 200;
const ratioFactor = (r: number) => (Math.pow((r + 3) / 4, 4) + 1) / 2;
/** Strength battles: the damage each side deals, from the two strengths. */
export function civDamage(state: GameState, sa: number, sd: number): { toDef: number; toAtt: number } {
  const a = Math.max(0.1, sa), d = Math.max(0.1, sd), r = a >= d ? a / d : d / a, f = ratioFactor(r);
  const base = () => 24 + withRng(state, x => x.int(13));
  const toDef = Math.round(a >= d ? base() * f : base() / f), toAtt = Math.round(a >= d ? base() / f : base() * f);
  return { toDef, toAtt };
}
/** A combatant's strength: its die's mean, what this fight's modifiers add, less up to a third for wounds. */
function civStrength(state: GameState, u: Unit, die: Die, r: Roll): number {
  const wounded = 1 - (1 - unitHp(state, u) / maxHp(state, u)) / 3;
  // Embarking: out on the water a land unit defends at a third of its strength
  return Math.max(0.5, (dieMean(die) + (r.value - r.face.value)) * wounded * (embarked(state, u) ? 1 / 3 : 1));
}
// ---------------------------------------------------------------- battle modifiers (optional, as in Civ 5)
// Shares of strength: +25% defending on rough ground, +10% attacking for each other friendly unit beside the target,
// +25% (+50% after two rounds) for a unit dug in. With Strength battles they multiply a side's strength; with dice
// they multiply its roll. Each is its own option; with all of them off, battles are as before.
export const terrainDefenseOn = (state: GameState) => mechanicOn(state, 'terrainDefense');
export const flankingOn = (state: GameState) => mechanicOn(state, 'flanking');
export const fortifyingOn = (state: GameState) => mechanicOn(state, 'fortifying');
/** Terrain defence: hills, forest and jungle (not a city: its walls are its own) */
export function roughGround(state: GameState, t: number): boolean {
  const k = state.land?.[t];
  if (k) return k === 'hills' || k === 'forest' || k === 'jungle';
  return state.terrain[t] === 'hills' || state.terrain[t] === 'forest';
}
/** Fortifying: whether a unit can dig in (land units; mounted units of the Civ 5 roster cannot, as in Civ 5) */
export function canFortify(state: GameState, u: Unit): boolean {
  const d = state.content.units[u.type];
  return fortifyingOn(state) && !!d && u.domain !== 'water' && !d.monster && !d.canFound && !d.canWork && d.civ?.cls !== 'mounted';
}
export type { BattleMod };
/** The battle modifiers of one side: `role` is what it does in this fight, `at` the tile of its foe (attacking). Each mechanic lends its own (see the hooks at the end). */
export function battleMods(state: GameState, u: Unit, role: 'attack' | 'defense', opts: { at?: number; melee?: boolean; shot?: boolean } = {}): BattleMod {
  return sumBattleMods(state, u, { role, ...opts });
}
/** Fortifying: a unit that moved or attacked does not dig in this round */
function acted(state: GameState, u: Unit) { if (fortifyingOn(state)) u.acted = true; }
// ---------------------------------------------------------------- experience and promotions (optional, as in Civ 5)
export const promotionsOn = (state: GameState) => mechanicOn(state, 'promotions');
/** Promotions: what each promotion does (shares of strength), as in Civ 5 (own selection) */
export const PROMOTIONS: Record<string, { name: string; text: string; needs?: string; ranged?: boolean; melee?: boolean; health?: boolean }> = {
  shock1: { name: 'Shock I', text: '+15% fighting in open ground', melee: true },
  shock2: { name: 'Shock II', text: '+15% more in open ground', needs: 'shock1', melee: true },
  shock3: { name: 'Shock III', text: '+15% more in open ground', needs: 'shock2', melee: true },
  drill1: { name: 'Drill I', text: '+15% fighting on rough ground (hills, forest, jungle)', melee: true },
  drill2: { name: 'Drill II', text: '+15% more on rough ground', needs: 'drill1', melee: true },
  drill3: { name: 'Drill III', text: '+15% more on rough ground', needs: 'drill2', melee: true },
  accuracy1: { name: 'Accuracy I', text: '+15% shooting at foes in open ground', ranged: true },
  accuracy2: { name: 'Accuracy II', text: '+15% more against open ground', needs: 'accuracy1', ranged: true },
  accuracy3: { name: 'Accuracy III', text: '+15% more against open ground', needs: 'accuracy2', ranged: true },
  barrage1: { name: 'Barrage I', text: '+15% shooting at foes on rough ground', ranged: true },
  barrage2: { name: 'Barrage II', text: '+15% more against rough ground', needs: 'barrage1', ranged: true },
  barrage3: { name: 'Barrage III', text: '+15% more against rough ground', needs: 'barrage2', ranged: true },
  cover1: { name: 'Cover I', text: '+33% defending against shots' },
  cover2: { name: 'Cover II', text: '+33% more against shots', needs: 'cover1' },
  heal: { name: 'Instant heal', text: 'heals 50 health at once (can be taken again)', health: true },
};
/** Promotions: experience a unit needs for its next promotion (10, 30, 60, 100, ...: 10 more each time) */
export function nextPromotionAt(u: Unit): number { const n = (u.promos?.length ?? 0) + 1; return 5 * n * (n + 1); }
export function promotionReady(state: GameState, u: Unit): boolean { return promotionsOn(state) && (u.xp ?? 0) >= nextPromotionAt(u); }
/** the promotions a unit could take now */
export function promotionChoices(state: GameState, u: Unit): string[] {
  if (!promotionReady(state, u)) return [];
  const shooter = unitRange(state, u) > 0;
  return Object.entries(PROMOTIONS).filter(([id, d]) => (id === 'heal' || !u.promos?.includes(id)) && (!d.needs || u.promos?.includes(d.needs)) && (!d.ranged || shooter) && (!d.melee || !shooter) && (!d.health || healthOn(state))).map(([id]) => id);
}
export function promoteUnit(state: GameState, pid: number, unitId: number, promo: string): boolean {
  const u = state.units[unitId];
  if (!u || u.owner !== pid || !promotionChoices(state, u).includes(promo)) return false;
  (u.promos ??= []).push(promo);
  if (promo === 'heal') healUnit(state, u, civCombatOn(state) ? 50 : Math.ceil(maxHp(state, u) / 2));
  event(state, 'promotion', `${state.content.units[u.type].name} was promoted: ${PROMOTIONS[promo].name} (${PROMOTIONS[promo].text}).`, [u.owner], u.tile);
  return true;
}
/** Promotions: experience from a fight (5 attacking face to face, 4 defending, 2 for a shot either way); at most 30 from monsters */
function gainXp(state: GameState, u: Unit | undefined, n: number, foe?: Unit) {
  if (!u || isMonster(state, u)) return;
  // Great Generals: the same experience counts toward the realm's next general (none from monsters)
  if (generalsOn(state) && !(foe && isMonster(state, foe))) generalPoints(state, u, n);
  if (!promotionsOn(state)) return;
  const cur = u.xp ?? 0;
  u.xp = foe && isMonster(state, foe) ? Math.max(cur, Math.min(30, cur + n)) : cur + n;
}
// ---------------------------------------------------------------- Great Generals (optional, as in Civ 5)
export const generalsOn = (state: GameState) => mechanicOn(state, 'generals');
export const GENERAL_RADIUS = 2, GENERAL_BONUS = 0.15;
/** Great Generals: points a realm needs for its next general (50, then 100 more, then 150 more...) */
export const generalCost = (born: number) => 50 * (born + 1);
function generalPoints(state: GameState, u: Unit, n: number) {
  const p = state.players[u.owner];
  if (!p || p.wild) return;
  const g = (p.generals ??= { points: 0, born: 0 });
  g.points += n;
  if (g.points < generalCost(g.born)) return;
  g.points -= generalCost(g.born); g.born += 1;
  // the general joins the unit that earned it (or, if it already has one, the realm's most seasoned fighter without one)
  const host = !u.general && state.units[u.id] ? u : unitsOf(state, p.id).filter(x => !x.general && !isSupport(state, x) && !state.content.units[x.type].canFound && !state.content.units[x.type].canWork).sort((a, b) => (b.xp ?? 0) - (a.xp ?? 0) || a.id - b.id)[0];
  if (!host) return;
  host.general = true;
  event(state, 'general', `A Great General rose in ${p.name}'s army and rides with the ${state.content.units[host.type].name}: its units within ${GENERAL_RADIUS} tiles fight ${GENERAL_BONUS * 100}% stronger.`, [p.id], host.tile);
}
/** Great Generals: whether a general of the unit's realm stands within reach (the general's own unit too) */
export function nearGeneral(state: GameState, u: Unit): boolean {
  if (!generalsOn(state)) return false;
  const g = gridOf(state);
  return Object.values(state.units).some(x => x.general && x.owner === u.owner && g.distance(x.tile, u.tile) <= GENERAL_RADIUS);
}
/** AI realms take their promotions as they come: heal when hurt, else the ground they stand on, else cover */
function autoPromote(state: GameState) {
  for (const u of Object.values(state.units).sort((a, b) => a.id - b.id)) {
    if (!state.players[u.owner]?.isAI) continue;
    for (let i = 0; i < 3 && promotionReady(state, u); i++) {
      const ch = promotionChoices(state, u);
      if (!ch.length) break;
      const rough = roughGround(state, u.tile);
      const pick = (ch.includes('heal') && healthOn(state) && unitHp(state, u) < maxHp(state, u) / 2 ? 'heal' : undefined)
        ?? ch.find(x => x !== 'heal' && (rough ? /^(drill|barrage)/ : /^(shock|accuracy)/).test(x)) ?? ch.find(x => x !== 'heal' && x !== 'cover1' && x !== 'cover2') ?? ch.find(x => x !== 'heal') ?? ch[0];
      promoteUnit(state, u.owner, u.id, pick);
    }
  }
}
/** Promotions: a unit's share of strength from its promotions, in a fight on `tile` */
function promoMod(state: GameState, u: Unit, role: 'attack' | 'defense', tile: number, shot: boolean): BattleMod {
  if (!promotionsOn(state) || !u.promos?.length) return { pct: 0, why: [] };
  const rough = roughGround(state, tile);
  let pct = 0;
  for (const p of u.promos) {
    if ((p.startsWith('shock') && !rough && !shot) || (p.startsWith('drill') && rough && !shot)) pct += 0.15;
    if (role === 'attack' && shot && ((p.startsWith('accuracy') && !rough) || (p.startsWith('barrage') && rough))) pct += 0.15;
    if (role === 'defense' && shot && p.startsWith('cover')) pct += 0.33;
  }
  return pct ? { pct, why: [`promotions +${Math.round(pct * 100)}%`] } : { pct: 0, why: [] };
}
const r1 = (n: number) => Math.round(n * 10) / 10;
/** Dice battles: a roll scaled by its modifiers (to a tenth) */
function scaleRoll(r: { value: number }, m: BattleMod) { if (m.pct) r.value = r1(r.value * (1 + m.pct)); }
/** what the modifiers were, for the battle report */
const modText = (who: string, m: BattleMod) => (m.why.length ? ` ${who}: ${m.why.join(', ')}.` : '');
/** a blow's damage from two rolls: whole, and at least 1 */
const blow = (n: number) => Math.max(1, Math.round(n));
/** Civ 5 roster (with Strength battles): the army is the fixed roster; cities and barbarians stand on its scale. */
export const civUnitsOn = (state: GameState) => mechanicOn(state, 'civUnits');
/** Civ 5 roster: a unit's class bonus against a foe (a unit type, or a city): 1 + its share. */
export function civVs(state: GameState, me: string, them: string | 'city'): number {
  if (!civUnitsOn(state)) return 1;
  const spec = state.content.units[me]?.civ;
  if (!spec) return 1;
  if (them === 'city') return Math.max(0.1, 1 + (spec.vsCity ?? 0));
  const cls = state.content.units[them]?.civ?.cls;
  return 1 + (cls === 'mounted' ? spec.vsMounted ?? 0 : 0) + (cls === 'armor' ? spec.vsArmor ?? 0 : 0);
}
/**
 * Civ 5 roster: a city's strength as Civilization V reckons it: 6, +0.25 a citizen, +2.5 in the capital, its defences
 * (walls and the like, on the roster's scale), a third of its garrison's strength (by its health), +50 × the square of
 * the share of the tree its realm knows, and +3 on hills.
 */
function civCityBase(state: GameState, c: City, extra: number): number {
  const p = state.players[c.owner];
  const tree = Object.values(state.content.knowledge).filter(k => !k.tree);
  const share = p && tree.length ? tree.filter(k => p.known.includes(k.id)).length / tree.length : 0;
  const g = unitAt(state, c.tile);
  const garrison = g && g.owner === c.owner ? dieMean(g.defense) / 3 * unitHp(state, g) / maxHp(state, g) : 0;
  const walls = Math.max(0, dieMean(c.defense) - dieMean(state.content.cityDefense) + extra) * CIV_SCALE;
  return 6 + 0.25 * Math.max(1, c.size ?? 1) + (c.capital ? 2.5 : 0) + walls + civB(state, c, 'defense') + garrison + 50 * share * share + (state.terrain[c.tile] === 'hills' ? 3 : 0);
}
function cityStrength(state: GameState, c: City, extra = 0): number {
  // Civ 5 roster: as in Civ 5, a city's strength does not fall with its health
  if (civUnitsOn(state)) return Math.max(0.5, civCityBase(state, c, extra));
  return Math.max(0.5, (dieMean(c.defense) + extra) * (1 - (1 - cityHp(state, c) / cityMaxHp(state, c)) / 3));
}
/** Other damage (spells, raids) on the strength-battle scale. */
const scaleDmg = (state: GameState, n: number) => civCombatOn(state) ? Math.round(n * CIV_HP_SCALE) : n;
export const unitHp = (state: GameState, u: Unit) => Math.min(u.hp ?? maxHp(state, u), maxHp(state, u));
export const cityMaxHp = (state: GameState, _c: City) => civCombatOn(state) ? CIV_CITY_HP : CITY_HP;
export const cityHp = (state: GameState, c: City) => Math.min(c.hp ?? cityMaxHp(state, c), cityMaxHp(state, c));
function pierceOf(state: GameState, u: Unit): number {
  return passives(state, u.type, 'pierce').reduce((s, a) => s + (a.kind === 'pierce' ? a.amount : 0), 0);
}
function healUnit(state: GameState, u: Unit, n: number) { const m = maxHp(state, u); u.hp = Math.min(m, unitHp(state, u) + n); if (u.hp >= m) delete u.hp; }
function healCity(state: GameState, c: City, n: number) { const m = cityMaxHp(state, c); c.hp = Math.min(m, cityHp(state, c) + n); if (c.hp >= m) delete c.hp; }
/** End of a round: with no foe next to them, units mend 1 in their own land (2 in their own city) and cities mend 1. */
function healAll(state: GameState) {
  const terr = territory(state);
  const grid = gridOf(state);
  const besieged = (tile: number, owner: number) => grid.neighbors(tile).some(n => { const u = unitAt(state, n); return !!u && u.owner !== owner && atWar(state, u.owner, owner); });
  for (const u of Object.values(state.units)) {
    for (const a of passives(state, u.type, 'regenerate')) if (a.kind === 'regenerate') healUnit(state, u, scaleDmg(state, a.amount));
    if (besieged(u.tile, u.owner)) continue; // no rest with a foe next to you
    const c = cityAt(state, u.tile), land = terr[u.tile] >= 0 ? state.cities[terr[u.tile]] : undefined;
    if (civCombatOn(state)) healUnit(state, u, c && c.owner === u.owner ? 20 : land && land.owner === u.owner ? 15 : 10);
    else if (c && c.owner === u.owner) healUnit(state, u, 2);
    else if (land && land.owner === u.owner) healUnit(state, u, 1);
  }
  for (const c of Object.values(state.cities)) if (!besieged(c.tile, c.owner)) healCity(state, c, civCombatOn(state) ? 20 : 1);
}
/** A blow in a health battle: returns true if it was deadly. */
function wound(state: GameState, target: Unit, dmg: number): boolean {
  target.hp = unitHp(state, target) - dmg;
  return target.hp <= 0;
}

// ---------------------------------------------------------------- combat

export interface Roll { face: Face; index: number; value: number }
function roll(state: GameState, die: Die, penalty = 0): Roll {
  const index = withRng(state, r => r.int(die.length));
  return { face: die[index], index, value: Math.max(0, die[index].value - penalty) };
}

/** One combatant's roll with this fight's modifiers: swapped dice, rerolls, exploding top faces. */
function combatRoll(state: GameState, u: Unit, kind: DieKind, flags: CombatFlags): Roll & { die: DieKind } {
  const d: DieKind = dieKind(state, flags.swapDice.has(u.id) ? (kind === 'attack' ? 'defense' : 'attack') : kind);
  const die = dieOfKind(u, d), pen = elementPenalty(state, u);
  let r = roll(state, die, pen);
  const keep = flags.reroll.get(u.id);
  if (keep) { const r2 = roll(state, die, pen); if (keep === 'best' ? r2.value > r.value : r2.value < r.value) r = r2; }
  // passive explode: the top face rolls again and adds
  if (passives(state, u.type, 'explode').length && r.face.value >= Math.max(...die.map(f => f.value))) r = { ...r, value: r.value + roll(state, die, pen).value };
  return { ...r, die: d };
}
/** After face effects: extra rolls and mirrors. */
function finishRolls(state: GameState, a: Unit, b: Unit, ra: Roll & { die: DieKind }, rb: Roll & { die: DieKind }, flags: CombatFlags) {
  if (flags.extraRoll.has(a.id)) ra.value += roll(state, dieOfKind(a, ra.die), elementPenalty(state, a)).value;
  if (flags.extraRoll.has(b.id)) rb.value += roll(state, dieOfKind(b, rb.die), elementPenalty(state, b)).value;
  const ma = flags.mirror.get(a.id), mb = flags.mirror.get(b.id);
  if (ma !== undefined && mb === undefined) ra.value = Math.max(0, rb.value + ma);
  else if (mb !== undefined && ma === undefined) rb.value = Math.max(0, ra.value + mb);
}

/** The tile beyond `tile` as seen from `from`, where u could stand. */
function tileBeyond(state: GameState, u: Unit, tile: number, from: number): number | undefined {
  const grid = gridOf(state);
  const opts = grid.neighbors(tile).filter(t => t !== from && placeOk(state, u, t) && !(cityAt(state, t) && cityAt(state, t)!.owner !== u.owner));
  // straightest line through: the step that best continues the direction of travel
  const c0 = grid.center(from), c1 = grid.center(tile);
  const along = (t: number) => { const c2 = grid.center(t); return (c2.x - c1.x) * (c1.x - c0.x) + (c2.y - c1.y) * (c1.y - c0.y); };
  opts.sort((x, y) => along(y) - along(x) || x - y);
  return opts[0];
}

function killUnit(state: GameState, u: Unit) {
  if (supportOn(state)) for (const e of escortsOf(state, u)) { e.carriedBy = undefined; e.tile = u.tile; }
  delete state.units[u.id];
  for (const c of cargoOf(state, u)) delete state.units[c.id]; // cargo goes down with its carrier
}

type Outcome = 'a' | 'b' | 'tie' | 'escape';

/**
 * Fight between two units. mode 'clash' = both moved in (attack vs attack),
 * 'assault' = b was already there (b defends; ties go to b).
 */
function unitCombat(state: GameState, a: Unit, b: Unit, mode: 'clash' | 'assault', prevA: number, prevB: number): Outcome {
  const flags = newFlags();
  if (mode === 'assault') callAllies(state, a.owner, b.owner);
  const pa = state.players[a.owner], pb = state.players[b.owner];
  for (const p of [pa, pb]) for (const u of [a, b]) if (!p.seenUnitTypes.includes(u.type)) p.seenUnitTypes.push(u.type);
  // ambush: a unit holding still strikes first at whoever walks in
  if (mode === 'assault' && !b.moved && passives(state, b.type, 'ambush').length) {
    const sa = roll(state, b.attack, elementPenalty(state, b)), sd = roll(state, a.defense, elementPenalty(state, a));
    if (sa.value > sd.value) {
      const who = state.content.units[a.type].name;
      if (a.shield > 0) { a.shield--; bounce(state, a, prevA); event(state, 'combat', `${state.content.units[b.type].name} (${pb.name}) ambushed ${who}: ${sa.value} vs ${sd.value}; a ward saved it.`, [a.owner, b.owner], b.tile); return 'b'; }
      killUnit(state, a);
      event(state, 'combat', `${state.content.units[b.type].name} (${pb.name}) ambushed ${who} (${pa.name}): ${sa.value} vs ${sd.value}. ${who} was destroyed.`, [a.owner, b.owner], b.tile, { a: a.id, b: b.id, out: 'b', mode: 'ambush' });
      return 'b';
    }
  }
  fire(state, 'combatStart', { player: a.owner, unit: a, enemy: b, combat: flags, depth: 0 });
  fire(state, 'combatStart', { player: b.owner, unit: b, enemy: a, combat: flags, depth: 0 });
  if (!state.units[a.id] || !state.units[b.id]) return state.units[a.id] ? 'a' : 'b';
  // swap: the unit holding the tile trades places with an adjacent friend, who fights instead
  if (mode === 'assault' && flags.swap.has(b.id)) {
    const grid = gridOf(state);
    const f = grid.neighbors(b.tile).map(n => unitAt(state, n)).find(o => o && o.owner === b.owner && o.id !== a.id && terrainOk(state, o.domain, b.tile) && terrainOk(state, b.domain, o.tile));
    if (f) { const ft = f.tile; f.tile = b.tile; b.tile = ft; prevB = ft; b = f; fire(state, 'combatStart', { player: b.owner, unit: b, enemy: a, combat: flags, depth: 1 }); }
  }
  const bDie: 'attack' | 'defense' = mode === 'clash' ? 'attack' : 'defense';
  const ra = combatRoll(state, a, 'attack', flags);
  const rb = combatRoll(state, b, bDie, flags);
  seeFace(state, pb, a, ra.die, ra.index); seeFace(state, pa, a, ra.die, ra.index);
  seeFace(state, pa, b, rb.die, rb.index); seeFace(state, pb, b, rb.die, rb.index);
  // face effects
  for (const [u, r, e] of [[a, ra, b], [b, rb, a]] as const) {
    if (r.face.effect) {
      const eff = state.content.effects[r.face.effect];
      if (eff) fire(state, 'faceRolled', { player: u.owner, unit: u, enemy: e, combat: flags, depth: 0 }, [eff]);
    }
  }
  finishRolls(state, a, b, ra, rb, flags);
  ra.value += baneOf(state, a, b) + aidOf(state, a) + valorOf(state, a) + (cityAt(state, b.tile) ? breachOf(state, a) : 0); rb.value += baneOf(state, b, a) + aidOf(state, b) + valorOf(state, b);
  if (mode === 'assault') rb.value += fortifyOf(state, b);
  // battle modifiers (terrain, flanking, fortifying): an attacker stops digging in
  const ma = battleMods(state, a, 'attack', { at: b.tile, melee: true });
  const mb = mode === 'assault' ? battleMods(state, b, 'defense') : battleMods(state, b, 'attack', { at: a.tile, melee: true });
  acted(state, a); if (mode === 'clash') acted(state, b);
  gainXp(state, a, 5, b); gainXp(state, b, mode === 'clash' ? 5 : 4, a);
  if (!civCombatOn(state)) { scaleRoll(ra, ma); scaleRoll(rb, mb); }
  const mods = modText(state.content.units[a.type].name, ma) + modText(state.content.units[b.type].name, mb);
  const tile = b.tile;
  let out: Outcome;
  const slips = (u: Unit) => flags.escaped.has(u.id) || flags.pushed.has(u.id) || flags.phase.has(u.id) || flags.flee.has(u.id);
  if (slips(a) || slips(b)) out = 'escape';
  else if (ra.value > rb.value) out = 'a';
  else if (rb.value > ra.value) out = 'b';
  else out = mode === 'assault' ? 'b' : 'tie';

  const names = `${state.content.units[a.type].name} (${pa.name}) vs ${state.content.units[b.type].name} (${pb.name})`;
  const rollText = `${ra.value} vs ${rb.value}${civCombatOn(state) ? '' : mods ? ` (${mods.trim()})` : ''}`;
  const data = { a: a.id, b: b.id, ra: ra.value, rb: rb.value, aType: a.type, bType: b.type, aOwner: a.owner, bOwner: b.owner, mode };

  if (out === 'escape') {
    if (flags.escaped.has(a.id)) bounce(state, a, prevA);
    if (flags.escaped.has(b.id)) bounce(state, b, prevB);
    if (flags.pushed.has(a.id)) { a.tile = prevA; pushAway(state, a, tile); }
    if (flags.pushed.has(b.id)) { b.tile = prevB; pushAway(state, b, tile); }
    // phase: the mover slips past to the tile beyond; a holder just steps aside
    if (flags.phase.has(a.id) && state.units[a.id]) { const t = tileBeyond(state, a, tile, prevA); if (t !== undefined) { a.tile = t; a.carriedBy = undefined; } else bounce(state, a, prevA); }
    if (flags.phase.has(b.id) && state.units[b.id]) bounce(state, b, prevB);
    // flee: vanish to the nearest city
    for (const [u, prev] of [[a, prevA], [b, prevB]] as const) if (flags.flee.has(u.id) && state.units[u.id] && !teleportHome(state, u)) bounce(state, u, prev);
    // if both still share a tile, the mover falls back
    if (state.units[a.id] && state.units[b.id] && a.tile === b.tile) bounce(state, a, prevA);
    event(state, 'combat', `${names}: ${rollText}, one side slipped away.`, [a.owner, b.owner], tile, { ...data, out });
    return out;
  }
  if (out === 'tie') {
    bounce(state, a, prevA); bounce(state, b, prevB);
    if (state.units[a.id] && state.units[b.id] && a.tile === b.tile) bounce(state, b, prevB);
    fire(state, 'combatTie', { player: a.owner, unit: a, enemy: b, depth: 0 });
    fire(state, 'combatTie', { player: b.owner, unit: b, enemy: a, depth: 0 });
    event(state, 'combat', `${names}: ${rollText}, a standoff; both fell back.`, [a.owner, b.owner], tile, { ...data, out });
    return out;
  }
  if (civCombatOn(state)) {
    // strength battles: both sides are hurt, by the ratio of their strengths
    const sA = civStrength(state, a, dieOfKind(a, ra.die), ra) * civVs(state, a.type, b.type) * (1 + ma.pct), sB = civStrength(state, b, dieOfKind(b, rb.die), rb) * civVs(state, b.type, a.type) * (1 + mb.pct);
    const { toDef, toAtt } = civDamage(state, sA, sB);
    const dDef = b.shield > 0 ? 0 : toDef + scaleDmg(state, pierceOf(state, a)), dAtt = a.shield > 0 ? 0 : toAtt + scaleDmg(state, pierceOf(state, b));
    if (b.shield > 0) b.shield -= 1;
    if (a.shield > 0) a.shield -= 1;
    const bDies = unitHp(state, b) - dDef <= 0, aDies = !bDies && unitHp(state, a) - dAtt <= 0;
    const st = `strength ${sA.toFixed(1)} vs ${sB.toFixed(1)}${mods ? ` (${mods.trim()})` : ''}`;
    if (!bDies && !aDies) {
      if (dDef) wound(state, b, dDef);
      if (dAtt) wound(state, a, dAtt);
      bounce(state, a, prevA);
      if (state.units[a.id] && state.units[b.id] && a.tile === b.tile) bounce(state, b, prevB);
      event(state, 'combat', `${names}: ${st}. ${state.content.units[b.type].name} took ${dDef} (${unitHp(state, b)}/${maxHp(state, b)}), ${state.content.units[a.type].name} took ${dAtt} (${unitHp(state, a)}/${maxHp(state, a)}).`, [a.owner, b.owner], tile, { ...data, out: 'tie', dmg: dDef });
      return 'tie';
    }
    if (bDies) { if (dAtt) wound(state, a, Math.min(dAtt, unitHp(state, a) - 1)); out = 'a'; fire(state, 'combatWin', { player: a.owner, unit: a, enemy: b, combat: flags, depth: 0 }); fire(state, 'combatLose', { player: b.owner, unit: b, enemy: a, combat: flags, depth: 0 }); }
    else { if (dDef) wound(state, b, dDef); out = 'b'; fire(state, 'combatWin', { player: b.owner, unit: b, enemy: a, combat: flags, depth: 0 }); fire(state, 'combatLose', { player: a.owner, unit: a, enemy: b, combat: flags, depth: 0 }); }
    if (!state.units[a.id] || !state.units[b.id]) return out;
  } else if (healthOn(state)) {
    // health battles: the attacker's roll minus the defender's is damage; nothing dies until its health runs out
    const atk = mode === 'assault' ? a : (out === 'a' ? a : b), def = atk === a ? b : a;
    const ratk = atk === a ? ra : rb, rdef = atk === a ? rb : ra;
    const dmg = ratk.value <= rdef.value ? 0 : blow(ratk.value - rdef.value + pierceOf(state, atk));
    if (dmg <= 0) {
      bounce(state, a, prevA);
      if (state.units[a.id] && state.units[b.id] && a.tile === b.tile) bounce(state, b, prevB);
      event(state, 'combat', `${names}: ${rollText}. The blow glanced off.`, [a.owner, b.owner], tile, { ...data, out: 'tie', dmg: 0 });
      return 'tie';
    }
    const deadly = def.shield > 0 ? false : unitHp(state, def) - dmg <= 0;
    fire(state, 'combatWin', { player: atk.owner, unit: atk, enemy: def, combat: flags, depth: 0 });
    fire(state, 'combatLose', { player: def.owner, unit: def, enemy: atk, combat: flags, depth: 0 });
    if (!deadly) {
      const warded = def.shield > 0;
      if (warded) def.shield -= 1; else wound(state, def, dmg);
      bounce(state, a, prevA);
      if (state.units[a.id] && state.units[b.id] && a.tile === b.tile) bounce(state, b, prevB);
      const what = warded ? 'a ward took the blow' : `${state.content.units[def.type].name} took ${dmg} damage (${unitHp(state, def)}/${maxHp(state, def)} health left)`;
      event(state, 'combat', `${names}: ${rollText}. ${what}.`, [a.owner, b.owner], tile, { ...data, out: atk === a ? 'a' : 'b', dmg: warded ? 0 : dmg });
      return 'tie';
    }
    out = atk === a ? 'a' : 'b';
  }
  const [win, lose, prevLose] = out === 'a' ? [a, b, prevB] : [b, a, prevA];
  if (!healthOn(state)) {
  fire(state, 'combatWin', { player: win.owner, unit: win, enemy: lose, combat: flags, depth: 0 });
  fire(state, 'combatLose', { player: lose.owner, unit: lose, enemy: win, combat: flags, depth: 0 });
  }
  win.tile = tile;
  let fate = 'was destroyed';
  if (lose.shield > 0) {
    lose.shield -= 1;
    lose.tile = prevLose; bounce(state, lose, prevLose);
    fate = 'was spared by a ward and fell back';
  } else if (flags.capture.has(win.id) || converts(state, win.owner, tile) || tames(state, win, lose)) {
    for (const c of cargoOf(state, lose)) delete state.units[c.id];
    const tamed = isMonster(state, lose) && !flags.capture.has(win.id);
    lose.owner = win.owner;
    delete lose.general; // a general never changes sides
    lose.tile = prevLose; bounce(state, lose, prevLose);
    fate = flags.capture.has(win.id) ? 'was captured' : tamed ? 'was tamed and joined the victors' : 'was won over and joined the victors';
  } else {
    const rites = lastRites(state, lose, flags, prevLose);
    if (rites) fate = rites;
    else killUnit(state, lose);
  }
  if (state.units[lose.id] && lose.tile === win.tile) killUnit(state, lose);
  event(state, 'combat', `${names}: ${rollText}. ${state.content.units[lose.type].name} ${fate}.`, [a.owner, b.owner], tile, { ...data, out });
  if (isMonster(state, lose) && !state.units[lose.id] && !isMonster(state, win)) collectBounty(state, win);
  return out;
}

/**
 * A strike across the shoreline: a water unit against a unit on adjacent land, or a land unit with
 * the ability against a unit on adjacent water. Neither side moves; attack vs defense, ties to the defender.
 */
function strike(state: GameState, a: Unit, b: Unit) {
  callAllies(state, a.owner, b.owner);
  const pa = state.players[a.owner], pb = state.players[b.owner];
  for (const p of [pa, pb]) for (const u of [a, b]) if (!p.seenUnitTypes.includes(u.type)) p.seenUnitTypes.push(u.type);
  const flags = newFlags();
  fire(state, 'combatStart', { player: a.owner, unit: a, enemy: b, combat: flags, depth: 0 });
  fire(state, 'combatStart', { player: b.owner, unit: b, enemy: a, combat: flags, depth: 0 });
  if (!state.units[a.id] || !state.units[b.id]) return;
  const ra = combatRoll(state, a, 'attack', flags);
  const rb = combatRoll(state, b, 'defense', flags);
  seeFace(state, pb, a, ra.die, ra.index); seeFace(state, pa, a, ra.die, ra.index);
  seeFace(state, pa, b, rb.die, rb.index); seeFace(state, pb, b, rb.die, rb.index);
  for (const [u, r, e] of [[a, ra, b], [b, rb, a]] as const) {
    if (r.face.effect) {
      const eff = state.content.effects[r.face.effect];
      if (eff) fire(state, 'faceRolled', { player: u.owner, unit: u, enemy: e, combat: flags, depth: 0 }, [eff]);
    }
  }
  const names = `${state.content.units[a.type].name} (${pa.name}) struck ${state.content.units[b.type].name} (${pb.name})`;
  const data = { a: a.id, b: b.id, ra: ra.value, rb: rb.value, aType: a.type, bType: b.type, aOwner: a.owner, bOwner: b.owner, mode: 'strike' };
  finishRolls(state, a, b, ra, rb, flags);
  rb.value += fortifyOf(state, b) + aidOf(state, b) + valorOf(state, b);
  const ma = battleMods(state, a, 'attack', { at: b.tile }), mb = battleMods(state, b, 'defense');
  acted(state, a);
  gainXp(state, a, 5, b); gainXp(state, b, 4, a);
  if (!civCombatOn(state)) { scaleRoll(ra, ma); scaleRoll(rb, mb); }
  const mods = modText(state.content.units[a.type].name, ma) + modText(state.content.units[b.type].name, mb), mt = mods ? ` (${mods.trim()})` : '';
  if (flags.escaped.size || flags.pushed.size || flags.phase.size || flags.flee.size) {
    for (const u of [a, b]) if (flags.flee.has(u.id) && state.units[u.id]) teleportHome(state, u);
    event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}, the target slipped away.`, [a.owner, b.owner], b.tile, { ...data, out: 'escape' });
    return;
  }
  if (civCombatOn(state)) {
    const sA = civStrength(state, a, a.attack, ra) * civVs(state, a.type, b.type) * (1 + ma.pct), sB = civStrength(state, b, dieOfKind(b, rb.die), rb) * civVs(state, b.type, a.type) * (1 + mb.pct);
    const { toDef, toAtt } = civDamage(state, sA, sB);
    if (b.shield > 0) { b.shield -= 1; event(state, 'combat', `${names}: a ward took the blow.`, [a.owner, b.owner], b.tile, { ...data, out: 'a', dmg: 0 }); return; }
    const dDef = toDef + scaleDmg(state, pierceOf(state, a));
    if (unitHp(state, b) - dDef > 0) {
      wound(state, b, dDef); if (a.shield > 0) a.shield -= 1; else if (unitHp(state, a) - toAtt > 0) wound(state, a, toAtt); else wound(state, a, unitHp(state, a) - 1);
      event(state, 'combat', `${names}: strength ${sA.toFixed(1)} vs ${sB.toFixed(1)}${mt}. ${state.content.units[b.type].name} took ${dDef} (${unitHp(state, b)}/${maxHp(state, b)}).`, [a.owner, b.owner], b.tile, { ...data, out: 'a', dmg: dDef });
      return;
    }
    fire(state, 'combatWin', { player: a.owner, unit: a, enemy: b, combat: flags, depth: 0 });
    fire(state, 'combatLose', { player: b.owner, unit: b, enemy: a, combat: flags, depth: 0 });
    if (!state.units[b.id]) return;
    const rites = lastRites(state, b, flags, b.tile);
    if (!rites) killUnit(state, b);
    event(state, 'combat', `${names}: strength ${sA.toFixed(1)} vs ${sB.toFixed(1)}${mt}. ${state.content.units[b.type].name} ${rites ?? 'was destroyed'}.`, [a.owner, b.owner], b.tile, { ...data, out: 'a', dmg: dDef });
    return;
  }
  const aWins = ra.value > rb.value;
  if (healthOn(state)) {
    if (!aWins) { event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}. The blow glanced off.`, [a.owner, b.owner], b.tile, { ...data, out: 'tie', dmg: 0 }); return; }
    const dmg = blow(ra.value - rb.value + pierceOf(state, a));
    fire(state, 'combatWin', { player: a.owner, unit: a, enemy: b, combat: flags, depth: 0 });
    fire(state, 'combatLose', { player: b.owner, unit: b, enemy: a, combat: flags, depth: 0 });
    if (!state.units[b.id]) return;
    if (b.shield > 0) { b.shield -= 1; event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}; a ward took the blow.`, [a.owner, b.owner], b.tile, { ...data, out: 'a', dmg: 0 }); return; }
    if (!wound(state, b, dmg)) { event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}. ${state.content.units[b.type].name} took ${dmg} damage (${unitHp(state, b)}/${maxHp(state, b)} health left).`, [a.owner, b.owner], b.tile, { ...data, out: 'a', dmg }); return; }
    const rites = lastRites(state, b, flags, b.tile);
    if (!rites) killUnit(state, b);
    event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}. ${state.content.units[b.type].name} ${rites ?? 'was destroyed'}.`, [a.owner, b.owner], b.tile, { ...data, out: 'a', dmg });
    return;
  }
  const [win, lose] = aWins ? [a, b] : [b, a];
  fire(state, 'combatWin', { player: win.owner, unit: win, enemy: lose, combat: flags, depth: 0 });
  fire(state, 'combatLose', { player: lose.owner, unit: lose, enemy: win, combat: flags, depth: 0 });
  let fate = 'was destroyed';
  if (!state.units[lose.id]) fate = 'is gone';
  else if (lose.shield > 0) { lose.shield -= 1; fate = 'was spared by a ward'; }
  else { const rites = lastRites(state, lose, flags, lose.tile); if (rites) fate = rites; else killUnit(state, lose); }
  event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}. ${state.content.units[lose.type].name} ${fate}.`, [a.owner, b.owner], b.tile, { ...data, out: aWins ? 'a' : 'b' });
}

/**
 * Ranged attacks: a unit (its Attack die) or a city with walls (its wall die) shoots at a foe's unit or city a
 * few tiles away. The target rolls its Defense (a city its walls); the shooter wins only above it. The target never
 * strikes back: a miss costs the shooter nothing. A hit wounds (health battles) or destroys a unit, and wears
 * down a city (health) or cracks a wall face; a shot never takes a city.
 */
function rangedShot(state: GameState, pid: number, tile: number, shooter?: Unit, fromCity?: City) {
  const pa = state.players[pid];
  const who = shooter ? `${state.content.units[shooter.type].name} (${pa.name})` : `${fromCity!.name} (${pa.name})`;
  const target = unitAt(state, tile), city = cityAt(state, tile);
  if (target || city) callAllies(state, pid, (target ?? city)!.owner);
  if (target) {
    const pb = state.players[target.owner];
    for (const p of [pa, pb]) for (const u of [shooter, target]) if (u && !p.seenUnitTypes.includes(u.type)) p.seenUnitTypes.push(u.type);
    const flags = newFlags();
    let ra: Roll & { die?: DieKind };
    if (shooter) {
      fire(state, 'combatStart', { player: pid, unit: shooter, enemy: target, combat: flags, depth: 0 });
      if (!state.units[shooter.id] || !state.units[target.id]) return;
      ra = combatRoll(state, shooter, 'attack', flags);
      seeFace(state, pb, shooter, 'attack', ra.index); seeFace(state, pa, shooter, 'attack', ra.index);
    } else ra = roll(state, fromCity!.defense);
    const rb = combatRoll(state, target, 'defense', flags);
    seeFace(state, pa, target, rb.die, rb.index); seeFace(state, pb, target, rb.die, rb.index);
    rb.value += fortifyOf(state, target) + aidOf(state, target) + valorOf(state, target);
    const ma: BattleMod = shooter ? battleMods(state, shooter, 'attack', { at: tile, shot: true }) : { pct: 0, why: [] }, mb = battleMods(state, target, 'defense', { shot: true });
    if (shooter) acted(state, shooter);
    gainXp(state, shooter, 2, target); gainXp(state, target, 2, shooter);
    if (!civCombatOn(state)) { scaleRoll(ra, ma); scaleRoll(rb, mb); }
    const mods = (shooter ? modText(state.content.units[shooter.type].name, ma) : '') + modText(state.content.units[target.type].name, mb), mt = mods ? ` (${mods.trim()})` : '';
    if (shooter && city) ra.value += breachOf(state, shooter);
    const names = `${who} shot at ${state.content.units[target.type].name} (${pb.name})`;
    const data = { ...(shooter ? { a: shooter.id, aType: shooter.type } : { city: fromCity!.id }), b: target.id, ra: ra.value, rb: rb.value, bType: target.type, aOwner: pid, bOwner: target.owner, mode: 'shot' };
    if (civCombatOn(state)) {
      // a shot always lands; its damage comes from the strengths, and nothing answers it
      const sA = (shooter ? civStrength(state, shooter, shooter.attack, ra) * civVs(state, shooter.type, target.type) : cityStrength(state, fromCity!)) * (1 + ma.pct), sB = civStrength(state, target, dieOfKind(target, rb.die ?? 'defense'), rb) * (shooter ? civVs(state, target.type, shooter.type) : 1) * (1 + mb.pct);
      const dmg = civDamage(state, sA, sB).toDef + (shooter ? scaleDmg(state, pierceOf(state, shooter)) : 0);
      if (target.shield > 0) { target.shield -= 1; event(state, 'combat', `${names}: a ward took the blow.`, [pid, target.owner], tile, { ...data, out: 'a', dmg: 0 }); return; }
      if (!wound(state, target, dmg)) { event(state, 'combat', `${names}: strength ${sA.toFixed(1)} vs ${sB.toFixed(1)}${mt}. ${state.content.units[target.type].name} took ${dmg} (${unitHp(state, target)}/${maxHp(state, target)}).`, [pid, target.owner], tile, { ...data, out: 'a', dmg }); return; }
      if (shooter) fire(state, 'combatWin', { player: pid, unit: shooter, enemy: target, combat: flags, depth: 0 });
      if (!state.units[target.id]) return;
      const rites = lastRites(state, target, flags, tile);
      if (!rites) killUnit(state, target);
      event(state, 'combat', `${names}: strength ${sA.toFixed(1)} vs ${sB.toFixed(1)}${mt}. ${state.content.units[target.type].name} ${rites ?? 'was destroyed'}.`, [pid, target.owner], tile, { ...data, out: 'a', dmg });
      if (shooter && isMonster(state, target) && !state.units[target.id]) collectBounty(state, shooter);
      return;
    }
    if (ra.value <= rb.value) { event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}. A miss.`, [pid, target.owner], tile, { ...data, out: 'miss' }); return; }
    if (shooter) fire(state, 'combatWin', { player: pid, unit: shooter, enemy: target, combat: flags, depth: 0 });
    if (!state.units[target.id]) return;
    if (target.shield > 0) { target.shield -= 1; event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}; a ward took the blow.`, [pid, target.owner], tile, { ...data, out: 'a', dmg: 0 }); return; }
    if (healthOn(state)) {
      const dmg = blow(ra.value - rb.value + (shooter ? pierceOf(state, shooter) : 0));
      if (!wound(state, target, dmg)) { event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}. ${state.content.units[target.type].name} took ${dmg} damage (${unitHp(state, target)}/${maxHp(state, target)} health left).`, [pid, target.owner], tile, { ...data, out: 'a', dmg }); return; }
    }
    const rites = lastRites(state, target, flags, tile);
    if (!rites) killUnit(state, target);
    event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}. ${state.content.units[target.type].name} ${rites ?? 'was destroyed'}.`, [pid, target.owner], tile, { ...data, out: 'a' });
    if (shooter && isMonster(state, target) && !state.units[target.id]) collectBounty(state, shooter);
    return;
  }
  if (!city) return;
  if (shooter) acted(state, shooter);
  gainXp(state, shooter, 2);
  const pd = state.players[city.owner];
  const ra = shooter ? roll(state, shooter.attack, elementPenalty(state, shooter)) : roll(state, fromCity!.defense);
  if (shooter) ra.value += breachOf(state, shooter);
  const rd = roll(state, city.defense);
  if (shooter) { seeFace(state, pd, shooter, 'attack', ra.index); if (!pd.seenUnitTypes.includes(shooter.type)) pd.seenUnitTypes.push(shooter.type); }
  if (civCombatOn(state)) {
    const sA = shooter ? civStrength(state, shooter, shooter.attack, ra) * civVs(state, shooter.type, 'city') : cityStrength(state, fromCity!), dmg = civDamage(state, sA, cityStrength(state, city)).toDef;
    city.hp = Math.max(1, cityHp(state, city) - dmg);
    event(state, 'siege', `${who} shot at ${city.name}: strength ${sA.toFixed(1)} vs ${cityStrength(state, city).toFixed(1)}. ${city.name} took ${dmg} (${cityHp(state, city)}/${cityMaxHp(state, city)}).`, [pid, city.owner], tile, { city: city.id, win: true, shot: true, dmg });
    return;
  }
  const text = `${who} shot at ${city.name}: ${ra.value} vs ${rd.value}.`;
  if (ra.value <= rd.value) { event(state, 'siege', `${text} The walls held.`, [pid, city.owner], tile, { city: city.id, win: false, shot: true }); return; }
  if (healthOn(state)) {
    const dmg = ra.value - rd.value + (shooter ? pierceOf(state, shooter) : 0);
    city.hp = Math.max(1, cityHp(state, city) - dmg); // a shot wears a city down, never takes it
    event(state, 'siege', `${text} ${city.name} took ${dmg} damage (${cityHp(state, city)}/${cityMaxHp(state, city)}).`, [pid, city.owner], tile, { city: city.id, win: true, shot: true, dmg });
    return;
  }
  let cracked = false;
  if (city.defense.length > 3) {
    let hi = 0;
    for (let i = 1; i < city.defense.length; i++) if (city.defense[i].value > city.defense[hi].value) hi = i;
    city.defense.splice(hi, 1); cracked = true;
  }
  event(state, 'siege', `${text} ${cracked ? 'A wall face crumbled.' : 'The walls are already at their weakest.'}`, [pid, city.owner], tile, { city: city.id, win: true, shot: true });
}

/** A water unit bombards a coastal city: it can crack walls, never take the city. */
function bombardCity(state: GameState, u: Unit, city: City) {
  callAllies(state, u.owner, city.owner);
  const pa = state.players[u.owner], pd = state.players[city.owner];
  const ra = roll(state, u.attack, elementPenalty(state, u));
  const rd = roll(state, city.defense);
  const dv = rd.value + city.coastalDefense;
  seeFace(state, pd, u, 'attack', ra.index);
  if (!pd.seenUnitTypes.includes(u.type)) pd.seenUnitTypes.push(u.type);
  if (civCombatOn(state)) {
    const sA = Math.max(0.5, dieMean(u.attack) - elementPenalty(state, u)) * civVs(state, u.type, 'city'), sD = cityStrength(state, city, city.coastalDefense), dmg = civDamage(state, sA, sD).toDef;
    city.hp = Math.max(1, cityHp(state, city) - dmg);
    event(state, 'siege', `${state.content.units[u.type].name} (${pa.name}) bombarded ${city.name}: strength ${sA.toFixed(1)} vs ${sD.toFixed(1)}. ${city.name} took ${dmg} (${cityHp(state, city)}/${cityMaxHp(state, city)}).`, [u.owner, city.owner], city.tile, { city: city.id, win: true, bombard: true, dmg });
    return;
  }
  const text = `${state.content.units[u.type].name} (${pa.name}) bombarded ${city.name}: ${ra.value} vs ${dv}.`;
  if (healthOn(state)) {
    const dmg = Math.max(0, ra.value - dv + pierceOf(state, u));
    if (dmg > 0) city.hp = Math.max(1, cityHp(state, city) - dmg); // ships wear a city down, never take it
    event(state, 'siege', `${text} ${dmg ? `${city.name} took ${dmg} damage (${cityHp(state, city)}/${cityMaxHp(state, city)}).` : 'The walls held.'}`, [u.owner, city.owner], city.tile, { city: city.id, win: dmg > 0, bombard: true, dmg });
    return;
  }
  if (ra.value > dv) {
    let cracked = false;
    if (city.defense.length > 3) {
      let hi = 0;
      for (let i = 1; i < city.defense.length; i++) if (city.defense[i].value > city.defense[hi].value) hi = i;
      city.defense.splice(hi, 1);
      cracked = true;
    }
    event(state, 'siege', `${text} ${cracked ? 'A wall face crumbled.' : 'The walls are already at their weakest.'}`, [u.owner, city.owner], city.tile, { city: city.id, win: true, bombard: true });
  } else {
    if (u.shield > 0) u.shield--; else killUnit(state, u);
    event(state, 'siege', `${text} The shore guns answered.`, [u.owner, city.owner], city.tile, { city: city.id, win: false, bombard: true });
  }
}

function cityAssault(state: GameState, u: Unit, city: City, prev: number): boolean {
  if (isMonster(state, u)) { monsterRaid(state, u, city, prev); return false; }
  acted(state, u);
  gainXp(state, u, 5);
  callAllies(state, u.owner, city.owner);
  const pa = state.players[u.owner], pd = state.players[city.owner];
  const ra = roll(state, u.attack, elementPenalty(state, u));
  ra.value += breachOf(state, u);
  // Great Generals: a general nearby helps an assault too
  const gm = nearGeneral(state, u) ? GENERAL_BONUS : 0;
  if (gm && !civCombatOn(state)) ra.value = r1(ra.value * (1 + gm));
  const rd = roll(state, city.defense);
  seeFace(state, pd, u, 'attack', ra.index);
  if (!pd.seenUnitTypes.includes(u.type)) pd.seenUnitTypes.push(u.type);
  const win = ra.value > rd.value; // ties go to the defender
  let text = `${state.content.units[u.type].name} (${pa.name}) assaulted ${city.name}: ${ra.value} vs ${rd.value}.`;
  if (civCombatOn(state)) {
    // a melee assault: the city and the attacker both take damage; at no health left the city falls
    const sA = Math.max(0.5, (dieMean(u.attack) - elementPenalty(state, u) + breachOf(state, u)) * (1 - (1 - unitHp(state, u) / maxHp(state, u)) / 3)) * civVs(state, u.type, 'city') * (1 + gm), sD = cityStrength(state, city);
    const { toDef, toAtt } = civDamage(state, sA, sD);
    const tx = `${state.content.units[u.type].name} (${pa.name}) assaulted ${city.name}: strength ${sA.toFixed(1)} vs ${sD.toFixed(1)}.`;
    if (cityHp(state, city) - toDef > 0) {
      city.hp = cityHp(state, city) - toDef;
      const dies = u.shield > 0 ? (u.shield--, false) : wound(state, u, toAtt);
      if (dies) killUnit(state, u); else bounce(state, u, prev);
      event(state, 'siege', `${tx} ${city.name} took ${toDef} (${cityHp(state, city)}/${cityMaxHp(state, city)})${dies ? `; the ${state.content.units[u.type].name} fell` : `; the ${state.content.units[u.type].name} took ${toAtt}`}.`, [u.owner, city.owner], city.tile, { city: city.id, win: false, dmg: toDef });
      return false;
    }
    city.hp = Math.ceil(cityMaxHp(state, city) / 2);
    text = tx;
  } else if (healthOn(state)) {
    const dmg = win ? blow(ra.value - rd.value + pierceOf(state, u)) : 0;
    if (cityHp(state, city) - dmg > 0) {
      if (dmg) city.hp = cityHp(state, city) - dmg;
      bounce(state, u, prev);
      event(state, 'siege', `${text} ${dmg ? `${city.name} took ${dmg} damage (${cityHp(state, city)}/${cityMaxHp(state, city)}).` : 'The walls held.'}`, [u.owner, city.owner], city.tile, { city: city.id, win: false, dmg });
      return false;
    }
    city.hp = Math.ceil(cityMaxHp(state, city) / 2); // a taken city starts half mended
  } else if (!win) {
    if (u.shield > 0) { u.shield--; bounce(state, u, prev); } else killUnit(state, u);
    event(state, 'siege', `${text} The walls held.`, [u.owner, city.owner], city.tile, { city: city.id, win: false });
    return false;
  }
  u.tile = city.tile;
  if (razeOn(state)) {
    // Taken cities are destroyed: the city burns; a fallen capital (with Conquest) still ends its realm
    const fallen = city.capital && conquestOn(state) && !civDominationOn(state);
    fire(state, 'cityCaptured', { player: u.owner, unit: u, city, foe: pd.id, depth: 0 });
    razeCity(state, city);
    if (fallen) {
      endRealm(state, pd.id, u.owner);
      event(state, 'siege', `${text} The capital was razed. ${pd.name} is no more, and its cities lie in ruins.`, [], city.tile, { city: city.id, win: true, capital: true, razed: true });
    } else {
      let moved = '';
      if (city.capital) { const next = citiesOf(state, pd.id).sort((a, b) => a.id - b.id)[0]; if (next) { next.capital = true; moved = ` ${pd.name}'s capital moves to ${next.name}.`; } }
      event(state, 'siege', `${text} ${city.name} was razed to the ground.${moved}`, city.capital ? [] : [u.owner, pd.id], city.tile, { city: city.id, win: true, razed: true });
    }
    return true;
  }
  if (city.capital && (!conquestOn(state) || civDominationOn(state))) {
    // without Conquest (or with Civ 5 domination), a fallen capital is just a city: the realm's capital moves to its oldest remaining city
    city.capital = false;
    captureCity(state, city, u.owner);
    const next = citiesOf(state, pd.id).sort((a, b) => a.id - b.id)[0];
    if (next) next.capital = true;
    event(state, 'siege', `${text} ${city.name} was captured.${next ? ` ${pd.name}'s capital moves to ${next.name}.` : ''}`, [], city.tile, { city: city.id, win: true });
    fire(state, 'cityCaptured', { player: u.owner, unit: u, city, foe: pd.id, depth: 0 });
  } else if (city.capital) {
    destroyCapital(state, city, u.owner);
    event(state, 'siege', `${text} The capital fell. ${pd.name} is no more.`, [], city.tile, { city: city.id, win: true, capital: true });
  } else {
    captureCity(state, city, u.owner);
    event(state, 'siege', `${text} ${city.name} was captured.`, [u.owner, pd.id], city.tile, { city: city.id, win: true });
    fire(state, 'cityCaptured', { player: u.owner, unit: u, city, foe: pd.id, depth: 0 });
  }
  return true;
}

function captureCity(state: GameState, city: City, to: number) {
  city.owner = to;
  if (city.size !== undefined) { city.size = Math.max(1, city.size - 1); city.growth = 0; }
  city.build = null;
  city.progress = 0;
  city.stalled = undefined;
}

// ---------------------------------------------------------------- Seasons
// Spring, summer, autumn and winter turn in a cycle. Nothing else reads them: only abilities whose
// conditions name a season (and the seasonal verbs) care which one it is.

export const seasonsOn = (state: GameState) => mechanicOn(state, 'seasons');
export const seasonLength = (state: GameState) => state.settings.seasonLength ?? DEFAULT_SEASON_LENGTH;
function seasonIndex(state: GameState, turn = state.turn): number {
  return (Math.floor((turn - 1) / seasonLength(state)) + (state.seasonShift ?? 0)) % SEASONS.length;
}
export const currentSeason = (state: GameState): Season => SEASONS[seasonIndex(state)];
/** Turns until the season turns (on its own). */
export function seasonTurnsLeft(state: GameState): number {
  const len = seasonLength(state);
  return len - ((state.turn - 1) % len);
}

// ---------------------------------------------------------------- Social policies
// Culture builds up each turn (every city, plus buildings and effects that make it); it is spent on policies.
// A branch opens with one adoption; its policies follow; adopting them all grants the branch's crown.

export const policiesOn = (state: GameState) => mechanicOn(state, 'policies') && !!state.content.policies;
/** Policies adopted (branch openings count; crowns do not). */
export const adoptedCount = (p: PlayerState) => (p.policies ?? []).filter(x => !x.startsWith('crown:')).length;
export interface CulturePart { label: string; amount: number }
/** Culture per turn, and where it comes from. */
export function cultureBreakdown(state: GameState, p: PlayerState): { total: number; parts: CulturePart[] } {
  const parts: CulturePart[] = [];
  const cities = citiesOf(state, p.id);
  if (cities.length) parts.push({ label: `${cities.length} ${cities.length === 1 ? 'city' : 'cities'}`, amount: cities.length * CULTURE_PER_CITY });
  const group = new Map<string, number>();
  const addG = (label: string, n: number) => { if (n) group.set(label, (group.get(label) ?? 0) + n); };
  for (const c of cities) for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b].effects, 'culture')) if (e.action.kind === 'culture') addG(state.content.buildings[b].name, e.action.amount);
  for (const e of FOOD_PASSIVE(state, p.globalEffects, 'culture')) if (e.action.kind === 'culture') addG(e.name, e.action.amount);
  if (religionOn(state)) addG('faith', faithGift(state, p, 'culture'));
  if (cityStatesOn(state)) addG('city-states', minorBonus(state, p, 'culture'));
  for (const [label, amount] of group) parts.push({ label, amount });
  return { total: Math.max(0, parts.reduce((s, x) => s + x.amount, 0)), parts };
}
/** Culture the next adoption costs: it rises with every policy, and a little with every city. */
export function policyCost(state: GameState, p: PlayerState): number {
  const n = adoptedCount(p), cities = Math.max(1, citiesOf(state, p.id).length);
  return Math.round((8 + 6 * n + n * n) * (1 + 0.12 * (cities - 1)));
}
/** Why this realm can't adopt this ('branch:<id>' or a policy id) now; '' if it can. */
export function policyProblem(state: GameState, p: PlayerState, id: string, ignoreCulture = false): string {
  const pc = state.content.policies;
  if (!policiesOn(state) || !pc) return 'policies are off';
  const mine = p.policies ?? [];
  if (mine.includes(id)) return 'already adopted';
  if (id.startsWith('branch:')) {
    const b = pc.branches[id.slice(7)];
    if (!b) return 'unknown';
    if (p.known.length < b.minKnown) return `opens after ${b.minKnown} discoveries`;
    if (b.excludes && mine.includes(`branch:${b.excludes}`)) return `shut out by ${pc.branches[b.excludes].name}`;
  } else {
    const pol = pc.policies[id];
    if (!pol) return 'unknown';
    if (!mine.includes(`branch:${pol.branch}`)) return `open ${pc.branches[pol.branch].name} first`;
    if (pol.requires && !mine.includes(pol.requires)) return `needs ${pc.policies[pol.requires].name} first`;
    if (pol.culture && !p.known.includes(pol.culture)) return `opens with ${state.content.knowledge[pol.culture]?.name ?? 'a discovery'} (Culture tree)`;
  }
  if (!ignoreCulture && (p.culture ?? 0) < policyCost(state, p)) return `needs ${policyCost(state, p)} culture`;
  return '';
}
function adoptPolicy(state: GameState, p: PlayerState, id: string) {
  const pc = state.content.policies!;
  if (policyProblem(state, p, id)) return;
  p.culture = (p.culture ?? 0) - policyCost(state, p);
  (p.policies ??= []).push(id);
  const isBranch = id.startsWith('branch:');
  const b = isBranch ? pc.branches[id.slice(7)] : pc.branches[pc.policies[id].branch];
  const eff = isBranch ? b.opener : pc.policies[id].effect;
  if (!p.globalEffects.includes(eff)) p.globalEffects.push(eff);
  event(state, 'policy', isBranch ? `${p.name} embraced ${b.name}.` : `${p.name} adopted ${pc.policies[id].name}.`, [], undefined, { policy: id });
  // every policy of the branch adopted: its crown
  if (!p.policies.includes(`crown:${b.id}`) && b.policies.every(x => pc.policies[x].culture || p.policies!.includes(x)) && p.policies.includes(`branch:${b.id}`)) {
    p.policies.push(`crown:${b.id}`);
    if (!p.globalEffects.includes(b.crown)) p.globalEffects.push(b.crown);
    event(state, 'policy', `${p.name} completed ${b.name} and wears its crown.`, [], undefined, { crown: b.id });
  }
}

// ---------------------------------------------------------------- Gold
// Cities make gold each turn (the capital more; buildings and effects with the coin verb add to it). Units and
// buildings cost upkeep. A realm whose treasury would run dry disbands units until it can pay. Gold buys what a
// city is building (not a wonder), finished this turn, and tiles next to a city's land.
export const goldOn = (state: GameState) => mechanicOn(state, 'gold');
export interface GoldPart { label: string; amount: number }
/** Gold a unit costs each turn: founders nothing, the rest 1 (2 from tier 3). */
export function unitUpkeep(state: GameState, typeId: string): number {
  const d = state.content.units[typeId];
  if (!d || d.monster || d.canFound) return 0;
  return d.tier >= 3 ? 2 : 1;
}
/** Civ 5 upkeep (with Gold): a few units free, each one past them a little dearer, all of it rising over the turns. */
export const civUpkeepOn = (state: GameState) => mechanicOn(state, 'civUpkeep');
/** Civ 5 deficit (with Gold): an empty treasury takes the shortfall from research (or culture); units go only after DEBT_TURNS rounds in debt. */
export const civDeficitOn = (state: GameState) => mechanicOn(state, 'civDeficit');
export const DEBT_TURNS = 5;
/**
 * Gold all of a realm's units cost each turn. Without Civ 5 upkeep: the sum of each unit's cost.
 * With it: the first freeUnits units that cost gold are free; past them, 1 gold a unit plus 1 for every 4 of them,
 * times (100 + turn)% (rounded down), so a few early units cost nothing and a big army grows dear.
 */
export function unitsUpkeep(state: GameState, pid: number, units = unitsOf(state, pid)): number {
  const paying = units.filter(u => unitUpkeep(state, u.type) > 0);
  if (!civUpkeepOn(state)) return paying.reduce((n, u) => n + unitUpkeep(state, u.type), 0);
  const paid = Math.max(0, paying.length - (state.settings.freeUnits ?? 2));
  return Math.floor((paid + Math.floor(paid / 4)) * (100 + state.turn) / 100);
}
/** Gold a building costs each turn: the first tier and wonders nothing, the rest 1. */
export function buildingUpkeep(state: GameState, id: string): number {
  const d = state.content.buildings[id];
  return !d || d.wonder || d.tier < 2 ? 0 : 1;
}
/** Gold per turn: income and upkeep, and where each comes from. */
export function goldBreakdown(state: GameState, p: PlayerState): { income: GoldPart[]; upkeep: GoldPart[]; net: number } {
  const cities = citiesOf(state, p.id), income: GoldPart[] = [], upkeep: GoldPart[] = [];
  if (cities.length) income.push({ label: `${cities.length} ${cities.length === 1 ? 'city' : 'cities'}`, amount: cities.length * GOLD_PER_CITY });
  if (cities.some(c => c.capital)) income.push({ label: 'the capital', amount: GOLD_CAPITAL });
  // buildings and abilities, markets, worked tiles, trade, faith, roads, city-states: see the hooks at the end
  runHooks(state, 'goldIncome', p, cities, (label, n) => { if (n) income.push({ label, amount: n }); });
  const units = unitsUpkeep(state, p.id);
  if (units) upkeep.push({ label: civUpkeepOn(state) ? `units (${state.settings.freeUnits ?? 2} free)` : 'units', amount: units });
  const blds = cities.reduce((n, c) => n + c.buildings.reduce((m, b) => m + buildingUpkeep(state, b), 0), 0);
  if (blds) upkeep.push({ label: 'buildings', amount: blds });
  const net = income.reduce((n, x) => n + x.amount, 0) - upkeep.reduce((n, x) => n + x.amount, 0);
  return { income, upkeep, net };
}
/** A build in words ("a Spearman", "the Granary"). */
function buildLabel(state: GameState, build: string): string {
  const [kind, id] = build.split(':');
  return kind === 'unit' ? `a ${state.content.units[id]?.name ?? 'unit'}` : kind === 'work' ? `a ${state.content.works?.[id]?.name ?? 'work'}` : kind === 'route' ? `a caravan to ${state.cities[+id]?.name ?? 'a city'}` : `the ${state.content.buildings[id]?.name ?? 'building'}`;
}
/** Gold to buy what this city is building now (null: it can't be bought). */
export function buyPrice(state: GameState, c: City, build = c.build): number | null {
  if (!build) return null;
  const [kind, id] = build.split(':');
  if (kind === 'building' && state.content.buildings[id]?.wonder) return null;
  const left = Math.max(0, buildCost(state, c, build) - (build === c.build ? c.progress : 0));
  return left ? Math.max(1, Math.ceil(left * GOLD_PER_PRODUCTION)) : null;
}
/** Why this city can't buy what it is building now; '' if it can. */
export function buyProblem(state: GameState, c: City, terr = territory(state)): string {
  const p = state.players[c.owner];
  if (!goldOn(state)) return 'gold is off';
  if (!c.build) return 'nothing to buy';
  const price = buyPrice(state, c);
  if (price === null) return c.build.startsWith('building:') && state.content.buildings[c.build.split(':')[1]]?.wonder ? 'wonders cannot be bought' : 'already done';
  const missing = Object.entries(buildResources(state, c.build)).filter(([r, n]) => (p.resources[r] ?? 0) < n);
  if (missing.length) return `needs ${missing.map(([r, n]) => `${n} ${state.content.resources[r]?.name ?? r}`).join(', ')}`;
  if (c.build.startsWith('unit:')) {
    const id = c.build.split(':')[1];
    if (foodOn(state) && foodSpare(state, c.owner, terr) < typeFood(state, id)) return 'not enough spare Food';
  }
  if ((p.gold ?? 0) < price) return `costs ${price} gold`;
  return '';
}
/** Tiles this city could buy, with their price: next to its land, within 2 of its reach, and no one's. */
export function buyableTiles(state: GameState, c: City, terr = territory(state)): Record<number, number> {
  const grid = gridOf(state), own = new Set(cityTiles(state, c, terr)), out: Record<number, number> = {};
  const n = c.bought?.length ?? 0;
  for (const t of grid.within(c.tile, c.radius + 2)) {
    if (terr[t] !== -1 || own.has(t) || !grid.neighbors(t).some(x => own.has(x))) continue;
    out[t] = 10 + 6 * Math.max(1, grid.distance(c.tile, t) - c.radius) + 4 * n;
  }
  return out;
}
/** Pay upkeep; when the treasury can't, disband units (the costliest first) until it can (with Civ 5 deficit, see payDeficit). */
function payGold(state: GameState, p: PlayerState) {
  const gb = goldBreakdown(state, p);
  p.gold = (p.gold ?? 0) + gb.net;
  if (civDeficitOn(state)) return payDeficit(state, p);
  const lost: string[] = [];
  while (p.gold < 0) {
    const u = disbandable(state, p);
    if (!u) break;
    const before = unitsUpkeep(state, p.id);
    lost.push(state.content.units[u.type].name);
    killUnit(state, u);
    p.gold += before - unitsUpkeep(state, p.id);
  }
  if (p.gold < 0) p.gold = 0;
  if (lost.length) event(state, 'gold', `${p.name} could not pay its upkeep: ${lost.length === 1 ? `a ${lost[0]} was` : `${lost.length} units were`} disbanded.`, [p.id], undefined, { disbanded: lost.length });
}
/** The unit a realm that can't pay disbands first: the costliest, then the newest (none while units cost nothing). */
function disbandable(state: GameState, p: PlayerState): Unit | undefined {
  if (!unitsUpkeep(state, p.id)) return undefined;
  return unitsOf(state, p.id).filter(x => unitUpkeep(state, x.type) > 0 && x.carriedBy === undefined).sort((a, b) => unitUpkeep(state, b.type) - unitUpkeep(state, a.type) || b.id - a.id)[0];
}
/**
 * Civ 5 deficit: the treasury stops at 0 and the gold it is short comes out of research toward the current
 * discovery (with Science; otherwise out of stored culture). After DEBT_TURNS rounds in a row in debt, one unit
 * is disbanded each round until the realm pays its way again; the round before, a warning.
 */
function payDeficit(state: GameState, p: PlayerState) {
  if (p.gold! >= 0) { delete p.debtTurns; return; }
  const short = -p.gold!;
  p.gold = 0;
  p.debtTurns = (p.debtTurns ?? 0) + 1;
  let from = '';
  if (scienceOn(state) && p.research) { p.research.progress = Math.max(0, p.research.progress - short); from = ', taken from its research'; }
  else if (cultureOn(state)) { p.culture = Math.max(0, (p.culture ?? 0) - short); from = ', taken from its culture'; }
  const u = p.debtTurns >= DEBT_TURNS ? disbandable(state, p) : undefined;
  if (u) {
    const name = state.content.units[u.type].name;
    killUnit(state, u);
    event(state, 'gold', `${p.name} has been in debt for ${p.debtTurns} rounds (${short} gold short${from}): a ${name} was disbanded.`, [p.id], undefined, { disbanded: 1 });
  } else event(state, 'gold', `${p.name}'s treasury is empty: ${short} gold short${from}.${p.debtTurns === DEBT_TURNS - 1 && disbandable(state, p) ? ' Next round in debt, a unit will be disbanded.' : ''}`, [p.id]);
}

// ---------------------------------------------------------------- Civics as choices
// Decisions open as a realm makes discoveries or grows (in cities); each offers two lasting options. A pick adds
// its effect for good and moves the realm along ideology axes; leaning far enough toward a pole brings that
// pole's effects (POLE_STEPS), which go again if the realm drifts back.
export const civicsOn = (state: GameState) => mechanicOn(state, 'civics') && !!state.content.civics;
export function civicsOf(p: PlayerState): { chosen: Record<string, 0 | 1>; axes: number[] } {
  return (p.civics ??= { chosen: {}, axes: AXES.map(() => 0) });
}
/** Decisions this realm faces now (open, and not yet decided). */
export function openCivics(state: GameState, p: PlayerState): CivicDef[] {
  if (!civicsOn(state)) return [];
  const chosen = p.civics?.chosen ?? {}, cities = citiesOf(state, p.id).length;
  return Object.values(state.content.civics!.civics).filter(c => chosen[c.id] === undefined && p.known.length >= c.minKnown && cities >= c.minCities).sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
}
/** The pole effects a realm holds for where it stands. */
export function poleEffects(state: GameState, p: PlayerState): string[] {
  const poles = state.content.civics?.poles ?? [], axes = p.civics?.axes ?? [], out: string[] = [];
  poles.forEach((pp, a) => {
    const v = axes[a] ?? 0, k = v < 0 ? 0 : 1;
    POLE_STEPS.forEach((step, i) => { if (Math.abs(v) >= step && pp[k]?.[i]) out.push(pp[k][i]); });
  });
  return out;
}
function syncPoles(state: GameState, p: PlayerState) {
  const all = new Set((state.content.civics?.poles ?? []).flat(2).filter(Boolean));
  const before = p.globalEffects.filter(e => all.has(e));
  const now = poleEffects(state, p);
  p.globalEffects = p.globalEffects.filter(e => !all.has(e)).concat(now);
  for (const e of now) if (!before.includes(e)) event(state, 'civic', `${p.name} now holds to ${state.content.effects[e]?.name ?? 'an ideal'}: ${state.content.effects[e]?.text ?? ''}`, [p.id], undefined, { pole: e });
}
/** Move a realm along an axis (clamped), and keep its pole effects in step. */
export function shiftAxis(state: GameState, p: PlayerState, axis: number, amount: number) {
  const c = civicsOf(p);
  c.axes[axis] = Math.max(-AXIS_LIMIT, Math.min(AXIS_LIMIT, (c.axes[axis] ?? 0) + amount));
  syncPoles(state, p);
}
function decideCivic(state: GameState, p: PlayerState, id: string, choice: 0 | 1) {
  const def = state.content.civics!.civics[id];
  if (!def || !openCivics(state, p).some(c => c.id === id) || (choice !== 0 && choice !== 1)) return;
  const opt = def.options[choice];
  civicsOf(p).chosen[id] = choice;
  p.globalEffects.push(opt.effect);
  event(state, 'civic', `${p.name} settled ${def.name}: ${opt.name}.`, [], undefined, { civic: id, choice });
  for (const sh of opt.shifts) shiftAxis(state, p, sh.axis, sh.amount);
}

// ---------------------------------------------------------------- Governments
// A realm takes a government (its bonus, and its slots) and fills the slots with policy cards: a card sits in a
// slot of its kind or in a wildcard slot. Cards may be swapped every turn, for free; the government may change
// once every GOVERNMENT_COOLDOWN turns. What sits in power and in the slots is in p.globalEffects while it holds.
export const governmentsOn = (state: GameState) => mechanicOn(state, 'governments') && !!state.content.governments;
/** Wildcard slots the realm's buildings add (the charter verb). */
export function charterSlots(state: GameState, p: PlayerState): number {
  let n = 0;
  for (const c of citiesOf(state, p.id)) for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b]?.effects ?? [], 'charter')) if (e.action.kind === 'charter') n += e.action.amount;
  return n;
}
/** The slots the realm has now (none without a government). */
export function slotsOf(state: GameState, p: PlayerState, govId = p.government): Record<SlotKind, number> {
  const g = govId ? state.content.governments?.governments[govId] : undefined;
  if (!g) return { military: 0, economic: 0, diplomatic: 0, wildcard: 0 };
  return { ...g.slots, wildcard: g.slots.wildcard + charterSlots(state, p) };
}
/** Do these cards fit these slots (each in a slot of its kind, the rest in wildcards)? */
export function cardsFit(state: GameState, slots: Record<SlotKind, number>, cards: string[]): boolean {
  const cc = state.content.governments!.cards;
  let over = 0;
  for (const k of ['military', 'economic', 'diplomatic'] as const) over += Math.max(0, cards.filter(c => cc[c]?.kind === k).length - slots[k]);
  return over <= slots.wildcard;
}
/** Why this realm can't take this government now; '' if it can. */
export function governmentProblem(state: GameState, p: PlayerState, id: string): string {
  const g = state.content.governments?.governments[id];
  if (!governmentsOn(state) || !g) return 'unknown';
  if (p.government === id) return 'in power';
  if (p.known.length < g.minKnown) return `opens after ${g.minKnown} discoveries`;
  const wait = p.government && p.governedSince !== undefined ? p.governedSince + GOVERNMENT_COOLDOWN - state.turn : 0;
  if (wait > 0) return `the government can change again in ${wait} ${wait === 1 ? 'turn' : 'turns'}`;
  return '';
}
/** Why this realm can't slot this card; '' if it can (room in the slots is checked apart). */
export function cardProblem(state: GameState, p: PlayerState, id: string): string {
  const c = state.content.governments?.cards[id];
  if (!governmentsOn(state) || !c) return 'unknown';
  if (!p.government) return 'take a government first';
  if (p.known.length < c.minKnown) return `opens after ${c.minKnown} discoveries`;
  return '';
}
/** The cards kept from this wish: allowed ones, in order, while they fit the slots. */
export function fitCards(state: GameState, p: PlayerState, wish: string[], govId = p.government): string[] {
  const slots = slotsOf(state, p, govId), out: string[] = [];
  const save = p.government; p.government = govId;
  for (const c of wish) if (!out.includes(c) && !cardProblem(state, p, c) && cardsFit(state, slots, [...out, c])) out.push(c);
  p.government = save;
  return out;
}
const dropEffect = (p: PlayerState, e: string | undefined) => { const i = e ? p.globalEffects.indexOf(e) : -1; if (i >= 0) p.globalEffects.splice(i, 1); };
/** Take a government and/or set the cards; and keep the cards within the slots (a lost charter city shrinks them). */
function applyGovernment(state: GameState, p: PlayerState, o?: { id?: string; cards?: string[] }) {
  const gc = state.content.governments!;
  const oldGov = p.government, oldCards = [...(p.cards ?? [])];
  let gov = oldGov;
  if (o?.id && o.id !== oldGov && !governmentProblem(state, p, o.id)) gov = o.id;
  const cards = fitCards(state, p, o?.cards ?? oldCards, gov);
  if (gov === oldGov && cards.length === oldCards.length && cards.every((c, i) => c === oldCards[i])) return;
  dropEffect(p, oldGov ? gc.governments[oldGov]?.effect : undefined);
  for (const c of oldCards) dropEffect(p, gc.cards[c]?.effect);
  if (gov !== oldGov) { p.government = gov; p.governedSince = state.turn; event(state, 'government', `${p.name} took up ${gc.governments[gov!].name}.`, [], undefined, { government: gov }); }
  p.cards = cards;
  if (gov) p.globalEffects.push(gc.governments[gov].effect);
  for (const c of cards) p.globalEffects.push(gc.cards[c].effect);
  const added = cards.filter(c => !oldCards.includes(c));
  if (added.length && gov === oldGov) event(state, 'government', `${p.name} slotted ${added.map(c => gc.cards[c].name).join(', ')}.`, [p.id], undefined, { cards: added });
}

// ---------------------------------------------------------------- Three trees
// The Culture tree and the Magic tree are knowledge of their own (KnowledgeDef.tree). Each is pondered or
// researched like the Knowledge tree, with its own power (culture, magic) and its own topic or goal. The rules
// are the Knowledge tree's: while a tree is worked, the player's pondering fields hold that tree's (withLane).
export const cultureTreeOn = (state: GameState) => mechanicOn(state, 'cultureTree');
export const magicTreeOn = (state: GameState) => mechanicOn(state, 'magicTree');
/** Is culture in play at all (social policies, or the Culture tree)? */
export const cultureOn = (state: GameState) => policiesOn(state) || cultureTreeOn(state);
/** The trees in this match, the Knowledge tree first. */
export function lanesOf(state: GameState): Lane[] {
  return ['knowledge', ...(cultureTreeOn(state) ? ['culture' as const] : []), ...(magicTreeOn(state) ? ['magic' as const] : [])];
}
let LANE: Lane = 'knowledge';
/** The tree being worked right now. */
export const currentLane = () => LANE;
export const laneOf = (k: KnowledgeDef | undefined): Lane => k?.tree ?? 'knowledge';
/** Is this discovery in the tree being worked? */
export const inLane = (k: KnowledgeDef | undefined) => laneOf(k) === LANE;
/** Refinements (techs) belong to a tree too: spells' to the Magic tree when it is in play. */
export function techLane(state: GameState, topic: string): Lane { return topic.startsWith('spell:') && magicTreeOn(state) ? 'magic' : 'knowledge'; }
/** Run fn with this player's pondering fields (topic, thought, barren, research) holding the given tree's. */
export function withLane<T>(state: GameState, p: PlayerState, lane: Lane, fn: () => T): T {
  if (lane === LANE) return fn();
  if (LANE !== 'knowledge') throw new Error('nested trees');
  const ls = ((p.lanes ??= {})[lane as 'culture' | 'magic'] ??= { ponderTopic: '', ponder: {}, barren: [] });
  const saved = { ponderTopic: p.ponderTopic, ponder: p.ponder, barren: p.barren, research: p.research };
  p.ponderTopic = ls.ponderTopic; p.ponder = ls.ponder; p.barren = ls.barren; p.research = ls.research;
  LANE = lane;
  try { return fn(); } finally {
    ls.ponderTopic = p.ponderTopic; ls.ponder = p.ponder; ls.barren = p.barren; ls.research = p.research;
    if (!ls.research) delete ls.research;
    p.ponderTopic = saved.ponderTopic; p.ponder = saved.ponder; p.barren = saved.barren; p.research = saved.research;
    if (!saved.research) delete p.research;
    LANE = 'knowledge';
  }
}
/** Could pondering this topic lead anywhere in the tree being worked? (Every topic counts in the Knowledge tree.) */
export function topicUseful(state: GameState, p: PlayerState, topic: Topic): boolean {
  if (LANE === 'knowledge') return true;
  if (Object.values(state.content.knowledge).some(k => inLane(k) && !k.partOf && !p.known.includes(k.id) && k.sources.includes(topic))) return true;
  return techLane(state, topic) === LANE && !!techFor(state.content, topic, p.techLevels[topic] ?? 0);
}
/** Magic per turn: every city makes 1, and buildings and abilities that make magic add more. */
export function magicBreakdown(state: GameState, p: PlayerState): { total: number; parts: CulturePart[] } {
  const parts: CulturePart[] = [];
  const cities = citiesOf(state, p.id);
  if (cities.length) parts.push({ label: `${cities.length} ${cities.length === 1 ? 'city' : 'cities'}`, amount: cities.length });
  const group = new Map<string, number>();
  const addG = (label: string, n: number) => { if (n) group.set(label, (group.get(label) ?? 0) + n); };
  for (const c of cities) for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b].effects, 'mana')) if (e.action.kind === 'mana') addG(state.content.buildings[b].name, e.action.amount);
  for (const e of FOOD_PASSIVE(state, p.globalEffects, 'mana')) if (e.action.kind === 'mana') addG(e.name, e.action.amount);
  for (const [label, amount] of group) parts.push({ label, amount });
  return { total: Math.max(0, parts.reduce((s, x) => s + x.amount, 0)), parts };
}
/** The power that works a tree: ponder power, culture or magic per turn. */
export function lanePower(state: GameState, p: PlayerState, lane: Lane): { total: number; parts: PonderPart[] } {
  return lane === 'culture' ? cultureBreakdown(state, p) : lane === 'magic' ? magicBreakdown(state, p) : ponderBreakdown(state, p);
}

// ---------------------------------------------------------------- Wonders
export const wondersOn = (state: GameState) => mechanicOn(state, 'wonders');
/** The city that holds a wonder, if anyone raised it. */
export function wonderCity(state: GameState, id: string): City | undefined {
  return Object.values(state.cities).find(c => c.buildings.includes(id));
}
/** Building slots a city has used (wonders take none). */
/** Building slots a city has (Civ 5 buildings: no limit). */
export const buildingSlotsOf = (state: GameState) => civBuildingsOn(state) ? Infinity : state.settings.buildingSlots;
export function slotsUsed(state: GameState, c: City): number {
  return c.buildings.filter(b => !state.content.buildings[b]?.wonder).length;
}

/** Taken cities: is a fallen city destroyed rather than taken? */
export const razeOn = (state: GameState) => mechanicOn(state, 'razeCities');
function razeCity(state: GameState, city: City) {
  delete state.cities[city.id];
}
/** A realm whose capital was razed (Conquest): it ends, and its other cities are razed too. */
function endRealm(state: GameState, loser: number, by: number) {
  const p = state.players[loser];
  p.alive = false;
  p.eliminatedTurn = state.turn;
  for (const u of unitsOf(state, loser)) if (state.units[u.id]) killUnit(state, u);
  for (const c of citiesOf(state, loser)) { razeCity(state, c); event(state, 'razed', `${c.name} was abandoned and razed.`, [], c.tile, { city: c.id, by }); }
}

function destroyCapital(state: GameState, city: City, by: number) {
  const loser = city.owner;
  delete state.cities[city.id];
  const p = state.players[loser];
  p.alive = false;
  p.eliminatedTurn = state.turn;
  for (const u of unitsOf(state, loser)) if (state.units[u.id]) killUnit(state, u);
  for (const c of citiesOf(state, loser)) captureCity(state, c, by);
}

// ---------------------------------------------------------------- orders validation

/**
 * Trim a requested path to what the unit may try. Besides normal steps, the last step may be:
 * a land unit boarding a friendly carrier on water, a strike across the shore (water units onto land,
 * land units with the ability onto water). Whether that happens is decided when the step resolves.
 */
export function validPath(state: GameState, u: Unit, path: number[]): number[] {
  const grid = gridOf(state);
  const out: number[] = [];
  // Moves at once: what the unit already spent this turn
  let cur = u.tile, spent = state.spentNow?.[u.id] ?? 0;
  const max = moveAllowance(state, u);
  const terr = civPactsOn(state) ? territory(state) : undefined;
  for (const t of path) {
    // Civ 5 agreements: no stepping into another realm's land in peace without open borders
    if (terr && closedTo(state, u, cur, t, terr)) break;
    // Roads: a step along a road costs less than a whole move
    if (spent >= max - 1e-9) break;
    if (!grid.isAdjacent(cur, t)) break;
    spent += stepCost(state, u, cur, t);
    // Embarking: no attack from the water or across the shore, and stepping between land and water ends the move
    if (civEmbarkOn(state) && state.content.units[u.type]?.domain === 'land' && u.domain === 'amphibious' && isWater(state, cur) !== isWater(state, t)) {
      const foe = unitAt(state, t), city = cityAt(state, t);
      if ((foe && foe.owner !== u.owner) || (city && city.owner !== u.owner)) break;
      if (terrainOk(state, u.domain, t)) out.push(t);
      break;
    }
    if (embarked(state, u) && (unitAt(state, t)?.owner ?? u.owner) !== u.owner) break;
    if (terrainOk(state, u.domain, t)) { out.push(t); cur = t; continue; }
    const water = isWater(state, t);
    if (u.domain === 'land' && water) {
      const car = unitAt(state, t);
      if ((car && car.owner === u.owner && carryCapacity(state, car) > 0) || canStrikeWater(state, u)) out.push(t);
    } else if (u.domain === 'water' && !water) out.push(t);
    break;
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
    defense: cloneDie(state.content.cityDefense), founded: state.turn, coastalDefense: 0,
  };
  if (capital) city.defense.push({ value: 6 });
  if (capital && civDominationOn(state) && !Object.values(state.cities).some(c => c.original === owner)) city.original = owner;
  if (populationOn(state)) { city.size = 1; city.growth = 0; city.focus = 'balanced'; }
  state.cities[id] = city;
  if (state.works?.[tile] !== undefined) delete state.works[tile];
  revealAround(state, state.players[owner], tile, city.radius + state.settings.cityVision);
  return city;
}

export function spawnUnit(state: GameState, owner: number, typeId: string, tile: number): Unit {
  const p = state.players[owner];
  const st = playerUnitStats(state, p, typeId);
  const id = state.nextId++;
  const u: Unit = {
    id, owner, type: typeId, tile, attack: cloneDie(st.attack), defense: cloneDie(st.defense), movement: st.movement,
    tempMove: 0, shield: 0, startTile: tile, moved: false, domain: st.domain,
    upgrades: (p.upgrades ?? []).filter(x => x.subject.unit === typeId).length,
  };
  state.units[id] = u;
  if (!p.seenUnitTypes.includes(typeId)) p.seenUnitTypes.push(typeId);
  p.seenFaces[typeId] = { attack: u.attack.map((_, i) => i), defense: u.defense.map((_, i) => i) };
  return u;
}

/** The lowest-tier land fighters of the tree (no settlers, support units, ships or monsters), shuffled on a seed of their own. */
export function earlyFighters(state: GameState, label: string): string[] {
  const c = state.content;
  const fighters = Object.values(c.units).filter(u => !u.monster && !u.canFound && !u.canWork && !u.support && u.domain !== 'water' && u.id !== c.settler)
    .sort((a, b) => a.tier - b.tier || a.id.localeCompare(b.id));
  if (!fighters.length) return [];
  const low = fighters[0].tier;
  const out = Rng.derive(state.seed, label).shuffle(fighters.filter(u => u.tier === low).map(u => u.id));
  // Civ 5 roster: the units that need no discovery come first, in roster order
  const basics = fighters.filter(u => u.civ?.basic).map(u => u.id);
  return basics.length ? [...basics, ...out.filter(id => !basics.includes(id))] : out;
}
/**
 * Starting units: every realm begins with n units beside its capital, the same kinds for all. The kinds are the
 * earliest land fighters of the tree (no settlers, support units, ships or monsters), dealt round from a shuffle
 * on their own seed. Returns the kinds, with counts, for the world event.
 */
export function placeStartUnits(state: GameState, n: number): string[] {
  const c = state.content;
  const pool = earlyFighters(state, 'startunits');
  if (!pool.length) return [];
  const kinds = Array.from({ length: n }, (_, i) => pool[i % pool.length]);
  for (const p of state.players) {
    if (p.wild) continue;
    const cap = Object.values(state.cities).find(x => x.owner === p.id && x.capital);
    // with Start with a settler there is no capital yet: the units gather round the settler
    const home = cap?.tile ?? unitsOf(state, p.id).find(u => u.type === c.settler)?.tile;
    if (home === undefined) continue;
    for (const k of kinds) {
      const def = c.units[k], t = cap ? spawnTile(state, cap, def, p.id) : freeTileNear(state, home, { id: -1, owner: p.id, domain: def.domain }, 2);
      if (t !== undefined) spawnUnit(state, p.id, k, t);
    }
  }
  const counts = new Map<string, number>();
  for (const k of kinds) counts.set(k, (counts.get(k) ?? 0) + 1);
  return [...counts].map(([k, m]) => `${m > 1 ? `${m} ` : 'a '}${c.units[k].name}`);
}

/** Where a newly built unit appears: the city tile for land units, nearby water for ships. */
function spawnTile(state: GameState, c: City, def: UnitTypeDef, owner: number): number | undefined {
  const probe = { id: -1, owner, domain: def.domain };
  if (def.domain !== 'water' && placeOk(state, probe, c.tile)) return c.tile;
  return freeTileNear(state, c.tile, probe, c.radius + 1);
}

// ---------------------------------------------------------------- the turn

export function resolveTurn(state: GameState, allOrders: Orders[]): GameState {
  if (state.winner !== null) return state;
  if (sequentialOn(state)) { resolveStep(state, allOrders); simplifyAllDice(state); return state; }
  state.events = [];
  const byPlayer = new Map<number, Orders>();
  // canonical order (by player id) so the outcome never depends on submission order
  for (const o of [...allOrders].sort((a, b) => a.player - b.player)) if (state.players[o.player]?.alive) byPlayer.set(o.player, o);
  if (state.wild !== undefined) byPlayer.set(state.wild, monsterOrders(state));
  act(state, byPlayer);
  endRound(state);
  simplifyAllDice(state);
  return state;
}

/**
 * The simplest die that rolls the same: when every kind of face appears a multiple of the same number of times,
 * divide them all down (2 2 6 6 8 8 rolls exactly as 2 6 8; 2 2 6 8 stays). Faces count as the same only when
 * they match in everything: value, ability and how long they last. Changes the die in place, keeping face order.
 */
export function simplifyDie(d: Die): Die {
  if (d.length < 2) return d;
  const key = (f: Face) => `${f.value}|${f.effect ?? ''}|${f.until ?? ''}`;
  const counts = new Map<string, number>();
  for (const f of d) counts.set(key(f), (counts.get(key(f)) ?? 0) + 1);
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const g = [...counts.values()].reduce(gcd);
  if (g <= 1) return d;
  const left = new Map([...counts].map(([k, n]) => [k, n / g]));
  const kept = d.filter(f => { const k = key(f), n = left.get(k)!; if (n <= 0) return false; left.set(k, n - 1); return true; });
  d.splice(0, d.length, ...kept);
  return d;
}
/** Every die in play, simplified: units, cities, and the realms' upgraded unit types. */
function simplifyAllDice(state: GameState) {
  for (const u of Object.values(state.units)) { simplifyDie(u.attack); simplifyDie(u.defense); }
  for (const c of Object.values(state.cities)) simplifyDie(c.defense);
  for (const p of state.players) for (const m of Object.values(p.unitMods)) { simplifyDie(m.attack); simplifyDie(m.defense); }
}

// ---------------------------------------------------------------- victory (each condition optional)

export const winOn = (state: GameState, id: keyof Mechanics) => !!(state.settings.mechanics ?? DEFAULT_MECHANICS_FALLBACK)[id];
const DEFAULT_MECHANICS_FALLBACK: Partial<Mechanics> = { winConquest: true };
export const conquestOn = (state: GameState) => winOn(state, 'winConquest');
/** Civ 5 domination (with Conquest): a taken capital is just a city; win by holding every original capital. */
export const civDominationOn = (state: GameState) => mechanicOn(state, 'civDomination');
export const vset = (state: GameState): Required<NonNullable<GameState['settings']['victory']>> => ({ ...DEFAULT_VICTORY, ...state.settings.victory });

/** The land tile nearest the middle of the map, away from every capital. */
export function pickCentre(state: GameState): number {
  const grid = gridOf(state);
  // the first world only: its own centre (Two worlds draws the second beside it)
  let w = 0, h = 0;
  for (let t = 0; t < grid.cells; t++) for (const p of grid.polygon(t)) { if (p.x > w) w = p.x; if (p.y > h) h = p.y; }
  const mid = { x: w / 2, y: h / 2 };
  let best = 0, bd = Infinity;
  for (let t = 0; t < grid.cells; t++) {
    if (isWater(state, t) || cityAt(state, t)) continue;
    const c = grid.center(t);
    const d = (c.x - mid.x) ** 2 + (c.y - mid.y) ** 2;
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}

/** A realm's score: cities, discoveries, buildings, army, wealth, and acclaim. */
export function scoreOf(state: GameState, pid: number): number {
  const p = state.players[pid];
  if (!p.alive) return 0;
  const cities = citiesOf(state, pid);
  const units = unitsOf(state, pid).filter(u => u.type !== state.content.settler && u.expires === undefined).length;
  const wealth = Object.values(p.resources).reduce((s, n) => s + n, 0);
  return cities.length * 10 + p.known.length * 3 + cities.reduce((s, c) => s + c.buildings.reduce((n, b) => n + (state.content.buildings[b]?.natural ? 0 : state.content.buildings[b]?.wonder ? 8 : 2), 0), 0) + units + Math.floor(wealth / 25) + (p.acclaim ?? 0);
}
export function landShare(state: GameState, pid: number, terr = territory(state)): number {
  let land = 0, mine = 0;
  for (let t = 0; t < terr.length; t++) {
    if (isWater(state, t)) continue;
    land++;
    if (terr[t] >= 0 && state.cities[terr[t]]?.owner === pid) mine++;
  }
  return land ? Math.round((mine / land) * 100) : 0;
}
/** Who holds the centre: a unit standing on it, else the realm whose land it is. */
export function centreHolder(state: GameState, terr = territory(state)): number | undefined {
  const t = state.centreTile;
  if (t === undefined) return undefined;
  const u = unitAt(state, t);
  if (u) return u.owner;
  const c = terr[t] >= 0 ? state.cities[terr[t]] : undefined;
  return c?.owner;
}
export const stockOf = (state: GameState, p: PlayerState) => Object.values(p.resources).reduce((s, n) => s + n, 0);

export interface VictoryCondition {
  id: string; name: string; text: string;
  /** each living realm's progress: a value, the target, and a short label */
  progress: { player: number; value: number; target: number; label: string }[];
}
/** Every victory condition in play, with everyone's progress. All of it is public from the first turn. */
/** Science victory: the discoveries of the knowledge tree proper (not the Culture or Magic trees), and how many it takes. */
const baseKnowledge = (state: GameState) => Object.values(state.content.knowledge).filter(k => !k.tree);
const baseKnown = (state: GameState, p: PlayerState) => p.known.filter(k => state.content.knowledge[k] && !state.content.knowledge[k].tree).length;
const scienceTarget = (state: GameState) => Math.max(1, Math.ceil(baseKnowledge(state).length * vset(state).sciencePct / 100));
/** Culture victory: completed policy branches (their crowns), and how many it takes (never more than there are). */
const crownsOf = (p: PlayerState) => (p.policies ?? []).filter(x => x.startsWith('crown:')).length;
const cultureTarget = (state: GameState) => Math.max(1, Math.min(vset(state).cultureBranches, Object.keys(state.content.policies?.branches ?? {}).length || 1));
/** World congress: the Diplomacy victory counts only for a realm that knows a discovery of the last third of the tree. */
export const worldCongressOn = (state: GameState) => mechanicOn(state, 'worldCongress');
export const congressTier = (state: GameState) => Math.ceil(Math.max(1, ...Object.values(state.content.knowledge).map(k => k.tier)) * 2 / 3);
export const congressOpen = (state: GameState, p: PlayerState) => !worldCongressOn(state) || p.known.some(k => (state.content.knowledge[k]?.tier ?? 0) >= congressTier(state));
/** Diplomacy victory: how many other living realms this one is at peace with. */
const friendsOf = (state: GameState, p: PlayerState) => state.players.filter(q => q.alive && !q.wild && !q.minor && q.id !== p.id && p.truces[q.id] > state.turn).length;
export function victoryConditions(state: GameState): VictoryCondition[] {
  const v = vset(state), out: VictoryCondition[] = [];
  const alive = state.players.filter(p => p.alive && !p.minor);
  const terr = territory(state);
  const capitals = Object.values(state.cities).filter(c => c.capital && !state.players[c.owner]?.minor).length;
  const realms = state.players.filter(p => !p.wild && !p.minor);
  if (conquestOn(state) && civDominationOn(state)) {
    const origs = Object.values(state.cities).filter(c => c.original !== undefined && !state.players[c.original]?.minor);
    out.push({ id: 'conquest', name: 'Domination', text: 'Hold your own first capital and every rival\'s (as in Civ 5): a taken capital is just a city, and a realm lives on while it has a city.', progress: alive.map(p => ({ player: p.id, value: origs.filter(c => c.owner === p.id).length, target: origs.length, label: `${origs.filter(c => c.owner === p.id).length} of ${origs.length} original capitals` })) });
  } else if (conquestOn(state)) out.push({ id: 'conquest', name: 'Conquest', text: 'Take every rival capital: a realm whose capital falls is gone.', progress: alive.map(p => ({ player: p.id, value: realms.length - capitals, target: realms.length - 1, label: `${realms.filter(x => !x.alive).length} of ${realms.length - 1} rivals gone` })) });
  else out.push({ id: 'survival', name: 'Last realm standing', text: 'A realm ends when it loses its last city; a fallen capital just moves. The last realm left wins.', progress: alive.map(p => ({ player: p.id, value: citiesOf(state, p.id).length, target: 0, label: `${citiesOf(state, p.id).length} cities` })) });
  if (winOn(state, 'winDominion')) out.push({ id: 'dominion', name: 'Dominion', text: `Hold ${v.dominionPct}% of all land for ${v.holdTurns} rounds in a row.`, progress: alive.map(p => { const sh = landShare(state, p.id, terr); return { player: p.id, value: p.winTurns?.dominion ?? 0, target: v.holdTurns, label: `${sh}% of the land, held ${p.winTurns?.dominion ?? 0}/${v.holdTurns} rounds` }; }) });
  if (winOn(state, 'winScore')) out.push({ id: 'score', name: 'Score', text: `When turn ${v.scoreTurns} ends, the highest score wins (cities, discoveries, buildings, army, wealth).`, progress: alive.map(p => ({ player: p.id, value: scoreOf(state, p.id), target: 0, label: `score ${scoreOf(state, p.id)} · ${Math.max(0, v.scoreTurns - state.turn + 1)} turns left` })) });
  if (winOn(state, 'winCentre') && state.centreTile !== undefined) { const h = centreHolder(state, terr); out.push({ id: 'centre', name: 'Hold the centre', text: `Hold the marked centre tile (a unit on it, or inside your borders) for ${v.holdTurns} rounds in a row.`, progress: alive.map(p => ({ player: p.id, value: p.winTurns?.centre ?? 0, target: v.holdTurns, label: `${h === p.id ? 'holds it' : 'does not hold it'}, ${p.winTurns?.centre ?? 0}/${v.holdTurns} rounds` })) }); }
  if (winOn(state, 'winFood') && foodOn(state)) out.push({ id: 'food', name: 'Food surplus', text: `Have ${v.foodSurplus} spare Food for ${v.holdTurns} rounds in a row.`, progress: alive.map(p => ({ player: p.id, value: p.winTurns?.food ?? 0, target: v.holdTurns, label: `${foodSpare(state, p.id, terr)} spare, ${p.winTurns?.food ?? 0}/${v.holdTurns} rounds` })) });
  if (winOn(state, 'winScience')) out.push({ id: 'science', name: 'Science', text: `Know ${v.sciencePct}% of the knowledge tree (${scienceTarget(state)} of its ${baseKnowledge(state).length} discoveries).`, progress: alive.map(p => ({ player: p.id, value: baseKnown(state, p), target: scienceTarget(state), label: `${baseKnown(state, p)}/${scienceTarget(state)} discoveries` })) });
  if (winOn(state, 'winCulture')) out.push({ id: 'culture', name: 'Culture', text: `Complete ${cultureTarget(state)} policy ${cultureTarget(state) === 1 ? 'branch' : 'branches'} (every policy in them adopted).`, progress: alive.map(p => ({ player: p.id, value: crownsOf(p), target: cultureTarget(state), label: `${crownsOf(p)}/${cultureTarget(state)} branches complete` })) });
  if (winOn(state, 'winDiplo')) out.push({ id: 'diplo', name: 'Diplomacy', text: `${worldCongressOn(state) ? `Once you know a discovery of tier ${congressTier(state)} or higher (the world congress), be` : 'Be'} at peace with every other realm at once${cityStatesOn(state) && minorsOf(state).length ? `, and the ally of ${Math.ceil(minorsOf(state).length / 2)} of the ${minorsOf(state).length} city-states,` : ''} for ${v.diploTurns} rounds in a row.`, progress: alive.map(p => ({ player: p.id, value: p.winTurns?.diplo ?? 0, target: v.diploTurns, label: `at peace with ${friendsOf(state, p)} of ${alive.length - 1}, ${p.winTurns?.diplo ?? 0}/${v.diploTurns} rounds` })) });
  if (winOn(state, 'winStock')) out.push({ id: 'stock', name: 'Resource stockpile', text: `Hold ${v.stockpile} resources in total.`, progress: alive.map(p => ({ player: p.id, value: stockOf(state, p), target: v.stockpile, label: `${stockOf(state, p)}/${v.stockpile}` })) });
  return out;
}

function eliminate(state: GameState, pid: number, by?: number) {
  const p = state.players[pid];
  if (!p.alive) return;
  p.alive = false;
  p.eliminatedTurn = state.turn;
  for (const u of unitsOf(state, pid)) if (state.units[u.id]) killUnit(state, u);
  for (const c of citiesOf(state, pid)) { if (by !== undefined && !razeOn(state)) captureCity(state, c, by); else delete state.cities[c.id]; }
  event(state, 'eliminated', `${p.name} is no more.`, []);
}

/** Realms a player knows of: met before, or seen now (a unit in sight, or a city on known land), or dealt with. */
export function realmsMet(state: GameState, p: PlayerState, vis = visibleTiles(state, p.id)): number[] {
  const met = new Set(p.met ?? []);
  for (const u of Object.values(state.units)) if (u.owner !== p.id && u.carriedBy === undefined && unitSeenBy(state, u, p.id, vis)) met.add(u.owner);
  for (const c of Object.values(state.cities)) if (c.owner !== p.id && p.explored[c.tile]) met.add(c.owner);
  for (const r of state.dealLog ?? []) { if (r.from === p.id) met.add(r.to); if (r.to === p.id) met.add(r.from); }
  for (const d of state.deals ?? []) { if (d.from === p.id) met.add(d.to); if (d.to === p.id) met.add(d.from); }
  return [...met].sort((a, b) => a - b);
}
function meetRealms(state: GameState, p: PlayerState, vis: Set<number>) {
  const met = realmsMet(state, p, vis);
  if (met.length !== (p.met?.length ?? 0)) p.met = met;
}

// ---------------------------------------------------------------- roaming monsters (optional)

export const monstersOn = (state: GameState) => state.wild !== undefined;
export const isMonster = (state: GameState, u: Unit) => state.wild !== undefined && u.owner === state.wild;
/** Passive bane: extra on every roll against a monster (the unit's own trait, plus realm-wide ones). */
function baneOf(state: GameState, u: Unit, foe: Unit): number {
  if (!isMonster(state, foe) || isMonster(state, u)) return 0;
  let n = 0;
  for (const a of passives(state, u.type, 'bane')) if (a.kind === 'bane') n += a.amount;
  for (const e of FOOD_PASSIVE(state, state.players[u.owner].globalEffects, 'bane')) if (e.action.kind === 'bane') n += e.action.amount;
  return n;
}
/** Passive tame: a monster beaten by this unit joins its side. */
function tames(state: GameState, win: Unit, lose: Unit): boolean {
  return isMonster(state, lose) && !isMonster(state, win) && passives(state, win.type, 'tame').length > 0;
}
/** Beckon: the nearest monster within reach leaves the Wilds and joins this realm. */
function beckon(state: GameState, owner: number, tile: number, reach: number) {
  if (!monstersOn(state)) return;
  const grid = gridOf(state);
  const m = Object.values(state.units).filter(u => isMonster(state, u) && grid.distance(u.tile, tile) <= reach).sort((a, b) => grid.distance(a.tile, tile) - grid.distance(b.tile, tile) || a.id - b.id)[0];
  if (!m) return;
  m.owner = owner;
  const p = state.players[owner];
  if (!p.seenUnitTypes.includes(m.type)) p.seenUnitTypes.push(m.type);
  event(state, 'tamed', `A ${state.content.units[m.type].name} heeded ${p.name}'s call and left the Wilds.`, [owner], m.tile);
}
/** Bounty: a slain monster brings thought to the realm whose unit slew it. */
function collectBounty(state: GameState, win: Unit) {
  const p = state.players[win.owner];
  let n = 0;
  for (const a of passives(state, win.type, 'bounty')) if (a.kind === 'bounty') n += a.amount;
  for (const e of FOOD_PASSIVE(state, p.globalEffects, 'bounty')) if (e.action.kind === 'bounty') n += e.action.amount;
  if (n > 0 && p.ponderTopic) addPonder(state, p, p.ponderTopic, n);
}
/** Rouse: the realms the monsters leave alone this turn (they hunt everyone else). */
export function rousers(state: GameState): number[] {
  return Object.entries(state.roused ?? {}).filter(([pid, until]) => until >= state.turn && state.players[Number(pid)]?.alive).map(([pid]) => Number(pid));
}
/** A roused monster that reaches a city raids it: on a win the city loses its work in progress and its newest building. It never takes the city. */
function monsterRaid(state: GameState, u: Unit, city: City, prev: number) {
  const ra = roll(state, u.attack), rd = roll(state, city.defense);
  const name = state.content.units[u.type].name;
  if (ra.value > rd.value) {
    let lost = '';
    if (healthOn(state)) { city.hp = Math.max(1, cityHp(state, city) - scaleDmg(state, ra.value - rd.value)); lost = ` (${cityHp(state, city)}/${cityMaxHp(state, city)} health)`; }
    city.progress = 0;
    const i = [...city.buildings].reverse().findIndex(b => !state.content.buildings[b].wonder);
    if (i >= 0) { const [b] = city.buildings.splice(city.buildings.length - 1 - i, 1); lost += `; ${state.content.buildings[b].name} lies in ruins`; }
    bounce(state, u, prev);
    event(state, 'siege', `A ${name} raided ${city.name}: ${ra.value} vs ${rd.value}. Its work in progress is lost${lost}.`, [city.owner], city.tile, { city: city.id, raid: true });
  } else {
    if (u.shield > 0) { u.shield--; bounce(state, u, prev); } else killUnit(state, u);
    event(state, 'siege', `A ${name} raided ${city.name}: ${ra.value} vs ${rd.value}. The walls held.`, [city.owner], city.tile, { city: city.id, raid: true });
  }
}
/** Tiles monsters keep away from: around cities with a ward. */
function wardedTiles(state: GameState): Set<number> {
  const out = new Set<number>();
  const grid = gridOf(state);
  for (const c of Object.values(state.cities)) for (const b of c.buildings) for (const id of state.content.buildings[b]?.effects ?? []) {
    const e = state.content.effects[id];
    if (e?.trigger === 'passive' && e.action.kind === 'ward') for (const t of grid.within(c.tile, c.radius + e.action.radius)) out.add(t);
  }
  for (const x of worksWith(state, 'ward')) if (x.owner !== undefined && x.w.action.kind === 'ward') for (const t of grid.within(x.tile, x.w.action.radius)) out.add(t);
  return out;
}
/**
 * The monsters' moves: each goes for the nearest unit it can reach within three tiles (never a city,
 * never into warded land); otherwise it wanders near its lair. Seeded, like everything else.
 */
export function monsterOrders(state: GameState): Orders {
  const wild = state.wild!, grid = gridOf(state);
  const orders: Orders = { player: wild, units: [], cities: [] };
  const warded = wardedTiles(state);
  const rng = Rng.derive(state.seed, `monsters${state.turn}:${state.step ?? 0}`);
  const free = (u: Unit, t: number) => terrainOk(state, u.domain, t) && !cityAt(state, t) && !warded.has(t);
  const spared = rousers(state);
  const prey = Object.values(state.units).filter(u => u.owner !== wild && !spared.includes(u.owner) && u.carriedBy === undefined && !cityAt(state, u.tile) && !warded.has(u.tile));
  // roused: the monsters range farther, and the rivals' cities are fair game
  const roused = spared.length > 0;
  const towns = roused ? Object.values(state.cities).filter(c => !spared.includes(c.owner) && !warded.has(c.tile)) : [];
  for (const m of Object.values(state.units).filter(u => u.owner === wild).sort((a, b) => a.id - b.id)) {
    const reach = moveAllowance(state, m);
    if (roused) {
      const goal = [...prey.filter(u => terrainOk(state, m.domain, u.tile)).map(u => u.tile), ...towns.filter(c => terrainOk(state, m.domain, c.tile)).map(c => c.tile)]
        .filter(t => grid.distance(t, m.tile) <= 6).sort((a, b) => grid.distance(a, m.tile) - grid.distance(b, m.tile) || a - b)[0];
      if (goal !== undefined) {
        const path = grid.path(m.tile, goal, t => t === goal || (terrainOk(state, m.domain, t) && !cityAt(state, t) && !warded.has(t) && !unitAt(state, t)), 10);
        if (path?.length) { orders.units.push({ unit: m.id, path: path.slice(0, reach) }); continue; }
      }
    }
    const near = prey.filter(u => grid.distance(u.tile, m.tile) <= 3 && terrainOk(state, m.domain, u.tile)).sort((a, b) => grid.distance(a.tile, m.tile) - grid.distance(b.tile, m.tile) || a.id - b.id)[0];
    if (near) {
      const path = grid.path(m.tile, near.tile, t => t === near.tile || (free(m, t) && !unitAt(state, t)), 8);
      if (path?.length) { orders.units.push({ unit: m.id, path: path.slice(0, reach) }); continue; }
    }
    if (!rng.chance(0.6)) continue;
    const lair = state.lairs?.filter(l => terrainOk(state, m.domain, l.tile)).sort((a, b) => grid.distance(a.tile, m.tile) - grid.distance(b.tile, m.tile))[0];
    const steps = grid.neighbors(m.tile).filter(t => free(m, t) && !unitAt(state, t) && (!lair || grid.distance(t, lair.tile) <= 4));
    if (steps.length) orders.units.push({ unit: m.id, path: [rng.pick(steps)] });
  }
  return orders;
}
/** Turn by turn: the monsters take their own move at the end of the round. */
function moveMonsters(state: GameState) {
  const paths = new Map<number, number[]>();
  for (const uo of monsterOrders(state).units) {
    const u = state.units[uo.unit];
    if (!u || !uo.path) continue;
    const vp = validPath(state, u, uo.path);
    if (vp.length) paths.set(u.id, vp);
  }
  resolveMovement(state, paths);
}
// ---------------------------------------------------------------- Action points (optional)
// A shared pool of orders each turn: every unit that moves or founds a city spends one. Units left without
// orders hold (and still fight where they stand). The pool does not carry over.
export const actionPointsOn = (state: GameState) => mechanicOn(state, 'actionPoints');
export const AP_BASE = 3;
export interface ApPart { label: string; amount: number }
/** How many orders a realm may give this turn, and where they come from. */
export function actionPoints(state: GameState, p: PlayerState): { total: number; parts: ApPart[] } {
  const parts: ApPart[] = [{ label: 'Your realm', amount: AP_BASE }];
  const cities = citiesOf(state, p.id);
  if (cities.length) parts.push({ label: `${cities.length} ${cities.length === 1 ? 'city' : 'cities'}`, amount: cities.length });
  for (const c of cities) for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b].effects, 'command')) if (e.action.kind === 'command') parts.push({ label: state.content.buildings[b].name, amount: e.action.amount });
  for (const e of FOOD_PASSIVE(state, p.globalEffects, 'command')) if (e.action.kind === 'command') parts.push({ label: e.name, amount: e.action.amount });
  return { total: Math.max(1, parts.reduce((s, x) => s + x.amount, 0)), parts };
}
/** Does this order spend an action point? (a move or founding a city) */
export const spendsAp = (uo: UnitOrder) => !!uo.found || !!uo.path?.length || uo.shoot !== undefined;
/** The unit orders a realm can pay for: the first ones, in the order given. */
export function affordableOrders(state: GameState, pid: number, units: UnitOrder[]): Set<number> {
  const out = new Set<number>();
  // Moves at once: units that already moved this turn have spent their point (and owe no other)
  const done = new Set(Object.keys(state.spentNow ?? {}).map(Number).filter(id => state.units[id]?.owner === pid));
  const cap = actionPointsOn(state) ? actionPoints(state, state.players[pid]).total - done.size : Infinity;
  let n = 0;
  for (const uo of units) {
    const u = state.units[uo.unit];
    if (!u || u.owner !== pid || !spendsAp(uo) || out.has(u.id)) continue;
    if (done.has(u.id)) { out.add(u.id); continue; }
    if (n >= cap) continue;
    out.add(u.id); n++;
  }
  return out;
}

// ---------------------------------------------------------------- Ruins (optional)
// One-time sites. The first unit to enter one searches it: most give a reward, some spring a trap.
// What a ruin holds is rolled from its own seed when it is entered, so it never shifts any other roll.
export const ruinsOn = (state: GameState) => mechanicOn(state, 'ruins');
/** Does this unit spring no traps (its own trait, or a realm-wide one)? */
export function delves(state: GameState, u: Unit): boolean {
  return passives(state, u.type, 'delve').length > 0 || FOOD_PASSIVE(state, state.players[u.owner]?.globalEffects ?? [], 'delve').length > 0;
}
export const RUIN_TRAP_CHANCE = 0.3;
function exploreRuin(state: GameState, u: Unit, tile: number) {
  const at = state.ruins?.indexOf(tile) ?? -1;
  if (at < 0) return;
  state.ruins!.splice(at, 1);
  const p = state.players[u.owner];
  const rng = Rng.derive(state.seed, `ruin${tile}`);
  const who = `${p.name}'s ${state.content.units[u.type].name}`;
  const safe = delves(state, u);
  const more = safe ? 2 : 1;
  const grid = gridOf(state);
  let text = '';
  if (!safe && rng.chance(RUIN_TRAP_CHANCE)) {
    const traps = ['collapse', 'collapse', 'curse', 'curse', 'lost', ...(monstersOn(state) ? ['beast', 'beast'] : [])];
    const t = rng.pick(traps);
    if (t === 'collapse') {
      const dd = dieOfKind(u, dieKind(state, 'defense'));
      const i = dd.reduce((b, f, j) => (f.value > dd[b].value ? j : b), 0);
      if (dd[i].value > 1) dd[i].value--;
      syncPower(state, u);
      text = `${who} set off a collapse in the ruins: its best ${onePowerOn(state) ? 'Power' : 'defense'} face drops by 1.`;
    } else if (t === 'curse') {
      p.ponderMods.push({ amount: -2, until: state.turn + 5, source: 'A curse from the ruins' });
      text = `${who} woke a curse in the ruins: ${p.name} has 2 less ponder power for 5 turns.`;
    } else if (t === 'beast') {
      const m = spawnMonster(state, { tile, domain: 'land' }, rng);
      text = m ? `${who} woke a beast in the ruins: a ${state.content.units[m.type].name} stands beside it.` : `${who} found the ruins empty.`;
    } else {
      killUnit(state, u);
      text = `${who} was lost in the ruins.`;
    }
    event(state, 'ruin', text, [p.id], tile, { trap: true });
    return;
  }
  const res = knownResources(state, p);
  const recruit = Object.values(state.content.units).filter(d => !d.monster && !d.canFound && !d.canWork && d.domain !== 'water' && canBuildUnit(state, p, d.id)).sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id))[0];
  const spot = grid.neighbors(tile).find(t => terrainOk(state, 'land', t) && !unitAt(state, t) && !cityAt(state, t));
  const gifts = ['lore', 'lore', 'relic', 'maps', ...(res.length ? ['cache', 'cache'] : []), ...(recruit && spot !== undefined ? ['recruits'] : []), ...(cultureOn(state) ? ['culture'] : [])];
  const g = rng.pick(gifts);
  if (g === 'cache') {
    const r = rng.pick(res), n = rng.range(4, 8) * more;
    p.resources[r] = (p.resources[r] ?? 0) + n;
    text = `${who} found a cache in the ruins: ${n} ${state.content.resources[r].name}.`;
  } else if (g === 'lore') {
    const n = 2 * more;
    p.ponderMods.push({ amount: n, until: state.turn + 5, source: 'Lore from the ruins' });
    text = `${who} found old writings in the ruins: ${p.name} has ${n} more ponder power for 5 turns.`;
  } else if (g === 'relic') {
    const i = u.attack.reduce((b, f, j) => (f.value < u.attack[b].value ? j : b), 0);
    u.attack[i].value += more;
    syncPower(state, u);
    text = `${who} found a relic in the ruins: its lowest ${onePowerOn(state) ? 'Power' : 'attack'} face rises by ${more}.`;
  } else if (g === 'maps') {
    revealAround(state, p, tile, 4 + more);
    text = `${who} found old maps in the ruins: the land around is charted.`;
  } else if (g === 'recruits') {
    spawnUnit(state, u.owner, recruit!.id, spot!);
    text = `${who} found survivors in the ruins: a ${recruit!.name} joins ${p.name}.`;
  } else {
    const n = 8 * more;
    p.culture = (p.culture ?? 0) + n;
    text = `${who} found old art in the ruins: +${n} culture.`;
  }
  event(state, 'ruin', text, [p.id], tile, { trap: false });
}

/** Monster kinds that may roam: the domain's beasts at the match's strength (that tier, or one below). */
function monsterTypes(state: GameState, domain: Domain, strength?: number): UnitTypeDef[] {
  const k = strength ?? state.settings.monsters?.strength ?? 2;
  const all = Object.values(state.content.units).filter(u => u.monster && u.domain === domain);
  const fit = all.filter(u => u.tier <= k && u.tier >= k - 1);
  return fit.length ? fit : all;
}
/** Put a new monster on a lair (or next to it). */
export function spawnMonster(state: GameState, lair: { tile: number; domain: Domain; strength?: number }, rng: Rng): Unit | undefined {
  const types = monsterTypes(state, lair.domain, lair.strength);
  if (!types.length) return undefined;
  const grid = gridOf(state);
  const spot = [lair.tile, ...grid.neighbors(lair.tile)].find(t => terrainOk(state, lair.domain, t) && !unitAt(state, t) && !cityAt(state, t));
  if (spot === undefined) return undefined;
  const u = spawnUnit(state, state.wild!, rng.pick(types).id, spot);
  return u;
}
/** End of a round: quiet lairs breed a new monster now and then, up to one and a half per lair. */
function breedMonsters(state: GameState) {
  if (state.wild === undefined || !state.lairs?.length) return;
  const grid = gridOf(state);
  const rng = Rng.derive(state.seed, `breed${state.turn}`);
  const count = () => Object.values(state.units).filter(u => u.owner === state.wild).length;
  for (const l of state.lairs) {
    if (count() >= Math.ceil(state.lairs.length * 1.5)) break;
    if (Object.values(state.units).some(u => u.owner === state.wild && grid.distance(u.tile, l.tile) <= 2)) continue;
    if (rng.chance(0.08)) spawnMonster(state, l, rng);
  }
}

/** End of a round: count held rounds, then see whether anyone has won. */
function checkVictory(state: GameState) {
  const v = vset(state);
  const terr = territory(state);
  // without Conquest, a realm ends when its last city is gone
  // Start with a settler: a realm still settling lives on while it has a unit that can found its capital
  for (const p of state.players) if (p.alive && p.settling && !unitsOf(state, p.id).some(u => state.content.units[u.type]?.canFound)) { delete p.settling; if (!citiesOf(state, p.id).length) eliminate(state, p.id); }
  if (!conquestOn(state) || civDominationOn(state)) for (const p of state.players) if (p.alive && !p.settling && !citiesOf(state, p.id).length) eliminate(state, p.id);
  const alive = state.players.filter(p => p.alive && !p.minor);
  if (alive.length <= 1) {
    state.winner = alive[0]?.id ?? -1;
    state.winReason = conquestOn(state) ? 'conquest' : 'last standing';
    event(state, 'victory', alive[0] ? `${alive[0].name} stands alone. Victory.` : 'No one remains.', []);
    return;
  }
  const holder = centreHolder(state, terr);
  const winners: { pid: number; why: string; reason: string }[] = [];
  // Civ 5 domination: hold your own first capital and every rival's that still stands
  if (conquestOn(state) && civDominationOn(state)) for (const p of alive) {
    const origs = Object.values(state.cities).filter(c => c.original !== undefined && !state.players[c.original]?.minor);
    if (origs.length > 1 && origs.every(c => c.owner === p.id) && origs.some(c => c.original === p.id)) winners.push({ pid: p.id, why: 'holds every original capital', reason: 'conquest' });
  }
  for (const p of alive) {
    // the round counters exist only when a hold-for-rounds condition is in play
    const holds = winOn(state, 'winDominion') || winOn(state, 'winCentre') || (winOn(state, 'winFood') && foodOn(state)) || winOn(state, 'winDiplo');
    const w = holds ? (p.winTurns ??= { dominion: 0, centre: 0, food: 0 }) : { dominion: 0, centre: 0, food: 0 };
    if (winOn(state, 'winDominion')) { w.dominion = landShare(state, p.id, terr) >= v.dominionPct ? w.dominion + 1 : 0; if (w.dominion >= v.holdTurns) winners.push({ pid: p.id, reason: 'dominion', why: `holds ${v.dominionPct}% of the land` }); }
    if (winOn(state, 'winCentre') && state.centreTile !== undefined) { w.centre = holder === p.id ? w.centre + 1 : 0; if (w.centre >= v.holdTurns) winners.push({ pid: p.id, reason: 'centre', why: 'holds the centre' }); }
    if (winOn(state, 'winFood') && foodOn(state)) { w.food = foodSpare(state, p.id, terr) >= v.foodSurplus ? w.food + 1 : 0; if (w.food >= v.holdTurns) winners.push({ pid: p.id, reason: 'food', why: 'has a lasting Food surplus' }); }
    if (winOn(state, 'winScience') && baseKnown(state, p) >= scienceTarget(state)) winners.push({ pid: p.id, reason: 'science', why: `knows ${v.sciencePct}% of the knowledge tree` });
    if (winOn(state, 'winCulture') && crownsOf(p) >= cultureTarget(state)) winners.push({ pid: p.id, reason: 'culture', why: `has completed ${cultureTarget(state)} policy ${cultureTarget(state) === 1 ? 'branch' : 'branches'}` });
    if (winOn(state, 'winDiplo')) { const others = alive.filter(q => !q.wild && q.id !== p.id).length, allies = minorsOf(state).filter(m => m.minor!.ally === p.id).length; w.diplo = others > 0 && friendsOf(state, p) >= others && allies >= Math.ceil(minorsOf(state).length / 2) && congressOpen(state, p) ? (w.diplo ?? 0) + 1 : 0; if (w.diplo >= v.diploTurns) winners.push({ pid: p.id, reason: 'diplomacy', why: allies ? 'has kept the peace with every realm, with the city-states as allies' : 'has kept the peace with every realm' }); }
    if (winOn(state, 'winStock') && stockOf(state, p) >= v.stockpile) winners.push({ pid: p.id, reason: 'stockpile', why: `has stockpiled ${v.stockpile} resources` });
  }
  if (!winners.length && winOn(state, 'winScore') && state.turn >= v.scoreTurns) for (const p of alive) winners.push({ pid: p.id, reason: 'score', why: `has the highest score when time ran out` });
  if (!winners.length) return;
  // more than one at once: the highest score among them (then fewest id)
  winners.sort((a, b) => scoreOf(state, b.pid) - scoreOf(state, a.pid) || a.pid - b.pid);
  const w = winners[0];
  state.winner = w.pid;
  state.winReason = w.reason;
  event(state, 'victory', `${state.players[w.pid].name} ${w.why}${w.reason === 'score' ? ` (${scoreOf(state, w.pid)})` : ''}. Victory.`, []);
}

// ---------------------------------------------------------------- turn by turn (optional)

export const sequentialOn = (state: GameState) => mechanicOn(state, 'sequential');
/** Whose orders the game is waiting for: everyone alive at once, or (turn by turn) only the active player. */
export function awaiting(state: GameState): number[] {
  if (state.winner !== null) return [];
  if (sequentialOn(state)) return [activePlayer(state)];
  return state.players.filter(p => p.alive).map(p => p.id);
}
export function activePlayer(state: GameState): number {
  const a = state.active ?? 0;
  if (state.players[a]?.alive) return a;
  return state.players.find(p => p.id > a && p.alive)?.id ?? state.players.find(p => p.alive)?.id ?? 0;
}

/**
 * Turn by turn: only the active player acts. Others hold still. When the last player of the round has
 * acted, the round ends for everyone (production, pondering, upkeep), and the first player goes again.
 */
function resolveStep(state: GameState, allOrders: Orders[]): GameState {
  const pid = activePlayer(state);
  state.step = (state.step ?? 0) + 1;
  // keep what happened since each player's last turn: the last full round of single turns
  const n = state.players.filter(p => p.alive).length;
  state.events = state.events.filter(e => (e.step ?? 0) > state.step! - n);
  const byPlayer = new Map<number, Orders>();
  const o = allOrders.find(x => x.player === pid);
  // Moves at once: a unit that has acted this turn shoots no more (it moves on with what moves it has left); it may still found a city or start a work
  const acted = new Set(Object.keys(state.spentNow ?? {}).map(Number));
  if (o) byPlayer.set(pid, acted.size ? { ...o, units: (o.units ?? []).map(uo => acted.has(uo.unit) ? { unit: uo.unit, found: uo.found, work: uo.work, path: uo.path } : uo) } : o);
  act(state, byPlayer);
  delete state.spentNow;
  // what everyone sees changes as soon as someone moves
  for (const p of state.players) if (p.alive) for (const t of visibleTiles(state, p.id)) p.explored[t] = true;
  for (const u of unitsOf(state, pid)) u.moved = false;
  const next = state.players.find(p => p.id > pid && p.alive);
  if (next) {
    const alive = state.players.filter(p => p.alive);
    if (alive.length <= 1) { state.winner = alive[0]?.id ?? -1; event(state, 'victory', alive[0] ? `${alive[0].name} stands alone. Victory.` : 'No one remains.', []); return state; }
    state.active = next.id;
  } else {
    // turn by turn: the monsters move once a round, after everyone
    if (state.wild !== undefined) moveMonsters(state);
    endRound(state);
    state.active = state.players.find(p => p.alive)?.id ?? 0;
  }
  return state;
}

/**
 * Play one turn (or, turn by turn, one player's turn) with the humans' orders, filling in AI orders,
 * then (turn by turn) let AI players take their turns until a human is up or the game ends.
 */
export function playTurn(state: GameState, humanOrders: Orders[], ai: (state: GameState, pid: number) => Orders): GameState {
  const need = awaiting(state);
  const orders = humanOrders.filter(o => need.includes(o.player));
  if (realtimeOn(state)) {
    // real time: the clock doesn't wait. Whoever sent nothing holds; idle cities and empty pondering get the AI's pick.
    for (const p of state.players) {
      if (!p.alive || p.isAI) continue;
      let o = orders.find(x => x.player === p.id);
      if (!o) { o = { player: p.id, units: [], cities: [] }; orders.push(o); }
      autoPick(state, o, () => ai(state, p.id));
    }
  }
  for (const pid of need) if (state.players[pid].isAI && !orders.some(o => o.player === pid)) orders.push(ai(state, pid));
  resolveTurn(state, orders);
  if (sequentialOn(state)) {
    // the AI seats move until a person is up; with no person left in the match, until the round is over
    // (a person knocked out on the way counts as gone from then on)
    const round = state.turn;
    for (let guard = 0; guard < 10000 && state.winner === null; guard++) {
      const a = activePlayer(state), people = state.players.some(p => p.alive && !p.isAI);
      if (!state.players[a].isAI && people) break;
      if (!people && state.turn > round) break;
      resolveTurn(state, [ai(state, a)]);
    }
  }
  return state;
}

// ---------------------------------------------------------------- moves at once (optional, turn by turn only)

export const instantMovesOn = (state: GameState) => mechanicOn(state, 'instantMoves');
/** Moves at once: the moves a unit has left this turn. */
export function movesLeftNow(state: GameState, u: Unit): number {
  return Math.max(0, moveAllowance(state, u) - (state.spentNow?.[u.id] ?? 0));
}
/**
 * Moves at once: the active player's move orders are carried out right away, as they are given, instead of
 * when the turn ends. A unit moves as far as its moves allow and can move again while it has moves left;
 * an attack (a step onto a foe) ends its turn. A unit held up on the way (by a unit it could not see, a closed
 * border) keeps what it did not spend. Founding, shots and everything else still wait for the end of the turn.
 * Returns whether anything happened.
 */
export function moveNow(state: GameState, o: Orders): boolean {
  if (!instantMovesOn(state) || state.winner !== null) return false;
  const pid = activePlayer(state);
  if (o.player !== pid || !state.players[pid]?.alive) return false;
  // Promotions: taken at once
  let promoted = false;
  if (promotionsOn(state)) for (const uo of o.units ?? []) if (uo.promote && promoteUnit(state, pid, uo.unit, uo.promote)) { promoted = true; uo.promote = undefined; }
  const spent = (state.spentNow ??= {});
  const plans: { u: Unit; path: number[]; costs: number[]; foeAt: boolean[] }[] = [];
  for (const uo of o.units ?? []) {
    const u = state.units[uo.unit];
    if (!u || u.owner !== pid || !uo.path?.length || uo.found || uo.shoot !== undefined || plans.some(x => x.u === u)) continue;
    if (movesLeftNow(state, u) <= 1e-9) continue;
    const path = validPath(state, u, uo.path);
    if (!path.length) continue;
    // what each step costs, and which steps are attacks (a foe's unit or city there now)
    const costs: number[] = [], foeAt: boolean[] = [];
    let cur = u.tile;
    for (const t of path) {
      costs.push(stepCost(state, u, cur, t));
      const fu = unitAt(state, t), fc = cityAt(state, t);
      foeAt.push((!!fu && fu.owner !== pid) || (!!fc && fc.owner !== pid));
      cur = t;
    }
    plans.push({ u, path, costs, foeAt });
  }
  const paid = affordableOrders(state, pid, plans.map(x => ({ unit: x.u.id, path: x.path })));
  const go = actionPointsOn(state) ? plans.filter(x => paid.has(x.u.id)) : plans;
  if (!go.length) return promoted;
  const from = new Map(go.map(x => [x.u.id, { tile: x.u.tile, carrier: x.u.carriedBy }]));
  // a unit thrown back goes to where this move began, not to where its turn began
  for (const x of go) { x.u.startTile = x.u.tile; x.u.startCarrier = x.u.carriedBy; acted(state, x.u); }
  // events are tagged with the turn this player is taking (the step it will be counted as)
  const step = state.step;
  state.step = (step ?? 0) + 1;
  act(state, new Map([[pid, { player: pid, units: go.map(x => ({ unit: x.u.id, path: x.path })), cities: [] }]]));
  state.step = step;
  for (const x of go) {
    const u = state.units[x.u.id];
    if (!u) continue; // fell in battle
    const start = from.get(u.id)!;
    // how far along the path it got
    const reached = x.path.lastIndexOf(u.tile);
    let cost = 0;
    for (let i = 0; i <= reached; i++) cost += x.costs[i];
    // an attack (a step onto a foe, won or not), or a step off the path (boarding, a strike across the shore): the turn is over for it
    const attacked = x.foeAt.slice(0, Math.min(reached + 2, x.path.length)).some(Boolean);
    const moved = u.tile !== start.tile || u.carriedBy !== start.carrier;
    const offPath = moved && reached < 0;
    if (attacked || offPath) spent[u.id] = moveAllowance(state, u);
    else if (moved) spent[u.id] = (spent[u.id] ?? 0) + cost;
    // held up before its first step (and no attack): nothing spent
  }
  for (const p of state.players) if (p.alive) for (const t of visibleTiles(state, p.id)) p.explored[t] = true;
  return true;
}

export const realtimeOn = (state: GameState) => mechanicOn(state, 'realtime');
/** Real time: fill in what a player left unchosen (production of idle cities, the pondering topic) with the AI's choice. */
function autoPick(state: GameState, o: Orders, aiOrders: () => Orders) {
  const p = state.players[o.player];
  const idle = citiesOf(state, p.id).filter(c => !c.build && !o.cities.some(co => co.city === c.id && co.build !== undefined));
  const noTopic = scienceOn(state) ? !p.research?.target && !o.research : !p.ponderTopic && !o.ponder;
  if (!idle.length && !noTopic) return;
  const a = aiOrders();
  if (noTopic && a.ponder && !scienceOn(state)) o.ponder = a.ponder;
  if (noTopic && a.research && scienceOn(state)) o.research = a.research;
  for (const c of idle) {
    const pick = a.cities.find(co => co.city === c.id)?.build;
    if (!pick) continue;
    const mine = o.cities.find(co => co.city === c.id);
    if (mine) mine.build = pick; else o.cities.push({ city: c.id, build: pick });
  }
}

/**
 * Phase 5 for one player and one tree: the tree's power goes into the topic being pondered (or, with Science,
 * into research toward the goal); then (ponderComplete) whatever is complete is discovered.
 */
function ponderAdd(state: GameState, p: PlayerState, lane: Lane) {
  const power = lane === 'knowledge' ? ponderPowerOf(state, p) : lanePower(state, p, lane).total;
  if (scienceOn(state)) {
    if (lane !== 'knowledge' && p.isAI && !p.research?.target) aiLaneGoal(state, p);
    addPonder(state, p, '', power); advanceResearch(state, p);
    return;
  }
  if (p.ponderTopic && (!canPonder(state, p, p.ponderTopic) || !topicUseful(state, p, p.ponderTopic))) {
    if (!p.isAI) event(state, 'ponder-lost', `${p.name} can no longer ponder ${topicLabel(state, p.ponderTopic)}${lane === 'knowledge' ? '' : ` in the ${lane === 'culture' ? 'Culture' : 'Magic'} tree`}. Choose something new to ponder.`, [p.id], undefined, { topic: p.ponderTopic, lane });
    p.ponderTopic = p.isAI ? defaultTopic(state, p) : '';
  } else if (!p.ponderTopic && p.isAI) p.ponderTopic = defaultTopic(state, p);
  if (p.ponderTopic) addPonder(state, p, p.ponderTopic, power);
}
function ponderComplete(state: GameState, p: PlayerState) {
  for (const topic of Object.keys(p.ponder).sort()) {
    const ps = p.ponder[topic];
    if (ps && ps.progress >= ps.threshold) {
      completePonder(state, p, topic);
      fire(state, 'ponderComplete', { player: p.id, depth: 0 });
    }
  }
}
/** An AI realm without a goal in a Culture or Magic tree under Science: the cheapest open discovery there. */
function aiLaneGoal(state: GameState, p: PlayerState) {
  const open = Object.keys(state.content.knowledge).filter(id => researchable(state, p, id)).sort((a, b) => researchCost(state, p, a) - researchCost(state, p, b) || a.localeCompare(b));
  if (open.length) (p.research ??= { target: '', progress: 0 }).target = open[0];
}

/** Phases 0-3: diplomacy, standing orders, founding, movement. */
function act(state: GameState, byPlayer: Map<number, Orders>) {
  const grid = gridOf(state);

  // ---- phase 0: diplomacy (answers to earlier offers take effect before anyone moves; new offers wait for an answer)
  resolveDiplomacy(state, byPlayer);

  // ---- phase 1: standing orders (ponder topic, builds)
  const paths = new Map<number, number[]>();
  const founders: Unit[] = [];
  const shots: { pid: number; unit?: Unit; city?: City; tile: number }[] = [];
  for (const [pid, o] of byPlayer) {
    const p = state.players[pid];
    // Promotions: taken before anything else
    if (promotionsOn(state)) for (const uo of o.units ?? []) if (uo.promote) promoteUnit(state, pid, uo.unit, uo.promote);
    if (o.ponder && canPonder(state, p, o.ponder)) p.ponderTopic = o.ponder;
    if (scienceOn(state) && o.research !== undefined && (o.research === '' || researchPath(state, p, o.research))) (p.research ??= { target: '', progress: 0 }).target = o.research;
    // Three trees: the same, in the Culture and Magic trees
    for (const lane of lanesOf(state).slice(1)) {
      const lo = o.lanes?.[lane as 'culture' | 'magic'];
      if (lo) withLane(state, p, lane, () => {
        if (lo.ponder && canPonder(state, p, lo.ponder) && topicUseful(state, p, lo.ponder)) p.ponderTopic = lo.ponder;
        if (scienceOn(state) && lo.research !== undefined && (lo.research === '' || researchPath(state, p, lo.research))) (p.research ??= { target: '', progress: 0 }).target = lo.research;
      });
    }
    for (const co of o.cities ?? []) {
      const c = state.cities[co.city];
      if (!c || c.owner !== pid) continue;
      if (co.build !== undefined) {
        if (co.build === null) { c.build = null; c.progress = 0; c.stalled = undefined; }
        else if (isBuildable(state, p, c, co.build) && co.build !== c.build) { c.build = co.build; c.progress = 0; c.stalled = undefined; }
      }
      if (populationOn(state) && co.focus && CITY_FOCI.includes(co.focus)) c.focus = co.focus;
      if (goldOn(state) && co.buyTile !== undefined) {
        const price = buyableTiles(state, c)[co.buyTile];
        if (price !== undefined && (p.gold ?? 0) >= price) { p.gold = (p.gold ?? 0) - price; (c.bought ??= []).push(co.buyTile); event(state, 'gold', `${c.name} bought a tile for ${price} gold.`, [pid], co.buyTile, { city: c.id, tile: co.buyTile }); }
      }
      if (goldOn(state) && co.buy && c.build && !buyProblem(state, c)) {
        const price = buyPrice(state, c)!;
        p.gold = (p.gold ?? 0) - price;
        c.progress = buildCost(state, c, c.build);
        c.stalled = undefined;
        event(state, 'gold', `${c.name} bought ${buildLabel(state, c.build)} for ${price} gold.`, [pid], c.tile, { city: c.id, buy: c.build });
      }
    }
    const paid = actionPointsOn(state) ? affordableOrders(state, pid, o.units ?? []) : null;
    if (paid) {
      const unpaid = (o.units ?? []).filter(uo => spendsAp(uo) && state.units[uo.unit]?.owner === pid && !paid.has(uo.unit)).length;
      if (unpaid) event(state, 'orders', `${unpaid} ${unpaid === 1 ? 'order' : 'orders'} went unheeded: ${p.name} had only ${paid.size} action points.`, [pid]);
    }
    for (const uo of [...(o.units ?? [])].sort((a, b) => a.unit - b.unit)) {
      const u = state.units[uo.unit];
      if (!u || u.owner !== pid) continue;
      if (paid && !paid.has(u.id)) continue;
      // Ranged attacks: a shot instead of a move
      if (uo.shoot !== undefined && u.carriedBy === undefined && unitRange(state, u) > 0) { shots.push({ pid, unit: u, tile: uo.shoot }); continue; }
      if (uo.work !== undefined && workersOn(state)) { if (uo.work === '') delete u.working; else if (u.working?.work !== uo.work && !workerProblem(state, u, uo.work)) u.working = { work: uo.work, tile: u.tile, progress: 0 }; }
      if (uo.found && state.content.units[u.type].canFound && u.carriedBy === undefined) founders.push(u);
      else if (uo.path && uo.path.length) {
        const vp = validPath(state, u, uo.path);
        if (vp.length) paths.set(u.id, vp);
      }
    }
  }

  // ---- phase 1a: what each realm chose this turn (policies, gifts, faith, great people, civics, governments, spells): see the hooks at the end
  runHooks(state, 'choices', byPlayer);

  // ---- phase 1c: ranged attacks (turn by turn), units then cities, in player order
  if (rangedOn(state)) {
    for (const [pid, o] of byPlayer) for (const co of o.cities ?? []) {
      const c = state.cities[co.city];
      if (c && c.owner === pid && co.shoot !== undefined) shots.push({ pid, city: c, tile: co.shoot });
    }
    const vis = new Map<number, Set<number>>();
    for (const s of shots) {
      const from = s.unit ? (state.units[s.unit.id] ? s.unit.tile : -1) : s.city && state.cities[s.city.id]?.owner === s.pid ? s.city.tile : -1;
      if (from < 0) continue;
      const range = s.unit ? unitRange(state, s.unit) : cityRange(state, s.city!);
      const v = vis.get(s.pid) ?? vis.set(s.pid, visibleTiles(state, s.pid)).get(s.pid)!;
      if (!shotTargets(state, s.pid, from, range, v, !!s.unit && cityOnly(state, s.unit)).includes(s.tile)) continue;
      if (s.unit) s.unit.moved = true;
      rangedShot(state, s.pid, s.tile, s.unit, s.city);
    }
  }

  // ---- phase 2: founding (simultaneous; conflicting sites both fail)
  founders.sort((a, b) => a.id - b.id);
  const sites = founders.filter(u => canFoundAt(state, u.tile));
  const okSites = sites.filter(u => !sites.some(v => v !== u && grid.distance(v.tile, u.tile) < 3));
  for (const u of okSites) {
    // Start with a settler: a realm's first city is its capital
    const first = !!state.players[u.owner].settling;
    const c = foundCity(state, u.owner, u.tile, first);
    if (first) delete state.players[u.owner].settling;
    killUnit(state, u);
    event(state, 'city', `${state.players[c.owner].name} founded ${c.name}.`, [], c.tile, { city: c.id });
    fire(state, 'cityFounded', { player: c.owner, city: c, depth: 0 });
  }

  // ---- phase 3: movement, step by step, all units at once
  resolveMovement(state, paths);
}

/** Phases 4-7: production, pondering, victory, the next turn begins. */
function endRound(state: GameState) {

  captureLoneSupport(state);
  // ---- phase 4: production and resources
  const terr = territory(state);
  runHooks(state, 'beforeYields', terr);
  for (const p of state.players) if (p.alive) runHooks(state, 'realmYields', p, terr);
  runHooks(state, 'afterYields', terr);
  for (const c of Object.values(state.cities).sort((a, b) => a.id - b.id)) {
    const p = state.players[c.owner];
    const tiles = cityTiles(state, c, terr);
    if (!c.build) continue;
    if (!isBuildable(state, p, c, c.build)) { c.build = null; c.progress = 0; c.stalled = undefined; continue; }
    c.progress += cityOutput(state, c, tiles);
    const [kind, id] = c.build.split(':');
    const cost = buildCost(state, c, c.build);
    const res = buildResources(state, c.build);
    if (c.progress < cost) continue;
    // strategic resources: a unit needs free slots, not a stockpile, and uses nothing up
    const strat = kind === 'unit' && strategicOn(state);
    const missing = strat ? unitShortfall(state, p, id).map(([r, n]) => [r, n] as [string, number]) : Object.entries(res).filter(([r, n]) => (p.resources[r] ?? 0) < n);
    if (missing.length) {
      c.progress = cost;
      if (c.stalled !== c.build) {
        c.stalled = c.build;
        const what = kind === 'unit' ? state.content.units[id].name : kind === 'work' ? state.content.works![id].name : kind === 'route' ? 'a caravan' : state.content.buildings[id].name;
        const need = strat ? missing.map(([r]) => `${state.content.resources[r].name} (no free source: every one supports units already)`).join(', ') : missing.map(([r, n]) => `${n} ${state.content.resources[r].name} (have ${p.resources[r] ?? 0})`).join(', ');
        event(state, 'stalled', `Production of ${what} in ${c.name} stalled: needs ${need}.`, [c.owner], c.tile, { city: c.id, resources: missing.map(m => m[0]) });
      }
      continue;
    }
    if (kind === 'unit') {
      // Food: a unit is only raised if its realm can feed it. Without Food: the old supply limit.
      const need = typeFood(state, id);
      const spare = foodOn(state) ? foodSpare(state, c.owner, terr) : need;
      if (!foodOn(state) && !civFoodOn(state) && unitsOf(state, c.owner).length >= supplyCap(state, c.owner)) { c.progress = cost; continue; }
      if (spare < need) {
        c.progress = cost;
        if (c.stalled !== c.build) {
          c.stalled = c.build;
          event(state, 'stalled', `${state.content.units[id].name} waits in ${c.name}: it eats ${need} Food and ${p.name} has ${Math.max(0, spare)} to spare.`, [c.owner], c.tile, { city: c.id, food: need });
        }
        continue;
      }
      const t = spawnTile(state, c, state.content.units[id], c.owner);
      if (t === undefined) { c.progress = cost; continue; }
      if (!strat) for (const [r, n] of Object.entries(res)) p.resources[r] -= n;
      spawnUnit(state, c.owner, id, t);
      c.progress = 0; c.stalled = undefined;
      if (id === state.content.settler) c.build = null;
    } else if (kind === 'route') {
      const to = state.cities[+id];
      (state.routes ??= []).push({ from: c.id, to: +id, owner: c.owner, until: state.turn + TRADE_TURNS });
      c.build = null; c.progress = 0; c.stalled = undefined;
      event(state, 'trade', `A caravan from ${c.name} reached ${to.name}: a trade route for ${TRADE_TURNS} turns, worth ${routeYield(state, c, to)} a turn.`, to.owner === c.owner ? [c.owner] : [c.owner, to.owner], to.tile);
    } else if (kind === 'work') {
      const tile = Number(c.build.split(':')[2]);
      for (const [r, n] of Object.entries(res)) p.resources[r] -= n;
      (state.works ??= {})[tile] = id;
      c.build = null; c.progress = 0; c.stalled = undefined;
      event(state, 'building', `${c.name} raised a ${state.content.works![id].name} nearby.`, [c.owner], tile);
    } else {
      const def = state.content.buildings[id];
      if ((!def.wonder && slotsUsed(state, c) >= buildingSlotsOf(state)) || c.buildings.includes(id)) { c.build = null; c.progress = 0; continue; }
      if (def.wonder && wonderCity(state, id)) { c.build = null; c.progress = 0; continue; }
      for (const [r, n] of Object.entries(res)) p.resources[r] -= n;
      c.buildings.push(id);
      c.build = null; c.progress = 0; c.stalled = undefined;
      event(state, 'building', def.wonder ? `${state.players[c.owner].name} raised a wonder: ${def.name}, in ${c.name}.` : `${c.name} completed ${def.name}.`, def.wonder ? [] : [c.owner], c.tile);
      // a wonder is one of a kind: every other city at work on it stops (its work is lost)
      if (def.wonder) for (const o of Object.values(state.cities)) if (o.id !== c.id && o.build === `building:${id}`) {
        o.build = null; o.progress = 0; o.stalled = undefined;
        event(state, 'wonder-lost', `${def.name} was raised in ${c.name} first: ${o.name} stops building it.`, [o.owner], o.tile);
      }
      fire(state, 'buildingBuilt', { player: c.owner, city: c, depth: 0 });
    }
  }

  // ---- phase 5: pondering. One topic per player; power comes from cities and modifiers.
  // Science: the same power goes into research toward each realm's goal instead
  // (every realm adds its thought, then every realm's complete topics are discovered: one tree after another)
  for (const lane of lanesOf(state)) {
    for (const p of state.players) if (p.alive) withLane(state, p, lane, () => ponderAdd(state, p, lane));
    if (!scienceOn(state)) for (const p of state.players) if (p.alive) withLane(state, p, lane, () => ponderComplete(state, p));
  }

  // ---- phase 6: elimination / victory
  checkVictory(state);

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
  const seasonBefore = seasonsOn(state) ? currentSeason(state) : undefined;
  state.turn += 1;
  if (seasonBefore && currentSeason(state) !== seasonBefore) event(state, 'season', `${currentSeason(state)[0].toUpperCase() + currentSeason(state).slice(1)} comes.`, [], undefined, { season: currentSeason(state) });
  runHooks(state, 'newTurn');
}

/** Worked Food deposits lose a turn of harvest; spent ones vanish from the map. */
function depleteFood(state: GameState, terr: Int32Array) {
  if (!state.foodDeposits) return;
  for (const c of Object.values(state.cities).sort((a, b) => a.id - b.id)) {
    for (const t of cityFoodDeposits(state, c, terr)) {
      state.foodDeposits[t] -= 1;
      if (state.foodDeposits[t] === 0) event(state, 'exhausted', `A Food deposit near ${c.name} is exhausted.`, [c.owner], t);
      else if (state.foodDeposits[t] === 5) event(state, 'exhausting', `A Food deposit near ${c.name} has 5 turns of harvest left.`, [c.owner], t);
    }
  }
}

/**
 * Hunger: a realm that eats more Food than it has loses one thing that eats each turn, chosen at random,
 * until it fits again: a unit that eats Food, or a city (not the capital) that eats more than it gives,
 * since starving a city that feeds you would only deepen the famine. A starved city is abandoned.
 */
function starve(state: GameState) {
  const terr = territory(state);
  for (const p of state.players) {
    if (!p.alive || p.settling) continue; // still looking for a home: nothing starves yet
    const spare = foodSpare(state, p.id, terr);
    if (spare >= 0) continue;
    type Victim = { unit?: Unit; city?: City };
    const pool: Victim[] = [];
    for (const u of unitsOf(state, p.id)) if (u.carriedBy === undefined && unitFood(state, u, terr) > 0) pool.push({ unit: u });
    for (const c of citiesOf(state, p.id)) if (cityCanStarve(c) && cityFood(state, c, terr).total < 1) pool.push({ city: c });
    if (!pool.length) continue;
    pool.sort((a, b) => (a.unit?.id ?? a.city!.id) - (b.unit?.id ?? b.city!.id));
    const v = withRng(state, r => r.pick(pool));
    if (v.unit) {
      killUnit(state, v.unit);
      event(state, 'starve', `${p.name} has too little Food (${-spare} short): a ${state.content.units[v.unit.type].name} starved.`, [p.id], v.unit.tile);
    } else {
      const c = v.city!;
      delete state.cities[c.id];
      event(state, 'starve', `${p.name} has too little Food (${-spare} short): ${c.name} starved and was abandoned.`, [], c.tile, { city: c.id });
    }
  }
}

/** Why a build can't be queued here (null = it can). */
export function buildBlocker(state: GameState, p: PlayerState, c: City, build: string): string | null {
  const [kind, id] = build.split(':');
  if (kind === 'unit') {
    const def = state.content.units[id];
    if (!def || !canBuildUnit(state, p, id)) return 'unknown';
    if (def.domain === 'water' && !isCoastal(state, c)) return 'needs a coastal city';
    if (id === state.content.settler && p.minor) return 'a city-state never expands';
    if (id === state.content.settler && happinessOn(state) && happinessOf(state, p.id).total <= VERY_UNHAPPY) return 'your realm is too unhappy to send out settlers';
    if (id === state.content.settler && civFoodOn(state) && (c.size ?? 1) < 2) return 'the city needs 2 citizens to send out a settler';
    const cap = id === state.content.settler ? cityCap(state) : undefined;
    if (cap !== undefined && citiesOf(state, p.id).length >= cap) return `your realm has reached its cap of ${cap} ${cap === 1 ? 'city' : 'cities'}`;
    return null;
  }
  if (kind === 'building') {
    const b = state.content.buildings[id];
    if (!b || !canBuildBuilding(state, p, id)) return 'unknown';
    if (c.buildings.includes(id)) return 'already built here';
    if (b.wonder) {
      const holder = wonderCity(state, id);
      if (holder) return `already raised in ${holder.name}`;
    } else if (slotsUsed(state, c) >= buildingSlotsOf(state)) return 'no free building slot';
    if (b.coastal && !isCoastal(state, c)) return 'needs a coastal city';
    return null;
  }
  if (kind === 'route') return routeProblem(state, p, c, +id);
  if (kind === 'work') {
    if (workersOn(state)) return 'raised by Workers';
    const w = state.content.works?.[id];
    if (!w || !worksOn(state) || !canBuildWork(state, p, id)) return 'unknown';
    return workSiteProblem(state, c, w, Number(build.split(':')[2]));
  }
  return 'unknown';
}
export function isBuildable(state: GameState, p: PlayerState, c: City, build: string): boolean {
  return buildBlocker(state, p, c, build) === null;
}

// ---------------------------------------------------------------- diplomacy (optional: peace, trade, lore)

export type DiploPart = 'peace' | 'trade' | 'lore';
export const diploOn = (state: GameState, part: DiploPart) => !!state.settings.mechanics?.[part as keyof Mechanics];
export const anyDiplomacy = (state: GameState) => diploOn(state, 'peace') || diploOn(state, 'trade') || diploOn(state, 'lore');
/** How long an offer stays open: it can be answered in the next two turns. */
export const DEAL_OPEN = 2;
/** After a peace ends, how long before a new one can be made. */
export const PEACE_COOLDOWN = 8;
const MAX_OPEN_OFFERS = 3;

function termsEmpty(t: DealTerms | undefined) {
  return !t || (!Object.values(t.resources ?? {}).some(n => n > 0) && !(t.knowledge ?? []).length);
}
/** Can `giver` hand these terms to `taker` right now? Returns the problem, or null. */
function termsProblem(state: GameState, giver: number, taker: number, t: DealTerms | undefined): string | null {
  if (!t) return null;
  const g = state.players[giver], k = state.players[taker];
  const res = Object.entries(t.resources ?? {}).filter(([, n]) => n !== 0);
  if (res.length && !diploOn(state, 'trade')) return 'resource trade is off in this match';
  for (const [r, n] of res) {
    if (!Number.isInteger(n) || n < 0 || n > 999) return 'bad amount';
    if (!state.content.resources[r]) return 'unknown resource';
    if (!knownResources(state, g).includes(r)) return `${g.name} does not know ${state.content.resources[r].name}`;
    if (!knownResources(state, k).includes(r)) return `${k.name} does not know ${state.content.resources[r].name}`;
    if ((g.resources[r] ?? 0) < n) return `${g.name} holds too little ${state.content.resources[r].name}`;
  }
  const lore = t.knowledge ?? [];
  if (lore.length && !diploOn(state, 'lore')) return 'knowledge trade is off in this match';
  if (lore.length > 3 || new Set(lore).size !== lore.length) return 'too many discoveries';
  for (const id of lore) {
    if (!state.content.knowledge[id]) return 'unknown discovery';
    if (!g.known.includes(id)) return `${g.name} does not know that`;
    if (k.known.includes(id)) return `${k.name} already knows ${state.content.knowledge[id].name}`;
    // Learn in order: what it needs must be known already, or come in the same deal
    const missing = strictOrderOn(state) ? knowledgeNeeds(state, id).find(n => !k.known.includes(n) && !lore.includes(n)) : undefined;
    if (missing) return `${k.name} must know ${state.content.knowledge[missing].name} before ${state.content.knowledge[id].name}`;
  }
  return null;
}
/** Is this deal possible right now? Returns the problem, or null. */
export function dealProblem(state: GameState, d: Pick<Deal, 'from' | 'to' | 'peace' | 'give' | 'take'> & { pact?: PactKind }): string | null {
  const a = state.players[d.from], b = state.players[d.to];
  if (!a || !b || a.id === b.id || !a.alive || !b.alive) return 'no such realm';
  if (a.minor || b.minor) return 'city-states make no deals: give them gold instead';
  if (!anyDiplomacy(state)) return 'there is no diplomacy in this match';
  if (d.peace !== undefined) {
    if (!diploOn(state, 'peace')) return 'peace treaties are off in this match';
    if (!Number.isInteger(d.peace) || d.peace < PEACE_TURNS[0] || d.peace > PEACE_TURNS[1]) return `peace lasts ${PEACE_TURNS[0]}-${PEACE_TURNS[1]} turns`;
    if (!atWar(state, a.id, b.id)) return 'already at peace';
    if ((a.truceCooldown[b.id] ?? 0) > state.turn) return `a new peace can't be made before turn ${a.truceCooldown[b.id]}`;
  }
  if (d.pact !== undefined) { const why = pactProblem(state, a, b, d.pact, d.peace); if (why) return why; }
  if (!d.peace && !d.pact && termsEmpty(d.give) && termsEmpty(d.take)) return 'an empty offer';
  return termsProblem(state, a.id, b.id, d.give) ?? termsProblem(state, b.id, a.id, d.take);
}

function addDeal(state: GameState, d: Pick<Deal, 'from' | 'to' | 'peace' | 'give' | 'take'> & { pact?: PactKind }): Deal {
  const deal: Deal = { id: state.nextId++, from: d.from, to: d.to, give: clean(d.give), take: clean(d.take), made: state.turn, expires: state.turn + DEAL_OPEN };
  if (d.peace) deal.peace = d.peace;
  if (d.pact) deal.pact = d.pact;
  (state.deals ??= []).push(deal);
  return deal;
}
function clean(t: DealTerms | undefined): DealTerms {
  const out: DealTerms = {};
  const res = Object.fromEntries(Object.entries(t?.resources ?? {}).filter(([, n]) => n > 0).sort(([x], [y]) => x.localeCompare(y)));
  if (Object.keys(res).length) out.resources = res;
  if (t?.knowledge?.length) out.knowledge = [...t.knowledge];
  return out;
}

/** Plain words for a deal, from the offering side. */
export function dealText(state: GameState, d: Pick<Deal, 'from' | 'to' | 'peace' | 'give' | 'take'> & { pact?: PactKind }): string {
  const part = (t: DealTerms) => [
    ...Object.entries(t.resources ?? {}).map(([r, n]) => `${n} ${state.content.resources[r]?.name ?? r}`),
    ...(t.knowledge ?? []).map(k => state.content.knowledge[k]?.name ?? k),
  ].join(', ');
  const bits: string[] = [];
  if (d.peace) bits.push(`peace for ${d.peace} turns`);
  if (d.pact) bits.push(`${PACT_NAME[d.pact].toLowerCase()} for ${PACT_TURNS} turns${d.pact === 'research' && researchAgreementCost(state, d.from, d.to) ? ` (each pays ${researchAgreementCost(state, d.from, d.to)} gold)` : ''}`);
  if (!termsEmpty(d.give)) bits.push(`${state.players[d.from].name} gives ${part(d.give)}`);
  if (!termsEmpty(d.take)) bits.push(`${state.players[d.to].name} gives ${part(d.take)}`);
  return bits.join('; ');
}

/** Extra a realm gets on every resource it receives in a deal (tariff). */
function tariffOf(state: GameState, p: PlayerState): number {
  let n = 0;
  for (const e of FOOD_PASSIVE(state, p.globalEffects, 'tariff')) if (e.action.kind === 'tariff') n += e.action.amount;
  for (const c of citiesOf(state, p.id)) for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b].effects, 'tariff')) if (e.action.kind === 'tariff') n += e.action.amount;
  return n;
}
function receive(state: GameState, giver: PlayerState, taker: PlayerState, t: DealTerms) {
  const extra = tariffOf(state, taker);
  for (const [r, n] of Object.entries(t.resources ?? {})) {
    giver.resources[r] -= n;
    taker.resources[r] = (taker.resources[r] ?? 0) + n + extra;
  }
  let scholars = 0;
  for (const e of FOOD_PASSIVE(state, taker.globalEffects, 'scholars')) if (e.action.kind === 'scholars') scholars += e.action.amount;
  for (const k of t.knowledge ?? []) {
    grantKnowledge(state, taker, k, `deal:${giver.id}`);
    if (scholars) addPonder(state, taker, taker.ponderTopic, scholars);
  }
}

// ---- Civ 5 agreements (optional, with the Civ 5 tech tree)

/**
 * Civ 5 agreements, as in Civ 5: two realms that both know Writing may sign Open Borders (without it, neither may
 * enter the other's land in peace); with Philosophy, a Research Agreement (each pays gold, and when it ends each
 * gains research worth a discovery); with Chivalry, a Defensive Pact (whoever attacks one is at war with both).
 * Each lasts 30 turns, and keeps the peace between the two while it holds.
 */
export const civPactsOn = (state: GameState) => mechanicOn(state, 'civPacts') && !!state.content.knowledge.cv0?.model;
export const PACT_KINDS: PactKind[] = ['borders', 'research', 'defense'];
export const PACT_TECH: Record<PactKind, string> = { borders: 'Writing', research: 'Philosophy', defense: 'Chivalry' };
export const PACT_NAME: Record<PactKind, string> = { borders: 'Open borders', research: 'A research agreement', defense: 'A defensive pact' };
export const PACT_TURNS = 30;
export const pactBetween = (state: GameState, a: number, b: number, kind: PactKind) =>
  (state.pacts ?? []).find(x => x.kind === kind && ((x.a === a && x.b === b) || (x.a === b && x.b === a)) && x.until > state.turn);
/** The era (1-8) of the furthest discovery a realm knows. */
function civEra(state: GameState, p: PlayerState): number {
  let era = 1;
  for (const k of p.known) { const d = state.content.knowledge[k]; if (d?.col !== undefined && d.tier > era) era = d.tier; }
  return era;
}
/** What each side pays for a research agreement: 50 gold an era of the further-on of the two (none without Gold). */
export function researchAgreementCost(state: GameState, a: number, b: number): number {
  if (!goldOn(state)) return 0;
  return 50 * Math.max(civEra(state, state.players[a]), civEra(state, state.players[b]));
}
/** Can these two sign this agreement now? (peace: a peace signed in the same deal) */
export function pactProblem(state: GameState, a: PlayerState, b: PlayerState, kind: PactKind, peace?: number): string | null {
  if (!civPactsOn(state)) return 'agreements are off in this match';
  if (!PACT_KINDS.includes(kind)) return 'unknown agreement';
  const tech = civTechId(state, PACT_TECH[kind]);
  if (!tech) return 'unknown agreement';
  for (const p of [a, b]) if (!p.known.includes(tech)) return `${p.name} must know ${state.content.knowledge[tech].name}`;
  if (atWar(state, a.id, b.id) && !peace) return 'only realms at peace sign agreements';
  if (pactBetween(state, a.id, b.id, kind)) return `${PACT_NAME[kind].toLowerCase()} already holds`;
  const cost = kind === 'research' ? researchAgreementCost(state, a.id, b.id) : 0;
  for (const p of [a, b]) if (cost && (p.gold ?? 0) < cost) return `${p.name} has less than ${cost} gold`;
  return null;
}
function signPact(state: GameState, a: PlayerState, b: PlayerState, kind: PactKind) {
  const until = state.turn + PACT_TURNS;
  if (kind === 'research') { const cost = researchAgreementCost(state, a.id, b.id); a.gold = (a.gold ?? 0) - cost; b.gold = (b.gold ?? 0) - cost; }
  (state.pacts ??= []).push({ kind, a: a.id, b: b.id, until });
  // an agreement keeps the peace while it holds
  if (!(a.truces[b.id] >= until)) { a.truces[b.id] = until; b.truces[a.id] = until; }
  a.truceCooldown[b.id] = b.truceCooldown[a.id] = Math.max(a.truceCooldown[b.id] ?? 0, until + PEACE_COOLDOWN);
}
/** Research worth one discovery: the cost of the cheapest one open to the realm now. */
function researchPayout(state: GameState, p: PlayerState): number {
  const open = Object.keys(state.content.knowledge).filter(id => researchable(state, p, id)).map(id => researchCost(state, p, id));
  return open.length ? Math.min(...open) : 0;
}
/** Start of a turn: agreements that have run out end; a research agreement pays both sides. */
function upkeepPacts(state: GameState) {
  if (!state.pacts?.length) return;
  const keep: Pact[] = [];
  for (const x of state.pacts) {
    const a = state.players[x.a], b = state.players[x.b];
    if (!a.alive || !b.alive) continue;
    if (x.until > state.turn) { keep.push(x); continue; }
    if (x.kind === 'research') {
      const got = [a, b].map(p => { const n = researchPayout(state, p); if (n > 0) (p.research ??= { target: '', progress: 0 }).progress += n; return n; });
      event(state, 'deal', `The research agreement between ${a.name} and ${b.name} ends: ${a.name} gains ${got[0]} research, ${b.name} ${got[1]}.`, [a.id, b.id]);
    } else event(state, 'deal', `${PACT_NAME[x.kind]} between ${a.name} and ${b.name} ends.`, [a.id, b.id]);
  }
  state.pacts = keep;
}
/** Defensive pacts: whoever attacks a realm is at war with every realm sworn to defend it. */
export function callAllies(state: GameState, attacker: number, defender: number) {
  if (!state.pacts?.length || attacker === defender) return;
  for (const x of state.pacts) {
    if (x.kind !== 'defense' || x.until <= state.turn || (x.a !== defender && x.b !== defender)) continue;
    const ally = x.a === defender ? x.b : x.a;
    if (ally === attacker || !atWar(state, attacker, defender)) continue;
    const p = state.players[attacker], q = state.players[ally];
    if (!(p.truces[ally] > state.turn)) continue;
    delete p.truces[ally]; delete q.truces[attacker];
    // the attacker breaks every agreement it had with the ally
    state.pacts = state.pacts.filter(y => !((y.a === attacker && y.b === ally) || (y.a === ally && y.b === attacker)));
    event(state, 'war', `${q.name} honours its defensive pact with ${state.players[defender].name} and goes to war with ${p.name}.`, [attacker, ally, defender]);
    return callAllies(state, attacker, defender);
  }
}
/** Open borders: in peace, a realm's units may not step into another major realm's land without them. */
function closedTo(state: GameState, u: Unit, from: number, to: number, terr: Int32Array): boolean {
  const c = closedLand(state, u.owner, to, terr);
  return c !== undefined && !(terr[from] >= 0 && state.cities[terr[from]]?.owner === c);
}
/** Open borders: the realm whose land this is, if this realm may not enter it now (in peace, without open borders). */
export function closedLand(state: GameState, pid: number, tile: number, terr: Int32Array): number | undefined {
  const c = terr[tile] >= 0 ? state.cities[terr[tile]] : undefined;
  if (!c || c.owner === pid) return undefined;
  const me = state.players[pid], them = state.players[c.owner];
  if (!me || !them || me.wild || me.minor || them.wild || them.minor || atWar(state, pid, c.owner)) return undefined;
  return pactBetween(state, pid, c.owner, 'borders') ? undefined : c.owner;
}

function executeDeal(state: GameState, d: Deal) {
  const a = state.players[d.from], b = state.players[d.to];
  if (d.peace) {
    const until = state.turn + d.peace;
    a.truces[b.id] = until; b.truces[a.id] = until;
    a.truceCooldown[b.id] = b.truceCooldown[a.id] = until + PEACE_COOLDOWN;
  }
  receive(state, a, b, d.give);
  receive(state, b, a, d.take);
  if (d.pact) signPact(state, a, b, d.pact);
  event(state, 'deal', `${a.name} and ${b.name} agreed: ${dealText(state, d)}.`, [], undefined, { deal: d.id, from: a.id, to: b.id });
}

/** Keep only well-formed diplomacy orders (from the network). */
export function cleanDiplomacy(x: unknown): DiploOrder[] {
  if (!Array.isArray(x)) return [];
  const int = (n: unknown) => (typeof n === 'number' && Number.isInteger(n) ? n : undefined);
  const terms = (t: unknown): DealTerms => {
    const o = (t && typeof t === 'object' ? t : {}) as Record<string, unknown>;
    const res: Record<string, number> = {};
    if (o.resources && typeof o.resources === 'object') for (const [k, v] of Object.entries(o.resources as Record<string, unknown>)) { const n = int(v); if (n !== undefined) res[k] = n; }
    const lore = Array.isArray(o.knowledge) ? o.knowledge.filter((k): k is string => typeof k === 'string').slice(0, 3) : [];
    return { resources: res, knowledge: lore };
  };
  const out: DiploOrder[] = [];
  for (const raw of x.slice(0, 12)) {
    if (!raw || typeof raw !== 'object') continue;
    const o = raw as Record<string, unknown>;
    if ((o.kind === 'accept' || o.kind === 'decline') && int(o.deal) !== undefined) out.push({ kind: o.kind, deal: int(o.deal)! });
    else if (o.kind === 'offer' && int(o.to) !== undefined) {
      const pact = typeof o.pact === 'string' && (PACT_KINDS as string[]).includes(o.pact) ? o.pact as PactKind : undefined;
      out.push({ kind: 'offer', to: int(o.to)!, peace: int(o.peace), ...(pact ? { pact } : {}), give: terms(o.give), take: terms(o.take) });
    }
  }
  return out;
}

const DEAL_LOG_MAX = 80;
function logDeal(state: GameState, d: Deal, outcome: DealRecord['outcome'], why?: string) {
  const rec: DealRecord = { id: d.id, from: d.from, to: d.to, text: dealText(state, d), made: d.made, closed: state.turn, outcome };
  if (why) rec.why = why;
  const log = (state.dealLog ??= []);
  log.push(rec);
  if (log.length > DEAL_LOG_MAX) log.splice(0, log.length - DEAL_LOG_MAX);
}

/** Answers first (only to offers made in earlier turns), then new offers; lapsed offers are dropped. */
function resolveDiplomacy(state: GameState, byPlayer: Map<number, Orders>) {
  if (!anyDiplomacy(state)) return;
  const deals = (state.deals ??= []);
  for (const [pid, o] of byPlayer) {
    for (const x of o.diplomacy ?? []) {
      if (x.kind === 'offer') continue;
      const i = deals.findIndex(d => d.id === x.deal && d.to === pid && d.made < state.turn);
      if (i < 0) continue;
      const d = deals[i];
      deals.splice(i, 1);
      const a = state.players[d.from], b = state.players[d.to];
      if (x.kind === 'decline') { logDeal(state, d, 'declined'); event(state, 'declined', `${b.name} turned down ${a.name}'s offer (${dealText(state, d)}).`, [a.id, b.id]); continue; }
      const why = dealProblem(state, d);
      if (why) { logDeal(state, d, 'fell through', why); event(state, 'declined', `The deal between ${a.name} and ${b.name} fell through: ${why}.`, [a.id, b.id]); continue; }
      logDeal(state, d, 'accepted');
      executeDeal(state, d);
    }
  }
  for (const d of deals) if (!(d.expires > state.turn - 1 && state.players[d.from].alive && state.players[d.to].alive)) logDeal(state, d, 'lapsed');
  state.deals = deals.filter(d => d.expires > state.turn - 1 && state.players[d.from].alive && state.players[d.to].alive);
  for (const [pid, o] of byPlayer) {
    for (const x of o.diplomacy ?? []) {
      if (x.kind !== 'offer') continue;
      if (state.deals.filter(d => d.from === pid).length >= MAX_OPEN_OFFERS) break;
      const d = { from: pid, to: x.to, peace: x.peace, pact: x.pact, give: x.give ?? {}, take: x.take ?? {} };
      if (state.deals.some(e => e.from === pid && e.to === x.to && e.made === state.turn)) continue; // one offer per realm per turn
      if (dealProblem(state, d)) continue;
      addDeal(state, d);
      event(state, 'offer', `${state.players[pid].name} offers ${state.players[x.to].name}: ${dealText(state, d)}.`, [pid, x.to]);
    }
  }
}

// ---------------------------------------------------------------- movement

export function atWar(state: GameState, a: number, b: number) {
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

    // steps across the shoreline: boarding a carrier, or striking without moving
    for (const id of [...intents.keys()].sort((a, b) => a - b)) {
      const u = state.units[id];
      const t = intents.get(id)!;
      if (!u || terrainOk(state, u.domain, t)) continue;
      intents.delete(id); remaining.delete(id);
      const holder = unitAt(state, t);
      if (u.domain === 'land' && holder && holder.owner === u.owner) {
        if (carrySpace(state, holder) > 0 && !intents.has(holder.id)) embark(u, holder);
        continue;
      }
      if (holder && holder.owner !== u.owner && atWar(state, u.owner, holder.owner)) {
        if (u.domain === 'water' || canStrikeWater(state, u)) strike(state, u, holder);
        continue;
      }
      const city = cityAt(state, t);
      if (u.domain === 'water' && city && city.owner !== u.owner && atWar(state, u.owner, city.owner)) bombardCity(state, u, city);
    }

    // friendly blocking: a unit can't enter a tile held by a friendly unit that isn't leaving,
    // and two friendlies can't enter the same tile (lower id goes first; same player so no bias).
    let changed = true;
    while (changed) {
      changed = false;
      const claims = new Map<number, number[]>();
      for (const [id, t] of [...intents]) {
        if (!state.units[id]) { intents.delete(id); remaining.delete(id); continue; }
        (claims.get(t) ?? claims.set(t, []).get(t)!).push(id);
      }
      for (const [id, t] of [...intents]) {
        const u = state.units[id];
        if (!u) { intents.delete(id); remaining.delete(id); changed = true; continue; }
        const holder = unitAt(state, t);
        const holderLeaving = holder && intents.has(holder.id);
        // Support units: one joins a friendly fighter that holds still; it never steps onto a foe or a foreign city
        if (supportOn(state) && isSupport(state, u)) {
          if (holder && !holderLeaving && canEscort(state, u, holder)) { embark(u, holder); intents.delete(id); remaining.delete(id); changed = true; continue; }
          const fc = cityAt(state, t);
          if ((holder && holder.owner !== u.owner) || (fc && fc.owner !== u.owner)) { intents.delete(id); remaining.delete(id); changed = true; continue; }
        }
        // Siege engines: never step onto a foe's unit in the field
        if (holder && holder.owner !== u.owner && !cityAt(state, t) && cityOnly(state, u)) { intents.delete(id); remaining.delete(id); changed = true; continue; }
        // ...and a fighter that steps onto a friendly support unit standing alone takes it along
        if (holder && !holderLeaving && supportOn(state) && canEscort(state, holder, u)) { holder.carriedBy = u.id; continue; }
        if (holder && holder.owner === u.owner && !holderLeaving) { intents.delete(id); remaining.delete(id); changed = true; continue; }
        const c = cityAt(state, t);
        if (c && c.owner !== u.owner && !atWar(state, u.owner, c.owner)) { intents.delete(id); remaining.delete(id); changed = true; continue; }
        const sameOwnerClaims = (claims.get(t) ?? []).filter(o => state.units[o]?.owner === u.owner).sort((a, b) => a - b);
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
      if (u.carriedBy !== undefined) continue;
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

    // apply moves (units stepping off a carrier disembark)
    for (const [id, t] of intents) {
      const u = state.units[id];
      if (!u) continue;
      u.carriedBy = undefined;
      u.tile = t;
      const p = remaining.get(id);
      if (p) p.shift();
    }

    // collisions per tile
    const byTile = new Map<number, Unit[]>();
    for (const u of Object.values(state.units)) if (u.carriedBy === undefined) (byTile.get(u.tile) ?? byTile.set(u.tile, []).get(u.tile)!).push(u);
    for (const [tile, us] of [...byTile].sort((a, b) => a[0] - b[0])) {
      const city = cityAt(state, tile);
      const owners = new Set(us.map(u => u.owner));
      if (owners.size > 1) {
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
          if (supportOn(state) && isSupport(state, holder) && !isSupport(state, m)) { const h = holder; h.tile = prevTile.get(h.id) ?? h.startTile; captureSupport(state, h, m.owner); holder = m; continue; }
          if (supportOn(state) && isSupport(state, m)) { bounce(state, m, prevTile.get(m.id)); continue; }
          // a siege engine meeting a foe in the field (both stepping onto an empty tile) falls back: it never attacks there
          if (!city && cityOnly(state, m)) { bounce(state, m, prevTile.get(m.id)); continue; }
          const mode = holder === holders[0] && holderStayed ? 'assault' : 'clash';
          const res = unitCombat(state, m, holder, mode, prevTile.get(m.id) ?? m.startTile, prevTile.get(holder.id) ?? holder.startTile);
          void res;
          holder = unitAt(state, tile); // whoever stands on the tile now (a swap may have changed who that is)
          if (holder) remaining.delete(holder.id);
        }
      }
      // enemy city on this tile: the unit standing here assaults it
      const occupant = us.find(u => state.units[u.id] && state.units[u.id].tile === tile && state.units[u.id].carriedBy === undefined);
      if (city && occupant && occupant.owner !== city.owner && state.cities[city.id]) {
        remaining.delete(occupant.id);
        if (atWar(state, occupant.owner, city.owner)) cityAssault(state, occupant, city, prevTile.get(occupant.id) ?? occupant.startTile);
        else bounce(state, occupant, prevTile.get(occupant.id));
      }
    }

    // cargo rides with its carrier
    for (const u of Object.values(state.units)) {
      if (u.carriedBy === undefined) continue;
      const car = state.units[u.carriedBy];
      if (!car || car.owner !== u.owner) delete state.units[u.id];
      else u.tile = car.tile;
    }

    captureLoneSupport(state);
    // enter-tile triggers for units that actually arrived
    for (const [id, t] of intents) {
      const u = state.units[id];
      if (u && u.tile === t) fire(state, 'enterTile', { player: u.owner, unit: u, depth: 0 });
    }
    if (state.ruins?.length) for (const [id, t] of [...intents].sort((a, b) => a[0] - b[0])) {
      const u = state.units[id];
      if (u && u.tile === t && u.carriedBy === undefined && !isMonster(state, u) && state.ruins.includes(t)) exploreRuin(state, u, t);
    }
  }
}

// ---------------------------------------------------------------- Characters and family tree
// Each realm has a ruler: a person with four stats (Wisdom, Valor, Charisma, Stewardship) and a few traits,
// each trait an effect from the grammar held while that ruler reigns. One turn is a year: rulers marry, have
// children, age and die, and the throne passes down the line (eldest child first, then that child's line, then
// the next child; then brothers and sisters; failing all, a distant cousin as regent). Children take after their
// parents, but not exactly: an heir may be better or worse.
export const charactersOn = (state: GameState) => mechanicOn(state, 'characters') && !!state.content.characters && !!state.characters;
export const characterAge = (state: GameState, c: Character) => (c.died ?? state.turn) - c.born;
const alive = (c: Character | undefined): c is Character => !!c && c.died === undefined;
export function rulerOf(state: GameState, p: PlayerState): Character | undefined {
  if (!charactersOn(state) || p.ruler === undefined) return undefined;
  return state.characters![p.ruler];
}
/** A stat of the realm's ruler (0 with the option off or no ruler). */
export const rulerStat = (state: GameState, p: PlayerState, stat: number) => rulerOf(state, p)?.stats[stat] ?? 0;
/** Who comes next after this person, in order: their children by age, each followed by that child's own line. */
function descendants(state: GameState, c: Character): Character[] {
  const out: Character[] = [];
  const kids = c.children.map(id => state.characters![id]).filter(Boolean).sort((a, b) => a.born - b.born || a.id - b.id);
  for (const k of kids) { if (alive(k)) out.push(k); out.push(...descendants(state, k)); }
  return out;
}
/** The line of succession: descendants first, then brothers and sisters (and their lines). */
export function lineOf(state: GameState, p: PlayerState): Character[] {
  const r = rulerOf(state, p);
  if (!r) return [];
  const line = descendants(state, r);
  for (const par of r.parents ?? []) {
    const pc = state.characters![par];
    if (!pc) continue;
    for (const k of pc.children.map(id => state.characters![id]).filter(k => k && k.id !== r.id).sort((a, b) => a.born - b.born)) {
      if (alive(k) && !line.includes(k)) line.push(k);
      for (const d of descendants(state, k)) if (!line.includes(d)) line.push(d);
    }
    break;
  }
  return line;
}
export const heirOf = (state: GameState, p: PlayerState) => lineOf(state, p)[0];

const clampStat = (n: number) => Math.max(0, Math.min(STAT_MAX, n));
function addCharacter(state: GameState, c: Omit<Character, 'id'>): Character {
  const id = state.nextCharacter ?? 1;
  state.nextCharacter = id + 1;
  const ch: Character = { id, ...c };
  state.characters![id] = ch;
  return ch;
}
function personName(state: GameState, r: Rng, p: PlayerState): string {
  const names = state.content.characters!.names;
  const taken = new Set(Object.values(state.characters!).filter(c => c.owner === p.id && alive(c)).map(c => c.name));
  for (let i = 0; i < 12; i++) { const n = r.pick(names); if (!taken.has(n)) return n; }
  return r.pick(names);
}
function randomTraits(state: GameState, r: Rng, n: number): string[] {
  return r.shuffle(Object.keys(state.content.characters!.traits).sort()).slice(0, n);
}
function spouseFor(state: GameState, r: Rng, p: PlayerState, of: Character): Character {
  const age = Math.max(16, characterAge(state, of) + r.range(-5, 5));
  const born = state.turn - age;
  const houses = state.content.characters!.houses.filter(h => h !== p.house);
  return addCharacter(state, { name: personName(state, r, p), house: r.pick(houses), owner: p.id, born, dies: born + r.range(50, 78), stats: STATS.map(() => r.range(1, 8)), traits: randomTraits(state, r, r.chance(0.5) ? 1 : 0), spouse: of.id, children: [] });
}
/** A child of these two: stats near their parents' average (give or take 2), and a parent's trait now and then. */
function bear(state: GameState, r: Rng, p: PlayerState, a: Character, b: Character): Character {
  const stats = STATS.map((_, i) => clampStat(Math.round((a.stats[i] + b.stats[i]) / 2) + r.range(-2, 2)));
  const traits: string[] = [];
  for (const t of [...a.traits, ...b.traits]) if (traits.length < 3 && !traits.includes(t) && r.chance(0.4)) traits.push(t);
  if (traits.length < 3 && r.chance(0.35)) { const t = randomTraits(state, r, 4).find(x => !traits.includes(x)); if (t) traits.push(t); }
  // some die young
  const life = r.chance(0.08) ? r.range(1, 15) : r.range(50, 78);
  const kid = addCharacter(state, { name: personName(state, r, p), house: a.house, owner: p.id, born: state.turn, dies: state.turn + life, stats, traits, parents: [a.id, b.id], children: [] });
  a.children.push(kid.id); b.children.push(kid.id);
  return kid;
}
/** The ruler's traits are the realm's: put this ruler's in p.globalEffects (and take the last one's out). */
function syncTraits(state: GameState, p: PlayerState) {
  const tr = state.content.characters!.traits;
  const all = new Set(Object.values(tr).map(t => t.effect));
  const r = rulerOf(state, p);
  p.globalEffects = p.globalEffects.filter(e => !all.has(e)).concat(alive(r) ? r.traits.map(t => tr[t]?.effect).filter((e): e is string => !!e) : []);
}
export function statLine(c: Character, than?: Character): string {
  return STATS.map((s, i) => `${s} ${c.stats[i]}${than ? (c.stats[i] > than.stats[i] ? ' ▲' : c.stats[i] < than.stats[i] ? ' ▼' : '') : ''}`).join(', ');
}
function traitNames(state: GameState, c: Character): string {
  return c.traits.map(t => state.content.characters!.traits[t]?.name).filter(Boolean).join(', ');
}
function crown(state: GameState, p: PlayerState, c: Character) {
  p.ruler = c.id;
  c.reign = [state.turn];
  syncTraits(state, p);
}
/** At the start: a ruler aged 25 to 35, their spouse, and a child aged 3 to 8, for every realm. From their own seed. */
export function setupDynasties(state: GameState) {
  if (!state.settings.mechanics?.characters || !state.content.characters) return;
  state.characters = {};
  state.nextCharacter = 1;
  const r = Rng.derive(state.seed, 'dynasty');
  const houses = r.shuffle([...state.content.characters.houses]);
  for (const p of state.players) {
    if (p.wild) continue;
    p.house = houses[p.id % houses.length];
    const born = state.turn - r.range(25, 35);
    const ruler = addCharacter(state, { name: personName(state, r, p), house: p.house, owner: p.id, born, dies: born + r.range(55, 75), stats: STATS.map(() => r.range(3, 8)), traits: randomTraits(state, r, 2), children: [] });
    const sp = spouseFor(state, r, p, ruler);
    ruler.spouse = sp.id;
    const kid = bear(state, r, p, ruler, sp);
    kid.born = state.turn - r.range(3, 8);
    kid.dies = Math.max(kid.dies, kid.born + 50);
    crown(state, p, ruler);
    ruler.reign = [state.turn];
  }
}
/** A year passes: deaths, the throne passing on, marriages and births. */
function updateCharacters(state: GameState) {
  const chars = state.characters!;
  withRng(state, r => {
    for (const p of state.players) {
      if (!p.alive || p.wild || p.ruler === undefined) continue;
      // deaths
      const family = Object.values(chars).filter(c => c.owner === p.id && alive(c)).sort((a, b) => a.id - b.id);
      for (const c of family) if (c.dies <= state.turn) {
        c.died = state.turn;
        if (c.id !== p.ruler) event(state, 'dynasty', `${c.name} of House ${c.house} died, aged ${characterAge(state, c)}.`, [p.id], undefined, { character: c.id });
      }
      const old = chars[p.ruler];
      if (old && old.died !== undefined) {
        if (old.reign) old.reign[1] = state.turn;
        let heir = heirOf(state, p);
        const lead = `${old.name} of ${p.name} died, aged ${characterAge(state, old)}, after ${state.turn - (old.reign?.[0] ?? state.turn)} years on the throne.`;
        if (!heir) {
          const born = state.turn - r.range(28, 45);
          heir = addCharacter(state, { name: personName(state, r, p), house: p.house!, owner: p.id, born, dies: Math.max(state.turn + 5, born + r.range(50, 75)), stats: STATS.map(() => r.range(1, 5)), traits: [], children: [], regent: true });
        }
        crown(state, p, heir);
        const sum = (c: Character) => c.stats.reduce((a, b) => a + b, 0);
        const better = sum(heir) > sum(old) ? 'a stronger ruler' : sum(heir) < sum(old) ? 'a weaker ruler' : 'a ruler of equal mettle';
        const tr = traitNames(state, heir);
        event(state, 'dynasty', `${lead} ${heir.regent ? `With no heir, a distant cousin, ${heir.name}, aged ${characterAge(state, heir)}, takes the throne` : `${heir.name}, aged ${characterAge(state, heir)}, takes the throne`}: ${better} (${statLine(heir, old)})${tr ? `; ${tr}` : ''}.`, [], undefined, { character: heir.id, ruler: true });
      }
      // marriages and births: the ruler and the heir, once grown
      const heir = heirOf(state, p);
      for (const c of [chars[p.ruler], heir]) {
        if (!alive(c) || characterAge(state, c) < 18) continue;
        const sp = c.spouse !== undefined ? chars[c.spouse] : undefined;
        if (!alive(sp)) {
          if (characterAge(state, c) <= 55 && r.chance(0.2)) {
            const s = spouseFor(state, r, p, c);
            c.spouse = s.id;
            event(state, 'dynasty', `${c.name} of House ${c.house} married ${s.name} of House ${s.house}.`, [p.id], undefined, { character: c.id });
          }
          continue;
        }
        const shared = c.children.filter(k => chars[k]?.parents?.includes(sp.id)).length;
        if (characterAge(state, c) <= 50 && characterAge(state, sp) <= 48 && c.children.length < 5 && shared < 5 && r.chance(0.15)) {
          const kid = bear(state, r, p, c, sp);
          event(state, 'dynasty', `A child, ${kid.name}, was born to ${c.name} and ${sp.name}.`, [p.id], undefined, { character: kid.id });
        }
      }
    }
  });
}
/** The tutor verb: the heir (or the ruler) gains in a stat, for good. */
function tutor(state: GameState, p: PlayerState, stat: number, amount: number) {
  if (!charactersOn(state)) return;
  const c = heirOf(state, p) ?? rulerOf(state, p);
  if (!c) return;
  c.stats[stat] = clampStat(c.stats[stat] + amount);
  event(state, 'dynasty', `${c.name} of ${p.name} was tutored: ${STATS[stat]} ${c.stats[stat]}.`, [p.id], undefined, { character: c.id });
}
/** Valor: a ruler of 7 or more lifts every roll of the realm's units by 1; one of 2 or less drags it down by 1. */
function valorOf(state: GameState, u: Unit): number {
  if (!charactersOn(state)) return 0;
  const v = rulerOf(state, state.players[u.owner]) ? rulerStat(state, state.players[u.owner], 1) : 5;
  return v >= 7 ? 1 : v <= 2 ? -1 : 0;
}
/** Charisma (and Stewardship, with no Food): production in the capital. */
function rulerProduction(state: GameState, c: City): number {
  if (!c.capital || !charactersOn(state)) return 0;
  const p = state.players[c.owner];
  return Math.floor(rulerStat(state, p, 2) / 3) + (state.settings.mechanics?.food ? 0 : Math.floor(rulerStat(state, p, 3) / 4));
}

// ================================================================ the mechanics' hooks into the turn
// Each mechanic says at which fixed points of the turn its rules run (src/core/rules.ts), with an order number
// that places it among the others there. The core game's own steps are hooks too, so a mechanic can go between them.
const always = () => true;
/** the realms' orders, in player order */
const inOrder = (byPlayer: Map<number, Orders>) => [...byPlayer].sort((a, b) => a[0] - b[0]);

// ---- the core game
defineMechanic({
  id: 'core', on: always,
  hooks: {
    realmYields: { order: 100, run: (state, p, terr) => { for (const [r, n] of Object.entries(resourceIncome(state, p.id, terr))) p.resources[r] = (p.resources[r] ?? 0) + n; } },
    thought: [
      // buildings
      { order: 100, run: (state, p, cities, add) => { for (const city of cities) for (const b of city.buildings) add(state.content.buildings[b].name, state.content.buildings[b].ponderPower); } },
      // units that think
      { order: 400, run: (state, p, cities, add) => {
        const c = state.content, byType = new Map<string, number>();
        for (const u of unitsOf(state, p.id)) if (c.units[u.type].ponderPower) byType.set(u.type, (byType.get(u.type) ?? 0) + 1);
        for (const [t, n] of [...byType].sort()) add(`${n}× ${c.units[t].name}`, n * c.units[t].ponderPower);
      } },
      // abilities, and passing modifiers
      { order: 600, run: (state, p, cities, add) => {
        for (const id of p.globalEffects) {
          const e = state.content.effects[id];
          if (e && e.trigger === 'passive' && e.action.kind === 'ponderPower') add(e.name, e.action.amount);
        }
        for (const m of p.ponderMods) if (m.until === 0 || m.until >= state.turn) add(m.until ? `${m.source} (until turn ${m.until})` : m.source, m.amount);
      } },
    ],
    // buildings and abilities that make gold
    goldIncome: { order: 100, run: (state, p, cities, push) => {
      const group = new Map<string, number>();
      const addG = (label: string, n: number) => { if (n) group.set(label, (group.get(label) ?? 0) + n); };
      for (const c of cities) for (const b of c.buildings) for (const e of FOOD_PASSIVE(state, state.content.buildings[b].effects, 'coin')) if (e.action.kind === 'coin') addG(state.content.buildings[b].name, e.action.amount);
      for (const e of FOOD_PASSIVE(state, p.globalEffects, 'coin')) if (e.action.kind === 'coin') addG(e.name || 'an ability', e.action.amount * (e.target === 'allCities' ? cities.length : 1));
      for (const [label, amount] of group) push(label, amount);
    } },
    newTurn: [
      { order: 100, run: state => {
        // truces and passing modifiers run out
        for (const p of state.players) {
          for (const k of Object.keys(p.truces)) if (p.truces[Number(k)] <= state.turn) delete p.truces[Number(k)];
          p.ponderMods = p.ponderMods.filter(m => m.until === 0 || m.until >= state.turn);
          if (p.foodMods) p.foodMods = p.foodMods.filter(m => m.until === 0 || m.until >= state.turn);
        }
      } },
      // agreements run out (Civ 5 agreements; nothing to do without them)
      { order: 200, run: upkeepPacts },
      { order: 300, run: startOfTurnUpkeep },
      { order: 600, run: state => {
        for (const u of Object.values(state.units)) { u.tempMove = 0; u.startTile = u.tile; u.startCarrier = u.carriedBy; }
        for (const u of Object.values(state.units).sort((a, b) => a.id - b.id)) {
          // upkeep: strong units eat their own resource; unfed they slow down
          for (const a of passives(state, u.type, 'upkeep')) {
            if (a.kind !== 'upkeep') continue;
            const p = state.players[u.owner];
            const res = Object.keys(state.content.units[u.type].resources)[0];
            if (!res) continue;
            if ((p.resources[res] ?? 0) >= a.amount) p.resources[res] -= a.amount;
            else { u.tempMove -= 1; u.shield = 0; event(state, 'upkeep', `${state.content.units[u.type].name} went without ${state.content.resources[res].name}: slowed and unwarded this turn.`, [u.owner], u.tile); }
          }
        }
      } },
      // monsters breed at their lairs (nothing to do without them)
      { order: 800, run: breedMonsters },
      { order: 900, run: state => {
        for (const u of Object.values(state.units).sort((a, b) => a.id - b.id)) if (state.units[u.id] && !(supportOn(state) && isEscort(state, u))) fire(state, 'turnStart', { player: u.owner, unit: u, depth: 0 });
        for (const c of Object.values(state.cities).sort((a, b) => a.id - b.id)) fire(state, 'turnStart', { player: c.owner, city: c, depth: 0 });
        for (const p of state.players) if (p.alive) fire(state, 'turnStart', { player: p.id, depth: 0 });
      } },
      { order: 1000, run: state => {
        for (const p of state.players) {
          if (!p.alive) continue;
          const vis = visibleTiles(state, p.id);
          for (const t of vis) p.explored[t] = true;
          if (anyDiplomacy(state)) meetRealms(state, p, vis);
          // seeing enemy units makes their type known (as something you can ponder)
          for (const u of Object.values(state.units)) if (u.carriedBy === undefined && vis.has(u.tile) && !p.seenUnitTypes.includes(u.type)) p.seenUnitTypes.push(u.type);
        }
      } },
      { order: 1100, run: state => { for (const u of Object.values(state.units)) u.moved = false; } },
    ],
  },
});

// ---- realm choices made with the turn's orders
defineMechanic({ id: 'policies', on: policiesOn, hooks: { choices: { order: 100, run: (state, byPlayer) => { for (const [pid, o] of inOrder(byPlayer)) if (o.policy && state.players[pid].alive) adoptPolicy(state, state.players[pid], o.policy); } } } });
defineMechanic({
  id: 'cityStates', on: cityStatesOn,
  hooks: {
    // gold given, wars declared
    choices: { order: 200, run: (state, byPlayer) => {
      for (const [pid, o] of inOrder(byPlayer)) if (state.players[pid].alive) {
        for (const t of o.war ?? []) warOnMinor(state, state.players[pid], t);
        for (const g of o.gifts ?? []) giveToMinor(state, state.players[pid], g.to, Math.floor(g.gold));
      }
    } },
    afterYields: { order: 600, run: updateCityStates },
    thought: { order: 900, run: (state, p, cities, add) => add('city-states', minorBonus(state, p, 'thought')) },
    goldIncome: { order: 700, run: (state, p, cities, add) => add('city-states', minorBonus(state, p, 'gold')) },
  },
  // the ally's capital builds faster
  mods: { cityOutput: { order: 300, apply: (state, prod, c) => (c.capital ? prod + minorBonus(state, state.players[c.owner], 'production') : prod) } },
});
defineMechanic({
  id: 'religion', on: religionOn,
  hooks: {
    // pantheons taken, religions founded
    choices: { order: 300, run: (state, byPlayer) => { for (const [pid, o] of inOrder(byPlayer)) if (o.religion && state.players[pid].alive && state.players[pid].faith) takeFaith(state, state.players[pid], o.religion); } },
    afterYields: { order: 500, run: updateReligion },
    thought: { order: 800, run: (state, p, cities, add) => add('faith', faithGift(state, p, 'thought')) },
    goldIncome: { order: 500, run: (state, p, cities, add) => add('faith', faithGift(state, p, 'gold')) },
  },
  mods: { cityOutput: { order: 200, apply: (state, prod, c) => prod + faithProduction(state, c) } },
});
defineMechanic({
  id: 'greatPeople', on: greatPeopleOn,
  hooks: {
    choices: { order: 400, run: (state, byPlayer) => { for (const [pid, o] of inOrder(byPlayer)) if (o.greats?.length && state.players[pid].alive) for (const x of o.greats) useGreat(state, state.players[pid], x.kind, x.city); } },
    afterYields: { order: 400, run: updateGreats },
  },
});
defineMechanic({ id: 'civics', on: civicsOn, hooks: { choices: { order: 500, run: (state, byPlayer) => { for (const [pid, o] of inOrder(byPlayer)) if (o.civics?.length && state.players[pid].alive) for (const c of o.civics) decideCivic(state, state.players[pid], c.id, c.choice); } } } });
// take a government, swap cards; every realm's cards stay within its slots
defineMechanic({ id: 'governments', on: governmentsOn, hooks: { choices: { order: 600, run: (state, byPlayer) => { for (const p of state.players) if (p.alive && !p.wild && (p.government || byPlayer.get(p.id)?.government)) applyGovernment(state, p, byPlayer.get(p.id)?.government); } } } });
defineMechanic({ id: 'spells', on: spellsOn, hooks: { choices: { order: 700, run: (state, byPlayer) => { for (const [pid, o] of inOrder(byPlayer)) if (o.casts?.length && state.players[pid].alive) castSpells(state, pid, o.casts); } } } });

// ---- the end of the round: what is earned and what grows
defineMechanic({ id: 'works', on: worksOn, hooks: { beforeYields: { order: 100, run: razeWorks } } });
defineMechanic({ id: 'naturalWonders', on: naturalWondersOn, hooks: { beforeYields: { order: 200, run: updateNatural } } });
defineMechanic({
  id: 'characters', on: charactersOn,
  hooks: {
    beforeYields: { order: 300, run: updateCharacters },
    thought: { order: 700, run: (state, p, cities, add) => { const ruler = rulerOf(state, p); if (ruler) add(`${ruler.name}'s Wisdom`, Math.floor(ruler.stats[0] / 3)); } },
  },
});
defineMechanic({ id: 'culture', on: cultureOn, hooks: { realmYields: { order: 200, run: (state, p) => { p.culture = (p.culture ?? 0) + cultureBreakdown(state, p).total; } } } });
defineMechanic({ id: 'gold', on: goldOn, hooks: { realmYields: { order: 300, run: (state, p) => { if (!p.wild) payGold(state, p); } } } });
defineMechanic({
  id: 'happiness', on: happinessOn,
  hooks: { afterYields: { order: 100, run: updateHappiness } },
  mods: { cityOutput: { order: 500, apply: (state, prod, c) => Math.max(0, Math.round(prod * (100 + happinessProduction(state, c.owner)) / 100)) } },
});
defineMechanic({
  id: 'tradeRoutes', on: tradeRoutesOn,
  hooks: {
    afterYields: { order: 200, run: updateRoutes },
    goldIncome: { order: 400, run: (state, p, cities, add) => add('trade routes', routeGold(state, p.id)) },
  },
  mods: { cityOutput: { order: 100, apply: (state, prod, c) => prod + routeProduction(state, c) } },
});
defineMechanic({ id: 'workers', on: workersOn, hooks: { afterYields: { order: 300, run: updateWorkers } } });
defineMechanic({ id: 'borderGrowth', on: borderGrowthOn, hooks: { afterYields: { order: 700, run: growBorders } } });
defineMechanic({
  id: 'population', on: populationOn,
  hooks: {
    afterYields: { order: 800, run: growCities },
    thought: { order: 500, run: (state, p, cities, add) => {
      const terr = territory(state);
      const n = cities.reduce((s, city) => s + cityCitizens(state, city, cityTiles(state, city, terr)).specialists, 0);
      if (n) add(`${n} ${n === 1 ? 'specialist' : 'specialists'}`, n * SPECIALIST_PONDER);
    } },
    // with kinds of land: the gold of the tiles citizens work
    goldIncome: { order: 300, run: (state, p, cities, add) => {
      if (!state.land) return;
      const terr = territory(state);
      add('worked tiles', cities.reduce((s, c) => s + cityCitizens(state, c, cityTiles(state, c, terr)).worked.reduce((m, t) => m + tileGold(state, t, c.owner), 0), 0));
    } },
  },
});
// Civ 5 buildings and wonders: their science and gold
defineMechanic({
  id: 'civFacts', on: civFactsOn,
  hooks: {
    thought: { order: 200, run: (state, p, cities, add) => {
      const c = state.content;
      for (const city of cities) {
        // science per citizen, flat, and a percent of the city's own science
        const size = Math.max(1, city.size ?? 1);
        const flat = civB(state, city, 'sci') + Math.floor(size * civB(state, city, 'sciPerPop'));
        const own = (civTechOn(state) ? size + (city.capital ? CIV_CAPITAL_SCIENCE : 0) : state.settings.cityPonderPower) + city.buildings.reduce((s, b) => s + c.buildings[b].ponderPower, 0) + flat;
        add('libraries and schools', flat);
        add('universities and labs', Math.floor(own * civB(state, city, 'sciPct') / 100));
      }
    } },
    // markets and banks add a share of what each city makes
    goldIncome: { order: 200, run: (state, p, cities, add) => {
      const terr = territory(state);
      add('markets and banks', cities.reduce((s, c) => {
        const pct = civB(state, c, 'goldPct');
        if (!pct) return s;
        const tiles = state.land && populationOn(state) ? cityCitizens(state, c, cityTiles(state, c, terr)).worked.reduce((m, t) => m + tileGold(state, t, c.owner), 0) : 0;
        const flat = c.buildings.reduce((m, b) => m + FOOD_PASSIVE(state, state.content.buildings[b].effects, 'coin').reduce((x, e) => x + (e.action.kind === 'coin' ? e.action.amount : 0), 0), 0);
        return s + Math.floor((GOLD_PER_CITY + (c.capital ? GOLD_CAPITAL : 0) + tiles + flat) * pct / 100);
      }, 0));
    } },
  },
});
// works and neighbourhoods: the thought of what stands on and beside a city's tiles
defineMechanic({
  id: 'tileExtras', on: state => worksOn(state) || neighbourhoodOn(state),
  hooks: { thought: { order: 300, run: (state, p, cities, add) => { const terr = territory(state); for (const city of cities) for (const x of cityExtras(state, city, cityTiles(state, city, terr))) if (x.gives === 'ponder') add(x.label, x.amount); } } },
});
defineMechanic({ id: 'civRoads', on: civRoadsOn, hooks: { goldIncome: { order: 600, run: (state, p, cities, add) => add('cities joined to the capital by road', connectedCities(state, p.id).reduce((s, c) => s + connectionGold(c), 0)) } } });
// Civ 5 food: a Settler takes the city's Food surplus; units past supply slow production
defineMechanic({ id: 'civFood', on: civFoodOn, mods: { cityOutput: { order: 400, apply: (state, prod, c) => Math.round((prod + settlerFood(state, c)) * (100 - civSupply(state, c.owner).penalty) / 100) } } });
defineMechanic({ id: 'amenities', on: amenitiesOn, mods: { cityOutput: { order: 600, apply: (state, prod, c) => Math.max(0, Math.round(prod * (100 + MOOD_PRODUCTION[cityAmenities(state, c).mood]) / 100)) } } });
defineMechanic({ id: 'production', on: productionOn, mods: { cityOutput: { order: 700, apply: (state, prod, c) => Math.round(prod * cityAmplifier(state, c).total / 100) } } });

// ---- the new turn
defineMechanic({ id: 'promotions', on: promotionsOn, hooks: { newTurn: { order: 400, run: autoPromote } }, battle: { order: 100, mod: (state, u, ctx) => promoMod(state, u, ctx.role, ctx.role === 'defense' ? u.tile : ctx.at ?? u.tile, !!ctx.shot) } });
defineMechanic({
  id: 'fortifying', on: fortifyingOn,
  hooks: {
    // a land unit that held still all round, and attacked no one, digs in further (at most two rounds)
    newTurn: { order: 500, run: state => {
      for (const u of Object.values(state.units)) {
        const f = canFortify(state, u) && u.tile === u.startTile && !u.acted ? Math.min(2, (u.fortified ?? 0) + 1) : 0;
        if (f) u.fortified = f; else delete u.fortified;
        delete u.acted;
      }
    } },
  },
  battle: { order: 400, mod: (state, u, ctx) => { const f = ctx.role === 'defense' ? Math.min(2, u.fortified ?? 0) : 0; return f ? { pct: 0.25 * f, why: [`fortified +${25 * f}%`] } : undefined; } },
});
defineMechanic({ id: 'food', on: foodOn, hooks: { newTurn: { order: 700, run: state => { depleteFood(state, territory(state)); starve(state); } } } });
defineMechanic({ id: 'health', on: healthOn, hooks: { newTurn: { order: 1200, run: healAll } } });

// ---- battle modifiers (optional, as in Civ 5). With Strength battles they multiply a side's strength; with dice, its roll.
defineMechanic({ id: 'generals', on: generalsOn, battle: { order: 200, mod: (state, u) => (nearGeneral(state, u) ? { pct: GENERAL_BONUS, why: [`Great General +${GENERAL_BONUS * 100}%`] } : undefined) } });
// +25% defending on rough ground (not in a city: its walls are its own)
defineMechanic({ id: 'terrainDefense', on: terrainDefenseOn, battle: { order: 300, mod: (state, u, ctx) => (ctx.role === 'defense' && u.domain !== 'water' && u.carriedBy === undefined && !cityAt(state, u.tile) && roughGround(state, u.tile) ? { pct: 0.25, why: ['rough ground +25%'] } : undefined) } });
// +10% attacking face to face for each other friendly fighter beside the target
defineMechanic({
  id: 'flanking', on: flankingOn,
  battle: { order: 500, mod: (state, u, ctx) => {
    if (ctx.role !== 'attack' || !ctx.melee || ctx.at === undefined) return undefined;
    const n = gridOf(state).neighbors(ctx.at).filter(t => { const o = unitAt(state, t); return !!o && o.owner === u.owner && o.id !== u.id && !isSupport(state, o) && !state.content.units[o.type]?.canFound && !state.content.units[o.type]?.canWork; }).length;
    return n ? { pct: 0.1 * n, why: [`flanking +${10 * n}%`] } : undefined;
  } },
});
