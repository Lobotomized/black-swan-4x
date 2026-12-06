// A mechanic: greatPeople. Split from engine.ts; engine.ts re-exports everything.
import { cityOutput, cityProduction } from '../base/cities';
import { buildCost } from '../base/costs';
import { event, inOrder, mechanicOn } from '../base/helpers';
import { buildLabel } from '../base/orders';
import { addPonder, ponderPowerOf } from '../base/pondering';
import { citiesOf, cityTiles, territory } from '../base/world';
import { resourceIncome } from '../base/yields';
import { goldBreakdown, goldOn } from '../mech/gold';
import { GOLDEN_TURNS, happinessOn, inGoldenAge } from '../mech/happiness';
import { cultureOn } from '../mech/lanes';
import { cultureBreakdown, policyCost } from '../mech/policies';
import { scienceOn } from '../mech/science';
import { defineMechanic } from '../rules';
import { GREAT_KINDS, type GameState, type GreatKind, type PlayerState } from '../types';

// ---------------------------------------------------------------- Great people (optional)
// Every turn a realm gathers points toward four kinds of great person, from what it does: thought (scholars), production
// (architects), gold or resources (merchants), culture and wonders (artists). The first kind to reach the need is born
// and waits to be used once; each birth raises the need for the next.
export const greatPeopleOn = (state: GameState) => mechanicOn(state, 'greatPeople');
export const GREAT_NAMES: Record<GreatKind, string> = { scholar: 'Great Scholar', architect: 'Great Architect', merchant: 'Great Merchant', artist: 'Great Artist' };
export const greatNeed = (born: number) => 50 + 50 * born;
/** Points a realm gathers each turn toward each kind. */
export function greatRates(state: GameState, p: PlayerState, terr = territory(state)): Record<GreatKind, number> {
  const cities = citiesOf(state, p.id);
  if (!cities.length) return { scholar: 0, architect: 0, merchant: 0, artist: 0 };
  const wonders = cities.reduce((s, c) => s + c.buildings.filter(b => state.content.buildings[b]?.wonder).length, 0);
  const prod = cities.reduce((s, c) => s + cityProduction(state, c, cityTiles(state, c, terr)), 0);
  const trade = goldOn(state) ? Math.max(0, goldBreakdown(state, p).net) : Object.values(resourceIncome(state, p.id, terr)).filter(n => n > 0).length * 2;
  const culture = cultureOn(state) ? cultureBreakdown(state, p).total : 0;
  return {
    scholar: 1 + Math.floor(ponderPowerOf(state, p) / 2),
    architect: 1 + Math.floor(prod / 4),
    merchant: 1 + Math.floor(trade / 2),
    artist: 1 + Math.floor(culture / 2) + 2 * wonders,
  };
}
/** Phase 4: points gather; the first kind to reach the need is born. */
export function updateGreats(state: GameState, terr: Int32Array) {
  for (const p of state.players) {
    if (!p.alive || p.wild || p.minor || !citiesOf(state, p.id).length) continue;
    const g = (p.greats ??= { points: { scholar: 0, architect: 0, merchant: 0, artist: 0 }, born: 0, waiting: [] });
    const r = greatRates(state, p, terr);
    for (const k of GREAT_KINDS) g.points[k] += r[k];
    const ready = GREAT_KINDS.filter(k => g.points[k] >= greatNeed(g.born)).sort((a, b) => g.points[b] - g.points[a])[0];
    if (!ready) continue;
    g.points[ready] = 0; g.born++; g.waiting.push(ready);
    event(state, 'great', `A ${GREAT_NAMES[ready]} is born in ${p.name}.`, [p.id], citiesOf(state, p.id).find(c => c.capital)?.tile);
  }
}
/** What using a great person does, in words. */
export function greatText(state: GameState, kind: GreatKind): string {
  return kind === 'scholar' ? 'adds eight turns of thought to your research or pondering at once'
    : kind === 'architect' ? 'puts ten turns of production (at least 30) into what a city builds'
    : kind === 'merchant' ? (goldOn(state) ? 'brings 60 gold, and 10 more for every city' : 'brings 30 production to your capital')
    : happinessOn(state) ? 'begins a golden age' : cultureOn(state) ? 'brings culture worth half your next policy' : 'adds four turns of thought to your research or pondering';
}
/** Use a waiting great person. */
export function useGreat(state: GameState, p: PlayerState, kind: GreatKind, cityId?: number) {
  const g = p.greats;
  const i = g?.waiting.indexOf(kind) ?? -1;
  if (!g || i < 0) return;
  const cities = citiesOf(state, p.id), capital = cities.find(c => c.capital) ?? cities[0];
  const terr = territory(state);
  let what = '';
  if (kind === 'architect') {
    const c = cityId !== undefined && state.cities[cityId]?.owner === p.id ? state.cities[cityId] : undefined;
    if (!c?.build) return;
    const add = Math.max(30, 10 * cityOutput(state, c, cityTiles(state, c, terr)));
    c.progress = Math.min(buildCost(state, c, c.build), c.progress + add);
    what = `${c.name} speeds its ${buildLabel(state, c.build).replace(/^(a|the) /, '')}`;
  } else if (kind === 'scholar' || (kind === 'artist' && !happinessOn(state) && !cultureOn(state))) {
    const n = (kind === 'scholar' ? 8 : 4) * Math.max(2, ponderPowerOf(state, p));
    addPonder(state, p, p.ponderTopic, n);
    what = `${n} thought goes to ${scienceOn(state) ? 'research' : 'pondering'}`;
  } else if (kind === 'merchant') {
    if (goldOn(state)) { const n = 60 + 10 * cities.length; p.gold = (p.gold ?? 0) + n; what = `${n} gold`; }
    else if (capital) { capital.progress += 30; what = `30 production in ${capital.name}`; }
  } else if (happinessOn(state)) {
    const gl = (p.golden ??= { points: 0, ages: 0 });
    gl.until = Math.max(gl.until ?? 0, state.turn) + GOLDEN_TURNS - 1 + (inGoldenAge(state, p.id) ? 1 : 0); gl.ages++;
    what = 'a golden age';
  } else {
    const n = Math.ceil(policyCost(state, p) / 2); p.culture = (p.culture ?? 0) + n; what = `${n} culture`;
  }
  g.waiting.splice(i, 1);
  event(state, 'great', `${p.name}'s ${GREAT_NAMES[kind]} is put to work: ${what}.`, [p.id], capital?.tile);
}
defineMechanic({
  id: 'greatPeople', on: greatPeopleOn,
  hooks: {
    choices: { order: 400, run: (state, byPlayer) => { for (const [pid, o] of inOrder(byPlayer)) if (o.greats?.length && state.players[pid].alive) for (const x of o.greats) useGreat(state, state.players[pid], x.kind, x.city); } },
    afterYields: { order: 400, run: updateGreats },
  },
});
