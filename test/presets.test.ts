// Preset modes: one-click mixes of the start-menu options, each a valid, playable match.
import { describe, expect, it } from 'vitest';
import { playTurn } from '../src/core/engine';
import { PRESETS, presetMechanics, presetTree, presetTrees } from '../src/core/presets';
import { DEFAULT_MECHANICS, MECHANIC_IDS, DEFAULT_VICTORY } from '../src/core/types';
import { createGame, resolveSetup } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { decideOrders } from '../src/ai/ai';

const KEYS = ['draftCards', 'mapSize', 'depth', 'breadth', 'food', 'tick', 'seasons', 'monsterDensity', 'monsterStrength', 'cityCap', 'settlerGrowth', 'startUnits', 'basicUnits', 'wideCost', 'strategic', 'cityStates', 'freeUnits', 'disasters', 'stone', 'foodPerCity', 'foodPerDeposit', 'sciencePct', 'cultureBranches', 'diploTurns', ...Object.keys(DEFAULT_VICTORY)];
const optionsOf = (id: string, seed: number) => {
  const p = PRESETS.find(x => x.id === id)!;
  const st = (k: string) => (p.allRandom ? 'random' : p.settings?.[k]);
  return { seed, players: [{ isAI: true }, { isAI: true }, { isAI: true }], mechanics: presetMechanics(p), tree: { depth: st('depth'), breadth: st('breadth') }, food: st('food'), mapSize: st('mapSize'), draftCards: st('draftCards'), seasons: st('seasons'), monsters: { density: st('monsterDensity'), strength: st('monsterStrength') }, expansion: { cityCap: st('cityCap'), settlerGrowth: st('settlerGrowth'), startUnits: st('startUnits'), basicUnits: st('basicUnits'), wideCost: st('wideCost'), strategic: st('strategic'), cityStates: st('cityStates'), freeUnits: st('freeUnits'), disasters: st('disasters') }, rules: { foodPerCity: st('foodPerCity'), foodPerDeposit: st('foodPerDeposit') }, prebuilt: presetTree(p), trees: presetTrees(p) } as never;
};

describe('preset modes', () => {
  it('Classic is the standard game: hidden tree, pondering, simultaneous turns, no health', () => {
    const m = presetMechanics(PRESETS.find(p => p.id === 'classic')!);
    expect(m).toEqual(DEFAULT_MECHANICS);
    expect(m.openTree).toBe(false); expect(m.science).toBe(false); expect(m.sequential).toBe(false); expect(m.realtime).toBe(false); expect(m.health).toBe(false);
  });
  it('Civilization has every Civ 5 mechanic the engine offers', () => {
    const m = presetMechanics(PRESETS.find(p => p.id === 'civilization')!);
    for (const id of ['openTree', 'science', 'policies', 'wonders', 'population', 'ruins', 'works', 'production', 'peace', 'trade', 'lore', 'monstersLand', 'gold', 'amenities', 'naturalWonders', 'ranged', 'siegeEngines', 'basicUnits', 'startUnits', 'sequential', 'health', 'civilians'] as const) expect(m[id], id).toBe(true);
    // Civilization VI and Humankind features stay off
    for (const id of ['neighbourhood', 'housing', 'governments', 'civics'] as const) expect(m[id], id).toBe(false);
  });
  it('Civilization 6 has every Civ 6 option, and none of the Civ 5 pieces it replaces', () => {
    const p6 = PRESETS.find(p => p.id === 'civilization6')!, m = resolveSetup({ seed: 61, mechanics: presetMechanics(p6), prebuilt: presetTree(p6), trees: presetTrees(p6) }).mechanics;
    for (const id of ['civ6Tree', 'civ6Units', 'civ6Combat', 'civ6Buildings', 'civ6Wonders', 'districts', 'builderCharges', 'boosts', 'civ6Civics', 'civ6Governments', 'loyalty', 'governors', 'ages', 'envoys', 'grievances', 'alliances', 'emergencies', 'corps', 'traderRoads', 'tileWonders', 'theology', 'winReligion', 'disasters', 'climate', 'housing', 'amenities', 'support', 'civUpkeep', 'civilians'] as const) expect(m[id], id).toBe(true);
    for (const id of ['civTree', 'civUnits', 'civBuildings', 'civWonders', 'civTechYields', 'civEmbark', 'civRoads', 'civWorkerActions', 'civPacts', 'civDeficit', 'civPace', 'policies', 'happiness', 'wideCost'] as const) expect(m[id], id).toBe(false);
    const r = { mechanics: m };
    for (const id of ['civ6Tree', 'civ6Civics', 'civ6Governments', 'tileWonders', 'climate', 'envoys', 'theology'] as const) expect(r.mechanics[id], `${id} in play`).toBe(true);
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

describe('preset looks', () => {
  it('Holy, Death and Nature and its Spellbook version pick the new looks; no other mode names any', () => {
    expect(PRESETS.find(p => p.id === 'schools')!.looks).toEqual({ fogStyle: 'sketch', mapStyle: 'inked', cityStyle: 'inked', motion: 'on', ambient: 'on', surface: { blend: 'on', schoolMarks: 'on', roads: 'on', weather: 'on', reflections: 'on', dayTint: 'on', scars: 'on' }, screens: { panels: 'on', dice: 'bone', flourish: 'on', turnSweep: 'ink', victory: 'on', charter: 'on' }, unitTokens: 'on', inkedPieces: 'on', mapFrame: 'on', mapLegend: 'on', zoomDetail: 'on', quill: 'on' });
    expect(PRESETS.find(p => p.id === 'schoolspells')!.looks).toEqual(PRESETS.find(p => p.id === 'schools')!.looks);
    for (const p of PRESETS) if (!['schools', 'schoolspells', 'schooldynasty'].includes(p.id)) expect(p.looks, p.id).toBeUndefined();
  });
});
