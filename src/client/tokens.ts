// Unit tokens (start menu look): a drawn figure for every unit, in the style of the Wild Boar emblem, and a ring in the
// colour of the unit's school (Holy, Death or Nature). A look only. Units that already have an emblem keep it; the rest
// get a figure picked from their name, then from their class.
import { lookupUnitIcon, type UnitIcon, UNIT_ICONS } from '../core/unitIcons';
import type { UnitClass } from '../core/view';
import { MORE_FIGURES } from './moreFigures';
import { PICTURES } from './pictures';

/** A token's figure: layers in a 24 x 24 box, each filled in ink, or in the seal's paper to cut a detail out. */
export interface TokenFig { layers: { d: string; paper?: boolean; evenodd?: boolean }[]; school?: string }

const ell = (x: number, y: number, w: number, h: number) => `M${x - w} ${y}a${w} ${h} 0 1 0 ${2 * w} 0a${w} ${h} 0 1 0 ${-2 * w} 0Z`;
const star = (x: number, y: number, r: number, n: number) => {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = Math.PI * (i / n - 0.5), rr = i % 2 ? r * 0.45 : r;
    d += `${i ? 'L' : 'M'}${(x + rr * Math.cos(a)).toFixed(2)} ${(y + rr * Math.sin(a)).toFixed(2)}`;
  }
  return d + 'Z';
};
type Layer = TokenFig['layers'][number];
const ink = (d: string): Layer => ({ d });
const cut = (d: string): Layer => ({ d, paper: true });

