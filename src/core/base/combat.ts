// The core game: combat. Split from engine.ts; engine.ts re-exports everything.
import { type CombatFlags, checkCondition, dieKind, dieOfKind, fire, newFlags } from '../base/effects';
import { cargoOf, dieMean, event, gridOf, terrainOk, unitAt } from '../base/helpers';
import { seeFace } from '../base/knowledge';
import { bounce, placeOk, pushAway } from '../base/placement';
import { withRng } from '../base/random';
import { converts, lastRites, teleportHome } from '../base/verbs';
import { civDominationOn, conquestOn, destroyCapital, endRealm } from '../base/victory';
import { citiesOf, cityAt, elementPenalty, passives, rollAuraStrength } from '../base/world';
import { acted } from '../mech/battleMods';
import { highGroundHere } from '../mech/highGround';
import { skillReady, spendSkill } from '../mech/mana';
import { creditKill } from '../mech/levels';
import { valorOf } from '../mech/characters';
import { rulerRoll, soulTaken } from '../mech/schoolDynasty';
import { civCombatOn, civDamage, civStrength } from '../mech/civCombat';
import { callAllies } from '../mech/civPacts';
import { civCityBase, civVs, diceVs, rosterOn } from '../mech/civUnits';
import { GENERAL_BONUS, nearGeneral } from '../mech/generals';
import { cityHp, cityMaxHp, healthOn, maxHp, pierceOf, scaleDmg, unitHp, wound } from '../mech/health';
import { baneOf, collectBounty, isMonster, monsterRaid, tames } from '../mech/monsters';
import { gainXp } from '../mech/promotions';
import { razeCity, razeOn } from '../mech/razeCities';
import { breachOf } from '../mech/siege';
import { civiliansOn, guardedBy } from '../mech/civilians';
import { aidOf, escortsOf, supportOn } from '../mech/support';
import { runHooks } from '../rules';
import { fortifyOf } from '../mech/works';
import { type BattleMod, battleMods as sumBattleMods } from '../rules';
import type { City, Die, DieKind, Face, GameState, Unit } from '../types';

export type { BattleMod };
/** The battle modifiers of one side: `role` is what it does in this fight, `at` the tile of its foe (attacking). Each mechanic lends its own (see the hooks at the end). */
export function battleMods(state: GameState, u: Unit, role: 'attack' | 'defense', opts: { at?: number; melee?: boolean; shot?: boolean } = {}): BattleMod {
  return sumBattleMods(state, u, { role, ...opts });
}
export const r1 = (n: number) => Math.round(n * 10) / 10;
/** Dice battles: a roll scaled by its modifiers (to a tenth) */
export function scaleRoll(r: { value: number }, m: BattleMod) { if (m.pct) r.value = r1(r.value * (1 + m.pct)); }
/** what the modifiers were, for the battle report */
export const modText = (who: string, m: BattleMod) => (m.why.length ? ` ${who}: ${m.why.join(', ')}.` : '');
/** a blow's damage from two rolls: whole, and at least 1 */
export const blow = (n: number) => Math.max(1, Math.round(n));
export function cityStrength(state: GameState, c: City, extra = 0): number {
  // Civ 5 roster: as in Civ 5, a city's strength does not fall with its health
  if (rosterOn(state)) return Math.max(0.5, civCityBase(state, c, extra));
  return Math.max(0.5, (dieMean(c.defense) + extra) * (1 - (1 - cityHp(state, c) / cityMaxHp(state, c)) / 3));
}
// ---------------------------------------------------------------- combat

