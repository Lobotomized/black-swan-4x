// The core game: naming. Split from engine.ts; engine.ts re-exports everything.
import { cloneDie } from '../base/helpers';
import { revealAround } from '../base/knowledge';
import { freeTileNear, placeOk } from '../base/placement';
import { withRng } from '../base/random';
import { civDominationOn } from '../base/victory';
import { playerUnitStats, unitsOf } from '../base/world';
import { populationOn } from '../mech/population';
import { runHooks } from '../rules';
import { Rng } from '../rng';
import type { City, GameState, Unit, UnitTypeDef } from '../types';

// ---------------------------------------------------------------- city naming

export const CITY_A = ['Os', 'Ve', 'Ka', 'Lu', 'Dra', 'Mir', 'Tha', 'Sel', 'Or', 'Ny', 'Bel', 'Cor', 'Ish', 'Val', 'Ul', 'Zen', 'Ar', 'Hal'];
export const CITY_B = ['tra', 'mo', 'ri', 'ven', 'da', 'lor', 'ka', 'ne', 'shi', 'ba', 'te', 'gal', 'mu', 'dro'];
export const CITY_C = ['vel', 'nor', 'heim', 'grad', 'mere', 'ost', 'ra', 'dun', 'is', 'ar', 'eth', 'ion'];
export function cityName(state: GameState): string {
  return withRng(state, r => r.pick(CITY_A) + r.pick(CITY_B) + r.pick(CITY_C));
}
/** `name`: Name your cities, the player's own name for it (the rolled one is still drawn, so the dice stay where they were). */
export function foundCity(state: GameState, owner: number, tile: number, capital: boolean, name?: string): City {
  const id = state.nextId++;
  const rolled = cityName(state);
  const city: City = {
    id, owner, tile, name: name || rolled, capital, radius: 1, buildings: [], build: null, progress: 0,
    defense: cloneDie(state.content.cityDefense), founded: state.turn, coastalDefense: 0,
  };
  if (capital) city.defense.push({ value: 6 });
  if (capital && civDominationOn(state) && !Object.values(state.cities).some(c => c.original === owner)) city.original = owner;
  if (populationOn(state)) { city.size = 1; city.growth = 0; city.focus = 'balanced'; }
  state.cities[id] = city;
  if (state.works?.[tile] !== undefined) delete state.works[tile];
  revealAround(state, state.players[owner], tile, city.radius + state.settings.cityVision);
  runHooks(state, 'cityFounded', city);
  return city;
}
export function spawnUnit(state: GameState, owner: number, typeId: string, tile: number): Unit {
  const p = state.players[owner];
  const st = playerUnitStats(state, p, typeId);
  const id = state.nextId++;
  const u: Unit = {
    id, owner, type: typeId, tile, attack: cloneDie(st.attack), defense: cloneDie(st.defense), movement: st.movement,
    tempMove: 0, shield: 0, startTile: tile, moved: false, domain: st.domain,
    upgrades: (p.upgrades ?? []).filter(x => x.subject.unit === typeId).length,
  };
  state.units[id] = u;
  if (!p.seenUnitTypes.includes(typeId)) p.seenUnitTypes.push(typeId);
  p.seenFaces[typeId] = { attack: u.attack.map((_, i) => i), defense: u.defense.map((_, i) => i) };
  return u;
}
/** The lowest-tier land fighters of the tree (no settlers, support units, ships or monsters), shuffled on a seed of their own. */
export function earlyFighters(state: GameState, label: string): string[] {
  const c = state.content;
  const fighters = Object.values(c.units).filter(u => !u.monster && !u.canFound && !u.canWork && !u.support && !u.religious && u.domain !== 'water' && u.id !== c.settler)
    .sort((a, b) => a.tier - b.tier || a.id.localeCompare(b.id));
  if (!fighters.length) return [];
  const low = fighters[0].tier;
  const out = Rng.derive(state.seed, label).shuffle(fighters.filter(u => u.tier === low).map(u => u.id));
  // Civ 5 roster: the units that need no discovery come first, in roster order
  const basics = fighters.filter(u => u.civ?.basic).map(u => u.id);
  return basics.length ? [...basics, ...out.filter(id => !basics.includes(id))] : out;
}
/**
 * Starting units: every realm begins with n units beside its capital, the same kinds for all. The kinds are the
 * earliest land fighters of the tree (no settlers, support units, ships or monsters), dealt round from a shuffle
 * on their own seed. Returns the kinds, with counts, for the world event.
 */
export function placeStartUnits(state: GameState, n: number): string[] {
  const c = state.content;
  const pool = earlyFighters(state, 'startunits');
  if (!pool.length) return [];
  const kinds = Array.from({ length: n }, (_, i) => pool[i % pool.length]);
  for (const p of state.players) {
    if (p.wild) continue;
    const cap = Object.values(state.cities).find(x => x.owner === p.id && x.capital);
    // with Start with a settler there is no capital yet: the units gather round the settler
    const home = cap?.tile ?? unitsOf(state, p.id).find(u => u.type === c.settler)?.tile;
    if (home === undefined) continue;
    for (const k of kinds) {
      const def = c.units[k], t = cap ? spawnTile(state, cap, def, p.id) : freeTileNear(state, home, { id: -1, owner: p.id, domain: def.domain }, 2);
      if (t !== undefined) spawnUnit(state, p.id, k, t);
    }
  }
  const counts = new Map<string, number>();
  for (const k of kinds) counts.set(k, (counts.get(k) ?? 0) + 1);
  return [...counts].map(([k, m]) => `${m > 1 ? `${m} ` : 'a '}${c.units[k].name}`);
}
/** Where a newly built unit appears: the city tile for land units, nearby water for ships. */
export function spawnTile(state: GameState, c: City, def: UnitTypeDef, owner: number): number | undefined {
  const probe = { id: -1, owner, domain: def.domain };
  if (def.domain !== 'water' && placeOk(state, probe, c.tile)) return c.tile;
  return freeTileNear(state, c.tile, probe, c.radius + 1);
}