/** The figures for units without an emblem of their own. */
const FIGURES = {
  sword: [ink('M12 0.8L13.5 4V15.2H10.5V4Z M5.5 15H18.5Q19 16.2 18.5 17.4H5.5Q5 16.2 5.5 15Z M10.9 17.4H13.1V21H10.9Z' + ell(12, 22, 1.9, 1.3)), cut('M11.7 4.6H12.3V13.8H11.7Z')],
  spear: [ink('M12 0.5Q15.4 5.2 13 9.6H11Q8.6 5.2 12 0.5Z M11.2 9.6H12.8V23.5H11.2Z M8.6 10.2H15.4L14.8 11.6H9.2Z'), ink(ell(6.5, 16.5, 4.6, 5.6)), cut(ell(6.5, 16.5, 1.2, 1.4) + 'M4 13.2Q6.5 11.8 9 13.2L8.6 13.9Q6.5 12.8 4.4 13.9Z')],
  bow: [ink('M7.2 1.4Q21.6 12 7.2 22.6L5.6 22Q18.2 12 5.6 2Z M6.6 2.2H7.4V21.8H6.6Z M2.6 11.3H18.6V12.7H2.6Z M18.4 9.2L23.4 12L18.4 14.8Z M1 9.2L4.6 11.3V12.7L1 14.8L2.4 12Z')],
  horse: [ink('M6.5 23.4L7.6 14.4Q5.4 9.4 8.6 4.2L9.4 0.8L11.4 3.6L13 1.2L13.8 4.4Q18.4 5.8 21.8 11.2Q23 13.4 21.2 14.6Q19.6 15.4 17.4 13.8L15.4 13.2Q14.2 17.4 17.2 23.4Z'), cut(ell(14.6, 7.6, 0.95, 0.95) + ell(20.6, 12.4, 0.6, 0.55) + 'M9.6 6.2L8.4 9.2L9.2 9.6L10.4 6.6Z M8.8 10.6L7.9 13.4L8.7 13.7L9.6 11Z')],
  catapult: [ink('M2 16.4H22V18.6H2Z M10.8 16.6L12.8 8.2H14.8L14 16.6Z M7.2 15.8L19.2 3L20.8 4.4L8.8 17.2Z' + ell(20.6, 3.4, 2.4, 1.7) + ell(6, 20, 2.8, 2.8) + ell(18, 20, 2.8, 2.8)), cut(ell(6, 20, 0.9, 0.9) + ell(18, 20, 0.9, 0.9))],
  musket: [ink('M2.2 19.8L4 16.8L18.6 3.4L20.6 5.4L6.8 18.4L5 21.8Z M18.2 2.4L22.4 0.8L21.4 3.4L19.6 3.9Z M9.8 15.2L11.6 15L12.6 17.4L11 17.8Z')],
  armor: [ink('M2 14H22L20 19.4H4Z M7 8.6H15.4L16.6 14H5.8Z M15.4 10.2H23.4V11.8H15.4Z'), cut(ell(6, 16.8, 1.2, 1.2) + ell(10, 16.8, 1.2, 1.2) + ell(14, 16.8, 1.2, 1.2) + ell(18, 16.8, 1.2, 1.2))],
  eye: [ink('M0.8 12Q12 1.6 23.2 12Q12 22.4 0.8 12Z'), cut(ell(12, 12, 4.6, 4.6)), ink(ell(12, 12, 2.4, 2.4)), cut(ell(13, 11, 0.7, 0.7))],
  ship: [ink('M1 14.8H23L19.4 21.2H4.6Z M11.3 1.6H12.7V14.8H11.3Z M13.4 2.8Q20.6 8 13.4 13.6Z M10.6 4.4Q4.6 9 10.6 13.6Z M12.7 1.6L16.4 2.6L12.7 3.6Z')],
  house: [ink('M2.6 12.4L12 3L21.4 12.4H19.2V21.6H4.8V12.4Z M15.8 4.4H18.2V9.6L15.8 7.2Z'), cut('M10 21.6V15.2H14V21.6Z M6.8 13.4H9.2V15.8H6.8Z')],
  pick: [ink('M2.4 6.6Q12 -0.6 21.6 6.6L20.6 8.2Q12 2.8 3.4 8.2Z M10.9 4.2H13.1V23.4H10.9Z')],
  book: [ink('M1 5.6Q6.2 3.6 11.3 6.2V21.4Q6.2 19 1 21Z M12.7 6.2Q17.8 3.6 23 5.6V21Q17.8 19 12.7 21.4Z'), cut('M17.3 8.2H18.5V10.4H20.6V11.6H18.5V17H17.3V11.6H15.2V10.4H17.3Z')],
  banner: [ink('M4.6 0.8H6.6V23.4H4.6Z M6.6 2H20.6L16.8 6.6L20.6 11.2H6.6Z' + ell(5.6, 1, 1.5, 1.2))],
  staff: [ink('M11 8.4H13V23.4H11Z' + star(12, 5.4, 5, 5))],
  maw: [ink('M1 7Q12 -1 23 7L20.6 12.6L18.4 9.4L16.2 13.6L14 9.8L12 14L10 9.8L7.8 13.6L5.6 9.4L3.4 12.6Z M3.4 15L5.6 12.6L7.8 16.4L10 13L12 17L14 13L16.2 16.4L18.4 12.6L20.6 15Q12 25 3.4 15Z')],
  serpent: [ink('M1.2 14.6Q3.6 10.4 6.4 14.4Q9 18.4 11.6 14.2Q14 10 16.4 13.4Q17.6 15 18.6 13.2Q19 9.6 17.6 8.2L18.4 5.2Q21.4 4.6 23.2 7L22.4 8.6L20.6 8.4Q21.6 12.6 19.4 16Q17 19 14.6 16.2Q12.6 13.8 11 16.8Q8.4 21 5.4 17.2Q3.6 14.8 2.4 16.6Z'), cut(ell(20, 6.3, 0.5, 0.5))],
  ...MORE_FIGURES,
} satisfies Record<string, Layer[]>;
export type TokenFigure = keyof typeof FIGURES;
/** With the version editor's shelf of pictures. */
export const TOKEN_FIGURES: typeof FIGURES & Record<string, Layer[]> = { ...PICTURES, ...FIGURES };

