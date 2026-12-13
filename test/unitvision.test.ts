// Unit vision: a unit type's own `vision` sets how far it sees (with fog of war and Unit vision on).
import { describe, expect, it } from 'vitest';
import { grantKnowledge, sightRadius, spawnUnit, visibleTiles, gridOf } from '../src/core/engine';
import { createGame } from '../src/gen/game';
import { SCHOOL_UNITS } from '../src/gen/schooltrees';
import type { GameState, Mechanics } from '../src/core/types';
import { viewFor } from '../src/core/view';
import { unitCard } from '../src/client/cards';

type M = Partial<Record<keyof Mechanics, boolean>>;
function match(extra: M = {}): GameState {
  const s = createGame({ seed: 7, players: [{ isAI: false }, { isAI: true }], mapSize: 0.7, mechanics: { fog: true, ...extra } });
  s.units = {}; s.cities = {};
  return s;
}
function lone(s: GameState, vision: number | undefined) {
  const def = Object.values(s.content.units).find(u => !u.canFound && !u.canWork && u.domain === 'land' && !u.monster && !u.support)!;
  if (vision === undefined) delete def.vision; else def.vision = vision;
  def.effects = [];
  const g = gridOf(s);
  const tile = Array.from({ length: g.size }, (_, i) => i).find(t => s.terrain[t] !== 'water' && g.within(t, 4).length > g.within(t, 1).length + 20)!;
  return spawnUnit(s, 0, def.id, tile);
}

describe('unit vision', () => {
  it('a unit without vision sees the standard radius', () => {
    const s = match();
    const u = lone(s, undefined);
    expect(sightRadius(s, u)).toBe(s.settings.vision);
  });
  it('a unit type with vision sees that far, and visibility follows it', () => {
    const s = match();
    const u = lone(s, 4);
    expect(sightRadius(s, u)).toBe(4);
    const vis = visibleTiles(s, 0);
    for (const t of gridOf(s).within(u.tile, 4)) expect(vis.has(t)).toBe(true);
    const near = match(); const v = lone(near, 1);
    expect(sightRadius(near, v)).toBe(1);
    expect(visibleTiles(near, 0).size).toBeLessThan(vis.size);
  });
  it('off: every unit sees the standard radius whatever its vision', () => {
    const s = match({ unitVision: false });
    const u = lone(s, 5);
    expect(sightRadius(s, u)).toBe(s.settings.vision);
    expect(s.events.find(e => e.kind === 'world')!.text).not.toMatch(/unit vision/);
  });
  it('needs fog of war: without fog it changes nothing', () => {
    const s = match({ fog: false });
    const u = lone(s, 5);
    expect(visibleTiles(s, 0).size).toBe(gridOf(s).size);
    expect(u).toBeTruthy();
  });
  it('the Holy, Death and Nature roster passes its vision through', () => {
    const had = SCHOOL_UNITS[0].vision;
    SCHOOL_UNITS[0].vision = 3;
    try {
      const s = createGame({ seed: 3, players: [{ isAI: true }, { isAI: true }], mapSize: 0.6, mechanics: { fog: true, sequential: true, openTree: true, science: true, schoolTrees: true } });
      expect(s.content.units[SCHOOL_UNITS[0].id]?.vision).toBe(3);
      expect(s.events.find(e => e.kind === 'world')!.text).toContain(`unit vision: ${SCHOOL_UNITS[0].name} 3 tiles`);
    } finally { if (had === undefined) delete SCHOOL_UNITS[0].vision; else SCHOOL_UNITS[0].vision = had; }
  });
  it.each([true, false])('every unit card and knowledge tree entry shows its vision (Unit vision %s)', on => {
    const s = createGame({ seed: 3, players: [{ isAI: false }, { isAI: true }], mapSize: 0.6, mechanics: { fog: true, sequential: true, openTree: true, science: true, schoolTrees: true, unitVision: on } });
    s.content.units.hdnFaeries.vision = 3;
    grantKnowledge(s, s.players[0], 'hdnFaeriesK', '');
    grantKnowledge(s, s.players[0], 'hdnEntK', '');
    const v = viewFor(s, 0);
    const detail = (id: string) => v.lanes.flatMap(l => l.atlas ?? []).find(n => n.id === id)!.detail;
    const faeries = on ? 3 : s.settings.vision;
    expect(v.unitTypes.hdnFaeries.vision).toBe(faeries);
    expect(unitCard(v, 'hdnFaeries')).toContain(`Vision ${faeries}`);
    expect(detail('hdnFaeriesK')).toContain(`Faeries: Movement 5, Vision ${faeries}`);
    // a unit without a vision of its own shows the standard radius
    expect(v.unitTypes.hdnEnt.vision).toBe(s.settings.vision);
    expect(unitCard(v, 'hdnEnt')).toContain(`Vision ${s.settings.vision}`);
    expect(detail('hdnEntK')).toContain(`Vision ${s.settings.vision}`);
  });
  it('without fog of war no vision is shown', () => {
    const s = createGame({ seed: 3, players: [{ isAI: false }, { isAI: true }], mapSize: 0.6, mechanics: { fog: false, sequential: true, openTree: true, science: true, schoolTrees: true } });
    grantKnowledge(s, s.players[0], 'hdnFaeriesK', '');
    const v = viewFor(s, 0);
    expect(v.unitTypes.hdnFaeries.vision).toBeUndefined();
    expect(unitCard(v, 'hdnFaeries')).not.toContain('Vision');
    expect(v.lanes.flatMap(l => l.atlas ?? []).find(n => n.id === 'hdnFaeriesK')!.detail).not.toContain('Vision');
  });
});
