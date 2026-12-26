// City panel, City sheet: every building has a picture of its own. The kind of building (its name's last word:
// Granary, Pier, Kiln, Temple ...) picks the drawing; the rest of its name (Ember, Moth, Salt ...) picks the emblem on its
// banner, the banner's colour and what its walls are built of. No two buildings in a match share a picture: a clash moves to the next emblem or colour.
// A building whose name matches no kind (an editor-made one) gets one of the plain drawings, picked by its name.
// The buildings of the Schools (Holy, Death and Nature) get their school's style on top: its emblems, colours and walls,
// and a layer (ivy and grass; cracks, bones and a crow; a halo of rays and gilt). A look only: nothing here changes play.
import type { PlayerView } from '../core/view';
import { MORE_BUILDINGS, MORE_BUILDING_NAMES } from './moreBuildings';
import { pictureName } from './pictures';
import { BUILDINGS } from './pictures/buildings';
import { CITY } from './pictures/city';

type Base = keyof typeof BASES;
/** Every drawing, by its id: a building of the version editor may name one (BuildingDef.figure). */
export const BUILDING_FIGURES: Record<string, string> = {
  granary: 'Granary', library: 'Library', wall: 'City wall', market: 'Market', fountain: 'Fountain', mill: 'Windmill', kiln: 'Kiln', harbor: 'Harbour', lighthouse: 'Lighthouse', barracks: 'Barracks', temple: 'Temple', keep: 'Keep', pit: 'Mine', farm: 'Farm', pond: 'Pond', lodge: 'Lodge', lens: 'Observatory', arena: 'Arena', obelisk: 'Obelisk', pyramid: 'Pyramid', bell: 'Bell gate', statue: 'Statue', school: 'School', vault: 'Vault', stones: 'Standing stones', fold: 'Sheepfold', hall: 'Great hall', house: 'House', tower: 'Tower', workshop: 'Workshop', nature: 'Great tree',
  ...MORE_BUILDING_NAMES, ...Object.fromEntries([...Object.keys(BUILDINGS), ...Object.keys(CITY)].map(id => [id, pictureName(id)])),
};
/** The drawings on a 32 × 32 square, standing on y = 29. Classes: f (filled body), l (line), h (hatching), w (water), g (gold), a (the accent colour). */
const BASES = {
  granary: '<path class="f" d="M9 29 V15 C9 8 23 8 23 15 V29 Z"/><path class="l" d="M9 15 H23 M9 20 H23 M9 25 H23"/><path class="f" d="M14 29 V24 H18 V29"/><path class="a" d="M16 6.5 L18 9 H14 Z"/>',
  library: '<path class="f" d="M4 29 V13 H28 V29 Z"/><path class="f" d="M3 13 L16 5 L29 13 Z"/><path class="f" d="M9 27 V19 C12 17.5 14.5 18 16 19.5 C17.5 18 20 17.5 23 19 V27 C20 25.5 17.5 26 16 27.5 C14.5 26 12 25.5 9 27 Z"/><path class="l" d="M16 19.5 V27.5"/><path class="h" d="M11 21 H14 M11 23 H14 M18 21 H21 M18 23 H21"/>',
  wall: '<path class="f" d="M2 29 V16 H5 V13 H8 V16 H11 V13 H14 V16 H18 V13 H21 V16 H24 V13 H27 V16 H30 V29 Z"/><path class="h" d="M2 20 H30 M2 24.5 H30 M8 16 V20 M16 16 V20 M24 16 V20 M5 20 V24.5 M12 20 V24.5 M20 20 V24.5 M27 20 V24.5 M9 24.5 V29 M17 24.5 V29 M24 24.5 V29"/>',
  market: '<path class="f" d="M5 29 V17 H27 V29 Z"/><path class="a" d="M3 17 L6 10 H26 L29 17 Z"/><path class="l" d="M10 10 L9 17 M16 10 V17 M22 10 L23 17"/><path class="l" d="M3 17 Q5.5 20 8.5 17 Q11 20 14 17 Q16.5 20 19 17 Q21.5 20 24 17 Q26.5 20 29 17"/><circle class="g" cx="11" cy="24" r="2"/><circle class="g" cx="16" cy="25" r="2"/><path class="f" d="M20 22 H25 V27 H20 Z"/>',
  fountain: '<path class="f" d="M5 29 V24 H27 V29 Z"/><path class="f" d="M14 24 V16 H18 V24"/><path class="f" d="M10 16 H22 L20 13 H12 Z"/><path class="w" d="M16 13 C16 8 11 6 8 11 M16 13 C16 8 21 6 24 11 M8 11 L7 22 M24 11 L25 22"/><path class="w" d="M7 26 Q10 25 13 26 Q16 27 19 26 Q22 25 25 26"/>',
  mill: '<path class="f" d="M11 29 L13 13 H19 L21 29 Z"/><path class="l" d="M16 12 L5 3 M16 12 L27 3 M16 12 L5 21 M16 12 L27 21"/><path class="h" d="M6 5 L9 3.5 M24 3.5 L27 5 M6 19 L9 20.5 M23 20.5 L26 19"/><circle class="a" cx="16" cy="12" r="2"/><path class="f" d="M14.5 29 V24 Q16 22 17.5 24 V29"/>',
  kiln: '<path class="f" d="M4 29 V18 Q4 12 12 12 Q20 12 20 18 V29 Z"/><path class="f" d="M21 29 V8 H26 V29 Z"/><path class="a" d="M8 29 V23 Q12 18 16 23 V29 Z"/><path class="h" d="M6 15 Q12 13 18 15 M22 12 H25 M22 17 H25 M22 22 H25"/><path class="l" d="M23.5 6 C21 4 26 3 24 1"/>',
  harbor: '<path class="f" d="M2 22 H18 V24 H2 Z"/><path class="l" d="M4 24 V29 M9 24 V29 M14 24 V29"/><path class="f" d="M17 24 Q24 27 31 24 L29 21 H19 Z"/><path class="l" d="M24 21 V7"/><path class="a" d="M24.5 8 L30 18 H24.5 Z"/><path class="w" d="M2 28 Q5 27 8 28 Q11 29 14 28 Q17 27 20 28 Q23 29 26 28 Q29 27 31 28"/>',
  lighthouse: '<path class="f" d="M12 29 L13.5 11 H18.5 L20 29 Z"/><path class="f" d="M12.5 11 V7 H19.5 V11 Z"/><path class="a" d="M14 7 L16 3 L18 7 Z"/><path class="g" d="M14.5 8 H17.5 V10 H14.5 Z"/><path class="h" d="M13 17 H19 M12.6 23 H19.4"/><path class="l" d="M20 8.5 L28 6 M20 9.5 L28 12 M12 8.5 L4 6 M12 9.5 L4 12"/>',
  barracks: '<path class="f" d="M3 29 L16 12 L29 29 Z"/><path class="f" d="M13 29 L16 22 L19 29"/><path class="l" d="M16 12 V5"/><path class="a" d="M16 5 L22 7 L16 9 Z"/><path class="l" d="M4 9 L12 23 M28 9 L20 23"/><path class="l" d="M3 8 L5 10.5 M29 8 L27 10.5"/>',
  temple: '<path class="f" d="M4 29 V27 H28 V29 Z M5 27 V25 H27 V27 Z"/><path class="f" d="M4 13 L16 6 L28 13 Z"/><path class="f" d="M5 13 H27 V15 H5 Z"/><path class="l" d="M8 15 V25 M12.7 15 V25 M19.3 15 V25 M24 15 V25"/><circle class="a" cx="16" cy="10.5" r="1.8"/>',
  keep: '<path class="f" d="M9 29 V11 H8 V7 H11 V9 H14 V7 H18 V9 H21 V7 H24 V11 H23 V29 Z"/><path class="f" d="M14 29 V23 Q16 20 18 23 V29"/><path class="l" d="M16 7 V1"/><path class="a" d="M16 1.5 L22 3.2 L16 5"/><path class="l" d="M12.5 14 V17 M19.5 14 V17"/><path class="h" d="M10 20 H13 M19 20 H22"/>',
  pit: '<path class="f" d="M2 29 L9 15 L16 11 L23 15 L30 29 Z"/><path class="a" d="M11 29 V22 Q16 16 21 22 V29 Z"/><path class="l" d="M11 22 H21 M13 22 V29 M19 22 V29"/><path class="l" d="M23 6 L28 11 M22 9 Q25 4 29 5"/>',
  farm: '<path class="f" d="M2 29 L7 19 H30 L30 29 Z"/><path class="h" d="M6 22 H29 M4.5 25 H29 M3 28 H29"/><path class="l" d="M10 19 V14"/><path class="f" d="M10 15 C5 14 5 8 10 7 C15 8 15 14 10 15 Z"/><path class="a" d="M20 19 V13 L24 10 L28 13 V19 Z"/>',
  pond: '<path class="f" d="M3 24 C3 18 29 18 29 24 C29 30 3 30 3 24 Z"/><path class="w" d="M7 23 Q10 22 13 23 M18 26 Q21 25 24 26"/><path class="a" d="M12 26 C14 23.5 18 23.5 19.5 25.5 L22 24 L21.5 26.5 L22 29 L19.5 27.5 C18 29.5 14 29 12 26 Z"/><path class="l" d="M25 19 C25 14 27 10 29 8 M5 19 C5 15 4 12 2 10"/>',
  lodge: '<path class="f" d="M3 29 V17 H29 V29 Z"/><path class="f" d="M1.5 17 L8 9 H24 L30.5 17 Z"/><path class="f" d="M22 9 V5 H25 V11"/><path class="l" d="M23.5 4 C21 2 26 1.5 24 0"/><path class="f" d="M13 29 V22 H19 V29"/><path class="a" d="M6 20 H10 V24 H6 Z M22 20 H26 V24 H22 Z"/>',
  lens: '<path class="f" d="M5 29 V20 H27 V29 Z"/><path class="f" d="M7 20 C7 10 25 10 25 20 Z"/><path class="l" d="M16 16 L26 5"/><path class="f" d="M23.5 4.5 L27.5 8.5 L29.5 6.5 L25.5 2.5 Z"/><circle class="a" cx="16" cy="16" r="2.2"/><path class="h" d="M7 24 H25"/>',
  arena: '<path class="f" d="M2 22 C2 14 30 14 30 22 V27 C30 30 2 30 2 27 Z"/><path class="l" d="M2 22 C2 26 30 26 30 22"/><path class="h" d="M6 17.5 V24.5 M11 16 V25.5 M16 15.6 V25.8 M21 16 V25.5 M26 17.5 V24.5"/><path class="a" d="M10 21 C10 19 22 19 22 21 C22 23 10 23 10 21 Z"/>',
  obelisk: '<path class="f" d="M12 29 L13.5 8 L16 4 L18.5 8 L20 29 Z"/><path class="f" d="M8 29 V26 H24 V29 Z"/><path class="g" d="M14.2 7.8 L16 4.5 L17.8 7.8 Z"/><path class="h" d="M15 12 H17 M14.8 16 H17.2 M14.6 20 H17.4"/>',
  pyramid: '<path class="f" d="M2 29 H30 L27 25 H5 Z"/><path class="f" d="M5 25 H27 L24 20 H8 Z"/><path class="f" d="M8 20 H24 L21 15 H11 Z"/><path class="f" d="M11 15 H21 L18.5 10 H13.5 Z"/><path class="a" d="M14.5 29 V24 H17.5 V29 Z"/><path class="g" d="M13.5 10 H18.5 L16 7 Z"/>',
  bell: '<path class="f" d="M4 29 V9 H28 V29 H23 V14 H9 V29 Z"/><path class="f" d="M3 9 L16 3 L29 9 Z"/><path class="g" d="M12 25 C12 19 13 16 16 16 C19 16 20 19 20 25 Z"/><circle class="l" cx="16" cy="26.5" r="1.2"/><path class="l" d="M16 14 V16"/><circle class="a" cx="16" cy="6.5" r="1.4"/>',
  statue: '<path class="f" d="M9 29 V24 H23 V29 Z"/><path class="f" d="M13 24 L13.5 15 L11 10 L13 9 L15 12 H17 L20 6 L22 7 L18.5 15 L19 24 Z"/><circle class="f" cx="16" cy="9.5" r="2.4"/><path class="g" d="M20 6 L21.5 3 L23 6.5 Z"/><path class="a" d="M10 26 H22"/>',
  school: '<path class="f" d="M3 29 V16 H29 V29 Z"/><path class="f" d="M12 16 V9 H20 V16"/><path class="f" d="M11 9 L16 4 L21 9 Z"/><path class="f" d="M13.5 29 V22 Q16 19.5 18.5 22 V29"/><circle class="a" cx="16" cy="12.5" r="2"/><path class="h" d="M5 20 H10 M22 20 H27 M5 24 H10 M22 24 H27"/>',
  vault: '<path class="f" d="M5 29 V17 H27 V29 Z"/><path class="f" d="M5 17 C5 10 27 10 27 17 Z"/><path class="l" d="M5 17 H27 M16 17 V29"/><circle class="g" cx="16" cy="21" r="2.2"/><path class="a" d="M8 20 H12 V26 H8 Z M20 20 H24 V26 H20 Z"/>',
  stones: '<path class="f" d="M3 29 V14 Q5 12 7 14 V29 Z M10 29 V10 Q12.5 8 15 10 V29 Z M18 29 V12 Q20.5 10 23 12 V29 Z M25.5 29 V16 Q27.5 14 29.5 16 V29 Z"/><path class="f" d="M9 10 H24 V7.5 H9 Z"/><path class="a" d="M16 2 L17.4 5 L16 6 L14.6 5 Z"/><path class="h" d="M4.5 19 V23 M12 15 V20 M20 17 V21 M27.5 20 V24"/>',
  fold: '<path class="l" d="M2 29 V19 M8 29 V19 M14 29 V19 M20 29 V19 M26 29 V19 M2 21.5 H30 M2 26 H30"/><path class="f" d="M7 17 C5 12 12 9 15 12 C18 10 23 12 22 16 C22 18 9 19 7 17 Z"/><circle class="a" cx="23.5" cy="12.5" r="2"/><path class="l" d="M10 18 V20 M19 18 V20"/>',
  hall: '<path class="f" d="M3 29 V15 H29 V29 Z"/><path class="f" d="M2 15 L16 6 L30 15 Z"/><path class="l" d="M7 29 V18 M12 29 V18 M20 29 V18 M25 29 V18"/><path class="a" d="M14 29 V21 Q16 18.5 18 21 V29 Z"/>',
  house: '<path class="f" d="M6 29 V15 L16 6 L26 15 V29 Z"/><path class="l" d="M4 16 L16 5 L28 16"/><path class="f" d="M13 29 V21 H19 V29"/><path class="a" d="M8.5 18 H11.5 V21 H8.5 Z M20.5 18 H23.5 V21 H20.5 Z"/><path class="f" d="M20 10 V5 H23 V12"/>',
  tower: '<path class="f" d="M10 29 V8 H22 V29 Z"/><path class="f" d="M8 8 L16 1.5 L24 8 Z"/><path class="f" d="M14 29 V23 Q16 21 18 23 V29"/><path class="a" d="M14.5 11 H17.5 V15 H14.5 Z"/><path class="h" d="M11 18 H21"/>',
  workshop: '<path class="f" d="M2 29 V16 L9 11 V16 L16 11 V16 L23 11 V16 L30 11 V29 Z"/><path class="f" d="M24 11 V4 H28 V13"/><path class="l" d="M26 3 C24 1 28 0.5 26.5 -1"/><path class="a" d="M5 20 H10 V25 H5 Z M13 20 H18 V25 H13 Z M21 20 H26 V25 H21 Z"/>',
  nature: '<path class="f" d="M16 3 C8 5 7 13 10 15 C6 17 9 22 16 21 C23 22 26 17 22 15 C25 13 24 5 16 3 Z"/><path class="l" d="M16 29 V10 M16 17 L12 13 M16 14 L20 11"/><path class="l" d="M10 29 H22"/><circle class="a" cx="12" cy="9" r="1.2"/>',
  ...MORE_BUILDINGS, ...BUILDINGS, ...CITY,
} as const;

