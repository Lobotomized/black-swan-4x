// A generic AI. It never reads hand-authored strategy: it judges generated content by its parts
// (dice, movement, effect costs) and only uses information its player could know.
import {
  canBuildBuilding, canBuildUnit, canFoundAt, canPonderFrom, cityAt, citiesOf, dieMean, gridOf, isBuildable,
  isPassable, knownResources, territory, unitAt, unitsOf, visibleTiles,
} from '../core/engine';
import { Rng } from '../core/rng';
import type { City, CityOrder, Die, GameState, Orders, PlayerState, Topic, Unit, UnitOrder, UnitTypeDef } from '../core/types';
import { LAND_TERRAINS } from '../core/types';

/** Estimated die for an enemy unit, using only faces this player has seen. */
export function perceivedDie(p: PlayerState, u: Unit, kind: 'attack' | 'defense'): number[] {
  const seen = p.seenFaces[u.type]?.[kind] ?? [];
  const die = kind === 'attack' ? u.attack : u.defense;
  const known = seen.filter(i => i < die.length).map(i => die[i].value);
  const guess = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 3.5;
  return die.map((_, i) => (seen.includes(i) ? die[i].value : guess));
}

/** P(roll of a > roll of b), with ties counted per tieWins. */
export function winProb(a: number[], b: number[], tieGoesToA: boolean): number {
  let w = 0;
  for (const x of a) for (const y of b) if (x > y || (tieGoesToA && x === y)) w++;
  return w / (a.length * b.length);
}

export function unitValue(def: { attack: Die; defense: Die; movement: number }, effectsCost = 0): number {
  return dieMean(def.attack) + dieMean(def.defense) * 0.8 + def.movement * 0.8 + effectsCost;
}

function effectsCost(state: GameState, def: UnitTypeDef): number {
  return def.effects.reduce((s, id) => s + (state.content.effects[id]?.cost ?? 0), 0);
}

export function decideOrders(state: GameState, pid: number): Orders {
  const p = state.players[pid];
  const orders: Orders = { player: pid, units: [], cities: [] };
  if (!p.alive) return orders;
  const grid = gridOf(state);
  const rng = Rng.derive(state.seed ^ (pid * 7919), `ai${state.turn}`);
  const vis = visibleTiles(state, pid);
  const myCities = citiesOf(state, pid);
  const myUnits = unitsOf(state, pid);
  const capital = myCities.find(c => c.capital) ?? myCities[0];
  const settlerId = state.content.settler;
  const enemiesVisible = Object.values(state.units).filter(u => u.owner !== pid && vis.has(u.tile));
  const enemyCities = Object.values(state.cities).filter(c => c.owner !== pid && p.explored[c.tile]);
  // at most one dedicated thinker per city; every other unit fights
  const thinkers = new Set(myUnits.filter(u => state.content.units[u.type].canPonder && dieMean(u.attack) < 3.5)
    .sort((a, b) => dieMean(a.attack) - dieMean(b.attack) || a.id - b.id).slice(0, myCities.length).map(u => u.id));
  const military = myUnits.filter(u => u.type !== settlerId && !thinkers.has(u.id));
  const settlers = myUnits.filter(u => u.type === settlerId);
  const nPlayers = state.players.filter(x => x.alive).length;
  const landTiles = state.terrain.filter(t => t !== 'water').length;
  const targetCities = Math.max(2, Math.min(5, Math.round(landTiles / (nPlayers * 22))));
  const claimed = new Set<number>();

  // ---------------- cities: production
  const settlersQueued = myCities.filter(c => c.build === `unit:${settlerId}`).length;
  for (const c of myCities) {
    const o: CityOrder = { city: c.id };
    const threatened = enemiesVisible.some(e => grid.distance(e.tile, c.tile) <= 3);
    if (!c.build || (threatened && c.build === `unit:${settlerId}`)) o.build = chooseBuild(state, p, c, {
      wantSettler: !threatened && myCities.length + settlers.length + settlersQueued < targetCities && state.turn < 40 && (c.capital || myCities.length > 2),
      militaryCount: military.length, threatened, targetCities,
    });
    // pondering
    o.ponder = choosePonder(state, p, c.tile, c.radius + 1, c.ponder, rng, 'city');
    orders.cities.push(o);
  }

  // ---------------- units
  const occupiedTargets = new Set<number>();
  for (const u of myUnits) {
    const def = state.content.units[u.type];
    const uo: UnitOrder = { unit: u.id };
    if (def.canFound) {
      if (canFoundAt(state, u.tile) && siteScore(state, p, u.tile) > 0 && !enemiesVisible.some(e => grid.distance(e.tile, u.tile) <= 2)) { uo.found = true; orders.units.push(uo); continue; }
      const site = bestSite(state, p, u, claimed);
      if (site !== undefined) {
        claimed.add(site);
        uo.path = pathTo(state, u, site, pid);
      }
      orders.units.push(uo);
      continue;
    }
    if (thinkers.has(u.id)) {
      // stay home and think
      const home = nearestOwnCity(state, pid, u.tile);
      if (home && grid.distance(home.tile, u.tile) > 1) uo.path = pathTo(state, u, home.tile, pid, true);
      else uo.ponder = choosePonder(state, p, u.tile, 2, u.ponder, rng, 'unit');
      orders.units.push(uo);
      continue;
    }
    // military
    const target = chooseMilitaryTarget(state, p, u, enemiesVisible, enemyCities, military.length, myCities, occupiedTargets);
    if (target !== undefined) {
      occupiedTargets.add(target);
      const path = pathTo(state, u, target, pid);
      // don't walk into a fight we expect to lose badly
      const safe: number[] = [];
      for (const t of path.slice(0, u.movement + u.tempMove)) {
        const enemy = unitAt(state, t);
        const ecity = cityAt(state, t);
        if (enemy && enemy.owner !== pid) {
          const pw = winProb(u.attack.map(f => f.value), perceivedDie(p, enemy, enemy.moved ? 'attack' : 'defense'), false);
          const enemyCount = Math.max(1, enemiesVisible.length);
          const edge = Math.min(0.3, Math.max(0, (military.length / enemyCount - 1) * 0.15));
          if (pw >= 0.42 - edge || (ecity && ecity.capital) || state.turn > 70) safe.push(t);
          break;
        }
        if (ecity && ecity.owner !== pid) {
          const pw = winProb(u.attack.map(f => f.value), ecity.defense.map(f => f.value), false);
          if (pw >= 0.3 || military.length > 4) safe.push(t);
          break;
        }
        safe.push(t);
      }
      if (safe.length) uo.path = safe;
    }
    if (def.canPonder && !uo.path) uo.ponder = choosePonder(state, p, u.tile, 2, u.ponder, rng, 'unit');
    orders.units.push(uo);
  }
  return orders;
}

