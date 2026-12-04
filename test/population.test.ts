// Population (optional): cities grow in size from Food; each citizen works a tile or a building.
import { describe, expect, it } from 'vitest';
import { cityCitizens, cityProduction, cityTiles, growthNeed, ponderBreakdown, resolveTurn, SPECIALIST_PONDER } from '../src/core/engine';
import type { GameState, Orders } from '../src/core/types';
import { createGame } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';

const game = (mechanics: Record<string, boolean>, seed = 2600) => createGame({ seed, players: [{ isAI: true }, { isAI: true }], mechanics });
const idle = (s: GameState): Orders[] => s.players.filter(p => p.alive).map(p => ({ player: p.id, units: [], cities: [] }));
const grows = (s: GameState) => Object.values(s.content.effects).filter(e => e.action.kind === 'grow');

describe('population off leaves no trace', () => {
  it('no size on cities, no grow verb, nothing in the view', () => {
    for (const seed of [2600, 2601, 2602]) {
      const s = game({}, seed);
      expect(grows(s)).toEqual([]);
      for (let i = 0; i < 5; i++) resolveTurn(s, idle(s));
      for (const c of Object.values(s.cities)) { expect(c.size).toBeUndefined(); expect(c.growth).toBeUndefined(); expect(c.focus).toBeUndefined(); }
      const v = viewFor(s, 0);
      for (const c of v.cities) expect(c.pop).toBeUndefined();
      expect(s.events.some(e => e.kind === 'growth')).toBe(false);
    }
  });
  it('turning it on leaves the map alone', () => {
    expect(game({ population: true }).terrain).toEqual(game({}).terrain);
  });
});

describe('population', () => {
  it('the grow verb is guaranteed to show up on a building; content is valid', () => {
    for (const seed of [2600, 2601, 2602, 2603]) {
      const s = game({ population: true }, seed);
      expect(validateContent(s.content)).toEqual([]);
      expect(Object.values(s.content.buildings).some(b => b.effects.some(e => s.content.effects[e].action.kind === 'grow'))).toBe(true);
      for (const e of grows(s)) expect(e.text).toMatch(/Food for this city's growth/);
    }
  });
  it('cities start at size 1 and grow from their Food surplus', () => {
    const s = game({ population: true });
    const c = Object.values(s.cities).find(x => x.owner === 0)!;
    expect(c.size).toBe(1);
    const k = cityCitizens(s, c, cityTiles(s, c));
    expect(k.worked.length + k.specialists + k.idle).toBe(1);
    expect(k.need).toBe(growthNeed(1));
    if (k.net > 0) {
      for (let i = 0; i < 40 && c.size === 1; i++) resolveTurn(s, idle(s));
      expect(c.size).toBeGreaterThan(1);
      expect(s.events.some(e => e.kind === 'growth' && e.text.includes(c.name))).toBe(true);
    }
  });
  it('a hungry city shrinks, never below 1', () => {
    const s = game({ population: true });
    const c = Object.values(s.cities).find(x => x.owner === 0)!;
    c.size = 12; c.growth = 0;
    resolveTurn(s, idle(s));
    expect(c.size).toBe(11);
    c.size = 1; c.growth = 0;
    resolveTurn(s, idle(s));
    expect(c.size).toBeGreaterThanOrEqual(1);
  });
  it('the focus changes which tiles are worked; production comes from them; specialists ponder', () => {
    const s = game({ population: true });
    const c = Object.values(s.cities).find(x => x.owner === 0)!;
    c.size = 3;
    const tiles = cityTiles(s, c);
    const food = cityCitizens(s, { ...c, focus: 'food' }, tiles), prod = cityCitizens(s, { ...c, focus: 'production' }, tiles);
    expect(food.food).toBeGreaterThanOrEqual(prod.food);
    expect(prod.prod).toBeGreaterThanOrEqual(food.prod);
    c.focus = 'production';
    expect(cityProduction(s, c, tiles)).toBe(s.settings.cityBaseProduction + prod.prod);
    // the focus is an order
    resolveTurn(s, [{ player: 0, units: [], cities: [{ city: c.id, focus: 'knowledge' }] }, { player: 1, units: [], cities: [] }]);
    expect(c.focus).toBe('knowledge');
    // a building gives a specialist slot
    c.size = 2; c.growth = 0;
    c.buildings.push(Object.keys(s.content.buildings).find(b => !s.content.buildings[b].wonder)!);
    const k = cityCitizens(s, c, cityTiles(s, c));
    if (k.net >= 0 && k.specialists) expect(ponderBreakdown(s, s.players[0]).parts.some(p => /specialist/.test(p.label) && p.amount === k.specialists * SPECIALIST_PONDER)).toBe(true);
    const vc = viewFor(s, 0).cities.find(x => x.id === c.id)!;
    expect(vc.pop!.size).toBe(2);
    expect(Object.keys(vc.pop!.plans).sort()).toEqual(['balanced', 'food', 'knowledge', 'production']);
  });
  it('the grow verb feeds growth', () => {
    const s = game({ population: true });
    const c = Object.values(s.cities).find(x => x.owner === 0)!;
    c.focus = 'food'; // the citizens pick the same tiles either way
    const b = Object.values(s.content.buildings).find(x => x.effects.some(e => s.content.effects[e].action.kind === 'grow'))!;
    const before = cityCitizens(s, c, cityTiles(s, c)).food;
    c.buildings.push(b.id);
    const after = cityCitizens(s, c, cityTiles(s, c));
    expect(after.grow).toBeGreaterThan(0);
    expect(after.food).toBe(before + after.grow);
  });
  it('AI games still finish', () => {
    const s = game({ population: true }, 2650);
    for (let i = 0; i < 200 && s.winner === null; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
    expect(s.winner).not.toBeNull();
    expect(Math.max(...Object.values(s.cities).map(c => c.size ?? 0))).toBeGreaterThan(1);
  });
});
