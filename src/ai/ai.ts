// A generic AI. It never reads hand-authored strategy: it judges generated content by its parts
// (dice, movement, effect costs) and only uses information its player could know.
import { isGuarded, standsFree } from '../core/mech/civilians';
import { winsMatch, wonderBuilders } from '../core/mech/winWonder';
import { MAP_RESOURCES, mapResourcesIn } from '../core/mech/mapResources';
import { lanePowerOf, personaOf, type Persona } from '../core/mech/botPersonalities';
import { laneOf } from '../core/mech/lanes';
import { districtsOn, districtProblem, districtSites, districtAdjacency, maxHp, minorWarProblem, cityStatesOn, minorsOf, influenceOf, FRIEND_AT, ALLY_AT, GOLD_PER_INFLUENCE, religionOn, faithProblem, greatPeopleOn, buildCost, workersOn, isWorker, tradeRoutesOn, routeTargets, routeProblem, routeYield, actionPointsOn, affordableOrders, spendsAp,
  buildBlocker, wonderCity, buildResources, canBuildBuilding, canBuildUnit, canFoundAt, canPonder, carryCapacity, carrySpace, cargoOf, cityAt, citiesOf,
  dieMean, foodOn, foodSpare, gridOf, isCoastal, isWater, moveAllowance, ponderPowerOf, resourceIncome, typeFood, territory, terrainOk, civPactsOn, closedLand, pactProblem, pactBetween, researchAgreementCost, PACT_KINDS, unitAt, unitsOf,
  visibleTiles,
  unitSeenBy, atWar, anyDiplomacy, dealProblem, diploOn, knownResources,
  civTechOn, civWorksOn, civFoodOn, civSupply, civRoadsOn, connectedCities, connectionGold, roadProblem, defaultTopic, spellsOn, knownSpells, castProblem, scienceOn, researchPath, researchCost, refinements, winOn, vset, centreHolder, stockOf, scoreOf,
  alliancesOn, casusBelli,
  envoysOn, freeEnvoys, envoysAt, envoyProblem, SUZERAIN_AT,
  governorsOn, freeTitles, corpsOn, joinTargets, wonderBuild, theologyOn, followerCities, religiousBuyProblem, religiousChoices, GOVERNOR_MAX_RANK, type GovernorId,
  policiesOn, policyProblem, schoolDynastyOn, chooseSuitors, civicsOn, openCivics, supportOn, isSupport, canEscort, housingOn, amenitiesOn, cityHousing, cityAmenities, goldOn, goldBreakdown, buyPrice, buyableTiles, unitUpkeep, governmentsOn, governmentProblem, cardProblem, fitCards, slotsOf, lanesOf, withLane, topicUseful, currentLane, worksOn, adjacencyGain, canBuildWork, cityTiles, landCity, workSiteProblem, rangedOn, unitRange, cityRange, shotTargets, healthOn, cityHp, cityOnly, skillReady, siegeOn, strategicOn, strategicSlots, unitShortfall } from '../core/engine';
import { Rng } from '../core/rng';
import type { BuildingDef, SpellCast, CivicDef, City, CityOrder, DealTerms, PactKind, Die, DiploOrder, GameState, Orders, PlayerState, Topic, Unit, UnitOrder, UnitTypeDef } from '../core/types';
import { TERRAINS } from '../core/types';