/** Words in a unit's name that pick its figure, first match wins. An emblem id (a UnitIcon) reuses that emblem. */
const BY_NAME: [RegExp, TokenFigure | UnitIcon][] = [
  [/skelet|lich|bone/, 'skeleton'], [/plague|doctor/, 'plagueMask'], [/hound|wolf|dog|cerber|jackal/, 'cerberos'], [/reaper|wraith|death/, 'scythe'],
  [/golem|construct|colossus/, 'golem'], [/crusad|paladin|templar/, 'crusader'], [/priest|cleric|chalice|acolyte/, 'chalice'], [/angel|seraph/, 'angel'],
  [/faer|fairy|sprite|pixie/, 'faerie'], [/\bent\b|treant|dryad/, 'ent'], [/\belf|elves|ranger/, 'elf'], [/boar|swine|tusk/, 'boar'],
  [/serpent|kraken|leviathan|wyrm|eel|hydra/, 'serpent'],
  [/settler|colonist|pioneer|founder/, 'house'], [/worker|builder|labour|labor|miner|engineer/, 'pick'],
  [/missionar|apostle|monk|preacher|inquisit/, 'book'], [/general|admiral|captain|herald|standard|banner/, 'banner'],
  [/mage|wizard|sorcer|witch|warlock|shaman|druid|sage|seer|oracle|magus|necromanc/, 'staff'],
  [/ship|galley|boat|frigate|carrack|corsair|trireme|destroyer|dreadnought|ironclad|caravel|junk|raft|barge|fleet/, 'ship'],
  [/tank|cruiser|armou?r|mech|rotor|gunship/, 'armor'],
  [/catapult|trebuchet|ballista|onager|thrower|counterweight|bombard|cannon|gun battery|field gun|rocket|artillery|siege|ram\b|rams\b/, 'catapult'],
  [/musket|rifle|arquebus|gunner|infantry|fusil|troop/, 'musket'],
  [/bow|archer|arbalest|crossbow|slinger|sling|javelin|skirmisher/, 'bow'],
  [/rider|horse|cavalry|knight|lancer|lance|chariot|hussar|dragoon|cuirassier|mounted|camel|elephant/, 'horse'],
  [/spear|pike|hoplite|phalanx|halberd|lancer/, 'spear'],
  [/scout|pathfinder|explorer|spy|watcher|tracker|outrider/, 'eye'],
  [/sword|blade|legion|warrior|club|axe|berserk|guard|soldier|militia|levy|man-at-arms|men-at-arms/, 'sword'],
];
/** By class, when the name says nothing. */
const BY_CLASS: Record<UnitClass, TokenFigure> = { melee: 'sword', ranged: 'bow', mounted: 'horse', siege: 'catapult', armor: 'armor', recon: 'eye', naval: 'ship', civilian: 'house' };

/** Ring colours of the three schools, as in the unit emblem key. */
export const SCHOOL_RING: Record<string, string> = { Nature: '#396341', Necromancy: '#58445e', Holy: '#86621e' };

export interface TokenUnit { name: string; icon?: UnitIcon; figure?: string; cls: UnitClass; canFound: boolean; canWork?: boolean; domain?: string; tags?: string[]; sigil: number; religious?: string }

/** Which figure a unit type gets: its own emblem, else a word in its name, else its kind. */
export function tokenFigureId(t: TokenUnit): TokenFigure | UnitIcon {
  if (t.icon) return t.icon;
  if (t.figure && Object.prototype.hasOwnProperty.call(TOKEN_FIGURES, t.figure)) return t.figure as TokenFigure;
  if (t.canFound) return 'house';
  if (t.canWork) return 'pick';
  const name = t.name.toLowerCase();
  for (const [re, id] of BY_NAME) if (re.test(name)) return id;
  if (t.tags?.includes('monster')) return t.domain === 'water' ? 'serpent' : 'maw';
  return BY_CLASS[t.cls] ?? 'sword';
}

const isEmblem = (id: string): id is UnitIcon => Object.prototype.hasOwnProperty.call(UNIT_ICONS, id);

/** A unit type's token: the figure's layers and, for a unit of Holy, Death or Nature, its school's ring colour. */
export function unitToken(t: TokenUnit): TokenFig {
  const id = tokenFigureId(t);
  const school = t.icon ? SCHOOL_RING[UNIT_ICONS[t.icon].family] : undefined;
  if (isEmblem(id)) {
    const icon = lookupUnitIcon(id, t.sigil);
    return { layers: [{ d: icon!.path, evenodd: true }], school };
  }
  return { layers: TOKEN_FIGURES[id], school };
}

/** A seal's spec with its token added when the look is on. */
export function withToken<S extends object>(spec: S, t: TokenUnit, on: boolean): S & { token?: TokenFig } {
  return on ? { ...spec, token: unitToken(t) } : spec;
}
