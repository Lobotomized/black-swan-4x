// A mechanic: natural disasters (optional), as in Civilization VI: Gathering Storm.
import { event, gridOf, isWater, mechanicOn } from '../base/helpers';
import { withRng } from '../base/random';
import { cityAt, territory } from '../base/world';
import { healthOn, maxHp, unitHp } from '../mech/health';
import { populationOn } from '../mech/population';
import { defineMechanic } from '../rules';
import type { GameState } from '../types';

// ---------------------------------------------------------------- Natural disasters (optional)
// Each round there is a chance (3% for each step of intensity, 1-4, and 2% more for each phase of climate change)
// that a disaster strikes somewhere on land: a storm (any land), a flood (flat land by the water) or an eruption
// (a mountain). It wrecks works around it (half of them in a storm, a third in a flood, all beside an eruption),
// wounds units with Health (never to death), and a city in it may lose a citizen. As in Civ 6, floods and
// eruptions leave the land richer: +1 Food on flooded flat land, +1 Food and +1 production around an eruption
// (each at most +2), for citizens who work the tile.
export const disastersOn = (state: GameState) => mechanicOn(state, 'disasters');
export type DisasterKind = 'storm' | 'flood' | 'eruption';
export const DISASTER_NAMES: Record<DisasterKind, string> = { storm: 'A storm', flood: 'A flood', eruption: 'An eruption' };
export const disasterIntensity = (state: GameState) => state.settings.disasters ?? 2;
/** The chance of a disaster this round, in percent. */
export const disasterChance = (state: GameState) => 3 * disasterIntensity(state) + 2 * (state.climate?.phase ?? 0);
const flat = (state: GameState, t: number) => state.terrain[t] === 'plains' || state.terrain[t] === 'desert';
/** Where each kind of disaster can strike. */
export function disasterSites(state: GameState, kind: DisasterKind): number[] {
  const g = gridOf(state), out: number[] = [];
  for (let t = 0; t < state.terrain.length; t++) {
    if (isWater(state, t)) continue;
    if (kind === 'eruption' ? state.terrain[t] === 'mountains' : kind === 'flood' ? flat(state, t) && g.neighbors(t).some(n => isWater(state, n)) : true) out.push(t);
  }
  return out;
}
/** A disaster strikes at a tile: works wrecked, units wounded, citizens lost, and (floods, eruptions) richer land. */
export function strikeDisaster(state: GameState, kind: DisasterKind, at: number) {
  const g = gridOf(state), area = [at, ...g.neighbors(at)].filter(t => !isWater(state, t));
  const hits = kind === 'flood' ? area.filter(t => flat(state, t)) : area;
  const wreck = kind === 'eruption' ? 1 : kind === 'storm' ? 1 / 2 : 1 / 3;
  let wrecked = 0, lost = 0, hurt = 0;
  const terr = territory(state);
  withRng(state, r => {
    for (const t of hits) {
      if (state.works?.[t] && (wreck >= 1 || r.next() < wreck)) { delete state.works[t]; wrecked++; }
      const c = cityAt(state, t);
      if (c && populationOn(state) && (c.size ?? 1) > 1 && r.next() < 1 / 3) { c.size = (c.size ?? 1) - 1; lost++; }
    }
  });
  if (healthOn(state)) for (const u of Object.values(state.units).sort((a, b) => a.id - b.id)) {
    if (!hits.includes(u.tile) || u.domain === 'water') continue;
    const hp = unitHp(state, u), dmg = Math.round(maxHp(state, u) * (kind === 'eruption' ? 0.5 : 0.25));
    if (hp <= 1) continue;
    u.hp = Math.max(1, hp - dmg); hurt++;
  }
  const richer = kind === 'flood' ? hits : kind === 'eruption' ? hits.filter(t => t !== at) : [];
  for (const t of richer) {
    const f = ((state.fertile ??= {})[t] ??= { food: 0, prod: 0 });
    f.food = Math.min(2, f.food + 1);
    if (kind === 'eruption') f.prod = Math.min(2, f.prod + 1);
  }
  const owner = terr[at] >= 0 ? state.cities[terr[at]]?.owner : undefined;
  const near = state.cities[terr[at]]?.name;
  event(state, 'disaster', `${DISASTER_NAMES[kind]} struck${near ? ` the land of ${near}` : ''}: ${[wrecked ? `${wrecked} ${wrecked === 1 ? 'work' : 'works'} wrecked` : '', lost ? `${lost} ${lost === 1 ? 'citizen' : 'citizens'} lost` : '', hurt ? `${hurt} ${hurt === 1 ? 'unit' : 'units'} hurt` : '', richer.length ? 'the land is richer for it' : ''].filter(Boolean).join(', ') || 'little was harmed'}.`, owner !== undefined ? [owner] : [], at, { disaster: kind });
}
/** End of a round: maybe a disaster. */
export function rollDisaster(state: GameState) {
  const pick = withRng(state, r => {
    if (r.int(100) >= disasterChance(state)) return undefined;
    const kinds = (['storm', 'flood', 'eruption'] as DisasterKind[]).map(k => [k, disasterSites(state, k)] as const).filter(([, s]) => s.length);
    if (!kinds.length) return undefined;
    const [kind, sites] = kinds[r.int(kinds.length)];
    return { kind, at: sites[r.int(sites.length)] };
  });
  if (pick) strikeDisaster(state, pick.kind, pick.at);
}
/** Natural disasters: the Food and production the land gained from floods and eruptions. */
export const fertileAt = (state: GameState, t: number) => state.fertile?.[t];
defineMechanic({ id: 'disasters', on: disastersOn, hooks: { afterYields: { order: 880, run: rollDisaster } } });
