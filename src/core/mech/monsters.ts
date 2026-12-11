// A mechanic: monsters. Split from engine.ts; engine.ts re-exports everything.
import { killUnit, roll, rollPair } from '../base/combat';
import { FOOD_PASSIVE } from '../base/effects';
import { event, gridOf, terrainOk, unitAt } from '../base/helpers';
import { resolveMovement } from '../base/movement';
import { validPath } from '../base/orders';
import { bounce } from '../base/placement';
import { addPonder } from '../base/pondering';
import { cityAt, moveAllowance, passives } from '../base/world';
import { cityHp, cityMaxHp, healthOn, scaleDmg } from '../mech/health';
import { worksWith } from '../mech/works';
import { Rng } from '../rng';
import type { City, GameState, Orders, Unit } from '../types';

// ---------------------------------------------------------------- roaming monsters (optional)

export const monstersOn = (state: GameState) => state.wild !== undefined;
export const isMonster = (state: GameState, u: Unit) => state.wild !== undefined && u.owner === state.wild;
/** Passive bane: extra on every roll against a monster (the unit's own trait, plus realm-wide ones). */
export function baneOf(state: GameState, u: Unit, foe: Unit): number {
  if (!isMonster(state, foe) || isMonster(state, u)) return 0;
  let n = 0;
  for (const a of passives(state, u.type, 'bane')) if (a.kind === 'bane') n += a.amount;
  for (const e of FOOD_PASSIVE(state, state.players[u.owner].globalEffects, 'bane')) if (e.action.kind === 'bane') n += e.action.amount;
  return n;
}
/** Passive tame: a monster beaten by this unit joins its side. */
export function tames(state: GameState, win: Unit, lose: Unit): boolean {
  return isMonster(state, lose) && !isMonster(state, win) && passives(state, win.type, 'tame').length > 0;
}
/** Beckon: the nearest monster within reach leaves the Wilds and joins this realm. */
export function beckon(state: GameState, owner: number, tile: number, reach: number) {
  if (!monstersOn(state)) return;
  const grid = gridOf(state);
  const m = Object.values(state.units).filter(u => isMonster(state, u) && grid.distance(u.tile, tile) <= reach).sort((a, b) => grid.distance(a.tile, tile) - grid.distance(b.tile, tile) || a.id - b.id)[0];
  if (!m) return;
  m.owner = owner;
  const p = state.players[owner];
  if (!p.seenUnitTypes.includes(m.type)) p.seenUnitTypes.push(m.type);
  event(state, 'tamed', `A ${state.content.units[m.type].name} heeded ${p.name}'s call and left the Wilds.`, [owner], m.tile);
}
/** Bounty: a slain monster brings thought to the realm whose unit slew it. */
export function collectBounty(state: GameState, win: Unit) {
  const p = state.players[win.owner];
  let n = 0;
  for (const a of passives(state, win.type, 'bounty')) if (a.kind === 'bounty') n += a.amount;
  for (const e of FOOD_PASSIVE(state, p.globalEffects, 'bounty')) if (e.action.kind === 'bounty') n += e.action.amount;
  if (n > 0 && p.ponderTopic) addPonder(state, p, p.ponderTopic, n);
}
/** Rouse: the realms the monsters leave alone this turn (they hunt everyone else). */
export function rousers(state: GameState): number[] {
  return Object.entries(state.roused ?? {}).filter(([pid, until]) => until >= state.turn && state.players[Number(pid)]?.alive).map(([pid]) => Number(pid));
}
/** A roused monster that reaches a city raids it: on a win the city loses its work in progress and its newest building. It never takes the city. */
export function monsterRaid(state: GameState, u: Unit, city: City, prev: number) {
  const ra = roll(state, u.attack), rd = roll(state, city.defense);
  const data = { city: city.id, a: u.id, raid: true, ...rollPair(ra, rd) };
  const name = state.content.units[u.type].name;
  if (ra.value > rd.value) {
    let lost = '';
    if (healthOn(state)) { city.hp = Math.max(1, cityHp(state, city) - scaleDmg(state, ra.value - rd.value)); lost = ` (${cityHp(state, city)}/${cityMaxHp(state, city)} health)`; }
    city.progress = 0;
    const i = [...city.buildings].reverse().findIndex(b => !state.content.buildings[b].wonder);
    if (i >= 0) { const [b] = city.buildings.splice(city.buildings.length - 1 - i, 1); lost += `; ${state.content.buildings[b].name} lies in ruins`; }
    bounce(state, u, prev);
    event(state, 'siege', `A ${name} raided ${city.name}: ${ra.value} vs ${rd.value}. Its work in progress is lost${lost}.`, [city.owner], city.tile, data);
  } else {
    if (u.shield > 0) { u.shield--; bounce(state, u, prev); } else killUnit(state, u);
    event(state, 'siege', `A ${name} raided ${city.name}: ${ra.value} vs ${rd.value}. The walls held.`, [city.owner], city.tile, data);
  }
}
/** Tiles monsters keep away from: around cities with a ward. */
export function wardedTiles(state: GameState): Set<number> {
  const out = new Set<number>();
  const grid = gridOf(state);
  for (const c of Object.values(state.cities)) for (const b of c.buildings) for (const id of state.content.buildings[b]?.effects ?? []) {
    const e = state.content.effects[id];
    if (e?.trigger === 'passive' && e.action.kind === 'ward') for (const t of grid.within(c.tile, c.radius + e.action.radius)) out.add(t);
  }
  for (const x of worksWith(state, 'ward')) if (x.owner !== undefined && x.w.action.kind === 'ward') for (const t of grid.within(x.tile, x.w.action.radius)) out.add(t);
  return out;
}
/**
 * The monsters' moves: each goes for the nearest unit it can reach within three tiles (never a city,
 * never into warded land); otherwise it wanders near its lair. Seeded, like everything else.
 */
