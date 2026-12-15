import { describe, expect, it } from 'vitest';
import { ambientLook, ambientSites } from '../src/client/ambient';
import { Grid, type Point } from '../src/core/grid';
import { viewFor } from '../src/core/view';
import { createGame } from '../src/gen/game';

/** The tile across edge k of tile i (matching both corners), as the map renderer finds it. */
function edges(g: Grid) {
  const near = (p: Point, q: Point) => Math.abs(p.x - q.x) < 1e-3 && Math.abs(p.y - q.y) < 1e-3;
  return (i: number, k: number) => {
    const poly = g.polygon(i), a = poly[k], b = poly[(k + 1) % poly.length];
    return g.neighbors(i).find(n => { const pp = g.polygon(n); return pp.some(p => near(p, a)) && pp.some(p => near(p, b)); });
  };
}

describe('Ambient life', () => {
  it('Off and On stay as chosen; Random is fixed by the match seed and gives both', () => {
    expect(ambientLook('off', 5)).toBe(false);
    expect(ambientLook('on', 5)).toBe(true);
    const looks = new Set<boolean>();
    for (let seed = 0; seed < 40; seed++) { expect(ambientLook('random', seed)).toBe(ambientLook('random', seed)); looks.add(ambientLook('random', seed)); }
    expect(looks).toEqual(new Set([true, false]));
  });
  it('only tiles in sight get life: forests get birds, coasts get waves on the water side', () => {
    for (const fog of [false, true]) {
      const s = createGame({ seed: 7, players: [{ isAI: false }, { isAI: false }], mechanics: { fog } });
      const v = viewFor(s, 0), g = new Grid(v.grid);
      const sites = ambientSites(g, v, edges(g));
      for (const f of sites.flocks) { expect(v.visible[f.tile]).toBe(true); expect(v.terrain[f.tile]).toBe('forest'); }
      for (const sm of sites.smokes) { const c = v.cities.find(x => x.id === sm.city)!; expect(v.visible[c.tile]).toBe(true); }
      if (!fog) { expect(sites.waves.length).toBeGreaterThan(0); expect(sites.flocks.length).toBeGreaterThan(0); }
      // the same match always puts life in the same places
      expect(ambientSites(g, v, edges(g))).toEqual(sites);
    }
  });
});
