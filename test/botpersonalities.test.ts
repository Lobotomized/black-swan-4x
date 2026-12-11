// Bot personalities: each AI realm rolls a leaning, a favourite tree and its own tastes, which weight what it builds
// and researches. Off, every bot weighs everything the same way (the golden matches hold that).
import { describe, expect, it } from 'vitest';
import { createGame, resolveSetup } from '../src/gen/game';
import { BOT_STYLES, personaOf, resolveTurn } from '../src/core/engine';
import { decideOrders } from '../src/ai/ai';
import { PRESETS, presetMechanics, presetTree } from '../src/core/presets';
import { DEFAULT_MECHANICS, type Mechanics } from '../src/core/types';

const bots = (n: number) => Array.from({ length: n }, () => ({ isAI: true }));
const preset = PRESETS.find(p => p.id === 'schools')!;
const schools = (seed: number, botPersonalities: boolean, n = 4) => createGame({ seed, players: bots(n), prebuilt: presetTree(preset), mechanics: { ...(presetMechanics(preset) as unknown as Partial<Mechanics>), botPersonalities } });
/** What each bot first puts a city to that is not a settler, over the first 25 turns. */
function firstBuilds(s: ReturnType<typeof schools>): (string | undefined)[] {
  const first: (string | undefined)[] = s.players.map(() => undefined);
  while (s.turn <= 25 && s.winner === null) {
    const os = s.players.filter(p => p.alive).map(p => decideOrders(s, p.id));
    for (const o of os) for (const c of o.cities) if (c.build && c.build !== `unit:${s.content.settler}`) first[o.player] ??= c.build;
    resolveTurn(s, os);
  }
  return first;
}

describe('Bot personalities', () => {
  it('is on by default, and Random rolls both ways', () => {
    expect(DEFAULT_MECHANICS.botPersonalities).toBe(true);
    const s = createGame({ seed: 5, players: bots(4) });
    expect(s.players.filter(p => !p.minor && !p.wild).every(p => personaOf(s, p))).toBe(true);
    const seen = new Set<boolean>();
    for (let seed = 1; seed <= 30; seed++) seen.add(resolveSetup({ seed, mechanics: { botPersonalities: 'random' } }).mechanics.botPersonalities);
    expect([...seen].sort()).toEqual([false, true]);
  });

  it('off: no bot has a personality and the Chronicle says nothing of it', () => {
    const s = createGame({ seed: 5, players: bots(4), mechanics: { botPersonalities: false } });
    expect(s.players.every(p => personaOf(s, p) === undefined)).toBe(true);
    expect(s.events[0].text).not.toMatch(/personalit/);
  });

  it('on: each bot has one, the same every time for a seed, and the leanings vary', () => {
    const s = schools(7, true), t = schools(7, true);
    expect(s.events[0].text).toMatch(/bot personalities/);
    for (const p of s.players) {
      const a = personaOf(s, p)!, b = personaOf(t, t.players[p.id])!;
      expect(a.style).toBe(b.style); expect(a.lane).toBe(b.lane); expect(a.taste('x')).toBe(b.taste('x'));
      expect(['holy', 'death', 'nature']).toContain(a.lane);
      expect(a.taste('x')).toBeGreaterThanOrEqual(0.8); expect(a.taste('x')).toBeLessThanOrEqual(1.2);
    }
    const styles = new Set<string>(), lanes = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) { const g = schools(seed, true); for (const p of g.players) { styles.add(personaOf(g, p)!.style); lanes.add(personaOf(g, p)!.lane!); } }
    expect([...styles].sort()).toEqual([...BOT_STYLES].sort());
    expect(lanes.size).toBe(3);
  });

  it('Holy, Death and Nature: off, every bot opens with the same build; on, they differ', () => {
    let sameOff = 0, variedOn = 0;
    for (let seed = 1; seed <= 8; seed++) {
      if (new Set(firstBuilds(schools(seed, false))).size === 1) sameOff++;
      if (new Set(firstBuilds(schools(seed, true))).size > 1) variedOn++;
    }
    expect(sameOff).toBeGreaterThanOrEqual(6);
    expect(variedOn).toBeGreaterThanOrEqual(6);
  });

  it('a match with personalities plays to the end', () => {
    const s = schools(3, true, 3);
    while (s.winner === null && s.turn <= 150) resolveTurn(s, s.players.filter(p => p.alive).map(p => decideOrders(s, p.id)));
    expect(s.turn).toBeGreaterThan(20);
  });
});
