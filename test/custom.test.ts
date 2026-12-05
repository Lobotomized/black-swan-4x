// Custom content sets (the editor): a match made with a set uses its content and its rules; without one, nothing changes.
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/gen/game';
import { checkCustomSet, newCustomSet, parseCustomSet, trialRun, effectText } from '../src/gen/custom';
import { decideOrders } from '../src/ai/ai';

const players = [{ isAI: true }, { isAI: true }];

describe('custom content sets', () => {
  it('a generated set is clean and survives a JSON round trip', () => {
    const set = newCustomSet('Test', 77, { depth: 3, breadth: 1 }, { spells: true });
    expect(checkCustomSet(set).broken).toEqual([]);
    const back = parseCustomSet(JSON.parse(JSON.stringify(set)));
    expect(typeof back).toBe('object');
    expect((back as typeof set).content.units).toEqual(set.content.units);
    expect(typeof parseCustomSet({ hello: 1 })).toBe('string');
  });
  it('a match uses the set: its edited units, its tree, and its rules over the menu toggles', () => {
    const set = newCustomSet('Sixes', 5, { depth: 3, breadth: 1 }, { fog: false, spells: true });
    const u = Object.values(set.content.units).find(x => x.tier === 1)!;
    u.name = 'Hand-made Spear';
    u.attack = [{ value: 6 }, { value: 6 }];
    const s = createGame({ seed: 123, players, custom: set, mechanics: { fog: true, spells: false }, prebuilt: 'even' });
    expect(s.content.units[u.id].name).toBe('Hand-made Spear');
    expect(s.content.units[u.id].attack).toEqual([{ value: 6 }, { value: 6 }]);
    expect(s.settings.mechanics!.fog).toBe(false);
    expect(s.settings.mechanics!.spells).toBe(true);
    expect(s.settings.custom).toBe('Sixes');
    expect(s.settings.prebuilt).toBeUndefined();
    expect(s.events[0].text).toContain('custom set Sixes');
    // the set itself is not changed by playing
    expect(set.content.units[u.id].attack.length).toBe(2);
  });
  it('without a set, matches are made as before', () => {
    const a = createGame({ seed: 321, players }), b = createGame({ seed: 321, players, custom: undefined });
    expect(b.content).toEqual(a.content);
    expect(a.settings.custom).toBeUndefined();
  });
  it('the check finds what points at nothing, and the grammar problems', () => {
    const set = newCustomSet('Broken', 9, { depth: 3, breadth: 1 });
    const k = Object.values(set.content.knowledge).find(x => x.unlocks.unit)!;
    k.unlocks.unit = 'nobody';
    const u = Object.values(set.content.units).find(x => x.tier === 1)!;
    u.attack[0].effect = 'e_missing';
    const e = Object.values(set.content.effects)[0];
    e.chance = 5;
    const c = checkCustomSet(set);
    expect(c.broken.some(x => x.includes('nobody'))).toBe(true);
    expect(c.broken.some(x => x.includes('e_missing'))).toBe(true);
    expect(c.warnings.length).toBeGreaterThan(0);
  });
  it('a trial run plays AI turns with the set; effect text is rewritten from the grammar', () => {
    const set = newCustomSet('Trial', 11, { depth: 3, breadth: 1 }, { sequential: true, health: true });
    const r = trialRun(set, 12, s => createGame({ seed: 4, players, custom: s }), decideOrders);
    expect(r.ok).toBe(true);
    const e = Object.values(set.content.effects).find(x => x.trigger !== 'passive')!;
    expect(effectText(set.content, e)).toBe(e.text);
  });
});
