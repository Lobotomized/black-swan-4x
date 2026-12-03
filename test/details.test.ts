import { describe, expect, it } from 'vitest';
import { Grid } from '../src/core/grid';
import { foundCity, ponderBreakdown, resolveTurn, spawnUnit } from '../src/core/engine';
import type { Content, Die, Effect, GameState, Orders, Terrain, UnitTypeDef } from '../src/core/types';
import { createGame, DEFAULT_SETTINGS } from '../src/gen/game';
import { generateMap } from '../src/gen/map';
import { generateContent, validateContent } from '../src/gen/content';
import { validateEffect } from '../src/gen/effects';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';

const die = (...v: number[]): Die => v.map(value => ({ value }));
function unitDef(id: string, attack: Die, defense: Die, movement = 2, extra: Partial<UnitTypeDef> = {}): UnitTypeDef {
  return { id, name: id, attack, defense, movement, ponderPower: 0, canFound: false, domain: 'land', cost: 5, resources: {}, food: 1, tags: [], effects: [], tier: 1, sigil: 0, ...extra };
}
const passive = (id: string, action: Effect['action']): Effect => ({ id, trigger: 'passive', conditions: [], action, target: 'self', chance: 1, cost: 0, text: id, name: id });

/** 10x10 square grid; column x >= 5 is water. */
function testState(units: UnitTypeDef[] = [], effects: Effect[] = []): GameState {
  const content: Content = {
    resources: {}, buildings: {}, effects: Object.fromEntries(effects.map(e => [e.id, e])), knowledge: {}, techs: {},
    units: { settler: { ...unitDef('settler', die(1), die(1)), canFound: true }, ...Object.fromEntries(units.map(u => [u.id, u])) },
    terrainResources: { plains: [], forest: [], hills: [], mountains: [], desert: [], water: [] },
    settler: 'settler', cityDefense: die(1, 2, 3, 4, 5, 6),
  };
  const w = 10, h = 10;
  const mk = (id: number) => ({
    id, name: `P${id}`, color: '#000', alive: true, isAI: false, known: [], resources: {}, ponder: {}, ponderTopic: '', ponderMods: [],
    found: {}, upgrades: [], studied: [], techLevels: {}, unitMods: {}, globalEffects: [], seenFaces: {}, seenUnitTypes: [],
    explored: new Array(w * h).fill(true), truces: {}, truceCooldown: {}, barren: [],
    // rules tests run without cities: plenty of Food so nobody starves
    foodMods: [{ amount: 99, until: 0, source: "test" }],
  });
  const terrain = Array.from({ length: w * h }, (_, i) => (i % w >= 5 ? 'water' : 'plains') as Terrain);
  return {
    version: 2, deposits: new Array(w * h).fill(null), seed: 1, turn: 1, rng: 12345, grid: { shape: 'square', width: w, height: h }, terrain,
    content, players: [mk(0), mk(1)], units: {}, cities: {}, nextId: 1, events: [], winner: null, settings: { ...DEFAULT_SETTINGS },
  };
}
const idx = (x: number, y: number) => y * 10 + x;
const none = (p: number): Orders => ({ player: p, units: [], cities: [] });
const move = (player: number, unit: number, path: number[]): Orders => ({ player, units: [{ unit, path }], cities: [] });

