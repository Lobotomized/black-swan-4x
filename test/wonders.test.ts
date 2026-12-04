// Wonders (optional): unique buildings that only one realm can raise.
import { describe, expect, it } from 'vitest';
import { buildBlocker, resolveTurn, scoreOf, slotsUsed, wonderCity } from '../src/core/engine';
import type { GameState, Orders } from '../src/core/types';
import { createGame } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';

const game = (mechanics: Record<string, boolean>, seed = 2300) => createGame({ seed, players: [{ isAI: true }, { isAI: true }], mechanics });
const idle = (s: GameState): Orders[] => s.players.filter(p => p.alive).map(p => ({ player: p.id, units: [], cities: [] }));
const wonders = (s: GameState) => Object.values(s.content.buildings).filter(b => b.wonder);

describe('wonders off leaves no trace', () => {
  it('no wonders in the content, nothing in the view', () => {
    for (const seed of [2300, 2301, 2302]) {
      const s = game({}, seed);
      expect(wonders(s)).toEqual([]);
      expect(viewFor(s, 0).wonders).toBeNull();
    }
  });
  it('turning wonders on adds wonders and leaves everything else as it was', () => {
    const a = game({}), b = game({ wonders: true });
    expect(b.terrain).toEqual(a.terrain);
    expect(Object.keys(b.content.units)).toEqual(Object.keys(a.content.units));
    for (const [id, x] of Object.entries(a.content.buildings)) expect(b.content.buildings[id]).toEqual(x);
    for (const [id, x] of Object.entries(a.content.knowledge)) expect(b.content.knowledge[id].unlocks).toEqual(x.unlocks);
  });
});

describe('wonders', () => {
  it('several wonders, each unlocked by a discovery; the content is valid', () => {
    for (const seed of [2300, 2301, 2302]) {
      const s = game({ wonders: true }, seed);
      expect(validateContent(s.content)).toEqual([]);
      expect(wonders(s).length).toBeGreaterThanOrEqual(3);
      for (const w of wonders(s)) {
        expect(Object.values(s.content.knowledge).some(k => k.unlocks.building === w.id)).toBe(true);
        expect(w.effects.length).toBeGreaterThan(0);
      }
    }
  });
  it('one realm only: once raised, no one else can build it, and rival builds stop', () => {
    const s = game({ wonders: true });
    const w = wonders(s)[0];
    const [p0, p1] = s.players;
    const [c0, c1] = [Object.values(s.cities).find(c => c.owner === 0)!, Object.values(s.cities).find(c => c.owner === 1)!];
    for (const p of [p0, p1]) p.known.push(...Object.values(s.content.knowledge).filter(k => k.unlocks.building === w.id).map(k => k.id));
    for (const p of [p0, p1]) for (const r of Object.keys(s.content.resources)) p.resources[r] = 999;
    expect(buildBlocker(s, p0, c0, `building:${w.id}`)).toBeNull();
    c0.build = `building:${w.id}`; c0.progress = w.cost;
    c1.build = `building:${w.id}`; c1.progress = 0;
    resolveTurn(s, idle(s));
    expect(wonderCity(s, w.id)?.id).toBe(c0.id);
    expect(c1.build).toBeNull();
    expect(buildBlocker(s, p1, c1, `building:${w.id}`)).toMatch(/already raised in/);
    expect(viewFor(s, 1).wonders!.find(x => x.id === w.id)?.city).toBe(c0.name);
  });
  it('a wonder takes no building slot and counts for more score', () => {
    const s = game({ wonders: true });
    const w = wonders(s)[0];
    const c = Object.values(s.cities).find(x => x.owner === 0)!;
    const before = scoreOf(s, 0);
    c.buildings.push(w.id);
    expect(slotsUsed(s, c)).toBe(0);
    expect(scoreOf(s, 0) - before).toBe(8);
  });
  it('AI realms raise wonders', () => {
    let raised = 0;
    for (const seed of [2352, 2357]) {
      const s = createGame({ seed, players: [{ isAI: true }, { isAI: true }, { isAI: true }], mechanics: { wonders: true } });
      for (let i = 0; i < 150 && s.winner === null; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
      raised += wonders(s).filter(w => wonderCity(s, w.id)).length;
    }
    expect(raised).toBeGreaterThan(0);
  });
});