/** An enemy unit's die: every face value is visible to everyone. */
export function perceivedDie(_p: PlayerState, u: Unit, kind: 'attack' | 'defense'): number[] {
  return (kind === 'attack' ? u.attack : u.defense).map(f => f.value);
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

const isSage = (state: GameState, u: Unit) => state.content.units[u.type].ponderPower > 0 && dieMean(u.attack) < 4;

/** Connected land component ids (−1 water), cached per map. */
const landCache = new WeakMap<object, Int32Array>();
function landmasses(state: GameState): Int32Array {
  let comp = landCache.get(state.terrain);
  if (comp) return comp;
  const grid = gridOf(state);
  comp = new Int32Array(grid.size).fill(-1);
  let n = 0;
  for (let i = 0; i < grid.size; i++) {
    if (isWater(state, i) || comp[i] >= 0) continue;
    const q = [i]; comp[i] = n;
    for (let k = 0; k < q.length; k++) for (const nb of grid.neighbors(q[k])) if (!isWater(state, nb) && comp[nb] < 0) { comp[nb] = n; q.push(nb); }
    n++;
  }
  landCache.set(state.terrain, comp);
  return comp;
}

/** Action points: the realm's orders, the most pressing first, so the pool goes where it matters. */
export function decideOrders(state: GameState, pid: number): Orders {
  const o = planOrders(state, pid);
  if (state.players[pid].minor) keepHome(state, pid, o);
  if (rangedOn(state)) aimShots(state, pid, o);
  if (!actionPointsOn(state)) return o;
  const grid = gridOf(state);
  const rank = (uo: UnitOrder): number => {
    if (uo.found) return 0;
    const u = state.units[uo.unit];
    if (!uo.path?.length || !u) return 9;
    const end = uo.path[uo.path.length - 1];
    const foe = unitAt(state, end), city = cityAt(state, end);
    if ((foe && foe.owner !== pid) || (city && city.owner !== pid)) return 1; // a fight
    if (citiesOf(state, pid).some(c => grid.distance(c.tile, end) <= 1)) return 2; // to the walls
    if (u.type === state.content.settler) return 3;
    if (state.ruins?.includes(end)) return 4;
    return 5 + Math.min(3, uo.path.length / 4);
  };
  o.units = o.units.map((uo, i) => ({ uo, r: rank(uo), i })).sort((a, b) => a.r - b.r || a.i - b.i).map(x => x.uo);
  const paid = affordableOrders(state, pid, o.units);
  o.units = o.units.map(uo => (spendsAp(uo) && !paid.has(uo.unit) ? { unit: uo.unit } : uo));
  return o;
}

/** Ranged attacks: a unit with a foe in range shoots instead of moving (unless it is founding); a city with walls
 * shoots too. The softest target first: a unit before a city, the weakest defense (or least health) first. */
function aimShots(state: GameState, pid: number, o: Orders) {
  const vis = visibleTiles(state, pid);
  const mean = (d: { value: number }[]) => d.reduce((s, f) => s + f.value, 0) / Math.max(1, d.length);
  const score = (t: number) => { const u = unitAt(state, t); return u ? mean(u.defense) + (u.hp !== undefined ? u.hp / maxHp(state, u) * 8 : 0) * 0.3 : 100; };
  const best = (ts: number[]) => [...ts].sort((a, b) => score(a) - score(b) || a - b)[0];
  for (const u of unitsOf(state, pid)) {
    const r = unitRange(state, u);
    if (!r || u.carriedBy !== undefined || !skillReady(state, u, 'ranged')) continue;
    // a city worn to its last (health) or to its weakest walls gains nothing more from shots: leave it to an assault
    const ts = shotTargets(state, pid, u.tile, r, vis, cityOnly(state, u)).filter(t => { const c = !unitAt(state, t) && cityAt(state, t); return !c || (healthOn(state) ? cityHp(state, c) > 1 : c.defense.length > 3); });
    if (!ts.length) continue;
    const i = o.units.findIndex(x => x.unit === u.id);
    if (i >= 0 && o.units[i].found) continue;
    // a unit about to step into a foe's city keeps its march
    const end = i >= 0 ? o.units[i].path?.at(-1) : undefined;
    if (end !== undefined && cityAt(state, end) && cityAt(state, end)!.owner !== pid) continue;
    const shot = { unit: u.id, shoot: best(ts) };
    if (i >= 0) o.units[i] = shot; else o.units.push(shot);
  }
  for (const c of citiesOf(state, pid)) {
    const ts = shotTargets(state, pid, c.tile, cityRange(state, c), vis).filter(t => unitAt(state, t));
    if (!ts.length) continue;
    const co = o.cities.find(x => x.city === c.id);
    if (co) co.shoot = best(ts); else o.cities.push({ city: c.id, shoot: best(ts) });
  }
}

function planOrders(state: GameState, pid: number): Orders {
  const p = state.players[pid];
  const orders: Orders = { player: pid, units: [], cities: [] };
  if (!p.alive) return orders;
  const grid = gridOf(state);
  const rng = Rng.derive(state.seed ^ (pid * 7919), `ai${state.turn}`);
  // Bot personalities: this realm's leaning, favourite tree and tastes (undefined when off: every bot alike)
  const persona = personaOf(state, p);
  const vis = visibleTiles(state, pid);
  const myCities = citiesOf(state, pid);
  const myUnits = unitsOf(state, pid);
  const settlerId = state.content.settler;
  // with peace treaties in play, a realm at peace is not an enemy (the engine forbids attacking it anyway)
  const hostile = (o: number) => o !== pid && (!diploOn(state, 'peace') || atWar(state, pid, o));
  const enemiesVisible = Object.values(state.units).filter(u => hostile(u.owner) && u.carriedBy === undefined && unitSeenBy(state, u, pid, vis));
  const enemyCities = Object.values(state.cities).filter(c => hostile(c.owner) && p.explored[c.tile]);
  const sages = new Set(myUnits.filter(u => isSage(state, u)).map(u => u.id));
  const military = myUnits.filter(u => u.type !== settlerId && !sages.has(u.id) && u.domain !== 'water' && !isSupport(state, u) && !isWorker(state, u) && !state.content.units[u.type].religious);
  const ships = myUnits.filter(u => u.domain === 'water');
  const settlers = myUnits.filter(u => u.type === settlerId);
  const nPlayers = state.players.filter(x => x.alive).length;
  const landTiles = state.terrain.filter(t => t !== 'water').length;
  // Dominion: more land is the way to win, so settle wider
  const dominion = winOn(state, 'winDominion');
  // Civ 5 tech costs: a long game, so realms settle wider and for longer (counting only the major realms)
  const civWide = civTechOn(state), majors = state.players.filter(x => x.alive && !x.minor && !x.wild).length;
  const targetCities = (persona?.style === 'expander' ? 2 : 0) + (civWide ? Math.max(3, Math.min(8, Math.round(landTiles / (majors * 18)))) + (dominion ? 2 : 0) : Math.max(2, Math.min(5, Math.round(landTiles / (nPlayers * 22)))) + (dominion ? 2 : 0));
  const settleUntil = civWide ? 110 : 0;
  const claimed = new Set<number>();
  const terr = territory(state);
  const losing = enemiesVisible.length > military.length + 1;
  const income = resourceIncome(state, pid, terr);
  // Food: what's left to feed new units, after what's already queued
  // without Food, nothing limits what the AI plans here (the engine's supply limit still holds)
  // Civ 5 food: no Food to spare, but units past supply slow every city, so the supply left is what is spare
  const civFood = civFoodOn(state), sup = civFood ? civSupply(state, pid) : undefined;
  let spare = foodOn(state) ? foodSpare(state, pid, terr) : sup ? sup.supply - sup.units : 99;
  for (const c of myCities) if (c.build?.startsWith('unit:')) spare -= civFood ? (c.build === `unit:${settlerId}` ? 0 : 1) : typeFood(state, c.build.slice(5));
  const v = vset(state);
  // Food surplus victory: once the army is up, keep the surplus instead of eating it
  if (winOn(state, 'winFood') && foodOn(state) && !losing && military.length >= 3 && spare >= v.foodSurplus * 0.6) spare -= v.foodSurplus;
  // Stockpile victory: when the hoard is well along, stop spending resources (unless threatened)
  const hoarding = winOn(state, 'winStock') && stockOf(state, p) >= v.stockpile * 0.6;
  // rivals close to a win: their cities come first
  const leaders = new Set(state.players.filter(x => x.alive && hostile(x.id) && (
    Math.max(x.winTurns?.dominion ?? 0, x.winTurns?.centre ?? 0, x.winTurns?.food ?? 0) >= v.holdTurns / 2
    || (winOn(state, 'winStock') && stockOf(state, x) >= v.stockpile * 0.7)
    || (winOn(state, 'winScore') && state.turn >= v.scoreTurns - 20 && scoreOf(state, x.id) > scoreOf(state, pid))
    // Wonder victory: a realm raising the winning wonder (everyone was told) must be stopped
    || wonderBuilders(state).some(b => b.city.owner === x.id))).map(x => x.id));
  // Hold the centre: the nearest soldiers go and stand on it (more of them when a rival holds it)
  const centreGuards = new Set<number>();
  if (winOn(state, 'winCentre') && state.centreTile !== undefined && state.turn >= 4) {
    const ct = state.centreTile, holder = centreHolder(state, terr);
    const rivalHolds = holder !== undefined && holder !== pid;
    const want = rivalHolds ? Math.min(3, Math.floor(military.length / 2)) : 1;
    const comp0 = landmasses(state);
    const near = military.filter(u => u.carriedBy === undefined && !cityOnly(state, u) && (u.domain === 'amphibious' || comp0[u.tile] === comp0[ct])).sort((a, b) => grid.distance(a.tile, ct) - grid.distance(b.tile, ct) || a.id - b.id);
    for (const u of near.slice(0, Math.max(1, want))) centreGuards.add(u.id);
  }

  // ---------------- pondering: one topic for the whole realm
  if (scienceOn(state)) { const goal = chooseResearch(state, p, rng, persona); if (goal !== undefined) orders.research = goal; }
  else orders.ponder = choosePonder(state, p, rng);

  // ---------------- spells (Global Effects): one cast a turn, where it helps
  if (policiesOn(state)) { const pol = choosePolicy(state, p); if (pol) orders.policy = pol; }
  // City-states: gold where it wins or keeps friendship
  if (envoysOn(state)) { const e = chooseEnvoys(state, p); if (e.length) orders.envoys = e; }
  if (cityStatesOn(state) && !savingForAgreement(state, p)) { const g = minorGifts(state, p); if (g.length) orders.gifts = g; }
  // City-states: a strong realm may take a weak one next door (not one it befriends, nor while it fights another)
  if (cityStatesOn(state) && !p.minor && state.turn > 50 && aimOf(state, p) !== 'culture' && !minorsOf(state).some(m => atWar(state, p.id, m.id))) {
    const grid = gridOf(state), mine = citiesOf(state, p.id);
    const prey = minorsOf(state).filter(m => !minorWarProblem(state, p, m.id) && influenceOf(m, p.id) < FRIEND_AT && might(state, p.id) > 3 * might(state, m.id)
      && citiesOf(state, m.id).some(c => p.explored[c.tile] && mine.some(x => grid.distance(x.tile, c.tile) <= 6))).sort((a, b) => might(state, a.id) - might(state, b.id) || a.id - b.id)[0];
    if (prey && (state.turn + p.id) % 10 === 0) orders.war = [prey.id];
  }
  // Religion: a pantheon of production; a religion of gold (or thought) as soon as it can
  if (religionOn(state) && p.faith) {
    if (!faithProblem(state, p, 'pantheon', 'production')) orders.religion = { pantheon: 'production' };
    else { const g = goldOn(state) ? 'gold' : 'thought'; if (!faithProblem(state, p, 'found', g)) orders.religion = { found: g }; }
    // Religious units: an Apostle when a rival's religious units are about, else a Missionary, a few at a time
    if (theologyOn(state) && p.faith.founder) {
      const mine = unitsOf(state, p.id).filter(u => state.content.units[u.type].religious).length;
      const rivals = Object.values(state.units).some(u => u.owner !== p.id && state.content.units[u.type]?.religious && myCities.some(c => grid.distance(c.tile, u.tile) <= 8));
      const kind = rivals ? 'apostle' : 'missionary';
      const where = followerCities(state, p.id).sort((a, b) => a.id - b.id).find(c => !religiousBuyProblem(state, p, kind, c));
      if (where && mine < 1 + Math.floor(myCities.length / 3)) orders.religion = { ...(orders.religion ?? {}), buy: [{ unit: kind, city: where.id }] };
    }
  }
  // Great people: each is used at once; an architect goes to the city with the most left to build (a wonder first)
  if (greatPeopleOn(state) && p.greats?.waiting.length) {
    orders.greats = [];
    for (const k of p.greats.waiting) {
      if (k !== 'architect') { orders.greats.push({ kind: k }); continue; }
      const left = (c: City) => c.build ? buildCost(state, c, c.build) - c.progress + (c.build.startsWith('building:') && state.content.buildings[c.build.slice(9)]?.wonder ? 1000 : 0) : -1;
      const c = citiesOf(state, p.id).filter(x => x.build).sort((a, b) => left(b) - left(a) || a.id - b.id)[0];
      if (c && left(c) >= 20) orders.greats.push({ kind: k, city: c.id });
    }
  }
  if (governmentsOn(state)) { const g = chooseGovernment(state, p); if (g) orders.government = g; }
  if (governorsOn(state)) { const g = chooseGovernors(state, p); if (g.length) orders.governors = g; }
  if (civicsOn(state)) { const cv = openCivics(state, p).map(c => ({ id: c.id, choice: chooseCivic(state, p, c) })); if (cv.length) orders.civics = cv; }
  // Trees: a topic (or a goal) in every other tree in play too
  for (const lane of lanesOf(state).slice(1)) {
    const lo = withLane(state, p, lane, () => scienceOn(state) ? { research: chooseResearch(state, p, rng, persona) } : { ponder: choosePonder(state, p, rng) });
    if (lo.research === undefined) delete lo.research;
    if (lo.ponder === undefined || lo.ponder === '') delete lo.ponder;
    (orders.lanes ??= {})[lane] = lo;
  }
  if (schoolDynastyOn(state)) { const m = chooseSuitors(state, p); if (m.length) orders.marry = m; }
  if (spellsOn(state)) { const c = chooseCast(state, p, enemiesVisible, myCities, vis); if (c) orders.casts = [c]; }

  // ---------------- diplomacy (only parts that are in play)
  if (anyDiplomacy(state)) orders.diplomacy = diplomacy(state, p, losing);

  // ---------------- cities: production
  const settlersQueued = myCities.filter(c => c.build === `unit:${settlerId}`).length;
  const islandSites = islandTargets(state, p);
  const nearWater = (t: number) => grid.neighbors(t).some(n => isWater(state, n));
  const navalReason = enemyCities.some(c => nearWater(c.tile)) || enemiesVisible.some(e => e.domain === 'water' || nearWater(e.tile)) || islandSites.length > 0 || state.turn > 25;
  const wonderOpen = Object.values(state.content.buildings).some(b => b.wonder && canBuildBuilding(state, p, b.id) && !wonderCity(state, b.id));
  // Gold: what the treasury makes each turn; one purchase a turn, keeping a reserve
  const gold = goldOn(state) ? goldBreakdown(state, p) : null;
  let treasury = p.gold ?? 0, bought = false;
  // Civ 5 agreements: save up for a research agreement with a realm that could sign one
  const agreementSavings = gold ? savingForAgreement(state, p) : 0;
  for (const c of myCities) {
    const o: CityOrder = { city: c.id };
    const threatened = enemiesVisible.some(e => grid.distance(e.tile, c.tile) <= 3);
    // a stalled build whose resource isn't coming in is abandoned
    // ...and so is a unit stalled for want of Food (it gives its Food back to the pool)
    const hungry = !!c.build && c.stalled === c.build && c.build.startsWith('unit:') && Object.entries(buildResources(state, c.build)).every(([r, n]) => (p.resources[r] ?? 0) >= n);
    const stuck = hungry || (!!c.build && c.stalled === c.build && Object.entries(buildResources(state, c.build)).some(([r, n]) => (p.resources[r] ?? 0) < n && !(income[r] > 0)));
    // Civ 5 food: nothing stalls a unit, so a city that has just raised one looks again (it would raise them forever)
    const again = civFood && !!c.build?.startsWith('unit:') && c.build !== `unit:${settlerId}` && c.progress === 0;
    if ((stuck || again) && c.build!.startsWith('unit:')) spare += civFood ? 1 : typeFood(state, c.build!.slice(5));
    // a city between two units looks again when a wonder is waiting to be raised
    const wonderCall = wonderOpen && !threatened && !!c.build?.startsWith('unit:') && c.build !== `unit:${settlerId}` && c.progress === 0 && !myCities.some(x => x.build?.startsWith('building:') && state.content.buildings[x.build.slice(9)]?.wonder);
    if (!c.build || stuck || again || wonderCall || (threatened && c.build === `unit:${settlerId}`)) o.build = chooseBuild(state, p, c, {
      wantSettler: !threatened && myCities.length + settlers.length + settlersQueued < targetCities && state.turn < Math.max(settleUntil, dominion ? 60 : 40) + (persona?.style === 'expander' ? 25 : 0) && (c.capital || myCities.length > 2 || civWide),
      militaryCount: military.length, threatened, targetCities, losing,
      wantShip: navalReason && ships.length < Math.min(3, 1 + Math.floor(military.length / 5)) && isCoastal(state, c, terr),
      income, spare,
      wantCarrier: islandSites.length > 0 && !ships.some(s => carryCapacity(state, s) > 0) && myCities.length + settlers.length >= targetCities - 1,
    });
    if (hoarding && !threatened && o.build && Object.values(buildResources(state, o.build)).some(n => n > 0)) o.build = c.build && !stuck ? undefined : null;
    if (gold) {
      // short of gold: no new soldiers unless the city is threatened
      const nb = o.build;
      if (nb?.startsWith('unit:') && unitUpkeep(state, nb.slice(5)) > 0 && !threatened && gold.net <= 0 && treasury < 25) {
        const alt = chooseBuild(state, p, c, { wantSettler: false, militaryCount: 999, threatened: false, targetCities, losing, wantShip: false, income, spare, wantCarrier: false });
        if (alt && !alt.startsWith('unit:')) o.build = alt;
      }
      const build = o.build !== undefined ? o.build : c.build;
      if (!bought && build) {
        const price = buyPrice(state, c, build);
        const reserve = Math.max(10, -gold.net * 4) + agreementSavings;
        // settlers, buildings and soldiers for a threatened city at once; anything else when the treasury is deep
        const urgent = build === `unit:${settlerId}` || (threatened && build.startsWith('unit:')) || !build.startsWith('unit:');
        const res = Object.entries(buildResources(state, build)).every(([r, n]) => (p.resources[r] ?? 0) >= n);
        if (price !== null && res && treasury - price >= (urgent ? reserve : Math.max(reserve, price))) { o.buy = true; treasury -= price; bought = true; }
      }
      if (!bought && treasury - agreementSavings > 80) {
        const tiles = Object.entries(buyableTiles(state, c, terr)).sort((a, b) => a[1] - b[1] || Number(a[0]) - Number(b[0]));
        if (tiles.length && treasury - tiles[0][1] >= 40) { o.buyTile = Number(tiles[0][0]); treasury -= tiles[0][1]; bought = true; }
      }
    }
    if (o.build?.startsWith('unit:')) spare -= typeFood(state, o.build.slice(5));
    orders.cities.push(o);
  }

  // ---------------- units
  const occupiedTargets = new Set<number>();
  const escortWanted = new Set<number>();
  // Support units: pair each lone one with the nearest fighter without an escort; a fighter within reach waits for it
  const escortPlan = new Map<number, number>(), waitFor = new Set<number>();
  if (supportOn(state)) for (const s of myUnits.filter(x => x.carriedBy === undefined && isSupport(state, x)).sort((a, b) => a.id - b.id)) {
    const host = military.filter(m => m.carriedBy === undefined && canEscort(state, s, m) && !escortWanted.has(m.id)).sort((a, b) => grid.distance(a.tile, s.tile) - grid.distance(b.tile, s.tile) || a.id - b.id)[0];
    if (!host || grid.distance(host.tile, s.tile) > 12) continue;
    escortWanted.add(host.id); escortPlan.set(s.id, host.id);
    if (grid.distance(host.tile, s.tile) <= Math.max(1, s.movement)) waitFor.add(host.id);
  }
  const comp = landmasses(state);
  const faithClaims = new Set<number>();
  const workClaims = new Set<number>(myUnits.filter(u => u.working).map(u => u.working!.tile));
  for (const u of myUnits) {
    const def = state.content.units[u.type];
    const uo: UnitOrder = { unit: u.id };
    if (def.canFound) {
      orderSettler(state, p, u, uo, claimed, enemiesVisible, islandSites, comp);
      orders.units.push(uo);
      continue;
    }
    if (def.canWork) {
      orderWorker(state, p, u, uo, workClaims);
      orders.units.push(uo);
      continue;
    }
    if (def.religious) {
      orderReligious(state, p, u, uo, faithClaims);
      orders.units.push(uo);
      continue;
    }
    if (u.domain === 'water') {
      orderShip(state, p, u, uo, enemiesVisible, enemyCities, myCities, islandSites, comp);
      orders.units.push(uo);
      continue;
    }
    if (u.carriedBy !== undefined) { orders.units.push(uo); continue; } // ride along
    if (supportOn(state) && isSupport(state, u)) {
      // Support units: walk to the nearest friendly fighter without an escort (it may come to us); else stay home
      const hid = escortPlan.get(u.id), host = hid !== undefined ? state.units[hid] : undefined;
      if (host) {
        const path = pathTo(state, u, host.tile, pid, true);
        if (path.length) uo.path = path;
      } else {
        const home = nearestOwnCity(state, pid, u.tile);
        if (home && home.tile !== u.tile) uo.path = pathTo(state, u, home.tile, pid, true);
      }
      orders.units.push(uo);
      continue;
    }
    if (sages.has(u.id)) {
      // stay home, behind the walls
      const home = nearestOwnCity(state, pid, u.tile);
      if (home && grid.distance(home.tile, u.tile) > 1) uo.path = pathTo(state, u, home.tile, pid, true);
      orders.units.push(uo);
      continue;
    }
    // Siege engines: march on the nearest foe's city, stopping short of any foe in the field; with none known, keep with the army
    if (cityOnly(state, u)) {
      const goal = enemyCities.filter(c => u.domain === 'amphibious' || comp[c.tile] === comp[u.tile]).sort((a, b) => grid.distance(u.tile, a.tile) - grid.distance(u.tile, b.tile) || a.id - b.id)[0];
      const buddy = military.filter(m => m.id !== u.id && !cityOnly(state, m) && m.carriedBy === undefined).sort((a, b) => grid.distance(u.tile, a.tile) - grid.distance(u.tile, b.tile) || a.id - b.id)[0];
      const to = goal?.tile ?? (buddy && grid.distance(buddy.tile, u.tile) > 1 ? buddy.tile : undefined);
      if (to !== undefined) {
        const safe: number[] = [];
        for (const t of pathTo(state, u, to, pid).slice(0, moveAllowance(state, u))) {
          const e = unitAt(state, t), c = cityAt(state, t);
          if (c && c.owner !== pid) { safe.push(t); break; }
          if ((e && e.owner !== pid) || (e && e.owner === pid && t === to) || !terrainOk(state, u.domain, t)) break;
          safe.push(t);
        }
        if (safe.length) uo.path = safe;
      }
      orders.units.push(uo);
      continue;
    }
    // military
    if (waitFor.has(u.id) && !enemiesVisible.some(e => grid.distance(e.tile, u.tile) <= 2)) { orders.units.push(uo); continue; } // its support unit is joining
    const onCentre = centreGuards.has(u.id) && u.tile === state.centreTile;
    if (onCentre) { orders.units.push(uo); continue; } // hold it
    const target = centreGuards.has(u.id) ? state.centreTile : chooseMilitaryTarget(state, p, u, enemiesVisible, enemyCities, military.length, myCities, occupiedTargets, leaders);
    if (target !== undefined) {
      occupiedTargets.add(target);
      const path = pathTo(state, u, target, pid);
      // don't walk into a fight we expect to lose badly
      const safe: number[] = [];
      for (const t of path.slice(0, moveAllowance(state, u))) {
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
        if (!terrainOk(state, u.domain, t)) break;
        safe.push(t);
      }
      if (safe.length) uo.path = safe;
    }
    orders.units.push(uo);
  }
  // Corps and armies: with more than three fighters, a unit joins one of its type next to it
  if (corpsOn(state) && military.length > 3) {
    const busy = new Set<number>();
    for (const u of [...military].sort((a, b) => a.id - b.id)) {
      if (busy.has(u.id)) continue;
      const into = joinTargets(state, u).find(x => !busy.has(x.id));
      if (!into) continue;
      busy.add(u.id); busy.add(into.id);
      const uo = orders.units.find(x => x.unit === u.id);
      if (uo) { uo.join = into.id; delete uo.path; delete uo.shoot; } else orders.units.push({ unit: u.id, join: into.id });
    }
  }
  return orders;
}

// ---------------------------------------------------------------- settlers and islands

/** Good city sites on landmasses other than ours, that we have seen. */
function islandTargets(state: GameState, p: PlayerState): number[] {
  const comp = landmasses(state);
  const mine = new Set(citiesOf(state, p.id).map(c => comp[c.tile]));
  const grid = gridOf(state);
  const out: number[] = [];
  for (let t = 0; t < grid.size; t++) {
    if (!p.explored[t] || comp[t] < 0 || mine.has(comp[t]) || !canFoundAt(state, t)) continue;
    if (Object.values(state.cities).some(c => comp[c.tile] === comp[t])) continue;
    if (grid.within(t, 1).filter(x => !isWater(state, x)).length < 3) continue;
    out.push(t);
  }
  return out;
}

function orderSettler(state: GameState, p: PlayerState, u: Unit, uo: UnitOrder, claimed: Set<number>, enemies: Unit[], islands: number[], comp: Int32Array) {
  const grid = gridOf(state);
  const pid = p.id;
  if (u.carriedBy !== undefined && !isGuarded(state, u)) {
    // aboard: step ashore next to an island site
    const car = state.units[u.carriedBy];
    const shore = grid.neighbors(u.tile).filter(t => !isWater(state, t) && !unitAt(state, t) && !cityAt(state, t));
    const target = shore.sort((a, b) => siteScore(state, b) - siteScore(state, a) || a - b)[0];
    if (target !== undefined && (islands.length === 0 || islands.some(s => comp[s] === comp[target]) || car === undefined)) uo.path = [target];
    return;
  }
  // Start with a settler: the capital goes down on the spot, as soon as it can
  if (p.settling && canFoundAt(state, u.tile)) { uo.found = true; return; }
  if (canFoundAt(state, u.tile) && siteScore(state, u.tile) > 0 && !enemies.some(e => grid.distance(e.tile, u.tile) <= 2)) { uo.found = true; return; }
  const site = bestSite(state, p, u, claimed);
  if (site !== undefined) {
    claimed.add(site);
    uo.path = pathTo(state, u, site, pid);
    return;
  }
  // no site on this landmass: board a carrier if one is next to us
  if (islands.length) {
    const carrier = grid.neighbors(u.tile).map(t => unitAt(state, t)).find(x => x && x.owner === pid && carrySpace(state, x) > 0);
    if (carrier) uo.path = [carrier.tile];
  }
}

function orderShip(state: GameState, p: PlayerState, u: Unit, uo: UnitOrder, enemies: Unit[], enemyCities: City[], myCities: City[], islands: number[], comp: Int32Array) {
  const grid = gridOf(state);
  const pid = p.id;
  const reach = moveAllowance(state, u);
  const cargo = cargoOf(state, u);
  const waterPath = (target: number) => grid.path(u.tile, target, t => isWater(state, t) && (!unitAt(state, t) || unitAt(state, t)!.owner !== pid || t === target)) ?? [];
  // 1. ferrying: carry settlers to an island
  if (carryCapacity(state, u) > 0) {
    if (cargo.length) {
      const site = islands.sort((a, b) => grid.distance(u.tile, a) - grid.distance(u.tile, b))[0];
      if (site !== undefined) {
        if (grid.neighbors(u.tile).some(t => !isWater(state, t) && comp[t] === comp[site])) return; // wait for them to disembark
        const dest = grid.within(site, 3).filter(t => isWater(state, t) && grid.neighbors(t).some(n => comp[n] === comp[site]) && !unitAt(state, t))
          .sort((a, b) => grid.distance(u.tile, a) - grid.distance(u.tile, b))[0];
        if (dest !== undefined) { uo.path = waterPath(dest).slice(0, reach); return; }
      }
    } else if (islands.length) {
      const waiting = unitsOf(state, pid).filter(s => s.type === state.content.settler && standsFree(state, s) && !bestSiteExists(state, p, s));
      const s = waiting.sort((a, b) => grid.distance(u.tile, a.tile) - grid.distance(u.tile, b.tile))[0];
      if (s) {
        if (grid.isAdjacent(u.tile, s.tile)) return; // hold still so it can board
        const dest = grid.neighbors(s.tile).filter(t => isWater(state, t) && !unitAt(state, t)).sort((a, b) => grid.distance(u.tile, a) - grid.distance(u.tile, b))[0];
        if (dest !== undefined) { uo.path = waterPath(dest).slice(0, reach); return; }
      }
    }
  }
  // 2. strike: an enemy unit or coastal city next to the water we can reach
  const targets: { tile: number; score: number }[] = [];
  for (const e of enemies) {
    const pw = winProb(u.attack.map(f => f.value), perceivedDie(p, e, 'defense'), false);
    if (pw >= 0.5) targets.push({ tile: e.tile, score: pw * 2 - grid.distance(u.tile, e.tile) * 0.1 });
  }
  for (const c of enemyCities) {
    if (!grid.neighbors(c.tile).some(t => isWater(state, t))) continue;
    if (c.defense.length <= 3) continue;
    targets.push({ tile: c.tile, score: (c.capital ? 1.2 : 0.8) - grid.distance(u.tile, c.tile) * 0.1 });
  }
  targets.sort((a, b) => b.score - a.score || a.tile - b.tile);
  for (const tg of targets) {
    if (grid.isAdjacent(u.tile, tg.tile)) { uo.path = [tg.tile]; return; }
    const spots = grid.neighbors(tg.tile).filter(t => isWater(state, t) && !unitAt(state, t));
    const spot = spots.sort((a, b) => grid.distance(u.tile, a) - grid.distance(u.tile, b))[0];
    if (spot === undefined) continue;
    const path = waterPath(spot);
    if (!path.length) continue;
    uo.path = path.slice(0, reach);
    if (path.length < reach) uo.path.push(tg.tile);
    return;
  }
  // 3. chart unexplored water
  let best: number | undefined, bd = 1e9;
  for (let t = 0; t < grid.size; t++) {
    if (p.explored[t] || !isWater(state, t)) continue;
    const d = grid.distance(u.tile, t);
    if (d < bd) { bd = d; best = t; }
  }
  if (best !== undefined && bd < 14) {
    const path = grid.path(u.tile, best, t => isWater(state, t) || !p.explored[t]);
    const steps = (path ?? []).filter(t => isWater(state, t));
    if (steps.length) { uo.path = []; for (const t of steps) { if (!isWater(state, t) || uo.path.length >= reach || unitAt(state, t)) break; uo.path.push(t); } if (uo.path.length) return; }
  }
  // 4. guard the nearest coastal city
  const home = myCities.filter(c => grid.neighbors(c.tile).some(t => isWater(state, t))).sort((a, b) => grid.distance(u.tile, a.tile) - grid.distance(u.tile, b.tile))[0];
  if (home && grid.distance(home.tile, u.tile) > 2) {
    const spot = grid.within(home.tile, 2).filter(t => isWater(state, t) && !unitAt(state, t)).sort((a, b) => grid.distance(u.tile, a) - grid.distance(u.tile, b))[0];
    if (spot !== undefined) uo.path = waterPath(spot).slice(0, reach);
  }
}

function bestSiteExists(state: GameState, p: PlayerState, u: Unit) {
  return bestSite(state, p, u, new Set()) !== undefined;
}

function nearestOwnCity(state: GameState, pid: number, tile: number): City | undefined {
  const grid = gridOf(state);
  let best: City | undefined, bd = 1e9;
  for (const c of citiesOf(state, pid)) { const d = grid.distance(c.tile, tile); if (d < bd) { bd = d; best = c; } }
  return best;
}

function pathTo(state: GameState, u: Unit, target: number, pid: number, avoidEnemies = false): number[] {
  const grid = gridOf(state);
  // Civ 5 agreements: keep out of land closed to us (unless we already stand in it)
  const terr = civPactsOn(state) ? territory(state) : undefined;
  const inside = terr && terr[u.tile] >= 0 ? state.cities[terr[u.tile]]?.owner : undefined;
  const ok = (allowFriends: boolean) => (t: number) => {
    if (!terrainOk(state, u.domain, t)) return false;
    if (terr) { const shut = closedLand(state, pid, t, terr); if (shut !== undefined && shut !== inside) return false; }
    const o = unitAt(state, t);
    if (o && o.owner === pid && !allowFriends) return false; // route around our own units to avoid jams
    if (o && o.owner !== pid && avoidEnemies) return false;
    const c = cityAt(state, t);
    if (c && c.owner !== pid && t !== target) return false;
    return true;
  };
  return grid.path(u.tile, target, ok(false)) ?? grid.path(u.tile, target, ok(true)) ?? [];
}

const SHRINE_IDS = MAP_RESOURCES.filter(r => 'mana' in r.gives).map(r => r.id);
function siteScore(state: GameState, tile: number): number {
  const grid = gridOf(state);
  const around = grid.within(tile, 1);
  const land = around.filter(t => state.terrain[t] !== 'water');
  const kinds = new Set(land.map(t => state.terrain[t]));
  const deposits = around.filter(t => state.deposits[t]).length;
  const food = around.reduce((s, t) => s + Math.min(1, (state.foodDeposits?.[t] ?? 0) / 20), 0); // fresh Food counts most
  const coast = around.length - land.length > 0 ? 2.5 : 0;
  // shrines within reach of the city's land: mana for spells
  const shrines = SHRINE_IDS.reduce((s, id) => s + mapResourcesIn(state, id, around), 0);
  return land.length + shrines * 2 + kinds.size * 1.5 + deposits * 0.8 + food * 2.5 + coast - (state.terrain[tile] === 'mountains' ? 4 : 0);
}

function bestSite(state: GameState, p: PlayerState, u: Unit, claimed: Set<number>): number | undefined {
  const grid = gridOf(state);
  const myCities = citiesOf(state, p.id);
  const comp = landmasses(state);
  let best: number | undefined, bs = -1e9;
  for (const t of grid.within(u.tile, 9)) {
    if (!p.explored[t] || !canFoundAt(state, t) || claimed.has(t)) continue;
    if (comp[t] !== comp[u.tile]) continue; // other landmasses need a ship
    if ([...claimed].some(c => grid.distance(c, t) < 3)) continue;
    if (unitAt(state, t) && unitAt(state, t)!.id !== u.id) continue;
    const homeD = myCities.length ? Math.min(...myCities.map(c => grid.distance(c.tile, t))) : 0;
    const enemyD = Math.min(99, ...Object.values(state.cities).filter(c => c.owner !== p.id && p.explored[c.tile]).map(c => grid.distance(c.tile, t)));
    if (enemyD < 4) continue;
    const s = siteScore(state, t) - grid.distance(u.tile, t) * 0.7 - Math.max(0, homeD - 4) * 1.2;
    if (s > bs) { bs = s; best = t; }
  }
  return best;
}

interface BuildWants { income: Record<string, number>; spare: number; wantSettler: boolean; militaryCount: number; threatened: boolean; targetCities: number; losing: boolean; wantShip: boolean; wantCarrier: boolean }

function chooseBuild(state: GameState, p: PlayerState, c: City, o: BuildWants): string | null {
  const content = state.content;
  // Bot personalities: its leaning, favourite tree and tastes (undefined: every bot weighs things the same)
  const persona = personaOf(state, p);
  // affordable now, or the resource is flowing in fast enough
  const res = (r: Record<string, number>) => Object.entries(r).every(([k, n]) => (p.resources[k] ?? 0) >= n || (o.income[k] ?? 0) * 5 + (p.resources[k] ?? 0) >= n);
  // Food decides what we can raise: a unit we can't feed would only stall the city
  const feeds = (id: string) => civFoodOn(state) ? id === content.settler || o.spare >= 1 : typeFood(state, id) <= o.spare;
  if (o.wantSettler && feeds(content.settler) && buildBlocker(state, p, c, `unit:${content.settler}`) === null) return `unit:${content.settler}`;
  // out of Food: grow the limit (a granary) before anything else that eats
  if (o.spare <= 1 && !o.threatened && !civFoodOn(state)) {
    const gr = Object.values(content.buildings).filter(b => canBuildBuilding(state, p, b.id) && buildBlocker(state, p, c, `building:${b.id}`) === null && buildingFood(state, b.id) > 0 && res(b.resources));
    if (gr.length) return `building:${gr.sort((a, b) => buildingFood(state, b.id) - buildingFood(state, a.id) || a.cost - b.cost || a.id.localeCompare(b.id))[0].id}`;
  }
  const cities = citiesOf(state, p.id).length;
  const power = ponderPowerOf(state, p);
  // a unit that drains ponder power is only worth it if pondering stays healthy (or we're losing a war)
  const drainOk = (u: UnitTypeDef) => u.ponderPower >= 0 || o.losing || power + u.ponderPower >= cities * 2;
  const buildable = (id: string) => buildBlocker(state, p, c, id) === null;
  // strategic resources: a unit needs a free slot of each resource it holds (nothing comes in over time)
  const slots = strategicOn(state) ? strategicSlots(state, p.id) : null;
  const unitRes = (u: UnitTypeDef) => slots ? !unitShortfall(state, p, u.id, slots).length : res(u.resources);
  const allUnitOpts = Object.values(content.units).filter(u => u.id !== content.settler && !u.canWork && canBuildUnit(state, p, u.id) && unitRes(u) && feeds(u.id) && drainOk(u) && buildable(`unit:${u.id}`));
  const unitOpts = allUnitOpts.filter(u => !u.support && !cityOnly(state, { type: u.id }));
  const landOpts = unitOpts.filter(u => u.domain !== 'water' && !u.support && !(u.ponderPower > 0 && dieMean(u.attack) < 4));
  // Support units: one for every three fighters, once there are three
  if (supportOn(state) && !o.threatened && o.militaryCount >= 3) {
    const sup = allUnitOpts.filter(u => u.support).sort((a, b) => b.tier - a.tier || a.id.localeCompare(b.id))[0];
    const have = unitsOf(state, p.id).filter(u => isSupport(state, u)).length + citiesOf(state, p.id).filter(x => x.build?.startsWith('unit:') && content.units[x.build.slice(5)]?.support).length;
    if (sup && have < Math.max(1, Math.floor(o.militaryCount / 3))) return `unit:${sup.id}`;
  }
  // Siege engines: one for every three fighters, once there are three and a foe's city is known
  if (siegeOn(state) && !o.threatened && o.militaryCount >= 3 && Object.values(state.cities).some(x => x.owner !== p.id && p.explored[x.tile])) {
    const sg = allUnitOpts.filter(u => cityOnly(state, { type: u.id })).sort((a, b) => b.tier - a.tier || a.id.localeCompare(b.id))[0];
    const have = unitsOf(state, p.id).filter(u => cityOnly(state, u)).length + citiesOf(state, p.id).filter(x => x.build?.startsWith('unit:') && cityOnly(state, { type: x.build.slice(5) })).length;
    if (sg && have < Math.max(1, Math.floor(o.militaryCount / 3))) return `unit:${sg.id}`;
  }
  const shipOpts = unitOpts.filter(u => u.domain === 'water');
  const sageOpts = unitOpts.filter(u => u.ponderPower > 0 && dieMean(u.attack) < 4);
  // Wonders on tiles: a wonder goes on the first tile that fits it
  const bBuild = (id: string) => wonderBuild(state, c, id);
  const bOpts = Object.values(content.buildings).filter(b => canBuildBuilding(state, p, b.id) && buildable(bBuild(b.id)) && res(b.resources));
  // value per Food matters once Food runs short
  const tight = o.spare <= 3;
  const val = (u: UnitTypeDef) => (unitValue(u, effectsCost(state, u)) + u.ponderPower * 0.8) / (tight ? Math.sqrt(typeFood(state, u.id)) : 1) * (persona ? personaUnit(state, persona, u) : 1);
  const baseMilitary = 2 + Math.floor(state.turn / 6);
  const desiredMilitary = !persona ? baseMilitary : persona.style === 'warlord' ? Math.round(baseMilitary * 1.5) + 1 : persona.style === 'builder' ? Math.max(2, Math.round(baseMilitary * 0.7)) : baseMilitary;
  const bestUnit = [...landOpts].sort((a, b) => val(b) / b.cost - val(a) / a.cost || a.id.localeCompare(b.id))[0];
  const strongUnit = [...landOpts].sort((a, b) => val(b) - val(a) || a.id.localeCompare(b.id))[0];
  if (!o.threatened && (o.militaryCount >= 2 || state.turn > 30)) {
    if (o.wantCarrier) { const car = shipOpts.find(s => carryCapacity(state, s) > 0); if (car) return `unit:${car.id}`; }
    if (o.wantShip && shipOpts.length) return `unit:${[...shipOpts].sort((a, b) => val(b) - val(a) || a.id.localeCompare(b.id))[0].id}`;
  }
  // Wonders: one of a kind, and a rival may take it first; one city of the realm at a time works on each
  if (!o.threatened && o.militaryCount >= 2) {
    const mine = citiesOf(state, p.id);
    const wonder = bOpts.filter(b => b.wonder && !mine.some(x => x.id !== c.id && x.build?.startsWith('building:') && x.build.split(':')[1] === b.id)).sort((a, b) => Number(winsMatch(state, b)) - Number(winsMatch(state, a)) || a.cost - b.cost || a.id.localeCompare(b.id))[0];
    if (wonder) return bBuild(wonder.id);
  }
  // Civ 5 improvements: a worker for every city comes before more soldiers (improved tiles are how cities grow)
  const workerFirst = civWorksOn(state);
  if (!workerFirst && (o.threatened || o.militaryCount < desiredMilitary) && (strongUnit || bestUnit)) return `unit:${(state.turn > 20 ? strongUnit : bestUnit).id}`;
  // Workers: one for every city, once the city is guarded
  if (workersOn(state) && !o.threatened && o.militaryCount >= 1) {
    const wk = Object.values(content.units).find(u => u.canWork);
    const have = unitsOf(state, p.id).filter(u => isWorker(state, u)).length + citiesOf(state, p.id).filter(x => x.build === `unit:${wk?.id}`).length;
    if (wk && have < cities && feeds(wk.id) && buildable(`unit:${wk.id}`)) return `unit:${wk.id}`;
  }
  if (workerFirst && (o.threatened || o.militaryCount < desiredMilitary) && (strongUnit || bestUnit)) return `unit:${(state.turn > 20 ? strongUnit : bestUnit).id}`;
  // Trade routes: a caravan to the best city in reach, while a route is free
  if (tradeRoutesOn(state) && !o.threatened) {
    const to = routeTargets(state, p, c).filter(t => routeProblem(state, p, c, t.id) === null).sort((a, b) => routeYield(state, c, b) - routeYield(state, c, a) || a.id - b.id)[0];
    if (to && routeYield(state, c, to) >= 2) return `route:${to.id}`;
  }
  const mySages = unitsOf(state, p.id).filter(u => isSage(state, u)).length;
  if (sageOpts.length && mySages < cities * (persona?.style === 'scholar' ? 2 : 1) && state.turn > 8) return `unit:${[...sageOpts].sort((a, b) => b.ponderPower - a.ponderPower || a.id.localeCompare(b.id))[0].id}`;
  // a work outside the city (Buildings outside cities), if one is worth more than any building
  const work = worksOn(state) && !workersOn(state) ? bestWork(state, p, c, tight, res) : undefined;
  const aim = aimOf(state, p);
  // Districts: one the city has room for, where it earns the most, before the buildings that wait for it
  const dist = districtsOn(state) && !o.threatened ? bestDistrict(state, p, c, aim) : undefined;
  if (dist && (!bOpts.length || dist.score >= 3)) return dist.build;
  if (bOpts.length) {
    // Housing and Amenities: a city out of room, or unhappy, wants what fixes it
    const roomless = housingOn(state) && (c.size ?? 1) >= cityHousing(state, c).total - 1;
    const sad = amenitiesOn(state) && ['displeased', 'unrest'].includes(cityAmenities(state, c).mood);
    const needBonus = (effs: string[]) => effs.reduce((s, e) => { const k = content.effects[e]?.action.kind; return s + (roomless && k === 'shelter' ? 5 : 0) + (sad && k === 'delight' ? 6 : 0); }, 0);
    const baseScore = (b: typeof bOpts[number]) => b.ponderPower * 1.5 + Object.entries(b.produces).reduce((s, [r, n]) => s + (r === 'food' ? 0 : n), 0) + buildingFood(state, b.id) * (tight ? 3 : 1.5) + b.effects.reduce((s, e) => s + (content.effects[e]?.cost ?? 0), 0) * 1.5
      + (b.waterProduction ? 1.5 : 0) + (b.navalDiscount ? 0.5 : 0) + adjacencyGain(state, b.adjacency, c.tile) * giveWeight(b.adjacency?.gives, tight)
      + (b.wonder ? 4 : 0) // a wonder takes no slot, scores well, and a rival may take it first
      + needBonus(b.effects)
      + civBuildScore(b.civ, c.size ?? 1, aim)
      + (aim === 'science' ? b.ponderPower * 2 : 0) + (aim === 'culture' ? b.effects.reduce((s, e) => s + (content.effects[e]?.action.kind === 'culture' ? 4 : 0), 0) + (b.wonder ? 2 : 0) : 0);
    const score = (b: typeof bOpts[number]) => persona ? personaBuilding(state, persona, b, baseScore(b)) : baseScore(b);
    const best = bOpts.sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id))[0];
    if (work && work.score >= score(best)) return work.build;
    return bBuild(best.id);
  }
  if (work) return work.build;
  if (strongUnit) return `unit:${strongUnit.id}`;
  if (citiesOf(state, p.id).length < o.targetCities && state.turn < (civTechOn(state) ? 110 : 50) + (persona?.style === 'expander' ? 25 : 0) && feeds(content.settler) && buildBlocker(state, p, c, `unit:${content.settler}`) === null) return `unit:${content.settler}`;
  return null;
}

