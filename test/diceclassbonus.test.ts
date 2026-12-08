// Class bonuses with dice: the Starter army's class bonuses (vs mounted, vs cities) scale its rolls in dice battles.
import { describe, expect, it } from 'vitest';
import { createGame, resolveSetup } from '../src/gen/game';
import { diceVs, gridOf, spawnUnit, unitCombat } from '../src/core/engine';
import { civUnitText } from '../src/core/view';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import type { GameState, Mechanics } from '../src/core/types';

const two = [{ isAI: false }, { isAI: false }];
const starter = PRESETS.find(p => p.id === 'starter')!;
const game = (extra: Partial<Mechanics> = {}, seed = 5) => createGame({ seed, players: two, prebuilt: presetTree(starter), mechanics: { ...(presetMechanics(starter) as unknown as Partial<Mechanics>), ...extra } });
const unit = (s: GameState, n: string) => Object.values(s.content.units).find(u => u.name === n && !u.monster)!;

describe('Class bonuses with dice', () => {
  it('scales a roll by the class bonus: +100% doubles it, against a city too', () => {
    const s = game({ diceClassBonus: true });
    expect(s.settings.mechanics?.diceClassBonus).toBe(true);
    const spear = unit(s, 'Spearmen').id, horse = unit(s, 'Horsemen').id, cat = unit(s, 'Catapults').id;
    const r = { value: 3 };
    expect(diceVs(s, r, spear, horse)).toBe(' Spearmen: +100% against Horsemen.');
    expect(r.value).toBe(6);
    const c = { value: 3 }; diceVs(s, c, cat, 'city'); expect(c.value).toBe(9);
    const h = { value: 3 }; diceVs(s, h, horse, 'city'); expect(h.value).toBe(2);
    // no bonus against a foot unit
    const n = { value: 3 }; expect(diceVs(s, n, spear, spear)).toBe(''); expect(n.value).toBe(3);
    expect(civUnitText(s, unit(s, 'Spearmen'))).toEqual(['+100% on its rolls against mounted units.']);
    expect(s.events.find(e => e.kind === 'world')!.text).toContain('class bonuses with dice');
  });
  it('counts in a real fight and is named in the battle report', () => {
    for (const health of [false, true]) {
      const s = game({ diceClassBonus: true, health });
      s.units = {};
      const grid = gridOf(s);
      const t = s.terrain.findIndex((x, i) => x !== 'water' && x !== 'mountains' && grid.neighbors(i).some(n => s.terrain[n] !== 'water' && s.terrain[n] !== 'mountains'));
      const t2 = grid.neighbors(t).find(n => s.terrain[n] !== 'water' && s.terrain[n] !== 'mountains')!;
      const a = spawnUnit(s, 0, unit(s, 'Spearmen').id, t2), b = spawnUnit(s, 1, unit(s, 'Horsemen').id, t);
      a.tile = t; unitCombat(s, a, b, 'assault', t2, t);
      expect(s.events.at(-1)!.text).toContain('Spearmen: +100% against Horsemen.');
    }
  });
  it('off, or with Strength battles, or without the Starter tree: no trace', () => {
    for (const s of [game(), game({ diceClassBonus: true, health: true, civCombat: true })]) {
      expect(s.settings.mechanics?.diceClassBonus ?? false).toBe(false);
      const r = { value: 3 };
      expect(diceVs(s, r, unit(s, 'Spearmen').id, unit(s, 'Horsemen').id)).toBe('');
      expect(r.value).toBe(3);
      expect(s.events.find(e => e.kind === 'world')!.text).not.toContain('class bonuses with dice');
    }
    expect(civUnitText(game(), unit(game(), 'Spearmen'))).toEqual([]);
    expect(resolveSetup({ seed: 3, mechanics: { diceClassBonus: true } }).mechanics.diceClassBonus).toBe(false);
  });
});