describe('pondering: one topic, power from cities', () => {
  it('only the chosen topic advances, and switching keeps progress', () => {
    const s = testState();
    foundCity(s, 0, idx(4, 1), true);
    resolveTurn(s, [{ ...none(0), ponder: 'terrain:water' }, none(1)]);
    const a = s.players[0].ponder['terrain:water'].progress;
    expect(a).toBe(2);
    resolveTurn(s, [{ ...none(0), ponder: 'terrain:plains' }, none(1)]);
    expect(s.players[0].ponder['terrain:water'].progress).toBe(a);
    expect(s.players[0].ponder['terrain:plains'].progress).toBe(2);
    expect(Object.keys(s.players[0].ponder).length).toBe(2);
  });
  it('power scales with the number of cities', () => {
    const s = testState();
    foundCity(s, 0, idx(0, 0), true);
    expect(ponderBreakdown(s, s.players[0]).total).toBe(2);
    foundCity(s, 0, idx(0, 5), false);
    foundCity(s, 0, idx(4, 9), false);
    expect(ponderBreakdown(s, s.players[0]).total).toBe(6);
  });
  it('unit modifiers add or drain, and power never goes below 0', () => {
    const s = testState([unitDef('sage', die(1), die(1), 1, { ponderPower: 2 }), unitDef('brute', die(6), die(6), 1, { ponderPower: -3, tier: 2 })]);
    foundCity(s, 0, idx(0, 0), true);
    spawnUnit(s, 0, 'sage', idx(1, 0));
    expect(ponderBreakdown(s, s.players[0]).total).toBe(4);
    spawnUnit(s, 0, 'brute', idx(2, 0));
    spawnUnit(s, 0, 'brute', idx(3, 0));
    expect(ponderBreakdown(s, s.players[0]).total).toBe(0);
    resolveTurn(s, [{ ...none(0), ponder: 'terrain:plains' }, none(1)]);
    expect(s.players[0].ponder['terrain:plains']?.progress ?? 0).toBe(0);
  });
  it('temporary ponder power expires', () => {
    const s = testState();
    foundCity(s, 0, idx(0, 0), true);
    s.players[0].ponderMods.push({ amount: 3, until: 2, source: 'test' });
    expect(ponderBreakdown(s, s.players[0]).total).toBe(5);
    resolveTurn(s, [none(0), none(1)]);
    resolveTurn(s, [none(0), none(1)]);
    expect(ponderBreakdown(s, s.players[0]).total).toBe(2);
  });
  it('generated content never puts a ponder drain on a tier-1 unit', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const c = generateContent(seed);
      for (const u of Object.values(c.units)) if (u.tier < 2) expect(u.ponderPower).toBeGreaterThanOrEqual(0);
    }
    const c = generateContent(5);
    const u1 = Object.values(c.units).find(u => u.tier === 1 && u.id !== 'settler')!;
    u1.ponderPower = -1;
    expect(validateContent(c).some(e => e.includes('drains ponder power'))).toBe(true);
  });
});

describe('water', () => {
  it('every capital can reach every other capital by land, on every shape', () => {
    for (const shape of ['square', 'hex', 'tri'] as const) for (let seed = 1; seed <= 60; seed++) {
      const players = 2 + (seed % 5);
      const m = generateMap(seed * 31, players, shape);
      const g = new Grid(m.spec);
      for (const s of m.starts) expect(m.landmass[s]).toBe(0);
      const reach = new Set([m.starts[0]]);
      const q = [m.starts[0]];
      for (let k = 0; k < q.length; k++) for (const n of g.neighbors(q[k])) if (m.terrain[n] !== 'water' && !reach.has(n)) { reach.add(n); q.push(n); }
      for (const s of m.starts) expect(reach.has(s)).toBe(true);
      expect(m.terrain.filter(t => t === 'water').length / g.size).toBeGreaterThan(0.2);
    }
  });
  it('ships cannot leave the water', () => {
    const s = testState([unitDef('ship', die(3), die(3), 3, { domain: 'water' })]);
    const sh = spawnUnit(s, 0, 'ship', idx(5, 5));
    resolveTurn(s, [move(0, sh.id, [idx(4, 5), idx(3, 5)]), none(1)]);
    expect(s.units[sh.id].tile).toBe(idx(5, 5));
  });
  it('a ship strikes an adjacent land unit without landing', () => {
    const s = testState([unitDef('ship', die(9), die(3), 3, { domain: 'water' }), unitDef('foot', die(1), die(1))]);
    const sh = spawnUnit(s, 0, 'ship', idx(5, 5));
    const f = spawnUnit(s, 1, 'foot', idx(4, 5));
    resolveTurn(s, [move(0, sh.id, [idx(4, 5)]), none(1)]);
    expect(s.units[f.id]).toBeUndefined();
    expect(s.units[sh.id].tile).toBe(idx(5, 5));
  });
  it('bombarding cracks walls but never takes the city', () => {
    const s = testState([unitDef('ship', die(20), die(3), 3, { domain: 'water' })]);
    const town = foundCity(s, 1, idx(4, 5), false);
    foundCity(s, 1, idx(0, 0), true);
    const sh = spawnUnit(s, 0, 'ship', idx(5, 5));
    const before = town.defense.length;
    resolveTurn(s, [move(0, sh.id, [town.tile]), none(1)]);
    expect(s.cities[town.id].owner).toBe(1);
    expect(s.cities[town.id].defense.length).toBe(before - 1);
    expect(s.units[sh.id].tile).toBe(idx(5, 5));
  });
  it('carry: board, sail, step ashore; cargo dies with its carrier', () => {
    const s = testState([unitDef('ferry', die(1), die(1), 3, { domain: 'water', effects: ['c1'] }), unitDef('foot', die(1), die(1), 1), unitDef('ram', die(20), die(1), 3, { domain: 'water' })],
      [passive('c1', { kind: 'carry', amount: 1 })]);
    const fe = spawnUnit(s, 0, 'ferry', idx(5, 2));
    const f = spawnUnit(s, 0, 'foot', idx(4, 2));
    resolveTurn(s, [move(0, f.id, [idx(5, 2)]), none(1)]);
    expect(s.units[f.id].carriedBy).toBe(fe.id);
    resolveTurn(s, [move(0, fe.id, [idx(5, 3), idx(5, 4)]), none(1)]);
    expect(s.units[f.id].tile).toBe(idx(5, 4));
    resolveTurn(s, [move(0, f.id, [idx(4, 4)]), none(1)]);
    expect(s.units[f.id].carriedBy).toBeUndefined();
    expect(s.units[f.id].tile).toBe(idx(4, 4));
    // board again, then the ferry is sunk
    resolveTurn(s, [move(0, f.id, [idx(5, 4)]), none(1)]);
    expect(s.units[f.id].carriedBy).toBe(fe.id);
    const ram = spawnUnit(s, 1, 'ram', idx(6, 4));
    resolveTurn(s, [none(0), move(1, ram.id, [idx(5, 4)])]);
    expect(s.units[fe.id]).toBeUndefined();
    expect(s.units[f.id]).toBeUndefined();
  });
  it('water-only abilities are rejected on land hosts', () => {
    const e = passive('w', { kind: 'carry', amount: 1 });
    expect(validateEffect(e, 'unit', 'land').length).toBeGreaterThan(0);
    expect(validateEffect(e, 'unit', 'water')).toEqual([]);
    const wm = passive('wm', { kind: 'waterMovement', amount: 1 });
    expect(validateEffect(wm, 'unit', 'land').length).toBeGreaterThan(0);
  });
  it('generated matches have ships, water resources and harbors', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const c = generateContent(seed);
      expect(Object.values(c.units).filter(u => u.domain === 'water').length).toBeGreaterThanOrEqual(2);
      expect(c.terrainResources.water.length).toBeGreaterThanOrEqual(1);
      expect(Object.values(c.buildings).some(b => b.coastal)).toBe(true);
    }
  });
});

