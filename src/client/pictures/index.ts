// The big shelf of pictures for the version editor: 750 figures that units and spells can both wear, in groups for the
// picker (the building drawings are in buildings.ts and city/). A file of a version keeps a picture's id, so never rename one,
// and never give one the id of an emblem (UNIT_ICONS), which would be drawn in its place.
import type { Layer } from '../figureTools';
import { ANIMALS } from './animals';
import { ARMS, HAND_HELD } from './arms';
import { FOLK } from './folk';
import { FOOD } from './food';
import { HOLY } from './holy';
import { MAGIC } from './magic';
import { NATURE } from './nature';
import { REALM } from './realm';
import { THINGS } from './things';
import { UNDEAD } from './undead';
import { VEHICLES } from './vehicles';
import { WILD } from './wild';
import { WINGS } from './wings';

export { HAND_HELD };
const SHELVES: [string, Record<string, Layer[][]>][] = [
  ['Arms and armour', ARMS], ['Tools and things', THINGS], ['People and monsters', FOLK], ['Land animals', ANIMALS], ['Birds, insects and sea life', WINGS],
  ['Ships, carts and machines', VEHICLES], ['Plants, land and sky', NATURE], ['Food and drink', FOOD], ['Magic and faith', MAGIC], ['Wealth and rule', REALM],
  ['Holy', HOLY], ['Undead', UNDEAD], ['Nature folk and beasts', WILD],
];
/** Names that are not just their id in words. */
const NAMES: Record<string, string> = { deathsDoor: 'Death\'s door', bishopPalace: 'Bishop\'s palace', swordInStone: 'Sword in the stone', ichthys: 'Fish of faith', willOWisp: 'Will-o\'-the-wisp', shipsWheel: 'Ship\'s wheel', eyeOfHorus: 'Eye of Horus', yinYang: 'Yin and yang', witchHut: 'Witch\'s hut', wizardTower: 'Wizard\'s tower', schoolOfHoly: 'School of Holy', schoolOfDeath: 'School of Death', schoolOfNature: 'School of Nature', heavensGate: 'Heaven\'s gate', giantsHouse: 'Giant\'s house', alchemistLab: 'Alchemist\'s lab', leanTo: 'Lean-to', dice: 'Die', horseHead: 'Horse\'s head', toyDoll: 'Doll', jackLantern: 'Jack-o\'-lantern', halo: 'Saint', timeTurn: 'Turning back time', ghoulHand: 'Hand from the grave', jackOLanternHouse: 'Jack-o\'-lantern house', willOTheWisps: 'Will-o\'-the-wisps', cursedJackInTheBox: 'Cursed jack-in-the-box', ladybirdOfOurLady: 'Ladybird of Our Lady', bonfireOfSaintJohn: 'Bonfire of Saint John', roadToJerusalem: 'Road to Jerusalem', starOfDavidHall: 'Star of David hall', fishOnFriday: 'Fish on Friday', threeKingsTent: 'Three kings\' tent', netMendersHut: 'Net menders\' hut', twelveApostlesTable: 'Twelve apostles\' table', seamstressThimble: 'Seamstress\'s thimble', toadStoolSeat: 'Toad on a toadstool', knightAtPrayerTomb: 'Tomb of the knight at prayer', crossedOutDoor: 'Crossed-out door' };
/** Ids that name an owner: `crowsNest` is "Crow's nest". */
const OWNED = new Set(('jonahsWhale jacobsWell lionsDen wiseKingsThrone samsonsPillars needlesEye archersTarget knightsCrossHall knightsVigil crowsNest pilgrimsRaft cupidsBow healersBottle orphansTeddy sweepersRest monksAle monksCow noahsGiraffes gardenersSpade bridesBouquet championsCup basilisksBane pilgrimsCairn pilgrimsPack scholarsLens masonsCompasses houndsCollar ferrymansLanding ghostCaptainsHat graveDiggersShovel headsmansBlock executionersHood vampiresCloak gorgonsGarden devilsTrident devilsTailGate deathsHeadMoth crowsChestnut moanersWell undertakersHat pharaohsCurse phantomsMask ghostChildrensSwing witchsBroom witchsBoots hagsSwampHouse shrivelledHagsCauldron devilsContract cryptKeepersKeys deathsDoorbell graveRobbersLantern ravensLetter robinsNestBox dryadsTree satyrsPipes nymphsBath zephyrsKites wrensTeapotNest').split(' '));
/** `throwingStar` is "Throwing star". */
export const pictureName = (id: string) => NAMES[id] ?? id[0].toUpperCase() + (OWNED.has(id) ? id.replace(/s(?=[A-Z])/, '\'s') : id).slice(1).replace(/[A-Z]/g, c => ` ${c.toLowerCase()}`);

export const PICTURES: Record<string, Layer[]> = Object.fromEntries(SHELVES.flatMap(([, set]) => Object.entries(set).map(([id, ls]) => [id, ls.flat()])));
/** Every picture for a picker: its id, name and group, the groups in order. */
export const PICTURE_LIST = SHELVES.flatMap(([group, set]) => Object.keys(set).map(id => ({ id, label: pictureName(id), group })));
