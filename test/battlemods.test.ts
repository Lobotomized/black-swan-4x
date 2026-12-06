// Civ 5 battle modifiers (each optional): terrain defence, flanking, fortifying.
import { describe, expect, it } from 'vitest';
import { activePlayer, battleMods, playTurn, resolveTurn, sequentialOn, spawnUnit } from '../src/core/engine';
import { DEFAULT_MECHANICS, type GameState, type Mechanics } from '../src/core/types';
import { PRESETS } from '../src/core/presets';
import { createGame, resolveSetup } from '../src/gen/game';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';

const at = (x: number, y: number) => y * 10 + x;
type M = Partial<Record<keyof Mechanics, boolean>>;
/** a small turn-by-turn match, its units cleared, on open plains */
function match(extra: M = {}) {
  const s = createGame({ seed: 11, players: [{ isAI: false }, { isAI: false }], mapSize: 0.6, mechanics: { sequential: true, fog: false, ...extra } });
  s.units = {}; s.cities = {};
  s.grid = { ...s.grid, shape: 'square', width: 10, height: 10 };
  s.terrain = s.terrain.slice(0, 100).map(() => 'plains');
  s.deposits = s.deposits.slice(0, 100);
  s.foodDeposits = s.foodDeposits?.slice(0, 100);
  delete s.land;
  for (const p of s.players) { p.explored = new Array(100).fill(true); p.foodMods = [{ amount: 99, until: 0, source: 'test' }]; }
  return s;
}
const fighter = (s: GameState) => Object.values(s.content.units).find(u => !u.canFound && !u.canWork && u.domain === 'land' && !u.monster && !u.support)!.id;
function play(s: GameState, turns: number) {
  for (let t = 0; t < turns * 3 && s.winner === null && s.turn <= turns; t++) {
    if (sequentialOn(s)) resolveTurn(s, [decideOrders(s, activePlayer(s))]);
    else playTurn(s, [], decideOrders);
  }
}

