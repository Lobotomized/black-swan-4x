// Seasons (optional): a cycle that only seasonal abilities read (season conditions, hasten, perennial).
import { describe, expect, it } from 'vitest';
import { currentSeason, resolveTurn, seasonTurnsLeft } from '../src/core/engine';
import { DEFAULT_MECHANICS, SEASON_RANGE, type GameState, type Orders } from '../src/core/types';
import { createGame, resolveSetup } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';

const game = (mechanics: Record<string, boolean>, seed = 2100, seasons?: unknown) => createGame({ seed, players: [{ isAI: true }, { isAI: true }], mechanics, ...(seasons ? { seasons } : {}) } as never);
const idle = (s: GameState): Orders[] => s.players.filter(p => p.alive).map(p => ({ player: p.id, units: [], cities: [] }));
const SEASONAL = ['hasten', 'perennial'];
const seasonal = (s: GameState) => Object.values(s.content.effects).filter(e => SEASONAL.includes(e.action.kind) || e.conditions.some(c => c.kind === 'season'));

describe('seasons off leaves no trace', () => {
  it('no seasonal verbs or conditions, no setting, nothing in the view', () => {
    for (const seed of [2100, 2101, 2102]) {
      const s = game({}, seed);
      expect(seasonal(s)).toEqual([]);
      expect(s.settings.seasonLength).toBeUndefined();
      expect(viewFor(s, 0).season).toBeNull();
      for (let i = 0; i < 15; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
      expect(s.seasonShift).toBeUndefined();
      expect(s.events.some(e => e.kind === 'season')).toBe(false);
    }
  });
  it('turning seasons on leaves the map alone', () => {
    expect(game({ seasons: true }).terrain).toEqual(game({}).terrain);
  });
  it('default setup rolls the standard length, and it stays out of the settings when off', () => {
    const base = resolveSetup({ seed: 5 });
    expect(base.seasonLength).toBe(5);
    expect(base.mechanics).toEqual(DEFAULT_MECHANICS);
  });
});

describe('seasons', () => {
  it('seasonal abilities are guaranteed to show up and the content is valid', () => {
    for (const seed of [2100, 2101, 2102, 2103]) {
      const s = game({ seasons: true }, seed);
      expect(validateContent(s.content)).toEqual([]);
      expect(Object.values(s.content.effects).some(e => e.conditions.some(c => c.kind === 'season'))).toBe(true);
      expect(Object.values(s.content.units).some(u => u.effects.some(e => s.content.effects[e].action.kind === 'perennial'))).toBe(true);
      for (const e of seasonal(s)) expect(e.text).toMatch(/spring|summer|autumn|winter|season/);
    }
  });
  it('the seasons turn every N turns, in order, with an event', () => {
    const s = game({ seasons: true }, 2100, 3);
    expect(s.settings.seasonLength).toBe(3);
    const seen: string[] = [currentSeason(s)];
    expect(seasonTurnsLeft(s)).toBe(3);
    const told: string[] = [];
    for (let i = 0; i < 12; i++) { resolveTurn(s, idle(s)); seen.push(currentSeason(s)); told.push(...s.events.filter(e => e.kind === 'season' && e.turn === s.turn).map(e => e.text)); }
    expect(seen).toEqual(['spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter', 'winter', 'winter', 'spring']);
    expect([...new Set(told)]).toEqual(['Summer comes.', 'Autumn comes.', 'Winter comes.', 'Spring comes.']);
    expect(viewFor(s, 0).season).toEqual({ name: 'spring', turnsLeft: 3, length: 3 });
  });
  it('a random length is rolled within the range', () => {
    for (let seed = 0; seed < 20; seed++) {
      const r = resolveSetup({ seed, seasons: 'random' });
      expect(r.seasonLength).toBeGreaterThanOrEqual(SEASON_RANGE[0]);
      expect(r.seasonLength).toBeLessThanOrEqual(SEASON_RANGE[1]);
    }
  });
  it('season conditions gate abilities; hasten moves the season ahead for everyone', () => {
    const s = game({ seasons: true });
    s.content.effects.tHasten = { id: 'tHasten', trigger: 'turnStart', conditions: [{ kind: 'season', season: 'winter' }], action: { kind: 'hasten', amount: 1 }, target: 'owner', chance: 1, cost: 1, text: 'x', name: 'x' } as never;
    s.players[0].globalEffects.push('tHasten');
    for (let i = 0; i < 3; i++) resolveTurn(s, idle(s));
    expect(s.seasonShift ?? 0).toBe(0);
    s.seasonShift = 3;
    expect(currentSeason(s)).toBe('winter');
    resolveTurn(s, idle(s));
    expect(s.seasonShift).toBe(4);
    expect(currentSeason(s)).toBe('spring');
    expect(s.events.some(e => /hastened the seasons/.test(e.text))).toBe(true);
  });

});
