import { describe, expect, it } from 'vitest';
import { LOOKS, LOOK_IDS, lookOf, looks } from '../src/client/looks';
import { PRESETS } from '../src/core/presets';

describe('Screens and effects', () => {
  it('every look starts on its first choice (Classic or Off), the game as it was', () => {
    for (const id of LOOK_IDS) { expect(looks[id]).toBe('off'); expect(LOOKS[id].choices[0].id).toBe('off'); expect(lookOf(id, 3)).toBe('off'); }
  });
  it('each offers Random, settled by the match seed among every other choice', () => {
    for (const id of LOOK_IDS) {
      const ids = LOOKS[id].choices.map(c => c.id);
      expect(ids[ids.length - 1]).toBe('random');
      const seen = new Set<string>();
      for (let seed = 0; seed < 80; seed++) { const a = lookOf(id, seed, 'random'); expect(lookOf(id, seed, 'random')).toBe(a); seen.add(a); }
      expect([...seen].sort()).toEqual(ids.filter(x => x !== 'random').sort());
      for (const c of ids.filter(x => x !== 'random')) expect(lookOf(id, 9, c)).toBe(c);
    }
  });
  it('the Holy, Death and Nature mode turns every look on', () => {
    const sc = PRESETS.find(p => p.id === 'schools')!.looks!.screens!;
    for (const id of LOOK_IDS) { expect(sc[id]).not.toBe('off'); expect(LOOKS[id].choices.some(c => c.id === sc[id])).toBe(true); }
  });
});
