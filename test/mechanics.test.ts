// Optional mechanics: each can be switched off (or rolled) from the start menu, and off leaves no trace.
import { describe, expect, it } from 'vitest';
import { generateContent, validateContent } from '../src/gen/content';
import { createGame, resolveSetup } from '../src/gen/game';
import { foodOn, resolveTurn, supplyCap, unitsOf } from '../src/core/engine';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import { MECHANIC_VERBS } from '../src/gen/effects';

const FOOD_KINDS = new Set<string>([...MECHANIC_VERBS.food, 'foodSpare', 'hungry']);

describe('Food can be switched off', () => {
  it('no Food content is generated without it', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const c = generateContent(seed, undefined, { food: false });
      expect(validateContent(c)).toEqual([]);
      for (const e of Object.values(c.effects)) {
        expect(FOOD_KINDS.has(e.action.kind), e.action.kind).toBe(false);
        for (const k of e.conditions) expect(FOOD_KINDS.has(k.kind), k.kind).toBe(false);
      }
      for (const b of Object.values(c.buildings)) expect(b.produces.food).toBeUndefined();
      for (const list of Object.values(c.techs)) for (const t of list) expect(t.action.kind).not.toBe('harvest');
    }
  });
  it('a match without Food plays like the old game: supply limit, no deposits, no starvation, no Food in the view', () => {
    const s = createGame({ seed: 9, players: [{ isAI: true }, { isAI: true }], mechanics: { food: false } });
    expect(foodOn(s)).toBe(false);
    expect(s.foodDeposits.every(f => f === 0)).toBe(true);
    for (let t = 0; t < 80 && s.winner === null; t++) {
      resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
      expect(s.events.some(e => e.kind === 'starve' || e.kind === 'exhausted' || e.kind === 'spoil')).toBe(false);
      for (const p of s.players) if (p.alive) expect(unitsOf(s, p.id).filter(u => u.expires === undefined).length).toBeLessThanOrEqual(supplyCap(s, p.id) + 2);
    }
    const v = viewFor(s, 0);
    expect(v.food).toBeNull();
    expect(v.supply).toBeDefined();
    // (the rules list names every mechanic, winFood included: leave it out)
    expect(JSON.stringify({ ...v, mechanics: undefined })).not.toMatch(/Food/);
  });
  it('random decides from the seed, and both outcomes happen', () => {
    const seen = new Set<boolean>();
    for (let seed = 1; seed <= 20; seed++) {
      const a = resolveSetup({ seed, mechanics: { food: 'random' } }).mechanics.food;
      expect(resolveSetup({ seed, mechanics: { food: 'random' } }).mechanics.food).toBe(a);
      seen.add(a);
    }
    expect(seen.size).toBe(2);
  });
  it('the toggle never changes what the other settings roll', () => {
    const a = resolveSetup({ seed: 5, tree: { depth: 'random', breadth: 'random' }, food: 'random' });
    const b = resolveSetup({ seed: 5, tree: { depth: 'random', breadth: 'random' }, food: 'random', mechanics: { food: 'random' } });
    expect(b.tree).toEqual(a.tree); expect(b.food).toBe(a.food);
  });
  it('Food is on by default', () => {
    expect(foodOn(createGame({ seed: 2, players: [{ isAI: true }, { isAI: true }] }))).toBe(true);
  });
});
