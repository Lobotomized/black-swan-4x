// The Civilization VI options: the Civ 6 tech tree, roster, combat, buildings, wonders and districts.
import { describe, expect, it } from 'vitest';
import {
  activePlayer, buildBlocker, citiesOf, cityTiles, civDamage, districtAdjacency, districtCap, districtCost, districtProblem, districtSiteProblem, gridOf, ponderPowerOf,
  resolveTurn, sequentialOn, playTurn, raiseDistrict, territory, researchCost, governmentProblem, cardsFit, loyaltyBreakdown, updateLoyalty, governorTitles, governorProblem, suzerainOf, envoyGift, grievanceAgainst, casusBelli, pactProblem, signPact, alliesOf, allianceLevel, visibleTiles, applyGovernorOrder, cityGovernor, GOVERNOR_SETTLE, joinProblem, joinUnits, battleMods, CORPS_BONUS, ARMY_BONUS, landWay, stepCost, wonderSites, wonderSiteProblem, victoryConditions, spreadProblem, debateProblem, chargesOf, theologicalCombat, spawnUnit, strikeDisaster, lowland, phaseAt, updateClimate, disasterChance,
} from '../src/core/engine';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import { runHooks } from '../src/core/rules';
import { MECHANIC_IDS, type GameState, type Mechanics, type Unit, type ToggleChoice } from '../src/core/types';
import { createGame } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import { CIV6_TREE } from '../src/gen/civ6tree';
import { CIV6_ROSTER } from '../src/gen/civ6units';
import { CIV6_CIVICS } from '../src/gen/civ6civics';
import { CIV6_CARD_NAMES, CIV6_GOVERNMENTS } from '../src/gen/civ6governments';
import { problems } from './invariants';

const civ5 = PRESETS.find(p => p.id === 'civilization')!;
/** The Civilization mode with its Civ 5 pieces swapped for these. */
export function civ6Mix(extra: Partial<Record<keyof Mechanics, ToggleChoice>>): Partial<Record<keyof Mechanics, ToggleChoice>> {
  return { ...presetMechanics(civ5), civTree: false, civUnits: false, civBuildings: false, civWonders: false, civTechYields: false, civEmbark: false, civRoads: false, civWorkerActions: false, civPacts: false, ...extra };
}
export const game6 = (extra: Partial<Record<keyof Mechanics, ToggleChoice>>, seed = 6001, players = 2) =>
  createGame({ seed, players: Array.from({ length: players }, () => ({ isAI: true })), mechanics: civ6Mix(extra), prebuilt: presetTree(civ5), shape: 'hex' });
export function play(s: GameState, turns: number) {
  for (let t = 0; s.winner === null && s.turn < turns && t < turns * 10; t++) {
    if (sequentialOn(s)) resolveTurn(s, [decideOrders(s, activePlayer(s))]); else playTurn(s, [], decideOrders);
  }
}
const ALL6 = { civ6Tree: true, civ6Units: true, civ6Combat: true, civ6Buildings: true, civ6Wonders: true, districts: true } as const;

describe('Civ 6 tech tree', () => {
  it('lays the techs of Civ 6 in their places, prerequisites always in earlier columns, and no tech known at the start', () => {
    const s = game6({ civ6Tree: true });
    expect(validateContent(s.content)).toEqual([]);
    const techs = Object.values(s.content.knowledge).filter(k => !k.tree && !k.partOf);
    expect(techs.length).toBe(CIV6_TREE.length);
    expect(techs.every(k => k.model && k.col !== undefined)).toBe(true);
    const byModel = new Map(techs.map(k => [k.model!, k]));
    for (const t of CIV6_TREE) for (const p of t.pre) expect(byModel.get(p)!.col!, `${t.civ} after ${p}`).toBeLessThan(byModel.get(t.civ)!.col!);
    expect(s.players[0].known).toEqual([]);
    // Civ 6's costs, in proportion: Pottery the cheapest, Future Tech the dearest
    expect(byModel.get('Pottery')!.cost!).toBeLessThan(byModel.get('Writing')!.cost!);
    expect(byModel.get('Future Tech')!.cost!).toBeGreaterThan(byModel.get('Robotics')!.cost!);
  });
  it('is never in play with the Civ 5 tree', () => {
    const s = game6({ civ6Tree: true, civTree: true });
    expect(s.settings.mechanics!.civ6Tree).toBe(false);
    expect(Object.values(s.content.knowledge).some(k => k.id.startsWith('c6t'))).toBe(false);
  });
});

describe('Civ 6 roster and combat', () => {
  it('brings Civ 6 units with their numbers on the Civ 5 scale, anti-cavalry bonuses, and support units only with support', () => {
    const s = game6({ civ6Units: true });
    const names = Object.values(s.content.units).map(u => u.name);
    for (const n of ['Brawlers', 'Spear Wall', 'Horse Raiders', 'Matchlocks']) expect(names).toContain(n);
    expect(Object.values(s.content.units).some(u => u.support)).toBe(false);
    const spear = Object.values(s.content.units).find(u => u.name === 'Spear Wall')!;
    expect(spear.civ!.vsMounted).toBeCloseTo(10 / 25);
    const mean = (d: { value: number }[]) => d.reduce((a, f) => a + f.value, 0) / d.length;
    expect(mean(spear.defense)).toBeCloseTo(25 / 2.5, 0);
    const sup = game6({ civ6Units: true, support: true });
    const supports = Object.values(sup.content.units).filter(u => u.support).map(u => u.name);
    expect(supports).toContain('Rams');
    expect(CIV6_ROSTER.filter(r => r.aid).length).toBeGreaterThanOrEqual(5);
  });
  it('deals 30 × e^(D / 25) at Civ 6\'s scale', () => {
    const s = game6({ civ6Combat: true });
    let even = 0, strong = 0;
    for (let i = 0; i < 200; i++) { even += civDamage(s, 10, 10).toDef; strong += civDamage(s, 14, 10).toDef; }
    expect(even / 200).toBeGreaterThan(27); expect(even / 200).toBeLessThan(33);
    // 4 of ours is 10 of Civ 6's: 30 × e^0.4 ≈ 44.8
    expect(strong / 200).toBeGreaterThan(41); expect(strong / 200).toBeLessThan(49);
  });
});

