// Three trees (optional): the Culture tree (worked with culture) and the Magic tree (worked with magic; spells live
// there), each following the Knowledge tree's rules: pondering or Science, hidden or visible, learn in order.
import { describe, expect, it } from 'vitest';
import { canBuildBuilding, lanePower, policyProblem, resolveTurn, withLane, topicUseful } from '../src/core/engine';
import type { GameState, Orders } from '../src/core/types';
import { createGame } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import { KNOWLEDGE_TREE, TREE_DEFS, type TreeDef } from '../src/core/treeDefs';
import { DEFAULT_MECHANICS } from '../src/core/types';
import { TOGGLES } from '../src/client/options';

const game = (mechanics: Record<string, boolean>, seed = 2900) => createGame({ seed, players: [{ isAI: true }, { isAI: true }], mechanics });
const play = (s: GameState, turns: number) => { for (let i = 0; i < turns && s.winner === null; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id))); };
const inTree = (s: GameState, t: string) => Object.values(s.content.knowledge).filter(k => k.tree === t);

describe('three trees off leave no trace', () => {
  it('no tree marks, no lanes, no magic verb', () => {
    const s = game({ spells: true });
    expect(Object.values(s.content.knowledge).some(k => k.tree)).toBe(false);
    expect(Object.values(s.content.effects).some(e => e.action.kind === 'mana')).toBe(false);
    expect(viewFor(s, 0).lanes).toEqual([]);
    play(s, 15);
    expect(s.players.every(p => p.lanes === undefined)).toBe(true);
  });
  it('turning them on leaves the map and the Knowledge tree alone', () => {
    const a = game({}), b = game({ cultureTree: true, magicTree: true });
    expect(b.terrain).toEqual(a.terrain);
    for (const id of Object.keys(a.content.knowledge)) expect(b.content.knowledge[id].name).toBe(a.content.knowledge[id].name);
  });
});

describe('three trees', () => {
  it('each tree has tiers like the Knowledge tree; content is valid; spells move to the Magic tree', () => {
    for (const seed of [2900, 2901, 2902]) {
      const s = game({ cultureTree: true, magicTree: true, spells: true, policies: true }, seed);
      expect(validateContent(s.content)).toEqual([]);
      for (const t of ['culture', 'magic']) {
        const ks = inTree(s, t);
        expect(new Set(ks.map(k => k.tier)).size).toBeGreaterThanOrEqual(2);
        expect(ks.some(k => k.tier === 1 && k.sources.some(x => x.startsWith('terrain:')))).toBe(true);
      }
      expect(Object.values(s.content.knowledge).filter(k => k.kind === 'spell').every(k => k.tree === 'magic')).toBe(true);
      // the Knowledge tree's view shows only its own discoveries
    }
  });
  it('the Knowledge tree never discovers Culture or Magic discoveries, and each tree only its own', () => {
    const s = game({ cultureTree: true, magicTree: true, spells: true }, 2910);
    play(s, 60);
    const p = s.players[0];
    for (const id of p.known) {
      const how = p.found[id]?.from ?? '';
      const tree = s.content.knowledge[id].tree;
      expect(tree === undefined || how.startsWith('terrain:') || how.startsWith('knowledge:') || how.startsWith('building:') || how.startsWith('unit:') || how.startsWith('spell:') || how.startsWith('deal')).toBe(true);
    }
    // each realm found things in both new trees
    expect(s.players.some(q => q.known.some(k => s.content.knowledge[k].tree === 'culture'))).toBe(true);
    expect(s.players.some(q => q.known.some(k => s.content.knowledge[k].tree === 'magic'))).toBe(true);
  });
  it('a tree is worked with its own power, on the topic chosen for it', () => {
    const s = game({ cultureTree: true });
    const p = s.players[0];
    expect(lanePower(s, p, 'culture').total).toBeGreaterThan(0);
    const topic = withLane(s, p, 'culture', () => viewFor(s, 0).lanes[0].ponder.topics[0].topic);
    const orders: Orders[] = s.players.map(q => ({ player: q.id, units: [], cities: [], ...(q.id === 0 ? { lanes: { culture: { ponder: topic } } } : {}) }));
    resolveTurn(s, orders);
    expect(p.lanes!.culture!.ponderTopic).toBe(topic);
    expect(p.lanes!.culture!.ponder[topic].progress).toBe(lanePower(s, p, 'culture').total);
    // the Knowledge tree's own topic is untouched
    expect(p.ponderTopic).not.toBe(undefined);
    expect(withLane(s, p, 'culture', () => topicUseful(s, p, topic))).toBe(true);
  });
  it('Science works in every tree: a goal per tree, research with that tree\'s power', () => {
    const s = game({ cultureTree: true, magicTree: true, openTree: true, science: true, spells: true }, 2920);
    const v = viewFor(s, 0);
    expect(v.lanes.map(l => l.id)).toEqual(['culture', 'magic']);
    for (const l of v.lanes) { expect(l.research).not.toBeNull(); expect(l.atlas!.every(n => inTree(s, l.id).some(k => k.id === n.id))).toBe(true); }
    expect(v.atlas!.some(n => s.content.knowledge[n.id].tree)).toBe(false);
    const deep = v.lanes[0].atlas!.filter(n => n.path && n.tier >= 2)[0];
    const orders: Orders[] = s.players.map(q => ({ player: q.id, units: [], cities: [], ...(q.id === 0 ? { lanes: { culture: { research: deep.id } } } : {}) }));
    resolveTurn(s, orders);
    expect(s.players[0].lanes!.culture!.research!.target === deep.id || s.players[0].known.includes(deep.id)).toBe(true);
    play(s, 60);
    expect(s.players.some(q => q.known.some(k => s.content.knowledge[k].tree === 'culture'))).toBe(true);
    expect(s.players.some(q => q.known.some(k => s.content.knowledge[k].kind === 'spell'))).toBe(true);
  });
  it('culture discoveries teach buildings and (with policies) open new policies', () => {
    let saw = false;
    for (const seed of [2900, 2901, 2902, 2903]) {
      const s = game({ cultureTree: true, policies: true }, seed);
      const p = s.players[0];
      const b = inTree(s, 'culture').find(k => k.unlocks.building);
      if (b) { expect(canBuildBuilding(s, p, b.unlocks.building!)).toBe(false); p.known.push(b.id); expect(canBuildBuilding(s, p, b.unlocks.building!)).toBe(true); }
      const pk = inTree(s, 'culture').find(k => k.unlocks.policy);
      if (!pk) continue;
      saw = true;
      const pol = s.content.policies!.policies[pk.unlocks.policy!];
      p.policies = [`branch:${pol.branch}`];
      expect(policyProblem(s, p, pol.id, true)).toMatch(/Culture tree/);
      p.known.push(pk.id);
      expect(policyProblem(s, p, pol.id, true)).toBe('');
    }
    expect(saw).toBe(true);
  });
});

