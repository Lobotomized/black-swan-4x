// A mechanic: Dynasties of Holy, Death and Nature. Each realm is ruled by a king or a queen: a person with seven numbers
// (0 to 10) and two traits, all from birth. Three numbers give only knowledge (power toward a school's tree), three give
// only mana of a school, and one gives production in the capital. One turn is a year: rulers and heirs marry one of three
// suitors (a player picks), have children, age and die, and the eldest child inherits. Only whoever reigns counts; the
// one they marry matters through the children, who take after both.
// The family itself (who is whose child, the line of succession) is kept as Characters keeps it (characters.ts).
import { addWard } from '../base/verbs';
import { event, mechanicOn } from '../base/helpers';
import { withRng } from '../base/random';
import { cityAt, unitsOf } from '../base/world';
import { Rng } from '../rng';
import { defineMechanic } from '../rules';
import type { Character, City, GameState, Orders, PlayerState, Sex, Suitor, Unit } from '../types';
import { addCharacter, alive, characterAge, clampStat, heirOf, rulerOf } from './characters';

export const schoolDynastyOn = (state: GameState) => mechanicOn(state, 'schoolDynasty') && !!state.characters;

export type School = 'holy' | 'death' | 'nature';
export const DYNASTY_SCHOOLS: School[] = ['holy', 'death', 'nature'];
const SCHOOL_NAME: Record<School, string> = { holy: 'Holy', death: 'Death', nature: 'Nature' };
/** The seven numbers, in the order a person's `stats` holds them: what each gives, and of which school. */
export const DYNASTY_STATS: { name: string; short: string; gives: 'knowledge' | 'mana' | 'production'; school?: School }[] = [
  { name: 'Faith', short: 'F', gives: 'knowledge', school: 'holy' },
  { name: 'Dread', short: 'D', gives: 'knowledge', school: 'death' },
  { name: 'Wildness', short: 'W', gives: 'knowledge', school: 'nature' },
  { name: 'Grace', short: 'G', gives: 'mana', school: 'holy' },
  { name: 'Malice', short: 'M', gives: 'mana', school: 'death' },
  { name: 'Bloom', short: 'B', gives: 'mana', school: 'nature' },
  { name: 'Industry', short: 'I', gives: 'production' },
];
const statOf = (gives: 'knowledge' | 'mana' | 'production', school?: string) => DYNASTY_STATS.findIndex(s => s.gives === gives && s.school === school);

/** What a trait changes. Every trait is held from birth, and counts only while its bearer reigns. */
export interface DynastyTrait {
  id: string; name: string; text: string;
  /** a flaw takes the place of the second trait */
  flaw?: boolean;
  /** what this school's spells cost, in % more (or less) */
  spells?: { school: School; pct: number };
  /** production off the cost of these units */
  cheaper?: Record<string, number>;
}
const pct = 10;
export const MARTYR = { amount: 2, turns: 5 };
export const DYNASTY_TRAITS: Record<string, DynastyTrait> = Object.fromEntries(([
  { id: 'martyr', name: 'Martyr', text: `When they die on the throne, every unit of your army gets +${MARTYR.amount} on its battle dice for ${MARTYR.turns} turns.` },
  { id: 'anointed', name: 'Anointed', text: `Holy spells cost ${pct}% less.`, spells: { school: 'holy', pct: -pct } },
  { id: 'protector', name: 'Protector', text: 'Your units roll +1 when they defend in your own cities.' },
  { id: 'gravecaller', name: 'Gravecaller', text: `Death spells cost ${pct}% less.`, spells: { school: 'death', pct: -pct } },
  { id: 'soulTaker', name: 'Soul Taker', text: 'Every enemy unit your realm kills gives 1 Death mana.' },
  { id: 'deathless', name: 'Deathless', text: 'Lives about 20 years longer, but has fewer children.' },
  { id: 'druid', name: 'Druid', text: `Nature spells cost ${pct}% less.`, spells: { school: 'nature', pct: -pct } },
  { id: 'greenblood', name: 'Greenblood', text: 'Your units roll +1 on every die when they fight in a forest.' },
  { id: 'beastfriend', name: 'Beastfriend', text: 'Wild Boars cost 2 less production, Giant Sea Turtles 5 less.', cheaper: { hdnBoar: 2, hdnSeaTurtle: 5 } },
  { id: 'frail', name: 'Frail', text: 'Likely to die young.', flaw: true },
  ...DYNASTY_SCHOOLS.map(school => ({ id: `heretic${SCHOOL_NAME[school]}`, name: `Heretic (${SCHOOL_NAME[school]})`, text: `${SCHOOL_NAME[school]} spells cost ${pct}% more.`, flaw: true, spells: { school, pct } })),
  { id: 'coward', name: 'Coward', text: 'Your units attack with -1 on their roll.', flaw: true },
] as DynastyTrait[]).map(t => [t.id, t]));
const VIRTUES = Object.values(DYNASTY_TRAITS).filter(t => !t.flaw).map(t => t.id);
/** The kinds of flaw: Heretic is one kind, of a school rolled with it. */
const isFlaw = (id: string) => !!DYNASTY_TRAITS[id]?.flaw;
/** The share of people whose second trait is a flaw. */
const FLAW_CHANCE = 0.25;

