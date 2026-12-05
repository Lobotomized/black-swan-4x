// The grammar never gives a foe a gift, nor curses your own: an ability is never net bad for its owner.
import { describe, expect, it } from 'vitest';
import { generateContent } from '../src/gen/content';
import { HELPS, HURTS, validateEffect } from '../src/gen/effects';
import { DEFAULT_MECHANICS, MECHANIC_IDS } from '../src/core/types';

const everything = Object.fromEntries(MECHANIC_IDS.map(k => [k, true]));

describe('no ability works against its owner', () => {
  it('nothing that strengthens a unit aims at a foe, and nothing that weakens one aims at your own', () => {
    for (const mech of [DEFAULT_MECHANICS, everything]) for (let seed = 1; seed <= 40; seed++) {
      const c = generateContent(seed, undefined, mech);
      for (const e of Object.values(c.effects)) {
        if (e.target === 'enemy') expect(HELPS, `${e.id}: ${e.text}`).not.toContain(e.action.kind);
        else expect(HURTS, `${e.id}: ${e.text}`).not.toContain(e.action.kind);
        expect(e.text).not.toMatch(/when a fight begins: the foe loses its lowest/i);
      }
      for (const s of Object.values(c.spells ?? {})) {
        const k = s.action.kind;
        if (s.target === 'foeUnit' || s.target === 'foeCity') expect(HELPS).not.toContain(k);
        else expect(HURTS).not.toContain(k);
      }
    }
  });
  it('the validator refuses a gift to the foe', () => {
    const e = { id: 'x', trigger: 'combatStart', target: 'enemy', conditions: [], chance: 1, action: { kind: 'removeLowestFace', die: 'attack' }, cost: 1, text: '', name: '' } as never;
    expect(validateEffect(e, 'unit', 'land').join(' ')).toMatch(/help the foe/);
  });
});