export function monsterOrders(state: GameState): Orders {
  const wild = state.wild!, grid = gridOf(state);
  const orders: Orders = { player: wild, units: [], cities: [] };
  const warded = wardedTiles(state);
  const rng = Rng.derive(state.seed, `monsters${state.turn}:${state.step ?? 0}`);
  const free = (u: Unit, t: number) => terrainOk(state, u.domain, t) && !cityAt(state, t) && !warded.has(t);
  const spared = rousers(state);
  const prey = Object.values(state.units).filter(u => u.owner !== wild && !spared.includes(u.owner) && u.carriedBy === undefined && !cityAt(state, u.tile) && !warded.has(u.tile));
  // roused: the monsters range farther, and the rivals' cities are fair game
  const roused = spared.length > 0;
  const towns = roused ? Object.values(state.cities).filter(c => !spared.includes(c.owner) && !warded.has(c.tile)) : [];
  for (const m of Object.values(state.units).filter(u => u.owner === wild).sort((a, b) => a.id - b.id)) {
    const reach = moveAllowance(state, m);
    if (roused) {
      const goal = [...prey.filter(u => terrainOk(state, m.domain, u.tile)).map(u => u.tile), ...towns.filter(c => terrainOk(state, m.domain, c.tile)).map(c => c.tile)]
        .filter(t => grid.distance(t, m.tile) <= 6).sort((a, b) => grid.distance(a, m.tile) - grid.distance(b, m.tile) || a - b)[0];
      if (goal !== undefined) {
        const path = grid.path(m.tile, goal, t => t === goal || (terrainOk(state, m.domain, t) && !cityAt(state, t) && !warded.has(t) && !unitAt(state, t)), 10);
        if (path?.length) { orders.units.push({ unit: m.id, path: path.slice(0, reach) }); continue; }
      }
    }
    const near = prey.filter(u => grid.distance(u.tile, m.tile) <= 3 && terrainOk(state, m.domain, u.tile)).sort((a, b) => grid.distance(a.tile, m.tile) - grid.distance(b.tile, m.tile) || a.id - b.id)[0];
    if (near) {
      const path = grid.path(m.tile, near.tile, t => t === near.tile || (free(m, t) && !unitAt(state, t)), 8);
      if (path?.length) { orders.units.push({ unit: m.id, path: path.slice(0, reach) }); continue; }
    }
    if (!rng.chance(0.6)) continue;
    const lair = state.lairs?.filter(l => terrainOk(state, m.domain, l.tile)).sort((a, b) => grid.distance(a.tile, m.tile) - grid.distance(b.tile, m.tile))[0];
    const steps = grid.neighbors(m.tile).filter(t => free(m, t) && !unitAt(state, t) && (!lair || grid.distance(t, lair.tile) <= 4));
    if (steps.length) orders.units.push({ unit: m.id, path: [rng.pick(steps)] });
  }
  return orders;
}
/** Turn by turn: the monsters take their own move at the end of the round. */
export function moveMonsters(state: GameState) {
  const paths = new Map<number, number[]>();
  for (const uo of monsterOrders(state).units) {
    const u = state.units[uo.unit];
    if (!u || !uo.path) continue;
    const vp = validPath(state, u, uo.path);
    if (vp.length) paths.set(u.id, vp);
  }
  resolveMovement(state, paths);
}
