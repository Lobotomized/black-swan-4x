// A mechanic: Holy, Death and Nature (a Prebuilt skill). Its content is made in src/gen/schooltrees.ts: the knowledge
// tree goes, and three hand-made trees (Holy, Death, Nature) take its place, each a skill tree researched with its own
// power that cities do not make. Its rules live in the shared parts it uses: Schools any city can build (canBuildBuilding),
// the Ranged die (rangedShot), the shiftFaces verb (the Plague Doctor, War Training), the raise verb (the Necromancer) and tech
// bonuses (raise, tree power).
import { event, gridOf, isPassable, mechanicOn, unitAt } from '../base/helpers';
import { spawnUnit } from '../base/naming';
import { cityAt, moveAllowance } from '../base/world';
import { acted } from './battleMods';
import type { GameState, Unit, UnitOrder } from '../types';
import { syncSchoolAbilities } from '../../gen/schooltrees';

/** The raise skills of a unit type (the `raise` verb of the effect grammar, such as the Necromancer's): the unit each summons, and the skill's name. */
export function raiseSkills(state: GameState, type: string): { type: string; label: string }[] {
  const def = state.content.units[type];
  if (!def) return [];
  return def.effects.map(id => state.content.effects[id]).filter(e => e?.trigger === 'passive' && e.action.kind === 'raise' && !!state.content.units[e.action.unit])
    .map(e => ({ type: (e.action as { unit: string }).unit, label: e.name }));
}

export function raiseTargets(state: GameState, u: Unit): number[] {
  if (!raiseSkills(state, u.type).length || u.carriedBy !== undefined || (state.spentNow?.[u.id] ?? 0) > 0 || moveAllowance(state, u) <= 0) return [];
  return gridOf(state).neighbors(u.tile).filter(t => isPassable(state, t) && !unitAt(state, t) && !cityAt(state, t));
}

export function raiseUndead(state: GameState, u: Unit, order: NonNullable<UnitOrder['raise']>): boolean {
  if (!raiseSkills(state, u.type).some(s => s.type === order.type) || !raiseTargets(state, u).includes(order.tile)) return false;
  spawnUnit(state, u.owner, order.type, order.tile);
  acted(state, u);
  u.moved = true;
  event(state, 'summon', `${state.content.units[u.type].name} summoned a ${state.content.units[order.type].name}.`, [u.owner], order.tile);
  return true;
}

/** Holy, Death and Nature: the switch is on and the match holds its trees (so the client hides the empty Knowledge tree). A version from the editor may hold any trees instead. */
export const schoolTreesOn = (state: GameState) => mechanicOn(state, 'schoolTrees') && !!state.settings.trees?.some(t => t.id === 'holy' || state.settings.custom !== undefined) && !Object.values(state.content.knowledge).some(k => !k.tree);

/** Earlier Schools saves embedded the Cerberos edge in their match content. */
export function restoreSchoolPrerequisites(state: GameState): void {
  if (state.settings.custom !== undefined || !schoolTreesOn(state)) return;
  syncSchoolAbilities(state.content);
  const k = state.content.knowledge;
  const nec = k.hdnNecromancerK, old = k.hdnCerberosK, plague = k.hdnPlagueK;
  if (!old || !plague || nec?.sources.length !== 1 || nec.sources[0] !== `knowledge:${old.id}`) return;
  nec.sources = [`knowledge:${plague.id}`];
  nec.related = [...new Set([...nec.related.filter(id => id !== old.id), plague.id])];
  old.related = old.related.filter(id => id !== nec.id);
  if (!plague.related.includes(nec.id)) plague.related.push(nec.id);
}
