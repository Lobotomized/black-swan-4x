import { describe, expect, it } from 'vitest';
import { GRID_SHAPES } from '../src/core/grid';
import { generateMap } from '../src/gen/map';
import { PRESETS } from '../src/core/presets';

describe('Random grid shape pool', () => {
  it('a Random grid never picks a shape left out of the pool', () => {
    const pool = GRID_SHAPES.filter(s => s !== 'tri');
    for (let seed = 1; seed <= 60; seed++) expect(generateMap(seed, 2, undefined, 1, pool).spec.shape).not.toBe('tri');
  });
  it('with the whole pool, or none given, a seed picks the same shape as before', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const a = generateMap(seed, 2).spec.shape;
      expect(generateMap(seed, 2, undefined, 1, [...GRID_SHAPES]).spec.shape).toBe(a);
      expect(generateMap(seed, 2, undefined, 1, []).spec.shape).toBe(a);
    }
  });
  it('the Holy, Death and Nature mode leaves triangles out', () => {
    const schools = PRESETS.find(p => p.id === 'schools')!;
    expect(schools.shapes).toBeDefined();
    expect(schools.shapes).not.toContain('tri');
  });
});
