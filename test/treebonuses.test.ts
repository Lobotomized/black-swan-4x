// Tech bonuses: a hand-made tree's tech may carry `bonuses` (units, a class, every unit, a building, each city, the realm).
import { afterEach, describe, expect, it } from 'vitest';
import { createGame } from '../src/gen/game';
import { STARTER_TREE } from '../src/gen/startertree';
import type { TreeBonus } from '../src/gen/civtree';
import { cityOutput, cityTiles, citiesOf, foodBreakdown, foundCity, freeTileNear, grantKnowledge, playerUnitStats, ponderBreakdown, spawnUnit, treeBonusesOn, unitsOf } from '../src/core/engine';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import { runHooks } from '../src/core/rules';
import type { GameState, Mechanics } from '../src/core/types';

const three = [{ isAI: false }, { isAI: true }, { isAI: true }];
const starterPreset = PRESETS.find(p => p.id === 'starter')!;
const starterGame = (seed: number, extra: Partial<Mechanics> = {}) => createGame({ seed, players: three, prebuilt: presetTree(starterPreset), mechanics: { ...(presetMechanics(starterPreset) as unknown as Partial<Mechanics>), settlerStart: false, ...extra }, mapSize: 0.6 });
const kid = (s: GameState, name: string) => Object.values(s.content.knowledge).find(k => !k.tree && !k.partOf && k.name === name)!.id;
const unitId = (s: GameState, name: string) => Object.values(s.content.units).find(u => u.name === name && !u.monster)!.id;
const sum = (d: { value: number }[]) => d.reduce((n, f) => n + f.value, 0);

/** put bonuses on a tree's techs for one test */
const saved: [{ bonuses?: TreeBonus[] }, TreeBonus[] | undefined][] = [];
function withBonuses(tree: { civ: string; bonuses?: TreeBonus[] }[], civ: string, bonuses: TreeBonus[]) {
  const t = tree.find(x => x.civ === civ)!;
  saved.push([t, t.bonuses]);
  t.bonuses = bonuses;
}
afterEach(() => { for (const [t, b] of saved.splice(0)) { if (b) t.bonuses = b; else delete t.bonuses; } });

describe('Tech bonuses', () => {
  it('none in the trees: nothing of them in the match', () => {
    const s = starterGame(5);
    expect(Object.values(s.content.knowledge).some(k => k.bonuses)).toBe(false);
    expect(treeBonusesOn(s)).toBe(false);
  });

  it('a unit, a class and every unit: the units a realm has, and the ones it trains later', () => {
    withBonuses(STARTER_TREE, 'Farming', [{ target: 'allUnits', die: 'attack', improve: 1 }]);
    withBonuses(STARTER_TREE, 'Scouting', [{ target: 'class', name: 'mounted', movement: 1 }]);
    withBonuses(STARTER_TREE, 'Pottery', [{ target: 'unit', name: 'Spearmen', die: 'defense', face: 6 }]);
    const s = starterGame(11), p = s.players[0];
    expect(treeBonusesOn(s)).toBe(true);
    expect(s.content.knowledge[kid(s, 'Farming')].text).toContain('Every unit: Attack: lowest face +1.');
    const tile = citiesOf(s, 0)[0].tile;
    const spear = spawnUnit(s, 0, unitId(s, 'Spearmen'), freeTileNear(s, tile, { id: -1, owner: 0, domain: 'land' })!);
    const before = sum(spear.attack), defBefore = spear.defense.length;
    const horseMv = playerUnitStats(s, p, unitId(s, 'Horsemen')).movement, scoutMv = playerUnitStats(s, p, unitId(s, 'Scouts')).movement;
    grantKnowledge(s, p, kid(s, 'Farming'), 'science');
    expect(sum(spear.attack)).toBe(before + 1);
    // settlers are not fighters
    expect(playerUnitStats(s, p, s.content.settler).attack).toEqual(s.content.units[s.content.settler].attack);
    grantKnowledge(s, p, kid(s, 'Pottery'), 'science');
    expect(spear.defense.length).toBe(defBefore + 1);
    grantKnowledge(s, p, kid(s, 'Scouting'), 'science');
    expect(playerUnitStats(s, p, unitId(s, 'Horsemen')).movement).toBe(horseMv + 1);
    expect(playerUnitStats(s, p, unitId(s, 'Scouts')).movement).toBe(scoutMv);
    // a unit trained later has them too; another realm's does not
    const later = spawnUnit(s, 0, unitId(s, 'Spearmen'), freeTileNear(s, tile, { id: -1, owner: 0, domain: 'land' })!);
    expect(sum(later.attack)).toBe(sum(spear.attack));
    expect(later.defense.length).toBe(spear.defense.length);
    expect(playerUnitStats(s, s.players[1], unitId(s, 'Spearmen')).defense.length).toBe(s.content.units[unitId(s, 'Spearmen')].defense.length);
    expect(p.upgrades.some(u => u.subject.unit === unitId(s, 'Spearmen') && u.name === 'Farming')).toBe(true);
  });

  it('each city, a building and the realm: production, ponder power, Food, defence and radius', () => {
    withBonuses(STARTER_TREE, 'Farming', [{ target: 'perCity', production: 2, resource: 'food', amount: 1 }, { target: 'realm', ponder: 3 }]);
    withBonuses(STARTER_TREE, 'Writing', [{ target: 'building', name: 'Library', ponder: 2, defense: 5 }, { target: 'perCity', radius: 1 }]);
    const s = starterGame(21, { food: true }), p = s.players[0];
    const city = citiesOf(s, 0)[0];
    const out0 = cityOutput(s, city, cityTiles(s, city)), think0 = ponderBreakdown(s, p).total, food0 = foodBreakdown(s, 0).cap, r0 = city.radius;
    grantKnowledge(s, p, kid(s, 'Farming'), 'science');
    expect(cityOutput(s, city, cityTiles(s, city))).toBe(out0 + 2);
    expect(ponderBreakdown(s, p).total).toBe(think0 + 3);
    expect(foodBreakdown(s, 0).cap).toBe(food0 + 1);
    grantKnowledge(s, p, kid(s, 'Writing'), 'science');
    expect(city.radius).toBe(r0 + 1);
    // the Library's bonus waits for a Library
    const faces = city.defense.length, think1 = ponderBreakdown(s, p).total;
    expect(think1).toBe(think0 + 3);
    const lib = s.content.knowledge[kid(s, 'Writing')].unlocks.building!;
    city.buildings.push(lib);
    runHooks(s, 'built', city, `building:${lib}`);
    expect(ponderBreakdown(s, p).total).toBe(think1 + s.content.buildings[lib].ponderPower + 2);
    expect(city.defense.length).toBe(faces + 1);
    // a city founded later gets the radius
    const far = [...s.terrain.keys()].reverse().find(t => s.terrain[t] === 'plains' && !Object.values(s.cities).some(c => c.tile === t) && !Object.values(s.units).some(u => u.tile === t))!;
    const next = foundCity(s, 0, far, false);
    expect(next.radius).toBe(2);
  });

  it('a name not in the match is left out', () => {
    withBonuses(STARTER_TREE, 'Farming', [{ target: 'unit', name: 'Nobody', improve: 1 }]);
    const s = starterGame(3);
    expect(treeBonusesOn(s)).toBe(false);
  });
});
