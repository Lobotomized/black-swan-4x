// Civics as choices: decisions between two lasting options, which move a realm along ideal axes.
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/gen/game';
import { generateContent } from '../src/gen/content';
import { openCivics, poleEffects, resolveTurn, shiftAxis } from '../src/core/engine';
import { MECHANIC_VERBS } from '../src/gen/effects';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import { AXES, type GameState } from '../src/core/types';

const three = [{ isAI: false }, { isAI: true }, { isAI: true }];
const game = (seed = 41) => createGame({ seed, players: three, mechanics: { civics: true } });
const turn = (s: GameState, mine: Record<string, unknown> = {}) => resolveTurn(s, [{ player: 0, units: [], cities: [], ponder: decideOrders(s, 0).ponder, ...mine }, ...s.players.slice(1).filter(p => p.alive).map(p => decideOrders(s, p.id))]);

describe('civics as choices', () => {
  it('off (the default) leaves no trace', () => {
    const s = createGame({ seed: 41, players: three });
    expect(s.content.civics).toBeUndefined();
    expect(JSON.stringify(s.content.effects)).not.toContain('"sway"');
    expect(viewFor(s, 0).civics).toBeNull();
    expect(s.events[0].text).not.toContain('civics:');
    const on = generateContent(41, undefined, { civics: true }), off = generateContent(41);
    expect(Object.keys(on.knowledge)).toEqual(Object.keys(off.knowledge));
  });
  it('generates decisions with two options each, and two ideals for every pole; sway is guaranteed on a building', () => {
    expect(MECHANIC_VERBS.civics).toContain('sway');
    for (const seed of [3, 41, 977]) {
      const s = game(seed), cc = s.content.civics!;
      expect(Object.keys(cc.civics).length).toBeGreaterThanOrEqual(6);
      for (const c of Object.values(cc.civics)) {
        expect(c.options).toHaveLength(2);
        expect(Math.sign(c.options[0].shifts[0].amount)).toBe(-Math.sign(c.options[1].shifts[0].amount));
      }
      expect(cc.poles).toHaveLength(AXES.length);
      for (const pp of cc.poles) for (const pole of pp) for (const e of pole) expect(s.content.effects[e]?.text).toBeTruthy();
      expect(Object.values(s.content.buildings).some(b => b.effects.some(e => s.content.effects[e]?.action.kind === 'sway'))).toBe(true);
      expect(s.events[0].text).toContain('civics:');
    }
  });
  it('a decision opens with discoveries, and a pick lasts and moves the realm', () => {
    const s = game(), p = s.players[0];
    p.known.push(...Object.keys(s.content.knowledge).filter(k => !p.known.includes(k)).slice(0, 3));
    const open = openCivics(s, p);
    expect(open.length).toBeGreaterThan(0);
    const c = open[0], opt = c.options[1];
    turn(s, { civics: [{ id: c.id, choice: 1 }] });
    expect(p.civics!.chosen[c.id]).toBe(1);
    expect(p.globalEffects).toContain(opt.effect);
    expect(p.civics!.axes[opt.shifts[0].axis]).toBe(opt.shifts[0].amount + (opt.shifts[1]?.axis === opt.shifts[0].axis ? opt.shifts[1].amount : 0));
    expect(openCivics(s, p).some(x => x.id === c.id)).toBe(false);
    // a second pick of the same decision does nothing
    turn(s, { civics: [{ id: c.id, choice: 0 }] });
    expect(p.civics!.chosen[c.id]).toBe(1);
    expect(p.globalEffects).not.toContain(c.options[0].effect);
  });
  it('leaning 3 and 6 toward a pole brings its ideals; drifting back takes them away', () => {
    const s = game(), p = s.players[0], pole = s.content.civics!.poles[1][0];
    shiftAxis(s, p, 1, -3);
    expect(poleEffects(s, p)).toContain(pole[0]);
    expect(p.globalEffects).toContain(pole[0]);
    expect(p.globalEffects).not.toContain(pole[1]);
    shiftAxis(s, p, 1, -4);
    expect(p.globalEffects).toEqual(expect.arrayContaining([pole[0], pole[1]]));
    shiftAxis(s, p, 1, 9);
    expect(p.globalEffects).not.toContain(pole[0]);
    expect(p.civics!.axes[1]).toBe(2);
    shiftAxis(s, p, 1, 99);
    expect(p.civics!.axes[1]).toBe(10);
  });
  it('the AI settles decisions as they open', () => {
    const s = game();
    for (let i = 0; i < 40 && s.winner === null; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
    const ai = s.players.slice(1).filter(p => p.alive);
    expect(ai.some(p => Object.keys(p.civics?.chosen ?? {}).length > 0)).toBe(true);
    for (const p of ai) expect(openCivics(s, p).length).toBeLessThanOrEqual(1);
    expect(viewFor(s, 1).civics!.axes).toHaveLength(AXES.length);
  });
});