/** Districts: the best district this city could start, and where (what waits for it, and what lies beside the tile). */
function bestDistrict(state: GameState, p: PlayerState, c: City, aim: string): { build: string; score: number } | undefined {
  const terr = territory(state), tiles = cityTiles(state, c, terr);
  const roomless = housingOn(state) && (c.size ?? 1) >= cityHousing(state, c, terr).total - 1;
  const sad = amenitiesOn(state) && ['displeased', 'unrest'].includes(cityAmenities(state, c, terr).mood);
  let best: { build: string; score: number } | undefined;
  for (const def of Object.values(state.content.districts ?? {}).sort((a, b) => a.id.localeCompare(b.id))) {
    if (districtProblem(state, p, c, def.id)) continue;
    const waiting = Object.values(state.content.buildings).filter(b => b.district === def.id && canBuildBuilding(state, p, b.id)).length;
    const base = waiting * 2 + (def.housing ? (roomless ? 5 : 0) : 0) + (def.amenity ? (sad ? 5 : 0.5) : 0) + (def.gives === 'ponder' && aim === 'science' ? 1.5 : 0) + (def.gives === 'culture' && aim === 'culture' ? 1.5 : 0) + (def.realmOnce ? 1 : 0);
    if (base <= 0 && def.gives === 'none') continue;
    for (const t of districtSites(state, c, def.id, tiles, terr)) {
      const sc = base + districtAdjacency(state, def.id, t) * 1.2;
      if (!best || sc > best.score) best = { build: `district:${def.id}:${t}`, score: sc };
    }
  }
  return best;
}
/** How much the AI values one point of what a neighbourhood or work gives. */
function giveWeight(gives: string | undefined, tight: boolean): number {
  if (!gives) return 0;
  return gives === 'food' ? (tight ? 3 : 1.5) : gives === 'ponder' ? 1.5 : gives === 'production' ? 1.2 : 1;
}
/** The best work this city could raise, and where: what it does there plus its neighbourhood bonus. */
function bestWork(state: GameState, p: PlayerState, c: City, tight: boolean, res: (r: Record<string, number>) => boolean, skip?: Set<number>): { build: string; score: number } | undefined {
  const works = state.content.works ?? {};
  const terr = territory(state);
  const grid = gridOf(state);
  const tiles = cityTiles(state, c, terr);
  const known = new Set(knownResources(state, p));
  const foeNear = (t: number) => grid.within(t, 2).some(n => { const u = unitAt(state, n); return !!u && u.owner !== p.id && atWar(state, p.id, u.owner); });
  const borderline = (t: number) => grid.neighbors(t).some(n => { const o = landCity(state, n, terr); return !!o && o.owner !== p.id; });
  let best: { build: string; score: number } | undefined;
  for (const w of Object.values(works).sort((a, b) => a.id.localeCompare(b.id))) {
    if (!canBuildWork(state, p, w.id) || !res(w.resources)) continue;
    const a = w.action;
    const base = w.civ ? (w.civ.food ?? 0) * (tight ? 3 : 1.6) + (w.civ.prod ?? 0) * 1.3 + (w.civ.gold ?? 0) * 0.8
      : a.kind === 'produce' ? a.amount * (known.has(a.resource) ? 1.2 : 0.3)
      : a.kind === 'harvest' ? a.amount * (tight ? 3 : 1.5)
      : a.kind === 'ponderPower' ? a.amount * 1.5
      : a.kind === 'industry' ? a.amount * 1.3
      : a.kind === 'fortify' ? a.amount * 0.5
      : a.kind === 'sight' ? 0.6
      : a.kind === 'ward' ? 0.6 : 0.5;
    for (const t of tiles) {
      if (skip?.has(t) || workSiteProblem(state, c, w, t, terr)) continue;
      if (foeNear(t)) continue;
      let sc = base + adjacencyGain(state, w.adjacency, t) * giveWeight(w.adjacency?.gives, tight);
      if (a.kind === 'fortify' && borderline(t)) sc += a.amount;
      if (a.kind === 'sight' && borderline(t)) sc += 0.8;
      // works next to the city or to other works help neighbourhoods that look for them
      sc *= 18 / (w.cost + 10);
      if (!best || sc > best.score) best = { build: `work:${w.id}:${t}`, score: sc };
    }
  }
  return best;
}

