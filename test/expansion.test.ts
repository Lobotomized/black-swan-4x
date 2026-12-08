// Expansion options: a city cap on settlers, a settler price that grows with your cities, and starting units.
import { describe, expect, it } from 'vitest';
import { createGame, resolveSetup } from '../src/gen/game';
import { generateContent, validateContent } from '../src/gen/content';
import { decideOrders } from '../src/ai/ai';
import { buildBlocker, dealProblem, pactProblem, pactBetween, PACT_TURNS, researchAgreementCost, callAllies, territory, canBuildUnit, citiesOf, foundCity, gridOf, researchCost, researchable, researchPath, resolveTurn, spawnUnit, strategicSlots, unitCost, unitShortfall, unitsOf, wideFactor, happinessOf, happinessProduction, inGoldenAge, goldenNeed, UNHAPPY_CITY, VERY_UNHAPPY, GOLDEN_PRODUCTION, TRADE_COST, TRADE_MIN, TRADE_MAX, routeProduction, routeYield, routeSlots, workerProblem, WORKER_RATE, unitAt, greatRates, greatNeed, faithIncome, faithProblem, faithGift, PANTHEON_COST, FOUND_COST, cityOutput, cityTiles, atWar, victoryConditions, influenceOf, standing, minorGiftKind, minorBonus, congressOpen, congressTier, growthNeed, tileYield, civDamage, maxHp, cityMaxHp, civVs, civPrereqs, civTierCost, civB, ponderBreakdown, refinements, tileGold, civSupply, cityCitizens, grantKnowledge, validPath, embarked, roadProblem, stepCost, connectedCities, clearProblem, borderCulture } from '../src/core/engine';
import { civUnitText, viewFor } from '../src/core/view';
import { PRESETS } from '../src/core/presets';
import { GREAT_KINDS } from '../src/core/types';
import { CITY_CAP_RANGE, SETTLER_GROWTH_RANGE, START_UNITS_RANGE } from '../src/core/types';
import type { GameState } from '../src/core/types';

const two = [{ isAI: false }, { isAI: false }];
/** found an extra city for player 0 on free land away from the others */
function addCity(s: GameState) {
  const g = gridOf(s);
  for (let t = 0; t < g.size; t++) {
    if (s.terrain[t] === 'water' || Object.values(s.cities).some(c => g.distance(c.tile, t) < 4)) continue;
    return foundCity(s, 0, t, false);
  }
  throw new Error('no room');
}

describe('expansion options', () => {
  it('off (the default) leaves no trace', () => {
    const s = createGame({ seed: 7, players: two });
    expect(s.settings.cityCap).toBeUndefined();
    expect(s.settings.settlerGrowth).toBeUndefined();
    expect(s.settings.startUnits).toBeUndefined();
    expect(Object.keys(s.units).filter(id => !s.players[s.units[+id].owner].wild)).toHaveLength(0);
    expect(s.events[0].text).not.toMatch(/cap of|settlers cost|starts with/);
    const c = citiesOf(s, 0)[0];
    addCity(s); addCity(s);
    expect(unitCost(s, c, s.content.settler)).toBe(s.content.units[s.content.settler].cost);
    expect(buildBlocker(s, s.players[0], c, `unit:${s.content.settler}`)).toBeNull();
  });

  it('the city cap stops settlers once a realm holds that many cities', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { cityCap: true }, expansion: { cityCap: 3 } });
    expect(s.settings.cityCap).toBe(3);
    expect(s.events[0].text).toContain('at most 3 cities');
    const c = citiesOf(s, 0)[0], settler = `unit:${s.content.settler}`;
    addCity(s);
    expect(buildBlocker(s, s.players[0], c, settler)).toBeNull();
    addCity(s);
    expect(buildBlocker(s, s.players[0], c, settler)).toMatch(/cap of 3/);
    // other units are still fine, and the other realm is not affected
    expect(buildBlocker(s, s.players[1], citiesOf(s, 1)[0], settler)).toBeNull();
  });

  it('a settler costs more for each city past the first', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { settlerCost: true }, expansion: { settlerGrowth: 50 } });
    const base = s.content.units[s.content.settler].cost, c = citiesOf(s, 0)[0];
    expect(unitCost(s, c, s.content.settler)).toBe(base);
    addCity(s);
    expect(unitCost(s, c, s.content.settler)).toBe(Math.round(base * 1.5));
    addCity(s);
    expect(unitCost(s, c, s.content.settler)).toBe(base * 2);
    expect(s.events[0].text).toContain('settlers cost 50% more');
  });

  it('every realm starts with the same units beside its capital, never a settler', () => {
    const s = createGame({ seed: 7, players: [{ isAI: false }, { isAI: true }, { isAI: true }], mechanics: { startUnits: true }, expansion: { startUnits: 3 } });
    const kinds = s.players.filter(p => !p.wild).map(p => unitsOf(s, p.id).map(u => u.type).sort().join());
    expect(unitsOf(s, 0)).toHaveLength(3);
    expect(new Set(kinds).size).toBe(1);
    expect(kinds[0]).not.toContain(s.content.settler);
    const g = gridOf(s);
    for (const p of [0, 1, 2]) for (const u of unitsOf(s, p)) expect(g.distance(u.tile, citiesOf(s, p)[0].tile)).toBeLessThanOrEqual(2);
    expect(s.events[0].text).toContain('every realm starts with');
    // the same seed gives the same units
    const again = createGame({ seed: 7, players: [{ isAI: false }, { isAI: true }, { isAI: true }], mechanics: { startUnits: true }, expansion: { startUnits: 3 } });
    expect(unitsOf(again, 0).map(u => [u.type, u.tile])).toEqual(unitsOf(s, 0).map(u => [u.type, u.tile]));
  });

  it('Random rolls the numbers within their ranges, and leaves the earlier rolls alone', () => {
    for (let seed = 1; seed < 30; seed++) {
      const r = resolveSetup({ seed, expansion: { cityCap: 'random', settlerGrowth: 'random', startUnits: 'random' } });
      expect(r.expansion.cityCap).toBeGreaterThanOrEqual(CITY_CAP_RANGE[0]); expect(r.expansion.cityCap).toBeLessThanOrEqual(CITY_CAP_RANGE[1]);
      expect(r.expansion.settlerGrowth).toBeGreaterThanOrEqual(SETTLER_GROWTH_RANGE[0]); expect(r.expansion.settlerGrowth).toBeLessThanOrEqual(SETTLER_GROWTH_RANGE[1]);
      expect(r.expansion.startUnits).toBeGreaterThanOrEqual(START_UNITS_RANGE[0]); expect(r.expansion.startUnits).toBeLessThanOrEqual(START_UNITS_RANGE[1]);
      const plain = resolveSetup({ seed, mapSize: 'random', food: 'random' });
      const both = resolveSetup({ seed, mapSize: 'random', food: 'random', expansion: { cityCap: 'random' } });
      expect([both.mapSize, both.food]).toEqual([plain.mapSize, plain.food]);
    }
  });

  it('a settler in production is dropped once the cap is reached', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { cityCap: true }, expansion: { cityCap: 2 } });
    const c = citiesOf(s, 0)[0];
    c.build = `unit:${s.content.settler}`;
    addCity(s);
    resolveTurn(s, [{ player: 0, units: [], cities: [], ponder: '' }, { player: 1, units: [], cities: [], ponder: '' }]);
    expect(c.build).toBeNull();
    expect(unitsOf(s, 0).filter(u => u.type === s.content.settler)).toHaveLength(0);
  });
});

describe('basic units', () => {
  it('off: only the settler is buildable without a discovery', () => {
    const s = createGame({ seed: 7, players: two });
    expect(s.settings.basicUnits).toBeUndefined();
    const fighters = Object.values(s.content.units).filter(u => !u.canFound && !u.monster);
    expect(fighters.some(u => canBuildUnit(s, s.players[0], u.id))).toBe(false);
  });
  it('on: the chosen kinds are buildable by every realm from turn 1', () => {
    const s = createGame({ seed: 7, players: [{ isAI: false }, { isAI: true }, { isAI: true }], mechanics: { basicUnits: true }, expansion: { basicUnits: 2 } });
    const ids = s.settings.basicUnits!;
    expect(ids.length).toBeGreaterThanOrEqual(1);
    expect(ids.length).toBeLessThanOrEqual(2);
    const low = Math.min(...Object.values(s.content.units).filter(u => !u.monster && !u.canFound && !u.support && u.domain !== 'water').map(u => u.tier));
    for (const id of ids) {
      const u = s.content.units[id];
      expect(u.canFound || u.monster || u.support || u.domain === 'water').toBeFalsy();
      expect(u.tier).toBe(low);
      for (const p of [0, 1, 2]) {
        expect(s.players[p].known).toHaveLength(0);
        expect(canBuildUnit(s, s.players[p], id)).toBe(true);
        expect(buildBlocker(s, s.players[p], citiesOf(s, p)[0], `unit:${id}`)).toBeNull();
      }
    }
    expect(s.events[0].text).toContain('without a discovery');
    // the AI builds them
    for (let i = 0; i < 25 && s.winner === null; i++) resolveTurn(s, [0, 1, 2].filter(p => s.players[p].alive).map(p => decideOrders(s, p)));
    expect(Object.values(s.units).some(u => u.owner !== 0 && ids.includes(u.type))).toBe(true);
  });
});