export interface Roll { face: Face; index: number; value: number }
export function rollPair(ra: Roll, rb: Roll) {
  return { faceA: ra.face.value, faceB: rb.face.value, ra: ra.value, rb: rb.value };
}
export function roll(state: GameState, die: Die, penalty = 0): Roll {
  const index = withRng(state, r => r.int(die.length));
  return { face: die[index], index, value: Math.max(0, die[index].value - penalty) };
}
function rollAuraBonus(state: GameState, u: Unit): number {
  const adjacent = gridOf(state).neighbors(u.tile);
  let best = 0;
  for (const ally of Object.values(state.units)) {
    if (ally.owner !== u.owner || ally.id === u.id || ally.carriedBy !== undefined || !adjacent.includes(ally.tile)) continue;
    best = Math.max(best, rollAuraStrength(state, ally.type));
  }
  return best;
}
function unitRoll(state: GameState, u: Unit, die: Die, bonus = rollAuraBonus(state, u)): Roll {
  const r = roll(state, die, elementPenalty(state, u));
  r.value += bonus;
  return r;
}
/** The places of the faces a unit rolls this fight: its die without the lowest `n` faces set aside (trimLowest), never fewer than 2. */
export function fightFaces(die: Die, n = 0): number[] {
  const all = die.map((_, i) => i);
  if (n <= 0) return all;
  const drop = new Set([...all].sort((x, y) => die[x].value - die[y].value || x - y).slice(0, Math.max(0, Math.min(n, die.length - 2))));
  return all.filter(i => !drop.has(i));
}
/** Where it stands now: the faces its own fight-start abilities would set aside in a fight here (a Wild Boar in a forest), and the abilities' names. */
export function trimHere(state: GameState, u: Unit): { faces: number; names: string[] } | undefined {
  if (u.carriedBy !== undefined) return undefined;
  const ctx = { player: u.owner, unit: u, depth: 0 };
  const fx = state.content.units[u.type].effects.map(id => state.content.effects[id])
    .filter(e => e && e.trigger === 'combatStart' && e.target === 'self' && e.chance >= 1 && e.action.kind === 'trimLowest' && e.conditions.every(c => checkCondition(state, ctx, c)));
  const faces = fx.reduce((n, e) => n + (e.action.kind === 'trimLowest' ? e.action.amount : 0), 0);
  return faces > 0 ? { faces, names: [...new Set(fx.map(e => e.name))] } : undefined;
}
const fightDie = (die: Die, u: Unit, flags: CombatFlags): Die => fightFaces(die, flags.trim.get(u.id)).map(i => die[i]);
/** One combatant's roll with this fight's modifiers: swapped dice, set-aside faces, rerolls, exploding top faces. */
export function combatRoll(state: GameState, u: Unit, kind: DieKind, flags: CombatFlags, own?: Die): Roll & { die: DieKind } {
  const d: DieKind = dieKind(state, flags.swapDice.has(u.id) ? (kind === 'attack' ? 'defense' : 'attack') : kind);
  // Hill and Mountain defence: defending on high ground, its weakest face is set aside for this fight (and +1 on a mountain)
  const high = kind === 'defense' ? highGroundHere(state, u) : undefined;
  if (high) flags.trim.set(u.id, (flags.trim.get(u.id) ?? 0) + high.faces);
  // (own: a die of its own for this roll, such as a shooter's Ranged die)
  const full = own ?? dieOfKind(u, d), places = fightFaces(full, flags.trim.get(u.id)), die = places.map(i => full[i]), bonus = rollAuraBonus(state, u);
  let r = unitRoll(state, u, die, bonus);
  const keep = flags.reroll.get(u.id);
  if (keep) { const r2 = unitRoll(state, u, die, bonus); if (keep === 'best' ? r2.value > r.value : r2.value < r.value) r = r2; }
  // passive explode: the top face rolls again and adds
  if (passives(state, u, 'explode').length && r.face.value >= Math.max(...die.map(f => f.value))) r = { ...r, value: r.value + unitRoll(state, u, die, bonus).value };
  if (high?.bonus) r = { ...r, value: r.value + high.bonus };
  // the place of the rolled face on the unit's own die (what the players see)
  return { ...r, index: places[r.index], die: d };
}
/** After face effects: extra rolls and mirrors. */
export function finishRolls(state: GameState, a: Unit, b: Unit, ra: Roll & { die: DieKind }, rb: Roll & { die: DieKind }, flags: CombatFlags) {
  if (flags.extraRoll.has(a.id)) ra.value += unitRoll(state, a, fightDie(dieOfKind(a, ra.die), a, flags)).value;
  if (flags.extraRoll.has(b.id)) rb.value += unitRoll(state, b, fightDie(dieOfKind(b, rb.die), b, flags)).value;
  const ma = flags.mirror.get(a.id), mb = flags.mirror.get(b.id);
  if (ma !== undefined && mb === undefined) ra.value = Math.max(0, rb.value + ma);
  else if (mb !== undefined && ma === undefined) rb.value = Math.max(0, ra.value + mb);
}
/** The tile beyond `tile` as seen from `from`, where u could stand. */
export function tileBeyond(state: GameState, u: Unit, tile: number, from: number): number | undefined {
  const grid = gridOf(state);
  const opts = grid.neighbors(tile).filter(t => t !== from && placeOk(state, u, t) && !(cityAt(state, t) && cityAt(state, t)!.owner !== u.owner));
  // straightest line through: the step that best continues the direction of travel
  const c0 = grid.center(from), c1 = grid.center(tile);
  const along = (t: number) => { const c2 = grid.center(t); return (c2.x - c1.x) * (c1.x - c0.x) + (c2.y - c1.y) * (c1.y - c0.y); };
  opts.sort((x, y) => along(y) - along(x) || x - y);
  return opts[0];
}
/** A unit dies (`by`: the unit that killed it, which gains experience with Unit levels). */
export function killUnit(state: GameState, u: Unit, by?: Unit) {
  if (supportOn(state)) for (const e of escortsOf(state, u)) { e.carriedBy = undefined; e.tile = u.tile; }
  // Civilians stack: the civilian it guarded is left standing alone
  if (civiliansOn(state)) { const g = guardedBy(state, u); if (g) { g.carriedBy = undefined; g.tile = u.tile; } }
  delete state.units[u.id];
  for (const c of cargoOf(state, u)) delete state.units[c.id]; // cargo goes down with its carrier
  if (by) { creditKill(state, by, u); soulTaken(state, by.owner, u); }
}
export type Outcome = 'a' | 'b' | 'tie' | 'escape';
/**
 * Fight between two units. mode 'clash' = both moved in (attack vs attack),
 * 'assault' = b was already there (b defends; ties go to b).
 */
