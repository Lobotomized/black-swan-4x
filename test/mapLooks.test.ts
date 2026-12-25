import { describe, expect, it } from 'vitest';
import { MAP_LOOK_IDS, MAP_LOOKS, mapLookOn } from '../src/client/mapLooks';
import { frameSites, FRAME_BOTTOM, mapName } from '../src/client/mapFrame';
import { legendEntries, legendEntryAt, legendNote, legendSides, legendSites } from '../src/client/mapLegend';
import { SCHOOL_RING, TOKEN_FIGURES, tokenFigureId, unitToken } from '../src/client/tokens';
import { atlasAmount, sketchAmount } from '../src/client/zoomDetail';
import { Grid, GRID_SHAPES } from '../src/core/grid';
import { PRESETS } from '../src/core/presets';
import { UNIT_ICONS } from '../src/core/unitIcons';
import { viewFor } from '../src/core/view';
import { createGame } from '../src/gen/game';

describe('Map pieces and frame looks', () => {
  it('Off and On stay as chosen; Random is fixed by the match seed, gives both, and rolls each look on its own', () => {
    for (const id of MAP_LOOK_IDS) {
      expect(mapLookOn(id, 5, 'off')).toBe(false);
      expect(mapLookOn(id, 5, 'on')).toBe(true);
      const seen = new Set<boolean>();
      for (let seed = 0; seed < 40; seed++) { expect(mapLookOn(id, seed, 'random')).toBe(mapLookOn(id, seed, 'random')); seen.add(mapLookOn(id, seed, 'random')); }
      expect(seen).toEqual(new Set([true, false]));
    }
    const rolls = MAP_LOOK_IDS.map(id => Array.from({ length: 40 }, (_, s) => mapLookOn(id, s, 'random')).join());
    expect(new Set(rolls).size).toBe(MAP_LOOK_IDS.length);
    expect(new Set(MAP_LOOKS.map(l => l.salt)).size).toBe(MAP_LOOKS.length);
  });

  it('the Holy, Death and Nature mode turns every one of these looks on; no other mode names one', () => {
    for (const p of PRESETS) for (const id of MAP_LOOK_IDS) expect(p.looks?.[id], `${p.id} ${id}`).toBe(['schools', 'schoolspells', 'schooldynasty'].includes(p.id) ? 'on' : undefined);
  });

  it('every unit gets a token: school units keep their emblem and get their school ring, the rest a figure', () => {
    for (const mech of [{}, { schoolTrees: true, openTree: true, science: true }, { monstersLand: true, monstersWater: true, civUnits: true, openTree: true, science: true }]) {
      const s = createGame({ seed: 4, players: [{ isAI: true }, { isAI: true }], mechanics: mech });
      const v = viewFor(s, 0);
      for (const t of Object.values(v.unitTypes)) {
        const id = tokenFigureId(t);
        expect(id in TOKEN_FIGURES || id in UNIT_ICONS, `${t.name} -> ${id}`).toBe(true);
        const tok = unitToken(t);
        expect(tok.layers.length).toBeGreaterThan(0);
        if (t.icon) { expect(id).toBe(t.icon); expect(tok.school).toBe(SCHOOL_RING[UNIT_ICONS[t.icon].family]); }
        else expect(tok.school).toBeUndefined();
        if (t.canFound) expect(id).toBe('house');
      }
    }
    expect(tokenFigureId({ name: 'Recurve Archers', cls: 'ranged', canFound: false, sigil: 1 })).toBe('bow');
    expect(tokenFigureId({ name: 'Mailed Riders', cls: 'mounted', canFound: false, sigil: 1 })).toBe('horse');
    expect(tokenFigureId({ name: 'Oar Galleys', cls: 'naval', canFound: false, sigil: 1 })).toBe('ship');
    expect(tokenFigureId({ name: 'Ashen Warden', cls: 'melee', canFound: false, sigil: 1 })).toBe('sword');
  });

  it('the frame fits every tile shape: the rose and the cartouche under the map, serpents only in open water seen, the same each time', () => {
    for (const shape of GRID_SHAPES) {
      for (const fog of [false, true]) {
        const s = createGame({ seed: 12, shape, players: [{ isAI: false }, { isAI: true }], mechanics: { fog } });
        const v = viewFor(s, 0), g = new Grid(v.grid), f = frameSites(g, v), b = g.planeBounds();
        expect(f.box.x0).toBeLessThan(0); expect(f.box.y0).toBeLessThan(0);
        // the rose (with its N) and the cartouche sit below every tile, so they never hide the map
        const tilesEnd = Math.max(...Array.from({ length: g.size }, (_, i) => Math.max(...g.polygon(i).map(p => p.y))));
        expect(f.rose.at.y - f.rose.r * 1.25).toBeGreaterThan(tilesEnd); expect(f.rose.at.x - f.rose.r).toBeGreaterThan(f.cartouche.at.x + f.cartouche.w / 2);
        expect(f.cartouche.at.y - f.cartouche.h / 2).toBeGreaterThan(tilesEnd);
        expect(f.cartouche.at.y).toBeGreaterThan(b.h);
        for (const sp of f.serpents) {
          expect(v.terrain[sp.tile]).toBe('water');
          for (const n of g.within(sp.tile, 2)) expect(v.terrain[n] === 'water' || v.terrain[n] === null).toBe(true);
        }
        expect(frameSites(g, v)).toEqual(f);
      }
    }
    expect(mapName(3)).toBe(mapName(3));
    expect(new Set(Array.from({ length: 20 }, (_, i) => mapName(i))).size).toBeGreaterThan(10);
  });

  it('the legend sits outside every tile, clear of the rose and cartouche, and lists what the match has', () => {
    for (const shape of GRID_SHAPES) {
      for (const mechanics of [{}, { food: true, schoolTrees: true, openTree: true, science: true }, { twoWorlds: true }]) {
        const s = createGame({ seed: 12, shape, players: [{ isAI: false }, { isAI: true }], mechanics });
        const v = viewFor(s, 0), g = new Grid(v.grid), f = frameSites(g, v);
        const tiles = Array.from({ length: g.size }, (_, i) => g.polygon(i)).flat();
        for (const side of legendSides(g)) {
          for (const bottom of [0, FRAME_BOTTOM]) {
            const L = legendSites(g, v, side, bottom);
            for (const p of tiles) expect(p.x > L.x && p.x < L.x + L.w && p.y > L.y && p.y < L.y + L.h, `${shape} ${side}`).toBe(false);
            if (bottom) for (const piece of [{ x: f.rose.at.x, y: f.rose.at.y + f.rose.r }, { x: f.cartouche.at.x, y: f.cartouche.at.y + f.cartouche.h / 2 }])
              expect(side === 'right' ? L.x > f.box.x1 : L.y > piece.y, `${shape} ${side}`).toBe(true);
          }
        }
        if (g.planes > 1) expect(legendSides(g)).toEqual(['below']);
        const labels = legendEntries(v).map(e => e.label);
        expect(labels.slice(0, 6)).toEqual(['Plains', 'Forest', 'Hills', 'Mountains', 'Desert', 'Water']);
        expect(labels.includes('Food (in water)')).toBe(!!v.mechanics.food);
      }
    }
  });

  it('the legend says what each entry does, from the rules in play, and finds the entry under a point', () => {
    for (const terrainDefense of [false, true]) {
      const s = createGame({ seed: 12, players: [{ isAI: false }, { isAI: true }], mechanics: { food: true, terrainDefense, population: true } });
      const v = viewFor(s, 0), g = new Grid(v.grid), L = legendSites(g, v, 'right', 0);
      for (const e of L.entries) expect(legendNote(v, e).length, e.label).toBeGreaterThan(0);
      const hills = L.entries.find(e => e.label === 'Hills')!, water = L.entries.find(e => e.label === 'Water')!;
      expect(legendNote(v, hills).some(l => l.includes('25% stronger'))).toBe(terrainDefense);
      expect(legendNote(v, water).join(' ')).toContain('Only ships');
      expect(legendNote(v, L.entries.find(e => e.label === 'Food (in water)')!).join(' ')).toContain(`+${v.foodPerDeposit}`);
      // the middle of each entry's row finds that entry; the head and the outside find none
      const rows = Math.ceil(L.entries.length / L.cols);
      L.entries.forEach((e, k) => expect(legendEntryAt(L, { x: L.x + 0.22 + Math.floor(k / rows) * 2.7 + 1, y: L.y + 0.22 + 0.66 + (k % rows) * 0.7 + 0.35 })).toBe(e));
      expect(legendEntryAt(L, { x: L.x + 1, y: L.y + 0.3 })).toBeNull();
      expect(legendEntryAt(L, { x: L.x - 1, y: L.y + 2 })).toBeNull();
    }
  });

  it('zoom detail: atlas only zoomed out, pencil only zoomed in, never both', () => {
    for (let sc = 12; sc <= 160; sc += 2) {
      expect(atlasAmount(sc) * sketchAmount(sc)).toBe(0);
      expect(atlasAmount(sc)).toBeGreaterThanOrEqual(0); expect(sketchAmount(sc)).toBeLessThanOrEqual(1);
    }
    expect(atlasAmount(12)).toBe(1); expect(atlasAmount(40)).toBe(0);
    expect(sketchAmount(40)).toBe(0); expect(sketchAmount(160)).toBe(1);
  });
});
