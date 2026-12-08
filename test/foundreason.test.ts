import { describe, expect, it } from 'vitest';
import { canFoundAt, foundSiteProblem, gridOf, spawnUnit } from '../src/core/engine';
import { viewFor } from '../src/core/view';
import { createGame } from '../src/gen/game';

describe('why a settler cannot found a city', () => {
  it('matches the founding rule on every tile', () => {
    const s = createGame({ seed: 7, players: [{ isAI: true }, { isAI: true }] });
    for (let t = 0; t < s.terrain.length; t++) expect(foundSiteProblem(s, t) === null).toBe(canFoundAt(s, t));
  });
  it('the view explains a disabled Found city', () => {
    const s = createGame({ seed: 7, players: [{ isAI: true }, { isAI: true }] });
    const grid = gridOf(s);
    const own = Object.values(s.cities).find(c => c.owner === 0)!;
    const near = s.terrain.findIndex((t, i) => t !== 'water' && grid.distance(i, own.tile) === 1);
    const u = spawnUnit(s, 0, s.content.settler, near);
    const vu = viewFor(s, 0).units.find(x => x.id === u.id)!;
    expect(vu.canFoundHere).toBe(false);
    expect(vu.foundBlocked).toContain(`Too close to ${own.name}`);
    const water = s.terrain.findIndex(t => t === 'water');
    expect(foundSiteProblem(s, water)).toMatch(/only be founded on land/);
  });
  it('does not name a city the player has never seen', () => {
    const s = createGame({ seed: 7, players: [{ isAI: true }, { isAI: true }] });
    const foe = Object.values(s.cities).find(c => c.owner === 1)!;
    s.players[0].explored[foe.tile] = false;
    expect(foundSiteProblem(s, foe.tile, 0)).toContain('another city');
  });
});
