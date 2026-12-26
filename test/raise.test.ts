// The raise skill: the `raise` verb of the effect grammar. A unit with it (the Necromancer) summons a unit of the named
// type on an empty land tile next to it instead of moving. It is hand-made content only: never rolled.
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/gen/game';
import { NEVER_ROLLED, describeEffect, namerOf, validateEffect } from '../src/gen/effects';
import { citiesOf, gridOf, moveNow, spawnUnit, unitAt } from '../src/core/engine';
import { raiseSkills, raiseTargets } from '../src/core/mech/schoolTrees';
import { viewFor } from '../src/core/view';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import type { Mechanics } from '../src/core/types';

const two = [{ isAI: false }, { isAI: true }];
const schools = PRESETS.find(p => p.id === 'schools')!;
const schoolsGame = (seed: number, extra: Partial<Mechanics> = {}) => createGame({ seed, players: two, prebuilt: presetTree(schools), mechanics: { ...(presetMechanics(schools) as unknown as Partial<Mechanics>), ...extra } });

describe('the raise skill', () => {
  it('is a verb of the grammar: the Necromancer has one for each skeleton, with its text', () => {
    const s = schoolsGame(3);
    expect(raiseSkills(s, 'hdnNecromancer')).toEqual([{ type: 'hdnSkeleton', label: 'Summon a skeleton' }, { type: 'hdnSkelArcher', label: 'Summon a skeleton archer' }]);
    const e = s.content.effects.hdnRaise_hdnSkeleton;
    expect(describeEffect(e, namerOf(s.content))).toBe('It can summon a Skeleton on an empty land tile next to it, using all its movement (it must not have moved).');
    expect(validateEffect(e, 'unit', 'land')).toEqual([]);
    expect(validateEffect({ ...e, action: { kind: 'raise', unit: '' } }, 'unit', 'land')).not.toEqual([]);
    expect(s.content.knowledge.hdnNecromancerK.text).toContain('summon a Skeleton Archer');
    expect(raiseSkills(s, 'hdnSkeleton')).toEqual([]);
  });

  it('works on any unit given the verb, not only the Necromancer', () => {
    const s = schoolsGame(18, { instantMoves: true });
    s.content.units.hdnSkeleton.effects.push('hdnRaise_hdnSkelArcher');
    const u = spawnUnit(s, 0, 'hdnSkeleton', (citiesOf(s, 0)[0] ?? Object.values(s.units).find(x => x.owner === 0)!).tile);
    const site = gridOf(s).neighbors(u.tile).find(t => !unitAt(s, t))!;
    s.terrain[site] = 'plains';
    expect(viewFor(s, 0).units.find(x => x.id === u.id)?.raises).toEqual([{ type: 'hdnSkelArcher', label: 'Summon a skeleton archer' }]);
    expect(raiseTargets(s, u)).toContain(site);
    expect(moveNow(s, { player: 0, units: [{ unit: u.id, raise: { type: 'hdnSkeleton', tile: site } }], cities: [] })).toBe(false);
    expect(moveNow(s, { player: 0, units: [{ unit: u.id, raise: { type: 'hdnSkelArcher', tile: site } }], cities: [] })).toBe(true);
    expect(unitAt(s, site)).toMatchObject({ type: 'hdnSkelArcher', owner: 0 });
  });

  it('is never rolled: matches without Holy, Death and Nature have no raise skill', () => {
    expect(NEVER_ROLLED).toContain('raise');
    for (const seed of [1, 2, 3, 4, 5]) {
      const s = createGame({ seed, players: two });
      expect(Object.values(s.content.effects).some(e => e.action.kind === 'raise')).toBe(false);
      expect(viewFor(s, 0).units.some(u => u.raises || u.raiseTargets)).toBe(false);
    }
  });
});
