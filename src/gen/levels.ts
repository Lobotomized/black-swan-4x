// Unit levels (option unitLevels): each kind of unit picked by the start menu's Units with levels share gets its own
// level progression, rolled at match start from its own seed (src/core/mech/levels.ts has the rules). A kind that
// already has one (a custom set's unit, or `levels` on a Holy, Death and Nature unit in SCHOOL_UNITS) keeps it.
// A progression is one step a level; each step offers three gains (the first is the kind's own path, taken when
// there is no Level-up choice): a stat that is in play in the match, or, every third level, an ability of another
// kind of unit. Kinds that never fight (settlers, workers, religious units) and monsters have no levels.
import { Rng } from '../core/rng';
import type { Content, Effect, ExpansionSettings, LevelGain, LevelStat, LevelStep, Mechanics, UnitTypeDef } from '../core/types';
import { LEVEL_STATS } from '../core/types';
import { validateEffect } from './effects';

/** What one level raises a stat by. */
export const LEVEL_AMOUNT: Record<LevelStat, number> = { attack: 1, defense: 1, movement: 1, health: 2, vision: 1, mana: 2 };
/** How often a stat comes up (a kind's favourite comes up three times as often). */
const WEIGHT: Record<LevelStat, number> = { attack: 3, defense: 3, movement: 1, health: 2, vision: 1, mana: 2 };
/** Abilities a level never teaches: skills tied to a kind's make (ships, shooters, siege, islands) and drawbacks. */
const NOT_TAUGHT: Effect['action']['kind'][] = ['carry', 'unload', 'island', 'ranged', 'breach', 'canAttackWater', 'waterMovement', 'upkeep'];

/** Can this kind have levels? (it fights: not a settler, worker, religious unit or monster) */
export const canLevel = (u: UnitTypeDef) => !u.monster && !u.canFound && !u.canWork && !u.religious;

/** The stats a level may raise for this kind in a match with these mechanics. */
export function statsInPlay(m: Partial<Mechanics> | undefined, u: UnitTypeDef): LevelStat[] {
  return LEVEL_STATS.filter(s => s === 'defense' ? !m?.onePower
    : s === 'health' ? !!m?.health && m?.sequential !== false
    : s === 'vision' ? m?.fog !== false && !!m?.unitVision
    : s === 'mana' ? !!m?.unitMana && (u.mana ?? 0) > 0
    : true);
}
/** The abilities a level may teach this kind: those of other kinds that fight, that make sense on it. */
export function teachable(c: Content, u: UnitTypeDef): string[] {
  const ids = new Set(Object.values(c.units).filter(o => o.id !== u.id && canLevel(o)).flatMap(o => o.effects));
  return [...ids].filter(id => {
    const e = c.effects[id];
    if (!e || u.effects.includes(id) || NOT_TAUGHT.includes(e.action.kind) || e.target === 'unitsOfType') return false;
    if ((e.mana ?? 0) > (u.mana ?? 0)) return false; // it could never pay for it
    return validateEffect(e, 'unit', u.domain).length === 0;
  }).sort();
}

function weighted(rng: Rng, opts: LevelStat[], fav: LevelStat): LevelStat {
  const w = opts.map(s => WEIGHT[s] * (s === fav ? 3 : 1));
  let r = rng.next() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < opts.length; i++) { r -= w[i]; if (r < 0) return opts[i]; }
  return opts[opts.length - 1];
}
/** A kind's progression: `max` steps, three gains each (fewer if the match has fewer stats and abilities). */
export function rollProgression(rng: Rng, c: Content, u: UnitTypeDef, m: Partial<Mechanics> | undefined, max: number): LevelStep[] {
  const stats = statsInPlay(m, u), pool = teachable(c, u);
  const fav = rng.pick(stats);
  const taught = new Set<string>();
  const steps: LevelStep[] = [];
  for (let lv = 1; lv <= max; lv++) {
    const step: LevelGain[] = [];
    const left = pool.filter(id => !taught.has(id));
    // every third level, a new ability (the kind's path takes it)
    if (lv % 3 === 0 && left.length) { const id = rng.pick(left); taught.add(id); step.push({ skill: id }); }
    const free = [...stats];
    while (step.length < 3 && free.length) {
      const s = weighted(rng, free, fav);
      free.splice(free.indexOf(s), 1);
      step.push({ stat: s, amount: LEVEL_AMOUNT[s] });
    }
    // on the other levels, now and then an ability as the last choice
    if (lv % 3 !== 0 && step.length >= 2 && rng.next() < 0.3) {
      const more = pool.filter(id => !taught.has(id));
      if (more.length) { const id = rng.pick(more); taught.add(id); step[step.length - 1] = { skill: id }; }
    }
    steps.push(step);
  }
  return steps;
}

function shuffled<T>(rng: Rng, xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = rng.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/** The content with level progressions given to the kinds of unit the settings pick ([] for the rest). */
export function applyLevels(c0: Content, seed: number, m: Partial<Mechanics> | undefined, s: Pick<ExpansionSettings, 'levelUnits' | 'levelMax'>): Content {
  const rng = Rng.derive(seed >>> 0, 'levels');
  const c: Content = { ...c0, units: { ...c0.units } };
  // a kind that already says keeps it, cut to the match's most levels
  for (const u of Object.values(c.units)) if (u.levels !== undefined) c.units[u.id] = { ...u, levels: canLevel(u) ? u.levels.slice(0, s.levelMax) : [] };
  const open = Object.values(c.units).filter(u => u.levels === undefined && canLevel(u)).map(u => u.id).sort();
  const picked = new Set(shuffled(rng, open).slice(0, Math.round((open.length * s.levelUnits) / 100)));
  for (const id of open) c.units[id] = { ...c.units[id], levels: picked.has(id) ? rollProgression(rng, c, c.units[id], m, s.levelMax) : [] };
  for (const u of Object.values(c.units)) if (u.levels === undefined) c.units[u.id] = { ...u, levels: [] };
  return c;
}

// ---------------------------------------------------------------- a progression as text (the set editor)
const STAT_WORDS: Record<string, LevelStat> = { attack: 'attack', power: 'attack', defense: 'defense', defence: 'defense', movement: 'movement', move: 'movement', health: 'health', hp: 'health', vision: 'vision', mana: 'mana' };
/** "attack+1 | movement+1 ; skill:fury | health+2": levels split by ';', the gains of a level by '|' (the first is taken without the choice). */
export function formatProgression(steps: LevelStep[] | undefined): string {
  if (!steps) return '';
  if (!steps.length) return 'none';
  return steps.map(st => st.map(g => 'skill' in g ? `skill:${g.skill}` : `${g.stat}+${g.amount}`).join(' | ')).join(' ; ');
}
/** Reads the editor's text: blank (undefined) = rolled, "none" = no levels; anything it can't read is left out. */
export function parseProgression(text: string): LevelStep[] | undefined {
  const t = text.trim();
  if (!t) return undefined;
  if (/^(none|0|-)$/i.test(t)) return [];
  return t.split(';').map(level => level.split('|').map(x => x.trim()).flatMap((x): LevelGain[] => {
    const sk = /^skill\s*:\s*(\S+)$/i.exec(x);
    if (sk) return [{ skill: sk[1] }];
    const st = /^([a-z]+)\s*\+?\s*(\d+)?$/i.exec(x);
    const stat = st && STAT_WORDS[st[1].toLowerCase()];
    return stat ? [{ stat, amount: Math.max(1, Number(st![2] ?? 1)) }] : [];
  })).filter(st => st.length);
}
