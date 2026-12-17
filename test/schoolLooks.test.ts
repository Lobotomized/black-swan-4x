import { describe, expect, it } from 'vitest';
import { blessedUnits, cursed } from '../src/client/auraMarks';
import { LOOKS, lookOf } from '../src/client/looks';
import { mapLookOn } from '../src/client/mapLooks';
import { addRemain, emptyRemains, liveRemains, MAX_REMAINS, REMAIN_TURNS, remainOf } from '../src/client/remains';
import { SCENE_MS, scenePose, type Scene } from '../src/client/scenes';
import { cityDress } from '../src/client/schoolWalls';
import { BACKDROP_STYLES, backdropFor, backdropSVG } from '../src/client/treeBackdrops';
import { bodyOf, UNIT_BODIES, unitSchool } from '../src/client/unitKinds';
import { idlePose } from '../src/client/unitLife';
import { Grid } from '../src/core/grid';
import { PRESETS } from '../src/core/presets';
import { viewFor } from '../src/core/view';
import { createGame } from '../src/gen/game';
import { SCHOOL_BUILDINGS } from '../src/gen/schooltrees';

const MAP_IDS = ['livingUnits', 'islandRising', 'raisedDead', 'skyArrivals', 'blessingsCurses', 'schoolWalls', 'fittingDeaths'] as const;
const schools = () => createGame({ seed: 7, players: [{ isAI: false }, { isAI: true }], mechanics: { schoolTrees: true, openTree: true, science: true } });

