// Mana (an option, off by default): units may hold mana, spent by their abilities and regained each turn. Which units
// have it, how much, the regen and which abilities cost it are set per match on the start menu, and per unit and
// ability in a set.
import { describe, expect, it } from 'vitest';
import { fire, manaCost, maxMana, regainMana, skillReady, spawnUnit, unitAt, unitMana, unloadBlocker } from '../src/core/engine';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import { createGame, resolveSetup } from '../src/gen/game';
import { viewFor } from '../src/core/view';
import { unitCard } from '../src/client/cards';
import { decideOrders } from '../src/ai/ai';
import { playTurn, resolveTurn, activePlayer, sequentialOn } from '../src/core/engine';
import type { Effect, GameState, Mechanics } from '../src/core/types';

const two = [{ isAI: true }, { isAI: true }];
const preset = PRESETS.find(p => p.id === 'schools')!;
const schools = (extra: Partial<Record<keyof Mechanics, boolean>> = {}, expansion = {}, seed = 18) =>
  createGame({ seed, players: two, prebuilt: presetTree(preset), mechanics: { ...(presetMechanics(preset) as unknown as Partial<Mechanics>), settlerStart: false, ...extra }, expansion, mapSize: 0.6 });
const generated = (on: boolean, expansion = {}, seed = 5) => createGame({ seed, players: two, mechanics: { unitMana: on, monstersLand: false }, expansion });
const free = (s: GameState) => s.terrain.findIndex((x, i) => x === 'plains' && !unitAt(s, i) && !Object.values(s.cities).some(c => c.tile === i));
/** plays the AI; how many times a unit was seen below its full mana after a turn */
function play(s: GameState, rounds: number): number {
  let spent = 0;
  for (let i = 0; i < rounds && s.winner === null; i++) {
    if (sequentialOn(s)) resolveTurn(s, [decideOrders(s, activePlayer(s))]);
    else playTurn(s, [], decideOrders);
    for (const u of Object.values(s.units)) if (u.mana !== undefined) spent++;
  }
  return spent;
}

