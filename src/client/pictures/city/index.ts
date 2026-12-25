// Fifteen hundred more drawings for buildings, to pick in the version editor, and the groups its picker sorts every
// building drawing into. A file of a version keeps a drawing's id, so never rename one.
import { DEATH_BUILDINGS } from './death';
import { HOLY_BUILDINGS } from './holy';
import { CRAFTS, FARMS, HOMES } from './homes';
import { MORE_DEATH_CITY, MORE_HOLY_CITY, MORE_NATURE_CITY } from './moreSchools';
import { NATURE_BUILDINGS } from './nature';
import { FORTS, TRAVEL, WAR, WATERSIDE, WONDERS } from './realm';
import { DEATH, FAITH, SORCERY, WILDS } from './sacred';
import { DEATH_CITY, HOLY_CITY, NATURE_CITY } from './schools';
import { LEARNING, MODERN, TRADE } from './town';

/** Each group: its name, its new drawings, and the ids of the older ones (buildingArt.ts, moreBuildings.ts, buildings.ts) that belong with them. */
const SHELVES: [string, Record<string, string>, string][] = [
  ['School of Holy', { ...HOLY_CITY, ...MORE_HOLY_CITY, ...HOLY_BUILDINGS }, ''],
  ['School of Death', { ...DEATH_CITY, ...MORE_DEATH_CITY, ...DEATH_BUILDINGS }, ''],
  ['School of Nature', { ...NATURE_CITY, ...MORE_NATURE_CITY, ...NATURE_BUILDINGS }, ''],
  ['Homes', HOMES, 'house hut tent igloo treehouse cottage stiltHouse longhouse yurt tipi adobe palace'],
  ['Farms and food', FARMS, 'granary mill farm pond fold stable brewery greenhouse barn silo waterMill bakery beehives vineyard'],
  ['Crafts and industry', CRAFTS, 'kiln pit workshop sawmill smithy factory oilWell'],
  ['Trade and town', TRADE, 'market fountain lodge vault hall bank courthouse townHall inn shop warehouse well prison hospital'],
  ['Faith', FAITH, 'temple bell pagoda onionDome cathedral monastery chapel minaret stupa shrineGate altar'],
  ['Death and the undead', DEATH, 'mausoleum graveyard barrow hauntedHouse'],
  ['Wild places', WILDS, 'nature stones mushroom'],
  ['Magic', SORCERY, 'crystal wizardTower witchHut floatingIsland'],
  ['Castles and defences', FORTS, 'wall keep tower gatehouse watchtower castle palisade'],
  ['War', WAR, 'barracks'],
  ['Waterside', WATERSIDE, 'harbor lighthouse aqueduct shipyard'],
  ['Learning, art and leisure', LEARNING, 'library lens arena school theatre museum bathhouse'],
  ['Monuments and wonders', WONDERS, 'obelisk pyramid statue clockTower totem ziggurat ruins triumphalArch sphinx'],
  ['Travel', TRAVEL, 'bridge trainStation'],
  ['The modern world', MODERN, 'skyscraper radioMast'],
];

export const CITY: Record<string, string> = Object.assign({}, ...SHELVES.map(([, set]) => set));
/** Every building drawing's id with its group, the groups in order. */
export const BUILDING_GROUPS: [string, string][] = SHELVES.flatMap(([group, set, older]) => [...older.split(' ').filter(Boolean), ...Object.keys(set)].map((id): [string, string] => [id, group]));
