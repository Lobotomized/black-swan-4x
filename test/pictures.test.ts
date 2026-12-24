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
import { TOKEN_FIGURES, unitToken } from '../src/client/tokens';

describe('pictures for the version editor', () => {
  it('has a hundred new ones, each with a name of its own and a clean drawing', () => {
    const drawn = [...Object.values(MORE_FIGURES), ...Object.values(SPELL_SIGNS).map(s => s.layers)];
    expect(drawn.length + Object.keys(MORE_BUILDINGS).length).toBe(100);
    for (const names of [Object.values(MORE_FIGURE_NAMES), Object.values(SPELL_SIGNS).map(s => s.name), Object.values(BUILDING_FIGURES)]) expect(new Set(names).size).toBe(names.length);
    for (const ls of drawn) { expect(ls.length).toBeGreaterThan(0); for (const l of ls) { expect(l.d).toMatch(/^M/); expect(l.d).not.toMatch(/NaN|undefined|Infinity/); } }
    expect(Object.keys(MORE_BUILDING_NAMES).sort()).toEqual(Object.keys(MORE_BUILDINGS).sort());
  });
  it('replaces no figure the game had', () => {
    expect(Object.keys(TOKEN_FIGURES)).toHaveLength(50 + 16);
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
