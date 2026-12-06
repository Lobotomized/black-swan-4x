// Moves at once (optional, only with turn-by-turn play): a move order is carried out as soon as it is given.
import { describe, expect, it } from 'vitest';
import { activePlayer, moveNow, resolveTurn, spawnUnit } from '../src/core/engine';
import type { Orders } from '../src/core/types';
import { DEFAULT_MECHANICS } from '../src/core/types';
import { PRESETS } from '../src/core/presets';
import { createGame, resolveSetup } from '../src/gen/game';
import { viewFor } from '../src/core/view';

const at = (x: number, y: number) => y * 10 + x;
const move = (player: number, unit: number, path: number[]): Orders => ({ player, units: [{ unit, path }], cities: [] });

/** a small turn-by-turn match, its units cleared, on open plains */
function match(instantMoves: boolean, extra: Partial<typeof DEFAULT_MECHANICS> = {}) {
  const s = createGame({ seed: 11, players: [{ isAI: false }, { isAI: false }], mapSize: 0.6, mechanics: { sequential: true, instantMoves, fog: false, ...extra } });
  s.units = {}; s.cities = {};
  s.terrain = s.terrain.map(() => 'plains');
  s.grid = { ...s.grid, shape: 'square', width: 10, height: 10 };
  s.terrain = s.terrain.slice(0, 100);
  s.deposits = s.deposits.slice(0, 100);
  s.foodDeposits = s.foodDeposits?.slice(0, 100);
  for (const p of s.players) { p.explored = new Array(100).fill(true); p.foodMods = [{ amount: 99, until: 0, source: 'test' }]; }
  return s;
}

describe('moves at once', () => {
  it('a move happens as soon as it is given, without ending the turn; each unit moves once a turn', () => {
    const s = match(true);
    const foot = Object.values(s.content.units).find(u => !u.canFound && u.domain === 'land' && !u.monster)!.id;
    const a = spawnUnit(s, 0, foot, at(1, 1)), b = spawnUnit(s, 0, foot, at(1, 5));
    expect(moveNow(s, move(0, a.id, [at(2, 1)]))).toBe(true);
    expect(a.tile).toBe(at(2, 1));
    expect(activePlayer(s)).toBe(0); expect(s.step ?? 0).toBe(0); // still player 0's turn
    expect(viewFor(s, 0).units.find(u => u.id === a.id)?.movedNow).toBe(true);
    // the same unit can't move again this turn, now or at the end of it
    expect(moveNow(s, move(0, a.id, [at(3, 1)]))).toBe(false);
    resolveTurn(s, [{ player: 0, units: [{ unit: a.id, path: [at(3, 1)] }, { unit: b.id, path: [at(2, 5)] }], cities: [] }]);
    expect(a.tile).toBe(at(2, 1)); expect(b.tile).toBe(at(2, 5));
    expect(activePlayer(s)).toBe(1);
    // not your turn: nothing moves
    expect(moveNow(s, move(0, a.id, [at(3, 1)]))).toBe(false);
    // the next turn the unit moves again
    resolveTurn(s, [{ player: 1, units: [], cities: [] }]);
    expect(moveNow(s, move(0, a.id, [at(3, 1)]))).toBe(true);
    expect(a.tile).toBe(at(3, 1));
  });
  it('off (the default), and with simultaneous turns, nothing moves until the turn ends', () => {
    const s = match(false);
    const foot = Object.values(s.content.units).find(u => !u.canFound && u.domain === 'land' && !u.monster)!.id;
    const a = spawnUnit(s, 0, foot, at(1, 1));
    expect(moveNow(s, move(0, a.id, [at(2, 1)]))).toBe(false);
    expect(a.tile).toBe(at(1, 1));
    expect(DEFAULT_MECHANICS.instantMoves).toBe(false);
    expect(resolveSetup({ seed: 3, mechanics: { instantMoves: true } }).mechanics.instantMoves).toBe(false);
    expect(resolveSetup({ seed: 3, mechanics: { sequential: true, instantMoves: true } }).mechanics.instantMoves).toBe(true);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) { const m = resolveSetup({ seed, mechanics: { sequential: true, instantMoves: 'random' } }).mechanics; seen.add(String(m.instantMoves)); }
    expect(seen).toEqual(new Set(['true', 'false']));
  });
  it('a settler that moved at once can still found a city when the turn ends', () => {
    const s = match(true);
    const settler = spawnUnit(s, 0, s.content.settler, at(4, 4));
    expect(moveNow(s, move(0, settler.id, [at(5, 4)]))).toBe(true);
    resolveTurn(s, [{ player: 0, units: [{ unit: settler.id, found: true, path: [at(6, 4)] }], cities: [] }]);
    const c = Object.values(s.cities).find(x => x.owner === 0);
    expect(c?.tile).toBe(at(5, 4));
  });
  it('action points count the moves already made', () => {
    const s = match(true, { actionPoints: true });
    const foot = Object.values(s.content.units).find(u => !u.canFound && u.domain === 'land' && !u.monster)!.id;
    const us = Array.from({ length: 6 }, (_, i) => spawnUnit(s, 0, foot, at(1, i)));
    for (const u of us) moveNow(s, move(0, u.id, [at(2, u.tile / 10 | 0)]));
    // no cities: only the realm's base points, fewer than six
    const moved = us.filter(u => u.tile % 10 === 2).length;
    expect(moved).toBeLessThan(6); expect(moved).toBeGreaterThan(0);
  });
  it('the Civilization mode turns it on', () => {
    expect(PRESETS.find(p => p.id === 'civilization')!.mechanics.instantMoves).toBe(true);
  });
});
