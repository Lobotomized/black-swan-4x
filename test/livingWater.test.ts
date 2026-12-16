import { describe, expect, it } from 'vitest';
import { MAX_GLINT_TILES, MAX_SURF, waterSites } from '../src/client/livingWater';
import { mapLookOn } from '../src/client/mapLooks';
import { drawBanner, armsOf } from '../src/client/realmInks';
import { Grid, GRID_SHAPES, type Point } from '../src/core/grid';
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

describe('Living water', () => {
  it('both new looks are Off by default and roll on their own with Random', () => {
    for (const id of ['livingWater', 'bannerWave'] as const) {
      expect(mapLookOn(id, 3, 'off')).toBe(false);
      expect(mapLookOn(id, 3, 'on')).toBe(true);
    }
    const a = Array.from({ length: 40 }, (_, s) => mapLookOn('livingWater', s, 'random')).join();
    const b = Array.from({ length: 40 }, (_, s) => mapLookOn('bannerWave', s, 'random')).join();
    expect(a).not.toBe(b);
  });

  it('glints only on water in sight, surf only where water in sight meets land, the same each time', () => {
    for (const shape of GRID_SHAPES) {
      for (const fog of [false, true]) {
        const s = createGame({ seed: 9, shape, players: [{ isAI: false }, { isAI: true }], mechanics: { fog } });
        const v = viewFor(s, 0), g = new Grid(v.grid), e = edges(g);
        const sites = waterSites(g, v, e);
        expect(sites.glints.length).toBeLessThanOrEqual(MAX_GLINT_TILES);
        expect(sites.surf.length).toBeLessThanOrEqual(MAX_SURF);
        for (const gl of sites.glints) { expect(v.visible[gl.tile]).toBe(true); expect(v.terrain[gl.tile]).toBe('water'); expect(gl.marks.length).toBeGreaterThan(0); }
        const seenWater = v.terrain.some((t, i) => t === 'water' && v.visible[i]);
        expect(sites.glints.length > 0).toBe(seenWater);
        expect(waterSites(g, v, e)).toEqual(sites);
        // a phone gets no more glints than a computer
        const phone = waterSites(g, v, e, true);
        expect(phone.glints.reduce((n, gl) => n + gl.marks.length, 0)).toBeLessThan(sites.glints.reduce((n, gl) => n + gl.marks.length, 0) || 1);
        expect(phone.surf).toEqual(sites.surf);
      }
    }
  });

  it('every surf line lies on a coast edge of a water tile in sight', () => {
    const s = createGame({ seed: 21, players: [{ isAI: false }, { isAI: true }], mechanics: { fog: true } });
    const v = viewFor(s, 0), g = new Grid(v.grid), e = edges(g);
    const sites = waterSites(g, v, e);
    for (const w of sites.surf) {
      const tile = v.terrain.findIndex((t, i) => t === 'water' && v.visible[i] && Math.abs(g.center(i).x - w.toward.x) < 1e-6 && Math.abs(g.center(i).y - w.toward.y) < 1e-6);
      expect(tile).toBeGreaterThanOrEqual(0);
      const poly = g.polygon(tile), k = poly.findIndex(p => p.x === w.a.x && p.y === w.a.y);
      const nb = e(tile, k)!;
      expect(v.terrain[nb]).not.toBe('water');
      expect(v.terrain[nb]).toBeTruthy();
    }
  });
});

describe('Animated banners', () => {
  /** A stand-in canvas that counts the cloth's fills. */
  function fakeCtx() {
    const calls: string[] = [];
    const grad = { addColorStop() {} };
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (_t, k: string) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => grad : (...args: unknown[]) => { calls.push(k); void args; }),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    return { ctx, calls };
  }
  it('still banners draw as before; a rippling banner is cut into strips, fewer on a phone', () => {
    (globalThis as { Path2D?: unknown }).Path2D ??= class { constructor(_d?: string) {} };
    const a = armsOf(5, 1, '#2a3c8e');
    const still = fakeCtx(); drawBanner(still.ctx, 0, 0, 20, a, 1);
    const wave = fakeCtx(); drawBanner(wave.ctx, 0, 0, 20, a, 1, 0.7);
    const phone = fakeCtx(); drawBanner(phone.ctx, 0, 0, 20, a, 1, 0.7, true, 6);
    const clips = (c: string[]) => c.filter(k => k === 'clip').length;
    expect(clips(still.calls)).toBe(1);
    expect(clips(wave.calls)).toBe(40);
    expect(clips(phone.calls)).toBe(24);
    expect(wave.calls.filter(k => k === 'transform').length).toBe(20);
  });
});
