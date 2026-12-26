// Preset modes: one-click mixes of the start-menu options. A preset only fills in the switches and numbers;
// every one of them can still be changed afterwards. Options a preset does not name are set to their defaults.
import { DEFAULT_MECHANICS, MECHANIC_IDS, type Mechanics, type SettingChoice, type SkillTreeSetup, type ToggleChoice } from './types';

export interface Preset {
  id: string; name: string; blurb: string;
  /** switches the preset turns on or off (or leaves to chance); the rest take their defaults */
  mechanics: Partial<Record<keyof Mechanics, ToggleChoice>>;
  /** numeric settings, by start-menu key (depth, breadth, food, foodPerCity, foodPerDeposit, mapSize, monsterDensity, ...); the rest take their defaults */
  settings?: Record<string, SettingChoice>;
  /** the knowledge tree: a pre-built tree's or a prebuilt skill's id (absent = a generated tree) */
  tree?: string;
  /** Skill trees: the trees besides Knowledge (absent = none) */
  trees?: SkillTreeSetup[];
  /** every switch and number left to chance */
  allRandom?: boolean;
  /** the grid it plays on (absent: left as it was) */
  shape?: 'hex' | 'square' | 'tri' | 'pent' | 'hept' | 'oct';
  /** a Random grid that picks only from these shapes (absent: every shape) */
  shapes?: ('hex' | 'square' | 'tri' | 'pent' | 'hept' | 'oct')[];
  /** the looks it picks on the menu (absent: each left as the player had it); the player can still change them */
  looks?: PresetLooks;
}

/** The start menu's look-only options (kept in the browser, not part of the match). */
export interface PresetLooks {
  fogStyle?: 'classic' | 'sketch' | 'random';
  mapStyle?: 'classic' | 'inked' | 'random';
  cityStyle?: 'classic' | 'inked' | 'random';
  /** City placement: on top of the tile, or drawn into its land (src/client/blendedCities.ts) */
  cityPlacement?: 'top' | 'blended' | 'random';
  motion?: 'off' | 'on' | 'random';
  ambient?: 'off' | 'on' | 'random';
  /** Map surface looks, by id (blend, schoolMarks, roads, weather, reflections, dayTint, scars, rivers, fogWash, aging) */
  surface?: Record<string, 'off' | 'on' | 'random'>;
  /** Screens and effects (src/client/looks.ts): each look's choice by its id (panels, dice, flourish, turnSweep, victory, charter, menuCharter, treeInk, citySheet, diploSeals, battleScene, slips, unitPortraits, eventPages, wonderArt, vignettes, chronicle, rulerPortraits) */
  screens?: Record<string, string>;
  /** map pieces and frame (src/client/mapLooks.ts) */
  unitTokens?: 'off' | 'on' | 'random';
  inkedPieces?: 'off' | 'on' | 'random';
  mapFrame?: 'off' | 'on' | 'random';
  mapLegend?: 'off' | 'on' | 'random';
  zoomDetail?: 'off' | 'on' | 'random';
  quill?: 'off' | 'on' | 'random';
  minimap?: 'off' | 'on' | 'random';
  photoMode?: 'off' | 'on' | 'random';
  /** map effects (src/client/mapLooks.ts) */
  unitWear?: 'off' | 'on' | 'random';
  livingBorders?: 'off' | 'on' | 'random';
  cityLights?: 'off' | 'on' | 'random';
  inkSplatter?: 'off' | 'on' | 'random';
  spellFx?: 'off' | 'on' | 'random';
  /** map lighting, the seasonal map, and realm inks and banners (src/client/mapLooks.ts) */
  mapLight?: 'off' | 'on' | 'random';
  seasonalMap?: 'off' | 'on' | 'random';
  realmInks?: 'off' | 'on' | 'random';
  /** living water and animated banners (src/client/mapLooks.ts) */
  livingWater?: 'off' | 'on' | 'random';
  bannerWave?: 'off' | 'on' | 'random';
  /** caravan routes and named lands (src/client/mapLooks.ts) */
  caravans?: 'off' | 'on' | 'random';
  namedLands?: 'off' | 'on' | 'random';
  /** siege camps, golden ages and hard times, and building scaffolds (src/client/mapLooks.ts) */
  siegeCamps?: 'off' | 'on' | 'random';
  cityFortunes?: 'off' | 'on' | 'random';
  scaffolds?: 'off' | 'on' | 'random';
  /** ship wakes, inked districts and ruins, and wildlife (src/client/mapLooks.ts) */
  shipWakes?: 'off' | 'on' | 'random';
  inkedDistricts?: 'off' | 'on' | 'random';
  wildlife?: 'off' | 'on' | 'random';
  /** living units, island rising, raising the dead, arrival from the sky, blessings and curses, school walls and fitting deaths (src/client/mapLooks.ts) */
  livingUnits?: 'off' | 'on' | 'random';
  islandRising?: 'off' | 'on' | 'random';
  raisedDead?: 'off' | 'on' | 'random';
  skyArrivals?: 'off' | 'on' | 'random';
  blessingsCurses?: 'off' | 'on' | 'random';
  schoolWalls?: 'off' | 'on' | 'random';
  fittingDeaths?: 'off' | 'on' | 'random';
}