const HOUSES: Record<School, string[]> = {
  holy: ['Aurelian', 'Sanctus', 'Lightmere', 'Goldspire', 'Whitecross', 'Dawnhold'],
  death: ['Morvane', 'Gravenor', 'Ashcroft', 'Blackbriar', 'Hollowell', 'Nightfen'],
  nature: ['Thornwood', 'Greenmantle', 'Oakhaven', 'Wildmoor', 'Fernleigh', 'Briarwyn'],
};
/** Fifty kings and fifty queens. Each name has one face, drawn at five ages (src/client/royals.ts, in the same order). */
export const DYNASTY_NAMES: Record<Sex, string[]> = {
  m: ['Aldric', 'Bertram', 'Cedric', 'Dorian', 'Edmund', 'Faramond', 'Godfrey', 'Hadrian', 'Isidor', 'Joram', 'Kasimir', 'Leofric', 'Magnus', 'Nikander', 'Osric', 'Percival', 'Quentin', 'Roland', 'Sigurd', 'Tancred', 'Ulric', 'Valerian', 'Wystan', 'Yorick', 'Alaric', 'Baldwin', 'Corvin', 'Emeric', 'Gawain', 'Ivo', 'Lucan', 'Theodric', 'Amadeo', 'Bohemond', 'Cassius', 'Demetrius', 'Evander', 'Fulk', 'Gideon', 'Harald', 'Idris', 'Jarek', 'Konrad', 'Lothar', 'Marek', 'Nestor', 'Orlando', 'Rurik', 'Silvan', 'Tiberius'],
  f: ['Adela', 'Beatrix', 'Cordelia', 'Damaris', 'Eleanor', 'Freya', 'Gisela', 'Helewise', 'Isolde', 'Jocasta', 'Katrin', 'Lucretia', 'Mathilda', 'Nerys', 'Ottilie', 'Philippa', 'Rosamund', 'Sabina', 'Theodora', 'Una', 'Viviane', 'Winifred', 'Ysolde', 'Zenobia', 'Aveline', 'Brunhild', 'Clemence', 'Emmeline', 'Guinevere', 'Ingrid', 'Melisende', 'Sunniva', 'Amara', 'Branwen', 'Calista', 'Dagny', 'Esmeralda', 'Fiora', 'Genevieve', 'Hildegard', 'Imara', 'Jessamine', 'Kerensa', 'Leonora', 'Morwenna', 'Nadia', 'Odette', 'Perpetua', 'Rowena', 'Seraphine'],
};

