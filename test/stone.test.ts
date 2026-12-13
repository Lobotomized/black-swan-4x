// Stone: stone on land tiles; each in a city's territory gives that city +1 production.
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/gen/game';
import { cityProduction, cityTiles, gridOf, resolveTurn, stonesIn, territory } from '../src/core/engine';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import { PRESETS, presetMechanics } from '../src/core/presets';
import type { GameState } from '../src/core/types';

const two = [{ isAI: false }, { isAI: true }];
const turn = (s: GameState) => resolveTurn(s, [{ player: 0, units: [], cities: [], ponder: decideOrders(s, 0).ponder }, ...s.players.slice(1).filter(p => p.alive).map(p => decideOrders(s, p.id))]);

describe('stone', () => {
  it('off (the default) leaves no trace', () => {
    const s = createGame({ seed: 41, players: two });
    expect(s.stones).toBeUndefined();
    const v = viewFor(s, 0);
    expect(v.stones).toBeUndefined();
    expect(v.cities.some(c => c.stone !== undefined)).toBe(false);
    expect(s.events[0].text).not.toContain('stone');
    for (let i = 0; i < 5; i++) turn(s);
    expect(s.stones).toBeUndefined();
  });
  it('places stones on land, off the capitals, none next to another', () => {
    for (const seed of [3, 41, 977]) {
      const s = createGame({ seed, players: two, mechanics: { stone: true } }), g = gridOf(s);
      const land = s.terrain.filter(t => t !== 'water').length;
      expect(s.stones!.length).toBeGreaterThanOrEqual(Math.min(2, land));
      expect(s.stones!.length).toBeLessThanOrEqual(Math.round(land / 12) + 1);
      for (const t of s.stones!) {
        expect(s.terrain[t]).not.toBe('water');
        for (const c of Object.values(s.cities)) expect(c.tile).not.toBe(t);
        for (const o of s.stones!) if (o !== t) expect(g.distance(o, t)).toBeGreaterThanOrEqual(2);
      }
      expect(s.events[0].text).toContain('stones on the land');
    }
  });
  it('gives +1 production per stone to the city whose land holds it', () => {
    const s = createGame({ seed: 41, players: two, mechanics: { stone: true } });
    const c = Object.values(s.cities)[0], terr = territory(s), tiles = cityTiles(s, c, terr);
    const free = tiles.filter(t => t !== c.tile && !s.stones!.includes(t));
    const before = cityProduction(s, c, tiles), had = stonesIn(s, tiles);
    s.stones = [...s.stones!, free[0], free[1]].sort((a, b) => a - b);
    expect(stonesIn(s, tiles)).toBe(had + 2);
    expect(cityProduction(s, c, tiles)).toBe(before + 2);
    const vc = viewFor(s, c.owner).cities.find(x => x.id === c.id)!;
    expect(vc.stone).toBe(had + 2);
    // a stone outside its land gives it nothing
    const outside = s.terrain.findIndex((t, i) => t !== 'water' && terr[i] !== c.id && !s.stones!.includes(i));
    s.stones = [...s.stones!, outside];
    expect(cityProduction(s, c, tiles)).toBe(before + 2);
  });
  it('shows only stones on tiles the realm has seen', () => {
    const s = createGame({ seed: 41, players: two, mechanics: { stone: true, fog: true } });
    const v = viewFor(s, 0);
    expect(v.stones!.every(t => s.players[0].explored[t])).toBe(true);
  });
  it('is on in the Holy, Death and Nature mode', () => {
    const p = PRESETS.find(x => x.id === 'schools')!;
    expect(presetMechanics(p).stone).toBe(true);
  });
});

describe('stone amount', () => {
  it('scales how many stones the map gets; standard is as before', () => {
    const count = (stone?: number | 'random') => createGame({ seed: 41, players: two, mechanics: { stone: true }, ...(stone !== undefined ? { expansion: { stone } } : {}) }).stones!.length;
    const std = count();
    expect(count(1)).toBe(std);
    expect(count(0.5)).toBeLessThan(std);
    expect(count(2.5)).toBeGreaterThan(std);
  });
  it('rolls Random and ranges inside the full range, the same for the same seed', async () => {
    const { resolveSetup } = await import('../src/gen/game');
    for (const seed of [1, 2, 3, 4, 5]) {
      const a = resolveSetup({ seed, mechanics: { stone: true }, expansion: { stone: 'random' } }).expansion.stone;
      expect(a).toBeGreaterThanOrEqual(0.2); expect(a).toBeLessThanOrEqual(3);
      expect(resolveSetup({ seed, mechanics: { stone: true }, expansion: { stone: 'random' } }).expansion.stone).toBe(a);
      const r = resolveSetup({ seed, mechanics: { stone: true }, expansion: { stone: [1.5, 2] } }).expansion.stone;
      expect(r).toBeGreaterThanOrEqual(1.5); expect(r).toBeLessThanOrEqual(2);
    }
  });
  it('names a non-standard amount in the Chronicle, and leaves the settings alone at ×1 or with Stone off', () => {
    const s = createGame({ seed: 41, players: two, mechanics: { stone: true }, expansion: { stone: 2.5 } });
    expect(s.settings.stoneAmount).toBe(2.5);
    expect(s.events[0].text).toContain('(×2.5)');
    expect(createGame({ seed: 41, players: two, mechanics: { stone: true } }).settings.stoneAmount).toBeUndefined();
    const off = createGame({ seed: 41, players: two, expansion: { stone: 2.5 } });
    expect(off.settings.stoneAmount).toBeUndefined();
    expect(off.stones).toBeUndefined();
  });
});

describe('one resource a tile', () => {
  it('no tile holds more than one of a resource deposit, a Food deposit and stone', async () => {
    const { PRESETS, presetMechanics } = await import('../src/core/presets');
    const schools = PRESETS.find(x => x.id === 'schools')!;
    expect(schools.settings?.stone).toBe(2.5);
    for (const seed of [1, 3, 41, 977, 2024]) for (const stone of [1, 2.5, 3]) {
      const s = createGame({ seed, players: [{ isAI: false }, { isAI: true }, { isAI: true }], mechanics: { stone: true, food: true }, expansion: { stone } });
      const stones = new Set(s.stones);
      for (let t = 0; t < s.terrain.length; t++) expect([!!s.deposits[t], s.foodDeposits[t] > 0, stones.has(t)].filter(Boolean).length, `tile ${t}, seed ${seed}`).toBeLessThanOrEqual(1);
    }
    const m = presetMechanics(schools);
    const s = createGame({ seed: 7, players: two, mechanics: m as never, expansion: { stone: 2.5 } });
    for (let t = 0; t < s.terrain.length; t++) expect([!!s.deposits[t], s.foodDeposits[t] > 0, s.stones?.includes(t)].filter(Boolean).length).toBeLessThanOrEqual(1);
  });
});
