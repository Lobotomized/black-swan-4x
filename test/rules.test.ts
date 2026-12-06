// The turn's hook points (src/core/rules.ts): a mechanic plugs in at fixed points, in a fixed order, only when on.
import { describe, expect, it } from 'vitest';
import { applyMods, battleMods, defineMechanic, definedMechanics, runHooks } from '../src/core/rules';
import { cityOutput, cityTiles, resolveTurn, territory } from '../src/core/engine';
import { createGame } from '../src/gen/game';
import type { GameState } from '../src/core/types';

const game = () => createGame({ seed: 5, players: [{ isAI: true }, { isAI: true }] });

describe('hook points', () => {
  it('the engine defines its mechanics once each', () => {
    const ids = definedMechanics().map(d => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(() => defineMechanic({ id: 'core', on: () => true })).toThrow();
  });
  it('no two hooks share an order at a point, so the turn never depends on which file loaded first', () => {
    const seen = new Map<string, string>();
    for (const d of definedMechanics()) {
      for (const [point, h] of Object.entries(d.hooks ?? {})) for (const x of Array.isArray(h) ? h : [h]) {
        const k = `${point} ${x.order}`;
        expect(seen.get(k), `${d.id} and ${seen.get(k)} both at ${k}`).toBeUndefined();
        seen.set(k, d.id);
      }
      for (const [point, m] of Object.entries(d.mods ?? {})) { const k = `${point} ${m.order}`; expect(seen.get(k), k).toBeUndefined(); seen.set(k, d.id); }
      if (d.battle) { const k = `battle ${d.battle.order}`; expect(seen.get(k), k).toBeUndefined(); seen.set(k, d.id); }
    }
  });
  it('a plugged-in mechanic runs at its point, in order, only while on', () => {
    const log: string[] = [];
    let on = false;
    defineMechanic({ id: 'test-late', on: () => on, hooks: { newTurn: { order: 1150, run: () => log.push('late') } } });
    defineMechanic({ id: 'test-early', on: () => on, hooks: { newTurn: { order: 50, run: s => log.push(`early ${s.turn}`) } } });
    const s = game();
    runHooks(s, 'newTurn');
    expect(log).toEqual([]);
    on = true;
    runHooks(s, 'newTurn');
    expect(log).toEqual([`early ${s.turn}`, 'late']);
    // and in a real turn, once each
    log.length = 0;
    resolveTurn(s, []);
    expect(log).toEqual([`early ${s.turn}`, 'late']);
    on = false;
  });
  it('a modifier changes a city\'s output, and a battle modifier a fight', () => {
    let on = false;
    const s: GameState = game();
    const c = Object.values(s.cities)[0];
    const tiles = cityTiles(s, c, territory(s));
    const before = cityOutput(s, c, tiles);
    const u = Object.values(s.units)[0];
    const fightBefore = battleMods(s, u, { role: 'attack' });
    defineMechanic({ id: 'test-double', on: () => on, mods: { cityOutput: { order: 10000, apply: (_s, v) => v * 2 } }, battle: { order: 10000, mod: () => ({ pct: 0.5, why: ['test +50%'] }) } });
    expect(cityOutput(s, c, tiles)).toBe(before);
    on = true;
    expect(cityOutput(s, c, tiles)).toBe(before * 2);
    expect(applyMods(s, 'cityOutput', 3, c)).toBe(6);
    const fight = battleMods(s, u, { role: 'attack' });
    expect(fight.pct).toBeCloseTo(fightBefore.pct + 0.5);
    expect(fight.why).toContain('test +50%');
    on = false;
  });
});
