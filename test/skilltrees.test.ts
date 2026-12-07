// Skill trees: trees besides Knowledge set on the start menu, each with its own resource, gathering, shape, city
// yield and rules (learn in order, visible tree, discovery, Eurekas), and a grammar verb for its power.
import { describe, expect, it } from 'vitest';
import { lanePower, resolveTurn } from '../src/core/engine';
import type { GameState, SkillTreeSetup } from '../src/core/types';
import { createGame, resolveSetup } from '../src/gen/game';
import { PRESETS, presetTrees } from '../src/core/presets';
import { validateContent } from '../src/gen/content';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';

const game = (trees: SkillTreeSetup[] | undefined, mechanics: Record<string, boolean | 'random'> = {}, seed = 3100) =>
  createGame({ seed, players: [{ isAI: true }, { isAI: true }], mechanics, trees });
const play = (s: GameState, turns: number) => { for (let i = 0; i < turns && s.winner === null; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id))); };
const inTree = (s: GameState, t: string) => Object.values(s.content.knowledge).filter(k => k.tree === t);
const powerEffects = (s: GameState) => Object.values(s.content.effects).filter(e => e.action.kind === 'treePower');

describe('skill trees off leave no trace', () => {
  it('no trees from the start menu: nothing of them, and the match is as before', () => {
    const a = game(undefined), b = game([]);
    expect(a.settings.trees).toBeUndefined();
    expect(b.settings.trees).toEqual([]);
    expect(powerEffects(a)).toEqual([]);
    expect(b.content).toEqual(a.content);
    play(a, 10); play(b, 10);
    expect(b.players.map(p => p.known)).toEqual(a.players.map(p => p.known));
  });
  it('the Culture and Magic switches still work without the list', () => {
    const s = game(undefined, { cultureTree: true, magicTree: true });
    expect(viewFor(s, 0).lanes.map(l => l.id)).toEqual(['culture', 'magic']);
    expect(powerEffects(s)).toEqual([]);
  });
});

describe('skill trees', () => {
  it('a new tree: its own name, gathering, depth, breadth and city yield, generated and played', () => {
    const s = game([{ name: 'Lore', gather: 'Study', depth: 3, breadth: 1, cityYield: 'mid' }]);
    expect(validateContent(s.content)).toEqual([]);
    const ks = inTree(s, 's1');
    expect(ks.length).toBeGreaterThan(3);
    expect(Math.max(...ks.map(k => k.tier))).toBeLessThanOrEqual(3);
    const lv = viewFor(s, 0).lanes;
    expect(lv.map(l => l.id)).toEqual(['s1']);
    expect(lv[0]).toMatchObject({ name: 'Lore', gather: 'Study', unit: 'lore' });
    // mid: a quarter of a first-tier discovery from every city each turn
    expect(lanePower(s, s.players[0], 's1').total).toBe(2);
    // its power is in the grammar: a building makes it, and only this tree's power
    expect(powerEffects(s).length).toBeGreaterThan(0);
    expect(powerEffects(s).every(e => e.action.kind === 'treePower' && e.action.tree === 's1' && e.text.includes('lore'))).toBe(true);
    play(s, 60);
    expect(s.players.some(p => p.known.some(k => s.content.knowledge[k].tree === 's1'))).toBe(true);
  });
  it('several new trees, each with its own ids', () => {
    const s = game([{ name: 'Lore' }, { name: 'Craft', cityYield: 'lot' }, { name: 'Faith', depth: 5 }]);
    expect(validateContent(s.content)).toEqual([]);
    expect(viewFor(s, 0).lanes.map(l => l.name)).toEqual(['Lore', 'Craft', 'Faith']);
    for (const id of ['s1', 's2', 's3']) expect(inTree(s, id).length).toBeGreaterThan(2);
    expect(lanePower(s, s.players[0], 's2').total).toBe(4);
    play(s, 30);
    expect(s.winner === null || s.winner >= 0).toBe(true);
  });
  it('the built-in trees come from the list too, renamed', () => {
    const s = game([{ base: 'culture', name: 'Arts' }, { base: 'magic' }]);
    expect(s.settings.mechanics!.cultureTree).toBe(true);
    expect(s.settings.mechanics!.magicTree).toBe(true);
    expect(viewFor(s, 0).lanes.map(l => [l.id, l.name])).toEqual([['culture', 'Arts'], ['magic', 'Magic']]);
    // and leaving them out of the list switches them off, whatever the switches say
    expect(game([], { cultureTree: true }).settings.mechanics!.cultureTree).toBe(false);
  });
  it('a tree with its own rules: researched and visible while the Knowledge tree is pondered and hidden', () => {
    const s = game([{ name: 'Lore', openTree: true, science: true }]);
    const v = viewFor(s, 0);
    expect(v.research).toBeNull();
    expect(v.atlas).toBeNull();
    expect(v.lanes[0].research).not.toBeNull();
    expect(v.lanes[0].atlas!.length).toBe(inTree(s, 's1').length);
    play(s, 40);
    expect(s.players.some(p => p.known.some(k => s.content.knowledge[k].tree === 's1'))).toBe(true);
    // and the other way round: Science in the Knowledge tree, pondering in this one
    const t = game([{ name: 'Lore', science: false }], { openTree: true, science: true });
    const w = viewFor(t, 0);
    expect(w.research).not.toBeNull();
    expect(w.lanes[0].research).toBeNull();
    expect(w.lanes[0].atlas).not.toBeNull(); // visible, like the Knowledge tree
  });
  it('Eurekas for one tree only', () => {
    const s = game([{ name: 'Lore', openTree: true, science: true, boosts: true }]);
    expect(inTree(s, 's1').filter(k => !k.partOf).every(k => k.boost)).toBe(true);
    expect(Object.values(s.content.knowledge).some(k => !k.tree && k.boost)).toBe(false);
    play(s, 30);
  });
  it('Random rolls each setting, the same way for the same seed', () => {
    const t: SkillTreeSetup[] = [{ name: 'Lore', inPlay: 'random', depth: 'random', breadth: 'random', cityYield: 'random', strictOrder: 'random', openTree: 'random', science: 'random', boosts: 'random', spells: 'random' }];
    const rolls = [1, 2, 3, 4, 5, 6, 7, 8].map(seed => resolveSetup({ seed, trees: t }).trees!);
    expect(rolls.some(r => r.length === 0) && rolls.some(r => r.length === 1)).toBe(true);
    expect(resolveSetup({ seed: 5, trees: t }).trees).toEqual(resolveSetup({ seed: 5, trees: t }).trees);
    for (const r of rolls.flat()) { expect(r.depth).toBeGreaterThanOrEqual(2); expect(r.depth).toBeLessThanOrEqual(8); }
    // trees never change what the other settings roll
    const a = resolveSetup({ seed: 9, tree: { depth: 'random' }, food: 'random' }), b = resolveSetup({ seed: 9, tree: { depth: 'random' }, food: 'random', trees: t });
    expect([b.tree, b.food]).toEqual([a.tree, a.food]);
  });
  it('usable effects: a spellbook of the tree\'s own, with its own name', () => {
    const s = game([{ name: 'Lore', spells: true, spellbook: 'Grimoire' }]);
    expect(validateContent(s.content)).toEqual([]);
    const sp = Object.values(s.content.spells ?? {});
    expect(sp.length).toBeGreaterThan(2);
    expect(sp.every(x => x.tree === 's1')).toBe(true);
    expect(Object.values(s.content.knowledge).filter(k => k.kind === 'spell').every(k => k.tree === 's1')).toBe(true);
    expect(viewFor(s, 0).spellbooks).toEqual(['Grimoire']);
    expect(viewFor(s, 0).spells).toEqual([]);
    play(s, 80);
    const learned = s.players.flatMap(p => p.known).filter(k => s.content.knowledge[k].kind === 'spell');
    expect(learned.length).toBeGreaterThan(0);
    expect(viewFor(s, s.players.findIndex(p => p.known.includes(learned[0]))).spells!.every(x => x.book === 'Grimoire')).toBe(true);
    // with the spellbook and the Magic tree on too: three books' worth of spells, each where it belongs
    const t = game([{ base: 'magic' }, { name: 'Lore', spells: true }], { spells: true });
    const ss = Object.values(t.content.spells!);
    expect(ss.some(x => !x.tree) && ss.some(x => x.tree === 's1')).toBe(true);
    expect(Object.values(t.content.knowledge).filter(k => k.kind === 'spell').every(k => k.tree === (t.content.spells![k.unlocks.spell!].tree ?? 'magic'))).toBe(true);
    expect(viewFor(t, 0).spellbooks).toEqual(['Spellbook', 'Lore book']);
  });
  it('no spellbook without usable effects', () => {
    const s = game([{ name: 'Lore', spells: false }]);
    expect(s.content.spells).toBeUndefined();
    expect(viewFor(s, 0).spells).toBeNull();
    expect(viewFor(s, 0).spellbooks).toBeUndefined();
  });
  it('names are plain words', () => {
    const s = game([{ name: '<b>Lore</b>', gather: 'St"udy' }]);
    expect(s.settings.trees![0]).toMatchObject({ name: 'bLore/b', gather: 'Study' });
  });
});