/** Holy, Death and Nature: what the mode sets, shared with its spellbook version. */
const SCHOOLS: Pick<Preset, 'mechanics' | 'settings' | 'tree' | 'looks' | 'shapes'> = {
  mechanics: { ranged: true, sequential: true,shootAfterMove:true, instantMoves: true, food: true, fog: true, openTree: true, science: true, strictOrder: true, winConquest: true, schoolTrees: true, settlerStart: true, stone: true, altarNature: true, altarDeath: true, altarHoly: true, cityNames: true, highGround: true },
  settings: { mapSize: 1, food:2, foodPerCity: 0, foodPerDeposit: 2, stone: 1, altarNature:0.5,altarDeath:0.5,altarHoly:0.5 },
  tree: 'schools',
  looks: { fogStyle: 'sketch', mapStyle: 'inked', cityStyle: 'inked', cityPlacement: 'blended', motion: 'on', ambient: 'on', surface: { blend: 'on', schoolMarks: 'on', roads: 'on', weather: 'on', reflections: 'on', dayTint: 'on', scars: 'on', rivers: 'on', fogWash: 'on', aging: 'on' }, screens: { panels: 'on', dice: 'bone', flourish: 'on', turnSweep: 'ink', victory: 'on', charter: 'on', menuCharter: 'on', treeInk: 'on', citySheet: 'on', diploSeals: 'on', battleScene: 'on', slips: 'on', typePalette: 'on', panelMotion: 'unfurl', unitPortraits: 'on', eventPages: 'on', wonderArt: 'on', vignettes: 'on', chronicle: 'on', rulerPortraits: 'on', treeProgress: 'on' }, unitTokens: 'on', inkedPieces: 'on', mapFrame: 'on', mapLegend: 'on', zoomDetail: 'on', quill: 'on', minimap: 'on', photoMode: 'on', unitWear: 'on', livingBorders: 'on', cityLights: 'on', inkSplatter: 'on', spellFx: 'on', mapLight: 'on', seasonalMap: 'on', realmInks: 'on', livingWater: 'on', bannerWave: 'on', caravans: 'on', namedLands: 'on', siegeCamps: 'on', cityFortunes: 'on', scaffolds: 'on', shipWakes: 'on', inkedDistricts: 'on', wildlife: 'on', livingUnits: 'on', islandRising: 'on', raisedDead: 'on', skyArrivals: 'on', blessingsCurses: 'on', schoolWalls: 'on', fittingDeaths: 'on' },
  shapes: ['square', 'hex', 'pent', 'hept', 'oct'],
};

