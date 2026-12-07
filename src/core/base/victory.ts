// The core game: victory. Split from engine.ts; engine.ts re-exports everything.
import { captureCity, killUnit } from '../base/combat';
import { event, gridOf, isWater, mechanicOn, unitAt } from '../base/helpers';
import { unitSeenBy, visibleTiles } from '../base/sight';
import { citiesOf, cityAt, territory, unitsOf } from '../base/world';
import { alive } from '../mech/characters';
import { cityStatesOn, minorsOf } from '../mech/cityStates';
import { foodOn, foodSpare } from '../mech/food';
import { razeCity, razeOn } from '../mech/razeCities';
import { majorRealms, swayedRealms } from '../mech/religion';
import { victoryWonder, victoryWonderCity, wonderBuilders } from '../mech/winWonder';
import { type City, DEFAULT_VICTORY, type GameState, type Mechanics, type PlayerState } from '../types';

/** A realm whose capital was razed (Conquest): it ends, and its other cities are razed too. */
export function endRealm(state: GameState, loser: number, by: number) {
  const p = state.players[loser];
  p.alive = false;
  p.eliminatedTurn = state.turn;
  for (const u of unitsOf(state, loser)) if (state.units[u.id]) killUnit(state, u);
  for (const c of citiesOf(state, loser)) { razeCity(state, c); event(state, 'razed', `${c.name} was abandoned and razed.`, [], c.tile, { city: c.id, by }); }
}
export function destroyCapital(state: GameState, city: City, by: number) {
  const loser = city.owner;
  delete state.cities[city.id];
  const p = state.players[loser];
  p.alive = false;
  p.eliminatedTurn = state.turn;
  for (const u of unitsOf(state, loser)) if (state.units[u.id]) killUnit(state, u);
  for (const c of citiesOf(state, loser)) captureCity(state, c, by);
}
// ---------------------------------------------------------------- victory (each condition optional)

