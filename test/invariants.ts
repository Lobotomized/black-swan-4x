// What must hold in every match, whatever the options: used by the tests that play many mixes of options.
import type { GameState } from '../src/core/types';

const finite = (x: unknown) => typeof x !== 'number' || Number.isFinite(x);
/** Impossible states: units off the map or of a fallen realm, two cities on a tile, numbers that are not numbers, unknown effects, a wonder standing twice. */
export function problems(s: GameState): string[] {
  const e: string[] = [];
  for (const u of Object.values(s.units)) {
    if (!(u.tile >= 0 && u.tile < s.terrain.length)) e.push(`unit ${u.id} off the map`);
    if (u.owner !== s.wild && !s.players[u.owner]?.alive) e.push(`unit ${u.id} of a fallen realm`);
  }
  const at = new Set<number>();
  for (const c of Object.values(s.cities)) {
    if (!s.players[c.owner]?.alive) e.push(`${c.name} held by a fallen realm`);
    if (at.has(c.tile)) e.push(`two cities on tile ${c.tile}`);
    at.add(c.tile);
    if (!finite(c.progress)) e.push(`${c.name} progress ${c.progress}`);
  }
  for (const p of s.players) {
    for (const [k, v] of Object.entries(p.resources)) if (!finite(v)) e.push(`${p.name} ${k}=${v}`);
    if (!finite(p.culture)) e.push(`${p.name} culture ${p.culture}`);
    for (const g of p.globalEffects) if (!s.content.effects[g]) e.push(`${p.name} holds unknown effect ${g}`);
  }
  const held = new Map<string, number>();
  for (const c of Object.values(s.cities)) for (const b of c.buildings) if (s.content.buildings[b]?.wonder && !s.content.buildings[b]?.natural) held.set(b, (held.get(b) ?? 0) + 1);
  for (const [b, n] of held) if (n > 1) e.push(`wonder ${b} stands ${n} times`);
  return e;
}

