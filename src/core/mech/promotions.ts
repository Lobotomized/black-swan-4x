// A mechanic: promotions. Split from engine.ts; engine.ts re-exports everything.
import { event, mechanicOn } from '../base/helpers';
import { roughGround } from '../mech/battleMods';
import { civCombatOn } from '../mech/civCombat';
import { generalPoints, generalsOn } from '../mech/generals';
import { healUnit, healthOn, maxHp, unitHp } from '../mech/health';
import { isMonster } from '../mech/monsters';
import { unitRange } from '../mech/ranged';
import { type BattleMod, defineMechanic } from '../rules';
import type { GameState, Unit } from '../types';

// ---------------------------------------------------------------- experience and promotions (optional, as in Civ 5)
export const promotionsOn = (state: GameState) => mechanicOn(state, 'promotions');
/** Promotions: what each promotion does (shares of strength), as in Civ 5 (own selection) */
export const PROMOTIONS: Record<string, { name: string; text: string; needs?: string; ranged?: boolean; melee?: boolean; health?: boolean }> = {
  shock1: { name: 'Shock I', text: '+15% fighting in open ground', melee: true },
  shock2: { name: 'Shock II', text: '+15% more in open ground', needs: 'shock1', melee: true },
  shock3: { name: 'Shock III', text: '+15% more in open ground', needs: 'shock2', melee: true },
  drill1: { name: 'Drill I', text: '+15% fighting on rough ground (hills, forest, jungle)', melee: true },
  drill2: { name: 'Drill II', text: '+15% more on rough ground', needs: 'drill1', melee: true },
  drill3: { name: 'Drill III', text: '+15% more on rough ground', needs: 'drill2', melee: true },
  accuracy1: { name: 'Accuracy I', text: '+15% shooting at foes in open ground', ranged: true },
  accuracy2: { name: 'Accuracy II', text: '+15% more against open ground', needs: 'accuracy1', ranged: true },
  accuracy3: { name: 'Accuracy III', text: '+15% more against open ground', needs: 'accuracy2', ranged: true },
  barrage1: { name: 'Barrage I', text: '+15% shooting at foes on rough ground', ranged: true },
  barrage2: { name: 'Barrage II', text: '+15% more against rough ground', needs: 'barrage1', ranged: true },
  barrage3: { name: 'Barrage III', text: '+15% more against rough ground', needs: 'barrage2', ranged: true },
  cover1: { name: 'Cover I', text: '+33% defending against shots' },
  cover2: { name: 'Cover II', text: '+33% more against shots', needs: 'cover1' },
  heal: { name: 'Instant heal', text: 'heals 50 health at once (can be taken again)', health: true },
};
/** Promotions: experience a unit needs for its next promotion (10, 30, 60, 100, ...: 10 more each time) */
export function nextPromotionAt(u: Unit): number { const n = (u.promos?.length ?? 0) + 1; return 5 * n * (n + 1); }
export function promotionReady(state: GameState, u: Unit): boolean { return promotionsOn(state) && (u.xp ?? 0) >= nextPromotionAt(u); }
/** the promotions a unit could take now */
export function promotionChoices(state: GameState, u: Unit): string[] {
  if (!promotionReady(state, u)) return [];
  const shooter = unitRange(state, u) > 0;
  return Object.entries(PROMOTIONS).filter(([id, d]) => (id === 'heal' || !u.promos?.includes(id)) && (!d.needs || u.promos?.includes(d.needs)) && (!d.ranged || shooter) && (!d.melee || !shooter) && (!d.health || healthOn(state))).map(([id]) => id);
}
export function promoteUnit(state: GameState, pid: number, unitId: number, promo: string): boolean {
  const u = state.units[unitId];
  if (!u || u.owner !== pid || !promotionChoices(state, u).includes(promo)) return false;
  (u.promos ??= []).push(promo);
  if (promo === 'heal') healUnit(state, u, civCombatOn(state) ? 50 : Math.ceil(maxHp(state, u) / 2));
  event(state, 'promotion', `${state.content.units[u.type].name} was promoted: ${PROMOTIONS[promo].name} (${PROMOTIONS[promo].text}).`, [u.owner], u.tile);
  return true;
}
/** Promotions: experience from a fight (5 attacking face to face, 4 defending, 2 for a shot either way); at most 30 from monsters */
export function gainXp(state: GameState, u: Unit | undefined, n: number, foe?: Unit) {
  if (!u || isMonster(state, u)) return;
  // Great Generals: the same experience counts toward the realm's next general (none from monsters)
  if (generalsOn(state) && !(foe && isMonster(state, foe))) generalPoints(state, u, n);
  if (!promotionsOn(state)) return;
  const cur = u.xp ?? 0;
  u.xp = foe && isMonster(state, foe) ? Math.max(cur, Math.min(30, cur + n)) : cur + n;
}
/** AI realms take their promotions as they come: heal when hurt, else the ground they stand on, else cover */
export function autoPromote(state: GameState) {
  for (const u of Object.values(state.units).sort((a, b) => a.id - b.id)) {
    if (!state.players[u.owner]?.isAI) continue;
    for (let i = 0; i < 3 && promotionReady(state, u); i++) {
      const ch = promotionChoices(state, u);
      if (!ch.length) break;
      const rough = roughGround(state, u.tile);
      const pick = (ch.includes('heal') && healthOn(state) && unitHp(state, u) < maxHp(state, u) / 2 ? 'heal' : undefined)
        ?? ch.find(x => x !== 'heal' && (rough ? /^(drill|barrage)/ : /^(shock|accuracy)/).test(x)) ?? ch.find(x => x !== 'heal' && x !== 'cover1' && x !== 'cover2') ?? ch.find(x => x !== 'heal') ?? ch[0];
      promoteUnit(state, u.owner, u.id, pick);
    }
  }
}
/** Promotions: a unit's share of strength from its promotions, in a fight on `tile` */
export function promoMod(state: GameState, u: Unit, role: 'attack' | 'defense', tile: number, shot: boolean): BattleMod {
  if (!promotionsOn(state) || !u.promos?.length) return { pct: 0, why: [] };
  const rough = roughGround(state, tile);
  let pct = 0;
  for (const p of u.promos) {
    if ((p.startsWith('shock') && !rough && !shot) || (p.startsWith('drill') && rough && !shot)) pct += 0.15;
    if (role === 'attack' && shot && ((p.startsWith('accuracy') && !rough) || (p.startsWith('barrage') && rough))) pct += 0.15;
    if (role === 'defense' && shot && p.startsWith('cover')) pct += 0.33;
  }
  return pct ? { pct, why: [`promotions +${Math.round(pct * 100)}%`] } : { pct: 0, why: [] };
}
defineMechanic({ id: 'promotions', on: promotionsOn, hooks: { newTurn: { order: 400, run: autoPromote } }, battle: { order: 100, mod: (state, u, ctx) => promoMod(state, u, ctx.role, ctx.role === 'defense' ? u.tile : ctx.at ?? u.tile, !!ctx.shot) } });