export const winOn = (state: GameState, id: keyof Mechanics) => !!(state.settings.mechanics ?? DEFAULT_MECHANICS_FALLBACK)[id];
export const DEFAULT_MECHANICS_FALLBACK: Partial<Mechanics> = { winConquest: true };
export const conquestOn = (state: GameState) => winOn(state, 'winConquest');
/** Civ 5 domination (with Conquest): a taken capital is just a city; win by holding every original capital. */
export const civDominationOn = (state: GameState) => mechanicOn(state, 'civDomination');
export const vset = (state: GameState): Required<NonNullable<GameState['settings']['victory']>> => ({ ...DEFAULT_VICTORY, ...state.settings.victory });
/** The land tile nearest the middle of the map, away from every capital. */
export function pickCentre(state: GameState): number {
  const grid = gridOf(state);
  // the first world only: its own centre (Two worlds draws the second beside it)
  let w = 0, h = 0;
  for (let t = 0; t < grid.cells; t++) for (const p of grid.polygon(t)) { if (p.x > w) w = p.x; if (p.y > h) h = p.y; }
  const mid = { x: w / 2, y: h / 2 };
  let best = 0, bd = Infinity;
  for (let t = 0; t < grid.cells; t++) {
    if (isWater(state, t) || cityAt(state, t)) continue;
    const c = grid.center(t);
    const d = (c.x - mid.x) ** 2 + (c.y - mid.y) ** 2;
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}
/** A realm's score: cities, discoveries, buildings, army, wealth, and acclaim. */
export function scoreOf(state: GameState, pid: number): number {
  const p = state.players[pid];
  if (!p.alive) return 0;
  const cities = citiesOf(state, pid);
  const units = unitsOf(state, pid).filter(u => u.type !== state.content.settler && u.expires === undefined).length;
  const wealth = Object.values(p.resources).reduce((s, n) => s + n, 0);
  return cities.length * 10 + p.known.length * 3 + cities.reduce((s, c) => s + c.buildings.reduce((n, b) => n + (state.content.buildings[b]?.natural ? 0 : state.content.buildings[b]?.wonder ? 8 : 2), 0), 0) + units + Math.floor(wealth / 25) + (p.acclaim ?? 0);
}
export function landShare(state: GameState, pid: number, terr = territory(state)): number {
  let land = 0, mine = 0;
  for (let t = 0; t < terr.length; t++) {
    if (isWater(state, t)) continue;
    land++;
    if (terr[t] >= 0 && state.cities[terr[t]]?.owner === pid) mine++;
  }
  return land ? Math.round((mine / land) * 100) : 0;
}
/** Who holds the centre: a unit standing on it, else the realm whose land it is. */
export function centreHolder(state: GameState, terr = territory(state)): number | undefined {
  const t = state.centreTile;
  if (t === undefined) return undefined;
  const u = unitAt(state, t);
  if (u) return u.owner;
  const c = terr[t] >= 0 ? state.cities[terr[t]] : undefined;
  return c?.owner;
}
export const stockOf = (state: GameState, p: PlayerState) => Object.values(p.resources).reduce((s, n) => s + n, 0);
export interface VictoryCondition {
  id: string; name: string; text: string;
  /** each living realm's progress: a value, the target, and a short label */
  progress: { player: number; value: number; target: number; label: string }[];
}
/** Every victory condition in play, with everyone's progress. All of it is public from the first turn. */
/** Science victory: the discoveries of the knowledge tree proper (not the Culture or Magic trees), and how many it takes. */
export const baseKnowledge = (state: GameState) => Object.values(state.content.knowledge).filter(k => !k.tree);
export const baseKnown = (state: GameState, p: PlayerState) => p.known.filter(k => state.content.knowledge[k] && !state.content.knowledge[k].tree).length;
export const scienceTarget = (state: GameState) => Math.max(1, Math.ceil(baseKnowledge(state).length * vset(state).sciencePct / 100));
/** Culture victory: completed policy branches (their crowns), and how many it takes (never more than there are). */
export const crownsOf = (p: PlayerState) => (p.policies ?? []).filter(x => x.startsWith('crown:')).length;
export const cultureTarget = (state: GameState) => Math.max(1, Math.min(vset(state).cultureBranches, Object.keys(state.content.policies?.branches ?? {}).length || 1));
/** World congress: the Diplomacy victory counts only for a realm that knows a discovery of the last third of the tree. */
export const worldCongressOn = (state: GameState) => mechanicOn(state, 'worldCongress');
export const congressTier = (state: GameState) => Math.ceil(Math.max(1, ...Object.values(state.content.knowledge).map(k => k.tier)) * 2 / 3);
export const congressOpen = (state: GameState, p: PlayerState) => !worldCongressOn(state) || p.known.some(k => (state.content.knowledge[k]?.tier ?? 0) >= congressTier(state));
/** Diplomacy victory: how many other living realms this one is at peace with. */
export const friendsOf = (state: GameState, p: PlayerState) => state.players.filter(q => q.alive && !q.wild && !q.minor && q.id !== p.id && p.truces[q.id] > state.turn).length;
export function victoryConditions(state: GameState): VictoryCondition[] {
  const v = vset(state), out: VictoryCondition[] = [];
  const alive = state.players.filter(p => p.alive && !p.minor);
  const terr = territory(state);
  const capitals = Object.values(state.cities).filter(c => c.capital && !state.players[c.owner]?.minor).length;
  const realms = state.players.filter(p => !p.wild && !p.minor);
  if (conquestOn(state) && civDominationOn(state)) {
    const origs = Object.values(state.cities).filter(c => c.original !== undefined && !state.players[c.original]?.minor);
    out.push({ id: 'conquest', name: 'Domination', text: 'Hold your own first capital and every rival\'s (as in Civ 5): a taken capital is just a city, and a realm lives on while it has a city.', progress: alive.map(p => ({ player: p.id, value: origs.filter(c => c.owner === p.id).length, target: origs.length, label: `${origs.filter(c => c.owner === p.id).length} of ${origs.length} original capitals` })) });
  } else if (conquestOn(state)) out.push({ id: 'conquest', name: 'Conquest', text: 'Take every rival capital: a realm whose capital falls is gone.', progress: alive.map(p => ({ player: p.id, value: realms.length - capitals, target: realms.length - 1, label: `${realms.filter(x => !x.alive).length} of ${realms.length - 1} rivals gone` })) });
  else out.push({ id: 'survival', name: 'Last realm standing', text: 'A realm ends when it loses its last city; a fallen capital just moves. The last realm left wins.', progress: alive.map(p => ({ player: p.id, value: citiesOf(state, p.id).length, target: 0, label: `${citiesOf(state, p.id).length} cities` })) });
  if (winOn(state, 'winDominion')) out.push({ id: 'dominion', name: 'Dominion', text: `Hold ${v.dominionPct}% of all land for ${v.holdTurns} rounds in a row.`, progress: alive.map(p => { const sh = landShare(state, p.id, terr); return { player: p.id, value: p.winTurns?.dominion ?? 0, target: v.holdTurns, label: `${sh}% of the land, held ${p.winTurns?.dominion ?? 0}/${v.holdTurns} rounds` }; }) });
  if (winOn(state, 'winScore')) out.push({ id: 'score', name: 'Score', text: `When turn ${v.scoreTurns} ends, the highest score wins (cities, discoveries, buildings, army, wealth).`, progress: alive.map(p => ({ player: p.id, value: scoreOf(state, p.id), target: 0, label: `score ${scoreOf(state, p.id)} · ${Math.max(0, v.scoreTurns - state.turn + 1)} turns left` })) });
  if (winOn(state, 'winCentre') && state.centreTile !== undefined) { const h = centreHolder(state, terr); out.push({ id: 'centre', name: 'Hold the centre', text: `Hold the marked centre tile (a unit on it, or inside your borders) for ${v.holdTurns} rounds in a row.`, progress: alive.map(p => ({ player: p.id, value: p.winTurns?.centre ?? 0, target: v.holdTurns, label: `${h === p.id ? 'holds it' : 'does not hold it'}, ${p.winTurns?.centre ?? 0}/${v.holdTurns} rounds` })) }); }
  if (winOn(state, 'winFood') && foodOn(state)) out.push({ id: 'food', name: 'Food surplus', text: `Have ${v.foodSurplus} spare Food for ${v.holdTurns} rounds in a row.`, progress: alive.map(p => ({ player: p.id, value: p.winTurns?.food ?? 0, target: v.holdTurns, label: `${foodSpare(state, p.id, terr)} spare, ${p.winTurns?.food ?? 0}/${v.holdTurns} rounds` })) });
  if (winOn(state, 'winScience')) out.push({ id: 'science', name: 'Science', text: `Know ${v.sciencePct}% of the knowledge tree (${scienceTarget(state)} of its ${baseKnowledge(state).length} discoveries).`, progress: alive.map(p => ({ player: p.id, value: baseKnown(state, p), target: scienceTarget(state), label: `${baseKnown(state, p)}/${scienceTarget(state)} discoveries` })) });
  if (winOn(state, 'winCulture')) out.push({ id: 'culture', name: 'Culture', text: `Complete ${cultureTarget(state)} policy ${cultureTarget(state) === 1 ? 'branch' : 'branches'} (every policy in them adopted).`, progress: alive.map(p => ({ player: p.id, value: crownsOf(p), target: cultureTarget(state), label: `${crownsOf(p)}/${cultureTarget(state)} branches complete` })) });
  if (winOn(state, 'winDiplo')) out.push({ id: 'diplo', name: 'Diplomacy', text: `${worldCongressOn(state) ? `Once you know a discovery of tier ${congressTier(state)} or higher (the world congress), be` : 'Be'} at peace with every other realm at once${cityStatesOn(state) && minorsOf(state).length ? `, and the ally of ${Math.ceil(minorsOf(state).length / 2)} of the ${minorsOf(state).length} city-states,` : ''} for ${v.diploTurns} rounds in a row.`, progress: alive.map(p => ({ player: p.id, value: p.winTurns?.diplo ?? 0, target: v.diploTurns, label: `at peace with ${friendsOf(state, p)} of ${alive.length - 1}, ${p.winTurns?.diplo ?? 0}/${v.diploTurns} rounds` })) });
  if (winOn(state, 'winReligion')) out.push({ id: 'religion', name: 'Religion', text: 'Found a religion, and have it followed by more than half the cities of every realm, yours included (as in Civ 6).', progress: alive.filter(p => !p.wild).map(p => ({ player: p.id, value: p.faith?.founder ? swayedRealms(state, p.id) : 0, target: majorRealms(state), label: p.faith?.founder ? `followed in ${swayedRealms(state, p.id)} of ${majorRealms(state)} realms` : 'no religion yet' })) });
  const gw = winOn(state, 'winWonder') ? victoryWonder(state) : undefined;
  if (gw) { const builds = wonderBuilders(state); out.push({ id: 'wonder', name: 'Wonder', text: `Finish the ${gw.name}, a wonder only one city in the world can raise (${gw.cost} production). Everyone is told when a city starts it.`, progress: alive.filter(p => !p.wild).map(p => { const b = builds.filter(x => x.city.owner === p.id).sort((x, y) => y.progress - x.progress)[0]; const has = !!victoryWonderCity(state, p.id); return { player: p.id, value: has ? gw.cost : b?.progress ?? 0, target: gw.cost, label: has ? 'raised' : b ? `building it in ${b.city.name}: ${b.progress}/${gw.cost}` : 'not started' }; }) }); }
  if (winOn(state, 'winStock')) out.push({ id: 'stock', name: 'Resource stockpile', text: `Hold ${v.stockpile} resources in total.`, progress: alive.map(p => ({ player: p.id, value: stockOf(state, p), target: v.stockpile, label: `${stockOf(state, p)}/${v.stockpile}` })) });
  return out;
}
export function eliminate(state: GameState, pid: number, by?: number) {
  const p = state.players[pid];
  if (!p.alive) return;
  p.alive = false;
  p.eliminatedTurn = state.turn;
  for (const u of unitsOf(state, pid)) if (state.units[u.id]) killUnit(state, u);
  for (const c of citiesOf(state, pid)) { if (by !== undefined && !razeOn(state)) captureCity(state, c, by); else delete state.cities[c.id]; }
  event(state, 'eliminated', `${p.name} is no more.`, []);
}
/** Realms a player knows of: met before, or seen now (a unit in sight, or a city on known land), or dealt with. */
export function realmsMet(state: GameState, p: PlayerState, vis = visibleTiles(state, p.id)): number[] {
  const met = new Set(p.met ?? []);
  for (const u of Object.values(state.units)) if (u.owner !== p.id && u.carriedBy === undefined && unitSeenBy(state, u, p.id, vis)) met.add(u.owner);
  for (const c of Object.values(state.cities)) if (c.owner !== p.id && p.explored[c.tile]) met.add(c.owner);
  for (const r of state.dealLog ?? []) { if (r.from === p.id) met.add(r.to); if (r.to === p.id) met.add(r.from); }
  for (const d of state.deals ?? []) { if (d.from === p.id) met.add(d.to); if (d.to === p.id) met.add(d.from); }
  return [...met].sort((a, b) => a - b);
}
export function meetRealms(state: GameState, p: PlayerState, vis: Set<number>) {
  const met = realmsMet(state, p, vis);
  if (met.length !== (p.met?.length ?? 0)) p.met = met;
}
