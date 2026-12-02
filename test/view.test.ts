import { describe, expect, it } from 'vitest';
import { resolveTurn, spawnUnit } from '../src/core/engine';
import { viewFor } from '../src/core/view';
import { createGame } from '../src/gen/game';
import { decideOrders } from '../src/ai/ai';

describe('information hiding', () => {
  it('a player never sees unexplored terrain, hidden thresholds, or unseen enemy faces', () => {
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
    // enemy unit placed in view with no seen faces shows only unknown faces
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
    if (seen) expect(seen.attack.every(f => f === null)).toBe(true);
  });
  it('the game over view reveals the map', () => {
    const s = createGame({ seed: 4, players: [{ isAI: true }, { isAI: true }] });
    while (s.winner === null && s.turn < 250) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
    const v = viewFor(s, 0);
    if (s.winner !== null) expect(v.terrain.every(t => t !== null)).toBe(true);
  });
});
