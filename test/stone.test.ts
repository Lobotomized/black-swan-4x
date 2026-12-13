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
