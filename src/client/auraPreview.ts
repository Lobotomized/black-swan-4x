import type { Grid } from '../core/grid';
import type { ViewAura, ViewUnit } from '../core/view';

type Unit = Pick<ViewUnit, 'id' | 'tile' | 'mine' | 'carriedBy' | 'auras'>;
export interface AuraMark { text: string; delta: number }

export function auraPreview(grid: Grid, units: readonly Unit[], selected: number | null, destination?: number) {
  const marks = new Map<number, AuraMark[]>();
  const source = units.find(u => u.id === selected);
  if (!source?.mine || !source.auras?.length) return marks;
  const others = units.filter(u => u.mine && u !== source && u.auras?.length);
  const covers = (a: ViewAura, from: number, to: number) => {
    const d = grid.distance(from, to);
    return d >= a.minDistance && d <= a.radius;
  };
  for (const unit of units) {
    if (!unit.mine || unit.carriedBy !== undefined) continue;
    const next = destination ?? source.tile, target = unit === source ? next : unit.tile;
    for (const aura of source.auras) {
      const here = covers(aura, source.tile, unit.tile), there = covers(aura, next, target);
      if (!here && !there) continue;
      let before = here ? aura.amount : 0, after = there ? aura.amount : 0;
      for (const ally of others) for (const other of ally.auras!) {
        if (other.stat !== aura.stat) continue;
        if (covers(other, ally.tile, unit.tile)) before = Math.max(before, other.amount);
        if (covers(other, ally.tile, target)) after = Math.max(after, other.amount);
      }
      const delta = after - before;
      if (!delta && (!there || aura.amount < after)) continue;
      const n = delta || after;
      const text = `${n > 0 ? '+' : ''}${n}${aura.percent ? '%' : ''} ${aura.stat}${delta ? (delta > 0 ? ' gained' : ' lost') : ''}`;
      const row = marks.get(unit.id) ?? [];
      row.push({ text, delta }); marks.set(unit.id, row);
    }
  }
  return marks;
}
