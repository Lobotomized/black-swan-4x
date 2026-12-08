// Starter tree (a Prebuilt skill, option starterTree): for new players, the knowledge tree becomes 12 hand-made
// discoveries in four tiers and three lanes (economy, military, exploration), each unlocking one thing you can see.
// The army and the buildings become a small fixed set on the generated scale (dice battles as usual); nothing costs
// resources, and there are no refinements. Philosophy, at the top, unlocks the Great Library when the Wonder
// victory is in play (addVictoryWonder, which also serves every other tree).
//
// Tech bonuses: any entry may also list `bonuses`, improvements it brings besides its unlocks (the full list of targets
// and changes is at TreeBonus in civtree.ts). Entries without it play as before. For example:
//   { civ: 'Bronze Working', ..., units: ['Spearmen'], bonuses: [{ target: 'class', name: 'melee', die: 'attack', improve: 1 }] }
//   { civ: 'Pottery', ..., bonuses: [{ target: 'perCity', resource: 'food', amount: 1 }, { target: 'allUnits', movement: 1 }] }
import type { BuildingDef, Content, Effect } from '../core/types';
import { applyBuildingSet, type CivBuildingSpec } from './civbuildings';
import { describeEffect } from './effects';
import { applyHistoryTree, type CivTech } from './civtree';
import { applyRoster, type CivUnitSpec } from './civunits';

/** a Settler's cost on the generated scale: the costs below are on it */
const SETTLER = 20;

export const STARTER_ROSTER: CivUnitSpec[] = [
  { era: 1, name: 'Spearmen', teach: 'Bronze Working', cls: 'melee', str: 3, food:2, mv: 3, cost: 13, vsMounted: 1 },
  { era: 1, name: 'Scouts', teach: 'Scouting', cls: 'recon', str: 2, mv: 3, cost: 6, basic:true },
  { era: 2, name: 'Archers', teach: 'Archery', cls: 'ranged', str: 3, rs: 5,food:2, range: 2, mv: 2, cost: 16, },
  { era: 2, name: 'Horsemen', teach: 'Horseback Riding', cls: 'mounted',food:2, str: 5, mv: 4, cost: 18, vsCity: -0.33 },
  { era: 3, name: 'Swordsmen', teach: 'Iron Working', cls: 'melee',food:2, str: 7, mv: 2, cost: 23 },
  { era: 4, name: 'Catapults', teach: 'Mathematics', cls: 'siege', str: 3,food:2, rs: 9, range: 2, mv: 2, cost: 28, vsCity: 2 },
];

/** The buildings (the Market's gold only when Gold is in play, so nothing of Gold shows without it). */
export const starterBuildings = (gold: boolean): CivBuildingSpec[] => [
  { era: 1, name: 'Granary', teach: 'Farming', cost: 16, foodCap: 2 },
  { era: 2, name: 'Storehouse', teach: 'Pottery', cost: 18, foodCap: 1 },
  { era: 2, name: 'Library', teach: 'Writing', cost: 20, ponder: 2 },
  { era: 3, name: 'Walls', teach: 'Masonry', cost: 22, defense: 6 },
  { era: 3, name: 'Market', teach: 'Currency', cost: 26, foodCap:1, ponder:2, flatProd:1 },
];

export const STARTER_TREE: CivTech[] = [
  { civ: 'Farming', name: 'Farming', col: 0, row: 0, turns: 0, pre: [], buildings: ['Granary'] },
  { civ: 'Bronze Working', name: 'Bronze Working', col: 0, row: 2, turns: 0, pre: [], units: ['Spearmen'] },
  { civ: 'Scouting', name: 'Scouting', col: 0, row: 3, turns: 0, pre: [], bonuses:[{ target: 'unit', name: 'Scouts', movement: 1 }, { target: 'unit', name: 'Scouts', die: "both",improve:3 }] },
  { civ: 'Pottery', name: 'Pottery', col: 1, row: 0, turns: 0, pre: ['Farming'], buildings: ['Storehouse'] },
  { civ: 'Writing', name: 'Writing', col: 1, row: 1, turns: 0, pre: ['Farming'], buildings: ['Library'] },
  { civ: 'Archery', name: 'Archery', col: 1, row: 2, turns: 0, pre: ['Bronze Working'], units: ['Archers'] },
  { civ: 'Horseback Riding', name: 'Horseback Riding', col: 1, row: 3, turns: 0, pre: ['Scouting'], units: ['Horsemen'] },
  { civ: 'Masonry', name: 'Masonry', col: 2, row: 0, turns: 0, pre: ['Pottery'], buildings: ['Walls'] },
  { civ: 'Currency', name: 'Currency', col: 2, row: 1, turns: 0, pre: ['Writing'], buildings: ['Market'] },
  { civ: 'Iron Working', name: 'Iron Working', col: 2, row: 2, turns: 0, pre: ['Archery', 'Bronze Working'], units: ['Swordsmen'] },
  { civ: 'Mathematics', name: 'Mathematics', col: 3, row: 2, turns: 0, pre: ['Currency', 'Iron Working'], all: true, units: ['Catapults'] },
  { civ: 'Philosophy', name: 'Philosophy', col: 3, row: 0, turns: 0, pre: ['Writing', 'Masonry'], all: true },
];
/** our tier of each column */
export const STARTER_ERA = [1, 2, 3, 4];
/** research cost by column: 1, 2, 3 and 5 times a first-tier discovery */
export const STARTER_COST = [8, 16, 24, 40];
/** the id of Philosophy, which holds the Great Library */
export const STARTER_PHILOSOPHY = `st${STARTER_TREE.findIndex(t => t.civ === 'Philosophy')}`;

