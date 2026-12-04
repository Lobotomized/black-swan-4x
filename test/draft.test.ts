// Draft mode: the match deals 5-8 mechanics as cards before turn 1; the deal decides which of the pool are on.
import { describe, expect, it } from 'vitest';
import { resolveTurn } from '../src/core/engine';
import { DEFAULT_MECHANICS, DRAFT_POOL, MECHANIC_IDS } from '../src/core/types';
import { createGame, resolveSetup } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';

const game = (mechanics: Record<string, unknown>, seed: number, extra: Record<string, unknown> = {}) => createGame({ seed, players: [{ isAI: true }, { isAI: true }, { isAI: true }], mechanics, ...extra } as never);

describe('draft off leaves no trace', () => {
  it('the switches are as set; nothing dealt', () => {
    const r = resolveSetup({ seed: 5, mechanics: { ruins: true } });
    expect(r.dealt).toEqual([]);
    expect(r.mechanics.ruins).toBe(true);
    const s = game({}, 5);
    expect(s.settings.dealt).toBeUndefined();
    expect(viewFor(s, 0).dealt).toBeUndefined();
    expect(s.events[0].text).not.toMatch(/The deal/);
  });
});

describe('draft mode', () => {
  it('deals 5-8 from the pool by default; the pool is exactly the deal; the rest is as set', () => {
    const sizes = new Set<number>();
    for (let seed = 0; seed < 80; seed++) {
      const r = resolveSetup({ seed, mechanics: { draft: true, ruins: true, sequential: true, winConquest: true } });
      expect(r.dealt.length).toBeGreaterThanOrEqual(5); expect(r.dealt.length).toBeLessThanOrEqual(8);
      sizes.add(r.dealt.length);
      for (const id of DRAFT_POOL) expect(r.mechanics[id], `${seed} ${id}`).toBe(r.dealt.includes(id) || (id === 'openTree' && r.mechanics.science));
      if (r.mechanics.science) expect(r.mechanics.openTree).toBe(true);
      // outside the pool: as set
      expect(r.mechanics.sequential).toBe(true);
      expect(r.mechanics.winConquest).toBe(true);
      for (const id of MECHANIC_IDS) if (!(DRAFT_POOL as readonly string[]).includes(id) && !['sequential', 'winConquest', 'draft', 'health', 'realtime', 'winFood'].includes(id)) expect(r.mechanics[id]).toBe(DEFAULT_MECHANICS[id]);
    }
    expect(sizes.size).toBeGreaterThan(2);
    // the number of cards is a setting
    expect(resolveSetup({ seed: 1, mechanics: { draft: true }, draftCards: 3 }).dealt.length).toBe(3);
    expect(resolveSetup({ seed: 1, mechanics: { draft: true }, draftCards: 10 }).dealt.length).toBe(10);
  });
  it('the deal is shown: in the world event and the view', () => {
    const s = game({ draft: true }, 11);
    expect(s.settings.dealt!.length).toBeGreaterThanOrEqual(5);
    expect(s.events[0].text).toMatch(/^The deal: \d+ cards/);
    expect(viewFor(s, 0).dealt).toEqual(s.settings.dealt);
  });
  it('never deals a mix that breaks the game: many deals, all valid and playable', () => {
    for (let seed = 100; seed < 160; seed++) {
      const s = game({ draft: true }, seed, { draftCards: [5, 10] });
      expect(validateContent(s.content), `seed ${seed}`).toEqual([]);
      for (let i = 0; i < 12 && s.winner === null; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
      for (const p of s.players) expect(() => viewFor(s, p.id)).not.toThrow();
    }
  }, 120000);
  it('AI games with a deal finish', () => {
    let done = 0;
    for (const seed of [200, 201, 202, 203]) {
      const s = game({ draft: true }, seed);
      for (let i = 0; i < 260 && s.winner === null; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
      if (s.winner !== null) done++;
    }
    expect(done).toBeGreaterThanOrEqual(3);
  }, 120000);
});
