// Map resources: things that lie on land tiles and help whoever's territory holds them (Stone, the Altars of Nature,
// Death and Holiness, the Nature, Death and Holy Shrines). Each is an optional mechanic of its own (On / Off / Random) with an amount on the start menu.
//
// To add one: an entry in MAP_RESOURCES below, its flag in `Mechanics` and `DEFAULT_MECHANICS` and its amount in
// `ExpansionSettings` and `DEFAULT_EXPANSION` (src/core/types.ts), and its mark in MAP_RESOURCE_LOOKS
// (src/client/ink.ts). The start menu (toggle and amount), placement, the Chronicle, the view, the map, the tile
// tooltip, the city panel and what it gives all read the list. Add new ones at the end, so earlier ones are
// placed as before.
import { mechanicOn } from '../base/helpers';
import { citiesOf, territory } from '../base/world';
import { defineMechanic } from '../rules';
import type { GameState, PlayerState } from '../types';

export type MapResourceId = 'stone' | 'altarNature' | 'altarDeath' | 'altarHoly' | 'shrineNature' | 'shrineDeath' | 'shrineHoly';
export interface MapResourceDef {
  /** its mechanic flag, its amount's key in ExpansionSettings and its start-menu key */
  id: MapResourceId;
  name: string;
  plural: string;
  /** at ×1, one for this many land tiles */
  per: number;
  /** what each one gives: production to the city whose territory holds it, a skill tree's power to that city's realm, or mana of a school to that realm (shrines.ts) */
  gives: { production: number } | { tree: string; power: number } | { mana: string; amount: number };
  /** how it looks on the map, for the start menu's help */
  look: string;
  /** the mechanics it needs to mean anything (for the start menu's help) */
  needs?: string;
}

export const MAP_RESOURCES: MapResourceDef[] = [
  { id: 'stone', name: 'Stone', plural: 'stones', per: 12, gives: { production: 1 }, look: 'a grey cairn' },
  { id: 'altarNature', name: 'Altar of Nature', plural: 'Altars of Nature', per: 24, gives: { tree: 'nature', power: 1 }, look: 'a stone altar under a green leaf', needs: 'Holy, Death and Nature' },
  { id: 'altarDeath', name: 'Altar of Death', plural: 'Altars of Death', per: 24, gives: { tree: 'death', power: 1 }, look: 'a stone altar under a dark skull', needs: 'Holy, Death and Nature' },
  { id: 'altarHoly', name: 'Altar of Holiness', plural: 'Altars of Holiness', per: 24, gives: { tree: 'holy', power: 1 }, look: 'a stone altar under a golden cross', needs: 'Holy, Death and Nature' },
  { id: 'shrineNature', name: 'Nature Shrine', plural: 'Nature Shrines', per: 24, gives: { mana: 'nature', amount: 2 }, look: 'a small green-roofed temple with a leaf in its doorway', needs: 'Holy, Death and Nature and Magic (spellbook)' },
  { id: 'shrineDeath', name: 'Death Shrine', plural: 'Death Shrines', per: 24, gives: { mana: 'death', amount: 2 }, look: 'a small purple-roofed temple with a skull in its doorway', needs: 'Holy, Death and Nature and Magic (spellbook)' },
  { id: 'shrineHoly', name: 'Holy Shrine', plural: 'Holy Shrines', per: 24, gives: { mana: 'holy', amount: 2 }, look: 'a small golden-roofed temple with a cross in its doorway', needs: 'Holy, Death and Nature and Magic (spellbook)' },
];
export const MAP_RESOURCE_IDS = MAP_RESOURCES.map(r => r.id);
export const mapResourceDef = (id: string) => MAP_RESOURCES.find(r => r.id === id);

/** The tiles that hold it (Stone keeps its own field, as older saves have it). */
export function resourceTiles(state: GameState, id: MapResourceId): number[] | undefined {
  return id === 'stone' ? state.stones : state.mapResources?.[id];
}
/** Its option is on and the match placed it. */
export const mapResourceOn = (state: GameState, id: MapResourceId) => mechanicOn(state, id) && !!resourceTiles(state, id);
/** How many of it lie among these tiles (0 when its option is off). */
export function mapResourcesIn(state: GameState, id: MapResourceId, tiles: number[]): number {
  if (!mapResourceOn(state, id)) return 0;
  const at = new Set(resourceTiles(state, id));
  return tiles.filter(t => at.has(t)).length;
}
/** What one gives a turn: how much of what (production, a tree's power by its name, or a school's mana). */
export function mapResourceEach(state: GameState, r: MapResourceDef): { amount: number; of: string } {
  const g = r.gives, treeName = (id: string) => state.settings.trees?.find(t => t.id === id)?.name ?? id;
  if ('mana' in g) return { amount: g.amount, of: `${treeName(g.mana)} mana` };
  return 'tree' in g ? { amount: g.power, of: treeName(g.tree) } : { amount: g.production, of: 'production' };
}
/** What one gives, in words (for the tile tooltip and the Chronicle). */
export function mapResourceGives(state: GameState, r: MapResourceDef): string {
  const e = mapResourceEach(state, r);
  return `+${e.amount} ${e.of} a turn to the ${'production' in r.gives ? 'city' : 'realm'} whose territory holds it`;
}
/** The production a city gets from the resources in its land (Stone). */
export function mapResourceProduction(state: GameState, tiles: number[]): number {
  let n = 0;
  for (const r of MAP_RESOURCES) if ('production' in r.gives) n += mapResourcesIn(state, r.id, tiles) * r.gives.production;
  return n;
}
/** How many of it lie in the land of a realm's cities (0 when its option is off). */
export function mapResourceHeld(state: GameState, p: PlayerState, id: MapResourceId): number {
  if (!mapResourceOn(state, id)) return 0;
  const terr = territory(state), mine = new Set(citiesOf(state, p.id).map(c => c.id));
  return resourceTiles(state, id)!.filter(t => terr[t] >= 0 && mine.has(terr[t])).length;
}
/** A skill tree's power a realm gets from the resources in its cities' land (the Altars), by resource. */
export function mapResourcePower(state: GameState, p: PlayerState, tree: string, add: (label: string, n: number) => void) {
  const defs = MAP_RESOURCES.filter(r => 'tree' in r.gives && r.gives.tree === tree && mapResourceOn(state, r.id));
  if (!defs.length) return;
  const terr = territory(state), mine = new Set(citiesOf(state, p.id).map(c => c.id));
  for (const r of defs) {
    const count = resourceTiles(state, r.id)!.filter(t => terr[t] >= 0 && mine.has(terr[t])).length;
    if (count && 'tree' in r.gives) add(r.name, count * r.gives.power);
  }
}

for (const r of MAP_RESOURCES) if (r.id !== 'stone' && !('mana' in r.gives)) defineMechanic({ id: r.id, on: state => mapResourceOn(state, r.id) });