describe('Mana', () => {
  it('is off by default, and On / Off / Random on the menu', () => {
    expect(resolveSetup({ seed: 3 }).mechanics.unitMana).toBe(false);
    expect(resolveSetup({ seed: 3, mechanics: { unitMana: true } }).mechanics.unitMana).toBe(true);
    expect(resolveSetup({ seed: 3, mechanics: { unitMana: 'random' } }).mechanics.unitMana).toEqual(expect.any(Boolean));
  });

  it('off leaves no trace: no mana on units or abilities, nothing in the view, the same match as before', () => {
    const off = generated(false), plain = createGame({ seed: 5, players: two, mechanics: { monstersLand: false } });
    expect(Object.values(off.content.units).some(u => u.mana !== undefined || u.manaRegen !== undefined)).toBe(false);
    expect(Object.values(off.content.effects).some(e => e.mana !== undefined)).toBe(false);
    expect(off.settings.mana).toBeUndefined();
    play(off, 12); play(plain, 12);
    expect(off.turn).toBeGreaterThan(5);
    expect(JSON.stringify(off)).toBe(JSON.stringify(plain));
    expect(Object.values(off.units).some(u => u.mana !== undefined)).toBe(false);
    const v = viewFor(off, 0);
    expect(Object.values(v.unitTypes).some(t => t.mana !== undefined)).toBe(false);
    expect(v.units.some(u => u.mana !== undefined)).toBe(false);
    expect(Object.values(v.effects).some(e => e.mana !== undefined)).toBe(false);
    // the mana settings change nothing while it is off
    expect(JSON.stringify(generated(false, { manaPool: 12, manaUnits: 100, manaCosts: 100 }).content)).toBe(JSON.stringify(generated(false).content));
  });

  it('on: the share of unit kinds with mana and of their abilities with a cost follow the settings, from the seed', () => {
    const all = generated(true, { manaPool: 8, manaRegen: 2, manaUnits: 100, manaCosts: 100 });
    const kinds = Object.values(all.content.units).filter(u => !u.monster && (u.mana ?? 0) > 0);
    expect(kinds.length).toBeGreaterThan(0);
    for (const u of kinds) expect(u.mana).toBe(8);
    expect(all.settings.mana).toEqual({ pool: 8, regen: 2, units: 100, costs: 100 });
    const costs = Object.values(all.content.effects).filter(e => (e.mana ?? 0) > 0);
    expect(costs.length).toBeGreaterThan(0);
    for (const e of costs) { expect(e.mana).toBeGreaterThanOrEqual(1); expect(e.mana).toBeLessThanOrEqual(4); }
    expect(all.events.find(e => e.kind === 'world')!.text).toContain('; mana: ');
    // none: no kind has mana, no ability costs any
    const none = generated(true, { manaUnits: 0 });
    expect(Object.values(none.content.units).some(u => (u.mana ?? 0) > 0)).toBe(false);
    expect(Object.values(none.content.effects).some(e => (e.mana ?? 0) > 0)).toBe(false);
    // free abilities
    const free0 = generated(true, { manaUnits: 100, manaCosts: 0 });
    expect(Object.values(free0.content.effects).some(e => (e.mana ?? 0) > 0)).toBe(false);
    // the same seed and choices give the same world
    expect(JSON.stringify(generated(true, { manaUnits: 50, manaCosts: 50 }).content)).toBe(JSON.stringify(generated(true, { manaUnits: 50, manaCosts: 50 }).content));
  });

  it('a unit kind or ability that says its own mana keeps it (per unit, per ability)', () => {
    const s0 = generated(true, { manaUnits: 100 });
    const content = structuredClone(s0.content);
    const [a, b] = Object.values(content.units).filter(u => !u.monster && (u.mana ?? 0) > 0);
    a.mana = 3; a.manaRegen = 0; b.mana = 0;
    delete content.mechanics;
    const s = createGame({ seed: 5, players: two, custom: { name: 'mana', content: { ...content, mechanics: { ...s0.settings.mechanics! } } } as never, expansion: { manaPool: 10, manaUnits: 100 } });
    expect(s.content.units[a.id].mana).toBe(3);
    expect(maxMana(s, a.id)).toBe(3);
    expect(s.content.units[b.id].mana).toBe(0);
    expect(maxMana(s, b.id)).toBe(0);
  });

  it('a triggered ability spends the mana; without enough it does not work; each turn some comes back', () => {
    const s = generated(true, { manaPool: 5, manaRegen: 2, manaUnits: 100, manaCosts: 100 });
    const kind = Object.values(s.content.units).find(u => !u.monster && (u.mana ?? 0) > 0)!;
    const u = spawnUnit(s, 0, kind.id, free(s));
    const eff: Effect = { id: 'testMana', name: 'Test', trigger: 'turnStart', target: 'self', conditions: [], chance: 1, cost: 1, text: '', action: { kind: 'movement', amount: 1, temporary: true }, mana: 3 };
    s.content.effects.testMana = eff;
    expect(manaCost(s, eff)).toBe(3);
    expect(unitMana(s, u)).toBe(5);
    fire(s, 'turnStart', { player: 0, unit: u, depth: 0 }, [eff]);
    expect(u.tempMove).toBe(1);
    expect(unitMana(s, u)).toBe(2);
    // too little: it does not work, and nothing is spent
    fire(s, 'turnStart', { player: 0, unit: u, depth: 0 }, [eff]);
    expect(u.tempMove).toBe(1);
    expect(unitMana(s, u)).toBe(2);
    // regen, up to its most
    regainMana(s);
    expect(unitMana(s, u)).toBe(4);
    regainMana(s);
    expect(unitMana(s, u)).toBe(5);
    expect(u.mana).toBeUndefined();
    // the card shows it, with the cost on the ability
    s.content.units[kind.id] = { ...s.content.units[kind.id], effects: [...kind.effects, 'testMana'] };
    u.mana = 1;
    const v = viewFor(s, 0);
    expect(v.units.find(x => x.id === u.id)!.mana).toBe(1);
    expect(v.unitTypes[kind.id]).toMatchObject({ mana: 5, manaRegen: 2 });
    const card = unitCard(v, kind.id, v.units.find(x => x.id === u.id));
    expect(card).toContain('✧ Mana</b> 1 of 5 · regains 2 a turn');
    expect(card).toContain('✧ 3 mana');
  });

  it('a skill costs mana each time it is used: the Ship cannot unload without it', () => {
    const s = schools({ unitMana: true }, { manaPool: 4, manaRegen: 1, manaUnits: 100, manaCosts: 100 });
    const ship = s.content.units.sbShip;
    expect(ship.mana).toBe(4);
    const unload = ship.effects.map(id => s.content.effects[id]).find(e => e.action.kind === 'unload')!;
    expect(unload.mana).toBeGreaterThan(0);
    const coast = s.terrain.findIndex((t, i) => t === 'water' && !unitAt(s, i));
    const u = spawnUnit(s, 0, 'sbShip', coast);
    expect(skillReady(s, u, 'unload')).toBe(true);
    u.mana = 0;
    expect(skillReady(s, u, 'unload')).toBe(false);
    expect(unloadBlocker(s, u, coast)).toContain('Not enough mana');
  });

  it('plays whole matches with it on, in the Holy, Death and Nature mode and a generated world', () => {
    const a = schools({ unitMana: true }, { manaRegen: 1, manaCosts: 100 });
    // the archers shoot, and spend mana doing it
    expect(play(a, 120)).toBeGreaterThan(0);
    expect(a.turn).toBeGreaterThan(10);
    for (const u of Object.values(a.units)) { expect(unitMana(a, u)).toBeGreaterThanOrEqual(0); expect(unitMana(a, u)).toBeLessThanOrEqual(maxMana(a, u.type)); }
    const b = generated(true, { manaCosts: 100 }, 9);
    play(b, 40);
    expect(b.turn).toBeGreaterThan(10);
  });
});
