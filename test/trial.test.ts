// "Try it" in the version editor: whatever is tried is at hand at once.
import { describe, expect, it } from 'vitest';
import { gridOf, resolveTurn, visibleTiles } from '../src/core/engine';
import { decideOrders } from '../src/ai/ai';
import { copyMode, addUnit, addSpell, addTree } from '../src/gen/version';
import { makeTrial } from '../src/gen/trial';

describe('trying a version', () => {
  const set = copyMode('schoolspells', 'Try');
  const tree = addTree(set, 'Sea'), unit = addUnit(set, 'Corsair'), spell = addSpell(set, 'Tide', tree.id);
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`puts a unit beside your city with a foe in sight (world ${seed})`, () => {
      const s = makeTrial(structuredClone(set), seed, { unit: unit.id });
      const mine = Object.values(s.units).filter(u => u.owner === 0), foes = Object.values(s.units).filter(u => u.owner === 1 && !s.content.units[u.type].canFound);
      expect(mine.map(u => u.type)).toEqual([unit.id]);
      expect(Object.values(s.cities).filter(c => c.owner === 0)).toHaveLength(1);
      expect(foes).toHaveLength(1);
      expect(gridOf(s).distance(mine[0].tile, foes[0].tile)).toBeLessThanOrEqual(3);
      expect([...visibleTiles(s, 0)]).toContain(foes[0].tile);
    });
  }
  it('stands a building in your city, and teaches a discovery or a spell with enough to cast it', () => {
    const b = Object.keys(set.content.buildings)[0], k = Object.values(set.content.knowledge).find(x => x.unlocks.spell === spell.id)!;
    expect(Object.values(makeTrial(structuredClone(set), 3, { building: b }).cities)[0].buildings).toContain(b);
    const s = makeTrial(structuredClone(set), 3, { spell: spell.id }), me = s.players[0];
    expect(me.known.some(x => (typeof x === 'string' ? x : (x as { id: string }).id) === k.id)).toBe(true);
    expect(me.lanes![tree.id]!.research!.progress).toBeGreaterThanOrEqual(spell.treeCost!);
  });
  it('plays on', () => {
    const s = makeTrial(structuredClone(set), 5, { unit: unit.id });
    for (let i = 0; i < 10; i++) resolveTurn(s, s.players.map(p => decideOrders(s, p.id)));
    expect(s.turn).toBeGreaterThanOrEqual(6); // realms act one after the other
  });
});
