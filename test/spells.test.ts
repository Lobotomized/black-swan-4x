// Global Effects (optional): a spellbook of spells learned like discoveries and refined like techs.
import { describe, expect, it } from 'vitest';
import { castProblem, gridOf, knownSpells, resolveTurn, spawnUnit, spellFor, terrainOk, unitAt, visibleTiles } from '../src/core/engine';
import type { GameState, Orders, SpellTarget } from '../src/core/types';
import { createGame } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';

const game = (mechanics: Record<string, boolean> = { spells: true }, seed = 900) => createGame({ seed, players: [{ isAI: true }, { isAI: true }], mechanics });
const idle = (s: GameState, extra: Partial<Orders> = {}): Orders[] => s.players.filter(p => p.alive).map(p => ({ player: p.id, units: [], cities: [], ...(p.id === 0 ? extra : {}) }));
/** Teach player 0 the first spell aimed like this, and give it plenty to pay with. */
function teach(s: GameState, target: SpellTarget | ((t: SpellTarget, kind: string) => boolean)) {
  const ok = typeof target === 'string' ? (t: SpellTarget) => t === target : target;
  const sp = Object.values(s.content.spells!).find(x => ok(x.target, x.action.kind));
  if (!sp) return undefined;
  const k = Object.values(s.content.knowledge).find(k => k.unlocks.spell === sp.id)!;
  s.players[0].known.push(k.id);
  for (const r of Object.keys(s.content.resources)) s.players[0].resources[r] = 100;
  return sp;
}
const seedWith = (pred: (t: SpellTarget, kind: string) => boolean) => {
  for (let seed = 900; seed < 1000; seed++) { const s = game({ spells: true, fog: false }, seed); if (Object.values(s.content.spells!).some(x => pred(x.target, x.action.kind))) return s; }
  throw new Error('no such spell');
};

describe('spells off leaves no trace', () => {
  it('no spellbook, no spell discoveries, no spell verbs', () => {
    const s = game({});
    expect(s.content.spells).toBeUndefined();
    expect(Object.values(s.content.knowledge).some(k => k.kind === 'spell')).toBe(false);
    expect(Object.values(s.content.effects).some(e => ['smite', 'blight', 'attune', 'channel', 'empower'].includes(e.action.kind))).toBe(false);
    expect(viewFor(s, 0).spells).toBeNull();
  });
});

describe('the spellbook', () => {
  it('spells are discoveries in the tree, each with three refinements', () => {
    const s = game();
    expect(validateContent(s.content)).toEqual([]);
    const spells = Object.values(s.content.spells!);
    expect(spells.length).toBeGreaterThanOrEqual(3);
    for (const sp of spells) {
      expect(Object.values(s.content.knowledge).filter(k => k.unlocks.spell === sp.id).length).toBe(1);
      expect(s.content.techs[`spell:${sp.id}`].length).toBe(3);
      expect(Object.keys(sp.cost).length).toBeGreaterThan(0);
    }
    expect(Object.values(s.content.effects).some(e => e.action.kind === 'attune')).toBe(true);
  });
  it('a realm cast costs resources and starts the cooldown; it cannot be cast again until ready', () => {
    const s = seedWith(t => t === 'realm');
    const sp = teach(s, 'realm')!;
    const before = { ...s.players[0].resources };
    resolveTurn(s, idle(s, { casts: [{ spell: sp.id }] }));
    for (const [r, n] of Object.entries(sp.cost)) expect(s.players[0].resources[r]).toBeLessThanOrEqual(before[r] - n + 50);
    expect(s.players[0].spellReady![sp.id]).toBeGreaterThan(s.turn - 1);
    expect(castProblem(s, s.players[0], { spell: sp.id })).toMatch(/ready on turn/);
    expect(s.events.some(e => e.kind === 'spell')).toBe(true);
  });
  it('a summoning answers on the tile you pick', () => {
    const s = seedWith((t, k) => t === 'tile' && k === 'summon');
    const sp = teach(s, (t, k) => t === 'tile' && k === 'summon')!;
    s.players[0].known.push(...Object.values(s.content.knowledge).filter(k => k.unlocks.unit && s.content.units[k.unlocks.unit].tier === 1).map(k => k.id));
    const city = Object.values(s.cities).find(c => c.owner === 0)!;
    const n = Object.values(s.units).filter(u => u.owner === 0).length;
    resolveTurn(s, idle(s, { casts: [{ spell: sp.id, tile: city.tile }] }));
    expect(Object.values(s.units).filter(u => u.owner === 0).length).toBe(n + 1);
  });
  it('a bolt can only be aimed at a foe you can see, and may destroy it', () => {
    const s = seedWith((t, k) => t === 'foeUnit' && k === 'smite');
    const sp = teach(s, (t, k) => t === 'foeUnit' && k === 'smite')!;
    const grid = gridOf(s);
    const city = Object.values(s.cities).find(c => c.owner === 0)!;
    const t = grid.neighbors(city.tile).find(x => terrainOk(s, 'land', x) && !unitAt(s, x))!;
    const foe = spawnUnit(s, 1, Object.values(s.content.units).find(u => !u.canFound && u.domain === 'land')!.id, t);
    foe.defense = [{ value: 1 }];
    expect(castProblem(s, s.players[0], { spell: sp.id, tile: city.tile })).not.toBe('');
    expect(castProblem(s, s.players[0], { spell: sp.id, tile: t }, visibleTiles(s, 0))).toBe('');
    // the bolt rolls 1..power against a defense of 1: most casts destroy it
    resolveTurn(s, idle(s, { casts: [{ spell: sp.id, tile: t }] }));
    expect(s.events.some(e => /bolt/.test(e.text))).toBe(true);
  });
  it('refinements make a spell stronger, cheaper, quicker or wider', () => {
    const s = game();
    const sp = Object.values(s.content.spells!)[0];
    const p = s.players[0];
    const base = spellFor(s, p, sp.id);
    p.spellMods = { [sp.id]: { power: 1, cheaper: 1, radius: 1, quicker: 1 } };
    const up = spellFor(s, p, sp.id);
    for (const [r, n] of Object.entries(base.cost)) expect(up.cost[r]).toBeLessThan(n);
    expect(up.radius).toBe(base.radius + 1);
    expect(up.cooldown).toBeLessThanOrEqual(base.cooldown);
    expect(JSON.stringify(up.action)).not.toBe(JSON.stringify(base.action));
  });
  it('AI realms learn and cast spells, and matches end', () => {
    let casts = 0;
    for (const seed of [900, 902, 903]) {
      const s = game({ spells: true }, seed);
      while (s.winner === null && s.turn <= 200) { resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id))); casts += s.events.filter(e => e.kind === 'spell' && / cast /.test(e.text)).length; }
      expect(s.winner).not.toBeNull();
      expect(s.players.some(p => knownSpells(s, p).length > 0)).toBe(true);
    }
    expect(casts).toBeGreaterThan(0);
  });
});
