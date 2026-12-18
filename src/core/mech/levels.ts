// A mechanic: Unit levels (option unitLevels). Units gain experience from kills and rise in levels. Each kind of unit
// with levels has its own level progression (`UnitTypeDef.levels`): one step a level, each step the gains to pick from
// (a stat in play in the match raised, or a new ability). With Level-up choice (levelChoice) the owner picks one of the
// step's gains (the AI picks its own at once); without it the first gain is taken at once. Experience comes from the
// unit's own kills, or with Shared experience (levelShared) from any kill by a unit of its realm. Which kinds have
// levels, how many levels and how many kills a level takes are set per match on the start menu (rolled in createGame:
// applyLevels in src/gen/levels.ts) and per unit in a set (the editor) or in SCHOOL_UNITS.
// Off: no experience, no levels, as before.
import { event, mechanicOn } from '../base/helpers';
import { improveFace, onePowerOn, syncPower } from '../base/effects';
import type { GameState, LevelGain, LevelStat, LevelStep, Unit } from '../types';
import { DEFAULT_EXPANSION } from '../types';

export const levelsOn = (state: GameState) => mechanicOn(state, 'unitLevels');
export const levelChoiceOn = (state: GameState) => mechanicOn(state, 'levelChoice');
export const levelSharedOn = (state: GameState) => mechanicOn(state, 'levelShared');

/** The level progression of a kind of unit ([]: it has no levels, or Unit levels is off). Monsters never level. */
export function progressionOf(state: GameState, type: string): LevelStep[] {
  if (!levelsOn(state)) return [];
  const d = state.content.units[type];
  return d && !d.monster ? d.levels ?? [] : [];
}
export const hasLevels = (state: GameState, type: string) => progressionOf(state, type).length > 0;
/** Kills each level takes (the first level takes this many, the second as many more, ...). */
export const killsPerLevel = (state: GameState) => Math.max(1, state.settings.levels?.kills ?? DEFAULT_EXPANSION.levelKills);
/** The experience a unit needs for its next level. */
export const nextLevelXp = (state: GameState, u: Unit) => ((u.level ?? 0) + 1) * killsPerLevel(state);
/** A level is waiting for this unit (it has the experience, and its progression goes further). */
export function levelReady(state: GameState, u: Unit): boolean {
  const steps = progressionOf(state, u.type);
  return (u.level ?? 0) < steps.length && (u.levelXp ?? 0) >= nextLevelXp(state, u);
}
/** The gains the unit's waiting level offers ([]: none waiting). */
export function levelChoices(state: GameState, u: Unit): LevelGain[] {
  if (!levelReady(state, u)) return [];
  const step = progressionOf(state, u.type)[u.level ?? 0] ?? [];
  return step.filter(g => gainAllowed(state, u, g));
}

const STAT_NAME: Record<LevelStat, string> = { attack: 'Attack', defense: 'Defense', movement: 'Movement', health: 'Health', vision: 'Vision', mana: 'Mana' };
/** A gain in words ("+1 Attack (lowest face)", "learns Fury"). */
export function gainText(state: GameState, g: LevelGain): string {
  if ('skill' in g) { const e = state.content.effects[g.skill]; return `learns ${e?.name ?? g.skill}${e?.text ? `: ${e.text}` : ''}`; }
  const name = g.stat === 'attack' && onePowerOn(state) ? 'Power' : STAT_NAME[g.stat];
  return `+${g.amount} ${name}${g.stat === 'attack' || g.stat === 'defense' ? ' (its lowest face)' : g.stat === 'mana' ? ' (most it holds)' : ''}`;
}
/** Can this gain work for this unit in this match? (a stat that is not in play, or an ability it has, is skipped) */
export function gainAllowed(state: GameState, u: Unit | { type: string; skills?: string[] }, g: LevelGain): boolean {
  if ('skill' in g) {
    const def = state.content.units[u.type];
    return !!state.content.effects[g.skill] && !def?.effects.includes(g.skill) && !u.skills?.includes(g.skill);
  }
  return statInPlay(state, u.type, g.stat);
}
/** The stats a level may raise in this match: dice always (one Power die: no Defense), Health with health battles,
 *  Vision with Unit vision, Mana for a unit with mana. */