/** The name's words that pick each drawing (checked from the end of the name, so "Moth Road House" is a lodge). */
const KINDS: [Base, string[]][] = [
  ['granary', ['granary', 'storehouse', 'larder', 'silo', 'barn']],
  ['library', ['library', 'reading room', 'archive', 'scrolls', 'college', 'university', 'public school', 'museum', 'gallery', 'academy', 'great library']],
  ['wall', ['wall', 'walls', 'palisade', 'rampart', 'bastion', 'ward', 'enclosure', 'great wall']],
  ['market', ['market', 'bank', 'exchange', 'commons', 'bazaar', 'trading post']],
  ['fountain', ['fountain', 'well', 'moonwell', 'aqueduct', 'sewer', 'bath', 'cistern']],
  ['mill', ['mill', 'windmill', 'water mill']],
  ['kiln', ['kiln', 'forge', 'works', 'factory', 'foundry', 'plant', 'smithy', 'refinery', 'iron valley']],
  ['harbor', ['harbor', 'harbour', 'pier', 'wharf', 'quay', 'dock', 'port', 'seaport', 'shipyard', 'shipwright yards']],
  ['lighthouse', ['lighthouse', 'beacon', 'beacon tower', 'broadcast tower', 'broadcast center']],
  ['barracks', ['barracks', 'training ground', 'muster', 'drill yard', 'armory', 'arsenal', 'military base', 'military academy', 'army', 'legion', 'camp']],
  ['temple', ['temple', 'shrine', 'church', 'chapel', 'cathedral', 'cloister', 'dome', 'parthenon', 'sunken temple', 'oracle', 'chapel of frescoes', 'cathedral of dawn', 'monastery']],
  ['keep', ['keep', 'castle', 'fortress', 'citadel', 'palace', 'red fortress', 'bone fortress']],
  ['pit', ['pit', 'delve', 'mine', 'quarry', 'copper pit']],
  ['farm', ['farm', 'orchard', 'terraces', 'terraced gardens', 'hanging terraces', 'garden', 'gardens']],
  ['pond', ['fishpond', 'pond', 'zoo']],
  ['lodge', ['lodge', 'road house', 'house', 'hall of echoes', 'inn', 'tavern', 'hospital', 'medical lab']],
  ['lens', ['lens', 'observatory', 'mirror', 'star mirror', 'research lab', 'laboratory']],
  ['arena', ['arena', 'stadium', 'amphitheater', 'opera', 'opera house', 'shell opera', 'colosseum', 'theatre', 'theater', 'grand arena']],
  ['obelisk', ['obelisk', 'needle', 'monolith', 'spire', 'clock tower', 'clock spire', 'monument', 'iron needle', 'sky spire', 'porcelain spire', 'stepped tower', 'iron lattice']],
  ['pyramid', ['pyramid', 'step pyramid', 'ziggurat', 'tombs', 'great tombs', 'petra', 'rose city']],
  ['bell', ['bell', 'bell of ages', 'gate', 'gate of dawn']],
  ['statue', ['colossus', 'statue', 'statue of zeus', 'giant', 'bronze giant', 'titan', 'harbor titan', 'redeemer', 'harbor redeemer', 'terracotta army', 'clay legion']],
  ['school', ['school', 'school of nature', 'school of death', 'school of holy']],
  ['vault', ['vault', 'star vault', 'treasury', 'stock exchange']],
  ['stones', ['stone circle', 'sun stones', 'stone enclosure', 'standing stones']],
  ['fold', ['fold', 'pasture', 'pen', 'paddock']],
  ['hall', ['hall', 'hall of scrolls', 'grand gallery', 'cloud citadel', 'closed palace', 'mountain palace', 'great rampart']],
  ['workshop', ['workshop', 'power plant', 'hydro plant', 'nuclear plant', 'solar plant']],
];
/** Drawings for a building whose name matches no kind. */
const PLAIN: Base[] = ['house', 'tower', 'hall', 'lodge', 'workshop', 'vault'];

