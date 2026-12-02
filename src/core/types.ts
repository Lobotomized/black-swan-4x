import type { GridSpec } from './grid';

// ---------------- terrain (fixed set) ----------------
export const TERRAINS = ['plains', 'forest', 'hills', 'mountains', 'desert', 'water'] as const;
export type Terrain = (typeof TERRAINS)[number];
export const LAND_TERRAINS: Terrain[] = ['plains', 'forest', 'hills', 'mountains', 'desert'];

// ---------------- effect grammar ----------------
export type Trigger =
  | 'turnStart' | 'enterTile' | 'combatStart' | 'faceRolled'
  | 'combatWin' | 'combatLose' | 'combatTie'
  | 'ponderComplete' | 'cityFounded' | 'cityCaptured' | 'buildingBuilt';

export type Condition =
  | { kind: 'terrain'; terrain: Terrain }
  | { kind: 'adjacent'; what: 'enemy' | 'friendly' | 'city' }
  | { kind: 'unitTag'; tag: string }
  | { kind: 'knows'; knowledge: string }
  | { kind: 'resourceAtLeast'; resource: string; amount: number }
  | { kind: 'moved' }
  | { kind: 'stayed' };

export type DieKind = 'attack' | 'defense';

export type Action =
  | { kind: 'addFace'; die: DieKind; value: number; effect?: string }
  | { kind: 'improveFace'; die: DieKind; amount: number } // raise lowest face
  | { kind: 'removeLowestFace'; die: DieKind }
  | { kind: 'movement'; amount: number; temporary: boolean }
  | { kind: 'produce'; resource: string; amount: number }
  | { kind: 'ponderBoost'; amount: number }
  | { kind: 'reveal'; what: 'faces' | 'tiles' }
  | { kind: 'retreat' } // target returns to where it was before this move
  | { kind: 'push' } // target is pushed to a free tile away
  | { kind: 'shield' } // survive the next lost combat
  | { kind: 'captureInstead' } // when this wins, the loser joins instead of dying
  | { kind: 'cityRadius'; amount: number }
  | { kind: 'cityDefense'; value: number } // add a face to city defense die
  | { kind: 'truce'; turns: number }; // diplomacy option granted by a mechanic

export type Target =
  | 'self' | 'adjacentFriendly' | 'unitsOfType' | 'thisCity' | 'allCities' | 'enemy' | 'owner';

export interface Effect {
  id: string;
  trigger: Trigger;
  conditions: Condition[];
  action: Action;
  target: Target;
  /** for 'unitsOfType' targets */
  unitType?: string;
  /** chance (0-1) the action fires when triggered; most are 1 */
  chance: number;
  cost: number; // power-budget cost, used by generator/AI
  text: string; // generated description
  name: string;
}

export interface Face { value: number; effect?: string }
export type Die = Face[];

// ---------------- generated content ----------------
export interface ResourceDef { id: string; name: string; terrains: Terrain[]; glyph: number }

export interface UnitTypeDef {
  id: string;
  name: string;
  attack: Die;
  defense: Die;
  movement: number;
  canPonder: boolean;
  ponderPower: number;
  canFound: boolean;
  cost: number; // production
  resources: Record<string, number>;
  tags: string[];
  effects: string[]; // effect ids (abilities)
  tier: number;
  sigil: number; // seed for generated sigil
}

export interface BuildingDef {
  id: string;
  name: string;
  cost: number;
  resources: Record<string, number>;
  produces: Record<string, number>; // extra resource per turn (if resource known & city has terrain)
  ponderPower: number;
  effects: string[];
  tier: number;
  glyph: number;
}

export type KnowledgeKind = 'unit' | 'building' | 'resource' | 'bonus';

export interface KnowledgeDef {
  id: string;
  name: string;
  tier: number;
  kind: KnowledgeKind;
  unlocks: { unit?: string; building?: string; resource?: string; effects?: string[] };
  related: string[]; // other knowledge ids
  sources: string[]; // topic keys that can lead here
  text: string;
}

