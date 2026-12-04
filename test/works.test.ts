// Buildings outside cities (works) and Neighbourhood bonuses: both optional.
import { describe, expect, it } from 'vitest';
import {
  adjacencyGain, buildBlocker, cityExtras, cityProduction, cityTiles, citiesOf, gridOf, neighbourCount, resolveTurn, resourceIncome, spawnUnit, territory, workSiteProblem,
} from '../src/core/engine';
import type { GameState, Orders } from '../src/core/types';
import { createGame } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';

const game = (mechanics: Record<string, boolean>, seed = 1200) => createGame({ seed, players: [{ isAI: true }, { isAI: true }], mechanics });
const idle = (s: GameState, extra: Partial<Orders> = {}): Orders[] => s.players.filter(p => p.alive).map(p => ({ player: p.id, units: [], cities: [], ...(p.id === 0 ? extra : {}) }));
const teachWork = (s: GameState, pred: (kind: string) => boolean) => {
  const w = Object.values(s.content.works!).find(x => pred(x.action.kind))!;
  s.players[0].known.push(Object.values(s.content.knowledge).find(k => k.unlocks.work === w.id)!.id);
  for (const r of Object.keys(s.content.resources)) s.players[0].resources[r] = 100;
  return w;
};
/** A free tile in player 0's capital land where this work may stand (the land is set to fit, if needed). */
const siteFor = (s: GameState, w: { terrains: string[] }) => {
  const c = citiesOf(s, 0)[0];
  const t = cityTiles(s, c).find(t => t !== c.tile)!;
  s.terrain[t] = w.terrains[0] as never;
  return { c, t };
};

