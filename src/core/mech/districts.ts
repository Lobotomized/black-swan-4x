// A mechanic: districts (with Population), as in Civilization VI. A city builds specialty districts on tiles of its
// land; each earns an adjacency bonus from what lies beside it (mountains, forests, water, other districts, works,
// wonders), paid in science, faith, gold, culture or production; buildings that belong to a district need it. A city
// may have one specialty district, and one more for every 3 citizens past the first. A district's cost rises with its
// realm's progress through the tree.
import { event, gridOf, isWater, mechanicOn, unitAt } from '../base/helpers';
import { atWar } from '../base/movement';
import { cityAt, citiesOf, territory } from '../base/world';
import { goldOn } from '../mech/gold';
import { cultureOn } from '../mech/lanes';
import { religionOn } from '../mech/religion';
import { defineMechanic } from '../rules';
import type { City, DistrictDef, GameState, PlayerState } from '../types';

export const districtsOn = (state: GameState) => mechanicOn(state, 'districts') && !!state.content.districts;
export const districtDef = (state: GameState, kind: string): DistrictDef | undefined => state.content.districts?.[kind];
/** The district standing on a tile, if any. */
export function districtAt(state: GameState, tile: number): { kind: string; city: number; def: DistrictDef } | undefined {
  const d = state.districts?.[tile];
  const def = d && districtDef(state, d.kind);
  return d && def ? { ...d, def } : undefined;
}
/** A city's districts: tile and kind. */
export function cityDistricts(state: GameState, c: City): { tile: number; kind: string }[] {
  if (!state.districts) return [];
  return Object.entries(state.districts).filter(([, d]) => d.city === c.id).map(([t, d]) => ({ tile: Number(t), kind: d.kind })).sort((a, b) => a.tile - b.tile);
}
export const hasDistrict = (state: GameState, c: City, kind: string) => cityDistricts(state, c).some(d => d.kind === kind);
/** How many specialty districts a city may have: 1, and 1 more for every 3 citizens past the first. */
export const districtCap = (c: City) => 1 + Math.floor(Math.max(0, (c.size ?? 1) - 1) / 3);
export const districtsCounted = (state: GameState, c: City) => cityDistricts(state, c).filter(d => !districtDef(state, d.kind)?.free).length;
export function canBuildDistrict(state: GameState, p: PlayerState, kind: string): boolean {
  return p.known.some(k => state.content.knowledge[k]?.unlocks.district === kind);
}
/** The realm's progress through its trees (0 to 1): the larger of its share of the Knowledge tree and of the Culture tree. */
export function treeProgress(state: GameState, p: PlayerState): number {
  const share = (tree: 'culture' | undefined) => {
    const all = Object.values(state.content.knowledge).filter(k => k.tree === tree);
    return all.length ? all.filter(k => p.known.includes(k.id)).length / all.length : 0;
  };
  return Math.max(share(undefined), share('culture'));
}
/** A district's cost for this realm: its base, rising up to ten-fold with the realm's progress (as in Civ 6). */
export function districtCost(state: GameState, p: PlayerState | undefined, kind: string): number {
  const def = districtDef(state, kind);
  if (!def) return 0;
  return Math.round(def.cost * (1 + 9 * (p ? treeProgress(state, p) : 0)));
}
/** Why this district can't stand on this tile for this city (null = it can). */
export function districtSiteProblem(state: GameState, c: City, kind: string, tile: number, terr = territory(state)): string | null {
  const def = districtDef(state, kind);
  if (!def) return 'unknown';
  if (!Number.isInteger(tile) || tile < 0 || tile >= state.terrain.length) return 'needs a tile';
  if (terr[tile] !== c.id) return 'not this city\'s land';
  if (cityAt(state, tile)) return 'a city stands there';
  if (state.districts?.[tile]) return 'a district already stands there';
  if (state.wonderTiles?.[tile]) return 'a wonder stands there';
  const grid = gridOf(state);
  const water = isWater(state, tile);
  if (def.water) { if (!water) return 'only on the water'; if (!grid.neighbors(tile).some(n => !isWater(state, n))) return 'only on the coast'; }
  else if (water) return 'only on land';
  else if (state.terrain[tile] === 'mountains') return 'not on mountains';
  if (state.naturalWonders?.some(w => w.tile === tile)) return 'a natural wonder stands there';
  const nextToCentre = grid.neighbors(tile).includes(c.tile);
  if (kind === 'encampment' && nextToCentre) return 'not next to the city centre';
  if (kind === 'aqueduct' && !nextToCentre) return 'only next to the city centre';
  const u = unitAt(state, tile);
  if (u && u.owner !== c.owner && atWar(state, u.owner, c.owner)) return 'a foe stands there';
  return null;
}
/** Why a city can't start this district at all (null = it can, given a site). */
export function districtProblem(state: GameState, p: PlayerState, c: City, kind: string): string | null {
  const def = districtDef(state, kind);
  if (!def || !districtsOn(state) || !canBuildDistrict(state, p, kind)) return 'unknown';
  if (hasDistrict(state, c, kind)) return 'already built here';
  if (def.realmOnce && citiesOf(state, p.id).some(x => hasDistrict(state, x, kind))) return 'one in the realm';
  if (!def.free && districtsCounted(state, c) >= districtCap(c)) return `${districtCap(c)} specialty ${districtCap(c) === 1 ? 'district' : 'districts'} for ${c.size ?? 1} ${(c.size ?? 1) === 1 ? 'citizen' : 'citizens'} (one more every 3 citizens)`;
  return null;
}
/** The tiles of a city's land where this district may stand. */
export function districtSites(state: GameState, c: City, kind: string, tiles: number[], terr = territory(state)): number[] {
  return tiles.filter(t => !districtSiteProblem(state, c, kind, t, terr));
}
/** What lies beside a tile, as a district counts it. */
function nearCount(state: GameState, tile: number, near: DistrictDef['adj'][number]['near'], self: number): number {
  const grid = gridOf(state);
  return grid.neighbors(tile).filter(n => {
    if (near === 'water') return isWater(state, n);
    if (near === 'jungle') return state.land?.[n] === 'jungle';
    if (near === 'district') return !!state.districts?.[n] && n !== self;
    if (near.startsWith('district:')) return state.districts?.[n]?.kind === near.slice(9);
    if (near === 'city') return !!cityAt(state, n);
    if (near === 'wonder') return !!state.wonderTiles?.[n] || (!!cityAt(state, n) && cityAt(state, n)!.buildings.some(b => state.content.buildings[b]?.wonder && !state.content.buildings[b]?.natural) && !state.wonderTiles);
    if (near === 'naturalWonder') return !!state.naturalWonders?.some(w => w.tile === n);
    if (near === 'work') return !!state.works?.[n];
    if (near === 'deposit') return !!state.deposits[n];
    return state.terrain[n] === near;
  }).length;
}
/** A district's adjacency bonus on a tile: each rule's matches, `per` of them for `amount`; +1 beside a Seat of Government. */
export function districtAdjacency(state: GameState, kind: string, tile: number): number {
  const def = districtDef(state, kind);
  if (!def) return 0;
  let n = 0;
  for (const a of def.adj) n += Math.floor(nearCount(state, tile, a.near, tile) / Math.max(1, a.per)) * a.amount;
  if (def.gives !== 'none' && kind !== 'govPlaza' && gridOf(state).neighbors(tile).some(x => state.districts?.[x]?.kind === 'govPlaza')) n += 1;
  return n;
}
/** What a city's districts give, of one kind of yield (gold falls back to production without Gold, culture and faith to thought). */
export function districtYield(state: GameState, c: City, gives: 'ponder' | 'production' | 'gold' | 'culture' | 'faith'): number {
  if (!districtsOn(state)) return 0;
  let n = 0;
  for (const d of cityDistricts(state, c)) {
    const def = districtDef(state, d.kind);
    if (!def || def.gives === 'none') continue;
    const g = def.gives === 'gold' && !goldOn(state) ? 'production' : def.gives === 'culture' && !cultureOn(state) ? 'ponder' : def.gives === 'faith' && !religionOn(state) ? 'ponder' : def.gives;
    if (g === gives) n += districtAdjacency(state, d.kind, d.tile);
  }
  return n;
}
/** A district is finished: it stands on its tile (any work there goes). */
export function raiseDistrict(state: GameState, c: City, kind: string, tile: number) {
  if (state.works?.[tile]) delete state.works[tile];
  (state.districts ??= {})[tile] = { kind, city: c.id };
  event(state, 'building', `${c.name} built the ${districtDef(state, kind)?.name ?? 'district'}.`, [c.owner], tile, { city: c.id, district: kind });
}
/** Districts of cities that are gone go with them. */
function clearDistricts(state: GameState) {
  if (!state.districts) return;
  for (const k of Object.keys(state.districts)) if (!state.cities[state.districts[Number(k)].city]) delete state.districts[Number(k)];
}
const add = (label: string) => (state: GameState, p: PlayerState, cities: City[], gives: 'ponder' | 'gold' | 'culture' | 'faith', push: (l: string, n: number) => void) => push(label, cities.reduce((s, c) => s + districtYield(state, c, gives), 0));
defineMechanic({
  id: 'districts', on: districtsOn,
  hooks: {
    thought: { order: 350, run: (state, p, cities, push) => add('districts')(state, p, cities, 'ponder', push) },
    goldIncome: { order: 350, run: (state, p, cities, push) => add('districts')(state, p, cities, 'gold', push) },
    culture: { order: 100, run: (state, p, cities, push) => add('districts')(state, p, cities, 'culture', push) },
    faith: { order: 100, run: (state, p, cities, push) => add('districts')(state, p, cities, 'faith', push) },
    cityParts: { order: 100, run: (state, c, what, push) => {
      for (const d of cityDistricts(state, c)) {
        const def = districtDef(state, d.kind);
        const n = what === 'housing' ? def?.housing : def?.amenity;
        if (def && n) push(def.name, n);
      }
    } },
    newTurn: { order: 150, run: clearDistricts },
  },
  mods: { cityOutput: { order: 50, apply: (state, prod, c) => prod + districtYield(state, c, 'production') } },
});
