// Core rule numbers each mode can set: Food per city and Food per deposit.
import { describe, expect, it } from 'vitest';
import { cityFood } from '../src/core/engine';
import { PRESETS } from '../src/core/presets';
import { DEFAULT_RULES, RULE_RANGES } from '../src/core/types';
import { createGame, DEFAULT_SETTINGS, resolveSetup } from '../src/gen/game';

const players = [{ isAI: true }, { isAI: true }];

describe('core rule numbers (Food per city, Food per deposit)', () => {
  it('left unset, they keep the standard values and roll nothing', () => {
    const a = resolveSetup({ seed: 7 }), b = resolveSetup({ seed: 7, rules: {} });
    expect(a.rules).toEqual(DEFAULT_RULES);
    expect(b).toEqual(a);
    expect(DEFAULT_SETTINGS.foodPerCity).toBe(DEFAULT_RULES.foodPerCity);
    expect(DEFAULT_SETTINGS.foodPerDeposit).toBe(DEFAULT_RULES.foodPerDeposit);
  });
  it('an exact choice sets the match and every city gives it', () => {
    const s = createGame({ seed: 5, players, rules: { foodPerCity: 4, foodPerDeposit: 3 } });
    expect(s.settings.foodPerCity).toBe(4);
    expect(s.settings.foodPerDeposit).toBe(3);
    for (const c of Object.values(s.cities)) {
      const f = cityFood(s, c);
      expect(f.base).toBe(4);
      expect(f.land % 3).toBe(0);
    }
    expect(s.events[0].text).toContain('4 Food from every city and 3 from every worked deposit');
  });
  it('Random and ranges roll inside their bounds, the same for the same seed', () => {
    for (let seed = 1; seed < 30; seed++) {
      const r = resolveSetup({ seed, rules: { foodPerCity: 'random', foodPerDeposit: [1, 3] } }).rules;
      expect(r.foodPerCity).toBeGreaterThanOrEqual(RULE_RANGES.foodPerCity[0]);
      expect(r.foodPerCity).toBeLessThanOrEqual(RULE_RANGES.foodPerCity[1]);
      expect(r.foodPerDeposit).toBeGreaterThanOrEqual(1);
      expect(r.foodPerDeposit).toBeLessThanOrEqual(3);
      expect(resolveSetup({ seed, rules: { foodPerCity: 'random', foodPerDeposit: [1, 3] } }).rules).toEqual(r);
    }
  });
  it('setting them never changes what the other settings roll', () => {
    const base = resolveSetup({ seed: 11, tree: { depth: 'random' }, food: 'random', monsters: { density: 'random' }, expansion: { disasters: 'random' } });
    const withRules = resolveSetup({ seed: 11, tree: { depth: 'random' }, food: 'random', monsters: { density: 'random' }, expansion: { disasters: 'random' }, rules: { foodPerCity: 'random', foodPerDeposit: 'random' } });
    expect({ ...withRules, rules: base.rules }).toEqual(base);
  });
  it('a mode can set them in its settings', () => {
    for (const p of PRESETS) for (const k of ['foodPerCity', 'foodPerDeposit'] as const) {
      const v = p.settings?.[k];
      if (typeof v === 'number') expect(v).toBeGreaterThanOrEqual(RULE_RANGES[k][0]);
    }
  });
});
