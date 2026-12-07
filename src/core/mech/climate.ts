// A mechanic: climate change (optional, with Natural disasters), as in Civilization VI: Gathering Storm.
import { killUnit } from '../base/combat';
import { event, gridOf, isWater, mechanicOn } from '../base/helpers';
import { freeTileNear } from '../base/placement';
import { cityAt, citiesOf } from '../base/world';
import { disastersOn } from '../mech/disasters';
import { defineMechanic } from '../rules';
import type { GameState, PlayerState } from '../types';

// ---------------------------------------------------------------- Climate change (optional, with Natural disasters)
// Industry warms the world. Each round a realm's cities emit 1 each once it knows a discovery 5/8 of the way down the
// Knowledge tree (Civ 6's Industrial era), 2 each once it knows one 7/8 of the way down (its Modern era onward). The
// world's emissions pass the marks of Civ 6's seven phases of climate change (every 100 per major realm); each phase
// makes disasters likelier (+2% a round), and from the third the seas rise: each new phase drowns an eighth of the
// low coastal land (flat land by the water, with no city, district, wonder or natural wonder on it), works and
// roads with it; units there step to the nearest free tile.
export const climateOn = (state: GameState) => mechanicOn(state, 'climate') && disastersOn(state);
export const CLIMATE_PHASES = 7, PHASE_STEP = 100, SEA_FROM = 3;
const majors = (state: GameState) => Math.max(1, state.players.filter(p => !p.wild && !p.minor).length);
/** The world's emissions at which each phase begins (1-7). */
export const phaseAt = (state: GameState, phase: number) => PHASE_STEP * phase * majors(state);
/** How much one realm emits a round. */
export function emissionsOf(state: GameState, p: PlayerState): number {
  if (!p.alive || p.wild || p.minor) return 0;
  const k = state.content.knowledge;
  const deepest = Math.max(1, ...Object.values(k).filter(d => !d.tree).map(d => d.tier));
  const top = Math.max(0, ...p.known.map(id => (k[id] && !k[id].tree ? k[id].tier : 0)));
  const lvl = top >= Math.ceil(deepest * 7 / 8) ? 2 : top >= Math.ceil(deepest * 5 / 8) ? 1 : 0;
  return lvl * citiesOf(state, p.id).length;
}
/** Low coastal land: what a rising sea drowns, the most exposed first. */
export function lowland(state: GameState): number[] {
  const g = gridOf(state), wonder = new Set(state.naturalWonders?.map(w => w.tile) ?? []);
  const out: { t: number; wet: number }[] = [];
  for (let t = 0; t < state.terrain.length; t++) {
    if (isWater(state, t) || (state.terrain[t] !== 'plains' && state.terrain[t] !== 'desert')) continue;
    if (cityAt(state, t) || state.districts?.[t] || state.wonderTiles?.[t] || wonder.has(t) || t === state.centreTile) continue;
    const wet = g.neighbors(t).filter(n => isWater(state, n)).length;
    if (wet) out.push({ t, wet });
  }
  return out.sort((a, b) => b.wet - a.wet || a.t - b.t).map(x => x.t);
}
/** The sea takes a tile. */
function drown(state: GameState, t: number) {
  state.terrain[t] = 'water';
  if (state.land) state.land[t] = 'coast';
  state.deposits[t] = null;
  if (state.foodDeposits) state.foodDeposits[t] = 0;
  for (const rec of [state.works, state.roads, state.fertile]) if (rec) delete rec[t];
  if (state.ruins) state.ruins = state.ruins.filter(r => r !== t);
  for (const u of Object.values(state.units).sort((a, b) => a.id - b.id)) {
    if (u.tile !== t || u.domain === 'water' || u.carriedBy !== undefined) continue;
    const to = freeTileNear(state, t, u, 3);
    if (to === undefined) killUnit(state, u); else { u.tile = to; u.startTile = to; }
  }
}
/** End of a round: the world's emissions, and a new phase when they pass its mark. */
export function updateClimate(state: GameState) {
  const cl = (state.climate ??= { co2: 0, phase: 0 });
  cl.co2 += state.players.reduce((s, p) => s + emissionsOf(state, p), 0);
  while (cl.phase < CLIMATE_PHASES && cl.co2 >= phaseAt(state, cl.phase + 1)) {
    cl.phase++;
    let drowned = 0;
    if (cl.phase >= SEA_FROM) {
      const low = lowland(state);
      for (const t of low.slice(0, Math.max(1, Math.ceil(low.length / 8)))) { drown(state, t); drowned++; }
    }
    event(state, 'climate', `The world's climate has reached phase ${cl.phase} of ${CLIMATE_PHASES}: disasters come more often${drowned ? `, and the seas rose over ${drowned} tiles of low coast` : ''}.`, [], undefined, { phase: cl.phase });
  }
}
defineMechanic({ id: 'climate', on: climateOn, hooks: { afterYields: { order: 875, run: updateClimate } } });
