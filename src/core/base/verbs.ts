// The core game: verbs. Split from engine.ts; engine.ts re-exports everything.
import { killUnit } from '../base/combat';
import { type CombatFlags, type Ctx, addFace, applyToUnit, bestIndex, ctxTile } from '../base/effects';
import { event, gridOf, isWater, terrainOk, unitAt } from '../base/helpers';
import { revealAround, revealFaces } from '../base/knowledge';
import { atWar } from '../base/movement';
import { spawnUnit } from '../base/naming';
import { freeTileNear, placeOk } from '../base/placement';
import { addPonder, canBuildUnit, grantKnowledge, knownResources, requirementsKnown, strictOrderOn } from '../base/pondering';
import { withRng } from '../base/random';
import { fogOn } from '../base/sight';
import { winOn } from '../base/victory';
import { citiesOf, cityAt, passives, unitsOf } from '../base/world';
import { tutor } from '../mech/characters';
import { civicsOn, shiftAxis } from '../mech/civics';
import { PEACE_COOLDOWN, addDeal, diploOn } from '../mech/diplomacy';
import { goldOn } from '../mech/gold';
import { healCity, healUnit, healthOn } from '../mech/health';
import { cultureOn } from '../mech/lanes';
import { beckon, monstersOn } from '../mech/monsters';
import { eureka } from '../mech/science';
import { currentSeason, seasonsOn } from '../mech/seasons';
import { spellsOn } from '../mech/spells';
import { type Action, type City, type Die, type Effect, type Face, type GameState, PEACE_TURNS, type Unit, type Ward } from '../types';

// ---------------------------------------------------------------- verb helpers