/** The emblems on a building's banner, and their colours. */
const EMBLEMS = [
  'M0 -2.6 L0.8 -0.8 L2.6 -0.6 L1.2 0.6 L1.6 2.5 L0 1.5 L-1.6 2.5 L-1.2 0.6 L-2.6 -0.6 L-0.8 -0.8 Z', // star
  'M0 -2.6 C1.8 -0.8 1.8 1.6 0 2.6 C-1.8 1.6 -1.8 -0.8 0 -2.6 Z', // flame / leaf
  'M1.2 -2.4 A2.6 2.6 0 1 0 1.2 2.4 A2 2 0 1 1 1.2 -2.4 Z', // crescent
  'M-0.7 -2.6 H0.7 V-0.7 H2.6 V0.7 H0.7 V2.6 H-0.7 V0.7 H-2.6 V-0.7 H-0.7 Z', // cross
  'M0 -2.6 L2.4 0 L0 2.6 L-2.4 0 Z', // diamond
  'M-2.6 0.5 Q-1.3 -1.5 0 0.5 Q1.3 2.5 2.6 0.5 V1.8 Q1.3 3.8 0 1.8 Q-1.3 -0.2 -2.6 1.8 Z', // wave
  'M0 -2.6 A2.6 2.6 0 1 1 -0.01 -2.6 Z M0 -1.2 A1.2 1.2 0 1 0 0.01 -1.2 Z', // ring
  'M-2.4 2.2 L0 -2.6 L2.4 2.2 Z', // triangle
] as const;
const TINTS = ['#8c2b1e', '#24406b', '#3e5a2a', '#6b3d74', '#9a6b14', '#2a1d12'] as const;
/** What it is built of: whitewash, grey stone, red brick or timber (the colour of its walls). */
const BODIES = ['#efe0bd', '#d5d0c4', '#e2bfa0', '#d9bd85'] as const;

