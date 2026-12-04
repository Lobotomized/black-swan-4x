// Support units: they join a fighter, move with it, lend it their abilities, never attack, and are captured alone.
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/gen/game';
import { generateContent } from '../src/gen/content';
import { canEscort, escortsOf, gridOf, isEscort, resolveTurn, spawnUnit, unitAt } from '../src/core/engine';
import { MECHANIC_VERBS } from '../src/gen/effects';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import type { GameState, Orders, UnitOrder } from '../src/core/types';

const two = [{ isAI: false }, { isAI: false }];
const game = (seed = 41) => createGame({ seed, players: two, mechanics: { support: true, fog: false } });
const supType = (s: GameState) => Object.values(s.content.units).find(u => u.support)!;
const fighterType = (s: GameState) => Object.values(s.content.units).filter(u => !u.monster && !u.canFound && !u.support && u.domain === 'land').sort((a, b) => a.tier - b.tier)[0];
const orders = (s: GameState, units: Record<number, UnitOrder[]>): Orders[] => [0, 1].map(p => ({ player: p, units: units[p] ?? [], cities: [], ponder: decideOrders(s, p).ponder }));
/** an open patch of land: a tile and its free land neighbours */
function patch(s: GameState): [number, number[]] {
  const g = gridOf(s);
  for (let t = 0; t < g.size; t++) {
    if (s.terrain[t] === 'water' || unitAt(s, t) || Object.values(s.cities).some(c => g.distance(c.tile, t) < 3)) continue;
    const ns = g.neighbors(t).filter(n => s.terrain[n] !== 'water' && !unitAt(s, n) && !Object.values(s.cities).some(c => c.tile === n));
    if (ns.length >= 4) return [t, ns];
  }
  throw new Error('no patch');
}

describe('support units', () => {
  it('off (the default) leaves no trace', () => {
    const s = createGame({ seed: 41, players: two });
    expect(Object.values(s.content.units).some(u => u.support)).toBe(false);
    expect(JSON.stringify(s.content.effects)).not.toContain('"aid"');
    expect(viewFor(s, 0).units.some(u => u.support || u.escort !== undefined)).toBe(false);
    expect(s.events[0].text).not.toContain('support units');
    const on = generateContent(41, undefined, { support: true }), off = generateContent(41);
    expect(Object.keys(on.knowledge)).toEqual(Object.keys(off.knowledge));
  });
  it('aid is a verb of the grammar, and every support unit has it and never attacks', () => {
    expect(MECHANIC_VERBS.support).toContain('aid');
    for (const seed of [3, 41, 977]) {
      const s = game(seed), sups = Object.values(s.content.units).filter(u => u.support);
      expect(sups.length).toBeGreaterThan(0);
      for (const u of sups) {
        expect(u.effects.some(e => s.content.effects[e]?.action.kind === 'aid')).toBe(true);
        expect(u.attack.every(f => f.value === 0)).toBe(true);
      }
      expect(s.events[0].text).toContain('support units');
    }
  });
  it('a support unit joins a fighter and moves with it; the fighter rolls with its aid', () => {
    const s = game(), [t, ns] = patch(s);
    const f = spawnUnit(s, 0, fighterType(s).id, t), sp = spawnUnit(s, 0, supType(s).id, ns[0]);
    resolveTurn(s, orders(s, { 0: [{ unit: sp.id, path: [t] }] }));
    expect(isEscort(s, sp)).toBe(true);
    expect(escortsOf(s, f).map(x => x.id)).toEqual([sp.id]);
    expect(canEscort(s, spawnUnit(s, 0, supType(s).id, ns[2]), f)).toBe(false); // one escort each
    resolveTurn(s, orders(s, { 0: [{ unit: f.id, path: [ns[1]] }] }));
    expect(f.tile).toBe(ns[1]);
    expect(s.units[sp.id].tile).toBe(ns[1]);
    expect(viewFor(s, 0).units.find(u => u.id === f.id)?.escort).toBe(sp.id);
  });
  it('a fighter that steps onto a lone support unit takes it along', () => {
    const s = game(), [t, ns] = patch(s);
    const f = spawnUnit(s, 0, fighterType(s).id, ns[0]), sp = spawnUnit(s, 0, supType(s).id, t);
    resolveTurn(s, orders(s, { 0: [{ unit: f.id, path: [t] }] }));
    expect(f.tile).toBe(t);
    expect(s.units[sp.id].carriedBy).toBe(f.id);
  });
  it('never attacks: it stops short of a foe', () => {
    const s = game(), [t, ns] = patch(s);
    const sp = spawnUnit(s, 0, supType(s).id, t), foe = spawnUnit(s, 1, fighterType(s).id, ns[0]);
    spawnUnit(s, 0, fighterType(s).id, ns[1]); // a guard, so it is not captured
    resolveTurn(s, orders(s, { 0: [{ unit: sp.id, path: [ns[0]] }] }));
    expect(s.units[foe.id]).toBeTruthy();
    expect(s.units[sp.id].tile).toBe(t);
    expect(s.units[sp.id].owner).toBe(0);
  });
  it('alone beside an enemy fighter, it is captured', () => {
    const s = game(), [t, ns] = patch(s);
    const sp = spawnUnit(s, 0, supType(s).id, t);
    spawnUnit(s, 1, fighterType(s).id, ns[0]);
    resolveTurn(s, orders(s, {}));
    expect(s.units[sp.id].owner).toBe(1);
    expect(s.events.some(e => e.kind === 'capture')).toBe(true);
  });
  it('the AI builds and uses them in a long game', () => {
    const s = createGame({ seed: 7003, players: [{ isAI: true }, { isAI: true }, { isAI: true }], mechanics: { support: true, openTree: true, science: true } });
    let seen = false;
    for (let i = 0; i < 120 && s.winner === null; i++) {
      resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
      if (Object.values(s.units).some(u => isEscort(s, u))) { seen = true; break; }
    }
    expect(seen).toBe(true);
  });
});
