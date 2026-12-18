// Every option on its own, and many random mixes of options at once, played by the AI.
// Checks what must hold in any mix: no impossible states, the same choices always play the same match
// (online players agree), a saved match plays on exactly as the unsaved one, and no option is dead weight.
import { describe, expect, it } from 'vitest';
import { activePlayer, playTurn, resolveTurn, sequentialOn } from '../src/core/engine';
import { MECHANIC_RULES, type MechanicId } from '../src/core/mechanics';
import { MECHANIC_IDS, type GameState, type Mechanics, type SettingChoice } from '../src/core/types';
import { createGame, type NewGameOptions } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import { problems } from './invariants';
import { hash } from './golden-cases';

/** One turn for everyone (turn by turn: one realm's turn). */
function step(s: GameState) {
  if (sequentialOn(s)) resolveTurn(s, [decideOrders(s, activePlayer(s))]);
  else playTurn(s, [], decideOrders);
}
/** Play until a turn is reached (or the match is won), checking the state as it goes. */
function playTo(s: GameState, turn: number, label: string) {
  for (let t = 0; s.winner === null && s.turn < turn && t < turn * 60; t++) {
    step(s);
    if (t % 4 === 0) expect(problems(s), `${label}, turn ${s.turn}`).toEqual([]);
  }
  expect(problems(s), label).toEqual([]);
}
const players = (n: number) => Array.from({ length: n }, () => ({ isAI: true }));
/** Everything off but this option and what it needs. */
function alone(id: MechanicId): Partial<Mechanics> {
  const m: Partial<Mechanics> = Object.fromEntries(MECHANIC_IDS.map(x => [x, false]));
  const on = (x: MechanicId) => { m[x] = true; const r = MECHANIC_RULES[x]; for (const y of r?.requires ?? []) on(y); if (r?.requiresAny?.length && !r.requiresAny.some(y => m[y])) on(r.requiresAny[0]); };
  on(id);
  return m;
}
/** The match without the settings it was made with: what actually happened. */
const played = (s: GameState) => hash(JSON.stringify({ ...s, settings: undefined, content: { ...s.content, mechanics: undefined } }));

// Options that change nothing in 20 turns of this AI match when on alone, by design: ways to win that no one is near
// yet (Conquest is the fallback anyway), a view or a clock for human players, rules for fights or Civ 5 pieces that
// do not come up this early. Each is checked by its own test file; every other option must change the match.
const QUIET = new Set<MechanicId>([
  'winConquest', 'winStock', 'winScience', 'winCulture', 'winReligion', 'cityCap', 'razeCities',
  'realtime', 'instantMoves', 'shootAfterMove', 'openTree',
  'civCombat', 'civ6Combat', 'terrainDefense', 'highGround', 'flanking', 'promotions',
  'civTechYields', 'civEmbark', 'civRoads', 'civWorkerActions', 'civDeficit', 'builderCharges', 'grievances', 'emergencies', 'corps', 'diceClassBonus',
  // Unit vision only matters for unit types that set a vision of their own; the generated roster sets none
  'unitVision',
  // Name your cities only changes the names a human player types; AI matches play and name their cities the same
  'cityNames',
  // Level-up choice and Experience from need Unit levels: alone they are switched off
  'levelChoice', 'levelShared',
]);

describe('every option on its own', () => {
  for (const id of MECHANIC_IDS) {
    it(id, () => {
      const s = createGame({ seed: 31, players: players(3), mechanics: alone(id) });
      expect(validateContent(s.content)).toEqual([]);
      expect(s.settings.mechanics![id], `${id} is switched on`).toBe(true);
      playTo(s, 20, id);
      for (const p of s.players) expect(() => JSON.stringify(viewFor(s, p.id))).not.toThrow();
      // the same match without it (what it needs still on) must play differently: the option does something
      const without = createGame({ seed: 31, players: players(3), mechanics: { ...alone(id), [id]: false } });
      playTo(without, 20, `${id} off`);
      if (process.env.REPORT_QUIET) console.log(`QUIET? ${id} ${played(s) === played(without)}`);
      else if (!QUIET.has(id)) expect(played(s), `${id} changes nothing in 20 turns`).not.toBe(played(without));
    }, 60000);
  }
});

/** JSON with every object's keys sorted. */
const canonical = (v: unknown) => JSON.stringify(v, (_k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x);
/** A random mix: each option on with chance p, and the numbers anywhere in their ranges. */
function randomMix(seed: number, p: number): Omit<NewGameOptions, 'players'> {
  let r = seed * 2654435761 >>> 0 || 1;
  const rnd = () => { r ^= r << 13; r >>>= 0; r ^= r >>> 17; r ^= r << 5; r >>>= 0; return r / 4294967296; };
  const mechanics = Object.fromEntries(MECHANIC_IDS.map(id => [id, rnd() < p])) as Partial<Mechanics>;
  mechanics.draft = rnd() < 0.15;
  const any: SettingChoice = 'random';
  const shapes = ['hex', 'square', 'tri', 'pent', 'hept', 'oct'] as const;
  return {
    seed, mechanics, shape: shapes[Math.floor(rnd() * shapes.length)],
    tree: { depth: any, breadth: any }, food: any, mapSize: [0.5, 1.2], seasons: any, tick: any,
    monsters: { density: any, strength: any }, victory: { dominionPct: any, holdTurns: any, scoreTurns: any, foodSurplus: any, stockpile: any, sciencePct: any, cultureBranches: any, diploTurns: any },
    expansion: { cityCap: any, settlerGrowth: any, startUnits: any, basicUnits: any, wideCost: any, strategic: any, cityStates: any, freeUnits: any },
  };
}

describe('random mixes of many options', () => {
  for (let i = 0; i < 16; i++) {
    const seed = 9100 + i, p = i < 8 ? 0.6 : 0.85;
    it(`mix ${i + 1} (${Math.round(p * 100)}% of options on)`, () => {
      const opts = randomMix(seed, p), n = 2 + (i % 3);
      const a = createGame({ ...opts, players: players(n) });
      expect(validateContent(a.content)).toEqual([]);
      playTo(a, 15, `mix ${i + 1}`);
      // a saved match plays on exactly as the one never saved
      const saved = JSON.parse(JSON.stringify(a)) as GameState;
      playTo(a, 30, `mix ${i + 1}`);
      playTo(saved, 30, `mix ${i + 1}, loaded`);
      // (keys in a canonical order: a key left undefined is dropped by saving, so it may come back in another place)
      expect(canonical(saved)).toBe(canonical(a));
      // and the same choices always make and play the same match
      const b = createGame({ ...opts, players: players(n) });
      playTo(b, 30, `mix ${i + 1}, again`);
      expect(hash(JSON.stringify(b))).toBe(hash(JSON.stringify(a)));
      for (const pl of a.players) expect(() => JSON.stringify(viewFor(a, pl.id))).not.toThrow();
    }, 120000);
  }
});
