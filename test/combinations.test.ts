// Every mechanic works with every other: a set of matches that between them turn on every pair of options
// together (plus everything on, and everything off), played by the AI, checked for impossible states.
import { describe, expect, it } from 'vitest';
import { activePlayer, playTurn, resolveTurn, sequentialOn } from '../src/core/engine';
import { MECHANIC_IDS, type GameState } from '../src/core/types';
import { createGame } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';

const ids = MECHANIC_IDS;
/** Greedy pairwise cover: random half-on sets until every pair of options has been on together in one of them. */
function pairCover(): Record<string, boolean>[] {
  let r = 20261204;
  const rnd = () => { r ^= r << 13; r >>>= 0; r ^= r >>> 17; r ^= r << 5; r >>>= 0; return r / 4294967296; };
  const left = new Set<string>();
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) left.add(`${i},${j}`);
  const out: Record<string, boolean>[] = [];
  while (left.size) {
    let best: boolean[] = [], gain = -1;
    for (let t = 0; t < 40; t++) {
      const on = ids.map(() => rnd() < 0.5);
      let g = 0;
      for (const k of left) { const [i, j] = k.split(',').map(Number); if (on[i] && on[j]) g++; }
      if (g > gain) { gain = g; best = on; }
    }
    for (const k of [...left]) { const [i, j] = k.split(',').map(Number); if (best[i] && best[j]) left.delete(k); }
    out.push(Object.fromEntries(ids.map((id, i) => [id, best[i]])));
  }
  return out;
}
const all = (v: boolean) => Object.fromEntries(ids.map(id => [id, v]));
const sets: [string, Record<string, boolean>][] = [
  ['everything on', { ...all(true), sequential: false, draft: false }],
  ['everything on, turn by turn', { ...all(true), realtime: false, draft: false }],
  ['everything on, real time', { ...all(true), sequential: false, draft: false }],
  ['a deal on top of everything', { ...all(true), sequential: false }],
  ['everything off', all(false)],
  ...pairCover().map((m, i) => [`pair cover ${i + 1}: ${ids.filter(id => m[id]).join(' ')}`, m] as [string, Record<string, boolean>]),
];

const finite = (x: unknown) => typeof x !== 'number' || Number.isFinite(x);
function problems(s: GameState): string[] {
  const e: string[] = [];
  for (const u of Object.values(s.units)) {
    if (!(u.tile >= 0 && u.tile < s.terrain.length)) e.push(`unit ${u.id} off the map`);
    if (u.owner !== s.wild && !s.players[u.owner]?.alive) e.push(`unit ${u.id} of a fallen realm`);
  }
  const at = new Set<number>();
  for (const c of Object.values(s.cities)) {
    if (!s.players[c.owner]?.alive) e.push(`${c.name} held by a fallen realm`);
    if (at.has(c.tile)) e.push(`two cities on tile ${c.tile}`);
    at.add(c.tile);
    if (!finite(c.progress)) e.push(`${c.name} progress ${c.progress}`);
  }
  for (const p of s.players) {
    for (const [k, v] of Object.entries(p.resources)) if (!finite(v)) e.push(`${p.name} ${k}=${v}`);
    if (!finite(p.culture)) e.push(`${p.name} culture ${p.culture}`);
    for (const g of p.globalEffects) if (!s.content.effects[g]) e.push(`${p.name} holds unknown effect ${g}`);
  }
  const held = new Map<string, number>();
  for (const c of Object.values(s.cities)) for (const b of c.buildings) if (s.content.buildings[b]?.wonder && !s.content.buildings[b]?.natural) held.set(b, (held.get(b) ?? 0) + 1);
  for (const [b, n] of held) if (n > 1) e.push(`wonder ${b} stands ${n} times`);
  return e;
}

describe('every pair of mechanics works together', () => {
  it('the cover really turns on every pair', () => {
    const cover = sets.map(s => s[1]);
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) expect(cover.some(m => m[ids[i]] && m[ids[j]]), `${ids[i]} + ${ids[j]}`).toBe(true);
  });
  for (const [name, mechanics] of sets) {
    it(name, () => {
      for (const human of [false, true]) {
        const s = createGame({ seed: 4242 + name.length, players: [{ isAI: !human }, { isAI: true }, { isAI: true }], mechanics, seasons: 'random' });
        expect(validateContent(s.content)).toEqual([]);
        for (let t = 0; t < 120 && s.winner === null && s.turn <= 30; t++) {
          if (human) playTurn(s, s.players[0].alive ? [{ player: 0, units: [], cities: [] }] : [], decideOrders);
          else if (sequentialOn(s)) resolveTurn(s, [decideOrders(s, activePlayer(s))]);
          else playTurn(s, [], decideOrders);
          if (human && !s.players.some(p => p.alive && p.isAI)) break;
          if (s.turn % 5 === 0) {
            expect(problems(s)).toEqual([]);
            for (const p of s.players) expect(() => JSON.stringify(viewFor(s, p.id))).not.toThrow();
          }
        }
        expect(problems(s)).toEqual([]);
        // a save loads and plays on
        const again = JSON.parse(JSON.stringify(s)) as GameState;
        expect(() => playTurn(again, [], decideOrders)).not.toThrow();
      }
    }, 60000);
  }
});