describe('works off leaves no trace', () => {
  it('no works, no work discoveries, no work verbs or conditions, nothing in the view', () => {
    for (const seed of [1200, 1201, 1202]) {
      const s = game({}, seed);
      expect(s.content.works).toBeUndefined();
      expect(Object.values(s.content.knowledge).some(k => k.kind === 'work')).toBe(false);
      expect(Object.values(s.content.effects).some(e => ['fortify', 'industry'].includes(e.action.kind) || e.conditions.some(c => c.kind === 'nearWork'))).toBe(false);
      expect(Object.values(s.content.buildings).some(b => b.adjacency)).toBe(false);
      expect(viewFor(s, 0).works).toBeNull();
      for (let i = 0; i < 30 && s.winner === null; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
      expect(s.works).toBeUndefined();
    }
  });
  it('the same seed makes the same world with works and neighbourhoods off as before they existed', () => {
    const a = game({}, 1300), b = game({ works: false, neighbourhood: false }, 1300);
    expect(JSON.stringify(a.content)).toBe(JSON.stringify(b.content));
    // neighbourhoods have no grammar of their own: on, they only add to buildings, never change them otherwise
    const c = game({ neighbourhood: true }, 1300);
    expect(JSON.stringify(c.content.units)).toBe(JSON.stringify(a.content.units));
    for (const b of Object.values(c.content.buildings)) { const { adjacency, ...rest } = b; expect(adjacency).toBeDefined(); expect(JSON.stringify(rest)).toBe(JSON.stringify(a.content.buildings[b.id])); }
  });
});

describe('works', () => {
  it('are discoveries; fortify and industry always appear', () => {
    for (const seed of [1200, 1210, 1220]) {
      const s = game({ works: true }, seed);
      expect(validateContent(s.content)).toEqual([]);
      const ws = Object.values(s.content.works!);
      expect(ws.some(w => w.action.kind === 'fortify')).toBe(true);
      expect(ws.some(w => w.action.kind === 'industry')).toBe(true);
      for (const w of ws) expect(Object.values(s.content.knowledge).filter(k => k.unlocks.work === w.id).length).toBe(1);
    }
  });
  it('a city raises one on a tile of its land; it needs the right land and a free tile', () => {
    const s = game({ works: true, fog: false });
    const w = teachWork(s, k => k === 'industry');
    const { c, t } = siteFor(s, w);
    const before = cityProduction(s, c, cityTiles(s, c));
    expect(buildBlocker(s, s.players[0], c, `work:${w.id}:${c.tile}`)).toMatch(/city stands/);
    const far = gridOf(s).within(c.tile, 6).find(x => territory(s)[x] < 0)!;
    expect(buildBlocker(s, s.players[0], c, `work:${w.id}:${far}`)).toMatch(/not this city/);
    expect(buildBlocker(s, s.players[0], c, `work:${w.id}:${t}`)).toBeNull();
    c.progress = 0;
    for (let i = 0; i < 40 && !s.works?.[t]; i++) resolveTurn(s, idle(s, { cities: [{ city: c.id, build: `work:${w.id}:${t}` }] }));
    expect(s.works?.[t]).toBe(w.id);
    expect(cityProduction(s, c, cityTiles(s, c))).toBe(before + (w.action.kind === 'industry' ? w.action.amount : 0));
    expect(workSiteProblem(s, c, w, t)).toMatch(/already/);
    expect(viewFor(s, 0).works!.tiles.some(x => x.tile === t && x.owner === 0)).toBe(true);
  });
  it('a producing work adds its resource once the resource is known', () => {
    const s = game({ works: true, fog: false });
    const w = teachWork(s, k => k === 'produce');
    const { t } = siteFor(s, w);
    (s.works ??= {})[t] = w.id;
    const r = (w.action as { resource: string }).resource;
    s.players[0].known = s.players[0].known.filter(k => s.content.knowledge[k].unlocks.resource !== r);
    const without = resourceIncome(s, 0)[r] ?? 0;
    s.players[0].known.push(Object.values(s.content.knowledge).find(k => k.unlocks.resource === r)!.id);
    expect((resourceIncome(s, 0)[r] ?? 0) - without).toBeGreaterThanOrEqual((w.action as { amount: number }).amount);
  });
  it('a foe at war standing on a work razes it', () => {
    const s = game({ works: true, fog: false });
    const w = teachWork(s, () => true);
    const { t } = siteFor(s, w);
    (s.works ??= {})[t] = w.id;
    const foeType = Object.values(s.content.units).find(u => u.domain !== 'water' && !u.monster)!.id;
    spawnUnit(s, 1, foeType, t);
    resolveTurn(s, idle(s));
    expect(s.works[t]).toBeUndefined();
    expect(s.events.some(e => e.kind === 'razed')).toBe(true);
  });
  it('AI realms raise works', () => {
    let built = 0;
    for (const seed of [1400, 1401, 1402]) {
      const s = game({ works: true }, seed);
      for (let i = 0; i < 60 && s.winner === null; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
      built += Object.keys(s.works ?? {}).length;
    }
    expect(built).toBeGreaterThan(0);
  });
});

describe('neighbourhoods', () => {
  it('every building gains from a kind of neighbour; the gain counts matching tiles next to the city', () => {
    const s = game({ neighbourhood: true, fog: false });
    const bs = Object.values(s.content.buildings);
    expect(bs.every(b => b.adjacency)).toBe(true);
    // without works, no building looks for works or cities
    expect(bs.some(b => b.adjacency!.near === 'work' || b.adjacency!.near === 'city')).toBe(false);
    const c = citiesOf(s, 0)[0];
    const b = bs.find(x => x.adjacency!.gives === 'production')!;
    for (const n of gridOf(s).neighbors(c.tile)) s.terrain[n] = b.adjacency!.near as never;
    c.buildings = [b.id];
    expect(neighbourCount(s, b.adjacency!, c.tile)).toBe(gridOf(s).neighbors(c.tile).length);
    const gain = adjacencyGain(s, b.adjacency, c.tile);
    expect(gain).toBe(Math.floor(gridOf(s).neighbors(c.tile).length / b.adjacency!.per));
    expect(cityExtras(s, c, cityTiles(s, c)).some(x => x.amount === gain && x.gives === 'production')).toBe(true);
    expect(viewFor(s, 0).buildings[b.id].adjacency).toMatch(/next to its city/);
  });
  it('off: no gains, even on the same land', () => {
    const s = game({ fog: false });
    const c = citiesOf(s, 0)[0];
    expect(cityExtras(s, c, cityTiles(s, c))).toEqual([]);
  });
  it('works gain from their neighbours too', () => {
    const s = game({ works: true, neighbourhood: true, fog: false });
    const ws = Object.values(s.content.works!);
    expect(ws.every(w => w.adjacency)).toBe(true);
  });
});
