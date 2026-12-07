// Civ 5 upkeep and Civ 5 deficit: options under Gold, both on in the Civilization mode.
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/gen/game';
import { DEBT_TURNS, goldBreakdown, playTurn, resolveTurn, spawnUnit, unitsOf, unitsUpkeep } from '../src/core/engine';
import { PRESETS, presetMechanics } from '../src/core/presets';
import { decideOrders } from '../src/ai/ai';
import { viewFor } from '../src/core/view';
import type { GameState, Orders } from '../src/core/types';

const civ = PRESETS.find(p => p.id === 'civilization')!;
const civGame = (over: Record<string, boolean> = {}, seed = 5) => createGame({ seed, players: [{ isAI: false }, { isAI: true }], prebuilt: 'civ', mechanics: { ...presetMechanics(civ), civTech: true, civTree: true, ...over }, expansion: civ.settings } as never);
const idle = (s: GameState): Orders => ({ player: 0, units: [], cities: [] } as never);
const round = (s: GameState) => { const t = s.turn; playTurn(s, [idle(s)], decideOrders); expect(s.turn).toBe(t + 1); };
const fighters = (s: GameState) => unitsOf(s, 0).filter(u => !s.content.units[u.type].canFound);

describe('Civ 5 upkeep and deficit', () => {
  it('Civilization mode: a realm still settling keeps its warrior', () => {
    const s = civGame();
    expect(s.events[0].text).toContain('Civ 5 upkeep: 2 units free');
    expect(s.events[0].text).toContain('Civ 5 deficit');
    expect(fighters(s).length).toBeGreaterThan(0);
    for (let i = 0; i < 8; i++) round(s);
    expect(fighters(s).length).toBeGreaterThan(0);
    expect(s.players[0].alive).toBe(true);
  });
  it('both off: the old rule, the warrior is disbanded at once', () => {
    const s = civGame({ civUpkeep: false, civDeficit: false });
    round(s);
    expect(fighters(s).length).toBe(0);
    expect(s.events.some(e => e.text.includes('could not pay its upkeep'))).toBe(true);
  });
  it('Civ 5 upkeep: free units, then 1 a unit plus 1 for every 4, rising with the turn', () => {
    const s = civGame({ civDeficit: false });
    const kind = fighters(s)[0].type, tile = fighters(s)[0].tile;
    expect(unitsUpkeep(s, 0)).toBe(0);
    for (let i = 0; i < 6; i++) spawnUnit(s, 0, kind, tile);
    // 7 fighters, 2 free: 5 paid, +1 for the 4 -> 6, at turn 1 ×1.01 -> 6
    expect(unitsUpkeep(s, 0)).toBe(Math.floor(6 * (100 + s.turn) / 100));
    expect(goldBreakdown(s, s.players[0]).upkeep.find(x => x.label.startsWith('units'))?.label).toBe('units (2 free)');
    s.turn = 100;
    expect(unitsUpkeep(s, 0)).toBe(12);
  });
  it(`Civ 5 deficit: the shortfall comes out of research, and a unit goes only after ${DEBT_TURNS} rounds in debt`, () => {
    const s = civGame({ civUpkeep: false });
    const p = s.players[0];
    p.research = { target: p.research?.target ?? '', progress: 50 };
    const n = fighters(s).length;
    for (let i = 1; i < DEBT_TURNS; i++) { round(s); expect(fighters(s).length).toBe(n); expect(p.debtTurns).toBe(i); expect(p.gold).toBe(0); }
    expect(p.research!.progress).toBeLessThan(50);
    expect(s.events.some(e => e.text.includes('Next round in debt, a unit will be disbanded'))).toBe(true);
    expect(viewFor(s, 0).gold?.debt).toEqual({ turns: DEBT_TURNS - 1, at: DEBT_TURNS });
    round(s);
    expect(fighters(s).length).toBe(n - 1);
    expect(s.events.some(e => e.text.includes(`in debt for ${DEBT_TURNS} rounds`))).toBe(true);
  });
  it('off (the default) leaves no trace', () => {
    const s = createGame({ seed: 41, players: [{ isAI: false }, { isAI: true }], mechanics: { gold: true } });
    expect(s.settings.freeUnits).toBeUndefined();
    expect(s.events[0].text).not.toMatch(/Civ 5 upkeep|Civ 5 deficit/);
    expect(viewFor(s, 0).gold?.debt).toBeNull();
    for (let i = 0; i < 5; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
    expect(s.players.every(p => p.debtTurns === undefined)).toBe(true);
    // without Gold, the options do nothing
    const g = createGame({ seed: 41, players: [{ isAI: false }, { isAI: true }], mechanics: { civUpkeep: true, civDeficit: true } });
    expect(viewFor(g, 0).gold).toBeNull();
    expect(g.events[0].text).not.toMatch(/Civ 5 upkeep|Civ 5 deficit/);
  });
});
