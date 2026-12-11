import { expect, it } from 'vitest';
import { cityTiles, foundCity, grantKnowledge, gridOf, resolveTurn } from '../src/core/engine';
import { viewFor } from '../src/core/view';
import { createGame } from '../src/gen/game';
import { discoveryCities, importantEvents, settlementPreview } from '../src/client/turnHelp';

const game = () => createGame({ seed: 31, players: [{ isAI: false }, { isAI: true }], prebuilt: 'schools', mechanics: { settlerStart: false, fog: false } });

it('starts an idle city from the queue and preserves FIFO order across saves and removals', () => {
  let s = game();
  const id = Object.values(s.cities).find(c => c.owner === 0)!.id;
  const buildings = viewFor(s, 0).cities.find(c => c.id === id)!.buildOptions!.filter(o => o.kind === 'building' && !o.blocked).slice(0, 3).map(o => o.id);
  expect(buildings).toHaveLength(3);
  resolveTurn(s, [{ player: 0, units: [], cities: [{ city: id, buildQueue: buildings }] }]);
  expect(s.cities[id].build).toBe(buildings[0]);
  s = JSON.parse(JSON.stringify(s));
  expect(viewFor(s, 0).cities.find(c => c.id === id)!.buildQueue).toEqual(buildings.slice(1));
  s.cities[id].progress = 10000;
  resolveTurn(s, [{ player: 0, units: [], cities: [{ city: id, buildQueue: [buildings[2]] }] }]);
  expect(s.cities[id].buildings).toContain(buildings[0].slice(9));
  expect(s.cities[id].build).toBe(buildings[2]);
  expect(s.cities[id].buildQueue).toBeUndefined();
});

it('saves one queued item and starts it only after the current item completes', () => {
  let s = game();
  const city = Object.values(s.cities).find(c => c.owner === 0)!;
  const next = `unit:${s.content.settler}`;
  const option = viewFor(s, 0).cities.find(c => c.id === city.id)!.buildOptions!.find(o => o.label === 'School of Nature')!;
  resolveTurn(s, [{ player: 0, cities: [{ city: city.id, build: option.id, nextBuild: next }], units: [] }]);
  s = JSON.parse(JSON.stringify(s));
  const current = s.cities[city.id];
  expect(current.nextBuild).toBe(next);
  expect(current.build).toBe(option.id);
  current.progress = 10000;
  resolveTurn(s, []);
  expect(current.buildings).toContain(option.id.slice('building:'.length));
  expect(current.build).toBe(next);
  expect(current.progress).toBe(0);
  expect(current.nextBuild).toBeUndefined();
});

it('previews the same known territory as founding, without counting an already worked deposit', () => {
  const s = game(), g = gridOf(s), old = Object.values(s.cities).find(c => c.owner === 0)!;
  const tile = s.terrain.findIndex((t, i) => t !== 'water' && g.distance(i, old.tile) === 3 && Object.values(s.cities).every(c => g.distance(i, c.tile) >= 3));
  expect(tile).toBeGreaterThanOrEqual(0);
  old.radius = 3;
  const v = viewFor(s, 0);
  v.owner[tile] = old.id;
  v.deposits[tile] = 'iron';
  const preview = settlementPreview(v, g, tile);
  expect(preview.reason).toBe('');
  expect(preview.income.get('iron')).toBeUndefined();
  expect(preview.tiles.sort()).toEqual(cityTiles(s, foundCity(s, 0, tile, false)).sort());
});

it('lets the owner clear Up next without cancelling the current build', () => {
  const s = game(), city = Object.values(s.cities).find(c => c.owner === 0)!;
  const build = viewFor(s, 0).cities.find(c => c.id === city.id)!.buildOptions!.find(o => o.label === 'School of Nature')!.id;
  city.build = build; city.nextBuild = `unit:${s.content.settler}`;
  resolveTurn(s, [{ player: 0, units: [], cities: [{ city: city.id, nextBuild: null }] }]);
  expect(city.build).toBe(build);
  expect(city.nextBuild).toBeUndefined();
});

it('offers eligible production cities after research and records the exact delivered reward', () => {
  const s = game(), p = s.players[0];
  grantKnowledge(s, p, 'hdnFaeriesK', 'science');
  const v = viewFor(s, 0), e = v.events.find(e => e.data?.knowledge === 'hdnFaeriesK')!;
  expect(discoveryCities(v, e).map(c => c.build)).toContain('unit:hdnFaeries');
  grantKnowledge(s, p, 'hdnAngelK', 'science');
  const news = importantEvents(viewFor(s, 0).events);
  const arrival = news.find(e => e.data?.reward === 'hdnAngel')!;
  expect(s.units[Number(arrival.data?.unit)].tile).toBe(arrival.tile);
  expect(importantEvents([{ ...e, kind: 'income' }])).toEqual([]);
});
