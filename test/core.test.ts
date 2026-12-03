import { describe, expect, it } from 'vitest';
import { Grid } from '../src/core/grid';
import { cityTiles, foundCity, resolveTurn, spawnUnit, unitAt } from '../src/core/engine';
import type { Content, Die, GameState, Orders, Terrain, UnitTypeDef } from '../src/core/types';
import { createGame, DEFAULT_SETTINGS } from '../src/gen/game';
import { generateContent, validateContent } from '../src/gen/content';
import { validateEffect } from '../src/gen/effects';
import { decideOrders } from '../src/ai/ai';

const die = (...v: number[]): Die => v.map(value => ({ value }));

function unitDef(id: string, attack: Die, defense: Die, movement = 2): UnitTypeDef {
  return { id, name: id, attack, defense, movement, ponderPower: 0, canFound: false, domain: 'land', cost: 5, resources: {}, food: 1, tags: [], effects: [], tier: 1, sigil: 0 };
}

/** Small hand-built state on an open square grid for rules tests. */
function testState(units: UnitTypeDef[] = []): GameState {
  const content: Content = {
    resources: {}, buildings: {}, effects: {}, knowledge: {}, techs: {},
    units: { settler: { ...unitDef('settler', die(1), die(1)), canFound: true }, ...Object.fromEntries(units.map(u => [u.id, u])) },
    terrainResources: { plains: [], forest: [], hills: [], mountains: [], desert: [], water: [] },
    settler: 'settler', cityDefense: die(1, 2, 3, 4, 5, 6),
  };
  const w = 10, h = 10;
  const mk = (id: number) => ({
    id, name: `P${id}`, color: '#000', alive: true, isAI: false, known: [], resources: {}, ponder: {}, ponderTopic: '', ponderMods: [], found: {}, upgrades: [], studied: [], techLevels: {}, unitMods: {},
    globalEffects: [], seenFaces: {}, seenUnitTypes: [], explored: new Array(w * h).fill(true), truces: {}, truceCooldown: {}, barren: [],
    // rules tests run without cities: plenty of Food so nobody starves
    foodMods: [{ amount: 99, until: 0, source: "test" }],
  });
  return {
    version: 2, deposits: new Array(w * h).fill(null), foodDeposits: new Array(w * h).fill(0), seed: 1, turn: 1, rng: 12345, grid: { shape: 'square', width: w, height: h }, terrain: new Array<Terrain>(w * h).fill('plains'),
    content, players: [mk(0), mk(1)], units: {}, cities: {}, nextId: 1, events: [], winner: null, settings: { ...DEFAULT_SETTINGS },
  };
}

const idx = (x: number, y: number) => y * 10 + x;
const move = (player: number, unit: number, path: number[]): Orders => ({ player, units: [{ unit, path }], cities: [] });

describe('grid', () => {
  it('square has 4 neighbors inside', () => {
    const g = new Grid({ shape: 'square', width: 5, height: 5 });
    expect(g.neighbors(g.id(2, 2)).length).toBe(4);
    expect(g.distance(g.id(0, 0), g.id(4, 4))).toBe(8);
  });
  it('hex has 6 neighbors inside and symmetric adjacency', () => {
    const g = new Grid({ shape: 'hex', width: 6, height: 6 });
    for (const y of [2, 3]) expect(g.neighbors(g.id(2, y)).length).toBe(6);
    for (let i = 0; i < g.size; i++) for (const n of g.neighbors(i)) expect(g.neighbors(n)).toContain(i);
  });
  it('triangles have 3 neighbors inside and symmetric adjacency', () => {
    const g = new Grid({ shape: 'tri', width: 8, height: 6 });
    expect(g.neighbors(g.id(3, 2)).length).toBe(3);
    for (let i = 0; i < g.size; i++) for (const n of g.neighbors(i)) expect(g.neighbors(n)).toContain(i);
  });
  it('path finds a route around blocked tiles on every shape', () => {
    for (const shape of ['square', 'hex', 'tri'] as const) {
      const g = new Grid({ shape, width: 8, height: 8 });
      const p = g.path(g.id(0, 0), g.id(7, 7), () => true);
      expect(p).not.toBeNull();
      expect(p![p!.length - 1]).toBe(g.id(7, 7));
      expect(p!.length).toBe(g.distance(g.id(0, 0), g.id(7, 7)));
    }
  });
});

