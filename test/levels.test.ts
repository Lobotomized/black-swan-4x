// Unit levels (an option, off by default): units gain experience from kills and rise in levels along their kind's
// own progression (stats in play, or a new ability). Level-up choice lets the owner pick each level's gain; Experience
// from says whether only the killer gains, or every unit of the realm. Which kinds, how many levels and how many kills
// a level takes are set per match on the start menu, and per unit in a set.
import { describe, expect, it } from 'vitest';
import { creditKill, hasLevels, killUnit, levelChoices, levelReady, levelUp, maxHp, passives, progressionOf, spawnUnit, unitAt, unitSight } from '../src/core/engine';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import { createGame, resolveSetup } from '../src/gen/game';
import { formatProgression, parseProgression } from '../src/gen/levels';
import { viewFor } from '../src/core/view';
import { unitCard } from '../src/client/cards';
import { decideOrders } from '../src/ai/ai';
import { playTurn, resolveTurn, activePlayer, sequentialOn } from '../src/core/engine';
import type { GameState, Mechanics, Unit } from '../src/core/types';

const two = [{ isAI: true }, { isAI: true }];
const humanAi = [{ isAI: false }, { isAI: true }];
const preset = PRESETS.find(p => p.id === 'schools')!;
const schools = (extra: Partial<Record<keyof Mechanics, boolean>> = {}, expansion = {}, seed = 18) =>
  createGame({ seed, players: two, prebuilt: presetTree(preset), mechanics: { ...(presetMechanics(preset) as unknown as Partial<Mechanics>), settlerStart: false, ...extra }, expansion, mapSize: 0.6 });
const generated = (m: Partial<Record<keyof Mechanics, boolean>>, expansion = {}, seed = 5, players = two) => createGame({ seed, players, mechanics: { monstersLand: false, ...m }, expansion });
const free = (s: GameState, skip: number[] = []) => s.terrain.findIndex((x, i) => x === 'plains' && !skip.includes(i) && !unitAt(s, i) && !Object.values(s.cities).some(c => c.tile === i));
function play(s: GameState, rounds: number) {
  for (let i = 0; i < rounds && s.winner === null; i++) {
    if (sequentialOn(s)) resolveTurn(s, [decideOrders(s, activePlayer(s))]);
    else playTurn(s, [], decideOrders);
  }
}
const fighter = (s: GameState) => Object.values(s.content.units).find(u => (u.levels?.length ?? 0) > 0)!;
/** a unit of `pid` kills a fresh foe `n` times */
function kills(s: GameState, killer: Unit, n: number) {
  for (let i = 0; i < n; i++) { const t = free(s, [killer.tile]); const foe = spawnUnit(s, 1 - killer.owner, killer.type, t); killUnit(s, foe, killer); }
}

