// The turn's fixed hook points. A mechanic plugs its rules into these instead of adding checks to the turn itself:
// it says when it is in play (`on`) and what it does at each point it cares about, with an order number that
// places it among the others at that point. The core game's own steps are hooks too (always in play), so a
// mechanic can be placed before or after any of them.
//
// Orders are spaced by 100 so a new mechanic can slot in between. Hooks with the same order run in the order
// they were defined. Every point runs its hooks in the same order every time, so matches stay deterministic.
import type { City, GameState, Orders, PlayerState, Unit } from './types';

/** A share of strength in a fight, and why (for the battle report). */
export interface BattleMod { pct: number; why: string[] }
/** What a unit does in this fight: `at` is its foe's tile when attacking; `melee` face to face; `shot` a ranged attack. */
export interface BattleCtx { role: 'attack' | 'defense'; at?: number; melee?: boolean; shot?: boolean }

export interface Hook<A extends unknown[]> { order: number; run: (state: GameState, ...args: A) => void }

/** The hook points of a turn, with what each is handed. */
export interface HookPoints {
  /** After standing orders, before spells: the choices each realm made this turn (policies, gifts, faith, civics, ...) */
  choices: [byPlayer: Map<number, Orders>];
  /** End of the round, before anything is earned (works razed, natural wonders, rulers) */
  beforeYields: [terr: Int32Array];
  /** What one realm earns this round (resources, culture, gold) */
  realmYields: [p: PlayerState, terr: Int32Array];
  /** After every realm has earned (happiness, routes, growth, borders, ...), before cities build */
  afterYields: [terr: Int32Array];
  /** The new turn begins (the turn counter has just moved on): upkeep, recovery, what wears off */
  newTurn: [];
  /** A realm's thought (ponder power) each turn, in parts: `add` puts an amount under a label (same labels add up) */
  thought: [p: PlayerState, cities: City[], add: (label: string, n: number) => void];
  /** A realm's gold income each turn, in parts: `add` lists an amount under its label (nothing for 0) */
  goldIncome: [p: PlayerState, cities: City[], add: (label: string, n: number) => void];
  /** A realm's culture each turn, in parts (same labels add up) */
  culture: [p: PlayerState, cities: City[], add: (label: string, n: number) => void];
  /** A realm's faith each turn, in parts */
  faith: [p: PlayerState, cities: City[], add: (label: string, n: number) => void];
  /** A city is taken (or razed) by a realm: before it changes hands */
  cityTaken: [c: City, from: number, by: number];
  /** A realm learns a discovery (pondered, researched, traded or given; not the rest of its bundle) */
  learned: [p: PlayerState, kid: string];
  /** A city is founded */
  cityFounded: [c: City];
  /** A building (or wonder) is finished in a city: the build order as given */
  built: [c: City, build: string];
  /** A trade route has just opened between two cities */
  routeOpened: [from: City, to: City];
  /** A city's housing or amenities, in parts */
  cityParts: [c: City, what: 'housing' | 'amenity' | 'loyalty', add: (label: string, n: number) => void];
}
/** Numbers that mechanics change in turn: each modifier takes the value so far and gives the new one. */
export interface ModPoints {
  /** what a city puts into its build each turn (after its own production) */
  cityOutput: [c: City];
}
export type ModPoint = keyof ModPoints;
export interface Mod<A extends unknown[]> { order: number; apply: (state: GameState, value: number, ...args: A) => number }
export type HookPoint = keyof HookPoints;

export interface MechanicDef {
  /** an option id from Mechanics, or a name for the core game's own steps */
  id: string;
  /** whether its rules are in play in this match */
  on: (state: GameState) => boolean;
  hooks?: { [P in HookPoint]?: Hook<HookPoints[P]> | Hook<HookPoints[P]>[] };
  mods?: { [P in ModPoint]?: Mod<ModPoints[P]> };
  /** a share of strength it lends a unit in a fight (dice battles scale the roll, Strength battles the strength) */
  battle?: { order: number; mod: (state: GameState, u: Unit, ctx: BattleCtx) => BattleMod | undefined };
}

const defs: MechanicDef[] = [];
const modCache = new Map<string, { on: MechanicDef['on']; mod: Mod<unknown[]> }[]>();
const cache = new Map<string, { on: MechanicDef['on']; hook: Hook<unknown[]> }[]>();
let battleCache: { on: MechanicDef['on']; order: number; mod: NonNullable<MechanicDef['battle']>['mod'] }[] | undefined;

/** Plug a mechanic's rules into the turn. Its id must be new. */
export function defineMechanic(def: MechanicDef): MechanicDef {
  if (defs.some(d => d.id === def.id)) throw new Error(`mechanic ${def.id} is defined twice`);
  defs.push(def);
  cache.clear();
  modCache.clear();
  battleCache = undefined;
  return def;
}

export const definedMechanics = (): readonly MechanicDef[] => defs;

function hooksAt(point: HookPoint) {
  let list = cache.get(point);
  if (!list) {
    list = defs.flatMap(d => {
      const h = d.hooks?.[point];
      return (Array.isArray(h) ? h : h ? [h] : []).map(hook => ({ on: d.on, hook: hook as Hook<unknown[]> }));
    }).sort((a, b) => a.hook.order - b.hook.order);
    cache.set(point, list);
  }
  return list;
}

/** Run every hook at a point, in order, for the mechanics in play. */
export function runHooks<P extends HookPoint>(state: GameState, point: P, ...args: HookPoints[P]): void {
  for (const { on, hook } of hooksAt(point)) if (on(state)) hook.run(state, ...args);
}

/** The battle modifiers of one side, added up in order. */
export function battleMods(state: GameState, u: Unit, ctx: BattleCtx): BattleMod {
  battleCache ??= defs.filter(d => d.battle).map(d => ({ on: d.on, order: d.battle!.order, mod: d.battle!.mod })).sort((a, b) => a.order - b.order);
  let pct = 0;
  const why: string[] = [];
  for (const b of battleCache) {
    if (!b.on(state)) continue;
    const m = b.mod(state, u, ctx);
    if (m && (m.pct || m.why.length)) { pct += m.pct; why.push(...m.why); }
  }
  return { pct, why };
}

/** A number run through every modifier at a point, in order, for the mechanics in play. */
export function applyMods<P extends ModPoint>(state: GameState, point: P, value: number, ...args: ModPoints[P]): number {
  let list = modCache.get(point);
  if (!list) {
    list = defs.filter(d => d.mods?.[point]).map(d => ({ on: d.on, mod: d.mods![point] as Mod<unknown[]> })).sort((a, b) => a.mod.order - b.mod.order);
    modCache.set(point, list);
  }
  for (const { on, mod } of list) if (on(state)) value = mod.apply(state, value, ...args);
  return value;
}
