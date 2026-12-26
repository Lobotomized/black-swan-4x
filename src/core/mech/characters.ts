// A mechanic: characters. Split from engine.ts; engine.ts re-exports everything.
import { event, mechanicOn } from '../base/helpers';
import { withRng } from '../base/random';
import { Rng } from '../rng';
import { defineMechanic } from '../rules';
import { type Character, type City, type GameState, type PlayerState, STATS, STAT_MAX, type Unit } from '../types';

// ---------------------------------------------------------------- Characters and family tree
// Each realm has a ruler: a person with four stats (Wisdom, Valor, Charisma, Stewardship) and a few traits,
// each trait an effect from the grammar held while that ruler reigns. One turn is a year: rulers marry, have
// children, age and die, and the throne passes down the line (eldest child first, then that child's line, then
// the next child; then brothers and sisters; failing all, a distant cousin as regent). Children take after their
// parents, but not exactly: an heir may be better or worse.
export const charactersOn = (state: GameState) => mechanicOn(state, 'characters') && !!state.content.characters && !!state.characters;
export const characterAge = (state: GameState, c: Character) => (c.died ?? state.turn) - c.born;
export const alive = (c: Character | undefined): c is Character => !!c && c.died === undefined;
export function rulerOf(state: GameState, p: PlayerState): Character | undefined {
  // (Dynasties of Holy, Death and Nature keep their families here too)
  if (!(charactersOn(state) || mechanicOn(state, 'schoolDynasty')) || !state.characters || p.ruler === undefined) return undefined;
  return state.characters[p.ruler];
}
/** A stat of the realm's ruler (0 with the option off or no ruler). */
export const rulerStat = (state: GameState, p: PlayerState, stat: number) => rulerOf(state, p)?.stats[stat] ?? 0;
/** Who comes next after this person, in order: their children by age, each followed by that child's own line. */
export function descendants(state: GameState, c: Character): Character[] {
  const out: Character[] = [];
  const kids = c.children.map(id => state.characters![id]).filter(Boolean).sort((a, b) => a.born - b.born || a.id - b.id);
  for (const k of kids) { if (alive(k)) out.push(k); out.push(...descendants(state, k)); }
  return out;
}
/** The line of succession: descendants first, then brothers and sisters (and their lines). */
export function lineOf(state: GameState, p: PlayerState): Character[] {
  const r = rulerOf(state, p);
  if (!r) return [];
  const line = descendants(state, r);
  for (const par of r.parents ?? []) {
    const pc = state.characters![par];
    if (!pc) continue;
    for (const k of pc.children.map(id => state.characters![id]).filter(k => k && k.id !== r.id).sort((a, b) => a.born - b.born)) {
      if (alive(k) && !line.includes(k)) line.push(k);
      for (const d of descendants(state, k)) if (!line.includes(d)) line.push(d);
    }
    break;
  }
  return line;
}
export const heirOf = (state: GameState, p: PlayerState) => lineOf(state, p)[0];
export const clampStat = (n: number) => Math.max(0, Math.min(STAT_MAX, n));
export function addCharacter(state: GameState, c: Omit<Character, 'id'>): Character {
  const id = state.nextCharacter ?? 1;
  state.nextCharacter = id + 1;
  const ch: Character = { id, ...c };
  state.characters![id] = ch;
  return ch;
}
export function personName(state: GameState, r: Rng, p: PlayerState): string {
  const names = state.content.characters!.names;
  const taken = new Set(Object.values(state.characters!).filter(c => c.owner === p.id && alive(c)).map(c => c.name));
  for (let i = 0; i < 12; i++) { const n = r.pick(names); if (!taken.has(n)) return n; }
  return r.pick(names);
}
export function randomTraits(state: GameState, r: Rng, n: number): string[] {
  return r.shuffle(Object.keys(state.content.characters!.traits).sort()).slice(0, n);
}
export function spouseFor(state: GameState, r: Rng, p: PlayerState, of: Character): Character {
  const age = Math.max(16, characterAge(state, of) + r.range(-5, 5));
  const born = state.turn - age;
  const houses = state.content.characters!.houses.filter(h => h !== p.house);
  return addCharacter(state, { name: personName(state, r, p), house: r.pick(houses), owner: p.id, born, dies: born + r.range(50, 78), stats: STATS.map(() => r.range(1, 8)), traits: randomTraits(state, r, r.chance(0.5) ? 1 : 0), spouse: of.id, children: [] });
}
/** A child of these two: stats near their parents' average (give or take 2), and a parent's trait now and then. */
export function bear(state: GameState, r: Rng, p: PlayerState, a: Character, b: Character): Character {
  const stats = STATS.map((_, i) => clampStat(Math.round((a.stats[i] + b.stats[i]) / 2) + r.range(-2, 2)));
  const traits: string[] = [];
  for (const t of [...a.traits, ...b.traits]) if (traits.length < 3 && !traits.includes(t) && r.chance(0.4)) traits.push(t);
  if (traits.length < 3 && r.chance(0.35)) { const t = randomTraits(state, r, 4).find(x => !traits.includes(x)); if (t) traits.push(t); }
  // some die young
  const life = r.chance(0.08) ? r.range(1, 15) : r.range(50, 78);
  const kid = addCharacter(state, { name: personName(state, r, p), house: a.house, owner: p.id, born: state.turn, dies: state.turn + life, stats, traits, parents: [a.id, b.id], children: [] });
  a.children.push(kid.id); b.children.push(kid.id);
  return kid;
}
/** The ruler's traits are the realm's: put this ruler's in p.globalEffects (and take the last one's out). */
export function syncTraits(state: GameState, p: PlayerState) {
  const tr = state.content.characters!.traits;
  const all = new Set(Object.values(tr).map(t => t.effect));
  const r = rulerOf(state, p);
  p.globalEffects = p.globalEffects.filter(e => !all.has(e)).concat(alive(r) ? r.traits.map(t => tr[t]?.effect).filter((e): e is string => !!e) : []);
}
export function statLine(c: Character, than?: Character): string {
  return STATS.map((s, i) => `${s} ${c.stats[i]}${than ? (c.stats[i] > than.stats[i] ? ' ▲' : c.stats[i] < than.stats[i] ? ' ▼' : '') : ''}`).join(', ');
}
export function traitNames(state: GameState, c: Character): string {
  return c.traits.map(t => state.content.characters!.traits[t]?.name).filter(Boolean).join(', ');
}
export function crown(state: GameState, p: PlayerState, c: Character) {
  p.ruler = c.id;
  c.reign = [state.turn];
  syncTraits(state, p);
}
/** At the start: a ruler aged 25 to 35, their spouse, and a child aged 3 to 8, for every realm. From their own seed. */
export function setupDynasties(state: GameState) {
  if (!state.settings.mechanics?.characters || !state.content.characters) return;
  state.characters = {};
  state.nextCharacter = 1;
  const r = Rng.derive(state.seed, 'dynasty');
  const houses = r.shuffle([...state.content.characters.houses]);
  for (const p of state.players) {
    if (p.wild) continue;
    p.house = houses[p.id % houses.length];
    const born = state.turn - r.range(25, 35);
    const ruler = addCharacter(state, { name: personName(state, r, p), house: p.house, owner: p.id, born, dies: born + r.range(55, 75), stats: STATS.map(() => r.range(3, 8)), traits: randomTraits(state, r, 2), children: [] });
    const sp = spouseFor(state, r, p, ruler);
    ruler.spouse = sp.id;
    const kid = bear(state, r, p, ruler, sp);
    kid.born = state.turn - r.range(3, 8);
    kid.dies = Math.max(kid.dies, kid.born + 50);
    crown(state, p, ruler);
    ruler.reign = [state.turn];
  }
}
/** A year passes: deaths, the throne passing on, marriages and births. */
export function updateCharacters(state: GameState) {
  const chars = state.characters!;
  withRng(state, r => {
    for (const p of state.players) {
      if (!p.alive || p.wild || p.ruler === undefined) continue;
      // deaths
      const family = Object.values(chars).filter(c => c.owner === p.id && alive(c)).sort((a, b) => a.id - b.id);
      for (const c of family) if (c.dies <= state.turn) {
        c.died = state.turn;
        if (c.id !== p.ruler) event(state, 'dynasty', `${c.name} of House ${c.house} died, aged ${characterAge(state, c)}.`, [p.id], undefined, { character: c.id });
      }
      const old = chars[p.ruler];
      if (old && old.died !== undefined) {
        if (old.reign) old.reign[1] = state.turn;
        let heir = heirOf(state, p);
        const lead = `${old.name} of ${p.name} died, aged ${characterAge(state, old)}, after ${state.turn - (old.reign?.[0] ?? state.turn)} years on the throne.`;
        if (!heir) {
          const born = state.turn - r.range(28, 45);
          heir = addCharacter(state, { name: personName(state, r, p), house: p.house!, owner: p.id, born, dies: Math.max(state.turn + 5, born + r.range(50, 75)), stats: STATS.map(() => r.range(1, 5)), traits: [], children: [], regent: true });
        }
        crown(state, p, heir);
        const sum = (c: Character) => c.stats.reduce((a, b) => a + b, 0);
        const better = sum(heir) > sum(old) ? 'a stronger ruler' : sum(heir) < sum(old) ? 'a weaker ruler' : 'a ruler of equal mettle';
        const tr = traitNames(state, heir);
        event(state, 'dynasty', `${lead} ${heir.regent ? `With no heir, a distant cousin, ${heir.name}, aged ${characterAge(state, heir)}, takes the throne` : `${heir.name}, aged ${characterAge(state, heir)}, takes the throne`}: ${better} (${statLine(heir, old)})${tr ? `; ${tr}` : ''}.`, [], undefined, { character: heir.id, ruler: true });
      }
      // marriages and births: the ruler and the heir, once grown
      const heir = heirOf(state, p);
      for (const c of [chars[p.ruler], heir]) {
        if (!alive(c) || characterAge(state, c) < 18) continue;
        const sp = c.spouse !== undefined ? chars[c.spouse] : undefined;
        if (!alive(sp)) {
          if (characterAge(state, c) <= 55 && r.chance(0.2)) {
            const s = spouseFor(state, r, p, c);
            c.spouse = s.id;
            event(state, 'dynasty', `${c.name} of House ${c.house} married ${s.name} of House ${s.house}.`, [p.id], undefined, { character: c.id });
          }
          continue;
        }
        const shared = c.children.filter(k => chars[k]?.parents?.includes(sp.id)).length;
        if (characterAge(state, c) <= 50 && characterAge(state, sp) <= 48 && c.children.length < 5 && shared < 5 && r.chance(0.15)) {
          const kid = bear(state, r, p, c, sp);
          event(state, 'dynasty', `A child, ${kid.name}, was born to ${c.name} and ${sp.name}.`, [p.id], undefined, { character: kid.id });
        }
      }
    }
  });
}
/** The tutor verb: the heir (or the ruler) gains in a stat, for good. */
export function tutor(state: GameState, p: PlayerState, stat: number, amount: number) {
  if (!charactersOn(state)) return;
  const c = heirOf(state, p) ?? rulerOf(state, p);
  if (!c) return;
  c.stats[stat] = clampStat(c.stats[stat] + amount);
  event(state, 'dynasty', `${c.name} of ${p.name} was tutored: ${STATS[stat]} ${c.stats[stat]}.`, [p.id], undefined, { character: c.id });
}
/** Valor: a ruler of 7 or more lifts every roll of the realm's units by 1; one of 2 or less drags it down by 1. */
export function valorOf(state: GameState, u: Unit): number {
  if (!charactersOn(state)) return 0;
  const v = rulerOf(state, state.players[u.owner]) ? rulerStat(state, state.players[u.owner], 1) : 5;
  return v >= 7 ? 1 : v <= 2 ? -1 : 0;
}
/** Charisma (and Stewardship, with no Food): production in the capital. */
export function rulerProduction(state: GameState, c: City): number {
  if (!c.capital || !charactersOn(state)) return 0;
  const p = state.players[c.owner];
  return Math.floor(rulerStat(state, p, 2) / 3) + (state.settings.mechanics?.food ? 0 : Math.floor(rulerStat(state, p, 3) / 4));
}
defineMechanic({
  id: 'characters', on: charactersOn,
  hooks: {
    beforeYields: { order: 300, run: updateCharacters },
    thought: { order: 700, run: (state, p, cities, add) => { const ruler = rulerOf(state, p); if (ruler) add(`${ruler.name}'s Wisdom`, Math.floor(ruler.stats[0] / 3)); } },
  },
});
