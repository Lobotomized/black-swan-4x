// Versions of the game (the version editor): copying a mode, changing it, and playing what comes out.
import { describe, expect, it } from 'vitest';
import { decideOrders } from '../src/ai/ai';
import { canBuildUnit, castSpells, cityOutput, cityTiles, foundCity, grantKnowledge, lanePower, researchable, resolveTurn, spawnUnit, unitAt, withLane } from '../src/core/engine';
import { Grid } from '../src/core/grid';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import type { GameState, SpellTarget } from '../src/core/types';
import { viewFor } from '../src/core/view';
import { checkCustomSet, parseCustomSet, type CustomSet } from '../src/gen/custom';
import { createGame } from '../src/gen/game';
import { validateEffect } from '../src/gen/effects';
import { blankMap, landOf, mapProblems, mapResult, parseMap, resizeMap, rolledMap } from '../src/gen/paintedMap';
import { numberOptions } from '../src/gen/setupOptions';
import { ABILITIES, BASES, BONUSES, SPELLS, abilityEffect, addBuilding, addDiscovery, addSpell, addTree, addUnit, bonusOf, copyMode, dflts, emptyVersion, hints, link, makeBasic, moveDiscovery, parentsOf, removeBuilding, removeDiscovery, removeTree, removeUnit, setAbility, setBonus, setElement, setPower, setRange, setSpell, sourceOf, spellKindOf, teach, unlink, versionOptions, abilityOf } from '../src/gen/version';

const two = [{ isAI: true }, { isAI: true }];
const play = (set: CustomSet, seed = 3, map = set.maps?.[0]) => createGame(versionOptions(set, seed, two, map));
const run = (s: GameState, turns: number) => { for (let i = 0; i < turns && s.winner === null; i++) resolveTurn(s, s.players.filter(p => p.alive && !p.wild).map(p => decideOrders(s, p.id))); return s; };
const ok = (set: CustomSet) => expect(checkCustomSet(parseCustomSet(JSON.parse(JSON.stringify(set))) as CustomSet).broken).toEqual([]);

describe('copying a mode', () => {
  for (const id of BASES) it(`${id}: a copy plays just like the mode it came from`, () => {
    const set = copyMode(id, 'Copy'), p = PRESETS.find(x => x.id === id)!;
    ok(set);
    const a = createGame({ seed: 7, players: two, prebuilt: presetTree(p), mechanics: presetMechanics(p), shapes: p.shapes, ...numberOptions(p.settings ?? {}) }), b = play(set, 7);
    expect({ ...b.settings, custom: undefined, prebuilt: undefined }).toEqual({ ...a.settings, custom: undefined, prebuilt: undefined });
    for (const k of ['units', 'buildings', 'knowledge', 'spells'] as const) expect(Object.keys(b.content[k] ?? {})).toEqual(Object.keys(a.content[k] ?? {}));
    run(a, 12); run(b, 12);
    expect(b.players.map(x => x.known)).toEqual(a.players.map(x => x.known));
    expect(Object.values(b.units).map(u => [u.type, u.tile])).toEqual(Object.values(a.units).map(u => [u.type, u.tile]));
  });
  it('survives a round trip, and strips what does not belong', () => {
    const set = copyMode('schools', 'A'); set.maps = [rolledMap('Isle', 5, 2, 'hex')];
    const back = parseCustomSet(JSON.parse(JSON.stringify(set))) as CustomSet;
    expect(back.trees).toEqual(set.trees); expect(back.numbers).toEqual(set.numbers); expect(back.maps![0].land).toBe(set.maps[0].land);
    const bad = parseCustomSet({ ...set, trees: [{ id: 'x"><b', name: 'n' }, { id: 'ok', name: '<b>Hi</b>', color: 'red;}', cityPower: 999 }], maps: [{ shape: 'hex', width: 8, height: 8, land: 'zz' }] }) as CustomSet;
    expect(bad.trees).toHaveLength(1); expect(bad.trees![0]).toMatchObject({ name: 'bHi/b', color: '#7a5a1a', cityPower: 20 }); expect(bad.maps).toBeUndefined();
  });
});