describe('districts', () => {
  it('off leaves no trace', () => {
    const s = game6({ civ6Buildings: true });
    expect(s.content.districts).toBeUndefined();
    expect(Object.values(s.content.knowledge).some(k => k.unlocks.district)).toBe(false);
    play(s, 30);
    expect(s.districts).toBeUndefined();
    expect(viewFor(s, 0).districts).toBeUndefined();
  });
  it('a Library needs a Scholars\' Quarter; the cap follows the citizens; adjacency counts what lies beside it', () => {
    const s = game6({ civ6Buildings: true, districts: true, settlerStart: false });
    const p = s.players[0], c = citiesOf(s, 0)[0];
    const lib = Object.values(s.content.buildings).find(b => b.name === 'Library')!;
    expect(lib.district).toBe('campus');
    p.known.push(...Object.values(s.content.knowledge).filter(k => k.unlocks.building === lib.id || k.unlocks.district === 'campus' || k.unlocks.district === 'holySite').map(k => k.id));
    expect(buildBlocker(s, p, c, `building:${lib.id}`)).toContain('Scholars');
    const terr = territory(s), tiles = cityTiles(s, c, terr).filter(t => t !== c.tile && s.terrain[t] !== 'water');
    const t = tiles.find(x => !districtSiteProblem(s, c, 'campus', x, terr))!;
    expect(t).toBeDefined();
    expect(districtCap(c)).toBe(1);
    // mountains beside it raise the bonus
    const before = districtAdjacency(s, 'campus', t);
    const n = gridOf(s).neighbors(t).find(x => x !== c.tile && s.terrain[x] !== 'mountains' && s.land?.[x] !== 'jungle')!;
    s.terrain[n] = 'mountains';
    expect(districtAdjacency(s, 'campus', t)).toBe(before + 1);
    const power = ponderPowerOf(s, p);
    raiseDistrict(s, c, 'campus', t);
    expect(ponderPowerOf(s, p)).toBe(power + districtAdjacency(s, 'campus', t));
    expect(buildBlocker(s, p, c, `building:${lib.id}`)).toBeNull();
    // one specialty district for a city of 1 to 3
    expect(districtProblem(s, p, c, 'holySite')).toContain('specialty');
    c.size = 4;
    expect(districtProblem(s, p, c, 'holySite')).toBeNull();
    // the cost rises with progress
    const cheap = districtCost(s, p, 'holySite');
    p.known.push(...Object.keys(s.content.knowledge).filter(k => !s.content.knowledge[k].tree).slice(0, 30));
    expect(districtCost(s, p, 'holySite')).toBeGreaterThan(cheap);
  });
  it('the AI builds districts, and every Civ 6 option plays a sound match together', () => {
    const s = game6(ALL6, 6002, 3);
    expect(validateContent(s.content)).toEqual([]);
    play(s, 80);
    expect(problems(s)).toEqual([]);
    expect(Object.keys(s.districts ?? {}).length).toBeGreaterThan(2);
    for (const p of s.players) expect(() => JSON.stringify(viewFor(s, p.id))).not.toThrow();
  });
});

describe('the Civ 6 options leave Civ 5 alone', () => {
  it('every Civ 6 option is off by default', () => {
    for (const id of MECHANIC_IDS.filter(x => x.startsWith('civ6') || x === 'districts')) expect(presetMechanics(civ5)[id]).toBe(false);
  });
});

/** Plays like play(), keeping every event of the match. */
function playAll(s: GameState, turns: number) {
  const all = [...s.events];
  for (let t = 0; s.winner === null && s.turn < turns && t < turns * 10; t++) {
    const seen = new Set(s.events);
    if (sequentialOn(s)) resolveTurn(s, [decideOrders(s, activePlayer(s))]); else playTurn(s, [], decideOrders);
    all.push(...s.events.filter(e => !seen.has(e)));
  }
  return all;
}

describe('Builder charges', () => {
  it('raises works in a round with 3 charges a worker, and leaves no trace when off', () => {
    const s = game6({ builderCharges: true }, 6011);
    expect(s.events[0].text).toContain('builder charges');
    const ev = playAll(s, 90);
    expect(problems(s)).toEqual([]);
    expect(ev.filter(e => /A Worker of .* raised a/.test(e.text)).length).toBeGreaterThan(0);
    expect(ev.filter(e => /used its last charge/.test(e.text)).length).toBeGreaterThan(0);
    expect(Object.values(s.units).every(u => (u.spent ?? 0) < 3)).toBe(true);
    for (let p = 0; p < 2; p++) for (const u of viewFor(s, p).units.filter(x => x.mine && x.workHere)) expect(u.charges).toBeGreaterThan(0);

    const off = game6({}, 6011);
    expect(off.events[0].text).not.toContain('charge');
    const offEv = playAll(off, 90);
    expect(Object.values(off.units).some(u => u.spent !== undefined)).toBe(false);
    expect(offEv.some(e => /charge/.test(e.text))).toBe(false);
    for (let p = 0; p < 2; p++) expect(viewFor(off, p).units.some(u => u.charges !== undefined)).toBe(false);
  }, 120000);
});

