// Natural wonders: landmark tiles no unit may enter; a find for the first realm near, a gift for the cities beside them.
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/gen/game';
import { generateContent } from '../src/gen/content';
import { citiesOf, gridOf, isPassable, naturalNear, resolveTurn, spawnUnit, terrainOk, unitAt } from '../src/core/engine';
import { MECHANIC_VERBS } from '../src/gen/effects';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import type { GameState } from '../src/core/types';

const three = [{ isAI: false }, { isAI: true }, { isAI: true }];
const game = (seed = 41) => createGame({ seed, players: three, mechanics: { naturalWonders: true } });
const turn = (s: GameState) => resolveTurn(s, [{ player: 0, units: [], cities: [], ponder: decideOrders(s, 0).ponder }, ...s.players.slice(1).filter(p => p.alive).map(p => decideOrders(s, p.id))]);

describe('natural wonders', () => {
  it('off (the default) leaves no trace', () => {
    const s = createGame({ seed: 41, players: three });
    expect(s.naturalWonders).toBeUndefined();
    expect(s.content.naturalWonders).toBeUndefined();
    expect(Object.values(s.content.buildings).some(b => b.natural)).toBe(false);
    expect(viewFor(s, 0).naturalWonders).toBeUndefined();
    expect(s.events[0].text).not.toContain('natural wonder');
    const on = generateContent(41, undefined, { naturalWonders: true }), off = generateContent(41);
    expect(Object.keys(on.knowledge)).toEqual(Object.keys(off.knowledge));
    expect(Object.keys(on.units)).toEqual(Object.keys(off.units));
  });
  it('places 2 or more on land, away from the capitals, and names them in the world event', () => {
    for (const seed of [3, 41, 977]) {
      const s = game(seed), g = gridOf(s);
      expect(s.naturalWonders!.length).toBeGreaterThanOrEqual(2);
      for (const w of s.naturalWonders!) {
        expect(s.terrain[w.tile]).not.toBe('water');
        for (const c of Object.values(s.cities)) expect(g.distance(c.tile, w.tile)).toBeGreaterThanOrEqual(4);
      }
      expect(s.events[0].text).toContain('natural wonders');
    }
  });
  it('marvel is a verb of the grammar, and every natural wonder\'s gift has it', () => {
    expect(MECHANIC_VERBS.naturalWonders).toContain('marvel');
    const s = game();
    for (const d of Object.values(s.content.naturalWonders!)) {
      const b = s.content.buildings[d.building];
      expect(b.natural).toBe(true);
      expect(b.effects.some(e => s.content.effects[e]?.action.kind === 'marvel')).toBe(true);
      expect(d.findText).toBeTruthy();
    }
  });
  it('no unit may enter one', () => {
    const s = game(), w = s.naturalWonders![0];
    expect(isPassable(s, w.tile)).toBe(false);
    expect(terrainOk(s, 'land', w.tile)).toBe(false);
    expect(terrainOk(s, 'amphibious', w.tile)).toBe(false);
  });
  it('the first realm to come near finds it (once), and a city beside it gets its gift', () => {
    const s = game(), w = s.naturalWonders![0], g = gridOf(s);
    const near = g.neighbors(w.tile).find(t => s.terrain[t] !== 'water' && !unitAt(s, t))!;
    const soldier = Object.values(s.content.units).find(u => !u.monster && !u.canFound && u.domain === 'land')!;
    spawnUnit(s, 0, soldier.id, near);
    turn(s);
    expect(w.foundBy).toBe(0);
    expect(s.events.some(e => e.kind === 'natural' && e.text.includes('found'))).toBe(true);
    // a city next to it: move the capital's land over by buying the tiles around the wonder
    const c = citiesOf(s, 0)[0];
    c.bought = [near];
    turn(s);
    expect(naturalNear(s, c)).toContain(w.id);
    expect(c.buildings).toContain(s.content.naturalWonders![w.id].building);
    // and it goes when the land does
    c.bought = [];
    turn(s);
    expect(c.buildings).not.toContain(s.content.naturalWonders![w.id].building);
    expect(w.foundBy).toBe(0);
  });
  it('the view shows the wonders seen, and the AI plays on with them', () => {
    const s = game();
    for (let i = 0; i < 30 && s.winner === null; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
    for (const p of s.players) for (const w of s.naturalWonders!) expect(Object.values(s.units).some(u => u.tile === w.tile)).toBe(false);
    const v = viewFor(s, 1);
    expect(Array.isArray(v.naturalWonders)).toBe(true);
  });
});
