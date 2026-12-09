// Holy, Death and Nature: a Prebuilt skill and a preset. The knowledge tree goes; three hand-made trees (Holy, Death,
// Nature) take its place, each researched with its own power, which cities do not make.
import { describe, expect, it } from 'vitest';
import { createGame, resolveSetup } from '../src/gen/game';
import { SCHOOL_SKILLS, SCHOOL_UNITS } from '../src/gen/schooltrees';
import { canBuildBuilding, canBuildUnit, cityOutput, cityTiles, citiesOf, fire, foodCap, grantKnowledge, lanePower, playerUnitStats, researchCost, researchable, resolveTurn, spawnUnit, withLane } from '../src/core/engine';
import { runHooks } from '../src/core/rules';
import { decideOrders } from '../src/ai/ai';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import { SKILL_CHOICES } from '../src/core/trees';
import { viewFor } from '../src/core/view';
import type { GameState, Mechanics, Unit } from '../src/core/types';

const two = [{ isAI: false }, { isAI: true }];
const preset = PRESETS.find(p => p.id === 'schools')!;
const game = (seed: number, extra: Partial<Mechanics> = {}) => createGame({ seed, players: two, prebuilt: presetTree(preset), mechanics: { ...(presetMechanics(preset) as unknown as Partial<Mechanics>), settlerStart: false, ...extra }, mapSize: 0.6 });
const kid = (s: GameState, name: string) => Object.values(s.content.knowledge).find(k => k.name === name)!.id;
const unitId = (name: string) => SCHOOL_UNITS.find(u => u.name === name)!.id;
const bid = (s: GameState, name: string) => Object.values(s.content.buildings).find(b => b.name === name)!.id;
const learn = (s: GameState, pid: number, name: string) => { const k = s.content.knowledge[kid(s, name)]; grantKnowledge(s, s.players[pid], k.id, ''); };
const build = (s: GameState, pid: number, name: string) => { const c = citiesOf(s, pid)[0]; c.buildings.push(bid(s, name)); runHooks(s, 'built', c, `building:${bid(s, name)}`); return c; };
const faces = (d: { value: number }[]) => d.map(f => f.value);
const power = (s: GameState, pid: number, tree: string) => lanePower(s, s.players[pid], tree).total;

