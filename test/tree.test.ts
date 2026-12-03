// The knowledge tree's depth and breadth, chosen on the start screen.
import { describe, expect, it } from 'vitest';
import { generateContent, validateContent } from '../src/gen/content';
import { createGame } from '../src/gen/game';
import { clampTree } from '../src/core/types';
import { resolveTurn } from '../src/core/engine';
import { decideOrders } from '../src/ai/ai';

const count = (seed: number, depth: number, breadth: number) => {
  const c = generateContent(seed, { depth, breadth });
  return { c, units: Object.keys(c.units).length, buildings: Object.keys(c.buildings).length, knowledge: Object.keys(c.knowledge).length, top: Math.max(...Object.values(c.knowledge).map(k => k.tier)) };
};

describe('knowledge tree shape', () => {
  it('the standard shape is the default', () => {
    expect(JSON.stringify(generateContent(7))).toBe(JSON.stringify(generateContent(7, { depth: 4, breadth: 1 })));
  });
  it('depth sets how many tiers there are', () => {
    for (const depth of [2, 3, 4, 5, 6]) for (let seed = 1; seed <= 10; seed++) {
      const r = count(seed, depth, 1);
      expect(r.top).toBe(depth);
      for (const u of Object.values(r.c.units)) expect(u.tier).toBeLessThanOrEqual(depth);
    }
  });
  it('breadth scales how much each tier holds', () => {
    let narrow = 0, wide = 0;
    for (let seed = 1; seed <= 10; seed++) { narrow += count(seed, 4, 0.6).knowledge; wide += count(seed, 4, 2).knowledge; }
    expect(wide).toBeGreaterThan(narrow * 2);
  });
  it('every shape generates valid content', () => {
    for (const depth of [2, 6]) for (const breadth of [0.6, 2]) for (let seed = 1; seed <= 15; seed++) expect(validateContent(generateContent(seed, { depth, breadth }))).toEqual([]);
  });
  it('out-of-range settings are clamped', () => {
    expect(clampTree({ depth: 99, breadth: 0 })).toEqual({ depth: 6, breadth: 0.6 });
    expect(clampTree({ depth: Number.NaN })).toEqual({ depth: 4, breadth: 1 });
  });
  it('a deep, vast match plays', () => {
    const s = createGame({ seed: 3, players: [{ isAI: true }, { isAI: true }], tree: { depth: 6, breadth: 2 } });
    expect(s.content.tree).toEqual({ depth: 6, breadth: 2 });
    for (let t = 0; t < 40 && s.winner === null; t++) resolveTurn(s, s.players.map(p => decideOrders(s, p.id)));
    expect(s.players.some(p => p.known.length > 3)).toBe(true);
  });
});