function nearestOwnCity(state: GameState, pid: number, tile: number): City | undefined {
  const grid = gridOf(state);
  let best: City | undefined, bd = 1e9;
  for (const c of citiesOf(state, pid)) { const d = grid.distance(c.tile, tile); if (d < bd) { bd = d; best = c; } }
  return best;
}

function pathTo(state: GameState, u: Unit, target: number, pid: number, avoidEnemies = false): number[] {
  const grid = gridOf(state);
  const ok = (allowFriends: boolean) => (t: number) => {
    if (!isPassable(state, t)) return false;
    const o = unitAt(state, t);
    if (o && o.owner === pid && !allowFriends) return false; // route around our own units to avoid jams
    if (o && o.owner !== pid && avoidEnemies) return false;
    const c = cityAt(state, t);
    if (c && c.owner !== pid) return false;
    return true;
  };
  return grid.path(u.tile, target, ok(false)) ?? grid.path(u.tile, target, ok(true)) ?? [];
}

function siteScore(state: GameState, p: PlayerState, tile: number): number {
  const grid = gridOf(state);
  const around = grid.within(tile, 1);
  const land = around.filter(t => state.terrain[t] !== 'water');
  const kinds = new Set(land.map(t => state.terrain[t]));
  return land.length + kinds.size * 1.5 - (state.terrain[tile] === 'mountains' ? 4 : 0);
}

function bestSite(state: GameState, p: PlayerState, u: Unit, claimed: Set<number>): number | undefined {
  const grid = gridOf(state);
  const myCities = citiesOf(state, p.id);
  let best: number | undefined, bs = -1e9;
  for (const t of grid.within(u.tile, 9)) {
    if (!p.explored[t] || !canFoundAt(state, t) || claimed.has(t)) continue;
    if ([...claimed].some(c => grid.distance(c, t) < 3)) continue;
    if (unitAt(state, t) && unitAt(state, t)!.id !== u.id) continue;
    const homeD = myCities.length ? Math.min(...myCities.map(c => grid.distance(c.tile, t))) : 0;
    const enemyD = Math.min(99, ...Object.values(state.cities).filter(c => c.owner !== p.id && p.explored[c.tile]).map(c => grid.distance(c.tile, t)));
    if (enemyD < 4) continue;
    const s = siteScore(state, p, t) - grid.distance(u.tile, t) * 0.7 - Math.max(0, homeD - 4) * 1.2;
    if (s > bs) { bs = s; best = t; }
  }
  return best;
}

