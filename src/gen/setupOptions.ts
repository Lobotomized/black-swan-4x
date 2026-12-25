// The start menu's numbers (by their keys, as in SETTINGS of client/options.ts) as the options a match is made with.
import type { SettingChoice } from '../core/types';
import type { NewGameOptions } from './game';

type Numbers = Record<string, SettingChoice | undefined>;
const group = (s: Numbers, keys: Record<string, string>) => Object.fromEntries(Object.entries(keys).filter(([, k]) => s[k] !== undefined).map(([o, k]) => [o, s[k]]));
const same = (...ks: string[]) => Object.fromEntries(ks.map(k => [k, k]));
const EXPANSION = same('disasters', 'stone', 'altarNature', 'altarDeath', 'altarHoly', 'shrineNature', 'shrineDeath', 'shrineHoly', 'freeUnits', 'cityStates', 'strategic', 'wideCost', 'basicUnits', 'cityCap',
  'settlerGrowth', 'startUnits', 'manaPool', 'manaRegen', 'manaUnits', 'manaCosts', 'levelUnits', 'levelMax', 'levelKills', 'dynastyPoints', 'suitorWait');
const VICTORY = same('dominionPct', 'holdTurns', 'scoreTurns', 'foodSurplus', 'stockpile', 'sciencePct', 'cultureBranches', 'diploTurns');

export function numberOptions(s: Numbers): Pick<NewGameOptions, 'tree' | 'food' | 'tick' | 'seasons' | 'mapSize' | 'draftCards' | 'expansion' | 'rules' | 'monsters' | 'victory'> {
  return {
    tree: group(s, same('depth', 'breadth')), food: s.food, tick: s.tick, seasons: s.seasons, mapSize: s.mapSize, draftCards: s.draftCards,
    expansion: group(s, EXPANSION), rules: group(s, same('foodPerCity', 'foodPerDeposit', 'buildingSlots')),
    monsters: group(s, { density: 'monsterDensity', strength: 'monsterStrength' }), victory: group(s, VICTORY),
  };
}
