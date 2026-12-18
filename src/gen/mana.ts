// Mana (option unitMana): which kinds of unit have mana and which of their abilities cost it, rolled at match start
// from the Mana settings of the start menu (src/core/mech/mana.ts has the rules). A unit or ability that already
// says (a custom set: Mana, Mana regen, Mana cost) keeps what it says; the rest are rolled from their own seed, so
// nothing else in the match changes.
import { Rng } from '../core/rng';
import type { Content, Effect, ExpansionSettings, UnitTypeDef } from '../core/types';

/** Skills: always-on abilities that are used on order, and so can cost mana each time. */
export const MANA_SKILLS: Effect['action']['kind'][] = ['ranged', 'unload', 'island'];
/** Can this ability cost mana? Triggered abilities and skills; never the other always-on ones. */
export const manaCostable = (e: Effect | undefined): e is Effect => !!e && (e.trigger !== 'passive' || MANA_SKILLS.includes(e.action.kind));
/** A unit kind's own abilities that can cost mana: its abilities and the abilities on its dice's faces. */
export function costableOf(c: Content, u: UnitTypeDef): string[] {
  const ids = [...u.effects, ...[...u.attack, ...u.defense, ...(u.shot ?? [])].map(f => f.effect).filter((x): x is string => !!x)];
  return [...new Set(ids)].filter(id => manaCostable(c.effects[id]));
}
function shuffled<T>(rng: Rng, xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = rng.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** The content with mana given to the kinds of unit the settings pick, and costs to their abilities. */
export function applyMana(c0: Content, seed: number, s: Pick<ExpansionSettings, 'manaPool' | 'manaUnits' | 'manaCosts'>): Content {
  const rng = Rng.derive(seed >>> 0, 'mana');
  const c: Content = { ...c0, units: { ...c0.units }, effects: { ...c0.effects } };
  // which kinds: those with an ability that can cost mana (never monsters), the share asked for, from the seed
  const open = Object.values(c.units).filter(u => !u.monster && u.mana === undefined && costableOf(c, u).length).map(u => u.id).sort();
  const take = Math.round((open.length * s.manaUnits) / 100);
  const picked = new Set(shuffled(rng, open).slice(0, take));
  for (const id of open) c.units[id] = { ...c.units[id], mana: picked.has(id) ? s.manaPool : 0 };
  // which abilities: those only units with mana use (one used elsewhere would stop working there), the share asked for
  const withMana = Object.values(c.units).filter(u => !u.monster && (u.mana ?? 0) > 0);
  const users = new Map<string, number[]>();
  for (const u of Object.values(c.units)) for (const id of costableOf(c, u)) users.set(id, [...(users.get(id) ?? []), u.mana ?? 0]);
  const elsewhere = new Set([...Object.values(c.buildings).flatMap(b => b.effects), ...Object.values(c.knowledge).flatMap(k => k.unlocks.effects ?? [])]);
  const costable = [...new Set(withMana.flatMap(u => costableOf(c, u)))].filter(id => c.effects[id].mana === undefined && !elsewhere.has(id) && users.get(id)!.every(m => m > 0)).sort();
  const costed = new Set(shuffled(rng, costable).slice(0, Math.round((costable.length * s.manaCosts) / 100)));
  for (const id of costable) {
    const most = Math.min(...users.get(id)!);
    c.effects[id] = { ...c.effects[id], mana: costed.has(id) ? 1 + rng.int(Math.max(1, Math.floor(most / 2))) : 0 };
  }
  return c;
}
