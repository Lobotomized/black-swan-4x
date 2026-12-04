// Science: a goal anywhere on the tree; the route shown is the order research really learns it in.
import { describe, expect, it } from 'vitest';
import { researchPaths, researchPath, researchRoute, resolveTurn } from '../src/core/engine';
import type { GameState, Orders } from '../src/core/types';
import { createGame } from '../src/gen/game';
import { viewFor } from '../src/core/view';

const idle = (s: GameState, extra: Partial<Orders> = {}): Orders[] => s.players.filter(p => p.alive).map(p => ({ player: p.id, units: [], cities: [], ...(p.id === 0 ? extra : {}) }));

describe('research route', () => {
  it('every node on the tree carries its way there (Science only)', () => {
    const s = createGame({ seed: 3100, players: [{ isAI: true }, { isAI: true }], mechanics: { openTree: true, science: true } });
    const v = viewFor(s, 0);
    for (const n of v.atlas!) if (!n.known) { expect(n.path).not.toBeUndefined(); if (n.path) expect(n.path[n.path.length - 1]).toBe(n.id); }
    const plain = createGame({ seed: 3100, players: [{ isAI: true }, { isAI: true }], mechanics: { openTree: true } });
    expect(viewFor(plain, 0).atlas!.every(n => n.path === undefined)).toBe(true);
    // the shared plan agrees with the one-goal plan
    const all = researchPaths(s, s.players[0]);
    let same = 0;
    for (const [id, path] of all) if (JSON.stringify(path) === JSON.stringify(researchPath(s, s.players[0], id))) same++;
    expect(same / all.size).toBeGreaterThan(0.95);
  });
  it('a deep goal: research learns exactly the route, one step after the other', () => {
    for (const seed of [3100, 3101, 3102]) {
      const s = createGame({ seed, players: [{ isAI: true }, { isAI: true }], mechanics: { openTree: true, science: true, winConquest: false, winScore: true } });
      const p = s.players[0];
      const deep = Object.values(s.content.knowledge).filter(k => k.tier >= 3 && researchPath(s, p, k.id)).sort((a, b) => b.tier - a.tier || a.id.localeCompare(b.id))[0];
      const route = researchRoute(s, p, deep.id);
      expect(route[route.length - 1]).toBe(deep.id);
      const before = p.known.length;
      for (let i = 0; i < 300 && !p.known.includes(deep.id); i++) resolveTurn(s, idle(s, i === 0 ? { research: deep.id } : {}));
      expect(p.known.slice(before, before + route.length)).toEqual(route);
      expect(viewFor(s, 0).research!.path).toEqual([]);
    }
  });
});