describe('wide realms learn slower', () => {
  it('off: costs ignore the number of cities', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { openTree: true, science: true } });
    const k = Object.values(s.content.knowledge).find(x => x.tier === 1 && !x.tree)!;
    const before = researchCost(s, s.players[0], k.id);
    addCity(s); addCity(s);
    expect(researchCost(s, s.players[0], k.id)).toBe(before);
    expect(s.settings.wideCost).toBeUndefined();
  });
  it('on: each city past the first adds the share to research and to pondering', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { openTree: true, science: true, wideCost: true }, expansion: { wideCost: 10 } });
    const k = Object.values(s.content.knowledge).find(x => x.tier === 2 && !x.tree)!;
    const one = researchCost(s, s.players[0], k.id);
    addCity(s); addCity(s);
    expect(researchCost(s, s.players[0], k.id)).toBe(Math.round(one * 1.2));
    expect(wideFactor(s, 0)).toBeCloseTo(1.2);
    expect(wideFactor(s, 1)).toBe(1);
    expect(s.events[0].text).toContain('10% more for every city');
  });
});

describe('start with a settler', () => {
  it('realms start with a settler and no city, then the first city founded is the capital', () => {
    const s = createGame({ seed: 7, players: [{ isAI: true }, { isAI: true }, { isAI: true }], mechanics: { settlerStart: true, startUnits: true }, expansion: { startUnits: 1 } });
    expect(Object.keys(s.cities)).toHaveLength(0);
    for (const p of [0, 1, 2]) {
      expect(s.players[p].settling).toBe(true);
      expect(unitsOf(s, p).filter(u => u.type === s.content.settler)).toHaveLength(1);
      expect(unitsOf(s, p)).toHaveLength(2);
    }
    expect(s.events[0].text).toContain('starts with a settler');
    resolveTurn(s, [0, 1, 2].map(p => decideOrders(s, p)));
    for (const p of [0, 1, 2]) {
      const cs = citiesOf(s, p);
      expect(cs).toHaveLength(1);
      expect(cs[0].capital).toBe(true);
      expect(s.players[p].settling).toBeUndefined();
    }
  });
  it('a realm that has not founded yet survives, unless it loses its settler', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { settlerStart: true, winConquest: false, winScore: true } });
    const none = (p: number) => ({ player: p, units: [], cities: [], ponder: '' });
    resolveTurn(s, [none(0), none(1)]);
    expect(s.players[0].alive).toBe(true);
    expect(s.winner).toBeNull();
    for (const u of unitsOf(s, 0)) delete s.units[u.id];
    resolveTurn(s, [none(0), none(1)]);
    expect(s.players[0].alive).toBe(false);
  });
  it('off: realms start with their capital', () => {
    const s = createGame({ seed: 7, players: two });
    expect(citiesOf(s, 0)[0].capital).toBe(true);
    expect(s.players[0].settling).toBeUndefined();
  });
});

describe('science, culture and diplomacy victories', () => {
  const none = (p: number) => ({ player: p, units: [], cities: [], ponder: '' });
  it('off: no trace in the settings', () => {
    const s = createGame({ seed: 7, players: two });
    expect(s.settings.victory!.sciencePct).toBeUndefined();
    expect(s.settings.victory!.cultureBranches).toBeUndefined();
  });
  it('Science: knowing the share of the tree wins', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { winScience: true }, victory: { sciencePct: 50 } });
    const base = Object.values(s.content.knowledge).filter(k => !k.tree).map(k => k.id);
    s.players[1].known = base.slice(0, Math.ceil(base.length / 2));
    resolveTurn(s, [none(0), none(1)]);
    expect(s.winner).toBe(1);
    expect(s.winReason).toBe('science');
  });
  it('Culture: completing the branches wins, and needs policies', () => {
    expect(resolveSetup({ seed: 3, mechanics: { winCulture: true } }).mechanics.winCulture).toBe(false);
    const s = createGame({ seed: 7, players: two, mechanics: { winCulture: true, policies: true }, victory: { cultureBranches: 2 } });
    s.players[0].policies = ['crown:a', 'crown:b'];
    resolveTurn(s, [none(0), none(1)]);
    expect(s.winner).toBe(0);
    expect(s.winReason).toBe('culture');
  });
  it('Diplomacy: peace with every realm for the rounds to hold wins', () => {
    expect(resolveSetup({ seed: 3, mechanics: { winDiplo: true } }).mechanics.winDiplo).toBe(false);
    const s = createGame({ seed: 7, players: [{ isAI: false }, { isAI: false }, { isAI: false }], mechanics: { winDiplo: true, peace: true }, victory: { diploTurns: 10 } });
    const peace = (a: number, b: number) => { s.players[a].truces[b] = 999; s.players[b].truces[a] = 999; };
    peace(0, 1); peace(0, 2);
    for (let i = 0; i < 9; i++) resolveTurn(s, [none(0), none(1), none(2)]);
    expect(s.winner).toBeNull();
    resolveTurn(s, [none(0), none(1), none(2)]);
    expect(s.winner).toBe(0);
    expect(s.winReason).toBe('diplomacy');
  });
});

describe('even eras', () => {
  it('fills the thin tiers to the average, from its own seed; off changes nothing', () => {
    const off = generateContent(41, { depth: 6, breadth: 1 });
    const on = generateContent(41, { depth: 6, breadth: 1 }, { evenEras: true });
    const count = (c: typeof on, t: number) => Object.values(c.knowledge).filter(k => !k.tree && k.tier === t).length;
    const target = Math.round(Object.values(off.knowledge).filter(k => !k.tree).length / 6);
    for (let t = 2; t <= 6; t++) expect(count(on, t)).toBeGreaterThanOrEqual(Math.min(target, Math.max(count(off, t), target)));
    expect(validateContent(on)).toEqual([]);
    // everything the standard tree had is still there, the same
    for (const [id, k] of Object.entries(off.knowledge)) expect(on.knowledge[id]).toEqual(k);
    // the new ideas follow the era before
    for (const k of Object.values(on.knowledge).filter(k => !off.knowledge[k.id] && !k.tree && k.kind === 'bonus' && k.tier > 1)) for (const r of k.related) expect(on.knowledge[r].tier).toBe(k.tier - 1);
  });
});

describe('strategic resources', () => {
  it('a unit uses nothing up; each source supports only so many units', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { strategic: true }, expansion: { strategic: 2 } });
    expect(s.settings.strategicPer).toBe(2);
    const u = Object.values(s.content.units).find(x => !x.monster && !x.canFound && Object.keys(x.resources).length === 1)!;
    const [r, n] = Object.entries(u.resources)[0];
    const p = s.players[0];
    const kid = Object.values(s.content.knowledge).find(k => k.unlocks.resource === r)!.id;
    p.known.push(kid);
    // no source: short however big the stockpile
    p.resources[r] = 999;
    expect(unitShortfall(s, p, u.id, {}).map(x => x[0])).toEqual([r]);
    // pretend sources: one source supports 2
    const slots = { [r]: { used: 0, cap: 2 } };
    expect(unitShortfall(s, p, u.id, slots)).toEqual([]);
    expect(unitShortfall(s, p, u.id, { [r]: { used: 2, cap: 2 } }).map(x => x[0])).toEqual([r]);
    // living units hold their share
    const c = citiesOf(s, 0)[0];
    spawnUnit(s, 0, u.id, c.tile);
    const before = strategicSlots(s, 0)[r]?.used ?? 0;
    spawnUnit(s, 0, u.id, c.tile);
    expect(strategicSlots(s, 0)[r].used).toBe(before + 1); // one slot, whatever amount it lists
    expect(s.events[0].text).toContain('each source of a resource supports 2');
  });
  it('off: units spend the stockpile', () => {
    const s = createGame({ seed: 7, players: two });
    const u = Object.values(s.content.units).find(x => !x.monster && !x.canFound && Object.keys(x.resources).length === 1)!;
    const [r, n] = Object.entries(u.resources)[0];
    s.players[0].resources[r] = n;
    expect(unitShortfall(s, s.players[0], u.id)).toEqual([]);
    expect(s.settings.strategicPer).toBeUndefined();
  });
});

