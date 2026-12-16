// Holy, Death and Nature: a Prebuilt skill and a preset. The knowledge tree goes; three hand-made trees (Holy, Death,
// Nature) take its place, each researched with its own power, which cities do not make.
import { describe, expect, it } from 'vitest';
import { createGame, resolveSetup } from '../src/gen/game';
import { SCHOOL_SKILLS, SCHOOL_UNITS } from '../src/gen/schooltrees';
import { canBuildBuilding, canBuildUnit, cityOutput, cityTiles, citiesOf, fire, foodCap, grantKnowledge, lanePower, playerUnitStats, researchCost, researchable, resolveTurn, spawnUnit, withLane } from '../src/core/engine';
import { runHooks } from '../src/core/rules';
import { combatRoll } from '../src/core/base/combat';
import { newFlags } from '../src/core/base/effects';
import { describeEffect, namerOf, validateEffect } from '../src/gen/effects';
import { restoreSchoolPrerequisites } from '../src/core/mech/schoolTrees';
import { advanceResearch, deliverWaitingDiscoveryUnits, ponderCandidates } from '../src/core/engine';
import { elementPenalty, gridOf, moveNow, movesLeftNow, raiseTargets, resolveStep, unitAt, validPath } from '../src/core/engine';
import { decideOrders } from '../src/ai/ai';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import { SKILL_CHOICES } from '../src/core/trees';
import { viewFor } from '../src/core/view';
import { buildingCard, unitCard, unitRole } from '../src/client/cards';
import { atlasSVG } from '../src/client/tree';
import { auraPreview } from '../src/client/auraPreview';
import { lookupUnitIcon } from '../src/core/unitIcons';
import { sigilSpec, sigilSVG } from '../src/client/ink';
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
  it('describes the Priest aura from its grammar in both the tree and unit card', () => {
    const s = game(18);
    const e = s.content.units.hdnPriest.effects.map(id => s.content.effects[id]).find(fx => fx.action.kind === 'rollAura')!;
    expect(validateEffect(e, 'unit')).toEqual([]);
    const text = describeEffect(e, namerOf(s.content));
    expect(text).toContain('+1 to attack, defense, and ranged rolls');
    const node = () => viewFor(s, 0).lanes.flatMap(l => l.atlas ?? []).find(n => n.id === 'hdnPriestK')!;
    expect(node().text).toContain(text);
    expect(node().text).toContain('+1 Holy');
    const summary = node().text;
    s.content.knowledge.hdnPriestK.text = 'Every Priest makes +1 Holy a turn.';
    delete s.content.effects[e.id];
    const priest = s.content.units.hdnPriest;
    priest.effects = priest.effects.filter(id => id !== e.id);
    restoreSchoolPrerequisites(s);
    restoreSchoolPrerequisites(s);
    expect(node().text).toBe(summary);
    expect(priest.effects.filter(id => id === e.id)).toHaveLength(1);
    expect(node().does).toContain(`${e.name}: ${text}`);
    learn(s, 0, 'Priest');
    expect(unitCard(viewFor(s, 0), 'hdnPriest')).toContain(text);
  });
  it('Wild Boars lose their weakest face in a forest fight, and say so in the tree and unit card', () => {
    const s = game(18);
    const e = s.content.units.hdnBoar.effects.map(id => s.content.effects[id]).find(fx => fx.action.kind === 'trimLowest')!;
    expect(validateEffect(e, 'unit')).toEqual([]);
    expect(e.text).toContain('in a forest');
    const node = () => viewFor(s, 0).lanes.flatMap(l => l.atlas ?? []).find(n => n.id === 'hdnBoarK')!;
    expect(node().text).toContain(e.text);
    // an older save without it gets it back, once
    s.content.units.hdnBoar.effects = [];
    restoreSchoolPrerequisites(s); restoreSchoolPrerequisites(s);
    expect(s.content.units.hdnBoar.effects).toEqual([e.id]);
    learn(s, 0, 'Boars');
    expect(unitCard(viewFor(s, 0), 'hdnBoar')).toContain(e.text);
    // the roll: never the 3 in a forest, the die itself untouched
    const forest = s.terrain.findIndex((t, i) => t === 'forest' && !unitAt(s, i));
    const boar = spawnUnit(s, 0, 'hdnBoar', forest);
    const rolls = new Set<number>();
    for (let i = 0; i < 80; i++) {
      const flags = newFlags();
      fire(s, 'combatStart', { player: 0, unit: boar, combat: flags, depth: 0 });
      for (const kind of ['attack', 'defense'] as const) { const r = combatRoll(s, boar, kind, flags); rolls.add(r.face.value); expect(boar[kind][r.index].value).toBe(r.face.value); }
    }
    expect([...rolls].sort()).toEqual([4, 5, 6]);
    expect(faces(boar.attack)).toEqual([3, 4, 5, 6]);
    expect(faces(boar.defense)).toEqual([3, 4, 5, 6]);
    // its die says so while it stands there, and only there
    const seen = () => viewFor(s, 0).units.find(u => u.id === boar.id)!;
    expect(seen().homeGround).toEqual({ attack: [0], defense: [0], why: 'Home Ground (forest)' });
    const card = unitCard(viewFor(s, 0), 'hdnBoar', seen());
    expect(card).toContain('▲ upgraded here: rolls 4-5-6');
    expect(card.match(/class="face aside"/g)).toHaveLength(2);
    boar.tile = s.terrain.findIndex((t, i) => t === 'plains' && !unitAt(s, i));
    expect(seen().homeGround).toBeUndefined();
    expect(unitCard(viewFor(s, 0), 'hdnBoar', seen())).not.toContain('upgraded here');
  });
  it('uses current adjacent friendly auras for each unit die without stacking or changing faces', () => {
    const s = game(18), tile = citiesOf(s, 0)[0].tile, grid = gridOf(s);
    const [a, b] = grid.neighbors(tile);
    const elf = spawnUnit(s, 0, 'hdnElf', tile), priest = spawnUnit(s, 0, 'hdnPriest', a);
    const bonus = (u: Unit, kind: 'attack' | 'defense', shot = false) => {
      const r = combatRoll(s, u, kind, newFlags(), shot ? s.content.units[u.type].shot : undefined);
      return r.value - r.face.value;
    };
    expect(bonus(priest, 'attack')).toBe(0);
    const other = spawnUnit(s, 0, 'hdnPriest', b);
    expect(bonus(elf, 'attack')).toBe(1);
    expect(bonus(elf, 'defense')).toBe(1);
    expect(bonus(elf, 'attack', true)).toBe(1);
    priest.tile = citiesOf(s, 1)[0].tile;
    expect(bonus(elf, 'attack')).toBe(1);
    delete s.units[other.id];
    spawnUnit(s, 1, 'hdnPriest', a);
    expect(bonus(elf, 'attack')).toBe(0);
  });
  it('previews custom roll auras and generals, showing only effective gains and losses', () => {
    const s = game(18, { generals: true }), g = gridOf(s);
    const tile = citiesOf(s, 0)[0].tile, [a, b] = g.neighbors(tile);
    const ally = spawnUnit(s, 0, 'hdnElf', tile), backup = spawnUnit(s, 0, 'hdnPriest', b);
    const source = spawnUnit(s, 0, 'hdnAngel', a);
    s.content.effects.customAura = { ...s.content.effects.hdnRollAura1, id: 'customAura', action: { kind: 'rollAura', amount: 3 } };
    s.content.units[source.type].effects.push('customAura');
    source.general = true;
    const far = citiesOf(s, 1)[0].tile;
    const preview = (end?: number) => auraPreview(g, viewFor(s, 0).units, source.id, end);
    expect(preview().get(ally.id)?.map(m => m.text)).toEqual(['+3 roll', '+15% strength']);
    expect(preview(far).get(ally.id)?.map(m => m.delta)).toEqual([-2, -15]);
    expect(preview(far).get(source.id)?.map(m => m.text)).toEqual(['+15% strength']);
    source.tile = far;
    expect(preview(a).get(ally.id)?.map(m => m.delta)).toEqual([2, 15]);
    backup.carriedBy = ally.id;
    expect(preview(a).get(ally.id)?.[0].delta).toBe(3);
    const enemyView = viewFor(s, 1).units.find(u => u.id === source.id);
    expect(enemyView).toBeDefined();
    expect(enemyView?.auras).toBeUndefined();
  });
  it('describes practical roles without comparing undiscovered die faces', () => {
    const s = game(18);
    learn(s, 0, 'Ent'); learn(s, 0, 'Faeries');
    const types = viewFor(s, 0).unitTypes;
    expect(unitRole(types.hdnFaeries)).toContain('Scout ahead');
    expect(unitRole(types.hdnEnt)).toContain('slow to redeploy');
    expect(unitRole({ ...types.hdnEnt, attack: [null] })).not.toContain('stronger on defense');
  });
  it.each(['hdnAngel', 'hdnFaeries'])('%s can cross water and return to land on the same move', type => {
    const s = game(18, { instantMoves: true }), grid = gridOf(s), start = citiesOf(s, 0)[0].tile;
    const empty = (t: number) => !unitAt(s, t) && !Object.values(s.cities).some(c => c.tile === t);
    const water = grid.neighbors(start).find(empty)!, land = grid.neighbors(water).find(empty)!;
    s.terrain[water] = 'water';
    s.terrain[land] = 'plains';
    const u = spawnUnit(s, 0, type, start);
    const view = viewFor(s, 0);
    const detail = view.lanes.flatMap(l => l.atlas ?? []).find(n => n.id === `${type}K`)!.detail;
    expect(detail).toContain('(Flying): Can move and end its turn on land or water');
    expect(unitCard(view, type, view.units.find(x => x.id === u.id))).toContain('<b>Flying:</b> Can move and end its turn on land or water');
    expect(validPath(s, u, [water, land])).toEqual([water, land]);
    const step = (tile: number) => moveNow(s, { player: 0, units: [{ unit: u.id, path: [tile] }], cities: [] });
    expect(step(water)).toBe(true);
    expect(u.tile).toBe(water);
    expect(elementPenalty(s, u)).toBe(0);
    expect(u.carriedBy).toBeUndefined();
    expect(step(land)).toBe(true);
    expect(u.tile).toBe(land);
    expect(validPath(s, spawnUnit(s, 0, 'hdnSkeleton', start), [water])).toEqual([]);
  });
  const summoner = (instantMoves: boolean) => {
    const s = game(18, { instantMoves });
    const u = spawnUnit(s, 0, 'hdnNecromancer', citiesOf(s, 0)[0].tile);
    const sites = gridOf(s).neighbors(u.tile).filter(t => !unitAt(s, t));
    sites.forEach(t => { s.terrain[t] = 'plains'; });
    const order = (type: string, tile: number) => ({ player: 0, units: [{ unit: u.id, raise: { type, tile } }], cities: [] });
    return { s, u, sites, order };
  };
  it('raises either skeleton exactly where clicked, spending the whole turn only on success', () => {
    const { s, u, sites: [a, b], order } = summoner(true);
    expect(viewFor(s, 0).units.find(x => x.id === u.id)?.raiseTargets).toContain(a);
    for (const invalid of [order('hdnSkeleton', u.tile), order('hdnSkeleton', -1), order('hdnAngel', a)]) expect(moveNow(s, invalid)).toBe(false);
    s.terrain[a] = 'water';
    expect(moveNow(s, order('hdnSkeleton', a))).toBe(false);
    s.terrain[a] = 'plains';
    expect(movesLeftNow(s, u)).toBe(2);
    expect(moveNow(s, order('hdnSkeleton', a))).toBe(true);
    expect(unitAt(s, a)).toMatchObject({ type: 'hdnSkeleton', owner: 0 });
    expect(movesLeftNow(s, u)).toBe(0);
    expect(moveNow(s, order('hdnSkelArcher', b))).toBe(false);
    resolveStep(s, [order('hdnSkelArcher', b)]);
    expect(unitAt(s, b)).toBeUndefined();
    resolveStep(s, []);
    expect(moveNow(s, order('hdnSkelArcher', b))).toBe(true);
    expect(unitAt(s, b)).toMatchObject({ type: 'hdnSkelArcher', owner: 0 });
  });
  it('requires unspent movement and resolves a queued summon only once', () => {
    const { s, u, sites: [a, b], order } = summoner(false);
    s.spentNow = { [u.id]: 1 };
    expect(raiseTargets(s, u)).toEqual([]);
    delete s.spentNow;
    const q = order('hdnSkelArcher', b);
    q.units.push(...order('hdnSkeleton', a).units);
    resolveStep(s, [q]);
    expect(unitAt(s, b)?.type).toBe('hdnSkelArcher');
    expect(unitAt(s, a)).toBeUndefined();
  });
  it('gives each trainable school unit its own emblem from the matching family', () => {
    const s = game(1);
    const families = { nature: 'Nature', death: 'Necromancy', holy: 'Holy' };
    const paths = new Set<string>();
    const trained = SCHOOL_UNITS.filter(u => !u.basic); // basic units (the Ship) belong to no tree
    for (const { id } of trained) {
      const unit = s.content.units[id];
      const icon = lookupUnitIcon(unit.icon, unit.sigil)!;
      expect(icon.family).toBe(families[SCHOOL_SKILLS.find(k => k.unit === id || k.repeatableUnit === id)!.tree]);
      expect(sigilSVG(sigilSpec(unit), '#456')).toContain(icon.path);
      paths.add(icon.path);
    }
    expect(paths.size).toBe(trained.length);
  });
  it('reproduces an entire emblem set by seed and redraws each motif in another match', () => {
    const designs = (seed: number) => {
      const { content } = game(seed);
      return SCHOOL_UNITS.filter(u => !u.basic).map(({ id }) => {
        const u = content.units[id];
        return lookupUnitIcon(u.icon, u.sigil)!.path;
      });
    };
    const a = designs(101), b = designs(202);
    expect(designs(101)).toEqual(a);
    a.forEach((path, i) => expect(path).not.toBe(b[i]));
  });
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
    expect(Object.keys(s.content.units).filter(u => canBuildUnit(s, p, u))).toEqual([s.content.settler, 'sbShip']);
    build(s, 0, 'School of Death');
    for (const t of ['holy', 'death', 'nature']) expect(power(s, 0, t)).toBe(t === 'death' ? 2 : 0);
    const v = viewFor(s, 0);
    expect(v.noKnowledge).toBe(true);
    expect(v.lanes.map(l => l.name)).toEqual(['Holy', 'Death', 'Nature']);
  });
  it('lists each unlocked unit and building at its own production cost, separate from research', () => {
    const s = game(3), reaper = s.content.knowledge[kid(s, 'Reaper')];
    reaper.bundle = [kid(s, 'Bone Factory')];
    const view = viewFor(s, 0), death = view.lanes.find(l => l.id === 'death')!, atlas = death.atlas!;
    const chosen = atlas.find(n => n.id === reaper.id)!;
    const overview = atlasSVG({ ...view, atlas: [chosen], research: death.research });
    expect(overview).toContain(`${chosen.cost} research`);
    expect(overview).not.toContain('production');
    expect(chosen.productionCosts).toEqual([
      { kind: 'unit', name: 'Reaper', cost: s.content.units.hdnReaper.cost },
      { kind: 'building', name: 'Bone Factory', cost: s.content.buildings.hdnBoneFactory.cost },
    ]);
    expect(atlas.find(n => n.name === 'Necromancy')!.productionCosts).toBeUndefined();
  });
  it('grants an Angel per paid Holy completion without making Angels trainable', () => {
    const s = game(2), p = s.players[0], id = kid(s, 'Angel');
    learn(s, 0, 'Priest');
    const cost = SCHOOL_SKILLS.find(k => k.id === id)!.cost;
    const city = citiesOf(s, 0)[0];
    for (const t of gridOf(s).neighbors(city.tile)) s.terrain[t] = 'plains';
    for (const count of [1, 2]) {
      withLane(s, p, 'holy', () => {
        p.research = { target: id, progress: cost - 1 };
        advanceResearch(s, p);
        expect(p.research.target).toBe(id);
        p.research.progress += 1;
        advanceResearch(s, p);
        expect(p.research).toEqual({ target: '', progress: 0 });
      });
      const angels = Object.values(s.units).filter(u => u.owner === p.id && u.type === 'hdnAngel');
      expect(angels).toHaveLength(count);
      expect(angels.every(u => gridOf(s).distance(u.tile, city.tile) <= 1)).toBe(true);
      expect(p.known.filter(k => k === id)).toHaveLength(1);
      expect(canBuildUnit(s, p, 'hdnAngel')).toBe(false);
      expect(viewFor(s, 0).lanes.find(l => l.id === 'holy')!.atlas!.find(n => n.id === id)).toMatchObject({ known: true, open: true, path: [id], cost });
    }
  });
  it('supports a repeatable reward in ordinary pondering and preserves an unplaced unit across saves', () => {
    const s = createGame({ seed: 42, players: two, mechanics: { settlerStart: false } }), p = s.players[0];
    const id = 'reinforcements', type = s.content.settler;
    s.content.knowledge[id] = { id, name: 'Reinforcements', tier: 1, kind: 'bonus', sources: ['everything'], related: [], unlocks: {}, text: '', repeatableUnit: type };
    const city = citiesOf(s, p.id)[0];
    for (const t of gridOf(s).within(city.tile, 1)) if (!unitAt(s, t)) spawnUnit(s, p.id, type, t);
    grantKnowledge(s, p, id, 'everything');
    expect(ponderCandidates(s, p, 'everything').some(k => k.id === id)).toBe(true);
    expect(p.pendingDiscoveryUnits).toEqual([type]);
    const resumed = JSON.parse(JSON.stringify(s)) as GameState;
    delete resumed.units[unitAt(resumed, city.tile)!.id];
    deliverWaitingDiscoveryUnits(resumed, resumed.players[0]);
    expect(unitAt(resumed, city.tile)?.type).toBe(type);
    expect(resumed.players[0].pendingDiscoveryUnits).toBeUndefined();
  });
  it.each([false, true])('can study Necromancer immediately after Plague Doctor (legacy save: %s)', legacy => {
    const s = game(11), k = s.content.knowledge.hdnNecromancerK;
    learn(s, 0, 'Necromancy');
    learn(s, 0, 'Plague Doctor');
    if (legacy) {
      k.sources = ['knowledge:hdnCerberosK'];
      expect(withLane(s, s.players[0], 'death', () => researchable(s, s.players[0], k.id))).toBe(false);
      restoreSchoolPrerequisites(s);
    }
    const death = () => viewFor(s, 0).lanes.find(l => l.id === 'death')!;
    expect(death().atlas!.find(n => n.id === k.id)).toMatchObject({ open: true, path: [k.id] });
    resolveStep(s, [{ player: 0, units: [], cities: [], lanes: { death: { research: k.id } } }]);
    expect(death().research).toMatchObject({ target: k.id, step: k.id });
  });
  it('shows building-specific discovery bonuses without revealing later upgrades', () => {
    const s = game(3), wall = bid(s, 'Living Wall'), factory = bid(s, 'Bone Factory');
    const defense = 'Each city with a Living Wall: +1 on every face of its defence die.';
    const upgrade = 'Each city with a Living Wall: +2 production.';
    s.content.knowledge[kid(s, 'Weeds Everywhere')].bonuses!.push({ scope: 'building', building: wall, production: 2, text: upgrade });
    const preview = () => viewFor(s, 0).lanes.find(l => l.id === 'nature')!.atlas!.find(n => n.name === 'Living Wall')!.does;
    expect(preview()).toEqual([defense]);
    learn(s, 0, 'Living Wall');
    expect(preview()).toEqual([defense]);
    expect(buildingCard(viewFor(s, 0), wall)).toContain(defense);
    expect(buildingCard(viewFor(s, 0), wall)).not.toContain(upgrade);
    learn(s, 0, 'Weeds Everywhere');
    learn(s, 0, 'Bone Factory');
    const v = viewFor(s, 0);
    expect(v.buildings[wall].abilityText).toEqual([defense, upgrade]);
    expect(v.buildings[factory].abilityText).toEqual(['Each city with a Bone Factory: +2 production.']);
  });
  it('a building holds what it does; the skill that unlocks it only lets cities build it', async () => {
    const { knowledgeDoes } = await import('../src/client/cards');
    const s = game(3), wall = bid(s, 'Living Wall'), factory = bid(s, 'Bone Factory');
    expect(s.content.buildings[wall].bonuses).toEqual([{ scope: 'building', building: wall, raise: 1, text: 'Each city with a Living Wall: +1 on every face of its defence die.' }]);
    expect(s.content.buildings[factory].bonuses).toEqual([{ scope: 'building', building: factory, production: 2, text: 'Each city with a Bone Factory: +2 production.' }]);
    for (const k of [kid(s, 'Living Wall'), kid(s, 'Bone Factory')]) expect(s.content.knowledge[k].bonuses).toBeUndefined();
    // its research result still says what the building does
    learn(s, 0, 'Bone Factory');
    expect(knowledgeDoes(viewFor(s, 0), kid(s, 'Bone Factory')).map(d => d.text)).toContain('Each city with a Bone Factory: +2 production.');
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

describe('Holy, Death and Nature: research results say what bonus skills do', () => {
  it('a learned bonus skill (Necromancy and the rest) names its bonus, not "does nothing by itself"', async () => {
    const { knowledgeDoes } = await import('../src/client/cards');
    const s = game(23);
    for (const sk of SCHOOL_SKILLS.filter(x => x.bonuses?.length)) {
      const def = s.content.knowledge[sk.id];
      if (!def.bonuses?.length) continue; // a bonus its tree could not resolve gives nothing to say
      learn(s, 0, sk.name);
      const k = viewFor(s, 0).knowledge.find(x => x.id === sk.id)!;
      expect(knowledgeDoes(viewFor(s, 0), k.id).map(d => d.text)).toEqual(expect.arrayContaining(def.bonuses.map(b => b.text)));
    }
    learn(s, 0, 'Necromancy');
    expect(knowledgeDoes(viewFor(s, 0), 'hdnNecromancy')[0].text).toBe('Each city: +1 Death a turn.');
  });
});

describe('Holy, Death and Nature: Drink Light', () => {
  it('gives +3 Food for each city with a Moonwell, and its research result says so', async () => {
    const { knowledgeDoes } = await import('../src/client/cards');
    const s = game(31);
    expect(s.content.knowledge.hdnDrinkLight.bonuses?.[0]).toMatchObject({ scope: 'building', building: 'hdnMoonwell', resource: 'food', amount: 3 });
    build(s, 0, 'Moonwell');
    const food = foodCap(s, 0);
    learn(s, 0, 'Drink Light');
    expect(foodCap(s, 0)).toBe(food + 3);
    expect(knowledgeDoes(viewFor(s, 0), 'hdnDrinkLight')[0].text).toBe('Each city with moonwell: +3 Food.');
  });
});
