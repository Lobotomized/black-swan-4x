// Map pieces and frame (start menu): looks that are On, Off or Random, one row each in the Map section.
// A look only changes how the map is drawn, never how the match plays. Off (the default) draws the map as before;
// Random is settled by the match seed, so a match keeps its look from turn to turn and on every device.
import { seeded } from './ink';

export type MapLookChoice = 'off' | 'on' | 'random';
export type MapLookId = 'unitTokens' | 'inkedPieces' | 'mapFrame' | 'mapLegend' | 'zoomDetail' | 'quill' | 'minimap' | 'photoMode' | 'unitWear' | 'livingBorders' | 'cityLights' | 'inkSplatter' | 'spellFx' | 'mapLight' | 'seasonalMap' | 'realmInks' | 'livingWater' | 'bannerWave' | 'caravans' | 'namedLands' | 'siegeCamps' | 'cityFortunes' | 'scaffolds' | 'shipWakes' | 'inkedDistricts' | 'wildlife';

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
      on: 'Altars are drawn as small stone altars with a leaf, a skull or a cross over them, stone as cracked boulders, Food as a sheaf of wheat on a strip of field (fish in water) and farms as ploughed furrows, all in ink with a light wash.',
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
    id: 'mapLegend', title: 'Map legend', salt: 0x1e6d,
    help: 'A parchment key to the map\'s terrain and resource marks. Only the look changes.',
    now: {
      off: 'No legend: the marks are explained only in tooltips, as before.',
      on: 'A parchment legend beside the map (or under it, whichever leaves the map bigger) shows each terrain and each mark this match has, such as Food, Food in water, stone, the altars and the resources you have found, drawn in the map\'s own style with its name. Hover over an entry (or tap it on a phone) to see what it does in this match. It sits outside the tiles, so it never covers one, and the camera leaves room for it.',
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
  {
    id: 'unitWear', title: 'Unit wear', salt: 0x3ea7,
    help: 'Units show what they have been through. Only the look changes.',
    now: {
      off: 'Every unit\'s seal looks the same, however many fights it has seen.',
      on: 'A wounded unit (with Health battles) looks battered: cracks, torn edges and ink stains that grow as it loses health. A unit that has come through fights earns a small scar for each, and gold stripes as a veteran (from its second win, or for each promotion). Only what you have watched in this match counts.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'livingBorders', title: 'Living borders', salt: 0x6b0d,
    help: 'Borders ripple when they change. Only the look changes.',
    now: {
      off: 'Borders simply move when a city grows or a tile changes hands.',
      on: 'When a city gains land, builds, grows or a tile changes hands, a ripple runs along that city\'s border in its realm\'s colour for about a second. Only on borders you can see. With Animations off, or reduce motion set on your device, the border just glows and fades.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'cityLights', title: 'City lights', salt: 0x119c,
    help: 'Lanterns in cities after dark. Only the look changes.',
    now: {
      off: 'Cities look the same at every hour.',
      on: 'On evening and night turns (the clock of Day and season tint, which it suits best), cities in sight glow with lanterns, more of them as a city grows, and cast a warm pool of light on their tile. The flames flicker with Animations on, and hold still otherwise or with reduce motion set on your device.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'inkSplatter', title: 'Ink splatter', salt: 0x5b1a,
    help: 'Rare ink blots and margin doodles on empty parchment. Only the look changes.',
    now: {
      off: 'The parchment around the map is clean.',
      on: 'A few ink blots and spatters, and small doodles in the cartographer\'s hand (a ship, a sea creature, a pointing hand, a vine, a sun), sit in the empty parchment around the map and here and there on far, unknown land. They never cover a tile you know.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'spellFx', title: 'Spell effects', salt: 0x5fe1,
    help: 'Spells and the units of Holy, Death and Nature light up the map when they act. Only the look changes.',
    now: {
      off: 'Spells and school units act with the usual marks only.',
      on: 'Each school has its own look: Holy shines with rays of light, Death sends up tendrils of smoke, Nature swirls with petals, and other spells give off sparks. They play when a spell is cast, when a school unit strikes, heals, is strengthened, falls or summons another. A spell, unit or tree can have its own look, set in the content editor or on a skill tree. Only on tiles you can see; with Animations off, or reduce motion set on your device, a still mark appears and fades.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'mapLight', title: 'Map lighting', salt: 0x11e7,
    help: 'Paper grain, soft shadows and a gentle vignette. Only the look changes.',
    now: {
      off: 'The map is lit evenly, with flat tiles and no shadows, as before.',
      on: 'The tiles take on the grain of the paper they are painted on (fibres, specks and pooled washes), units and cities cast soft shadows down and to the right, and a warm light falls from the top left while the edges of the screen darken gently. Gentler on a phone.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'seasonalMap', title: 'Seasonal map', salt: 0x5ea5,
    help: 'The land changes with the seasons. Only the look changes.',
    now: {
      off: 'The land keeps the same colours all year.',
      on: 'Spring greens the grass and sets blossom in the woods, summer ripens the fields, autumn turns the forests russet and the fields gold, and winter lays snow over forests, hills and mountains. The season is the Seasons option\'s when it is on; otherwise the year turns every 16 turns (the same clock as Day and season tint). Land you only remember changes more faintly.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'realmInks', title: 'Realm inks and banners', salt: 0x4e4b,
    help: 'Realm colours as inks, and a coat of arms for each realm. Only the look changes.',
    now: {
      off: 'Realms keep their usual colours and have no banners.',
      on: 'Each realm\'s colour becomes an ink (vermilion, indigo, verdigris, murex, orpiment or madder), and each realm gets a heraldic banner made from the match seed: a field in its ink, a gold or silver division, and a charge such as a star, a tower or a swan. The banner flies over its cities, on its units (when zoomed in far enough to see it) and beside its name on the diplomacy screen and panel. City-states keep their colours.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'livingWater', title: 'Living water', salt: 0x3a7e,
    help: 'Light glinting on the sea and surf breaking on the shores. Only the look changes.',
    now: {
      off: 'The water is still, as before.',
      on: 'Light glints and shimmers across the water you can see, each glint brightening and fading in turn, and white surf rolls in along every shore, swells, breaks into foam on the sand and drains away. Only where you see now. Fewer glints on a phone. With Animations off, or reduce motion set on your device, the glints and the surf are drawn still.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'bannerWave', title: 'Animated banners', salt: 0xba22,
    help: 'Realm banners ripple gently in the wind over their cities (with Realm inks and banners on). Only the look changes.',
    now: {
      off: 'The banners over cities hang still, as before.',
      on: 'With Realm inks and banners on, the banner over each city ripples gently in the wind, a wave running from the staff to the swallowtail, its folds catching the light, each city\'s in its own time. With Animations off, or reduce motion set on your device, they hang still. Nothing shows while Realm inks and banners is off.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'caravans', title: 'Caravan routes', salt: 0xca2a,
    help: 'Trade routes drawn on the map, with caravans and ships moving along them (with Trade routes on). Only the look changes.',
    now: {
      off: 'Trade routes are listed in the city panel only, as before.',
      on: 'Every trade route you can see (your own, and others between cities you have found) is drawn as a dotted line in its realm\'s colour from city to city, along the way over land, or as a dashed sea lane when the way is over water. A tiny camel with a bale in the realm\'s colour and its driver walks the road there and back, or a little trading ship sails the lane. Another realm\'s caravan shows only where you can see it. With Animations off, or reduce motion set on your device, each caravan stands still halfway. Nothing shows while Trade routes is off.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'namedLands', title: 'Named lands', salt: 0x9a3e,
    help: 'Hand-lettered names for the ranges, forests and seas you explore. Only the look changes.',
    now: {
      off: 'The land has no names, as before.',
      on: 'Mountain ranges, hills, forests, deserts, seas and lakes you have explored get names lettered across them in an old map\'s hand, such as "the Grey Fells", "Ashwood" or "the Sea of Brine": ranges and hills in spaced capitals, forests and deserts in italic, seas and lakes in blue. A land is named once a few of its tiles are known, and its lettering grows and turns to follow it as you explore. The names come from the match seed, so everyone in the match reads the same ones. With a mouse, hovering over a tile shows the name of the land it lies in.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'siegeCamps', title: 'Siege camps', salt: 0x5c4e,
    help: 'Tents, campfires and siege lines around a besieged city. Only the look changes.',
    now: {
      off: 'A besieged city looks like any other; a fight at its walls shows only its "⚔ siege" label, as before.',
      on: 'When a hostile fighter you can see stands next to a city (or a siege was fought at it this turn or the last), the besiegers make camp on that side: an earthwork siege line with stakes, two tents in their realm\'s colour and a campfire with a thread of smoke. Up to four camps a city. Realms at peace never besiege each other. With Animations off, or reduce motion set on your device, the fire and smoke hold still.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'cityFortunes', title: 'Golden ages and hard times', salt: 0x6a1d,
    help: 'Your cities show how they fare: bunting in a golden age, grey and smoke in hard times. Only the look changes.',
    now: {
      off: 'Your cities look the same in good times and bad, as before.',
      on: 'During a golden age (Happiness, or the golden and heroic ages) your cities glow with gilt light and hang bunting between poles, with gilt motes rising. A city that is unhappy (Amenities) or starving (its Food, or the realm\'s Food over its limit) loses its colour to grey, with thin smoke rising over it; so do all your cities when the realm is unhappy or in a dark age. A city\'s own troubles outweigh a golden age. Only your own cities, since you cannot see how others fare.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'scaffolds', title: 'Building scaffolds', salt: 0x5caf,
    help: 'Scaffolding and a small crane on a city while it builds. Only the look changes.',
    now: {
      off: 'A city looks the same while it builds, as before.',
      on: 'While one of your cities builds a building, a wonder or a district, a wooden scaffold stands at its lower left with the new walls rising inside it, a storey higher for each third of the work, and a small crane beside it swings and hoists its load. When the building is finished, or the city turns to a unit or something else, the scaffold comes down. With Animations off, or reduce motion set on your device, the crane holds still.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'shipWakes', title: 'Ship wakes', salt: 0x5a4e,
    help: 'Moving ships leave a trail of foam. Only the look changes.',
    now: {
      off: 'Ships glide over the water without a trace, as before.',
      on: 'A ship that moves leaves a short V of white foam behind it, which spreads and fades over about two seconds. Only on water you can see. With Animations off, or reduce motion set on your device, the wake still shows and fades, without spreading.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'inkedDistricts', title: 'Inked districts and ruins', salt: 0xd157,
    help: 'Districts drawn as small quarters, and ruins as overgrown arches. Only the look changes.',
    now: {
      off: 'Districts are coloured squares with a sign, and ruins an Ω mark, as before.',
      on: 'Each district is drawn as a small quarter in ink with a light wash and its realm\'s colour on the roofs: market stalls with striped awnings, docks with a moored boat, a domed campus, a temple in a grove, tents and a flag for a garrison, an open-air theatre, arches for a water channel, chimneys for a works quarter, an arena hung with banners for pleasure grounds, a domed seat of government and a row of houses. Ruins not yet searched are a broken stone arch overgrown with ivy and grass.',
      random: 'Off or On, decided by the match seed.',
    },
  },
  {
    id: 'wildlife', title: 'Wildlife', salt: 0x3dee,
    help: 'Deer in the woods and meadows, and the odd whale at sea. Only the look changes.',
    now: {
      off: 'No animals on the map, as before.',
      on: 'Small inked deer graze in some of the forests and meadows you can see, lifting their heads now and then, and once in a while a whale surfaces in open sea, blows a spout and dives again with a flick of its tail. Never on a tile with a city, a district, a ruin or a unit, and only where you see now. With Animations off, or reduce motion set on your device, they hold still.',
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
