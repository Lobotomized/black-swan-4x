// "Try it" in the version editor: a match on the version, with the thing being made already at hand. A unit stands beside
// your city with a foe to fight, a building stands in it, a discovery is learned, a spell is learned and paid for.
import { foundCity, freeTileNear, grantKnowledge, gridOf, revealAround, spawnUnit, visibleTiles } from '../core/engine';
import { manaPaid } from '../core/mech/shrines';
import type { GameState } from '../core/types';
import type { CustomSet } from './custom';
import { createGame } from './game';
import type { PaintedMap } from './paintedMap';
import { sourceOf, versionOptions } from './version';

export interface TrialOf { unit?: string; building?: string; discovery?: string; spell?: string }

export function makeTrial(set: CustomSet, seed: number, of: TrialOf = {}, map?: PaintedMap): GameState {
  const s = createGame(versionOptions(set, seed, [{ name: 'You', isAI: false }, { name: 'Rival', isAI: true }], map));
  if (!of.unit && !of.building && !of.discovery && !of.spell) return s;
  const c = s.content, me = s.players[0];
  // your capital stands already, so the match opens on the thing itself
  const settler = Object.values(s.units).find(u => u.owner === 0 && c.units[u.type].canFound);
  if (settler) { const at = settler.tile; delete s.units[settler.id]; delete me.settling; foundCity(s, 0, at, true); }
  const city = Object.values(s.cities).find(x => x.owner === 0)!, grid = gridOf(s);
  // yours goes beside the city, where it is easy to see
  const place = (owner: number, type: string, near: number, reach: number) => {
    const domain = c.units[type].domain;
    // a ship goes on the nearest water, however far
    const sea = domain === 'water' ? [...s.terrain.keys()].filter(t => s.terrain[t] === 'water').sort((a, b) => grid.distance(near, a) - grid.distance(near, b))[0] : undefined;
    const at = freeTileNear(s, sea ?? (owner === 0 ? grid.neighbors(near).find(t => s.terrain[t] !== 'water' && s.terrain[t] !== 'mountains') : undefined) ?? near, { id: -1, owner, domain }, reach);
    if (at === undefined) return undefined;
    revealAround(s, me, at, 2);
    return spawnUnit(s, owner, type, at);
  };
  const fighters = Object.values(c.units).filter(u => !u.canFound && !u.canWork && !u.monster && u.defense.length);
  const foot = fighters.filter(u => u.domain !== 'water').sort((a, b) => a.cost - b.cost)[0];
  const mine = place(0, of.unit ?? foot?.id ?? c.settler, city.tile, 3);
  if (mine) {
    // a foe a few steps off, that your unit can reach
    const domain = c.units[mine.type].domain, foe = domain === 'water' ? fighters.find(u => u.domain === 'water') ?? foot : foot;
    const far = grid.within(mine.tile, 3).filter(t => grid.distance(t, mine.tile) >= 2 && grid.distance(t, city.tile) >= 2 && !Object.values(s.cities).some(x => x.tile === t) && (s.terrain[t] === 'water') === (foe?.domain === 'water')).sort((a, b) => grid.distance(a, mine.tile) - grid.distance(b, mine.tile)); // near enough to see
    if (foe && far.length) place(1, foe.id, far[0], 1);
  }
  if (of.building) city.buildings.push(of.building);
  const learned = of.discovery ?? (of.spell ? (src => (src.from === 'discovery' ? src.id : undefined))(sourceOf(c, 'spell', of.spell)) : undefined);
  if (learned) grantKnowledge(s, me, learned, 'given to try it');
  if (of.spell) {
    const sp = c.spells![of.spell];
    for (const [r, n] of Object.entries(sp.cost)) me.resources[r] = (me.resources[r] ?? 0) + n * 5;
    if (sp.tree) {
      if (manaPaid(s, sp.tree)) (me.schoolMana ??= {})[sp.tree] = (sp.treeCost ?? 0) * 5;
      else ((me.lanes ??= {})[sp.tree] ??= { ponderTopic: '', ponder: {}, barren: [] }).research = { target: '', progress: (sp.treeCost ?? 0) * 5 };
    }
  }
  for (const t of visibleTiles(s, 0)) me.explored[t] = true;
  return s;
}