describe('several unlocks a discovery', () => {
  it('bundles each tier in twos and threes; off changes nothing', () => {
    const off = generateContent(41, { depth: 5, breadth: 1 });
    const on = generateContent(41, { depth: 5, breadth: 1 }, { bundles: true });
    expect(validateContent(on)).toEqual([]);
    expect(Object.values(off.knowledge).some(k => k.bundle || k.partOf)).toBe(false);
    const leads = Object.values(on.knowledge).filter(k => k.bundle);
    expect(leads.length).toBeGreaterThan(5);
    for (const L of leads) {
      expect(L.bundle!.length).toBeGreaterThanOrEqual(1);
      expect(L.bundle!.length).toBeLessThanOrEqual(2);
      for (const m of L.bundle!) { expect(on.knowledge[m].partOf).toBe(L.id); expect(on.knowledge[m].tier).toBe(L.tier); }
    }
  });
  it('learning the bundle learns all of it; a member is never researched alone', () => {
    const s = createGame({ seed: 41, players: two, mechanics: { bundles: true, openTree: true, science: true } });
    const L = Object.values(s.content.knowledge).find(k => k.bundle && k.tier === 2)!;
    const m = L.bundle![0];
    const p = s.players[0];
    expect(researchable(s, p, m)).toBe(false);
    const path = researchPath(s, p, m)!;
    expect(path).toContain(L.id);
    expect(path).not.toContain(m);
    p.research = { target: L.id, progress: 0 };
    p.known.push(...path.filter(x => x !== L.id));
    for (const x of path.filter(x => x !== L.id)) for (const b of s.content.knowledge[x].bundle ?? []) p.known.push(b);
    p.research.progress = 9999;
    resolveTurn(s, [{ player: 0, units: [], cities: [], ponder: '', research: L.id } as never, { player: 1, units: [], cities: [], ponder: '' }]);
    expect(p.known).toContain(L.id);
    for (const b of L.bundle!) expect(p.known).toContain(b);
  });
});

describe('empire-wide happiness', () => {
  it('off: no mood, no golden ages', () => {
    const s = createGame({ seed: 7, players: two });
    expect(s.events[0].text).not.toMatch(/happiness/);
    for (let i = 0; i < 5; i++) resolveTurn(s, []);
    expect(s.players.every(p => p.golden === undefined)).toBe(true);
    expect(happinessProduction(s, 0)).toBe(0);
  });

  it('every city weighs on it; unhappy realms build slower and, very unhappy, raise no settlers', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { happiness: true } });
    expect(s.events[0].text).toMatch(/empire-wide happiness/);
    const c = citiesOf(s, 0)[0], h0 = happinessOf(s, 0).total;
    addCity(s);
    expect(happinessOf(s, 0).total).toBe(h0 - UNHAPPY_CITY);
    while (happinessOf(s, 0).total > VERY_UNHAPPY) addCity(s);
    expect(happinessProduction(s, 0)).toBeLessThan(0);
    expect(buildBlocker(s, s.players[0], c, `unit:${s.content.settler}`)).toMatch(/unhappy/);
  });

  it('a happy realm gathers its surplus into a golden age', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { happiness: true } });
    const h = happinessOf(s, 0).total;
    expect(h).toBeGreaterThan(0);
    s.players[0].golden = { points: goldenNeed(0) - 1, ages: 0 };
    resolveTurn(s, []);
    expect(s.players[0].golden!.ages).toBe(1);
    expect(inGoldenAge(s, 0)).toBe(true);
    expect(happinessProduction(s, 0)).toBeGreaterThanOrEqual(GOLDEN_PRODUCTION - 50);
    expect(s.events.some(e => e.kind === 'golden')).toBe(true);
  });
});

describe('trade routes', () => {
  it('off: no caravans, no routes', () => {
    const s = createGame({ seed: 7, players: two });
    expect(s.events[0].text).not.toMatch(/trade routes/);
    addCity(s);
    const [a, b] = citiesOf(s, 0);
    expect(buildBlocker(s, s.players[0], a, `route:${b.id}`)).toBe('unknown');
    expect(s.routes).toBeUndefined();
  });

  it('a caravan opens a route that yields production, and slots limit them', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { tradeRoutes: true } });
    expect(s.events[0].text).toMatch(/trade routes/);
    const a = citiesOf(s, 0)[0], g = gridOf(s);
    let site = -1;
    for (let t = 0; t < g.size && site < 0; t++) if (s.terrain[t] !== 'water' && g.distance(a.tile, t) >= 5 && g.distance(a.tile, t) <= 8 && Object.values(s.cities).every(c => g.distance(c.tile, t) >= 4)) site = t;
    const b = foundCity(s, 0, site, false);
    const d = g.distance(a.tile, b.tile);
    expect(d).toBeGreaterThanOrEqual(TRADE_MIN);
    const p = s.players[0];
    expect(d).toBeLessThanOrEqual(TRADE_MAX);
    expect(buildBlocker(s, p, a, `route:${b.id}`)).toBeNull();
    const opt = viewFor(s, 0).cities.find(c => c.id === a.id)!.buildOptions!.find(o => o.id === `route:${b.id}`)!;
    expect(opt.kind).toBe('route');
    expect(opt.yields).toMatch(/production in/);
    a.build = `route:${b.id}`; a.progress = TRADE_COST;
    resolveTurn(s, []);
    expect(s.routes).toHaveLength(1);
    expect(s.routes![0]).toMatchObject({ from: a.id, to: b.id, owner: 0 });
    expect(routeProduction(s, b)).toBe(routeYield(s, a, b));
    expect(viewFor(s, 0).cities.find(c => c.id === b.id)!.routes).toHaveLength(1);
    // a city sends one; a realm of two cities runs two
    expect(buildBlocker(s, p, a, `route:${b.id}`)).toMatch(/already runs a route/);
    expect(routeSlots(s, 0)).toBe(2);
    expect(buildBlocker(s, p, b, `route:${a.id}`)).toBeNull();
    s.routes!.push({ from: b.id, to: a.id, owner: 0, until: s.turn + 5 });
    const c3 = addCity(s);
    if (routeSlots(s, 0) === 2) expect(buildBlocker(s, p, c3, `route:${a.id}`)).toMatch(/trade routes are taken|too far|too close/);
    s.routes!.pop();
    s.turn = s.routes![0].until;
    resolveTurn(s, []);
    expect(s.routes).toHaveLength(0);
  });
});

describe('workers', () => {
  it('off: no Worker unit, cities build works', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { works: true } });
    expect(Object.values(s.content.units).some(u => u.canWork)).toBe(false);
    expect(s.events[0].text).not.toMatch(/workers:/);
  });

  it('a Worker raises a work where it stands; cities no longer build works', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { works: true, workers: true } });
    expect(s.events[0].text).toMatch(/workers:/);
    expect(s.content.units.worker?.canWork).toBe(true);
    const p = s.players[0], c = citiesOf(s, 0)[0];
    expect(canBuildUnit(s, p, 'worker')).toBe(true);
    const w = Object.values(s.content.works!).sort((a, b) => a.cost - b.cost)[0];
    p.known.push(...Object.keys(s.content.knowledge).filter(k => s.content.knowledge[k].unlocks.work === w.id));
    // a free site of the city's land
    const g = gridOf(s), tiles = g.within(c.tile, c.radius).filter(t => t !== c.tile && w.terrains.includes(s.terrain[t]) && !unitAt(s, t));
    expect(tiles.length).toBeGreaterThan(0);
    expect(buildBlocker(s, p, c, `work:${w.id}:${tiles[0]}`)).toMatch(/Workers/);
    const u = spawnUnit(s, 0, 'worker', tiles[0]);
    expect(workerProblem(s, u, w.id)).toBeNull();
    for (const [r, n] of Object.entries(w.resources)) p.resources[r] = n;
    resolveTurn(s, [{ player: 0, units: [{ unit: u.id, work: w.id }], cities: [] }]);
    expect(s.units[u.id].working?.work).toBe(w.id);
    for (let i = 0; i < Math.ceil(w.cost / WORKER_RATE) + 1 && s.units[u.id].working; i++) resolveTurn(s, []);
    expect(s.works?.[tiles[0]]).toBe(w.id);
    expect(s.units[u.id].working).toBeUndefined();
  });
});

