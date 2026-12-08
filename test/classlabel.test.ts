// A roster unit's class (Starter, Civ 5/6 armies) is written on its card and on its tree card.
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/gen/game';
import { viewFor } from '../src/core/view';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import type { Mechanics } from '../src/core/types';

const two = [{ isAI: false }, { isAI: false }];
const starter = PRESETS.find(p => p.id === 'starter')!;

describe('unit class in words', () => {
  it('Starter: the unit card and the tree card name the class', () => {
    const s = createGame({ seed: 5, players: two, prebuilt: presetTree(starter), mechanics: presetMechanics(starter) as unknown as Partial<Mechanics> });
    const v = viewFor(s, 0);
    expect(Object.values(v.unitTypes).find(t => t.name === 'Scouts')!.className).toBe('Recon');
    expect(Object.values(v.unitTypes).find(t => t.name === 'Settler')!.className).toBeUndefined();
    expect(v.atlas!.find(n => n.name === 'Horseback Riding')!.does[0]).toBe('Class: Mounted.');
    expect(v.atlas!.find(n => n.name === 'Archery')!.does[0]).toBe('Class: Ranged.');
  });
  it('generated units without a roster class get no class line', () => {
    const s = createGame({ seed: 5, players: two });
    const v = viewFor(s, 0);
    expect(Object.values(v.unitTypes).every(t => !t.className)).toBe(true);
    expect((v.atlas ?? []).some(n => n.does?.some(d => d.startsWith('Class: ')))).toBe(false);
  });
});
