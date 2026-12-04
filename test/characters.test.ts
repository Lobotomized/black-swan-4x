// Characters and family tree: rulers with stats and traits, who marry, have heirs, age and die.
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/gen/game';
import { generateContent } from '../src/gen/content';
import { heirOf, lineOf, ponderBreakdown, resolveTurn, rulerOf } from '../src/core/engine';
import { MECHANIC_VERBS } from '../src/gen/effects';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import type { GameState } from '../src/core/types';

const three = [{ isAI: false }, { isAI: true }, { isAI: true }];
const game = (seed = 41) => createGame({ seed, players: three, mechanics: { characters: true } });
const turn = (s: GameState) => resolveTurn(s, [{ player: 0, units: [], cities: [], ponder: decideOrders(s, 0).ponder }, ...s.players.slice(1).filter(p => p.alive).map(p => decideOrders(s, p.id))]);

describe('characters and family tree', () => {
  it('off leaves no trace', () => {
    const s = createGame({ seed: 41, players: three });
    expect(s.content.characters).toBeUndefined();
    expect(s.characters).toBeUndefined();
    expect(s.players.every(p => p.ruler === undefined)).toBe(true);
    expect(viewFor(s, 0).dynasty).toBeNull();
    expect(s.events[0].text).not.toContain('characters:');
    const on = generateContent(41, undefined, { characters: true }), off = generateContent(41);
    expect(Object.keys(on.units)).toEqual(Object.keys(off.units));
    expect(Object.keys(on.knowledge)).toEqual(Object.keys(off.knowledge));
    expect(Object.values(off.effects).some(e => e.action.kind === 'tutor')).toBe(false);
  });

  it('generates traits from the grammar and guarantees the tutor verb', () => {
    expect(MECHANIC_VERBS.characters).toContain('tutor');
    for (const seed of [1, 2, 3, 41]) {
      const s = game(seed), ch = s.content.characters!;
      expect(Object.keys(ch.traits).length).toBeGreaterThanOrEqual(8);
      for (const t of Object.values(ch.traits)) expect(s.content.effects[t.effect]?.text).toBeTruthy();
      expect(Object.values(s.content.buildings).some(b => b.effects.some(e => s.content.effects[e]?.action.kind === 'tutor'))).toBe(true);
      expect(s.events[0].text).toContain('characters:');
    }
  });

  it('starts every realm with a ruler, a spouse and an heir; the ruler\'s traits are the realm\'s', () => {
    const s = game();
    for (const p of s.players.filter(q => !q.wild)) {
      const r = rulerOf(s, p)!;
      expect(r.stats).toHaveLength(4);
      expect(r.spouse).toBeDefined();
      expect(heirOf(s, p)?.parents).toContain(r.id);
      for (const t of r.traits) expect(p.globalEffects).toContain(s.content.characters!.traits[t].effect);
    }
  });

  it('passes the throne to the heir when the ruler dies, and swaps the traits', () => {
    const s = game(), p = s.players[0], r = rulerOf(s, p)!, heir = heirOf(s, p)!;
    heir.traits = [Object.keys(s.content.characters!.traits).find(t => !r.traits.includes(t))!];
    r.dies = s.turn;
    turn(s);
    expect(r.died).toBe(1);
    expect(p.ruler).toBe(heir.id);
    expect(heir.reign?.[0]).toBe(s.turn - 1);
    const all = Object.values(s.content.characters!.traits);
    expect(all.filter(t => p.globalEffects.includes(t.effect)).map(t => t.id)).toEqual(heir.traits);
    expect(s.events.some(e => e.kind === 'dynasty' && e.data?.ruler && e.text.includes(heir.name))).toBe(true);
  });

  it('crowns a distant cousin when no one is left in the line', () => {
    const s = game(), p = s.players[0], r = rulerOf(s, p)!;
    for (const c of lineOf(s, p)) c.dies = 1;
    r.dies = 1;
    turn(s);
    const now = rulerOf(s, p)!;
    expect(now.id).not.toBe(r.id);
    expect(now.regent).toBe(true);
  });

  it('applies the ruler\'s Wisdom to ponder power', () => {
    const s = game(), p = s.players[0], r = rulerOf(s, p)!;
    r.stats[0] = 9;
    expect(ponderBreakdown(s, p).parts.find(x => x.label.includes('Wisdom'))?.amount).toBe(3);
    r.stats[0] = 2;
    expect(ponderBreakdown(s, p).parts.some(x => x.label.includes('Wisdom'))).toBe(false);
  });

  it('families grow over the years, and the view hides when anyone will die', () => {
    const s = game(7);
    const before = Object.keys(s.characters!).length;
    for (let i = 0; i < 40 && s.winner === null; i++) turn(s);
    expect(Object.keys(s.characters!).length).toBeGreaterThan(before);
    const v = viewFor(s, 0).dynasty!;
    expect(v.people.length).toBeGreaterThan(2);
    expect(v.people.find(c => c.id === v.ruler)).toBeTruthy();
    expect(JSON.stringify(v)).not.toContain('"dies"');
    for (const c of v.people) if (c.died === null) expect(c.age).toBe(s.turn - s.characters![c.id].born);
  });
});