/** City-states: no deals, no gifts, and every unit stays within 3 tiles of the city. */
function keepHome(state: GameState, pid: number, o: Orders) {
  const grid = gridOf(state), home = citiesOf(state, pid)[0];
  delete o.diplomacy; delete o.gifts;
  for (const uo of o.units) {
    if (uo.found) delete uo.found;
    if (uo.path?.length && (!home || grid.distance(home.tile, uo.path[uo.path.length - 1]) > 3)) delete uo.path;
  }
}
/** City-states: gold for the city-state where it does the most (closest to friendship, or to keeping an ally). */
function minorGifts(state: GameState, p: PlayerState): { to: number; gold: number }[] {
  if (!goldOn(state) || p.minor || (p.gold ?? 0) < 120) return [];
  const gold = 60, gain = gold / GOLD_PER_INFLUENCE;
  const best = minorsOf(state).filter(m => p.explored[citiesOf(state, m.id)[0]?.tile ?? -1]).map(m => {
    const inf = influenceOf(m, p.id), top = Math.max(0, ...Object.entries(m.minor!.influence).filter(([k]) => Number(k) !== p.id).map(([, v]) => v));
    const score = (inf < FRIEND_AT && inf + gain >= FRIEND_AT ? 3 : 0) + (inf < Math.max(ALLY_AT, top + 1) && inf + gain >= Math.max(ALLY_AT, top + 1) ? 4 : 0) + (inf >= FRIEND_AT && inf < FRIEND_AT + 10 ? 1 : 0) + (m.minor!.kind === 'militaristic' ? 0.5 : 1);
    if (inf >= Math.max(ALLY_AT, top) + 15) return { m, score: 0 }; // safe enough
    return { m, score };
  }).sort((a, b) => b.score - a.score || a.m.id - b.m.id)[0];
  return best && best.score >= 1.5 ? [{ to: best.m.id, gold }] : [];
}
/** Workers: keep raising; else walk to the best free site of the realm's land (nearer is better) and raise a work there. */
/** Religious units: challenge a rival's unit, spread to a city next to it, or walk toward the nearest city not of our faith. */
function orderReligious(state: GameState, p: PlayerState, u: Unit, uo: UnitOrder, claims: Set<number>) {
  const ch = religiousChoices(state, u);
  if (ch.debate.length) { uo.debate = ch.debate[0]; return; }
  const near = ch.spread.find(id => !claims.has(id)) ?? ch.spread[0];
  if (near !== undefined) { uo.spread = near; claims.add(near); return; }
  const grid = gridOf(state);
  const target = Object.values(state.cities).filter(c => c.faith !== p.id && p.explored[c.tile] && !state.players[c.owner]?.wild && state.players[c.faith ?? -1]?.faith?.holy !== c.id && !claims.has(c.id))
    .sort((a, b) => grid.distance(u.tile, a.tile) - grid.distance(u.tile, b.tile) || a.id - b.id)[0];
  if (!target) return;
  claims.add(target.id);
  const spot = grid.neighbors(target.tile).filter(t => !isWater(state, t) && !cityAt(state, t) && (!unitAt(state, t) || unitAt(state, t)!.id === u.id)).sort((a, b) => grid.distance(u.tile, a) - grid.distance(u.tile, b) || a - b)[0];
  if (spot !== undefined && spot !== u.tile) uo.path = pathTo(state, u, spot, p.id, true);
}

