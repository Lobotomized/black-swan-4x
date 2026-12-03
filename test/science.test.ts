// Visible knowledge tree (optional) and, inside it, Science research (optional).
import { describe, expect, it } from 'vitest';
import { researchPath, researchStep, researchable, resolveTurn } from '../src/core/engine';
import type { GameState, Orders } from '../src/core/types';
import { createGame, resolveSetup } from '../src/gen/game';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';

const game = (mechanics: Record<string, boolean>, seed = 777) => createGame({ seed, players: [{ isAI: true }, { isAI: true }], mechanics });
const idle = (s: GameState, extra: Partial<Orders> = {}): Orders[] => s.players.filter(p => p.alive).map(p => ({ player: p.id, units: [], cities: [], ...(p.id === 0 ? extra : {}) }));
const SCI = { openTree: true, science: true };

describe('off leaves no trace', () => {
  it('hidden tree: no atlas, no research, no science verbs', () => {
    const s = game({});
    const v = viewFor(s, 0);
    expect(v.atlas).toBeNull(); expect(v.research).toBeNull();
    expect(Object.values(s.content.effects).some(e => e.action.kind === 'eureka' || e.action.kind === 'mentor')).toBe(false);
    resolveTurn(s, idle(s));
    expect(s.players.every(p => p.research === undefined)).toBe(true);
  });
  it('Science needs the visible tree', () => {
    expect(resolveSetup({ seed: 1, mechanics: { science: true } }).mechanics.science).toBe(false);
    expect(resolveSetup({ seed: 1, mechanics: SCI }).mechanics.science).toBe(true);
  });
});

describe('visible tree with pondering', () => {
  it('shows every discovery from turn one, and pondering still works', () => {
    const s = game({ openTree: true });
    const v = viewFor(s, 0);
    expect(v.atlas!.length).toBe(Object.keys(s.content.knowledge).length);
    expect(v.atlas!.some(n => n.open)).toBe(true);
    expect(v.research).toBeNull();
    for (let i = 0; i < 20; i++) resolveTurn(s, s.players.map(p => decideOrders(s, p.id)));
    expect(s.players[0].known.length).toBeGreaterThan(0);
  });
});

describe('Science', () => {
  it('a far goal: the way there is prerequisites first, the goal last', () => {
    const s = game(SCI);
    const p = s.players[0];
    const far = Object.values(s.content.knowledge).filter(k => k.tier >= 3).map(k => k.id).find(id => researchPath(s, p, id));
    expect(far).toBeDefined();
    const path = researchPath(s, p, far!)!;
    expect(path[path.length - 1]).toBe(far);
    expect(path.length).toBeGreaterThan(1);
    expect(researchable(s, p, far!)).toBe(false);
  });
  it('research pays for one step after another until the goal is known', () => {
    const s = game(SCI);
    const p = s.players[0];
    const goal = Object.values(s.content.knowledge).filter(k => k.tier === 2).map(k => k.id).find(id => researchPath(s, p, id))!;
    resolveTurn(s, idle(s, { research: goal }));
    expect(p.research!.target).toBe(goal);
    const first = researchStep(s, p);
    expect(first).toBeDefined();
    for (let i = 0; i < 200 && !p.known.includes(goal); i++) resolveTurn(s, idle(s));
    expect(p.known.includes(goal)).toBe(true);
    expect(p.known.includes(first!)).toBe(true);
    expect(p.research!.target).toBe('');
    expect(p.found[goal].from).toBe('science');
  });
  it('pondering orders do nothing; thought goes to research', () => {
    const s = game(SCI);
    resolveTurn(s, idle(s, { ponder: 'terrain:plains' }));
    expect(Object.keys(s.players[0].ponder)).toEqual([]);
    expect(s.players[0].research!.progress).toBeGreaterThan(0);
  });
  it('the view shows the goal, the step and refinements; a mentor discovery exists', () => {
    const s = game(SCI);
    expect(Object.values(s.content.effects).some(e => e.action.kind === 'mentor')).toBe(true);
    const v = viewFor(s, 0);
    expect(v.research!.target).toBe('');
    expect(v.research!.refinements.length).toBeGreaterThan(0);
  });
  it('AI realms pick goals and finish matches', () => {
    const s = game(SCI, 778);
    while (s.winner === null && s.turn <= 200) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
    expect(s.winner).not.toBeNull();
    expect(s.players.some(p => p.known.length > 5)).toBe(true);
  });
});
