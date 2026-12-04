// Ruins (optional): one-time sites; the first unit in finds a reward or springs a trap.
import { describe, expect, it } from 'vitest';
import { delves, resolveTurn, spawnUnit } from '../src/core/engine';
import type { GameState, Orders } from '../src/core/types';
import { createGame } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import { gridOf } from '../src/core/engine';

const game = (mechanics: Record<string, boolean>, seed = 2700) => createGame({ seed, players: [{ isAI: true }, { isAI: true }], mechanics });
const delveFx = (s: GameState) => Object.values(s.content.effects).filter(e => e.action.kind === 'delve');
const walk = (s: GameState, unit: number, to: number): Orders[] => s.players.filter(p => p.alive).map(p => ({ player: p.id, units: p.id === s.units[unit].owner ? [{ unit, path: [to] }] : [], cities: [] }));
/** a land unit of player 0 standing next to a ruin */
function nextToRuin(s: GameState, type?: string) {
  const grid = gridOf(s);
  const r = s.ruins![0];
  const from = grid.neighbors(r).find(t => s.terrain[t] !== 'water' && !Object.values(s.units).some(u => u.tile === t) && !Object.values(s.cities).some(c => c.tile === t))!;
  const t = type ?? Object.values(s.content.units).find(d => !d.monster && !d.canFound && d.domain === 'land' && !delveFx(s).some(e => d.effects.includes(e.id)))!.id;
  return { r, u: spawnUnit(s, 0, t, from) };
}

describe('ruins off leaves no trace', () => {
  it('no ruins, no delve verb, nothing in the view', () => {
    for (const seed of [2700, 2701, 2702]) {
      const s = game({}, seed);
      expect(s.ruins).toBeUndefined();
      expect(delveFx(s)).toEqual([]);
      expect(viewFor(s, 0).ruins).toBeUndefined();
    }
  });
  it('turning it on leaves the map and content alone', () => {
    const a = game({ ruins: true }), b = game({});
    expect(a.terrain).toEqual(b.terrain);
    expect(Object.keys(a.content.knowledge)).toEqual(Object.keys(b.content.knowledge));
  });
});

describe('ruins', () => {
  it('are placed away from capitals; the delve verb is guaranteed on a unit; content is valid', () => {
    for (const seed of [2700, 2701, 2702, 2703]) {
      const s = game({ ruins: true }, seed);
      expect(validateContent(s.content)).toEqual([]);
      expect(s.ruins!.length).toBeGreaterThanOrEqual(2);
      for (const r of s.ruins!) { expect(s.terrain[r]).not.toBe('water'); for (const c of Object.values(s.cities)) expect(gridOf(s).distance(c.tile, r)).toBeGreaterThanOrEqual(3); }
      expect(Object.values(s.content.units).some(u => u.effects.some(e => s.content.effects[e].action.kind === 'delve'))).toBe(true);
      expect(s.events[0].text).toMatch(/ruins to search/);
    }
  });
  it('a unit that enters searches it once: a reward or a trap, reported', () => {
    let gifts = 0, traps = 0;
    for (let seed = 2700; seed < 2730; seed++) {
      const s = game({ ruins: true }, seed);
      const { r, u } = nextToRuin(s);
      resolveTurn(s, walk(s, u.id, r));
      expect(s.ruins!.includes(r)).toBe(false);
      const ev = s.events.find(e => e.kind === 'ruin');
      expect(ev).toBeTruthy();
      (ev!.data as { trap: boolean }).trap ? traps++ : gifts++;
    }
    expect(gifts).toBeGreaterThan(traps);
    expect(traps).toBeGreaterThan(0);
  });
  it('a delver springs no traps', () => {
    for (let seed = 2700; seed < 2720; seed++) {
      const s = game({ ruins: true }, seed);
      const d = Object.values(s.content.units).find(x => x.effects.some(e => s.content.effects[e].action.kind === 'delve'))!;
      const { r, u } = nextToRuin(s, d.id);
      expect(delves(s, u)).toBe(true);
      resolveTurn(s, walk(s, u.id, r));
      expect((s.events.find(e => e.kind === 'ruin')!.data as { trap: boolean }).trap).toBe(false);
    }
  });
  it('the view shows only ruins you have seen', () => {
    const s = game({ ruins: true });
    const v = viewFor(s, 0);
    for (const r of v.ruins!) expect(s.players[0].explored[r]).toBe(true);
  });
  it('AI games still finish, and search ruins', () => {
    const s = game({ ruins: true }, 2750);
    const n = s.ruins!.length;
    for (let i = 0; i < 200 && s.winner === null; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
    expect(s.winner).not.toBeNull();
    expect(s.ruins!.length).toBeLessThan(n);
  });
});
