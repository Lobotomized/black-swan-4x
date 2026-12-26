// The core game: effects. Split from engine.ts; engine.ts re-exports everything.
import { soulTaken } from '../mech/schoolDynasty';
import { killUnit, roll } from '../base/combat';
import { event, gridOf, isWater, mechanicOn, unitAt } from '../base/helpers';
import { revealAround, revealFaces } from '../base/knowledge';
import { atWar } from '../base/movement';
import { bounce, pushAway } from '../base/placement';
import { addPonder } from '../base/pondering';
import { withRng } from '../base/random';
import { fogOn, unseenByFoes } from '../base/sight';
import { addFog, applyEffect, placeDecoy, summonNear, teleportHome } from '../base/verbs';
import { winOn } from '../base/victory';
import { cityAt, elementPenalty, isCoastal, isNaval, passives } from '../base/world';
import { diploOn } from '../mech/diplomacy';
import { foodSpare } from '../mech/food';
import { cityHp, cityMaxHp, healUnit, healthOn, maxHp, scaleDmg, unitHp, wound } from '../mech/health';
import { canPayMana, payMana } from '../mech/mana';
import { levelsOn } from '../mech/levels';
import { beckon } from '../mech/monsters';
import { adoptedCount, policiesOn } from '../mech/policies';
import { currentSeason, seasonsOn } from '../mech/seasons';
import { escortsOf, supportOn } from '../mech/support';
import { landCity, workAt, worksOn } from '../mech/works';
import type { Action, City, Condition, Die, DieKind, Effect, Face, GameState, Trigger, Unit } from '../types';

export const FOOD_PASSIVE = (state: GameState, ids: string[], kind: Action['kind']) =>
  ids.map(id => state.content.effects[id]).filter(e => e && e.trigger === 'passive' && e.action.kind === kind).map(e => e!);
// ---------------------------------------------------------------- effects

