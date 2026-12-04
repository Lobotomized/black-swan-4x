// Taken cities: conquered (the standard game) or destroyed.
import { describe, expect, it } from 'vitest';
import { citiesOf, resolveTurn, spawnUnit, gridOf, unitAt } from '../src/core/engine';
import type { GameState } from '../src/core/types';
import { createGame } from '../src/gen/game';
import { resolveSetup } from '../src/gen/game';

/** Player 1 founds a second city; player 0 parks a giant next to it and walks in. */
function assault(mech: Record<string, boolean>, capital = false) {
  const s = createGame({ seed: 1700, players: [{ isAI: true }, { isAI: true }], mechanics: { fog: false, ...mech } });
  const target = capital ? citiesOf(s, 1)[0] : (() => {
    const cap = citiesOf(s, 1)[0];
    const t = gridOf(s).within(cap.tile, 4).find(x => gridOf(s).distance(x, cap.tile) >= 3 && s.terrain[x] !== 'water' && !unitAt(s, x))!;
    const c = { ...cap, id: s.nextId++, tile: t, capital: false, name: 'Testgrad', buildings: [], founded: s.turn };
    s.cities[c.id] = c;
    return c;
  })();
  for (const c of Object.values(s.cities)) c.defense = [{ value: 1 }];
  const from = gridOf(s).neighbors(target.tile).find(x => s.terrain[x] !== 'water' && !unitAt(s, x))!;
  const type = Object.values(s.content.units).find(u => u.domain === 'land' && !u.canFound && !u.monster)!.id;
  const u = spawnUnit(s, 0, type, from);
  u.attack = [{ value: 12 }];
  for (const v of Object.values(s.units)) if (v.owner === 1 && v.tile === target.tile) delete s.units[v.id];
  resolveTurn(s, [{ player: 0, units: [{ unit: u.id, path: [target.tile] }], cities: [] }, { player: 1, units: [], cities: [] }] as never);
  return { s, target };
}

describe('taken cities', () => {
  it('default: a taken city changes hands', () => {
    const { s, target } = assault({});
    expect(s.cities[target.id]?.owner).toBe(0);
  });
  it('destroy: a taken city is razed', () => {
    const { s, target } = assault({ razeCities: true });
    expect(s.cities[target.id]).toBeUndefined();
    expect(s.events.some(e => /razed to the ground/.test(e.text))).toBe(true);
  });
  it('destroy, with Conquest: the capital falls, the realm ends, its cities are razed', () => {
    const { s } = assault({ razeCities: true }, true);
    expect(s.players[1].alive).toBe(false);
    expect(citiesOf(s, 1).length).toBe(0);
    expect(citiesOf(s, 0).length).toBe(1);
  });
  it('off by default; Random rolls it', () => {
    expect(resolveSetup({ seed: 5 }).mechanics.razeCities).toBe(false);
    const rolls = new Set(Array.from({ length: 20 }, (_, i) => resolveSetup({ seed: i, mechanics: { razeCities: 'random' } }).mechanics.razeCities));
    expect(rolls.size).toBe(2);
  });
});