describe('great people', () => {
  it('off: no points, no great people', () => {
    const s = createGame({ seed: 7, players: two });
    expect(s.events[0].text).not.toMatch(/great people/);
    for (let i = 0; i < 3; i++) resolveTurn(s, []);
    expect(s.players.every(p => p.greats === undefined)).toBe(true);
  });

  it('points gather, a great person is born, and using one does what it says', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { greatPeople: true, gold: true } });
    expect(s.events[0].text).toMatch(/great people/);
    resolveTurn(s, []);
    const p = s.players[0], g = p.greats!;
    const r = greatRates(s, p);
    expect(GREAT_KINDS.every(k => g.points[k] > 0 && r[k] >= 1)).toBe(true);
    g.points.merchant = greatNeed(0) - 1;
    resolveTurn(s, []);
    expect(g.waiting).toEqual(['merchant']);
    expect(g.born).toBe(1);
    const gold = p.gold ?? 0;
    resolveTurn(s, [{ player: 0, units: [], cities: [], greats: [{ kind: 'merchant' }] }]);
    expect(g.waiting).toEqual([]);
    expect(p.gold!).toBeGreaterThanOrEqual(gold + 60);
    // an architect speeds a city's build
    g.waiting.push('architect');
    const c = citiesOf(s, 0)[0];
    c.build = `unit:${s.content.settler}`; c.progress = 0;
    resolveTurn(s, [{ player: 0, units: [], cities: [], greats: [{ kind: 'architect', city: c.id }] }]);
    expect(g.waiting).toEqual([]);
    expect(s.events.some(e => e.kind === 'great' && /Architect is put to work/.test(e.text))).toBe(true);
  });
});

describe('religion', () => {
  it('off: no faith', () => {
    const s = createGame({ seed: 7, players: two });
    expect(s.events[0].text).not.toMatch(/religion:/);
    for (let i = 0; i < 3; i++) resolveTurn(s, []);
    expect(s.players.every(p => p.faith === undefined)).toBe(true);
    expect(Object.values(s.cities).every(c => c.faith === undefined)).toBe(true);
  });

  it('faith buys a pantheon, then a religion that spreads to nearby cities', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { religion: true } });
    expect(s.events[0].text).toMatch(/religion:/);
    resolveTurn(s, []);
    const p = s.players[0], f = p.faith!;
    expect(f.amount).toBe(faithIncome(s, 0));
    expect(faithProblem(s, p, 'pantheon', 'production')).toMatch(/needs/);
    f.amount = PANTHEON_COST;
    const c = citiesOf(s, 0)[0], before = cityOutput(s, c, cityTiles(s, c));
    resolveTurn(s, [{ player: 0, units: [], cities: [], religion: { pantheon: 'production' } }]);
    expect(f.pantheon).toBe('production');
    expect(cityOutput(s, c, cityTiles(s, c))).toBeGreaterThan(before - 1);
    f.amount = FOUND_COST;
    resolveTurn(s, [{ player: 0, units: [], cities: [], religion: { found: 'thought' } }]);
    expect(f.founder).toBe('thought');
    expect(c.faith).toBe(0);
    expect(f.holy).toBe(c.id);
    // a city nearby is pulled in, and then gives its founder thought
    const g = gridOf(s);
    let site = -1;
    for (let t = 0; t < g.size && site < 0; t++) if (s.terrain[t] !== 'water' && g.distance(c.tile, t) >= 4 && g.distance(c.tile, t) <= 6 && Object.values(s.cities).every(x => g.distance(x.tile, t) >= 4)) site = t;
    const n = foundCity(s, 0, site, false);
    for (let i = 0; i < 8 && n.faith === undefined; i++) resolveTurn(s, []);
    expect(n.faith).toBe(0);
    expect(faithGift(s, p, 'thought')).toBe(2);
  });
});

describe('city-states', () => {
  it('off: no city-states', () => {
    const s = createGame({ seed: 7, players: two });
    expect(s.players.some(p => p.minor)).toBe(false);
    expect(s.events[0].text).not.toMatch(/city-states/);
  });

  it('places one-city realms at peace with all, never counted as rivals', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { cityStates: true, gold: true }, expansion: { cityStates: 3 } });
    const minors = s.players.filter(p => p.minor);
    expect(minors.length).toBeGreaterThan(0);
    expect(s.events[0].text).toMatch(/city-states/);
    for (const m of minors) {
      expect(citiesOf(s, m.id)).toHaveLength(1);
      expect(atWar(s, 0, m.id)).toBe(false);
      expect(buildBlocker(s, m, citiesOf(s, m.id)[0], `unit:${s.content.settler}`)).toMatch(/never expands/);
    }
    expect(victoryConditions(s).find(c => c.id === 'conquest' || c.id === 'survival')!.progress).toHaveLength(2);
  });

  it('gold buys influence; friends and allies gain', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { cityStates: true, gold: true }, expansion: { cityStates: 3 } });
    const p = s.players[0];
    const m = s.players.find(x => x.minor && x.minor.kind !== 'militaristic') ?? s.players.find(x => x.minor)!;
    p.gold = 200;
    resolveTurn(s, [{ player: 0, units: [], cities: [], gifts: [{ to: m.id, gold: 140 }] }]);
    expect(influenceOf(m, 0)).toBe(69); // 70, less 1 fading
    expect(standing(m, 0)).toBe(2);
    expect(m.minor!.ally).toBe(0);
    const g = minorGiftKind(s, m.minor!.kind);
    if (g !== 'units') expect(minorBonus(s, p, g)).toBe(4);
  });
});

describe('city-states at war, and the world congress', () => {
  it('a realm can go to war with a city-state; it offers peace 10 turns later', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { cityStates: true }, expansion: { cityStates: 2 } });
    const m = s.players.find(x => x.minor)!;
    resolveTurn(s, [{ player: 0, units: [], cities: [], war: [m.id] }]);
    expect(atWar(s, 0, m.id)).toBe(true);
    expect(atWar(s, 1, m.id)).toBe(false);
    for (let i = 0; i < 11; i++) resolveTurn(s, []);
    expect(atWar(s, 0, m.id)).toBe(false);
  });

  it('the Diplomacy victory waits for a late discovery', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { peace: true, winDiplo: true, worldCongress: true } });
    const p = s.players[0];
    expect(congressOpen(s, p)).toBe(false);
    const late = Object.keys(s.content.knowledge).find(k => s.content.knowledge[k].tier >= congressTier(s))!;
    p.known.push(late);
    expect(congressOpen(s, p)).toBe(true);
    const off = createGame({ seed: 7, players: two, mechanics: { peace: true, winDiplo: true } });
    expect(congressOpen(off, off.players[0])).toBe(true);
  });
});

describe('steep growth and growing borders', () => {
  it('steep growth follows the curve; off keeps 6 + 4n', () => {
    const on = createGame({ seed: 7, players: two, mechanics: { population: true, civGrowth: true } });
    const off = createGame({ seed: 7, players: two, mechanics: { population: true } });
    expect([1, 2, 3, 5].map(n => growthNeed(n, on))).toEqual([15, 22, 30, 51]);
    expect(growthNeed(3, off)).toBe(18);
    expect(on.events[0].text).toMatch(/steep growth/);
  });

  it('a city claims tiles with its culture; off claims none', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { borderGrowth: true } });
    const c = citiesOf(s, 0)[0], before = cityTiles(s, c).length;
    for (let i = 0; i < 25; i++) resolveTurn(s, []);
    expect(c.border!.claimed).toBeGreaterThan(0);
    expect(cityTiles(s, c).length).toBe(before + c.border!.claimed);
    const off = createGame({ seed: 7, players: two });
    for (let i = 0; i < 25; i++) resolveTurn(off, []);
    expect(citiesOf(off, 0)[0].border).toBeUndefined();
  });
});

describe('kinds of land', () => {
  it('every tile gets a kind; yields follow it; off leaves none', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { civTerrain: true, population: true } });
    expect(s.land).toHaveLength(s.terrain.length);
    s.terrain.forEach((t, i) => { const k = s.land![i]; if (t === 'water') expect(['coast', 'ocean']).toContain(k); if (t === 'hills') expect(k).toBe('hills'); });
    const g = s.land!.findIndex(k => k === 'grassland');
    expect(tileYield(s, g).food).toBe(2 + ((s.foodDeposits[g] ?? 0) > 0 ? 1 : 0));
    expect(s.events[0].text).toMatch(/kinds of land/);
    const off = createGame({ seed: 7, players: two });
    expect(off.land).toBeUndefined();
  });
});

