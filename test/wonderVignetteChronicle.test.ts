// Wonder illustrations, Knowledge vignettes and the Chronicle (start menu looks): Off leaves the cards, the map and the
// news as they were; On draws an engraving for your wonders, a picture for every discovery in its tree's style, and keeps
// an illuminated history of the match.
import { afterEach, describe, expect, it } from 'vitest';
import { createGame } from '../src/gen/game';
import { viewFor, type PlayerView } from '../src/core/view';
import type { GameEvent, Mechanics } from '../src/core/types';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import { looks } from '../src/client/looks';
import { knowledgeCard } from '../src/client/cards';
import { freshPlates, monumentOf, wonderCities, wonderEngraving, type Monument } from '../src/client/wonderArt';
import { emblemOf, knowledgeVignette, styleOfTree } from '../src/client/vignettes';
import { chronicleHTML, chronicleOf, recordChronicle } from '../src/client/chronicle';

const two = [{ isAI: true }, { isAI: true }];
const schools = PRESETS.find(p => p.id === 'schools')!;
const schoolGame = (seed: number) => createGame({ seed, players: two, prebuilt: presetTree(schools), mechanics: { ...(presetMechanics(schools) as unknown as Partial<Mechanics>), settlerStart: false }, mapSize: 0.6 });
const withEvents = (v: PlayerView, events: GameEvent[], turn = v.turn): PlayerView => ({ ...v, turn, events });
afterEach(() => { looks.wonderArt = 'off'; looks.vignettes = 'off'; looks.chronicle = 'off'; });

