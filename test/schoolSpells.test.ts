// Holy, Death and Nature: Spellbook. The schools' mode with Magic (spellbook) on: four spells on each of the three
// trees, cast at once for the power their tree has gathered.
import { describe, expect, it } from 'vitest';
import { castProblem, citiesOf, gridOf, grantKnowledge, moveNow, movesLeftNow, playTurn, researchCost, researchable, spawnUnit, terrainOk, unitAt, visibleTiles, withLane } from '../src/core/engine';
import { decideOrders } from '../src/ai/ai';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import { viewFor } from '../src/core/view';
import { validateContent } from '../src/gen/content';
import { createGame, resolveSetup } from '../src/gen/game';
import { SCHOOL_SKILLS, SCHOOL_SPELLS } from '../src/gen/schooltrees';
import type { GameState, Mechanics } from '../src/core/types';

const preset = PRESETS.find(p => p.id === 'schoolspells')!, plain = PRESETS.find(p => p.id === 'schools')!;
const game = (seed = 18, extra: Partial<Mechanics> = {}, ai = false) => createGame({ seed, players: [{ isAI: ai }, { isAI: true }], prebuilt: presetTree(preset), mechanics: { ...(presetMechanics(preset) as Mechanics), settlerStart: false, ...extra }, mapSize: 0.6 });
/** Player 0 knows every spell and has gathered this much of each power. */
function mage(s: GameState, power = 100) {
  for (const sp of SCHOOL_SPELLS) grantKnowledge(s, s.players[0], `${sp.id}K`, '');
  for (const t of ['holy', 'death', 'nature']) withLane(s, s.players[0], t, () => { s.players[0].research = { target: '', progress: power }; });
  return s;
}
const gathered = (s: GameState, tree: string) => s.players[0].lanes![tree]!.research!.progress;
const cast = (s: GameState, spell: string, tile?: number) => moveNow(s, { player: 0, units: [], cities: [], casts: [{ spell, ...(tile !== undefined ? { tile } : {}) }] });
const freeNear = (s: GameState, n = 0) => gridOf(s).within(citiesOf(s, 0)[0].tile, 2).filter(t => terrainOk(s, 'land', t) && !unitAt(s, t) && t !== citiesOf(s, 0)[0].tile)[n];
const values = (d: { value: number }[]) => d.map(f => f.value);

