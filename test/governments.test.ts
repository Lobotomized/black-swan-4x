// Governments: a government (its bonus and slots) and policy cards in the slots, from the effect grammar.
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/gen/game';
import { generateContent } from '../src/gen/content';
import { cardsFit, charterSlots, citiesOf, governmentProblem, resolveTurn, slotsOf } from '../src/core/engine';
import { MECHANIC_VERBS } from '../src/gen/effects';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import { GOVERNMENT_COOLDOWN, type GameState } from '../src/core/types';

const three = [{ isAI: false }, { isAI: true }, { isAI: true }];
const game = (seed = 41) => createGame({ seed, players: three, mechanics: { governments: true } });
const turn = (s: GameState, mine: Record<string, unknown> = {}) => resolveTurn(s, [{ ...decideOrders(s, 0), ...mine }, ...s.players.slice(1).filter(p => p.alive).map(p => decideOrders(s, p.id))]);

describe('governments', () => {
  it('off (the default) leaves no trace', () => {
    const s = createGame({ seed: 41, players: three });
    expect(s.content.governments).toBeUndefined();
    expect(JSON.stringify(s.content.effects)).not.toContain('"charter"');
    expect(viewFor(s, 0).governments).toBeNull();
    expect(s.events[0].text).not.toContain('government');
    // and the base content is the same as with no option at all
    const on = generateContent(41, undefined, { governments: true });
    const off = generateContent(41);
    expect(Object.keys(off.units)).toEqual(Object.keys(on.units));
    expect(Object.keys(off.knowledge)).toEqual(Object.keys(on.knowledge));
  });
  it('generates governments and cards of every kind, from the grammar, and names them in the world event', () => {
    for (const seed of [3, 41, 977]) {
      const s = game(seed), gc = s.content.governments!;
      const govs = Object.values(gc.governments), cards = Object.values(gc.cards);
      expect(govs.length).toBeGreaterThanOrEqual(4);
      expect(govs.some(g => g.minKnown === 0)).toBe(true);
      for (const k of ['military', 'economic', 'diplomatic'] as const) expect(cards.filter(c => c.kind === k && c.minKnown === 0).length).toBeGreaterThan(0);
      for (const x of [...govs, ...cards]) {
        const e = s.content.effects[x.effect];
        expect(e?.text).toBeTruthy();
        expect(['buildingBuilt', 'cityFounded', 'cityCaptured']).not.toContain(e.trigger);
      }
      // later governments have more slots
      const tot = (g: typeof govs[0]) => Object.values(g.slots).reduce((a, b) => a + b, 0);
      const sorted = [...govs].sort((a, b) => a.minKnown - b.minKnown);
      expect(tot(sorted[sorted.length - 1])).toBeGreaterThan(tot(sorted[0]));
      expect(s.events[0].text).toContain('governments:');
    }
  });
  it('charter is a verb of the grammar, and a building is guaranteed to carry it', () => {
    expect(MECHANIC_VERBS.governments).toContain('charter');
    for (const seed of [3, 41, 977]) {
      const s = game(seed);
      expect(Object.values(s.content.buildings).some(b => b.effects.some(e => s.content.effects[e]?.action.kind === 'charter'))).toBe(true);
    }
  });
  it('a card goes in a slot of its kind or a wildcard, and no more cards than slots', () => {
    const s = game(), gc = s.content.governments!;
    const m = Object.values(gc.cards).filter(c => c.kind === 'military').map(c => c.id);
    const slots = { military: 1, economic: 0, diplomatic: 1, wildcard: 1 };
    expect(cardsFit(s, slots, [m[0]])).toBe(true);
    expect(cardsFit(s, slots, [m[0], m[1]])).toBe(true); // the second in the wildcard
    expect(cardsFit(s, slots, [m[0], m[1], m[2]])).toBe(false);
  });
  it('taking a government and slotting cards adds their effects; swapping a card out removes its effect', () => {
    const s = game(), p = s.players[0], gc = s.content.governments!;
    const g0 = Object.values(gc.governments).find(g => g.minKnown === 0)!;
    const kind = (['military', 'economic', 'diplomatic'] as const).find(k => g0.slots[k] > 0)!;
    const [a, b] = Object.values(gc.cards).filter(c => c.kind === kind && c.minKnown === 0);
    turn(s, { government: { id: g0.id, cards: [a.id] } });
    expect(p.government).toBe(g0.id);
    expect(p.cards).toEqual([a.id]);
    expect(p.globalEffects).toContain(g0.effect);
    expect(p.globalEffects).toContain(a.effect);
    turn(s, { government: { cards: [b.id] } });
    expect(p.cards).toEqual([b.id]);
    expect(p.globalEffects).not.toContain(a.effect);
    expect(p.globalEffects).toContain(b.effect);
    // a card that is not open yet, or does not fit, is left out
    const late = Object.values(gc.cards).find(c => c.minKnown > p.known.length);
    if (late) { turn(s, { government: { cards: [late.id] } }); expect(p.cards).not.toContain(late.id); }
  });
  it('the government can change only every few turns', () => {
    const s = game(), p = s.players[0], gc = s.content.governments!;
    const g0 = Object.values(gc.governments).find(g => g.minKnown === 0)!;
    turn(s, { government: { id: g0.id, cards: [] } });
    const other = Object.values(gc.governments).find(g => g.id !== g0.id)!;
    p.known.push(...Object.keys(s.content.knowledge).filter(k => !p.known.includes(k)).slice(0, other.minKnown));
    expect(governmentProblem(s, p, other.id)).toContain('can change again');
    s.turn = p.governedSince! + GOVERNMENT_COOLDOWN;
    expect(governmentProblem(s, p, other.id)).toBe('');
  });
  it('a charter building adds a wildcard slot', () => {
    const s = game(), p = s.players[0], gc = s.content.governments!;
    const b = Object.values(s.content.buildings).find(x => x.effects.some(e => s.content.effects[e]?.action.kind === 'charter'))!;
    const g0 = Object.values(gc.governments).find(g => g.minKnown === 0)!;
    p.government = g0.id;
    const before = slotsOf(s, p).wildcard;
    citiesOf(s, 0)[0].buildings.push(b.id);
    expect(charterSlots(s, p)).toBe(1);
    expect(slotsOf(s, p).wildcard).toBe(before + 1);
  });
  it('the AI takes a government and fills its slots', () => {
    const s = game();
    for (let i = 0; i < 12; i++) turn(s);
    for (const p of s.players.slice(1).filter(x => x.alive)) {
      expect(p.government).toBeTruthy();
      expect((p.cards ?? []).length).toBeGreaterThan(0);
    }
  });
});
