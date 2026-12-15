import { describe, expect, it } from 'vitest';
import { citySchools, dayLight, remember, SCAR_TURNS, SURFACE_IDS, schoolMarks, surfaceLook, wayKey, weatherFronts } from '../src/client/surface';
import { Grid, type Point } from '../src/core/grid';
import { viewFor } from '../src/core/view';
import { createGame } from '../src/gen/game';

function edges(g: Grid) {
  const near = (p: Point, q: Point) => Math.abs(p.x - q.x) < 1e-3 && Math.abs(p.y - q.y) < 1e-3;
  return (i: number, k: number) => {
    const poly = g.polygon(i), a = poly[k], b = poly[(k + 1) % poly.length];
    return g.neighbors(i).find(n => { const pp = g.polygon(n); return pp.some(p => near(p, a)) && pp.some(p => near(p, b)); });
  };
}

describe('Map surface looks', () => {
  it('Off and On stay as chosen; Random is fixed by the match seed, gives both, and each look rolls apart', () => {
    for (const id of SURFACE_IDS) {
      expect(surfaceLook(id, 'off', 5)).toBe(false);
      expect(surfaceLook(id, 'on', 5)).toBe(true);
      const seen = new Set<boolean>();
      for (let seed = 0; seed < 40; seed++) { expect(surfaceLook(id, 'random', seed)).toBe(surfaceLook(id, 'random', seed)); seen.add(surfaceLook(id, 'random', seed)); }
      expect(seen).toEqual(new Set([true, false]));
    }
    const rolls = SURFACE_IDS.map(id => [...Array(20).keys()].map(s => surfaceLook(id, 'random', s)).join());
    expect(new Set(rolls).size).toBeGreaterThan(1);
  });
  it('weather only covers tiles in sight, and the same turn always has the same weather', () => {
    for (const shape of ['hex', 'square', 'tri', 'pent', 'hept', 'oct'] as const) {
      const s = createGame({ seed: 11, shape, players: [{ isAI: false }, { isAI: false }], mechanics: { fog: true } });
      const v = viewFor(s, 0), g = new Grid(v.grid);
      const fronts = weatherFronts(g, v);
      for (const f of fronts) for (const t of f.tiles) expect(v.visible[t.tile]).toBe(true);
      expect(weatherFronts(g, v)).toEqual(fronts);
    }
  });
  it('school marks follow the schools a city has built, on its known land only', () => {
    const s = createGame({ seed: 3, players: [{ isAI: false }, { isAI: false }], prebuilt: 'schools', mechanics: { schoolTrees: true, fog: false } });
    const v = viewFor(s, 0), g = new Grid(v.grid);
    expect(schoolMarks(g, v, edges(g))).toEqual([]);
    const c = v.cities[0];
    if (!c) return; // a settler start has no city yet
    c.buildings = [...c.buildings, 'hdnSchoolDeath', 'hdnSchoolNature'];
    expect(citySchools(c, v)).toEqual(['death', 'nature']);
    c.buildings = [...c.buildings, 'hdnTemple'];
    expect(citySchools(c, v)).toEqual(['holy', 'death', 'nature']);
    const marks = schoolMarks(g, v, edges(g));
    expect(marks.length).toBeGreaterThan(0);
    for (const m of marks) { expect(v.owner[m.tile]).toBe(c.id); expect(m.school).toBe('holy'); expect(v.terrain[m.tile]).not.toBe('water'); }
  });
  it('worn ways count only steps between land tiles in sight; scars fade after their turns', () => {
    const s = createGame({ seed: 7, players: [{ isAI: false }, { isAI: false }], mechanics: { fog: false } });
    const v = viewFor(s, 0), g = new Grid(v.grid);
    const a = [...Array(g.size).keys()].find(i => v.terrain[i] && v.terrain[i] !== 'water' && g.neighbors(i).some(n => v.terrain[n] && v.terrain[n] !== 'water'))!;
    const b = g.neighbors(a).find(n => v.terrain[n] && v.terrain[n] !== 'water')!;
    const water = [...Array(g.size).keys()].find(i => v.terrain[i] === 'water');
    const mem = { wear: {} as Record<string, number>, scars: [] as { tile: number; turn: number; kind: 'burnt' | 'trampled' }[] };
    remember(mem, v, [[a, b, a], ...(water !== undefined ? [[water, a]] : [])]);
    expect(mem.wear).toEqual({ [wayKey(a, b)]: 2 });
    const fight = { ...v, events: [{ kind: 'combat', turn: v.turn, players: [], tile: a, text: '' }] };
    remember(mem, fight, []);
    expect(mem.scars.map(x => x.tile)).toEqual([a]);
    remember(mem, { ...v, events: [], turn: v.turn + SCAR_TURNS }, []);
    expect(mem.scars).toEqual([]);
  });
  it('the day turns through four times of day, and the year through four seasons (or the Seasons option\'s own)', () => {
    expect([1, 2, 3, 4, 5].map(t => dayLight(t, null).time)).toEqual(['morning', 'noon', 'evening', 'night', 'morning']);
    expect([1, 5, 9, 13, 17].map(t => dayLight(t, null).season)).toEqual(['spring', 'summer', 'autumn', 'winter', 'spring']);
    expect(dayLight(1, 'winter').season).toBe('winter');
  });
});