describe('prebuilt skills', () => {
  it('each ready-made tree sets the Civ options it stands for, and the visible tree and Science', () => {
    const civ5 = resolveSetup({ seed: 1, prebuilt: 'civ5' }), civ6 = resolveSetup({ seed: 1, prebuilt: 'civ6' }), costs = resolveSetup({ seed: 1, prebuilt: 'civ5costs' });
    expect([civ5.mechanics.civTech, civ5.mechanics.civTree, civ5.mechanics.civ6Tree, civ5.blueprint?.id]).toEqual([true, true, false, 'civ']);
    expect([civ6.mechanics.civTech, civ6.mechanics.civTree, civ6.mechanics.civ6Tree, civ6.blueprint?.id]).toEqual([true, false, true, 'civ']);
    expect([costs.mechanics.civTech, costs.mechanics.civTree, costs.blueprint]).toEqual([true, false, undefined]);
    for (const r of [civ5, civ6, costs]) expect([r.mechanics.openTree, r.mechanics.science]).toEqual([true, true]);
    // a plain tree from the list leaves them off, whatever the switches say
    expect(resolveSetup({ seed: 1, prebuilt: 'any', mechanics: { civTech: true } }).mechanics.civTech).toBe(resolveSetup({ seed: 1, prebuilt: 'any' }).mechanics.civTech);
    const picks = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(seed => { const r = resolveSetup({ seed, prebuilt: 'any' }); return `${r.blueprint?.id}/${r.mechanics.civTech}`; }));
    expect(picks.size).toBeGreaterThan(2);
  });
  it('the modes put their trees beside Knowledge through the list', () => {
    const byId = Object.fromEntries(PRESETS.map(p => [p.id, presetTrees(p)]));
    expect(byId.civilization6).toEqual([{ base: 'culture' }]);
    expect(byId.arcane).toEqual([{ base: 'magic' }]);
    expect(byId.dynasty).toEqual([{ base: 'culture' }]);
    expect(byId.classic).toEqual([]);
    for (const p of PRESETS) { expect(p.mechanics.cultureTree).toBeUndefined(); expect(p.mechanics.magicTree).toBeUndefined(); expect(p.mechanics.civTree).toBeUndefined(); }
  });
});