describe('the view for the new screens', () => {
  it('Food deposits reach the client only on explored land', () => {
    const s = createGame({ seed: 8, players: [{ isAI: true }, { isAI: true }] });
    const v = viewFor(s, 0);
    expect(s.deposits.some(d => d)).toBe(true);
    expect(v.deposits.some(d => d === 'food')).toBe(true); // Food is known from the start
    v.deposits.forEach((d, i) => { if (d) expect(s.players[0].explored[i]).toBe(true); });
    expect(s.deposits.some((d, i) => d && !s.players[0].explored[i] && v.deposits[i] === null)).toBe(true);
    for (let t = 0; t < 40; t++) resolveTurn(s, s.players.map(p => decideOrders(s, p.id)));
    const p = s.players[0];
    const v2 = viewFor(s, 0);
    const known = new Set(Object.keys(v2.resources));
    v2.deposits.forEach((d, i) => { if (d) { expect(known.has(d)).toBe(true); expect(p.explored[i] || s.winner !== null).toBe(true); } });
  });
  it('abilities that name unknown knowledge are hidden completely', () => {
    for (let seed = 1; seed <= 15; seed++) {
      const s = createGame({ seed, players: [{ isAI: true }, { isAI: true }] });
      for (let t = 0; t < 30 && s.winner === null; t++) resolveTurn(s, s.players.map(p => decideOrders(s, p.id)));
      if (s.winner !== null) continue;
      const p = s.players[0];
      const v = viewFor(s, 0);
      const json = JSON.stringify(v);
      for (const k of Object.values(s.content.knowledge)) if (!p.known.includes(k.id) && k.kind === 'resource') {
        const res = s.content.resources[k.unlocks.resource!];
        expect(json.includes(res.name), `${res.name} leaked`).toBe(false);
      }
      for (const e of Object.values(v.effects)) for (const g of e.gatedBy) expect(p.known).toContain(g);
    }
  });
  it('techs are logged with concrete changes and the knowledge records where it came from', () => {
    const s = createGame({ seed: 12, players: [{ isAI: true }, { isAI: true }] });
    for (let t = 0; t < 60 && s.winner === null; t++) resolveTurn(s, s.players.map(p => decideOrders(s, p.id)));
    const p = s.players.find(x => x.upgrades.length) ?? s.players[0];
    for (const k of p.known) expect(p.found[k]).toBeDefined();
    for (const u of p.upgrades) expect(u.changes.length).toBeGreaterThan(0);
  });
});

