// The knowledge tree's depth and breadth, chosen on the start screen.
import { describe, expect, it } from 'vitest';
import { generateContent, validateContent } from '../src/gen/content';
import { createGame } from '../src/gen/game';
import { BREADTH_RANGE, clampTree, DEPTH_RANGE, resolveChoice } from '../src/core/types';
import { resolveSetup } from '../src/gen/game';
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
    for (const depth of [2, 3, 4, 5, 6, 7, 8]) for (let seed = 1; seed <= 10; seed++) {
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
    for (const depth of [2, 8]) for (const breadth of [0.5, 3]) for (let seed = 1; seed <= 15; seed++) expect(validateContent(generateContent(seed, { depth, breadth }))).toEqual([]);
  });
  it('out-of-range settings are clamped', () => {
    expect(clampTree({ depth: 99, breadth: 0 })).toEqual({ depth: 8, breadth: 0.5 });
    expect(clampTree({ depth: Number.NaN })).toEqual({ depth: 4, breadth: 1 });
  });
  it('a deep, vast match plays', () => {
    const s = createGame({ seed: 3, players: [{ isAI: true }, { isAI: true }], tree: { depth: 6, breadth: 2 } });
    expect(s.content.tree).toEqual({ depth: 6, breadth: 2 });
    for (let t = 0; t < 40 && s.winner === null; t++) resolveTurn(s, s.players.map(p => decideOrders(s, p.id)));
    expect(s.players.some(p => p.known.length > 3)).toBe(true);
  });
  it('presets roll inside their range; exact numbers are exact; random covers the full range', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 60; seed++) {
      const r = resolveSetup({ seed, tree: { depth: [3, 5], breadth: 1.7 }, food: 'random' });
      expect(r.tree.depth).toBeGreaterThanOrEqual(3); expect(r.tree.depth).toBeLessThanOrEqual(5);
      expect(r.tree.breadth).toBe(1.7);
      expect(r.food).toBeGreaterThanOrEqual(0.5); expect(r.food).toBeLessThanOrEqual(2);
      seen.add(r.tree.depth);
    }
    expect(seen).toEqual(new Set([3, 4, 5]));
    const depths = new Set<number>();
    let n = 0;
    for (let i = 0; i < 400; i++) depths.add(resolveChoice('random', DEPTH_RANGE, 4, 1, () => (n = (n * 9301 + 49297) % 233280) / 233280));
    expect(Math.min(...depths)).toBe(2); expect(Math.max(...depths)).toBe(8);
    expect(resolveChoice([0.8, 1.2], BREADTH_RANGE, 1, 0.05, () => 0.999)).toBe(1.2);
  });
  it('the same seed and choices roll the same world (online players agree)', () => {
    const a = createGame({ seed: 11, players: [{ isAI: true }, { isAI: true }], tree: { depth: 'random', breadth: [1.2, 1.7] }, food: [0.5, 2] });
    const b = createGame({ seed: 11, players: [{ isAI: true }, { isAI: true }], tree: { depth: 'random', breadth: [1.2, 1.7] }, food: [0.5, 2] });
    expect(a.content.tree).toEqual(b.content.tree);
    expect(a.settings.foodAbundance).toBe(b.settings.foodAbundance);
    expect(a.events.some(e => e.kind === 'world')).toBe(true);
  });
});
