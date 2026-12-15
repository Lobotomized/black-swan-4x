// A mechanic: cityNames (Name your cities). A player names each city they found; bots keep the rolled names.
import { mechanicOn } from '../base/helpers';
import type { GameState } from '../types';

/** The longest name a city may take. */
export const CITY_NAME_MAX = 24;
/** Name your cities: may a player give a city they found a name of their own? */
export const cityNamesOn = (state: GameState) => mechanicOn(state, 'cityNames');
/** A typed name made safe: no control characters, spaces squeezed, at most CITY_NAME_MAX characters. Empty: none (the rolled name stands). */
export function cleanCityName(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const name = [...raw.replace(/\p{C}/gu, '').replace(/\s+/g, ' ').trim()].slice(0, CITY_NAME_MAX).join('').trim();
  return name || undefined;
}
