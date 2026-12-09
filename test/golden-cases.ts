// The golden matches (see golden.test.ts): the cases and how each is played and fingerprinted.
import { MECHANIC_IDS, type Mechanics, type ToggleChoice } from '../src/core/types';
import { activePlayer, playTurn, resolveTurn, sequentialOn } from '../src/core/engine';
import { createGame, type NewGameOptions } from '../src/gen/game';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import { PRESETS, presetMechanics, presetTree, presetTrees } from '../src/core/presets';
import type { GridShape } from '../src/core/grid';

/**
 * The options that existed when the golden matches were first recorded. Options added since are left out of the
 * fingerprints while they are off (and out of the random mixes), so adding an option never changes a match that
 * does not use it: an older match, such as a preset that leaves the new options off, keeps its fingerprints.
 */
export const LEGACY_IDS: readonly (keyof Mechanics)[] = ["food", "fog", "peace", "trade", "lore", "sequential", "health", "realtime", "winConquest", "winDominion", "winScore", "winCentre", "winFood", "winStock", "monstersLand", "monstersWater", "monstersAmphibious", "openTree", "science", "spells", "works", "neighbourhood", "razeCities", "strictOrder", "policies", "seasons", "wonders", "production", "cultureTree", "magicTree", "population", "ruins", "actionPoints", "twoWorlds", "draft", "ranged", "governments", "gold", "housing", "amenities", "naturalWonders", "support", "civics", "characters", "siegeEngines", "cityCap", "settlerCost", "startUnits", "basicUnits", "wideCost", "settlerStart", "winScience", "winCulture", "winDiplo", "evenEras", "strategic", "bundles", "happiness", "tradeRoutes", "workers", "greatPeople", "religion", "cityStates", "worldCongress", "civGrowth", "borderGrowth", "civTerrain", "civCombat", "civUnits", "civTech", "civBuildings", "civWorks", "civDomination", "civWonders", "civPace", "civFood", "civTree", "civTechYields", "civEmbark", "civRoads", "civWorkerActions", "civPacts", "civUpkeep", "civDeficit", "instantMoves", "onePower", "terrainDefense", "flanking", "fortifying", "promotions", "generals"];
const legacy = new Set<string>(LEGACY_IDS);
const NEW_IDS = new Set<string>(MECHANIC_IDS.filter(id => !legacy.has(id)));
/** JSON with every newer option that is off left out. */
export const stable = (v: unknown): string => JSON.stringify(v, (k, x) => (NEW_IDS.has(k) && (x === false || x === undefined) ? undefined : x));
/** FNV-1a over a string, 32 bits, as hex. */
export function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

type M = Partial<Record<keyof Mechanics, ToggleChoice>>;
const all = (v: boolean): M => Object.fromEntries(MECHANIC_IDS.map(id => [id, v]));
/** Mixes from a fixed little generator: each option on with a chance, so many options meet many others. */
function mixes(n: number, p: number, seed: number): M[] {
  let r = seed;
  const rnd = () => { r ^= r << 13; r >>>= 0; r ^= r >>> 17; r ^= r << 5; r >>>= 0; return r / 4294967296; };
  return Array.from({ length: n }, () => Object.fromEntries(LEGACY_IDS.map(id => [id, rnd() < p])) as M);
}

/** the presets in the order they were added: a preset's golden seed is 200 + its place here */
const PRESET_SEEDS = ['classic', 'civilization', 'arcane', 'dynasty', 'wilds', 'skirmish', 'draft', 'chaos', 'civilization6', 'schools'];

export interface Case { name: string; opts: Omit<NewGameOptions, 'players'>; players: number; turns: number; human?: boolean }
export const cases: Case[] = [
  { name: 'defaults', opts: { seed: 101 }, players: 2, turns: 80 },
  { name: 'defaults, square, 3 players', opts: { seed: 102, shape: 'square' }, players: 3, turns: 30 },
  { name: 'defaults, human seat', opts: { seed: 103 }, players: 2, turns: 25, human: true },
  { name: 'everything off', opts: { seed: 104, mechanics: all(false) }, players: 3, turns: 30 },
  { name: 'everything on, simultaneous', opts: { seed: 105, mechanics: { ...all(true), sequential: false, realtime: false, draft: false } }, players: 3, turns: 30 },
  { name: 'everything on, turn by turn', opts: { seed: 106, mechanics: { ...all(true), realtime: false, draft: false } }, players: 3, turns: 30 },
  { name: 'everything on, real time', opts: { seed: 107, mechanics: { ...all(true), sequential: false, draft: false } }, players: 3, turns: 30 },
  { name: 'everything random', opts: { seed: 108, mechanics: Object.fromEntries(MECHANIC_IDS.map(id => [id, 'random'])) as M, seasons: 'random' }, players: 3, turns: 30 },
  { name: 'numbers at the extremes', opts: { seed: 109, tree: { depth: 'random', breadth: [0.5, 0.6] }, food: 0.5, mapSize: 0.6, mechanics: { monstersLand: true, cityCap: true, settlerCost: true, startUnits: true, basicUnits: true }, monsters: { density: 6, strength: 5 }, expansion: { cityCap: 2, settlerGrowth: 100, startUnits: 5, basicUnits: 4 } }, players: 2, turns: 30 },
  ...PRESETS.map((p): Case => ({
    name: `preset ${p.id}`, players: 3, turns: 60,
    // each preset keeps its own seed (a new preset takes the next one, so the older presets' fingerprints stay)
    opts: { seed: 200 + PRESET_SEEDS.indexOf(p.id), mechanics: presetMechanics(p), prebuilt: presetTree(p), trees: presetTrees(p), shape: p.shape as GridShape | undefined, seasons: 'random' },
  })),
  ...mixes(12, 0.5, 20261206).map((m, i): Case => ({ name: `mix ${i + 1}`, opts: { seed: 300 + i, mechanics: m }, players: 3, turns: 25 })),
  ...mixes(6, 0.85, 777).map((m, i): Case => ({ name: `dense mix ${i + 1}`, opts: { seed: 400 + i, mechanics: { ...m, draft: false } }, players: 3, turns: 25 })),
];

export function play(c: Case): string[] {
  const s = createGame({ ...c.opts, players: Array.from({ length: c.players }, (_, i) => ({ isAI: !(c.human && i === 0) })) });
  const out = [`content ${hash(stable(s.content))}`, `start ${hash(stable(s))}`];
  for (let t = 0; s.winner === null && s.turn <= c.turns && t < c.turns * 6; t++) {
    if (c.human) playTurn(s, s.players[0].alive ? [{ player: 0, units: [], cities: [] }] : [], decideOrders);
    else if (sequentialOn(s)) resolveTurn(s, [decideOrders(s, activePlayer(s))]);
    else playTurn(s, [], decideOrders);
    if (c.human && !s.players.some(p => p.alive && p.isAI)) break;
    if (t % 10 === 9) out.push(`step ${t + 1} turn ${s.turn} ${hash(stable(s))}`);
  }
  out.push(`end turn ${s.turn} winner ${s.winner} ${hash(stable(s))}`);
  out.push(`views ${s.players.map(p => hash(stable(viewFor(s, p.id)))).join(' ')}`);
  return out;
}