describe('strength battles', () => {
  it('equal strengths deal 24-36 each way; a big edge deals much more', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { sequential: true, health: true, civCombat: true } });
    for (let i = 0; i < 20; i++) { const d = civDamage(s, 5, 5); expect(d.toDef).toBeGreaterThanOrEqual(24); expect(d.toDef).toBeLessThanOrEqual(36); }
    const d = civDamage(s, 10, 5);
    expect(d.toDef).toBeGreaterThan(36);
    expect(d.toAtt).toBeLessThan(24);
    expect(maxHp(s, { type: s.content.settler })).toBe(100);
    expect(cityMaxHp(s, citiesOf(s, 0)[0])).toBe(200);
    expect(s.events[0].text).toMatch(/strength battles/);
  });

  it('off keeps the small health pools', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { sequential: true, health: true } });
    expect(maxHp(s, { type: s.content.settler })).toBe(8);
  });
});

describe('Civ 5 roster', () => {
  const civ = { sequential: true, health: true, civCombat: true, civUnits: true, ranged: true, strategic: true };
  it('a unit\'s class bonuses are written on its card and its discovery, and only while they count', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { ...civ, science: true, openTree: true }, prebuilt: 'civ' });
    const byName = (n: string) => Object.values(s.content.units).find(u => u.name === n)!;
    expect(civUnitText(s, byName('Spear Levy'))).toEqual(['+100% strength against mounted units.']);
    expect(civUnitText(s, byName('Riders'))).toEqual(['−33% strength when attacking cities.']);
    expect(civUnitText(s, byName('Stone Throwers'))).toEqual(['+200% strength when attacking cities.']);
    expect(civUnitText(s, byName('Tank Hunters'))).toEqual(['+100% strength against armoured units.']);
    s.players[0].seenUnitTypes.push(byName('Spear Levy').id);
    const v = viewFor(s, 0);
    expect(v.unitTypes[byName('Spear Levy').id]?.bonuses).toEqual(['+100% strength against mounted units.']);
    expect(v.atlas?.some(k => k.does.includes('+100% strength against mounted units.'))).toBe(true);
    // the bonuses count only with the roster on: the same units with it off show none
    const off = { ...s, settings: { ...s.settings, mechanics: { ...s.settings.mechanics, civUnits: false } } } as GameState;
    expect(civUnitText(off, byName('Spear Levy'))).toEqual([]);
  });
  it('the army becomes the roster: strengths, moves, class bonuses and two units with no discovery', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { ...civ, basicUnits: true }, expansion: { basicUnits: 2 } as any, prebuilt: 'civ' });
    expect(validateContent(s.content)).toEqual([]);
    const byName = (n: string) => Object.values(s.content.units).find(u => u.name === n)!;
    const club = byName('Clubmen'), spear = byName('Spear Levy'), riders = byName('Riders'), stones = byName('Stone Throwers');
    expect([club, spear, riders, stones].every(Boolean)).toBe(true);
    expect(club.movement).toBe(2);
    expect(riders.movement).toBe(4);
    expect(club.attack.reduce((a, f) => a + f.value, 0) / club.attack.length).toBe(8);
    expect(civVs(s, spear.id, riders.id)).toBe(2);
    expect(civVs(s, stones.id, 'city')).toBe(3);
    expect(civVs(s, club.id, riders.id)).toBe(1);
    expect(Object.keys(riders.resources).map(r => s.content.resources[r].name)).toEqual(['Horses']);
    expect(s.content.effects[stones.effects[0]].action.kind).toBe('ranged');
    expect(s.settings.basicUnits!.map(u => s.content.units[u].name).sort()).toEqual(['Clubmen', 'Pathfinders']);
    expect(Object.values(s.content.units).filter(u => u.civ).length).toBeGreaterThanOrEqual(40);
    expect(s.events[0].text).toMatch(/Civ 5 roster/);
  });

  it('off (or without strength battles) keeps the generated army', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { ...civ, civUnits: false }, prebuilt: 'civ' });
    expect(Object.values(s.content.units).some(u => u.civ)).toBe(false);
    const t = createGame({ seed: 7, players: two, mechanics: { ...civ, civCombat: false }, prebuilt: 'civ' });
    expect(Object.values(t.content.units).some(u => u.civ)).toBe(false);
    expect(civVs(s, 'u0', 'u1')).toBe(1);
  });

  it('works on a generated tree of any depth', () => {
    for (const depth of [3, 5]) {
      const s = createGame({ seed: 11, players: two, mechanics: civ, tree: { depth, breadth: 1 } });
      expect(validateContent(s.content)).toEqual([]);
      expect(Object.values(s.content.units).filter(u => u.civ).length).toBeGreaterThanOrEqual(40);
    }
  });
});

describe('Civ 5 tech costs', () => {
  const sci = { openTree: true, science: true, civTech: true, population: true };
  it('costs follow the Civ 5 curve, science comes from citizens, every earlier prerequisite is needed, and there are no refinements', () => {
    const s = createGame({ seed: 7, players: two, mechanics: sci, prebuilt: 'civ' });
    expect(civTierCost(s, 1)).toBe(8);
    expect(civTierCost(s, 8)).toBeCloseTo(8 * 91);
    expect(civTierCost(s, 4)).toBeCloseTo(8 * 17);
    const p = s.players[0];
    const parts = ponderBreakdown(s, p).parts.map(x => x.label);
    expect(parts.some(l => /citizen/.test(l))).toBe(true);
    expect(parts).toContain('capital');
    expect(refinements(s, p)).toEqual([]);
    const leads = Object.values(s.content.knowledge).filter(x => !x.tree && x.tier === 3 && !x.partOf);
    for (const k of leads) expect(civPrereqs(s, k.id).every(n => s.content.knowledge[n].tier < 3) && civPrereqs(s, k.id).length > 0).toBe(true);
    const k = leads.find(x => researchPath(s, p, x.id) && civPrereqs(s, x.id).some(n => !p.known.includes(n)))!;
    expect(researchable(s, p, k.id)).toBe(false);
    expect(researchPath(s, p, k.id)!.some(x => civPrereqs(s, k.id).includes(x))).toBe(true);
    expect(s.events[0].text).toMatch(/Civ 5 tech costs/);
  });
  it('in the Civilization mode every discovery has a path, and a far goal is researched step by step', () => {
    const civ = PRESETS.find(x => x.id === 'civilization')!;
    const s = createGame({ seed: 1, players: [{ isAI: false }, { isAI: true }, { isAI: true }], prebuilt: 'civ', mechanics: { ...civ.mechanics, civTech: true, civTree: true }, expansion: civ.settings } as any);
    const p = s.players[0], K = s.content.knowledge;
    const leads = Object.keys(K).filter(id => !K[id].partOf && !K[id].tree);
    for (const id of leads) expect(researchPath(s, p, id), K[id].name).not.toBeNull();
    const goal = leads.filter(id => K[id].tier === 4)[0];
    for (let t = 0; s.turn < 10; t++) resolveTurn(s, s.players.filter(q => q.alive && !q.wild).map(q => q.id === 0 ? { ...decideOrders(s, 0), research: t === 0 ? goal : undefined } : decideOrders(s, q.id)) as any);
    expect(p.research?.target).toBe(goal);
    expect(p.known.length).toBeGreaterThan(3);
  }, 60000);
  it('off: the gentle tier costs, 2 thought a city, refinements open', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { ...sci, civTech: false }, prebuilt: 'civ' });
    expect(ponderBreakdown(s, s.players[0]).parts[0].label).toMatch(/city/);
  });
});

