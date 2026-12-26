// The core game: turn. Split from engine.ts; engine.ts re-exports everything.
import { buildingSlotsOf, cityOutput, slotsUsed } from '../base/cities';
import { killUnit, rangedShot } from '../base/combat';
import { buildCost, buildResources } from '../base/costs';
import { FOOD_PASSIVE, fire } from '../base/effects';
import { event, gridOf } from '../base/helpers';
import { resolveMovement } from '../base/movement';
import { foundCity, spawnTile, spawnUnit } from '../base/naming';
import { cityNamesOn, cleanCityName } from '../mech/cityNames';
import { raiseUndead } from '../mech/schoolTrees';
import { withUnloads } from './unload';
import { foundProblem, foundsCity, raiseIsland } from './island';
import { buildLabel, isBuildable, validPath } from '../base/orders';
import { addPonder, canPonder, completePonder, defaultTopic, deliverWaitingDiscoveryUnits, ponderPowerOf, topicLabel } from '../base/pondering';
import { visibleTiles } from '../base/sight';
import { startOfTurnUpkeep } from '../base/verbs';
import { meetRealms } from '../base/victory';
import { citiesOf, cityTiles, passives, territory, unitsOf } from '../base/world';
import { resourceIncome } from '../base/yields';
import { actionPointsOn, affordableOrders, spendsAp } from '../mech/actionPoints';
import { civFoodOn } from '../mech/civFood';
import { upkeepPacts } from '../mech/civPacts';
import { workerProblem } from '../mech/civWorkerActions';
import { anyDiplomacy, resolveDiplomacy } from '../mech/diplomacy';
import { raiseDistrict } from '../mech/districts';
import { foodOn, foodSpare, supplyCap, typeFood } from '../mech/food';
import { buyPrice, buyProblem, buyTile, goldOn } from '../mech/gold';
import { lanePower, lanesOf, topicUseful, treeOf, withLane } from '../mech/lanes';
import { monsterOrders } from '../mech/monsters';
import { populationOn } from '../mech/population';
import { promoteUnit, promotionsOn } from '../mech/promotions';
import { levelChoiceOn, levelUp } from '../mech/levels';
import { cityRange, rangedOn, shotTargets, unitRange } from '../mech/ranged';
import { realtimeOn } from '../mech/realtime';
import { breedMonsters, checkVictory } from '../mech/ruins';
import { advanceResearch, researchCost, researchPath, researchable, scienceOn } from '../mech/science';
import { currentSeason, seasonsOn } from '../mech/seasons';
import { activePlayer, awaiting, resolveStep, sequentialOn } from '../mech/sequential';
import { cityOnly } from '../mech/siege';
import { strategicOn, unitShortfall } from '../mech/strategic';
import { standsFree } from '../mech/civilians';
import { captureLoneSupport, isEscort, supportOn } from '../mech/support';
import { TRADE_TURNS, routeYield } from '../mech/tradeRoutes';
import { wonderCity } from '../mech/wonders';
import { workersOn } from '../mech/workers';
import { defineMechanic, runHooks } from '../rules';
import { CITY_FOCI, type City, type Die, type Face, type GameState, type Lane, type Orders, type PlayerState, type Unit } from '../types';