function chooseBuild(state: GameState, p: PlayerState, c: City, o: { wantSettler: boolean; militaryCount: number; threatened: boolean; targetCities: number }): string | null {
  const content = state.content;
  if (o.wantSettler) return `unit:${content.settler}`;
  const res = (r: Record<string, number>) => Object.entries(r).every(([k, n]) => (p.resources[k] ?? 0) + 6 >= n) && Object.keys(r).every(k => knownResources(state, p).includes(k));
  const unitOpts = Object.values(content.units).filter(u => u.id !== content.settler && canBuildUnit(state, p, u.id) && res(u.resources));
  const bOpts = Object.values(content.buildings).filter(b => canBuildBuilding(state, p, b.id) && isBuildable(state, p, c, `building:${b.id}`) && res(b.resources));
  const desiredMilitary = 2 + Math.floor(state.turn / 6);
  const bestUnit = unitOpts.sort((a, b) => unitValue(b, effectsCost(state, b)) / b.cost - unitValue(a, effectsCost(state, a)) / a.cost || a.id.localeCompare(b.id))[0];
  const strongUnit = [...unitOpts].sort((a, b) => unitValue(b, effectsCost(state, b)) - unitValue(a, effectsCost(state, a)) || a.id.localeCompare(b.id))[0];
  if ((o.threatened || o.militaryCount < desiredMilitary) && (strongUnit || bestUnit)) return `unit:${(state.turn > 20 ? strongUnit : bestUnit).id}`;
  if (bOpts.length) {
    const score = (b: typeof bOpts[number]) => b.ponderPower * 1.5 + Object.values(b.produces).reduce((s, n) => s + n, 0) + b.effects.reduce((s, e) => s + (content.effects[e]?.cost ?? 0), 0) * 1.5;
    return `building:${bOpts.sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id))[0].id}`;
  }
  if (strongUnit) return `unit:${strongUnit.id}`;
  if (citiesOf(state, p.id).length < o.targetCities && state.turn < 50) return `unit:${content.settler}`;
  return null;
}

/** Pick a ponder topic using only what the player knows. Sticks with a topic that has progress. */
function choosePonder(state: GameState, p: PlayerState, tile: number, reach: number, current: Topic | undefined, rng: Rng, who: 'city' | 'unit'): Topic {
  if (current && p.ponder[current] && !p.barren.includes(current) && canPonderFrom(state, p, current, tile, reach)) return current;
  const opts: { t: Topic; w: number }[] = [];
  const grid = gridOf(state);
  const nearbyTerrains = new Set(grid.within(tile, reach).map(t => state.terrain[t]));
  for (const t of LAND_TERRAINS) if (nearbyTerrains.has(t)) opts.push({ t: `terrain:${t}`, w: p.known.length < 4 ? 3 : 1.2 });
  opts.push({ t: 'everything', w: 1 });
  for (const k of p.known) opts.push({ t: `knowledge:${k}`, w: 1.6 });
  for (const ut of p.seenUnitTypes) {
    const enemyHas = Object.values(state.units).some(u => u.type === ut && u.owner !== p.id);
    opts.push({ t: `unit:${ut}`, w: enemyHas ? 2.2 : 0.6 });
  }
  const cityTopics = new Set(citiesOf(state, p.id).map(c => c.ponder));
  const valid = opts.filter(o => !p.barren.includes(o.t) && canPonderFrom(state, p, o.t, tile, reach));
  // spread effort: prefer topics no city is already pondering (units) or with existing progress
  return rng.weighted(valid, o => o.w * (p.ponder[o.t] ? 2 : 1) * (who === 'unit' && cityTopics.has(o.t) ? 0.3 : 1))?.t ?? 'everything';
}

function chooseMilitaryTarget(state: GameState, p: PlayerState, u: Unit, enemies: Unit[], enemyCities: City[], militaryCount: number, myCities: City[], taken: Set<number>): number | undefined {
  const grid = gridOf(state);
  // 1. defend: enemy near one of our cities
  for (const c of myCities) {
    const threat = enemies.filter(e => grid.distance(e.tile, c.tile) <= 3).sort((a, b) => grid.distance(a.tile, c.tile) - grid.distance(b.tile, c.tile))[0];
    if (threat && grid.distance(u.tile, c.tile) <= 6) {
      const pw = winProb(u.attack.map(f => f.value), perceivedDie(p, threat, 'defense'), false);
      if (pw >= 0.45) return threat.tile;
      if (!unitAt(state, c.tile) || unitAt(state, c.tile)!.id === u.id) return c.tile; // garrison
    }
  }
  const attackPhase = militaryCount >= 3 || state.turn > 22;
  // 2. attack known enemy cities (capitals first)
  if (attackPhase && enemyCities.length) {
    const sorted = [...enemyCities].sort((a, b) => (Number(b.capital) - Number(a.capital)) * 6 + (grid.distance(u.tile, a.tile) - grid.distance(u.tile, b.tile)) * 0.3);
    return sorted[0].tile;
  }
  // 3. hit weak visible enemies
  const prey = enemies.filter(e => grid.distance(e.tile, u.tile) <= 4 && winProb(u.attack.map(f => f.value), perceivedDie(p, e, 'defense'), false) >= 0.55);
  if (prey.length) return prey.sort((a, b) => grid.distance(a.tile, u.tile) - grid.distance(b.tile, u.tile))[0].tile;
  // 4. explore toward unexplored land (spread units out)
  let best: number | undefined, bs = 1e9;
  for (let t = 0; t < grid.size; t++) {
    if (p.explored[t] || !isPassable(state, t) || taken.has(t)) continue;
    const d = grid.distance(u.tile, t);
    if (d < bs) { bs = d; best = t; }
  }
  if (best !== undefined && (attackPhase || militaryCount > 1)) return best;
  // 5. otherwise guard the capital area
  const home = myCities.find(c => c.capital) ?? myCities[0];
  if (home && grid.distance(u.tile, home.tile) > 2) return home.tile;
  return undefined;
}

export { territory };