describe('Civ 5 buildings', () => {
  const m = { population: true, production: true, gold: true, happiness: true, civBuildings: true };
  it('the buildings become the Civ 5 set, with no slot limit, and their numbers count', () => {
    const s = createGame({ seed: 7, players: two, mechanics: m, prebuilt: 'civ' });
    expect(validateContent(s.content)).toEqual([]);
    const byName = (n: string) => Object.values(s.content.buildings).find(b => b.name === n)!;
    for (const n of ['Monument', 'Granary', 'Library', 'University', 'Factory', 'Research Lab', 'Solar Plant']) expect(byName(n)).toBeTruthy();
    expect(Object.values(s.content.buildings).filter(b => b.civ).length).toBe(36);
    const c = citiesOf(s, 0)[0];
    c.buildings.push(byName('Library').id, byName('Walls').id, byName('Arena').id, byName('Workshop').id, byName('Granary').id);
    c.size = 4;
    expect(civB(s, c, 'sciPerPop')).toBe(0.5);
    expect(civB(s, c, 'defense')).toBe(5);
    expect(civB(s, c, 'prod')).toBe(2);
    expect(happinessOf(s, 0).parts.find(x => x.label === 'arenas and the like')?.amount).toBe(3);
    expect(buildBlocker(s, s.players[0], c, `building:${byName('Monument').id}`)).not.toBe('no free building slot');
    expect(s.events[0].text).toMatch(/Civ 5 buildings: 36/);
  });
  it('off keeps the generated buildings and the four slots', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { ...m, civBuildings: false }, prebuilt: 'civ' });
    expect(Object.values(s.content.buildings).some(b => b.civ)).toBe(false);
    expect(civB(s, citiesOf(s, 0)[0], 'prod')).toBe(0);
  });
});

describe('Civ 5 improvements', () => {
  const m = { works: true, population: true, civWorks: true };
  it('the works become Farm, Mine, Trading Post, Lumber Mill and Fort, and each adds to its own tile', () => {
    const s = createGame({ seed: 7, players: two, mechanics: m, prebuilt: 'civ' });
    expect(validateContent(s.content)).toEqual([]);
    const names = Object.values(s.content.works!).map(w => w.name).sort();
    expect(names).toEqual(['Farm', 'Fort', 'Lumber Mill', 'Mine', 'Trading Post']);
    const farm = Object.values(s.content.works!).find(w => w.name === 'Farm')!;
    const post = Object.values(s.content.works!).find(w => w.name === 'Trading Post')!;
    const t = s.terrain.findIndex((x, i) => x === 'plains' && !Object.values(s.cities).some(c => c.tile === i));
    const before = tileYield(s, t).food, gold = tileGold(s, t);
    s.works = { [t]: farm.id };
    expect(tileYield(s, t).food).toBe(before + 1);
    s.works = { [t]: post.id };
    expect(tileGold(s, t)).toBe(gold + 1);
    expect(s.events[0].text).toMatch(/Civ 5 improvements/);
  });
  it('off: works give their city their bonus, not their tile', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { ...m, civWorks: false }, prebuilt: 'civ' });
    expect(Object.values(s.content.works!).some(w => w.civ)).toBe(false);
  });
});

describe('Civ 5 domination', () => {
  const m = { winConquest: true, civDomination: true };
  it('a taken capital is just a city; holding every first capital wins', () => {
    const s = createGame({ seed: 7, players: two, mechanics: m });
    const [a, b] = [citiesOf(s, 0)[0], citiesOf(s, 1)[0]];
    expect(a.original).toBe(0);
    expect(b.original).toBe(1);
    expect(victoryConditions(s)[0].name).toBe('Domination');
    // a second city for the defender, then its capital passes to the attacker
    const t = s.terrain.findIndex((x, i) => x !== 'water' && gridOf(s).distance(i, b.tile) >= 3 && gridOf(s).distance(i, a.tile) >= 3 && !Object.values(s.cities).some(c => c.tile === i));
    foundCity(s, 1, t, false);
    b.owner = 0; b.capital = false;
    resolveTurn(s, [{ player: 0, units: [], cities: [] }, { player: 1, units: [], cities: [] }] as any);
    expect(s.players[1].alive).toBe(true);
    expect(s.winner).toBe(0);
    expect(s.winReason).toBe('conquest');
  });
  it('off: the Conquest rule stands', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { winConquest: true } });
    expect(citiesOf(s, 0)[0].original).toBeUndefined();
    expect(victoryConditions(s)[0].name).toBe('Conquest');
  });
});

describe('Civ 5 wonders', () => {
  const m = { wonders: true, population: true, civWonders: true };
  it('the wonders become 17 in the roles of Civ 5\'s, with their numbers and when-built gifts', () => {
    const s = createGame({ seed: 7, players: two, mechanics: m, prebuilt: 'civ' });
    expect(validateContent(s.content)).toEqual([]);
    const ws = Object.values(s.content.buildings).filter(b => b.wonder && !b.natural);
    expect(ws.length).toBe(17);
    const lib = ws.find(w => w.name === 'Hall of Scrolls')!;
    expect(lib.effects.map(e => s.content.effects[e].action.kind)).toContain('eureka');
    const cath = ws.find(w => w.name === 'Cathedral of Dawn')!;
    const c = citiesOf(s, 0)[0];
    c.buildings.push(cath.id);
    expect(civB(s, c, 'happy')).toBe(5);
    expect(s.events[0].text).toMatch(/Civ 5 wonders/);
  });
  it('off keeps the generated wonders', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { ...m, civWonders: false }, prebuilt: 'civ' });
    expect(Object.values(s.content.buildings).some(b => b.wonder && b.civ)).toBe(false);
  });
});

describe('Civ 5 pace', () => {
  it('Civ 5 costs: a Settler 106, the roster at its own costs, research about 3 times dearer', () => {
    const base = { sequential: true, health: true, civCombat: true, civUnits: true, openTree: true, science: true, workers: true, works: true, tradeRoutes: true };
    const s = createGame({ seed: 7, players: two, mechanics: { ...base, civPace: true }, prebuilt: 'civ' });
    const t = createGame({ seed: 7, players: two, mechanics: base, prebuilt: 'civ' });
    expect(s.content.units[s.content.settler].cost).toBe(106);
    expect(Object.values(s.content.units).find(u => u.name === 'Clubmen')!.cost).toBe(40);
    expect(s.content.units.worker.cost).toBe(70);
    const k = Object.values(s.content.knowledge).find(x => !x.tree && x.tier === 2 && !x.partOf)!;
    expect(Math.abs(researchCost(s, s.players[0], k.id) - researchCost(t, t.players[0], k.id) * 3.1)).toBeLessThanOrEqual(1);
    expect(s.events[0].text).toMatch(/Civ 5 pace/);
    expect(t.content.units[t.content.settler].cost).toBe(14);
  });
});

describe('Civ 5 food', () => {
  const m = { population: true, civGrowth: true, civFood: true };
  it('no realm Food limit: units eat nothing, a Settler takes the surplus and needs 2 citizens, units past supply slow production', () => {
    const s = createGame({ seed: 7, players: two, mechanics: m });
    const p = s.players[0], c = citiesOf(s, 0)[0];
    expect(viewFor(s, 0).food).toBeNull();
    expect(s.events[0].text).toMatch(/Civ 5 food/);
    c.size = 1;
    expect(buildBlocker(s, p, c, `unit:${s.content.settler}`)).toMatch(/2 citizens/);
    c.size = 2;
    expect(buildBlocker(s, p, c, `unit:${s.content.settler}`)).toBeNull();
    const tiles = cityTiles(s, c);
    const before = cityOutput(s, c, tiles), net = Math.max(0, cityCitizens(s, c, tiles).net);
    c.build = `unit:${s.content.settler}`; c.progress = 0;
    expect(cityOutput(s, c, tiles)).toBe(before + net);
    expect(viewFor(s, 0).cities.find(x => x.id === c.id)!.growthShare?.pct).toBe(0);
    c.build = null;
    const sup = civSupply(s, 0);
    const fighter = Object.values(s.content.units).find(u => !u.monster && u.domain === 'land' && u.id !== s.content.settler)!;
    let placed = 0;
    for (const t of gridOf(s).within(c.tile, 4)) { if (placed >= sup.supply - sup.units + 2) break; if (s.terrain[t] !== 'water' && !unitAt(s, t)) { spawnUnit(s, 0, fighter.id, t); placed++; } }
    expect(civSupply(s, 0).penalty).toBe(20);
    expect(cityOutput(s, c, tiles)).toBe(Math.round(before * 0.8));
    expect(viewFor(s, 0).supply?.penalty).toBe(20);
  });
  it('off: the realm Food limit as before', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { ...m, civFood: false } });
    expect(viewFor(s, 0).food).not.toBeNull();
    expect(civSupply(s, 0).penalty).toBe(0);
  });
});

