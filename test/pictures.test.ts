// The pictures to pick in the version editor: all there, well formed, and only a look.
import { describe, expect, it } from 'vitest';
import { viewFor } from '../src/core/view';
import { createGame } from '../src/gen/game';
import { addSpell, addUnit, copyMode, versionOptions } from '../src/gen/version';
import { parseCustomSet } from '../src/gen/custom';
import { mirror, oval } from '../src/client/figureTools';
import { MORE_BUILDINGS, MORE_BUILDING_NAMES } from '../src/client/moreBuildings';
import { MORE_FIGURES, MORE_FIGURE_NAMES } from '../src/client/moreFigures';
import { SPELL_SIGNS } from '../src/client/spellSigns';
import { BUILDING_FIGURES, buildingPicture } from '../src/client/buildingArt';
import { UNIT_ICONS } from '../src/core/unitIcons';
import { HAND_HELD, PICTURES, PICTURE_LIST } from '../src/client/pictures';
import { dye, painted } from '../src/client/pictures/paint';
import { BUILDINGS } from '../src/client/pictures/buildings';
import { BUILDING_GROUPS, CITY } from '../src/client/pictures/city';
import { TOKEN_FIGURES, unitToken } from '../src/client/tokens';

describe('pictures for the version editor', () => {
  it('has a hundred new ones, each with a name of its own and a clean drawing', () => {
    const drawn = [...Object.values(MORE_FIGURES), ...Object.values(SPELL_SIGNS).map(s => s.layers)];
    expect(drawn.length + Object.keys(MORE_BUILDINGS).length).toBe(100);
    for (const names of [Object.values(MORE_FIGURE_NAMES), Object.values(SPELL_SIGNS).map(s => s.name), Object.values(BUILDING_FIGURES)]) expect(new Set(names).size).toBe(names.length);
    for (const ls of drawn) { expect(ls.length).toBeGreaterThan(0); for (const l of ls) { expect(l.d).toMatch(/^M/); expect(l.d).not.toMatch(/NaN|undefined|Infinity/); } }
    expect(Object.keys(MORE_BUILDING_NAMES).sort()).toEqual(Object.keys(MORE_BUILDINGS).sort());
  });
  it('has eight hundred more on the shelf, each clean, with an id and a name nobody else has', () => {
    const ids = Object.keys(PICTURES);
    expect(ids.length + Object.keys(BUILDINGS).length).toBe(800);
    for (const id of ids) {
      expect(id in UNIT_ICONS || id in MORE_FIGURES || id in SPELL_SIGNS, id).toBe(false);
      expect(PICTURES[id].length, id).toBeGreaterThan(0);
      for (const l of PICTURES[id]) { expect(l.d, id).toMatch(/^M/); expect(l.d, id).not.toMatch(/NaN|undefined|Infinity/); }
    }
    const drawn = ids.map(id => JSON.stringify(PICTURES[id]));
    expect(new Set(drawn).size).toBe(drawn.length);
    expect(PICTURE_LIST.map(x => x.id)).toEqual(ids);
    expect(new Set(PICTURE_LIST.map(x => x.label)).size).toBe(ids.length);
    expect(HAND_HELD.filter(id => !(id in PICTURES))).toEqual([]);
    for (const d of Object.values(BUILDINGS)) expect(d).not.toMatch(/NaN|undefined/);
  });
  it('has fifteen hundred more buildings, each its own, and every building drawing in one group of the picker', () => {
    const ids = Object.keys(CITY), all = Object.keys(BUILDING_FIGURES);
    expect(ids).toHaveLength(1500);
    expect(ids.filter(id => id in BUILDINGS || id in MORE_BUILDINGS)).toEqual([]);
    expect(new Set(Object.values(CITY)).size).toBe(1500);
    for (const id of ids) { expect(CITY[id], id).toMatch(/^<(path|circle|g) /); expect(CITY[id], id).not.toMatch(/NaN|undefined|Infinity/); }
    expect(BUILDING_GROUPS.map(([id]) => id).sort()).toEqual(all.sort());
    expect(new Set(Object.values(BUILDING_FIGURES)).size).toBe(all.length);
  });
  it('has a colour for every shape, so a build picture is never a black shape', () => {
    for (const { id } of PICTURE_LIST) {
      expect(PICTURES[id].filter(l => !l.paper && !l.m), id).toEqual([]);
      const svg = painted(PICTURES[id]);
      expect(svg, id).not.toMatch(/undefined|NaN/);
      expect(svg.replace(/fill="var\(--ink\)"/g, ''), id).toMatch(/fill="(#|var)/);
    }
    expect(() => dye({ a: [[{ d: 'M0 0Z' }]] }, 'a st 3go')).toThrow('a: no shape 3');
    expect(painted([{ d: 'M0 0Z', m: 'st' }, { d: 'M1 1Z', m: 'go', back: true }]).indexOf('M1 1Z')).toBeLessThan(5 + painted([{ d: 'M1 1Z', m: 'go' }]).indexOf('M1 1Z'));
  });
  it('replaces no figure the game had', () => {
    expect(Object.keys(TOKEN_FIGURES)).toHaveLength(750 + 50 + 16);
    expect(mirror('M1 2H5V3Z').replace(/\s+/g, ' ')).toBe('M 23 2H 19V 3Z');
    expect(mirror(oval(5, 5, 2)).replace(/\s+/g, ' ')).toContain('a 2 2 0 1 1 -4 0');
  });
  it('keeps what was picked in a file, and shows it in a match', () => {
    const set = copyMode('schoolspells', 'Pictures'), u = addUnit(set, 'Corsair'), sp = addSpell(set, 'Tide', set.trees![0].id), b = Object.values(set.content.buildings).find(x => x.basic)!;
    u.figure = 'kraken'; sp.sign = 'wave'; b.figure = 'pagoda';
    const again = parseCustomSet(JSON.parse(JSON.stringify(set)));
    if (typeof again === 'string') throw new Error(again);
    const s = createGame(versionOptions(again, 3, [{ name: 'A', isAI: false }, { name: 'B', isAI: true }])), v = viewFor(s, 0);
    expect(v.buildings[b.id].figure).toBe('pagoda');
    expect(buildingPicture(v, b.id)).toContain('bp-pagoda');
    expect(v.spellSchools!.flatMap(x => x.spells).find(x => x.id === sp.id)!.sign).toBe('wave');
    expect(unitToken({ ...u, cls: 'melee', canFound: false }).layers).toBe(MORE_FIGURES.kraken);
  });
  it('leaves the pictures of the game\'s own modes alone', () => {
    const s = createGame(versionOptions(copyMode('schoolspells', 'Plain'), 3, [{ name: 'A', isAI: false }, { name: 'B', isAI: true }])), v = viewFor(s, 0);
    expect(JSON.stringify(v)).not.toMatch(/"figure":|"sign":/);
  });
});
