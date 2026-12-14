// Building slots: how many buildings a city holds is a start-menu number (default 4), and the buildingSlots verb adds
// to it (a building's for its own city, a realm ability's for every city). Holy, Death and Nature's City planning
// (from the Farm) is one: +1 in every city.
import { describe, expect, it } from 'vitest';
import { createGame, resolveSetup } from '../src/gen/game';
import { buildBlocker, buildingSlotsOf, citiesOf, grantKnowledge } from '../src/core/engine';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import { describeEffect, namerOf, NEVER_ROLLED } from '../src/gen/effects';
import { DEFAULT_RULES, RULE_RANGES, type GameState, type Mechanics } from '../src/core/types';

const two = [{ isAI: false }, { isAI: true }];
const preset = PRESETS.find(p => p.id === 'schools')!;
const schools = (seed: number, rules = {}) => createGame({ seed, players: two, prebuilt: presetTree(preset), mechanics: { ...(presetMechanics(preset) as unknown as Partial<Mechanics>), settlerStart: false }, mapSize: 0.6, rules });
const SCHOOLS = ['hdnSchoolHoly', 'hdnSchoolDeath', 'hdnSchoolNature'];
const others = (s: GameState) => Object.values(s.content.buildings).filter(b => !b.wonder && !b.natural && !SCHOOLS.includes(b.id)).map(b => b.id);

describe('Building slots', () => {
  it('are 4 a city by default, and the start menu sets them: exact, a range, or Random', () => {
    expect(DEFAULT_RULES.buildingSlots).toBe(4);
    expect(createGame({ seed: 3, players: two }).settings.buildingSlots).toBe(4);
    expect(createGame({ seed: 3, players: two, rules: { buildingSlots: 7 } }).settings.buildingSlots).toBe(7);
    for (let seed = 1; seed <= 20; seed++) {
      const n = resolveSetup({ seed, rules: { buildingSlots: 'random' } }).rules.buildingSlots;
      expect(n).toBeGreaterThanOrEqual(RULE_RANGES.buildingSlots[0]);
      expect(n).toBeLessThanOrEqual(RULE_RANGES.buildingSlots[1]);
      expect(resolveSetup({ seed, rules: { buildingSlots: 'random' } }).rules.buildingSlots).toBe(n);
      const r = resolveSetup({ seed, rules: { buildingSlots: [5, 6] } }).rules.buildingSlots;
      expect([5, 6]).toContain(r);
    }
  });

  it('rolling them never changes what the other settings roll', () => {
    const opts = { seed: 11, tree: { depth: 'random' as const }, food: 'random' as const, monsters: { density: 'random' as const }, expansion: { disasters: 'random' as const, stone: 'random' as const, altarHoly: 'random' as const }, rules: { foodPerCity: 'random' as const } };
    const base = resolveSetup(opts);
    const withSlots = resolveSetup({ ...opts, rules: { ...opts.rules, buildingSlots: 'random' } });
    expect({ ...withSlots, rules: { ...withSlots.rules, buildingSlots: base.rules.buildingSlots } }).toEqual(base);
  });

  it('a city can build no more than its slots', () => {
    const s = schools(5, { buildingSlots: 2 });
    const c = citiesOf(s, 0)[0];
    expect(buildingSlotsOf(s, c)).toBe(2);
    const [a, b, d] = SCHOOLS;
    c.buildings.push(a, b);
    expect(buildBlocker(s, s.players[0], c, `building:${d}`)).toBe('no free building slot');
  });

  it('the buildingSlots verb is never rolled into generated content', () => {
    expect(NEVER_ROLLED).toContain('buildingSlots');
    for (const seed of [1, 2, 3]) {
      const s = createGame({ seed, players: two });
      expect(Object.values(s.content.effects).some(e => e.action.kind === 'buildingSlots')).toBe(false);
    }
  });
});

describe('City planning (Holy, Death and Nature)', () => {
  it('is a Holy discovery that comes from the Farm', () => {
    const s = schools(7);
    const k = Object.values(s.content.knowledge).find(x => x.name === 'City planning')!;
    expect(k).toBeDefined();
    expect(k.tree).toBe('holy');
    expect(k.sources).toEqual(['knowledge:hdnFarmK']);
    expect(s.content.knowledge.hdnFarmK.related).toContain(k.id);
    const e = s.content.effects[k.unlocks.effects![0]];
    expect(e.action).toEqual({ kind: 'buildingSlots', amount: 1 });
    expect(describeEffect(e, namerOf(s.content))).toMatch(/building slot/);
  });

  it('lets every city of the realm that learns it hold 5 buildings instead of 4, and grows its radius by 1', () => {
    const s = schools(9);
    const c = citiesOf(s, 0)[0], foe = citiesOf(s, 1)[0];
    c.buildings.push(...others(s).slice(0, 4));
    const next = 'hdnSchoolHoly'; // any city can build it from the start
    expect(buildingSlotsOf(s, c)).toBe(4);
    expect(buildBlocker(s, s.players[0], c, `building:${next}`)).toBe('no free building slot');
    const radius = c.radius, foeRadius = foe.radius;
    grantKnowledge(s, s.players[0], 'hdnCityPlanning', '');
    expect(buildingSlotsOf(s, c)).toBe(5);
    expect(c.radius).toBe(Math.min(4, radius + 1));
    expect(foe.radius).toBe(foeRadius);
    expect(buildBlocker(s, s.players[0], c, `building:${next}`)).not.toBe('no free building slot');
    expect(buildingSlotsOf(s, foe)).toBe(4);
  });

  it('adds to the start menu number', () => {
    const s = schools(9, { buildingSlots: 6 });
    grantKnowledge(s, s.players[0], 'hdnCityPlanning', '');
    expect(buildingSlotsOf(s, citiesOf(s, 0)[0])).toBe(7);
  });
});
