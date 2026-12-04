// Preset modes: one-click mixes of the start-menu options, each a valid, playable match.
import { describe, expect, it } from 'vitest';
import { playTurn } from '../src/core/engine';
import { PRESETS, presetMechanics } from '../src/core/presets';
import { DEFAULT_MECHANICS, MECHANIC_IDS, DEFAULT_VICTORY } from '../src/core/types';
import { createGame, resolveSetup } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { decideOrders } from '../src/ai/ai';

const KEYS = ['draftCards', 'mapSize', 'depth', 'breadth', 'food', 'tick', 'seasons', 'monsterDensity', 'monsterStrength', ...Object.keys(DEFAULT_VICTORY)];
const optionsOf = (id: string, seed: number) => {
  const p = PRESETS.find(x => x.id === id)!;
  const st = (k: string) => (p.allRandom ? 'random' : p.settings?.[k]);
  return { seed, players: [{ isAI: true }, { isAI: true }, { isAI: true }], mechanics: presetMechanics(p), tree: { depth: st('depth'), breadth: st('breadth') }, food: st('food'), mapSize: st('mapSize'), draftCards: st('draftCards'), seasons: st('seasons'), monsters: { density: st('monsterDensity'), strength: st('monsterStrength') } } as never;
};

describe('preset modes', () => {
  it('Classic is the standard game: hidden tree, pondering, simultaneous turns, no health', () => {
    const m = presetMechanics(PRESETS.find(p => p.id === 'classic')!);
    expect(m).toEqual(DEFAULT_MECHANICS);
    expect(m.openTree).toBe(false); expect(m.science).toBe(false); expect(m.sequential).toBe(false); expect(m.realtime).toBe(false); expect(m.health).toBe(false);
  });
  it('Civilization has every Civ mechanic, with Population and Ruins', () => {
    const m = presetMechanics(PRESETS.find(p => p.id === 'civilization')!);
    for (const id of ['openTree', 'science', 'policies', 'wonders', 'population', 'ruins', 'works', 'neighbourhood', 'production', 'peace', 'trade', 'lore', 'monstersLand'] as const) expect(m[id], id).toBe(true);
  });
  it('every preset names real options; Chaos leaves everything to chance', () => {
    for (const p of PRESETS) {
      for (const k of Object.keys(p.mechanics)) expect(MECHANIC_IDS).toContain(k);
      for (const k of Object.keys(p.settings ?? {})) expect(KEYS).toContain(k);
    }
    const chaos = presetMechanics(PRESETS.find(p => p.id === 'chaos')!);
    for (const id of MECHANIC_IDS) expect(chaos[id]).toBe('random');
  });
  for (const p of PRESETS) {
    it(`${p.name}: valid and playable to the end`, () => {
      let done = 0;
      for (const seed of [9100, 9101]) {
        const s = createGame(optionsOf(p.id, seed));
        expect(validateContent(s.content)).toEqual([]);
        const setup = resolveSetup(optionsOf(p.id, seed));
        for (const [id, v] of Object.entries(p.mechanics)) if (typeof v === 'boolean' && id !== 'science' && id !== 'openTree') expect(setup.mechanics[id as keyof typeof setup.mechanics], id).toBe(v);
        for (let i = 0; i < 300 && s.winner === null; i++) playTurn(s, [], decideOrders);
        if (s.winner !== null) done++;
      }
      expect(done).toBeGreaterThanOrEqual(1);
    }, 120000);
  }
});
