// Siege engines: units that can attack only cities (and the units in them), with a strong bonus there.
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/gen/game';
import { generateContent } from '../src/gen/content';
import { breachOf, cityOnly, gridOf, resolveTurn, spawnUnit, unitAt } from '../src/core/engine';
import { MECHANIC_VERBS } from '../src/gen/effects';
import { decideOrders } from '../src/ai/ai';
import type { GameState, Orders, UnitOrder } from '../src/core/types';

const two = [{ isAI: false }, { isAI: false }];
const game = (seed = 41) => createGame({ seed, players: two, mechanics: { siegeEngines: true, fog: false } });
const siegeType = (s: GameState) => Object.values(s.content.units).filter(u => cityOnly(s, { type: u.id })).sort((a, b) => a.tier - b.tier)[0];
const fighterType = (s: GameState) => Object.values(s.content.units).filter(u => !u.monster && !u.canFound && !cityOnly(s, { type: u.id }) && u.domain === 'land').sort((a, b) => a.tier - b.tier)[0];
const orders = (s: GameState, units: Record<number, UnitOrder[]>): Orders[] => [0, 1].map(p => ({ player: p, units: units[p] ?? [], cities: [], ponder: decideOrders(s, p).ponder }));
function patch(s: GameState): [number, number[]] {
  const g = gridOf(s);
  for (let t = 0; t < g.size; t++) {
    if (s.terrain[t] === 'water' || unitAt(s, t) || Object.values(s.cities).some(c => g.distance(c.tile, t) < 3)) continue;
    const ns = g.neighbors(t).filter(n => s.terrain[n] !== 'water' && !unitAt(s, n) && !Object.values(s.cities).some(c => c.tile === n));
    if (ns.length >= 4) return [t, ns];
  }
  throw new Error('no patch');
}

describe('siege engines', () => {
  it('off (the default) leaves no trace', () => {
    const s = createGame({ seed: 41, players: two });
    expect(JSON.stringify(s.content.effects)).not.toContain('"breach"');
    expect(s.events[0].text).not.toContain('siege engines');
    const on = generateContent(41, undefined, { siegeEngines: true }), off = generateContent(41);
    expect(Object.keys(on.knowledge)).toEqual(Object.keys(off.knowledge));
    expect(Object.keys(on.units)).toEqual(Object.keys(off.units));
  });

  it('breach is a verb of the grammar, and every match has land siege engines with it', () => {
    expect(MECHANIC_VERBS.siegeEngines).toContain('breach');
    for (const seed of [3, 41, 977, 7000]) {
      const s = game(seed), sg = Object.values(s.content.units).filter(u => cityOnly(s, { type: u.id }));
      expect(sg.length).toBeGreaterThanOrEqual(1);
      for (const u of sg) { expect(u.domain).toBe('land'); expect(breachOf(s, { type: u.id })).toBeGreaterThanOrEqual(2); }
      expect(s.events[0].text).toContain('siege engines:');
    }
  });

  it('never attacks a unit in the field: it stops short', () => {
    const s = game(), [t, ns] = patch(s);
    const sg = spawnUnit(s, 0, siegeType(s).id, ns[0]), foe = spawnUnit(s, 1, fighterType(s).id, t);
    resolveTurn(s, orders(s, { 0: [{ unit: sg.id, path: [t] }] }));
    expect(s.units[sg.id]?.tile).toBe(ns[0]);
    expect(s.units[foe.id]?.tile).toBe(t);
    expect(s.events.some(e => e.kind === 'combat')).toBe(false);
  });

  it('falls back when it meets a foe on an empty tile; the foe may still attack it', () => {
    const s = game(), [t, ns] = patch(s);
    const sg = spawnUnit(s, 0, siegeType(s).id, ns[0]), foe = spawnUnit(s, 1, fighterType(s).id, ns[2]);
    resolveTurn(s, orders(s, { 0: [{ unit: sg.id, path: [t] }], 1: [{ unit: foe.id, path: [t] }] }));
    expect(s.events.filter(e => e.kind === 'combat').every(e => e.data?.a !== sg.id)).toBe(true);
  });

  it('assaults a city with its bonus', () => {
    const s = game(), city = Object.values(s.cities).find(c => c.owner === 1)!;
    const g = gridOf(s), from = g.neighbors(city.tile).find(n => s.terrain[n] !== 'water' && !unitAt(s, n))!;
    for (const u of Object.values(s.units)) if (u.tile === city.tile) delete s.units[u.id];
    const sg = spawnUnit(s, 0, siegeType(s).id, from);
    sg.attack = [{ value: 1 }];
    city.defense = [{ value: 2 }];
    resolveTurn(s, orders(s, { 0: [{ unit: sg.id, path: [city.tile] }] }));
    const ev = s.events.find(e => e.kind === 'siege')!;
    expect(ev.data).toMatchObject({ faceA: 1, ra: 1 + breachOf(s, sg), faceB: 2, rb: 2 });
    expect(ev.text).toContain(`: ${1 + breachOf(s, sg)} vs 2`);
  });

  it('the AI builds siege engines and never attacks the field with them', () => {
    let built = 0;
    for (const seed of [7000, 7001]) {
      const s = createGame({ seed, players: [{ isAI: true }, { isAI: true }, { isAI: true }], mechanics: { siegeEngines: true } });
      const seen = new Set<number>();
      for (let i = 0; i < 90 && s.winner === null; i++) {
        const pos = new Map(Object.values(s.units).map(u => [u.id, u.tile]));
        resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
        for (const u of Object.values(s.units)) if (cityOnly(s, u) && !seen.has(u.id)) { seen.add(u.id); built++; }
        for (const e of s.events) if (e.kind === 'combat' && typeof e.data?.a === 'number' && cityOnly(s, { type: String(e.data.aType) })) {
          // its foe was in a city (it stood on a city tile at the start of the turn)
          const b = e.data.b as number, bt = pos.get(b) ?? e.tile;
          expect(Object.values(s.cities).some(c => c.tile === bt) || e.data.mode === 'shot').toBe(true);
        }
      }
    }
    expect(built).toBeGreaterThan(0);
  });
});