export function unitCombat(state: GameState, a: Unit, b: Unit, mode: 'clash' | 'assault', prevA: number, prevB: number): Outcome {
  const flags = newFlags();
  if (mode === 'assault') callAllies(state, a.owner, b.owner);
  const pa = state.players[a.owner], pb = state.players[b.owner];
  for (const p of [pa, pb]) for (const u of [a, b]) if (!p.seenUnitTypes.includes(u.type)) p.seenUnitTypes.push(u.type);
  // ambush: a unit holding still strikes first at whoever walks in
  if (mode === 'assault' && !b.moved && passives(state, b, 'ambush').length) {
    const sa = unitRoll(state, b, b.attack), sd = unitRoll(state, a, a.defense);
    rulerRoll(state, b, 'attack', sa); rulerRoll(state, a, 'defense', sd);
    diceVs(state, sa, b.type, a.type); diceVs(state, sd, a.type, b.type);
    if (sa.value > sd.value) {
      const who = state.content.units[a.type].name;
      const data = { a: a.id, b: b.id, ...rollPair(sd, sa), out: 'b', mode: 'ambush' };
      if (a.shield > 0) { a.shield--; bounce(state, a, prevA); event(state, 'combat', `${state.content.units[b.type].name} (${pb.name}) ambushed ${who}: ${sa.value} vs ${sd.value}; a ward saved it.`, [a.owner, b.owner], b.tile, data); return 'b'; }
      killUnit(state, a, b);
      event(state, 'combat', `${state.content.units[b.type].name} (${pb.name}) ambushed ${who} (${pa.name}): ${sa.value} vs ${sd.value}. ${who} was destroyed.`, [a.owner, b.owner], b.tile, data);
      return 'b';
    }
  }
  fire(state, 'combatStart', { player: a.owner, unit: a, enemy: b, combat: flags, depth: 0 });
  fire(state, 'combatStart', { player: b.owner, unit: b, enemy: a, combat: flags, depth: 0 });
  if (!state.units[a.id] || !state.units[b.id]) return state.units[a.id] ? 'a' : 'b';
  // swap: the unit holding the tile trades places with an adjacent friend, who fights instead
  if (mode === 'assault' && flags.swap.has(b.id)) {
    const grid = gridOf(state);
    const f = grid.neighbors(b.tile).map(n => unitAt(state, n)).find(o => o && o.owner === b.owner && o.id !== a.id && terrainOk(state, o.domain, b.tile) && terrainOk(state, b.domain, o.tile));
    if (f) { const ft = f.tile; f.tile = b.tile; b.tile = ft; prevB = ft; b = f; fire(state, 'combatStart', { player: b.owner, unit: b, enemy: a, combat: flags, depth: 1 }); }
  }
  // (a unit with no Attack die defends in a clash)
  const bDie: 'attack' | 'defense' = mode === 'clash' && b.attack.length ? 'attack' : 'defense';
  const ra = combatRoll(state, a, 'attack', flags);
  const rb = combatRoll(state, b, bDie, flags);
  seeFace(state, pb, a, ra.die, ra.index); seeFace(state, pa, a, ra.die, ra.index);
  seeFace(state, pa, b, rb.die, rb.index); seeFace(state, pb, b, rb.die, rb.index);
  // face effects
  for (const [u, r, e] of [[a, ra, b], [b, rb, a]] as const) {
    if (r.face.effect) {
      const eff = state.content.effects[r.face.effect];
      if (eff) fire(state, 'faceRolled', { player: u.owner, unit: u, enemy: e, combat: flags, depth: 0 }, [eff]);
    }
  }
  finishRolls(state, a, b, ra, rb, flags);
  ra.value += baneOf(state, a, b) + aidOf(state, a) + valorOf(state, a) + (cityAt(state, b.tile) ? breachOf(state, a) : 0); rb.value += baneOf(state, b, a) + aidOf(state, b) + valorOf(state, b);
  if (mode === 'assault') rb.value += fortifyOf(state, b);
  rulerRoll(state, a, 'attack', ra); rulerRoll(state, b, bDie, rb);
  // battle modifiers (terrain, flanking, fortifying): an attacker stops digging in
  const ma = battleMods(state, a, 'attack', { at: b.tile, melee: true });
  const mb = bDie === 'defense' ? battleMods(state, b, 'defense') : battleMods(state, b, 'attack', { at: a.tile, melee: true });
  acted(state, a); if (mode === 'clash') acted(state, b);
  gainXp(state, a, 5, b); gainXp(state, b, mode === 'clash' ? 5 : 4, a);
  let vs = '';
  if (!civCombatOn(state)) { scaleRoll(ra, ma); scaleRoll(rb, mb); vs = diceVs(state, ra, a.type, b.type) + diceVs(state, rb, b.type, a.type); }
  const mods = modText(state.content.units[a.type].name, ma) + modText(state.content.units[b.type].name, mb) + vs;
  const tile = b.tile;
  let out: Outcome;
  const slips = (u: Unit) => flags.escaped.has(u.id) || flags.pushed.has(u.id) || flags.phase.has(u.id) || flags.flee.has(u.id);
  if (slips(a) || slips(b)) out = 'escape';
  else if (ra.value > rb.value) out = 'a';
  else if (rb.value > ra.value) out = 'b';
  else out = mode === 'assault' ? 'b' : 'tie';

  const names = `${state.content.units[a.type].name} (${pa.name}) vs ${state.content.units[b.type].name} (${pb.name})`;
  const rollText = `${ra.value} vs ${rb.value}${civCombatOn(state) ? '' : mods ? ` (${mods.trim()})` : ''}`;
  const data = { a: a.id, b: b.id, ...rollPair(ra, rb), aType: a.type, bType: b.type, aOwner: a.owner, bOwner: b.owner, mode };

  if (out === 'escape') {
    if (flags.escaped.has(a.id)) bounce(state, a, prevA);
    if (flags.escaped.has(b.id)) bounce(state, b, prevB);
    if (flags.pushed.has(a.id)) { a.tile = prevA; pushAway(state, a, tile); }
    if (flags.pushed.has(b.id)) { b.tile = prevB; pushAway(state, b, tile); }
    // phase: the mover slips past to the tile beyond; a holder just steps aside
    if (flags.phase.has(a.id) && state.units[a.id]) { const t = tileBeyond(state, a, tile, prevA); if (t !== undefined) { a.tile = t; a.carriedBy = undefined; } else bounce(state, a, prevA); }
    if (flags.phase.has(b.id) && state.units[b.id]) bounce(state, b, prevB);
    // flee: vanish to the nearest city
    for (const [u, prev] of [[a, prevA], [b, prevB]] as const) if (flags.flee.has(u.id) && state.units[u.id] && !teleportHome(state, u)) bounce(state, u, prev);
    // if both still share a tile, the mover falls back
    if (state.units[a.id] && state.units[b.id] && a.tile === b.tile) bounce(state, a, prevA);
    event(state, 'combat', `${names}: ${rollText}, one side slipped away.`, [a.owner, b.owner], tile, { ...data, out });
    return out;
  }
  if (out === 'tie') {
    bounce(state, a, prevA); bounce(state, b, prevB);
    if (state.units[a.id] && state.units[b.id] && a.tile === b.tile) bounce(state, b, prevB);
    fire(state, 'combatTie', { player: a.owner, unit: a, enemy: b, depth: 0 });
    fire(state, 'combatTie', { player: b.owner, unit: b, enemy: a, depth: 0 });
    event(state, 'combat', `${names}: ${rollText}, a standoff; both fell back.`, [a.owner, b.owner], tile, { ...data, out });
    return out;
  }
  if (civCombatOn(state)) {
    // strength battles: both sides are hurt, by the ratio of their strengths
    const sA = civStrength(state, a, dieOfKind(a, ra.die), ra) * civVs(state, a.type, b.type) * (1 + ma.pct), sB = civStrength(state, b, dieOfKind(b, rb.die), rb) * civVs(state, b.type, a.type) * (1 + mb.pct);
    const { toDef, toAtt } = civDamage(state, sA, sB);
    const dDef = b.shield > 0 ? 0 : toDef + scaleDmg(state, pierceOf(state, a)), dAtt = a.shield > 0 ? 0 : toAtt + scaleDmg(state, pierceOf(state, b));
    if (b.shield > 0) b.shield -= 1;
    if (a.shield > 0) a.shield -= 1;
    const bDies = unitHp(state, b) - dDef <= 0, aDies = !bDies && unitHp(state, a) - dAtt <= 0;
    const st = `strength ${sA.toFixed(1)} vs ${sB.toFixed(1)}${mods ? ` (${mods.trim()})` : ''}`;
    if (!bDies && !aDies) {
      if (dDef) wound(state, b, dDef);
      if (dAtt) wound(state, a, dAtt);
      bounce(state, a, prevA);
      if (state.units[a.id] && state.units[b.id] && a.tile === b.tile) bounce(state, b, prevB);
      event(state, 'combat', `${names}: ${st}. ${state.content.units[b.type].name} took ${dDef} (${unitHp(state, b)}/${maxHp(state, b)}), ${state.content.units[a.type].name} took ${dAtt} (${unitHp(state, a)}/${maxHp(state, a)}).`, [a.owner, b.owner], tile, { ...data, out: 'tie', dmg: dDef });
      return 'tie';
    }
    if (bDies) { if (dAtt) wound(state, a, Math.min(dAtt, unitHp(state, a) - 1)); out = 'a'; fire(state, 'combatWin', { player: a.owner, unit: a, enemy: b, combat: flags, depth: 0 }); fire(state, 'combatLose', { player: b.owner, unit: b, enemy: a, combat: flags, depth: 0 }); }
    else { if (dDef) wound(state, b, dDef); out = 'b'; fire(state, 'combatWin', { player: b.owner, unit: b, enemy: a, combat: flags, depth: 0 }); fire(state, 'combatLose', { player: a.owner, unit: a, enemy: b, combat: flags, depth: 0 }); }
    if (!state.units[a.id] || !state.units[b.id]) return out;
  } else if (healthOn(state)) {
    // health battles: the attacker's roll minus the defender's is damage; nothing dies until its health runs out
    const atk = mode === 'assault' ? a : (out === 'a' ? a : b), def = atk === a ? b : a;
    const ratk = atk === a ? ra : rb, rdef = atk === a ? rb : ra;
    const dmg = ratk.value <= rdef.value ? 0 : blow(ratk.value - rdef.value + pierceOf(state, atk));
    if (dmg <= 0) {
      bounce(state, a, prevA);
      if (state.units[a.id] && state.units[b.id] && a.tile === b.tile) bounce(state, b, prevB);
      event(state, 'combat', `${names}: ${rollText}. The blow glanced off.`, [a.owner, b.owner], tile, { ...data, out: 'tie', dmg: 0 });
      return 'tie';
    }
    const deadly = def.shield > 0 ? false : unitHp(state, def) - dmg <= 0;
    fire(state, 'combatWin', { player: atk.owner, unit: atk, enemy: def, combat: flags, depth: 0 });
    fire(state, 'combatLose', { player: def.owner, unit: def, enemy: atk, combat: flags, depth: 0 });
    if (!deadly) {
      const warded = def.shield > 0;
      if (warded) def.shield -= 1; else wound(state, def, dmg);
      bounce(state, a, prevA);
      if (state.units[a.id] && state.units[b.id] && a.tile === b.tile) bounce(state, b, prevB);
      const what = warded ? 'a ward took the blow' : `${state.content.units[def.type].name} took ${dmg} damage (${unitHp(state, def)}/${maxHp(state, def)} health left)`;
      event(state, 'combat', `${names}: ${rollText}. ${what}.`, [a.owner, b.owner], tile, { ...data, out: atk === a ? 'a' : 'b', dmg: warded ? 0 : dmg });
      return 'tie';
    }
    out = atk === a ? 'a' : 'b';
  }
  const [win, lose, prevLose] = out === 'a' ? [a, b, prevB] : [b, a, prevA];
  if (!healthOn(state)) {
  fire(state, 'combatWin', { player: win.owner, unit: win, enemy: lose, combat: flags, depth: 0 });
  fire(state, 'combatLose', { player: lose.owner, unit: lose, enemy: win, combat: flags, depth: 0 });
  }
  win.tile = tile;
  let fate = 'was destroyed';
  if (lose.shield > 0) {
    lose.shield -= 1;
    lose.tile = prevLose; bounce(state, lose, prevLose);
    fate = 'was spared by a ward and fell back';
  } else if (flags.capture.has(win.id) || converts(state, win.owner, tile) || tames(state, win, lose)) {
    for (const c of cargoOf(state, lose)) delete state.units[c.id];
    const tamed = isMonster(state, lose) && !flags.capture.has(win.id);
    lose.owner = win.owner;
    delete lose.general; // a general never changes sides
    lose.tile = prevLose; bounce(state, lose, prevLose);
    fate = flags.capture.has(win.id) ? 'was captured' : tamed ? 'was tamed and joined the victors' : 'was won over and joined the victors';
  } else {
    const rites = lastRites(state, lose, flags, prevLose);
    if (rites) fate = rites;
    else killUnit(state, lose, win);
  }
  if (state.units[lose.id] && lose.tile === win.tile) killUnit(state, lose, win);
  event(state, 'combat', `${names}: ${rollText}. ${state.content.units[lose.type].name} ${fate}.`, [a.owner, b.owner], tile, { ...data, out });
  if (isMonster(state, lose) && !state.units[lose.id] && !isMonster(state, win)) collectBounty(state, win);
  return out;
}
/**
 * A strike across the shoreline: a water unit against a unit on adjacent land, or a land unit with
 * the ability against a unit on adjacent water. Neither side moves; attack vs defense, ties to the defender.
 */
