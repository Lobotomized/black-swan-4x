// Units you can build from the start (option startBuilds): hand-made units that join any match, which every city can
// build from turn 1 without a discovery, like the Settler. Which of them are in a match is ticked on the start menu.
//
// To add a unit, add an entry to START_BUILD_UNITS: it shows on the start menu at once, as a choice of its own.
// A unit: its id (kept for good, so saves and menus still find it), name, Attack and Defense dice, speed, production
// and Food; `domain` 'water' makes it a ship (only coastal cities build it), `carry` lets it carry land units,
// `unload` gives a ship the Unload skill (set the unit aboard down on land next to it), `flying` lets it cross land and water, `range` and `shot` make it shoot (with Ranged attacks), and `blurb` is
// what the start menu says about it.
import type { Content, Die, Domain, Effect, UnitTypeDef } from '../core/types';
import { describeEffect, namerOf } from './effects';

export interface StartBuildUnit {
  id: string; name: string; attack: number[]; defense: number[]; mv: number; cost: number; food: number;
  domain?: Domain; flying?: boolean;
  /** carries this many land units (cargo goes down with it) */
  carry?: number;
  /** the Unload skill: sets a unit it carries down on land next to it */
  unload?: boolean;
  /** shoots this far, rolling the `shot` die (with Ranged attacks) */
  range?: number; shot?: number[];
  /** Unit vision: how many tiles around it the unit sees (absent: the standard sight radius) */
  vision?: number;
  /** a line for the start menu */
  blurb: string;
}
export const START_BUILD_UNITS: StartBuildUnit[] = [
  { id: 'sbShip', name: 'Ship', domain: 'water', attack: [1, 2, 3, 4, 5, 6], defense: [1, 2, 3, 4, 5, 6], mv: 3, cost: 8, food: 1, carry: 1, unload: true,
    blurb: 'A ship with a 1-6 Attack and Defense die that carries one land unit, and sets it down on land next to it with its Unload skill. Only coastal cities build it. Flyers can attack it, and if it sinks its cargo goes down with it.' },
];
export const START_BUILD_IDS = START_BUILD_UNITS.map(u => u.id);
/** The ids a list from the menu or the wire may hold: known ones, each once, in the catalogue's order. */
export function cleanStartBuilds(x: unknown): string[] | undefined {
  if (!Array.isArray(x)) return undefined;
  return START_BUILD_IDS.filter(id => x.includes(id));
}

const die = (faces: number[]): Die => faces.map(value => ({ value }));
/** The match's content with the chosen units added (each at tier 1, with no discovery that unlocks it). */
export function addStartBuilds(c0: Content, ids: string[]): Content {
  const c: Content = { ...c0, units: { ...c0.units }, effects: { ...c0.effects } };
  const ranged = !!c0.mechanics?.ranged;
  const fx = (e: Omit<Effect, 'conditions' | 'chance' | 'text'> & { text?: string }): string => {
    const effect: Effect = { conditions: [], chance: 1, text: '', ...e };
    effect.text = e.text ?? describeEffect(effect, namerOf(c));
    c.effects[e.id] = effect;
    return e.id;
  };
  START_BUILD_UNITS.forEach((s, i) => {
    if (!ids.includes(s.id)) return;
    const effects: string[] = [];
    if (s.carry) effects.push(fx({ id: `sbCarry${s.carry}`, name: 'Carry', trigger: 'passive', target: 'self', action: { kind: 'carry', amount: s.carry }, cost: 2, text: `It carries ${s.carry} land unit${s.carry > 1 ? 's' : ''}; they go down with it.` }));
    if (s.unload) effects.push(fx({ id: 'sbUnload', name: 'Unload', trigger: 'passive', target: 'self', action: { kind: 'unload' }, cost: 0.5 }));
    if (ranged && s.range) effects.push(fx({ id: `sbRange${s.range}`, name: 'Ranged', trigger: 'passive', target: 'self', action: { kind: 'ranged', range: s.range }, cost: 3, text: `It shoots at foes up to ${s.range} tiles away instead of moving, rolling its Ranged die; the target cannot strike back.` }));
    const def: UnitTypeDef = {
      id: s.id, name: s.name, attack: die(s.attack), defense: die(s.defense), movement: s.mv, ponderPower: 0, canFound: false, domain: s.domain ?? 'land',
      ...(s.flying ? { flying: true } : {}), ...(s.vision !== undefined ? { vision: s.vision } : {}),
      cost: s.cost, resources: {}, food: s.food, tags: s.mv >= 4 ? ['swift'] : [], effects, tier: 1, sigil: 5200 + i * 43,
      ...(ranged && s.shot ? { shot: die(s.shot) } : {}),
    };
    c.units[s.id] = def;
  });
  return c;
}
