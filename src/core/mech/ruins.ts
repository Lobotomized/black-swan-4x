// A mechanic: ruins. Split from engine.ts; engine.ts re-exports everything.
import { killUnit } from '../base/combat';
import { FOOD_PASSIVE, dieKind, dieOfKind, onePowerOn, syncPower } from '../base/effects';
import { event, gridOf, mechanicOn, terrainOk, unitAt } from '../base/helpers';
import { revealAround } from '../base/knowledge';
import { spawnUnit } from '../base/naming';
import { canBuildUnit, knownResources } from '../base/pondering';
import { baseKnown, centreHolder, civDominationOn, congressOpen, conquestOn, crownsOf, cultureTarget, eliminate, friendsOf, landShare, scienceTarget, scoreOf, stockOf, vset, winOn } from '../base/victory';
import { citiesOf, cityAt, passives, territory, unitsOf } from '../base/world';
import { alive } from '../mech/characters';
import { minorsOf } from '../mech/cityStates';
import { foodOn, foodSpare } from '../mech/food';
import { cultureOn } from '../mech/lanes';
import { monstersOn } from '../mech/monsters';
import { majorRealms, swayedRealms } from '../mech/religion';
import { victoryWonder, victoryWonderCity } from '../mech/winWonder';
import { Rng } from '../rng';
import type { Domain, GameState, Unit, UnitTypeDef } from '../types';