function orderWorker(state: GameState, p: PlayerState, u: Unit, uo: UnitOrder, claims: Set<number>) {
  if (u.working && u.working.tile === u.tile) return;
  const grid = gridOf(state);
  const res = (r: Record<string, number>) => Object.entries(r).every(([k, n]) => (p.resources[k] ?? 0) >= n);
  let best: { work: string; tile: number; score: number } | undefined;
  for (const c of citiesOf(state, p.id)) {
    const b = bestWork(state, p, c, false, res, claims);
    if (!b) continue;
    const [, work, t] = b.build.split(':'), tile = Number(t);
    const score = b.score - grid.distance(u.tile, tile) * 0.15;
    if (!best || score > best.score) best = { work, tile, score };
  }
  // Roads: join each city to the capital (for its Gold and quicker moves), then lay railroads along the way
  if (civRoadsOn(state)) {
    const cities = citiesOf(state, p.id), cap = cities.find(c => c.capital), terr = territory(state);
    const linked = new Set(connectedCities(state, p.id).map(c => c.id));
    const pass = (t: number) => !isWater(state, t) && (landCity(state, t, terr)?.owner ?? p.id) === p.id;
    if (cap) for (const c of cities) {
      if (c.capital) continue;
      const route = grid.path(cap.tile, c.tile, pass);
      if (!route) continue;
      for (const kind of ['road', 'rail'] as const) {
        if (kind === 'road' && linked.has(c.id)) continue;
        const gain = kind === 'road' ? 0.8 + 0.15 * connectionGold(c) : 0.5;
        for (const t of route) {
          if (claims.has(t) || cityAt(state, t) || (state.roads?.[t] ?? 0) >= (kind === 'road' ? 1 : 2)) continue;
          if (kind === 'rail' && (state.roads?.[t] ?? 0) < 1) continue;
          const score = gain - grid.distance(u.tile, t) * 0.15;
          if (!best || score > best.score) best = { work: kind, tile: t, score };
        }
      }
    }
    if (best && (best.work === 'road' || best.work === 'rail') && best.tile === u.tile && roadProblem(state, u, best.work)) best = undefined;
  }
  if (!best) return;
  claims.add(best.tile);
  if (best.tile === u.tile) { uo.work = best.work; return; }
  const path = pathTo(state, u, best.tile, p.id, true);
  if (path.length) uo.path = path;
}