describe('Wonder illustrations', () => {
  const raised = (v: PlayerView, realm: string, name: string, turn = 5): GameEvent => ({ kind: 'building', turn, players: [], text: `${realm} raised a wonder: ${name}, in Somewhere.` });
  it('Off: no plate and no mark', () => {
    const v = viewFor(createGame({ seed: 11, players: two }), 0);
    expect(freshPlates(withEvents(v, [raised(v, v.players[0].name, 'Great Lighthouse')]))).toEqual([]);
  });
  it('On: your own wonder gets its plate once; a rival\'s does not', () => {
    looks.wonderArt = 'on';
    const v = viewFor(createGame({ seed: 12, players: two }), 0);
    const mine = raised(v, v.players[0].name, 'Colossus of the Tides'), theirs = raised(v, v.players[1].name, 'Hanging Gardens');
    expect(freshPlates(withEvents(v, [mine, theirs])).map(w => w.name)).toEqual(['Colossus of the Tides']);
    expect(freshPlates(withEvents(v, [mine, theirs], v.turn + 1))).toEqual([]);
  });
  it('the name picks the monument, and every monument draws cleanly', () => {
    const cases: [string, Monument][] = [['Great Lighthouse', 'tower'], ['Colossus', 'colossus'], ['Pyramids', 'pyramid'], ['Hagia Sophia', 'cathedral'], ['Temple of Artemis', 'temple'], ['Great Wall', 'wall'], ['Hanging Gardens', 'gardens'], ['Great Library', 'observatory'], ['Forbidden Palace', 'palace'], ['Stonehenge', 'stones']];
    for (const [n, m] of cases) expect(monumentOf(n)).toBe(m);
    for (const n of ['Great Lighthouse', 'Colossus', 'Pyramids', 'Hagia Sophia', 'Temple of Artemis', 'Great Wall', 'Hanging Gardens', 'Great Library', 'Forbidden Palace', 'Rope Bridge', 'Cleopatra\'s Needle', 'Stonehenge', 'Bell of Ages', 'Ember Moth Mystery']) {
      const svg = wonderEngraving(n, '#123456');
      expect(svg).toMatch(/^<svg class="wonder-engraving/);
      expect(svg).not.toMatch(/undefined|NaN/);
      expect(svg).toBe(wonderEngraving(n, '#123456'));
    }
  });
  it('a city holding a wonder is marked; one without is not', () => {
    const v = viewFor(createGame({ seed: 13, players: two }), 0);
    const city = v.cities.find(c => c.mine)!;
    const wid = 'wx';
    const anyB = Object.values(v.buildings)[0];
    const withWonder: PlayerView = { ...v, buildings: { ...v.buildings, [wid]: { ...anyB, id: wid, name: 'Bell of Ages', wonder: true } }, cities: v.cities.map(c => c.id === city.id ? { ...c, buildings: [...c.buildings, wid] } : c) };
    expect(wonderCities(v)).toEqual([]);
    expect(wonderCities(withWonder).map(m => m.tile)).toEqual([city.tile]);
  });
});

describe('Knowledge vignettes', () => {
  it('Off: a discovery\'s card has no picture', () => {
    const g = createGame({ seed: 21, players: two });
    const v = viewFor(g, 0);
    const k = v.knowledge[0];
    if (k) expect(knowledgeCard(v, k.id)).not.toContain('kv-card');
  });
  it('On: every discovery of a match draws a vignette in its tree\'s style', () => {
    looks.vignettes = 'on';
    const s = viewFor(schoolGame(22), 0);
    const atlas = [...(s.atlas ?? []), ...s.lanes.flatMap(l => (l.atlas ?? []).map(n => ({ ...n, lane: l.id })))];
    expect(atlas.length).toBeGreaterThan(0);
    for (const n of atlas) {
      const lane = 'lane' in n ? String(n.lane) : 'knowledge';
      const svg = knowledgeVignette(n.name, n.kind, lane);
      expect(svg).toContain(`st-${styleOfTree(lane)}`);
      expect(svg).not.toMatch(/undefined|NaN/);
    }
    expect(knowledgeVignette('Bone Lore', 'bonus', 'death')).toContain('kv-crow');
    expect(knowledgeVignette('Prayer', 'bonus', 'holy')).toContain('kv-halo');
    expect(knowledgeVignette('Moonwell', 'building', 'nature')).toContain('kv-wood');
    expect(knowledgeVignette('Anything', 'unit', 's1', '#aa3355')).toContain('#aa3355');
  });
  it('names pick their emblem; the same discovery always gets the same picture', () => {
    expect(emblemOf('Sailing', 'tech')).toBe('ship');
    expect(emblemOf('Bronze Working', 'tech')).toBe('sword');
    expect(emblemOf('Alchemy', 'bonus')).toBe('flask');
    expect(knowledgeVignette('Ember Moth', 'resource')).toBe(knowledgeVignette('Ember Moth', 'resource'));
  });
});

describe('Chronicle', () => {
  it('Off: nothing is kept', () => {
    const v = viewFor(createGame({ seed: 31, players: two }), 0);
    expect(recordChronicle(v)).toBe(0);
    expect(chronicleOf(v)).toEqual([]);
  });
  it('On: each turn\'s news is written once, in books of ten years', () => {
    looks.chronicle = 'on';
    const v = viewFor(createGame({ seed: 32, players: two }), 0);
    const a: GameEvent = { kind: 'city', turn: 2, players: [], text: 'Someone founded Ashford.' };
    const b: GameEvent = { kind: 'combat', turn: 12, players: [0, 1], text: 'A fight at the ford.' };
    const noise: GameEvent = { kind: 'stalled', turn: 12, players: [0], text: 'Nothing to ponder.' };
    expect(recordChronicle(withEvents(v, [a], 2))).toBe(1);
    expect(recordChronicle(withEvents(v, [a], 2))).toBe(0);
    expect(recordChronicle(withEvents(v, [b, noise], 12))).toBe(1);
    const html = chronicleHTML(v);
    expect(html).toContain('Book I<');
    expect(html).toContain('Book II<');
    expect(html).toContain('The 12th year');
    expect(html).not.toContain('Nothing to ponder');
  });
  it('a wonder in the chronicle carries its engraving only with Wonder illustrations on', () => {
    looks.chronicle = 'on';
    const v = viewFor(createGame({ seed: 33, players: two }), 0);
    recordChronicle(withEvents(v, [{ kind: 'building', turn: 3, players: [], text: `${v.players[1].name} raised a wonder: Great Lighthouse, in Port.` }], 3));
    expect(chronicleHTML(v)).not.toContain('wonder-engraving');
    looks.wonderArt = 'on';
    expect(chronicleHTML(v)).toContain('wonder-engraving');
  });
});