describe('discoveries say what they do', () => {
  it('every discovery does something visible, or is a lone insight whose effect names something unknown', async () => {
    const { knowledgeDoes } = await import('../src/client/cards');
    let quiet = 0, total = 0;
    for (const seed of [3, 17, 101]) {
      const s = createGame({ seed, players: [{ isAI: true }, { isAI: true }, { isAI: true }] });
      for (let i = 0; i < 60 && s.winner === null; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
      for (const p of s.players) {
        const v = viewFor(s, p.id);
        for (const k of v.knowledge) {
          total++;
          if (knowledgeDoes(v, k.id).length) continue;
          quiet++;
          const def = s.content.knowledge[k.id];
          expect(def.kind).toBe('bonus');
          expect(k.unlocks.effects ?? []).toEqual([]); // its own effect is hidden, so it names an undiscovered thing
        }
      }
    }
    expect(total).toBeGreaterThan(20);
    expect(quiet).toBeLessThan(total);
  });
});

describe('units and buildings need known resources', () => {
  it('nobody ever discovers a unit or building before every resource it needs', () => {
    for (const seed of [5, 23, 88]) {
      const s = createGame({ seed, players: [{ isAI: true }, { isAI: true }, { isAI: true }] });
      for (let i = 0; i < 80 && s.winner === null; i++) {
        resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
        for (const p of s.players) {
          const res = new Set(p.known.map(k => s.content.knowledge[k].unlocks.resource).filter(Boolean));
          for (const k of p.known) {
            const u = s.content.knowledge[k].unlocks;
            const req = u.unit ? s.content.units[u.unit].resources : u.building ? s.content.buildings[u.building].resources : {};
            for (const r of Object.keys(req)) expect(res.has(r), `${p.name} knows ${s.content.knowledge[k].name} without ${r}`).toBe(true);
          }
        }
      }
    }
  });
});

describe('pondering the land', () => {
  it('only terrain inside your own territory can be pondered', async () => {
    const { topicsFor } = await import('../src/core/view');
    const { territory, cityTiles, citiesOf } = await import('../src/core/engine');
    const s = createGame({ seed: 9, players: [{ isAI: true }, { isAI: true }] });
    for (let i = 0; i < 30 && s.winner === null; i++) {
      resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
      const terr = territory(s);
      for (const p of s.players) {
        if (!p.alive) continue;
        const mine = new Set(citiesOf(s, p.id).flatMap(c => cityTiles(s, c, terr)).map(t => s.terrain[t]));
        for (const t of topicsFor(s, p.id)) if (t.topic.startsWith('terrain:')) expect(mine.has(t.topic.slice(8) as Terrain)).toBe(true);
        expect(!p.ponderTopic.startsWith('terrain:') || mine.has(p.ponderTopic.slice(8) as Terrain)).toBe(true);
      }
    }
  });
});

describe('no pondering of everything', () => {
  it('"everything" is not a topic, and every player starts on land they hold', async () => {
    const { topicsFor } = await import('../src/core/view');
    const s = createGame({ seed: 12, players: [{ isAI: true }, { isAI: true }, { isAI: true }] });
    for (const p of s.players) expect(p.ponderTopic.startsWith('terrain:')).toBe(true);
    for (let i = 0; i < 20; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
    for (const p of s.players) {
      expect(topicsFor(s, p.id).some(t => t.topic === 'everything')).toBe(false);
      expect(p.ponder.everything).toBeUndefined();
    }
    resolveTurn(s, s.players.map(p => ({ player: p.id, units: [], cities: [], ponder: 'everything' })));
    for (const p of s.players) expect(p.ponder.everything).toBeUndefined();
  });
});

describe('no pondering of foes', () => {
  it('only unit types you can train are ponder topics', async () => {
    const { topicsFor } = await import('../src/core/view');
    const { canBuildUnit } = await import('../src/core/engine');
    const s = createGame({ seed: 31, players: [{ isAI: true }, { isAI: true }] });
    let sawForeign = false;
    for (let i = 0; i < 50 && s.winner === null; i++) {
      resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
      for (const p of s.players) {
        if (p.seenUnitTypes.some(u => !canBuildUnit(s, p, u))) sawForeign = true;
        for (const t of topicsFor(s, p.id)) if (t.topic.startsWith('unit:')) expect(canBuildUnit(s, p, t.topic.slice(5))).toBe(true);
      }
    }
    expect(sawForeign).toBe(true);
  });
});

describe('a person chooses what to ponder', () => {
  it('humans start with no topic and gather no thought until they pick one', () => {
    const s = createGame({ seed: 12, players: [{ isAI: false }, { isAI: true }] });
    const p = s.players[0];
    expect(p.ponderTopic).toBe('');
    expect(s.players[1].ponderTopic).not.toBe('');
    resolveTurn(s, [{ player: 0, units: [], cities: [] }, decideOrders(s, 1)]);
    expect(Object.keys(p.ponder).length).toBe(0);
    const v = viewFor(s, 0);
    const pick = v.ponder.topics[0].topic;
    resolveTurn(s, [{ player: 0, units: [], cities: [], ponder: pick }, decideOrders(s, 1)]);
    expect(p.ponderTopic).toBe(pick);
    expect(p.ponder[pick].progress).toBeGreaterThan(0);
  });
});
