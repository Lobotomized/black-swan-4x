// The Holy, Death and Nature Shrines: map resources that give the realm whose land holds one +2 mana of its school a
// turn, which pays for that school's spells (Holy, Death and Nature: Spellbook).
import { describe, expect, it } from 'vitest';
import { MAP_RESOURCES, cityTiles, playTurn, resolveTurn, shrineIncome, territory } from '../src/core/engine';
import { decideOrders } from '../src/ai/ai';
import { PRESETS, presetMechanics } from '../src/core/presets';
import { viewFor } from '../src/core/view';
import { createGame, resolveSetup } from '../src/gen/game';
import type { GameState, Mechanics } from '../src/core/types';

const SHRINES = ['shrineNature', 'shrineDeath', 'shrineHoly'] as const;
const TREE = { shrineNature: 'nature', shrineDeath: 'death', shrineHoly: 'holy' } as const;
const OFF = { shrineNature: false, shrineDeath: false, shrineHoly: false };
const mode = presetMechanics(PRESETS.find(x => x.id === 'schoolspells')!) as Mechanics;
const game = (seed: number, extra: Partial<Mechanics> = {}, expansion = {}) =>
  createGame({ seed, players: [{ isAI: false }, { isAI: true }], prebuilt: 'schools', mechanics: { ...mode, settlerStart: false, ...extra }, expansion });
const turn = (s: GameState) => resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));

describe('shrines', () => {
  it('lie on land tiles of their own, and the Chronicle and the view tell of them', () => {
    for (const seed of [1, 7, 41]) {
      const s = game(seed), all = [...(s.stones ?? []), ...Object.values(s.mapResources!).flat()];
      expect(new Set(all).size).toBe(all.length);
      for (const id of SHRINES) {
        expect(s.mapResources![id].length).toBeGreaterThan(0);
        for (const t of s.mapResources![id]) { expect(s.terrain[t]).not.toBe('water'); expect(s.deposits[t]).toBeFalsy(); expect(s.foodDeposits[t]).toBe(0); }
      }
      expect(s.events[0].text).toContain('+2 Holy mana a turn to the realm');
      const v = viewFor(s, 0);
      expect(v.mapResources!.find(r => r.id === 'shrineDeath')!.each).toEqual({ amount: 2, of: 'Death mana' });
      expect(v.spellSchools!.every(x => x.mana)).toBe(true);
    }
  });
  it('leave stone and the altars where they were', () => {
    const on = game(7), off = game(7, OFF);
    expect(on.stones).toEqual(off.stones);
    for (const a of ['altarNature', 'altarDeath', 'altarHoly']) expect(on.mapResources![a]).toEqual(off.mapResources![a]);
  });
  it('off leave no trace: no shrines, no mana, and spells cost the power their tree gathered', () => {
    const s = game(7, OFF);
    for (let i = 0; i < 6; i++) turn(s);
    expect(Object.keys(s.mapResources!).some(k => k.startsWith('shrine'))).toBe(false);
    expect(s.players.every(p => p.schoolMana === undefined)).toBe(true);
    expect(s.events[0]?.text ?? '').not.toContain('Shrine');
    const v = viewFor(s, 0);
    expect(v.spellSchools!.some(x => x.mana)).toBe(false);
    expect(JSON.stringify([v.spellSchools, Object.values(s.content.knowledge).filter(k => k.kind === 'spell')])).not.toMatch(/(Holy|Death|Nature) mana/);
  });
  it('need the spellbook and the three trees', () => {
    for (const m of [{ ...mode, spells: false }, { ...mode, schoolTrees: false }]) {
      const out = resolveSetup({ seed: 3, mechanics: m }).mechanics;
      for (const id of SHRINES) expect(out[id]).toBe(false);
    }
  });
  it('each gives the realm whose city\'s land holds it +2 of its own mana a turn', () => {
    const s = game(7), c = Object.values(s.cities).find(x => x.owner === 0)!, terr = territory(s);
    const land = cityTiles(s, c, terr);
    s.mapResources = { ...s.mapResources, shrineNature: [land[0]], shrineDeath: [land[1], land[2]], shrineHoly: [] };
    const [me, rival] = s.players;
    expect(SHRINES.map(id => shrineIncome(s, me, TREE[id]))).toEqual([2, 4, 0]);
    expect(SHRINES.map(id => shrineIncome(s, rival, TREE[id]))).toEqual([0, 0, 0]);
    playTurn(s, [decideOrders(s, 0)], decideOrders);
    expect(me.schoolMana).toEqual({ nature: 2, death: 4 });
    expect(rival.schoolMana).toBeUndefined();
  });
  it('the amount scales how many; Random rolls in range and changes no older roll', () => {
    const count = (n: number) => game(41, {}, { shrineHoly: n }).mapResources!.shrineHoly.length;
    expect(count(0.5)).toBeLessThan(count(1)); expect(count(2.5)).toBeGreaterThan(count(1));
    const older = { altarHoly: 'random', manaPool: 'random', levelKills: 'random' } as const;
    for (const seed of [1, 2, 3]) {
      const a = resolveSetup({ seed, expansion: older }).expansion, b = resolveSetup({ seed, expansion: { ...older, shrineDeath: 'random' } }).expansion;
      expect(b.shrineDeath).toBeGreaterThanOrEqual(0.2); expect(b.shrineDeath).toBeLessThanOrEqual(3);
      expect({ ...b, shrineDeath: 1 }).toEqual(a);
    }
    // Random over the shrine switches leaves every other Random switch and number as it was
    for (const seed of [1, 2, 3]) {
      const all = Object.fromEntries(Object.keys(mode).map(k => [k, 'random'])) as never as Record<string, 'random'>;
      const { shrineNature: _n, shrineDeath: _d, shrineHoly: _h, ...before } = all;
      const a = resolveSetup({ seed, mechanics: before, tick: 'random', expansion: older }), b = resolveSetup({ seed, mechanics: all, tick: 'random', expansion: older });
      expect({ ...b, mechanics: { ...b.mechanics, ...OFF } }).toEqual({ ...a, mechanics: { ...a.mechanics, ...OFF } });
    }
    const on = [...Array(30).keys()].map(seed => resolveSetup({ seed, prebuilt: 'schools', mechanics: { ...mode, shrineHoly: 'random' } }).mechanics.shrineHoly);
    expect(new Set(on).size).toBe(2);
  });
  it('come last among the map resources', () => {
    expect(MAP_RESOURCES.slice(-3).map(r => r.id)).toEqual([...SHRINES]);
  });
});