describe('Holy, Death and Nature: Spellbook', () => {
  it('is the Schools mode with only the spellbook added', () => {
    expect(presetTree(preset)).toBe(presetTree(plain));
    expect(preset.settings).toEqual(plain.settings);
    expect(presetMechanics(preset)).toEqual({ ...presetMechanics(plain), spells: true });
  });
  it('puts four spells on each tree, each in a free place, beside everything Schools has', () => {
    const s = game();
    // (nothing broken that Schools itself does not have)
    expect(validateContent(s.content)).toEqual(validateContent(game(18, { spells: false }).content));
    expect(Object.keys(s.content.spells!).sort()).toEqual(SCHOOL_SPELLS.map(x => x.id).sort());
    for (const t of ['holy', 'death', 'nature']) expect(SCHOOL_SPELLS.filter(x => x.tree === t)).toHaveLength(4);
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
  it('a cast is paid from the power its tree gathered, works at once and then rests', () => {
    const s = mage(game()), t = freeNear(s), u = spawnUnit(s, 0, 'hdnCrusader', t);
    expect(cast(s, 'hdnWard', t)).toBe(true);
    expect(s.units[u.id].shield).toBe(1);
    expect(gathered(s, 'holy')).toBe(94); expect(gathered(s, 'death')).toBe(100);
    expect(castProblem(s, s.players[0], { spell: 'hdnWard', tile: t })).toMatch(/ready on turn/);
    expect(cast(s, 'hdnWard', t)).toBe(false);
    expect(gathered(s, 'holy')).toBe(94);
  });
  it('cannot be cast unlearned, or without the power', () => {
    const s = game(), t = freeNear(s); spawnUnit(s, 0, 'hdnCrusader', t);
    expect(cast(s, 'hdnWard', t)).toBe(false);
    mage(s, 5);
    expect(castProblem(s, s.players[0], { spell: 'hdnWard', tile: t })).toBe('needs 6 Holy (5 gathered)');
    expect(cast(s, 'hdnWard', t)).toBe(false);
    expect(viewFor(s, 0).spells!.find(x => x.id === 'hdnWard')!.problem).toBe('needs 6 Holy (5 gathered)');
  });
  it('each spell does what it says', () => {
    const s = mage(game(18, { fog: false }), 1000), t = freeNear(s), foeAt = freeNear(s, 1);
    const u = spawnUnit(s, 0, 'hdnCrusader', t), foe = spawnUnit(s, 1, 'hdnBoar', foeAt), g = gridOf(s);
    const moves = movesLeftNow(s, u);
    cast(s, 'hdnMarch'); expect(movesLeftNow(s, u)).toBe(moves + 2);
    cast(s, 'hdnBarkskin', t); expect(values(u.defense).sort()).toEqual([3, 4, 4, 5]);
    cast(s, 'hdnWither', foeAt); expect(values(foe.attack)).toEqual([2, 3, 4, 5]);
    const beside = g.neighbors(foeAt).find(x => terrainOk(s, 'land', x) && !unitAt(s, x))!;
    const foe2 = spawnUnit(s, 1, 'hdnBoar', beside);
    cast(s, 'hdnPestilence', foeAt); expect(values(foe.attack)).toEqual([1, 2, 3, 4]); expect(values(foe2.defense)).toEqual([2, 3, 4, 5]);
    expect(values(u.attack)).toEqual([2, 3, 4, 5]);
    cast(s, 'hdnSanctuary'); expect(u.shield).toBe(1);
    foe.defense = [{ value: 0 }]; foe2.defense = [{ value: 0 }];
    cast(s, 'hdnSmite', foeAt); expect(s.units[foe.id]).toBeUndefined();
    cast(s, 'hdnDeathWord', beside); expect(s.units[foe2.id]).toBeUndefined();
    cast(s, 'hdnHarvestMoon'); expect(s.players[0].foodMods!.at(-1)).toMatchObject({ amount: 4 });
    s.terrain[foeAt] = 'plains';
    cast(s, 'hdnOvergrowth', foeAt); expect(s.terrain[foeAt]).toBe('forest');
    for (const [spell, type, turns] of [['hdnRaiseDead', 'hdnSkeleton', 5], ['hdnCallOfTheWild', 'hdnEnt', 6]] as const) {
      const at = freeNear(s, 2);
      expect(cast(s, spell, at)).toBe(true);
      const made = unitAt(s, at)!;
      expect(made).toMatchObject({ type, owner: 0, expires: s.turn + turns });
      expect(movesLeftNow(s, made)).toBe(0); // it acts from the next turn on
    }
  });
  it('the spellbook lists every spell by school, learned or not, with what each school has gathered', () => {
    const s = game(); grantKnowledge(s, s.players[0], 'hdnWitherK', '');
    const book = viewFor(s, 0).spellSchools!;
    expect(book.map(b => b.name)).toEqual(['Holy', 'Death', 'Nature']);
    expect(book.flatMap(b => b.spells).filter(x => x.known).map(x => x.name)).toEqual(['Wither']);
    expect(viewFor(mage(s, 7), 0).spellSchools!.map(b => b.power)).toEqual([7, 7, 7]);
  });
  it('AI realms learn and cast the spells, and matches end', () => {
    const used = new Set<string>(); let ended = 0;
    for (const seed of [1, 2, 3]) {
      const s = createGame({ seed, players: [{ isAI: true }, { isAI: true }], prebuilt: 'schools', mechanics: presetMechanics(preset), mapSize: 0.6 });
      for (let i = 0; i < 300 && s.winner === null; i++) {
        playTurn(s, [], decideOrders);
        for (const e of s.events) if (e.kind === 'spell') used.add(/ cast (.*)\./.exec(e.text)?.[1] ?? '');
        for (const p of s.players) for (const l of Object.values(p.lanes ?? {})) expect(l?.research?.progress ?? 0).toBeGreaterThanOrEqual(0);
      }
      if (s.winner !== null) ended++;
    }
    expect(ended).toBeGreaterThanOrEqual(2);
    used.delete('');
    expect(used.size).toBeGreaterThanOrEqual(4);
  }, 120000);
  it('sees only what its caster sees', () => {
    const s = mage(game()), hidden = [...Array(s.terrain.length).keys()].find(t => !visibleTiles(s, 0).has(t) && s.terrain[t] === 'plains')!;
    expect(castProblem(s, s.players[0], { spell: 'hdnRaiseDead', tile: hidden })).toBe('you cannot see there');
  });
});
