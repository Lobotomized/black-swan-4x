// One Power die (optional): every unit has a single die, rolled both to attack and to defend.
import { describe, expect, it } from 'vitest';
import { activePlayer, onePowerOn, playTurn, resolveTurn, sequentialOn, spawnUnit, statChanges } from '../src/core/engine';
import { DEFAULT_MECHANICS, type GameState, type Mechanics } from '../src/core/types';
import { PRESETS } from '../src/core/presets';
import { createGame, resolveSetup } from '../src/gen/game';
import { blendDice } from '../src/gen/onepower';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';

const same = (u: { attack: { value: number }[]; defense: { value: number }[] }) => JSON.stringify(u.attack) === JSON.stringify(u.defense);
function game(mechanics: Partial<Record<keyof Mechanics, boolean>>, seed = 21) {
  return createGame({ seed, players: [{ isAI: true }, { isAI: true }], mapSize: 0.7, mechanics });
}
function play(s: GameState, turns: number) {
  for (let t = 0; t < turns * 3 && s.winner === null && s.turn <= turns; t++) {
    if (sequentialOn(s)) resolveTurn(s, [decideOrders(s, activePlayer(s))]);
    else playTurn(s, [], decideOrders);
  }
}

describe('one Power die', () => {
  it('blends the two dice face by face, keeping about their average', () => {
    const p = blendDice([{ value: 1 }, { value: 2 }, { value: 3 }, { value: 6 }], [{ value: 2 }, { value: 2 }, { value: 4 }, { value: 4 }]);
    expect(p.map(f => f.value)).toEqual([2, 2, 4, 5]);
    const q = blendDice([{ value: 4 }, { value: 4 }], [{ value: 2 }, { value: 2 }, { value: 2 }, { value: 2, effect: 'x' }]);
    expect(q.length).toBe(4);
    expect(q.map(f => f.value)).toEqual([3, 3, 3, 3]);
    expect(q.some(f => f.effect === 'x')).toBe(true);
  });

  it('on: every unit type has one die for attack and defense, abilities name the Power die, and it stays one die through play', () => {
    for (const extra of [{}, { sequential: true, health: true, civCombat: true }, { sequential: true, health: true, civCombat: true, civUnits: true }]) {
      const s = game({ onePower: true, ruins: true, ...extra });
      expect(onePowerOn(s)).toBe(true);
      for (const u of Object.values(s.content.units)) expect(same(u), u.name).toBe(true);
      for (const e of Object.values(s.content.effects)) {
        expect(e.text).not.toMatch(/\b(Attack|Defense) (Die|face)/);
        if ('die' in e.action) expect(e.action.die).toBe('attack');
      }
      for (const list of Object.values(s.content.techs)) for (const t of list) if ('die' in t.action) expect(t.action.die).toBe('attack');
      expect(s.events.find(e => e.kind === 'world')!.text).toContain('one Power die');
      play(s, 30);
      for (const u of Object.values(s.units)) expect(same(u)).toBe(true);
      for (const p of s.players) for (const m of Object.values(p.unitMods)) expect(same(m)).toBe(true);
      expect(viewFor(s, 0).mechanics.onePower).toBe(true);
    }
  });

  it('upgrades name the Power die once', () => {
    const d = [{ value: 2 }, { value: 3 }];
    expect(statChanges({ attack: d, defense: d, movement: 1, domain: 'land' }, { attack: [{ value: 2 }, { value: 4 }], defense: [{ value: 2 }, { value: 4 }], movement: 1, domain: 'land' }, true)).toEqual(['Power face 3 → 4']);
  });

  it('off (the default): the match is exactly as before, with an attack and a defense die', () => {
    expect(DEFAULT_MECHANICS.onePower).toBe(false);
    const a = game({}), b = game({ onePower: false });
    expect(JSON.stringify(b.content)).toBe(JSON.stringify(a.content));
    expect(Object.values(a.content.units).some(u => !same(u))).toBe(true);
    expect(a.events.find(e => e.kind === 'world')!.text).not.toContain('Power die');
    play(a, 15); play(b, 15);
    expect(JSON.stringify(b.units)).toBe(JSON.stringify(a.units));
  });

  it('Random rolls both ways; the Civilization mode turns it on', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) seen.add(String(resolveSetup({ seed, mechanics: { onePower: 'random' } }).mechanics.onePower));
    expect(seen).toEqual(new Set(['true', 'false']));
    expect(PRESETS.find(p => p.id === 'civilization')!.mechanics.onePower).toBe(true);
  });

  it('a unit spawned with it on rolls its Power die in battle', () => {
    const s = game({ onePower: true, sequential: true, health: true });
    const foot = Object.values(s.content.units).find(u => !u.canFound && !u.monster && u.domain === 'land')!;
    const u = spawnUnit(s, 0, foot.id, Object.values(s.cities)[0].tile);
    expect(same(u)).toBe(true);
  });
});