/** Social policies: adopt the best affordable policy, finishing open branches before opening new ones. */
function choosePolicy(state: GameState, p: PlayerState): string | undefined {
  const pc = state.content.policies!;
  const mine = p.policies ?? [];
  const val = (eff: string) => state.content.effects[eff]?.cost ?? 1;
  let best: string | undefined, bs = -Infinity;
  for (const b of Object.values(pc.branches).sort((a, c) => a.id.localeCompare(c.id))) {
    if (!mine.includes(`branch:${b.id}`)) {
      if (policyProblem(state, p, `branch:${b.id}`)) continue;
      // a new branch: its opening, and what lies inside it
      const sc = val(b.opener) + b.policies.reduce((s, x) => s + val(pc.policies[x].effect), 0) / b.policies.length * 0.5 - mine.filter(x => x.startsWith('branch:')).length * 0.8;
      if (sc > bs) { bs = sc; best = `branch:${b.id}`; }
      continue;
    }
    const left = b.policies.filter(x => !mine.includes(x)).length;
    for (const id of b.policies) {
      if (policyProblem(state, p, id)) continue;
      // the last policies of a branch bring its crown
      const sc = val(pc.policies[id].effect) + (left === 1 ? val(b.crown) : 1 / left);
      if (sc > bs) { bs = sc; best = id; }
    }
  }
  return best;
}

/** Governments: the open government with the most slots (then the best bonus), and the strongest cards that fit. */
function chooseGovernment(state: GameState, p: PlayerState): { id?: string; cards: string[] } | undefined {
  const gc = state.content.governments!;
  const val = (eff: string) => state.content.effects[eff]?.cost ?? 1;
  const total = (id: string) => Object.values(gc.governments[id].slots).reduce((s, x) => s + x, 0);
  const score = (id: string) => total(id) * 3 + val(gc.governments[id].effect);
  let gov = p.government;
  for (const id of Object.keys(gc.governments).sort()) if (!governmentProblem(state, p, id) && (!gov || score(id) > score(gov) + 0.5)) gov = id;
  if (!gov) return undefined;
  // strongest first; fitCards keeps each that still fits
  const wish = Object.keys(gc.cards).filter(c => !cardProblem(state, { ...p, government: gov }, c)).sort((a, b) => val(gc.cards[b].effect) - val(gc.cards[a].effect) || a.localeCompare(b));
  const cards = fitCards(state, p, wish, gov);
  const same = gov === p.government && cards.length === (p.cards ?? []).length && cards.every(c => p.cards!.includes(c));
  if (same) return undefined;
  void slotsOf;
  return { ...(gov !== p.government ? { id: gov } : {}), cards };
}

/** Civics: the stronger option, and the one that leans further the way the realm already leans (toward a pole's effects). */
function chooseCivic(state: GameState, p: PlayerState, c: CivicDef): 0 | 1 {
  const axes = p.civics?.axes ?? [];
  const sc = (k: 0 | 1) => (state.content.effects[c.options[k].effect]?.cost ?? 1) + c.options[k].shifts.reduce((s, x) => s + (Math.sign(axes[x.axis] ?? 0) === Math.sign(x.amount) ? 0.6 * Math.abs(x.amount) : 0), 0);
  return sc(1) > sc(0) ? 1 : 0;
}

/** Food a building adds to the limit (granaries and passive harvests). */
function buildingFood(state: GameState, id: string): number {
  const b = state.content.buildings[id];
  let f = b.produces.food ?? 0;
  for (const e of b.effects) { const a = state.content.effects[e]?.action; if (a?.kind === 'harvest' && state.content.effects[e].trigger === 'passive') f += a.amount; }
  return f;
}

/**
 * Pick the realm's single ponder topic using only what the player knows. Sticks with a topic that
 * has progress; otherwise prefers stored progress, then cheap broad topics.
 */
/** Pick a spell to cast this turn, and where. */
function chooseCast(state: GameState, p: PlayerState, enemies: Unit[], myCities: City[], vis: Set<number>): SpellCast | undefined {
  const grid = gridOf(state);
  const near = (t: number, d: number) => myCities.some(c => grid.distance(c.tile, t) <= d);
  const ready = knownSpells(state, p).map(id => state.content.spells![id]).sort((a, b) => b.tier - a.tier || a.id.localeCompare(b.id));
  for (const sp of ready) {
    let tile: number | undefined;
    const threats = enemies.filter(e => vis.has(e.tile)).sort((a, b) => Number(near(b.tile, 3)) - Number(near(a.tile, 3)) || a.id - b.id);
    switch (sp.target) {
      case 'foeUnit': tile = threats[0]?.tile; break;
      case 'ownUnit': tile = unitsOf(state, p.id).find(u => (sp.action.kind !== 'shiftFaces' || u.attack.length > 0) && threats.some(e => grid.distance(e.tile, u.tile) <= 2))?.tile; break;
      case 'army': if (!threats.some(e => near(e.tile, 4))) continue; break;
      case 'tile': {
        if (sp.action.kind === 'razeTerrain') {
          // land a unit of ours fights better on, under it, with a foe about
          const to = sp.action.to;
          tile = unitsOf(state, p.id).find(u => state.terrain[u.tile] !== to && state.content.units[u.type].effects.some(e => state.content.effects[e]?.conditions.some(c => c.kind === 'terrain' && c.terrain === to)) && threats.some(e => grid.distance(e.tile, u.tile) <= 2))?.tile;
          break;
        }
        if (sp.action.kind === 'spoilFood') {
          // the Food a foe's city lives on
          const terr = territory(state);
          tile = [...terr.keys()].find(t => p.explored[t] && state.foodDeposits[t] > 0 && terr[t] >= 0 && atWar(state, p.id, state.cities[terr[t]].owner) && state.cities[terr[t]].owner !== p.id);
          if (tile === undefined) continue;
          break;
        }
        if (sp.action.kind !== 'summon') continue;
        if (sp.land) {
          // a unit for good, on a free forest: by a threatened city, else near home; not one it cannot feed
          if (foodOn(state) && sp.action.unit && foodSpare(state, p.id) < typeFood(state, sp.action.unit)) continue;
          const by = threats.find(e => near(e.tile, 4))?.tile ?? myCities[0]?.tile;
          if (by === undefined) continue;
          tile = grid.within(by, 6).filter(t => !castProblem(state, p, { spell: sp.id, tile: t }, vis)).sort((a, b) => grid.distance(a, by) - grid.distance(b, by) || a - b)[0];
          break;
        }
        const t = threats.find(e => near(e.tile, 3));
        if (!t) continue;
        tile = myCities.sort((a, b) => grid.distance(a.tile, t.tile) - grid.distance(b.tile, t.tile))[0]?.tile;
        break;
      }
      case 'foeCity': tile = Object.values(state.cities).find(c => c.owner !== p.id && vis.has(c.tile) && atWar(state, p.id, c.owner))?.tile; break;
      case 'ownCity': {
        // the city a foe stands closest to, unless this spell guards it already
        const risk = (c: typeof myCities[number]) => Math.min(...threats.map(e => grid.distance(c.tile, e.tile)));
        tile = myCities.filter(c => risk(c) <= 3 && !c.wards?.some(w => w.name === sp.name)).sort((a, b) => risk(a) - risk(b) || a.id - b.id)[0]?.tile;
        break;
      }
      case 'realm': if (sp.action.kind === 'cityWard' && !threats.some(e => near(e.tile, 3))) continue; if ((sp.action.kind === 'blessAll' || sp.action.kind === 'curseFoes') && !threats.length) continue; if (sp.treeCost && sp.action.kind === 'harvest' && foodSpare(state, p.id) > 1) continue; break;
    }
    const cast: SpellCast = { spell: sp.id, ...(tile !== undefined ? { tile } : {}) };
    if (!castProblem(state, p, cast, vis)) return cast;
  }
  return undefined;
}

