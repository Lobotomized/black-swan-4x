// A mechanic: religious units and theological combat (optional), as in Civilization VI.
import { event, gridOf, inOrder, mechanicOn } from '../base/helpers';
import { spawnTile, spawnUnit } from '../base/naming';
import { withRng } from '../base/random';
import { citiesOf } from '../base/world';
import { CONVERT_AT, PULL_RANGE, religionOn } from '../mech/religion';
import { defineMechanic } from '../rules';
import type { City, GameState, Orders, PlayerState, Unit, UnitTypeDef } from '../types';

// ---------------------------------------------------------------- Religious units and theological combat (optional, with Religion)
// In Civ 6 religion spreads by its units, bought with faith in a city that follows the religion. Here a realm with a
// religion buys Missionaries (40 faith) and Apostles (60) in its follower cities. Standing next to a city (or in one
// of its own), one spends a charge (3 each) to spread its religion there: the city's pull toward it rises by 10 (an
// Apostle 14), and at 20 the city converts (a holy city never does). An Apostle next to another religion's unit can
// challenge it to theological combat, Civ 6's way: religious strength (Apostle 110, Missionary 100), damage
// 30 × e^(difference / 25) × 0.8-1.2 each way, 100 health; the loser's religion loses ground in the cities within 6
// tiles, where the winner's gains 5 pull. Religious units never fight soldiers: they cannot step onto a foe or into
// a foreign city, and a soldier at war that walks into one ends it. With these units, the automatic missions stop.
export const theologyOn = (state: GameState) => mechanicOn(state, 'theology') && religionOn(state);
export type ReligiousKind = 'missionary' | 'apostle';
export const RELIGIOUS: Record<ReligiousKind, { name: string; cost: number; spread: number; strength: number; charges: number }> = {
  missionary: { name: 'Missionary', cost: 40, spread: 10, strength: 100, charges: 3 },
  apostle: { name: 'Apostle', cost: 60, spread: 14, strength: 110, charges: 3 },
};
export const DEFEAT_PULL = 5;
/** The two unit types, added to the content when the option is on. */
export function religiousDefs(): Record<string, UnitTypeDef> {
  const def = (k: ReligiousKind, sigil: number): UnitTypeDef => ({ id: k, name: RELIGIOUS[k].name, attack: [{ value: 1 }, { value: 1 }], defense: [{ value: 1 }, { value: 1 }], movement: 4, ponderPower: 0, canFound: false, domain: 'land', cost: RELIGIOUS[k].cost, resources: {}, food: 1, tags: [], effects: [], tier: 0, sigil, religious: k });
  return { missionary: def('missionary', 31), apostle: def('apostle', 37) };
}
export const religiousKind = (state: GameState, u: { type: string }): ReligiousKind | undefined => state.content.units[u.type]?.religious;
export const isReligious = (state: GameState, u: { type: string }) => theologyOn(state) && !!religiousKind(state, u);
export const chargesOf = (state: GameState, u: Unit) => RELIGIOUS[religiousKind(state, u)!].charges - (u.spent ?? 0);
export const zealOf = (u: Unit) => u.zeal ?? 100;
/** Why a realm can't buy this unit in this city now (null: it can). */
export function religiousBuyProblem(state: GameState, p: PlayerState, kind: ReligiousKind, c: City | undefined): string | null {
  if (!theologyOn(state) || !RELIGIOUS[kind] || !c || c.owner !== p.id) return 'unknown';
  if (!p.faith?.founder) return 'found a religion first';
  if (c.faith !== p.id) return 'only in a city that follows your religion';
  if ((p.faith.amount ?? 0) < RELIGIOUS[kind].cost) return `needs ${RELIGIOUS[kind].cost} faith`;
  if (spawnTile(state, c, state.content.units[kind], p.id) === undefined) return 'no room by the city';
  return null;
}
/** Why this unit can't spread its religion to that city now (null: it can). */
export function spreadProblem(state: GameState, u: Unit | undefined, c: City | undefined): string | null {
  if (!u || !c || !isReligious(state, u)) return 'unknown';
  if (gridOf(state).distance(u.tile, c.tile) > 1) return 'stand next to the city';
  if (c.faith === u.owner) return 'it follows your religion already';
  if (state.players[c.faith ?? -1]?.faith?.holy === c.id) return 'a holy city keeps its religion';
  if (chargesOf(state, u) <= 0) return 'no charges left';
  return null;
}
/** Why this unit can't challenge that one now (null: it can). */
export function debateProblem(state: GameState, u: Unit | undefined, foe: Unit | undefined): string | null {
  if (!u || !foe || !isReligious(state, u) || !isReligious(state, foe)) return 'unknown';
  if (religiousKind(state, u) !== 'apostle') return 'only an Apostle challenges';
  if (foe.owner === u.owner) return 'one of your own';
  if (gridOf(state).distance(u.tile, foe.tile) > 1) return 'stand next to it';
  return null;
}
function spend(state: GameState, u: Unit) {
  u.spent = (u.spent ?? 0) + 1;
  if (chargesOf(state, u) <= 0) delete state.units[u.id];
}
/** A city's pull toward a religion rises; it converts at 20. */
function pullToward(state: GameState, c: City, by: number, n: number, how: string) {
  if (c.faith === by || state.players[c.faith ?? -1]?.faith?.holy === c.id) return;
  if (c.pull?.by !== by) c.pull = { by, points: 0 };
  c.pull.points += n;
  if (c.pull.points < CONVERT_AT) return;
  c.faith = by; delete c.pull;
  event(state, 'faith', `${c.name} ${how} the religion of ${state.players[by].name}.`, [c.owner, by], c.tile);
}
export function spreadReligion(state: GameState, u: Unit, c: City) {
  pullToward(state, c, u.owner, RELIGIOUS[religiousKind(state, u)!].spread, 'is won over by preachers of');
  spend(state, u);
}
/** Theological combat: both sides take damage; a unit at 0 is gone, and its religion loses ground around it. */
export function theologicalCombat(state: GameState, a: Unit, b: Unit) {
  const sa = RELIGIOUS[religiousKind(state, a)!].strength, sb = RELIGIOUS[religiousKind(state, b)!].strength;
  const roll = () => 0.8 + withRng(state, r => r.int(41)) / 100;
  const toB = Math.min(100, Math.round(30 * Math.exp((sa - sb) / 25) * roll())), toA = Math.min(100, Math.round(30 * Math.exp((sb - sa) / 25) * roll()));
  b.zeal = zealOf(b) - toB; a.zeal = zealOf(a) - toA;
  const name = (u: Unit) => `${state.players[u.owner].name}'s ${state.content.units[u.type].name}`;
  event(state, 'theology', `${name(a)} challenged ${name(b)}: ${toB} damage dealt, ${toA} taken.`, [a.owner, b.owner], b.tile);
  for (const [lost, won] of [[b, a], [a, b]] as const) {
    if (zealOf(lost) > 0) continue;
    delete state.units[lost.id];
    event(state, 'theology', `${name(lost)} was defeated in theological combat: its religion loses ground nearby.`, [lost.owner, won.owner], lost.tile);
    const g = gridOf(state);
    for (const c of Object.values(state.cities).sort((x, y) => x.id - y.id)) if (c.faith === lost.owner && g.distance(c.tile, lost.tile) <= PULL_RANGE && state.units[won.id]) pullToward(state, c, won.owner, DEFEAT_PULL, 'turns to');
  }
}
/** The turn's religious acts: units bought, then (in unit order) spreads and challenges. */
export function religiousActs(state: GameState, byPlayer: Map<number, Orders>) {
  for (const [pid, o] of inOrder(byPlayer)) {
    const p = state.players[pid];
    for (const b of o.religion?.buy ?? []) {
      const c = state.cities[b.city];
      if (religiousBuyProblem(state, p, b.unit, c)) continue;
      p.faith!.amount -= RELIGIOUS[b.unit].cost;
      const u = spawnUnit(state, pid, b.unit, spawnTile(state, c, state.content.units[b.unit], pid)!);
      event(state, 'faith', `${c.name} sends out a ${RELIGIOUS[b.unit].name}.`, [pid], u.tile);
    }
  }
  for (const [pid, o] of inOrder(byPlayer)) for (const uo of [...(o.units ?? [])].sort((a, b) => a.unit - b.unit)) {
    const u = state.units[uo.unit];
    if (!u || u.owner !== pid) continue;
    if (uo.spread !== undefined && !spreadProblem(state, u, state.cities[uo.spread])) spreadReligion(state, u, state.cities[uo.spread]);
    else if (uo.debate !== undefined && !debateProblem(state, u, state.units[uo.debate])) theologicalCombat(state, u, state.units[uo.debate]);
  }
}
/** Religious units heal 10 a round. */
function heal(state: GameState) {
  for (const u of Object.values(state.units)) if (u.zeal !== undefined) { u.zeal = Math.min(100, u.zeal + 10); if (u.zeal >= 100) delete u.zeal; }
}
/** the cities a religious unit could spread to now, and the foes it could challenge */
export function religiousChoices(state: GameState, u: Unit): { spread: number[]; debate: number[] } {
  const g = gridOf(state);
  return {
    spread: Object.values(state.cities).filter(c => g.distance(c.tile, u.tile) <= 1 && !spreadProblem(state, u, c)).map(c => c.id).sort((a, b) => a - b),
    debate: Object.values(state.units).filter(x => g.distance(x.tile, u.tile) <= 1 && !debateProblem(state, u, x)).map(x => x.id).sort((a, b) => a - b),
  };
}
export const followerCities = (state: GameState, pid: number) => citiesOf(state, pid).filter(c => c.faith === pid);
defineMechanic({ id: 'theology', on: theologyOn, hooks: { choices: { order: 310, run: religiousActs }, newTurn: { order: 197, run: heal } } });