describe('Eurekas and Inspirations', () => {
  it('gives Civ 6 techs their Eurekas, earns them by feats, and makes research 40% cheaper', () => {
    const s = game6({ civ6Tree: true, boosts: true, cultureTree: true }, 6021);
    expect(validateContent(s.content)).toEqual([]);
    const sailing = Object.values(s.content.knowledge).find(k => k.model === 'Sailing')!;
    expect(sailing.boost).toEqual({ kind: 'coastal', n: 1 });
    expect(Object.values(s.content.knowledge).find(k => k.model === 'Pottery')!.boost).toBeUndefined();
    expect(Object.values(s.content.knowledge).filter(k => k.tree === 'culture' && !k.partOf).every(k => k.boost)).toBe(true);
    expect(s.events[0].text).toContain('Eurekas and Inspirations');
    const p = s.players[0], full = researchCost(s, p, sailing.id);
    p.boosted = [sailing.id];
    expect(researchCost(s, p, sailing.id)).toBe(Math.max(2, Math.round(full * 0.6)));
    expect(viewFor(s, 0).atlas!.find(n => n.id === sailing.id)?.boost).toMatchObject({ name: 'Eureka', done: true });
    p.boosted = [];
    const ev = playAll(s, 60);
    expect(problems(s)).toEqual([]);
    expect(ev.some(e => e.kind === 'boost' && /^Eureka!/.test(e.text))).toBe(true);
    expect(ev.some(e => e.kind === 'boost' && /^Inspiration!/.test(e.text))).toBe(true);
  }, 120000);
  it('leaves no trace when off', () => {
    const s = game6({ civ6Tree: true, cultureTree: true }, 6021);
    expect(Object.values(s.content.knowledge).some(k => k.boost)).toBe(false);
    expect(s.events[0].text).not.toContain('Eureka');
    const ev = playAll(s, 40);
    expect(ev.some(e => e.kind === 'boost')).toBe(false);
    expect(s.players.some(p => p.boosted)).toBe(false);
    expect(viewFor(s, 0).atlas!.some(n => n.boost)).toBe(false);
  }, 120000);
});

describe('Civ 6 civics', () => {
  it('lays the civics in their places with what the Culture tree held, Inspirations and civic districts', () => {
    const s = game6({ civ6Tree: true, civ6Civics: true, cultureTree: true, boosts: true, districts: true }, 6031);
    expect(validateContent(s.content)).toEqual([]);
    const civics = Object.values(s.content.knowledge).filter(k => k.tree === 'culture' && !k.partOf);
    expect(civics.length).toBe(CIV6_CIVICS.length);
    expect(Object.values(s.content.knowledge).filter(k => k.tree === 'culture').every(k => k.id.startsWith('c6c'))).toBe(true);
    const byModel = new Map(civics.map(k => [k.model!, k]));
    for (const t of CIV6_CIVICS) for (const p of t.pre) expect(byModel.get(p)!.col!, `${t.civ} after ${p}`).toBeLessThan(byModel.get(t.civ)!.col!);
    expect(byModel.get('Drama and Poetry')!.unlocks.district ?? s.content.knowledge[byModel.get('Drama and Poetry')!.bundle!.find(b => s.content.knowledge[b].unlocks.district === 'theater')!]?.unlocks.district).toBe('theater');
    expect(byModel.get('Early Empire')!.boost).toEqual({ kind: 'size', n: 6 });
    expect(byModel.get('Code of Laws')!.boost).toBeUndefined();
    expect(s.events[0].text).toContain('Civ 6 civics');
    play(s, 60);
    expect(problems(s)).toEqual([]);
    expect(s.players.some(p => p.known.some(id => id.startsWith('c6c')))).toBe(true);
  }, 120000);
  it('leaves the Culture tree as it was when off', () => {
    const a = game6({ cultureTree: true }, 6031), b = createGame({ ...{ seed: 6031, players: [{ isAI: true }, { isAI: true }] }, mechanics: civ6Mix({ cultureTree: true, civ6Civics: false }), prebuilt: presetTree(civ5), shape: 'hex' });
    expect(JSON.stringify(a.content)).toBe(JSON.stringify(b.content));
    expect(Object.keys(a.content.knowledge).some(id => id.startsWith('c6c'))).toBe(false);
    expect(a.events[0].text).not.toContain('Civ 6 civics');
  });
});

