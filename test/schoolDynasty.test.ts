// Dynasties of Holy, Death and Nature: kings and queens with seven numbers and two traits, three suitors to marry, and
// what the ruler gives (knowledge, mana, production, cheaper spells and units, and +1 or -1 on rolls).
import { describe, expect, it } from 'vitest';
import { DYNASTY_SCHOOLS, DYNASTY_STATS, DYNASTY_TRAITS, alive, heirOf, lanePower, manaIncome, resolveTurn, rulerOf, rulerIndustry, spawnUnit, spellFor, unitCost, unitCombat } from '../src/core/engine';
import { rulerRoll } from '../src/core/mech/schoolDynasty';
import { killUnit } from '../src/core/base/combat';
import { decideOrders } from '../src/ai/ai';
import { PRESETS, presetMechanics } from '../src/core/presets';
import { viewFor } from '../src/core/view';
import { createGame, resolveSetup } from '../src/gen/game';
import type { GameState, Mechanics, Orders } from '../src/core/types';

const preset = PRESETS.find(x => x.id === 'schooldynasty')!;
const mode = presetMechanics(preset) as Mechanics;
const game = (seed: number, extra: Partial<Mechanics> = {}, expansion = {}, ai = false) =>
  createGame({ seed, players: [{ isAI: ai }, { isAI: true }], prebuilt: 'schools', mechanics: { ...mode, settlerStart: false, ...extra }, expansion });
/** A whole round: every realm has its turn (one after the other in this mode). */
const turn = (s: GameState, mine?: Partial<Orders>) => { for (const t = s.turn; s.turn === t && s.winner === null;) resolveTurn(s, s.players.filter(p => p.alive).map(p => ({ ...decideOrders(s, p.id), ...(p.id === 0 ? mine : {}) }))); };
const ruler = (s: GameState, pid = 0) => rulerOf(s, s.players[pid])!;
/** Give the ruler these traits and numbers (all 0 but those named), and years to live. */
const crownWith = (s: GameState, traits: string[], stats: Record<string, number> = {}, pid = 0) => {
  const r = ruler(s, pid);
  r.traits = traits; r.stats = DYNASTY_STATS.map(x => stats[x.name] ?? 0); r.dies = s.turn + 60;
  return r;
};

