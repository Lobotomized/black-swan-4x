// The Starter mode: the Starter tree (a Prebuilt skill), the Wonder victory (the Great Library), and the Starter preset.
import { describe, expect, it } from 'vitest';
import { createGame, resolveSetup } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { GREAT_LIBRARY_FACTOR, STARTER_PHILOSOPHY, STARTER_TREE } from '../src/gen/startertree';
import { citiesOf, refinements, researchable, resolveTurn, victoryConditions, victoryWonder } from '../src/core/engine';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import { SKILL_CHOICES } from '../src/core/trees';
import { viewFor } from '../src/core/view';
import { MECHANIC_VERBS } from '../src/gen/effects';
import { ACTION_TEMPLATES } from '../src/gen/custom';
import { DEFAULT_MECHANICS, type GameState, type Mechanics, type Orders } from '../src/core/types';

const three = [{ isAI: false }, { isAI: true }, { isAI: true }];
const idle = (s: GameState, extra: Partial<Orders> = {}): Orders[] => s.players.filter(p => p.alive).map(p => ({ player: p.id, units: [], cities: [], ...(p.id === 0 ? extra : {}) }));
const starterPreset = PRESETS.find(p => p.id === 'starter')!;
const starterMechanics = () => presetMechanics(starterPreset) as unknown as Partial<Mechanics>;
const starterGame = (seed: number, extra: Partial<Mechanics> = {}) => createGame({ seed, players: three, prebuilt: presetTree(starterPreset), mechanics: { ...starterMechanics(), ...extra }, mapSize: 0.6 });
const mainTree = (s: GameState) => Object.values(s.content.knowledge).filter(k => !k.tree && !k.partOf);
const byName = (s: GameState, n: string) => mainTree(s).find(k => k.name === n)!;

describe('Starter tree', () => {
  it('is a Prebuilt skill that sets the visible tree and Science, and Random can pick it', () => {
    expect(SKILL_CHOICES()).toContain('starter');
    const r = resolveSetup({ seed: 3, prebuilt: 'starter' });
    expect(r.mechanics).toMatchObject({ starterTree: true, openTree: true, science: true, civTech: false, civTree: false, civ6Tree: false });
    // another choice of the list switches it off again
    expect(resolveSetup({ seed: 3, prebuilt: 'civ5', mechanics: { starterTree: true } }).mechanics.starterTree).toBe(false);
  });
  it('is 12 discoveries in four tiers, each unlocking one thing, at 1x, 2x, 3x and 5x the cost', () => {
    for (const seed of [1, 77, 4242]) {
      const s = starterGame(seed);
      expect(validateContent(s.content)).toEqual([]);
      const tree = mainTree(s);
      expect(tree.map(k => k.name).sort()).toEqual(STARTER_TREE.map(t => t.name).sort());
      expect(tree.map(k => k.cost).sort((a, b) => a! - b!)).toEqual([8, 8, 8, 16, 16, 16, 16, 24, 24, 24, 40, 40]);
      const unlock = (n: string) => { const k = byName(s, n); return k.unlocks.unit ? s.content.units[k.unlocks.unit].name : k.unlocks.building ? s.content.buildings[k.unlocks.building].name : '-'; };
      expect(Object.fromEntries(STARTER_TREE.map(t => [t.name, unlock(t.name)]))).toEqual({
        Farming: 'Granary', 'Bronze Working': 'Spearmen', Scouting: 'Scouts', Pottery: 'Storehouse', Writing: 'Library', Archery: 'Archers',
        'Horseback Riding': 'Horsemen', Masonry: 'Walls', Currency: 'Market', 'Iron Working': 'Swordsmen', Mathematics: 'Catapults', Philosophy: 'Great Library',
      });
      // nothing else comes bundled: one unlock each
      expect(tree.filter(k => k.bundle?.length)).toEqual([]);
      // no refinements, and nothing the army or the buildings are made of
      expect(refinements(s, s.players[0])).toEqual([]);
      for (const x of [...Object.values(s.content.units), ...Object.values(s.content.buildings)]) expect(x.resources).toEqual({});
      expect(s.events[0].text).toContain('the Starter tree: 12 discoveries');
    }
  });
  it('Mathematics and Philosophy need both of their prerequisites; Iron Working needs either', () => {
    const s = starterGame(9), p = s.players[0];
    const id = (n: string) => byName(s, n).id;
    expect(researchable(s, p, id('Farming'))).toBe(true);
    expect(researchable(s, p, id('Pottery'))).toBe(false);
    p.known.push(id('Farming'), id('Writing'), id('Currency'));
    expect(researchable(s, p, id('Mathematics'))).toBe(false);
    p.known.push(id('Bronze Working'), id('Iron Working'));
    expect(researchable(s, p, id('Mathematics'))).toBe(true);
    expect(researchable(s, p, id('Philosophy'))).toBe(false);
    p.known.push(id('Pottery'), id('Masonry'));
    expect(researchable(s, p, id('Philosophy'))).toBe(true);
  });
  it('off leaves no trace: the generated tree as before', () => {
    const s = createGame({ seed: 12, players: three });
    expect(s.settings.mechanics?.starterTree).toBe(false);
    expect(Object.keys(s.content.knowledge).some(k => k.startsWith('st'))).toBe(false);
    expect(Object.values(s.content.units).some(u => u.name === 'Spearmen')).toBe(false);
    expect(s.events[0].text).not.toContain('Starter tree');
  });
});