describe('Civ 6 governments', () => {
  it('brings Civ 6 governments and cards with their civics, slots, and wildcard-only great-person cards', () => {
    const s = game6({ civ6Tree: true, civ6Civics: true, cultureTree: true, governments: true, civ6Governments: true }, 6041);
    expect(validateContent(s.content)).toEqual([]);
    const gc = s.content.governments!;
    const govs = Object.values(gc.governments);
    expect(govs.map(g => g.model)).toEqual(CIV6_GOVERNMENTS.map(g => g.civ));
    expect(govs.find(g => g.model === 'Democracy')!.slots).toEqual({ military: 1, economic: 3, diplomatic: 2, wildcard: 2 });
    for (const g of govs) expect(s.content.knowledge[g.civic!]?.tree).toBe('culture');
    const cards = Object.values(gc.cards);
    expect(cards.length).toBe(CIV6_CIVICS.reduce((n, t) => n + (t.cards?.length ?? 0), 0));
    for (const x of cards) { expect(s.content.knowledge[x.civic!]?.model).toBeTruthy(); expect(x.name).toBe(CIV6_CARD_NAMES[x.model!]); }
    const p = s.players[0], chief = govs.find(g => g.model === 'Chiefdom')!, demo = govs.find(g => g.model === 'Democracy')!;
    expect(governmentProblem(s, p, chief.id)).toMatch(/^needs /);
    p.known.push(chief.civic!);
    expect(governmentProblem(s, p, chief.id)).toBe('');
    expect(governmentProblem(s, p, demo.id)).toMatch(/^needs /);
    const wild = cards.find(x => x.wild)!;
    expect(cardsFit(s, { military: 1, economic: 1, diplomatic: 0, wildcard: 0 }, [wild.id])).toBe(false);
    expect(cardsFit(s, { military: 0, economic: 0, diplomatic: 0, wildcard: 1 }, [wild.id])).toBe(true);
    expect(s.events[0].text).toContain('Civ 6 governments');
    p.known.pop();
    play(s, 60);
    expect(problems(s)).toEqual([]);
    expect(s.players.some(q => q.government === chief.id)).toBe(true);
  }, 120000);
  it('leaves generated governments when off', () => {
    const s = game6({ civ6Tree: true, civ6Civics: true, cultureTree: true, governments: true }, 6041);
    expect(Object.values(s.content.governments!.governments).some(g => g.model || g.civic)).toBe(false);
    expect(Object.values(s.content.governments!.cards).some(g => g.model || g.wild)).toBe(false);
  });
});

describe('Loyalty', () => {
  it('pulls a small city toward the big foreign city beside it until it declares for it', () => {
    const s = game6({ loyalty: true }, 6051);
    expect(s.events[0].text).toContain('loyalty');
    play(s, 3);
    const cap0 = citiesOf(s, 0).find(c => c.capital)!, cap1 = citiesOf(s, 1).find(c => c.capital)!;
    const g = gridOf(s);
    const tile = [...g.neighbors(cap1.tile)].find(t => s.terrain[t] !== 'water' && s.terrain[t] !== 'mountains' && !Object.values(s.cities).some(c => c.tile === t))!;
    const id = s.nextId++;
    s.cities[id] = { ...structuredClone(cap0), id, tile, capital: false, name: 'Outpost', size: 1, build: null, progress: 0, loyalty: 3 };
    cap1.size = 8; s.players[0].explored[tile] = true;
    const b = loyaltyBreakdown(s, s.cities[id]);
    expect(b.total).toBeLessThan(-3);
    expect(b.parts[0]).toMatchObject({ label: 'foreign citizens nearby', amount: -20 });
    expect(loyaltyBreakdown(s, cap0).parts.some(p => p.label === 'the capital' && p.amount === 8)).toBe(true);
    expect(viewFor(s, 0).cities.find(c => c.id === id)?.loyalty).toMatchObject({ now: 3, share: 0 });
    updateLoyalty(s, territory(s));
    expect(s.cities[id].owner).toBe(1);
    expect(s.cities[id].loyalty).toBe(50);
    expect(s.events.some(e => /declared for/.test(e.text))).toBe(true);
    cap0.loyalty = 0.5; cap0.size = 1; updateLoyalty(s, territory(s));
    expect(cap0.owner).toBe(0);
  }, 120000);
  it('leaves no trace when off', () => {
    const s = game6({}, 6051);
    play(s, 40);
    expect(Object.values(s.cities).some(c => c.loyalty !== undefined)).toBe(false);
    expect(viewFor(s, 0).cities.some(c => c.loyalty)).toBe(false);
    expect(s.events[0].text).not.toContain('loyalty');
  }, 120000);
});

describe('Governors', () => {
  it('earns titles, appoints, promotes and establishes governors after 5 rounds', () => {
    const s = game6({ governors: true, loyalty: true, cultureTree: true }, 6061);
    expect(s.events[0].text).toContain('governors');
    play(s, 4);
    const p = s.players[0], cap = citiesOf(s, 0).find(c => c.capital)!;
    const cult = Object.values(s.content.knowledge).filter(k => k.tree === 'culture' && !k.partOf).slice(0, 6).map(k => k.id);
    p.known.push(...cult.filter(id => !p.known.includes(id)));
    expect(governorTitles(s, p)).toBeGreaterThanOrEqual(2);
    p.governors = {};
    expect(governorProblem(s, p, { promote: 'builder' })).toBe('not appointed');
    applyGovernorOrder(s, p, { appoint: 'builder' });
    applyGovernorOrder(s, p, { promote: 'builder' });
    applyGovernorOrder(s, p, { assign: { id: 'builder', city: cap.id } });
    expect(p.governors.builder).toMatchObject({ rank: 2, city: cap.id, since: s.turn });
    expect(cityGovernor(s, cap)).toBeUndefined();
    const before = loyaltyBreakdown(s, cap).total;
    s.turn += GOVERNOR_SETTLE;
    expect(cityGovernor(s, cap)).toEqual({ id: 'builder', rank: 2 });
    expect(loyaltyBreakdown(s, cap).total).toBe(before + 8);
    expect(viewFor(s, 0).governors!.list.find(g => g.id === 'builder')).toMatchObject({ rank: 2, city: cap.id, settlesIn: 0 });
    s.turn -= GOVERNOR_SETTLE;
    play(s, 60);
    expect(problems(s)).toEqual([]);
    expect(s.players.some(q => q.id !== 0 && Object.values(q.governors ?? {}).some(g => g.city !== undefined))).toBe(true);
  }, 120000);
  it('leaves no trace when off', () => {
    const s = game6({ cultureTree: true }, 6061);
    play(s, 40);
    expect(s.players.some(p => p.governors)).toBe(false);
    expect(viewFor(s, 0).governors).toBeUndefined();
    expect(s.events[0].text).not.toContain('governors');
  }, 120000);
});

