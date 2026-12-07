// Civilians stack: a settler or worker shares a tile with a fighter that guards it; alone, an enemy fighter captures it.
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/gen/game';
import { gridOf, guardedBy, isGuarded, resolveTurn, spawnUnit, unitAt } from '../src/core/engine';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import { problems } from './invariants';
import type { GameState, Mechanics, Orders, UnitOrder } from '../src/core/types';

const two = [{ isAI: false }, { isAI: false }];
const game = (seed = 41, more: Partial<Mechanics> = {}) => createGame({ seed, players: two, mechanics: { civilians: true, fog: false, ...more } });
const fighterType = (s: GameState) => Object.values(s.content.units).filter(u => !u.monster && !u.canFound && !u.canWork && !u.support && u.domain === 'land').sort((a, b) => a.tier - b.tier)[0];
const orders = (s: GameState, units: Record<number, UnitOrder[]>): Orders[] => [0, 1].map(p => ({ player: p, units: units[p] ?? [], cities: [], ponder: decideOrders(s, p).ponder }));
/** an open patch of land away from cities: a tile and its free land neighbours */
function patch(s: GameState): [number, number[]] {
  const g = gridOf(s);
  for (let t = 0; t < g.size; t++) {
    if (s.terrain[t] === 'water' || unitAt(s, t) || Object.values(s.cities).some(c => g.distance(c.tile, t) < 4)) continue;
    const ns = g.neighbors(t).filter(n => s.terrain[n] !== 'water' && !unitAt(s, n) && !g.neighbors(n).some(m => unitAt(s, m) && m !== t));
    if (ns.length >= 4) return [t, ns];
  }
  throw new Error('no patch');
}