/** Science: keep the goal while it holds; otherwise aim at what is worth most for the research it takes. */
/** What this AI realm aims at, when the Science or Culture victories are in play: one of them, or a balanced game. Fixed per realm. */
export function aimOf(state: GameState, p: PlayerState): 'science' | 'culture' | 'religion' | 'balanced' {
  const aims: ('science' | 'culture' | 'religion' | 'balanced')[] = ['balanced'];
  if (winOn(state, 'winScience')) aims.push('science');
  if (winOn(state, 'winCulture') && policiesOn(state)) aims.push('culture');
  // Religion victory: faith buildings weigh more
  if (winOn(state, 'winReligion') && religionOn(state)) aims.push('religion');
  if (aims.length === 1) return 'balanced';
  return aims[(((state.seed >>> 0) % 7) + p.id) % aims.length];
}
/** Civ 5 buildings: what a building's numbers are worth to the AI (0 for generated buildings). */
function civBuildScore(f: BuildingDef['civ'], size: number, aim: string): number {
  if (!f) return 0;
  const sci = (f.sci ?? 0) * 1.5 + (f.sciPerPop ?? 0) * size * 1.5 + (f.sciPct ?? 0) / 15;
  return (f.prod ?? 0) * 1.3 + (f.prodPct ?? 0) / 10 + sci * (aim === 'science' ? 1.6 : 1) + (f.goldPct ?? 0) / 20 + (f.faith ?? 0) * (aim === 'religion' ? 2 : 0.6)
    + Math.min(size, f.happy ?? 0) * 0.6 + (f.defense ?? 0) / 4 + (f.keep ?? 0) / 20;
}
/** Bot personalities: how much this realm likes a unit (its taste, its favourite tree's units, a warlord's soldiers). */
function personaUnit(state: GameState, persona: Persona, u: UnitTypeDef): number {
  const fromLane = persona.lane !== undefined && Object.values(state.content.knowledge).some(k => k.unlocks.unit === u.id && laneOf(k) === persona.lane);
  return persona.taste(u.id) * (fromLane ? 1.25 : 1) * (persona.style === 'warlord' ? 1.1 : 1);
}
/** Bot personalities: a building's score for this realm (its taste, its favourite tree's power, its leaning). */
function personaBuilding(state: GameState, persona: Persona, b: BuildingDef, score: number): number {
  const lanePow = persona.lane !== undefined ? lanePowerOf(state, persona.lane, b.effects, b.ponderPower) : 0;
  const research = b.ponderPower + b.effects.reduce((s, e) => s + (state.content.effects[e]?.action.kind === 'treePower' ? 1 : 0), 0);
  return score * persona.taste(b.id) + lanePow * 2.5
    + (persona.style === 'builder' ? 1.5 + (b.wonder ? 3 : 0) : 0)
    + (persona.style === 'scholar' ? research * 1.5 : 0);
}
function chooseResearch(state: GameState, p: PlayerState, rng: Rng, persona?: Persona): string | undefined {
  const cur = p.research?.target;
  if (cur && researchPath(state, p, cur)) return undefined;
  const c = state.content;
  const worth = (id: string) => {
    if (id.startsWith('tech:')) return 2.2;
    const k = c.knowledge[id];
    if (k.unlocks.unit) { const u = c.units[k.unlocks.unit]; return 2 + unitValue(u) / 6 + (u.domain === 'water' ? -0.8 : 0); }
    if (k.unlocks.resource) return 3;
    if (k.unlocks.policy) return 2.2;
    if (k.unlocks.building) return winsMatch(state, c.buildings[k.unlocks.building]) ? 6 : c.buildings[k.unlocks.building].wonder ? 3.4 : 2.4;
    if (k.unlocks.spell) return 2.6;
    if (k.unlocks.work) return 2.4;
    return 1.6;
  };
  let best: string | undefined, bs = -1;
  const scienceAim = aimOf(state, p) === 'science' && state.turn > 30;
  for (const id of [...Object.keys(c.knowledge).filter(id => !p.known.includes(id) || c.knowledge[id].repeatableUnit), ...refinements(state, p)]) {
    const path = researchPath(state, p, id);
    if (!path) continue;
    const cost = path.reduce((s, x) => s + researchCost(state, p, x), 0);
    // a realm aiming at Science wants discoveries, not refinements (they don't count)
    const sc = (scienceAim && id.startsWith('tech:') ? 0.3 : worth(id)) / Math.sqrt(cost) * (0.85 + rng.next() * 0.3) * (persona ? personaResearch(state, persona, id) : 1);
    if (sc > bs) { bs = sc; best = id; }
  }
  return best;
}

/** Bot personalities: how much this realm wants a discovery (its taste, its favourite tree, its leaning). */
function personaResearch(state: GameState, persona: Persona, id: string): number {
  const k = state.content.knowledge[id];
  if (!k) return persona.taste(id);
  const lean = persona.style === 'warlord' ? (k.unlocks.unit ? 1.4 : 1)
    : persona.style === 'builder' ? (k.unlocks.building || k.unlocks.work ? 1.4 : 1)
    : persona.style === 'expander' ? (k.unlocks.resource || k.unlocks.work ? 1.3 : 1)
    : (k.unlocks.unit && state.content.units[k.unlocks.unit]?.ponderPower > 0) || (k.unlocks.building && state.content.buildings[k.unlocks.building]?.ponderPower > 0) ? 1.4 : 1;
  return persona.taste(id) * lean * (persona.lane !== undefined && laneOf(k) === persona.lane ? 1.4 : 1);
}
function choosePonder(state: GameState, p: PlayerState, rng: Rng): Topic {
  const cur = p.ponderTopic;
  if (cur && p.ponder[cur] && !p.barren.includes(cur) && canPonder(state, p, cur)) return cur;
  const opts: { t: Topic; w: number }[] = [];
  const territoryTerrains = new Set<string>();
  const grid = gridOf(state);
  for (const c of citiesOf(state, p.id)) for (const t of grid.within(c.tile, c.radius + 2)) territoryTerrains.add(state.terrain[t]);
  for (const t of TERRAINS) opts.push({ t: `terrain:${t}`, w: territoryTerrains.has(t) ? (p.known.length < 4 ? 3 : 1.2) : 0.4 });
  for (const k of p.known) opts.push({ t: `knowledge:${k}`, w: 1.6 });
  if (spellsOn(state)) for (const sp of knownSpells(state, p)) opts.push({ t: `spell:${sp}`, w: 0.3 });
  for (const ut of p.seenUnitTypes) {
    const enemyHas = Object.values(state.units).some(u => u.type === ut && u.owner !== p.id);
    opts.push({ t: `unit:${ut}`, w: enemyHas ? 2.2 : 0.6 });
  }
  if (currentLane() !== 'knowledge') for (const b of new Set(Object.values(state.cities).filter(c => c.owner === p.id).flatMap(c => c.buildings))) opts.push({ t: `building:${b}`, w: 0.5 });
  const valid = opts.filter(o => !p.barren.includes(o.t) && canPonder(state, p, o.t) && topicUseful(state, p, o.t));
  // stored progress is worth a lot: it's already paid for
  return rng.weighted(valid, o => o.w * (1 + Math.min(4, (p.ponder[o.t]?.progress ?? 0) / 4)))?.t ?? defaultTopic(state, p);
}

function chooseMilitaryTarget(state: GameState, p: PlayerState, u: Unit, enemies: Unit[], enemyCities: City[], militaryCount: number, myCities: City[], taken: Set<number>, leaders = new Set<number>()): number | undefined {
  const grid = gridOf(state);
  const comp = landmasses(state);
  const reachable = (t: number) => u.domain === 'amphibious' || comp[t] === comp[u.tile];
  // 1. defend: enemy near one of our cities
  for (const c of myCities) {
    const threat = enemies.filter(e => e.domain !== 'water' && grid.distance(e.tile, c.tile) <= 3 && reachable(e.tile)).sort((a, b) => grid.distance(a.tile, c.tile) - grid.distance(b.tile, c.tile))[0];
    if (threat && grid.distance(u.tile, c.tile) <= 6 && reachable(c.tile)) {
      const pw = winProb(u.attack.map(f => f.value), perceivedDie(p, threat, 'defense'), false);
      if (pw >= 0.45) return threat.tile;
      if (!unitAt(state, c.tile) || unitAt(state, c.tile)!.id === u.id) return c.tile; // garrison
    }
  }
  const attackPhase = militaryCount >= 3 || state.turn > 22 || leaders.size > 0;
  // 1b. Ruins: search one close by
  if (state.ruins?.length && u.domain !== 'water') {
    const r = state.ruins.filter(t => p.explored[t] && !taken.has(t) && reachable(t) && !unitAt(state, t) && grid.distance(u.tile, t) <= 4).sort((a, b) => grid.distance(u.tile, a) - grid.distance(u.tile, b) || a - b)[0];
    if (r !== undefined) return r;
  }
  // 2. attack known enemy cities (capitals first)
  const cities = enemyCities.filter(c => reachable(c.tile));
  if (attackPhase && cities.length) {
    // Wonder victory: the city raising the winning wonder comes first of all
    const racing = new Set(wonderBuilders(state).map(b => b.city.id));
    const sorted = [...cities].sort((a, b) => (Number(racing.has(b.id)) - Number(racing.has(a.id))) * 20 + (Number(leaders.has(b.owner)) - Number(leaders.has(a.owner))) * 10 + (Number(b.capital) - Number(a.capital)) * 6 + (grid.distance(u.tile, a.tile) - grid.distance(u.tile, b.tile)) * 0.3);
    return sorted[0].tile;
  }
  // 3. hit weak visible enemies
  const prey = enemies.filter(e => e.domain !== 'water' && reachable(e.tile) && grid.distance(e.tile, u.tile) <= 4 && winProb(u.attack.map(f => f.value), perceivedDie(p, e, 'defense'), false) >= 0.55);
  if (prey.length) return prey.sort((a, b) => grid.distance(a.tile, u.tile) - grid.distance(b.tile, u.tile))[0].tile;
  // 4. explore toward unexplored land (spread units out)
  let best: number | undefined, bs = 1e9;
  for (let t = 0; t < grid.size; t++) {
    if (p.explored[t] || isWater(state, t) || taken.has(t) || !reachable(t)) continue;
    const d = grid.distance(u.tile, t);
    if (d < bs) { bs = d; best = t; }
  }
  if (best === undefined) {
    // unexplored water edges still teach us the coast
    for (let t = 0; t < grid.size; t++) {
      if (p.explored[t] || taken.has(t)) continue;
      const near = grid.neighbors(t).find(n => !isWater(state, n) && reachable(n));
      if (near === undefined) continue;
      const d = grid.distance(u.tile, near);
      if (d < bs) { bs = d; best = near; }
    }
  }
  if (best !== undefined && (attackPhase || militaryCount > 1)) return best;
  // 5. otherwise guard the capital area
  const home = myCities.find(c => c.capital) ?? myCities[0];
  if (home && grid.distance(u.tile, home.tile) > 2 && reachable(home.tile)) return home.tile;
  return undefined;
}