describe('units', () => {
  it('every ability the editor offers is one the grammar allows, and is read back as written', () => {
    const set = copyMode('schools', 'A');
    for (const a of ABILITIES) {
      const e = set.content.effects[abilityEffect(set, a, dflts(a.fields, set))];
      expect([a.id, validateEffect(e, 'unit', a.only === 'water' ? 'water' : 'land')]).toEqual([a.id, []]);
      expect(abilityOf(e)).toEqual({ kind: a, values: dflts(a.fields, set) });
      expect(e.text).not.toMatch(/[{}]|undefined/);
    }
  });
  it('a new unit can be trained at once, or taught on a tree', () => {
    const set = copyMode('schools', 'A'), u = addUnit(set, 'Dragon');
    setElement(set, u, 'air'); setRange(set, u, 2); setAbility(set, u, ABILITIES.find(a => a.id === 'rollAura')!, { n: 2 });
    let s = play(set); expect(canBuildUnit(s, s.players[0], u.id)).toBe(true);
    const k = teach(set, 'unit', u.id, 'death', 'hdnNecromancy');
    expect(sourceOf(set.content, 'unit', u.id)).toEqual({ from: 'discovery', id: k.id });
    expect(k.text).toContain('train the Dragon');
    ok(set); s = play(set);
    expect(canBuildUnit(s, s.players[0], u.id)).toBe(false);
    grantKnowledge(s, s.players[0], 'hdnNecromancy', ''); expect(withLane(s, s.players[0], 'death', () => researchable(s, s.players[0], k.id))).toBe(true);
    grantKnowledge(s, s.players[0], k.id, ''); expect(canBuildUnit(s, s.players[0], u.id)).toBe(true);
    makeBasic(set, 'unit', u.id); expect(sourceOf(set.content, 'unit', u.id)).toEqual({ from: 'start' });
  });
  it('taking units, buildings and trees away leaves nothing pointing at them', () => {
    const set = copyMode('schoolspells', 'A'), c = set.content;
    for (const id of Object.keys(c.units)) { removeUnit(set, id); ok(set); }
    expect(Object.keys(c.units)).toEqual([c.settler]);
    for (const id of Object.keys(c.buildings)) { removeBuilding(set, id); ok(set); }
    for (const t of ['holy', 'death', 'nature']) { removeTree(set, t); ok(set); }
    expect(Object.keys(c.knowledge)).toEqual([]);
    run(play(set), 5);
  });
});

describe('trees', () => {
  it('links discoveries, keeps the later ones to the right, and refuses circles', () => {
    const set = emptyVersion('A'), t = set.trees![0].id, c = set.content;
    const a = addDiscovery(set, t, 'A'), b = addDiscovery(set, t, 'B'), d = addDiscovery(set, t, 'D');
    expect([a.row, b.row, d.row]).toEqual([0, 1, 2]);
    expect(link(set, a.id, b.id)).toBe(''); expect(link(set, b.id, d.id)).toBe('');
    expect([a.col, b.col, d.col]).toEqual([0, 1, 2]);
    expect(link(set, d.id, a.id)).toMatch(/already comes after/);
    moveDiscovery(set, a.id, 3, 0); expect([b.col, d.col]).toEqual([4, 5]);
    moveDiscovery(set, b.id, 0, 0); expect(b.col).toBe(4);
    expect(link(set, a.id, d.id)).toBe(''); expect(d.needsAll).toBe(true);
    unlink(set, a.id, d.id); expect(d.needsAll).toBeUndefined();
    removeDiscovery(set, b.id); expect(parentsOf(c.knowledge[d.id])).toEqual([a.id]);
    ok(set);
  });
  it('a tree of its own is researched from what cities and buildings make', () => {
    const set = emptyVersion('A'), t = addTree(set, 'Fire');
    const k = addDiscovery(set, t.id, 'Spark');
    setBonus(set, k, BONUSES.find(b => b.id === 'each_production')!, { n: 3 });
    const b = addBuilding(set, 'Forge'); setPower(set, b, t.id, 4);
    ok(set);
    const s = play(set);
    const city = foundCity(s, 0, s.units[Object.keys(s.units)[0] as never].tile, true);
    expect(lanePower(s, s.players[0], t.id).total).toBe(2);
    city.buildings.push(b.id); expect(lanePower(s, s.players[0], t.id).total).toBe(6);
    const before = cityOutput(s, city, cityTiles(s, city)); grantKnowledge(s, s.players[0], k.id, ''); expect(cityOutput(s, city, cityTiles(s, city))).toBe(before + 3);
    const v = viewFor(s, 0); expect(v.noKnowledge).toBe(true); expect(v.lanes.map(l => l.name)).toEqual(['My tree', 'Fire']);
  });
  it('reads back every improvement it writes', () => {
    const set = copyMode('schools', 'A'), k = addDiscovery(set, 'holy', 'X'), b = addBuilding(set, 'Y');
    for (const x of BONUSES) { const host = x.for === 'building' ? b : k; host.bonuses = undefined; setBonus(set, host, x, dflts(x.fields, set)); expect(bonusOf(host.bonuses![0], x.for === 'building' ? 'building' : 'discovery')).toEqual({ kind: x, values: dflts(x.fields, set) }); expect(host.bonuses![0].text).not.toMatch(/[{}]|undefined/); }
    for (const x of Object.values(copyMode('schools', 'B').content.knowledge)) for (const y of x.bonuses ?? []) expect([x.name, !!bonusOf(y, 'discovery')]).toEqual([x.name, true]);
  });
});

