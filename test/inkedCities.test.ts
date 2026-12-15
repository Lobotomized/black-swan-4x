import { describe, expect, it } from 'vitest';
import { cityLook, townPlan } from '../src/client/inkedCities';

describe('Cities and borders style', () => {
  it('Classic and Inked stay as chosen; Random is fixed by the match seed and gives both', () => {
    expect(cityLook('classic', 5)).toBe('classic');
    expect(cityLook('inked', 5)).toBe('inked');
    const looks = new Set<string>();
    for (let seed = 0; seed < 40; seed++) { expect(cityLook('random', seed)).toBe(cityLook('random', seed)); looks.add(cityLook('random', seed)); }
    expect(looks).toEqual(new Set(['classic', 'inked']));
  });
  it('an Inked town grows with its buildings', () => {
    let prev = townPlan(0, false, 3);
    expect(prev.tier).toBe(0);
    for (let b = 1; b <= 12; b++) {
      const p = townPlan(b, false, 3);
      expect(p.houses.length).toBeGreaterThanOrEqual(prev.houses.length);
      expect(p.radius).toBeGreaterThanOrEqual(prev.radius);
      prev = p;
    }
    expect(townPlan(1, false, 3).tier).toBe(1);
    expect(townPlan(2, false, 3).tier).toBe(2);
    expect(townPlan(4, false, 3).tier).toBe(3);
    expect(townPlan(12, false, 3).houses.length).toBeGreaterThan(townPlan(0, false, 3).houses.length);
    // the same city always draws the same town
    expect(townPlan(5, true, 9)).toEqual(townPlan(5, true, 9));
  });
});

import { dressingFor, placementLook } from '../src/client/blendedCities';
describe('city placement', () => {
  it('On top and Blended are fixed; Random is settled by the seed', () => {
    expect(placementLook('top', 5)).toBe(false);
    expect(placementLook('blended', 5)).toBe(true);
    const rolls = new Set(Array.from({ length: 40 }, (_, s) => placementLook('random', s)));
    expect(rolls.size).toBe(2);
    expect(placementLook('random', 12)).toBe(placementLook('random', 12));
  });
  it('every land a city can stand on has its dressing', () => {
    for (const t of ['plains', 'forest', 'hills', 'mountains', 'desert', 'grassland', 'tundra', 'snow', 'marsh', 'jungle', 'floodplain', 'oasis']) expect(dressingFor(t)).toBeDefined();
  });
});