describe('Golden and dark ages', () => {
  it('scores moments and judges ages when the world enters a new era', () => {
    const s = game6({ ages: true, loyalty: true }, 6071, 3);
    expect(s.events[0].text).toContain('golden and dark ages');
    const ev = playAll(s, 90);
    expect(problems(s)).toEqual([]);
    const judged = ev.filter(e => e.kind === 'age');
    expect(judged.length).toBeGreaterThan(0);
    expect(s.ages!.era).toBeGreaterThan(1);
    const p = s.players[0], c = citiesOf(s, 0)[0];
    if (c) {
      p.age = { score: 0, kind: 'golden', seen: p.age?.seen ?? [] };
      expect(loyaltyBreakdown(s, c).parts).toContainEqual({ label: 'a golden age', amount: 5 });
      expect(viewFor(s, 0).age).toMatchObject({ kind: 'golden', dark: 4, golden: 12 });
    }
  }, 120000);
  it('leaves no trace when off', () => {
    const s = game6({}, 6071, 3);
    const ev = playAll(s, 60);
    expect(s.ages).toBeUndefined();
    expect(s.players.some(p => p.age)).toBe(false);
    expect(ev.some(e => e.kind === 'age')).toBe(false);
    expect(viewFor(s, 0).age).toBeUndefined();
  }, 120000);
});

describe('Envoys', () => {
  it('sends envoys, makes friends and suzerains, and gold buys nothing', () => {
    const s = game6({ cityStates: true, envoys: true }, 6081, 3);
    expect(s.events[0].text).toContain('envoys');
    const ev = playAll(s, 60);
    expect(problems(s)).toEqual([]);
    const minors = s.players.filter(p => p.minor);
    expect(minors.length).toBeGreaterThan(0);
    expect(minors.some(m => Object.keys(m.minor!.envoys ?? {}).length)).toBe(true);
    for (const m of minors) { expect(m.minor!.influence).toEqual({}); if (m.minor!.ally !== undefined) expect(suzerainOf(m)).toBe(m.minor!.ally); }
    expect(ev.some(e => /sends an envoy/.test(e.text))).toBe(true);
    const p = s.players[0], m = minors[0];
    m.minor!.envoys = { [p.id]: 3 }; delete m.minor!.ally;
    expect(suzerainOf(m)).toBe(p.id);
    m.minor!.ally = p.id; m.minor!.envoys[1] = 3;
    expect(suzerainOf(m)).toBe(p.id);
    expect(envoyGift(m, p.id)).toBe(6);
    const v = viewFor(s, 0).cityStates!;
    expect(v.envoys).toBeDefined();
    expect(v.goldOn).toBe(false);
  }, 120000);
  it('leaves no trace when off', () => {
    const s = game6({ cityStates: true }, 6081, 3);
    const ev = playAll(s, 40);
    expect(s.players.some(p => p.minor?.envoys)).toBe(false);
    expect(ev.some(e => /envoy/.test(e.text))).toBe(false);
    expect(viewFor(s, 0).cityStates!.envoys).toBeUndefined();
  }, 120000);
});

describe('Grievances, alliances and emergencies', () => {
  it('takes a city: grievances, a casus belli and an emergency; alliances share sight and wars', () => {
    const s = game6({ peace: true, grievances: true, alliances: true, emergencies: true }, 6091, 3);
    expect(s.events[0].text).toMatch(/grievances.*alliances.*emergencies/);
    play(s, 3);
    const [a, b, c] = s.players;
    const capB = citiesOf(s, b.id).find(x => x.capital)!;
    runHooks(s, 'cityTaken', capB, b.id, a.id);
    expect(grievanceAgainst(b, a.id)).toBe(40);
    expect(casusBelli(s, b.id, a.id)).toBe(true);
    expect(s.emergencies).toEqual([{ target: a.id, city: capB.id, until: s.turn + 30, members: [b.id, c.id] }]);
    // an alliance between b and c: sight is shared
    const until = s.turn + 30;
    b.truces[c.id] = until; c.truces[b.id] = until;
    expect(pactProblem(s, b, c, 'alliance')).toBeNull();
    signPact(s, b, c, 'alliance');
    expect(alliesOf(s, b.id)).toEqual([c.id]);
    expect(allianceLevel(s, b.id, c.id)).toBe(1);
    const capC = citiesOf(s, c.id).find(x => x.capital)!;
    expect(visibleTiles(s, b.id).has(capC.tile)).toBe(true);
    expect(viewFor(s, b.id).civ6Diplo).toMatchObject({ alliances: [{ id: c.id, level: 1 }], emergencies: [{ target: a.id, member: true }] });
    const ev = playAll(s, 40);
    expect(problems(s)).toEqual([]);
    expect(ev.some(e => e.kind === 'emergency')).toBe(true);
  }, 120000);
  it('leaves no trace when off', () => {
    const s = game6({ peace: true }, 6091, 3);
    const ev = playAll(s, 40);
    expect(s.players.some(p => p.grievances)).toBe(false);
    expect(s.emergencies).toBeUndefined();
    expect((s.pacts ?? []).some(x => x.kind === 'alliance')).toBe(false);
    expect(ev.some(e => e.kind === 'grievance' || e.kind === 'emergency')).toBe(false);
    expect(viewFor(s, 0).civ6Diplo).toBeUndefined();
  }, 120000);
});

