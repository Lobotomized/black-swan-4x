// Tech bonuses: discoveries of the hand-made trees (Starter, Civ 5, Civ 6, from src/gen) may carry `bonuses`, improvements
// besides what they unlock: a unit, a class of units or every unit (dice faces, movement), the cities with a building,
// every city, or the realm (production, ponder power, resources, gold, Food, city defence and radius).
// A building may hold bonuses of its own too (`bonuses` on its def, Holy, Death and Nature: the Living Wall and Bone
// Factory): they hold in each city that has it, whatever its owner knows.
// A match whose content has none runs none of this.
import { applyToUnit, onePowerOn } from '../base/effects';
import { cloneDie } from '../base/helpers';
import { statChanges } from '../base/pondering';
import { applyToCity } from '../base/verbs';
import { citiesOf, playerUnitStats, unitsOf } from '../base/world';
import { defineMechanic } from '../rules';
import type { Action, City, Content, GameState, KnowledgeBonus, PlayerState, Unit } from '../types';

const hasBonuses = new WeakMap<Content, boolean>();
/** Tech bonuses: some discovery of this match's tree carries bonuses. */
export function treeBonusesOn(state: GameState): boolean {
  const c = state.content;
  let on = hasBonuses.get(c);
  if (on === undefined) { on = Object.values(c.knowledge).some(k => !!k.bonuses?.length) || Object.values(c.buildings).some(b => !!b.bonuses?.length); hasBonuses.set(c, on); }
  return on;
}

/** The bonuses a realm holds now (from what it knows), with the name of the discovery each came from. */
export function bonusesOf(state: GameState, p: PlayerState): { from: string; b: KnowledgeBonus }[] {
  const out: { from: string; b: KnowledgeBonus }[] = [];
  for (const kid of p.known) { const k = state.content.knowledge[kid]; for (const b of k?.bonuses ?? []) out.push({ from: k.name, b }); }
  return out;
}

/** The bonuses that count for a realm: what it knows, then what the buildings of its cities hold (each kind once, named after it). */
function heldBonuses(state: GameState, p: PlayerState, cities: City[]): { from: string; b: KnowledgeBonus }[] {
  const out = bonusesOf(state, p), seen = new Set<string>();
  for (const c of cities) for (const id of c.buildings) {
    const d = state.content.buildings[id];
    if (!d?.bonuses?.length || seen.has(id)) continue;
    seen.add(id);
    for (const b of d.bonuses) out.push({ from: d.name, b });
  }
  return out;
}

/** The dice and movement changes of a unit bonus, as actions of the effect grammar. */
export function unitActions(state: GameState, b: KnowledgeBonus): Action[] {
  const dice = b.die === 'both' ? (onePowerOn(state) ? ['attack'] as const : ['attack', 'defense'] as const) : [b.die ?? 'attack'];
  const out: Action[] = [];
  for (const die of dice) {
    if (b.improve) out.push({ kind: 'improveFace', die, amount: b.improve });
    if (b.face) out.push({ kind: 'addFace', die, value: b.face });
    if (b.removeLowest) out.push({ kind: 'removeLowestFace', die });
  }
  if (b.raise) out.push({ kind: 'shiftFaces', amount: b.raise });
  if (b.movement) out.push({ kind: 'movement', amount: b.movement, temporary: false });
  return out;
}

/** A unit type improved for one realm: the ones it trains from now on, and the ones it has. */
function improveType(state: GameState, p: PlayerState, type: string, acts: Action[], name: string, text: string, kid: string) {
  if (!state.content.units[type] || !acts.length) return;
  const cur = playerUnitStats(state, p, type);
  const fake: Unit = { id: -1, owner: p.id, type, tile: 0, attack: cloneDie(cur.attack), defense: cloneDie(cur.defense), movement: cur.movement, tempMove: 0, shield: 0, startTile: 0, moved: false, domain: cur.domain, upgrades: 0 };
  for (const a of acts) applyToUnit(state, fake, a, { player: p.id, depth: 0 });
  const mod = { attack: fake.attack, defense: fake.defense, movement: fake.movement, domain: cur.domain };
  p.unitMods[type] = mod;
  for (const u of unitsOf(state, p.id)) if (u.type === type) { for (const a of acts) applyToUnit(state, u, a, { player: p.id, depth: 0 }); u.upgrades += 1; }
  const changes = statChanges(cur, mod, onePowerOn(state));
  p.upgrades.push({ topic: `knowledge:${kid}`, level: 0, name, text, turn: state.turn, subject: { unit: type }, changes: changes.length ? changes : [text] });
}

