// The simplest die that rolls the same: 2 2 6 6 8 8 is 2 6 8.
import { describe, expect, it } from 'vitest';
import { resolveTurn, simplifyDie } from '../src/core/engine';
import { createGame } from '../src/gen/game';
import { decideOrders } from '../src/ai/ai';
import type { Die } from '../src/core/types';

const d = (...v: number[]): Die => v.map(value => ({ value }));
const vals = (x: Die) => x.map(f => f.value);
const gcdOf = (x: Die) => { const m = new Map<string, number>(); for (const f of x) { const k = `${f.value}|${f.effect ?? ''}|${f.until ?? ''}`; m.set(k, (m.get(k) ?? 0) + 1); } const g = (a: number, b: number): number => (b ? g(b, a % b) : a); return [...m.values()].reduce(g); };

describe('simplest dice', () => {
  it('divides every face count by their common factor', () => {
    expect(vals(simplifyDie(d(2, 2, 6, 6, 8, 8)))).toEqual([2, 6, 8]);
    expect(vals(simplifyDie(d(2, 6, 8, 2, 6, 8)))).toEqual([2, 6, 8]);
    expect(vals(simplifyDie(d(3, 3, 3, 5, 5, 5)))).toEqual([3, 5]);
    expect(vals(simplifyDie(d(4, 4, 4, 4, 1, 1)))).toEqual([4, 4, 1]);
    expect(vals(simplifyDie(d(5, 5)))).toEqual([5]);
  });
  it('leaves a die alone when it has no simpler twin', () => {
    expect(vals(simplifyDie(d(2, 2, 6, 8)))).toEqual([2, 2, 6, 8]);
    expect(vals(simplifyDie(d(1, 2, 3, 4, 5, 6)))).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it('counts faces with an ability or a time limit as different', () => {
    const x: Die = [{ value: 3, effect: 'e1' }, { value: 3 }, { value: 4, effect: 'e1' }, { value: 4 }];
    expect(simplifyDie(x)).toHaveLength(4);
    const y: Die = [{ value: 3, until: 5 }, { value: 3, until: 5 }, { value: 6 }, { value: 6 }];
    expect(simplifyDie(y)).toEqual([{ value: 3, until: 5 }, { value: 6 }]);
  });
  it('every die in a match stays in its simplest form', () => {
    const s = createGame({ seed: 7001, players: [{ isAI: true }, { isAI: true }, { isAI: true }] });
    for (const u of Object.values(s.content.units)) { expect(gcdOf(u.attack)).toBe(1); expect(gcdOf(u.defense)).toBe(1); }
    for (let i = 0; i < 40 && s.winner === null; i++) {
      resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
      for (const u of Object.values(s.units)) { expect(gcdOf(u.attack)).toBe(1); expect(gcdOf(u.defense)).toBe(1); }
      for (const c of Object.values(s.cities)) expect(gcdOf(c.defense)).toBe(1);
    }
  });
});