describe('Civ 5 tech tree', () => {
  const civ = PRESETS.find(x => x.id === 'civilization')!;
  it('the 74 Civ 5 techs in their places, with their prerequisites, costs and unlocks; the root is known from the start', () => {
    const s = createGame({ seed: 3, players: [{ isAI: false }, { isAI: true }], prebuilt: 'civ', mechanics: { ...civ.mechanics, civTech: true, civTree: true }, expansion: civ.settings } as any);
    expect(validateContent(s.content)).toEqual([]);
    const K = s.content.knowledge, p = s.players[0];
    const leads = Object.values(K).filter(k => !k.tree && !k.partOf);
    expect(leads.length).toBe(74);
    expect(leads.every(k => k.col !== undefined && k.row !== undefined && k.cost! > 0)).toBe(true);
    const by = (n: string) => leads.find(k => k.name === n)!;
    expect(p.known).toContain(by('Tilling').id);
    // Chivalry (Knighthood) needs Civil Service, Horseback Riding and Currency, all of them
    expect(civPrereqs(s, by('Knighthood').id).sort()).toEqual([by('Administration').id, by('Riding').id, by('Coinage').id].sort());
    expect(researchable(s, p, by('Kilnwork').id)).toBe(true);
    expect(researchable(s, p, by('Letters').id)).toBe(false);
    expect(researchPath(s, p, by('Knighthood').id)!.length).toBe(12);
    // costs keep Civ 5's proportions (a Medieval tech costs about 9 times an Ancient one)
    expect(researchCost(s, p, by('Doctrine').id) / researchCost(s, p, by('Kilnwork').id)).toBeGreaterThan(7);
    // the roster comes with its Civ 5 tech: Riders with Horseback Riding, the Granary with Pottery
    const unitOf = (k: typeof leads[0]) => [k, ...(k.bundle ?? []).map(m => K[m])].map(x => x.unlocks.unit ? s.content.units[x.unlocks.unit].name : x.unlocks.building ? s.content.buildings[x.unlocks.building].name : '');
    expect(unitOf(by('Riding'))).toContain('Riders');
    expect(unitOf(by('Kilnwork'))).toContain('Granary');
    expect(viewFor(s, 0).atlas!.find(n => n.id === by('Knighthood').id)!.col).toBe(5);
  });
  it('off: the generated tree', () => {
    const s = createGame({ seed: 3, players: [{ isAI: false }, { isAI: true }], prebuilt: 'civ', mechanics: { ...{ ...civ.mechanics, civTech: true, civTree: true }, civTree: false }, expansion: civ.settings } as any);
    expect(Object.values(s.content.knowledge).some(k => k.col !== undefined)).toBe(false);
  });
});

describe('Civ 5 tech yields', () => {
  const civ = PRESETS.find(x => x.id === 'civilization')!;
  it('Civil Service and Fertilizer add Food to farms, Economics Gold to trading posts', () => {
    for (const on of [true, false]) {
      const s = createGame({ seed: 3, players: [{ isAI: false }, { isAI: true }], prebuilt: 'civ', mechanics: { ...{ ...civ.mechanics, civTech: true, civTree: true }, civTechYields: on }, expansion: civ.settings } as any);
      const c = citiesOf(s, 0)[0] ?? foundCity(s, 0, unitsOf(s, 0).find(u => u.type === s.content.settler)!.tile, false);
      const farm = Object.values(s.content.works!).find(w => w.name === 'Farm')!, post = Object.values(s.content.works!).find(w => w.name === 'Trading Post')!;
      const tiles = cityTiles(s, c).filter(t => t !== c.tile && s.terrain[t] !== 'water');
      const [a, b] = tiles;
      s.works = { [a]: farm.id, [b]: post.id };
      const f0 = tileYield(s, a, 0).food, g0 = tileGold(s, b, 0);
      const K = s.content.knowledge, id = (m: string) => Object.values(K).find(k => k.model === m)!.id;
      s.players[0].known.push(id('Civil Service'), id('Fertilizer'), id('Economics'));
      expect(tileYield(s, a, 0).food - f0).toBe(on ? 1 : 0);
      expect(tileGold(s, b, 0) - g0).toBe(on ? 1 : 0);
      expect(tileYield(s, a).food).toBe(f0);
    }
  });
});

describe('Embarking', () => {
  const civ = PRESETS.find(x => x.id === 'civilization')!;
  it('Optics lets land units onto the water, where stepping ends the move and they cannot attack', () => {
    const s = createGame({ seed: 3, players: [{ isAI: false }, { isAI: true }], prebuilt: 'civ', mechanics: { ...civ.mechanics, civTech: true, civTree: true }, expansion: civ.settings } as any);
    const g = gridOf(s);
    const shore = [...Array(s.terrain.length).keys()].find(t => s.terrain[t] !== 'water' && !unitAt(s, t) && g.neighbors(t).some(n => s.terrain[n] === 'water' && g.neighbors(n).some(m => s.terrain[m] === 'water' && m !== t)))!;
    const sea = g.neighbors(shore).find(n => s.terrain[n] === 'water')!;
    const fighter = Object.values(s.content.units).find(x => x.name === 'Bowmen')!;
    const u = spawnUnit(s, 0, fighter.id, shore);
    expect(validPath(s, u, [sea])).toEqual([]);
    const optics = Object.values(s.content.knowledge).find(k => k.model === 'Optics')!.id;
    grantKnowledge(s, s.players[0], optics, 'science');
    expect(u.domain).toBe('amphibious');
    const further = g.neighbors(sea).find(m => s.terrain[m] === 'water' && m !== shore)!;
    expect(validPath(s, u, [sea, further])).toEqual([sea]);
    u.tile = sea;
    expect(embarked(s, u)).toBe(true);
    expect(spawnUnit(s, 0, fighter.id, g.neighbors(shore).find(n => s.terrain[n] !== 'water' && !unitAt(s, n)) ?? shore).domain).toBe('amphibious');
  });
});

describe('Roads and railroads', () => {
  const civ = PRESETS.find(x => x.id === 'civilization')!;
  it('a Worker builds a road with The Wheel; roads make steps cheaper and join cities to the capital for Gold', () => {
    const s = createGame({ seed: 3, players: [{ isAI: false }, { isAI: true }], prebuilt: 'civ', mechanics: { ...civ.mechanics, civTech: true, civTree: true }, expansion: civ.settings } as any);
    const p = s.players[0], g = gridOf(s);
    const cap = citiesOf(s, 0)[0] ?? foundCity(s, 0, unitsOf(s, 0).find(u => u.type === s.content.settler)!.tile, false);
    cap.capital = true;
    const wk = Object.values(s.content.units).find(u => u.canWork)!;
    const t1 = g.neighbors(cap.tile).find(t => s.terrain[t] !== 'water' && !unitAt(s, t))!;
    const w = spawnUnit(s, 0, wk.id, t1);
    expect(roadProblem(s, w, 'road')).toMatch(/not yet known/);
    const id = (m: string) => Object.values(s.content.knowledge).find(k => k.model === m)!.id;
    grantKnowledge(s, p, id('Animal Husbandry'), 'science'); grantKnowledge(s, p, id('The Wheel'), 'science');
    expect(roadProblem(s, w, 'road')).toBeNull();
    s.roads = { [t1]: 1 };
    const fighter = Object.values(s.content.units).find(x => x.name === 'Bowmen')!;
    const b = spawnUnit(s, 0, fighter.id, g.neighbors(t1).find(t => s.terrain[t] !== 'water' && !unitAt(s, t) && t !== cap.tile)!);
    expect(stepCost(s, b, t1, cap.tile)).toBe(0.5);
    expect(stepCost(s, b, b.tile, t1)).toBe(1);
    expect(connectedCities(s, 0)).toEqual([]);
  });
  it('off: no roads', () => {
    const s = createGame({ seed: 3, players: [{ isAI: false }, { isAI: true }], prebuilt: 'civ', mechanics: { ...{ ...civ.mechanics, civTech: true, civTree: true }, civRoads: false }, expansion: civ.settings } as any);
    const u = Object.values(s.units)[0];
    s.roads = { [u.tile]: 2 };
    expect(stepCost(s, u, u.tile, u.tile)).toBe(1);
  });
});