describe('battle modifiers', () => {
  it('terrain defence: +25% defending on hills or forest, never in a city or on open ground', () => {
    const s = match({ terrainDefense: true });
    const f = fighter(s);
    const u = spawnUnit(s, 0, f, at(4, 4));
    expect(battleMods(s, u, 'defense').pct).toBe(0);
    s.terrain[at(4, 4)] = 'hills';
    expect(battleMods(s, u, 'defense').pct).toBe(0.25);
    expect(battleMods(s, u, 'attack', { at: at(5, 4), melee: true }).pct).toBe(0);
    s.terrain[at(4, 4)] = 'forest';
    expect(battleMods(s, u, 'defense').why).toEqual(['rough ground +25%']);
    const off = match();
    const v = spawnUnit(off, 0, fighter(off), at(4, 4));
    off.terrain[at(4, 4)] = 'hills';
    expect(battleMods(off, v, 'defense').pct).toBe(0);
  });

  it('flanking: +10% for each other friendly unit beside the target, in melee only', () => {
    const s = match({ flanking: true });
    const f = fighter(s);
    const target = spawnUnit(s, 1, f, at(5, 5));
    const a = spawnUnit(s, 0, f, at(4, 5));
    expect(battleMods(s, a, 'attack', { at: target.tile, melee: true }).pct).toBe(0);
    spawnUnit(s, 0, f, at(6, 5)); spawnUnit(s, 0, f, at(5, 4));
    spawnUnit(s, 0, s.content.settler, at(5, 6)); // settlers do not flank
    expect(battleMods(s, a, 'attack', { at: target.tile, melee: true }).pct).toBeCloseTo(0.2);
    expect(battleMods(s, a, 'attack', { at: target.tile }).pct).toBe(0); // a shot
    const off = match();
    const t2 = spawnUnit(off, 1, f, at(5, 5)), a2 = spawnUnit(off, 0, f, at(4, 5)); spawnUnit(off, 0, f, at(6, 5));
    expect(battleMods(off, a2, 'attack', { at: t2.tile, melee: true }).pct).toBe(0);
  });

  it('fortifying: a unit that holds still digs in (+25%, then +50%); moving loses it', () => {
    const s = match({ fortifying: true });
    const f = fighter(s);
    const u = spawnUnit(s, 0, f, at(2, 2));
    const round = (path?: number[]) => { resolveTurn(s, [{ player: 0, units: path ? [{ unit: u.id, path }] : [], cities: [] }]); resolveTurn(s, [{ player: 1, units: [], cities: [] }]); };
    round();
    expect(u.fortified).toBe(1);
    expect(battleMods(s, u, 'defense').pct).toBe(0.25);
    expect(viewFor(s, 0).units.find(x => x.id === u.id)?.fortified).toBe(1);
    round(); round();
    expect(u.fortified).toBe(2);
    expect(battleMods(s, u, 'defense').pct).toBe(0.5);
    round([at(3, 2)]);
    expect(u.tile).toBe(at(3, 2));
    expect(u.fortified).toBeUndefined();
    const off = match();
    const v = spawnUnit(off, 0, f, at(2, 2));
    resolveTurn(off, [{ player: 0, units: [], cities: [] }]); resolveTurn(off, [{ player: 1, units: [], cities: [] }]);
    expect(v.fortified).toBeUndefined(); expect(v.acted).toBeUndefined();
  });

  it('dice battles: the modifiers scale the rolls and show in the report', () => {
    const s = match({ terrainDefense: true, fortifying: true, health: true });
    const f = fighter(s);
    const d = spawnUnit(s, 1, f, at(5, 5));
    s.terrain[at(5, 5)] = 'hills';
    d.fortified = 2;
    const a = spawnUnit(s, 0, f, at(4, 5));
    resolveTurn(s, [{ player: 0, units: [{ unit: a.id, path: [at(5, 5)] }], cities: [] }]);
    const e = s.events.filter(x => x.kind === 'combat').at(-1)!;
    expect(e.text).toContain('rough ground +25%');
    expect(e.text).toContain('fortified +50%');
    for (const u of Object.values(s.units)) expect(Number.isInteger(u.hp ?? 0)).toBe(true);
  });

  it('with Strength battles and one Power die or two dice, matches play on', () => {
    for (const onePower of [false, true]) {
      const s = createGame({ seed: 5, players: [{ isAI: true }, { isAI: true }], mapSize: 0.7, mechanics: { sequential: true, health: true, civCombat: true, onePower, terrainDefense: true, flanking: true, fortifying: true } });
      expect(s.events.find(e => e.kind === 'world')!.text).toContain('flanking');
      play(s, 30);
      for (const u of Object.values(s.units)) expect(Number.isInteger(u.hp ?? 0)).toBe(true);
    }
  });

  it('off by default, Random rolls both ways, and the Civilization mode turns them on', () => {
    for (const id of ['terrainDefense', 'flanking', 'fortifying', 'promotions'] as const) {
      expect(DEFAULT_MECHANICS[id]).toBe(false);
      const seen = new Set<string>();
      for (let seed = 1; seed <= 40; seed++) seen.add(String(resolveSetup({ seed, mechanics: { [id]: 'random' } }).mechanics[id]));
      expect(seen).toEqual(new Set(['true', 'false']));
      expect(PRESETS.find(p => p.id === 'civilization')!.mechanics[id]).toBe(true);
    }
    const a = createGame({ seed: 9, players: [{ isAI: true }, { isAI: true }], mapSize: 0.7, mechanics: { sequential: true, health: true } });
    const b = createGame({ seed: 9, players: [{ isAI: true }, { isAI: true }], mapSize: 0.7, mechanics: { sequential: true, health: true, terrainDefense: false, flanking: false, fortifying: false } });
    play(a, 25); play(b, 25);
    expect(JSON.stringify(b.units)).toBe(JSON.stringify(a.units));
    expect(Object.values(a.units).some(u => u.fortified !== undefined || u.acted !== undefined)).toBe(false);
    expect(a.events.find(e => e.kind === 'world')?.text ?? '').not.toMatch(/flanking|fortifying|terrain defence/);
  });
});

