import type { Grid } from '../core/grid';
import type { GameEvent } from '../core/types';
import type { PlayerView } from '../core/view';

export function settlementPreview(v: PlayerView, grid: Grid, tile: number) {
  const reason = !v.terrain[tile] ? 'Unexplored site.' : v.terrain[tile] === 'water' ? 'Cities need land.'
    : v.naturalWonders?.some(w => w.tile === tile) ? 'A natural wonder stands here.'
    : v.cities.some(c => grid.distance(c.tile, tile) < 3) ? 'Too close to another city.' : '';
  const tiles: number[] = [], income = new Map<string, number>();
  let food = 0;
  if (!reason) for (const t of grid.within(tile, v.foundingRadius ?? 1)) {
    if (!v.terrain[t]) continue;
    const owner = v.cities.find(c => c.id === v.owner[t]);
    if (v.owner[t] >= 0 && (!owner || (t !== tile && owner.claimedTiles?.includes(t)) || grid.distance(tile, t) >= grid.distance(owner.tile, t))) continue;
    tiles.push(t);
    if (owner?.mine) continue;
    const r = v.deposits[t];
    if (r) income.set(r, (income.get(r) ?? 0) + v.resourcePerDeposit);
    if (v.food && v.foodDeposits[t]) food += v.foodPerDeposit;
  }
  return { reason, tiles, income, food };
}

export function discoveryCities(v: PlayerView, e: GameEvent) {
  const ids = [e.data?.knowledge, ...(Array.isArray(e.data?.along) ? e.data.along : [])];
  return v.knowledge.filter(k => ids.includes(k.id)).flatMap(k =>
    Object.entries(k.unlocks).filter(([kind]) => kind === 'unit' || kind === 'building').flatMap(([kind, id]) => {
      const build = `${kind}:${id}`;
      return v.cities.filter(c => c.mine && c.buildOptions?.some(o => o.id === build && !o.blocked && o.affordable))
        .map(c => ({ city: c.id, name: c.name, build, label: c.buildOptions!.find(o => o.id === build)!.label }));
    }));
}

const notable = new Set(['unit', 'building', 'discovery', 'tech', 'stalled', 'wonder-lost', 'march', 'trade', 'capture', 'exhausted']);
export const importantEvents = (events: GameEvent[]) => events.filter(e => notable.has(e.kind));
