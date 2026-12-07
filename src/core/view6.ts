// What a player sees of the Civilization VI options (districts and the rest), kept apart from view.ts.
import { cityDistricts, districtAdjacency, districtCap, districtCost, districtDef, districtProblem, districtSites, districtsOn } from './mech/districts';
import { loyaltyBreakdown, loyaltyOf, loyaltyOn, loyaltyShare, loyaltyWord } from './mech/loyalty';
import type { City, GameState, PlayerState } from './types';
import type { BuildOption, ViewCity, PlayerView } from './view';

const GIVES_WORD: Record<string, string> = { ponder: 'ponder power', production: 'production', gold: 'gold', culture: 'culture', faith: 'faith', none: '' };

/** Districts on the map: those on tiles the player has seen (all of them once the match is over), and every kind. */
export function districtsView(state: GameState, pid: number, everything: boolean): NonNullable<PlayerView['districts']> {
  const p = state.players[pid];
  const tiles: { tile: number; kind: string; owner: number }[] = [];
  for (const [k, d] of Object.entries(state.districts ?? {})) {
    const t = Number(k), c = state.cities[d.city];
    if (!c || !(everything || p.explored[t])) continue;
    tiles.push({ tile: t, kind: d.kind, owner: c.owner });
  }
  const types: NonNullable<PlayerView['districts']>['types'] = {};
  for (const d of Object.values(state.content.districts ?? {})) types[d.id] = { id: d.id, name: d.name, model: d.model, gives: GIVES_WORD[d.gives] ?? '', text: d.text, ...(d.housing ? { housing: d.housing } : {}), ...(d.amenity ? { amenity: d.amenity } : {}) };
  return { tiles, types };
}

/** A city's districts and the districts it could build, with the tiles each may stand on. */
export function cityDistrictsView(state: GameState, p: PlayerState, c: City, tiles: number[], terr: Int32Array, vc: ViewCity, opts: BuildOption[]) {
  if (!districtsOn(state)) return;
  vc.districts = cityDistricts(state, c).map(d => {
    const def = districtDef(state, d.kind)!;
    return { kind: d.kind, name: def.name, tile: d.tile, gives: GIVES_WORD[def.gives] ?? '', amount: def.gives === 'none' ? 0 : districtAdjacency(state, d.kind, d.tile) };
  });
  vc.districtCap = districtCap(c);
  for (const def of Object.values(state.content.districts ?? {})) {
    const why = districtProblem(state, p, c, def.id);
    if (why === 'unknown' || why === 'already built here') continue;
    const sites = why ? [] : districtSites(state, c, def.id, tiles, terr);
    opts.push({ id: `district:${def.id}`, label: `${def.name} (district)`, cost: districtCost(state, p, def.id), resources: {}, kind: 'district', food: 0, affordable: true, sites, blocked: why ?? (sites.length ? undefined : 'no free tile of this city\'s land fits it') });
  }
}

/** Loyalty (yours): the city's loyalty, its change each round in parts, and what it leaves of production. */
export function cityLoyaltyView(state: GameState, c: City, terr: Int32Array, vc: ViewCity) {
  if (!loyaltyOn(state)) return;
  const l = loyaltyOf(c), b = loyaltyBreakdown(state, c, terr);
  vc.loyalty = { now: l, change: b.total, parts: b.parts, word: loyaltyWord(l), share: loyaltyShare(l) };
}