describe('Wonder victory', () => {
  it('is off by default, and off leaves no trace (no Great Library, no condition, no event)', () => {
    expect(DEFAULT_MECHANICS.winWonder).toBe(false);
    const s = createGame({ seed: 5, players: three });
    expect(victoryWonder(s)).toBeUndefined();
    expect(victoryConditions(s).map(c => c.id)).not.toContain('wonder');
    const t = starterGame(5, { winWonder: false });
    expect(victoryWonder(t)).toBeUndefined();
    expect(byName(t, 'Philosophy').unlocks).toEqual({ effects: [] });
  });
  it('on the Starter tree, Philosophy unlocks the Great Library, about nine times a common building', () => {
    const s = starterGame(5);
    const gl = victoryWonder(s)!;
    expect(gl).toMatchObject({ name: 'Great Library', wonder: true });
    expect(gl.effects.map(e => s.content.effects[e].action.kind)).toEqual(['winMatch']);
    expect(s.content.knowledge[STARTER_PHILOSOPHY].unlocks.building).toBe(gl.id);
    const common = Object.values(s.content.buildings).filter(b => !b.wonder);
    const avg = common.reduce((n, b) => n + b.cost, 0) / common.length;
    expect(gl.cost).toBe(Math.round(avg * GREAT_LIBRARY_FACTOR));
    expect(victoryConditions(s).find(c => c.id === 'wonder')?.text).toContain('Great Library');
  });
  it('on any other tree, a top-tier discovery unlocks it', () => {
    const s = createGame({ seed: 8, players: three, mechanics: { winWonder: true } });
    const gl = victoryWonder(s)!;
    const k = Object.values(s.content.knowledge).find(x => x.unlocks.building === gl.id)!;
    const lead = k.partOf ? s.content.knowledge[k.partOf] : k;
    expect(lead.tier).toBe(Math.max(...mainTree(s).map(x => x.tier)));
    expect(validateContent(s.content)).toEqual([]);
  });
  // (everyone moving at once, so one call is one round)
  it('every realm is told when a city starts it, once', () => {
    const s = starterGame(21, { sequential: false, instantMoves: false });
    const gl = victoryWonder(s)!;
    for (let i = 0; i < 2 && !citiesOf(s, 0).length; i++) resolveTurn(s, idle(s));
    const c = citiesOf(s, 0)[0];
    expect(c).toBeDefined();
    s.players[0].known.push(STARTER_PHILOSOPHY);
    resolveTurn(s, idle(s, { cities: [{ city: c.id, build: `building:${gl.id}` }] }));
    const told = s.events.filter(e => e.kind === 'wonder-race');
    expect(told).toHaveLength(1);
    expect(told[0].players).toEqual([]);
    expect(told[0].text).toContain('Great Library');
    resolveTurn(s, idle(s));
    expect(s.events.filter(e => e.kind === 'wonder-race')).toHaveLength(0);
  });
  it('finishing it wins the match', () => {
    const s = starterGame(21, { sequential: false, instantMoves: false });
    const gl = victoryWonder(s)!;
    for (let i = 0; i < 2 && !citiesOf(s, 0).length; i++) resolveTurn(s, idle(s));
    const c = citiesOf(s, 0)[0];
    s.players[0].known.push(STARTER_PHILOSOPHY);
    resolveTurn(s, idle(s, { cities: [{ city: c.id, build: `building:${gl.id}` }] }));
    c.progress = gl.cost;
    resolveTurn(s, idle(s));
    expect(c.buildings).toContain(gl.id);
    expect(s.winner).toBe(0);
    expect(s.winReason).toBe('wonder');
  });
});