export function strike(state: GameState, a: Unit, b: Unit) {
  callAllies(state, a.owner, b.owner);
  const pa = state.players[a.owner], pb = state.players[b.owner];
  for (const p of [pa, pb]) for (const u of [a, b]) if (!p.seenUnitTypes.includes(u.type)) p.seenUnitTypes.push(u.type);
  const flags = newFlags();
  fire(state, 'combatStart', { player: a.owner, unit: a, enemy: b, combat: flags, depth: 0 });
  fire(state, 'combatStart', { player: b.owner, unit: b, enemy: a, combat: flags, depth: 0 });
  if (!state.units[a.id] || !state.units[b.id]) return;
  const ra = combatRoll(state, a, 'attack', flags);
  const rb = combatRoll(state, b, 'defense', flags);
  seeFace(state, pb, a, ra.die, ra.index); seeFace(state, pa, a, ra.die, ra.index);
  seeFace(state, pa, b, rb.die, rb.index); seeFace(state, pb, b, rb.die, rb.index);
  for (const [u, r, e] of [[a, ra, b], [b, rb, a]] as const) {
    if (r.face.effect) {
      const eff = state.content.effects[r.face.effect];
      if (eff) fire(state, 'faceRolled', { player: u.owner, unit: u, enemy: e, combat: flags, depth: 0 }, [eff]);
    }
  }
  const names = `${state.content.units[a.type].name} (${pa.name}) struck ${state.content.units[b.type].name} (${pb.name})`;
  finishRolls(state, a, b, ra, rb, flags);
  rb.value += fortifyOf(state, b) + aidOf(state, b) + valorOf(state, b);
  rulerRoll(state, a, 'attack', ra); rulerRoll(state, b, 'defense', rb);
  const ma = battleMods(state, a, 'attack', { at: b.tile }), mb = battleMods(state, b, 'defense');
  acted(state, a);
  gainXp(state, a, 5, b); gainXp(state, b, 4, a);
  let vs = '';
  if (!civCombatOn(state)) { scaleRoll(ra, ma); scaleRoll(rb, mb); vs = diceVs(state, ra, a.type, b.type) + diceVs(state, rb, b.type, a.type); }
  const mods = modText(state.content.units[a.type].name, ma) + modText(state.content.units[b.type].name, mb) + vs, mt = mods ? ` (${mods.trim()})` : '';
  const data = { a: a.id, b: b.id, ...rollPair(ra, rb), aType: a.type, bType: b.type, aOwner: a.owner, bOwner: b.owner, mode: 'strike' };
  if (flags.escaped.size || flags.pushed.size || flags.phase.size || flags.flee.size) {
    for (const u of [a, b]) if (flags.flee.has(u.id) && state.units[u.id]) teleportHome(state, u);
    event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}, the target slipped away.`, [a.owner, b.owner], b.tile, { ...data, out: 'escape' });
    return;
  }
  if (civCombatOn(state)) {
    const sA = civStrength(state, a, a.attack, ra) * civVs(state, a.type, b.type) * (1 + ma.pct), sB = civStrength(state, b, dieOfKind(b, rb.die), rb) * civVs(state, b.type, a.type) * (1 + mb.pct);
    const { toDef, toAtt } = civDamage(state, sA, sB);
    if (b.shield > 0) { b.shield -= 1; event(state, 'combat', `${names}: a ward took the blow.`, [a.owner, b.owner], b.tile, { ...data, out: 'a', dmg: 0 }); return; }
    const dDef = toDef + scaleDmg(state, pierceOf(state, a));
    if (unitHp(state, b) - dDef > 0) {
      wound(state, b, dDef); if (a.shield > 0) a.shield -= 1; else if (unitHp(state, a) - toAtt > 0) wound(state, a, toAtt); else wound(state, a, unitHp(state, a) - 1);
      event(state, 'combat', `${names}: strength ${sA.toFixed(1)} vs ${sB.toFixed(1)}${mt}. ${state.content.units[b.type].name} took ${dDef} (${unitHp(state, b)}/${maxHp(state, b)}).`, [a.owner, b.owner], b.tile, { ...data, out: 'a', dmg: dDef });
      return;
    }
    fire(state, 'combatWin', { player: a.owner, unit: a, enemy: b, combat: flags, depth: 0 });
    fire(state, 'combatLose', { player: b.owner, unit: b, enemy: a, combat: flags, depth: 0 });
    if (!state.units[b.id]) return;
    const rites = lastRites(state, b, flags, b.tile);
    if (!rites) killUnit(state, b, a);
    event(state, 'combat', `${names}: strength ${sA.toFixed(1)} vs ${sB.toFixed(1)}${mt}. ${state.content.units[b.type].name} ${rites ?? 'was destroyed'}.`, [a.owner, b.owner], b.tile, { ...data, out: 'a', dmg: dDef });
    return;
  }
  const aWins = ra.value > rb.value;
  if (healthOn(state)) {
    if (!aWins) { event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}. The blow glanced off.`, [a.owner, b.owner], b.tile, { ...data, out: 'tie', dmg: 0 }); return; }
    const dmg = blow(ra.value - rb.value + pierceOf(state, a));
    fire(state, 'combatWin', { player: a.owner, unit: a, enemy: b, combat: flags, depth: 0 });
    fire(state, 'combatLose', { player: b.owner, unit: b, enemy: a, combat: flags, depth: 0 });
    if (!state.units[b.id]) return;
    if (b.shield > 0) { b.shield -= 1; event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}; a ward took the blow.`, [a.owner, b.owner], b.tile, { ...data, out: 'a', dmg: 0 }); return; }
    if (!wound(state, b, dmg)) { event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}. ${state.content.units[b.type].name} took ${dmg} damage (${unitHp(state, b)}/${maxHp(state, b)} health left).`, [a.owner, b.owner], b.tile, { ...data, out: 'a', dmg }); return; }
    const rites = lastRites(state, b, flags, b.tile);
    if (!rites) killUnit(state, b, a);
    event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}. ${state.content.units[b.type].name} ${rites ?? 'was destroyed'}.`, [a.owner, b.owner], b.tile, { ...data, out: 'a', dmg });
    return;
  }
  const [win, lose] = aWins ? [a, b] : [b, a];
  fire(state, 'combatWin', { player: win.owner, unit: win, enemy: lose, combat: flags, depth: 0 });
  fire(state, 'combatLose', { player: lose.owner, unit: lose, enemy: win, combat: flags, depth: 0 });
  let fate = 'was destroyed';
  if (!state.units[lose.id]) fate = 'is gone';
  else if (lose.shield > 0) { lose.shield -= 1; fate = 'was spared by a ward'; }
  else { const rites = lastRites(state, lose, flags, lose.tile); if (rites) fate = rites; else killUnit(state, lose, win); }
  event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}. ${state.content.units[lose.type].name} ${fate}.`, [a.owner, b.owner], b.tile, { ...data, out: aWins ? 'a' : 'b' });
}
/**
 * Ranged attacks: a unit (its Attack die) or a city with walls (its wall die) shoots at a foe's unit or city a
 * few tiles away. The target rolls its Defense (a city its walls); the shooter wins only above it. The target never
 * strikes back: a miss costs the shooter nothing. A hit wounds (health battles) or destroys a unit, and wears
 * down a city (health) or cracks a wall face; a shot never takes a city.
 */
