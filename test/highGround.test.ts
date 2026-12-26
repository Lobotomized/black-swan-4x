// Hill and Mountain defence (an option, on in the Holy, Death and Nature mode): a unit defending on a hill sets aside
// the weakest face of its defence die; on a mountain it also gets +1 to its roll.
import { describe, expect, it } from 'vitest';
import { activePlayer, battleMods, playTurn, resolveTurn, sequentialOn, spawnUnit, unitAt } from '../src/core/engine';
import { combatRoll } from '../src/core/base/combat';
import { newFlags } from '../src/core/base/effects';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import { createGame, resolveSetup } from '../src/gen/game';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import { unitCard } from '../src/client/cards';
import { legendNote } from '../src/client/mapLegend';
import type { GameState, Mechanics, Terrain, Unit } from '../src/core/types';

const two = [{ isAI: false }, { isAI: true }];
const preset = PRESETS.find(p => p.id === 'schools')!;
const game = (extra: Partial<Mechanics> = {}, seed = 18) => createGame({ seed, players: two, prebuilt: presetTree(preset), mechanics: { ...(presetMechanics(preset) as unknown as Partial<Mechanics>), settlerStart: false, ...extra }, mapSize: 0.6 });
const free = (s: GameState, t: Terrain) => s.terrain.findIndex((x, i) => x === t && !unitAt(s, i) && !Object.values(s.cities).some(c => c.tile === i));
/** every value it can roll defending (and attacking), over many fights */
function rolls(s: GameState, u: Unit, kind: 'attack' | 'defense') {
  const out = new Set<number>();
  for (let i = 0; i < 120; i++) out.add(combatRoll(s, u, kind, newFlags()).value);
  return [...out].sort((a, b) => a - b);
}

describe('Hill and Mountain defence', () => {
  it('is on in the Holy, Death and Nature mode, off by default, and off with Strength battles', () => {
    expect(game().settings.mechanics?.highGround).toBe(true);
    expect(resolveSetup({ seed: 3 }).mechanics.highGround).toBe(false);
    expect(resolveSetup({ seed: 3, mechanics: { highGround: true, sequential: true, health: true, civCombat: true } }).mechanics.highGround).toBe(false);
    expect(resolveSetup({ seed: 3, mechanics: { highGround: 'random' } }).mechanics.highGround).toEqual(expect.any(Boolean));
  });

  it('a hill sets aside the weakest defence face, a mountain also adds +1; only defending', () => {
    const s = game();
    // a Wild Boar has a 3-4-5-6 die and no home ground on hills or mountains
    const u = spawnUnit(s, 0, 'hdnBoar', free(s, 'plains'));
    expect(rolls(s, u, 'defense')).toEqual([3, 4, 5, 6]);
    u.tile = free(s, 'hills');
    expect(rolls(s, u, 'defense')).toEqual([4, 5, 6]);
    expect(rolls(s, u, 'attack')).toEqual([3, 4, 5, 6]);
    u.tile = free(s, 'mountains');
    expect(rolls(s, u, 'defense')).toEqual([5, 6, 7]);
    expect(rolls(s, u, 'attack')).toEqual([3, 4, 5, 6]);
    // the die itself is never changed
    expect(u.defense.map(f => f.value)).toEqual([3, 4, 5, 6]);
    // the battle report says why
    expect(battleMods(s, u, 'defense').why.join()).toContain('mountain');
    expect(battleMods(s, u, 'defense').pct).toBe(0);
  });

  it('marks the die on the unit card and explains it, and the legend says so', () => {
    const s = game();
    const u = spawnUnit(s, 0, 'hdnBoar', free(s, 'mountains'));
    const seen = () => viewFor(s, 0).units.find(x => x.id === u.id)!;
    expect(seen().highGround).toMatchObject({ terrain: 'mountains', defense: [0], bonus: 1 });
    const card = unitCard(viewFor(s, 0), 'hdnBoar', seen());
    expect(card).toContain('▲ mountain: rolls 4-5-6 +1');
    expect(card).toContain('Hill and Mountain defence');
    expect(card.match(/class="face aside"/g)).toHaveLength(1);
    u.tile = free(s, 'hills');
    expect(unitCard(viewFor(s, 0), 'hdnBoar', seen())).toContain('▲ hill: rolls 4-5-6<');
    u.tile = free(s, 'plains');
    expect(seen().highGround).toBeUndefined();
    expect(unitCard(viewFor(s, 0), 'hdnBoar', seen())).not.toContain('Hill and Mountain');
    const v = viewFor(s, 0);
    expect(legendNote(v, { kind: 'terrain', terrain: 'mountains', label: 'mountains' }).join(' ')).toContain('+1 to its roll');
    expect(legendNote(v, { kind: 'terrain', terrain: 'hills', label: 'hills' }).join(' ')).toContain('weakest face');
  });

  it('with Terrain defence also on, a hill gives this instead of +25%; forest keeps its +25%', () => {
    const s = game({ terrainDefense: true });
    const u = spawnUnit(s, 0, 'hdnBoar', free(s, 'hills'));
    expect(battleMods(s, u, 'defense').pct).toBe(0);
    const v = viewFor(s, 0);
    expect(legendNote(v, { kind: 'terrain', terrain: 'hills', label: 'hills' }).join(' ')).not.toContain('25%');
    u.tile = free(s, 'forest');
    expect(battleMods(s, u, 'defense').pct).toBe(0.25);
  });

  it('off: no trace, the dice and the card as before', () => {
    const s = game({ highGround: false });
    expect(s.settings.mechanics?.highGround).toBe(false);
    const u = spawnUnit(s, 0, 'hdnBoar', free(s, 'mountains'));
    expect(rolls(s, u, 'defense')).toEqual([3, 4, 5, 6]);
    expect(battleMods(s, u, 'defense').why).toEqual([]);
    expect(viewFor(s, 0).units.find(x => x.id === u.id)!.highGround).toBeUndefined();
    const v = viewFor(s, 0);
    expect(legendNote(v, { kind: 'terrain', terrain: 'mountains', label: 'mountains' }).join(' ')).not.toContain('defending');
    expect(s.events[0].text).not.toContain('mountain defence');
    // and a whole match plays without it showing anywhere
    for (let t = 0; t < 60 && s.winner === null && s.turn <= 15; t++) {
      if (sequentialOn(s)) resolveTurn(s, [decideOrders(s, activePlayer(s))]); else playTurn(s, [], decideOrders);
    }
    expect(viewFor(s, 0).units.some(x => x.highGround)).toBe(false);
    expect(s.events.some(e => /mountain:|hill:/.test(e.text))).toBe(false);
  });
});
