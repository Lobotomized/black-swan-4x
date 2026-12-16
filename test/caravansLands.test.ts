// Caravan routes, Named lands and Ruler portraits (start menu looks): Off (the default) leaves the map and the
// Characters panel as they were; On draws the trade routes with their caravans, letters names over the lands you know,
// and gives every ruler and family member an inked portrait. Looks only: nothing here changes play.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGame } from '../src/gen/game';
import { viewFor, type PlayerView } from '../src/core/view';
import { Grid } from '../src/core/grid';
import { mapLookOn } from '../src/client/mapLooks';
import { caravanAt, caravanLines, along } from '../src/client/caravans';
import { landName, landNameAt, namedLands } from '../src/client/namedLands';
import { rulerPortrait } from '../src/client/rulerArt';
import { looks, LOOKS } from '../src/client/looks';
import { PRESETS } from '../src/core/presets';
import { ui } from '../src/client/state';
import { dynastyPanel, familyTree } from '../src/client/panels/dynasty';

vi.mock('../src/client/state', () => ({ ui: { dynastyPick: null } }));

const two = [{ isAI: true }, { isAI: true }];
afterEach(() => { looks.rulerPortraits = 'off'; });

describe('Caravan routes', () => {
  it('is Off by default and rolls on its own with Random', () => {
    expect(mapLookOn('caravans', 3, 'off')).toBe(false);
    expect(mapLookOn('caravans', 3, 'on')).toBe(true);
    const a = Array.from({ length: 40 }, (_, s) => mapLookOn('caravans', s, 'random')).join();
    const b = Array.from({ length: 40 }, (_, s) => mapLookOn('namedLands', s, 'random')).join();
    expect(a).not.toBe(b);
  });
  it('without Trade routes the view has no routes, so nothing is drawn', () => {
    const v = viewFor(createGame({ seed: 4, players: two }), 0);
    expect(v.tradeWays).toBeUndefined();
  });
  it('with Trade routes, each route runs tile by tile from city to city, and a caravan walks it there and back', () => {
    const s = createGame({ seed: 4, players: two, mechanics: { tradeRoutes: true } });
    const [a, b] = Object.values(s.cities);
    expect(a && b).toBeTruthy();
    s.routes = [{ from: a.id, to: b.id, owner: a.owner, until: s.turn + 10 }];
    const v = viewFor(s, a.owner);
    expect(v.tradeWays).toHaveLength(1);
    const w = v.tradeWays![0], g = new Grid(v.grid);
    expect(w.way[0]).toBe(a.tile);
    expect(w.way[w.way.length - 1]).toBe(b.tile);
    if (!w.sea) for (let i = 1; i < w.way.length; i++) expect(g.neighbors(w.way[i - 1])).toContain(w.way[i]);
    const [line] = caravanLines(g, v);
    expect(line.len).toBeGreaterThan(0);
    expect(along(line, 0).at).toEqual(g.center(a.tile));
    // still: halfway; moving: always on the line
    expect(caravanAt(line, 1234, true).f).toBe(0.5);
    for (let t = 0; t < 60000; t += 777) { const f = caravanAt(line, t, false).f; expect(f).toBeGreaterThanOrEqual(0); expect(f).toBeLessThanOrEqual(1); }
    // another realm's route between cities you have not both seen is not shown
    const other = viewFor(s, b.owner);
    const seenBoth = s.players[b.owner].explored[a.tile] && s.players[b.owner].explored[b.tile];
    expect(other.tradeWays!.length).toBe(seenBoth ? 1 : 0);
  });
});

describe('Named lands', () => {
  it('names come from the seed and the place: the same each time, and different across places', () => {
    expect(landName('range', 7, 40)).toBe(landName('range', 7, 40));
    const names = new Set(Array.from({ length: 30 }, (_, i) => landName('forest', 7, i)));
    expect(names.size).toBeGreaterThan(15);
    for (const k of ['range', 'hills', 'forest', 'desert', 'sea', 'lake'] as const) expect(landName(k, 1, 2)).toMatch(/^[A-Za-z][A-Za-z ]+$/);
  });
  it('only lands you know are named, each name once, and every named tile is of its kind', () => {
    const s = createGame({ seed: 11, players: two });
    const v = viewFor(s, 0), g = new Grid(v.grid);
    const lands = namedLands(g, v);
    const names = lands.map(l => l.name);
    expect(new Set(names).size).toBe(names.length);
    for (const l of lands) for (const t of l.tiles) {
      expect(v.terrain[t]).not.toBeNull();
      expect(landNameAt(lands, t)).toBe(l.name);
    }
    // with the whole map known, more lands are named, the same way on every call
    const all: PlayerView = { ...v, terrain: s.terrain.map(t => t) };
    const full = namedLands(g, all);
    expect(full.length).toBeGreaterThanOrEqual(lands.length);
    expect(full.map(l => l.name)).toEqual(namedLands(g, all).map(l => l.name));
    expect(full.some(l => l.kind === 'sea' || l.kind === 'lake')).toBe(true);
  });
});

describe('Ruler portraits', () => {
  const dynGame = () => createGame({ seed: 9, players: two, mechanics: { characters: true } });
  it('is Off by default, and the Holy, Death and Nature mode turns all three looks on', () => {
    expect(LOOKS.rulerPortraits.choices[0].id).toBe('off');
    const hdn = PRESETS.find(p => p.id === 'schools')!.looks!;
    expect(hdn.screens?.rulerPortraits).toBe('on');
    expect(hdn.caravans).toBe('on');
    expect(hdn.namedLands).toBe('on');
  });
  it('Off: the Characters panel and family tree are names and stats only, as before', () => {
    ui.view = viewFor(dynGame(), 0);
    expect(ui.view.dynasty).not.toBeNull();
    expect(dynastyPanel()).not.toContain('ruler-portrait');
    expect(familyTree(ui.view.dynasty!)).not.toContain('ruler-portrait');
  });
  it('On: the ruler, heir, family tree and rival rulers each get a portrait; the ruler is crowned', () => {
    looks.rulerPortraits = 'on';
    ui.view = viewFor(dynGame(), 0);
    const h = dynastyPanel();
    expect(h).toContain('person-card with-portrait');
    expect(h).toContain('rp-crown');
    expect(familyTree(ui.view.dynasty!)).toContain('ruler-portrait');
    if (ui.view.dynasty!.rivals.length) expect(h).toContain('rival-row');
    expect(h).not.toMatch(/NaN|undefined/);
  });
  it('a person keeps their face, ages, and the dead are faded', () => {
    const p = { name: 'Aldric', house: 'Vane', age: 30, born: 3, died: null, stats: [8, 8, 8, 8], rank: 'heir' as const };
    expect(rulerPortrait(p)).toBe(rulerPortrait(p));
    expect(rulerPortrait({ ...p, age: 75 })).not.toBe(rulerPortrait(p));
    expect(rulerPortrait({ ...p, died: 40 })).toContain('ruler-portrait dead');
    const svg = rulerPortrait(p);
    for (const mark of ['rp-mail', 'rp-book', 'rp-jewel', 'rp-chain']) expect(svg).toContain(mark);
    expect(rulerPortrait({ ...p, stats: [3, 3, 3, 3] })).not.toMatch(/rp-mail|rp-book/);
  });
});
