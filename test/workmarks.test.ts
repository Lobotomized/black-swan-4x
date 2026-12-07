// Works raised by Workers show on the map: the view lists them, with a kind the map has a mark for.
import { describe, expect, it } from 'vitest';
import { citiesOf, cityTiles, foundCity, unitsOf, resolveTurn, spawnUnit, unitAt, WORKER_RATE } from '../src/core/engine';
import { viewFor } from '../src/core/view';
import { PRESETS, presetMechanics } from '../src/core/presets';
import { createGame } from '../src/gen/game';
import { WORK_MARK } from '../src/client/cards';

const civ5 = PRESETS.find(p => p.id === 'civilization')!;

describe('works on the map', () => {
  it('a Farm a Worker raises in the Civilization mode is in the view, shown as a farm', () => {
    // (no barbarians: one walking by would cut the Worker down before its farm stands)
    const s = createGame({ seed: 7, players: [{ isAI: false }, { isAI: false }], mechanics: { ...presetMechanics(civ5), monstersLand: false, monstersAmphibious: false }, trees: civ5.trees, prebuilt: civ5.tree });
    const p = s.players[0];
    const settler = unitsOf(s, 0).find(x => x.type === s.content.settler)!; // the realm founds its capital itself
    foundCity(s, 0, settler.tile, true);
    const c = citiesOf(s, 0)[0];
    c.radius = 2; // room for a free tile beside the warriors that start next to it
    const farm = Object.values(s.content.works!).find(w => w.name === 'Farm')!;
    expect(farm).toBeDefined();
    p.known.push(...Object.keys(s.content.knowledge).filter(k => s.content.knowledge[k].unlocks.work === farm.id));
    let tile = cityTiles(s, c).find(t => t !== c.tile && farm.terrains.includes(s.terrain[t]) && !unitAt(s, t) && !s.works?.[t]);
    if (tile === undefined) { tile = cityTiles(s, c).find(t => t !== c.tile && !unitAt(s, t) && s.terrain[t] !== 'water')!; s.terrain[tile] = farm.terrains[0]; }
    const u = spawnUnit(s, 0, s.content.units.worker ? 'worker' : Object.values(s.content.units).find(d => d.canWork)!.id, tile);
    // (turn by turn, one realm at a time: each resolveTurn is one realm's step)
    resolveTurn(s, [{ player: 0, units: [{ unit: u.id, work: farm.id }], cities: [] }]);
    for (let i = 0; i < (Math.ceil(farm.cost / WORKER_RATE) + 2) * s.players.length && s.units[u.id]?.working; i++) resolveTurn(s, []);
    expect(s.works?.[tile]).toBe(farm.id);
    expect(s.units[u.id]?.tile).toBe(tile); // the Worker stays on its farm (the map draws works over units)

    const v = viewFor(s, 0);
    expect(v.works!.tiles).toContainEqual({ tile, id: farm.id, owner: 0 });
    expect(v.works!.types[farm.id].kind).toBe('harvest'); // a farm's mark, not the plain gear of a work that does nothing
    expect(WORK_MARK[v.works!.types[farm.id].kind]).toBe('❦');
  });

  it('every Civ 5 improvement has a mark of its own kind', () => {
    const s = createGame({ seed: 7, players: [{ isAI: false }, { isAI: false }], mechanics: { ...presetMechanics(civ5), civWorkerActions: true }, trees: civ5.trees, prebuilt: civ5.tree });
    const p = s.players[0];
    p.known.push(...Object.keys(s.content.knowledge).filter(k => s.content.knowledge[k].unlocks.work));
    const types = viewFor(s, 0).works!.types;
    const byName = Object.fromEntries(Object.values(types).map(w => [w.name, w.kind]));
    expect(byName).toMatchObject({ Farm: 'harvest', Mine: 'produce', 'Trading Post': 'gold', 'Lumber Mill': 'produce', Fort: 'fortify' });
    for (const w of Object.values(types)) expect(WORK_MARK[w.kind], w.name).toBeDefined();
  });
});
