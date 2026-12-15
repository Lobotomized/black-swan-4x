// Map pieces and frame (start menu): looks that are On, Off or Random, one row each in the Map section.
// A look only changes how the map is drawn, never how the match plays. Off (the default) draws the map as before;
// Random is settled by the match seed, so a match keeps its look from turn to turn and on every device.
import { seeded } from './ink';

export type MapLookChoice = 'off' | 'on' | 'random';
export type MapLookId = 'unitTokens' | 'inkedPieces' | 'mapFrame' | 'zoomDetail' | 'quill' | 'minimap' | 'photoMode';

export interface MapLookDef {
  id: MapLookId;
  title: string;
  help: string;
  /** what each choice does, shown under the chips */
  now: Record<MapLookChoice, string>;
  /** offset to the match seed for Random, so each look rolls on its own */
  salt: number;
}

export const MAP_LOOKS: MapLookDef[] = [
  {
    id: 'unitTokens', title: 'Unit tokens', salt: 0x70c3,
    help: 'A drawn figure on every unit. Only the look changes.',
    now: {
      off: 'Units keep their seals with a small generated mark in the middle.',
      on: 'Every unit carries a filled, drawn figure in the style of the Wild Boar: a sword, a bow, a horse, a ship, a settler\'s house and so on, picked from its name and class. Units of Holy, Death or Nature get a ring in their school\'s colour (gold, violet or green).',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'inkedPieces', title: 'Inked altars and resources', salt: 0x1e5d,
    help: 'Small drawings for altars, stone and farms instead of flat icons. Only the look changes.',
    now: {
      off: 'Altars, stone, Food and farms are flat marks on pale discs.',
      on: 'Altars are drawn as small stone altars with a leaf, a skull or a cross over them, stone as a cairn of blocks, Food as a sheaf of wheat on a strip of field and farms as ploughed furrows, all in ink with a light wash.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'mapFrame', title: 'Map frame', salt: 0x3f2a,
    help: 'An old-map border around the world. Only the look changes.',
    now: {
      off: 'The map has no border.',
      on: 'A ruled border with corner pieces runs around the world, a compass rose sits in one corner, a cartouche gives the map\'s name and the turn, and sea serpents coil in open water you have seen.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'zoomDetail', title: 'Zoom detail', salt: 0x2d0b,
    help: 'Zoomed out, a clean atlas. Zoomed in, more sketch. Only the look changes.',
    now: {
      off: 'The map looks the same at every zoom.',
      on: 'Zoomed far out, the land turns into flat atlas colours with clear coasts. Zoomed in close, fine pencil work appears: grass tufts, extra trees, hill contours, ripples and dunes.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'quill', title: 'Quill cursor', salt: 0x4b11,
    help: 'A quill for the pointer and pencil-traced tiles under it. Only the look changes.',
    now: {
      off: 'The usual pointer, and a plain outline on the tile under it.',
      on: 'Over the map the pointer is a quill, and the tile under it is traced in pencil, the strokes drawn in as you move.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'minimap', title: 'Minimap', salt: 0x6a3d,
    help: 'A small parchment overview of the world in a corner. Only the look changes.',
    now: {
      off: 'No minimap: you find your way by panning and zooming, as before.',
      on: 'A small parchment map of the world sits in a corner (bottom left on a computer, top right on a phone). It shows only what you have explored, with land you cannot see right now faded, cities and units in their realm\'s colour, and a box for what is on screen. Click or drag on it to move the view. The − button folds it to a small button, and the camera leaves room for it so it never sits over the map when the match opens.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'photoMode', title: 'Photo mode', salt: 0x9b07,
    help: 'Hide the interface and save a picture of the map. Only the look changes.',
    now: {
      off: 'No Photo button: the interface always stays on screen, as before.',
      on: 'A Photo button (or the P key) hides every panel and button so only the map is left. Pan and zoom to frame your shot, then Save image downloads it as a PNG with a small cartouche giving the map\'s name and the turn. Esc or Back returns to the game. Fog of war stays as it is: the picture shows only what you know.',
      random: 'Off or On, decided by the match seed.',
    },
  },
];

export const MAP_LOOK_IDS = MAP_LOOKS.map(l => l.id);
export const mapLookKey = (id: MapLookId) => `blackswan.look.${id}`;

/** The choice for each look, as picked on the start menu. */
export const mapLookChoices: Record<MapLookId, MapLookChoice> = Object.fromEntries(MAP_LOOK_IDS.map(id => [id, 'off'])) as Record<MapLookId, MapLookChoice>;

/** Reads the saved choices (call once the page has loaded). */
export function loadMapLooks(store: Pick<Storage, 'getItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage) {
  for (const id of MAP_LOOK_IDS) {
    const s = store?.getItem(mapLookKey(id));
    mapLookChoices[id] = s === 'on' || s === 'random' ? s : 'off';
  }
}
export function setMapLook(id: MapLookId, c: MapLookChoice) {
  mapLookChoices[id] = c;
  if (typeof localStorage !== 'undefined') localStorage.setItem(mapLookKey(id), c);
}

/** Whether a look is on for a match: Random is settled by the match seed. */
export function mapLookOn(id: MapLookId, seed: number, choice: MapLookChoice = mapLookChoices[id]): boolean {
  if (choice === 'random') return seeded(seed + MAP_LOOKS.find(l => l.id === id)!.salt).next() < 0.5;
  return choice === 'on';
}
