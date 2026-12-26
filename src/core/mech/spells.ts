// A mechanic: spells. Split from engine.ts; engine.ts re-exports everything.
import { type Ctx, FOOD_PASSIVE, MAX_FACE, applyToUnit } from '../base/effects';
import { event, gridOf, inOrder, isWater, mechanicOn, unitAt } from '../base/helpers';
import { revealAround } from '../base/knowledge';
import { atWar } from '../base/movement';
import { visibleTiles } from '../base/sight';
import { addFog, addWard, applyToOwner, summonNear } from '../base/verbs';
import { cityAt, citiesOf, territory, moveAllowance, unitsOf } from '../base/world';
import { freeTileNear } from '../base/placement';
import { withRng } from '../base/random';
import { defineMechanic } from '../rules';
import { rulerSpellCost } from './schoolDynasty';
import { manaPaid, schoolMana } from './shrines';
import type { Action, City, DieKind, GameState, PlayerState, SpellCast, SpellMods, Unit } from '../types';

// ---------------------------------------------------------------- Global Effects: the spellbook (optional)

/** Spells are in play: the spellbook switch, or (Skill trees) a tree with usable effects of its own. */
export const spellsOn = (state: GameState) => (mechanicOn(state, 'spells') || !!state.settings.trees?.some(t => t.spells)) && !!state.content.spells;
/** Spells this realm knows. */
export function knownSpells(state: GameState, p: PlayerState): string[] {
  return p.known.map(k => state.content.knowledge[k].unlocks.spell).filter((x): x is string => !!x);
}
export const NO_MODS: SpellMods = { power: 0, cheaper: 0, radius: 0, quicker: 0 };
/** A spell as this realm casts it: refined power, cost, reach and cooldown. */
export function spellFor(state: GameState, p: PlayerState, id: string): { action: Action; cost: Record<string, number>; treeCost: number; radius: number; cooldown: number } {
  const sp = state.content.spells![id], m = p.spellMods?.[id] ?? NO_MODS;
  let attune = 0;
  for (const e of FOOD_PASSIVE(state, p.globalEffects, 'attune')) if (e.action.kind === 'attune') attune += e.action.amount;
  const cost = Object.fromEntries(Object.entries(sp.cost).map(([r, n]) => [r, Math.max(1, Math.round(n * Math.pow(0.75, m.cheaper)) - attune)]));
  const a = { ...sp.action } as Action & Record<string, unknown>;
  // power: every number the verb works with grows (a bolt grows by 2)
  for (const k of ['amount', 'value', 'turns', 'power'] as const) if (typeof a[k] === 'number') a[k] = (a[k] as number) + m.power * (k === 'power' ? 2 : 1);
  if (a.kind === 'addFace') a.value = Math.min(MAX_FACE, a.value);
  return { action: a as Action, cost, treeCost: sp.treeCost ? rulerSpellCost(state, p, sp.tree, Math.max(1, Math.round(sp.treeCost * Math.pow(0.75, m.cheaper)) - attune)) : 0, radius: sp.radius + m.radius, cooldown: Math.max(1, sp.cooldown - m.quicker) };
}
/** Holy, Death and Nature: the power a tree has gathered toward its research. */
export const gatheredPower = (p: PlayerState, tree: string | undefined): number => (tree ? p.lanes?.[tree]?.research?.progress ?? 0 : 0);
/** What a school's spells are paid from: its mana with its shrine in play, otherwise the power its tree has gathered. */
export const schoolPurse = (state: GameState, p: PlayerState, tree: string): number => (manaPaid(state, tree) ? schoolMana(p, tree) : gatheredPower(p, tree));
function paySchool(state: GameState, p: PlayerState, tree: string, n: number) {
  if (manaPaid(state, tree)) p.schoolMana![tree] -= n;
  else p.lanes![tree]!.research!.progress -= n;
}
/** What the realm lacks to pay for a spell ('' when it can). */
export function castShortfall(state: GameState, p: PlayerState, id: string): string {
  const f = spellFor(state, p, id), tree = state.content.spells![id].tree;
  for (const [r, n] of Object.entries(f.cost)) if ((p.resources[r] ?? 0) < n) return `needs ${n} ${state.content.resources[r]?.name ?? r}`;
  if (f.treeCost && tree) {
    const have = schoolPurse(state, p, tree), name = state.settings.trees?.find(t => t.id === tree)?.name ?? tree;
    if (f.treeCost > have) return manaPaid(state, tree) ? `needs ${f.treeCost} ${name} mana (you have ${have})` : `needs ${f.treeCost} ${name} (${have} gathered)`;
  }
  return '';
}
/** Why this cast can't happen now ('' when it can). */
export function castProblem(state: GameState, p: PlayerState, c: SpellCast, vis?: Set<number>): string {
  const sp = state.content.spells?.[c.spell];
  if (!sp || !knownSpells(state, p).includes(c.spell)) return 'unknown spell';
  if ((p.spellReady?.[c.spell] ?? 0) > state.turn) return `ready on turn ${p.spellReady![c.spell]}`;
  const short = castShortfall(state, p, c.spell);
  if (short) return short;
  if (sp.action.kind === 'cityWard' && !citiesOf(state, p.id).length) return 'needs a city of yours';
  if (sp.target === 'realm' || sp.target === 'army') return '';
  if (c.tile === undefined) return 'needs a target';
  if (sp.land ? !p.explored[c.tile] : !(vis ?? visibleTiles(state, p.id)).has(c.tile)) return sp.land ? 'you have not explored there' : 'you cannot see there';
  const u = unitAt(state, c.tile), city = cityAt(state, c.tile);
  if (sp.land === 'food') return state.foodDeposits[c.tile] > 0 ? '' : 'needs a Food resource';
  if (sp.land && (state.terrain[c.tile] !== sp.land || u || city)) return `needs a free ${sp.land} tile`;
  if (sp.target === 'foeUnit' && !(u && u.owner !== p.id && atWar(state, p.id, u.owner))) return 'needs a foe\'s unit';
  if (sp.target === 'ownUnit' && !(u && u.owner === p.id)) return 'needs one of your units';
  if (sp.action.kind === 'shiftFaces' && sp.action.die === 'attack' && !u?.attack.length) return 'that unit has no Attack die';
  if (sp.target === 'foeCity' && !(city && city.owner !== p.id && atWar(state, p.id, city.owner))) return 'needs a foe\'s city';
  if (sp.target === 'ownCity' && city?.owner !== p.id) return 'needs one of your cities';
  if (sp.target === 'tile' && sp.action.kind === 'summon' && city && city.owner !== p.id) return 'not in a foe\'s city';
  if (sp.action.kind === 'summon' && sp.action.unit && freeTileNear(state, c.tile, { id: -1, owner: p.id, domain: state.content.units[sp.action.unit].domain }, 2) === undefined) return 'no room there';
  if (sp.action.kind === 'razeTerrain' && (isWater(state, c.tile) || city || state.terrain[c.tile] === sp.action.to)) return `needs open land that is not ${sp.action.to} already`;
  return '';
}
/** A city of the realm's: every face of its defence die is raised for some turns (startOfTurnUpkeep takes it back). */
function wardCity(state: GameState, p: PlayerState, city: City, name: string, amount: number, turns: number) {
  addWard(city, { amount, until: state.turn + turns, name });
  event(state, 'ward', `${name} guards ${city.name}: +${amount} on every face of its defence die for ${turns} turns.`, [p.id], city.tile);
}
/** One unit: every face of one of its dice (both, with no `die`; its one Power die, with that option) is raised for some turns. Each cast adds its own, so they stack and run out one by one. */
function crusade(state: GameState, u: Unit, name: string, amount: number, turns: number, die?: DieKind) {
  addWard(u, { amount, until: state.turn + turns, name, ...(die && !mechanicOn(state, 'onePower') ? { die } : {}) });
}
/** Every unit and city the realm has now: every face of all their dice is raised for some turns. */
function blessAll(state: GameState, p: PlayerState, name: string, amount: number, turns: number) {
  const ward = { amount, until: state.turn + turns, name };
  for (const u of unitsOf(state, p.id)) addWard(u, { ...ward });
  for (const c of citiesOf(state, p.id)) addWard(c, { ...ward });
  event(state, 'ward', `${name}: +${amount} on every face of every die of your units and cities for ${turns} turns.`, [p.id]);
}
/** Every unit the realm is at war with, wherever it is: every face of its Defense die (its one Power die, with that option) drops for some turns. */
function curseFoes(state: GameState, p: PlayerState, name: string, amount: number, turns: number) {
  for (const u of Object.values(state.units)) if (u.owner !== p.id && atWar(state, p.id, u.owner)) addWard(u, { amount: -amount, until: state.turn + turns, name, ...(mechanicOn(state, 'onePower') ? {} : { die: 'defense' }) });
  event(state, 'ward', `${name}: -${amount} on every face of the Defense die of all ${p.name}'s enemies for ${turns} turns.`, []);
}
/** Cast the spells in this realm's orders (in order; each spell once a turn). */
export function castSpells(state: GameState, pid: number, casts: SpellCast[]) {
  const p = state.players[pid];
  const vis = visibleTiles(state, pid);
  const done = new Set<string>();
  for (const c of casts.slice(0, 8)) {
    if (done.has(c.spell) || castProblem(state, p, c, vis)) continue;
    done.add(c.spell);
    const sp = state.content.spells![c.spell], f = spellFor(state, p, c.spell);
    for (const [r, n] of Object.entries(f.cost)) p.resources[r] -= n;
    if (f.treeCost) paySchool(state, p, sp.tree!, f.treeCost);
    (p.spellReady ??= {})[c.spell] = state.turn + f.cooldown;
    event(state, 'spell', `${p.name} cast ${sp.name}.`, [], c.tile);
    const ctx: Ctx = { player: pid, depth: 1, tile: c.tile };
    const grid = gridOf(state);
    const around = c.tile === undefined ? [] : [c.tile, ...grid.within(c.tile, f.radius).filter(t => t !== c.tile)];
    switch (sp.target) {
      case 'foeUnit': for (const t of around) { const u = unitAt(state, t); if (u && u.owner !== pid && atWar(state, pid, u.owner)) applyToUnit(state, u, f.action, { ...ctx, foe: u.owner }); } break;
      case 'ownUnit': for (const t of around) { const u = unitAt(state, t); if (u && u.owner === pid) { if (f.action.kind === 'shiftFaces' && f.action.turns) crusade(state, u, sp.name, f.action.amount, f.action.turns, f.action.die); else applyToUnit(state, u, f.action, ctx); } } break;
      case 'army': for (const u of unitsOf(state, pid)) applyToUnit(state, u, f.action, ctx); break;
      case 'foeCity': { const city = cityAt(state, c.tile!)!; applyToOwner(state, f.action, { ...ctx, enemyCity: city, foe: city.owner }); break; }
      case 'ownCity': { const city = cityAt(state, c.tile!)!; if (f.action.kind === 'cityWard') wardCity(state, p, city, sp.name, f.action.amount, f.action.turns); break; }
      case 'realm':
        if (f.action.kind === 'harvest') (p.foodMods ??= []).push({ amount: f.action.amount, until: state.turn + Math.max(1, f.action.turns), source: sp.name });
        else if (f.action.kind === 'cityWard') wardCity(state, p, withRng(state, rng => rng.pick(citiesOf(state, pid))), sp.name, f.action.amount, f.action.turns);
        else if (f.action.kind === 'curseFoes') curseFoes(state, p, sp.name, f.action.amount, f.action.turns);
        else if (f.action.kind === 'blessAll') blessAll(state, p, sp.name, f.action.amount, f.action.turns);
        else applyToOwner(state, f.action, ctx);
        break;
      case 'tile': {
        const a = f.action;
        if (a.kind === 'summon' && a.to) state.terrain[c.tile!] = a.to;
        if (a.kind === 'summon') summonNear(state, pid, c.tile!, a.turns, true, a.unit);
        else if (a.kind === 'fog') addFog(state, pid, c.tile!, a.radius + f.radius, a.turns);
        else if (a.kind === 'razeTerrain') { if (!isWater(state, c.tile!) && !cityAt(state, c.tile!)) state.terrain[c.tile!] = a.to; }
        else if (a.kind === 'spoilFood') {
          state.foodDeposits[c.tile!] = 0;
          const by = territory(state)[c.tile!], owner = state.cities[by]?.owner;
          event(state, 'exhausted', `${sp.name} destroyed a Food resource${by >= 0 ? ` near ${state.cities[by].name}` : ''}.`, [...new Set([pid, ...(owner === undefined ? [] : [owner])])], c.tile);
        }
        else if (a.kind === 'reveal') revealAround(state, p, c.tile!, 2 + f.radius);
        break;
      }
    }
  }
}
/**
 * Moves at once: the active player's spells are cast right away too, so a ward or a march helps this turn's moves.
 * A unit called up now acts from the next turn on. Returns whether any spell was cast.
 */
export function castNow(state: GameState, pid: number, casts: SpellCast[]): boolean {
  if (!spellsOn(state)) return false;
  const p = state.players[pid], ready = JSON.stringify(p.spellReady ?? {}), before = state.nextId;
  const step = state.step;
  state.step = (step ?? 0) + 1;
  castSpells(state, pid, casts);
  state.step = step;
  if (JSON.stringify(p.spellReady ?? {}) === ready) return false;
  for (const u of unitsOf(state, pid)) if (u.id >= before) (state.spentNow ??= {})[u.id] = moveAllowance(state, u);
  for (const q of state.players) if (q.alive) for (const t of visibleTiles(state, q.id)) q.explored[t] = true;
  return true;
}
/** A spell refinement learned: power, cost, reach or cooldown. */
export function refineSpell(state: GameState, p: PlayerState, spell: string, what: keyof SpellMods) {
  const m = ((p.spellMods ??= {})[spell] ??= { ...NO_MODS });
  m[what] += 1;
}
defineMechanic({ id: 'spells', on: spellsOn, hooks: { choices: { order: 700, run: (state, byPlayer) => { for (const [pid, o] of inOrder(byPlayer)) if (o.casts?.length && state.players[pid].alive) castSpells(state, pid, o.casts); } } } });