export const PRESETS: Preset[] = [
  {
    id: 'starter', name: 'Starter',
    blurb: 'For new players: a small map, the 12-discovery Starter tree on the visible tree (each discovery unlocks one thing, learned in order with Science), turn by turn with moves at once, Food and fog of war, simple dice battles, and two ways to win: take every rival capital, or finish the Great Library (unlocked by Philosophy; everyone is told when a city starts it). Everything else is off, to be turned on one system at a time.',
    mechanics: { basicUnits:true, ranged:true,shootAfterMove:true, diceClassBonus:true, sequential: true, instantMoves: true, food: true, fog: true, openTree: true, science: true, strictOrder: true, winConquest: true, winWonder: true },
    settings: { mapSize: 1, foodPerCity:0, foodPerDeposit:2 },
    tree: 'starter',
  },
  {
    id: 'schools', name: 'Holy, Death and Nature',
    blurb: 'The Starter game with the knowledge tree taken away: three hand-made trees instead, Holy, Death and Nature, each researched with its own power on the visible tree. Cities make none of it and defend with a 3-4-5-6 die; any city can build the Schools of Holy, Death and Nature from the start (each +2 of its own power) and the Settler, and coastal cities the Ship (a 1-6 die, carries one unit). Every realm starts with a single settler and founds its capital itself, and you name every city you found. Abundant stone on the map (+1 production to the city whose land holds it), and Altars of Nature, Death and Holiness (each +1 a turn of its own power to the realm whose land holds it). Turn by turn with moves at once, Food and fog of war, simple dice battles with ranged attacks (a unit defending on a hill drops its weakest face, on a mountain also +1 to its roll), and Conquest the way to win.',
    ...SCHOOLS,
  },
  {
    id: 'schoolspells', name: 'Holy, Death and Nature: Spellbook',
    blurb: 'The same game with a spellbook. Each of the three trees also teaches spells: Holy feeds, sharpens and blesses (5 loaves of bread and 2 fish, Holy crusade, Blessing by the angels), Death destroys Food, weakens every enemy and kills outright (Plague, Hell on earth, Death), Nature calls beasts out of the forests and guards cities (Life out of nothing, Wall of Thorns, Nature militant). Learn a spell on its tree, then cast it from the Spells button on your turn; it works at once. A cast costs mana of the spell\'s own school, and each spell can be cast once a turn. The three manas come from Holy, Death and Nature Shrines scattered over the map: each one in your cities\' land gives you +2 mana of its kind a turn. Everything else is as in Holy, Death and Nature.',
    ...SCHOOLS, mechanics: { ...SCHOOLS.mechanics, spells: true, shrineNature: true, shrineDeath: true, shrineHoly: true },
  },
  {
    id: 'schooldynasty', name: 'Holy, Death and Nature: Dynasties',
    blurb: 'The spellbook game, ruled by families. Your realm has a king or a queen with seven numbers: Faith, Dread and Wildness bring knowledge of Holy, Death and Nature, Grace, Malice and Bloom bring their mana, and Industry brings production in your capital. Each also has two traits from birth, such as Martyr, Gravecaller or Beastfriend, or a flaw. One turn is a year: pick a husband or wife from three suitors, raise children who take after both parents, and leave the throne to the eldest. Only whoever reigns counts, so marry with the next ruler in mind.',
    ...SCHOOLS, mechanics: { ...SCHOOLS.mechanics, spells: true, shrineNature: true, shrineDeath: true, shrineHoly: true, schoolDynasty: true },
  },
  {
    id: 'classic', name: 'Classic',
    blurb: 'The game as it began: a hidden knowledge tree found by pondering, everyone moving at once, dice battles without health.',
    mechanics: { openTree: false, science: false, sequential: false, realtime: false, health: false },
  },
  {
    id: 'civilization', name: 'Civilization',
    blurb: 'The empire-building classics on a hex map: a history tree in eight even eras, each discovery unlocking two or three things, with real-world names and kinds of land (grassland, plains, tundra, jungle, marsh, coast and more, each with its own yields) (Agriculture, Bronze Working, Spearmen, Knights, Granary, Library; Iron, Horses, Wheat, Gold), researched by Science on the open tree, each discovery a little dearer for every city you hold; a settler to found your capital and a warrior beside it and two kinds of fighter anyone can train from the start; strategic resources (each source of Iron or Horses supports a few units), gold to buy with, amenities that keep growing cities content and a realm-wide happiness that brings golden ages; caravans and trade routes; great people; faith, pantheons and religions that spread; four city-states to befriend with gold; culture and policies, wonders and natural wonders, cities that grow on a steep Food curve and work their land, borders that grow tile by tile with culture, tile improvements raised by workers; archers and walled cities that shoot, siege engines for walls; settlers and workers that share a tile with a fighter to be guarded (alone, they are captured); barbarians and ruins; diplomacy; agreements (open borders, research agreements, defensive pacts) unlocked by Writing, Philosophy and Chivalry; turn-by-turn play where moves happen at once, with health and strength battles (100 health, damage from the ratio of strengths, each unit with one Power die for attack and defense, +25% defending on rough ground, +10% for each flanking unit, units that dig in when they hold still, promotions earned with experience, and Great Generals) fought with a fixed Civ 5-style roster of 41 units in eight eras; research on the Civ 5 cost curve with every prerequisite needed, on the 74-tech Civ 5 tree, and 36 Civ 5-style buildings with no slot limit, farms, mines and trading posts that improve their own tile, 17 wonders in the roles of the Civ 5 wonders, Civ 5 food (each city feeds itself, a settler takes the surplus, no realm-wide Food limit), Civ 5 upkeep (2 units free, the rest dearer as the army and the game grow) and Civ 5 deficit (an empty treasury eats into research; units are disbanded only after 5 rounds in debt), and Civ 5 domination (a taken capital is just a city); win by conquest, science, culture, diplomacy (once a world congress can meet) or score.',
    mechanics: {
      openTree: true, science: true, policies: true, wonders: true, naturalWonders: true, population: true, production: true, works: true, gold: true, amenities: true, happiness: true, tradeRoutes: true, workers: true, greatPeople: true, religion: true, cityStates: true, worldCongress: true, civGrowth: true, borderGrowth: true, civTerrain: true, civCombat: true, civUnits: true, civBuildings: true, civWorks: true, civDomination: true, civWonders: true, civFood: true, civTechYields: true, civEmbark: true, civRoads: true, civWorkerActions: true, civPacts: true, civUpkeep: true, civDeficit: true,
      ruins: true, monstersLand: true, peace: true, trade: true, lore: true, sequential: true, instantMoves: true, onePower: true, terrainDefense: true, flanking: true, fortifying: true, promotions: true, generals: true, realtime: false, health: true, ranged: true, siegeEngines: true, civilians: true,
      basicUnits: true, startUnits: true, wideCost: true, settlerStart: true, evenEras: true, strategic: true, bundles: true,
      winConquest: true, winScore: true, winScience: true, winCulture: true, winDiplo: true,
    },
    settings: { startUnits: 1, basicUnits: 2, wideCost: 5, strategic: 2, cityStates: 4, freeUnits: 2, scoreTurns: 250 },
    tree: 'civ5',
    shape: 'hex',
  },
  {
    id: 'civilization6', name: 'Civilization 6',
    blurb: 'The sixth game\'s systems on a hex map, under names of our own: the 77-tech Civ 6 tree and the 61-civic Civ 6 culture tree, each discovery with its Eureka or Inspiration feat that makes it 40% cheaper; the Civ 6 roster and Civ 6 combat (damage from the difference of strengths), with corps and armies, support units, civilians guarded by the fighter on their tile (alone, they are captured), promotions and Great Generals; cities that grow, need housing and amenities, and spread into specialty districts with adjacency bonuses; Civ 6 buildings in their districts and Civ 6 wonders on tiles that fit them; builders with 3 charges and traders who lay roads; Civ 5 upkeep (2 units free, the rest cost gold); governments with policy cards in military, economic, diplomatic and wildcard slots; seven governors, loyalty that can make a city change sides, and golden and dark ages; envoys and suzerains of six city-states; grievances, alliances and emergencies; pantheons and religions spread by missionaries and apostles in theological combat; natural disasters and climate change; win by conquest (every original capital), science, religion, diplomacy or score.',
    mechanics: {
      openTree: true, science: true, wonders: true, naturalWonders: true, population: true, production: true, works: true, gold: true, housing: true, amenities: true, tradeRoutes: true, workers: true, greatPeople: true, religion: true, cityStates: true, worldCongress: true, civGrowth: true, borderGrowth: true, civTerrain: true, civCombat: true, civDomination: true, civFood: true, civUpkeep: true,
      civ6Units: true, civ6Combat: true, civ6Buildings: true, civ6Wonders: true, districts: true, builderCharges: true, boosts: true, civ6Civics: true, governments: true, civ6Governments: true, loyalty: true, governors: true, ages: true, envoys: true, grievances: true, alliances: true, emergencies: true, corps: true, traderRoads: true, tileWonders: true, theology: true, disasters: true, climate: true,
      ruins: true, monstersLand: true, peace: true, trade: true, lore: true, sequential: true, instantMoves: true, onePower: true, terrainDefense: true, flanking: true, fortifying: true, promotions: true, generals: true, realtime: false, health: true, ranged: true, siegeEngines: true, support: true, civilians: true,
      basicUnits: true, startUnits: true, settlerStart: true, evenEras: true, strategic: true, bundles: true,
      winConquest: true, winScore: true, winScience: true, winDiplo: true, winReligion: true,
    },
    settings: { startUnits: 1, basicUnits: 2, strategic: 2, cityStates: 6, freeUnits: 2, disasters: 2, scoreTurns: 250 },
    tree: 'civ6',
    trees: [{ base: 'culture' }],
    shape: 'hex',
  },
  {
    id: 'arcane', name: 'Arcane',
    blurb: 'A world of sorcery: a Magic tree with the spellbook in it, two worlds joined by portals, monsters of every kind, wonders and growing cities.',
    mechanics: { spells: true, twoWorlds: true, monstersLand: true, monstersWater: true, monstersAmphibious: true, wonders: true, population: true, ruins: true },
    settings: { monsterStrength: 3 },
    trees: [{ base: 'magic' }],
  },
  {
    id: 'dynasty', name: 'Dynasty',
    blurb: 'Few orders and long memories: a shared pool of action points, culture and policies with a Culture tree, growing cities, works and neighbourhoods, and every kind of diplomacy.',
    mechanics: { actionPoints: true, policies: true, population: true, works: true, neighbourhood: true, peace: true, trade: true, lore: true, winScore: true },
    trees: [{ base: 'culture' }],
  },
  {
    id: 'wilds', name: 'Wilds',
    blurb: 'Survive the land: scarce Food, seasons, beasts everywhere, ruins that bite back, and cities razed when they fall.',
    mechanics: { monstersLand: true, monstersWater: true, monstersAmphibious: true, ruins: true, seasons: true, razeCities: true, winStock: true },
    settings: { food: 0.6, monsterDensity: [3, 4] },
  },
  {
    id: 'skirmish', name: 'Skirmish',
    blurb: 'A quick fight: a small map, a shallow knowledge tree, no extras, and Conquest the only way to win.',
    mechanics: { fog: true },
    settings: { mapSize: 0.6, depth: [2, 3] },
  },
  {
    id: 'draft', name: 'Draft',
    blurb: 'Let the deal decide: 5 to 8 rules dealt as cards before turn 1.',
    mechanics: { draft: true },
    settings: { draftCards: [5, 8] },
  },
  {
    id: 'chaos', name: 'Chaos',
    blurb: 'Every switch and every number left to chance.',
    mechanics: {}, allRandom: true,
  },
];

/** The switches a preset makes: its own choices on top of the defaults (or all Random). */
export function presetMechanics(p: Preset): Record<keyof Mechanics, ToggleChoice> {
  const out = {} as Record<keyof Mechanics, ToggleChoice>;
  for (const id of MECHANIC_IDS) out[id] = p.allRandom ? 'random' : p.mechanics[id] ?? DEFAULT_MECHANICS[id];
  return out;
}

/** Skill trees: the trees a preset puts beside Knowledge (Chaos: the Culture and Magic trees, each maybe). */
export const presetTrees = (p: Preset): SkillTreeSetup[] => (p.allRandom ? [{ base: 'culture', inPlay: 'random' }, { base: 'magic', inPlay: 'random' }] : structuredClone(p.trees ?? []));
/** The tree a preset picks: its own pre-built tree, Random for Chaos, or a generated tree. */
export const presetTree = (p: Preset): string => (p.allRandom ? 'random' : p.tree ?? 'generated');
