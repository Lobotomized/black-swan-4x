// Move, then shoot (optional, only with Ranged attacks and Moves at once): a ranged unit with moves left may
// shoot after moving, as a melee unit attacks after moving; once its moves are used it cannot shoot.
import { describe, expect, it } from 'vitest';
import { moveNow, moveAllowance, shootAfterMoveOn, spawnUnit } from '../src/core/engine';
import { DEFAULT_MECHANICS } from '../src/core/types';
import { createGame } from '../src/gen/game';
import { viewFor } from '../src/core/view';

const at = (x: number, y: number) => y * 10 + x;

function match(extra: Partial<typeof DEFAULT_MECHANICS>) {
  const s = createGame({ seed: 11, players: [{ isAI: false }, { isAI: false }], mapSize: 0.6, mechanics: { sequential: true, instantMoves: true, ranged: true, fog: false, health: true, ...extra } });
  s.units = {}; s.cities = {};
  s.terrain = s.terrain.map(() => 'plains');
  s.grid = { ...s.grid, shape: 'square', width: 10, height: 10 };
  s.terrain = s.terrain.slice(0, 100);
  s.deposits = s.deposits.slice(0, 100);
  s.foodDeposits = s.foodDeposits?.slice(0, 100);
  for (const p of s.players) { p.explored = new Array(100).fill(true); p.foodMods = [{ amount: 99, until: 0, source: 'test' }]; }
  const ranged = (id: string) => s.content.units[id].effects.some(e => s.content.effects[e]?.action.kind === 'ranged');
  const archer = Object.values(s.content.units).find(u => !u.monster && u.domain === 'land' && ranged(u.id))!;
  archer.movement = Math.max(archer.movement, 2);
  const foot = Object.values(s.content.units).find(u => !u.canFound && u.domain === 'land' && !u.monster && !ranged(u.id))!.id;
  const a = spawnUnit(s, 0, archer.id, at(1, 2)), d = spawnUnit(s, 1, foot, at(4, 2));
  const seen = new Set<object>();
  const shots = () => { for (const e of s.events) if ((e.data as { mode?: string })?.mode === 'shot') seen.add(e); return seen.size; };
  return { s, a, d, shots };
}
const step = (player: number, unit: number, path: number[]) => ({ player, units: [{ unit, path }], cities: [] });
const shoot = (player: number, unit: number, tile: number) => ({ player, units: [{ unit, shoot: tile }], cities: [] });

describe('move, then shoot', () => {
  it('on: a unit that moved may still shoot while it has moves left; the shot ends its turn', () => {
    const { s, a, d, shots } = match({ shootAfterMove: true });
    expect(shootAfterMoveOn(s)).toBe(true);
    expect(moveNow(s, step(0, a.id, [at(2, 2)]))).toBe(true);
    expect(viewFor(s, 0).units.find(u => u.id === a.id)?.targets).toContain(d.tile);
    expect(moveNow(s, shoot(0, a.id, d.tile))).toBe(true);
    expect(shots()).toBe(1);
    expect(viewFor(s, 0).units.find(u => u.id === a.id)?.movesLeft).toBe(0);
    expect(moveNow(s, shoot(0, a.id, at(4, 2)))).toBe(false);
  });
  it('on: a unit that used all its moves cannot shoot', () => {
    const { s, a, shots } = match({ shootAfterMove: true });
    const n = moveAllowance(s, a);
    expect(moveNow(s, step(0, a.id, Array.from({ length: n }, (_, i) => at(1, 3 + i))))).toBe(true);
    expect(viewFor(s, 0).units.find(u => u.id === a.id)?.movesLeft).toBe(0);
    expect(viewFor(s, 0).units.find(u => u.id === a.id)?.targets ?? []).toEqual([]);
    expect(shots()).toBe(0);
  });
  it('off: the old rule, a unit that moved shoots no more, and nothing of the option is in the match', () => {
    const { s, a, d, shots } = match({ shootAfterMove: false });
    expect(shootAfterMoveOn(s)).toBe(false);
    expect(moveNow(s, step(0, a.id, [at(2, 2)]))).toBe(true);
    expect(viewFor(s, 0).units.find(u => u.id === a.id)?.targets).toEqual([]);
    expect(moveNow(s, shoot(0, a.id, d.tile))).toBe(false);
    expect(shots()).toBe(0);
    expect(s.events.find(e => e.kind === 'world')?.text ?? '').not.toMatch(/move, then shoot/);
  });
  it('needs Ranged attacks and Moves at once', () => {
    for (const m of [{ ranged: false }, { instantMoves: false }]) {
      const s = createGame({ seed: 3, players: [{ isAI: true }, { isAI: true }], mapSize: 0.6, mechanics: { sequential: true, instantMoves: true, ranged: true, shootAfterMove: true, ...m } });
      expect(shootAfterMoveOn(s)).toBe(false);
    }
    const s = createGame({ seed: 3, players: [{ isAI: true }, { isAI: true }], mapSize: 0.6, mechanics: { sequential: true, instantMoves: true, ranged: true, shootAfterMove: true } });
    expect(s.events.find(e => e.kind === 'world')?.text ?? '').toMatch(/move, then shoot/);
  });
});