describe('each tree shows only its own discoveries', () => {
  it('the found-tree views of Knowledge, Culture and Magic share no discovery', async () => {
    const { buildTree } = await import('../src/client/tree');
    const s = game({ cultureTree: true, magicTree: true, spells: true });
    play(s, 40);
    const v = viewFor(s, 0);
    const ids = (l: 'knowledge' | 'culture' | 'magic') => buildTree(v, l).filter(n => n.id.startsWith('k:')).map(n => n.id.slice(2));
    const [k, c, m] = [ids('knowledge'), ids('culture'), ids('magic')];
    expect(c.length).toBeGreaterThan(0);
    expect(m.length).toBeGreaterThan(0);
    for (const [l, list] of [['knowledge', k], ['culture', c], ['magic', m]] as const) for (const id of list) expect(s.content.knowledge[id].tree ?? 'knowledge').toBe(l);
    expect(k.length + c.length + m.length).toBe(v.knowledge.length);
    // refinements sit in one tree only
    const techs = (l: 'knowledge' | 'culture' | 'magic') => buildTree(v, l).filter(n => n.kind === 'tech').length;
    expect(techs('knowledge') + techs('culture') + techs('magic')).toBe(v.upgrades.length);
  });
});

describe('trees come from TREE_DEFS', () => {
  it('ids and id prefixes are unique, and each tree has a start-menu switch', () => {
    expect(new Set(TREE_DEFS.map(t => t.id)).size).toBe(TREE_DEFS.length);
    expect(new Set(TREE_DEFS.map(t => t.prefix)).size).toBe(TREE_DEFS.length);
    for (const t of TREE_DEFS) {
      expect(t.id).not.toBe(KNOWLEDGE_TREE);
      expect(t.prefix).toMatch(/^[a-z]$/);
      expect(t.mechanic! in DEFAULT_MECHANICS).toBe(true);
      expect(TOGGLES[t.mechanic!]).toBeDefined();
    }
  });
  it('a new entry is a whole new tree: generated, shown, chosen by the AI and worked', () => {
    // a test-only tree that rides on the Magic tree's switch, worked with culture
    const def: TreeDef = { id: 'lore', name: 'Lore', mark: '☙', unit: 'lore', color: '#7a5a1a', mechanic: 'magicTree', power: 'culture', prefix: 'l', seed: 'loreTree',
      nouns: ['Tale', 'Riddle', 'Proverb', 'Myth'], buildingNouns: ['Story Hall', 'Lorehouse'], theme: ['culture', 'sight', 'ponderPower'] };
    TREE_DEFS.push(def);
    try {
      const s = game({ cultureTree: true, magicTree: true }, 2930);
      expect(validateContent(s.content)).toEqual([]);
      expect(inTree(s, 'lore').length).toBeGreaterThan(2);
      expect(viewFor(s, 0).lanes.map(l => l.id)).toEqual(['culture', 'magic', 'lore']);
      expect(viewFor(s, 0).lanes[2]).toMatchObject({ name: 'Lore', mark: '☙', unit: 'lore', color: '#7a5a1a' });
      expect(decideOrders(s, 0).lanes?.lore).toBeDefined();
      play(s, 60);
      expect(s.players.some(q => q.known.some(k => s.content.knowledge[k].tree === 'lore'))).toBe(true);
      // the other trees are generated as before
      const plain = (() => { TREE_DEFS.pop(); try { return game({ cultureTree: true, magicTree: true }, 2930); } finally { TREE_DEFS.push(def); } })();
      for (const k of Object.values(plain.content.knowledge)) expect(s.content.knowledge[k.id]?.name).toBe(k.name);
    } finally { TREE_DEFS.splice(TREE_DEFS.indexOf(def), 1); }
  });
});
