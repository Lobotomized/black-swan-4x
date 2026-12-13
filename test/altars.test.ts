// The Altars of Nature, Death and Holiness: map resources (like Stone) that give the realm whose land holds one
// +1 a turn of its school's power, with Holy, Death and Nature.
import { describe, expect, it } from 'vitest';
import { createGame, resolveSetup } from '../src/gen/game';
import { MAP_RESOURCES, cityTiles, gridOf, lanePower, resolveTurn, territory } from '../src/core/engine';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import { PRESETS, presetMechanics } from '../src/core/presets';
import type { GameState, Mechanics } from '../src/core/types';

const two = [{ isAI: false }, { isAI: true }];
const ALTARS = ['altarNature', 'altarDeath', 'altarHoly'] as const;
const TREE = { altarNature: 'nature', altarDeath: 'death', altarHoly: 'holy' } as const;
const turn = (s: GameState) => resolveTurn(s, [{ player: 0, units: [], cities: [], ponder: decideOrders(s, 0).ponder }, ...s.players.slice(1).filter(p => p.alive).map(p => decideOrders(s, p.id))]);
const schools = PRESETS.find(x => x.id === 'schools')!;
const schoolsGame = (seed: number, extra: Partial<Mechanics> = {}, expansion = {}) =>
  createGame({ seed, players: two, prebuilt: 'schools', mechanics: { ...presetMechanics(schools), ...extra } as never, expansion: { stone: 2.5, ...expansion } });

describe('altars', () => {
  it('are on in the Holy, Death and Nature mode', () => {
    const m = presetMechanics(schools);
    for (const a of ALTARS) expect(m[a]).toBe(true);
    const s = schoolsGame(7);
    for (const a of ALTARS) expect(s.mapResources?.[a]?.length).toBeGreaterThan(0);
    expect(s.events[0].text).toContain('Altars of Nature');
    expect(s.events[0].text).toContain('+1 Holy a turn to the realm');
  });
  it('off leave no trace, and the game is as before', () => {
    const on = schoolsGame(7), off = schoolsGame(7, { altarNature: false, altarDeath: false, altarHoly: false });
    expect(off.mapResources).toBeUndefined();
    expect(off.settings.mapResourceAmounts).toBeUndefined();
    expect(off.events[0].text).not.toContain('Altar');
    // stone is placed first, so the altars leave it where it was
    expect(on.stones).toEqual(off.stones);
    const v = viewFor(off, 0);
    expect(v.mapResources?.map(r => r.id)).toEqual(['stone']);
    for (let i = 0; i < 4; i++) turn(off);
    expect(off.mapResources).toBeUndefined();
    for (const lane of ['holy', 'death', 'nature']) for (const p of off.players) expect(lanePower(off, p, lane).parts.some(x => x.label.startsWith('Altar'))).toBe(false);
  });
  it('need Holy, Death and Nature: without it, none are placed', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { altarNature: true, altarDeath: true, altarHoly: true } });
    expect(s.settings.mechanics?.altarNature).toBe(false);
    expect(s.mapResources).toBeUndefined();
  });
  it('lie on land, one resource a tile, none next to another of its kind', () => {
    for (const seed of [1, 3, 41, 977, 2024]) {
      const s = schoolsGame(seed), g = gridOf(s);
      const all = [...(s.stones ?? []), ...ALTARS.flatMap(a => s.mapResources![a])];
      expect(new Set(all).size).toBe(all.length);
      for (const a of ALTARS) for (const t of s.mapResources![a]) {
        expect(s.terrain[t]).not.toBe('water');
        expect(s.deposits[t]).toBeFalsy();
        expect(s.foodDeposits[t]).toBe(0);
        for (const c of Object.values(s.cities)) expect(c.tile).not.toBe(t);
        for (const o of s.mapResources![a]) if (o !== t) expect(g.distance(o, t)).toBeGreaterThanOrEqual(2);
      }
    }
  });
  it('each gives its realm +1 of its school\'s power while in one of its cities\' land', () => {
    const s = schoolsGame(7);
    for (let i = 0; i < 3 && !Object.keys(s.cities).length; i++) turn(s);
    const c = Object.values(s.cities).find(x => x.owner === 0) ?? Object.values(s.cities)[0];
    const p = s.players[c.owner], terr = territory(s), tiles = cityTiles(s, c, terr);
    for (const a of ALTARS) {
      const lane = TREE[a];
      const before = lanePower(s, p, lane).total;
      const had = s.mapResources![a].filter(t => tiles.includes(t)).length;
      const free = tiles.filter(t => t !== c.tile && !s.mapResources![a].includes(t));
      s.mapResources![a] = [...s.mapResources![a], free[0], free[1]];
      const after = lanePower(s, p, lane);
      expect(after.total).toBe(before + 2);
      expect(after.parts.find(x => x.label === MAP_RESOURCES.find(r => r.id === a)!.name)?.amount).toBe(had + 2);
      // the other schools get nothing from it
      for (const other of ['holy', 'death', 'nature'].filter(x => x !== lane)) expect(lanePower(s, p, other).parts.find(x => x.label === MAP_RESOURCES.find(r => r.id === a)!.name)).toBeUndefined();
      // and a rival gets nothing from altars in this realm's land
      const rival = s.players.find(x => x.id !== c.owner && !x.wild)!;
      expect(lanePower(s, rival, lane).parts.find(x => x.label === MAP_RESOURCES.find(r => r.id === a)!.name)?.amount ?? 0).toBe(s.mapResources![a].filter(t => terr[t] >= 0 && s.cities[terr[t]]?.owner === rival.id).length);
    }
  });
  it('the amount scales how many; Random rolls inside the range, the same for the same seed', () => {
    const count = (amt: number) => schoolsGame(41, {}, { altarHoly: amt }).mapResources!.altarHoly.length;
    expect(count(0.5)).toBeLessThan(count(1));
    expect(count(2.5)).toBeGreaterThan(count(1));
    const s = schoolsGame(41, {}, { altarHoly: 2.5 });
    expect(s.settings.mapResourceAmounts).toEqual({ altarHoly: 2.5 });
    expect(s.events[0].text).toContain('(×2.5)');
    for (const seed of [1, 2, 3]) {
      const a = resolveSetup({ seed, expansion: { altarDeath: 'random' } }).expansion.altarDeath;
      expect(a).toBeGreaterThanOrEqual(0.2); expect(a).toBeLessThanOrEqual(3);
      expect(resolveSetup({ seed, expansion: { altarDeath: 'random' } }).expansion.altarDeath).toBe(a);
    }
  });
  it('adding the altar amounts leaves the earlier rolls as they were', () => {
    for (const seed of [1, 2, 3]) {
      const a = resolveSetup({ seed, expansion: { stone: 'random' } }), b = resolveSetup({ seed, expansion: { stone: 'random', altarNature: 'random' } });
      expect(b.expansion.stone).toBe(a.expansion.stone);
    }
  });
  it('the view shows only altars on tiles the realm has seen, with what each gives', () => {
    const s = schoolsGame(7), v = viewFor(s, 0);
    for (const a of ALTARS) {
      const r = v.mapResources!.find(x => x.id === a)!;
      expect(r.tiles.every(t => s.players[0].explored[t])).toBe(true);
      expect(r.each).toEqual({ amount: 1, of: { altarNature: 'Nature', altarDeath: 'Death', altarHoly: 'Holy' }[a] });
    }
  });
});