describe('Schools looks: living units, scenes, blessings, school walls, fitting deaths and tree backdrops', () => {
  it('each is Off by default, rolls on its own with Random, and the Holy, Death and Nature mode turns it on', () => {
    const schoolsPreset = PRESETS.find(p => p.id === 'schools')!;
    for (const id of MAP_IDS) {
      expect(mapLookOn(id, 3, 'off')).toBe(false);
      expect(mapLookOn(id, 3, 'on')).toBe(true);
      expect(schoolsPreset.looks?.[id]).toBe('on');
    }
    expect(LOOKS.treeBackdrops.choices.map(c => c.id)).toEqual(['off', 'on', 'random']);
    expect(lookOf('treeBackdrops', 3, 'off')).toBe('off');
    expect(schoolsPreset.looks?.screens?.treeBackdrops).toBe('on');
    const rolls = MAP_IDS.map(id => Array.from({ length: 40 }, (_, s) => mapLookOn(id, s, 'random')).join());
    expect(new Set(rolls).size).toBe(MAP_IDS.length);
    expect(new Set(Array.from({ length: 40 }, (_, s) => lookOf('treeBackdrops', s, 'random')))).toEqual(new Set(['off', 'on']));
  });

  it('every Holy, Death and Nature unit has a body and a school, read from what it is', () => {
    const v = viewFor(schools(), 0);
    const want: Record<string, string> = { Faeries: 'flier', Angel: 'flier', Reaper: 'flier', Ent: 'tree', 'Giant Sea Turtle': 'swimmer', Skeleton: 'undead', 'Skeleton Archer': 'undead', 'Wild Boar': 'beast', Cerberos: 'beast', Golem: 'machine', Frigate: 'ship', 'Ghost Ship': 'ship', Crusader: 'soldier' };
    const types = Object.values(v.unitTypes);
    for (const [name, body] of Object.entries(want)) {
      const t = types.find(x => x.name === name);
      if (t) expect(bodyOf(t), name).toBe(body);
    }
    for (const t of types) expect(UNIT_BODIES).toContain(bodyOf(t));
    expect(unitSchool({ name: 'Ent' })).toBe('nature');
    expect(unitSchool({ name: 'Necromancer' })).toBe('death');
    expect(unitSchool({ name: 'Angel' })).toBe('holy');
    expect(unitSchool({ name: 'Spearman' })).toBeUndefined();
    // other rosters get bodies too, from class, domain and name
    expect(bodyOf({ name: 'Catapult', cls: 'siege', domain: 'land', tags: [] })).toBe('machine');
    expect(bodyOf({ name: 'Trireme', cls: 'naval', domain: 'water', tags: [] })).toBe('ship');
    expect(bodyOf({ name: 'Settler', cls: 'civilian', domain: 'land', tags: [] })).toBe('civilian');
  });

  it('a standing piece stirs only with motion, and holds still otherwise', () => {
    for (const body of UNIT_BODIES) {
      const a = idlePose(body, 4, 0, true), b = idlePose(body, 4, 5000, true);
      expect(a).toEqual(b);
      expect(idlePose(body, 4, 1234, false).alpha).toBe(1);
    }
    expect(idlePose('ship', 4, 1000, false, true).alpha).toBeLessThan(1);
    const moving = new Set(Array.from({ length: 20 }, (_, k) => JSON.stringify(idlePose('flier', 4, k * 137, false))));
    expect(moving.size).toBeGreaterThan(1);
  });

  it('a city that holds every school building shows them all: one wall, one middle, the rest as extras', () => {
    const st = schools();
    // every school building, as a player who knows them all sees it
    const v = { buildings: Object.fromEntries(Object.values(st.content.buildings).map(b => [b.id, { id: b.id, name: b.name, ponderPower: 0, produces: b.produces ?? {}, effects: [], glyph: 0, known: true }])) };
    const all = SCHOOL_BUILDINGS.map(b => b.id).filter(id => v.buildings[id]);
    expect(all.length).toBe(SCHOOL_BUILDINGS.length);
    const d = cityDress(v, all);
    expect(d.wall).toBe('thornBone');
    expect(d.centre?.style).toBe('spire');
    expect(d.extras.map(e => e.kind)).toEqual(expect.arrayContaining(['pool', 'chimney', 'banner']));
    expect(cityDress(v, ['hdnLivingWall']).wall).toBe('thorn');
    expect(cityDress(v, ['hdnBoneFortress']).wall).toBe('bone');
    expect(cityDress(v, ['hdnTemple']).centre?.style).toBe('dome');
    expect(cityDress(v, ['hdnSchoolDeath']).centre).toEqual({ style: 'boneTower', school: 'death' });
    expect(cityDress(v, [])).toEqual({ extras: [] });
  });

  it('a curse shows only for faces lost for good; blessings cover friends in the aura only', () => {
    const t = { attack: [{ value: 3 }, { value: 4 }], defense: [{ value: 3 }] };
    expect(cursed({ attack: [{ value: 3 }, { value: 4 }], defense: [{ value: 3 }] }, t)).toBe(false);
    expect(cursed({ attack: [{ value: 1 }, { value: 2 }], defense: [{ value: 1 }] }, t)).toBe(true);
    expect(cursed({ attack: [{ value: 1, until: 9 }, { value: 4 }], defense: [{ value: 3 }] }, t)).toBe(false);
    expect(cursed({ attack: [{ value: 5 }, { value: 6 }], defense: [{ value: 3 }] }, t)).toBe(false);
    const s = schools(), v = viewFor(s, 0), g = new Grid(v.grid);
    expect(blessedUnits(g, v).size).toBe(0);
    const at = Math.floor(g.size / 2), base = { id: 0, owner: 0, type: Object.keys(v.unitTypes)[0], tile: at, movement: 1, shield: 0, moved: false, domain: 'land' as const, attack: [], defense: [], mine: true, upgrades: 0, cargo: [], penalty: 0 };
    const priest = { ...base, id: 9001, auras: [{ stat: 'roll', amount: 1, minDistance: 1, radius: 1 }] };
    const near = g.neighbors(at)[0], far = [...Array(g.size).keys()].find(t => g.distance(t, at) > 3)!;
    const friend = { ...base, id: 9002, tile: near }, self = priest, distant = { ...base, id: 9003, tile: far };
    const blessed = blessedUnits(g, { ...v, units: [self, friend, distant] });
    expect(blessed.has(9002)).toBe(true);
    expect(blessed.has(9001)).toBe(false);
    expect(blessed.has(9003)).toBe(false);
  });

  it('remains match the body, fade over their turns, and stay few', () => {
    expect(remainOf('undead')).toBe('bones');
    expect(remainOf('tree')).toBe('stump');
    expect(remainOf('flier')).toBe('feathers');
    expect(remainOf('machine')).toBe('wreck');
    expect(remainOf('ship')).toBe('flotsam');
    expect(remainOf('civilian')).toBeNull();
    const mem = emptyRemains();
    addRemain(mem, { tile: 3, kind: 'bones', turn: 10, dx: 0, dy: 0 }, 10);
    expect(liveRemains(mem, 10)).toHaveLength(1);
    expect(liveRemains(mem, 10 + REMAIN_TURNS.bones)).toHaveLength(0);
    addRemain(mem, { tile: 3, kind: 'stump', turn: 11, dx: 0, dy: 0 }, 11);
    expect(mem.remains.map(r => r.kind)).toEqual(['stump']);
    for (let k = 0; k < MAX_REMAINS + 20; k++) addRemain(mem, { tile: 100 + k, kind: 'stump', turn: 11, dx: 0, dy: 0 }, 11);
    expect(mem.remains.length).toBe(MAX_REMAINS);
  });

  it('scenes end on time; a rising unit starts in the ground and ends where it stands', () => {
    const sc: Scene = { kind: 'rise', tile: 1, at: { x: 0, y: 0 }, poly: [], start: 0, seed: 1 };
    expect(scenePose(sc, 0)!.dy).toBeGreaterThan(1);
    expect(scenePose(sc, SCENE_MS.rise)!.dy).toBeCloseTo(0);
    const down: Scene = { ...sc, kind: 'descend' };
    expect(scenePose(down, 0)!.dy).toBeLessThan(-1);
    expect(scenePose(down, SCENE_MS.descend)!.dy).toBeCloseTo(0);
  });

  it('every tree gets a backdrop: its own for the built-in trees, else by its name or colour', () => {
    expect(backdropFor('holy')).toBe('glass');
    expect(backdropFor('death')).toBe('crypt');
    expect(backdropFor('nature')).toBe('roots');
    expect(backdropFor('knowledge')).toBe('ledger');
    expect(backdropFor('culture')).toBe('tapestry');
    expect(backdropFor('magic')).toBe('stars');
    expect(backdropFor('s1', 'Arcane Arts')).toBe('stars');
    expect(backdropFor('s2', 'Unnamed', '#2f6a34')).toBe('roots');
    expect(BACKDROP_STYLES).toContain(backdropFor('s3', '', 'not a colour'));
    for (const st of BACKDROP_STYLES) {
      const svg = backdropSVG(st, 'x');
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg).toBe(backdropSVG(st, 'x'));
    }
  });
});