describe('experience and promotions', () => {
  it('units gain experience in battle; at 10 a promotion is ready, taken by order, and it adds strength by the ground', () => {
    const s = match({ promotions: true, health: true });
    const f = fighter(s);
    const a = spawnUnit(s, 0, f, at(4, 5)), d = spawnUnit(s, 1, f, at(5, 5));
    d.hp = 99; a.hp = 99; // they will not die
    resolveTurn(s, [{ player: 0, units: [{ unit: a.id, path: [at(5, 5)] }], cities: [] }]);
    expect(a.xp).toBe(5); expect(d.xp).toBe(4);
    a.xp = 10;
    const v = viewFor(s, 0).units.find(x => x.id === a.id)!;
    expect(v.nextXp).toBe(10);
    expect(v.promoChoices!.map(c => c.id)).toEqual(expect.arrayContaining(['shock1', 'drill1', 'cover1', 'heal']));
    expect(v.promoChoices!.map(c => c.id)).not.toContain('shock2');
    resolveTurn(s, [{ player: 1, units: [{ unit: a.id, promote: 'shock1' }], cities: [] }]); // not theirs: refused
    expect(a.promos).toBeUndefined();
    resolveTurn(s, [{ player: 0, units: [{ unit: a.id, promote: 'shock1' }], cities: [] }]);
    expect(a.promos).toEqual(['shock1']);
    expect(battleMods(s, a, 'attack', { at: at(5, 5), melee: true }).pct).toBeCloseTo(0.15);
    s.terrain[at(5, 5)] = 'hills';
    expect(battleMods(s, a, 'attack', { at: at(5, 5), melee: true }).pct).toBe(0);
    expect(viewFor(s, 0).units.find(x => x.id === a.id)!.nextXp).toBe(30);
  });
  it('AI realms promote their own units; off: no experience at all', () => {
    const s = createGame({ seed: 5, players: [{ isAI: true }, { isAI: true }], mapSize: 0.7, mechanics: { sequential: true, health: true, civCombat: true, promotions: true, monstersLand: true } });
    play(s, 60);
    const fought = Object.values(s.units).filter(u => (u.xp ?? 0) > 0);
    expect(fought.length).toBeGreaterThan(0);
    for (const u of Object.values(s.units)) if ((u.xp ?? 0) >= 10) expect(u.promos?.length ?? 0).toBeGreaterThan(0);
    const off = createGame({ seed: 5, players: [{ isAI: true }, { isAI: true }], mapSize: 0.7, mechanics: { sequential: true, health: true, civCombat: true, monstersLand: true } });
    play(off, 40);
    expect(Object.values(off.units).some(u => u.xp !== undefined || u.promos !== undefined)).toBe(false);
    expect(viewFor(off, 0).units.some(u => u.xp !== undefined)).toBe(false);
    expect(PRESETS.find(p => p.id === 'civilization')!.mechanics.promotions).toBe(true);
  });
});

describe('Great Generals', () => {
  it('battle experience earns a general that rides with a unit; units within 2 tiles fight 15% stronger', () => {
    const s = match({ generals: true, health: true });
    const f = fighter(s);
    const a = spawnUnit(s, 0, f, at(4, 5)), d = spawnUnit(s, 1, f, at(5, 5));
    a.hp = 99; d.hp = 99;
    s.players[0].generals = { points: 47, born: 0 };
    resolveTurn(s, [{ player: 0, units: [{ unit: a.id, path: [at(5, 5)] }], cities: [] }]);
    expect(s.players[0].generals).toEqual({ points: 2, born: 1 });
    expect(a.general).toBe(true);
    expect(a.xp).toBeUndefined(); // promotions are off: no experience on the unit
    const near = spawnUnit(s, 0, f, at(2, 5)), far = spawnUnit(s, 0, f, at(0, 0));
    expect(battleMods(s, near, 'defense').pct).toBeCloseTo(0.15);
    expect(battleMods(s, far, 'defense').pct).toBe(0);
    expect(viewFor(s, 0).units.find(x => x.id === a.id)?.general).toBe(true);
    expect(s.events.some(e => e.kind === 'general')).toBe(true);
  });
  it('AI matches earn generals; off: none, and Random and the Civilization mode', () => {
    const s = createGame({ seed: 6, players: [{ isAI: true }, { isAI: true }, { isAI: true }], mapSize: 0.6, mechanics: { sequential: true, health: true, civCombat: true, generals: true, promotions: true } });
    play(s, 40);
    expect(s.players.some(p => (p.generals?.points ?? 0) + (p.generals?.born ?? 0) > 0)).toBe(true);
    const off = createGame({ seed: 5, players: [{ isAI: true }, { isAI: true }], mapSize: 0.7, mechanics: { sequential: true, health: true, civCombat: true } });
    play(off, 40);
    expect(off.players.some(p => p.generals !== undefined)).toBe(false);
    expect(Object.values(off.units).some(u => u.general !== undefined)).toBe(false);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) seen.add(String(resolveSetup({ seed, mechanics: { generals: 'random' } }).mechanics.generals));
    expect(seen).toEqual(new Set(['true', 'false']));
    expect(PRESETS.find(p => p.id === 'civilization')!.mechanics.generals).toBe(true);
  });
});