// ---------------------------------------------------------------- Ruins (optional)
// One-time sites. The first unit to enter one searches it: most give a reward, some spring a trap.
// What a ruin holds is rolled from its own seed when it is entered, so it never shifts any other roll.
export const ruinsOn = (state: GameState) => mechanicOn(state, 'ruins');
/** Does this unit spring no traps (its own trait, or a realm-wide one)? */
export function delves(state: GameState, u: Unit): boolean {
  return passives(state, u.type, 'delve').length > 0 || FOOD_PASSIVE(state, state.players[u.owner]?.globalEffects ?? [], 'delve').length > 0;
}
export const RUIN_TRAP_CHANCE = 0.3;
export function exploreRuin(state: GameState, u: Unit, tile: number) {
  const at = state.ruins?.indexOf(tile) ?? -1;
  if (at < 0) return;
  state.ruins!.splice(at, 1);
  const p = state.players[u.owner];
  const rng = Rng.derive(state.seed, `ruin${tile}`);
  const who = `${p.name}'s ${state.content.units[u.type].name}`;
  const safe = delves(state, u);
  const more = safe ? 2 : 1;
  const grid = gridOf(state);
  let text = '';
  if (!safe && rng.chance(RUIN_TRAP_CHANCE)) {
    const traps = ['collapse', 'collapse', 'curse', 'curse', 'lost', ...(monstersOn(state) ? ['beast', 'beast'] : [])];
    const t = rng.pick(traps);
    if (t === 'collapse') {
      const dd = dieOfKind(u, dieKind(state, 'defense'));
      const i = dd.reduce((b, f, j) => (f.value > dd[b].value ? j : b), 0);
      if (dd[i].value > 1) dd[i].value--;
      syncPower(state, u);
      text = `${who} set off a collapse in the ruins: its best ${onePowerOn(state) ? 'Power' : 'defense'} face drops by 1.`;
    } else if (t === 'curse') {
      p.ponderMods.push({ amount: -2, until: state.turn + 5, source: 'A curse from the ruins' });
      text = `${who} woke a curse in the ruins: ${p.name} has 2 less ponder power for 5 turns.`;
    } else if (t === 'beast') {
      const m = spawnMonster(state, { tile, domain: 'land' }, rng);
      text = m ? `${who} woke a beast in the ruins: a ${state.content.units[m.type].name} stands beside it.` : `${who} found the ruins empty.`;
    } else {
      killUnit(state, u);
      text = `${who} was lost in the ruins.`;
    }
    event(state, 'ruin', text, [p.id], tile, { trap: true });
    return;
  }
  const res = knownResources(state, p);
  const recruit = Object.values(state.content.units).filter(d => !d.monster && !d.canFound && !d.canWork && d.domain !== 'water' && canBuildUnit(state, p, d.id)).sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id))[0];
  const spot = grid.neighbors(tile).find(t => terrainOk(state, 'land', t) && !unitAt(state, t) && !cityAt(state, t));
  const gifts = ['lore', 'lore', 'relic', 'maps', ...(res.length ? ['cache', 'cache'] : []), ...(recruit && spot !== undefined ? ['recruits'] : []), ...(cultureOn(state) ? ['culture'] : [])];
  const g = rng.pick(gifts);
  if (g === 'cache') {
    const r = rng.pick(res), n = rng.range(4, 8) * more;
    p.resources[r] = (p.resources[r] ?? 0) + n;
    text = `${who} found a cache in the ruins: ${n} ${state.content.resources[r].name}.`;
  } else if (g === 'lore') {
    const n = 2 * more;
    p.ponderMods.push({ amount: n, until: state.turn + 5, source: 'Lore from the ruins' });
    text = `${who} found old writings in the ruins: ${p.name} has ${n} more ponder power for 5 turns.`;
  } else if (g === 'relic') {
    const i = u.attack.reduce((b, f, j) => (f.value < u.attack[b].value ? j : b), 0);
    u.attack[i].value += more;
    syncPower(state, u);
    text = `${who} found a relic in the ruins: its lowest ${onePowerOn(state) ? 'Power' : 'attack'} face rises by ${more}.`;
  } else if (g === 'maps') {
    revealAround(state, p, tile, 4 + more);
    text = `${who} found old maps in the ruins: the land around is charted.`;
  } else if (g === 'recruits') {
    spawnUnit(state, u.owner, recruit!.id, spot!);
    text = `${who} found survivors in the ruins: a ${recruit!.name} joins ${p.name}.`;
  } else {
    const n = 8 * more;
    p.culture = (p.culture ?? 0) + n;
    text = `${who} found old art in the ruins: +${n} culture.`;
  }
  event(state, 'ruin', text, [p.id], tile, { trap: false });
}
/** Monster kinds that may roam: the domain's beasts at the match's strength (that tier, or one below). */
export function monsterTypes(state: GameState, domain: Domain, strength?: number): UnitTypeDef[] {
  const k = strength ?? state.settings.monsters?.strength ?? 2;
  const all = Object.values(state.content.units).filter(u => u.monster && u.domain === domain);
  const fit = all.filter(u => u.tier <= k && u.tier >= k - 1);
  return fit.length ? fit : all;
}
/** Put a new monster on a lair (or next to it). */
export function spawnMonster(state: GameState, lair: { tile: number; domain: Domain; strength?: number }, rng: Rng): Unit | undefined {
  const types = monsterTypes(state, lair.domain, lair.strength);
  if (!types.length) return undefined;
  const grid = gridOf(state);
  const spot = [lair.tile, ...grid.neighbors(lair.tile)].find(t => terrainOk(state, lair.domain, t) && !unitAt(state, t) && !cityAt(state, t));
  if (spot === undefined) return undefined;
  const u = spawnUnit(state, state.wild!, rng.pick(types).id, spot);
  return u;
}
/** End of a round: quiet lairs breed a new monster now and then, up to one and a half per lair. */
export function breedMonsters(state: GameState) {
  if (state.wild === undefined || !state.lairs?.length) return;
  const grid = gridOf(state);
  const rng = Rng.derive(state.seed, `breed${state.turn}`);
  const count = () => Object.values(state.units).filter(u => u.owner === state.wild).length;
  for (const l of state.lairs) {
    if (count() >= Math.ceil(state.lairs.length * 1.5)) break;
    if (Object.values(state.units).some(u => u.owner === state.wild && grid.distance(u.tile, l.tile) <= 2)) continue;
    if (rng.chance(0.08)) spawnMonster(state, l, rng);
  }
}
/** End of a round: count held rounds, then see whether anyone has won. */
export function checkVictory(state: GameState) {
  const v = vset(state);
  const terr = territory(state);
  // without Conquest, a realm ends when its last city is gone
  // Start with a settler: a realm still settling lives on while it has a unit that can found its capital
  for (const p of state.players) if (p.alive && p.settling && !unitsOf(state, p.id).some(u => state.content.units[u.type]?.canFound)) { delete p.settling; if (!citiesOf(state, p.id).length) eliminate(state, p.id); }
  if (!conquestOn(state) || civDominationOn(state)) for (const p of state.players) if (p.alive && !p.settling && !citiesOf(state, p.id).length) eliminate(state, p.id);
  const alive = state.players.filter(p => p.alive && !p.minor);
  if (alive.length <= 1) {
    state.winner = alive[0]?.id ?? -1;
    state.winReason = conquestOn(state) ? 'conquest' : 'last standing';
    event(state, 'victory', alive[0] ? `${alive[0].name} stands alone. Victory.` : 'No one remains.', []);
    return;
  }
  const holder = centreHolder(state, terr);
  const winners: { pid: number; why: string; reason: string }[] = [];
  // Civ 5 domination: hold your own first capital and every rival's that still stands
  if (conquestOn(state) && civDominationOn(state)) for (const p of alive) {
    const origs = Object.values(state.cities).filter(c => c.original !== undefined && !state.players[c.original]?.minor);
    if (origs.length > 1 && origs.every(c => c.owner === p.id) && origs.some(c => c.original === p.id)) winners.push({ pid: p.id, why: 'holds every original capital', reason: 'conquest' });
  }
  for (const p of alive) {
    // the round counters exist only when a hold-for-rounds condition is in play
    const holds = winOn(state, 'winDominion') || winOn(state, 'winCentre') || (winOn(state, 'winFood') && foodOn(state)) || winOn(state, 'winDiplo');
    const w = holds ? (p.winTurns ??= { dominion: 0, centre: 0, food: 0 }) : { dominion: 0, centre: 0, food: 0 };
    if (winOn(state, 'winDominion')) { w.dominion = landShare(state, p.id, terr) >= v.dominionPct ? w.dominion + 1 : 0; if (w.dominion >= v.holdTurns) winners.push({ pid: p.id, reason: 'dominion', why: `holds ${v.dominionPct}% of the land` }); }
    if (winOn(state, 'winCentre') && state.centreTile !== undefined) { w.centre = holder === p.id ? w.centre + 1 : 0; if (w.centre >= v.holdTurns) winners.push({ pid: p.id, reason: 'centre', why: 'holds the centre' }); }
    if (winOn(state, 'winFood') && foodOn(state)) { w.food = foodSpare(state, p.id, terr) >= v.foodSurplus ? w.food + 1 : 0; if (w.food >= v.holdTurns) winners.push({ pid: p.id, reason: 'food', why: 'has a lasting Food surplus' }); }
    if (winOn(state, 'winScience') && baseKnown(state, p) >= scienceTarget(state)) winners.push({ pid: p.id, reason: 'science', why: `knows ${v.sciencePct}% of the knowledge tree` });
    if (winOn(state, 'winCulture') && crownsOf(p) >= cultureTarget(state)) winners.push({ pid: p.id, reason: 'culture', why: `has completed ${cultureTarget(state)} policy ${cultureTarget(state) === 1 ? 'branch' : 'branches'}` });
    if (winOn(state, 'winDiplo')) { const others = alive.filter(q => !q.wild && q.id !== p.id).length, allies = minorsOf(state).filter(m => m.minor!.ally === p.id).length; w.diplo = others > 0 && friendsOf(state, p) >= others && allies >= Math.ceil(minorsOf(state).length / 2) && congressOpen(state, p) ? (w.diplo ?? 0) + 1 : 0; if (w.diplo >= v.diploTurns) winners.push({ pid: p.id, reason: 'diplomacy', why: allies ? 'has kept the peace with every realm, with the city-states as allies' : 'has kept the peace with every realm' }); }
    if (winOn(state, 'winReligion') && p.faith?.founder && majorRealms(state) > 1 && swayedRealms(state, p.id) >= majorRealms(state)) winners.push({ pid: p.id, reason: 'religion', why: 'is followed by most of the cities of every realm' });
    if (winOn(state, 'winWonder') && victoryWonderCity(state, p.id)) winners.push({ pid: p.id, reason: 'wonder', why: `has raised ${victoryWonder(state)!.name}` });
    if (winOn(state, 'winStock') && stockOf(state, p) >= v.stockpile) winners.push({ pid: p.id, reason: 'stockpile', why: `has stockpiled ${v.stockpile} resources` });
  }
  if (!winners.length && winOn(state, 'winScore') && state.turn >= v.scoreTurns) for (const p of alive) winners.push({ pid: p.id, reason: 'score', why: `has the highest score when time ran out` });
  if (!winners.length) return;
  // more than one at once: the highest score among them (then fewest id)
  winners.sort((a, b) => scoreOf(state, b.pid) - scoreOf(state, a.pid) || a.pid - b.pid);
  const w = winners[0];
  state.winner = w.pid;
  state.winReason = w.reason;
  event(state, 'victory', `${state.players[w.pid].name} ${w.why}${w.reason === 'score' ? ` (${scoreOf(state, w.pid)})` : ''}. Victory.`, []);
}
