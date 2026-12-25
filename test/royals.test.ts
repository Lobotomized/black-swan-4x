// The fifty kings and fifty queens of the Dynasties mode: a face for each name, drawn at five ages.
import { describe, expect, it } from 'vitest';
import { agePicture, royalPortrait } from '../src/client/royalArt';
import { KINGS, QUEENS } from '../src/client/royals';
import { rulerPortrait, rulerPortraitAt } from '../src/client/rulerArt';
import { DYNASTY_NAMES } from '../src/core/engine';

/** (each drawing has clip ids of its own) */
const plain = (svg: string) => svg.replace(/ry\d+f?/g, 'id');

describe('kings and queens', () => {
  it('are fifty and fifty, one for each name the game gives', () => {
    expect(KINGS.map(k => k.name)).toEqual(DYNASTY_NAMES.m); expect(QUEENS.map(q => q.name)).toEqual(DYNASTY_NAMES.f);
    for (const l of [KINGS, QUEENS]) expect(new Set(l.map(x => x.name)).size).toBe(50);
  });
  it('make 500 different, whole pictures', () => {
    const all = (['m', 'f'] as const).flatMap(s => Array.from({ length: 50 }, (_, i) => [0, 1, 2, 3, 4].map(a => plain(royalPortrait(s, i, a, { rank: 'ruler' }))))).flat();
    expect(new Set(all).size).toBe(500);
    for (const svg of all) expect(svg).not.toMatch(/NaN|undefined|NECK/);
  });
  it('are picked by name and age, and a child has no beard', () => {
    expect([5, 13, 14, 24, 25, 39, 40, 55, 56, 90].map(agePicture)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
    const sit = { name: 'Freya', house: 'Oakhaven', age: 30, stats: [1, 2, 3, 4, 5, 6, 7], sex: 'f' as const, rank: 'heir' as const };
    expect(plain(rulerPortrait(sit))).toBe(plain(royalPortrait('f', DYNASTY_NAMES.f.indexOf('Freya'), 2, { rank: 'heir' })));
    expect(plain(rulerPortrait({ ...sit, house: 'Morvane', age: 39 }))).toBe(plain(rulerPortrait(sit)));
    expect(rulerPortraitAt(sit, 1, 2, 50)).toContain('viewBox="0 0 100 120"');
  });
});