describe('spells', () => {
  it('every kind of spell can be cast and does what it says', () => {
    for (const kind of SPELLS) {
      const set = copyMode('schools', 'A'), sp = addSpell(set, 'Test', 'holy');
      const v = dflts(kind.fields, set); setSpell(set, sp, kind, v);
      expect(spellKindOf(sp)).toEqual({ kind, values: v }); expect(sp.text).not.toMatch(/[{}]|undefined/);
      ok(set);
      const s = play(set), p = s.players[0], g = new Grid(s.grid);
      const home = Object.values(s.units).find(u => u.owner === 0)!.tile, foeHome = Object.values(s.units).find(u => u.owner === 1)!.tile;
      foundCity(s, 0, home, true); foundCity(s, 1, foeHome, true);
      for (const u of Object.values(s.units)) delete s.units[u.id];
      const near = g.neighbors(home).find(t => s.terrain[t] !== 'water')!, mine = spawnUnit(s, 0, 'hdnCrusader', near);
      const spot = g.within(home, 2).find(t => t !== home && t !== near)!;
      s.terrain[spot] = kind.id === 'reshape' ? 'plains' : 'forest'; if (kind.id === 'spoilFood') s.foodDeposits[spot] = 9;
      const foeNear = g.neighbors(near).find(t => t !== home && t !== spot && !unitAt(s, t))!; s.terrain[foeNear] = 'plains'; const foe = spawnUnit(s, 1, 'hdnSkeleton', foeNear);
      p.explored.fill(true); s.settings.mechanics!.fog = false;
      grantKnowledge(s, p, sourceOf(s.content, 'spell', sp.id).from === 'discovery' ? (sourceOf(s.content, 'spell', sp.id) as { id: string }).id : '', '');
      ((p.lanes ??= {}).holy ??= { ponderTopic: '', ponder: {}, barren: [] }).research = { progress: 99 } as never;
      const at: Record<SpellTarget, number | undefined> = { ownUnit: mine.tile, foeUnit: foe.tile, army: undefined, ownCity: home, foeCity: foeHome, realm: undefined, tile: spot };
      const before = JSON.stringify([s.units, s.cities, p.foodMods, s.players[1].foodMods, s.terrain, s.foodDeposits, s.fog]);
      castSpells(s, 0, [{ spell: sp.id, tile: at[kind.target] }]);
      expect([kind.id, p.spellReady?.[sp.id]]).toEqual([kind.id, s.turn + 1]);
      if (kind.id !== 'recall' && kind.id !== 'blind' && kind.id !== 'bolt') expect([kind.id, JSON.stringify([s.units, s.cities, p.foodMods, s.players[1].foodMods, s.terrain, s.foodDeposits, s.fog]) !== before]).toEqual([kind.id, true]);
      if (kind.id === 'summon') expect(unitAt(s, spot)?.owner).toBe(0);
      expect(viewFor(s, 0).spellSchools?.[0].name).toBe('Holy');
    }
  });
});

describe('painted maps', () => {
  const isle = () => { const m = blankMap('Isle', 'square', 12, 8); m.land = m.land.slice(0, 24) + 'w'.repeat(12) + m.land.slice(36); m.starts = [0, 95]; m.food = [1, 2]; m.resources = { stone: [14], altarHoly: [15] }; return m; };
  it('the match has the land, starts and resources that were painted, and nothing else', () => {
    const set = copyMode('schools', 'A'); set.maps = [isle()];
    const s = play(set);
    expect(s.terrain).toEqual(landOf(set.maps[0]));
    expect(Object.values(s.units).map(u => u.tile)).toEqual([0, 95]);
    expect(s.foodDeposits.flatMap((n, i) => (n > 0 ? [i] : []))).toEqual([1, 2]);
    expect(s.stones).toEqual([14]); expect(s.mapResources).toMatchObject({ altarHoly: [15], altarDeath: [] });
    expect(s.events[0].text).toContain('the painted map Isle of 96 tiles');
    run(s, 15);
  });
  it('says when it lacks starting places, cleans what it reads, and resizes', () => {
    const m = isle(); expect(mapProblems(m, 2)).toEqual([]); expect(mapProblems(m, 3)[0]).toMatch(/3 players need 3/);
    expect(mapResult(m, 4).starts).toHaveLength(4);
    expect(parseMap({ ...m, starts: [0, 30, 0, -4], food: [0, 5] })).toMatchObject({ starts: [0], food: [5] });
    const big = resizeMap(m, 14, 9); expect(big.land).toHaveLength(126); expect(big.starts).toEqual([0, 7 * 14 + 11]); expect(big.resources.stone).toEqual([16]);
  });
});

it('points out what a player could never reach', () => {
  const set = copyMode('schools', 'A'); expect(hints(set)).toEqual([]);
  addDiscovery(set, 'holy', 'Empty'); expect(hints(set).map(h => h.text)).toEqual(['Empty gives nothing yet: choose what it teaches.']);
  delete set.content.buildings.hdnSchoolHoly.basic; expect(hints(set)).toHaveLength(3);
});
