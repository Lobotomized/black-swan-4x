// Holy, Death and Nature: Spellbook. The schools' mode with Magic (spellbook) on: spells on each of the three
// trees, cast at once for mana of their school (or, with its shrine off, the power its tree has gathered).
import { describe, expect, it } from 'vitest';
import { castProblem, citiesOf, foodCap, gridOf, grantKnowledge, moveNow, movesLeftNow, playTurn, researchCost, researchable, shotDie, spawnUnit, startOfTurnUpkeep, terrainOk, unitAt, visibleTiles, withLane } from '../src/core/engine';
import { decideOrders } from '../src/ai/ai';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import { viewFor } from '../src/core/view';
import { validateContent } from '../src/gen/content';
import { createGame, resolveSetup } from '../src/gen/game';
import { SCHOOL_SKILLS, SCHOOL_SPELLS } from '../src/gen/schooltrees';
import type { GameState, Mechanics } from '../src/core/types';

const preset = PRESETS.find(p => p.id === 'schoolspells')!, plain = PRESETS.find(p => p.id === 'schools')!;
const game = (seed = 18, extra: Partial<Mechanics> = {}, ai = false) => createGame({ seed, players: [{ isAI: ai }, { isAI: true }], prebuilt: presetTree(preset), mechanics: { ...(presetMechanics(preset) as Mechanics), settlerStart: false, ...extra }, mapSize: 0.6 });
const NO_SHRINES = { shrineHoly: false, shrineDeath: false, shrineNature: false };
/** Player 0 knows every spell and has this much of each mana, and of each power gathered. */
function mage(s: GameState, power = 100) {
  for (const sp of SCHOOL_SPELLS) grantKnowledge(s, s.players[0], `${sp.id}K`, '');
  for (const t of ['holy', 'death', 'nature']) withLane(s, s.players[0], t, () => { s.players[0].research = { target: '', progress: power }; });
  s.players[0].schoolMana = { holy: power, death: power, nature: power };
  return s;
}
const gathered = (s: GameState, tree: string) => s.players[0].lanes![tree]!.research!.progress;
const cast = (s: GameState, spell: string, tile?: number) => moveNow(s, { player: 0, units: [], cities: [], casts: [{ spell, ...(tile !== undefined ? { tile } : {}) }] });
const freeNear = (s: GameState, n = 0) => gridOf(s).within(citiesOf(s, 0)[0].tile, 2).filter(t => terrainOk(s, 'land', t) && !unitAt(s, t) && t !== citiesOf(s, 0)[0].tile)[n];
const values = (d: { value: number }[]) => d.map(f => f.value);