// ---------------------------------------------------------------- what the ruler gives
/** The one who reigns over this realm, with the option on. */
const reigning = (state: GameState, pid: number): Character | undefined => (schoolDynastyOn(state) && state.players[pid] ? rulerOf(state, state.players[pid]) : undefined);
/** Whether whoever reigns over this realm has a trait. */
export const rulerHas = (state: GameState, pid: number, trait: string): boolean => !!reigning(state, pid)?.traits.includes(trait);
/** How many points of a number give +1 of what it gives (a start-menu setting). */
export const dynastyPoints = (state: GameState): number => state.settings.dynasty?.points ?? 3;
const worth = (state: GameState, pid: number, stat: number) => Math.floor((reigning(state, pid)?.stats[stat] ?? 0) / dynastyPoints(state));
/** Power toward a school's tree each turn from the ruler (Faith, Dread, Wildness). */
export function rulerKnowledge(state: GameState, p: PlayerState, tree: string, add: (label: string, n: number) => void) {
  const i = statOf('knowledge', tree), r = reigning(state, p.id);
  if (i >= 0 && r) add(`${r.name}'s ${DYNASTY_STATS[i].name}`, worth(state, p.id, i));
}
/** Mana of a school each turn from the ruler (Grace, Malice, Bloom). */
export function rulerMana(state: GameState, p: PlayerState, tree: string): number {
  const i = statOf('mana', tree);
  return i >= 0 ? worth(state, p.id, i) : 0;
}
/** Production in the capital from the ruler (Industry). */
export const rulerIndustry = (state: GameState, c: City): number => (c.capital ? worth(state, c.owner, statOf('production')) : 0);
/** A school spell's mana cost, with the ruler's traits. */
export function rulerSpellCost(state: GameState, p: PlayerState, tree: string | undefined, cost: number): number {
  const change = (reigning(state, p.id)?.traits ?? []).reduce((n, t) => { const s = DYNASTY_TRAITS[t]?.spells; return n + (s?.school === tree ? s!.pct : 0); }, 0);
  return change && cost ? Math.max(1, Math.round(cost * (1 + change / 100))) : cost;
}
/** Production off a unit's cost, from the ruler's traits. */
export const rulerUnitDiscount = (state: GameState, pid: number, type: string): number => (reigning(state, pid)?.traits ?? []).reduce((n, t) => n + (DYNASTY_TRAITS[t]?.cheaper?.[type] ?? 0), 0);
/** What the ruler's traits do to a unit's roll here, each with its reason. */
function rollParts(state: GameState, u: Unit, role: 'attack' | 'defense'): { why: string; amount: number }[] {
  if (!reigning(state, u.owner)) return [];
  const has = (t: string) => rulerHas(state, u.owner, t);
  return [
    ...(has('protector') && role === 'defense' && cityAt(state, u.tile)?.owner === u.owner ? [{ why: 'Protector', amount: 1 }] : []),
    ...(has('greenblood') && state.terrain[u.tile] === 'forest' ? [{ why: 'Greenblood', amount: 1 }] : []),
    ...(has('coward') && role === 'attack' ? [{ why: 'Coward', amount: -1 }] : []),
  ];
}
/** Adds to a unit's roll what its ruler's traits do to it (never below 0). */
export function rulerRoll(state: GameState, u: Unit, role: 'attack' | 'defense', r: { value: number }) {
  const n = rollParts(state, u, role).reduce((s, x) => s + x.amount, 0);
  if (n) r.value = Math.max(0, r.value + n);
}
/** A realm killed an enemy's unit: Soul Taker's Death mana. */
export function soulTaken(state: GameState, pid: number, victim: Unit) {
  const p = state.players[pid];
  if (p && victim.owner !== pid && rulerHas(state, pid, 'soulTaker')) (p.schoolMana ??= {}).death = (p.schoolMana.death ?? 0) + 1;
}

