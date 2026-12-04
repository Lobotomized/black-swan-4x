// Two worlds (optional): a second map beside the first, its own terrain and monsters, joined only by portals.
import { describe, expect, it } from 'vitest';
import { gridOf, resolveTurn } from '../src/core/engine';
import { Grid } from '../src/core/grid';
import { createGame } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';

const game = (mechanics: Record<string, boolean>, seed = 3000) => createGame({ seed, players: [{ isAI: true }, { isAI: true }, { isAI: true }], mechanics });

describe('two worlds off leaves no trace', () => {
  it('one plane, no portals, no Wilds without monsters', () => {
    const s = game({});
    expect(s.grid.planes).toBeUndefined();
    expect(s.grid.portals).toBeUndefined();
    expect(s.wild).toBeUndefined();
    expect(gridOf(s).size).toBe(s.grid.width * s.grid.height);
  });
});

describe('two worlds', () => {
  it('the first world is the same map; the second has its own terrain', () => {
    for (const seed of [3000, 3001, 3002, 3003]) {
      const on = game({ twoWorlds: true }, seed), off = game({}, seed);
      const g = gridOf(on);
      expect(g.planes).toBe(2);
      expect(on.terrain.length).toBe(2 * off.terrain.length);
      expect(on.terrain.slice(0, g.cells)).toEqual(off.terrain);
      expect(on.terrain.slice(g.cells)).not.toEqual(off.terrain);
      const water2 = on.terrain.slice(g.cells).filter(t => t === 'water').length;
      expect(water2).toBeLessThan(off.terrain.filter(t => t === 'water').length);
      expect(validateContent(on.content)).toEqual([]);
      // every capital in the first world
      for (const c of Object.values(on.cities)) expect(g.plane(c.tile)).toBe(0);
      expect(on.events[0].text).toMatch(/two worlds: .* joined by \d+ portals/);
    }
  });
  it('the only ways between the worlds are the portals', () => {
    const s = game({ twoWorlds: true });
    const g = gridOf(s);
    expect(g.portals.length).toBeGreaterThanOrEqual(2);
    for (let t = 0; t < g.size; t++) for (const n of g.neighbors(t)) if (g.plane(n) !== g.plane(t)) expect(g.portalOf(t)).toBe(n);
    for (const [a, b] of g.portals) {
      expect(g.plane(a)).toBe(0); expect(g.plane(b)).toBe(1);
      expect(s.terrain[a]).not.toBe('water'); expect(s.terrain[b]).not.toBe('water');
      expect(g.distance(a, b)).toBe(1);
    }
    // a capital can walk into the second world
    const cap = Object.values(s.cities)[0];
    const far = g.portals[0][1];
    expect(g.path(cap.tile, far, t => s.terrain[t] !== 'water')).not.toBeNull();
    // a round trip through the spec keeps the portals
    expect(new Grid(JSON.parse(JSON.stringify(s.grid))).portals).toEqual(g.portals);
  });
  it('the second world has monsters of its own, fiercer, even with roaming monsters off', () => {
    const s = game({ twoWorlds: true });
    const g = gridOf(s);
    expect(s.wild).toBeDefined();
    const beasts = Object.values(s.units).filter(u => u.owner === s.wild);
    expect(beasts.length).toBeGreaterThan(0);
    for (const b of beasts) expect(g.plane(b.tile)).toBe(1);
    expect(s.lairs!.every(l => l.strength === Math.min(5, s.settings.monsters!.strength + 1))).toBe(true);
    // the monster verbs come with them
    for (const k of ['bane', 'tame', 'ward', 'beckon', 'rouse', 'bounty']) expect(Object.values(s.content.effects).some(e => e.action.kind === k)).toBe(true);
  });
  it('views and AI games work across both worlds', () => {
    const s = game({ twoWorlds: true }, 3050);
    const v = viewFor(s, 0);
    expect(v.terrain.length).toBe(gridOf(s).size);
    let crossed = false;
    for (let i = 0; i < 250 && s.winner === null; i++) {
      resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
      if (Object.values(s.units).some(u => u.owner !== s.wild && gridOf(s).plane(u.tile) === 1)) crossed = true;
    }
    expect(s.winner).not.toBeNull();
    expect(crossed).toBe(true);
  });
});