export interface Ctx {
  player: number;
  unit?: Unit;
  city?: City;
  enemy?: Unit;
  enemyCity?: City;
  tile?: number;
  combat?: CombatFlags;
  /** buildingBuilt: the building just finished */
  building?: string;
  depth: number;
  /** the trigger being fired (some verbs act differently per trigger) */
  trigger?: Trigger;
  /** the other realm in this event (e.g. a captured city's former owner) */
  foe?: number;
}
export interface CombatFlags {
  escaped: Set<number>; pushed: Set<number>; capture: Set<number>;
  reroll: Map<number, 'best' | 'worst'>; swapDice: Set<number>; trim: Map<number, number>; mirror: Map<number, number>; extraRoll: Set<number>;
  swap: Set<number>; phase: Set<number>; flee: Set<number>; teleport: Set<number>; split: Set<number>; sacrifice: Set<number>;
}
export function newFlags(): CombatFlags {
  return { escaped: new Set(), pushed: new Set(), capture: new Set(), reroll: new Map(), swapDice: new Set(), trim: new Map(), mirror: new Map(), extraRoll: new Set(),
    swap: new Set(), phase: new Set(), flee: new Set(), teleport: new Set(), split: new Set(), sacrifice: new Set() };
}
export const UNIT_SCOPE = new Set(['self', 'adjacentFriendly', 'enemy', 'owner']);
export const CITY_SCOPE = new Set(['thisCity']);
export const PLAYER_SCOPE = new Set(['owner', 'allCities', 'unitsOfType']);
export function effectsForCtx(state: GameState, ctx: Ctx, trigger?: Trigger): Effect[] {
  const c = state.content;
  const out: Effect[] = [];
  const p = state.players[ctx.player];
  // global effects fire once per matching context: at turn start, unit-targeted ones per unit,
  // city-targeted ones per city, player-wide ones once per player.
  const scope = trigger === 'turnStart'
    ? (ctx.unit ? new Set(['self', 'adjacentFriendly']) : ctx.city ? CITY_SCOPE : PLAYER_SCOPE)
    : ctx.unit ? UNIT_SCOPE : ctx.city ? new Set([...CITY_SCOPE, 'owner', 'allCities']) : PLAYER_SCOPE;
  for (const id of p.globalEffects) { const e = c.effects[id]; if (e && scope.has(e.target)) out.push(e); }
  if (ctx.unit) for (const id of c.units[ctx.unit.type].effects) out.push(c.effects[id]);
  // Unit levels: the abilities its levels taught it
  if (ctx.unit?.skills?.length && levelsOn(state)) for (const id of ctx.unit.skills) if (c.effects[id]) out.push(c.effects[id]);
  if (ctx.unit && supportOn(state)) for (const e of escortsOf(state, ctx.unit)) for (const id of c.units[e.type].effects) if (c.effects[id]?.trigger !== 'passive') out.push(c.effects[id]);
  if (ctx.city) for (const b of ctx.city.buildings) for (const id of c.buildings[b].effects) out.push(c.effects[id]);
  return out;
}
export function ctxTile(state: GameState, ctx: Ctx): number | undefined {
  return ctx.tile ?? ctx.unit?.tile ?? ctx.city?.tile;
}
export function checkCondition(state: GameState, ctx: Ctx, cond: Condition): boolean {
  const grid = gridOf(state);
  const tile = ctxTile(state, ctx);
  const p = state.players[ctx.player];
  switch (cond.kind) {
    case 'terrain': return tile !== undefined && state.terrain[tile] === cond.terrain;
    case 'adjacent': {
      if (tile === undefined) return false;
      for (const n of grid.neighbors(tile)) {
        if (cond.what === 'city' && cityAt(state, n)) return true;
        const u = unitAt(state, n);
        if (u && cond.what === 'enemy' && u.owner !== ctx.player) return true;
        if (u && cond.what === 'friendly' && u.owner === ctx.player && u.id !== ctx.unit?.id) return true;
      }
      return false;
    }
    case 'unitTag': return !!ctx.unit && state.content.units[ctx.unit.type].tags.includes(cond.tag);
    case 'knows': return p.known.includes(cond.knowledge);
    case 'resourceAtLeast': return (p.resources[cond.resource] ?? 0) >= cond.amount;
    case 'foodSpare': return foodSpare(state, p.id) >= cond.amount;
    case 'hungry': return foodSpare(state, p.id) <= 0;
    case 'wounded': {
      if (!healthOn(state)) return false;
      if (ctx.unit) return unitHp(state, ctx.unit) < maxHp(state, ctx.unit);
      const c = ctx.city ?? (tile !== undefined ? cityAt(state, tile) : undefined);
      return !!c && cityHp(state, c) < cityMaxHp(state, c);
    }
    case 'nearCentre': return state.centreTile !== undefined && winOn(state, 'winCentre') && tile !== undefined && gridOf(state).distance(tile, state.centreTile) <= 1;
    case 'nearWork': return tile !== undefined && worksOn(state) && [tile, ...grid.neighbors(tile)].some(n => !!workAt(state, n) && landCity(state, n)?.owner === p.id);
    case 'season': return seasonsOn(state) && (currentSeason(state) === cond.season || (!!ctx.unit && passives(state, ctx.unit, 'perennial').length > 0));
    case 'policiesAtLeast': return policiesOn(state) && adoptedCount(p) >= cond.amount;
    case 'nearMonster': return tile !== undefined && state.wild !== undefined && Object.values(state.units).some(u => u.owner === state.wild && grid.distance(u.tile, tile) <= 2);
    case 'atPeace': return diploOn(state, 'peace') && Object.values(p.truces).some(t => t > state.turn);
    case 'unseen': return fogOn(state) && tile !== undefined && unseenByFoes(state, tile, p.id, ctx.unit);
    case 'moved': return !!ctx.unit && ctx.unit.moved;
    case 'stayed': return !!ctx.unit && !ctx.unit.moved;
    case 'onWater': return tile !== undefined && isWater(state, tile);
    case 'onLand': return tile !== undefined && !isWater(state, tile);
    case 'adjacentToWater': return tile !== undefined && grid.neighbors(tile).some(n => isWater(state, n));
    case 'inCoastalCity': {
      const c = ctx.city ?? (tile !== undefined ? cityAt(state, tile) : undefined);
      return !!c && isCoastal(state, c);
    }
    case 'targetIsNaval': return !!ctx.enemy && isNaval(ctx.enemy);
  }
}
/** Fire all effects with this trigger in this context. */
export function fire(state: GameState, trigger: Trigger, ctx: Ctx, only?: Effect[]) {
  if (ctx.depth > 3) return; // loop guard
  const list = only ?? effectsForCtx(state, ctx, trigger).filter(e => e.trigger === trigger);
  for (const eff of list) {
    if (eff.trigger !== trigger) continue;
    if (!eff.conditions.every(c => checkCondition(state, ctx, c))) continue;
    // Mana: a unit without the mana for it can't use the ability; it pays only when the ability works
    if (!canPayMana(state, ctx.unit, eff)) continue;
    if (eff.chance < 1 && !withRng(state, r => r.chance(eff.chance))) continue;
    payMana(state, ctx.unit, eff);
    applyEffect(state, eff, { ...ctx, trigger });
  }
}
export const MAX_FACES = 14;
export function addFace(die: Die, face: Face) { if (die.length < MAX_FACES) die.push({ ...face }); }
export const bestIndex = (die: Die) => die.reduce((b, f, i) => (f.value > die[b].value ? i : b), 0);
export const dieOfKind = (u: Unit, d: DieKind) => (d === 'attack' ? u.attack : u.defense);
/** One Power die: each unit has one die (its Power) for attack and defense; its two dice are kept the same. */
export const onePowerOn = (state: GameState) => mechanicOn(state, 'onePower');
/** the die an action or a roll uses: with one Power die, always the Power die (kept as the attack die) */
export const dieKind = (state: GameState, d: DieKind): DieKind => (onePowerOn(state) ? 'attack' : d);
/** One Power die: the defense die follows the Power die (in place, so anything holding it sees the change) */
export function syncPower(state: GameState, u: Unit | undefined) {
  if (!u || !onePowerOn(state)) return;
  u.defense.splice(0, u.defense.length, ...u.attack.map(f => ({ ...f })));
}
export const MAX_FACE = 12;
export function improveFace(die: Die, amount: number) {
  let lo = 0;
  for (let i = 1; i < die.length; i++) if (die[i].value < die[lo].value) lo = i;
  die[lo].value = Math.max(die[lo].value, Math.min(MAX_FACE, die[lo].value + amount));
}
export function removeHighest(die: Die) {
  if (die.length <= 2) return;
  let hi = 0;
  for (let i = 1; i < die.length; i++) if (die[i].value > die[hi].value) hi = i;
  die.splice(hi, 1);
}
export function removeLowest(die: Die) {
  if (die.length <= 2) return;
  let lo = 0;
  for (let i = 1; i < die.length; i++) if (die[i].value < die[lo].value) lo = i;
  die.splice(lo, 1);
}
export function applyToUnit(state: GameState, u: Unit, a: Action, ctx: Ctx) {
  applyToUnitDice(state, u, a, ctx);
  // One Power die: whatever changed the Power die, the defense die follows (the foe's too, for a stolen face)
  if ('die' in a) { syncPower(state, u); syncPower(state, ctx.enemy); }
}
export function applyToUnitDice(state: GameState, u: Unit, a: Action, ctx: Ctx) {
  switch (a.kind) {
    case 'addFace': addFace(dieOfKind(u, dieKind(state, a.die)), { value: Math.min(MAX_FACE, a.value), effect: a.effect }); break;
    case 'improveFace': improveFace(dieOfKind(u, dieKind(state, a.die)), a.amount); break;
    case 'removeLowestFace': removeLowest(dieOfKind(u, dieKind(state, a.die))); break;
    case 'removeHighestFace': removeHighest(dieOfKind(u, dieKind(state, a.die))); break;
    case 'movement': if (a.temporary) u.tempMove += a.amount; else u.movement = Math.max(1, u.movement + a.amount); break;
    case 'shield': u.shield = Math.min(1, u.shield + 1); break;
    case 'retreat': if (ctx.combat) ctx.combat.escaped.add(u.id); else bounce(state, u); break;
    case 'push': if (ctx.combat) ctx.combat.pushed.add(u.id); else pushAway(state, u, ctxTile(state, ctx)); break;
    case 'captureInstead': if (ctx.combat) ctx.combat.capture.add(u.id); break;
    case 'ponderBoost': { const p = state.players[u.owner]; addPonder(state, p, p.ponderTopic, a.amount); break; }
    case 'beckon': beckon(state, u.owner, u.tile, 1); break;
    case 'reveal': {
      const viewer = state.players[ctx.player];
      if (a.what === 'faces' && u.owner !== ctx.player) revealFaces(viewer, u);
      if (a.what === 'tiles') revealAround(state, viewer, u.tile, 3);
      break;
    }
    // dice
    case 'reroll': ctx.combat?.reroll.set(u.id, a.keep); break;
    case 'swapDice': ctx.combat?.swapDice.add(u.id); break;
    case 'trimLowest': if (ctx.combat) ctx.combat.trim.set(u.id, (ctx.combat.trim.get(u.id) ?? 0) + a.amount); break;
    case 'mirror': ctx.combat?.mirror.set(u.id, a.offset); break;
    case 'explode': ctx.combat?.extraRoll.add(u.id); break;
    case 'stealFace': {
      const foe = ctx.enemy && ctx.enemy.id !== u.id ? ctx.enemy : undefined;
      if (!foe) break;
      const from = dieOfKind(foe, dieKind(state, a.die)), bi = bestIndex(from);
      addFace(dieOfKind(u, dieKind(state, a.die)), { value: from[bi].value });
      if (state.units[foe.id] && from.length > 2) from.splice(bi, 1);
      break;
    }
    case 'curseFace': addFace(dieOfKind(u, dieKind(state, a.die)), { value: 1, until: a.turns > 0 ? state.turn + a.turns : undefined }); break;
    case 'shiftFaces':
      // Holy crusade (`die`) raises its one die with no ceiling, so it stacks; nothing else lifts a face past the ceiling, or lowers one already past it
      if (a.die) { for (const f of dieOfKind(u, dieKind(state, a.die))) f.value = Math.max(0, f.value + a.amount); break; }
      for (const d of [u.attack, u.defense]) for (const f of d) f.value = a.amount > 0 ? Math.max(f.value, Math.min(MAX_FACE, f.value + a.amount)) : Math.max(0, f.value + a.amount);
      break;
    case 'growDie': {
      const d = dieOfKind(u, dieKind(state, a.die));
      const mid = [...d].sort((x, y) => x.value - y.value)[Math.floor(d.length / 2)].value;
      while (d.length < Math.min(a.size, MAX_FACES)) d.push({ value: mid });
      break;
    }
    case 'shrinkDie': { const d = dieOfKind(u, dieKind(state, a.die)); while (d.length > Math.max(2, a.size)) removeLowest(d); break; }
    case 'crushDie': { const d = dieOfKind(u, dieKind(state, a.die)); while (d.length > Math.max(2, a.size)) removeHighest(d); break; }
    // map
    case 'teleport':
      if (ctx.trigger === 'combatLose' && ctx.combat) ctx.combat.teleport.add(u.id);
      else if (ctx.combat) ctx.combat.flee.add(u.id);
      else teleportHome(state, u);
      break;
    case 'swap': ctx.combat?.swap.add(u.id); break;
    case 'phase': ctx.combat?.phase.add(u.id); break;
    case 'razeTerrain': if (!isWater(state, u.tile) && a.to !== 'water' && state.terrain[u.tile] !== a.to) state.terrain[u.tile] = a.to; break;
    case 'fog': addFog(state, u.owner, u.tile, a.radius, a.turns); break;
    case 'heal': if (healthOn(state)) healUnit(state, u, a.amount); break;
    case 'blind': if (fogOn(state)) u.blindUntil = Math.max(u.blindUntil ?? 0, state.turn + a.turns); break;
    // units
    case 'split': ctx.combat?.split.add(u.id); break;
    case 'sacrifice': ctx.combat?.sacrifice.add(u.id); break;
    case 'summon': summonNear(state, u.owner, u.tile, a.turns); break;
    case 'slay': event(state, 'slain', `${state.content.units[u.type].name} (${state.players[u.owner].name}) was destroyed.`, [ctx.player, u.owner], u.tile); killUnit(state, u); soulTaken(state, ctx.player, u); break;
    case 'smite': {
      // a bolt from a caster (ctx.player): 1..power against the unit's defense
      const bolt = withRng(state, r => 1 + r.int(Math.max(1, a.power)));
      const def = roll(state, u.defense, elementPenalty(state, u)).value;
      const who = `${state.content.units[u.type].name} (${state.players[u.owner].name})`;
      if (bolt <= def) { event(state, 'spell', `A bolt struck ${who}: ${bolt} vs ${def}, it held.`, [ctx.player, u.owner], u.tile); break; }
      if (u.shield > 0) { u.shield--; event(state, 'spell', `A bolt struck ${who}: ${bolt} vs ${def}; a ward saved it.`, [ctx.player, u.owner], u.tile); break; }
      if (healthOn(state)) { const n = scaleDmg(state, bolt - def); if (wound(state, u, n)) { killUnit(state, u); soulTaken(state, ctx.player, u); } event(state, 'spell', `A bolt struck ${who} for ${n}.`, [ctx.player, u.owner], u.tile); }
      else { killUnit(state, u); soulTaken(state, ctx.player, u); event(state, 'spell', `A bolt struck ${who}: ${bolt} vs ${def}. It was destroyed.`, [ctx.player, u.owner], u.tile); }
      break;
    }
    case 'plague':
      for (const n of gridOf(state).neighbors(u.tile)) {
        const o = unitAt(state, n);
        if (o && o.owner !== u.owner && atWar(state, o.owner, u.owner)) { addFace(o.attack, { value: 1, until: state.turn + 1 }); addFace(o.defense, { value: 1, until: state.turn + 1 }); }
      }
      break;
    case 'decoy': placeDecoy(state, u.owner, u.type, u.tile, a.turns); break;
    default: break;
  }
}
