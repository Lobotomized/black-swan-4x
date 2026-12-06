// Golden matches: a fixed set of AI-played matches across many mixes of options, each reduced to fingerprints
// of its content, its state every few turns, and every player's view. A refactor that is meant to change nothing
// must leave every fingerprint as it was. When a change is meant to alter play, regenerate with
//   UPDATE_GOLDEN=1 npx vitest run test/golden.test.ts
// and say in the commit why the matches changed.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, afterAll } from 'vitest';
import { activePlayer, playTurn, resolveTurn, sequentialOn } from '../src/core/engine';
import { MECHANIC_IDS, type Mechanics, type ToggleChoice } from '../src/core/types';
import { createGame, type NewGameOptions } from '../src/gen/game';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import type { GridShape } from '../src/core/grid';

const FILE = fileURLToPath(new URL('./golden.json', import.meta.url));
const UPDATE = !!process.env.UPDATE_GOLDEN;
const saved: Record<string, string[]> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
const fresh: Record<string, string[]> = {};

/** FNV-1a over a string, 32 bits, as hex. */
function hash(s: string): string {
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
  return Array.from({ length: n }, () => Object.fromEntries(MECHANIC_IDS.map(id => [id, rnd() < p])) as M);
}

interface Case { name: string; opts: Omit<NewGameOptions, 'players'>; players: number; turns: number; human?: boolean }
const cases: Case[] = [
  { name: 'defaults', opts: { seed: 101 }, players: 2, turns: 80 },
  { name: 'defaults, square, 3 players', opts: { seed: 102, shape: 'square' }, players: 3, turns: 30 },
  { name: 'defaults, human seat', opts: { seed: 103 }, players: 2, turns: 25, human: true },
  { name: 'everything off', opts: { seed: 104, mechanics: all(false) }, players: 3, turns: 30 },
  { name: 'everything on, simultaneous', opts: { seed: 105, mechanics: { ...all(true), sequential: false, realtime: false, draft: false } }, players: 3, turns: 30 },
  { name: 'everything on, turn by turn', opts: { seed: 106, mechanics: { ...all(true), realtime: false, draft: false } }, players: 3, turns: 30 },
  { name: 'everything on, real time', opts: { seed: 107, mechanics: { ...all(true), sequential: false, draft: false } }, players: 3, turns: 30 },
  { name: 'everything random', opts: { seed: 108, mechanics: Object.fromEntries(MECHANIC_IDS.map(id => [id, 'random'])) as M, seasons: 'random' }, players: 3, turns: 30 },
  { name: 'numbers at the extremes', opts: { seed: 109, tree: { depth: 'random', breadth: [0.5, 0.6] }, food: 0.5, mapSize: 0.6, mechanics: { monstersLand: true, cityCap: true, settlerCost: true, startUnits: true, basicUnits: true }, monsters: { density: 6, strength: 5 }, expansion: { cityCap: 2, settlerGrowth: 100, startUnits: 5, basicUnits: 4 } }, players: 2, turns: 30 },
  ...PRESETS.map((p, i): Case => ({
    name: `preset ${p.id}`, players: 3, turns: 60,
    opts: { seed: 200 + i, mechanics: presetMechanics(p), prebuilt: presetTree(p), shape: p.shape as GridShape | undefined, seasons: 'random' },
  })),
  ...mixes(12, 0.5, 20261206).map((m, i): Case => ({ name: `mix ${i + 1}`, opts: { seed: 300 + i, mechanics: m }, players: 3, turns: 25 })),
  ...mixes(6, 0.85, 777).map((m, i): Case => ({ name: `dense mix ${i + 1}`, opts: { seed: 400 + i, mechanics: { ...m, draft: false } }, players: 3, turns: 25 })),
];

function play(c: Case): string[] {
  const s = createGame({ ...c.opts, players: Array.from({ length: c.players }, (_, i) => ({ isAI: !(c.human && i === 0) })) });
  const out = [`content ${hash(JSON.stringify(s.content))}`, `start ${hash(JSON.stringify(s))}`];
  for (let t = 0; s.winner === null && s.turn <= c.turns && t < c.turns * 6; t++) {
    if (c.human) playTurn(s, s.players[0].alive ? [{ player: 0, units: [], cities: [] }] : [], decideOrders);
    else if (sequentialOn(s)) resolveTurn(s, [decideOrders(s, activePlayer(s))]);
    else playTurn(s, [], decideOrders);
    if (c.human && !s.players.some(p => p.alive && p.isAI)) break;
    if (t % 10 === 9) out.push(`step ${t + 1} turn ${s.turn} ${hash(JSON.stringify(s))}`);
  }
  out.push(`end turn ${s.turn} winner ${s.winner} ${hash(JSON.stringify(s))}`);
  out.push(`views ${s.players.map(p => hash(JSON.stringify(viewFor(s, p.id)))).join(' ')}`);
  return out;
}

describe('golden matches play exactly as before', () => {
  for (const c of cases) {
    it(c.name, () => {
      const got = play(c);
      fresh[c.name] = got;
      if (UPDATE) return;
      expect(saved[c.name], `no golden record for "${c.name}": run with UPDATE_GOLDEN=1`).toBeDefined();
      expect(got).toEqual(saved[c.name]);
    }, 120000);
  }
  afterAll(() => { if (UPDATE) writeFileSync(FILE, JSON.stringify(fresh, null, 1) + '\n'); });
});
