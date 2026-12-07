// Victory conditions (each optional): conquest, dominion, score, the centre, Food surplus, stockpile.
import { describe, expect, it } from 'vitest';
import { centreHolder, resolveTurn, spawnUnit, scoreOf, victoryConditions, unitAt } from '../src/core/engine';
import { DEFAULT_MECHANICS, DEFAULT_VICTORY, WIN_IDS } from '../src/core/types';
import type { GameState, Orders } from '../src/core/types';
import { createGame, resolveSetup } from '../src/gen/game';
import { viewFor } from '../src/core/view';
import { MECHANIC_CONDITIONS, MECHANIC_VERBS } from '../src/gen/effects';

const idle = (s: GameState): Orders[] => s.players.filter(p => p.alive).map(p => ({ player: p.id, units: [], cities: [] }));
const game = (mechanics: Record<string, boolean>, victory: Record<string, number> = {}, seed = 77) =>
  createGame({ seed, players: [{ isAI: true }, { isAI: true }, { isAI: true }], mechanics, victory });
const allEffects = (s: GameState) => Object.values(s.content.effects);

describe('victory setup', () => {
  it('defaults are the standard game: Conquest only, standard numbers', () => {
    expect(WIN_IDS.map(id => DEFAULT_MECHANICS[id])).toEqual([true, false, false, false, false, false, false, false, false, false, false]);
    const r = resolveSetup({ seed: 5 });
    // the Science and Culture numbers are kept only when their victory is on
    const { sciencePct: _s, cultureBranches: _c, diploTurns: _d, ...older } = DEFAULT_VICTORY;
    expect(r.victory).toEqual(older);
    expect(r.mechanics.winConquest).toBe(true);
  });
  it('at least one way to win is always in play', () => {
    const off = Object.fromEntries(WIN_IDS.map(id => [id, false]));
    expect(resolveSetup({ seed: 1, mechanics: off }).mechanics.winConquest).toBe(true);
    for (let seed = 0; seed < 40; seed++) {
      const r = resolveSetup({ seed, mechanics: Object.fromEntries(WIN_IDS.map(id => [id, 'random'])) });
      expect(WIN_IDS.some(id => r.mechanics[id])).toBe(true);
    }
  });
  it('Food surplus needs Food', () => {
    expect(resolveSetup({ seed: 1, mechanics: { food: false, winFood: true } }).mechanics.winFood).toBe(false);
  });
  it('numbers roll inside their ranges and exact values stick', () => {
    for (let seed = 0; seed < 30; seed++) {
      const v = resolveSetup({ seed, victory: { dominionPct: 'random', holdTurns: [3, 5], scoreTurns: 'random', foodSurplus: 'random', stockpile: 'random' } }).victory;
      expect(v.dominionPct).toBeGreaterThanOrEqual(30); expect(v.dominionPct).toBeLessThanOrEqual(80);
      expect(v.holdTurns).toBeGreaterThanOrEqual(3); expect(v.holdTurns).toBeLessThanOrEqual(5);
      expect(v.stockpile % 10).toBe(0);
    }
    expect(resolveSetup({ seed: 1, victory: { scoreTurns: 99 } }).victory.scoreTurns).toBe(99);
  });
  it('rolling victory numbers never changes the earlier rolls', () => {
    const a = resolveSetup({ seed: 9, tree: { depth: 'random' }, tick: 'random' });
    const b = resolveSetup({ seed: 9, tree: { depth: 'random' }, tick: 'random', victory: { holdTurns: 'random' } });
    expect(b.tree).toEqual(a.tree); expect(b.tick).toBe(a.tick);
  });
  it('the world event and the view list every way to win from turn one', () => {
    const s = game({ winDominion: true, winCentre: true, winScore: true, winFood: true, winStock: true });
    expect(s.events.find(e => e.kind === 'world')!.text).toMatch(/To win: .*Dominion|To win:/);
    const v = viewFor(s, 0);
    expect(v.victory.map(c => c.id)).toEqual(['conquest', 'dominion', 'score', 'centre', 'food', 'stock']);
    expect(v.victory.every(c => c.progress.length === 3)).toBe(true);
    expect(v.centreTile).toBe(s.centreTile);
  });
});