/** Holy, Death and Nature: a shooter with a Ranged die of its own rolls it to shoot (the others roll their Attack die). */
export function shotDie(state: GameState, u: Unit): Die | undefined {
  const die = state.content.units[u.type]?.shot, up = (u.wards ?? []).reduce((s, w) => s + (w.die ? 0 : w.amount), 0);
  return die && up ? die.map(f => ({ ...f, value: Math.max(0, f.value + up) })) : die;
}
export function rangedShot(state: GameState, pid: number, tile: number, shooter?: Unit, fromCity?: City) {
  const pa = state.players[pid];
  // Mana: a shooter whose shot costs mana needs it, and spends it on the shot
  if (shooter) { if (!skillReady(state, shooter, 'ranged')) return; spendSkill(state, shooter, 'ranged'); }
  const who = shooter ? `${state.content.units[shooter.type].name} (${pa.name})` : `${fromCity!.name} (${pa.name})`;
  const target = unitAt(state, tile), city = cityAt(state, tile);
  if (target || city) callAllies(state, pid, (target ?? city)!.owner);
  if (target) {
    const pb = state.players[target.owner];
    for (const p of [pa, pb]) for (const u of [shooter, target]) if (u && !p.seenUnitTypes.includes(u.type)) p.seenUnitTypes.push(u.type);
    const flags = newFlags();
    let ra: Roll & { die?: DieKind };
    if (shooter) {
      fire(state, 'combatStart', { player: pid, unit: shooter, enemy: target, combat: flags, depth: 0 });
      if (!state.units[shooter.id] || !state.units[target.id]) return;
      const shot = shotDie(state, shooter);
      ra = combatRoll(state, shooter, 'attack', flags, shot);
      if (!shot) { seeFace(state, pb, shooter, 'attack', ra.index); seeFace(state, pa, shooter, 'attack', ra.index); }
    } else ra = roll(state, fromCity!.defense);
    const rb = combatRoll(state, target, 'defense', flags);
    seeFace(state, pa, target, rb.die, rb.index); seeFace(state, pb, target, rb.die, rb.index);
    rb.value += fortifyOf(state, target) + aidOf(state, target) + valorOf(state, target);
    if (shooter) rulerRoll(state, shooter, 'attack', ra);
    rulerRoll(state, target, 'defense', rb);
    const ma: BattleMod = shooter ? battleMods(state, shooter, 'attack', { at: tile, shot: true }) : { pct: 0, why: [] }, mb = battleMods(state, target, 'defense', { shot: true });
    if (shooter) acted(state, shooter);
    gainXp(state, shooter, 2, target); gainXp(state, target, 2, shooter);
    let vs = '';
    if (!civCombatOn(state)) { scaleRoll(ra, ma); scaleRoll(rb, mb); if (shooter) vs = diceVs(state, ra, shooter.type, target.type) + diceVs(state, rb, target.type, shooter.type); }
    const mods = (shooter ? modText(state.content.units[shooter.type].name, ma) : '') + modText(state.content.units[target.type].name, mb) + vs, mt = mods ? ` (${mods.trim()})` : '';
    if (shooter && city) ra.value += breachOf(state, shooter);
    const names = `${who} shot at ${state.content.units[target.type].name} (${pb.name})`;
    const data = { ...(shooter ? { a: shooter.id, aType: shooter.type } : { city: fromCity!.id, fromCity: fromCity!.id }), b: target.id, ...rollPair(ra, rb), bType: target.type, aOwner: pid, bOwner: target.owner, mode: 'shot' };
    if (civCombatOn(state)) {
      // a shot always lands; its damage comes from the strengths, and nothing answers it
      const sA = (shooter ? civStrength(state, shooter, shooter.attack, ra) * civVs(state, shooter.type, target.type) : cityStrength(state, fromCity!)) * (1 + ma.pct), sB = civStrength(state, target, dieOfKind(target, rb.die ?? 'defense'), rb) * (shooter ? civVs(state, target.type, shooter.type) : 1) * (1 + mb.pct);
      const dmg = civDamage(state, sA, sB).toDef + (shooter ? scaleDmg(state, pierceOf(state, shooter)) : 0);
      if (target.shield > 0) { target.shield -= 1; event(state, 'combat', `${names}: a ward took the blow.`, [pid, target.owner], tile, { ...data, out: 'a', dmg: 0 }); return; }
      if (!wound(state, target, dmg)) { event(state, 'combat', `${names}: strength ${sA.toFixed(1)} vs ${sB.toFixed(1)}${mt}. ${state.content.units[target.type].name} took ${dmg} (${unitHp(state, target)}/${maxHp(state, target)}).`, [pid, target.owner], tile, { ...data, out: 'a', dmg }); return; }
      if (shooter) fire(state, 'combatWin', { player: pid, unit: shooter, enemy: target, combat: flags, depth: 0 });
      if (!state.units[target.id]) return;
      const rites = lastRites(state, target, flags, tile);
      if (!rites) killUnit(state, target, shooter);
      event(state, 'combat', `${names}: strength ${sA.toFixed(1)} vs ${sB.toFixed(1)}${mt}. ${state.content.units[target.type].name} ${rites ?? 'was destroyed'}.`, [pid, target.owner], tile, { ...data, out: 'a', dmg });
      if (shooter && isMonster(state, target) && !state.units[target.id]) collectBounty(state, shooter);
      return;
    }
    if (ra.value <= rb.value) { event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}. A miss.`, [pid, target.owner], tile, { ...data, out: 'miss' }); return; }
    if (shooter) fire(state, 'combatWin', { player: pid, unit: shooter, enemy: target, combat: flags, depth: 0 });
    if (!state.units[target.id]) return;
    if (target.shield > 0) { target.shield -= 1; event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}; a ward took the blow.`, [pid, target.owner], tile, { ...data, out: 'a', dmg: 0 }); return; }
    if (healthOn(state)) {
      const dmg = blow(ra.value - rb.value + (shooter ? pierceOf(state, shooter) : 0));
      if (!wound(state, target, dmg)) { event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}. ${state.content.units[target.type].name} took ${dmg} damage (${unitHp(state, target)}/${maxHp(state, target)} health left).`, [pid, target.owner], tile, { ...data, out: 'a', dmg }); return; }
    }
    const rites = lastRites(state, target, flags, tile);
    if (!rites) { killUnit(state, target, shooter); if (!shooter) soulTaken(state, pid, target); }
    event(state, 'combat', `${names}: ${ra.value} vs ${rb.value}${mt}. ${state.content.units[target.type].name} ${rites ?? 'was destroyed'}.`, [pid, target.owner], tile, { ...data, out: 'a' });
    if (shooter && isMonster(state, target) && !state.units[target.id]) collectBounty(state, shooter);
    return;
  }
  if (!city) return;
  if (shooter) acted(state, shooter);
  gainXp(state, shooter, 2);
  const pd = state.players[city.owner];
  const ra = shooter ? unitRoll(state, shooter, shotDie(state, shooter) ?? shooter.attack) : roll(state, fromCity!.defense);
  if (shooter) { ra.value += breachOf(state, shooter); rulerRoll(state, shooter, 'attack', ra); }
  const vs = shooter && !civCombatOn(state) ? diceVs(state, ra, shooter.type, 'city') : '';
  const rd = roll(state, city.defense);
  const shot = { city: city.id, ...(shooter ? { a: shooter.id } : { fromCity: fromCity!.id }), ...rollPair(ra, rd), shot: true };
  if (shooter) { if (!shotDie(state, shooter)) seeFace(state, pd, shooter, 'attack', ra.index); if (!pd.seenUnitTypes.includes(shooter.type)) pd.seenUnitTypes.push(shooter.type); }
  if (civCombatOn(state)) {
    const sA = shooter ? civStrength(state, shooter, shooter.attack, ra) * civVs(state, shooter.type, 'city') : cityStrength(state, fromCity!), dmg = civDamage(state, sA, cityStrength(state, city)).toDef;
    city.hp = Math.max(1, cityHp(state, city) - dmg);
    event(state, 'siege', `${who} shot at ${city.name}: strength ${sA.toFixed(1)} vs ${cityStrength(state, city).toFixed(1)}. ${city.name} took ${dmg} (${cityHp(state, city)}/${cityMaxHp(state, city)}).`, [pid, city.owner], tile, { ...shot, win: true, dmg });
    return;
  }
  const text = `${who} shot at ${city.name}: ${ra.value} vs ${rd.value}${vs ? ` (${vs.trim()})` : ''}.`;
  if (ra.value <= rd.value) { event(state, 'siege', `${text} The walls held.`, [pid, city.owner], tile, { ...shot, win: false }); return; }
  if (healthOn(state)) {
    const dmg = ra.value - rd.value + (shooter ? pierceOf(state, shooter) : 0);
    city.hp = Math.max(1, cityHp(state, city) - dmg); // a shot wears a city down, never takes it
    event(state, 'siege', `${text} ${city.name} took ${dmg} damage (${cityHp(state, city)}/${cityMaxHp(state, city)}).`, [pid, city.owner], tile, { ...shot, win: true, dmg });
    return;
  }
  let cracked = false;
  if (city.defense.length > 3) {
    let hi = 0;
    for (let i = 1; i < city.defense.length; i++) if (city.defense[i].value > city.defense[hi].value) hi = i;
    city.defense.splice(hi, 1); cracked = true;
  }
  event(state, 'siege', `${text} ${cracked ? 'A wall face crumbled.' : 'The walls are already at their weakest.'}`, [pid, city.owner], tile, { ...shot, win: true });
}
/** A water unit bombards a coastal city: it can crack walls, never take the city. */
export function bombardCity(state: GameState, u: Unit, city: City) {
  callAllies(state, u.owner, city.owner);
  const pa = state.players[u.owner], pd = state.players[city.owner];
  const bonus = rollAuraBonus(state, u), ra = unitRoll(state, u, u.attack, bonus);
  rulerRoll(state, u, 'attack', ra);
  const vs = civCombatOn(state) ? '' : diceVs(state, ra, u.type, 'city');
  const rd = roll(state, city.defense);
  const dv = rd.value + city.coastalDefense;
  const bombard = { city: city.id, a: u.id, ...rollPair(ra, rd), rb: dv, bombard: true };
  seeFace(state, pd, u, 'attack', ra.index);
  if (!pd.seenUnitTypes.includes(u.type)) pd.seenUnitTypes.push(u.type);
  if (civCombatOn(state)) {
    const sA = Math.max(0.5, dieMean(u.attack) - elementPenalty(state, u) + bonus) * civVs(state, u.type, 'city'), sD = cityStrength(state, city, city.coastalDefense), dmg = civDamage(state, sA, sD).toDef;
    city.hp = Math.max(1, cityHp(state, city) - dmg);
    event(state, 'siege', `${state.content.units[u.type].name} (${pa.name}) bombarded ${city.name}: strength ${sA.toFixed(1)} vs ${sD.toFixed(1)}. ${city.name} took ${dmg} (${cityHp(state, city)}/${cityMaxHp(state, city)}).`, [u.owner, city.owner], city.tile, { ...bombard, win: true, dmg });
    return;
  }
  const text = `${state.content.units[u.type].name} (${pa.name}) bombarded ${city.name}: ${ra.value} vs ${dv}${vs ? ` (${vs.trim()})` : ''}.`;
  if (healthOn(state)) {
    const dmg = Math.max(0, ra.value - dv + pierceOf(state, u));
    if (dmg > 0) city.hp = Math.max(1, cityHp(state, city) - dmg); // ships wear a city down, never take it
    event(state, 'siege', `${text} ${dmg ? `${city.name} took ${dmg} damage (${cityHp(state, city)}/${cityMaxHp(state, city)}).` : 'The walls held.'}`, [u.owner, city.owner], city.tile, { ...bombard, win: dmg > 0, dmg });
    return;
  }
  if (ra.value > dv) {
    let cracked = false;
    if (city.defense.length > 3) {
      let hi = 0;
      for (let i = 1; i < city.defense.length; i++) if (city.defense[i].value > city.defense[hi].value) hi = i;
      city.defense.splice(hi, 1);
      cracked = true;
    }
    event(state, 'siege', `${text} ${cracked ? 'A wall face crumbled.' : 'The walls are already at their weakest.'}`, [u.owner, city.owner], city.tile, { ...bombard, win: true });
  } else {
    if (u.shield > 0) u.shield--; else { killUnit(state, u); soulTaken(state, city.owner, u); }
    event(state, 'siege', `${text} The shore guns answered.`, [u.owner, city.owner], city.tile, { ...bombard, win: false });
  }
}
export function cityAssault(state: GameState, u: Unit, city: City, prev: number): boolean {
  if (isMonster(state, u)) { monsterRaid(state, u, city, prev); return false; }
  acted(state, u);
  gainXp(state, u, 5);
  callAllies(state, u.owner, city.owner);
  const pa = state.players[u.owner], pd = state.players[city.owner];
  const bonus = rollAuraBonus(state, u), ra = unitRoll(state, u, u.attack, bonus);
  rulerRoll(state, u, 'attack', ra);
  ra.value += breachOf(state, u);
  // Great Generals: a general nearby helps an assault too
  const gm = nearGeneral(state, u) ? GENERAL_BONUS : 0;
  if (gm && !civCombatOn(state)) ra.value = r1(ra.value * (1 + gm));
  const vs = civCombatOn(state) ? '' : diceVs(state, ra, u.type, 'city');
  const rd = roll(state, city.defense);
  seeFace(state, pd, u, 'attack', ra.index);
  if (!pd.seenUnitTypes.includes(u.type)) pd.seenUnitTypes.push(u.type);
  const win = ra.value > rd.value; // ties go to the defender
  const siege = { city: city.id, a: u.id, ...rollPair(ra, rd) };
  let text = `${state.content.units[u.type].name} (${pa.name}) assaulted ${city.name}: ${ra.value} vs ${rd.value}${vs ? ` (${vs.trim()})` : ''}.`;
  if (civCombatOn(state)) {
    // a melee assault: the city and the attacker both take damage; at no health left the city falls
    const sA = Math.max(0.5, (dieMean(u.attack) - elementPenalty(state, u) + breachOf(state, u) + bonus) * (1 - (1 - unitHp(state, u) / maxHp(state, u)) / 3)) * civVs(state, u.type, 'city') * (1 + gm), sD = cityStrength(state, city);
    const { toDef, toAtt } = civDamage(state, sA, sD);
    const tx = `${state.content.units[u.type].name} (${pa.name}) assaulted ${city.name}: strength ${sA.toFixed(1)} vs ${sD.toFixed(1)}.`;
    if (cityHp(state, city) - toDef > 0) {
      city.hp = cityHp(state, city) - toDef;
      const dies = u.shield > 0 ? (u.shield--, false) : wound(state, u, toAtt);
      if (dies) killUnit(state, u); else bounce(state, u, prev);
      event(state, 'siege', `${tx} ${city.name} took ${toDef} (${cityHp(state, city)}/${cityMaxHp(state, city)})${dies ? `; the ${state.content.units[u.type].name} fell` : `; the ${state.content.units[u.type].name} took ${toAtt}`}.`, [u.owner, city.owner], city.tile, { ...siege, win: false, dmg: toDef });
      return false;
    }
    city.hp = Math.ceil(cityMaxHp(state, city) / 2);
    text = tx;
  } else if (healthOn(state)) {
    const dmg = win ? blow(ra.value - rd.value + pierceOf(state, u)) : 0;
    if (cityHp(state, city) - dmg > 0) {
      if (dmg) city.hp = cityHp(state, city) - dmg;
      bounce(state, u, prev);
      event(state, 'siege', `${text} ${dmg ? `${city.name} took ${dmg} damage (${cityHp(state, city)}/${cityMaxHp(state, city)}).` : 'The walls held.'}`, [u.owner, city.owner], city.tile, { ...siege, win: false, dmg });
      return false;
    }
    city.hp = Math.ceil(cityMaxHp(state, city) / 2); // a taken city starts half mended
  } else if (!win) {
    if (u.shield > 0) { u.shield--; bounce(state, u, prev); } else { killUnit(state, u); soulTaken(state, city.owner, u); }
    event(state, 'siege', `${text} The walls held.`, [u.owner, city.owner], city.tile, { ...siege, win: false });
    return false;
  }
  u.tile = city.tile;
  runHooks(state, 'cityTaken', city, pd.id, u.owner);
  if (razeOn(state)) {
    // Taken cities are destroyed: the city burns; a fallen capital (with Conquest) still ends its realm
    const fallen = city.capital && conquestOn(state) && !civDominationOn(state);
    fire(state, 'cityCaptured', { player: u.owner, unit: u, city, foe: pd.id, depth: 0 });
    razeCity(state, city);
    if (fallen) {
      endRealm(state, pd.id, u.owner);
      event(state, 'siege', `${text} The capital was razed. ${pd.name} is no more, and its cities lie in ruins.`, [], city.tile, { ...siege, win: true, capital: true, razed: true });
    } else {
      let moved = '';
      if (city.capital) { const next = citiesOf(state, pd.id).sort((a, b) => a.id - b.id)[0]; if (next) { next.capital = true; moved = ` ${pd.name}'s capital moves to ${next.name}.`; } }
      event(state, 'siege', `${text} ${city.name} was razed to the ground.${moved}`, city.capital ? [] : [u.owner, pd.id], city.tile, { ...siege, win: true, razed: true });
    }
    return true;
  }
  if (city.capital && (!conquestOn(state) || civDominationOn(state))) {
    // without Conquest (or with Civ 5 domination), a fallen capital is just a city: the realm's capital moves to its oldest remaining city
    city.capital = false;
    captureCity(state, city, u.owner);
    const next = citiesOf(state, pd.id).sort((a, b) => a.id - b.id)[0];
    if (next) next.capital = true;
    event(state, 'siege', `${text} ${city.name} was captured.${next ? ` ${pd.name}'s capital moves to ${next.name}.` : ''}`, [], city.tile, { ...siege, win: true });
    fire(state, 'cityCaptured', { player: u.owner, unit: u, city, foe: pd.id, depth: 0 });
  } else if (city.capital) {
    destroyCapital(state, city, u.owner);
    event(state, 'siege', `${text} The capital fell. ${pd.name} is no more.`, [], city.tile, { ...siege, win: true, capital: true });
  } else {
    captureCity(state, city, u.owner);
    event(state, 'siege', `${text} ${city.name} was captured.`, [u.owner, pd.id], city.tile, { ...siege, win: true });
    fire(state, 'cityCaptured', { player: u.owner, unit: u, city, foe: pd.id, depth: 0 });
  }
  return true;
}
export function captureCity(state: GameState, city: City, to: number) {
  city.owner = to;
  if (city.size !== undefined) { city.size = Math.max(1, city.size - 1); city.growth = 0; }
  city.build = null;
  delete city.nextBuild;
  delete city.buildQueue;
  delete city.queuedOnce;
  city.progress = 0;
  city.stalled = undefined;
}