describe('Holy, Death and Nature: Spellbook', () => {
  it('is the Schools mode with only the spellbook and its shrines added', () => {
    expect(presetTree(preset)).toBe(presetTree(plain));
    expect(preset.settings).toEqual(plain.settings);
    expect(presetMechanics(preset)).toEqual({ ...presetMechanics(plain), spells: true, shrineNature: true, shrineDeath: true, shrineHoly: true });
  });
  it('puts the spells on the trees, each in a free place, beside everything Schools has', () => {
    const s = game();
    // (nothing broken that Schools itself does not have)
    expect(validateContent(s.content)).toEqual(validateContent(game(18, { spells: false }).content));
    expect(Object.keys(s.content.spells!).sort()).toEqual(SCHOOL_SPELLS.map(x => x.id).sort());
    expect(['holy', 'death', 'nature'].map(t => SCHOOL_SPELLS.filter(x => x.tree === t).length)).toEqual([3, 3, 3]);
    const places = Object.values(s.content.knowledge).map(k => `${k.tree}:${k.col}:${k.row}`);
    expect(new Set(places).size).toBe(places.length);
    for (const k of SCHOOL_SKILLS) expect(s.content.knowledge[k.id]).toBeDefined();
    for (const sp of SCHOOL_SPELLS) withLane(s, s.players[0], sp.tree, () => {
      expect(researchCost(s, s.players[0], `${sp.id}K`)).toBe(sp.research);
      expect(researchable(s, s.players[0], `${sp.id}K`)).toBe(!sp.from);
    });
  });
  it('off leaves no trace: the match is the Schools match', () => {
    const s = game(18, { spells: false });
    expect(s.content.spells).toBeUndefined();
    expect(Object.values(s.content.knowledge).some(k => k.kind === 'spell')).toBe(false);
    const v = viewFor(s, 0);
    expect(v.spells).toBeNull(); expect(v.spellSchools).toBeUndefined();
    const st = (m: Mechanics) => JSON.stringify({ ...createGame({ seed: 5, players: [{ isAI: true }, { isAI: true }], prebuilt: 'schools', mechanics: m }) });
    expect(st({ ...(presetMechanics(preset) as Mechanics), spells: false })).toBe(st(presetMechanics(plain) as Mechanics));
  });
  it('Random turns the spellbook on in some matches and off in others', () => {
    const on = [...Array(30).keys()].map(seed => resolveSetup({ seed, prebuilt: 'schools', mechanics: { ...presetMechanics(preset), spells: 'random' } }).mechanics.spells);
    expect(new Set(on).size).toBe(2);
  });
  it('a cast is paid in mana of its school, not research, works at once, and once a turn', () => {
    const s = mage(game()), t = freeNear(s), u = spawnUnit(s, 0, 'hdnCrusader', t), was = values(u.attack);
    expect(cast(s, 'hdnHolyCrusade', t)).toBe(true);
    expect(values(u.attack)).toEqual(was.map(n => n + 1));
    expect(s.players[0].schoolMana).toEqual({ holy: 80, death: 100, nature: 100 });
    expect(gathered(s, 'holy')).toBe(100);
    expect(castProblem(s, s.players[0], { spell: 'hdnHolyCrusade', tile: t })).toMatch(/ready on turn/);
    expect(cast(s, 'hdnHolyCrusade', t)).toBe(false);
  });
  it('with a shrine off, that school pays with the power its tree gathered', () => {
    const s = mage(game(18, { shrineHoly: false })), t = freeNear(s); spawnUnit(s, 0, 'hdnCrusader', t);
    expect(cast(s, 'hdnHolyCrusade', t)).toBe(true);
    expect(gathered(s, 'holy')).toBe(80); expect(gathered(s, 'death')).toBe(100);
  });
  it('cannot be cast unlearned, or without the mana', () => {
    const s = game(), t = freeNear(s); spawnUnit(s, 0, 'hdnCrusader', t);
    expect(cast(s, 'hdnHolyCrusade', t)).toBe(false);
    mage(s, 5);
    expect(cast(s, 'hdnHolyCrusade', t)).toBe(false);
    expect(viewFor(s, 0).spells!.find(x => x.id === 'hdnHolyCrusade')!.problem).toBe('needs 20 Holy mana (you have 5)');
  });
  it('nor, with no shrines, without the power', () => {
    const s = mage(game(18, NO_SHRINES), 5), t = freeNear(s); spawnUnit(s, 0, 'hdnCrusader', t);
    expect(castProblem(s, s.players[0], { spell: 'hdnHolyCrusade', tile: t })).toBe('needs 20 Holy (5 gathered)');
    expect(cast(s, 'hdnHolyCrusade', t)).toBe(false);
  });
  it('Plague: any explored Food resource is destroyed for good, seen now or not', () => {
    const s = mage(game()), p = s.players[0], vis = visibleTiles(s, 0);
    const far = s.foodDeposits.findIndex((n, t) => n > 0 && !vis.has(t));
    p.explored[far] = false;
    expect(castProblem(s, p, { spell: 'hdnPlagueSpell', tile: far })).toBe('you have not explored there');
    p.explored[far] = true;
    expect(cast(s, 'hdnPlagueSpell', far)).toBe(true);
    expect(s.foodDeposits[far]).toBe(0); expect(p.schoolMana!.death).toBe(50);
    s.turn += 1;
    expect(castProblem(s, p, { spell: 'hdnPlagueSpell', tile: far })).toBe('needs a Food resource');
  });
  it('Hell on earth: -1 on every face of every enemy unit\'s Defense die for 5 turns, then back to what it was', () => {
    const s = mage(game(), 1000), mine = spawnUnit(s, 0, 'hdnBoar', freeNear(s)), foe = spawnUnit(s, 1, 'hdnElf', freeNear(s, 1));
    foe.defense = [{ value: 0 }, { value: 1 }, { value: 5 }];
    const was = [values(mine.defense), values(foe.attack), values(shotDie(s, foe)!)], walls = JSON.stringify(citiesOf(s, 1).map(c => c.defense)), far = Object.values(s.units).filter(u => u.owner === 1 && u !== foe).map(u => [u, values(u.defense)] as const);
    expect(cast(s, 'hdnHellOnEarth')).toBe(true);
    expect(values(foe.defense)).toEqual([0, 0, 4]);
    for (const [u, d] of far) expect(values(u.defense)).toEqual(d.map(n => Math.max(0, n - 1)));
    expect([values(mine.defense), values(foe.attack), values(shotDie(s, foe)!)]).toEqual(was);
    expect(JSON.stringify(citiesOf(s, 1).map(c => c.defense))).toBe(walls);
    s.turn += 1; startOfTurnUpkeep(s); cast(s, 'hdnHellOnEarth'); expect(values(foe.defense)).toEqual([0, 0, 3]); // casts add up
    s.turn += 4; startOfTurnUpkeep(s); expect(values(foe.defense)).toEqual([0, 0, 4]);
    s.turn += 1; startOfTurnUpkeep(s); expect(foe.defense).toEqual([{ value: 0 }, { value: 1 }, { value: 5 }]); expect(foe.wards).toBeUndefined();
  });
  it('Death: the enemy unit picked is destroyed, with no roll', () => {
    const s = mage(game()), at = freeNear(s), foe = spawnUnit(s, 1, 'hdnEnt', at), own = freeNear(s, 0), mine = spawnUnit(s, 0, 'hdnBoar', own);
    foe.defense = [{ value: 99 }]; foe.shield = 1;
    expect(castProblem(s, s.players[0], { spell: 'hdnDeath', tile: own })).toBe("needs a foe's unit");
    expect(cast(s, 'hdnDeath', at)).toBe(true);
    expect(s.units[foe.id]).toBeUndefined(); expect(s.units[mine.id]).toBeDefined();
    expect(s.players[0].schoolMana!.death).toBe(40);
  });
  it('without Food, the spells about Food are not in the match', () => {
    const ids = Object.keys(game(18, { food: false }).content.spells!);
    expect(ids).not.toContain('hdnPlagueSpell'); expect(ids).not.toContain('hdnFishesBreads'); expect(ids).toHaveLength(7);
  });
  it('Life out of nothing: a Wild Boar for good in any free explored forest, seen now or not', () => {
    const s = mage(game()), p = s.players[0], vis = visibleTiles(s, 0);
    const far = [...Array(s.terrain.length).keys()].find(t => !vis.has(t) && s.terrain[t] !== 'water' && !unitAt(s, t))!;
    s.terrain[far] = 'forest'; p.explored[far] = false;
    expect(castProblem(s, p, { spell: 'hdnLifeFromNothing', tile: far })).toBe('you have not explored there');
    p.explored[far] = true;
    expect(cast(s, 'hdnLifeFromNothing', far)).toBe(true);
    const boar = unitAt(s, far)!;
    expect(boar).toMatchObject({ type: 'hdnBoar', owner: 0 }); expect(boar.expires).toBeUndefined();
    expect(s.terrain[far]).toBe('forest'); expect(p.schoolMana!.nature).toBe(90);
    s.turn += 1;
    expect(castProblem(s, p, { spell: 'hdnLifeFromNothing', tile: far })).toBe('needs a free forest tile');
    const t = freeNear(s); s.terrain[t] = 'plains';
    expect(castProblem(s, p, { spell: 'hdnLifeFromNothing', tile: t })).toBe('needs a free forest tile');
  });
  it('Nature militant: the forest becomes plains and an Ent rises there for good', () => {
    const s = mage(game()), t = freeNear(s); s.terrain[t] = 'forest';
    expect(cast(s, 'hdnNatureMilitant', t)).toBe(true);
    expect(s.terrain[t]).toBe('plains');
    expect(unitAt(s, t)).toMatchObject({ type: 'hdnEnt', owner: 0 }); expect(unitAt(s, t)!.expires).toBeUndefined();
    expect(s.players[0].schoolMana!.nature).toBe(70);
  });
  it('Wall of Thorns: +3 on every face of the city of yours you pick for 5 turns, then back', () => {
    const s = mage(game()), mine = citiesOf(s, 0), before = mine.map(c => values(c.defense));
    const foes = JSON.stringify(citiesOf(s, 1).map(c => c.defense));
    const problem = (tile?: number) => castProblem(s, s.players[0], { spell: 'hdnWallOfThorns', ...(tile === undefined ? {} : { tile }) });
    expect(problem()).toBe('needs a target');
    expect(problem(freeNear(s))).toBe('needs one of your cities');
    const i = mine.length - 1, c = mine[i];
    expect(cast(s, 'hdnWallOfThorns', c.tile)).toBe(true);
    expect(mine.filter(x => x.wards)).toEqual([c]);
    expect(values(c.defense)).toEqual(before[i].map(n => n + 3));
    expect(JSON.stringify(citiesOf(s, 1).map(x => x.defense))).toBe(foes);
    expect(viewFor(s, 0).cities.find(x => x.id === c.id)!.wards).toEqual([{ amount: 3, until: s.turn + 5, name: 'Wall of Thorns' }]);
    expect(s.players[0].schoolMana!.nature).toBe(60);
    s.turn += 4; startOfTurnUpkeep(s); expect(values(c.defense)).toEqual(before[i].map(n => n + 3));
    s.turn += 1; startOfTurnUpkeep(s); expect(values(c.defense)).toEqual(before[i]); expect(c.wards).toBeUndefined();
  });
  it('5 loaves of bread and 2 fish: +20 Food for 5 turns, the one it is cast in included', () => {
    const s = mage(game()), cap = foodCap(s, 0);
    expect(cast(s, 'hdnFishesBreads')).toBe(true);
    expect(s.players[0].schoolMana!.holy).toBe(70);
    for (let i = 0; i < 5; i++) { expect(foodCap(s, 0)).toBe(cap + 20); s.turn += 1; }
    expect(foodCap(s, 0)).toBe(cap);
  });
  it('Blessing by the angels: +1 on every face of all dice of all your units and cities for 5 turns, then back', () => {
    const s = mage(game()), t = freeNear(s), u = spawnUnit(s, 0, 'hdnElf', t), foe = spawnUnit(s, 1, 'hdnBoar', freeNear(s, 1));
    const c = citiesOf(s, 0)[0], shot = values(shotDie(s, u)!), all = () => [u.attack, u.defense, c.defense, shotDie(s, u)!].map(values);
    const before = all(), foeWas = values(foe.attack);
    expect(shot.length).toBeGreaterThan(0);
    expect(cast(s, 'hdnAngelBlessing')).toBe(true);
    expect(all()).toEqual(before.map(d => d.map(n => n + 1)));
    expect(values(foe.attack)).toEqual(foeWas);
    expect(viewFor(s, 0).units.find(x => x.id === u.id)!.wards).toEqual([{ amount: 1, until: s.turn + 5, name: 'Blessing by the angels' }]);
    expect(s.players[0].schoolMana!.holy).toBe(50);
    s.turn += 4; startOfTurnUpkeep(s); expect(all()).toEqual(before.map(d => d.map(n => n + 1)));
    s.turn += 1; startOfTurnUpkeep(s); expect(all()).toEqual(before); expect(u.wards).toBeUndefined();
  });
  it('Holy crusade: +1 on every face of one unit\'s Attack die for 5 turns, more with each cast', () => {
    const s = mage(game(), 1000), t = freeNear(s), u = spawnUnit(s, 0, 'hdnCrusader', t), at = values(u.attack), df = values(u.defense);
    for (let i = 1; i <= 12; i++) {
      expect(cast(s, 'hdnHolyCrusade', t)).toBe(true);
      expect(values(u.attack)).toEqual(at.map(n => n + Math.min(i, 5))); // one cast a turn, each ending 5 turns after it was cast
      s.turn += 1; startOfTurnUpkeep(s);
    }
    expect(viewFor(s, 0).units.find(x => x.id === u.id)!.wards).toHaveLength(4);
    for (let left = 3; left >= 0; left--) { s.turn += 1; startOfTurnUpkeep(s); expect(values(u.attack)).toEqual(at.map(n => n + left)); }
    expect(u.wards).toBeUndefined();
    expect(values(u.defense)).toEqual(df);
    expect(s.players[0].schoolMana!.holy).toBe(1000 - 240);
    const t2 = freeNear(s, 0), v = spawnUnit(s, 0, 'hdnCrusader', t2); v.attack = [];
    expect(castProblem(s, s.players[0], { spell: 'hdnHolyCrusade', tile: t2 })).toBe('that unit has no Attack die');
  });
  it('the spells asked for follow their skills, at the costs asked for', () => {
    const s = game();
    for (const [id, after, learn, mana] of [['hdnFishesBreads', 'hdnFarmK', 30, 30], ['hdnAngelBlessing', 'hdnChurchK', 30, 50], ['hdnHolyCrusade', 'hdnKnighthood', 30, 20], ['hdnPlagueSpell', 'hdnPlagueK', 90, 50], ['hdnHellOnEarth', 'hdnCerberosK', 50, 50], ['hdnDeath', 'hdnReaperK', 90, 60], ['hdnLifeFromNothing', 'hdnBoarK', 20, 10], ['hdnWallOfThorns', 'hdnLivingWallK', 60, 40], ['hdnNatureMilitant', 'hdnEntK', 40, 30]] as const) {
      expect(s.content.knowledge[`${id}K`].sources).toEqual([`knowledge:${after}`]);
      expect(SCHOOL_SPELLS.find(x => x.id === id)).toMatchObject({ research: learn, cost: mana });
      expect(s.content.spells![id].treeCost).toBe(mana);
    }
  });
  it('the spellbook lists every spell by school, learned or not, with the mana each school has', () => {
    const s = game(); grantKnowledge(s, s.players[0], 'hdnPlagueSpellK', '');
    const book = viewFor(s, 0).spellSchools!;
    expect(book.map(b => b.name)).toEqual(['Holy', 'Death', 'Nature']);
    expect(book.flatMap(b => b.spells).filter(x => x.known).map(x => x.name)).toEqual(['Plague']);
    expect(viewFor(mage(s, 7), 0).spellSchools!.map(b => b.power)).toEqual([7, 7, 7]);
  });
  it('AI realms learn and cast the spells, and matches end', () => {
    const used = new Set<string>(); let ended = 0;
    for (const seed of [4, 5, 6]) { // (long enough to gather mana)
      const s = createGame({ seed, players: [{ isAI: true }, { isAI: true }], prebuilt: 'schools', mechanics: presetMechanics(preset), mapSize: 0.6 });
      for (let i = 0; i < 300 && s.winner === null; i++) {
        playTurn(s, [], decideOrders);
        for (const e of s.events) if (e.kind === 'spell') used.add(/ cast (.*)\./.exec(e.text)?.[1] ?? '');
        for (const p of s.players) for (const n of Object.values(p.schoolMana ?? {})) expect(n).toBeGreaterThanOrEqual(0);
      }
      if (s.winner !== null) ended++;
    }
    expect(ended).toBeGreaterThanOrEqual(2);
    used.delete('');
    expect(used.size).toBeGreaterThanOrEqual(3);
  }, 120000);
});
