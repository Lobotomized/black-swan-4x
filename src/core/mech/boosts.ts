// A mechanic: Eurekas and Inspirations (optional), as in Civilization VI.
import { event, mechanicOn } from '../base/helpers';
import { citiesOf, isCoastal, territory, unitsOf } from '../base/world';
import { landCity } from '../mech/works';
import { treesOf } from '../mech/lanes';
import { defineMechanic } from '../rules';
import type { BoostFeat, GameState, KnowledgeDef, PlayerState } from '../types';

// ---------------------------------------------------------------- Eurekas and Inspirations (optional)
// With Science: every discovery has a feat (KnowledgeDef.boost, from the content). A realm that does it gets the
// discovery's boost: researching it costs 40% less (Civ 6 grants 40% of the cost). A boost of the Knowledge tree is a
// Eureka, of the Culture tree an Inspiration.
export const boostsOn = (state: GameState) => mechanicOn(state, 'boosts');
export const BOOST_SHARE = 0.4;
/** Has this realm earned the boost of this discovery? */
export const isBoosted = (state: GameState, p: PlayerState, id: string) => boostsOn(state) && !!p.boosted?.includes(id);
/** The feat in words. */
export function featText(f: BoostFeat): string {
  const n = f.n, s = (one: string, many: string) => n === 1 ? one : `${n} ${many}`;
  switch (f.kind) {
    case 'cities': return `Have ${s('a city', 'cities')}`;
    case 'coastal': return `Have ${s('a city on the coast', 'cities on the coast')}`;
    case 'size': return `Grow a city to ${n} citizens`;
    case 'works': return `Raise ${s('a work', 'works')} on your land`;
    case 'buildings': return `Have ${s('a building', 'buildings')} in your cities`;
    case 'wonder': return `Build ${s('a wonder', 'wonders')}`;
    case 'army': return `Have ${s('a fighting unit', 'fighting units')}`;
    case 'explore': return `Explore ${n} tiles`;
    case 'met': return `Meet ${s('another realm', 'other realms')}`;
    case 'district': return `Build ${s('a district', 'districts')}`;
    case 'gold': return `Hold ${n} gold`;
    case 'known': return `Know ${s('a discovery', 'discoveries')} of the other tree`;
    case 'government': return 'Take a government';
    case 'pantheon': return 'Found a pantheon';
    case 'route': return `Have ${s('a trade route', 'trade routes')} running`;
  }
}
/** How far the realm is toward the feat (done when it reaches f.n). */
export function featCount(state: GameState, p: PlayerState, f: BoostFeat, lane: 'knowledge' | 'culture', terr = territory(state)): number {
  const cities = citiesOf(state, p.id), c = state.content;
  switch (f.kind) {
    case 'cities': return cities.length;
    case 'coastal': return cities.filter(x => isCoastal(state, x, terr)).length;
    case 'size': return Math.max(0, ...cities.map(x => x.size ?? 1));
    case 'works': return Object.keys(state.works ?? {}).filter(t => landCity(state, Number(t), terr)?.owner === p.id).length;
    case 'buildings': return cities.reduce((n, x) => n + x.buildings.filter(b => !c.buildings[b]?.wonder).length, 0);
    case 'wonder': return cities.reduce((n, x) => n + x.buildings.filter(b => c.buildings[b]?.wonder && !c.buildings[b]?.natural).length, 0);
    case 'army': return unitsOf(state, p.id).filter(u => { const d = c.units[u.type]; return d && !d.canFound && !d.canWork && !d.support && !d.religious; }).length;
    case 'explore': return p.explored.filter(Boolean).length;
    case 'met': return (p.met ?? []).filter(id => !state.players[id].wild && !state.players[id].minor && id !== p.id).length;
    case 'district': return Object.values(state.districts ?? {}).filter(d => state.cities[d.city]?.owner === p.id).length;
    case 'gold': return Math.floor(p.gold ?? 0);
    case 'known': return p.known.filter(id => { const k = c.knowledge[id]; return k && !k.partOf && (lane === 'culture' ? !k.tree : k.tree === 'culture'); }).length;
    case 'government': return p.government ? 1 : 0;
    case 'pantheon': return p.faith?.pantheon ? 1 : 0;
    case 'route': return (state.routes ?? []).filter(r => r.owner === p.id).length;
  }
}
/** The boost of a discovery as a realm sees it. */
export function boostView(state: GameState, p: PlayerState, k: KnowledgeDef) {
  const f = k.boost!, lane = k.tree === 'culture' ? 'culture' : 'knowledge', done = !!p.boosted?.includes(k.id);
  return { name: lane === 'culture' ? 'Inspiration' as const : 'Eureka' as const, text: featText(f), have: done ? f.n : Math.min(f.n, featCount(state, p, f, lane)), need: f.n, done };
}
/** New turn: every realm earns the boosts whose feats it has done. */
function earnBoosts(state: GameState) {
  const terr = territory(state);
  for (const p of state.players) {
    if (!p.alive || p.wild || p.minor) continue;
    for (const k of Object.values(state.content.knowledge)) {
      if (!k.boost || p.known.includes(k.id) || p.boosted?.includes(k.id)) continue;
      const lane = k.tree === 'culture' ? 'culture' : 'knowledge';
      if (featCount(state, p, k.boost, lane, terr) < k.boost.n) continue;
      (p.boosted ??= []).push(k.id);
      event(state, 'boost', `${lane === 'culture' ? 'Inspiration' : 'Eureka'}! ${p.name} can research ${k.name} 40% cheaper (${featText(k.boost).toLowerCase()}).`, [p.id]);
    }
  }
}
// Skill trees: a tree may have Eurekas of its own when the Knowledge tree has none
defineMechanic({ id: 'boosts', on: state => boostsOn(state) || treesOf(state).some(t => t.skill?.rules?.boosts), hooks: { newTurn: { order: 160, run: earnBoosts } } });
