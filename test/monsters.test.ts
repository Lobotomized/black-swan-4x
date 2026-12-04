// Roaming monsters (optional): land, sea and shore beasts owned by the Wilds.
import { describe, expect, it } from 'vitest';
import { gridOf, monsterOrders, resolveTurn, spawnUnit, terrainOk, unitAt } from '../src/core/engine';
import { DEFAULT_MONSTERS } from '../src/core/types';
import type { GameState } from '../src/core/types';
import { createGame, resolveSetup } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { mechanicAllows } from '../src/gen/effects';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';

const ALL = { monstersLand: true, monstersWater: true, monstersAmphibious: true };
const game = (mechanics: Record<string, boolean>, monsters: Record<string, number> = {}, seed = 4001, n = 3) =>
  createGame({ seed, players: Array.from({ length: n }, () => ({ isAI: true })), mechanics, monsters });
const kinds = ['bane', 'tame', 'ward', 'beckon', 'rouse', 'bounty'];

describe('monsters off leaves no trace', () => {
  it('no Wilds, no beasts, no monster verbs or conditions', () => {
    const s = game({});
    expect(s.wild).toBeUndefined(); expect(s.lairs).toBeUndefined();
    expect(s.players.length).toBe(3);
    expect(Object.values(s.content.units).some(u => u.monster)).toBe(false);
    const fx = Object.values(s.content.effects);
    expect(fx.some(e => kinds.includes(e.action.kind) || e.conditions.some(c => c.kind === 'nearMonster'))).toBe(false);
    expect(s.settings.monsters).toBeUndefined();
  });
  it('turning monsters on keeps the same map and resources', () => {
    const off = game({}), on = game(ALL);
    expect(Object.values(on.content.resources)).toEqual(Object.values(off.content.resources));
    expect(on.terrain).toEqual(off.terrain);
  });
});

describe('monsters on', () => {
  it('the Wilds own beasts on lairs, far from every capital', () => {
    const s = game(ALL);
    const wild = s.players[s.wild!];
    expect(wild.wild).toBe(true); expect(wild.alive).toBe(false);
    expect(s.lairs!.length).toBeGreaterThanOrEqual(3);
    const beasts = Object.values(s.units).filter(u => u.owner === s.wild);
    expect(beasts.length).toBe(s.lairs!.length);
    const grid = gridOf(s);
    for (const c of Object.values(s.cities)) for (const l of s.lairs!) expect(grid.distance(c.tile, l.tile)).toBeGreaterThanOrEqual(5);
    for (const u of beasts) { expect(s.content.units[u.type].monster).toBe(true); expect(terrainOk(s, u.domain, u.tile)).toBe(true); }
    expect(validateContent(s.content)).toEqual([]);
    expect(s.events[0].text).toMatch(/roaming monsters on land, at sea, on both land and sea/);
  });
  it('each kind is its own option', () => {
    const s = game({ monstersWater: true });
    const beasts = Object.values(s.units).filter(u => u.owner === s.wild);
    expect(beasts.length).toBeGreaterThan(0);
    expect(beasts.every(u => u.domain === 'water')).toBe(true);
    expect(Object.values(s.content.units).filter(u => u.monster).every(u => u.domain === 'water')).toBe(true);
    expect(mechanicAllows(s.settings.mechanics, 'bane')).toBe(true);
  });
  it('the realms get their answers: a tamer, a ward and a beast-hunting discovery', () => {
    const s = game(ALL);
    const fx = (k: string) => Object.values(s.content.effects).filter(e => e.action.kind === k);
    expect(fx('tame').some(e => Object.values(s.content.units).some(u => !u.monster && u.effects.includes(e.id)))).toBe(true);
    expect(fx('ward').some(e => Object.values(s.content.buildings).some(b => b.effects.includes(e.id)))).toBe(true);
    expect(fx('bane').some(e => Object.values(s.content.knowledge).some(k => k.unlocks.effects?.includes(e.id)))).toBe(true);
  });
  it('strength picks the tier of the beasts', () => {
    const s = game({ monstersLand: true }, { strength: 5, density: 4 });
    const tiers = Object.values(s.units).filter(u => u.owner === s.wild).map(u => s.content.units[u.type].tier);
    expect(tiers.every(t => t >= 4)).toBe(true);
  });
  it('a beast goes for a unit nearby, and never for a city', () => {
    const s = game({ monstersLand: true });
    const m = Object.values(s.units).find(u => u.owner === s.wild)!;
    const grid = gridOf(s);
    const spot = grid.neighbors(m.tile).find(t => terrainOk(s, 'land', t) && !unitAt(s, t))!;
    const foot = spawnUnit(s, 0, Object.values(s.content.units).find(u => !u.monster && u.domain === 'land' && !u.canFound)!.id, spot);
    const o = monsterOrders(s).units.find(x => x.unit === m.id)!;
    expect(o.path).toContain(foot.tile);
    for (let i = 0; i < 30; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
    expect(Object.values(s.cities).some(c => c.owner === s.wild)).toBe(false);
  });
  it('the Wilds never win, play, deal or show as a realm', () => {
    const s = game({ ...ALL, peace: true, fog: false }, {}, 4002, 2);
    const v = viewFor(s, 0);
    expect(v.diplomacy!.realms.map(r => r.id)).toEqual([1]);
    expect(v.victory[0].progress.map(p => p.player)).toEqual([0, 1]);
    while (s.winner === null && s.turn <= 200) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
    expect(s.winner).not.toBeNull(); expect(s.winner).not.toBe(s.wild);
  });
  it('settings roll in their ranges, after everything else', () => {
    expect(resolveSetup({ seed: 3 }).monsters).toEqual(DEFAULT_MONSTERS);
    const a = resolveSetup({ seed: 9, tick: 'random', victory: { holdTurns: 'random' } });
    const b = resolveSetup({ seed: 9, tick: 'random', victory: { holdTurns: 'random' }, monsters: { density: 'random', strength: 'random' } });
    expect(b.tick).toBe(a.tick); expect(b.victory).toEqual(a.victory);
    expect(b.monsters.density).toBeGreaterThanOrEqual(0.5); expect(b.monsters.strength).toBeLessThanOrEqual(5);
  });
});
