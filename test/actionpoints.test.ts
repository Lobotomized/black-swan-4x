// Action points (optional): a shared pool of orders each turn; every unit that moves or founds spends one.
import { describe, expect, it } from 'vitest';
import { actionPoints, AP_BASE, citiesOf, gridOf, resolveTurn, spawnUnit, terrainOk, unitAt, cityAt } from '../src/core/engine';
import type { GameState, Orders } from '../src/core/types';
import { createGame } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';

const game = (mechanics: Record<string, boolean>, seed = 2900) => createGame({ seed, players: [{ isAI: true }, { isAI: true }], mechanics });
const cmds = (s: GameState) => Object.values(s.content.effects).filter(e => e.action.kind === 'command');
/** n fresh units of player 0, each with a free land tile next to it */
function army(s: GameState, n: number) {
  const grid = gridOf(s);
  const type = Object.values(s.content.units).find(d => !d.monster && !d.canFound && d.domain === 'land')!.id;
  const out: { id: number; to: number }[] = [];
  const used = new Set<number>();
  for (let t = 0; t < grid.size && out.length < n; t++) {
    if (!terrainOk(s, 'land', t) || unitAt(s, t) || cityAt(s, t) || used.has(t)) continue;
    const to = grid.neighbors(t).find(x => terrainOk(s, 'land', x) && !unitAt(s, x) && !cityAt(s, x) && !used.has(x));
    if (to === undefined) continue;
    used.add(t); used.add(to);
    out.push({ id: spawnUnit(s, 0, type, t).id, to });
  }
  return out;
}

describe('action points off leaves no trace', () => {
  it('no command verb, nothing in the view, every unit moves', () => {
    const s = game({});
    expect(cmds(s)).toEqual([]);
    expect(viewFor(s, 0).ap).toBeUndefined();
    const a = army(s, 10);
    resolveTurn(s, [{ player: 0, units: a.map(x => ({ unit: x.id, path: [x.to] })), cities: [] }, { player: 1, units: [], cities: [] }]);
    expect(a.filter(x => s.units[x.id]?.tile === x.to).length).toBeGreaterThan(AP_BASE + 4);
    expect(s.events.some(e => e.kind === 'orders')).toBe(false);
  });
});

describe('action points', () => {
  it('the command verb is guaranteed on a building; content is valid', () => {
    for (const seed of [2900, 2901, 2902, 2903]) {
      const s = game({ actionPoints: true }, seed);
      expect(validateContent(s.content)).toEqual([]);
      expect(Object.values(s.content.buildings).some(b => b.effects.some(e => s.content.effects[e].action.kind === 'command'))).toBe(true);
      for (const e of cmds(s)) expect(e.text).toMatch(/action points? each turn/);
    }
  });
  it('the pool: base, cities, buildings; shown in the view', () => {
    const s = game({ actionPoints: true });
    const p = s.players[0];
    expect(actionPoints(s, p).total).toBe(AP_BASE + citiesOf(s, 0).length);
    const b = Object.values(s.content.buildings).find(x => x.effects.some(e => s.content.effects[e].action.kind === 'command'))!;
    const n = b.effects.map(e => s.content.effects[e].action).reduce((k, a) => k + (a.kind === 'command' ? a.amount : 0), 0);
    citiesOf(s, 0)[0].buildings.push(b.id);
    expect(actionPoints(s, p).total).toBe(AP_BASE + citiesOf(s, 0).length + n);
    expect(viewFor(s, 0).ap!.total).toBe(actionPoints(s, p).total);
  });
  it('only the first orders are paid for, in the order given; the rest hold, and the realm is told', () => {
    const s = game({ actionPoints: true });
    const cap = actionPoints(s, s.players[0]).total;
    const a = army(s, cap + 3).reverse(); // given in reverse id order: the order given decides, not the id
    resolveTurn(s, [{ player: 0, units: a.map(x => ({ unit: x.id, path: [x.to] })), cities: [] }, { player: 1, units: [], cities: [] }]);
    const moved = a.filter(x => s.units[x.id]?.tile === x.to);
    expect(moved.length).toBe(cap);
    expect(moved.map(x => x.id)).toEqual(a.slice(0, cap).map(x => x.id));
    expect(s.events.some(e => e.kind === 'orders' && e.text.includes('3 orders'))).toBe(true);
  });
  it('the AI spends its points first on what matters, and games finish', () => {
    const s = game({ actionPoints: true }, 2950);
    for (let i = 0; i < 220 && s.winner === null; i++) {
      const orders: Orders[] = s.players.filter(p => p.alive).map(p => decideOrders(s, p.id));
      for (const o of orders) expect(o.units.filter(u => u.found || u.path?.length).length).toBeLessThanOrEqual(actionPoints(s, s.players[o.player]).total);
      resolveTurn(s, orders);
    }
    expect(s.winner).not.toBeNull();
  });
});