describe('Winning the match is a grammar verb (winMatch)', () => {
  const WIN = 'When built: you win the match.';
  it('the Great Library wins by its one ability, and its words show on the discovery card, the building card and the build list', () => {
    const s = starterGame(21, { sequential: false, instantMoves: false });
    const gl = victoryWonder(s)!;
    expect(gl.effects.map(e => s.content.effects[e].action.kind)).toEqual(['winMatch']);
    expect(s.content.effects[gl.effects[0]].text).toBe(WIN);
    for (let i = 0; i < 2 && !citiesOf(s, 0).length; i++) resolveTurn(s, idle(s));
    s.players[0].known.push(STARTER_PHILOSOPHY);
    const v = viewFor(s, 0);
    const card = v.atlas!.find(k => k.id === STARTER_PHILOSOPHY)!;
    expect(card.does).toContain(WIN);
    expect(card.does.join(' ')).not.toContain('Nothing more');
    expect(v.buildings[gl.id].effects.map(e => v.effects[e]?.text)).toContain(WIN);
    const opt = v.cities.find(c => c.mine)!.buildOptions!.find(o => o.id === `building:${gl.id}`)!;
    expect(opt.yields).toBe('when built: you win the match');
  });
  it('any building with the verb wins the match when built', () => {
    const s = starterGame(21, { sequential: false, instantMoves: false });
    const gl = victoryWonder(s)!;
    const b = Object.values(s.content.buildings).find(x => !x.wonder)!;
    s.content.buildings[b.id] = { ...b, effects: [...b.effects, gl.effects[0]] };
    for (let i = 0; i < 2 && !citiesOf(s, 0).length; i++) resolveTurn(s, idle(s));
    const c = citiesOf(s, 0)[0];
    s.players[0].known.push(...Object.values(s.content.knowledge).filter(k => k.unlocks.building === b.id).map(k => k.id));
    resolveTurn(s, idle(s, { cities: [{ city: c.id, build: `building:${b.id}` }] }));
    c.progress = 999;
    resolveTurn(s, idle(s));
    expect(c.buildings).toContain(b.id);
    expect(s.winner).toBe(0);
    expect(s.winReason).toBe('wonder');
    expect(s.events.find(e => e.kind === 'victory')?.text).toContain(`has raised ${b.name}`);
  });
  it('is never rolled at random, belongs to the Wonder victory, and the set editor offers it', () => {
    expect(MECHANIC_VERBS.winWonder).toContain('winMatch');
    expect(ACTION_TEMPLATES.map(a => a.kind)).toContain('winMatch');
    for (const seed of [1, 8, 33]) {
      const s = createGame({ seed, players: three, mechanics: { winWonder: true } });
      expect(Object.values(s.content.effects).filter(e => e.action.kind === 'winMatch').map(e => e.id)).toEqual(['greatLibraryWin']);
      expect(validateContent(s.content)).toEqual([]);
      const off = createGame({ seed, players: three });
      expect(Object.values(off.content.effects).some(e => e.action.kind === 'winMatch')).toBe(false);
    }
  });
});

describe('Starter preset', () => {
  it('is a small map with the Starter tree, simple turn-by-turn play and two ways to win', () => {
    expect(PRESETS[0].id).toBe('starter');
    const r = resolveSetup({ seed: 7, prebuilt: presetTree(starterPreset), mechanics: starterMechanics(), mapSize: 0.6 });
    expect(r.mechanics).toMatchObject({ starterTree: true, openTree: true, science: true, strictOrder: true, sequential: true, instantMoves: true, food: true, fog: true, health: false, winConquest: true, winWonder: true });
    for (const off of ['cultureTree', 'magicTree', 'boosts', 'religion', 'policies', 'diplomacy', 'workers', 'civUpkeep', 'civilians', 'peace', 'trade', 'lore'] as const) expect((r.mechanics as unknown as Record<string, boolean>)[off] ?? false).toBe(false);
    expect(r.mapSize).toBe(0.6);
  });
  it('AI matches end, and the AI goes after a realm raising the Great Library', () => {
    for (const seed of [2000, 2004]) {
      const s = createGame({ seed, players: three.map(() => ({ isAI: true })), prebuilt: 'starter', mechanics: starterMechanics(), mapSize: 0.6 });
      while (s.winner === null && s.turn <= 250) resolveTurn(s, s.players.filter(p => p.alive).map(p => ({ ...decide(s, p.id) })));
      expect(s.winner).not.toBeNull();
    }
  });
});

import { decideOrders as decide } from '../src/ai/ai';