// ---------------------------------------------------------------- people
const other = (s: Sex): Sex => (s === 'm' ? 'f' : 'm');
/** A name (and so a face) nobody in this match has had yet; once all fifty are used, one nobody alive bears. */
const nameFor = (state: GameState, r: Rng, sex: Sex, also: string[] = []): string => {
  const people = Object.values(state.characters!), waiting = [...also, ...state.players.flatMap(p => Object.values(p.suits ?? {}).flatMap(s => s.offers.map(o => o.name)))];
  const without = (names: string[]) => { const taken = new Set([...names, ...waiting]); return DYNASTY_NAMES[sex].filter(n => !taken.has(n)); };
  const fresh = without(people.map(c => c.name)), free = fresh.length ? fresh : without(people.filter(alive).map(c => c.name));
  return r.pick(free.length ? free : DYNASTY_NAMES[sex]);
};
/** Two traits do not go together: a long life with a short one, or cheaper and dearer spells of one school. */
const clash = (a: string, b: string) => a === b || [a, b].sort().join() === 'deathless,frail' || (!!DYNASTY_TRAITS[a].spells && DYNASTY_TRAITS[a].spells?.school === DYNASTY_TRAITS[b].spells?.school);
function rollTrait(r: Rng, flaw: boolean, beside?: string): string {
  const ok = (t: string) => !beside || !clash(t, beside);
  if (!flaw) return r.pick(VIRTUES.filter(ok));
  // each kind of flaw is as likely as the others, whatever school a heretic turns from
  const kind = r.pick(['frail', 'heretic', 'coward'].filter(k => k !== 'frail' || ok('frail')));
  return kind === 'heretic' ? r.pick(DYNASTY_SCHOOLS.map(s => `heretic${SCHOOL_NAME[s]}`).filter(ok)) : kind;
}
function rollTraits(r: Rng, flaw = r.chance(FLAW_CHANCE)): string[] {
  const first = rollTrait(r, false);
  return [first, rollTrait(r, flaw, first)];
}
/** A child's two traits: each parent's is passed on half the time, otherwise another is rolled; the second may be a flaw. */
function inheritTraits(r: Rng, a: Character, b: Character): string[] {
  const from = (c: Character, flaw: boolean, beside?: string) => {
    const has = c.traits.filter(t => isFlaw(t) === flaw && (!beside || !clash(t, beside)));
    return has.length && r.chance(0.5) ? r.pick(has) : rollTrait(r, flaw, beside);
  };
  const [x, y] = r.chance(0.5) ? [a, b] : [b, a];
  const first = from(x, false);
  return [first, from(y, r.chance(FLAW_CHANCE), first)];
}
/** How many years someone lives. */
function lifespan(r: Rng, traits: string[]): number {
  if (traits.includes('frail')) return r.range(20, 45);
  return r.range(50, 78) + (traits.includes('deathless') ? 20 : 0);
}
/** Seven numbers for someone of a house: strong in its school, weak in the others. */
function houseStats(r: Rng, school: School): number[] {
  return DYNASTY_STATS.map(s => (s.school === school ? r.range(5, 9) : s.school ? r.range(0, 4) : r.range(1, 7)));
}
const total = (c: { stats: number[] }) => c.stats.reduce((a, b) => a + b, 0);
export const traitWords = (traits: string[]) => traits.map(t => DYNASTY_TRAITS[t]?.name ?? t).join(', ');
export const titleOf = (c: { sex?: Sex }) => (c.sex === 'f' ? 'Queen' : 'King');

// ---------------------------------------------------------------- marriage
export const MARRY_AGES: [number, number] = [18, 55];
/** Turns to wait for new suitors after turning three down (a start-menu setting). */
export const suitorWait = (state: GameState): number => state.settings.dynasty?.wait ?? 5;
/** Who in this realm may marry now: its ruler and its heir, once grown and with no living husband or wife. */
function unwed(state: GameState, p: PlayerState): Character[] {
  const chars = state.characters!;
  return [chars[p.ruler!], heirOf(state, p)].filter((c): c is Character => alive(c) && characterAge(state, c) >= MARRY_AGES[0] && characterAge(state, c) <= MARRY_AGES[1] && !(c.spouse !== undefined && alive(chars[c.spouse])));
}
/** Three suitors, one from a Holy, a Death and a Nature house. The best of them has a drawback: a flaw, or many years. */
function rollSuitors(state: GameState, r: Rng, p: PlayerState, of: Character): Suitor[] {
  const sex = other(of.sex!), names: string[] = [];
  const out = DYNASTY_SCHOOLS.map((school): Suitor => {
    const name = nameFor(state, r, sex, names);
    names.push(name);
    const age = Math.min(40, Math.max(18, characterAge(state, of) + r.range(-6, 4)));
    const traits = rollTraits(r);
    return { name, sex, school, house: r.pick(HOUSES[school].filter(h => h !== p.house)), born: state.turn - age, dies: 0, stats: houseStats(r, school), traits };
  });
  const best = [...out].sort((a, b) => total(b) - total(a))[0];
  if (!best.traits.some(isFlaw)) {
    if (r.chance(0.5)) best.traits = [best.traits[0], rollTrait(r, true, best.traits[0])];
    else best.born = state.turn - Math.max(r.range(36, 42), state.turn - best.born);
  }
  for (const s of out) s.dies = Math.max(state.turn + r.range(5, 15), s.born + lifespan(r, s.traits));
  return out;
}
/** Suitors come to everyone who may marry and has none waiting; those of the dead, the wed and the no longer heirs go. */
function callSuitors(state: GameState, r: Rng, p: PlayerState, tell = true) {
  const who = unwed(state, p), had = p.suits ?? {};
  p.suits = {};
  for (const c of who) {
    const old = had[c.id];
    const standing = old?.offers.length === 3 && old.offers.every(s => s.dies > state.turn);
    if (old && (standing || (old.next ?? 0) > state.turn)) { p.suits[c.id] = old; continue; }
    p.suits[c.id] = { offers: rollSuitors(state, r, p, c) };
    if (tell) event(state, 'dynasty', `${c.name}, aged ${characterAge(state, c)}, may marry: three suitors wait for your answer.`, [p.id], undefined, { character: c.id });
  }
}
/** The choices made this turn: who marries whom (pick 0, 1 or 2), or turns all three down (-1). */
function marry(state: GameState, p: PlayerState, picks: NonNullable<Orders['marry']>) {
  for (const { person, pick } of picks) {
    const c = state.characters![person], suit = p.suits?.[person];
    if (!alive(c) || !suit?.offers.length || !unwed(state, p).includes(c)) continue;
    if (pick === -1) {
      p.suits![person] = { offers: [], next: state.turn + suitorWait(state) };
      event(state, 'dynasty', `${c.name} turned all three suitors down. Others will come on turn ${p.suits![person].next}.`, [p.id], undefined, { character: c.id });
      continue;
    }
    const s = suit.offers[pick];
    if (!s) continue;
    const spouse = addCharacter(state, { name: s.name, sex: s.sex, house: s.house, owner: p.id, born: s.born, dies: s.dies, stats: s.stats, traits: s.traits, spouse: c.id, children: [] });
    c.spouse = spouse.id;
    delete p.suits![person];
    event(state, 'dynasty', `${c.name} of House ${c.house} married ${spouse.name} of House ${spouse.house}.`, [p.id], undefined, { character: c.id });
  }
}
/** How good a match an AI realm finds a suitor: their numbers, their traits, and the years they have left for children. */
const matchWorth = (state: GameState, s: Suitor) => total(s) + s.traits.reduce((n, t) => n + (t === 'frail' ? -6 : isFlaw(t) ? -3 : 2), 0) - Math.max(0, state.turn - s.born - 28) * 0.6;
/** An AI realm's answers to the suitors waiting. */
export function chooseSuitors(state: GameState, p: PlayerState): NonNullable<Orders['marry']> {
  return Object.entries(p.suits ?? {}).filter(([, s]) => s.offers.length).map(([id, s]) => ({
    person: Number(id), pick: s.offers.map((o, i) => ({ i, n: matchWorth(state, o) })).sort((a, b) => b.n - a.n || a.i - b.i)[0].i,
  }));
}

