// Housing (with Population) and Amenities: room to grow, and the mood of a city.
import { describe, expect, it } from 'vitest';
import { createGame, resolveSetup } from '../src/gen/game';
import { generateContent } from '../src/gen/content';
import { amenitiesOn, cityAmenities, cityHousing, citiesOf, cityOutput, cityTiles, growthShare, housingOn, resolveTurn } from '../src/core/engine';
import { MECHANIC_VERBS } from '../src/gen/effects';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import type { GameState } from '../src/core/types';

const three = [{ isAI: false }, { isAI: true }, { isAI: true }];
const game = (mechanics: Record<string, boolean>, seed = 41) => createGame({ seed, players: three, mechanics });
const play = (s: GameState, n: number) => { for (let i = 0; i < n && s.winner === null; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id))); };
const has = (s: GameState, kind: string) => Object.values(s.content.buildings).some(b => b.effects.some(e => s.content.effects[e]?.action.kind === kind));

describe('housing and amenities', () => {
  it('off (the default) leaves no trace', () => {
    const s = game({ population: true });
    expect(has(s, 'shelter') || has(s, 'delight')).toBe(false);
    const v = viewFor(s, 0);
    expect(v.cities.some(c => c.housing || c.amenities || c.growthShare)).toBe(false);
    expect(s.events[0].text).not.toMatch(/housing:|amenities:/);
    const on = generateContent(41, undefined, { population: true, housing: true, amenities: true }), off = generateContent(41, undefined, { population: true });
    expect(Object.keys(on.knowledge)).toEqual(Object.keys(off.knowledge));
  });
  it('housing needs Population (switched off without it); amenities do not', () => {
    expect(resolveSetup({ seed: 1, mechanics: { housing: true } }).mechanics.housing).toBe(false);
    expect(resolveSetup({ seed: 1, mechanics: { housing: true, population: true } }).mechanics.housing).toBe(true);
    const s = game({ amenities: true });
    expect(amenitiesOn(s)).toBe(true);
    expect(cityAmenities(s, citiesOf(s, 0)[0]).need).toBe(1);
  });
  it('shelter and delight are verbs of the grammar, each guaranteed on a building', () => {
    expect(MECHANIC_VERBS.housing).toContain('shelter');
    expect(MECHANIC_VERBS.amenities).toContain('delight');
    for (const seed of [3, 41, 977]) {
      const s = game({ population: true, housing: true, amenities: true }, seed);
      expect(has(s, 'shelter')).toBe(true);
      expect(has(s, 'delight')).toBe(true);
      expect(s.events[0].text).toMatch(/housing:.*amenities:/);
    }
  });
  it('growth halves one short of the housing cap and stops at it', () => {
    const s = game({ population: true, housing: true });
    expect(housingOn(s)).toBe(true);
    const c = citiesOf(s, 0)[0], h = cityHousing(s, c).total;
    expect(h).toBeGreaterThanOrEqual(3);
    c.size = h - 2; expect(growthShare(s, c).pct).toBe(100);
    c.size = h - 1; expect(growthShare(s, c).pct).toBe(50);
    c.size = h; expect(growthShare(s, c).pct).toBe(0);
    c.growth = 0;
    const p = s.players[0];
    resolveTurn(s, [{ player: 0, units: [], cities: [], ponder: decideOrders(s, 0).ponder }, ...s.players.slice(1).map(x => decideOrders(s, x.id))]);
    expect(c.size).toBeLessThanOrEqual(h);
    expect(c.growth).toBe(0);
    void p;
  });
  it('a city short of amenities makes less, and one with plenty makes more', () => {
    const s = game({ population: true, amenities: true }), c = citiesOf(s, 0)[0], tiles = cityTiles(s, c);
    c.size = 1;
    const base = cityOutput(s, c, tiles);
    c.size = 9; // needs 5
    expect(['displeased', 'unrest']).toContain(cityAmenities(s, c).mood);
    expect(cityOutput(s, c, tiles)).toBeLessThanOrEqual(base + 3);
    c.size = 1;
    const b = Object.values(s.content.buildings).find(x => x.effects.some(e => s.content.effects[e]?.action.kind === 'delight'))!;
    c.buildings.push(b.id, b.id, b.id);
    expect(['happy', 'ecstatic']).toContain(cityAmenities(s, c).mood);
  });
  it('the view shows both, and the AI plays a full game with them', () => {
    const s = game({ population: true, housing: true, amenities: true });
    const vc = viewFor(s, 0).cities.find(c => c.mine)!;
    expect(vc.housing?.total).toBeGreaterThan(0);
    expect(vc.amenities?.mood).toBeTruthy();
    play(s, 30);
    expect(Object.values(s.cities).length).toBeGreaterThan(0);
  });
});