describe('Corps and armies', () => {
  /** a copy of a fighter of player 0, on a free land tile next to it */
  function twin(s: GameState): [Unit, Unit] {
    const u = Object.values(s.units).find(x => x.owner === 0 && !s.content.units[x.type].canFound && !s.content.units[x.type].canWork && x.domain === 'land')!;
    const g = gridOf(s), t = g.neighbors(u.tile).find(n => s.terrain[n] !== 'water' && !Object.values(s.units).some(x => x.tile === n) && !Object.values(s.cities).some(c => c.tile === n))!;
    const v: Unit = { ...structuredClone(u), id: s.nextId++, tile: t, startTile: t };
    delete v.formation;
    s.units[v.id] = v;
    return [u, v];
  }
  const deepest = (s: GameState) => Object.values(s.content.knowledge).filter(k => !k.tree).sort((a, b) => b.tier - a.tier)[0].id;
  it('two units join into a corps, three into an army, each fighting stronger', () => {
    const s = game6({ corps: true }, 6101);
    expect(s.events[0].text).toMatch(/corps and armies/);
    const [u, v] = twin(s);
    expect(joinProblem(s, v, u)).toMatch(/Nationalism/);
    s.players[0].known.push(deepest(s));
    expect(joinProblem(s, v, u)).toBeUndefined();
    expect(viewFor(s, 0).units.find(x => x.id === v.id)!.joinable).toContain(u.id);
    runHooks(s, 'choices', new Map([[0, { player: 0, units: [{ unit: v.id, join: u.id }], cities: [] }]]));
    expect(s.units[v.id]).toBeUndefined();
    expect(u.formation).toBe(2);
    expect(battleMods(s, u, 'attack').why).toContain(`Corps +${CORPS_BONUS * 100}%`);
    const [, w] = twin(s);
    expect(joinProblem(s, w, u)).toBeUndefined();
    joinUnits(s, w, u);
    expect(u.formation).toBe(3);
    expect(viewFor(s, 0).units.find(x => x.id === u.id)!.formation).toBe('Army');
    expect(battleMods(s, u, 'defense').why).toContain(`Army +${ARMY_BONUS * 100}%`);
    const [, x] = twin(s);
    expect(joinProblem(s, x, u)).toMatch(/three units/);
    const ev = playAll(s, 60);
    expect(ev.filter(e => e.kind === 'corps').length).toBeGreaterThan(0);
    expect(problems(s)).toEqual([]);
  }, 120000);
  it('leaves no trace when off', () => {
    const s = game6({}, 6101);
    const [u, v] = twin(s);
    s.players[0].known.push(deepest(s));
    expect(joinProblem(s, v, u)).toBeDefined();
    runHooks(s, 'choices', new Map([[0, { player: 0, units: [{ unit: v.id, join: u.id }], cities: [] }]]));
    expect(s.units[v.id]).toBeDefined();
    play(s, 40);
    expect(Object.values(s.units).some(x => x.formation)).toBe(false);
    expect(viewFor(s, 0).units.some(x => x.formation || x.joinable)).toBe(false);
  }, 120000);
});

describe('Trader roads', () => {
  /** two cities of player 0's capital's landmass, 3-10 tiles apart: a second city founded for the test */
  function route(s: GameState) {
    play(s, 3);
    const cap = citiesOf(s, 0)[0], g = gridOf(s);
    const t = [...Array(s.terrain.length).keys()].find(x => g.distance(x, cap.tile) >= 4 && g.distance(x, cap.tile) <= 6 && s.terrain[x] !== 'water' && landWay(s, cap.tile, x).length > 0 && !Object.values(s.units).some(u => u.tile === x))!;
    const c = { ...structuredClone(cap), id: s.nextId++, tile: t, capital: false, name: 'Testford', buildings: [] };
    s.cities[c.id] = c;
    return [cap, c] as const;
  }
  it('a new route lays a road, and roads make moving cheaper', () => {
    const s = game6({ tradeRoutes: true, traderRoads: true }, 6111);
    expect(s.events[0].text).toMatch(/trader roads/);
    const [a, b] = route(s);
    runHooks(s, 'routeOpened', a, b);
    const way = landWay(s, a.tile, b.tile);
    expect(way.slice(0, -1).every(t => s.roads?.[t] === 1)).toBe(true);
    const u = Object.values(s.units).find(x => x.owner === 0 && x.domain === 'land')!;
    expect(stepCost(s, u, a.tile, way[0])).toBe(0.5);
    s.players[0].explored.fill(true);
    expect(viewFor(s, 0).roads?.length).toBe(way.length - 1);
    play(s, 40);
    expect(problems(s)).toEqual([]);
  }, 120000);
  it('leaves no trace when off', () => {
    const s = game6({ tradeRoutes: true }, 6111);
    const [a, b] = route(s);
    runHooks(s, 'routeOpened', a, b);
    expect(s.roads).toBeUndefined();
    play(s, 60);
    expect(s.roads).toBeUndefined();
    expect(viewFor(s, 0).roads).toBeUndefined();
  }, 120000);
});