describe('Dynasties of Holy, Death and Nature', () => {
  it('every realm starts with a grown, unmarried king or queen with seven numbers, two traits and three suitors', () => {
    const sexes = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const s = game(seed);
      for (const p of s.players) {
        const r = ruler(s, p.id), age = s.turn - r.born, suit = p.suits![r.id];
        sexes.add(r.sex!);
        expect(r.stats).toHaveLength(7); expect(new Set(r.traits).size).toBe(2);
        for (const t of r.traits) expect(DYNASTY_TRAITS[t]).toBeTruthy();
        expect(DYNASTY_TRAITS[r.traits[0]].flaw).toBeFalsy();
        expect(age).toBeGreaterThanOrEqual(18); expect(age).toBeLessThanOrEqual(22);
        expect(r.dies - s.turn).toBeGreaterThanOrEqual(10);
        expect(suit.offers.map(o => o.school)).toEqual(DYNASTY_SCHOOLS);
        // a king looks for a wife, a queen for a husband
        for (const o of suit.offers) { expect(o.sex).not.toBe(r.sex); expect(s.turn - o.born).toBeGreaterThanOrEqual(18); }
        // each is strong in the numbers of their own school; the best has a drawback
        for (const o of suit.offers) for (const [i, d] of DYNASTY_STATS.entries()) if (d.school) { if (d.school === o.school) expect(o.stats[i]).toBeGreaterThanOrEqual(5); else expect(o.stats[i]).toBeLessThanOrEqual(4); }
        const sum = (o: { stats: number[] }) => o.stats.reduce((a, b) => a + b, 0), best = [...suit.offers].sort((a, b) => sum(b) - sum(a))[0];
        expect(best.traits.some(t => DYNASTY_TRAITS[t].flaw) || s.turn - best.born >= 36).toBe(true);
      }
    }
    expect(sexes).toEqual(new Set(['m', 'f']));
  });

  it('a player marries the suitor they pick; turning all three down brings new ones after the wait', () => {
    const s = game(5, {}, { suitorWait: 3 }), p = s.players[0], r = crownWith(s, ['druid', 'protector']);
    turn(s, { marry: [{ person: r.id, pick: -1 }] });
    expect(p.suits![r.id]).toEqual({ offers: [], next: 4 });
    expect(viewFor(s, 0).dynasty!.suits).toEqual([{ person: r.id, next: 4, offers: [] }]);
    while (!p.suits![r.id].offers.length) { expect(s.turn).toBeLessThan(6); turn(s, { marry: [] }); }
    const want = p.suits![r.id].offers[2];
    turn(s, { marry: [{ person: r.id, pick: 2 }] });
    const sp = s.characters![r.spouse!];
    expect([sp.name, sp.house, sp.stats]).toEqual([want.name, want.house, want.stats]);
    expect(p.suits![r.id]).toBeUndefined();
    // nobody can marry someone else's suitors, or twice
    turn(s, { marry: [{ person: r.id, pick: 0 }, { person: 999, pick: 0 }] });
    expect(r.spouse).toBe(sp.id);
  });

  it('left alone, suitors wait; widowed, new ones come', () => {
    const s = game(6), p = s.players[0], r = crownWith(s, ['druid', 'protector']);
    const names = () => p.suits![r.id]?.offers.map(o => o.name), first = names();
    for (const o of p.suits![r.id].offers) o.dies = 99;
    turn(s, { marry: [] });
    expect(names()).toEqual(first);
    turn(s, { marry: [{ person: r.id, pick: 0 }] });
    s.characters![r.spouse!].dies = s.turn;
    turn(s, { marry: [] });
    expect(p.suits![r.id].offers).toHaveLength(3);
  });

  it('children take after both parents, are boys and girls, and the eldest inherits', () => {
    let kids = 0, girls = 0, flawed = 0, passed = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const s = game(seed, {}, {}, true);
      for (let i = 0; i < 60 && s.winner === null; i++) {
        const before = s.players.map(p => (p.alive ? { r: ruler(s, p.id), h: heirOf(s, p) } : undefined));
        turn(s);
        s.players.forEach((p, i) => {
          const b = before[i];
          if (!p.alive || !b || p.ruler === b.r.id || !b.h || !alive(b.h)) return;
          expect(p.ruler).toBe(b.h.id); passed++;
        });
      }
      for (const c of Object.values(s.characters!)) if (c.parents) {
        const [a, b] = c.parents.map(id => s.characters![id]);
        kids++; if (c.sex === 'f') girls++; if (DYNASTY_TRAITS[c.traits[1]].flaw) flawed++;
        c.stats.forEach((n, i) => expect(Math.abs(n - Math.round((a.stats[i] + b.stats[i]) / 2))).toBeLessThanOrEqual(2));
        expect(a.sex).not.toBe(b.sex); expect(new Set(c.traits).size).toBe(2);
      }
    }
    expect(kids).toBeGreaterThan(20); expect(passed).toBeGreaterThan(0);
    expect(girls / kids).toBeGreaterThan(0.25); expect(girls / kids).toBeLessThan(0.75);
    expect(flawed / kids).toBeGreaterThan(0.08); expect(flawed / kids).toBeLessThan(0.5);
  });

  it('Faith, Dread and Wildness give only knowledge; Grace, Malice and Bloom only mana; Industry only production', () => {
    const s = game(5), p = s.players[0];
    const read = () => ({ know: DYNASTY_SCHOOLS.map(t => lanePower(s, p, t).total), mana: DYNASTY_SCHOOLS.map(t => manaIncome(s, p, t)), prod: rulerIndustry(s, Object.values(s.cities).find(c => c.owner === 0)!) });
    crownWith(s, ['protector', 'martyr']);
    const none = read();
    DYNASTY_STATS.forEach((d, i) => {
      crownWith(s, ['protector', 'martyr'], { [d.name]: 7 });
      const now = read(), k = i % 3, more = (a: number[]) => a.map((n, j) => (j === k ? n + 2 : n));
      expect(now, d.name).toEqual({ know: d.gives === 'knowledge' ? more(none.know) : none.know, mana: d.gives === 'mana' ? more(none.mana) : none.mana, prod: d.gives === 'production' ? 2 : 0 });
    });
    crownWith(s, ['protector', 'martyr'], { Malice: 9 });
    const had = p.schoolMana?.death ?? 0, gain = manaIncome(s, p, 'death');
    expect(viewFor(s, 0).spellSchools!.find(x => x.id === 'death')!.gain).toBe(gain);
    turn(s, { casts: [] });
    expect(p.schoolMana!.death).toBe(had + gain);
  });

  it('the points for +1 follow the setting', () => {
    for (const [points, want] of [[1, 9], [3, 3], [10, 0]]) {
      const s = game(5, {}, { dynastyPoints: points });
      crownWith(s, ['protector', 'martyr'], { Industry: 9 });
      expect(rulerIndustry(s, Object.values(s.cities).find(c => c.owner === 0)!)).toBe(want);
    }
  });

  it('spell and unit costs follow the traits', () => {
    const s = game(5), p = s.players[0], city = Object.values(s.cities).find(c => c.owner === 0)!;
    const costs = () => Object.fromEntries(Object.values(s.content.spells!).map(x => [x.id, spellFor(s, p, x.id).treeCost]));
    crownWith(s, ['protector', 'martyr']);
    const base = costs();
    for (const [trait, school, f] of [['anointed', 'holy', 0.9], ['gravecaller', 'death', 0.9], ['druid', 'nature', 0.9], ['hereticHoly', 'holy', 1.1], ['hereticDeath', 'death', 1.1], ['hereticNature', 'nature', 1.1]] as const) {
      crownWith(s, [trait]);
      const now = costs();
      for (const sp of Object.values(s.content.spells!)) expect(now[sp.id], `${trait} ${sp.id}`).toBeCloseTo(base[sp.id] * (sp.tree === school ? f : 1), 5);
    }
    crownWith(s, ['protector']);
    expect([unitCost(s, city, 'hdnBoar'), unitCost(s, city, 'hdnSeaTurtle')]).toEqual([6, 20]);
    const other = unitCost(s, city, 'hdnSkeleton');
    crownWith(s, ['beastfriend']);
    expect([unitCost(s, city, 'hdnBoar'), unitCost(s, city, 'hdnSeaTurtle'), unitCost(s, city, 'hdnSkeleton')]).toEqual([4, 15, other]);
  });

  it('Protector, Greenblood and Coward change rolls where they should', () => {
    const s = game(5), city = Object.values(s.cities).find(c => c.owner === 0)!, far = s.terrain.findIndex((t, i) => t === 'plains' && i !== city.tile) ;
    const u = spawnUnit(s, 0, 'hdnSkeleton', city.tile)!;
    const at = (tile: number, land: string, role: 'attack' | 'defense', n = 5) => { u.tile = tile; s.terrain[tile] = land as never; const r = { value: n }; rulerRoll(s, u, role, r); return r.value; };
    crownWith(s, ['protector']);
    expect([at(city.tile, 'plains', 'defense'), at(city.tile, 'plains', 'attack'), at(far, 'plains', 'defense')]).toEqual([6, 5, 5]);
    crownWith(s, ['greenblood']);
    expect([at(far, 'forest', 'attack'), at(far, 'forest', 'defense'), at(far, 'plains', 'attack')]).toEqual([6, 6, 5]);
    crownWith(s, ['coward']);
    expect([at(far, 'plains', 'attack'), at(far, 'plains', 'defense'), at(far, 'plains', 'attack', 0)]).toEqual([4, 5, 0]);
  });

  it('a fight uses them: the attacker\'s roll drops by 1 under a Coward', () => {
    const fight = (traits: string[]) => {
      const s = game(5), city = Object.values(s.cities).find(c => c.owner === 0)!, tile = s.terrain.findIndex((t, i) => t === 'plains' && i !== city.tile);
      crownWith(s, traits); crownWith(s, ['martyr'], {}, 1);
      const a = spawnUnit(s, 0, 'hdnSkeleton', tile)!, b = spawnUnit(s, 1, 'hdnSkeleton', tile)!;
      a.attack = [{ value: 5 }, { value: 5 }]; b.defense = [{ value: 5 }, { value: 5 }]; b.attack = [{ value: 5 }, { value: 5 }];
      a.tile = tile; b.tile = tile;
      unitCombat(s, a, b, 'assault', tile, tile);
      return s.events.at(-1)!;
    };
    expect(fight(['martyr']).data).toMatchObject({ ra: 5, rb: 5 });
    const e = fight(['coward']);
    expect(e.data).toMatchObject({ ra: 4, rb: 5 }); expect(e.text).toContain('Coward -1');
  });

  it('Soul Taker gives 1 Death mana for each enemy unit killed, never for one of its own', () => {
    const s = game(5), p = s.players[0], tiles = s.terrain.map((t, i) => [t, i] as const).filter(([t]) => t === 'plains').map(([, i]) => i);
    crownWith(s, ['soulTaker']);
    const mine = spawnUnit(s, 0, 'hdnSkeleton', tiles[0])!, own = spawnUnit(s, 0, 'hdnSkeleton', tiles[1])!, foe = spawnUnit(s, 1, 'hdnSkeleton', tiles[2])!, foe2 = spawnUnit(s, 1, 'hdnSkeleton', tiles[3])!;
    const had = p.schoolMana?.death ?? 0;
    killUnit(s, foe, mine); killUnit(s, own, mine); killUnit(s, foe2);
    expect(p.schoolMana!.death).toBe(had + 1);
  });

  it('a Martyr\'s death gives the whole army +2 for five turns, then it is gone', () => {
    const s = game(5), city = Object.values(s.cities).find(c => c.owner === 0)!;
    crownWith(s, ['martyr']).dies = s.turn;
    const tile = s.terrain.findIndex((t, i) => t !== 'water' && i !== city.tile && !Object.values(s.units).some(u => u.tile === i));
    const u = spawnUnit(s, 0, 'hdnSkeleton', tile)!, id = u.id, base = u.attack.map(f => f.value), seen: number[] = [];
    for (let i = 0; i < 7; i++) {
      turn(s, { units: [], cities: [], casts: [] });
      const now = s.units[id];
      expect(now).toBeTruthy();
      seen.push(now.attack[0].value - base[0]);
    }
    expect(seen).toEqual([2, 2, 2, 2, 2, 0, 0]);
  });

  it('Frail die young and Deathless live long', () => {
    const years = { frail: [] as number[], deathless: [] as number[], none: [] as number[] };
    for (let seed = 1; seed <= 150; seed++) for (const p of game(seed).players) for (const o of p.suits![p.ruler!].offers)
      years[o.traits.includes('frail') ? 'frail' : o.traits.includes('deathless') ? 'deathless' : 'none'].push(o.dies - o.born);
    const mean = (n: number[]) => n.reduce((a, b) => a + b, 0) / n.length;
    expect(mean(years.frail)).toBeLessThan(45);
    expect(mean(years.deathless) - mean(years.none)).toBeGreaterThan(15);
  });

  it('no two people alive share a name (and so a face), in any realm', () => {
    const s = game(9, {}, {}, true);
    for (let i = 0; i < 50 && s.winner === null; i++) {
      turn(s);
      const names = [...Object.values(s.characters!).filter(alive).map(c => c.name), ...s.players.flatMap(p => Object.values(p.suits ?? {}).flatMap(x => x.offers.map(o => o.name)))];
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it('players never see when anyone will die', () => {
    const s = game(5);
    turn(s);
    expect(JSON.stringify([0, 1].map(i => viewFor(s, i)))).not.toMatch(/"dies"/);
  });

  it('needs the three trees and the spellbook, and gives way to Characters', () => {
    for (const m of [{ ...mode, spells: false }, { ...mode, schoolTrees: false }, { ...mode, characters: true }]) expect(resolveSetup({ seed: 3, mechanics: m }).mechanics.schoolDynasty).toBe(false);
    expect(resolveSetup({ seed: 3, mechanics: mode }).mechanics.schoolDynasty).toBe(true);
  });

  it('off leaves no trace: the spellbook game as it was', () => {
    const book = presetMechanics(PRESETS.find(x => x.id === 'schoolspells')!) as Mechanics;
    const s = game(7, { schoolDynasty: false }), t = createGame({ seed: 7, players: [{ isAI: false }, { isAI: true }], prebuilt: 'schools', mechanics: { ...book, settlerStart: false } });
    for (let i = 0; i < 5; i++) { turn(s); turn(t); }
    expect(JSON.stringify(s)).toBe(JSON.stringify(t));
    expect(s.characters).toBeUndefined(); expect(s.settings.dynasty).toBeUndefined(); expect(s.players[0].ruler).toBeUndefined();
    expect(viewFor(s, 0).dynasty).toBeNull();
  });

  it('Random rolls after everything else, so no older roll changes', () => {
    const older = { shrineHoly: 'random', altarHoly: 'random', peace: 'random' } as const;
    for (const seed of [1, 2, 3, 4]) {
      const a = resolveSetup({ seed, mechanics: { ...mode, ...older, schoolDynasty: false } }), b = resolveSetup({ seed, mechanics: { ...mode, ...older, schoolDynasty: 'random' }, expansion: { dynastyPoints: 'random', suitorWait: 'random' } });
      expect({ ...b.mechanics, schoolDynasty: false }).toEqual(a.mechanics);
      expect(b.expansion.dynastyPoints).toBeGreaterThanOrEqual(1); expect(b.expansion.dynastyPoints).toBeLessThanOrEqual(10);
      expect(b.expansion.suitorWait).toBeGreaterThanOrEqual(1); expect(b.expansion.suitorWait).toBeLessThanOrEqual(20);
    }
  });
});
