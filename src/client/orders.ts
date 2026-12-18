// The client: orders the player gives, kept until the turn ends.
import type { CityFocus, Topic } from '../core/types';
import type { PlayerView } from '../core/view';
import { ui } from './state';
import { toast } from './toast';

// ---------------------------------------------------------------- orders kept by the client
export const goals = new Map<number, number>();
 // unit → destination tile (kept across turns)
export const paths = new Map<number, number[]>();
export const found = new Set<number>();
/** Name your cities: the name each founding settler gives its city */
export const foundName = new Map<number, string>();
/** Workers: the work each Worker is told to raise where it stands ('' stops it) */
export const workOrder = new Map<number, string>();
/** Promotions: the promotion picked for a unit (sent with the orders, or at once with moves at once) */
export const promoOrder = new Map<number, string>();
/** Unit levels: the gain picked for a unit's waiting level (its index in the level), sent with the orders or at once with moves at once */
export const levelOrder = new Map<number, number>();
/** Corps and armies: the unit each unit joins this turn */
export const joinOrder = new Map<number, number>();
/** Religious units: the city each spreads its religion to, or the foe it challenges, this turn */
export const faithOrder = new Map<number, { spread?: number; debate?: number }>();
/** Ranged attacks: the tile each of your units, and each of your walled cities, shoots at this turn */
export const shots = new Map<number, number>();
export const cityShots = new Map<number, number>();
export const cityBuild = new Map<number, string | null>();
/** Gold: cities whose build is bought this turn, tiles bought for cities, and a city picking a tile to buy */
export const cityBuy = new Set<number>();
export const cityBuyTile = new Map<number, number>();
/** Population: a new focus picked for a city this turn */
export const cityFocus = new Map<number, CityFocus>();
/** Action points: the units given an order this turn, in the order they were given (the engine pays for them in this order) */
export function acting(): number[] {
  return [...new Set([...found, ...shots.keys(), ...ui.raises.keys(), ...[...paths].filter(([, p]) => p.length).map(([id]) => id), ...(ui.view?.units.filter(u => u.movesLeft !== undefined).map(u => u.id) ?? [])])];
}
/** Moves at once (turn by turn): a move order is carried out as soon as it is given. */
export function instant(): boolean {
  return !!ui.view?.mechanics.sequential && !!ui.view.mechanics.instantMoves && !!ui.session?.move;
}
/** A foe's unit or city stands here (as far as you can see). */
export function foeOn(tile: number): boolean {
  return !!ui.view && (ui.view.units.some(x => x.tile === tile && !x.mine) || ui.view.cities.some(c => c.tile === tile && !c.mine));
}
/** Moves at once: send these moves now (and forget them as plans). */
export function moveNowAll(moves: { unit: number; path: number[] }[]) {
  if (!ui.view || !ui.session?.move || !moves.length) return;
  for (const m of moves) paths.delete(m.unit);
  ui.session.move({ player: ui.view.me, units: moves, cities: [] });
}
/** Action points: may this unit take an order (it already has one, or there is a point left)? Says why not. */
export function canOrder(uid: number, moving = true): boolean {
  const left = ui.view?.units.find(u => u.id === uid)?.movesLeft;
  if (left !== undefined && left <= 0 && moving) { toast('It has no moves left this turn.', 2500); return false; }
  if (left !== undefined) return true; // its action point is spent already
  const ap = ui.view?.ap;
  if (!ap) return true;
  const a = acting();
  if (a.includes(uid) || a.length < ap.total) return true;
  toast(`No action points left: all ${ap.total} are spent this turn. Hold another unit to free one.`, 3500);
  return false;
}
/** Trees: the tree the ponder panel and the tree screen show ('knowledge' or a TREE_DEFS id); ponderChoice and researchChoice hold its choices, laneChoices the others' */
export type UILane = string;
export const laneChoices: Record<UILane, { ponder: Topic | null; research: string | null }> = {};
/** Forget every tree's choices (a new turn). */
export function clearLaneChoices() { for (const l of Object.keys(laneChoices)) delete laneChoices[l]; }
/** Switch the tree being shown, keeping each tree's choices. */
export function setLane(l: UILane) {
  if (l === ui.uiLane) return;
  laneChoices[ui.uiLane] = { ponder: ui.ponderChoice, research: ui.researchChoice };
  ui.uiLane = l;
  ({ ponder: ui.ponderChoice, research: ui.researchChoice } = laneChoices[l] ?? { ponder: null, research: null });
}
/** A tree's choices, whichever is shown. */
export const choicesOf = (l: UILane) => l === ui.uiLane ? { ponder: ui.ponderChoice, research: ui.researchChoice } : laneChoices[l] ?? { ponder: null, research: null };
/** The view of a tree: the Knowledge tree's parts of the view, or another tree's. */
export function laneV(l: UILane = ui.uiLane): Pick<PlayerView, 'ponder' | 'research' | 'atlas' | 'barren'> & { name: string; mark: string; unit: string; color?: string; gather?: string } {
  const v = ui.view!;
  if (l === 'knowledge') return { ponder: v.ponder, research: v.research, atlas: v.atlas, barren: v.barren, name: 'Knowledge', mark: v.research ? '⚗' : '∴', unit: v.research ? 'research' : 'ponder power' };
  const lv = v.lanes.find(x => x.id === l)!;
  return { ponder: lv.ponder, research: lv.research, atlas: lv.atlas, barren: lv.barren, name: lv.name, mark: lv.mark, unit: lv.unit, color: lv.color, gather: lv.gather };
}
/** The trees in this match. */
export const lanesHere = (): UILane[] => [...(ui.view?.noKnowledge ? [] : ['knowledge']), ...(ui.view?.lanes ?? []).map(l => l.id)];
/** A tree's topic, or (Science) its goal. */
export function topicOf(l: UILane): Topic { const lv = laneV(l), ch = choicesOf(l); return lv.research ? ch.research ?? lv.research.target : ch.ponder ?? lv.ponder.topic; }
/** Civics: the options picked this turn (decision id → option) */
export const pendingCivics = new Map<string, 0 | 1>();
// diplomacy this turn: answers to offers, and new offers drafted
export const diploAnswers = new Map<number, 'accept' | 'decline'>();
export type Selection =
  | { kind: 'battle' }
  | { kind: 'unit'; id: number } | { kind: 'city'; id: number } | { kind: 'tile'; tile: number }
  | { kind: 'log' } | { kind: 'ponder' } | { kind: 'diplo' } | { kind: 'victory' } | { kind: 'deal' } | { kind: 'spells' } | { kind: 'policies' } | { kind: 'greats' } | { kind: 'faith' } | { kind: 'minors' } | { kind: 'government' } | { kind: 'civics' } | { kind: 'governors' } | { kind: 'dynasty' } | { kind: 'card'; key: string; back: Selection }
  | null;
