// Ranged attacks (turn by turn only): ranged units and walled cities shoot; the target cannot strike back.
import { describe, expect, it } from 'vitest';
import { createGame, resolveSetup } from '../src/gen/game';
import { activePlayer, cityRange, resolveTurn, shotTargets, spawnUnit, unitRange } from '../src/core/engine';
import { MECHANIC_VERBS } from '../src/gen/effects';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import { gridOf } from '../src/core/engine';
import type { GameState } from '../src/core/types';

const two = [{ isAI: false }, { isAI: true }];
const rangedTypes = (s: GameState) => Object.values(s.content.units).filter(u => !u.monster && u.effects.some(e => s.content.effects[e]?.action.kind === 'ranged'));

describe('ranged attacks', () => {
  it('off (the default) leaves no trace', () => {
    const s = createGame({ seed: 51, players: two, mechanics: { sequential: true } });
    expect(rangedTypes(s)).toEqual([]);
    expect(JSON.stringify(s.content.effects)).not.toContain('"ranged"');
    expect(s.events[0].text).not.toContain('ranged');
  });
  it('needs turn-by-turn play: with simultaneous turns it is switched off', () => {
    expect(resolveSetup({ seed: 1, mechanics: { ranged: true } }).mechanics.ranged).toBe(false);
    expect(resolveSetup({ seed: 1, mechanics: { ranged: true, sequential: true } }).mechanics.ranged).toBe(true);
  });
  it('is a verb of the grammar, and a ranged unit is guaranteed in every tier', () => {
    expect(MECHANIC_VERBS.ranged).toContain('ranged');
    for (const seed of [3, 51, 977]) {
      const s = createGame({ seed, players: two, mechanics: { sequential: true, ranged: true } });
      const land = rangedTypes(s).filter(u => u.domain === 'land');
      for (let t = 1; t <= s.content.tree!.depth; t++) if (Object.values(s.content.units).some(u => !u.monster && !u.canFound && u.domain === 'land' && u.tier === t)) expect(land.some(u => u.tier === t)).toBe(true);
      expect(s.events[0].text).toContain('ranged attacks');
    }
  });
  it('a shot hits from a distance and the target never strikes back', () => {
    let hits = 0, misses = 0;
    for (let k = 0; k < 40; k++) {
      const s = createGame({ seed: 100 + k, players: two, mechanics: { sequential: true, ranged: true, fog: false } });
      const grid = gridOf(s);
      const archer = rangedTypes(s).find(u => u.domain === 'land')!;
      const range = s.content.effects[archer.effects.find(e => s.content.effects[e].action.kind === 'ranged')!].action as { range: number };
      const home = Object.values(s.cities).find(c => c.owner === 0)!;
      const land = (t: number) => s.terrain[t] !== 'water' && !Object.values(s.cities).some(c => c.tile === t) && !Object.values(s.units).some(u => u.tile === t);
      const at = grid.within(home.tile, 4).find(t => land(t) && t !== home.tile)!;
      const foeTile = grid.within(at, range.range).find(t => land(t) && grid.distance(t, at) === 2)!;
      if (foeTile === undefined) continue;
      const a = spawnUnit(s, 0, archer.id, at);
      const foeType = Object.values(s.content.units).find(u => !u.monster && !u.canFound && u.domain === 'land' && u.tier === 1)!;
      const b = spawnUnit(s, 1, foeType.id, foeTile);
      expect(unitRange(s, a)).toBe(range.range);
      expect(shotTargets(s, 0, a.tile, unitRange(s, a))).toContain(foeTile);
      s.active = 0;
      resolveTurn(s, [{ player: 0, units: [{ unit: a.id, shoot: foeTile }], cities: [] }]);
      expect(s.units[a.id]).toBeDefined(); // never struck back
      expect(s.units[a.id].tile).toBe(at); // shooting is instead of moving
      const ev = s.events.find(e => (e.data as { mode?: string })?.mode === 'shot');
      expect(ev).toBeDefined();
      if (s.units[b.id]) misses++; else hits++;
    }
    expect(hits).toBeGreaterThan(0);
    expect(misses).toBeGreaterThan(0);
  });
  it('walled cities shoot; the view lists what is in range; the AI shoots', () => {
    const s = createGame({ seed: 51, players: [{ isAI: true }, { isAI: true }], mechanics: { sequential: true, ranged: true } });
    const walls = Object.values(s.content.buildings).find(b => b.effects.some(e => s.content.effects[e]?.action.kind === 'cityDefense'));
    const c = Object.values(s.cities).find(x => x.owner === 0)!;
    expect(cityRange(s, c)).toBe(0);
    if (walls) { c.buildings.push(walls.id); expect(cityRange(s, c)).toBe(2); }
    let shots = 0;
    for (let i = 0; i < 400 && s.winner === null; i++) {
      resolveTurn(s, [decideOrders(s, activePlayer(s))]);
      shots += s.events.filter(e => (e.data as { mode?: string; shot?: boolean })?.mode === 'shot' || (e.data as { shot?: boolean })?.shot).length;
      const v = viewFor(s, 0);
      for (const u of v.units.filter(x => x.mine && x.range)) for (const t of u.targets ?? []) expect(gridOf(s).distance(t, u.tile)).toBeLessThanOrEqual(u.range!);
    }
    expect(shots).toBeGreaterThan(0);
  });
});
