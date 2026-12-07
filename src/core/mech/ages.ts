// A mechanic: golden and dark ages (optional), as in Civilization VI.
import { event, mechanicOn } from '../base/helpers';
import { citiesOf } from '../base/world';
import { loyaltyOn } from '../mech/loyalty';
import { defineMechanic } from '../rules';
import type { GameState, PlayerState } from '../types';

// ---------------------------------------------------------------- Golden and dark ages (optional)
// Each realm gathers era score from historic moments: a new city (+1), a wonder (+4), a district (+1), reaching a new
// era of the Knowledge tree (+1, +3 for the first realm in the world), a governor appointed or promoted (+1), a
// pantheon (+1) or a religion (+2). The world's era is the era most realms have reached (the median of the highest era
// each knows). When it moves on, every realm's score is judged: under 4 a dark age, at 12
// or more a golden age (a heroic age if it follows a dark one), else a normal age; the score starts again.
// A golden age gives +10% production (heroic +20%) and, with Loyalty, +5 loyalty a round in every city (heroic +8); a
// dark age -10% production and -5 loyalty. The first era is a normal age for all.
export const agesOn = (state: GameState) => mechanicOn(state, 'ages');
export type AgeKind = 'normal' | 'golden' | 'dark' | 'heroic';
/** the thresholds of an era's score (Civ 6's rise a little each era; ours stay, since later eras bring no more moments) */
export const darkAt = (_era: number) => 4;
export const goldenAt = (_era: number) => 12;
export const AGE_PRODUCTION: Record<AgeKind, number> = { normal: 0, golden: 10, heroic: 20, dark: -10 };
export const AGE_LOYALTY: Record<AgeKind, number> = { normal: 0, golden: 5, heroic: 8, dark: -5 };
export const ageOf = (state: GameState, pid: number): AgeKind => state.players[pid]?.age?.kind ?? 'normal';
/** The world's era: the median of the highest Knowledge-tree era each living realm knows. */
export function worldEra(state: GameState): number {
  const k = state.content.knowledge;
  const tops = state.players.filter(p => p.alive && !p.wild && !p.minor).map(p => Math.max(1, ...p.known.map(id => k[id] && !k[id].tree ? k[id].tier : 1))).sort((a, b) => a - b);
  return tops.length ? tops[Math.floor((tops.length - 1) / 2)] : 1;
}
/** Historic moments of this realm not counted yet, with their score. */
function moments(state: GameState, p: PlayerState): [string, number, string][] {
  const out: [string, number, string][] = [], c = state.content;
  for (const x of citiesOf(state, p.id)) {
    out.push([`city:${x.id}`, 1, `${x.name} joined the realm`]);
    for (const b of x.buildings) if (c.buildings[b]?.wonder && !c.buildings[b]?.natural) out.push([`wonder:${b}`, 4, `${c.buildings[b].name} was raised`]);
  }
  for (const [t, d] of Object.entries(state.districts ?? {})) if (state.cities[d.city]?.owner === p.id) out.push([`district:${t}`, 1, `a district was built`]);
  const top = Math.max(1, ...p.known.map(id => c.knowledge[id] && !c.knowledge[id].tree ? c.knowledge[id].tier : 1));
  for (let e = 2; e <= top; e++) out.push([`era:${e}`, (state.ages?.firsts ?? []).includes(e) ? 1 : 3, `the realm entered era ${e}`]);
  for (const [id, g] of Object.entries(p.governors ?? {})) for (let r = 1; r <= (g?.rank ?? 0); r++) out.push([`gov:${id}:${r}`, 1, 'a governor title was spent']);
  if (p.faith?.pantheon) out.push(['pantheon', 1, 'a pantheon was founded']);
  if (p.faith?.founder) out.push(['religion', 2, 'a religion was founded']);
  const seen = new Set(p.age?.seen ?? []);
  return out.filter(([k]) => !seen.has(k));
}
/** End of the round: moments add to era score; when the world's era moves on, every realm's age is judged. */
function updateAges(state: GameState) {
  const realms = state.players.filter(p => p.alive && !p.wild && !p.minor);
  for (const p of realms) {
    const got = moments(state, p);
    if (!got.length) continue;
    const a = (p.age ??= { score: 0, kind: 'normal', seen: [] });
    for (const [k, n] of got) { a.seen.push(k); a.score += n; if (k.startsWith('era:') && n === 3) ((state.ages ??= { era: 1, firsts: [] }).firsts).push(Number(k.slice(4))); }
  }
  const era = worldEra(state), w = (state.ages ??= { era: 1, firsts: [] });
  if (era <= w.era) return;
  w.era = era;
  for (const p of realms) {
    const a = (p.age ??= { score: 0, kind: 'normal', seen: [] });
    const was = a.kind, s = a.score;
    a.kind = s >= goldenAt(era - 1) ? (was === 'dark' ? 'heroic' : 'golden') : s < darkAt(era - 1) ? 'dark' : 'normal';
    a.score = 0;
    event(state, 'age', `The world entered era ${era}. ${p.name} begins a${a.kind === 'normal' ? ' normal' : a.kind === 'dark' ? ' dark' : a.kind === 'heroic' ? ' heroic' : ' golden'} age (era score ${s}).`, [p.id]);
  }
}
defineMechanic({
  id: 'ages', on: agesOn,
  hooks: {
    afterYields: { order: 870, run: updateAges },
    cityParts: { order: 950, run: (state, c, what, add) => { if (what === 'loyalty' && loyaltyOn(state)) add(`a ${ageOf(state, c.owner)} age`, AGE_LOYALTY[ageOf(state, c.owner)]); } },
  },
  mods: { cityOutput: { order: 70, apply: (state, prod, c) => { const n = AGE_PRODUCTION[ageOf(state, c.owner)]; return n ? Math.max(0, Math.round(prod * (100 + n) / 100)) : prod; } } },
});
/** The realm's age as it sees it. */
export function ageView(state: GameState, p: PlayerState) {
  const era = state.ages?.era ?? 1;
  return { era, kind: ageOf(state, p.id), score: p.age?.score ?? 0, dark: darkAt(era), golden: goldenAt(era) };
}
