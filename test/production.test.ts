// Production (optional): every city has an amplifier (100% to start) on what it builds; the amplify verb raises it.
import { describe, expect, it } from 'vitest';
import { cityAmplifier, cityOutput, cityProduction, cityTiles, resolveTurn } from '../src/core/engine';
import type { GameState, Orders } from '../src/core/types';
import { createGame } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';

const game = (mechanics: Record<string, boolean>, seed = 2500) => createGame({ seed, players: [{ isAI: true }, { isAI: true }], mechanics });
const idle = (s: GameState): Orders[] => s.players.filter(p => p.alive).map(p => ({ player: p.id, units: [], cities: [] }));
const amps = (s: GameState) => Object.values(s.content.effects).filter(e => e.action.kind === 'amplify');

describe('production off leaves no trace', () => {
  it('no amplify verb, no amplifier in the view, a city builds its production', () => {
    for (const seed of [2500, 2501, 2502]) {
      const s = game({}, seed);
      expect(amps(s)).toEqual([]);
      const c = Object.values(s.cities)[0];
      expect(viewFor(s, c.owner).cities.find(x => x.id === c.id)!.amp).toBeUndefined();
      expect(cityAmplifier(s, c).total).toBe(100);
      expect(cityOutput(s, c, cityTiles(s, c))).toBe(cityProduction(s, c, cityTiles(s, c)));
    }
  });
  it('turning it on leaves the map alone', () => {
    expect(game({ production: true }).terrain).toEqual(game({}).terrain);
  });
});

describe('production', () => {
  it('the amplify verb is guaranteed to show up on a building; content is valid', () => {
    for (const seed of [2500, 2501, 2502, 2503]) {
      const s = game({ production: true }, seed);
      expect(validateContent(s.content)).toEqual([]);
      const on = Object.values(s.content.buildings).filter(b => b.effects.some(e => s.content.effects[e].action.kind === 'amplify'));
      expect(on.length).toBeGreaterThan(0);
      for (const e of amps(s)) expect(e.text).toMatch(/\+\d+% production/);
    }
  });
  it('a city builds its production times the amplifier', () => {
    const s = game({ production: true });
    const c = Object.values(s.cities).find(x => x.owner === 0)!;
    const b = Object.values(s.content.buildings).find(x => x.effects.some(e => s.content.effects[e].action.kind === 'amplify'))!;
    const pct = b.effects.map(e => s.content.effects[e].action).reduce((n, a) => n + (a.kind === 'amplify' ? a.amount : 0), 0);
    const base = cityProduction(s, c, cityTiles(s, c));
    expect(cityAmplifier(s, c).total).toBe(100);
    c.buildings.push(b.id);
    expect(cityAmplifier(s, c).total).toBe(100 + pct);
    expect(cityOutput(s, c, cityTiles(s, c))).toBe(Math.round(base * (100 + pct) / 100));
    // a realm-wide amplifier counts in every city
    s.content.effects.gAmp = { id: 'gAmp', trigger: 'passive', conditions: [], action: { kind: 'amplify', amount: 50 }, target: 'owner', chance: 1, cost: 1, text: 'x', name: 'Forge Law' } as never;
    s.players[0].globalEffects.push('gAmp');
    expect(cityAmplifier(s, c).total).toBe(150 + pct);
    const u = Object.keys(s.content.units).find(id => id !== s.content.settler)!;
    c.build = `unit:${u}`; c.progress = 0;
    const out = cityOutput(s, c, cityTiles(s, c));
    resolveTurn(s, idle(s));
    expect(c.progress === out || c.progress === 0).toBe(true);
    const vc = viewFor(s, 0).cities.find(x => x.id === c.id)!;
    expect(vc.amp!.total).toBe(150 + pct);
    expect(vc.production).toBe(out);
  });
  it('AI games still finish', () => {
    const s = game({ production: true }, 2550);
    for (let i = 0; i < 200 && s.winner === null; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
    expect(s.winner).not.toBeNull();
  });
});
