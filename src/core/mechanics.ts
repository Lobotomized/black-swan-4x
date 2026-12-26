// The one place that says how the optional mechanics depend on each other.
// The start menu greys an option out from it, resolveSetup switches an option off from it,
// and the engine asks it whether a mechanic is in play. Add a new dependency here and nowhere else.
import { WIN_IDS, type Mechanics } from './types';

export type MechanicId = keyof Mechanics;

export interface MechanicRule {
  /** every one of these must be on as well (and in play: their own needs count too) */
  requires?: MechanicId[];
  /** at least one of these must be on as well */
  requiresAny?: MechanicId[];
  /** off whenever any of these is on (one choice of several, such as real time and turn by turn) */
  excludedBy?: MechanicId[];
}

export const MECHANIC_RULES: Partial<Record<MechanicId, MechanicRule>> = {
  // turn order
  realtime: { excludedBy: ['sequential'] },
  instantMoves: { requires: ['sequential'] },
  health: { requires: ['sequential'] },
  ranged: { requires: ['sequential'] },
  shootAfterMove: { requires: ['ranged', 'instantMoves'] },
  civCombat: { requires: ['health'] },
  civUnits: { requires: ['civCombat'] },
  // sight
  unitVision: { requires: ['fog'] },
  // the knowledge tree
  science: { requires: ['openTree'] },
  civTech: { requires: ['science'] },
  civTree: { requires: ['civTech'] },
  starterTree: { requires: ['science'], excludedBy: ['civTech'] },
  diceClassBonus: { requires: ['starterTree'], excludedBy: ['civCombat'] },
  // high ground works on the dice: not with Strength battles
  highGround: { excludedBy: ['civCombat'] },
  // unit levels: the choice and shared experience only mean something with levels
  levelChoice: { requires: ['unitLevels'] },
  levelShared: { requires: ['unitLevels'] },
  schoolTrees: { requires: ['science'], excludedBy: ['civTech', 'starterTree'] },
  // map resources that feed the Holy, Death and Nature trees
  altarNature: { requires: ['schoolTrees'] },
  altarDeath: { requires: ['schoolTrees'] },
  altarHoly: { requires: ['schoolTrees'] },
  // shrines: mana for those trees' spells
  shrineNature: { requires: ['schoolTrees', 'spells'] },
  shrineDeath: { requires: ['schoolTrees', 'spells'] },
  shrineHoly: { requires: ['schoolTrees', 'spells'] },
  // a unit of the Nature tree
  civTechYields: { requires: ['civTree'] },
  civEmbark: { requires: ['civTree'] },
  civRoads: { requires: ['civTree', 'workers'] },
  civWorkerActions: { requires: ['civTree', 'workers'] },
  civPacts: { requires: ['civTree'], requiresAny: ['peace', 'trade', 'lore'] },
  // cities
  housing: { requires: ['population'] },
  civFood: { requires: ['population'] },
  civGrowth: { requires: ['population'] },
  workers: { requires: ['works'] },
  builderCharges: { requires: ['workers'] },
  traderRoads: { requires: ['tradeRoutes'] },
  tileWonders: { requires: ['civ6Wonders'] },
  theology: { requires: ['religion'] },
  climate: { requires: ['disasters'] },
  boosts: { requires: ['science'] },
  civ6Civics: { requires: ['cultureTree', 'civTech'] },
  civ6Governments: { requires: ['governments', 'civ6Civics'] },
  loyalty: { requires: ['population'] },
  envoys: { requires: ['cityStates'] },
  grievances: { requiresAny: ['peace', 'trade', 'lore'] },
  alliances: { requires: ['peace'] },
  civWorks: { requires: ['works'] },
  civWonders: { requires: ['wonders'] },
  civUpkeep: { requires: ['gold'] },
  civDeficit: { requires: ['gold'] },
  // Dynasties of Holy, Death and Nature: its numbers are those schools' power and mana; one ruling family at a time
  schoolDynasty: { requires: ['schoolTrees', 'spells'], excludedBy: ['characters'] },
  // ways to win
  winFood: { requires: ['food'] },
  winCulture: { requires: ['policies'] },
  winDiplo: { requires: ['peace'] },
  winReligion: { requires: ['religion'] },
  worldCongress: { requires: ['winDiplo'] },
  civDomination: { requires: ['winConquest'] },
  // Civilization VI
  civ6Tree: { requires: ['civTech'], excludedBy: ['civTree'] },
  civ6Units: { requires: ['civCombat'], excludedBy: ['civUnits'] },
  civ6Combat: { requires: ['civCombat'] },
  civ6Buildings: { excludedBy: ['civBuildings'] },
  civ6Wonders: { requires: ['wonders'], excludedBy: ['civWonders'] },
  districts: { requires: ['population'] },
};

const rule = (id: MechanicId): MechanicRule => MECHANIC_RULES[id] ?? {};

/** What an option needs, in words for the menu ("Needs X and Y"). Direct needs only. */
export const needsOf = (id: MechanicId): MechanicId[] => [...(rule(id).requires ?? [])];

/** Whether a mechanic is in play under these switches: it is on, and so is everything it needs, and nothing that rules it out. */
export function mechanicActive(m: Partial<Mechanics> | undefined, id: MechanicId, seen: Set<MechanicId> = new Set()): boolean {
  if (!m?.[id] || seen.has(id)) return false;
  seen.add(id);
  const r = rule(id);
  if (r.excludedBy?.some(x => m[x])) return false;
  if (r.requires && !r.requires.every(x => mechanicActive(m, x, new Set(seen)))) return false;
  if (r.requiresAny && !r.requiresAny.some(x => mechanicActive(m, x, new Set(seen)))) return false;
  return true;
}

/**
 * The switches a match is really played with: everything that cannot be in play is switched off, and a match
 * must be winnable, so with every way to win off, Conquest comes back on (before the options that hang on it are settled).
 */
export function settleSetup(m: Mechanics): Mechanics {
  settleMechanics(m, WIN_IDS);
  if (!WIN_IDS.some(id => m[id])) m.winConquest = true;
  settleMechanics(m);
  return m;
}

/** Switch off, in place, every mechanic that is on but cannot be in play. Returns the ones it switched off. */
export function settleMechanics(m: Mechanics, only?: readonly MechanicId[]): MechanicId[] {
  const off: MechanicId[] = [];
  for (let changed = true; changed;) {
    changed = false;
    for (const id of (only ?? Object.keys(m)) as MechanicId[]) if (m[id] && !mechanicActive(m, id)) { m[id] = false; off.push(id); changed = true; }
  }
  return off;
}

/**
 * Start menu: why an option is greyed out right now, if it is. A choice that is still Random does not grey anything;
 * only a parent that is surely off (or a rival that is surely on) does.
 */
export function blockedBy(choices: Partial<Record<MechanicId, boolean | 'random'>>, id: MechanicId, seen: Set<MechanicId> = new Set()): MechanicId | undefined {
  if (seen.has(id)) return undefined;
  seen.add(id);
  const r = rule(id);
  for (const x of r.excludedBy ?? []) if (choices[x] === true) return x;
  for (const x of r.requires ?? []) if (choices[x] === false || blockedBy(choices, x, new Set(seen))) return x;
  if (r.requiresAny?.length && r.requiresAny.every(x => choices[x] === false || blockedBy(choices, x, new Set(seen)))) return r.requiresAny[0];
  return undefined;
}
