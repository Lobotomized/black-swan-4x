// Map size: a multiplier on the number of tiles; Normal is the standard map.
import { describe, expect, it } from 'vitest';
import { resolveTurn } from '../src/core/engine';
import { createGame, resolveSetup } from '../src/gen/game';
import { decideOrders } from '../src/ai/ai';
import { MAP_SIZE_RANGE } from '../src/core/types';

const game = (mapSize: unknown, seed = 2800, players = 2) => createGame({ seed, shape: 'hex', players: Array.from({ length: players }, () => ({ isAI: true })), mapSize } as never);

describe('map size', () => {
  it('Normal is the standard map and leaves no trace', () => {
    const a = game(undefined), b = game(1);
    expect(b.terrain).toEqual(a.terrain);
    expect(b.settings.mapSize).toBeUndefined();
    expect(a.events[0].text).toMatch(/a standard map of \d+ tiles;/);
  });
  it('scales the number of tiles', () => {
    for (const players of [2, 4]) {
      const n = game(1, 2800, players).terrain.length;
      const small = game(0.6, 2800, players).terrain.length, huge = game(2.5, 2800, players).terrain.length;
      expect(small).toBeLessThan(n);
      expect(huge).toBeGreaterThan(n * 2);
      expect(game(2.5, 2800, players).events[0].text).toMatch(/a huge map/);
    }
  });
  it('random and ranges roll inside the full range, in resolveSetup', () => {
    for (let seed = 0; seed < 30; seed++) {
      const r = resolveSetup({ seed, mapSize: 'random' }).mapSize;
      expect(r).toBeGreaterThanOrEqual(MAP_SIZE_RANGE[0]); expect(r).toBeLessThanOrEqual(MAP_SIZE_RANGE[1]);
      const p = resolveSetup({ seed, mapSize: [1.4, 1.8] }).mapSize;
      expect(p).toBeGreaterThanOrEqual(1.4); expect(p).toBeLessThanOrEqual(1.8);
    }
    expect(resolveSetup({ seed: 1, mapSize: 9 }).mapSize).toBe(MAP_SIZE_RANGE[1]);
  });
  it('AI games finish on small and huge maps', () => {
    for (const k of [0.5, 2.5]) {
      const s = game(k, 2850, 3);
      for (let i = 0; i < 260 && s.winner === null; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
      expect(s.winner).not.toBeNull();
    }
  }, 60000);
});
