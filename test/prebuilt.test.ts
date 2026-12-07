// Pre-built trees: hand-picked trees, the same in every match that picks them; the Civilization tree and its names.
import { describe, expect, it } from 'vitest';
import { createGame, resolveSetup } from '../src/gen/game';
import { generateContent, validateContent } from '../src/gen/content';
import { TREE_BLUEPRINTS, TREE_CHOICES } from '../src/core/trees';
import { PRESETS, presetTree } from '../src/core/presets';

const two = [{ isAI: true }, { isAI: true }];
const unitNames = (s: ReturnType<typeof createGame>) => Object.values(s.content.units).map(u => u.name).sort();

describe('pre-built trees', () => {
  it('the default is a generated tree, with no trace of the option', () => {
    const a = createGame({ seed: 41, players: two });
    const b = createGame({ seed: 41, players: two, prebuilt: 'generated' });
    expect(a.settings.prebuilt).toBeUndefined();
    expect(JSON.stringify(a.content)).toBe(JSON.stringify(b.content));
    expect(JSON.stringify(a.content)).toBe(JSON.stringify(generateContent(41, a.content.tree, a.content.mechanics)));
    expect(a.events[0].text).not.toContain('pre-built');
  });
  it('a pre-built tree is the same in every match, and the map still comes from the match seed', () => {
    for (const bp of TREE_BLUEPRINTS) {
      const a = createGame({ seed: 41, players: two, prebuilt: bp.id });
      const b = createGame({ seed: 977, players: two, prebuilt: bp.id });
      expect(unitNames(a)).toEqual(unitNames(b));
      expect(a.content.tree).toEqual({ depth: bp.depth, breadth: bp.breadth });
      expect(validateContent(a.content)).toEqual([]);
      expect(a.settings.prebuilt).toBe(bp.id);
      expect(a.events[0].text).toContain(`the pre-built tree ${bp.name}`);
      expect(a.terrain).toEqual(createGame({ seed: 41, players: two }).terrain);
      // every tier but the top has at least two land units
      for (let t = 1; t < bp.depth; t++) expect(Object.values(a.content.units).filter(u => !u.monster && u.domain === 'land' && u.tier === t).length).toBeGreaterThanOrEqual(2);
    }
  });
  it('a pre-built tree fixes depth and breadth whatever the menu says', () => {
    const s = resolveSetup({ seed: 5, prebuilt: 'long', tree: { depth: 2, breadth: 3 } });
    expect(s.tree).toEqual({ depth: 6, breadth: 0.8 });
  });
  it('Random picks one of the trees (generated or pre-built), from the seed', () => {
    const picks = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const s = resolveSetup({ seed, prebuilt: 'random' });
      picks.add(s.blueprint?.id ?? 'generated');
      expect(resolveSetup({ seed, prebuilt: 'random' }).blueprint?.id).toBe(s.blueprint?.id);
    }
    for (const id of picks) expect(TREE_CHOICES()).toContain(id);
    expect(picks.size).toBeGreaterThan(3);
  });
});

describe('the Civilization tree', () => {
  const s = createGame({ seed: 41, players: two, prebuilt: 'civ' });
  const c = s.content;
  it('has real-world resources and discoveries', () => {
    const real = ['Wheat', 'Horses', 'Cattle', 'Cotton', 'Iron', 'Copper', 'Stone', 'Coal', 'Gold', 'Silver', 'Marble', 'Gems', 'Furs', 'Deer', 'Dyes', 'Timber', 'Incense', 'Salt', 'Spices', 'Oil', 'Fish', 'Whales', 'Pearls', 'Crabs'];
    for (const r of Object.values(c.resources)) expect(real).toContain(r.name);
    const names = Object.values(c.knowledge).map(k => k.name);
    expect(names).toEqual(expect.arrayContaining(['Pottery', 'Writing']));
    expect(Object.values(c.buildings).map(b => b.name)).toEqual(expect.arrayContaining(['Granary', 'Library']));
  });
  it('no generated name is left anywhere in the base tree', () => {
    const raw = generateContent(TREE_BLUEPRINTS.find(b => b.id === 'civ')!.contentSeed, c.tree, c.mechanics);
    const json = JSON.stringify(c);
    for (const r of Object.values(raw.resources)) expect(json).not.toMatch(new RegExp(`\\b${r.name}\\b`));
    for (const u of Object.values(raw.units)) if (u.id !== 'settler' && (!u.monster || u.domain === 'land')) expect(json).not.toContain(`"${u.name}"`);
    for (const b of Object.values(raw.buildings)) expect(json).not.toContain(b.name);
  });
  it('keeps every number of the tree it renames', () => {
    const raw = generateContent(TREE_BLUEPRINTS.find(b => b.id === 'civ')!.contentSeed, c.tree, c.mechanics);
    for (const u of Object.values(raw.units)) expect(c.units[u.id].attack.map(f => f.value)).toEqual(u.attack.map(f => f.value));
    expect(Object.keys(c.knowledge)).toEqual(Object.keys(raw.knowledge));
  });
  it('the Civilization mode uses it, and names its barbarians, wonders and policies', () => {
    const p = PRESETS.find(x => x.id === 'civilization')!;
    expect(presetTree(p)).toBe('civ5'); // the Civ 5 tech tree, on the pre-built Civilization tree
    expect(presetTree(PRESETS.find(x => x.id === 'classic')!)).toBe('generated');
    expect(presetTree(PRESETS.find(x => x.id === 'chaos')!)).toBe('random');
    const g = createGame({ seed: 41, players: two, prebuilt: 'civ', mechanics: { monstersLand: true, wonders: true, policies: true } });
    expect(Object.values(g.content.units).filter(u => u.monster && u.domain === 'land').every(u => u.name.startsWith('Barbarian'))).toBe(true);
    const wonders = Object.values(g.content.buildings).filter(b => b.wonder).map(b => b.name);
    expect(wonders.length).toBeGreaterThan(0);
    expect(wonders.some(n => ['Pyramids', 'Stonehenge', 'Great Library', 'Colossus', 'Hanging Gardens'].includes(n))).toBe(true);
    expect(Object.values(g.content.policies!.branches).map(b => b.name)).toContain('Heritage');
  });
});
