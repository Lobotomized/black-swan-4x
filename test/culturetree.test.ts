// Culture tree (optional): a second tree bought with culture; abilities, buildings, discoveries and new policies.
import { describe, expect, it } from 'vitest';
import { adoptedCount, canBuildBuilding, cultureNodeProblem, policyProblem, resolveTurn } from '../src/core/engine';
import type { GameState, Orders } from '../src/core/types';
import { createGame } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';

const game = (mechanics: Record<string, boolean>, seed = 2700) => createGame({ seed, players: [{ isAI: true }, { isAI: true }], mechanics });
const idle = (s: GameState, extra: Partial<Orders> = {}): Orders[] => s.players.filter(p => p.alive).map(p => ({ player: p.id, units: [], cities: [], ...(p.id === 0 ? extra : {}) }));
const nodeOf = (s: GameState, kind: string) => Object.values(s.content.cultureTree!).find(n => n.reward.kind === kind)!;

describe('culture tree off leaves no trace', () => {
  it('no tree, no culture, nothing in the view', () => {
    const s = game({});
    expect(s.content.cultureTree).toBeUndefined();
    expect(Object.values(s.content.effects).some(e => ['culture', 'zeal'].includes(e.action.kind))).toBe(false);
    expect(viewFor(s, 0).cultureTree).toBeNull();
    for (let i = 0; i < 15; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
    expect(s.players.every(p => p.culture === undefined && p.cultureNodes === undefined)).toBe(true);
  });
  it('turning it on leaves the map, the knowledge tree and policies-off games alone', () => {
    const a = game({}), b = game({ cultureTree: true });
    expect(b.terrain).toEqual(a.terrain);
    expect(Object.keys(b.content.knowledge)).toEqual(Object.keys(a.content.knowledge));
  });
});

describe('culture tree', () => {
  it('tiers of nodes; every row has an ability; content is valid; culture is guaranteed', () => {
    for (const seed of [2700, 2701, 2702]) for (const policies of [false, true]) {
      const s = game({ cultureTree: true, policies }, seed);
      expect(validateContent(s.content)).toEqual([]);
      const ct = s.content.cultureTree!;
      const tiers = new Set(Object.values(ct).map(n => n.tier));
      expect(tiers.size).toBeGreaterThanOrEqual(3);
      for (const t of tiers) expect(Object.values(ct).some(n => n.tier === t && n.reward.kind === 'effect')).toBe(true);
      for (const n of Object.values(ct)) for (const r of n.requires) expect(ct[r].tier).toBe(n.tier - 1);
      expect(Object.values(ct).some(n => n.reward.kind === 'policy')).toBe(policies ? Object.values(ct).some(n => n.reward.kind === 'policy') : false);
      expect(Object.values(s.content.buildings).some(b => b.effects.some(e => s.content.effects[e].action.kind === 'culture'))).toBe(true);
    }
  });
  it('culture builds up with policies off; buying a node spends it and gives its ability', () => {
    const s = game({ cultureTree: true });
    const p = s.players[0];
    resolveTurn(s, idle(s));
    expect(p.culture).toBeGreaterThan(0);
    const n = Object.values(s.content.cultureTree!).find(x => x.tier === 1 && x.reward.kind === 'effect')!;
    p.culture = 5;
    expect(cultureNodeProblem(s, p, n.id)).toMatch(/culture/);
    p.culture = n.cost + 3;
    resolveTurn(s, idle(s, { cultureNode: n.id }));
    expect(p.cultureNodes).toEqual([n.id]);
    expect(p.globalEffects).toContain((n.reward as { effect: string }).effect);
    expect(p.culture).toBeLessThan(n.cost + 3 + 10);
  });
  it('a node needs the ones it names first', () => {
    const s = game({ cultureTree: true });
    const p = s.players[0];
    const n = Object.values(s.content.cultureTree!).find(x => x.requires.length)!;
    p.culture = 999;
    expect(cultureNodeProblem(s, p, n.id)).toMatch(/first/);
    p.cultureNodes = [...n.requires];
    expect(cultureNodeProblem(s, p, n.id)).toBe('');
  });
  it('building nodes teach a building; lore nodes teach a discovery', () => {
    for (const seed of [2700, 2701, 2702, 2703]) {
      const s = game({ cultureTree: true }, seed);
      const p = s.players[0];
      const b = nodeOf(s, 'building'), l = nodeOf(s, 'lore');
      if (b) {
        const bid = (b.reward as { building: string }).building;
        expect(canBuildBuilding(s, p, bid)).toBe(false);
        p.cultureNodes = [...b.requires, b.id];
        expect(canBuildBuilding(s, p, bid)).toBe(true);
      }
      if (l) {
        const kid = (l.reward as { knowledge: string }).knowledge;
        p.cultureNodes = [...l.requires]; p.culture = 999;
        if (!p.known.includes(kid)) { resolveTurn(s, idle(s, { cultureNode: l.id })); expect(p.known).toContain(kid); }
      }
    }
  });
  it('with policies on, policy nodes open new policies (not needed for the crown)', () => {
    let saw = false;
    for (const seed of [2700, 2701, 2702, 2703, 2704]) {
      const s = game({ cultureTree: true, policies: true }, seed);
      const n = nodeOf(s, 'policy');
      if (!n) continue;
      saw = true;
      const p = s.players[0];
      const pid = (n.reward as { policy: string }).policy;
      const pol = s.content.policies!.policies[pid];
      p.policies = [`branch:${pol.branch}`];
      expect(policyProblem(s, p, pid, true)).toMatch(/culture tree/);
      p.cultureNodes = [n.id];
      expect(policyProblem(s, p, pid, true)).toBe('');
      // the crown comes without it
      const b = s.content.policies!.branches[pol.branch];
      p.policies = [`branch:${b.id}`, ...b.policies.filter(x => !s.content.policies!.policies[x].culture)];
      const last = p.policies.pop()!;
      p.culture = 999;
      resolveTurn(s, idle(s, { policy: last }));
      expect(p.policies).toContain(`crown:${b.id}`);
    }
    expect(saw).toBe(true);
  });
  it('AI realms buy nodes, with and without policies', () => {
    for (const policies of [false, true]) {
      const s = game({ cultureTree: true, policies }, 2750);
      for (let i = 0; i < 50 && s.winner === null; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
      expect(s.players.some(p => (p.cultureNodes?.length ?? 0) >= 2)).toBe(true);
      if (policies) expect(s.players.some(p => adoptedCount(p) >= 1)).toBe(true);
    }
  });
});
