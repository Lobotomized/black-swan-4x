// What kind of body a unit has, and which school it belongs to, read from what it is (its emblem, class, domain,
// tags and the words of its name) rather than from its id, so the looks built on them (Living units, Fitting deaths)
// work the same for the Holy, Death and Nature units, every other mode's roster, generated units and custom ones.
// A look only: nothing here changes play.
import type { ViewUnitType } from '../core/view';
import { UNIT_ICONS } from '../core/unitIcons';

/** How a unit moves when it stands still, and what it leaves when it falls. */
export type UnitBody = 'flier' | 'ship' | 'swimmer' | 'tree' | 'undead' | 'beast' | 'machine' | 'civilian' | 'soldier';
export const UNIT_BODIES: readonly UnitBody[] = ['flier', 'ship', 'swimmer', 'tree', 'undead', 'beast', 'machine', 'civilian', 'soldier'];
export type School = 'holy' | 'death' | 'nature';

type Kind = Pick<ViewUnitType, 'name' | 'icon' | 'cls' | 'domain' | 'tags'> & { flying?: boolean };

const words = (s: string) => s.toLowerCase();
const UNDEAD = /\b(skelet\w*|bone\w*|skull\w*|ghost\w*|reaper|lich\w*|zombie\w*|ghoul\w*|wraith\w*|spectr\w*|phantom\w*|revenant\w*|mummy|mummies|undead|vampire\w*|banshee\w*)\b/;
const TREE = /\b(ent|ents|treant\w*|tree\w*|oak\w*|dryad\w*|willow\w*|sapling\w*|thornling\w*)\b/;
const SWIMMER = /\b(turtle\w*|whale\w*|serpent\w*|kraken\w*|leviathan\w*|shark\w*|dolphin\w*|squid\w*|crab\w*)\b/;
const BEAST = /\b(boar\w*|wolf|wolves|bear\w*|hound\w*|cerber\w*|lion\w*|tiger\w*|beast\w*|dragon\w*|griffin\w*|wyvern\w*|troll\w*|ogre\w*|spider\w*|elephant\w*|mammoth\w*|horse\w*|stag\w*)\b/;
const MACHINE = /\b(golem\w*|engine\w*|catapult\w*|cannon\w*|ram|trebuchet\w*|ballista\w*|tank\w*|artillery|mortar\w*|automaton\w*|construct\w*|gun\w*|bomber\w*|robot\w*|mech\w*)\b/;
const GHOSTLY = /\b(ghost\w*|spectr\w*|phantom\w*|wraith\w*|spirit\w*|banshee\w*)\b/;

/** The kind of body a unit has. */
export function bodyOf(t: Kind): UnitBody {
  const n = words(t.name), icon = t.icon;
  if (t.flying || icon === 'faerie' || icon === 'angel') return 'flier';
  if (t.domain === 'water') return icon === 'turtle' || SWIMMER.test(n) ? 'swimmer' : 'ship';
  if (icon === 'skeleton' || icon === 'boneBow' || icon === 'scythe' || UNDEAD.test(n)) return 'undead';
  if (icon === 'ent' || TREE.test(n)) return 'tree';
  if (icon === 'golem' || t.cls === 'siege' || t.cls === 'armor' || MACHINE.test(n)) return 'machine';
  if (icon === 'boar' || icon === 'cerberos' || t.tags.includes('monster') || BEAST.test(n)) return 'beast';
  if (t.cls === 'civilian') return 'civilian';
  return 'soldier';
}

/** Is it a ghost of a thing (the Ghost Ship, a wraith): drawn see-through, with no reflection. */
export const ghostly = (t: Pick<ViewUnitType, 'name'>) => GHOSTLY.test(words(t.name));

const FAMILY_SCHOOL: Record<string, School> = { Holy: 'holy', Necromancy: 'death', Nature: 'nature' };
/** The school a unit belongs to: its emblem's family, else the words of its name; undefined for a plain unit. */
export function unitSchool(t: Pick<ViewUnitType, 'name' | 'icon'>): School | undefined {
  const fam = t.icon ? UNIT_ICONS[t.icon]?.family : undefined;
  if (fam && FAMILY_SCHOOL[fam]) return FAMILY_SCHOOL[fam];
  const n = words(t.name);
  if (/\b(druid\w*|ranger\w*|elf|elves|ent|ents|treant\w*|dryad\w*|faer\w*|boar\w*|grove\w*|thorn\w*|moon\w*|nature|turtle\w*)\b/.test(n)) return 'nature';
  if (/\b(skelet\w*|bone\w*|necro\w*|grave\w*|ghoul\w*|wraith\w*|reaper|plague|lich\w*|cerber\w*|golem\w*|death|ghost\w*|zombie\w*)\b/.test(n)) return 'death';
  if (/\b(priest\w*|paladin\w*|crusad\w*|templar\w*|angel\w*|seraph\w*|monk\w*|cleric\w*|acolyte\w*|holy|saint\w*)\b/.test(n)) return 'holy';
  return undefined;
}

/** Each school's colours: its main ink and a pale glow. A plain unit uses the plain ink. */
export const SCHOOL_INK: Record<School | 'plain', { ink: string; glow: string }> = {
  holy: { ink: '#b8901f', glow: '#f3d77a' },
  death: { ink: '#5d4370', glow: '#9fd38a' },
  nature: { ink: '#3f7d3a', glow: '#a9d77f' },
  plain: { ink: '#3b5f9a', glow: '#b9cbe6' },
};