export { territory };

// ---------------------------------------------------------------- diplomacy

/** A rough measure of a realm's might: its army and its cities. */
function might(state: GameState, pid: number): number {
  const units = unitsOf(state, pid).filter(u => u.type !== state.content.settler && u.expires === undefined);
  return units.reduce((s, u) => s + dieMean(u.attack) + dieMean(u.defense), 0) / 4 + citiesOf(state, pid).length * 2;
}

/** What this realm wants of a resource: needed by something it can build and running low = valuable. */
function resourceWorth(state: GameState, p: PlayerState, r: string): number {
  const held = p.resources[r] ?? 0;
  const needed = Object.values(state.content.units).some(u => canBuildUnit(state, p, u.id) && (u.resources[r] ?? 0) > 0)
    || Object.values(state.content.buildings).some(b => canBuildBuilding(state, p, b.id) && (b.resources[r] ?? 0) > 0);
  if (!needed) return 0.3;
  return held < 6 ? 1.6 : held < 15 ? 1 : 0.5;
}
const loreWorth = (state: GameState, id: string) => 3 + state.content.knowledge[id].tier * 3;

function termsWorth(state: GameState, p: PlayerState, t: DealTerms, receiving: boolean, rivalStronger: boolean): number {
  let v = 0;
  for (const [r, n] of Object.entries(t.resources ?? {})) v += n * (receiving ? resourceWorth(state, p, r) : Math.max(0.6, resourceWorth(state, p, r)));
  for (const k of t.knowledge ?? []) v += loreWorth(state, k) * (receiving ? 1 : rivalStronger ? 1.6 : 1);
  return v;
}

/** How much this realm wants peace with that one (negative: it would rather fight). */
function peaceWorth(state: GameState, pid: number, other: number, losing: boolean): number {
  const me = might(state, pid), them = might(state, other);
  const late = state.turn > 120 ? 3 : 0; // late in a match, realms grow impatient for an end
  if (losing) return 8 - late;
  if (them > me * 1.25) return 5 - late;
  if (me > them) return -4 - late; // a stronger realm would rather press on
  return -1 - late;
}

/** Civ 5 agreements: the gold this realm puts by for a research agreement with a realm that could sign one (0: none). */
function savingForAgreement(state: GameState, p: PlayerState): number {
  if (!civPactsOn(state) || !goldOn(state)) return 0;
  const q = state.players.find(q => q.alive && !q.minor && !q.wild && q.id !== p.id && !pactBetween(state, p.id, q.id, 'research') && (pactProblem(state, p, q, 'research', 10) ?? '').includes('gold'));
  return q ? researchAgreementCost(state, p.id, q.id) + 40 : 0;
}
/** How much this realm wants a Civ 5 agreement with that one (negative: it would rather not). */
function pactWorth(state: GameState, p: PlayerState, other: number, kind: PactKind): number {
  const me = might(state, p.id), them = might(state, other);
  if (kind === 'research') return (p.gold ?? 0) >= researchAgreementCost(state, p.id, other) + 40 ? 4 : -2;
  if (kind === 'borders') return me > them * 1.5 ? -3 : 2; // a realm eyeing the other's land keeps its own counsel
  if (kind === 'alliance' && casusBelli(state, p.id, other)) return -9; // Grievances: no alliance with whoever wronged it
  // a defensive pact: worth it against a foe both are at war with, or beside a stronger friend
  const sharedFoe = state.players.some(q => q.alive && !q.minor && !q.wild && q.id !== p.id && q.id !== other && atWar(state, p.id, q.id) && atWar(state, other, q.id) && might(state, q.id) > me * 0.8);
  return sharedFoe || them > me * 1.3 ? 3 : -1;
}

function diplomacy(state: GameState, p: PlayerState, losing: boolean): DiploOrder[] {
  const out: DiploOrder[] = [];
  // answer every offer
  for (const d of state.deals ?? []) {
    if (d.to !== p.id || d.made >= state.turn) continue;
    if (dealProblem(state, d)) { out.push({ kind: 'decline', deal: d.id }); continue; }
    const stronger = might(state, d.from) > might(state, p.id);
    let v = termsWorth(state, p, d.give, true, stronger) - termsWorth(state, p, d.take, false, stronger);
    if (d.peace) v += casusBelli(state, p.id, d.from) ? -99 : peaceWorth(state, p.id, d.from, losing); // Grievances: no peace with whoever wronged it
    if (d.pact) v += pactWorth(state, p, d.from, d.pact);
    out.push(v >= 0 ? { kind: 'accept', deal: d.id } : { kind: 'decline', deal: d.id });
  }
  // make at most one new offer per rival, every few turns
  const mine = new Set(knownResources(state, p));
  for (const rival of state.players) {
    if (rival.id === p.id || !rival.alive || rival.minor || (state.turn + p.id + rival.id) % 6 !== 0) continue;
    if ((state.deals ?? []).some(d => d.from === p.id && d.to === rival.id)) continue;
    const stronger = might(state, rival.id) > might(state, p.id);
    const offer: Extract<DiploOrder, { kind: 'offer' }> = { kind: 'offer', to: rival.id, give: {}, take: {} };
    if (diploOn(state, 'peace') && atWar(state, p.id, rival.id) && peaceWorth(state, p.id, rival.id, losing) >= 5) offer.peace = 10;
    if (diploOn(state, 'trade')) {
      const shared = knownResources(state, rival).filter(r => mine.has(r));
      const want = shared.filter(r => resourceWorth(state, p, r) >= 1.6).sort()[0];
      const spare = shared.filter(r => r !== want && (p.resources[r] ?? 0) >= 15).sort((a, b) => (p.resources[b] ?? 0) - (p.resources[a] ?? 0) || a.localeCompare(b))[0];
      if (want && spare) { offer.give = { resources: { [spare]: 6 } }; offer.take = { resources: { [want]: 5 } }; }
    }
    if (diploOn(state, 'lore') && !offer.peace && !offer.take?.resources && !stronger) {
      const theirs = rival.known.filter(k => !p.known.includes(k)).sort((a, b) => loreWorth(state, b) - loreWorth(state, a) || a.localeCompare(b));
      const ours = p.known.filter(k => !rival.known.includes(k)).sort((a, b) => loreWorth(state, a) - loreWorth(state, b) || a.localeCompare(b));
      const ask = theirs.find(k => ours.some(o => loreWorth(state, o) >= loreWorth(state, k)));
      const give = ask && ours.find(o => loreWorth(state, o) >= loreWorth(state, ask));
      if (ask && give) { offer.give = { knowledge: [give] }; offer.take = { knowledge: [ask] }; }
    }
    // Civ 5 agreements: a research agreement whenever it can be paid for, a defensive pact against a shared foe, open borders now and then
    // (at war, the agreement comes with a peace when the two together are worth it)
    if (civPactsOn(state) && !offer.give?.resources && !offer.give?.knowledge) {
      const war = atWar(state, p.id, rival.id);
      const calm = war ? (diploOn(state, 'peace') ? peaceWorth(state, p.id, rival.id, losing) : -99) : 0;
      const pact = PACT_KINDS.filter(k => k !== 'borders' || (state.turn + p.id) % 12 < 6).find(k => !pactProblem(state, p, rival, k, war ? 10 : undefined) && pactWorth(state, p, rival.id, k) + Math.min(0, calm) > 0);
      if (pact) { offer.pact = pact; if (war) offer.peace = 10; }
    }
    // Alliances: with a realm at peace, against a shared foe or beside a stronger friend
    if (alliancesOn(state) && !offer.pact && !offer.give?.resources && !offer.give?.knowledge && !atWar(state, p.id, rival.id) && !pactProblem(state, p, rival, 'alliance') && pactWorth(state, p, rival.id, 'alliance') > 0) offer.pact = 'alliance';
    if (offer.peace || offer.pact || offer.give?.resources || offer.give?.knowledge) out.push(offer);
  }
  return out;
}

/** Governors: spend titles (appoint in a fixed order, then promote), and send idle governors to the biggest cities without one. */
const AI_GOVERNORS: GovernorId[] = ['builder', 'tutor', 'treasurer', 'warden', 'steward', 'envoy', 'abbot'];
function chooseGovernors(state: GameState, p: PlayerState): NonNullable<Orders['governors']> {
  const out: NonNullable<Orders['governors']> = [];
  let free = freeTitles(state, p);
  const gs = p.governors ?? {};
  const have = AI_GOVERNORS.filter(id => gs[id]);
  for (const id of AI_GOVERNORS) { if (!free) break; if (!gs[id]) { out.push({ appoint: id }); have.push(id); free--; } }
  for (const id of AI_GOVERNORS) { while (free && gs[id] && (gs[id]!.rank + out.filter(o => o.promote === id).length) < GOVERNOR_MAX_RANK) { out.push({ promote: id }); free--; } }
  const taken = new Set(have.map(id => gs[id]?.city).filter((c): c is number => c !== undefined));
  const cities = citiesOf(state, p.id).filter(c => !taken.has(c.id)).sort((a, b) => Number(b.capital) - Number(a.capital) || (b.size ?? 1) - (a.size ?? 1) || a.id - b.id);
  for (const id of have) if (gs[id]?.city === undefined || state.cities[gs[id]!.city!]?.owner !== p.id) { const c = cities.shift(); if (c) out.push({ assign: { id, city: c.id } }); }
  return out;
}

/** Envoys: each free envoy goes where it wins the most: a first envoy (a friend), the 3rd and 6th, or the lead (suzerain). */
function chooseEnvoys(state: GameState, p: PlayerState): number[] {
  const out: number[] = [];
  const mine = new Map<number, number>();
  for (let n = freeEnvoys(state, p); n > 0; n--) {
    const best = minorsOf(state).filter(m => !envoyProblem(state, p, m.id)).map(m => {
      const have = envoysAt(m, p.id) + (mine.get(m.id) ?? 0), rival = Math.max(0, ...Object.entries(m.minor!.envoys ?? {}).filter(([k]) => Number(k) !== p.id).map(([, v]) => v));
      const lead = have + 1 >= SUZERAIN_AT && have + 1 > rival && !(m.minor!.ally === p.id);
      const score = (have === 0 ? 3 : 0) + (have + 1 === 3 || have + 1 === 6 ? 2 : 0) + (lead ? 3 : 0) + (m.minor!.kind === 'militaristic' ? 0 : 0.5) - have * 0.1;
      return { m, score };
    }).sort((a, b) => b.score - a.score || a.m.id - b.m.id)[0];
    if (!best) break;
    out.push(best.m.id); mine.set(best.m.id, (mine.get(best.m.id) ?? 0) + 1);
  }
  return out;
}