// ---------------------------------------------------------------- the years
/** At the start: every realm has a young unmarried king or queen, with three suitors waiting. From their own seed. */
export function setupSchoolDynasties(state: GameState) {
  state.characters = {};
  state.nextCharacter = 1;
  const r = Rng.derive(state.seed, 'schoolDynasty');
  const houses = r.shuffle(DYNASTY_SCHOOLS.flatMap(school => HOUSES[school]));
  for (const p of state.players) {
    if (p.wild) continue;
    p.house = houses[p.id % houses.length];
    const sex: Sex = r.chance(0.5) ? 'f' : 'm', traits = rollTraits(r), born = state.turn - r.range(18, 22);
    const ruler = addCharacter(state, { name: nameFor(state, r, sex), sex, house: p.house, owner: p.id, born, dies: Math.max(state.turn + r.range(10, 20), born + lifespan(r, traits)), stats: DYNASTY_STATS.map(() => r.range(2, 6)), traits, children: [], reign: [state.turn] });
    p.ruler = ruler.id;
    callSuitors(state, r, p, false);
  }
}
/** A child of these two: a boy or a girl, each number near their parents' average (give or take 2). */
function bearChild(state: GameState, r: Rng, p: PlayerState, a: Character, b: Character): Character {
  const sex: Sex = r.chance(0.5) ? 'f' : 'm', traits = inheritTraits(r, a, b);
  const stats = a.stats.map((n, i) => clampStat(Math.round((n + b.stats[i]) / 2) + r.range(-2, 2)));
  // some die as children
  const life = r.chance(0.08) ? r.range(1, 15) : lifespan(r, traits);
  const kid = addCharacter(state, { name: nameFor(state, r, sex), sex, house: a.house, owner: p.id, born: state.turn, dies: state.turn + life, stats, traits, parents: [a.id, b.id], children: [] });
  a.children.push(kid.id); b.children.push(kid.id);
  return kid;
}
function passThrone(state: GameState, r: Rng, p: PlayerState, old: Character) {
  if (old.reign) old.reign[1] = state.turn;
  let heir = heirOf(state, p);
  if (!heir) {
    const sex: Sex = r.chance(0.5) ? 'f' : 'm', traits = rollTraits(r), born = state.turn - r.range(20, 35);
    heir = addCharacter(state, { name: nameFor(state, r, sex), sex, house: p.house!, owner: p.id, born, dies: Math.max(state.turn + 5, born + lifespan(r, traits)), stats: DYNASTY_STATS.map(() => r.range(0, 5)), traits, children: [], regent: true });
  }
  p.ruler = heir.id;
  heir.reign = [state.turn];
  const age = characterAge(state, heir), who = `${heir.name}, aged ${age},`;
  event(state, 'dynasty', `${titleOf(old)} ${old.name} of ${p.name} died, aged ${characterAge(state, old)}, after ${state.turn - (old.reign?.[0] ?? state.turn)} years on the throne. ${heir.regent ? `With no heir, a distant cousin, ${who}` : who} is now ${titleOf(heir)} (${DYNASTY_STATS.map((s, i) => `${s.name} ${heir!.stats[i]}`).join(', ')}; ${traitWords(heir.traits)}).`, [], undefined, { character: heir.id, ruler: true });
  if (old.traits.includes('martyr')) {
    // the ward counts from the coming turn, so it is there for whole turns
    const army = unitsOf(state, p.id);
    for (const u of army) addWard(u, { amount: MARTYR.amount, until: state.turn + 1 + MARTYR.turns, name: `Martyr ${old.name}` });
    if (army.length) event(state, 'ward', `${old.name} died a martyr: +${MARTYR.amount} on the battle dice of all ${p.name}'s units for ${MARTYR.turns} turns.`, []);
  }
}
/** Children born to a couple this year, by chance: fewer to the Deathless, none past 50 (or with a husband or wife past 48). */
function births(state: GameState, r: Rng, p: PlayerState, c: Character) {
  const sp = c.spouse !== undefined ? state.characters![c.spouse] : undefined;
  if (!alive(sp) || characterAge(state, c) > 50 || characterAge(state, sp) > 48) return;
  const few = c.traits.includes('deathless') || sp.traits.includes('deathless');
  if (c.children.length >= (few ? 2 : 5) || !r.chance(few ? 0.07 : 0.15)) return;
  const kid = bearChild(state, r, p, c, sp);
  event(state, 'dynasty', `A ${kid.sex === 'f' ? 'daughter' : 'son'}, ${kid.name}, was born to ${c.name} and ${sp.name} (${traitWords(kid.traits)}).`, [p.id], undefined, { character: kid.id });
}
/** A year passes: deaths, the throne passing on, births, and new suitors. */
function passYear(state: GameState) {
  const chars = state.characters!;
  withRng(state, r => {
    for (const p of state.players) {
      if (!p.alive || p.wild || p.ruler === undefined) continue;
      for (const c of Object.values(chars).filter(x => x.owner === p.id && alive(x) && x.dies <= state.turn).sort((a, b) => a.id - b.id)) {
        c.died = state.turn;
        if (c.id !== p.ruler) event(state, 'dynasty', `${c.name} of House ${c.house} died, aged ${characterAge(state, c)}.`, [p.id], undefined, { character: c.id });
      }
      const old = chars[p.ruler];
      if (!alive(old)) passThrone(state, r, p, old);
      const heir = heirOf(state, p);
      for (const c of [chars[p.ruler], heir]) if (alive(c)) births(state, r, p, c);
      callSuitors(state, r, p);
    }
  });
}

defineMechanic({
  id: 'schoolDynasty', on: schoolDynastyOn,
  hooks: {
    choices: { order: 550, run: (state, byPlayer) => { for (const [pid, o] of [...byPlayer].sort((a, b) => a[0] - b[0])) if (o.marry?.length && state.players[pid].alive) marry(state, state.players[pid], o.marry.slice(0, 4)); } },
    beforeYields: { order: 310, run: passYear },
    realmYields: { order: 170, run: (state, p) => {
      for (const school of DYNASTY_SCHOOLS) { const n = rulerMana(state, p, school); if (n) (p.schoolMana ??= {})[school] = (p.schoolMana[school] ?? 0) + n; }
    } },
  },
  // nothing to a unit's strength (the +1 or -1 is in the roll itself): only the battle report's note of why
  battle: { order: 360, mod: (state, u, ctx) => {
    const parts = rollParts(state, u, ctx.role);
    return parts.length ? { pct: 0, why: parts.map(x => `${x.why} ${x.amount > 0 ? '+' : ''}${x.amount}`) } : undefined;
  } },
});
