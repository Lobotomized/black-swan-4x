// Social policies (optional): culture buys policies in themed branches; finishing a branch grants its crown.
import { describe, expect, it } from 'vitest';
import { adoptedCount, cultureBreakdown, policyCost, policyProblem, resolveTurn } from '../src/core/engine';
import type { GameState, Orders } from '../src/core/types';
import { createGame } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';

const game = (mechanics: Record<string, boolean>, seed = 1900) => createGame({ seed, players: [{ isAI: true }, { isAI: true }], mechanics });
const idle = (s: GameState, extra: Partial<Orders> = {}): Orders[] => s.players.filter(p => p.alive).map(p => ({ player: p.id, units: [], cities: [], ...(p.id === 0 ? extra : {}) }));

describe('policies off leaves no trace', () => {
  it('no branches, no culture verbs or conditions, nothing in the view', () => {
    const s = game({});
    expect(s.content.policies).toBeUndefined();
    expect(Object.values(s.content.effects).some(e => ['culture', 'zeal'].includes(e.action.kind) || e.conditions.some(c => c.kind === 'policiesAtLeast'))).toBe(false);
    expect(viewFor(s, 0).policies).toBeNull();
    for (let i = 0; i < 20; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
    expect(s.players.every(p => p.culture === undefined && p.policies === undefined)).toBe(true);
  });
});

describe('social policies', () => {
  it('branches of grammar policies; culture is guaranteed to show up', () => {
    for (const seed of [1900, 1901, 1902]) {
      const s = game({ policies: true }, seed);
      expect(validateContent(s.content)).toEqual([]);
      const pc = s.content.policies!;
      expect(Object.keys(pc.branches).length).toBeGreaterThanOrEqual(3);
      for (const b of Object.values(pc.branches)) {
        expect(b.policies.length).toBeGreaterThan(0);
        for (const id of [b.opener, b.crown, ...b.policies.map(x => pc.policies[x].effect)]) expect(s.content.effects[id]?.text).toBeTruthy();
      }
      expect(Object.values(s.content.buildings).some(b => b.effects.some(e => s.content.effects[e].action.kind === 'culture'))).toBe(true);
    }
  });
  it('culture builds up each turn from cities; adopting spends it and raises the next price', () => {
    const s = game({ policies: true });
    const p = s.players[0];
    expect(cultureBreakdown(s, p).total).toBeGreaterThan(0);
    resolveTurn(s, idle(s));
    expect(p.culture).toBeGreaterThan(0);
    const b = Object.values(s.content.policies!.branches).find(x => x.minKnown === 0)!;
    expect(policyProblem(s, p, b.policies[0], true)).toMatch(/first/);
    p.culture = 100;
    const cost0 = policyCost(s, p);
    resolveTurn(s, idle(s, { policy: `branch:${b.id}` }));
    expect(p.policies).toContain(`branch:${b.id}`);
    expect(p.globalEffects).toContain(b.opener);
    expect(policyCost(s, p)).toBeGreaterThan(cost0);
  });
  it('adopting every policy of a branch grants its crown', () => {
    const s = game({ policies: true });
    const p = s.players[0];
    const b = Object.values(s.content.policies!.branches).find(x => x.minKnown === 0)!;
    const order = [`branch:${b.id}`, ...b.policies.filter(x => !s.content.policies!.policies[x].requires), ...b.policies.filter(x => s.content.policies!.policies[x].requires)];
    for (const id of order) { p.culture = 999; resolveTurn(s, idle(s, { policy: id })); }
    expect(p.policies).toContain(`crown:${b.id}`);
    expect(p.globalEffects).toContain(b.crown);
    expect(adoptedCount(p)).toBe(1 + b.policies.length);
  });
  it('later branches wait for discoveries; rival branches shut each other out', () => {
    let saw = false;
    for (const seed of [1900, 1901, 1902, 1903, 1904]) {
      const s = game({ policies: true }, seed);
      const p = s.players[0];
      const late = Object.values(s.content.policies!.branches).find(x => x.excludes);
      if (!late) continue;
      saw = true;
      expect(policyProblem(s, p, `branch:${late.id}`, true)).toMatch(/discoveries/);
      p.known = Object.keys(s.content.knowledge);
      p.policies = [`branch:${late.excludes}`];
      expect(policyProblem(s, p, `branch:${late.id}`, true)).toMatch(/shut out/);
    }
    expect(saw).toBe(true);
  });
  it('AI realms adopt policies', () => {
    const s = game({ policies: true }, 1950);
    for (let i = 0; i < 50 && s.winner === null; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
    expect(s.players.some(p => adoptedCount(p) >= 3)).toBe(true);
  });
});