describe('civilians stack', () => {
  it('off (the default) leaves no trace: one unit to a tile, and a settler attacked fights for itself', () => {
    const s = createGame({ seed: 41, players: two, mechanics: { fog: false } }), [t, ns] = patch(s);
    expect(s.events[0].text).not.toContain('civilians stack');
    const f = spawnUnit(s, 0, fighterType(s).id, t), st = spawnUnit(s, 0, s.content.settler, ns[0]);
    resolveTurn(s, orders(s, { 0: [{ unit: st.id, path: [t] }] }));
    expect(s.units[st.id].tile).toBe(ns[0]);
    expect(s.units[st.id].carriedBy).toBeUndefined();
    expect(viewFor(s, 0).units.some(u => u.guards !== undefined || u.guarded)).toBe(false);
    const foe = spawnUnit(s, 1, fighterType(s).id, ns[1]);
    void f; void foe;
    const before = s.events.length;
    resolveTurn(s, orders(s, { 1: [{ unit: foe.id, path: [ns[0]] }] }));
    expect(s.events.slice(before).some(e => e.kind === 'capture')).toBe(false);
    if (s.units[st.id]) expect(s.units[st.id].owner).toBe(0); // it fought; it was never taken
  });
  it('the first Chronicle entry names it when on', () => {
    expect(game().events[0].text).toContain('civilians stack');
  });
  it('a settler moves onto a fighter and is guarded; enemies see it there', () => {
    const s = game(), [t, ns] = patch(s);
    const f = spawnUnit(s, 0, fighterType(s).id, t), st = spawnUnit(s, 0, s.content.settler, ns[0]);
    resolveTurn(s, orders(s, { 0: [{ unit: st.id, path: [t] }] }));
    expect(st.tile).toBe(t);
    expect(isGuarded(s, st)).toBe(true);
    expect(guardedBy(s, f)?.id).toBe(st.id);
    expect(unitAt(s, t)?.id).toBe(f.id);
    const mine = viewFor(s, 0).units;
    expect(mine.find(u => u.id === f.id)?.guards).toBe(st.id);
    expect(mine.find(u => u.id === st.id)?.guarded).toBe(true);
    expect(mine.find(u => u.id === f.id)?.cargo).toEqual([]);
    expect(viewFor(s, 1).units.some(u => u.id === st.id)).toBe(true);
  });
  it('a fighter that steps onto a lone settler guards it; when it moves on, the settler stays', () => {
    const s = game(), [t, ns] = patch(s);
    const f = spawnUnit(s, 0, fighterType(s).id, ns[0]), st = spawnUnit(s, 0, s.content.settler, t);
    resolveTurn(s, orders(s, { 0: [{ unit: f.id, path: [t] }] }));
    expect(f.tile).toBe(t);
    expect(isGuarded(s, s.units[st.id])).toBe(true);
    resolveTurn(s, orders(s, { 0: [{ unit: f.id, path: [ns[1]] }] }));
    expect(f.tile).toBe(ns[1]);
    expect(s.units[st.id].tile).toBe(t);
    expect(s.units[st.id].carriedBy).toBeUndefined();
  });
  it('a fighter and a settler stepping onto the same empty tile share it', () => {
    const s = game(), [t, ns] = patch(s);
    const f = spawnUnit(s, 0, fighterType(s).id, ns[0]), st = spawnUnit(s, 0, s.content.settler, ns[1]);
    resolveTurn(s, orders(s, { 0: [{ unit: st.id, path: [t] }, { unit: f.id, path: [t] }] }));
    expect(f.tile).toBe(t);
    expect(s.units[st.id].tile).toBe(t);
    expect(isGuarded(s, s.units[st.id])).toBe(true);
  });
  it('a guarded settler still founds a city where it stands', () => {
    const s = game(), [t, ns] = patch(s);
    const f = spawnUnit(s, 0, fighterType(s).id, t), st = spawnUnit(s, 0, s.content.settler, ns[0]);
    resolveTurn(s, orders(s, { 0: [{ unit: st.id, path: [t] }] }));
    expect(isGuarded(s, st)).toBe(true);
    expect(viewFor(s, 0).units.find(u => u.id === st.id)?.canFoundHere).toBe(true);
    resolveTurn(s, orders(s, { 0: [{ unit: st.id, found: true }] }));
    expect(Object.values(s.cities).some(c => c.tile === t && c.owner === 0)).toBe(true);
    expect(s.units[st.id]).toBeUndefined();
    expect(s.units[f.id].tile).toBe(t);
  });
  it('an enemy fighter that moves onto a lone settler captures it', () => {
    const s = game(), [t, ns] = patch(s);
    const st = spawnUnit(s, 0, s.content.settler, t), foe = spawnUnit(s, 1, fighterType(s).id, ns[0]);
    resolveTurn(s, orders(s, { 1: [{ unit: foe.id, path: [t] }] }));
    expect(s.units[foe.id].tile).toBe(t);
    expect(s.units[st.id].owner).toBe(1);
    expect(s.units[st.id].carriedBy).toBe(foe.id);
    expect(s.events.some(e => e.kind === 'capture' && e.data?.civilian)).toBe(true);
  });
  it('a guarded settler is safe: the foe must fight the fighter first', () => {
    for (const seed of [41, 42, 43, 44]) {
      const s = game(seed), [t, ns] = patch(s);
      const f = spawnUnit(s, 0, fighterType(s).id, t), st = spawnUnit(s, 0, s.content.settler, ns[0]);
      resolveTurn(s, orders(s, { 0: [{ unit: st.id, path: [t] }] }));
      const foe = spawnUnit(s, 1, fighterType(s).id, ns[1]);
      resolveTurn(s, orders(s, { 1: [{ unit: foe.id, path: [t] }] }));
      expect(s.events.some(e => e.kind === 'combat' && e.turn === s.turn - 1), `seed ${seed}`).toBe(true);
      if (s.units[f.id]) { expect(s.units[st.id].owner).toBe(0); expect(isGuarded(s, s.units[st.id])).toBe(true); }
      else expect(s.units[st.id] === undefined || s.units[st.id].owner === 1 || s.units[st.id].carriedBy === undefined).toBe(true);
    }
  });
  it('a civilian never attacks: it stops short of a foe', () => {
    const s = game(), [t, ns] = patch(s);
    const st = spawnUnit(s, 0, s.content.settler, t), foe = spawnUnit(s, 1, fighterType(s).id, ns[0]);
    resolveTurn(s, orders(s, { 0: [{ unit: st.id, path: [ns[0]] }] }));
    expect(s.units[foe.id]).toBeTruthy();
    expect(s.units[st.id].tile).toBe(t);
    expect(s.units[st.id].owner).toBe(0);
  });
  it('workers stack too', () => {
    const s = game(41, { works: true, workers: true }), [t, ns] = patch(s);
    const wk = Object.values(s.content.units).find(u => u.canWork)!;
    const f = spawnUnit(s, 0, fighterType(s).id, t), w = spawnUnit(s, 0, wk.id, ns[0]);
    resolveTurn(s, orders(s, { 0: [{ unit: w.id, path: [t] }] }));
    expect(isGuarded(s, w)).toBe(true);
    expect(guardedBy(s, f)?.id).toBe(w.id);
  });
  it('the AI plays long games with it on (Civilization mode pieces)', () => {
    const s = createGame({ seed: 7003, players: [{ isAI: true }, { isAI: true }, { isAI: true }], mechanics: { civilians: true, works: true, workers: true, openTree: true, science: true, settlerStart: true } });
    for (let i = 0; i < 120 && s.winner === null; i++) {
      resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
      expect(problems(s)).toEqual([]);
      for (const u of Object.values(s.units)) if (u.carriedBy !== undefined) expect(s.units[u.carriedBy], `unit ${u.id} rides a missing unit`).toBeTruthy();
    }
  });
});
