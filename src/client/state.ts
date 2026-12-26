// The client: the client's state, and the page's fixed elements.
import { Grid, GRID_SHAPES, type GridShape } from '../core/grid';
import { TREE_CHOICES } from '../core/trees';
import type { DiploOrder, Gift, GreatKind, SpellCast, Topic } from '../core/types';
import type { PlayerView } from '../core/view';
import { PLAYER_NAMES } from '../gen/game';
import { MAP_TYPES, type MapType } from '../gen/map';
import { CUSTOM_KEY, PREBUILT_KEY, type SeatSetup } from './menu';
import type { Selection, UILane } from './orders';
import type { CityStyle } from './inkedCities';
import type { CityPlacement } from './blendedCities';
import type { AmbientStyle } from './ambient';
import { type FogStyle, MapRenderer, type MapStyle } from './render';
import type { MotionStyle } from './motion';
import { SURFACE_IDS, SURFACE_KEY } from './surface';
import type { Session } from './session';
import { loadMapLooks } from './mapLooks';

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const canvas = $<HTMLCanvasElement>('map');
export const renderer = new MapRenderer(canvas);
export const FOG_STYLE_KEY = 'blackswan.fogStyle';
renderer.fogStyle = (() => { const s = localStorage.getItem(FOG_STYLE_KEY); return s === 'sketch' || s === 'random' ? s : 'classic'; })() as FogStyle;
export const MAP_STYLE_KEY = 'blackswan.mapStyle';
renderer.mapStyle = (() => { const s = localStorage.getItem(MAP_STYLE_KEY); return s === 'inked' || s === 'random' ? s : 'classic'; })() as MapStyle;
export const CITY_STYLE_KEY = 'blackswan.cityStyle';
renderer.cityStyle = (() => { const s = localStorage.getItem(CITY_STYLE_KEY); return s === 'inked' || s === 'random' ? s : 'classic'; })() as CityStyle;
export const CITY_PLACEMENT_KEY = 'blackswan.cityPlacement';
renderer.cityPlacement = (() => { const s = localStorage.getItem(CITY_PLACEMENT_KEY); return s === 'blended' || s === 'random' ? s : 'top'; })() as CityPlacement;
export const MOTION_KEY = 'blackswan.motion';
export const MAP_TYPE_KEY = 'blackswan.mapType';
renderer.motion = (() => { const s = localStorage.getItem(MOTION_KEY); return s === 'on' || s === 'random' ? s : 'off'; })() as MotionStyle;
export const AMBIENT_KEY = 'blackswan.ambient';
renderer.ambientStyle = (() => { const s = localStorage.getItem(AMBIENT_KEY); return s === 'on' || s === 'random' ? s : 'off'; })() as AmbientStyle;
for (const id of SURFACE_IDS) { const s = localStorage.getItem(SURFACE_KEY(id)); renderer.surface[id] = s === 'on' || s === 'random' ? s : 'off'; }
loadMapLooks();
export const panel = $('panel');
export const overlay = $('overlay');
export const screen = $('screen');
export const topbar = $('topbar');
/** Everything the client changes as it runs (the rest of its state is in Maps and Sets that are changed in place). */
export const ui = {
  session: null as Session | null,
  view: null as PlayerView | null,
  sitePreview: null as { unit: number; tile: number } | null,
  buildQueues: new Map<number, string[]>(),
  marchNews: [] as PlayerView['events'],
  grid: null as Grid | null,
  buyingTile: null as { city: number; prices: Record<number, number> } | null,
  ponderChoice: null as Topic | null,
  /** Science: the goal picked this turn (sent with the orders) */
  researchChoice: null as string | null,
  uiLane: 'knowledge' as UILane,
  /** Global Effects: spells to cast when the turn ends, and the spell waiting for a target */
  pendingCasts: [] as SpellCast[],
  /** Great people to use this turn */
  pendingGreats: [] as { kind: GreatKind; city?: number }[],
  /** Religion: the pantheon to take or the religion to found this turn */
  pendingFaith: null as { pantheon?: Gift; found?: Gift } | null,
  /** Religious units: missionaries and apostles bought with faith this turn */
  pendingBuys: [] as { unit: 'missionary' | 'apostle'; city: number }[],
  /** City-states: gold to give this turn */
  pendingGifts: [] as { to: number; gold: number }[],
  /** Envoys: the city-states to send an envoy to this turn */
  pendingEnvoys: [] as number[],
  /** City-states: the ones to go to war with this turn */
  pendingWar: [] as number[],
  aiming: null as string | null,
  /** Ranged attacks: the unit whose Ranged attack button was pressed, waiting for a target tap */
  shooting: null as number | null,
  raising: null as { unit: number; type: string } | null,
  raises: new Map<number, { type: string; tile: number }>(),
  /** The Unload skill: the ship picking the land tile to set its unit down on */
  unloading: null as number | null,
  /** The Unload skill: ships told to set their unit down at turn end (ship id → tile) */
  unloads: new Map<number, number>(),
  /** Buildings outside cities: a work waiting for its tile */
  placing: null as { city: number; work: string; build?: string; sites: number[]; next?: boolean } | null,
  /** Quick order: the next tap on the map sends every unit there */
  marching: false,
  /** Social policies: the policy (or branch) to adopt when the turn ends */
  pendingPolicy: null as string | null,
  /** Governors: titles spent and governors sent this turn */
  pendingGovernors: [] as { appoint?: string; promote?: string; assign?: { id: string; city: number } }[],
  /** Social policies: the turn on which you chose to keep your culture for later (Next stops asking until the next turn) */
  policyLater: 0,
  /** Religion: the turn on which you chose to keep your faith for later (Next stops asking until the next turn) */
  faithLater: 0,
  /** Governments: the government to take and the cards to slot when the turn ends (null: no change) */
  pendingGov: null as { id?: string; cards: string[] } | null,
  submitted: false,
  draftOffers: [] as Extract<DiploOrder, { kind: 'offer' }>[],
  offerTo: null as number | null,
  selection: null as Selection,
  openScreen: null as 'tree' | 'tech' | 'diplo' | null,
  /** the diplomacy screen: the realm picked on the ring (its deals only), or null for all */
  diploFocus: null as number | null,
  rulesKey: '',
  clockEndsAt: 0,
  clockTick: 0,
  /** On a touch screen the first tap on a destination previews it; a second tap on it gives the order. */
  pendingMove: null as number | null,
  lastPointer: 'mouse',
  dragged: false,
  pinchDist: 0,
  downAt: { x: 0, y: 0 },
  /** Dynasties: the answers to the suitors this turn (by who marries: which of the three, or -1 to turn all down), and the turn they were left to wait */
  pendingMarry: new Map<number, number>(),
  marryLater: 0,
  dynastyPick: null as number | null,
  dynastyScroll: null as [number, number] | null,
  victorySeen: false,
  /** Draft mode: the match whose deal has been shown (by seed) */
  dealSeen: -1,
  /** Visible tree: the whole tree, or the story of what you found. */
  treeTab: 'atlas' as 'atlas' | 'history',
  /** The open tree: the discovery in focus (its card is open), shown with its links. */
  atlasFocus: null as string | null,
  atlasHoverOut: 0,
  toastTimer: 0,
  seats: [{ name: PLAYER_NAMES[0], isAI: false }, { name: PLAYER_NAMES[1], isAI: true }] as SeatSetup[],
  shape: 'random' as GridShape | 'random',
  /** With a Random grid: the shapes it may pick (a mode can leave some out). */
  shapePool: [...GRID_SHAPES] as GridShape[],
  /** Map type: the kind of world (Standard, Continents, Islands, Huge Landmass, Huge Landmass with lakes, or Random), kept while the page is open. */
  mapType: (() => { const s = localStorage.getItem(MAP_TYPE_KEY) ?? 'standard'; return [...MAP_TYPES, 'random'].includes(s) ? s : 'standard'; })() as MapType | 'random',
  /** The tree: generated each match (standard), one of the pre-built trees, or Random. */
  prebuilt: (() => { const s = localStorage.getItem(PREBUILT_KEY) ?? 'generated'; return [...TREE_CHOICES(), 'random'].includes(s) ? s : 'generated'; })() as string,
  // Custom content (the editor): '' = none (the standard game), a set's name, or 'random' (any saved set, from the seed)
  customChoice: localStorage.getItem(CUSTOM_KEY) ?? '' as string,
  /** a painted map of the chosen version: its name, '' (generated) or 'random' */
  paintedMap: '',
};
