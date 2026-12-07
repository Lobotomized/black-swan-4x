// A mechanic: religion. Split from engine.ts; engine.ts re-exports everything.
import { event, gridOf, inOrder, mechanicOn } from '../base/helpers';
import { citiesOf } from '../base/world';
import { civB } from '../mech/civBuildings';
import { goldOn } from '../mech/gold';
import { cultureOn } from '../mech/lanes';
import { defineMechanic, runHooks } from '../rules';
import { type City, GIFTS, type GameState, type Gift, type PlayerState } from '../types';

// ---------------------------------------------------------------- Religion (optional)
// Cities make faith (1 each, 2 more for every wonder). At 20 a realm takes a pantheon: one gift (+1 production,
// thought, culture or gold) in each of its cities. At 80 more it founds a religion (a few realms only), its capital the
// holy city: every city that follows any religion builds 1 faster, and the founder gains its religion's gift for every
// follower city anywhere. Religions spread on their own: each follower city pulls on cities within 6 tiles (the holy
// city 3, others 1) until they convert (20); after founding, every 50 faith sends a mission that converts the nearest
// city that does not follow it.
export const religionOn = (state: GameState) => mechanicOn(state, 'religion');
export const PANTHEON_COST = 20, FOUND_COST = 80, MISSION_COST = 50, PULL_RANGE = 6, CONVERT_AT = 20;
export const maxReligions = (state: GameState) => Math.floor(state.players.filter(p => !p.wild && !p.minor).length / 2) + 1;
export const religionsFounded = (state: GameState) => state.players.filter(p => p.faith?.founder).length;
/** The gifts a realm can pick: production and thought always; culture and gold when they are in play. */
export const giftsOpen = (state: GameState): Gift[] => GIFTS.filter(g => g === 'production' || g === 'thought' || (g === 'culture' && cultureOn(state)) || (g === 'gold' && goldOn(state)));
export const GIFT_WORDS: Record<Gift, string> = { production: 'production', thought: 'ponder power', culture: 'culture', gold: 'gold' };
/** Faith a realm makes each turn. */
export function faithIncome(state: GameState, pid: number): number {
  const cities = citiesOf(state, pid);
  let more = 0;
  runHooks(state, 'faith', state.players[pid], cities, (_l, n) => { more += n; });
  return cities.length + 2 * cities.reduce((s, c) => s + c.buildings.filter(b => state.content.buildings[b]?.wonder).length, 0) + cities.reduce((s, c) => s + civB(state, c, 'faith'), 0) + more;
}
/** Religious victory: the living realms (city-states aside) where more than half the cities follow this realm's religion. */
export function swayedRealms(state: GameState, pid: number): number {
  return state.players.filter(q => q.alive && !q.wild && !q.minor && citiesOf(state, q.id).length).filter(q => { const cs = citiesOf(state, q.id); return cs.filter(c => c.faith === pid).length * 2 > cs.length; }).length;
}
export const majorRealms = (state: GameState) => state.players.filter(q => q.alive && !q.wild && !q.minor && citiesOf(state, q.id).length).length;
/** The cities that follow a realm's religion. */
export const followersOf = (state: GameState, pid: number) => Object.values(state.cities).filter(c => c.faith === pid);
/** What a realm's faith gives it of one kind: its pantheon in each of its cities, its religion's gift for each follower city. */
export function faithGift(state: GameState, p: PlayerState, g: Gift): number {
  if (!religionOn(state) || !p.faith) return 0;
  return (p.faith.pantheon === g ? citiesOf(state, p.id).length : 0) + (p.faith.founder === g ? followersOf(state, p.id).length : 0);
}
/** Production religion adds to a city: 1 if it follows a religion. (Production gifts go to the capital, below.) */
export function faithProduction(state: GameState, c: City): number {
  if (!religionOn(state)) return 0;
  const p = state.players[c.owner];
  return (c.faith !== undefined ? 1 : 0) + (p?.faith?.pantheon === 'production' ? 1 : 0) + (c.capital && p?.faith?.founder === 'production' ? followersOf(state, p.id).length : 0);
}
/** Why a realm can't take that pantheon or found that religion now; '' if it can. */
export function faithProblem(state: GameState, p: PlayerState, what: 'pantheon' | 'found', g: Gift): string {
  const f = p.faith ?? { amount: 0 };
  if (p.minor) return 'a city-state keeps no faith of its own';
  if (!giftsOpen(state).includes(g)) return 'not in this game';
  if (what === 'pantheon') return f.pantheon ? 'you already have a pantheon' : f.amount < PANTHEON_COST ? `needs ${PANTHEON_COST} faith` : '';
  if (!f.pantheon) return 'take a pantheon first';
  if (f.founder) return 'you already have a religion';
  if (religionsFounded(state) >= maxReligions(state)) return `all ${maxReligions(state)} religions of this world are founded`;
  if (f.amount < FOUND_COST) return `needs ${FOUND_COST} faith`;
  if (!citiesOf(state, p.id).some(c => c.capital)) return 'needs a capital';
  return '';
}
export function takeFaith(state: GameState, p: PlayerState, o: { pantheon?: Gift; found?: Gift }) {
  if (o.pantheon && !faithProblem(state, p, 'pantheon', o.pantheon)) {
    const f = p.faith!; f.amount -= PANTHEON_COST; f.pantheon = o.pantheon;
    event(state, 'faith', `${p.name} takes up a pantheon: +1 ${GIFT_WORDS[o.pantheon]} in each of its cities.`, [p.id]);
  }
  if (o.found && !faithProblem(state, p, 'found', o.found)) {
    const f = p.faith!, holy = citiesOf(state, p.id).find(c => c.capital)!;
    f.amount -= FOUND_COST; f.founder = o.found; f.holy = holy.id; holy.faith = p.id; delete holy.pull;
    event(state, 'faith', `${p.name} founds a religion in ${holy.name}: it gains 1 ${GIFT_WORDS[o.found]} for every city that follows it.`, [], holy.tile);
  }
}
/** Phase 4: faith gathers; religions pull on the cities around their followers; missions convert. */
export function updateReligion(state: GameState) {
  const g = gridOf(state);
  for (const p of state.players) if (p.alive && !p.wild && citiesOf(state, p.id).length) (p.faith ??= { amount: 0 }).amount += faithIncome(state, p.id);
  const followers = Object.values(state.cities).filter(c => c.faith !== undefined && state.players[c.faith]?.faith?.founder).sort((a, b) => a.id - b.id);
  if (!followers.length) return;
  const convert = (c: City, by: number, how: string) => {
    c.faith = by; delete c.pull;
    event(state, 'faith', `${c.name} ${how} the religion of ${state.players[by].name}.`, [c.owner, by], c.tile);
  };
  for (const c of Object.values(state.cities).sort((a, b) => a.id - b.id)) {
    const pull = new Map<number, number>();
    for (const f of followers) if (f.id !== c.id && g.distance(f.tile, c.tile) <= PULL_RANGE) pull.set(f.faith!, (pull.get(f.faith!) ?? 0) + (state.players[f.faith!].faith!.holy === f.id ? 3 : 1));
    const own = c.faith !== undefined ? pull.get(c.faith) ?? 0 : 0;
    const top = [...pull].filter(([r]) => r !== c.faith).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    if (!top || top[1] <= own) { delete c.pull; continue; }
    if (c.pull?.by !== top[0]) c.pull = { by: top[0], points: 0 };
    c.pull.points += top[1] - own;
    if (c.pull.points >= CONVERT_AT && state.players[c.faith ?? -1]?.faith?.holy !== c.id) convert(c, top[0], 'turns to');
  }
  // missions: every 50 faith converts the nearest city that does not follow the religion
  // Religious units: faith buys missionaries instead (no automatic missions)
  if (mechanicOn(state, 'theology')) return;
  for (const p of state.players) {
    const f = p.faith;
    if (!p.alive || !f?.founder || f.amount < MISSION_COST) continue;
    const mine = followersOf(state, p.id);
    const target = Object.values(state.cities).filter(c => c.faith !== p.id && p.explored[c.tile] && !state.players[c.owner]?.wild && state.players[c.faith ?? -1]?.faith?.holy !== c.id)
      .map(c => ({ c, d: Math.min(...mine.map(m => g.distance(m.tile, c.tile))) })).filter(x => x.d <= 10).sort((a, b) => a.d - b.d || a.c.id - b.c.id)[0];
    if (!target) continue;
    f.amount -= MISSION_COST;
    convert(target.c, p.id, 'is won over by a mission to');
  }
}
defineMechanic({
  id: 'religion', on: religionOn,
  hooks: {
    // pantheons taken, religions founded
    choices: { order: 300, run: (state, byPlayer) => { for (const [pid, o] of inOrder(byPlayer)) if (o.religion && state.players[pid].alive && state.players[pid].faith) takeFaith(state, state.players[pid], o.religion); } },
    afterYields: { order: 500, run: updateReligion },
    thought: { order: 800, run: (state, p, cities, add) => add('faith', faithGift(state, p, 'thought')) },
    goldIncome: { order: 500, run: (state, p, cities, add) => add('faith', faithGift(state, p, 'gold')) },
  },
  mods: { cityOutput: { order: 200, apply: (state, prod, c) => prod + faithProduction(state, c) } },
});