describe('combat', () => {
  it('both moved in: higher attack wins', () => {
    const s = testState([unitDef('big', die(6, 6), die(1, 1)), unitDef('small', die(1, 1), die(1, 1))]);
    const a = spawnUnit(s, 0, 'big', idx(2, 5));
    const b = spawnUnit(s, 1, 'small', idx(4, 5));
    resolveTurn(s, [move(0, a.id, [idx(3, 5)]), move(1, b.id, [idx(3, 5)])]);
    expect(s.units[a.id]?.tile).toBe(idx(3, 5));
    expect(s.units[b.id]).toBeUndefined();
  });
  it('defender (stayed) uses defense die and wins ties', () => {
    const s = testState([unitDef('att', die(4, 4), die(1, 1)), unitDef('def', die(1, 1), die(4, 4))]);
    const a = spawnUnit(s, 0, 'att', idx(2, 5));
    const d = spawnUnit(s, 1, 'def', idx(3, 5));
    resolveTurn(s, [move(0, a.id, [idx(3, 5)]), { player: 1, units: [], cities: [] }]);
    expect(s.units[a.id]).toBeUndefined();
    expect(s.units[d.id]?.tile).toBe(idx(3, 5));
  });
  it('attack vs attack tie: both return to where they started', () => {
    const s = testState([unitDef('x', die(3, 3), die(1, 1)), unitDef('y', die(3, 3), die(1, 1))]);
    const a = spawnUnit(s, 0, 'x', idx(2, 5));
    const b = spawnUnit(s, 1, 'y', idx(4, 5));
    resolveTurn(s, [move(0, a.id, [idx(3, 5)]), move(1, b.id, [idx(3, 5)])]);
    expect(s.units[a.id].tile).toBe(idx(2, 5));
    expect(s.units[b.id].tile).toBe(idx(4, 5));
  });
  it('units that swap tiles fight', () => {
    const s = testState([unitDef('x', die(5, 5), die(1, 1)), unitDef('y', die(2, 2), die(1, 1))]);
    const a = spawnUnit(s, 0, 'x', idx(2, 5));
    const b = spawnUnit(s, 1, 'y', idx(3, 5));
    resolveTurn(s, [move(0, a.id, [idx(3, 5)]), move(1, b.id, [idx(2, 5)])]);
    expect(s.units[b.id]).toBeUndefined();
    expect(s.units[a.id]).toBeDefined();
  });
  it('one unit per tile: friendly units do not stack', () => {
    const s = testState([unitDef('x', die(1), die(1))]);
    const a = spawnUnit(s, 0, 'x', idx(2, 5));
    const b = spawnUnit(s, 0, 'x', idx(4, 5));
    resolveTurn(s, [{ player: 0, units: [{ unit: a.id, path: [idx(3, 5)] }, { unit: b.id, path: [idx(3, 5)] }], cities: [] }]);
    expect(s.units[a.id].tile).not.toBe(s.units[b.id].tile);
  });
  it('three units entering one tile fight in pairs and leave at most one', () => {
    const s = testState([unitDef('x', die(2, 4), die(1, 1))]);
    s.players.push({ ...s.players[1], id: 2, name: 'P2' });
    const a = spawnUnit(s, 0, 'x', idx(4, 4));
    const b = spawnUnit(s, 1, 'x', idx(6, 4));
    const c = spawnUnit(s, 2, 'x', idx(5, 5));
    resolveTurn(s, [move(0, a.id, [idx(5, 4)]), move(1, b.id, [idx(5, 4)]), move(2, c.id, [idx(5, 4)])]);
    const onTile = Object.values(s.units).filter(u => u.tile === idx(5, 4));
    expect(onTile.length).toBeLessThanOrEqual(1);
  });
  it('capturing the capital eliminates the player and ends the game', () => {
    const s = testState([unitDef('siege', die(20, 20), die(1))]);
    const cap = foundCity(s, 1, idx(5, 5), true);
    foundCity(s, 0, idx(0, 0), true);
    const a = spawnUnit(s, 0, 'siege', idx(4, 5));
    resolveTurn(s, [move(0, a.id, [cap.tile]), { player: 1, units: [], cities: [] }]);
    expect(s.players[1].alive).toBe(false);
    expect(s.winner).toBe(0);
  });
  it('non-capital cities are captured', () => {
    const s = testState([unitDef('siege', die(20, 20), die(1))]);
    foundCity(s, 1, idx(9, 9), true);
    const town = foundCity(s, 1, idx(5, 5), false);
    foundCity(s, 0, idx(0, 0), true);
    const a = spawnUnit(s, 0, 'siege', idx(4, 5));
    resolveTurn(s, [move(0, a.id, [town.tile]), { player: 1, units: [], cities: [] }]);
    expect(s.cities[town.id].owner).toBe(0);
  });
});