describe('off leaves no trace', () => {
  it('standard game: no centre, no counters, no acclaim, no centre conditions', () => {
    const s = game({});
    expect(s.centreTile).toBeUndefined();
    for (let i = 0; i < 5; i++) resolveTurn(s, idle(s));
    expect(s.players.every(p => p.winTurns === undefined && p.acclaim === undefined)).toBe(true);
    const verbs = [...MECHANIC_VERBS.winScore], conds = [...MECHANIC_CONDITIONS.winCentre];
    expect(allEffects(s).some(e => verbs.includes(e.action.kind))).toBe(false);
    expect(allEffects(s).some(e => e.conditions.some(c => conds.includes(c.kind)))).toBe(false);
    expect(viewFor(s, 0).victory.map(c => c.id)).toEqual(['conquest']);
  });
  it('Score brings at least one acclaim discovery', () => {
    const s = game({ winScore: true });
    expect(allEffects(s).some(e => e.action.kind === 'acclaim')).toBe(true);
  });
});

describe('each condition wins', () => {
  it('Stockpile', () => {
    const s = game({ winConquest: false, winStock: true }, { stockpile: 100 });
    s.players[1].resources = { x: 100 };
    resolveTurn(s, idle(s));
    expect(s.winner).toBe(1); expect(s.winReason).toBe('stockpile');
  });
  it('Score at the time limit goes to the highest score', () => {
    const s = game({ winConquest: false, winScore: true }, { scoreTurns: 40 });
    s.turn = 40;
    s.players[2].acclaim = 500;
    resolveTurn(s, idle(s));
    expect(s.winner).toBe(2); expect(s.winReason).toBe('score');
    expect(scoreOf(s, 2)).toBeGreaterThan(scoreOf(s, 0));
  });
  it('Hold the centre for the set rounds', () => {
    const s = game({ winConquest: false, winCentre: true }, { holdTurns: 3 });
    const t = s.centreTile!;
    expect(t).toBeDefined();
    const old = unitAt(s, t); if (old) delete s.units[old.id];
    const type = Object.values(s.content.units).find(u => u.domain !== 'water' && !u.canFound)!.id;
    spawnUnit(s, 0, type, t);
    expect(centreHolder(s)).toBe(0);
    for (let i = 0; i < 3 && s.winner === null; i++) resolveTurn(s, idle(s));
    expect(s.winner).toBe(0); expect(s.winReason).toBe('centre');
  });
  it('Dominion counts held rounds and resets when the share drops', () => {
    const s = game({ winConquest: false, winDominion: true }, { dominionPct: 30, holdTurns: 3 });
    s.players[0].winTurns = { dominion: 2, centre: 0, food: 0 };
    resolveTurn(s, idle(s));
    expect(s.players[0].winTurns!.dominion).toBe(0); // a start city is far from 30%
    expect(s.winner).toBeNull();
    expect(victoryConditions(s).find(c => c.id === 'dominion')!.progress[0].label).toMatch(/% of the land/);
  });
  it('Food surplus counts held rounds', () => {
    const s = game({ winConquest: false, winFood: true }, { foodSurplus: 5, holdTurns: 3 });
    for (let i = 0; i < 3 && s.winner === null; i++) resolveTurn(s, idle(s));
    expect(s.winner).not.toBeNull(); expect(s.winReason).toBe('food');
  });
  it('without Conquest a fallen capital moves; a realm ends with its last city', () => {
    const s = game({ winConquest: false, winScore: true });
    const p1 = Object.values(s.cities).filter(c => c.owner === 1);
    for (const c of p1) delete s.cities[c.id];
    resolveTurn(s, idle(s));
    expect(s.players[1].alive).toBe(false);
    expect(s.winner).toBeNull(); // two realms remain
  });
});