describe('Wonders on tiles', () => {
  const extra = { ...ALL6, tileWonders: true } as const;
  it('a wonder needs a tile that fits it, and takes it when raised', () => {
    const s = game6(extra, 6121);
    expect(s.events[0].text).toMatch(/wonders on tiles/);
    play(s, 3);
    const c = citiesOf(s, 0)[0], p = s.players[0];
    const w = Object.values(s.content.buildings).find(b => b.wonder && b.site && wonderSites(s, c, b.id).length)!;
    expect(w).toBeDefined();
    p.known.push(Object.values(s.content.knowledge).find(k => k.unlocks.building === w.id)!.id);
    expect(buildBlocker(s, p, c, `building:${w.id}`)).toBe('pick a tile for it');
    const [t] = wonderSites(s, c, w.id);
    const bad = cityTiles(s, c).find(x => wonderSiteProblem(s, c, w.id, x) !== null && x !== c.tile)!;
    expect(buildBlocker(s, p, c, `building:${w.id}:${bad}`)).not.toBeNull();
    expect(viewFor(s, 0).cities.find(x => x.id === c.id)!.buildOptions!.find(o => o.id === `building:${w.id}`)!.sites).toContain(t);
    c.build = `building:${w.id}:${t}`;
    c.buildings.push(w.id);
    runHooks(s, 'built', c, c.build);
    expect(s.wonderTiles).toEqual({ [t]: w.id });
    expect(viewFor(s, 0).wonderTiles).toEqual([{ tile: t, id: w.id, name: w.name, owner: 0 }]);
    play(s, 60);
    expect(problems(s)).toEqual([]);
  }, 120000);
  it('the AI raises wonders on tiles', () => {
    const s = game6(extra, 6122);
    play(s, 120);
    expect(Object.keys(s.wonderTiles ?? {}).length).toBeGreaterThan(0);
    expect(problems(s)).toEqual([]);
  }, 180000);
  it('leaves no trace when off', () => {
    const s = game6(ALL6, 6122);
    play(s, 120);
    expect(s.wonderTiles).toBeUndefined();
    expect(viewFor(s, 0).wonderTiles).toBeUndefined();
    expect(Object.values(s.cities).some(c => c.build?.split(':').length === 3 && c.build.startsWith('building:'))).toBe(false);
  }, 180000);
});

describe('Religious victory', () => {
  it('a religion followed by most cities of every realm wins', () => {
    const s = game6({ religion: true, winReligion: true }, 6131);
    expect(s.events[0].text).toMatch(/followed by more than half the cities of every realm/);
    play(s, 4);
    const [a] = s.players;
    a.faith = { amount: 0, pantheon: 'production', founder: 'production', holy: citiesOf(s, a.id)[0].id };
    expect(victoryConditions(s).find(c => c.id === 'religion')!.progress.find(x => x.player === a.id)!.value).toBe(0);
    for (const c of Object.values(s.cities)) c.faith = a.id;
    play(s, s.turn + 1);
    expect(s.winner).toBe(a.id);
    expect(s.winReason).toBe('religion');
  }, 120000);
  it('leaves no trace when off', () => {
    const s = game6({ religion: true }, 6131);
    play(s, 4);
    const [a] = s.players;
    a.faith = { amount: 0, pantheon: 'production', founder: 'production', holy: citiesOf(s, a.id)[0].id };
    for (const c of Object.values(s.cities)) c.faith = a.id;
    play(s, s.turn + 1);
    expect(s.winReason).not.toBe('religion');
    expect(victoryConditions(s).some(c => c.id === 'religion')).toBe(false);
  }, 120000);
});