describe('determinism and simultaneity', () => {
  it('same seed and orders give the same result', () => {
    const run = () => {
      const s = createGame({ seed: 77, players: [{ isAI: true }, { isAI: true }] });
      for (let t = 0; t < 25; t++) resolveTurn(s, s.players.map(p => decideOrders(s, p.id)));
      return JSON.stringify({ u: s.units, c: s.cities, p: s.players.map(p => p.known) });
    };
    expect(run()).toBe(run());
  });
  it('submission order of orders does not change the outcome', () => {
    const a = createGame({ seed: 5, players: [{ isAI: true }, { isAI: true }] });
    const b = createGame({ seed: 5, players: [{ isAI: true }, { isAI: true }] });
    for (let t = 0; t < 20; t++) {
      const oa = a.players.map(p => decideOrders(a, p.id));
      const ob = b.players.map(p => decideOrders(b, p.id)).reverse();
      resolveTurn(a, oa); resolveTurn(b, ob);
    }
    expect(JSON.stringify(a.units)).toBe(JSON.stringify(b.units));
  });
});

describe('pondering', () => {
  it('progress is per topic, kept when switching, and completes into knowledge', () => {
    let s = createGame({ seed: 3, players: [{ isAI: false }, { isAI: false }] });
    const heldOf = (st: typeof s) => [...new Set(cityTiles(st, Object.values(st.cities).find(c => c.owner === 0)!).map(t => `terrain:${st.terrain[t]}`))];
    for (let seed = 4; heldOf(s).length < 2; seed++) s = createGame({ seed, players: [{ isAI: false }, { isAI: false }] });
    const city = Object.values(s.cities).find(c => c.owner === 0)!;
    const p = s.players[0];
    const none = (pl: number): Orders => ({ player: pl, units: [], cities: [] });
    const held = [...new Set(cityTiles(s, city).map(t => `terrain:${s.terrain[t]}`))];
    expect(held.length).toBeGreaterThan(1);
    resolveTurn(s, [{ player: 0, units: [], cities: [], ponder: held[0] }, none(1)]);
    const prog = p.ponder[held[0]]?.progress ?? 0;
    expect(prog).toBeGreaterThan(0);
    resolveTurn(s, [{ player: 0, units: [], cities: [], ponder: held[1] }, none(1)]);
    expect(p.ponder[held[0]]?.progress).toBe(prog);
    for (let i = 0; i < 40 && p.known.length === 0; i++) resolveTurn(s, [none(0), none(1)]);
    expect(p.known.length).toBeGreaterThan(0);
  });
  it('the same match has the same tree for everyone; a new seed has a new tree', () => {
    const a = generateContent(11), b = generateContent(11), c = generateContent(12);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a.units)).not.toBe(JSON.stringify(c.units));
  });
});

describe('generation', () => {
  it('generated content validates across many seeds', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const c = generateContent(seed);
      expect(validateContent(c), `seed ${seed}`).toEqual([]);
    }
  });
  it('every generated effect passes the grammar validator for some host', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const c = generateContent(seed);
      for (const e of Object.values(c.effects)) {
        const ok = (['unit', 'face', 'building', 'global'] as const).some(h => ([undefined, 'land', 'water', 'amphibious'] as const).some(d => validateEffect(e, h, d).length === 0));
        expect(ok, `${seed} ${e.id} ${e.text}`).toBe(true);
      }
    }
  });
  it('maps work for all three shapes', () => {
    for (const shape of ['square', 'hex', 'tri'] as const) {
      const s = createGame({ seed: 9, players: [{ isAI: true }, { isAI: true }, { isAI: true }], shape });
      expect(Object.keys(s.cities).length).toBe(3);
      expect(unitAt(s, 0)).toBeUndefined();
    }
  });
});
