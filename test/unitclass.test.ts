// Unit classes: each unit type's token outline on the map (visual only).
import { describe, expect, it } from 'vitest';
import { unitClassOf } from '../src/core/view';
import { createGame } from '../src/gen/game';

const two = [{ isAI: true }, { isAI: true }];

describe('unit classes', () => {
  it('the base game: settlers are civilian, ships naval, shooters ranged, breachers siege, swift units mounted', () => {
    const s = createGame({ seed: 7, players: two, mechanics: { sequential: true, ranged: true, siegeEngines: true } });
    const c = s.content;
    const kinds = (id: string) => c.units[id].effects.map(e => c.effects[e]?.action.kind);
    for (const d of Object.values(c.units)) {
      const cls = unitClassOf(c, d);
      if (d.canFound || d.canWork || d.support) expect(cls).toBe('civilian');
      else if (d.domain === 'water') expect(cls).toBe('naval');
      else if (kinds(d.id).includes('breach')) expect(cls).toBe('siege');
      else if (kinds(d.id).includes('ranged')) expect(cls).toBe('ranged');
      else expect(cls).toBe(d.tags.includes('swift') ? 'mounted' : 'melee');
    }
    expect(Object.values(c.units).map(d => unitClassOf(c, d))).toContain('ranged');
  });
  it('the Civ 5 roster keeps its own classes', () => {
    const s = createGame({ seed: 8, players: two, mechanics: { sequential: true, health: true, civCombat: true, civUnits: true } });
    const c = s.content;
    const seen = new Set<string>();
    for (const d of Object.values(c.units)) {
      if (!d.civ) continue;
      const cls = unitClassOf(c, d);
      seen.add(cls);
      if (d.civ.cls === 'navalRanged') expect(cls).toBe('naval');
      else if (d.civ.cls === 'gun') expect(cls).toBe('melee');
      else expect(cls).toBe(d.civ.cls);
    }
    for (const k of ['melee', 'ranged', 'mounted', 'siege', 'naval']) expect(seen).toContain(k);
  });
});
