// A mechanic: instantMoves. Split from engine.ts; engine.ts re-exports everything.
import { mechanicOn, unitAt } from '../base/helpers';
import { validPath } from '../base/orders';
import { visibleTiles } from '../base/sight';
import { act, settle } from '../base/turn';
import { cityAt, moveAllowance } from '../base/world';
import { rangedShot } from '../base/combat';
import { skillReady } from './mana';
import { actionPointsOn, affordableOrders } from '../mech/actionPoints';
import { buyTile, goldOn } from '../mech/gold';
import { acted } from '../mech/battleMods';
import { stepCost } from '../mech/civRoads';
import { cityOnly } from '../mech/siege';
import { mayShootNow } from '../mech/shootAfterMove';
import { cityRange, rangedOn, shotTargets, unitRange } from '../mech/ranged';
import { promoteUnit, promotionsOn } from '../mech/promotions';
import { levelChoiceOn, levelUp } from './levels';
import { castNow } from './spells';
import { activePlayer } from '../mech/sequential';
import { raiseUndead } from './schoolTrees';
import { withUnloads } from '../base/unload';
import { foundProblem, foundsCity } from '../base/island';
import type { City, GameState, Orders, Unit } from '../types';

// ---------------------------------------------------------------- moves at once (optional, turn by turn only)

export const instantMovesOn = (state: GameState) => mechanicOn(state, 'instantMoves');
/** Moves at once: the moves a unit has left this turn. */
export function movesLeftNow(state: GameState, u: Unit): number {
  return Math.max(0, moveAllowance(state, u) - (state.spentNow?.[u.id] ?? 0));
}
/**
 * Moves at once: the active player's move orders are carried out right away, as they are given, instead of
 * when the turn ends. A unit moves as far as its moves allow and can move again while it has moves left;
 * an attack (a step onto a foe) ends its turn. A unit held up on the way (by a unit it could not see, a closed
 * border) keeps what it did not spend. A tile bought with gold joins the city's land at once too, and a settler
 * with moves left founds its city at once (one with none left founds it when the turn ends, as before). A shot
 * (Ranged attacks) is fired at once too: by a unit that has not acted this turn (the shot ends its turn), or by a
 * walled city once a turn. A spell is cast at once as well. Everything else still waits for the end of the turn.
 * Returns whether anything happened.
 */
