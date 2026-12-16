// Unit portraits and Event pages (start menu looks): Off leaves the cards and the end of a match as they were; On draws
// a portrait for every unit (in its school's style with the Schools) and writes a page for each great moment, once.
import { describe, expect, it, afterEach } from 'vitest';
import { createGame } from '../src/gen/game';
import { viewFor, type PlayerView } from '../src/core/view';
import type { GameEvent, Mechanics } from '../src/core/types';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import { looks } from '../src/client/looks';
import { unitCard } from '../src/client/cards';
import { unitPortrait } from '../src/client/unitArt';
import { pagesOf, pagesSection, writePages } from '../src/client/eventPages';

const two = [{ isAI: true }, { isAI: true }];
const schools = PRESETS.find(p => p.id === 'schools')!;
const schoolGame = (seed: number) => createGame({ seed, players: two, prebuilt: presetTree(schools), mechanics: { ...(presetMechanics(schools) as unknown as Partial<Mechanics>), settlerStart: false }, mapSize: 0.6 });
afterEach(() => { looks.unitPortraits = 'off'; looks.eventPages = 'off'; });

describe('Unit portraits', () => {
  it('Off: a unit card shows its seal alone, as before', () => {
    const v = viewFor(createGame({ seed: 5, players: two }), 0);
    const id = Object.keys(v.unitTypes)[0];
    expect(unitCard(v, id)).not.toContain('unit-portrait');
  });
  it('On: every unit type has a portrait in its realm colour, its seal kept small on the card', () => {
    looks.unitPortraits = 'on';
    const v = viewFor(createGame({ seed: 5, players: two }), 0);
    for (const id of Object.keys(v.unitTypes)) {
      const svg = unitPortrait(v, id, '#123456');
      expect(svg).toMatch(/^<svg class="unit-portrait/);
      expect(svg).toContain('--up-tint:#123456');
      expect(svg).not.toMatch(/undefined|NaN/);
    }
    const id = Object.keys(v.unitTypes)[0];
    expect(unitCard(v, id)).toContain('up-seal');
  });
  it('the Schools\' units wear their school\'s style; the generated game\'s units wear none', () => {
    const s = viewFor(schoolGame(18), 0), any = Object.values(s.unitTypes)[0];
    // the Schools' units as the view tells them once known: each with its school's emblem
    const known = { ...s, unitTypes: { ...s.unitTypes, sk: { ...any, id: 'sk', name: 'Skeleton', icon: 'skeleton' as const }, cr: { ...any, id: 'cr', name: 'Crusader', icon: 'crusader' as const }, bo: { ...any, id: 'bo', name: 'Wild Boar', icon: 'boar' as const }, pr: { ...any, id: 'pr', name: 'Priest', icon: undefined } } };
    expect(unitPortrait(known, 'sk', '#000')).toContain('st-death');
    expect(unitPortrait(known, 'cr', '#000')).toContain('st-holy');
    expect(unitPortrait(known, 'bo', '#000')).toContain('st-nature');
    expect(unitPortrait(known, 'pr', '#000')).toContain('st-holy');
    const v = viewFor(createGame({ seed: 5, players: two }), 0);
    for (const id of Object.keys(v.unitTypes)) if (!v.unitTypes[id].icon) expect(unitPortrait(v, id, '#000')).not.toMatch(/st-(holy|death|nature)/);
  });
  it('the same unit always gets the same portrait', () => {
    const v = viewFor(createGame({ seed: 5, players: two }), 0), id = Object.keys(v.unitTypes)[0];
    expect(unitPortrait(v, id, '#000')).toBe(unitPortrait(viewFor(createGame({ seed: 5, players: two }), 0), id, '#000'));
  });
});

describe('Event pages', () => {
  const withEvents = (v: PlayerView, events: GameEvent[]): PlayerView => ({ ...v, events });
  it('Off: nothing is written, and the victory screen has no pages', () => {
    const v = viewFor(createGame({ seed: 7, players: two }), 0);
    expect(writePages(v)).toEqual([]);
    expect(pagesSection(v)).toBe('');
  });
  it('On: the first city, a first battle with a rival and a wonder each get one page, kept for the end', () => {
    looks.eventPages = 'on';
    const v = viewFor(createGame({ seed: 7, players: two }), 0);
    const first = writePages(v);
    expect(first.map(p => p.kind)).toEqual(['founding']);
    expect(first[0].title).toContain(v.cities.find(c => c.mine)!.name);
    const rival = v.players[1];
    const fight: GameEvent = { kind: 'combat', turn: 3, players: [0, 1], text: 'A fight.' };
    const wonder: GameEvent = { kind: 'building', turn: 4, players: [], text: `${rival.name} raised a wonder: Bell of Ages, in Somewhere.` };
    const later = { ...v, turn: 4 };
    expect(writePages(withEvents(later, [fight, wonder])).map(p => p.kind)).toEqual(['war', 'wonder']);
    // seen again (the same turn, or another fight with the same rival): nothing new
    expect(writePages(withEvents(later, [fight, { ...fight, turn: 5 }, wonder]))).toEqual([]);
    expect(pagesOf(v).map(p => p.kind)).toEqual(['founding', 'war', 'wonder']);
    expect(pagesSection(v)).toContain('War with');
  });
  it('a fight with the Wilds\' monsters is no war', () => {
    looks.eventPages = 'on';
    const v = viewFor(createGame({ seed: 8, players: two }), 0);
    const wild = v.players.find(p => p.name === 'the Wilds');
    writePages(v);
    if (wild) expect(writePages(withEvents(v, [{ kind: 'combat', turn: 2, players: [0, wild.id], text: 'Monsters.' }]))).toEqual([]);
  });
});
