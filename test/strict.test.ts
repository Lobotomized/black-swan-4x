// Learn in order (optional): nothing is learned before everything its effect names.
import { describe, expect, it } from 'vitest';
import { dealProblem, knowledgeNeeds, researchPath, resolveTurn } from '../src/core/engine';
import type { GameState } from '../src/core/types';
import { createGame } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { decideOrders } from '../src/ai/ai';

const game = (mechanics: Record<string, boolean>, seed = 1800, n = 3) => createGame({ seed, players: Array.from({ length: n }, () => ({ isAI: true })), mechanics });
const play = (s: GameState, turns: number, check?: () => void) => { for (let i = 0; i < turns && s.winner === null; i++) { resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id))); check?.(); } };

describe('learn in order', () => {
  it('off: a discovery needs only the resources its unit or building is made of (the standard game)', () => {
    const s = game({});
    for (const k of Object.values(s.content.knowledge)) {
      const req = Object.keys((k.unlocks.unit ? s.content.units[k.unlocks.unit] : k.unlocks.building ? s.content.buildings[k.unlocks.building] : undefined)?.resources ?? {});
      expect(knowledgeNeeds(s, k.id).length).toBe(req.length);
    }
  });
  it('on: needs also cover what effects name, and the tree stays whole', () => {
    let more = 0;
    for (const seed of [1800, 1801, 1802, 1803]) {
      const s = game({ strictOrder: true, spells: true, works: true, monstersLand: true }, seed);
      expect(validateContent(s.content)).toEqual([]);
      const off = game({ spells: true, works: true, monstersLand: true }, seed);
      for (const k of Object.values(s.content.knowledge)) more += knowledgeNeeds(s, k.id).length - (off.content.knowledge[k.id] ? knowledgeNeeds(off, k.id).length : 0);
    }
    expect(more).toBeGreaterThan(0);
  });
  it('on: no realm ever knows something before what it needs (pondering and Science)', () => {
    for (const mech of [{ strictOrder: true, spells: true, works: true }, { strictOrder: true, openTree: true, science: true, spells: true }, { strictOrder: true, lore: true, trade: true }] as Record<string, boolean>[]) {
      const s = game(mech, 1810);
      const seen = s.players.map(() => new Set<string>());
      play(s, 80, () => {
        for (const p of s.players) for (const k of p.known) {
          if (seen[p.id].has(k)) continue;
          seen[p.id].add(k);
          for (const n of knowledgeNeeds(s, k)) expect(p.known.includes(n) || (p.forgotten ?? []).some(f => f.k === n)).toBe(true);
        }
      });
    }
  });
  it('on: Science plans the needs first', () => {
    const s = game({ strictOrder: true, openTree: true, science: true, spells: true }, 1820, 2);
    const p = s.players[0];
    for (const k of Object.values(s.content.knowledge)) {
      const path = researchPath(s, p, k.id);
      if (!path) continue;
      for (const n of knowledgeNeeds(s, k.id)) expect(path.indexOf(n)).toBeLessThan(path.indexOf(k.id));
    }
  });
  it('on: a discovery cannot be traded alone to a realm missing its needs; bundled, it can', () => {
    const s = game({ strictOrder: true, lore: true }, 1830, 2);
    const k = Object.values(s.content.knowledge).find(x => knowledgeNeeds(s, x.id).length > 0)!;
    const needs = knowledgeNeeds(s, k.id);
    s.players[0].known.push(...needs, k.id);
    expect(dealProblem(s, { from: 0, to: 1, give: { knowledge: [k.id] }, take: {} })).toMatch(/must know/);
    if (needs.length + 1 <= 3) expect(dealProblem(s, { from: 0, to: 1, give: { knowledge: [...needs, k.id] }, take: {} })).toBeNull();
  });
});