describe('Holy, Death and Nature', () => {
  it('is a Prebuilt skill that sets the visible tree and Science, and Random can pick it', () => {
    expect(SKILL_CHOICES()).toContain('schools');
    expect(resolveSetup({ seed: 3, prebuilt: 'schools' }).mechanics).toMatchObject({ schoolTrees: true, starterTree: false, openTree: true, science: true, civTech: false });
    expect(resolveSetup({ seed: 3, prebuilt: 'starter', mechanics: { schoolTrees: true } }).mechanics.schoolTrees).toBe(false);
  });
  it('replaces the knowledge tree with the three trees, at the costs as written', () => {
    const s = game(1);
    expect(Object.values(s.content.knowledge).filter(k => !k.tree)).toEqual([]);
    expect(s.settings.trees?.map(t => t.name)).toEqual(['Holy', 'Death', 'Nature']);
    const p = s.players[0];
    for (const sk of SCHOOL_SKILLS) {
      const k = s.content.knowledge[sk.id];
      expect(k.tree).toBe(sk.tree);
      expect(withLane(s, p, sk.tree, () => researchCost(s, p, sk.id))).toBe(sk.cost);
      expect(withLane(s, p, sk.tree, () => researchable(s, p, sk.id))).toBe(!sk.from);
    }
    // what comes from two discoveries needs both
    learn(s, 0, 'Moonwell');
    expect(withLane(s, p, 'nature', () => researchable(s, p, kid(s, 'Ent')))).toBe(false);
    learn(s, 0, 'Weeds Everywhere');
    expect(withLane(s, p, 'nature', () => researchable(s, p, kid(s, 'Ent')))).toBe(true);
    // the generated army and buildings went with the old tree
    expect(Object.values(s.content.units).filter(u => !u.monster && !u.canFound).map(u => u.name).sort()).toEqual(SCHOOL_UNITS.map(u => u.name).sort());
  });
  it('cities make none of the three and defend with 3-4-5-6; the Schools and the Settler are buildable from the start', () => {
    const s = game(2), p = s.players[0], c = citiesOf(s, 0)[0];
    // (a capital adds its usual 6 face)
    expect(s.content.cityDefense.map(f => f.value)).toEqual([3, 4, 5, 6]);
    expect(faces(c.defense)).toEqual([3, 4, 5, 6, 6]);
    for (const t of ['holy', 'death', 'nature']) expect(power(s, 0, t)).toBe(0);
    const buildable = Object.values(s.content.buildings).filter(b => canBuildBuilding(s, p, b.id)).map(b => b.name).sort();
    expect(buildable).toEqual(['School of Death', 'School of Holy', 'School of Nature']);
    expect(Object.keys(s.content.units).filter(u => canBuildUnit(s, p, u))).toEqual([s.content.settler]);
    build(s, 0, 'School of Death');
    for (const t of ['holy', 'death', 'nature']) expect(power(s, 0, t)).toBe(t === 'death' ? 2 : 0);
    const v = viewFor(s, 0);
    expect(v.noKnowledge).toBe(true);
    expect(v.lanes.map(l => l.name)).toEqual(['Holy', 'Death', 'Nature']);
  });
  it('the buildings and discoveries do what they say', () => {
    const s = game(3), c = citiesOf(s, 0)[0];
    for (const n of ['Temple', 'Church']) build(s, 0, n);
    expect(power(s, 0, 'holy')).toBe(8);
    build(s, 0, 'Moonwell');
    expect(power(s, 0, 'nature')).toBe(3);
    learn(s, 0, 'Necromancy');
    expect(power(s, 0, 'death')).toBe(1);
    const tiles = cityTiles(s, c), before = cityOutput(s, c, tiles);
    learn(s, 0, 'Bone Factory'); build(s, 0, 'Bone Factory');
    expect(cityOutput(s, c, tiles)).toBe(before + 2);
    learn(s, 0, 'Living Wall'); build(s, 0, 'Living Wall');
    expect(faces(c.defense)).toEqual([4, 5, 6, 7, 7]);
    learn(s, 0, 'Weeds Everywhere');
    expect(faces(c.defense)).toEqual([5, 6, 7, 8, 8]);
    const food = foodCap(s, 0);
    learn(s, 0, 'Nature Provides');
    expect(foodCap(s, 0)).toBe(food + 1);
  });
  it('Crusaders: Knighthood drops the 2 face, Horseback Riding +2 speed, War Training +1 on every face', () => {
    const s = game(4), p = s.players[0], cr = unitId('Crusader');
    const u = spawnUnit(s, 0, cr, citiesOf(s, 0)[0].tile);
    learn(s, 0, 'Knighthood');
    expect(faces(playerUnitStats(s, p, cr).attack)).toEqual([3, 4, 5]);
    learn(s, 0, 'Horseback Riding');
    expect(playerUnitStats(s, p, cr).movement).toBe(4);
    learn(s, 0, 'War Training');
    expect(faces(playerUnitStats(s, p, cr).attack)).toEqual([4, 5, 6]);
    expect(faces(playerUnitStats(s, p, cr).defense)).toEqual([4, 5, 6]);
    expect(faces(u.attack)).toEqual([4, 5, 6]);
  });
  it('Priests make Holy; the Plague Doctor curses its killer; the Elf shoots with its Ranged die', () => {
    const s = game(5), t0 = citiesOf(s, 0)[0].tile;
    spawnUnit(s, 0, unitId('Priest'), t0);
    expect(power(s, 0, 'holy')).toBe(1);
    const doc = spawnUnit(s, 0, unitId('Plague Doctor'), t0), foe: Unit = spawnUnit(s, 1, unitId('Cerberos'), citiesOf(s, 1)[0].tile);
    fire(s, 'combatLose', { player: 0, unit: doc, enemy: foe, depth: 0 });
    expect(faces(foe.attack)).toEqual([3, 3, 3, 2, 1, 8]);
    expect(faces(foe.defense)).toEqual([3, 4, 5, 6]);
    expect(faces(s.content.units[unitId('Elf')].shot!)).toEqual([3, 4, 5, 6]);
    expect(faces(s.content.units[unitId('Elf')].attack)).toEqual([2, 3, 4]);
    learn(s, 0, 'Elf');
    expect(viewFor(s, 0).unitTypes[unitId('Elf')].shot?.map(f => f?.value)).toEqual([3, 4, 5, 6]);
  });
  it('off leaves no trace', () => {
    const s = createGame({ seed: 6, players: two, prebuilt: presetTree(PRESETS.find(p => p.id === 'starter')!), mechanics: presetMechanics(PRESETS.find(p => p.id === 'starter')!) as unknown as Partial<Mechanics>, mapSize: 0.6 });
    for (const x of [s, createGame({ seed: 6, players: two, mapSize: 0.6 })]) {
      expect(x.settings.mechanics?.schoolTrees).toBe(false);
      expect(Object.keys(x.content.knowledge).some(k => k.startsWith('hdn'))).toBe(false);
      expect(Object.values(x.content.buildings).some(b => b.basic)).toBe(false);
      expect(Object.values(x.content.units).some(u => u.shot)).toBe(false);
      expect(Object.values(x.content.effects).some(e => e.action.kind === 'shiftFaces')).toBe(false);
      expect(x.settings.trees?.some(t => t.cityPower !== undefined) ?? false).toBe(false);
      expect(viewFor(x, 0).noKnowledge).toBeUndefined();
      expect(x.events[0].text).not.toContain('Holy, Death and Nature');
    }
  });
  it('the AI plays a match of it to the end', () => {
    const s = createGame({ seed: 11, players: [{ isAI: true }, { isAI: true }], prebuilt: presetTree(preset), mechanics: presetMechanics(preset) as unknown as Partial<Mechanics>, mapSize: 0.6 });
    while (s.winner === null && s.turn <= 200) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
    expect(s.players.some(p => p.known.length > 5)).toBe(true);
    expect(Object.values(s.cities).some(c => c.buildings.some(b => s.content.buildings[b].basic))).toBe(true);
  }, 60000);
});