describe('Civ 5 worker actions', () => {
  const civ = PRESETS.find(x => x.id === 'civilization')!;
  it('improvements on resources come with their Civ 5 tech; a Worker cuts down a forest for production', () => {
    const s = createGame({ seed: 3, players: [{ isAI: false }, { isAI: true }], prebuilt: 'civ', mechanics: { ...civ.mechanics, civTech: true, civTree: true }, expansion: civ.settings } as any);
    const works = Object.values(s.content.works!).filter(w => w.onResource);
    expect(works.length).toBeGreaterThan(0);
    const K = s.content.knowledge;
    for (const w of works) expect(Object.values(K).some(k => k.unlocks.work === w.id && (k.model ?? K[k.partOf!]?.model))).toBe(true);
    const camp = works.find(w => w.name === 'Camp');
    if (camp) expect(Object.values(K).find(k => k.unlocks.work === camp.id && (k.model === 'Trapping' || K[k.partOf ?? '']?.model === 'Trapping'))).toBeTruthy();
    const p = s.players[0];
    const cap = citiesOf(s, 0)[0] ?? foundCity(s, 0, unitsOf(s, 0).find(u => u.type === s.content.settler)!.tile, false);
    const t = cityTiles(s, cap).find(x => x !== cap.tile && !unitAt(s, x) && s.terrain[x] !== 'water')!;
    s.terrain[t] = 'forest'; if (s.land) s.land[t] = 'forest';
    const wk = Object.values(s.content.units).find(u => u.canWork)!;
    const w = spawnUnit(s, 0, wk.id, t);
    expect(clearProblem(s, w)).toMatch(/not yet known/);
    grantKnowledge(s, p, Object.values(K).find(k => k.model === 'Mining')!.id, 'science');
    expect(clearProblem(s, w)).toBeNull();
    w.working = { work: 'clear', tile: t, progress: 8 };
    const before = cap.progress;
    const t0 = s.turn;
    for (let i = 0; i < 300 && s.terrain[t] === 'forest' && s.turn < t0 + 6; i++) resolveTurn(s, [{ player: 0, units: [] }, { player: 1, units: [] }] as any);
    expect([s.turn - t0, w.working?.progress, s.terrain[t]]).toEqual([s.turn - t0, undefined, 'plains']);
    expect(cap.progress).toBeGreaterThan(before);
  });
});

describe('Growing borders with all of a city\'s culture', () => {
  const civ = PRESETS.find(x => x.id === 'civilization')!;
  it('a Monument adds its 2 culture to the borders, not 1', () => {
    const s = createGame({ seed: 3, players: [{ isAI: false }, { isAI: true }], prebuilt: 'civ', mechanics: { ...civ.mechanics, civTech: true, civTree: true }, expansion: civ.settings } as any);
    const c = citiesOf(s, 0)[0] ?? foundCity(s, 0, unitsOf(s, 0).find(u => u.type === s.content.settler)!.tile, false);
    const before = borderCulture(s, c);
    c.buildings.push(Object.values(s.content.buildings).find(b => b.name === 'Monument')!.id);
    expect(borderCulture(s, c) - before).toBe(2);
  });
});

describe('Civ 5 agreements', () => {
  const civ = PRESETS.find(x => x.id === 'civilization')!;
  const game = (n = 2, on = true) => createGame({ seed: 5, players: Array.from({ length: n }, () => ({ isAI: false })), prebuilt: 'civ', mechanics: { ...{ ...civ.mechanics, civTech: true, civTree: true }, civPacts: on }, expansion: civ.settings } as any);
  const learn = (s: GameState, model: string) => { const id = Object.values(s.content.knowledge).find(k => k.model === model)!.id; for (const p of s.players) if (!p.wild && !p.minor) grantKnowledge(s, p, id, 'science'); };
  const idle = (s: GameState, extra: Record<number, any> = {}) => resolveTurn(s, s.players.filter(p => !p.wild && !p.minor).map(p => ({ player: p.id, units: [], cities: [], ...(extra[p.id] ?? {}) })) as any);
  /** turn by turn: play on until realm 1 has answered the offer */
  const accept = (s: GameState, deal: number) => { for (let i = 0; i < 8 && s.deals!.some(d => d.id === deal); i++) idle(s, { 1: { diplomacy: [{ kind: 'accept', deal }] } }); };

  it('off leaves no trace', () => {
    const s = game(2, false);
    learn(s, 'Writing');
    expect(s.pacts).toBeUndefined();
    expect(dealProblem(s, { from: 0, to: 1, peace: 10, pact: 'borders', give: {}, take: {} })).toMatch(/off/);
    expect(viewFor(s, 0).diplomacy!.rivals[0].pacts).toBeUndefined();
  });

  it('each agreement needs its tech on both sides; signing keeps the peace for 30 turns', () => {
    const s = game();
    expect(pactProblem(s, s.players[0], s.players[1], 'borders', 10)).toMatch(/must know/);
    expect(pactProblem(s, s.players[0], s.players[1], 'borders')).toMatch(/must know|at peace/);
    learn(s, 'Writing');
    expect(pactProblem(s, s.players[0], s.players[1], 'borders')).toMatch(/at peace/);
    expect(pactProblem(s, s.players[0], s.players[1], 'borders', 10)).toBeNull();
    expect(pactProblem(s, s.players[0], s.players[1], 'defense', 10)).toMatch(/must know/);
    idle(s, { 0: { diplomacy: [{ kind: 'offer', to: 1, peace: 10, pact: 'borders', give: {}, take: {} }] } });
    const deal = s.deals!.find(d => d.from === 0)!;
    expect(deal.pact).toBe('borders');
    accept(s, deal.id);
    const t = s.turn;
    expect(pactBetween(s, 0, 1, 'borders')?.until).toBe(t + PACT_TURNS);
    expect(s.players[0].truces[1]).toBe(t + PACT_TURNS);
    expect(viewFor(s, 0).diplomacy!.rivals.find(r => r.id === 1)!.pacts!.find(x => x.kind === 'borders')!.until).toBe(t + PACT_TURNS);
  });

  it('without open borders, no stepping into another realm\'s land in peace', () => {
    const s = game();
    for (const p of s.players) if (!citiesOf(s, p.id).length) { const st = unitsOf(s, p.id).find(u => u.type === s.content.settler); if (st) foundCity(s, p.id, st.tile, true); }
    const terr = territory(s), g = gridOf(s);
    const c1 = citiesOf(s, 1)[0];
    let from = -1, to = -1;
    for (let t = 0; t < g.size && from < 0; t++) {
      if (terr[t] !== c1.id || t === c1.tile || s.terrain[t] === 'water' || unitAt(s, t)) continue;
      const n = g.neighbors(t).find(x => terr[x] < 0 && s.terrain[x] !== 'water' && s.terrain[x] !== 'mountains' && !unitAt(s, x));
      if (n !== undefined) { from = n; to = t; }
    }
    expect(from).toBeGreaterThanOrEqual(0);
    const u = spawnUnit(s, 0, Object.values(s.content.units).find(x => x.domain === 'land' && x.attack && !x.canWork && x.id !== s.content.settler)!.id, from);
    u.moved = false;
    expect(validPath(s, u, [to])).toEqual([to]); // at war: may go in
    s.players[0].truces[1] = s.players[1].truces[0] = s.turn + 10;
    expect(validPath(s, u, [to])).toEqual([]); // in peace: shut
    s.pacts = [{ kind: 'borders', a: 1, b: 0, until: s.turn + 30 }];
    expect(validPath(s, u, [to])).toEqual([to]); // open borders
  });

  it('a research agreement costs gold and pays research when it ends', () => {
    const s = game();
    learn(s, 'Writing'); learn(s, 'Philosophy');
    const cost = researchAgreementCost(s, 0, 1);
    expect(cost).toBeGreaterThanOrEqual(100);
    s.players[0].gold = s.players[1].gold = cost - 1;
    expect(pactProblem(s, s.players[0], s.players[1], 'research', 10)).toMatch(/gold/);
    s.players[0].gold = s.players[1].gold = cost + 5;
    idle(s, { 0: { diplomacy: [{ kind: 'offer', to: 1, peace: 10, pact: 'research', give: {}, take: {} }] } });
    const deal = s.deals!.find(d => d.from === 0)!;
    accept(s, deal.id);
    const x = pactBetween(s, 0, 1, 'research')!;
    expect(x).toBeTruthy();
    expect(s.players[0].gold!).toBeLessThan(cost);
    x.until = s.turn + 1;
    const before = s.players[0].research?.progress ?? 0;
    for (let i = 0; i < 6 && s.pacts!.length; i++) idle(s);
    expect(s.pacts!.some(y => y.kind === 'research')).toBe(false);
    expect(s.players[0].research!.progress).toBeGreaterThan(before);
  });

  it('a defensive pact: whoever attacks one is at war with both', () => {
    const s = game(3);
    s.pacts = [{ kind: 'defense', a: 1, b: 2, until: s.turn + 30 }];
    for (const [a, b] of [[0, 2], [1, 2]]) s.players[a].truces[b] = s.players[b].truces[a] = s.turn + 30;
    callAllies(s, 0, 1);
    expect(atWar(s, 0, 2)).toBe(true);
    expect(atWar(s, 1, 2)).toBe(false);
  });
});