const words = (s: string) => s.toLowerCase().replace(/^the\s+/, '').trim();
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h; }
// ---------------------------------------------------------------- styles: the Schools of Holy, Death and Nature
/** A style dresses the generated picture for a school: its own emblems, banner colours and walls, and a layer drawn over it. */
type StyleId = 'nature' | 'death' | 'holy';
interface Style { emblems: string[]; tints: string[]; bodies: string[]; over: string; under?: string }
const STYLES: Record<StyleId, Style> = {
  // Nature: timber and moss, a leaf or a moon on a green banner, ivy over the walls and grass at its foot
  nature: {
    emblems: [
      'M-2.4 2.4 C-2.6 -1.4 0 -2.8 2.6 -2.6 C2.6 0.2 1 2.6 -2.4 2.4 Z', // leaf
      'M1.2 -2.4 A2.6 2.6 0 1 0 1.2 2.4 A2 2 0 1 1 1.2 -2.4 Z', // moon
      'M0 -2.6 C1.6 -2.6 2.4 -1.4 2.2 0 H-2.2 C-2.4 -1.4 -1.6 -2.6 0 -2.6 Z M-1.6 0.2 H1.6 C1.6 1.8 0.8 2.8 0 2.8 C-0.8 2.8 -1.6 1.8 -1.6 0.2 Z', // acorn
      'M0 2.8 V-0.4 M0 -0.4 C-2.6 -0.2 -2.8 -2.6 -1 -2.8 C-0.2 -2.8 0 -1.6 0 -0.4 C0 -1.6 0.2 -2.8 1 -2.8 C2.8 -2.6 2.6 -0.2 0 -0.4 Z', // sprout
    ],
    tints: ['#3e5a2a', '#55702e', '#2f4a3a', '#6b7a2e'], bodies: ['#d9bd85', '#cdb98a', '#c9c29a'],
    over: '<path class="st-vine" d="M2.5 29 C4 25 2 22 4 18 C5.5 15 4 12 6 10 M29.5 29 C28 26 30 23 28.5 20"/><path class="st-leaf" d="M4 18 c-2.4 -0.4 -2.6 -2.4 -0.6 -2.8 c0.8 1 1 2 0.6 2.8 Z M5.6 12.4 c2.2 -1 3.6 0.4 2.2 1.8 c-1 -0.2 -1.8 -0.8 -2.2 -1.8 Z M3 24 c2.2 -0.6 3.2 1 1.6 2 c-0.8 -0.4 -1.4 -1 -1.6 -2 Z M28.6 21 c2.2 -0.8 3.2 0.8 1.6 2 c-0.8 -0.4 -1.4 -1.2 -1.6 -2 Z"/><path class="st-grass" d="M8 29.5 l1 -3 M9.5 29.5 l-0.5 -2.4 M22 29.5 l1 -2.8 M23.6 29.5 l-0.4 -2.2 M15 29.5 l0.6 -1.8"/>',
  },
  // Death: grey stone gone dark, a skull or a bone on a black banner, cracks, crossed bones at its foot and a crow
  death: {
    emblems: [
      'M0 -2.8 C-2 -2.8 -2.6 -1.4 -2.4 0 C-2.2 0.8 -1.6 1 -1.4 1.6 V2.6 H1.4 V1.6 C1.6 1 2.2 0.8 2.4 0 C2.6 -1.4 2 -2.8 0 -2.8 Z M-1.4 -0.8 A0.7 0.7 0 1 0 -1.39 -0.8 Z M1.4 -0.8 A0.7 0.7 0 1 0 1.41 -0.8 Z', // skull
      'M-1.6 -0.6 H1.6 A1 1 0 1 1 1.6 0.6 H-1.6 A1 1 0 1 1 -1.6 -0.6 Z', // bone
      'M-0.35 -2.8 H0.35 V2.8 H-0.35 Z M-1.8 -1.2 H1.8 V-0.5 H-1.8 Z', // grave cross
      'M0 -2.6 A2.6 2.6 0 1 1 -0.01 -2.6 Z M0 -1.2 A1.2 1.2 0 1 0 0.01 -1.2 Z', // hollow ring
    ],
    tints: ['#1c1814', '#3a2a3a', '#4a1e1a', '#2e3a36'], bodies: ['#bdb4a4', '#c4b9a6', '#b2ab9c'],
    over: '<path class="st-crack" d="M10 16 l2 3 l-1 2.5 l2 2.5 M22 20 l-1.6 2 l1 2"/><path class="st-bone" d="M5 28.4 L13 25.6 M5 25.6 L13 28.4"/><circle class="st-bone-end" cx="5" cy="28.4" r=".9"/><circle class="st-bone-end" cx="13" cy="25.6" r=".9"/><circle class="st-bone-end" cx="5" cy="25.6" r=".9"/><circle class="st-bone-end" cx="13" cy="28.4" r=".9"/><path class="st-crow" d="M2.5 6 c1.5 -1.6 3 -1.2 3.6 0 c0.6 -1.2 2.1 -1.6 3.6 0 c-1.4 -0.6 -2.6 0 -3.6 1.2 c-1 -1.2 -2.2 -1.8 -3.6 -1.2 Z"/>',
  },
  // Holy: whitewash and gold, a sun or a cross on a gold banner, a halo of rays behind it and a gilt ridge
  holy: {
    emblems: [
      'M0 -1.4 A1.4 1.4 0 1 1 -0.01 -1.4 Z M-0.3 -2.8 H0.3 V-1.9 H-0.3 Z M-0.3 1.9 H0.3 V2.8 H-0.3 Z M-2.8 -0.3 V0.3 H-1.9 V-0.3 Z M1.9 -0.3 V0.3 H2.8 V-0.3 Z', // sun
      'M-0.7 -2.6 H0.7 V-0.7 H2.6 V0.7 H0.7 V2.6 H-0.7 V0.7 H-2.6 V-0.7 H-0.7 Z', // cross
      'M0 -2.6 L0.8 -0.8 L2.6 -0.6 L1.2 0.6 L1.6 2.5 L0 1.5 L-1.6 2.5 L-1.2 0.6 L-2.6 -0.6 L-0.8 -0.8 Z', // star
      'M0 -2.8 C1.4 -1.4 1.4 1.4 0 2.8 C-1.4 1.4 -1.4 -1.4 0 -2.8 Z M-2.6 0 H2.6', // flame of the lamp
    ],
    tints: ['#9a6b14', '#b08428', '#7a5a14', '#a07a2a'], bodies: ['#f4ead6', '#efe4cc', '#f6efe0'],
    under: `<g class="st-halo">${Array.from({ length: 13 }, (_, i) => { const a = Math.PI + (i / 12) * Math.PI; return `<path d="M${(16 + Math.cos(a) * 11).toFixed(1)} ${(15 + Math.sin(a) * 11).toFixed(1)} L${(16 + Math.cos(a) * 15.5).toFixed(1)} ${(15 + Math.sin(a) * 15.5).toFixed(1)}"/>`; }).join('')}</g>`,
    over: '<path class="st-gilt" d="M2 29.4 H30"/><circle class="st-spark" cx="6" cy="6" r=".8"/><circle class="st-spark" cx="9" cy="2.5" r=".6"/>',
  },
};
/** The school a building belongs to in the Holy, Death and Nature mode (its own buildings), or by the words in its name. */
const SCHOOL_OF: Record<string, StyleId> = {
  hdnSchoolNature: 'nature', hdnLivingWall: 'nature', hdnMoonwell: 'nature', hdnFarm: 'nature',
  hdnSchoolDeath: 'death', hdnBoneFactory: 'death', hdnBoneFortress: 'death',
  hdnSchoolHoly: 'holy', hdnTemple: 'holy', hdnChurch: 'holy',
};
function styleOf(id: string, name: string, schools: boolean): StyleId | null {
  if (SCHOOL_OF[id]) return SCHOOL_OF[id];
  if (!schools) return null;
  const n = words(name);
  if (/\b(nature|living|grove|moon\w*|willow|briar|bramble|thorn|farm|orchard)\b/.test(n)) return 'nature';
  if (/\b(death|bone|marrow|necro\w*|grave|tomb\w*|crypt|ashen|cinder)\b/.test(n)) return 'death';
  if (/\b(holy|temple|church|chapel|shrine|cathedral|dawn|cloister|sun)\b/.test(n)) return 'holy';
  return null;
}

