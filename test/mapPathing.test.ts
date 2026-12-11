import { expect, it, vi } from 'vitest';
import { Grid } from '../src/core/grid';
import type { PlayerView, ViewUnit } from '../src/core/view';
import { planPath, routeTo } from '../src/client/pathing';
import { ui } from '../src/client/state';

vi.mock('../src/client/state', () => ({ ui: {} }));

function map(height: number) {
  ui.grid = new Grid({ width: 3, height, shape: 'square' });
  const mover = { id: 1, tile: 0, mine: true, domain: 'land', movement: 2 } as ViewUnit;
  const blocker = { ...mover, id: 2, tile: 1 };
  ui.view = { units: [mover, blocker], cities: [], unitTypes: {}, mechanics: {}, terrain: Array(3 * height).fill('plains') } as unknown as PlayerView;
  return { mover, blocker };
}

it('previews a detour around a friendly unit and orders its first steps', () => {
  const { mover } = map(2);
  const route = routeTo(mover, 2);
  expect(route.at(-1)).toBe(2);
  expect(route).not.toContain(1);
  expect(planPath(mover, 2)).toEqual(route.slice(0, 2));
});

it('reports no route in a blocked corridor but still allows a carrier as a destination', () => {
  const { mover, blocker } = map(1);
  expect(routeTo(mover, 2)).toEqual([]);
  expect(routeTo(mover, 1)).toEqual([]);
  ui.view!.terrain[1] = 'water';
  blocker.carrySpace = 1;
  expect(routeTo(mover, 1)).toEqual([1]);
  expect(routeTo(mover, 2)).toEqual([]);
});
