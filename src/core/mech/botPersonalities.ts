// A mechanic: Bot personalities. Each AI realm rolls, from the match seed, a leaning (warlord, builder, expander or
// scholar), a favourite tree (when the match has more than one) and its own tastes: a small liking or dislike for each
// unit, building and discovery. The AI (src/ai/ai.ts) weights what it builds and researches by them. Nothing in the
// engine changes: the same orders are open to every realm. Off, every bot weighs everything the same way, as before.
import { mechanicOn } from '../base/helpers';
import { Rng } from '../rng';
import { KNOWLEDGE_TREE } from '../treeDefs';
import type { GameState, PlayerState } from '../types';
import { lanesOf, laneOf, treeOf } from './lanes';

export const botPersonalitiesOn = (state: GameState) => mechanicOn(state, 'botPersonalities');

export type BotStyle = 'warlord' | 'builder' | 'expander' | 'scholar';
export const BOT_STYLES: BotStyle[] = ['warlord', 'builder', 'expander', 'scholar'];
export const BOT_STYLE_WORDS: Record<BotStyle, string> = {
  warlord: 'a warlord (a bigger army, soldiers first)',
  builder: 'a builder (buildings and wonders first, a smaller army)',
  expander: 'an expander (more cities, settling for longer)',
  scholar: 'a scholar (whatever feeds research)',
};

export interface Persona {
  style: BotStyle;
  /** the tree it favours: what feeds it and what it unlocks weigh more (none when the match has one tree) */
  lane?: string;
  /** how much it likes this unit, building or discovery: 0.8 to 1.2, fixed for the match */
  taste: (id: string) => number;
}

/** A realm's personality, the same every time for a seed; undefined when the option is off or for city-states and the wild. */
export function personaOf(state: GameState, p: PlayerState): Persona | undefined {
  if (!botPersonalitiesOn(state) || p.minor || p.wild) return undefined;
  const base = (state.seed >>> 0) ^ Math.imul(p.id + 1, 0x2c1b3c6d);
  const rng = Rng.derive(base, 'persona');
  const style = rng.pick(BOT_STYLES);
  // only trees that hold discoveries (Holy, Death and Nature has no Knowledge tree)
  const lanes = lanesOf(state).filter(l => Object.values(state.content.knowledge).some(k => laneOf(k) === l));
  const lane = lanes.length > 1 ? rng.pick(lanes) : undefined;
  const cache = new Map<string, number>();
  const taste = (id: string) => {
    let t = cache.get(id);
    if (t === undefined) { t = 0.8 + Rng.derive(base, `taste:${id}`).next() * 0.4; cache.set(id, t); }
    return t;
  };
  return { style, lane, taste };
}

/** How much of a tree's power these effects (and this ponder power) make: for a favourite tree. */
export function lanePowerOf(state: GameState, lane: string, effects: string[], ponderPower: number): number {
  if (lane === KNOWLEDGE_TREE) return Math.max(0, ponderPower);
  const kind = treeOf(state, lane)?.power;
  if (!kind) return 0;
  return effects.reduce((s, e) => {
    const a = state.content.effects[e]?.action;
    if (!a || a.kind !== kind || (a.kind === 'treePower' && a.tree !== lane)) return s;
    return s + ('amount' in a && typeof a.amount === 'number' ? Math.max(0, a.amount) : 1);
  }, 0);
}
