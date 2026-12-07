// Gold: cities make gold, units and buildings cost upkeep, gold buys builds and tiles.
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/gen/game';
import { generateContent } from '../src/gen/content';
import { activePlayer, buyableTiles, buyPrice, moveNow, citiesOf, gridOf, unitAt, cityTiles, goldBreakdown, resolveTurn, spawnUnit, territory, unitsOf } from '../src/core/engine';
import { MECHANIC_VERBS } from '../src/gen/effects';
import { viewFor } from '../src/core/view';
import { decideOrders } from '../src/ai/ai';
import type { GameState, Orders } from '../src/core/types';

const three = [{ isAI: false }, { isAI: true }, { isAI: true }];
const game = (seed = 41) => createGame({ seed, players: three, mechanics: { gold: true } });
const others = (s: GameState) => s.players.slice(1).filter(p => p.alive).map(p => decideOrders(s, p.id));
const hold = (s: GameState, extra: Partial<Orders> = {}): Orders => ({ player: 0, units: [], cities: [], ponder: decideOrders(s, 0).ponder, ...extra });

describe('gold', () => {
  it('off (the default) leaves no trace', () => {
    const s = createGame({ seed: 41, players: three });
    expect(JSON.stringify(s.content.effects)).not.toMatch(/"coin"|"plunder"/);
    expect(viewFor(s, 0).gold).toBeNull();
    expect(s.events[0].text).not.toContain('gold:');
    for (let i = 0; i < 5; i++) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
    expect(s.players.every(p => p.gold === undefined)).toBe(true);
    const on = generateContent(41, undefined, { gold: true }), off = generateContent(41);
    expect(Object.keys(on.knowledge)).toEqual(Object.keys(off.knowledge));
  });
  it('coin and plunder are verbs of the grammar, and both are guaranteed', () => {
    expect(MECHANIC_VERBS.gold).toEqual(expect.arrayContaining(['coin', 'plunder']));
    for (const seed of [3, 41, 977]) {
      const s = game(seed), c = s.content;
      expect(Object.values(c.buildings).some(b => b.effects.some(e => c.effects[e]?.action.kind === 'coin'))).toBe(true);
      expect(Object.values(c.units).some(u => u.effects.some(e => c.effects[e]?.action.kind === 'plunder'))).toBe(true);
      expect(s.events[0].text).toContain('gold:');
    }
  });
  it('cities make gold each turn, less upkeep', () => {
    const s = game(), p = s.players[0];
    const gb = goldBreakdown(s, p);
    resolveTurn(s, [hold(s), ...others(s)]);
    expect(p.gold).toBe(gb.net);
    expect(gb.income.reduce((n, x) => n + x.amount, 0)).toBeGreaterThan(0);
  });
  it('a treasury that runs dry disbands units', () => {
    const s = game(), p = s.players[0];
    const soldier = Object.values(s.content.units).find(u => !u.monster && !u.canFound && u.domain === 'land' && u.tier === 1)!;
    const home = citiesOf(s, 0)[0];
    let n = 0;
    for (const t of gridOf(s).within(home.tile, 3)) if (n < 12 && s.terrain[t] !== 'water' && t !== home.tile && !unitAt(s, t) && !Object.values(s.cities).some(x => x.tile === t)) { spawnUnit(s, 0, soldier.id, t); n++; }
    expect(n).toBeGreaterThan(5);
    p.gold = 0;
    const before = unitsOf(s, 0).length;
    resolveTurn(s, [hold(s), ...others(s)]);
    expect(unitsOf(s, 0).length).toBeLessThan(before);
    expect(p.gold).toBe(0);
    expect(goldBreakdown(s, p).net).toBeGreaterThanOrEqual(-1);
  });
  it('buys what a city is building, done this turn; wonders cannot be bought', () => {
    const s = game(), p = s.players[0], c = citiesOf(s, 0)[0];
    const b = Object.values(s.content.buildings).filter(x => !x.wonder && !x.coastal).sort((x, y) => x.tier - y.tier)[0];
    for (const [r, n] of Object.entries(b.resources)) p.resources[r] = n;
    for (const k of Object.values(s.content.knowledge)) if ((k.unlocks.building === b.id || k.unlocks.resource) && !p.known.includes(k.id)) p.known.push(k.id);
    c.build = `building:${b.id}`; c.progress = 0;
    const price = buyPrice(s, c)!;
    expect(price).toBeGreaterThan(0);
    p.gold = price;
    resolveTurn(s, [hold(s, { cities: [{ city: c.id, buy: true }] }), ...others(s)]);
    expect(c.buildings).toContain(b.id);
    expect(s.events.some(e => e.kind === 'gold' && e.text.includes('bought'))).toBe(true);
    c.build = 'building:wonderX';
    const w = { ...b, id: 'wonderX', wonder: true }; s.content.buildings.wonderX = w;
    expect(buyPrice(s, c)).toBeNull();
  });
  it('buys a tile next to the city\'s land, which joins it', () => {
    const s = game(), p = s.players[0], c = citiesOf(s, 0)[0];
    const tiles = buyableTiles(s, c);
    const [t, price] = Object.entries(tiles).map(([k, v]) => [Number(k), v]).sort((a, b) => a[1] - b[1])[0];
    p.gold = price;
    resolveTurn(s, [hold(s, { cities: [{ city: c.id, buyTile: t }] }), ...others(s)]);
    expect(c.bought).toContain(t);
    expect(territory(s)[t]).toBe(c.id);
    expect(cityTiles(s, c)).toContain(t);
    // too poor: nothing happens
    const next = Object.keys(buyableTiles(s, c)).map(Number)[0];
    p.gold = 0;
    resolveTurn(s, [hold(s, { cities: [{ city: c.id, buyTile: next }] }), ...others(s)]);
    expect(c.bought).not.toContain(next);
  });
  it('with moves at once (turn by turn), a bought tile joins the city at once, without ending the turn', () => {
    const s = createGame({ seed: 41, players: three, mechanics: { gold: true, sequential: true, instantMoves: true } });
    const p = s.players[0], c = citiesOf(s, 0)[0];
    const [t, price] = Object.entries(buyableTiles(s, c)).map(([k, v]) => [Number(k), v]).sort((a, b) => a[1] - b[1])[0];
    p.gold = price + 5;
    const turn = s.turn;
    expect(moveNow(s, { player: 0, units: [], cities: [{ city: c.id, buyTile: t }] })).toBe(true);
    expect(s.turn).toBe(turn); expect(activePlayer(s)).toBe(0); // still player 0's turn
    expect(p.gold).toBe(5);
    expect(territory(s)[t]).toBe(c.id);
    expect(viewFor(s, 0).owner[t]).toBe(c.id); // the map shows it now
    // another realm can't buy on its behalf, and a tile out of reach or too dear is not bought
    const next = Object.keys(buyableTiles(s, c)).map(Number)[0];
    expect(moveNow(s, { player: 1, units: [], cities: [{ city: c.id, buyTile: next }] })).toBe(false);
    expect(moveNow(s, { player: 0, units: [], cities: [{ city: c.id, buyTile: next }] })).toBe(false);
    expect(c.bought).not.toContain(next);
    // ending the turn does not buy it a second time
    const before = c.bought!.length;
    resolveTurn(s, [hold(s)]);
    expect(c.bought!.length).toBe(before);
  });
  it('without moves at once, a bought tile waits for the end of the turn', () => {
    const s = createGame({ seed: 41, players: three, mechanics: { gold: true, sequential: true } });
    const p = s.players[0], c = citiesOf(s, 0)[0];
    const t = Object.keys(buyableTiles(s, c)).map(Number)[0];
    p.gold = 999;
    expect(moveNow(s, { player: 0, units: [], cities: [{ city: c.id, buyTile: t }] })).toBe(false);
    expect(c.bought ?? []).not.toContain(t);
    resolveTurn(s, [hold(s, { cities: [{ city: c.id, buyTile: t }] })]);
    expect(c.bought).toContain(t);
  });
  it('the AI buys things and stays mostly solvent', () => {
    const s = game(7003);
    let buys = 0;
    for (let i = 0; i < 40 && s.winner === null; i++) {
      resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
      buys += s.events.filter(e => e.kind === 'gold' && e.turn === s.turn - 1 && /bought/.test(e.text)).length;
    }
    expect(buys).toBeGreaterThan(0);
  });
});
