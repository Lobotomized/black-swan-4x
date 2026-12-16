import { describe, expect, it } from 'vitest';
import { MAP_LOOK_IDS, mapLookOn } from '../src/client/mapLooks';
import { MAX_CAMPS, siegeSites } from '../src/client/siegeCamps';
import { fortuneOf, hardTimes } from '../src/client/cityFortunes';
import { scaffoldOf } from '../src/client/scaffolds';
import { PRESETS } from '../src/core/presets';
import { Grid } from '../src/core/grid';
import { viewFor, type PlayerView } from '../src/core/view';
import { createGame } from '../src/gen/game';

const IDS = ['siegeCamps', 'cityFortunes', 'scaffolds'] as const;

function match() {
  const s = createGame({ seed: 4, players: [{ isAI: false }, { isAI: true }], mechanics: { fog: false } });
  const v = viewFor(s, 0);
  return { v, g: new Grid(v.grid) };
}
/** A view with a city of ours at the first land tile, if the match has none yet. */
function withCity(v: PlayerView, g: Grid): PlayerView['cities'][number] {
  let c = v.cities.find(c => c.mine);
  if (!c) {
    const tile = v.terrain.findIndex((t, i) => t && t !== 'water' && g.neighbors(i).filter(n => v.terrain[n] && v.terrain[n] !== 'water').length >= 3);
    c = { id: 99, owner: v.me, tile, name: 'Testford', capital: true, radius: 1, buildings: [], defense: [], coastalDefense: 0, mine: true };
    v.cities.push(c);
  }
  return c;
}

describe('Siege camps, golden ages and hard times, building scaffolds', () => {
  it('are map looks, Off by default, each rolling on its own with Random, and On in Holy, Death and Nature', () => {
    for (const id of IDS) {
      expect(MAP_LOOK_IDS).toContain(id);
      expect(mapLookOn(id, 3, 'off')).toBe(false);
      expect(mapLookOn(id, 3, 'on')).toBe(true);
      expect(PRESETS.find(p => p.id === 'schools')!.looks![id]).toBe('on');
    }
    const rolls = IDS.map(id => Array.from({ length: 40 }, (_, s) => mapLookOn(id, s, 'random')).join());
    expect(new Set(rolls).size).toBe(3);
  });

  it('a city is besieged only by hostile fighters beside it, and never by a realm at peace', () => {
    const { v, g } = match();
    const c = withCity(v, g);
    expect(siegeSites(g, v).find(s => s.city === c.id)).toBeUndefined();
    const foeType = { id: 'raider', attack: [{ value: 3 }], defense: [{ value: 2 }] };
    v.unitTypes.raider = { ...Object.values(v.unitTypes)[0], id: 'raider', cls: 'melee', attack: foeType.attack, defense: foeType.defense } as PlayerView['unitTypes'][string];
    const land = g.neighbors(c.tile).filter(n => v.terrain[n] && v.terrain[n] !== 'water');
    const foe = (tile: number, id: number) => ({ id, owner: 1, type: foeType.id, tile, movement: 1, shield: 0, moved: false, domain: 'land' as const, attack: foeType.attack, defense: foeType.defense, mine: false, upgrades: 0, cargo: [], penalty: 0 });
    v.units.push(...land.map((t, i) => foe(t, 900 + i)));
    const site = siegeSites(g, v).find(s => s.city === c.id)!;
    expect(site).toBeTruthy();
    expect(site.camps.length).toBe(Math.min(MAX_CAMPS, land.length));
    for (const camp of site.camps) { expect(g.neighbors(c.tile)).toContain(camp.tile); expect(camp.owner).toBe(1); }
    // a truce between the two realms lifts the siege
    const peace: PlayerView = { ...v, diplomacy: { ...(v.diplomacy ?? ({} as NonNullable<PlayerView['diplomacy']>)), relations: [{ a: 0, b: 1, until: 99 }] } };
    expect(siegeSites(g, peace).find(s => s.city === c.id)).toBeUndefined();
  });

  it('golden ages gild your cities; unhappiness and hunger grey them; a city\'s own troubles come first', () => {
    const { v, g } = match();
    const c = withCity(v, g);
    expect(fortuneOf(v, c)).toBeNull();
    const golden = { ...v, happiness: { total: 3, parts: [], production: 0, points: 0, need: 10, golden: 4 } };
    expect(fortuneOf(golden, c)).toBe('golden');
    expect(fortuneOf(golden, { ...c, mine: false })).toBeNull();
    const unhappy = { ...c, amenities: { have: 0, need: 3, parts: [], mood: 'unrest', production: -35 } };
    expect(fortuneOf(golden, unhappy)).toBe('hard');
    expect(hardTimes(v, unhappy)).toBe('unhappy');
    const hungry = { ...v, food: { used: 9, cap: 4, parts: [], eaters: [] } };
    expect(fortuneOf(hungry, c)).toBe('hard');
    expect(hardTimes(hungry, c)).toBe('starving');
  });

  it('scaffolds stand only while one of your cities builds a building or district', () => {
    const { v, g } = match();
    const c = withCity(v, g);
    expect(scaffoldOf({ ...c, build: null })).toBeNull();
    expect(scaffoldOf({ ...c, build: 'unit:warrior', progress: 3, buildCost: 10 })).toBeNull();
    expect(scaffoldOf({ ...c, build: 'building:granary', progress: 3, buildCost: 12 })).toBeCloseTo(0.25);
    expect(scaffoldOf({ ...c, build: 'building:granary', progress: 30, buildCost: 12 })).toBe(1);
    expect(scaffoldOf({ ...c, mine: false, build: 'building:granary', progress: 3, buildCost: 12 })).toBeNull();
  });
});