// ---------------------------------------------------------------- the turn
function advanceQueue(state: GameState, c: City) {
  const queue = c.buildQueue ?? (c.nextBuild ? [c.nextBuild] : []);
  delete c.nextBuild;
  while (queue.length) {
    const build = queue.shift()!;
    if (isBuildable(state, state.players[c.owner], c, build)) {
      c.build = build; c.queuedOnce = true; break;
    }
    event(state, 'stalled', `${c.name} skipped ${buildLabel(state, build)}: it can no longer be produced here.`, [c.owner], c.tile);
  }
  if (queue.length) c.buildQueue = queue; else delete c.buildQueue;
}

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
export function simplifyAllDice(state: GameState) {
  for (const u of Object.values(state.units)) { simplifyDie(u.attack); simplifyDie(u.defense); }
  for (const c of Object.values(state.cities)) simplifyDie(c.defense);
  for (const p of state.players) for (const m of Object.values(p.unitMods)) { simplifyDie(m.attack); simplifyDie(m.defense); }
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
/** Real time: fill in what a player left unchosen (production of idle cities, the pondering topic) with the AI's choice. */
export function autoPick(state: GameState, o: Orders, aiOrders: () => Orders) {
  const p = state.players[o.player];
  const idle = citiesOf(state, p.id).filter(c => !c.build && !c.buildQueue?.length && !c.nextBuild && !o.cities.some(co => co.city === c.id && (co.build !== undefined || co.buildQueue?.length)));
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
export function ponderAdd(state: GameState, p: PlayerState, lane: Lane) {
  const power = lane === 'knowledge' ? ponderPowerOf(state, p) : lanePower(state, p, lane).total;
  if (scienceOn(state)) {
    if (lane !== 'knowledge' && p.isAI && !p.research?.target) aiLaneGoal(state, p);
    addPonder(state, p, '', power); advanceResearch(state, p);
    return;
  }
  if (p.ponderTopic && (!canPonder(state, p, p.ponderTopic) || !topicUseful(state, p, p.ponderTopic))) {
    if (!p.isAI) event(state, 'ponder-lost', `${p.name} can no longer ponder ${topicLabel(state, p.ponderTopic)}${lane === 'knowledge' ? '' : ` in the ${treeOf(state, lane)?.name ?? lane} tree`}. Choose something new to ponder.`, [p.id], undefined, { topic: p.ponderTopic, lane });
    p.ponderTopic = p.isAI ? defaultTopic(state, p) : '';
  } else if (!p.ponderTopic && p.isAI) p.ponderTopic = defaultTopic(state, p);
  if (p.ponderTopic) addPonder(state, p, p.ponderTopic, power);
}
export function ponderComplete(state: GameState, p: PlayerState) {
  for (const topic of Object.keys(p.ponder).sort()) {
    const ps = p.ponder[topic];
    if (ps && ps.progress >= ps.threshold) {
      completePonder(state, p, topic);
      fire(state, 'ponderComplete', { player: p.id, depth: 0 });
    }
  }
}
/** An AI realm without a goal in a Culture or Magic tree under Science: the cheapest open discovery there. */
export function aiLaneGoal(state: GameState, p: PlayerState) {
  const open = Object.keys(state.content.knowledge).filter(id => researchable(state, p, id)).sort((a, b) => researchCost(state, p, a) - researchCost(state, p, b) || a.localeCompare(b));
  if (open.length) (p.research ??= { target: '', progress: 0 }).target = open[0];
}
/** A settler founds a city where it stands (the caller has checked it may), and is used up. */
export function settle(state: GameState, u: Unit, name?: string): City {
  // Start with a settler: a realm's first city is its capital
  const first = !!state.players[u.owner].settling;
  // the Turn to island skill: the water under it becomes an island first
  raiseIsland(state, u);
  const c = foundCity(state, u.owner, u.tile, first, cityNamesOn(state) ? cleanCityName(name) : undefined);
  if (first) delete state.players[u.owner].settling;
  killUnit(state, u);
  event(state, 'city', `${state.players[c.owner].name} founded ${c.name}.`, [], c.tile, { city: c.id });
  fire(state, 'cityFounded', { player: c.owner, city: c, depth: 0 });
  return c;
}
/** Phases 0-3: diplomacy, standing orders, founding, movement. */
export function act(state: GameState, byPlayer: Map<number, Orders>) {
  const grid = gridOf(state);

  // ---- phase 0: diplomacy (answers to earlier offers take effect before anyone moves; new offers wait for an answer)
  resolveDiplomacy(state, byPlayer);

  // ---- phase 1: standing orders (ponder topic, builds)
  const paths = new Map<number, number[]>();
  const founders: Unit[] = [];
  const names = new Map<number, string | undefined>();
  const shots: { pid: number; unit?: Unit; city?: City; tile: number }[] = [];
  for (const [pid, o] of byPlayer) {
    const p = state.players[pid];
    // Promotions: taken before anything else
    if (promotionsOn(state)) for (const uo of o.units ?? []) if (uo.promote) promoteUnit(state, pid, uo.unit, uo.promote);
    // Unit levels: a level's gain picked, taken before anything else too
    if (levelChoiceOn(state)) for (const uo of o.units ?? []) if (typeof uo.levelPick === 'number') levelUp(state, pid, uo.unit, uo.levelPick);
    if (o.ponder && canPonder(state, p, o.ponder)) p.ponderTopic = o.ponder;
    if (scienceOn(state) && o.research !== undefined && (o.research === '' || researchPath(state, p, o.research))) (p.research ??= { target: '', progress: 0 }).target = o.research;
    // Trees: the same, in every other tree in play
    for (const lane of lanesOf(state).slice(1)) {
      const lo = o.lanes?.[lane];
      if (lo) withLane(state, p, lane, () => {
        if (lo.ponder && canPonder(state, p, lo.ponder) && topicUseful(state, p, lo.ponder)) p.ponderTopic = lo.ponder;
        if (scienceOn(state) && lo.research !== undefined && (lo.research === '' || researchPath(state, p, lo.research))) (p.research ??= { target: '', progress: 0 }).target = lo.research;
      });
    }
    for (const co of o.cities ?? []) {
      const c = state.cities[co.city];
      if (!c || c.owner !== pid) continue;
      if (co.build !== undefined) {
        const previous = c.build;
        if (co.build === null) { c.build = null; c.progress = 0; c.stalled = undefined; }
        else if (isBuildable(state, p, c, co.build) && co.build !== c.build) { c.build = co.build; c.progress = 0; c.stalled = undefined; }
        if (c.build !== previous) delete c.queuedOnce;
      }
      if (populationOn(state) && co.focus && CITY_FOCI.includes(co.focus)) c.focus = co.focus;
      if (Array.isArray(co.buildQueue)) {
        c.buildQueue = co.buildQueue.filter(b => typeof b === 'string' && isBuildable(state, p, c, b));
        delete c.nextBuild;
      } else if (co.build === null || co.nextBuild === null) { delete c.nextBuild; delete c.buildQueue; }
      else if (typeof co.nextBuild === 'string' && isBuildable(state, p, c, co.nextBuild)) c.nextBuild = co.nextBuild;
      if (goldOn(state) && co.buyTile !== undefined) buyTile(state, p, c, co.buyTile);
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
    const raised = new Set<number>();
    for (const uo of [...withUnloads(state, pid, o.units ?? [])].sort((a, b) => a.unit - b.unit)) {
      const u = state.units[uo.unit];
      if (!u || u.owner !== pid) continue;
      if (paid && !paid.has(u.id)) continue;
      if (raised.has(u.id)) continue;
      if (uo.raise) {
        if (raiseUndead(state, u, uo.raise)) { paths.delete(u.id); raised.add(u.id); }
        continue;
      }
      // Ranged attacks: a shot instead of a move
      if (uo.shoot !== undefined && u.carriedBy === undefined && unitRange(state, u) > 0) { shots.push({ pid, unit: u, tile: uo.shoot }); continue; }
      if (uo.work !== undefined && workersOn(state)) { if (uo.work === '') delete u.working; else if (u.working?.work !== uo.work && !workerProblem(state, u, uo.work)) u.working = { work: uo.work, tile: u.tile, progress: 0 }; }
      if (uo.found && foundsCity(state, u.type) && standsFree(state, u)) { founders.push(u); names.set(u.id, uo.name); }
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
  const sites = founders.filter(u => foundProblem(state, u) === null);
  const okSites = sites.filter(u => !sites.some(v => v !== u && grid.distance(v.tile, u.tile) < 3));
  for (const u of okSites) settle(state, u, names.get(u.id));

  // ---- phase 3: movement, step by step, all units at once
  resolveMovement(state, paths);
}
/** Phases 4-7: production, pondering, victory, the next turn begins. */
export function endRound(state: GameState) {

  captureLoneSupport(state);
  // ---- phase 4: production and resources
  const terr = territory(state);
  runHooks(state, 'beforeYields', terr);
  for (const p of state.players) if (p.alive) runHooks(state, 'realmYields', p, terr);
  runHooks(state, 'afterYields', terr);
  for (const c of Object.values(state.cities).sort((a, b) => a.id - b.id)) {
    const p = state.players[c.owner];
    const tiles = cityTiles(state, c, terr);
    if (c.build && !isBuildable(state, p, c, c.build)) { c.build = null; c.progress = 0; c.stalled = undefined; }
    if (!c.build) { delete c.queuedOnce; advanceQueue(state, c); }
    if (!c.build) continue;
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
        const what = kind === 'unit' ? state.content.units[id].name : kind === 'district' ? state.content.districts![id].name : kind === 'work' ? state.content.works![id].name : kind === 'route' ? 'a caravan' : state.content.buildings[id].name;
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
      const trained = spawnUnit(state, c.owner, id, t);
      event(state, 'unit', `${c.name} trained ${state.content.units[id].name}.`, [c.owner], t, { unit: trained.id });
      c.progress = 0; c.stalled = undefined;
      if (id === state.content.settler || c.queuedOnce) c.build = null;
    } else if (kind === 'route') {
      const to = state.cities[+id];
      (state.routes ??= []).push({ from: c.id, to: +id, owner: c.owner, until: state.turn + TRADE_TURNS });
      runHooks(state, 'routeOpened', c, to);
      c.build = null; c.progress = 0; c.stalled = undefined;
      event(state, 'trade', `A caravan from ${c.name} reached ${to.name}: a trade route for ${TRADE_TURNS} turns, worth ${routeYield(state, c, to)} a turn.`, to.owner === c.owner ? [c.owner] : [c.owner, to.owner], to.tile);
    } else if (kind === 'district') {
      raiseDistrict(state, c, id, Number(c.build.split(':')[2]));
      c.build = null; c.progress = 0; c.stalled = undefined;
    } else if (kind === 'work') {
      const tile = Number(c.build.split(':')[2]);
      for (const [r, n] of Object.entries(res)) p.resources[r] -= n;
      (state.works ??= {})[tile] = id;
      c.build = null; c.progress = 0; c.stalled = undefined;
      event(state, 'building', `${c.name} raised a ${state.content.works![id].name} nearby.`, [c.owner], tile);
    } else {
      const def = state.content.buildings[id];
      if ((!def.wonder && slotsUsed(state, c) >= buildingSlotsOf(state, c)) || c.buildings.includes(id)) { c.build = null; c.progress = 0; continue; }
      if (def.wonder && wonderCity(state, id)) { c.build = null; c.progress = 0; continue; }
      for (const [r, n] of Object.entries(res)) p.resources[r] -= n;
      c.buildings.push(id);
      runHooks(state, 'built', c, c.build);
      c.build = null; c.progress = 0; c.stalled = undefined;
      event(state, 'building', def.wonder ? `${state.players[c.owner].name} raised a wonder: ${def.name}, in ${c.name}.` : `${c.name} completed ${def.name}.`, def.wonder ? [] : [c.owner], c.tile);
      // a wonder is one of a kind: every other city at work on it stops (its work is lost)
      if (def.wonder) for (const o of Object.values(state.cities)) if (o.id !== c.id && o.build?.startsWith('building:') && o.build.split(':')[1] === id) {
        o.build = null; o.progress = 0; o.stalled = undefined;
        event(state, 'wonder-lost', `${def.name} was raised in ${c.name} first: ${o.name} stops building it.`, [o.owner], o.tile);
      }
      fire(state, 'buildingBuilt', { player: c.owner, city: c, building: id, depth: 0 });
    }
    delete c.queuedOnce;
    advanceQueue(state, c);
  }

  // ---- phase 5: pondering. One topic per player; power comes from cities and modifiers.
  for (const p of state.players) if (p.alive) deliverWaitingDiscoveryUnits(state, p);
  // Science: the same power goes into research toward each realm's goal instead
  // (every realm adds its thought, then every realm's complete topics are discovered: one tree after another)
  for (const lane of lanesOf(state)) {
    for (const p of state.players) if (p.alive) withLane(state, p, lane, () => ponderAdd(state, p, lane));
    // (each tree by its own rules: a skill tree may be pondered while another is researched)
    for (const p of state.players) if (p.alive) withLane(state, p, lane, () => { if (!scienceOn(state)) ponderComplete(state, p); });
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
// ================================================================ the mechanics' hooks into the turn
// Each mechanic says at which fixed points of the turn its rules run (src/core/rules.ts), with an order number
// that places it among the others there. The core game's own steps are hooks too, so a mechanic can go between them.
export const always = () => true;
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
          for (const a of passives(state, u, 'upkeep')) {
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