describe('Unit levels', () => {
  it('is off by default, and each switch is On / Off / Random on the menu; the choice and shared experience need levels', () => {
    for (const id of ['unitLevels', 'levelChoice', 'levelShared'] as const) {
      expect(resolveSetup({ seed: 3 }).mechanics[id]).toBe(false);
      expect(resolveSetup({ seed: 3, mechanics: { [id]: 'random' } }).mechanics[id]).toEqual(expect.any(Boolean));
    }
    expect(resolveSetup({ seed: 3, mechanics: { unitLevels: true, levelChoice: true, levelShared: true } }).mechanics).toMatchObject({ unitLevels: true, levelChoice: true, levelShared: true });
    expect(resolveSetup({ seed: 3, mechanics: { levelChoice: true, levelShared: true } }).mechanics).toMatchObject({ levelChoice: false, levelShared: false });
  });

  it('off leaves no trace: no progressions, no experience, nothing in the view, the same match as before', () => {
    const off = generated({ unitLevels: false, levelChoice: true, levelShared: true }), plain = generated({});
    expect(Object.values(off.content.units).some(u => u.levels !== undefined)).toBe(false);
    expect(off.settings.levels).toBeUndefined();
    play(off, 12); play(plain, 12);
    expect(off.turn).toBeGreaterThan(5);
    expect(JSON.stringify(off)).toBe(JSON.stringify(plain));
    expect(Object.values(off.units).some(u => u.levelXp !== undefined || u.level !== undefined || u.skills !== undefined)).toBe(false);
    const v = viewFor(off, 0);
    expect(Object.values(v.unitTypes).some(t => t.levels !== undefined)).toBe(false);
    expect(v.units.some(u => u.level !== undefined)).toBe(false);
    expect(JSON.stringify(generated({ unitLevels: false }, { levelUnits: 100, levelMax: 9, levelKills: 1 }).content)).toBe(JSON.stringify(generated({}).content));
  });

  it('on: the share of kinds with levels and the number of levels follow the settings, from the seed; only stats in play', () => {
    const all = generated({ unitLevels: true }, { levelUnits: 100, levelMax: 4, levelKills: 3 });
    const kinds = Object.values(all.content.units).filter(u => (u.levels?.length ?? 0) > 0);
    expect(kinds.length).toBeGreaterThan(2);
    for (const u of kinds) {
      expect(u.monster || u.canFound || u.canWork).toBeFalsy();
      expect(u.levels!.length).toBe(4);
      for (const st of u.levels!) for (const g of st) if ('stat' in g) expect(['attack', 'defense', 'movement', 'vision']).toContain(g.stat);
    }
    expect(Object.values(all.content.units).filter(u => u.monster || u.canFound).every(u => !u.levels?.length)).toBe(true);
    expect(all.settings.levels).toEqual({ units: 100, max: 4, kills: 3 });
    expect(all.events.find(e => e.kind === 'world')!.text).toContain('; unit levels: ');
    // some level teaches an ability
    expect(kinds.some(u => u.levels!.some(st => st.some(g => 'skill' in g)))).toBe(true);
    expect(Object.values(generated({ unitLevels: true }, { levelUnits: 0 }).content.units).some(u => u.levels?.length)).toBe(false);
    expect(JSON.stringify(generated({ unitLevels: true }, { levelUnits: 50 }).content)).toBe(JSON.stringify(generated({ unitLevels: true }, { levelUnits: 50 }).content));
    // health battles and one Power die: Health may come up, Defense never
    const hp = generated({ unitLevels: true, sequential: true, health: true, onePower: true }, { levelMax: 10 });
    const gains = Object.values(hp.content.units).flatMap(u => (u.levels ?? []).flat()).flatMap(g => 'stat' in g ? [g.stat] : []);
    expect(gains).toContain('health');
    expect(gains).not.toContain('defense');
  });

  it('kills give experience; each level gives its gain at once without the choice', () => {
    const s = generated({ unitLevels: true }, { levelKills: 2 });
    const kind = fighter(s);
    const u = spawnUnit(s, 0, kind.id, free(s));
    const before = { atk: u.attack.map(f => f.value).reduce((a, b) => a + b, 0), mv: u.movement };
    kills(s, u, 1);
    expect(u.levelXp).toBe(1);
    expect(u.level ?? 0).toBe(0);
    kills(s, u, 1);
    expect(u.level).toBe(1);
    const g = kind.levels![0][0];
    if ('stat' in g) expect(u.levelGains?.[g.stat]).toBe(g.amount);
    else expect(u.skills).toContain(g.skill);
    if ('stat' in g && g.stat === 'attack') expect(u.attack.map(f => f.value).reduce((a, b) => a + b, 0)).toBe(before.atk + g.amount);
    if ('stat' in g && g.stat === 'movement') expect(u.movement).toBe(before.mv + 1);
    expect(s.events.some(e => e.kind === 'level')).toBe(true);
    // the next level takes 2 more kills; levels stop at the end of the progression
    kills(s, u, 20);
    expect(u.level).toBe(progressionOf(s, kind.id).length);
    expect(levelReady(s, u)).toBe(false);
    const v = viewFor(s, 0);
    const vu = v.units.find(x => x.id === u.id)!;
    expect(vu.level).toMatchObject({ level: 5, max: 5, next: null });
    expect(unitCard(v, kind.id, vu)).toContain('⬆ Level 5</b> of 5');
  });

  it('a learned ability works like its own (a passive), and Health and Vision gains raise those', () => {
    const s = generated({ unitLevels: true, sequential: true, health: true, fog: true, unitVision: true });
    const kind = fighter(s);
    const u = spawnUnit(s, 0, kind.id, free(s));
    const tough = Object.values(s.content.effects).find(e => e.trigger === 'passive' && !['sight', 'toughness'].includes(e.action.kind) && !kind.effects.includes(e.id))!;
    s.content.units[kind.id] = { ...kind, levels: [[{ skill: tough.id }], [{ stat: 'health', amount: 2 }], [{ stat: 'vision', amount: 1 }]] };
    const hp0 = maxHp(s, u), sight0 = unitSight(s, u), had = passives(s, u, tough.action.kind).length;
    u.levelXp = 99;
    levelUp(s, 0, u.id, 0); levelUp(s, 0, u.id, 0); levelUp(s, 0, u.id, 0);
    expect(passives(s, u, tough.action.kind).length).toBe(had + 1);
    expect(maxHp(s, u)).toBe(hp0 + 2);
    expect(unitSight(s, u)).toBe(sight0 + 1);
  });

  it('with Level-up choice the player picks the gain (the AI picks its own at once)', () => {
    const s = generated({ unitLevels: true, levelChoice: true }, { levelKills: 1 }, 5, humanAi);
    const kind = fighter(s);
    const mine = spawnUnit(s, 0, kind.id, free(s));
    kills(s, mine, 1);
    expect(mine.level ?? 0).toBe(0);
    const ch = levelChoices(s, mine);
    expect(ch.length).toBeGreaterThan(1);
    const v = viewFor(s, 0);
    expect(v.units.find(x => x.id === mine.id)!.level!.choices!.length).toBe(ch.length);
    const pick = kind.levels![0].indexOf(ch[ch.length - 1]);
    expect(levelUp(s, 1, mine.id, pick)).toBe(false); // not the owner
    expect(levelUp(s, 0, mine.id, pick)).toBe(true);
    expect(mine.level).toBe(1);
    // the AI's unit levels at once
    const theirs = spawnUnit(s, 1, kind.id, free(s));
    kills(s, theirs, 1);
    expect(theirs.level).toBe(1);
  });

  it('experience from own kills, or from any kill by the realm', () => {
    for (const shared of [false, true]) {
      const s = generated({ unitLevels: true, levelShared: shared }, { levelKills: 5 });
      const kind = fighter(s);
      const a = spawnUnit(s, 0, kind.id, free(s)), b = spawnUnit(s, 0, kind.id, free(s));
      kills(s, a, 2);
      expect(a.levelXp).toBe(2);
      expect(b.levelXp ?? 0).toBe(shared ? 2 : 0);
    }
    // no experience for a unit of another realm, or from nothing
    const s = generated({ unitLevels: true, levelShared: true });
    const u = spawnUnit(s, 0, fighter(s).id, free(s));
    creditKill(s, undefined, u);
    expect(u.levelXp).toBeUndefined();
  });

  it('a kind that says its own progression keeps it (a set), and the editor text reads and writes it', () => {
    const steps = parseProgression('attack+1 | movement ; skill:foo | health+2 ; bogus');
    expect(steps).toEqual([[{ stat: 'attack', amount: 1 }, { stat: 'movement', amount: 1 }], [{ skill: 'foo' }, { stat: 'health', amount: 2 }]]);
    expect(parseProgression('')).toBeUndefined();
    expect(parseProgression('none')).toEqual([]);
    expect(parseProgression(formatProgression(steps)!)).toEqual(steps);
    const s0 = generated({ unitLevels: true });
    const content = structuredClone(s0.content);
    const [a, b] = Object.values(content.units).filter(u => (u.levels?.length ?? 0) > 0);
    a.levels = [[{ stat: 'movement', amount: 1 }]]; b.levels = [];
    for (const u of Object.values(content.units)) if (u !== a && u !== b) delete u.levels;
    delete content.mechanics;
    const s = createGame({ seed: 5, players: two, custom: { name: 'levels', content: { ...content, mechanics: { ...s0.settings.mechanics! } } } as never, expansion: { levelUnits: 100 } });
    expect(s.content.units[a.id].levels).toEqual([[{ stat: 'movement', amount: 1 }]]);
    expect(hasLevels(s, b.id)).toBe(false);
  });

  it('plays whole matches with it on, in the Holy, Death and Nature mode and a generated world', () => {
    const a = schools({ unitLevels: true, levelChoice: true, levelShared: true }, { levelKills: 1 });
    play(a, 120);
    expect(a.turn).toBeGreaterThan(10);
    const b = generated({ unitLevels: true }, { levelKills: 1 }, 9);
    play(b, 60);
    expect(b.turn).toBeGreaterThan(10);
    expect([...a.events, ...b.events].some(e => e.kind === 'level')).toBe(true);
  });
});