/** Move a face for a while: it never shows less than 0, and gives back what it could not lose. */
function moveFace(f: Face, by: number) {
  const v = f.value - (f.low ?? 0) + by;
  f.value = Math.max(0, v);
  if (v < 0) f.low = -v; else delete f.low;
}
type Warded = { defense: Die; attack?: Die; wards?: Ward[] };
const wardedDice = (on: Warded, w: Ward): Die[] => (w.die ? [on[w.die]] : [on.attack, on.defense]).filter((d): d is Die => !!d);
/** A spell on a unit or a city's walls: every face of its dice moves until a turn. */
export function addWard(on: Warded, ward: Ward) {
  for (const d of wardedDice(on, ward)) for (const f of d) moveFace(f, ward.amount);
  on.wards = [...(on.wards ?? []), ward];
}
/** Undo the spells that end by this turn. */
function liftWards(on: Warded, turn: number) {
  if (!on.wards) return;
  for (const w of on.wards) if (w.until <= turn) for (const d of wardedDice(on, w)) for (const f of d) moveFace(f, -w.amount);
  on.wards = on.wards.filter(w => w.until > turn);
  if (!on.wards.length) delete on.wards;
}
/** Things that run out at the start of a turn: temporary faces, summons, fog, decoys, forgotten lore. */
export function startOfTurnUpkeep(state: GameState) {
  const t = state.turn;
  for (const u of Object.values(state.units)) {
    if (u.expires !== undefined && u.expires <= t) { killUnit(state, u); continue; }
    for (const d of [u.attack, u.defense]) for (let i = d.length - 1; i >= 0; i--) if (d[i].until !== undefined && d[i].until! <= t && d.length > 1) d.splice(i, 1); // (a die keeps at least one face)
  }
  for (const c of Object.values(state.cities)) liftWards(c, t);
  for (const u of Object.values(state.units)) liftWards(u, t);
  if (state.fog) state.fog = state.fog.filter(f => f.until > t);
  if (state.watches) state.watches = state.watches.filter(w => w.until > t);
  if (state.decoys) state.decoys = state.decoys.filter(d => d.until > t && !unitAt(state, d.tile));
  for (const p of state.players) {
    if (!p.forgotten?.length) continue;
    for (const f of p.forgotten.filter(f => f.until <= t)) {
      if (!p.known.includes(f.k)) p.known.push(f.k);
      for (const e of state.content.knowledge[f.k].unlocks.effects ?? []) if (!p.globalEffects.includes(e)) p.globalEffects.push(e);
      event(state, 'remember', `${p.name} remembered ${state.content.knowledge[f.k].name}.`, [p.id]);
    }
    p.forgotten = p.forgotten.filter(f => f.until > t);
  }
}
/** Move a unit to its realm's nearest free city tile. False if there is none. */
export function teleportHome(state: GameState, u: Unit): boolean {
  const grid = gridOf(state);
  const cities = citiesOf(state, u.owner).filter(c => placeOk(state, u, c.tile)).sort((a, b) => grid.distance(u.tile, a.tile) - grid.distance(u.tile, b.tile) || a.id - b.id);
  if (!cities.length) return false;
  u.tile = cities[0].tile; u.carriedBy = undefined;
  return true;
}
/** Scry: watch the land around the foe city nearest to the tile (the foe's from this fight, if any). */
export function addWatch(state: GameState, owner: number, tile: number | undefined, foe: number | undefined, turns: number) {
  if (!fogOn(state)) return;
  const grid = gridOf(state);
  const from = tile ?? citiesOf(state, owner).find(c => c.capital)?.tile ?? citiesOf(state, owner)[0]?.tile ?? unitsOf(state, owner)[0]?.tile ?? 0;
  const foes = Object.values(state.cities).filter(c => c.owner !== owner && (foe === undefined || c.owner === foe));
  const target = foes.sort((a, b) => grid.distance(from, a.tile) - grid.distance(from, b.tile) || a.id - b.id)[0];
  if (!target) return;
  (state.watches ??= []).push({ owner, tile: target.tile, radius: target.radius + 1, until: state.turn + turns });
  revealAround(state, state.players[owner], target.tile, target.radius + 1);
  event(state, 'scry', `${state.players[owner].name} watches the land around ${target.name}.`, [owner], target.tile);
}
export function addFog(state: GameState, owner: number, tile: number, radius: number, turns: number) {
  (state.fog ??= []).push({ owner, tile, radius, until: state.turn + turns });
}
/** The cheapest unit type this realm can train that can stand near the tile. */
export function summonNear(state: GameState, owner: number, tile: number, turns: number, onTile = false, unit?: string) {
  const p = state.players[owner];
  const types = unit ? [state.content.units[unit]].filter(Boolean) : Object.values(state.content.units).filter(t => t.id !== state.content.settler && canBuildUnit(state, p, t.id)).sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id));
  for (const t of types) {
    const at = freeTileNear(state, tile, { id: -1, owner, domain: t.domain }, 2);
    if (at === undefined || (at === tile && !onTile)) continue;
    const u = spawnUnit(state, owner, t.id, at);
    if (turns) u.expires = state.turn + turns;
    event(state, 'summon', `${t.name} answered ${p.name}'s call${turns ? ` for ${turns} turns` : ''}.`, [owner], at);
    return;
  }
}
export function placeDecoy(state: GameState, owner: number, type: string, tile: number, turns: number) {
  const at = gridOf(state).neighbors(tile).find(t => terrainOk(state, state.content.units[type].domain, t) && !unitAt(state, t) && !cityAt(state, t) && !(state.decoys ?? []).some(d => d.tile === t));
  if (at === undefined) return;
  (state.decoys ??= []).push({ id: -(state.nextId++), owner, type, tile: at, until: state.turn + turns });
}
/** A unit about to die from a lost fight: teleport, sacrifice, split. Returns the fate text, or null if it simply dies. */
export function lastRites(state: GameState, lose: Unit, flags: CombatFlags, prevLose: number): string | null {
  if (flags.teleport.has(lose.id) && !lose.teleported) {
    const from = lose.tile;
    if (teleportHome(state, lose)) { lose.teleported = true; return 'vanished and reappeared in a city'; }
    lose.tile = from;
  }
  const grid = gridOf(state);
  if (flags.sacrifice.has(lose.id)) {
    const friend = grid.neighbors(lose.tile).map(n => unitAt(state, n)).find(o => o && o.owner === lose.owner && o.id !== lose.id);
    if (friend) { addFace(friend.attack, { value: lose.attack[bestIndex(lose.attack)].value }); addFace(friend.defense, { value: lose.defense[bestIndex(lose.defense)].value }); }
  }
  if (flags.split.has(lose.id) && !lose.noSplit) {
    const at = freeTileNear(state, prevLose, lose, 2);
    killUnit(state, lose);
    if (at !== undefined) {
      const id = state.nextId++;
      const weak = (d: Die) => d.map(f => ({ value: Math.max(1, f.value - 1), effect: f.effect }));
      state.units[id] = { ...lose, id, tile: at, attack: weak(lose.attack), defense: weak(lose.defense), shield: 0, carriedBy: undefined, startCarrier: undefined, noSplit: true, general: undefined };
      return 'was destroyed, but a weaker copy split away';
    }
    return null;
  }
  return null;
}
/** Passive 'convert' units of the winner next to the fight tile may turn the loser. */
export function converts(state: GameState, winOwner: number, tile: number): boolean {
  for (const n of [tile, ...gridOf(state).neighbors(tile)]) {
    const o = unitAt(state, n);
    if (!o || o.owner !== winOwner) continue;
    for (const a of passives(state, o, 'convert')) if (a.kind === 'convert' && withRng(state, r => r.chance(a.chance))) return true;
  }
  return false;
}
export function foeOf(ctx: Ctx): number | undefined { return ctx.enemy?.owner ?? ctx.enemyCity?.owner ?? ctx.foe; }
export function applyToCity(state: GameState, c: City, a: Action) {
  const p = state.players[c.owner];
  switch (a.kind) {
    case 'cityRadius': c.radius = Math.min(4, Math.max(1, c.radius + a.amount)); break;
    case 'cityDefense': addFace(c.defense, { value: a.value }); break;
    case 'ponderBoost': addPonder(state, p, p.ponderTopic, a.amount); break;
    case 'produce': if (p.known.some(k => state.content.knowledge[k].unlocks.resource === a.resource)) p.resources[a.resource] = (p.resources[a.resource] ?? 0) + a.amount; break;
    case 'coastalDefense': c.coastalDefense += a.amount; break;
    case 'beckon': beckon(state, c.owner, c.tile, 2); break;
    case 'reveal': if (a.what === 'tiles') revealAround(state, p, c.tile, c.radius + 3); break;
    case 'flood': case 'drain': {
      const want = a.kind === 'flood';
      const grid = gridOf(state);
      const t = grid.neighbors(c.tile).find(n => isWater(state, n) !== want && !unitAt(state, n) && !cityAt(state, n));
      if (t !== undefined) {
        state.terrain[t] = want ? 'water' : 'plains';
        event(state, 'terrain', `Near ${c.name} the ${want ? 'land sank beneath the water' : 'water drained into new plains'}.`, [], t);
      }
      break;
    }
    case 'fog': addFog(state, c.owner, c.tile, a.radius, a.turns); break;
    case 'heal': if (healthOn(state)) { healCity(state, c, a.amount); const u = unitAt(state, c.tile); if (u && u.owner === c.owner) healUnit(state, u, a.amount); } break;
    case 'summon': summonNear(state, c.owner, c.tile, a.turns); break;
    default: break;
  }
}
export function applyToOwner(state: GameState, a: Action, ctx: Ctx) {
  const p = state.players[ctx.player];
  switch (a.kind) {
    case 'produce': if (p.known.some(k => state.content.knowledge[k].unlocks.resource === a.resource)) p.resources[a.resource] = Math.max(0, (p.resources[a.resource] ?? 0) + a.amount); break;
    case 'ponderBoost': addPonder(state, p, p.ponderTopic, a.amount); break;
    case 'rouse': if (monstersOn(state)) {
      const r = (state.roused ??= {});
      r[p.id] = Math.max(r[p.id] ?? 0, state.turn + a.turns);
      event(state, 'roused', `${p.name} roused the monsters: until turn ${r[p.id]} they hunt ${p.name}'s rivals.`, []);
    } break;
    case 'reveal': {
      const tile = ctxTile(state, ctx);
      if (a.what === 'tiles' && tile !== undefined) revealAround(state, p, tile, 4);
      if (a.what === 'faces' && ctx.enemy) revealFaces(p, ctx.enemy);
      break;
    }
    case 'truce': {
      const other = ctx.enemy?.owner ?? ctx.enemyCity?.owner;
      if (other !== undefined && other !== ctx.player && !(p.truces[other] > state.turn) && !((p.truceCooldown[other] ?? 0) > state.turn)) {
        const until = state.turn + a.turns;
        p.truces[other] = until;
        state.players[other].truces[ctx.player] = until;
        p.truceCooldown[other] = until + 12;
        state.players[other].truceCooldown[ctx.player] = until + 12;
        event(state, 'truce', `A truce holds between ${p.name} and ${state.players[other].name} until turn ${until}.`, []);
      }
      break;
    }
    case 'stealThought': {
      const f = foeOf(ctx);
      const fp = f !== undefined && f !== ctx.player ? state.players[f] : undefined;
      const st = fp?.ponderTopic ? fp.ponder[fp.ponderTopic] : undefined;
      if (!fp || !st || !p.ponderTopic) break;
      const take = Math.min(a.amount, st.progress);
      if (take <= 0) break;
      st.progress -= take;
      addPonder(state, p, p.ponderTopic, take);
      event(state, 'thought', `${p.name} took ${take} thought from ${fp.name}.`, [p.id, fp.id]);
      break;
    }
    case 'forget': {
      const f = foeOf(ctx);
      const fp = f !== undefined && f !== ctx.player ? state.players[f] : undefined;
      if (!fp) break;
      const opts = fp.known.filter(k => !state.content.knowledge[k].unlocks.resource);
      if (!opts.length) break;
      const k = withRng(state, rr => rr.pick(opts));
      fp.known = fp.known.filter(x => x !== k);
      const effs = state.content.knowledge[k].unlocks.effects ?? [];
      fp.globalEffects = fp.globalEffects.filter(e => !effs.includes(e));
      (fp.forgotten ??= []).push({ k, until: state.turn + a.turns });
      event(state, 'forget', `${fp.name} forgot ${state.content.knowledge[k].name} until turn ${state.turn + a.turns}.`, [fp.id, p.id]);
      break;
    }
    case 'blight': {
      const f = foeOf(ctx);
      const fp = f !== undefined && f !== ctx.player ? state.players[f] : undefined;
      if (!fp) break;
      let lost = 0;
      for (const r of Object.keys(fp.resources).sort()) { const n = Math.min(a.amount, fp.resources[r]); fp.resources[r] -= n; lost += n; }
      if (lost) event(state, 'blight', `${fp.name}'s stores rot: ${lost} resources lost.`, [p.id, fp.id]);
      break;
    }
    case 'channel': if (spellsOn(state)) p.spellReady = {}; break;
    case 'tribute': {
      const f = foeOf(ctx);
      const fp = f !== undefined && f !== ctx.player ? state.players[f] : undefined;
      if (!fp) break;
      const mine = knownResources(state, p).filter(r => (fp.resources[r] ?? 0) > 0).sort((x, y) => (fp.resources[y] ?? 0) - (fp.resources[x] ?? 0) || x.localeCompare(y));
      if (!mine.length) break;
      const res = mine[0], take = Math.min(a.amount, fp.resources[res]);
      fp.resources[res] -= take; p.resources[res] = (p.resources[res] ?? 0) + take;
      event(state, 'tribute', `${p.name} took ${take} ${state.content.resources[res].name} from ${fp.name}.`, [p.id, fp.id]);
      break;
    }
    case 'prolong': {
      if (!diploOn(state, 'peace')) break;
      for (const [o, until] of Object.entries(p.truces)) {
        const longer = Math.min(until + a.turns, state.turn + PEACE_TURNS[1]); // no peace runs more than 20 turns ahead
        if (until <= state.turn || longer <= until) continue;
        p.truces[Number(o)] = longer; state.players[Number(o)].truces[p.id] = longer;
        p.truceCooldown[Number(o)] = Math.max(p.truceCooldown[Number(o)] ?? 0, longer + PEACE_COOLDOWN);
        state.players[Number(o)].truceCooldown[p.id] = p.truceCooldown[Number(o)];
        event(state, 'peace', `The peace between ${p.name} and ${state.players[Number(o)].name} now lasts until turn ${longer}.`, [p.id, Number(o)]);
      }
      break;
    }
    case 'envoy': {
      const f = foeOf(ctx);
      if (!diploOn(state, 'peace') || f === undefined || f === ctx.player || !atWar(state, p.id, f)) break;
      if ((state.deals ?? []).some(d => d.from === p.id && d.to === f && d.peace)) break;
      addDeal(state, { from: p.id, to: f, peace: a.turns, give: {}, take: {} });
      event(state, 'offer', `${p.name}'s envoy offers ${state.players[f].name} peace for ${a.turns} turns.`, [p.id, f]);
      break;
    }
    case 'barter': {
      if (!diploOn(state, 'trade')) break;
      const known = knownResources(state, p).sort();
      if (known.length < 2) break;
      const rich = [...known].sort((x, y) => (p.resources[y] ?? 0) - (p.resources[x] ?? 0) || x.localeCompare(y))[0];
      const poor = [...known].sort((x, y) => (p.resources[x] ?? 0) - (p.resources[y] ?? 0) || x.localeCompare(y))[0];
      const n = Math.min(a.amount, Math.floor(((p.resources[rich] ?? 0) - (p.resources[poor] ?? 0)) / 2));
      if (rich === poor || n <= 0) break;
      p.resources[rich] -= n; p.resources[poor] = (p.resources[poor] ?? 0) + n;
      event(state, 'barter', `${p.name} bartered ${n} ${state.content.resources[rich].name} for ${n} ${state.content.resources[poor].name}.`, [p.id]);
      break;
    }
    case 'stealLore': {
      const f = foeOf(ctx);
      if (!diploOn(state, 'lore') || f === undefined || f === ctx.player) break;
      const kid = state.players[f].known.filter(k => !p.known.includes(k) && (!strictOrderOn(state) || requirementsKnown(state, p, state.content.knowledge[k]))).sort((x, y) => state.content.knowledge[x].tier - state.content.knowledge[y].tier || x.localeCompare(y))[0];
      if (!kid) break;
      grantKnowledge(state, p, kid, `deal:${f}`);
      event(state, 'stealLore', `${p.name} learned ${state.content.knowledge[kid].name} from ${state.players[f].name}.`, [p.id, f]);
      break;
    }
    case 'hasten': if (seasonsOn(state)) {
      state.seasonShift = (state.seasonShift ?? 0) + a.amount;
      event(state, 'season', `${p.name} hastened the seasons: it is ${currentSeason(state)} now.`, [], undefined, { season: currentSeason(state) });
    } break;
    case 'zeal': if (cultureOn(state)) p.culture = (p.culture ?? 0) + a.amount; break;
    case 'tutor': tutor(state, p, a.stat, a.amount); break;
    case 'sway': if (civicsOn(state)) shiftAxis(state, p, a.axis, a.pole === 0 ? -a.amount : a.amount); break;
    case 'plunder': if (goldOn(state)) p.gold = (p.gold ?? 0) + a.amount; break;
    case 'acclaim': if (winOn(state, 'winScore')) p.acclaim = (p.acclaim ?? 0) + a.amount; break;
    case 'winMatch': if (winOn(state, 'winWonder')) p.triumph ??= ctx.building ? `has raised ${state.content.buildings[ctx.building]?.name ?? 'a winning work'}` : 'has done what wins the match'; break;
    case 'eureka': eureka(state, p, a.tier); break;
    case 'scry': addWatch(state, ctx.player, ctxTile(state, ctx), foeOf(ctx), a.turns); break;
    case 'spoil': {
      const f = foeOf(ctx);
      const fp = f !== undefined && f !== ctx.player ? state.players[f] : undefined;
      if (!fp || !fp.alive) break;
      const until = state.turn + a.turns;
      (fp.foodMods ??= []).push({ amount: -a.amount, until, source: `Spoiled by ${p.name}` });
      event(state, 'spoil', `${p.name} spoiled ${a.amount} of ${fp.name}'s Food until turn ${until}.`, [p.id, fp.id]);
      break;
    }
    case 'predict': p.foresightUntil = Math.max(p.foresightUntil ?? 0, state.turn + a.turns); break;
    case 'inspire': p.ponderMods.push({ amount: state.settings.cityPonderPower, until: state.turn + a.turns, source: 'Inspiration' }); break;
    default: break;
  }
}
export function applyEffect(state: GameState, eff: Effect, ctx: Ctx) {
  const a = eff.action;
  const sub: Ctx = { ...ctx, depth: ctx.depth + 1 };
  if (a.kind === 'ponderPower') {
    // always lands on the owner of the effect, whatever the target
    const p = state.players[ctx.player];
    p.ponderMods.push({ amount: a.amount, until: a.turns > 0 ? state.turn + a.turns : 0, source: eff.name || 'an effect' });
    return;
  }
  if (a.kind === 'harvest') {
    // passive harvest is read live by foodBreakdown; triggered harvest lands on the owner for a while
    if (eff.trigger === 'passive') return;
    const p = state.players[ctx.player];
    (p.foodMods ??= []).push({ amount: a.amount, until: a.turns > 0 ? state.turn + a.turns : 0, source: eff.name || 'a harvest' });
    return;
  }
  switch (eff.target) {
    case 'self':
      if (ctx.unit && state.units[ctx.unit.id]) applyToUnit(state, ctx.unit, a, sub);
      else if (ctx.city) applyToCity(state, ctx.city, a);
      break;
    case 'enemy':
      if (ctx.enemy && state.units[ctx.enemy.id]) applyToUnit(state, ctx.enemy, a, sub);
      break;
    case 'adjacentFriendly': {
      const t = ctxTile(state, ctx);
      if (t === undefined) break;
      for (const n of gridOf(state).neighbors(t)) {
        const u = unitAt(state, n);
        if (u && u.owner === ctx.player) applyToUnit(state, u, a, { ...sub, combat: undefined });
      }
      break;
    }
    case 'unitsOfType':
      for (const u of unitsOf(state, ctx.player)) if (u.type === eff.unitType) applyToUnit(state, u, a, { ...sub, combat: undefined });
      break;
    case 'thisCity': {
      const c = ctx.city ?? (ctx.unit ? cityAt(state, ctx.unit.tile) : undefined);
      if (c && c.owner === ctx.player) applyToCity(state, c, a);
      break;
    }
    case 'allCities':
      for (const c of citiesOf(state, ctx.player)) applyToCity(state, c, a);
      break;
    case 'owner':
      applyToOwner(state, a, sub);
      break;
  }
}
