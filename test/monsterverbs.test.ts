// Monster verbs: bane, tame and ward (bonuses, taking them on a win, keeping them off), and beckon, rouse
// and bounty (calling one over, turning them on your rivals, thought for each one slain).
import { describe, expect, it } from 'vitest';
import { cityAt, gridOf, monsterOrders, resolveTurn, rousers, spawnUnit, terrainOk, unitAt } from '../src/core/engine';
import type { GameState } from '../src/core/types';
import { createGame } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { mechanicAllows } from '../src/gen/effects';
import { DEFAULT_MECHANICS } from '../src/core/types';
import { decideOrders } from '../src/ai/ai';

const VERBS = ['bane', 'tame', 'ward', 'beckon', 'rouse', 'bounty'] as const;
const game = (mechanics: Record<string, boolean>, seed = 4100) => createGame({ seed, players: [{ isAI: true }, { isAI: true }, { isAI: true }], mechanics });
const has = (s: GameState, k: string) => Object.values(s.content.effects).some(e => e.action.kind === k);
const idle = (s: GameState) => s.players.filter(p => p.alive).map(p => ({ player: p.id, units: [], cities: [] }));
const freeNear = (s: GameState, tile: number, d = 1) => gridOf(s).within(tile, d).find(t => t !== tile && terrainOk(s, 'land', t) && !unitAt(s, t) && !cityAt(s, t))!;
const beast = (s: GameState) => Object.values(s.content.units).find(u => u.monster && u.domain === 'land')!.id;

describe('monster verbs', () => {
  it('every monster verb is allowed whenever any kind of monster is on, and none when all are off', () => {
    for (const k of ['monstersLand', 'monstersWater', 'monstersAmphibious'] as const)
      for (const v of VERBS) expect(mechanicAllows({ ...DEFAULT_MECHANICS, [k]: true }, v)).toBe(true);
    for (const v of VERBS) expect(mechanicAllows(DEFAULT_MECHANICS, v)).toBe(false);
  });
  it('each of them is guaranteed to show up when monsters are on', () => {
    for (const mech of [{ monstersLand: true }, { monstersWater: true }, { monstersAmphibious: true }] as Record<string, boolean>[])
      for (const seed of [4100, 4101, 4102]) {
        const s = game(mech, seed);
        expect(validateContent(s.content)).toEqual([]);
        for (const v of VERBS) expect(has(s, v), `${v} in ${JSON.stringify(mech)} seed ${seed}`).toBe(true);
      }
  });
  it('beckon: a monster near the city leaves the Wilds', () => {
    const s = game({ monstersLand: true });
    const c = Object.values(s.cities).find(x => x.owner === 0)!;
    const m = spawnUnit(s, s.wild!, beast(s), freeNear(s, c.tile));
    const b = Object.values(s.content.buildings).find(x => x.effects.some(e => s.content.effects[e].action.kind === 'beckon'))!;
    for (const e of b.effects) if (s.content.effects[e].action.kind === 'beckon') s.content.effects[e].chance = 1;
    c.buildings.push(b.id);
    resolveTurn(s, idle(s));
    expect(s.units[m.id]?.owner ?? 0).toBe(0);
  });
  it('rouse: the monsters leave the rouser alone and go for a rival city, which they raid but never take', () => {
    const s = game({ monstersLand: true });
    for (const u of Object.values(s.units)) if (u.owner === s.wild) delete s.units[u.id];
    const rival = Object.values(s.cities).find(x => x.owner === 1)!;
    const m = spawnUnit(s, s.wild!, beast(s), freeNear(s, rival.tile, 2));
    m.attack = [{ value: 12 }]; // it wins
    s.roused = { 0: s.turn + 5 };
    expect(rousers(s)).toEqual([0]);
    const plan = monsterOrders(s).units.find(o => o.unit === m.id)!;
    expect(plan.path!.length).toBeGreaterThan(0);
    for (let i = 0; i < 4 && !s.events.some(e => (e.data as { raid?: boolean })?.raid); i++) resolveTurn(s, idle(s));
    expect(s.events.some(e => (e.data as { raid?: boolean })?.raid && e.text.includes(rival.name))).toBe(true);
    expect(rival.owner).toBe(1);
  });
  it('bounty: slaying a monster brings thought', () => {
    const run = (withBounty: boolean) => {
      const s = game({ monstersLand: true });
      const hunter = Object.values(s.content.units).find(u => u.effects.some(e => s.content.effects[e].action.kind === 'bounty'))!;
      if (!withBounty) hunter.effects = hunter.effects.filter(e => s.content.effects[e].action.kind !== 'bounty');
      const p = s.players[0];
      const c = Object.values(s.cities).find(x => x.owner === 0)!;
      const t = freeNear(s, c.tile);
      const h = spawnUnit(s, 0, hunter.id, t);
      h.attack = [{ value: 12 }];
      const mt = freeNear(s, t);
      const m = spawnUnit(s, s.wild!, beast(s), mt);
      m.defense = [{ value: 1 }];
      resolveTurn(s, s.players.filter(x => x.alive).map(x => ({ player: x.id, units: x.id === 0 ? [{ unit: h.id, path: [mt] }] : [], cities: [] })));
      expect(s.units[m.id]).toBeUndefined();
      return Object.values(p.ponder).reduce((n, x) => n + (x?.progress ?? 0), 0) + p.known.length * 1000;
    };
    expect(run(true)).toBeGreaterThan(run(false));
  });
  it('AI games with every kind of monster still finish', () => {
    const s = game({ monstersLand: true, monstersWater: true, monstersAmphibious: true }, 4150);
    for (let i = 0; i < 220 && s.winner === null; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
    expect(s.winner).not.toBeNull();
  });
});