export function moveNow(state: GameState, o: Orders): boolean {
  if (!instantMovesOn(state) || state.winner !== null) return false;
  const pid = activePlayer(state);
  if (o.player !== pid || !state.players[pid]?.alive) return false;
  // the Unload skill: a ship's Unload is the one-step move of the unit aboard
  if (o.units?.some(uo => uo.unload !== undefined)) o = { ...o, units: withUnloads(state, pid, o.units) };
  // Promotions: taken at once
  let promoted = false;
  if (promotionsOn(state)) for (const uo of o.units ?? []) if (uo.promote && promoteUnit(state, pid, uo.unit, uo.promote)) { promoted = true; uo.promote = undefined; }
  // Unit levels: a level's gain, taken at once
  if (levelChoiceOn(state)) for (const uo of o.units ?? []) if (typeof uo.levelPick === 'number' && levelUp(state, pid, uo.unit, uo.levelPick)) { promoted = true; uo.levelPick = undefined; }
  // Spells: cast at once
  const cast = !!o.casts?.length && castNow(state, pid, o.casts);
  // Gold: a tile bought for a city joins its land at once
  let bought = false;
  if (goldOn(state)) for (const co of o.cities ?? []) {
    const c = state.cities[co.city];
    if (co.buyTile === undefined || !c || c.owner !== pid) continue;
    const step = state.step;
    state.step = (step ?? 0) + 1;
    if (buyTile(state, state.players[pid], c, co.buyTile)) bought = true;
    state.step = step;
  }
  // Founding: a settler with moves left founds its city at once
  let founded = false;
  for (const uo of o.units ?? []) {
    const u = state.units[uo.unit];
    if (!uo.found || !u || u.owner !== pid || !foundsCity(state, u.type) || movesLeftNow(state, u) <= 1e-9 || foundProblem(state, u) !== null) continue;
    if (actionPointsOn(state) && !affordableOrders(state, pid, [{ unit: u.id, found: true }]).has(u.id)) continue;
    const step = state.step;
    state.step = (step ?? 0) + 1;
    delete state.spentNow?.[u.id];
    const c = settle(state, u, uo.name);
    ((state.foundedNow ??= {})[pid] ??= []).push(c.id);
    state.step = step;
    founded = true;
  }
  if (founded) for (const p of state.players) if (p.alive) for (const t of visibleTiles(state, p.id)) p.explored[t] = true;
  const shot = shootNow(state, pid, o);
  const spent = (state.spentNow ??= {});
  let raised = false;
  for (const order of o.units ?? []) {
    const u = state.units[order.unit];
    if (!order.raise || u?.owner !== pid || !affordableOrders(state, pid, [order]).has(u.id)) continue;
    if (!raiseUndead(state, u, order.raise)) continue;
    spent[u.id] = moveAllowance(state, u);
    raised = true;
  }
  if (raised) for (const t of visibleTiles(state, pid)) state.players[pid].explored[t] = true;
  const plans: { u: Unit; path: number[]; costs: number[]; foeAt: boolean[] }[] = [];
  for (const uo of o.units ?? []) {
    const u = state.units[uo.unit];
    if (!u || u.owner !== pid || !uo.path?.length || uo.found || uo.shoot !== undefined || plans.some(x => x.u === u)) continue;
    if (movesLeftNow(state, u) <= 1e-9) continue;
    const path = validPath(state, u, uo.path);
    if (!path.length) continue;
    // what each step costs, and which steps are attacks (a foe's unit or city there now)
    const costs: number[] = [], foeAt: boolean[] = [];
    let cur = u.tile;
    for (const t of path) {
      costs.push(stepCost(state, u, cur, t));
      const fu = unitAt(state, t), fc = cityAt(state, t);
      foeAt.push((!!fu && fu.owner !== pid) || (!!fc && fc.owner !== pid));
      cur = t;
    }
    plans.push({ u, path, costs, foeAt });
  }
  const paid = affordableOrders(state, pid, plans.map(x => ({ unit: x.u.id, path: x.path })));
  const go = actionPointsOn(state) ? plans.filter(x => paid.has(x.u.id)) : plans;
  if (!go.length) return promoted || bought || founded || shot || raised || cast;
  const from = new Map(go.map(x => [x.u.id, { tile: x.u.tile, carrier: x.u.carriedBy }]));
  // a unit thrown back goes to where this move began, not to where its turn began
  for (const x of go) { x.u.startTile = x.u.tile; x.u.startCarrier = x.u.carriedBy; acted(state, x.u); }
  // events are tagged with the turn this player is taking (the step it will be counted as)
  const step = state.step;
  state.step = (step ?? 0) + 1;
  act(state, new Map([[pid, { player: pid, units: go.map(x => ({ unit: x.u.id, path: x.path })), cities: [] }]]));
  state.step = step;
  for (const x of go) {
    const u = state.units[x.u.id];
    if (!u) continue; // fell in battle
    const start = from.get(u.id)!;
    // how far along the path it got
    const reached = x.path.lastIndexOf(u.tile);
    let cost = 0;
    for (let i = 0; i <= reached; i++) cost += x.costs[i];
    // an attack (a step onto a foe, won or not), or a step off the path (boarding, a strike across the shore): the turn is over for it
    const attacked = x.foeAt.slice(0, Math.min(reached + 2, x.path.length)).some(Boolean);
    const moved = u.tile !== start.tile || u.carriedBy !== start.carrier;
    const offPath = moved && reached < 0;
    if (attacked || offPath) spent[u.id] = moveAllowance(state, u);
    else if (moved) spent[u.id] = (spent[u.id] ?? 0) + cost;
    // held up before its first step (and no attack): nothing spent
  }
  for (const p of state.players) if (p.alive) for (const t of visibleTiles(state, p.id)) p.explored[t] = true;
  return true;
}

/**
 * Moves at once: the active player's shots (Ranged attacks), fired right away, units then cities, as at the end of
 * a turn. A unit that has acted this turn (moved, or shot) shoots no more (with Move, then shoot: a unit that
 * moved may still shoot while it has moves left), and a city shoots once a turn.
 * Returns whether any shot was fired.
 */
function shootNow(state: GameState, pid: number, o: Orders): boolean {
  if (!rangedOn(state)) return false;
  const vis = visibleTiles(state, pid);
  let fired = false;
  const fire = (target: number, unit?: Unit, city?: City) => {
    const step = state.step;
    state.step = (step ?? 0) + 1;
    if (unit) unit.moved = true;
    rangedShot(state, pid, target, unit, city);
    state.step = step;
    fired = true;
  };
  for (const uo of [...(o.units ?? [])].sort((a, b) => a.unit - b.unit)) {
    const u = state.units[uo.unit];
    if (uo.shoot === undefined || !u || u.owner !== pid || u.carriedBy !== undefined || !mayShootNow(state, u) || !skillReady(state, u, 'ranged')) continue;
    const range = unitRange(state, u);
    if (range <= 0 || !shotTargets(state, pid, u.tile, range, vis, cityOnly(state, u)).includes(uo.shoot)) continue;
    if (actionPointsOn(state) && !affordableOrders(state, pid, [{ unit: u.id, shoot: uo.shoot }]).has(u.id)) continue;
    fire(uo.shoot, u);
    // the shot ends its turn (and spends its action point)
    if (state.units[u.id]) (state.spentNow ??= {})[u.id] = moveAllowance(state, u);
  }
  for (const co of o.cities ?? []) {
    const c = state.cities[co.city];
    if (co.shoot === undefined || !c || c.owner !== pid || state.shotNow?.includes(c.id)) continue;
    if (!shotTargets(state, pid, c.tile, cityRange(state, c), vis).includes(co.shoot)) continue;
    fire(co.shoot, undefined, c);
    (state.shotNow ??= []).push(c.id);
  }
  if (fired) for (const p of state.players) if (p.alive) for (const t of visibleTiles(state, p.id)) p.explored[t] = true;
  return fired;
}