export function applyStarterTree(c0: Content, opts: { roster: boolean; buildings: boolean }): Content {
  let c = c0;
  if (opts.roster) c = applyRoster(c, { roster: STARTER_ROSTER, settler: SETTLER, strScale: 1, resOrder: [], prefix: 'stu', eras: 4, scaleMonsters: false });
  if (opts.buildings) c = applyBuildingSet(c, { list: starterBuildings(!!c.mechanics?.gold), settler: SETTLER, prefix: 'stb', eras: 4 });
  c = applyHistoryTree(c, { tree: STARTER_TREE, era: STARTER_ERA, eras: 4, prefix: 'st', cost: t => STARTER_COST[t.col], wonderName: () => undefined });
  // resources nothing in the match is made of are not revealed at all (the Starter army and buildings need none)
  const needed = new Set([...Object.values(c.units), ...Object.values(c.buildings), ...Object.values(c.works ?? {})].flatMap(x => Object.keys(x.resources ?? {})));
  for (const s of Object.values(c.spells ?? {})) for (const r of Object.keys(s.cost ?? {})) needed.add(r);
  for (const k of Object.values(c.knowledge)) if (k.partOf && !k.tree && k.unlocks.resource && !needed.has(k.unlocks.resource)) {
    const lead = c.knowledge[k.partOf];
    c.knowledge[lead.id] = { ...lead, bundle: (lead.bundle ?? []).filter(x => x !== k.id) };
    if (!c.knowledge[lead.id].bundle!.length) delete c.knowledge[lead.id].bundle;
    delete c.knowledge[k.id];
  }
  // no refinements: the tree's discoveries are the only research (the other trees keep theirs)
  c.techs = Object.fromEntries(Object.entries(c.techs).filter(([topic]) => { const [kind, id] = topic.split(':'); return kind === 'spell' || (kind === 'knowledge' && !!c.knowledge[id]?.tree); }));
  // Scouts see one tile further (with Fog of war: without it the whole map is open)
  const scouts = Object.values(c.units).find(u => u.name === 'Scouts' && !u.monster);
  if (scouts && c.mechanics?.fog) {
    c.effects = { ...c.effects, stsight: { id: 'stsight', trigger: 'passive', conditions: [], action: { kind: 'sight', amount: 1 }, target: 'self', chance: 1, cost: 1, text: 'Sees one tile further.', name: 'Keen Eyes' } as Effect };
    c.units = { ...c.units, [scouts.id]: { ...scouts, effects: [...scouts.effects, 'stsight'] } };
  }
  const top = c.knowledge[STARTER_PHILOSOPHY];
  if (top && top.kind === 'bonus') top.text = 'The top of the tree.';
  return c;
}

/** Wonder victory: the Great Library costs this many times a common building. */
export const GREAT_LIBRARY_FACTOR = 9;
/**
 * Wonder victory: adds the Great Library, a wonder that wins the match, unlocked by the given discovery (the Starter
 * tree's Philosophy) or else by the top tier's discovery that brings the least.
 */
export function addVictoryWonder(c0: Content, hostId?: string): Content {
  const common = Object.values(c0.buildings).filter(b => !b.wonder && !b.natural);
  const avg = common.length ? common.reduce((s, b) => s + b.cost, 0) / common.length : 20;
  const main = Object.values(c0.knowledge).filter(k => !k.tree && !k.partOf);
  if (!main.length) return c0;
  const topTier = Math.max(...main.map(k => k.tier));
  const host = (hostId && c0.knowledge[hostId]) || [...main].filter(k => k.tier === topTier)
    .sort((a, b) => (a.bundle?.length ?? 0) - (b.bundle?.length ?? 0) || a.id.localeCompare(b.id, undefined, { numeric: true }))[0];
  const id = 'greatLibrary';
  // its one ability, in the grammar: when built, you win the match (the winMatch verb, never rolled at random)
  const win: Effect = { id: `${id}Win`, name: '', trigger: 'buildingBuilt', target: 'owner', conditions: [], action: { kind: 'winMatch' }, chance: 1, cost: 0, text: '' };
  win.text = describeEffect(win, { resource: r => r, unit: u => u, knowledge: k => k });
  const def: BuildingDef = { id, name: 'Great Library', cost: Math.round(avg * GREAT_LIBRARY_FACTOR), resources: {}, produces: {}, ponderPower: 0, effects: [win.id], tier: host.tier, glyph: 7777, wonder: true };
  const c: Content = { ...c0, buildings: { ...c0.buildings, [id]: def }, effects: { ...c0.effects, [win.id]: win }, knowledge: { ...c0.knowledge } };
  const text = 'Lets one of your cities raise the Great Library, a wonder only one city in the world can have: finishing it wins the match.';
  if (host.kind === 'bonus' && !host.unlocks.effects?.length) c.knowledge[host.id] = { ...host, kind: 'building', unlocks: { building: id }, text };
  else {
    const kid = `${host.id}gl`;
    c.knowledge[kid] = { id: kid, name: 'Great Library', tier: host.tier, kind: 'building', unlocks: { building: id }, related: [host.id], sources: [...host.sources], text, partOf: host.id };
    c.knowledge[host.id] = { ...host, bundle: [...(host.bundle ?? []), kid] };
  }
  return c;
}