/** The school a building belongs to (its own id in the Holy, Death and Nature mode, else the words of its name), for the map. */
export const buildingSchool = (id: string, name: string): 'holy' | 'death' | 'nature' | null => styleOf(id, name, true) as 'holy' | 'death' | 'nature' | null;

/** Which drawing a building's name asks for: the longest kind its name ends with, else one it names anywhere, else a plain one. */
export function baseOf(name: string): Base {
  const n = words(name);
  let best: { base: Base; len: number } | null = null;
  for (const [base, keys] of KINDS) for (const k of keys) if ((n === k || n.endsWith(' ' + k)) && (!best || k.length > best.len)) best = { base, len: k.length };
  if (best) return best.base;
  for (const [base, keys] of KINDS) for (const k of keys) if (new RegExp(`\\b${k}\\b`).test(n)) return base;
  return PLAIN[hash(n) % PLAIN.length];
}

interface Look { base: Base; emblem: number; tint: number; body: number; style?: StyleId }
/** Each building of the match gets its own drawing, emblem and colour: worked out once per set of buildings. */
const cache = new Map<string, Map<string, Look>>();
function looksFor(v: PlayerView): Map<string, Look> {
  const ids = Object.keys(v.buildings).sort();
  const key = `${v.seed}:${ids.map(id => `${id}=${v.buildings[id]?.name}/${v.buildings[id]?.figure ?? ''}`).join(',')}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const out = new Map<string, Look>(), used = new Set<string>();
  const schools = !!v.mechanics?.schoolTrees;
  // buildings of the same name share a picture; different names never do
  const byName = new Map<string, Look>();
  for (const id of ids) {
    const b = v.buildings[id], name = b?.name ?? id;
    const same = byName.get(words(name));
    const picked = b?.figure && Object.prototype.hasOwnProperty.call(BASES, b.figure) ? b.figure as Base : undefined;
    if (same) { out.set(id, picked ? { ...same, base: picked } : same); continue; }
    const base: Base = picked ? picked : b?.natural ? 'nature' : baseOf(name);
    // a school's building is generated the same way, from its school's own emblems, colours and walls
    const style = b?.natural ? null : styleOf(id, name, schools);
    const st = style ? STYLES[style] : null;
    const ne = st ? st.emblems.length : EMBLEMS.length, nt = st ? st.tints.length : TINTS.length, nb = st ? st.bodies.length : BODIES.length, all = ne * nt * nb;
    let k = hash(words(name).replace(/\s*\S+$/, '') || name) % all;
    for (let i = 0; i < all && used.has(`${style ?? ''}:${base}:${k}`); i++) k = (k + 7) % all;
    used.add(`${style ?? ''}:${base}:${k}`);
    const look: Look = { base, emblem: k % ne, tint: Math.floor(k / ne) % nt, body: Math.floor(k / (ne * nt)) % nb, ...(style ? { style } : {}) };
    out.set(id, look); byName.set(words(name), look);
  }
  if (cache.size > 8) cache.clear();
  cache.set(key, out);
  return out;
}

/** A building's own picture (32 × 32): its drawing, a banner with its emblem and colour, and a gold star for a wonder. */
export function buildingPicture(v: PlayerView, id: string): string {
  const b = v.buildings[id];
  const look = looksFor(v).get(id) ?? { base: baseOf(b?.name ?? id), emblem: 0, tint: 0, body: 0 } as Look;
  const st = look.style ? STYLES[look.style] : null;
  const tint = st ? st.tints[look.tint] : TINTS[look.tint], body = st ? st.bodies[look.body] : BODIES[look.body];
  const banner = `<g transform="translate(26.5 4.5)"><path class="bp-banner" d="M-3.6 -4 H3.6 V3.2 L0 5.4 L-3.6 3.2 Z" fill="${tint}"/><path class="bp-emblem" d="${st ? st.emblems[look.emblem] : EMBLEMS[look.emblem]}" transform="scale(.95)"/></g>`;
  const star = b?.wonder ? '<path class="bp-star" d="M5 0.5 L6.1 3 L8.8 3.2 L6.7 4.9 L7.4 7.5 L5 6.1 L2.6 7.5 L3.3 4.9 L1.2 3.2 L3.9 3 Z"/>' : '';
  return `<svg class="build-icon building-art bp-${look.base}${look.style ? ` st-${look.style}` : ''}" viewBox="-1 -2 34 34" style="--bp-tint:${tint};--bp-body:${body}" aria-hidden="true">${st?.under ?? ''}${BASES[look.base]}<path class="bp-ground" d="M0 29.5 H32"/>${st?.over ?? ''}${banner}${star}</svg>`;
}