export type TechTarget = { unit: string } | { building: string } | { knowledge: string };
export interface TechDef {
  id: string;
  name: string;
  topic: string; // topic key it upgrades
  level: number;
  subject: { unit?: string; building?: string; resource?: string };
  /** unit subjects: action on the unit's dice/movement. building subjects: produce/ponder/cityDefense/cityRadius. resource: produce. */
  action: Action;
  text: string;
}

export interface Content {
  resources: Record<string, ResourceDef>;
  units: Record<string, UnitTypeDef>;
  buildings: Record<string, BuildingDef>;
  effects: Record<string, Effect>;
  knowledge: Record<string, KnowledgeDef>;
  techs: Record<string, TechDef[]>; // by topic key
  /** terrain → resources that terrain can yield */
  terrainResources: Record<Terrain, string[]>;
  settler: string; // unit id of the base settler
  cityDefense: Die;
}

// ---------------- game state ----------------
export type Topic = string; // 'everything' | 'terrain:forest' | 'unit:u3' | 'building:b2' | 'knowledge:k5'

export interface PonderState {
  progress: number;
  /** pre-rolled hidden result: knowledge id or 'tech:<topic>:<level>' or 'none' */
  result: string;
  threshold: number;
}

export interface PlayerState {
  id: number;
  name: string;
  color: string;
  alive: boolean;
  isAI: boolean;
  known: string[]; // knowledge ids
  resources: Record<string, number>; // stockpile of known resources
  ponder: Record<Topic, PonderState>;
  techLevels: Record<Topic, number>;
  /** per-player modified unit dice (tech upgrades) */
  unitMods: Record<string, { attack: Die; defense: Die; movement: number }>;
  globalEffects: string[];
  /** faces seen per unit type: list of face indexes seen, for both dice */
  seenFaces: Record<string, { attack: number[]; defense: number[] }>;
  seenUnitTypes: string[];
  explored: boolean[]; // tiles ever seen
  truces: Record<number, number>; // other player id → turn truce ends
  truceCooldown: Record<number, number>; // other player id → first turn a new truce may start
  /** topics that recently yielded nothing (shown to the player; cleared when knowledge grows a tier) */
  barren: Topic[];
  eliminatedTurn?: number;
}

export interface Unit {
  id: number;
  owner: number;
  type: string;
  tile: number;
  attack: Die;
  defense: Die;
  movement: number;
  tempMove: number; // bonus this turn only
  shield: number;
  startTile: number; // tile at start of current turn
  moved: boolean; // moved during the last resolution
  ponder?: Topic;
}

export interface City {
  id: number;
  owner: number;
  tile: number;
  name: string;
  capital: boolean;
  radius: number;
  buildings: string[];
  build: string | null; // 'unit:<id>' | 'building:<id>'
  progress: number;
  ponder: Topic;
  defense: Die;
  founded: number;
}

export interface GameEvent {
  kind: string;
  turn: number;
  players: number[]; // who may see this event (empty = everyone)
  tile?: number;
  text: string;
  data?: Record<string, unknown>;
}

export interface GameState {
  seed: number;
  turn: number;
  rng: number; // rng state
  grid: GridSpec;
  terrain: Terrain[];
  content: Content;
  players: PlayerState[];
  units: Record<number, Unit>;
  cities: Record<number, City>;
  nextId: number;
  events: GameEvent[]; // events from the last resolution
  winner: number | null;
  settings: GameSettings;
}

export interface GameSettings {
  buildingSlots: number;
  cityBaseProduction: number;
  cityPonderPower: number;
  vision: number;
  cityVision: number;
  /** supply: how many units each city can support */
  unitsPerCity: number;
  /** late-game pressure: from this turn on, every `erosionEvery` turns each city's walls lose their highest face */
  erosionStart: number;
  erosionEvery: number;
}

// ---------------- orders ----------------
export interface UnitOrder { unit: number; path?: number[]; ponder?: Topic | null; found?: boolean }
export interface CityOrder { city: number; build?: string | null; ponder?: Topic }
export interface Orders { player: number; units: UnitOrder[]; cities: CityOrder[] }