export function statInPlay(state: GameState, type: string, stat: LevelStat): boolean {
  const m = state.settings.mechanics;
  if (stat === 'defense') return !onePowerOn(state);
  if (stat === 'health') return mechanicOn(state, 'health');
  if (stat === 'vision') return m?.fog !== false && mechanicOn(state, 'unitVision');
  if (stat === 'mana') return mechanicOn(state, 'unitMana') && (state.content.units[type]?.mana ?? 0) > 0;
  return true;
}
/** What the unit's levels add to one of its stats (0 with Unit levels off). */
export function levelBonus(state: GameState, u: Unit | { type: string }, stat: LevelStat): number {
  if (!('id' in u) || !levelsOn(state)) return 0;
  return (u as Unit).levelGains?.[stat] ?? 0;
}

/** The unit takes one gain of its waiting level (`pick`: the gain's index in its step). */
export function levelUp(state: GameState, pid: number, unitId: number, pick: number): boolean {
  const u = state.units[unitId];
  if (!u || u.owner !== pid || !levelReady(state, u)) return false;
  const step = progressionOf(state, u.type)[u.level ?? 0] ?? [];
  const g = step[pick];
  const ok = !!g && gainAllowed(state, u, g);
  u.level = (u.level ?? 0) + 1;
  if (ok) applyGain(state, u, g);
  const name = state.content.units[u.type].name;
  event(state, 'level', `${name} reached level ${u.level}${ok ? `: ${gainText(state, g)}` : ''}.`, [u.owner], u.tile, { unit: u.id, level: u.level });
  return true;
}
function applyGain(state: GameState, u: Unit, g: LevelGain) {
  if ('skill' in g) { (u.skills ??= []).push(g.skill); return; }
  const gains = (u.levelGains ??= {});
  gains[g.stat] = (gains[g.stat] ?? 0) + g.amount;
  if (g.stat === 'attack') { improveFace(u.attack, g.amount); syncPower(state, u); }
  else if (g.stat === 'defense') improveFace(u.defense, g.amount);
  else if (g.stat === 'movement') u.movement += g.amount;
  else if (g.stat === 'health' && u.hp !== undefined) u.hp += g.amount; // a wounded unit keeps its wound; a whole one stays whole
}
/** The AI's (and a realm without the choice's) pick: with the choice, a new ability first, then Attack, then the first. */
function autoPick(state: GameState, u: Unit): number {
  const step = progressionOf(state, u.type)[u.level ?? 0] ?? [];
  if (!levelChoiceOn(state)) return 0;
  const ok = (i: number) => gainAllowed(state, u, step[i]);
  const idx = step.map((_, i) => i).filter(ok);
  return idx.find(i => 'skill' in step[i]) ?? idx.find(i => !('skill' in step[i]) && step[i].stat === 'attack') ?? idx[0] ?? 0;
}
/** Takes the waiting levels it can at once: all of them without the choice, the AI's always. */
export function settleLevels(state: GameState, u: Unit) {
  const auto = !levelChoiceOn(state) || state.players[u.owner]?.isAI;
  for (let i = 0; auto && i < 20 && state.units[u.id] && levelReady(state, u); i++) levelUp(state, u.owner, u.id, autoPick(state, u));
}
/** A unit killed another: experience to it (or, with Shared experience, to every unit of its realm with levels). */
export function creditKill(state: GameState, killer: Unit | undefined, victim: Unit) {
  if (!killer || !levelsOn(state) || killer.owner === victim.owner || !state.players[killer.owner]) return;
  const who = levelSharedOn(state) ? Object.values(state.units).filter(u => u.owner === killer.owner).sort((a, b) => a.id - b.id) : [killer];
  for (const u of who) {
    if (!state.units[u.id] || !hasLevels(state, u.type) || (u.level ?? 0) >= progressionOf(state, u.type).length) continue;
    u.levelXp = (u.levelXp ?? 0) + 1;
    settleLevels(state, u);
  }
}
