// Moves at once (optional, only with turn-by-turn play): a move order is carried out as soon as it is given.
import { describe, expect, it } from 'vitest';
import { actionPoints, activePlayer, citiesOf, cityAt, moveNow, resolveTurn, settle, spawnUnit } from '../src/core/engine';
import type { Orders } from '../src/core/types';
import { DEFAULT_MECHANICS } from '../src/core/types';
import { PRESETS } from '../src/core/presets';
import { createGame, resolveSetup } from '../src/gen/game';
import { viewFor } from '../src/core/view';

const at = (x: number, y: number) => y * 10 + x;
const move = (player: number, unit: number, path: number[]): Orders => ({ player, units: [{ unit, path }], cities: [] });
const settleAt = (s: ReturnType<typeof match>, player: number, tile: number) => settle(s, spawnUnit(s, player, s.content.settler, tile));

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
  it('a move happens as soon as it is given, without ending the turn; a unit moves on while it has moves left', () => {
    const s = match(true);
    const foot = Object.values(s.content.units).find(u => !u.canFound && u.domain === 'land' && !u.monster && u.movement >= 2)!.id;
    const a = spawnUnit(s, 0, foot, at(1, 1)), b = spawnUnit(s, 0, foot, at(1, 5));
    expect(moveNow(s, move(0, a.id, [at(2, 1)]))).toBe(true);
    expect(a.tile).toBe(at(2, 1));
    expect(activePlayer(s)).toBe(0); expect(s.step ?? 0).toBe(0); // still player 0's turn
    expect(viewFor(s, 0).units.find(u => u.id === a.id)?.movesLeft).toBe(a.movement - 1);
    // the rest of its moves, now
    expect(moveNow(s, move(0, a.id, Array.from({ length: a.movement - 1 }, (_, i) => at(3 + i, 1))))).toBe(true);
    expect(a.tile).toBe(at(1 + a.movement, 1));
    expect(viewFor(s, 0).units.find(u => u.id === a.id)?.movesLeft).toBe(0);
    // no moves left: nothing more this turn, now or at the end of it
    const there = a.tile;
    expect(moveNow(s, move(0, a.id, [there + 1]))).toBe(false);
    resolveTurn(s, [{ player: 0, units: [{ unit: a.id, path: [there + 1] }, { unit: b.id, path: [at(2, 5)] }], cities: [] }]);
    expect(a.tile).toBe(there); expect(b.tile).toBe(at(2, 5));
    expect(activePlayer(s)).toBe(1);
    // not your turn: nothing moves
    expect(moveNow(s, move(0, a.id, [there + 1]))).toBe(false);
    // the next turn the unit moves again
    resolveTurn(s, [{ player: 1, units: [], cities: [] }]);
    expect(moveNow(s, move(0, a.id, [there + 1]))).toBe(true);
    expect(a.tile).toBe(there + 1);
  });
  it('a unit attacks at once, from where it stands or after moving; the attack ends its turn', () => {
    const s = match(true, { health: true });
    const foot = Object.values(s.content.units).find(u => !u.canFound && u.domain === 'land' && !u.monster && u.movement >= 2)!.id;
    const a = spawnUnit(s, 0, foot, at(2, 2)), d = spawnUnit(s, 1, foot, at(3, 2));
    const fights = () => s.events.filter(e => e.tile !== undefined && /attack|battle|fight|struck|strike|wound|glance|fell|destroy|slain|kill/i.test(e.kind + e.text)).length;
    const f0 = fights();
    // attack the neighbour without moving first
    expect(moveNow(s, move(0, a.id, [at(3, 2)]))).toBe(true);
    expect(fights()).toBeGreaterThan(f0);
    expect(viewFor(s, 0).units.find(u => u.id === a.id)?.movesLeft ?? 0).toBe(0);
    expect(moveNow(s, move(0, a.id, [at(3, 2)]))).toBe(false);
    // move one step, then attack with the move it has left
    const b = spawnUnit(s, 0, foot, at(5, 5)), e = spawnUnit(s, 1, foot, at(7, 5));
    expect(moveNow(s, move(0, b.id, [at(6, 5)]))).toBe(true);
    expect(b.tile).toBe(at(6, 5));
    const f1 = fights();
    expect(moveNow(s, move(0, b.id, [at(7, 5)]))).toBe(true);
    expect(fights()).toBeGreaterThan(f1);
    // it fought from the tile next to the foe (or took the foe's tile), not from where it began
    if (s.units[b.id]) expect([at(6, 5), at(7, 5)]).toContain(b.tile);
    expect(e.id).toBeGreaterThan(0);
    expect(viewFor(s, 0).units.find(u => u.id === b.id)?.movesLeft ?? 0).toBe(0);
  });
  it('a melee attack from two tiles away walks up to the foe first and stays there', () => {
    const s = match(true, { health: true, civCombat: true });
    const foot = Object.values(s.content.units).find(u => !u.canFound && u.domain === 'land' && !u.monster && u.movement >= 2)!.id;
    const a = spawnUnit(s, 0, foot, at(1, 2)), d = spawnUnit(s, 1, foot, at(3, 2));
    expect(moveNow(s, move(0, a.id, [at(2, 2), at(3, 2)]))).toBe(true);
    if (s.units[a.id]) expect([at(2, 2), at(3, 2)]).toContain(a.tile);
    expect(s.units[d.id] ? d.tile : at(3, 2)).toBe(at(3, 2));
    expect(viewFor(s, 0).units.find(u => u.id === a.id)?.movesLeft ?? 0).toBe(0);
  });
  it('after an attack, the next turn the unit moves again (also away from the foe beside it)', () => {
    const s = match(true, { health: true, civCombat: true });
    const foot = Object.values(s.content.units).find(u => !u.canFound && u.domain === 'land' && !u.monster && u.movement >= 2)!.id;
    const a = spawnUnit(s, 0, foot, at(2, 2)), d = spawnUnit(s, 1, foot, at(3, 2));
    moveNow(s, move(0, a.id, [at(3, 2)]));
    resolveTurn(s, [{ player: 0, units: [], cities: [] }]);
    resolveTurn(s, [{ player: 1, units: [], cities: [] }]);
    if (!s.units[a.id] || !s.units[d.id]) return;
    expect(viewFor(s, 0).units.find(u => u.id === a.id)?.movesLeft).toBeUndefined();
    const from = a.tile;
    expect(moveNow(s, move(0, a.id, [from - 1]))).toBe(true);
    expect(a.tile).toBe(from - 1);
    expect(viewFor(s, 0).units.find(u => u.id === a.id)?.movesLeft).toBeGreaterThan(0);
  });
  it('a unit held up before its first step keeps its moves', () => {
    const s = match(true);
    const foot = Object.values(s.content.units).find(u => !u.canFound && u.domain === 'land' && !u.monster)!.id;
    const a = spawnUnit(s, 0, foot, at(2, 2));
    s.terrain[at(3, 2)] = 'water';
    moveNow(s, move(0, a.id, [at(3, 2)]));
    expect(a.tile).toBe(at(2, 2));
    expect(viewFor(s, 0).units.find(u => u.id === a.id)?.movesLeft).toBeUndefined();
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
  it('a settler with moves left founds its city at once, without ending the turn', () => {
    const s = match(true);
    const settler = Object.values(s.content.units).find(u => u.canFound && u.domain === 'land' && !u.monster)!.id;
    const a = spawnUnit(s, 0, settler, at(2, 2)), b = spawnUnit(s, 0, settler, at(7, 7));
    // walk one step, then found with the moves it has left
    if (a.movement >= 2) { expect(moveNow(s, move(0, a.id, [at(3, 2)]))).toBe(true); expect(a.tile).toBe(at(3, 2)); }
    const site = a.tile;
    expect(moveNow(s, { player: 0, units: [{ unit: a.id, found: true }], cities: [] })).toBe(true);
    expect(s.units[a.id]).toBeUndefined();
    expect(cityAt(s, site)?.owner).toBe(0);
    expect(activePlayer(s)).toBe(0); expect(s.step ?? 0).toBe(0); // still player 0's turn
    expect(viewFor(s, 0).cities.some(c => c.tile === site)).toBe(true); // the map shows it now
    // not your turn, or not your settler: nothing is founded
    expect(moveNow(s, { player: 1, units: [{ unit: b.id, found: true }], cities: [] })).toBe(false);
    expect(s.units[b.id]).toBeDefined();
    // ending the turn (with the found order still in it) founds nothing more
    const n = citiesOf(s, 0).length;
    resolveTurn(s, [{ player: 0, units: [{ unit: a.id, found: true }], cities: [] }]);
    expect(citiesOf(s, 0).length).toBe(n);
  });
  it('a settler with no moves left founds its city when the turn ends, as before', () => {
    const s = match(true);
    const settler = Object.values(s.content.units).find(u => u.canFound && u.domain === 'land' && !u.monster)!.id;
    const a = spawnUnit(s, 0, settler, at(2, 2));
    expect(moveNow(s, move(0, a.id, Array.from({ length: a.movement }, (_, i) => at(3 + i, 2))))).toBe(true);
    const site = a.tile;
    expect(moveNow(s, { player: 0, units: [{ unit: a.id, found: true }], cities: [] })).toBe(false);
    expect(cityAt(s, site)).toBeUndefined();
    resolveTurn(s, [{ player: 0, units: [{ unit: a.id, found: true }], cities: [] }]);
    expect(cityAt(s, site)?.owner).toBe(0);
  });
  it('without moves at once (turn by turn, or all at once), founding waits for the end of the turn', () => {
    for (const mech of [{ sequential: true, instantMoves: false }, { sequential: false, instantMoves: false }]) {
      const s = match(false, mech);
      const settler = Object.values(s.content.units).find(u => u.canFound && u.domain === 'land' && !u.monster)!.id;
      const a = spawnUnit(s, 0, settler, at(2, 2));
      expect(moveNow(s, { player: 0, units: [{ unit: a.id, found: true }], cities: [] })).toBe(false);
      expect(cityAt(s, at(2, 2))).toBeUndefined();
      resolveTurn(s, [{ player: 0, units: [{ unit: a.id, found: true }], cities: [] }, { player: 1, units: [], cities: [] }]);
      expect(cityAt(s, at(2, 2))?.owner).toBe(0);
    }
  });
  it('with action points, founding at once spends a point, and the new city adds its point from the next turn', () => {
    const s = match(true, { actionPoints: true });
    const settler = Object.values(s.content.units).find(u => u.canFound && u.domain === 'land' && !u.monster)!.id;
    const a = spawnUnit(s, 0, settler, at(2, 2));
    const before = actionPoints(s, s.players[0]).total;
    expect(moveNow(s, { player: 0, units: [{ unit: a.id, found: true }], cities: [] })).toBe(true);
    expect(citiesOf(s, 0).length).toBe(1);
    expect(actionPoints(s, s.players[0]).total).toBe(before - 1);
    expect(viewFor(s, 0).ap!.total).toBe(before - 1);
    resolveTurn(s, [{ player: 0, units: [], cities: [] }]);
    resolveTurn(s, [{ player: 1, units: [], cities: [] }]);
    expect(actionPoints(s, s.players[0]).total).toBe(before + 1);
  });
  it('the Civilization mode turns it on', () => {
    expect(PRESETS.find(p => p.id === 'civilization')!.mechanics.instantMoves).toBe(true);
  });
  it('a shot (Ranged attacks) is fired as soon as it is ordered; it ends the unit\'s turn, and a walled city shoots once a turn', () => {
    const s = match(true, { ranged: true, health: true });
    const archer = Object.values(s.content.units).find(u => !u.monster && u.domain === 'land' && u.effects.some(e => s.content.effects[e]?.action.kind === 'ranged'))!.id;
    const foot = Object.values(s.content.units).find(u => !u.canFound && u.domain === 'land' && !u.monster && !u.effects.some(e => s.content.effects[e]?.action.kind === 'ranged'))!.id;
    const a = spawnUnit(s, 0, archer, at(2, 2)), d = spawnUnit(s, 1, foot, at(4, 2));
    // shots fired so far (events are pruned as rounds pass, so count each one once)
    const seen = new Set<object>();
    const shotEvents = () => { for (const e of s.events) if ((e.data as { mode?: string })?.mode === 'shot') seen.add(e); return seen.size; };
    expect(viewFor(s, 0).units.find(u => u.id === a.id)?.targets).toContain(d.tile);
    const target = d.tile;
    expect(moveNow(s, { player: 0, units: [{ unit: a.id, shoot: target }], cities: [] })).toBe(true);
    expect(shotEvents()).toBe(1); // fired now, not at the end of the turn
    expect(activePlayer(s)).toBe(0);
    expect(a.tile).toBe(at(2, 2));
    // the shot ends its turn: no more moves, no more shots, and none at the end of the turn
    expect(viewFor(s, 0).units.find(u => u.id === a.id)?.movesLeft).toBe(0);
    expect(viewFor(s, 0).units.find(u => u.id === a.id)?.targets).toEqual([]);
    expect(moveNow(s, { player: 0, units: [{ unit: a.id, shoot: target }], cities: [] })).toBe(false);
    resolveTurn(s, [{ player: 0, units: [{ unit: a.id, shoot: target }], cities: [] }]);
    expect(shotEvents()).toBe(1);
    // a unit that has moved this turn shoots no more
    resolveTurn(s, [{ player: 1, units: [], cities: [] }]);
    if (!s.units[d.id]) spawnUnit(s, 1, foot, at(4, 2));
    const n = shotEvents();
    expect(moveNow(s, move(0, a.id, [at(2, 3)]))).toBe(true);
    expect(moveNow(s, { player: 0, units: [{ unit: a.id, shoot: at(4, 2) }], cities: [] })).toBe(false);
    expect(shotEvents()).toBe(n);
    // a walled city shoots at once, once a turn
    const walls = Object.values(s.content.buildings).find(b => b.effects.some(e => s.content.effects[e]?.action.kind === 'cityDefense'));
    expect(walls).toBeDefined();
    if (walls) {
      const c = settleAt(s, 0, at(6, 6)); c.buildings.push(walls.id);
      const e = spawnUnit(s, 1, foot, at(7, 7));
      const before = shotEvents();
      expect(moveNow(s, { player: 0, units: [], cities: [{ city: c.id, shoot: e.tile }] })).toBe(true);
      expect(shotEvents()).toBe(before + 1);
      expect(viewFor(s, 0).cities.find(x => x.id === c.id)?.targets).toEqual([]);
      expect(moveNow(s, { player: 0, units: [], cities: [{ city: c.id, shoot: e.tile }] })).toBe(false);
      resolveTurn(s, [{ player: 0, units: [], cities: [{ city: c.id, shoot: e.tile }] }]);
      expect(shotEvents()).toBe(before + 1);
    }
  });
  it('without moves at once, a shot still waits for the end of the turn', () => {
    const s = match(false, { ranged: true, health: true });
    const archer = Object.values(s.content.units).find(u => !u.monster && u.domain === 'land' && u.effects.some(e => s.content.effects[e]?.action.kind === 'ranged'))!.id;
    const foot = Object.values(s.content.units).find(u => !u.canFound && u.domain === 'land' && !u.monster && !u.effects.some(e => s.content.effects[e]?.action.kind === 'ranged'))!.id;
    const a = spawnUnit(s, 0, archer, at(2, 2)), d = spawnUnit(s, 1, foot, at(4, 2));
    const shotEvents = () => s.events.filter(e => (e.data as { mode?: string })?.mode === 'shot').length;
    expect(moveNow(s, { player: 0, units: [{ unit: a.id, shoot: d.tile }], cities: [] })).toBe(false);
    expect(shotEvents()).toBe(0);
    resolveTurn(s, [{ player: 0, units: [{ unit: a.id, shoot: d.tile }], cities: [] }]);
    expect(shotEvents()).toBe(1);
  });
});