describe('Religious units and theological combat', () => {
  function founded(s: GameState) {
    play(s, 4);
    for (const p of s.players.filter(x => !x.minor && !x.wild)) {
      const cap = citiesOf(s, p.id).find(c => c.capital)!;
      p.faith = { amount: 200, pantheon: 'production', founder: 'production', holy: cap.id };
      cap.faith = p.id;
    }
  }
  it('faith buys missionaries and apostles, which spread religion and fight', () => {
    const s = game6({ religion: true, theology: true }, 6141);
    expect(s.events[0].text).toMatch(/religious units/);
    expect(s.content.units.missionary.religious).toBe('missionary');
    founded(s);
    const [a, b] = s.players, capA = citiesOf(s, a.id).find(c => c.capital)!;
    expect(viewFor(s, a.id).faith!.units![0].cities.find(c => c.id === capA.id)!.problem).toBeUndefined();
    runHooks(s, 'choices', new Map([[a.id, { player: a.id, units: [], cities: [], religion: { buy: [{ unit: 'missionary', city: capA.id }, { unit: 'apostle', city: capA.id }] } }]]));
    expect(a.faith!.amount).toBe(100);
    const [mis, apo] = Object.values(s.units).filter(u => u.owner === a.id && s.content.units[u.type].religious).sort((x, y) => x.id - y.id);
    expect([mis.type, apo.type]).toEqual(['missionary', 'apostle']);
    expect(s.events.filter(e => /sends out/.test(e.text))).toHaveLength(2);
    // spread: a city of b's that is not its holy city, with the missionary beside it
    const g = gridOf(s), capB = citiesOf(s, b.id).find(c => c.capital)!;
    const town = { ...structuredClone(capB), id: s.nextId++, capital: false, name: 'Faithville', tile: g.neighbors(capB.tile).flatMap(n => g.neighbors(n)).find(t => g.distance(t, capB.tile) === 2 && s.terrain[t] !== 'water' && !Object.values(s.units).some(u => u.tile === t))!, faith: undefined };
    s.cities[town.id] = town;
    mis.tile = g.neighbors(town.tile).find(t => s.terrain[t] !== 'water' && !Object.values(s.units).some(u => u.tile === t) && !Object.values(s.cities).some(c => c.tile === t))!;
    expect(spreadProblem(s, mis, capB)).not.toBeNull();
    expect(viewFor(s, a.id).units.find(u => u.id === mis.id)!.religious!.spread).toContain(town.id);
    runHooks(s, 'choices', new Map([[a.id, { player: a.id, units: [{ unit: mis.id, spread: town.id }], cities: [] }]]));
    expect(town.pull).toEqual({ by: a.id, points: 10 });
    runHooks(s, 'choices', new Map([[a.id, { player: a.id, units: [{ unit: mis.id, spread: town.id }], cities: [] }]]));
    expect(town.faith).toBe(a.id);
    expect(chargesOf(s, mis)).toBe(1);
    // theological combat: b's missionary beside a's apostle
    const bm = spawnUnit(s, b.id, 'missionary', g.neighbors(apo.tile).find(t => s.terrain[t] !== 'water' && !Object.values(s.units).some(u => u.tile === t) && !Object.values(s.cities).some(c => c.tile === t))!);
    expect(debateProblem(s, bm, apo)).toMatch(/Apostle/);
    for (let i = 0; i < 6 && s.units[bm.id] && s.units[apo.id]; i++) theologicalCombat(s, apo, bm);
    expect(!!s.units[bm.id] && !!s.units[apo.id]).toBe(false);
    expect(s.events.some(e => e.kind === 'theology')).toBe(true);
    const ev = playAll(s, 60);
    expect(problems(s)).toEqual([]);
    expect(ev.some(e => e.kind === 'faith' && /sends out/.test(e.text))).toBe(true);
  }, 180000);
  it('leaves no trace when off', () => {
    const s = game6({ religion: true }, 6141);
    expect(s.content.units.missionary).toBeUndefined();
    founded(s);
    const ev = playAll(s, 60);
    expect(Object.values(s.units).some(u => s.content.units[u.type]?.religious || u.zeal !== undefined)).toBe(false);
    expect(ev.some(e => e.kind === 'theology')).toBe(false);
    expect(viewFor(s, 0).faith!.units).toBeUndefined();
    expect(ev.some(e => /mission to/.test(e.text))).toBe(true);
  }, 180000);
});

describe('Natural disasters and climate change', () => {
  it('disasters strike, wreck works and leave richer land; the climate warms and the seas rise', () => {
    const s = createGame({ seed: 6151, players: [{ isAI: true }, { isAI: true }], mechanics: civ6Mix({ disasters: true, climate: true, health: true }), prebuilt: presetTree(civ5), shape: 'hex', expansion: { disasters: 4 } });
    expect(s.settings.disasters).toBe(4);
    expect(s.events[0].text).toMatch(/natural disasters at intensity 4.*climate change/);
    play(s, 3);
    const c = citiesOf(s, 0)[0], g = gridOf(s);
    const t = g.neighbors(c.tile).find(x => s.terrain[x] !== 'water' && s.terrain[x] !== 'mountains')!;
    (s.works ??= {})[t] = Object.keys(s.content.works ?? { w: 1 })[0];
    strikeDisaster(s, 'eruption', g.neighbors(t).find(x => x !== c.tile && s.terrain[x] !== 'water') ?? t);
    expect(s.events.some(e => e.kind === 'disaster')).toBe(true);
    expect(Object.keys(s.fertile ?? {}).length).toBeGreaterThan(0);
    const [ft] = Object.keys(s.fertile!).map(Number);
    s.players[0].explored[ft] = true;
    expect(viewFor(s, 0).fertile![ft]).toEqual(s.fertile![ft]);
    // climate: past the third phase's mark, the low coast drowns
    const low = lowland(s).length;
    expect(low).toBeGreaterThan(0);
    s.climate = { co2: phaseAt(s, 3), phase: 0 };
    updateClimate(s);
    expect(s.climate.phase).toBe(3);
    expect(lowland(s).length).toBeLessThan(low);
    expect(viewFor(s, 0).climate).toMatchObject({ phase: 3, next: phaseAt(s, 4) });
    expect(disasterChance(s)).toBe(3 * 4 + 2 * 3);
    const ev = playAll(s, 120);
    expect(problems(s)).toEqual([]);
    expect(ev.some(e => e.kind === 'disaster')).toBe(true);
  }, 180000);
  it('leaves no trace when off', () => {
    const s = createGame({ seed: 6151, players: [{ isAI: true }, { isAI: true }], mechanics: civ6Mix({ health: true }), prebuilt: presetTree(civ5), shape: 'hex', expansion: { disasters: 4 } });
    expect(s.settings.disasters).toBeUndefined();
    const ev = playAll(s, 120);
    expect(ev.some(e => e.kind === 'disaster' || e.kind === 'climate')).toBe(false);
    expect(s.fertile).toBeUndefined();
    expect(s.climate).toBeUndefined();
    expect(viewFor(s, 0).climate).toBeUndefined();
    expect(viewFor(s, 0).fertile).toBeUndefined();
  }, 180000);
});