/** A city's share of a bonus's defence and radius (once per city and bonus). */
function fortify(state: GameState, c: City, b: KnowledgeBonus) {
  if (b.defense) applyToCity(state, c, { kind: 'cityDefense', value: b.defense });
  if (b.radius) applyToCity(state, c, { kind: 'cityRadius', amount: b.radius });
  if (b.raise) for (const f of c.defense) f.value = Math.max(0, f.value + b.raise);
}
const cityWide = (b: KnowledgeBonus) => b.scope === 'perCity' || b.scope === 'realm';

/** A realm learns a discovery: its unit bonuses, and the defence and radius of its cities. */
export function grantBonuses(state: GameState, p: PlayerState, kid: string) {
  const k = state.content.knowledge[kid];
  for (const b of k?.bonuses ?? []) {
    if (b.scope === 'units') for (const t of b.units ?? []) improveType(state, p, t, unitActions(state, b), k.name, b.text, kid);
    else if (b.defense || b.radius || b.raise) for (const c of citiesOf(state, p.id)) if (cityWide(b) || (b.building && c.buildings.includes(b.building))) fortify(state, c, b);
  }
}

/** How many times a bonus counts this turn: once for the realm, once per city, or once per city with its building. */
export function times(b: KnowledgeBonus, cities: City[]): number {
  return b.scope === 'realm' ? 1 : b.scope === 'perCity' ? cities.length : b.scope === 'building' ? cities.filter(c => c.buildings.includes(b.building!)).length : 0;
}
/** A number the bonuses add (ponder power, gold, Food), by the discovery each came from. */
function each(state: GameState, p: PlayerState, cities: City[], pick: (b: KnowledgeBonus) => number | undefined, add: (label: string, n: number) => void) {
  for (const { from, b } of heldBonuses(state, p, cities)) { const n = (pick(b) ?? 0) * times(b, cities); if (n) add(from, n); }
}
const resourceOf = (b: KnowledgeBonus, r: string) => b.resource === r ? b.amount : undefined;

/** Tech bonuses: a skill tree's power (Holy, Death and Nature: Necromancy), by discovery. */
export function bonusTreePower(state: GameState, p: PlayerState, tree: string, add: (label: string, n: number) => void) {
  if (treeBonusesOn(state)) each(state, p, citiesOf(state, p.id), b => (b.tree === tree ? b.amount : undefined), add);
}
/** Tech bonuses: Food limit (with Food), by discovery. */
export function bonusFood(state: GameState, p: PlayerState, add: (label: string, n: number) => void) {
  if (treeBonusesOn(state)) each(state, p, citiesOf(state, p.id), b => resourceOf(b, 'food'), add);
}

defineMechanic({
  id: 'treeBonuses', on: treeBonusesOn,
  hooks: {
    learned: { order: 100, run: grantBonuses },
    cityFounded: { order: 100, run: (state, c) => {
      for (const { b } of bonusesOf(state, state.players[c.owner])) if (cityWide(b)) fortify(state, c, b);
    } },
    built: { order: 900, run: (state, c, build) => {
      for (const { b } of bonusesOf(state, state.players[c.owner])) if (b.scope === 'building' && build === `building:${b.building}`) fortify(state, c, b);
      // what the building itself holds
      if (build.startsWith('building:')) for (const b of state.content.buildings[build.slice(9)]?.bonuses ?? []) fortify(state, c, b);
    } },
    realmYields: { order: 150, run: (state, p) => {
      // generated resources, once the realm knows them (as anything else that produces them)
      const cities = citiesOf(state, p.id), known = new Set(p.known.map(k => state.content.knowledge[k]?.unlocks.resource).filter(Boolean));
      for (const { b } of heldBonuses(state, p, cities)) if (b.resource && b.amount && known.has(b.resource)) {
        const n = b.amount * times(b, cities);
        if (n) p.resources[b.resource] = Math.max(0, (p.resources[b.resource] ?? 0) + n);
      }
    } },
    thought: { order: 650, run: (state, p, cities, add) => each(state, p, cities, b => b.ponder, add) },
    goldIncome: { order: 650, run: (state, p, cities, add) => each(state, p, cities, b => resourceOf(b, 'gold'), add) },
  },
  mods: {
    cityOutput: { order: 460, apply: (state, prod, c) => {
      let n = 0;
      for (const { b } of bonusesOf(state, state.players[c.owner])) if (b.production) {
        if (b.scope === 'perCity' || (b.scope === 'building' && c.buildings.includes(b.building!)) || (b.scope === 'realm' && c.capital)) n += b.production;
      }
      for (const id of c.buildings) for (const b of state.content.buildings[id]?.bonuses ?? []) n += b.production ?? 0;
      return prod + n;
    } },
  },
});
