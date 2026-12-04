import { describe, expect, it } from 'vitest';
import { resolveTurn, spawnUnit } from '../src/core/engine';
import { viewFor } from '../src/core/view';
import { createGame } from '../src/gen/game';
import { decideOrders } from '../src/ai/ai';

describe('information hiding', () => {
  it('a player never sees unexplored terrain, hidden thresholds, or unseen face abilities', () => {
    const s = createGame({ seed: 21, players: [{ isAI: true }, { isAI: true }] });
    for (let t = 0; t < 15; t++) resolveTurn(s, s.players.map(p => decideOrders(s, p.id)));
    const v = viewFor(s, 0);
    const p = s.players[0];
    v.terrain.forEach((t, i) => { if (!p.explored[i]) expect(t).toBeNull(); });
    const json = JSON.stringify(v);
    expect(json).not.toContain('threshold');
    expect(json).not.toContain('"result"');
    // the full knowledge graph is never shipped
    expect(v.knowledge.length).toBe(p.known.length);
    // enemy face values are visible, but a face's ability stays hidden until seen
    const enemyCap = Object.values(s.cities).find(c => c.owner === 1)!;
    const u = spawnUnit(s, 1, Object.keys(s.content.units).find(id => id !== 'settler')!, enemyCap.tile);
    s.players[0].seenFaces[u.type] = { attack: [], defense: [] };
    s.players[0].explored[u.tile] = true;
    const own = Object.values(s.cities).find(c => c.owner === 0)!;
    spawnUnit(s, 0, 'settler', own.tile); // ensure player 0 exists on map
    const scout = spawnUnit(s, 0, 'settler', enemyCap.tile === 0 ? 1 : enemyCap.tile - 1);
    void scout;
    const v2 = viewFor(s, 0);
    const seen = v2.units.find(x => x.id === u.id);
    if (seen) {
      expect(seen.attack.map(f => f?.value)).toEqual(u.attack.map(f => f.value));
      seen.attack.forEach((f, i) => { if (u.attack[i].effect && !s.players[0].known.length) expect(f?.effect).toBeUndefined(); });
    }
  });
  it('the game over view reveals the map', () => {
    const s = createGame({ seed: 4, players: [{ isAI: true }, { isAI: true }] });
    while (s.winner === null && s.turn < 250) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
    const v = viewFor(s, 0);
    if (s.winner !== null) expect(v.terrain.every(t => t !== null)).toBe(true);
  });
});

describe('open tree cards say what each unlock does', () => {
  it('units list their abilities, buildings what they make, resources what needs them', () => {
    const s = createGame({ seed: 41, players: [{ isAI: true }, { isAI: true }], mechanics: { openTree: true, wonders: true, works: true } });
    const atlas = viewFor(s, 0).atlas!;
    for (const n of atlas) if (['unit', 'building', 'resource'].includes(n.kind)) expect(n.does.length).toBeGreaterThan(0);
    const unit = atlas.find(n => n.kind === 'unit' && s.content.units[s.content.knowledge[n.id].unlocks.unit!].effects.length)!;
    const e = s.content.effects[s.content.units[s.content.knowledge[unit.id].unlocks.unit!].effects[0]];
    expect(unit.does.join(' ')).toContain(e.text);
    const wonder = atlas.find(n => s.content.buildings[s.content.knowledge[n.id].unlocks.building ?? '']?.wonder)!;
    expect(wonder.does[0]).toMatch(/^A wonder/);
    expect(wonder.does.length).toBeGreaterThan(1);
  });
});
