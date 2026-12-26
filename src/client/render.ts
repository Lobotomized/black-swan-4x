// Map renderer: a cached terrain layer plus per-frame overlays (borders, cities, units, orders).
import { Grid, type Point } from '../core/grid';
import { mistOn } from './mist';
import type { PlayerView, ViewUnit } from '../core/view';
import type { MapResourceId } from '../core/mech/mapResources';
import {
  INK, PAPER_LIGHT, SEPIA, TERRAIN_FILL, LAND_FILL, drawFood, drawResource, drawMapResource, drawInkedGlyph, drawSigil, drawTerrainGlyph, makePaper, WATER_INK, roughLine, roughPolygon, seeded, sigilSpec,
} from './ink';
import { DISTRICT_MARK, WORK_MARK } from './cards';
import { turnStops } from './turnplan';
import { auraPreview, type AuraMark } from './auraPreview';
import { battleBadges, DICE_MS, drawBattleDie, freshMapEvents, type BattleDice, type DieMaterial } from './battleDice';
import { lookOf, lookOn } from './looks';
import { cityLook, drawClassicCity, drawInkedTown, paintBorders, type CityStyle } from './inkedCities';
import { placementLook, type Blend, type CityPlacement } from './blendedCities';
import {
  type Claim, drawClaim, drawImpact, drawPuff, drawShot, type Impact, LUNGE_MS, type Lunge, lungeOffset, makeWalk, motionLook, type MotionStyle,
  type Puff, puffDone, reducedMotion, routeFor, shakeOffset, type Shot, SHOT_MS, IMPACT_MS, CLAIM_MS, type Walk, walkAt, walkEnd,
} from './motion';
import { mapLookOn } from './mapLooks';
import { drawLight, grainLayer, softShadow } from './mapLight';
import { drawSeasonLayer, mapSeason, type SeasonName } from './seasonalMap';
import { armsOf, drawBanner, type Arms } from './realmInks';
import { minimapRoom } from './minimap';
import { withToken } from './tokens';
import { drawPencilTrace, QUILL_CURSOR } from './quill';
import { atlasAmount, buildAtlas, drawPencilDetail, sketchAmount } from './zoomDetail';
import { drawBorder, drawCartouche, drawRose, drawSerpents, frameSites, FRAME_BOTTOM, type FrameSites } from './mapFrame';
import { drawInkedFarm, drawInkedFood, drawInkedMapResource } from './inkedPieces';
import { drawLegend, legendEntries, legendEntryAt, type LegendEntry, legendRoom, legendSides, legendSites, type LegendSide, type LegendSites } from './mapLegend';
import { ambientLook, ambientSites, drawAmbient, type AmbientSites, type AmbientStyle } from './ambient';
import {
  blendTerrain, dayLight, drawRipples, drawSchoolMarks, drawScars, drawWeather, drawWornRoads, inkCoasts, offLooks, reflectionWaters, remember,
  schoolMarks, type SchoolMark, type SurfaceId, type SurfaceMemory, type SurfaceStyle, surfaceLook, tintColor, weatherFronts, type WeatherFront,
} from './surface';
import { drawWear, emptyWear, rememberFights, wearKey, type WearMemory, wearOf, worn } from './unitWear';
import { borderEdges, changedBorders, drawRipple, type Ripple, RIPPLE_MS } from './livingBorders';
import { drawCityLights, lightsAt } from './cityLights';
import { drawLivingWater, waterSites, type WaterSites } from './livingWater';
import { drawSiegeCamps, siegeSites } from './siegeCamps';
import { drawBunting, drawGoldenGlow, drawHardTimes, fortuneOf } from './cityFortunes';
import { drawScaffold, scaffoldOf } from './scaffolds';
import { caravanLines, drawCaravans, type CaravanLine } from './caravans';
import { drawLandNames, namedLands, type NamedLand } from './namedLands';
import { drawDistrict, drawRuin } from './districtArt';
import { drawWildlife, wildSites, type WildSites } from './wildlife';
import { drawWake, makeWake, MAX_WAKES, wakeEnd, type Wake } from './wakes';
import { bodyOf, ghostly, unitSchool } from './unitKinds';
import { drawHoverShadow, drawIdleTouches, hovers, idlePose } from './unitLife';
import { drawSceneAir, drawSceneGround, MAX_SCENES, type Scene, sceneDone, scenePose } from './scenes';
import { addRemain, drawIslandShape, drawRemain, emptyRemains, liveRemains, remainOf, remainsKey, type RemainsMemory } from './remains';
import { blessedUnits, cursed, drawBlessing, drawCurseMark } from './auraMarks';
import { type CityDress, cityDress, drawCityDress, dressed } from './schoolWalls';
/** A phone-width screen (as `narrowScreen` in phone.ts, kept here so the renderer does not import the page's state). */
const narrowScreen = () => typeof window !== 'undefined' && window.innerWidth <= 760;
import { drawSplatter, splatterSites, type SplatterSites } from './inkSplatter';
import { drawFx, type Fx, fxDone, type FxHook, MAX_FX, resolveFx, SCHOOL_FX, unitFx } from './spellFx';
import type { FxRecipe } from '../core/types';
import { drawWonderMarks } from './wonderArt';
import { ageStage, bridgeTiles, drawRivers, drawWashes, newWashes, paintAging, type River, riversFor, type Wash } from './chartLooks';
import { WORN_AT } from './surface';

/** Watercolour fog: the pigment that pools along the wet edge of each kind of land. */
const WASH_RIM: Record<string, string> = { water: '#5b7f9a', plains: '#a8904f', forest: '#5f7d42', hills: '#9a7444', mountains: '#7d6e5a', desert: '#c39a50' };
/** Software (CPU) canvases for the map and its cached layers; see the constructor. */
const CANVAS_OPTS: CanvasRenderingContext2DSettings = { willReadFrequently: true };

export type FogStyle = 'classic' | 'sketch' | 'random';
/** The fog look a match uses: Random is settled by the match seed, so a match always keeps its look. */
export const fogLook = (style: FogStyle, seed: number): 'classic' | 'sketch' => (style === 'random' ? (seeded(seed + 0x5ce7).next() < 0.5 ? 'classic' : 'sketch') : style);

export type MapStyle = 'classic' | 'inked' | 'random';
/** The map look a match uses: Random is settled by the match seed (apart from the fog style's roll). */
export const mapLook = (style: MapStyle, seed: number): 'classic' | 'inked' => (style === 'random' ? (seeded(seed + 0x1a4d).next() < 0.5 ? 'classic' : 'inked') : style);

export interface Camera { x: number; y: number; scale: number } // screen = (world - cam) * scale

interface Anim { from: Point; to: Point; start: number; dur: number }
interface Ghost { unit: ViewUnit; at: Point; start: number; color: string }
interface FloatText { text: string; at: Point; start: number; color: string }

export class MapRenderer {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  grid: Grid | null = null;
  view: PlayerView | null = null;
  cam: Camera = { x: 0, y: 0, scale: 40 };
  private terrainLayer: HTMLCanvasElement | null = null;
  private layerKey = '';
  private territoryLayer: HTMLCanvasElement | null = null;
  private territoryKey = '';
  private readonly LAYER_SCALE = 44; // px per grid unit in cached layer
  private paper: HTMLCanvasElement | null = null;
  private paperMist = false;
  private anims = new Map<number, Anim>();
  private ghosts: Ghost[] = [];
  private floats: FloatText[] = [];
  /** City charter: names being inked onto their city's ribbon (tile → start; 0 until the city is first drawn) */
  private inkNames = new Map<number, number>();
  private dice: BattleDice[] = [];
  private seatEvents = new Map<number, PlayerView['events']>();
  // Animations On: walks, lunges, shots, blows, shudders, dust and claimed land
  private walks = new Map<number, Walk>();
  /** Ship wakes: the foam behind ships that just moved */
  private wakes: Wake[] = [];
  private lunges = new Map<number, Lunge>();
  private shakes = new Map<number, number>();
  private shotsFlying: Shot[] = [];
  private impacts: Impact[] = [];
  private puffs: Puff[] = [];
  private claims: Claim[] = [];
  selectedUnit: number | null = null;
  selectedCity: number | null = null;
  private auraCache?: { view: PlayerView; selected: number; end?: number; marks: Map<number, AuraMark[]> };
  plannedPaths = new Map<number, number[]>();
  /** Photo mode: only the map is drawn (no hover, reachable tiles, planned paths or the selection's marks) */
  photo = false;
  reachable = new Set<number>();
  /** Buildings outside cities: the free tiles a work waiting for its place may go */
  sites = new Set<number>();
  hoverTile: number | null = null;
  /** Ranged attacks: tiles the selected shooter can hit, and the shots planned this turn */
  targets = new Set<number>();
  shots: { from: number; to: number }[] = [];
  /** A route to show before (or after) it is ordered: the whole way, with where each turn ends. */
  preview: { unit: number; path: number[]; perTurn: number; first: number; firm: boolean } | null = null;
  private dpr = 1;
  /** How fog of war looks (start menu): Classic (dark veil and hatching) or Sketch (an unfinished drawing); Random picks one from the match seed. */
  fogStyle: FogStyle = 'classic';
  /** How the map is drawn (start menu): Classic (coloured tiles, each outlined) or Inked (an engraved chart); Random picks one from the match seed. */
  mapStyle: MapStyle = 'classic';
  /** How cities and borders are drawn (start menu): Classic (walled rings, flat borders) or Inked (towns that grow with their buildings, painted borders); Random picks one from the match seed. */
  cityStyle: CityStyle = 'classic';
  /** City placement (start menu): On top (cities on their own plot, as before) or Blended (drawn into their tile's terrain); Random picks one from the match seed. */
  cityPlacement: CityPlacement = 'top';
  /** Animations (start menu): Off keeps the old quiet motion; On adds walks, thrown dice, blows and claimed land; Random picks from the match seed. */
  motion: MotionStyle = 'off';
  /** Whether this match gets the new animations: On (or a Random that rolled On), and the system doesn't ask for less motion. */
  lively(v = this.view): boolean { return !!v && motionLook(this.motion, v.seed) === 'on' && !reducedMotion(); }
  /** Ambient life (start menu): birds over forests, waves along coasts, smoke from big cities; Off by default, Random settled by the match seed. */
  ambientStyle: AmbientStyle = 'off';
  private ambientCache?: { key: string; sites: AmbientSites };
  /** Living water: the glints and surf for what the player sees now (worked out again only when that changes). */
  private waterCache?: { key: string; sites: WaterSites };
  /** Caravan routes: the lines of the trade routes in the view (worked out again only when they change). */
  private caravanCache?: { key: string; lines: CaravanLine[] };
  /** Named lands: the lands and where their names go (worked out again only when the explored map or the cities change). */
  private landsCache?: { key: string; lands: NamedLand[] };
  private wildCache?: { key: string; sites: WildSites };
  private frameCache?: { key: string; sites: FrameSites };
  private legendCache?: { key: string; sites: LegendSites };
  private legendSide: LegendSide = 'right';
  private atlasLayer: HTMLCanvasElement | null = null;
  private atlasKey = '';
  private traced: { tile: number; since: number } | null = null;
  private stillMotion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  /** Map surface looks (start menu): terrain blending, school marks, worn roads, weather, reflections, day and season tint, battle scars. Each Off by default. */
  surface: Record<SurfaceId, SurfaceStyle> = offLooks();
  /** Whether this match shows a surface look (Random settled by the match seed). */
  looks(id: SurfaceId, v = this.view): boolean { return !!v && surfaceLook(id, this.surface[id], v.seed); }
  /** Worn roads and battle scars: what this browser has watched happen in this match, for this seat. */
  private memory: { key: string; mem: SurfaceMemory } | null = null;
  private schoolCache?: { key: string; marks: SchoolMark[] };
  /** Inked rivers: the match's rivers (from the seed and the grid only) */
  private riverCache?: { key: string; rivers: River[] };
  /** Watercolour fog: tiles still washing in */
  private washes: Wash[] = [];
  /** Aging map: the marks of age so far, painted once each 5 turns */
  private ageCache?: { key: string; canvas: HTMLCanvasElement; pad: number; scale: number };
  private weatherCache?: { key: string; fronts: WeatherFront[] };
  /** Day and season tint: the multiply colour drawn now, and the one it eases toward after a new turn. */
  private tint: { from: [number, number, number]; to: [number, number, number]; start: number } | null = null;
  /** Water reflections: a scratch canvas a city's mirror image is drawn on before it is laid on the water. */
  private mirror?: HTMLCanvasElement;
  /** Unit wear: the fights this browser has watched each unit come through, in this match, for this seat. */
  private wear: { key: string; mem: WearMemory } | null = null;
  /** Living borders: borders rippling now. */
  private ripples: Ripple[] = [];
  /** Ink splatter: where the blots and doodles go (worked out again only when the map or the explored land changes). */
  private splatterCache?: { key: string; sites: SplatterSites };
  /** Spell effects playing now. */
  private fx: Fx[] = [];
  /** Island rising, Raising the dead and Arrival from the sky: scenes playing now. */
  private scenes: Scene[] = [];
  /** Island shapes, grave mounds and fitting deaths: what this browser has watched happen in this match, for this seat. */
  private remains: { key: string; mem: RemainsMemory } | null = null;
  /** Fitting deaths: when the feathers of a fallen flier began to drift down (tile → start) */
  private falling = new Map<number, number>();
  /** School walls: each city's dress, worked out again only when its buildings change. */
  private dressCache = new Map<number, { key: string; dress: CityDress }>();
  /** Blessings and curses: who is blessed, worked out again only when the view or the units' places change. */
  private blessCache?: { view: PlayerView; blessed: Map<number, string> };
  /** Seasonal map: the season's layer over the terrain, and the last season's while it fades out (start: when the new one began). */
  private seasonLayer: { key: string; season: SeasonName; canvas: HTMLCanvasElement } | null = null;
  private seasonFade: { canvas: HTMLCanvasElement; start: number } | null = null;
  /** Realm inks and banners: each realm's arms in this match. */
  private arms = new Map<string, Arms>();
  armsFor(v: PlayerView, owner: number): Arms {
    const color = v.players[owner]?.color ?? INK, key = `${v.seed}|${owner}|${color}`;
    let a = this.arms.get(key);
    if (!a) { a = armsOf(v.seed, owner, color); this.arms.set(key, a); }
    return a;
  }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    // drawn on the CPU, not the graphics card: on some Linux graphics drivers Chrome's GPU canvas
    // loses the map (no cities and units, or nothing at all) depending on the window size
    this.ctx = canvas.getContext('2d', CANVAS_OPTS)!;
  }

  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.paperMist = mistOn();
    this.paper = makePaper(Math.min(2048, this.canvas.width), Math.min(2048, this.canvas.height), this.paperMist);
  }

  setView(v: PlayerView, animate: boolean, freshSession = false) {
    const prev = this.view;
    this.pendingView = v;
    if (freshSession) this.seatEvents.clear();
    if (freshSession || prev?.me !== v.me) {
      this.dice = []; this.floats = []; this.ghosts = []; this.anims.clear();
      this.walks.clear(); this.lunges.clear(); this.shakes.clear(); this.shotsFlying = []; this.impacts = []; this.puffs = []; this.claims = [];
      this.ripples = []; this.fx = []; this.washes = []; this.wakes = []; this.scenes = []; this.falling.clear();
    }
    if (!this.grid || this.grid.shape !== v.grid.shape || this.grid.width !== v.grid.width || this.grid.height !== v.grid.height || this.grid.planes !== (v.grid.planes ?? 1)) {
      this.grid = new Grid(v.grid);
      this.edgeCache.clear();
      this.fit(v);
    }
    const now = performance.now();
    const lively = this.lively(v);
    this.loadRemains(v, freshSession);
    if (animate && prev && prev.me === v.me) {
      const g = this.grid;
      const newIds = new Set(v.units.map(u => u.id));
      for (const u of v.units) {
        const old = prev.units.find(o => o.id === u.id);
        if (!old || old.tile === u.tile) continue;
        // Ship wakes: a ship in sight leaves foam along the way it is drawn
        const wake = u.domain === 'water' && u.carriedBy === undefined && (v.visible[old.tile] || v.visible[u.tile]) && mapLookOn('shipWakes', v.seed);
        if (!lively) {
          this.anims.set(u.id, { from: g.center(old.tile), to: g.center(u.tile), start: now, dur: 450 });
          if (wake) this.addWake(makeWake([g.center(old.tile), g.center(u.tile)], [old.tile, u.tile], now, 450));
          continue;
        }
        // walk the way it most likely went, one hop a tile, from wherever it is drawn now
        const route = routeFor(g, old.tile, u.tile, this.plannedPaths.get(u.id));
        const was = this.walks.get(u.id);
        const from = was && !walkAt(was, now).done ? walkAt(was, now).at : g.center(old.tile);
        const w = makeWalk([from, ...route.map(t => g.center(t))], now, u.domain !== 'water');
        this.walks.set(u.id, w);
        if (wake) this.addWake(makeWake(w.pts, [old.tile, ...route], now, w.step));
        if (w.hop) w.pts.slice(1).forEach((at, k) => { if (v.visible[route[k]]) this.puffs.push({ at, start: now + w.step * (k + 1) }); });
      }
      for (const old of prev.units) {
        if (newIds.has(old.id)) continue;
        // vanished: died, or simply out of sight. Only ghost if the tile is still visible.
        if (v.visible[old.tile]) {
          this.ghosts.push({ unit: old, at: g.center(old.tile), start: now, color: v.players[old.owner].color });
          // Spell effects: a fallen unit of a school (or with a look of its own) leaves in its school's way
          if (mapLookOn('spellFx', v.seed)) this.addFx('death', old.tile, unitFx(v.unitTypes[old.type] ?? prev.unitTypes[old.type]), now);
          // Fitting deaths: it leaves something of itself on the tile, by what it was
          if (mapLookOn('fittingDeaths', v.seed)) this.leaveRemains(old, v, prev, now);
        }
      }
    }
    if (!freshSession && prev) {
      const fresh = freshMapEvents(this.seatEvents.get(v.me) ?? [], v.events);
      const spellFx = mapLookOn('spellFx', v.seed);
      for (const e of fresh) {
        if (spellFx) this.eventFx(e, v, prev.me === v.me ? prev : undefined, now);
        this.sceneFor(e, v, prev.me === v.me ? prev : undefined, now, lively);
        if (e.tile === undefined) continue;
        if (e.kind === 'combat' || e.kind === 'siege') {
          // Animations On: the attacker lunges (or its shot flies) and the blow lands before the dice settle
          const hit = lively ? this.attackMotion(e, v, prev.me === v.me ? prev : undefined, now) : now;
          if (spellFx && e.kind === 'combat') this.hitFx(e, v, prev.me === v.me ? prev : undefined, now, hit);
          const sides = battleBadges(e, v, prev.me === v.me ? prev : undefined);
          if (sides) {
            let start = lively ? hit : now;
            for (const queued of this.dice) {
              if (queued.sides.some(q => sides.some(s => s.tile === q.tile))) start = Math.max(start, queued.start + DICE_MS);
            }
            this.dice.push({ sides, start });
            continue;
          }
          if (!v.visible[e.tile]) continue;
          const d = e.data as { ra?: number; rb?: number; bombard?: boolean } | undefined;
          const txt = d?.bombard ? '⚔ bombard' : e.kind === 'siege' ? '⚔ siege' : d?.ra !== undefined ? `⚔ ${d.ra} vs ${d.rb}` : '⚔';
          this.floats.push({ text: txt, at: this.grid.center(e.tile), start: now + 350, color: '#8c2b1e' });
        }
        if (e.kind === 'city' && v.visible[e.tile]) this.floats.push({ text: '✦ new city', at: this.grid.center(e.tile), start: now, color: INK });
      }
    }
    // Animations On: newly claimed land washes over in its owner's colour, spreading out from the city
    if (lively && animate && prev && prev.me === v.me && prev.owner.length === v.owner.length) {
      const g = this.grid;
      for (let i = 0; i < v.owner.length && this.claims.length < 120; i++) {
        const o = v.owner[i];
        if (o < 0 || o === prev.owner[i] || !v.visible[i]) continue;
        const c = v.cities.find(x => x.id === o);
        if (!c) continue;
        this.claims.push({ tile: i, start: now + Math.min(450, g.distance(c.tile, i) * 90), color: v.players[c.owner].color });
      }
    }
    // Living borders: a city whose land, buildings, size or owner changed ripples along its border
    if (mapLookOn('livingBorders', v.seed) && animate && prev && prev.me === v.me && prev.owner.length === v.owner.length) {
      for (const id of changedBorders(prev, v)) {
        const c = v.cities.find(x => x.id === id)!;
        this.ripples = this.ripples.filter(r => r.city !== id);
        this.ripples.push({ city: id, start: now + (lively ? 250 : 0), color: v.players[c.owner].color });
      }
    }
    if (mapLookOn('spellFx', v.seed) && animate && prev && prev.me === v.me) this.unitChangeFx(prev, v, now);
    this.rememberWear(v, prev, freshSession);
    this.seatEvents.set(v.me, v.events);
    this.rememberSurface(v, prev, animate, freshSession);
    // Watercolour fog: land this view explores washes in, spreading out from the land known before
    if (this.looks('fogWash', v) && animate && prev && !freshSession && !this.stillMotion?.matches) {
      this.washes = this.washes.filter(w => now - w.start < w.dur);
      this.washes.push(...newWashes(this.grid, prev, v, now));
    }
    this.view = v;
    this.pendingView = null;
  }

  /** Unit wear: add the fights this view shows to what this browser remembers of each unit. */
  private rememberWear(v: PlayerView, prev: PlayerView | null, freshSession: boolean) {
    if (!mapLookOn('unitWear', v.seed)) return;
    const key = wearKey(v.seed, v.me);
    if (this.wear?.key !== key) {
      let mem = emptyWear();
      try { const saved = JSON.parse(localStorage.getItem(key) ?? 'null'); if (saved && typeof saved.fights === 'object' && typeof saved.wins === 'object') mem = saved; } catch { /* start afresh */ }
      this.wear = { key, mem };
    }
    if (freshSession && v.turn <= 1) this.wear.mem = emptyWear();
    const fresh = prev && !freshSession ? freshMapEvents(this.seatEvents.get(v.me) ?? [], v.events).filter(e => e.kind === 'combat') : [];
    if (rememberFights(this.wear.mem, fresh, v)) { try { localStorage.setItem(key, JSON.stringify(this.wear.mem)); } catch { /* storage full: kept for this page */ } }
  }

  /** Island shapes, grave mounds and fitting deaths: load what this browser remembers of this match, for this seat. */
  private loadRemains(v: PlayerView, freshSession: boolean) {
    if (!mapLookOn('fittingDeaths', v.seed) && !mapLookOn('islandRising', v.seed) && !mapLookOn('raisedDead', v.seed)) return;
    const key = remainsKey(v.seed, v.me);
    if (this.remains?.key !== key) {
      let mem = emptyRemains();
      try { const saved = JSON.parse(localStorage.getItem(key) ?? 'null'); if (saved && Array.isArray(saved.islands) && Array.isArray(saved.remains)) mem = saved; } catch { /* start afresh */ }
      this.remains = { key, mem };
    }
    if (freshSession && v.turn <= 1) this.remains.mem = emptyRemains();
  }
  private saveRemains() {
    if (!this.remains) return;
    try { localStorage.setItem(this.remains.key, JSON.stringify(this.remains.mem)); } catch { /* storage full: kept for this page */ }
  }

  /** Fitting deaths: a unit that fell in sight leaves something of itself on its tile, by what it was. */
  private leaveRemains(old: ViewUnit, v: PlayerView, prev: PlayerView, now: number) {
    const t = v.unitTypes[old.type] ?? prev.unitTypes[old.type];
    if (!t || !this.remains || old.carriedBy !== undefined) return;
    // a unit that simply stepped out of sight, or boarded a ship, is not dead: only one with a fight or a spell on its tile this turn
    const fought = v.events.some(e => (e.kind === 'combat' || e.kind === 'siege' || e.kind === 'spell') && (e.tile === old.tile || (e.data as { b?: number; a?: number } | undefined)?.b === old.id || (e.data as { a?: number } | undefined)?.a === old.id));
    if (!fought) return;
    const kind = remainOf(bodyOf(t));
    if (!kind) return;
    const rng = seeded(old.id * 31 + v.turn);
    addRemain(this.remains.mem, { tile: old.tile, kind, turn: v.turn, dx: (rng.next() - 0.5) * 0.5, dy: (rng.next() - 0.5) * 0.2, ...(kind === 'shield' ? { color: v.players[old.owner]?.color } : {}) }, v.turn);
    if (kind === 'feathers') this.falling.set(old.tile, now);
    this.saveRemains();
  }

  /** Island rising, Raising the dead and Arrival from the sky: the scene (and what it leaves) for a game event. */
  private sceneFor(e: PlayerView['events'][number], v: PlayerView, prev: PlayerView | undefined, now: number, lively: boolean) {
    const g = this.grid;
    if (!g || e.tile === undefined) return;
    const d = e.data as { island?: boolean; unit?: number; reward?: string; trap?: boolean } | undefined;
    const play = (kind: Scene['kind'], tile: number, unit?: number, school?: Scene['school']) => {
      if (!lively || !v.visible[tile] || this.scenes.length >= MAX_SCENES) return;
      this.scenes.push({ kind, tile, at: g.center(tile), poly: g.polygon(tile), start: now, seed: tile * 131 + Math.floor(now), ...(unit !== undefined ? { unit } : {}), ...(school ? { school } : {}) });
    };
    const typeOf = (id?: number) => { const u = id === undefined ? undefined : v.units.find(x => x.id === id) ?? prev?.units.find(x => x.id === id); return u ? v.unitTypes[u.type] ?? prev?.unitTypes[u.type] : undefined; };
    if (e.kind === 'unit' && d?.island && mapLookOn('islandRising', v.seed)) {
      // the island keeps the shape of what it was: a swimmer's head and flippers (facing the open sea), else plain land
      const t = typeOf(d.unit), water = g.neighbors(e.tile).filter(n => v.terrain[n] === 'water');
      const toward = water.length ? g.center(water[Math.floor(water.length / 2)]) : { x: g.center(e.tile).x + 1, y: g.center(e.tile).y };
      const c = g.center(e.tile), facing = Math.atan2(toward.y - c.y, toward.x - c.x);
      if (this.remains && !this.remains.mem.islands.some(m => m.tile === e.tile)) {
        this.remains.mem.islands.push({ tile: e.tile, shape: t && bodyOf(t) === 'swimmer' ? 'turtle' : 'plain', facing });
        this.saveRemains();
      }
      play('island', e.tile, undefined, t ? unitSchool(t) : undefined);
    } else if (e.kind === 'summon' && mapLookOn('raisedDead', v.seed)) {
      const u = v.units.find(x => x.tile === e.tile && x.carriedBy === undefined && !prev?.units.some(o => o.id === x.id)) ?? v.units.find(x => x.tile === e.tile);
      const t = u ? v.unitTypes[u.type] : undefined, school = t ? unitSchool(t) : undefined;
      if (school === 'death' && this.remains) { addRemain(this.remains.mem, { tile: e.tile, kind: 'grave', turn: v.turn, dx: 0.3, dy: 0.05 }, v.turn); this.saveRemains(); }
      play('rise', e.tile, u?.id, school);
    } else if (mapLookOn('skyArrivals', v.seed) && ((e.kind === 'unit' && d?.reward) || (e.kind === 'ruin' && d?.trap === false && /survivors/i.test(e.text)))) {
      // a discovery's gift lands where it was placed; survivors from ruins on the new unit beside the ruin
      const u = d?.unit !== undefined ? v.units.find(x => x.id === d.unit) : v.units.find(x => x.mine && !prev?.units.some(o => o.id === x.id) && g.distance(x.tile, e.tile!) <= 1);
      if (!u) return;
      const t = v.unitTypes[u.type];
      play('descend', u.tile, u.id, t ? unitSchool(t) : undefined);
    }
  }

  /** Spell effects: start one on a tile the player can see. */
  private addFx(hook: FxHook, tile: number | undefined, recipe: FxRecipe | undefined, start: number, from?: number) {
    const v = this.view ?? undefined, g = this.grid;
    if (!recipe || tile === undefined || !g || this.fx.length >= MAX_FX) return;
    const seen = (this.pendingView ?? v)?.visible[tile];
    if (!seen) return;
    this.fx.push({ hook, at: g.center(tile), poly: g.polygon(tile), ...(from !== undefined && from !== tile ? { from: g.center(from) } : {}), recipe: resolveFx(recipe), start, seed: tile * 7919 + Math.floor(start) });
  }
  /** The view being taken in by setView (this.view is still the last one until it ends). */
  private pendingView: PlayerView | null = null;

  /** Spell effects for a game event: a spell cast, or a unit summoned. */
  private eventFx(e: PlayerView['events'][number], v: PlayerView, prev: PlayerView | undefined, now: number) {
    if (e.kind === 'spell') {
      const sp = v.spells?.find(s => e.text.endsWith(`cast ${s.name}.`));
      // (Holy, Death and Nature: a spell looks like its school, whoever casts it)
      const inSchool = v.spellSchools?.find(b => b.spells.some(s => e.text.endsWith(`cast ${s.name}.`)));
      const target = sp?.target ?? inSchool?.spells.find(s => e.text.endsWith(`cast ${s.name}.`))?.target;
      const recipe = resolveFx(sp?.fx, inSchool ? SCHOOL_FX[inSchool.id] : undefined);
      if (e.tile !== undefined) {
        this.addFx('cast', e.tile, recipe, now);
        const u = v.units.find(x => x.tile === e.tile && x.carriedBy === undefined);
        if (u && this.lively(v) && target === 'foeUnit') this.shakes.set(u.id, now + 200);
      } else if (e.players.length === 0 || e.players.includes(v.me)) {
        // a mass spell: on every unit of the caster's in sight (an army spell), or over its capital
        const caster = v.players.findIndex(p => e.text.startsWith(`${p.name} cast`));
        if (target === 'army' || !target) for (const u of v.units.filter(x => x.owner === caster && x.carriedBy === undefined).slice(0, 12)) this.addFx('buff', u.tile, recipe, now + Math.random() * 200);
        const cap = v.cities.find(c => c.owner === caster && c.capital);
        if (cap && target !== 'army') this.addFx('cast', cap.tile, recipe, now);
      }
    } else if (e.kind === 'summon' && e.tile !== undefined) {
      const u = v.units.find(x => x.tile === e.tile);
      this.addFx('summon', e.tile, u ? unitFx(v.unitTypes[u.type]) ?? resolveFx() : resolveFx(), now);
    }
  }

  /** Spell effects: a school unit's blow lands on its foe (a shot flies there first). */
  private hitFx(e: PlayerView['events'][number], v: PlayerView, prev: PlayerView | undefined, now: number, hit: number) {
    const d = e.data as { a?: number; b?: number; aType?: string; mode?: string } | undefined;
    if (!d?.aType) return;
    const recipe = unitFx(v.unitTypes[d.aType] ?? prev?.unitTypes[d.aType]);
    if (!recipe) return;
    const tileOf = (id?: number) => (id === undefined ? undefined : v.units.find(u => u.id === id)?.tile ?? prev?.units.find(u => u.id === id)?.tile);
    const target = tileOf(d.b) ?? e.tile, from = tileOf(d.a);
    if (d.mode === 'shot' && from !== undefined) this.addFx('hit', target, recipe, now, from);
    else this.addFx('hit', target, recipe, hit);
  }

  /** Spell effects for changes to units: healed (health rose) or strengthened (an upgrade, a ward, better dice). */
  private unitChangeFx(prev: PlayerView, v: PlayerView, now: number) {
    const sum = (d: PlayerView['units'][number]['attack']) => d.reduce((n, f) => n + (f?.value ?? 0), 0);
    for (const u of v.units) {
      if (u.carriedBy !== undefined) continue;
      const old = prev.units.find(o => o.id === u.id);
      if (!old) continue;
      const own = unitFx(v.unitTypes[u.type]);
      if (u.hp !== undefined && old.hp !== undefined && u.hp > old.hp && own) this.addFx('heal', u.tile, own, now + 150);
      else if (u.upgrades > old.upgrades || u.shield > old.shield || (u.mine && old.mine && (sum(u.attack) > sum(old.attack) || sum(u.defense) > sum(old.defense)))) this.addFx('buff', u.tile, own ?? resolveFx(), now + 150);
    }
  }

  /** Worn roads and battle scars: add the steps and fights this view shows to what this browser remembers of the match. */
  private rememberSurface(v: PlayerView, prev: PlayerView | null, animate: boolean, freshSession: boolean) {
    if (!this.looks('roads', v) && !this.looks('scars', v)) return;
    const key = `blackswan.surfaceMemory.${v.seed}.${v.me}`;
    if (this.memory?.key !== key) {
      let mem: SurfaceMemory = { wear: {}, scars: [] };
      try { const saved = JSON.parse(localStorage.getItem(key) ?? 'null'); if (saved && typeof saved.wear === 'object' && Array.isArray(saved.scars)) mem = saved; } catch { /* start afresh */ }
      this.memory = { key, mem };
    }
    // a new match on a seed played before starts with clean ground
    if (freshSession && v.turn <= 1) this.memory.mem = { wear: {}, scars: [] };
    const moves: number[][] = [];
    if (animate && prev && prev.me === v.me && this.grid) {
      for (const u of v.units) {
        const old = prev.units.find(o => o.id === u.id);
        if (!old || old.tile === u.tile || u.domain === 'water' || v.unitTypes[u.type]?.flying) continue;
        moves.push([old.tile, ...routeFor(this.grid, old.tile, u.tile, this.plannedPaths.get(u.id))]);
      }
    }
    if (remember(this.memory.mem, v, moves)) { try { localStorage.setItem(key, JSON.stringify(this.memory.mem)); } catch { /* storage full: kept for this page */ } }
  }

  /** Animations On: how an attack looks (a lunge, or a shot flying), and when its blow lands. */
  private attackMotion(e: PlayerView['events'][number], v: PlayerView, prev: PlayerView | undefined, now: number): number {
    const g = this.grid!, d = e.data as { a?: number; b?: number; mode?: string; bombard?: boolean; fromCity?: number; city?: number } | undefined;
    if (!d || e.tile === undefined) return now;
    const unitTile = (id?: number) => (id === undefined ? undefined : v.units.find(u => u.id === id)?.tile ?? prev?.units.find(u => u.id === id)?.tile);
    const target = d.bombard ? e.tile : unitTile(d.b) ?? e.tile;
    if (!v.visible[target] && !v.visible[e.tile]) return now;
    const cityTile = d.fromCity !== undefined ? v.cities.find(c => c.id === d.fromCity)?.tile : undefined;
    const from = cityTile ?? unitTile(d.a);
    const to = g.center(target);
    let hit = now + 180;
    if (from !== undefined && (d.mode === 'shot' || d.bombard) && from !== target) {
      this.shotsFlying.push({ from: g.center(from), to, start: now });
      hit = now + SHOT_MS;
    } else if (d.a !== undefined) {
      const walk = this.walks.get(d.a);
      if (walk) hit = walkEnd(walk);
      else if (from !== undefined && from !== target && v.units.some(u => u.id === d.a)) { this.lunges.set(d.a, { toward: to, start: now }); hit = now + LUNGE_MS * 0.35; }
    }
    this.impacts.push({ at: to, start: hit });
    if (d.b !== undefined) this.shakes.set(d.b, hit);
    return hit;
  }

  fit(v = this.view) {
    if (!this.grid) return;
    const b = this.grid.planeBounds(); // Two worlds: the first world fills the view; the second is beside it
    const w = this.canvas.width / this.dpr, h = this.canvas.height / this.dpr;
    // Map frame: room under the map for the cartouche
    const below = v && mapLookOn('mapFrame', v.seed) ? FRAME_BOTTOM : 0;
    // Minimap: the map is fitted beside it (a computer) or below it (a phone), so it never sits over a tile
    const room = v ? minimapRoom(v.seed, w, h) : { left: 0, top: 0 };
    const fw = w - room.left, fh = h - room.top;
    // Map legend: beside the map or under it, whichever leaves the map bigger
    let extra = { right: 0, below: 0 };
    if (v && mapLookOn('mapLegend', v.seed)) {
      let best = -1;
      for (const side of legendSides(this.grid)) {
        const r = legendRoom(this.grid, v, side);
        const sc = Math.min(fw / (b.w + 1 + r.right), fh / (b.h + 1 + below + r.below));
        if (sc > best) { best = sc; extra = r; this.legendSide = side; }
      }
    }
    const scale = Math.min(fw / (b.w + 1 + extra.right), fh / (b.h + 1 + below + extra.below));
    this.cam = { scale, x: -(fw / scale - b.w - extra.right) / 2 - room.left / scale, y: -(fh / scale - b.h - below - extra.below) / 2 - room.top / scale };
  }

  toWorld(sx: number, sy: number): Point { return { x: sx / this.cam.scale + this.cam.x, y: sy / this.cam.scale + this.cam.y }; }
  toScreen(p: Point): Point { return { x: (p.x - this.cam.x) * this.cam.scale, y: (p.y - this.cam.y) * this.cam.scale }; }

  /** Map legend: the entry under a point on the screen, if the legend is shown. */
  legendAt(sx: number, sy: number): LegendEntry | null {
    const v = this.view;
    if (!v || !this.legendCache || !mapLookOn('mapLegend', v.seed)) return null;
    return legendEntryAt(this.legendCache.sites, this.toWorld(sx, sy));
  }

  tileAt(sx: number, sy: number): number | null {
    if (!this.grid) return null;
    const w = this.toWorld(sx, sy);
    let best: number | null = null, bd = 1e9;
    for (let i = 0; i < this.grid.size; i++) {
      const c = this.grid.center(i);
      const d = (c.x - w.x) ** 2 + (c.y - w.y) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    if (best === null) return null;
    return pointInPoly(w, this.grid.polygon(best)) || bd < 0.5 ? best : null;
  }

  zoomAt(sx: number, sy: number, factor: number) {
    const before = this.toWorld(sx, sy);
    this.cam.scale = Math.max(12, Math.min(160, this.cam.scale * factor));
    const after = this.toWorld(sx, sy);
    this.cam.x += before.x - after.x;
    this.cam.y += before.y - after.y;
  }

  pan(dx: number, dy: number) { this.cam.x -= dx / this.cam.scale; this.cam.y -= dy / this.cam.scale; }

  /** Two worlds: which world the view is over, and a jump to the other one (same spot, same zoom). */
  viewPlane(): number {
    if (!this.grid || this.grid.planes < 2) return 0;
    const w = this.canvas.width / this.dpr;
    return this.cam.x + w / 2 / this.cam.scale > this.grid.dx() - 1.5 ? 1 : 0;
  }
  otherWorld() {
    if (!this.grid || this.grid.planes < 2) return;
    this.cam.x += (this.viewPlane() ? -1 : 1) * this.grid.dx();
  }

  /** Minimap: put a point of the world in the middle of the screen. */
  lookAt(p: Point) {
    const w = this.canvas.width / this.dpr, h = this.canvas.height / this.dpr;
    this.cam.x = p.x - w / 2 / this.cam.scale;
    this.cam.y = p.y - h / 2 / this.cam.scale;
  }
  /** The part of the world on screen, in world units. */
  onScreen(): { x: number; y: number; w: number; h: number } {
    return { x: this.cam.x, y: this.cam.y, w: this.canvas.width / this.dpr / this.cam.scale, h: this.canvas.height / this.dpr / this.cam.scale };
  }

  centerOn(tile: number) {
    if (!this.grid) return;
    const c = this.grid.center(tile);
    const w = this.canvas.width / this.dpr, h = this.canvas.height / this.dpr;
    this.cam.x = c.x - w / 2 / this.cam.scale;
    this.cam.y = c.y - h / 2 / this.cam.scale;
  }

  // ------------------------------------------------------------ terrain layer

  private buildTerrainLayer() {
    const v = this.view!, g = this.grid!;
    const key = v.terrain.map(t => (t ? t[0] : '_')).join('') + '|' + v.visible.map(b => (b ? 1 : 0)).join('') + v.me + '|' + v.deposits.map(d => d ?? '').join(',') + '|' + v.foodDeposits.map(f => (f ? (f <= 5 ? 1 : 2) : 0)).join('') + '|' + (v.mapResources?.map(r => `${r.id}:${r.tiles.join(',')}`).join(';') ?? '') + '|' + this.fogStyle + '|' + this.mapStyle + (this.looks('blend', v) ? '|blend' : '') + (mapLookOn('inkedPieces', v.seed) ? '|pieces' : '')
      + (placementLook(this.cityPlacement, v.seed) ? '|towns:' + v.cities.map(c => c.tile).join(',') : '') + (mistOn() ? '|mist' : '') + (mapLookOn('mapLight', v.seed) ? '|light' : '');
    if (key === this.layerKey && this.terrainLayer) return;
    this.layerKey = key;
    const b = g.bounds();
    const S = this.LAYER_SCALE;
    const c = this.terrainLayer ?? document.createElement('canvas');
    c.width = Math.ceil((b.w + 0.5) * S); c.height = Math.ceil((b.h + 0.5) * S);
    const ctx = c.getContext('2d', CANVAS_OPTS)!;
    ctx.clearRect(0, 0, c.width, c.height);
    const ts = g.tileScale() * S;
    const sketch = fogLook(this.fogStyle, v.seed) === 'sketch';
    // Sketch: how far each unknown tile lies from explored land; the drawing trails off away from it
    const reach = sketch ? frontierDistance(g, i => !!v.terrain[i]) : null;
    const inked = mapLook(this.mapStyle, v.seed) === 'inked';
    const townTiles = new Set(placementLook(this.cityPlacement, v.seed) ? v.cities.map(c => c.tile) : []);
    // Terrain blending: soft bands of each neighbour's colour (over the fills, under the glyphs)
    const blend = this.looks('blend', v);
    const fillOf = (i: number) => (v.land?.[i] && LAND_FILL[v.land[i]!]) || TERRAIN_FILL[v.terrain[i]!];
    const blendIn = () => blendTerrain(ctx, g, v, S, (i, k) => this.edgeNeighbor(i, k), fillOf, inked ? 0.6 : 1);
    const pieces = mapLookOn('inkedPieces', v.seed);
    // Inked: every known tile's wash, the water's ruling and the inked edges and coastlines, before the glyphs
    if (inked) inkedBase(ctx, g, v, S, blend ? blendIn : undefined);
    else if (blend) {
      // Classic with blending: every known tile's fill first (the same rough outline as below), then the bands
      for (let i = 0; i < g.size; i++) {
        if (!v.terrain[i]) continue;
        roughPolygon(ctx, g.polygon(i).map(p => ({ x: p.x * S, y: p.y * S })), seeded(i * 31 + v.seed), S * 0.035);
        ctx.fillStyle = fillOf(i); ctx.globalAlpha = 0.95; ctx.fill(); ctx.globalAlpha = 1;
      }
      blendIn();
      inkCoasts(ctx, g, v, S, (i, k) => this.edgeNeighbor(i, k));
    }
    const onTile = new Map<number, MapResourceId>();
    for (const r of v.mapResources ?? []) for (const t of r.tiles) onTile.set(t, r.id as MapResourceId);
    for (let i = 0; i < g.size; i++) {
      const t = v.terrain[i];
      const poly = g.polygon(i).map(p => ({ x: p.x * S, y: p.y * S }));
      const rng = seeded(i * 31 + v.seed);
      if (!t && sketch) {
        // never seen (Sketch): bare parchment with the artist's faint pencil construction lines
        sketchBlank(ctx, poly, rng, S, Math.max(0, 1 - (reach![i] - 1) / 4));
        continue;
      }
      if (!t) {
        // never seen: a dark, cross-hatched blank on the chart
        roughPolygon(ctx, poly, rng, 0);
        ctx.fillStyle = 'rgba(70, 52, 32, 0.30)'; ctx.fill();
        hatch(ctx, poly, S * 0.11, 'rgba(60, 42, 24, 0.28)', true);
        ctx.setLineDash([2, 5]);
        roughPolygon(ctx, poly, rng, 0);
        ctx.strokeStyle = SEPIA; ctx.globalAlpha = 0.5; ctx.lineWidth = 0.8; ctx.stroke();
        ctx.setLineDash([]); ctx.globalAlpha = 1;
        continue;
      }
      if (inked) roughPolygon(ctx, poly, rng, S * 0.035); // keeps the tile's random draws in step with Classic
      else if (blend) {
        // filled above; only a faint outline, so lands run into each other
        roughPolygon(ctx, poly, rng, S * 0.035);
        ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.globalAlpha = 0.18; ctx.stroke(); ctx.globalAlpha = 1;
      } else {
        roughPolygon(ctx, poly, rng, S * 0.035);
        ctx.fillStyle = (v.land?.[i] && LAND_FILL[v.land[i]!]) || TERRAIN_FILL[t]; ctx.globalAlpha = 0.95; ctx.fill(); ctx.globalAlpha = 1;
        ctx.strokeStyle = INK; ctx.lineWidth = 1.1; ctx.stroke();
      }
      const cc = g.center(i);
      // Blended cities draw their tile's terrain round themselves, so their tile has no glyph of its own
      if (!townTiles.has(i)) (inked ? drawInkedGlyph : drawTerrainGlyph)(ctx, t, { x: cc.x * S, y: cc.y * S }, ts, rng);
      const dep = v.deposits[i];
      if (dep && v.resources[dep]) {
        // a discovered deposit: small emblem toward the tile's upper corner, clear of the terrain glyph
        const corner = poly.reduce((best, q) => (q.y - q.x * 0.3 < best.y - best.x * 0.3 ? q : best), poly[0]);
        const k = g.shape === 'tri' ? 0.5 : 0.45;
        const at = { x: cc.x * S + (corner.x - cc.x * S) * k + S * 0.06, y: cc.y * S + (corner.y - cc.y * S) * k + S * 0.04 };
        drawResource(ctx, at, ts * 0.16, v.resources[dep].glyph);
      }
      const fd = v.foodDeposits[i];
      if (fd > 0) {
        // a Food deposit: a sheaf (a fish in water) toward the opposite (lower) corner; red rim when nearly spent
        const corner = poly.reduce((best, q) => (q.y + q.x * 0.3 > best.y + best.x * 0.3 ? q : best), poly[0]);
        const k = g.shape === 'tri' ? 0.5 : 0.45;
        const at = { x: cc.x * S + (corner.x - cc.x * S) * k - S * 0.06, y: cc.y * S + (corner.y - cc.y * S) * k - S * 0.04 };
        if (!pieces) drawFood(ctx, at, ts * 0.15, fd <= 5, t === 'water'); // Inked pieces: drawn each frame instead, crisp at any zoom
      }
      const mr = onTile.get(i);
      if (mr) {
        // a map resource (stone, an altar): a small mark toward the lower-left corner, clear of the deposit and the Food sheaf
        const corner = poly.reduce((best, q) => (q.y - q.x > best.y - best.x ? q : best), poly[0]);
        const k = g.shape === 'tri' ? 0.5 : 0.45;
        const at = { x: cc.x * S + (corner.x - cc.x * S) * k + S * 0.06, y: cc.y * S + (corner.y - cc.y * S) * k - S * 0.04 };
        if (!pieces) drawMapResource(ctx, at, ts * 0.19, mr);
      }
      if (g.plane(i) > 0) {
        // the second world: a violet cast over its land and water
        roughPolygon(ctx, poly, seeded(i + 7), 0);
        ctx.fillStyle = 'rgba(88, 52, 120, 0.16)'; ctx.fill();
      }
      if (g.portalOf(i) !== undefined) {
        // a portal: a ringed swirl
        ctx.save();
        ctx.strokeStyle = '#5b2f86'; ctx.lineWidth = S * 0.06;
        for (const r of [0.42, 0.28, 0.14]) { ctx.beginPath(); ctx.arc(cc.x * S, cc.y * S, ts * r, 0.3, Math.PI * 2 - 0.3); ctx.stroke(); }
        ctx.restore();
      }
      if (!v.visible[i] && sketch) {
        // remembered (Sketch): the colour fades back toward the paper, under loose pencil shading
        sketchFaded(ctx, poly, seeded(i * 17 + v.seed), S);
      } else if (!v.visible[i]) {
        // remembered but not currently seen: a grey-sepia veil with diagonal hatching
        roughPolygon(ctx, poly, seeded(i), 0);
        ctx.fillStyle = 'rgba(95, 80, 62, 0.42)'; ctx.fill();
        hatch(ctx, poly, S * 0.14, 'rgba(50, 38, 24, 0.30)', false);
      }
    }
    // octagon maps: fill the small gaps once all four tiles around them are known
    for (const gap of inked ? [] : g.gaps()) {
      const ts4 = gap.tiles.map(t => v.terrain[t]);
      if (ts4.some(t => !t)) continue;
      const water = ts4.filter(t => t === 'water').length;
      const fill = water >= 2 ? 'water' : ts4.find(t => t !== 'water')!;
      ctx.beginPath(); polyPath(ctx, gap.poly.map(p => ({ x: p.x * S, y: p.y * S })));
      ctx.fillStyle = TERRAIN_FILL[fill!]; ctx.globalAlpha = 0.8; ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.stroke();
    }
    // Two worlds: the second world's name over it
    if (g.planes > 1) {
      const pb = g.planeBounds();
      ctx.save();
      ctx.font = `italic ${Math.round(S * 0.9)}px Georgia, serif`; ctx.fillStyle = '#5b2f86'; ctx.globalAlpha = 0.6; ctx.textAlign = 'center';
      ctx.fillText('The Otherworld', (g.dx() + pb.w / 2) * S, S * 0.55);
      ctx.fillText('The Known World', (pb.w / 2) * S, S * 0.55);
      ctx.restore();
    }
    // Terra incognita label over the biggest unexplored area (of the first world)
    const unknown = [...Array(g.cells).keys()].filter(i => !v.terrain[i]);
    if (unknown.length > g.cells * 0.15) {
      // place the label on the unknown tile farthest from anything explored
      const known = [...Array(g.cells).keys()].filter(i => v.terrain[i]);
      let best = unknown[0], bd = -1;
      for (const i of unknown) { const d = Math.min(...known.map(k => g.distance(i, k))); if (d > bd) { bd = d; best = i; } }
      const bc = g.center(best);
      const cx = bc.x * S, cy = bc.y * S;
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(-0.25);
      ctx.font = `italic ${Math.round(S * 0.7)}px Georgia, serif`;
      ctx.fillStyle = SEPIA; ctx.globalAlpha = 0.55; ctx.textAlign = 'center';
      ctx.fillText('Terra Incognita', 0, 0);
      ctx.restore();
    }
    // Map lighting: the grain of the paper the tiles are painted on
    if (mapLookOn('mapLight', v.seed)) grainLayer(ctx, c.width, c.height, S, v.seed);
    this.terrainLayer = c;
  }

  /** The city whose land is highlighted: the selected city, or the one under the mouse. */
  private highlightCity(): number | null {
    const v = this.view!;
    if (this.selectedCity !== null) return this.selectedCity;
    if (this.hoverTile !== null) { const c = v.cities.find(x => x.tile === this.hoverTile); if (c) return c.id; }
    return null;
  }

  /** Owner-colored wash on every claimed tile; strong borders around each city's land. Cached. */
  private buildTerritoryLayer() {
    const v = this.view!, g = this.grid!;
    const cityOwner = new Map(v.cities.map(c => [c.id, c.owner]));
    const inked = cityLook(this.cityStyle, v.seed) === 'inked';
    const key = v.owner.join(',') + '|' + v.cities.map(c => `${c.id}:${c.owner}`).join(',') + (inked ? '|inked' : '');
    if (key === this.territoryKey && this.territoryLayer) return;
    this.territoryKey = key;
    const b = g.bounds();
    const S = this.LAYER_SCALE;
    const c = this.territoryLayer ?? document.createElement('canvas');
    c.width = Math.ceil((b.w + 0.5) * S); c.height = Math.ceil((b.h + 0.5) * S);
    const ctx = c.getContext('2d', CANVAS_OPTS)!;
    ctx.clearRect(0, 0, c.width, c.height);
    if (inked) { paintBorders(ctx, g, v, S, (i, k) => this.edgeNeighbor(i, k)); this.territoryLayer = c; return; }
    const sc = (p: Point) => ({ x: p.x * S, y: p.y * S });
    // wash
    for (let i = 0; i < g.size; i++) {
      const cid = v.owner[i];
      const owner = cityOwner.get(cid);
      if (owner === undefined) continue;
      ctx.beginPath(); polyPath(ctx, g.polygon(i).map(sc));
      ctx.fillStyle = v.players[owner].color; ctx.globalAlpha = 0.2; ctx.fill();
    }
    for (const gap of g.gaps()) {
      const owners = gap.tiles.map(t => cityOwner.get(v.owner[t]));
      if (owners[0] === undefined || owners.some(o => o !== owners[0])) continue;
      ctx.beginPath(); polyPath(ctx, gap.poly.map(sc));
      ctx.fillStyle = v.players[owners[0]].color; ctx.globalAlpha = 0.2; ctx.fill();
    }
    ctx.globalAlpha = 1;
    // edges
    for (let i = 0; i < g.size; i++) {
      const cid = v.owner[i];
      const owner = cityOwner.get(cid);
      if (owner === undefined) continue;
      const poly = g.polygon(i).map(sc);
      const ctr = sc(g.center(i));
      for (let k = 0; k < poly.length; k++) {
        const nb = this.edgeNeighbor(i, k);
        const nbCity = nb === undefined ? -1 : v.owner[nb];
        if (nbCity === cid) continue;
        const nbOwner = cityOwner.get(nbCity);
        const a = poly[k], bb = poly[(k + 1) % poly.length];
        ctx.beginPath();
        if (nbOwner === owner) {
          // two cities of the same realm: a thin dashed seam (drawn once, from the lower id)
          if (nbCity < cid) continue;
          ctx.setLineDash([S * 0.09, S * 0.07]); ctx.lineWidth = S * 0.035; ctx.strokeStyle = v.players[owner].color; ctx.globalAlpha = 0.85;
          ctx.moveTo(a.x, a.y); ctx.lineTo(bb.x, bb.y); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
          continue;
        }
        // outer edge of this city's land: a strong line, nudged inward so neighbors' lines sit side by side
        const ins = 0.07;
        ctx.lineWidth = S * 0.085; ctx.strokeStyle = v.players[owner].color; ctx.lineCap = 'round';
        ctx.moveTo(a.x + (ctr.x - a.x) * ins, a.y + (ctr.y - a.y) * ins);
        ctx.lineTo(bb.x + (ctr.x - bb.x) * ins, bb.y + (ctr.y - bb.y) * ins);
        ctx.stroke();
      }
    }
    this.territoryLayer = c;
  }

  // ------------------------------------------------------------ frame

  draw(now: number) {
    const ctx = this.ctx;
    const W = this.canvas.width, H = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.paper && this.paperMist !== mistOn()) { this.paperMist = mistOn(); this.paper = makePaper(this.paper.width, this.paper.height, this.paperMist); }
    if (this.paper) ctx.drawImage(this.paper, 0, 0, W, H); else { ctx.fillStyle = '#eadcb8'; ctx.fillRect(0, 0, W, H); }
    if (!this.view || !this.grid) return;
    this.buildTerrainLayer();
    const s = this.cam.scale * this.dpr;
    ctx.setTransform(s, 0, 0, s, -this.cam.x * s, -this.cam.y * s);
    const S = this.LAYER_SCALE;
    ctx.drawImage(this.terrainLayer!, 0, 0, this.terrainLayer!.width / S, this.terrainLayer!.height / S);

    const v = this.view, g = this.grid;
    // Seasonal map: the season's colours over the land, the last season's fading out after it turns
    if (mapLookOn('seasonalMap', v.seed)) this.drawSeason(now);
    const unitScale = g.tileScale();
    // world units → px: lineWidth in world units
    const px = 1 / this.cam.scale;
    const lively = this.lively(v);
    const tokens = mapLookOn('unitTokens', v.seed);
    // Ink splatter: blots and doodles on the empty parchment (around the map, and on far unknown land)
    if (mapLookOn('inkSplatter', v.seed)) {
      const key = `${v.seed}|${g.size}|` + v.terrain.map(t => (t ? 1 : 0)).join('');
      if (this.splatterCache?.key !== key) this.splatterCache = { key, sites: splatterSites(g, v) };
      drawSplatter(ctx, this.splatterCache.sites, v, px, this.viewRect());
    }

    // Zoom detail: zoomed out, a clean atlas over the drawn tiles; zoomed in, pencil work on them
    if (mapLookOn('zoomDetail', v.seed)) {
      const atlas = atlasAmount(this.cam.scale);
      if (atlas > 0) {
        if (this.atlasKey !== this.layerKey || !this.atlasLayer) {
          this.atlasLayer ??= document.createElement('canvas');
          buildAtlas(this.atlasLayer, g, v, S, (i, k) => this.edgeNeighbor(i, k), fogLook(this.fogStyle, v.seed) === 'sketch');
          this.atlasKey = this.layerKey;
        }
        ctx.globalAlpha = atlas; ctx.drawImage(this.atlasLayer, 0, 0, this.atlasLayer.width / S, this.atlasLayer.height / S); ctx.globalAlpha = 1;
      }
      const sk = sketchAmount(this.cam.scale);
      if (sk > 0) drawPencilDetail(ctx, g, v, { x0: this.cam.x, y0: this.cam.y, x1: this.cam.x + W / s, y1: this.cam.y + H / s }, px, sk);
    }
    // Inked pieces: altars, stone and Food as small drawings, drawn each frame so they stay crisp when zoomed in
    if (mapLookOn('inkedPieces', v.seed)) this.drawInkedPieces({ x0: this.cam.x, y0: this.cam.y, x1: this.cam.x + W / s, y1: this.cam.y + H / s });

    // territory: a cached wash and borders, plus a highlight for the selected/hovered city
    this.buildTerritoryLayer();
    if (this.territoryLayer) ctx.drawImage(this.territoryLayer, 0, 0, this.territoryLayer.width / S, this.territoryLayer.height / S);
    if (this.claims.length) {
      this.claims = this.claims.filter(c => now - c.start < CLAIM_MS);
      for (const c of this.claims) drawClaim(ctx, g.polygon(c.tile), g.center(c.tile), c, now, px);
    }
    // Living borders: a ripple along a border that just changed
    if (this.ripples.length) {
      this.ripples = this.ripples.filter(r => now - r.start < RIPPLE_MS && v.cities.some(c => c.id === r.city));
      for (const r of this.ripples) drawRipple(ctx, borderEdges(g, v, r.city, (i, k) => this.edgeNeighbor(i, k)), r, now, px, unitScale, !lively);
    }
    // map surface looks on the ground: school marks, worn roads and battle scars, then the light of the turn
    this.drawSurface(now, px, unitScale);
    // Watercolour fog: newly explored land, still under the paper, bleeding in
    if (this.washes.length) {
      this.washes = this.washes.filter(w => now - w.start < w.dur);
      drawWashes(ctx, g, v, this.washes, now, px, this.viewRect(), i => WASH_RIM[v.terrain[i] ?? 'plains'] ?? WASH_RIM.plains, mistOn());
    }
    // Map frame: the border, sea serpents, the compass rose and the cartouche, under the cities and units
    if (mapLookOn('mapFrame', v.seed)) {
      const key = v.terrain.map(t => (t ? t[0] : '_')).join('') + '|' + v.cities.map(c => c.tile).join(',');
      if (this.frameCache?.key !== key) this.frameCache = { key, sites: frameSites(g, v) };
      const f = this.frameCache.sites;
      drawBorder(ctx, f, px); drawSerpents(ctx, f, v); drawRose(ctx, f, px); drawCartouche(ctx, f, v.turn, px);
    }
    // Map legend: the key to the terrain and resource marks, outside the tiles
    if (mapLookOn('mapLegend', v.seed)) {
      const key = this.legendSide + '|' + (mapLookOn('mapFrame', v.seed) ? 1 : 0) + '|' + legendEntries(v).map(e => e.label).join(',');
      if (this.legendCache?.key !== key) this.legendCache = { key, sites: legendSites(g, v, this.legendSide, mapLookOn('mapFrame', v.seed) ? FRAME_BOTTOM : 0) };
      drawLegend(ctx, this.legendCache.sites, px, mapLook(this.mapStyle, v.seed) === 'inked', mapLookOn('inkedPieces', v.seed));
    }
    const hl = this.highlightCity();
    if (hl !== null) {
      const c = v.cities.find(x => x.id === hl);
      if (c) {
        const col = v.players[c.owner].color;
        ctx.save();
        ctx.globalAlpha = 0.22; ctx.fillStyle = col;
        for (let i = 0; i < g.size; i++) if (v.owner[i] === hl) { ctx.beginPath(); polyPath(ctx, g.polygon(i)); ctx.fill(); }
        ctx.globalAlpha = 0.95; ctx.strokeStyle = col; ctx.lineWidth = 3.4 * px; ctx.lineCap = 'round';
        ctx.shadowColor = col; ctx.shadowBlur = 8;
        for (let i = 0; i < g.size; i++) {
          if (v.owner[i] !== hl) continue;
          const poly = g.polygon(i);
          for (let k = 0; k < poly.length; k++) {
            const nb = this.edgeNeighbor(i, k);
            if (nb !== undefined && v.owner[nb] === hl) continue;
            const a = poly[k], b = poly[(k + 1) % poly.length];
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
        }
        ctx.restore();
      }
    }

    // reachable tiles + hover
    if (this.reachable.size && !this.photo) {
      ctx.fillStyle = 'rgba(140, 43, 30, 0.10)';
      for (const t of this.reachable) { ctx.beginPath(); polyPath(ctx, g.polygon(t)); ctx.fill(); }
    }
    if (this.sites.size && !this.photo) {
      ctx.save();
      ctx.fillStyle = 'rgba(176, 132, 40, 0.30)'; ctx.strokeStyle = '#8a6420'; ctx.lineWidth = 2.4 * px; ctx.setLineDash([5 * px, 3 * px]);
      for (const t of this.sites) { ctx.beginPath(); polyPath(ctx, g.polygon(t)); ctx.fill(); ctx.stroke(); }
      ctx.restore();
    }
    // Quill cursor: a quill over the map, and the tile under it traced in pencil
    const quill = mapLookOn('quill', v.seed);
    const cursor = quill ? QUILL_CURSOR : '';
    if (this.canvas.style.cursor !== cursor) this.canvas.style.cursor = cursor;
    if (this.photo) this.hoverTile = null;
    if (this.hoverTile !== this.traced?.tile) this.traced = this.hoverTile === null ? null : { tile: this.hoverTile, since: now };
    if (this.hoverTile !== null && quill) {
      drawPencilTrace(ctx, g.polygon(this.hoverTile), this.hoverTile, this.traced!.since, now, px, !!this.stillMotion?.matches);
    } else if (this.hoverTile !== null) {
      ctx.beginPath(); polyPath(ctx, g.polygon(this.hoverTile));
      ctx.strokeStyle = INK; ctx.lineWidth = 2 * px; ctx.globalAlpha = 0.5; ctx.stroke(); ctx.globalAlpha = 1;
    }

    // the centre to hold (Hold the centre victory)
    if (v.centreTile !== undefined) {
      const c = g.center(v.centreTile);
      ctx.beginPath(); polyPath(ctx, g.polygon(v.centreTile));
      ctx.fillStyle = 'rgba(176, 132, 40, 0.22)'; ctx.fill();
      ctx.strokeStyle = '#8a6420'; ctx.lineWidth = 2.4 * px; ctx.setLineDash([4 * px, 3 * px]); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = `${38 * px}px Georgia, serif`; ctx.fillStyle = "#8a6420"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('✦', c.x, c.y); ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    }

    // ruins: a broken arch on tiles not yet searched (Inked districts and ruins: drawn as an overgrown arch)
    const inkedQuarters = mapLookOn('inkedDistricts', v.seed);
    if (v.ruins?.length && inkedQuarters) {
      for (const t of v.ruins) drawRuin(ctx, g.center(t), unitScale * 0.36, t);
    } else if (v.ruins?.length) {
      ctx.save();
      ctx.font = `bold ${unitScale * 0.62}px Georgia, serif`; ctx.fillStyle = '#5a3a1c'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const t of v.ruins) { const c = g.center(t); ctx.fillText('Ω', c.x, c.y); }
      ctx.restore();
    }

    // natural wonders: a ringed landmark star, and the name beneath it
    if (v.naturalWonders?.length) {
      ctx.save();
      for (const w of v.naturalWonders) {
        const c = g.center(w.tile);
        ctx.beginPath(); polyPath(ctx, g.polygon(w.tile));
        ctx.fillStyle = 'rgba(70, 120, 110, 0.28)'; ctx.fill();
        ctx.strokeStyle = '#2f6a5e'; ctx.lineWidth = 2.2 * px; ctx.stroke();
        ctx.font = `bold ${unitScale * 0.7}px Georgia, serif`; ctx.fillStyle = '#1f5248'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('✺', c.x, c.y - unitScale * 0.08);
        ctx.font = `italic ${unitScale * 0.2}px Georgia, serif`;
        ctx.fillText(w.name.replace(/^The /, ''), c.x, c.y + unitScale * 0.42);
      }
      ctx.restore();
    }

    // roads and railroads: a line from each to every road (or city) next to it
    if (v.roads?.length) {
      const lvl = new Map(v.roads.map(r => [r.tile, r.level])), isRoad = new Set(v.roads.map(r => r.tile));
      for (const c of v.cities) if (!lvl.has(c.tile)) lvl.set(c.tile, 1);
      ctx.save(); ctx.lineCap = 'round';
      for (const r of v.roads) {
        const a = g.center(r.tile);
        const ends = g.neighbors(r.tile).filter(n => lvl.has(n) && (n > r.tile || !isRoad.has(n)));
        if (!ends.length) { ctx.beginPath(); ctx.arc(a.x, a.y, 2.5 * px, 0, Math.PI * 2); ctx.fillStyle = '#7a5a35'; ctx.fill(); }
        for (const n of ends) {
          const b = g.center(n), rail = r.level >= 2 && (lvl.get(n) ?? 0) >= 2;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = rail ? '#3a3028' : '#8a6a42'; ctx.lineWidth = (rail ? 3.2 : 2.4) * px; ctx.setLineDash(rail ? [2 * px, 3 * px] : []); ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Wonders on tiles: a star on the wonder's tile, in the owner's colour
    if (v.wonderTiles) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const w of v.wonderTiles) {
        const c = g.center(w.tile);
        ctx.font = `bold ${unitScale * 0.55}px Georgia, serif`; ctx.fillStyle = w.owner >= 0 ? v.players[w.owner].color : '#6b4a2b';
        ctx.fillText('★', c.x, c.y);
      }
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    }
    // districts: a small square mark in the lower left of the tile, in the owner's colour
    // (Inked districts and ruins: a small drawn quarter over the tile instead)
    if (v.districts && inkedQuarters) {
      for (const d of v.districts.tiles) {
        const c = g.center(d.tile);
        drawDistrict(ctx, d.kind, { x: c.x, y: c.y + unitScale * 0.06 }, unitScale * 0.38, d.owner >= 0 ? v.players[d.owner].color : '#6b4a2b', d.tile);
      }
    } else if (v.districts) {
      const r = 0.36 * unitScale;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const d of v.districts.tiles) {
        const c = g.center(d.tile);
        const x = c.x - unitScale * 0.3, y = c.y + unitScale * 0.28, h = r * 0.62;
        const col = d.owner >= 0 ? v.players[d.owner].color : '#6b4a2b';
        ctx.fillStyle = '#faf3e0'; ctx.fillRect(x - h, y - h, h * 2, h * 2);
        ctx.lineWidth = 1.8 * px; ctx.strokeStyle = col; ctx.strokeRect(x - h, y - h, h * 2, h * 2);
        ctx.font = `${r * 0.8}px Georgia, serif`; ctx.fillStyle = col;
        ctx.fillText(DISTRICT_MARK[d.kind] ?? '▣', x, y + r * 0.04);
      }
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    }

    // Named lands: the names of the ranges, forests and seas you know, lettered over the land (a look only)
    if (mapLookOn('namedLands', v.seed)) drawLandNames(ctx, this.namedLands(), unitScale, px, this.viewRect(), mapLook(this.mapStyle, v.seed) === 'inked');
    // Living water: glints on the sea and surf on the shores, under the cities and units (a look only)
    if (mapLookOn('livingWater', v.seed)) this.drawLivingWater(now, px, unitScale, !lively);
    // Caravan routes: the trade routes as dotted lines, a caravan or ship on each (a look only; none without Trade routes)
    if (v.tradeWays?.length && mapLookOn('caravans', v.seed)) this.drawCaravanRoutes(now, px, unitScale, !lively);
    // Ship wakes: foam behind ships that just moved, under the ships (a look only)
    if (this.wakes.length) {
      this.wakes = this.wakes.filter(w => now < wakeEnd(w));
      const seen = (t: number) => !!v.visible[t] && v.terrain[t] === 'water', still = !!this.stillMotion?.matches || !lively;
      for (const w of this.wakes) drawWake(ctx, w, now, 0.36 * unitScale, px, seen, still, mapLook(this.mapStyle, v.seed) === 'inked');
    }
    // Island rising: an island that was a sea turtle keeps its head and flippers at the shore (not while it is still rising)
    if (this.remains && mapLookOn('islandRising', v.seed)) for (const m of this.remains.mem.islands) if (v.terrain[m.tile] && !this.scenes.some(sc => sc.kind === 'island' && sc.tile === m.tile)) drawIslandShape(ctx, g, m, px);
    // cities (Water reflections: their mirror image in the sea below first)
    const inkedTowns = cityLook(this.cityStyle, v.seed) === 'inked';
    if (this.looks('reflections', v)) this.drawReflections(now, px, unitScale, inkedTowns);
    const light = mapLookOn('mapLight', v.seed), inks = mapLookOn('realmInks', v.seed);
    if (light) for (const c of v.cities) { const p = g.center(c.tile); softShadow(ctx, p.x + unitScale * 0.07, p.y + unitScale * 0.14, unitScale * 0.5, unitScale * 0.3); }
    // Animated banners: each city's banner ripples in its own time (still with Animations off or reduce motion)
    const waving = inks && lively && mapLookOn('bannerWave', v.seed);
    // Siege camps: tents, campfires and siege lines around a besieged city, under the city
    if (mapLookOn('siegeCamps', v.seed)) drawSiegeCamps(ctx, g, v, siegeSites(g, v), now, px, !lively, this.viewRect(), mapLook(this.mapStyle, v.seed) === 'inked');
    // Golden ages and hard times: a gilt glow under your cities in a golden age
    const fortunes = mapLookOn('cityFortunes', v.seed) ? v.cities.map(c => fortuneOf(v, c)) : null;
    if (fortunes) v.cities.forEach((c, i) => { if (fortunes[i] === 'golden') drawGoldenGlow(ctx, g, c, now, !lively); });
    const walls = mapLookOn('schoolWalls', v.seed);
    for (const c of v.cities) {
      // School walls: the city's school buildings dressed over its drawing (the label is drawn again over them)
      const dress = walls ? this.dressOf(v, c) : null;
      this.drawCity(c, v.players[c.owner].color, unitScale, px, c.id === this.selectedCity, inkedTowns, inks ? this.armsFor(v, c.owner) : undefined, waving ? now / 1000 * 2.4 + c.id * 1.7 : undefined, dress && dressed(dress) ? dress : undefined, now, !lively);
    }
    // Golden ages and hard times: bunting over golden cities; grey and thin smoke over cities in hard times
    if (fortunes) v.cities.forEach((c, i) => { if (fortunes[i] === 'golden') drawBunting(ctx, g, c, now, px, !lively); else if (fortunes[i] === 'hard') drawHardTimes(ctx, g, c, now, px, !lively); });
    // Building scaffolds: scaffolding and a crane beside your cities while they build
    if (mapLookOn('scaffolds', v.seed)) for (const c of v.cities) { const d = scaffoldOf(c); if (d !== null) drawScaffold(ctx, g, c, d, now, px, !lively, inkedTowns); }
    // City lights: lanterns on evening and night turns
    if (mapLookOn('cityLights', v.seed)) drawCityLights(ctx, g, v, lightsAt(v.turn, v.season?.name), now, px, !lively, this.viewRect());
    // Wonder illustrations: a gilt mark on every city (and tile) that holds a wonder
    if (lookOn('wonderArt', v)) drawWonderMarks(ctx, g, v, unitScale, px);

    // Wildlife: deer in the woods and meadows and the odd whale at sea, in sight (a look only)
    if (mapLookOn('wildlife', v.seed)) this.drawWildlife(now, px, unitScale, !lively);
    // ambient life: birds, waves and smoke on tiles in sight (a look only)
    if (ambientLook(this.ambientStyle, v.seed)) this.drawAmbientLife(now, px, unitScale);
    // weather: rain, snow and mist drifting over land in sight (a look only)
    if (this.looks('weather', v)) this.drawWeatherFronts(now, px, unitScale);

    // route preview: the whole way to a destination, a ring and the turn number where each turn's march ends
    if (this.preview && this.preview.path.length) {
      const pv = this.preview, u = v.units.find(x => x.id === pv.unit);
      if (u) {
        const col = v.players[u.owner].color;
        const pts = [g.center(u.tile), ...pv.path.map(t => g.center(t))];
        ctx.save();
        ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
        ctx.strokeStyle = col; ctx.globalAlpha = pv.firm ? 0.35 : 0.6; ctx.lineWidth = 3.4 * px; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.setLineDash([7 * px, 5 * px]); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
        const stops = turnStops(pv.path.length, pv.perTurn, pv.first), turns = stops.length;
        ctx.font = `bold ${11 * px}px Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        for (let n = 1; n <= turns; n++) {
          // a unit out of moves goes nowhere this turn: no ring for it
          if (stops[n - 1] === 0) continue;
          const i = stops[n - 1] - 1;
          const c = pts[i + 1], rr = 7.5 * px;
          ctx.beginPath(); ctx.arc(c.x, c.y, rr, 0, Math.PI * 2);
          ctx.fillStyle = '#f4ecd8'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1.8 * px; ctx.stroke();
          ctx.fillStyle = INK; ctx.fillText(String(n), c.x, c.y + 0.5 * px);
        }
        const end = pts[pts.length - 1], label = turns === 1 ? '1 turn' : `${turns} turns`;
        ctx.font = `${12 * px}px Georgia, serif`;
        const w = ctx.measureText(label).width + 10 * px, y = end.y - 18 * px;
        ctx.fillStyle = 'rgba(244, 236, 216, 0.92)'; ctx.strokeStyle = col; ctx.lineWidth = 1.2 * px;
        ctx.beginPath(); ctx.rect(end.x - w / 2, y - 8 * px, w, 16 * px); ctx.fill(); ctx.stroke();
        ctx.fillStyle = INK; ctx.fillText(label, end.x, y + 0.5 * px);
        ctx.restore();
      }
    }

    // Ranged attacks: targets in range ringed in red; planned shots as an arc with a crosshair
    if (this.targets.size || this.shots.length) {
      ctx.save();
      for (const t of this.targets) {
        const c = g.center(t);
        ctx.beginPath(); ctx.arc(c.x, c.y, 0.42 * unitScale, 0, Math.PI * 2);
        ctx.strokeStyle = '#8c2b1e'; ctx.lineWidth = 2.2 * px; ctx.setLineDash([4 * px, 3 * px]); ctx.stroke(); ctx.setLineDash([]);
      }
      for (const s of this.shots) {
        const a = g.center(s.from), b = g.center(s.to);
        const mx = (a.x + b.x) / 2 - (b.y - a.y) * 0.3, my = (a.y + b.y) / 2 + (b.x - a.x) * 0.3;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(mx, my, b.x, b.y);
        ctx.strokeStyle = '#8c2b1e'; ctx.lineWidth = 2.4 * px; ctx.setLineDash([2 * px, 4 * px]); ctx.stroke(); ctx.setLineDash([]);
        const r = 0.3 * unitScale;
        ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
        ctx.moveTo(b.x - r * 1.4, b.y); ctx.lineTo(b.x + r * 1.4, b.y); ctx.moveTo(b.x, b.y - r * 1.4); ctx.lineTo(b.x, b.y + r * 1.4);
        ctx.lineWidth = 2 * px; ctx.stroke();
      }
      ctx.restore();
    }

    // planned paths
    for (const [uid, path] of this.photo ? [] : this.plannedPaths) {
      const u = v.units.find(x => x.id === uid);
      if (!u || !path.length) continue;
      const pts = [g.center(u.tile), ...path.map(t => g.center(t))];
      const last = path[path.length - 1];
      const lastTer = v.terrain[last];
      const strike = u.domain !== 'amphibious' && lastTer !== null && (lastTer === 'water') !== (u.domain === 'water')
        && (v.units.some(x => x.tile === last && !x.mine && x.carriedBy === undefined) || v.cities.some(c => c.tile === last && !c.mine));
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let k = 1; k < pts.length - (strike ? 1 : 0); k++) ctx.lineTo(pts[k].x, pts[k].y);
      ctx.setLineDash([2 * px, 5 * px]); ctx.lineCap = 'round';
      ctx.strokeStyle = v.players[u.owner].color; ctx.lineWidth = 2.2 * px; ctx.stroke(); ctx.setLineDash([]);
      if (strike) {
        // a strike across the shore: a dotted arc, the unit doesn't move there
        const a0 = pts[pts.length - 2], b0 = pts[pts.length - 1];
        const mx = (a0.x + b0.x) / 2 - (b0.y - a0.y) * 0.45, my = (a0.y + b0.y) / 2 + (b0.x - a0.x) * 0.45;
        ctx.beginPath(); ctx.moveTo(a0.x, a0.y); ctx.quadraticCurveTo(mx, my, b0.x, b0.y);
        ctx.setLineDash([1 * px, 4 * px]); ctx.strokeStyle = '#8c2b1e'; ctx.lineWidth = 2.6 * px; ctx.stroke(); ctx.setLineDash([]);
        ctx.font = `${16 * px}px Georgia, serif`; ctx.fillStyle = '#8c2b1e'; ctx.textAlign = 'center'; ctx.fillText('✕', b0.x, b0.y + 5 * px); ctx.textAlign = 'start';
        continue;
      }
      const a = pts[pts.length - 2], b = pts[pts.length - 1];
      const ang = Math.atan2(b.y - a.y, b.x - a.x), L = 0.22;
      ctx.beginPath();
      ctx.moveTo(b.x - Math.cos(ang - 0.5) * L, b.y - Math.sin(ang - 0.5) * L); ctx.lineTo(b.x, b.y);
      ctx.lineTo(b.x - Math.cos(ang + 0.5) * L, b.y - Math.sin(ang + 0.5) * L);
      ctx.stroke();
    }

    // Animations On: dust where a hop lands, under the units
    if (this.puffs.length) {
      this.puffs = this.puffs.filter(p => !puffDone(p, now));
      for (const p of this.puffs) drawPuff(ctx, p, now, 0.36 * unitScale);
    }

    // Fitting deaths and Raising the dead: what fallen units left, and grave mounds, under the units (not on a city)
    if (this.remains && (mapLookOn('fittingDeaths', v.seed) || mapLookOn('raisedDead', v.seed))) {
      const cityTiles = new Set(v.cities.map(c => c.tile)), deaths = mapLookOn('fittingDeaths', v.seed), graves = mapLookOn('raisedDead', v.seed);
      for (const { r: rm, fade } of liveRemains(this.remains.mem, v.turn)) {
        if (cityTiles.has(rm.tile) || !v.terrain[rm.tile] || (rm.kind === 'grave' ? !graves : !deaths)) continue;
        const fell = this.falling.get(rm.tile), fresh = fell === undefined || !lively ? 1 : Math.min(1, (now - fell) / 1600);
        if (fresh >= 1) this.falling.delete(rm.tile);
        drawRemain(ctx, rm, g.center(rm.tile), 0.6 * unitScale, px, v.turn, fade, fresh);
      }
    }
    // Island rising, Raising the dead, Arrival from the sky: what happens on the ground
    if (this.scenes.length) {
      this.scenes = this.scenes.filter(sc => !sceneDone(sc, now));
      for (const sc of this.scenes) drawSceneGround(ctx, sc, now, 0.36 * unitScale, px);
    }
    // Blessings and curses: who a friendly aura covers (worked out once for each view)
    const marksOn = mapLookOn('blessingsCurses', v.seed);
    if (marksOn && this.blessCache?.view !== v) this.blessCache = { view: v, blessed: blessedUnits(g, v) };
    const living = mapLookOn('livingUnits', v.seed), stillNow = !lively || !!this.stillMotion?.matches;
    // units (Unit wear: battered when wounded, scarred by fights, striped as veterans)
    const wearOn = mapLookOn('unitWear', v.seed), wearMem = this.wear?.key === wearKey(v.seed, v.me) ? this.wear.mem : null;
    for (const u of v.units) {
      if (u.carriedBy !== undefined) continue; // drawn as a badge on its ship
      let at = g.center(u.tile);
      let lift = 0;
      const an = this.anims.get(u.id), wk = this.walks.get(u.id);
      if (wk) {
        const w = walkAt(wk, now);
        at = w.at; lift = w.lift;
        if (w.done) this.walks.delete(u.id);
      } else if (an) {
        const t = Math.min(1, (now - an.start) / an.dur);
        const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
        at = { x: an.from.x + (an.to.x - an.from.x) * e, y: an.from.y + (an.to.y - an.from.y) * e };
        if (t >= 1) this.anims.delete(u.id);
      }
      const type = v.unitTypes[u.type];
      if (!type) continue;
      const r = 0.36 * unitScale;
      const lg = this.lunges.get(u.id), sh = this.shakes.get(u.id);
      if (lg) { const o = lungeOffset(lg, at, now); at = { x: at.x + o.x, y: at.y + o.y }; if (now - lg.start >= LUNGE_MS) this.lunges.delete(u.id); }
      if (sh !== undefined) { const o = shakeOffset(sh, now, r); at = { x: at.x + o.x, y: at.y }; if (now - sh >= 300) this.shakes.delete(u.id); }
      // Raising the dead and Arrival from the sky: a unit in its scene climbs out of the ground or comes down from above
      const scene = this.scenes.find(sc => sc.unit === u.id && sc.kind !== 'island'), sp = scene ? scenePose(scene, now) : null;
      // Blessings and curses: a soft glow under a unit a friendly aura covers
      const bless = marksOn ? this.blessCache?.blessed.get(u.id) : undefined;
      if (bless) drawBlessing(ctx, at, r, bless, now, u.id, stillNow);
      // Living units: the selected piece stirs in the way of its body (not while it walks, lunges or is in a scene)
      const body = living ? bodyOf(type) : null, ghost = living && ghostly(type);
      // it stirs only while it is selected; otherwise it holds still
      const idleStill = stillNow || u.id !== this.selectedUnit;
      const pose = body && !lift && !wk && !an && !lg && !sp ? idlePose(body, u.id, now, idleStill, ghost) : null;
      if (body && pose && hovers(body)) drawHoverShadow(ctx, at, r, -pose.dy);
      if (lift) {
        // a hop: a shadow stays on the ground while the seal rises
        ctx.beginPath(); ctx.ellipse(at.x, at.y + r * 0.75, r * (0.8 - lift * 0.25), r * 0.2, 0, 0, Math.PI * 2);
        ctx.fillStyle = INK; ctx.globalAlpha = 0.18; ctx.fill(); ctx.globalAlpha = 1;
        at = { x: at.x, y: at.y - lift * r * 0.45 };
      }
      if (u.id === this.selectedUnit) {
        ctx.beginPath(); ctx.arc(at.x, at.y, r * 1.85, 0, Math.PI * 2);
        ctx.strokeStyle = INK; ctx.lineWidth = 1.5 * px; ctx.setLineDash([3 * px, 3 * px]); ctx.stroke(); ctx.setLineDash([]);
      }
      if (type?.tags.includes('monster')) {
        // a roaming monster: a ring of claws around its sigil
        const cy = at.y - r * 0.15, n = 10;
        ctx.beginPath();
        for (let k = 0; k <= n * 2; k++) { const ang = (Math.PI * k) / n, rr = k % 2 ? r * 1.02 : r * 1.32; const x = at.x + Math.cos(ang) * rr, y = cy + Math.sin(ang) * rr; if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
        ctx.closePath(); ctx.fillStyle = '#7a2e1c'; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1;
      }
      if (light && !lift) softShadow(ctx, at.x + r * 0.22, at.y + r * 0.2, r * 1.15, r * 0.95, 0.9);
      if (pose || sp) {
        ctx.save();
        if (sp?.clipBelow !== undefined) { ctx.beginPath(); ctx.rect(at.x - r * 4, at.y - r * 8, r * 8, r * (8 + sp.clipBelow)); ctx.clip(); }
        if (sp) { ctx.globalAlpha = sp.alpha; ctx.translate(0, sp.dy * r); }
        if (pose) {
          ctx.globalAlpha *= pose.alpha;
          ctx.translate(at.x + pose.dx * r, at.y + r * 0.6 + pose.dy * r); ctx.rotate(pose.rot); ctx.scale(1, pose.sy); ctx.translate(-at.x, -at.y - r * 0.6);
        }
        drawSigil(ctx, { x: at.x, y: at.y - r * 0.15 }, r, withToken(sigilSpec({ ...type, attack: u.attack, defense: u.defense, movement: u.movement }), type, tokens), v.players[u.owner].color);
        ctx.restore();
        if (body && pose) drawIdleTouches(ctx, body, unitSchool(type), ghost, u.id, { x: at.x, y: at.y + pose.dy * r }, r, now, px, idleStill);
        // a unit still in its scene gets its marks once it has arrived
        if (sp) continue;
      } else drawSigil(ctx, { x: at.x, y: at.y - r * 0.15 }, r, withToken(sigilSpec({ ...type, attack: u.attack, defense: u.defense, movement: u.movement }), type, tokens), v.players[u.owner].color);
      if (marksOn && cursed(u, type.base ?? type)) drawCurseMark(ctx, at, r, now, u.id, stillNow, px);
      // Realm inks and banners: a small pennant at the seal's top right, once the seal is big enough on screen to read it
      if (inks && r * this.cam.scale >= 13) drawBanner(ctx, at.x + r * 0.78, at.y - r * 0.62, r * 0.62, this.armsFor(v, u.owner), px);
      if (wearOn) { const w = wearOf(u, wearMem); if (worn(w)) drawWear(ctx, { x: at.x, y: at.y - r * 0.15 }, r, w, u.id, px, PAPER_LIGHT); }
      if (!u.mine && (u.attack.some(f => !f) || u.defense.some(f => !f))) {
        ctx.font = `bold ${r * 0.9}px Georgia, serif`; ctx.fillStyle = v.players[u.owner].color;
        ctx.fillText('?', at.x + r * 1.05, at.y - r * 0.9);
      }
      if (u.maxHp) drawHpBar(ctx, at.x, at.y + r * 1.05, r * 2.2, r * 0.26, (u.hp ?? u.maxHp) / u.maxHp, px);
      // Great Generals: a small cross above the seal; Fortifying: a low rampart under it
      if (u.general) { ctx.font = `bold ${r * 0.85}px Georgia, serif`; ctx.fillStyle = v.players[u.owner].color; ctx.textAlign = 'center'; ctx.fillText('✠', at.x, at.y - r * 1.35); ctx.textAlign = 'start'; }
      // Corps and armies: two or three small bars under the seal's right side
      if (u.formation) { ctx.fillStyle = v.players[u.owner].color; const n = u.formation === 'Army' || u.formation === 'Armada' ? 3 : 2; for (let k = 0; k < n; k++) ctx.fillRect(at.x + r * 0.95, at.y - r * 0.6 + k * r * 0.32, r * 0.5, r * 0.18); }
      if (u.fortified) { ctx.strokeStyle = '#5a4a2a'; ctx.lineWidth = r * 0.12; ctx.beginPath(); ctx.moveTo(at.x - r, at.y + r * 0.82); for (let k = 0; k <= 4; k++) { const x = at.x - r + (k * r) / 2; ctx.lineTo(x, at.y + r * (k % 2 ? 0.66 : 0.82)); } ctx.stroke(); }
      if (u.shield) { ctx.beginPath(); ctx.arc(at.x, at.y - r * 0.15, r * 1.25, 0, Math.PI * 2); ctx.strokeStyle = '#8a7a3a'; ctx.lineWidth = 1.4 * px; ctx.stroke(); }
      if (u.upgrades > 0) {
        // upgrade marks: up to three ticks left of the seal, then "+n"
        ctx.strokeStyle = '#24406b'; ctx.lineWidth = r * 0.13; ctx.lineCap = 'round';
        const n = Math.min(3, u.upgrades);
        for (let k = 0; k < n; k++) {
          const y = at.y - r * 0.55 + k * r * 0.32;
          ctx.beginPath(); ctx.moveTo(at.x - r * 1.72, y + r * 0.12); ctx.lineTo(at.x - r * 1.5, y - r * 0.08); ctx.lineTo(at.x - r * 1.28, y + r * 0.12); ctx.stroke();
        }
        if (u.upgrades > 3) { ctx.font = `bold ${r * 0.62}px Georgia, serif`; ctx.fillStyle = '#24406b'; ctx.textAlign = 'center'; ctx.fillText(`+${u.upgrades - 3}`, at.x - r * 1.5, at.y + r * 0.75); ctx.textAlign = 'start'; }
      }
      if (u.escort !== undefined) {
        // Support units: a small cross-banner for the support unit riding with it
        const bx = at.x + r * 1.25, by = at.y - r * 0.6;
        ctx.beginPath(); ctx.arc(bx, by, r * 0.42, 0, Math.PI * 2); ctx.fillStyle = PAPER_LIGHT; ctx.fill();
        ctx.strokeStyle = v.players[u.owner].color; ctx.lineWidth = r * 0.1; ctx.stroke();
        ctx.font = `bold ${r * 0.55}px Georgia, serif`; ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.fillText('✚', bx, by + r * 0.19); ctx.textAlign = 'start';
      }
      if (u.guards !== undefined) {
        // Civilians stack: a small house-banner for the settler or worker sharing its tile
        const gt = v.unitTypes[v.units.find(x => x.id === u.guards)?.type ?? ''];
        const bx = at.x - r * 1.25, by = at.y + r * 0.55;
        ctx.beginPath(); ctx.arc(bx, by, r * 0.42, 0, Math.PI * 2); ctx.fillStyle = PAPER_LIGHT; ctx.fill();
        ctx.strokeStyle = v.players[v.units.find(x => x.id === u.guards)?.owner ?? u.owner].color; ctx.lineWidth = r * 0.1; ctx.stroke();
        ctx.font = `bold ${r * 0.55}px Georgia, serif`; ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.fillText(gt?.canFound ? '⌂' : '⚒', bx, by + r * 0.19); ctx.textAlign = 'start';
      }
      if (u.cargo.length) {
        // passengers aboard
        const bx = at.x + r * 1.25, by = at.y + r * 0.55;
        ctx.beginPath(); ctx.arc(bx, by, r * 0.42, 0, Math.PI * 2); ctx.fillStyle = PAPER_LIGHT; ctx.fill();
        ctx.strokeStyle = v.players[u.owner].color; ctx.lineWidth = r * 0.1; ctx.stroke();
        ctx.font = `bold ${r * 0.55}px Georgia, serif`; ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.fillText(String(u.cargo.length), bx, by + r * 0.19); ctx.textAlign = 'start';
      }
    }

    if (this.selectedUnit !== null && !this.photo) {
      const end = this.preview?.unit === this.selectedUnit ? this.preview.path.at(-1) : undefined;
      let cache = this.auraCache;
      if (!cache || cache.view !== v || cache.selected !== this.selectedUnit || cache.end !== end) {
        // Boarding, joining, and attacking aren't simple relocations. Don't promise a bonus after those orders.
        const occupied = end !== undefined && (v.units.some(u => u.tile === end) || v.cities.some(c => !c.mine && c.tile === end));
        cache = this.auraCache = { view: v, selected: this.selectedUnit, end,
          marks: auraPreview(g, v.units, this.selectedUnit, occupied ? undefined : end) };
      }
      ctx.save();
      ctx.font = `bold ${11 * px}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const u of v.units) {
        const rows = cache.marks.get(u.id);
        if (!rows) continue;
        const at = g.center(u.tile);
        rows.forEach(({ text, delta }, i) => {
          const y = at.y + unitScale * 0.43 + i * 14 * px, w = ctx.measureText(text).width + 6 * px;
          ctx.fillStyle = PAPER_LIGHT; ctx.fillRect(at.x - w / 2, y - 7 * px, w, 14 * px);
          ctx.fillStyle = delta < 0 ? '#842f20' : delta > 0 ? '#245e37' : INK;
          ctx.fillText(text, at.x, y);
        });
      }
      ctx.restore();
    }

    // works outside cities: a small mark in the lower part of the tile, in the owner's colour. Drawn over the units, so a
    // Worker that stays on the farm it raised (or any unit standing there) doesn't hide it
    if (v.works) {
      const r = 0.36 * unitScale;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const pieces = mapLookOn('inkedPieces', v.seed);
      for (const w of v.works.tiles) {
        const c = g.center(w.tile);
        const x = c.x + unitScale * 0.32, y = c.y + unitScale * 0.3;
        const col = w.owner >= 0 ? v.players[w.owner].color : '#6b4a2b';
        // Inked pieces: a farm is drawn as a ploughed patch
        if (pieces && v.works.types[w.id]?.kind === 'harvest') { drawInkedFarm(ctx, { x, y }, r * 0.85, col, w.tile); continue; }
        ctx.beginPath(); ctx.arc(x, y, r * 0.82, 0, Math.PI * 2);
        ctx.fillStyle = '#faf3e0'; ctx.fill(); ctx.lineWidth = 2 * px; ctx.strokeStyle = col; ctx.stroke();
        ctx.font = `bold ${r * 1.15}px Georgia, serif`; ctx.fillStyle = col;
        ctx.fillText(WORK_MARK[v.works.types[w.id]?.kind ?? ''] ?? '⚒', x, y + r * 0.06);
      }
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    }

    // Animations On: shots in flight and blows landing
    if (this.shotsFlying.length || this.impacts.length) {
      this.shotsFlying = this.shotsFlying.filter(sh => now - sh.start < SHOT_MS);
      for (const sh of this.shotsFlying) drawShot(ctx, sh, now, px);
      this.impacts = this.impacts.filter(im => now - im.start < IMPACT_MS);
      for (const im of this.impacts) drawImpact(ctx, im, now, px, 0.36 * unitScale);
    }

    // ghosts of fallen units
    this.ghosts = this.ghosts.filter(gh => now - gh.start < 900);
    for (const gh of this.ghosts) {
      const t = (now - gh.start) / 900;
      const type = v.unitTypes[gh.unit.type];
      if (type && lively) {
        // Animations On: the fallen seal topples over and sinks as it fades
        ctx.save(); ctx.translate(gh.at.x, gh.at.y + t * 0.18 * unitScale); ctx.rotate(Math.min(1, t * 1.6) * 0.9);
        drawSigil(ctx, { x: 0, y: 0 }, 0.36 * unitScale * (1 - t * 0.25), withToken(sigilSpec({ ...type, attack: gh.unit.attack, defense: gh.unit.defense, movement: gh.unit.movement }), type, tokens), gh.color, 1 - t);
        ctx.restore();
      } else if (type) drawSigil(ctx, gh.at, 0.36 * unitScale, withToken(sigilSpec({ ...type, attack: gh.unit.attack, defense: gh.unit.defense, movement: gh.unit.movement }), type, tokens), gh.color, 1 - t);
      const r = 0.4 * unitScale;
      ctx.beginPath(); ctx.moveTo(gh.at.x - r, gh.at.y - r); ctx.lineTo(gh.at.x + r, gh.at.y + r); ctx.moveTo(gh.at.x + r, gh.at.y - r); ctx.lineTo(gh.at.x - r, gh.at.y + r);
      ctx.strokeStyle = '#8c2b1e'; ctx.lineWidth = 3 * px; ctx.globalAlpha = 1 - t; ctx.stroke(); ctx.globalAlpha = 1;
    }

    // Island rising, Raising the dead, Arrival from the sky: light, spray and dust over the units
    for (const sc of this.scenes) drawSceneAir(ctx, sc, now, 0.36 * unitScale, px);
    // Spell effects
    if (this.fx.length) {
      this.fx = this.fx.filter(f => !fxDone(f, now));
      for (const f of this.fx) drawFx(ctx, f, now, 0.36 * unitScale, px, !lively);
    }

    // floating notes
    this.floats = this.floats.filter(f => now - f.start < 1800);
    for (const f of this.floats) {
      const t = (now - f.start) / 1800;
      if (t < 0) continue;
      ctx.font = `italic ${14 * px}px Georgia, serif`; ctx.textAlign = 'center';
      ctx.globalAlpha = t < 0.8 ? 1 : (1 - t) * 5;
      ctx.lineWidth = 3 * px; ctx.strokeStyle = PAPER_LIGHT; ctx.strokeText(f.text, f.at.x, f.at.y - 0.6 - t * 0.5);
      ctx.fillStyle = f.color; ctx.fillText(f.text, f.at.x, f.at.y - 0.6 - t * 0.5);
      ctx.globalAlpha = 1; ctx.textAlign = 'start';
    }
    this.dice = this.dice.filter(b => now - b.start < DICE_MS);
    ctx.save(); ctx.scale(px, px);
    const material = lookOf('dice', v.seed) as DieMaterial;
    for (const { sides, start } of this.dice) {
      if (start > now) continue;
      const points = sides.map(s => {
        const p = g.center(s.tile);
        return { x: p.x / px, y: (p.y - unitScale * 0.39) / px - 28 };
      });
      if (Math.abs(points[0].x - points[1].x) < 50 && Math.abs(points[0].y - points[1].y) < 60) {
        const mid = (points[0].x + points[1].x) / 2, dir = points[0].x <= points[1].x ? 1 : -1;
        points[0].x = mid - dir * 25; points[1].x = mid + dir * 25;
      }
      sides.forEach((s, i) => drawBattleDie(ctx, points[i].x, points[i].y, s, now - start, !v.mechanics.civCombat, lively ? { from: i ? 1 : -1, won: s.total > sides[1 - i].total } : undefined, material));
    }
    ctx.restore();
    // Map lighting: a warm light from the top left and a gentle vignette over the whole map
    if (light) drawLight(ctx, W, H, mistOn());
  }

  /** Seasonal map: the cached layer of the season now (made again when the map or the season changes), and the last
   *  season's fading out over a second and a half after the season turns (at once with reduce motion). */
  private drawSeason(now: number) {
    const v = this.view!, g = this.grid!, ctx = this.ctx, S = this.LAYER_SCALE;
    const season = mapSeason(v), key = this.layerKey + '|' + season;
    if (this.seasonLayer?.key !== key) {
      const old = this.seasonLayer;
      const c = document.createElement('canvas');
      c.width = this.terrainLayer!.width; c.height = this.terrainLayer!.height;
      drawSeasonLayer(c.getContext('2d', CANVAS_OPTS)!, g, v, S, season);
      this.seasonLayer = { key, season, canvas: c };
      this.seasonFade = old && old.season !== season && !this.stillMotion?.matches ? { canvas: old.canvas, start: now } : null;
    }
    const L = this.seasonLayer.canvas;
    let k = 1;
    if (this.seasonFade) {
      k = Math.min(1, (now - this.seasonFade.start) / SEASON_FADE_MS);
      if (k >= 1) this.seasonFade = null;
      else { ctx.globalAlpha = 1 - k; ctx.drawImage(this.seasonFade.canvas, 0, 0, L.width / S, L.height / S); }
    }
    ctx.globalAlpha = k; ctx.drawImage(L, 0, 0, L.width / S, L.height / S); ctx.globalAlpha = 1;
  }

  private edgeCache = new Map<string, number | undefined>();
  /** The tile sharing edge k of tile i (both endpoints), if any. */
  private edgeNeighbor(i: number, k: number): number | undefined {
    const key = `${i}:${k}`;
    if (this.edgeCache.has(key)) return this.edgeCache.get(key);
    const g = this.grid!;
    const poly = g.polygon(i);
    const a = poly[k], b = poly[(k + 1) % poly.length];
    const near = (p: Point, q: Point) => Math.abs(p.x - q.x) < 1e-3 && Math.abs(p.y - q.y) < 1e-3;
    let nb = g.neighbors(i).find(n => { const pp = g.polygon(n); return pp.some(p => near(p, a)) && pp.some(p => near(p, b)); });
    if (nb === undefined && g.shape === 'oct') {
      // a cut corner faces a small gap; across it lies the diagonal neighbor
      const c = g.center(i), m = { x: a.x + b.x - c.x, y: a.y + b.y - c.y };
      nb = g.neighbors(i).find(n => { const q = g.center(n); return Math.hypot(q.x - m.x, q.y - m.y) < 0.6; });
    }
    this.edgeCache.set(key, nb);
    return nb;
  }

  /** Inked pieces: the Food sheaves and map resources on screen, at the spots the flat marks use (toward the lower corners). */
  private drawInkedPieces(rect: { x0: number; y0: number; x1: number; y1: number }) {
    const v = this.view!, g = this.grid!, ctx = this.ctx;
    const ts = g.tileScale(), k = g.shape === 'tri' ? 0.5 : 0.45;
    const onTile = new Map<number, MapResourceId>();
    for (const r of v.mapResources ?? []) for (const t of r.tiles) onTile.set(t, r.id as MapResourceId);
    for (let i = 0; i < g.size; i++) {
      const fd = v.foodDeposits[i], mr = onTile.get(i);
      if (!(fd > 0) && !mr) continue;
      const cc = g.center(i);
      if (cc.x < rect.x0 - 1 || cc.x > rect.x1 + 1 || cc.y < rect.y0 - 1 || cc.y > rect.y1 + 1) continue;
      const poly = g.polygon(i);
      ctx.globalAlpha = v.visible[i] ? 1 : 0.55;
      if (fd > 0) {
        const corner = poly.reduce((best, q) => (q.y + q.x * 0.3 > best.y + best.x * 0.3 ? q : best), poly[0]);
        drawInkedFood(ctx, { x: cc.x + (corner.x - cc.x) * k - 0.06, y: cc.y + (corner.y - cc.y) * k - 0.04 }, ts * 0.19, fd <= 5, i, v.terrain[i] === 'water');
      }
      if (mr) {
        const corner = poly.reduce((best, q) => (q.y - q.x > best.y - best.x ? q : best), poly[0]);
        drawInkedMapResource(ctx, { x: cc.x + (corner.x - cc.x) * k + 0.06, y: cc.y + (corner.y - cc.y) * k - 0.04 }, ts * 0.23, mr, i);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Ambient life over the map; where it goes is worked out again only when what the player sees changes. */
  private drawAmbientLife(now: number, px: number, unitScale: number) {
    const v = this.view!, g = this.grid!;
    const key = v.terrain.map(t => (t ? t[0] : '_')).join('') + '|' + v.visible.map(b => (b ? 1 : 0)).join('') + '|' + v.cities.map(c => `${c.id}:${c.tile}:${c.capital ? 1 : 0}:${c.buildings.length}`).join(',');
    if (this.ambientCache?.key !== key) this.ambientCache = { key, sites: ambientSites(g, v, (i, k) => this.edgeNeighbor(i, k)) };
    const s = this.cam.scale * this.dpr;
    const rect = { x0: this.cam.x, y0: this.cam.y, x1: this.cam.x + this.canvas.width / s, y1: this.cam.y + this.canvas.height / s };
    drawAmbient(this.ctx, this.ambientCache.sites, now, px, unitScale, rect, !!this.stillMotion?.matches, mapLook(this.mapStyle, v.seed) === 'inked');
  }

  /** Wildlife in sight; where the animals are is worked out again only when what the player sees, or who stands where, changes. */
  private drawWildlife(now: number, px: number, unitScale: number, still: boolean) {
    const v = this.view!, g = this.grid!;
    const key = `${v.seed}|` + v.terrain.map(t => (t ? t[0] : '_')).join('') + '|' + v.visible.map(b => (b ? 1 : 0)).join('') + '|' + v.cities.map(c => c.tile).join(',') + '|' + v.units.map(u => u.tile).join(',') + '|' + (v.districts?.tiles.map(d => d.tile).join(',') ?? '') + '|' + (v.ruins?.join(',') ?? '');
    if (this.wildCache?.key !== key) this.wildCache = { key, sites: wildSites(g, v) };
    drawWildlife(this.ctx, this.wildCache.sites, now, px, unitScale, this.viewRect(), still || !!this.stillMotion?.matches, mapLook(this.mapStyle, v.seed) === 'inked');
  }

  /** The part of the world on screen, for culling. */
  /** Living water over the water in sight; the sites are worked out again only when what the player sees changes. */
  private drawLivingWater(now: number, px: number, unitScale: number, still: boolean) {
    const v = this.view!, g = this.grid!, phone = narrowScreen();
    const key = `${v.seed}|${phone ? 1 : 0}|` + v.terrain.map(t => (t ? t[0] : '_')).join('') + '|' + v.visible.map(b => (b ? 1 : 0)).join('');
    if (this.waterCache?.key !== key) this.waterCache = { key, sites: waterSites(g, v, (i, k) => this.edgeNeighbor(i, k), phone) };
    drawLivingWater(this.ctx, this.waterCache.sites, now, px, unitScale, this.viewRect(), still, mapLook(this.mapStyle, v.seed) === 'inked');
  }

  /** Caravan routes over the map; the lines are worked out again only when the routes change. */
  private drawCaravanRoutes(now: number, px: number, unitScale: number, still: boolean) {
    const v = this.view!, g = this.grid!;
    const key = `${v.seed}|` + (v.tradeWays ?? []).map(r => `${r.owner}:${r.way.join(',')}`).join(';') + '|' + v.players.map(p => p.color).join(',');
    if (this.caravanCache?.key !== key) this.caravanCache = { key, lines: caravanLines(g, v) };
    drawCaravans(this.ctx, this.caravanCache.lines, v, now, px, unitScale, this.viewRect(), still, mapLook(this.mapStyle, v.seed) === 'inked');
  }
  /** Named lands for the explored map (also read by the tile tooltip). */
  namedLands(): NamedLand[] {
    const v = this.view, g = this.grid;
    if (!v || !g) return [];
    const key = `${v.seed}|` + v.terrain.map(t => (t ? t[0] : '_')).join('') + '|' + v.cities.map(c => c.tile).join(',');
    if (this.landsCache?.key !== key) this.landsCache = { key, lands: namedLands(g, v) };
    return this.landsCache.lands;
  }

  private viewRect() {
    const s = this.cam.scale * this.dpr;
    return { x0: this.cam.x, y0: this.cam.y, x1: this.cam.x + this.canvas.width / s, y1: this.cam.y + this.canvas.height / s };
  }

  /** Map surface looks on the ground (under cities and units): school marks, worn roads, battle scars, and the turn's light. */
  private drawSurface(now: number, px: number, unitScale: number) {
    const v = this.view!, g = this.grid!, ctx = this.ctx, rect = this.viewRect();
    const mem0 = this.memory?.key === `blackswan.surfaceMemory.${v.seed}.${v.me}` ? this.memory.mem : null;
    if (this.looks('rivers', v)) {
      const key = `${v.seed}|${g.shape}|${g.width}|${g.height}|${g.planes}`;
      if (this.riverCache?.key !== key) this.riverCache = { key, rivers: riversFor(g, v.seed, (i, k) => this.edgeNeighbor(i, k)) };
      const worn = new Set<number>();
      if (mem0 && this.looks('roads', v)) for (const [way, n] of Object.entries(mem0.wear)) if (n >= WORN_AT) for (const t of way.split('-')) worn.add(Number(t));
      const edgeOf = (i: number, k: number) => this.edgeNeighbor(i, k), sides = (i: number) => g.polygon(i).length;
      drawRivers(ctx, g, v, this.riverCache.rivers, edgeOf, bridgeTiles(v, this.riverCache.rivers, edgeOf, sides, worn), px, unitScale, rect, mistOn());
    }
    if (this.looks('schoolMarks', v)) {
      const key = v.owner.join(',') + '|' + v.terrain.map(t => (t ? t[0] : '_')).join('') + '|' + v.visible.map(b => (b ? 1 : 0)).join('') + '|' + v.cities.map(c => `${c.id}:${c.buildings.join('.')}`).join(',');
      if (this.schoolCache?.key !== key) this.schoolCache = { key, marks: schoolMarks(g, v, (i, k) => this.edgeNeighbor(i, k)) };
      drawSchoolMarks(ctx, this.schoolCache.marks, px, unitScale, rect);
    }
    const mem = this.memory?.key === `blackswan.surfaceMemory.${v.seed}.${v.me}` ? this.memory.mem : null;
    if (mem && this.looks('roads', v)) drawWornRoads(ctx, g, v, mem.wear, px, unitScale, rect, mapLook(this.mapStyle, v.seed) === 'inked');
    if (mem && this.looks('scars', v)) drawScars(ctx, g, v, mem.scars, px, unitScale, rect);
    if (this.looks('aging', v)) this.drawAging();
    if (this.looks('dayTint', v)) {
      // the turn's light: one "multiply" wash over the whole map, easing from the last turn's light over a second
      const light = dayLight(v.turn, v.season?.name);
      const [a, b] = light.tints.map(tintColor);
      const to: [number, number, number] = [a[0] * b[0] / 255, a[1] * b[1] / 255, a[2] * b[2] / 255];
      if (!this.tint) this.tint = { from: to, to, start: now };
      else if (this.tint.to.join() !== to.join()) this.tint = { from: this.tintNow(now), to, start: now };
      const c = this.tintNow(now);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgb(${c.map(x => Math.round(x)).join(',')})`;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.restore();
    }
  }
  /** Aging map: the marks of age for this turn, on a layer a little bigger than the map (repainted every 5 turns). */
  private drawAging() {
    const v = this.view!, g = this.grid!, b = g.bounds();
    const scale = this.LAYER_SCALE / 2, padW = g.tileScale() * 2;
    const key = `${v.seed}|${ageStage(v.turn)}|${b.w}|${b.h}|${mistOn() ? 1 : 0}`;
    if (this.ageCache?.key !== key) {
      const c = this.ageCache?.canvas ?? document.createElement('canvas');
      const pad = Math.round(padW * scale);
      c.width = Math.ceil((b.w + 0.5) * scale) + pad * 2; c.height = Math.ceil((b.h + 0.5) * scale) + pad * 2;
      const actx = c.getContext('2d')!;
      actx.clearRect(0, 0, c.width, c.height);
      paintAging(actx, c.width, c.height, pad, scale, g.tileScale(), v.seed, v.turn, mistOn());
      this.ageCache = { key, canvas: c, pad, scale };
    }
    const a = this.ageCache;
    this.ctx.drawImage(a.canvas, -a.pad / a.scale, -a.pad / a.scale, a.canvas.width / a.scale, a.canvas.height / a.scale);
  }
  private tintNow(now: number): [number, number, number] {
    const t = this.tint!, k = this.stillMotion?.matches ? 1 : Math.min(1, (now - t.start) / 1200);
    return [0, 1, 2].map(j => t.from[j] + (t.to[j] - t.from[j]) * k) as [number, number, number];
  }

  /** Water reflections: each coastal city in sight mirrored in the water in sight below it, and each ship over its own
   *  reflection, faint and broken by ripples. */
  private drawReflections(now: number, px: number, unitScale: number, inkedTowns: boolean) {
    const v = this.view!, g = this.grid!, ctx = this.ctx, rect = this.viewRect(), still = !!this.stillMotion?.matches;
    const inked = mapLook(this.mapStyle, v.seed) === 'inked';
    const water = inked ? '#a9bfc4' : '#c9d3c6', ghosts = mapLookOn('livingUnits', v.seed);
    const clipTo = (tile: number) => { ctx.beginPath(); polyPath(ctx, g.polygon(tile)); ctx.clip(); };
    const near = (p: Point) => p.x > rect.x0 - unitScale && p.x < rect.x1 + unitScale && p.y > rect.y0 - unitScale && p.y < rect.y1 + unitScale;
    for (const c of v.cities) {
      const p = g.center(c.tile);
      if (!near(p)) continue;
      for (const w of reflectionWaters(g, v, c)) {
        // the image is drawn apart (mirrored at the shore and squashed, as still water does), faded out with depth,
        // then laid faintly on the water tile under the shore
        const band = unitScale * 0.8, x0 = p.x - unitScale, sc = this.cam.scale * this.dpr;
        const off = (this.mirror ??= document.createElement('canvas'));
        const W = Math.max(1, Math.ceil(unitScale * 2 * sc)), H = Math.max(1, Math.ceil(band * sc));
        if (off.width < W || off.height < H) { off.width = Math.max(off.width, W); off.height = Math.max(off.height, H); }
        const octx = off.getContext('2d', CANVAS_OPTS)!;
        octx.setTransform(1, 0, 0, 1, 0, 0); octx.clearRect(0, 0, off.width, off.height);
        octx.setTransform(sc, 0, 0, sc, -x0 * sc, -w.shore * sc);
        const k = 0.55, mid = w.shore + (w.shore - p.y) * 0.15;
        octx.translate(0, mid); octx.scale(1, -k); octx.translate(0, -p.y);
        const main = this.ctx;
        this.ctx = octx;
        try { this.drawCityBody(c, v.players[c.owner].color, unitScale, px, inkedTowns); } finally { this.ctx = main; }
        octx.setTransform(1, 0, 0, 1, 0, 0);
        octx.globalCompositeOperation = 'destination-in';
        const fadeOut = octx.createLinearGradient(0, 0, 0, H);
        fadeOut.addColorStop(0, 'rgba(0,0,0,1)'); fadeOut.addColorStop(1, 'rgba(0,0,0,0)');
        octx.fillStyle = fadeOut; octx.fillRect(0, 0, W, H);
        octx.globalCompositeOperation = 'source-over';
        ctx.save();
        clipTo(w.tile);
        ctx.globalAlpha = 0.32;
        ctx.drawImage(off, 0, 0, W, H, x0, w.shore, W / sc, H / sc);
        ctx.globalAlpha = 1;
        drawRipples(ctx, { x: p.x, y: w.shore }, unitScale * 0.9, band * 0.8, now, px, water, still, c.id * 7 + w.tile);
        ctx.restore();
      }
    }
    for (const u of v.units) {
      if (u.domain !== 'water' || u.carriedBy !== undefined || !v.visible[u.tile] || v.terrain[u.tile] !== 'water' || this.walks.has(u.id) || this.anims.has(u.id)) continue;
      // Living units: a ghost of a ship casts no reflection
      if (ghosts && v.unitTypes[u.type] && ghostly(v.unitTypes[u.type])) continue;
      const type = v.unitTypes[u.type];
      if (!type) continue;
      const at = g.center(u.tile);
      if (!near(at)) continue;
      const r = 0.36 * unitScale, base = at.y + r * 0.95;
      ctx.save();
      clipTo(u.tile);
      ctx.translate(0, base); ctx.scale(1, -0.6); ctx.translate(0, -base);
      drawSigil(ctx, { x: at.x, y: at.y - r * 0.15 }, r, sigilSpec({ ...type, attack: u.attack, defense: u.defense, movement: u.movement }), v.players[u.owner].color, 0.25);
      ctx.restore();
      ctx.save(); clipTo(u.tile);
      drawRipples(ctx, { x: at.x, y: base }, r * 2.4, r * 1.2, now, px, water, still, u.id * 13);
      ctx.restore();
    }
  }

  /** Weather fronts over the land in sight; worked out again only when the turn or what the player sees changes. */
  private drawWeatherFronts(now: number, px: number, unitScale: number) {
    const v = this.view!, g = this.grid!;
    const key = `${v.turn}|${v.season?.name ?? ''}|` + v.terrain.map(t => (t ? t[0] : '_')).join('') + '|' + v.visible.map(b => (b ? 1 : 0)).join('');
    if (this.weatherCache?.key !== key) this.weatherCache = { key, fronts: weatherFronts(g, v) };
    drawWeather(this.ctx, this.weatherCache.fronts, now, px, unitScale, this.viewRect(), !!this.stillMotion?.matches);
  }

  private addWake(w: Wake) { this.wakes.push(w); if (this.wakes.length > MAX_WAKES) this.wakes.shift(); }

  /** City charter: ink the name of the city founded on this tile onto its ribbon, once it shows on the map. */
  inkCityName(tile: number) { this.inkNames.set(tile, 0); }

  get animating(): boolean {
    return [...this.inkNames.values()].some(t => t > 0) || this.anims.size > 0 || this.ghosts.length > 0 || this.floats.length > 0 || this.dice.length > 0
      || this.walks.size > 0 || this.lunges.size > 0 || this.shakes.size > 0 || this.shotsFlying.length > 0 || this.impacts.length > 0 || this.puffs.length > 0 || this.claims.length > 0
      || this.seasonFade !== null || this.wakes.length > 0 || this.scenes.length > 0 || this.falling.size > 0;
  }

  private drawCity(c: PlayerView['cities'][number], color: string, sc: number, px: number, selected: boolean, inked = false, arms?: Arms, wave?: number, dress?: CityDress, now = 0, still = true) {
    const p = this.grid!.center(c.tile);
    const r = this.drawCityBody(c, color, sc, px, inked, this.cityBlend(c.tile));
    if (dress) drawCityDress(this.ctx, dress, p, Math.max(r, sc * 0.3), px, now, still, c.id);
    // Realm inks and banners: the realm's banner flies over the city, on a staff at its right
    if (arms) drawBanner(this.ctx, p.x + Math.max(r, sc * 0.3) * 0.82, p.y - Math.max(r, sc * 0.3) * 0.2, Math.max(r, sc * 0.3) * 0.78, arms, px, wave, true, narrowScreen() ? 6 : 10);
    // Inked: the health bar, selection ring and name scroll as in Classic, placed by the town's size
    if (inked) this.drawCityLabel(c, p, r, px, selected, r * 1.15, r * 1.45, p.y - r * 1.9, 1.2 * px);
    else this.drawCityLabel(c, p, r, px, selected, r * 1.25, r * 1.55, p.y - r * (c.capital ? 1.6 : 1.4), 1 * px);
  }

  /** The city itself (no name or health bar): an inked town, or Classic's walled city. Returns its radius. */
  private drawCityBody(c: PlayerView['cities'][number], color: string, sc: number, px: number, inked: boolean, blend?: Blend): number {
    const ctx = this.ctx;
    const g = this.grid!;
    const p = g.center(c.tile);
    // Inked: a small town that grows with its buildings; Classic: a round walled city with a few cottages inside
    if (inked) return drawInkedTown(ctx, p, sc, px, c, color, blend);
    return drawClassicCity(ctx, p, sc, px, c, color, blend);
  }

  /** School walls: a city's dress, kept until its buildings change. */
  private dressOf(v: PlayerView, c: PlayerView['cities'][number]): CityDress {
    const key = c.buildings.join(','), hit = this.dressCache.get(c.id);
    if (hit?.key === key) return hit.dress;
    const dress = cityDress(v, c.buildings);
    this.dressCache.set(c.id, { key, dress });
    return dress;
  }

  /** Blended cities: the tile a city stands on (its kind of land, its size, the map style); undefined when cities sit on top. */
  private cityBlend(tile: number): Blend | undefined {
    const v = this.view!, g = this.grid!;
    if (!placementLook(this.cityPlacement, v.seed)) return undefined;
    const p = g.center(tile), poly = g.polygon(tile);
    const tileR = Math.min(...poly.map((a, k) => { const b = poly[(k + 1) % poly.length]; return Math.hypot((a.x + b.x) / 2 - p.x, (a.y + b.y) / 2 - p.y); }));
    return { terrain: v.land?.[tile] ?? v.terrain[tile] ?? 'plains', tileR, inkedMap: mapLook(this.mapStyle, v.seed) === 'inked' };
  }

  /** City charter: the name written onto its ribbon left to right, a nib at the pen's tip, then an inked swash under the ribbon. */
  private inkName(c: PlayerView['cities'][number], x: number, y: number, h: number, textW: number, start: number, px: number) {
    const ctx = this.ctx, now = performance.now();
    if (!start) { start = now; this.inkNames.set(c.tile, now); }
    const t = Math.min(1, (now - start) / INK_NAME_MS), left = x - textW / 2;
    ctx.save();
    ctx.beginPath(); ctx.rect(left - 2 * px, y, textW * t + 2 * px, h); ctx.clip();
    ctx.fillText(c.name, x, y + h * 0.72);
    ctx.restore();
    if (t < 1) { ctx.beginPath(); ctx.arc(left + textW * t, y + h * 0.62, 1.6 * px, 0, Math.PI * 2); ctx.fill(); }
    // the swash: drawn by its stroke, then fades
    const u = (now - start - INK_NAME_MS * 0.7) / INK_FLOURISH_MS;
    if (u > 0) {
      const w = textW * 0.6 + h, yy = y + h + h * 0.3, len = w * 2.4;
      ctx.save();
      ctx.globalAlpha = u > 1 ? Math.max(0, 1 - (u - 1) * 1.5) : 1;
      ctx.strokeStyle = INK; ctx.fillStyle = INK; ctx.lineWidth = 1.8 * px; ctx.lineCap = 'round';
      ctx.setLineDash([len * Math.min(1, u), len]);
      ctx.beginPath();
      ctx.moveTo(x - w, yy); ctx.bezierCurveTo(x - w * 0.5, yy + h * 0.5, x - w * 0.2, yy - h * 0.35, x, yy + h * 0.1);
      ctx.bezierCurveTo(x + w * 0.2, yy + h * 0.5, x + w * 0.5, yy - h * 0.35, x + w, yy);
      ctx.stroke();
      // a small diamond at the middle once the swash is drawn
      if (u > 0.6) { const d = h * 0.22; ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(x, yy + h * 0.1 - d); ctx.lineTo(x + d * 0.7, yy + h * 0.1); ctx.lineTo(x, yy + h * 0.1 + d); ctx.lineTo(x - d * 0.7, yy + h * 0.1); ctx.closePath(); ctx.fillStyle = '#8c2b1e'; ctx.fill(); }
      ctx.restore();
    }
    if (u > 1 + 1 / 1.5) this.inkNames.delete(c.tile);
  }

  /** A city's health bar, selection ring and name scroll (below it, at `below`). */
  private drawCityLabel(c: PlayerView['cities'][number], p: Point, r: number, px: number, selected: boolean, below: number, ringR: number, hpY: number, ringW: number) {
    const ctx = this.ctx;
    ctx.save();
    ctx.lineWidth = ringW; ctx.strokeStyle = INK;
    if (c.maxHp) drawHpBar(ctx, p.x, hpY, r * 2.4, r * 0.24, (c.hp ?? c.maxHp) / c.maxHp, px);
    if (selected) { ctx.beginPath(); ctx.arc(p.x, p.y, ringR, 0, Math.PI * 2); ctx.setLineDash([3 * px, 3 * px]); ctx.stroke(); ctx.setLineDash([]); }
    // name scroll
    const fs = Math.max(11, Math.min(16, 13 * this.cam.scale / 40)) * px;
    ctx.font = `italic ${fs}px Georgia, serif`;
    const tw = ctx.measureText(c.name).width + fs * 1.6;
    const y = p.y + below, h = fs * 1.45;
    ctx.beginPath();
    ctx.moveTo(p.x - tw / 2, y); ctx.lineTo(p.x + tw / 2, y); ctx.lineTo(p.x + tw / 2 - h * 0.35, y + h / 2); ctx.lineTo(p.x + tw / 2, y + h);
    ctx.lineTo(p.x - tw / 2, y + h); ctx.lineTo(p.x - tw / 2 + h * 0.35, y + h / 2); ctx.closePath();
    ctx.fillStyle = PAPER_LIGHT; ctx.fill(); ctx.lineWidth = 1 * px; ctx.strokeStyle = INK; ctx.stroke();
    ctx.fillStyle = INK; ctx.textAlign = 'center';
    const inking = this.inkNames.get(c.tile);
    if (inking === undefined) ctx.fillText(c.name, p.x, y + h * 0.72);
    else this.inkName(c, p.x, y, h, tw - fs * 1.6, inking, px);
    ctx.textAlign = 'start';
    ctx.restore();
    void roughLine;
  }
}

/** City charter: how long a name takes to be written, and the flourish after it. */
const INK_NAME_MS = 900, INK_FLOURISH_MS = 700;
/** Seasonal map: how long the last season takes to fade into the new one. */
const SEASON_FADE_MS = 1500;
function polyPath(ctx: CanvasRenderingContext2D, pts: Point[]) {
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function pointInPoly(p: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Inked map style, the tiles under their glyphs: a thin wash of the terrain's colour so the parchment shows through,
 *  ruled lines across water, and ink only where it means something: a heavy coastline with ripples off it, a fine line
 *  between different lands, a faint dotted line between alike tiles, and a firm edge where the known chart ends. */
function inkedBase(ctx: CanvasRenderingContext2D, g: Grid, v: PlayerView, S: number, blend?: () => void) {
  type Region = { id: number; poly: Point[]; t: string; c: Point };
  const regions: Region[] = [];
  for (let i = 0; i < g.size; i++) {
    const t = v.terrain[i];
    if (t) regions.push({ id: i, poly: g.polygon(i), t, c: g.center(i) });
  }
  // octagon maps: the small diamonds count as tiles once all four tiles around them are known
  for (const [k, gap] of g.gaps().entries()) {
    const ts4 = gap.tiles.map(t => v.terrain[t]);
    if (ts4.some(t => !t)) continue;
    const t = ts4.filter(x => x === 'water').length >= 2 ? 'water' : ts4.find(x => x !== 'water')!;
    regions.push({ id: -1 - k, poly: gap.poly, t: t!, c: { x: gap.poly.reduce((a, q) => a + q.x, 0) / gap.poly.length, y: gap.poly.reduce((a, q) => a + q.y, 0) / gap.poly.length } });
  }
  const sc = (p: Point) => ({ x: p.x * S, y: p.y * S });
  // washes and the water's ruling
  for (const r of regions) {
    const poly = r.poly.map(sc), rng = seeded(r.id * 53 + v.seed);
    const fill = (r.id >= 0 && v.land?.[r.id] && LAND_FILL[v.land[r.id]!]) || TERRAIN_FILL[r.t as keyof typeof TERRAIN_FILL];
    ctx.beginPath(); polyPath(ctx, poly);
    ctx.fillStyle = fill; ctx.globalAlpha = r.t === 'water' ? 0.7 : 0.5; ctx.fill(); ctx.globalAlpha = 1;
    if (r.t === 'water') {
      ctx.save(); ctx.clip();
      const ys = poly.map(p => p.y), xs = poly.map(p => p.x);
      const x0 = Math.min(...xs), x1 = Math.max(...xs);
      ctx.strokeStyle = WATER_INK; ctx.lineWidth = 0.6; ctx.globalAlpha = 0.22;
      ctx.beginPath();
      // ruled on one shared spacing across the whole sea, so lines run on from tile to tile
      const gap = S * 0.1;
      for (let y = Math.ceil(Math.min(...ys) / gap) * gap; y < Math.max(...ys); y += gap) { ctx.moveTo(x0, y + (rng.next() - 0.5) * 0.6); ctx.lineTo(x1, y + (rng.next() - 0.5) * 0.6); }
      ctx.stroke();
      ctx.restore();
    }
  }
  // Terrain blending: the soft bands go over the washes, under the inked edges (the line between lands is then lighter)
  blend?.();
  // edges: each one drawn once, by what lies on either side
  const key = (a: Point, b: Point) => { const ka = `${Math.round(a.x * 100)},${Math.round(a.y * 100)}`, kb = `${Math.round(b.x * 100)},${Math.round(b.y * 100)}`; return ka < kb ? ka + '|' + kb : kb + '|' + ka; };
  const edges = new Map<string, { a: Point; b: Point; sides: Region[] }>();
  for (const r of regions) {
    const n = r.poly.length;
    for (let k = 0; k < n; k++) {
      const a = r.poly[k], b = r.poly[(k + 1) % n], kk = key(a, b);
      const e = edges.get(kk);
      if (e) e.sides.push(r); else edges.set(kk, { a, b, sides: [r] });
    }
  }
  ctx.save();
  ctx.lineCap = 'round';
  const coasts: { a: Point; b: Point; sea: Region }[] = [];
  for (const [kk, e] of edges) {
    const a = sc(e.a), b = sc(e.b), rng = seeded(kk.length * 977 + Math.round(e.a.x * 131 + e.a.y * 71 + e.b.x * 37 + e.b.y * 13) + v.seed);
    const [p, q] = e.sides;
    ctx.beginPath(); roughLine(ctx, a, b, rng, S * 0.05);
    if (!q) {
      // the edge of what is known (or of the world)
      ctx.strokeStyle = INK; ctx.lineWidth = 1.1; ctx.globalAlpha = 0.85; ctx.setLineDash([]);
    } else if ((p.t === 'water') !== (q.t === 'water')) {
      // coastline: heavy ink, with ripples set off on the water side
      ctx.strokeStyle = INK; ctx.lineWidth = 2.1; ctx.globalAlpha = 0.95; ctx.setLineDash([]);
      coasts.push({ a: e.a, b: e.b, sea: p.t === 'water' ? p : q });
    } else if (p.t !== q.t) {
      ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.globalAlpha = blend ? 0.25 : 0.6; ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = SEPIA; ctx.lineWidth = 0.7; ctx.globalAlpha = 0.4; ctx.setLineDash([1.5, 4]);
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const { a, b, sea } of coasts) {
    const rng = seeded(Math.round(a.x * 97 + a.y * 89 + b.x * 83 + b.y * 79) + v.seed);
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    let nx = -dy / len, ny = dx / len;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    if ((sea.c.x - mx) * nx + (sea.c.y - my) * ny < 0) { nx = -nx; ny = -ny; }
    ctx.save();
    ctx.beginPath(); polyPath(ctx, sea.poly.map(sc)); ctx.clip();
    for (let k = 1; k <= 2; k++) {
      const off = k * 0.085, t0 = 0.1 * k, t1 = 1 - 0.1 * k;
      ctx.beginPath();
      roughLine(ctx, sc({ x: a.x + dx * t0 + nx * off, y: a.y + dy * t0 + ny * off }), sc({ x: a.x + dx * t1 + nx * off, y: a.y + dy * t1 + ny * off }), rng, S * 0.03);
      ctx.strokeStyle = WATER_INK; ctx.lineWidth = 1; ctx.globalAlpha = k === 1 ? 0.6 : 0.35; ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Diagonal hatching clipped to a tile (cross = both directions). */
const PENCIL = '74, 66, 58';
/** Sketch fog, never seen: no colour or ink, only faint pencil edges that break off and overshoot, and a few undecided marks. */
function frontierDistance(g: Grid, known: (i: number) => boolean): number[] {
  const d = new Array<number>(g.size).fill(Infinity);
  let front: number[] = [];
  for (let i = 0; i < g.size; i++) if (known(i)) { d[i] = 0; front.push(i); }
  for (let k = 1; front.length; k++) {
    const next: number[] = [];
    for (const i of front) for (const n of g.neighbors(i)) if (d[n] === Infinity) { d[n] = k; next.push(n); }
    front = next;
  }
  return d;
}
/** `near` is 1 beside explored land and falls to 0 a few tiles out: fewer, fainter lines the further the artist has yet to reach. */
function sketchBlank(ctx: CanvasRenderingContext2D, poly: Point[], rng: ReturnType<typeof seeded>, S: number, near: number) {
  ctx.save();
  ctx.lineCap = 'round';
  const n = poly.length;
  for (let k = 0; k < n; k++) {
    const a = poly[k], b = poly[(k + 1) % n];
    if (rng.next() < 0.12 + (1 - near) * 0.6) continue; // an edge not yet drawn
    const dx = b.x - a.x, dy = b.y - a.y;
    // one or two strokes along the edge, starting a little before the corner and stopping short or running past it
    const strokes = rng.next() < 0.45 ? 2 : 1;
    for (let s = 0; s < strokes; s++) {
      const t0 = -0.08 + rng.next() * 0.2, t1 = 0.85 + rng.next() * 0.25;
      const off = (rng.next() - 0.5) * S * 0.04;
      const nx = -dy / Math.hypot(dx, dy) * off, ny = dx / Math.hypot(dx, dy) * off;
      ctx.beginPath();
      roughLine(ctx, { x: a.x + dx * t0 + nx, y: a.y + dy * t0 + ny }, { x: a.x + dx * t1 + nx, y: a.y + dy * t1 + ny }, rng, S * 0.05);
      ctx.strokeStyle = `rgba(${PENCIL}, ${((0.13 + rng.next() * 0.14) * (0.45 + 0.75 * near)).toFixed(2)})`;
      ctx.lineWidth = 0.6 + rng.next() * 0.5;
      ctx.stroke();
    }
  }
  // now and then a loose scribble inside: a guessed coast, a half-begun hill
  if (rng.next() < 0.5 * near) {
    const cx = poly.reduce((s, p) => s + p.x, 0) / n, cy = poly.reduce((s, p) => s + p.y, 0) / n;
    const w = S * (0.18 + rng.next() * 0.16);
    ctx.beginPath();
    let x = cx - w, y = cy + (rng.next() - 0.5) * S * 0.2;
    ctx.moveTo(x, y);
    for (let s = 0; s < 3; s++) {
      const nxp = x + w * 0.66, nyp = y + (rng.next() - 0.5) * S * 0.12;
      ctx.quadraticCurveTo((x + nxp) / 2, y - S * (0.05 + rng.next() * 0.1), nxp, nyp);
      x = nxp; y = nyp;
    }
    ctx.strokeStyle = `rgba(${PENCIL}, 0.13)`; ctx.lineWidth = 0.7; ctx.stroke();
  }
  ctx.restore();
}
/** Sketch fog, remembered: the colours wash back toward the paper and loose pencil shading lies over them. */
function sketchFaded(ctx: CanvasRenderingContext2D, poly: Point[], rng: ReturnType<typeof seeded>, S: number) {
  ctx.save();
  ctx.beginPath(); polyPath(ctx, poly); ctx.clip();
  ctx.fillStyle = 'rgba(234, 220, 184, 0.62)'; ctx.fill();
  const xs = poly.map(p => p.x), ys = poly.map(p => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  // short hand-drawn shading strokes at a slightly varying slant, some left out
  ctx.lineCap = 'round';
  const gap = S * 0.12;
  for (let k = x0 - (y1 - y0); k < x1; k += gap * (0.8 + rng.next() * 0.5)) {
    if (rng.next() < 0.2) continue;
    const slant = 0.9 + rng.next() * 0.25;
    const t0 = rng.next() * 0.25, t1 = 0.7 + rng.next() * 0.3;
    const ya = y0 + (y1 - y0) * t0, yb = y0 + (y1 - y0) * t1;
    ctx.beginPath();
    ctx.moveTo(k + (y1 - ya) * slant, ya);
    ctx.lineTo(k + (y1 - yb) * slant + (rng.next() - 0.5) * S * 0.03, yb);
    ctx.strokeStyle = `rgba(${PENCIL}, ${(0.12 + rng.next() * 0.12).toFixed(2)})`;
    ctx.lineWidth = 0.6 + rng.next() * 0.4;
    ctx.stroke();
  }
  ctx.restore();
}

function hatch(ctx: CanvasRenderingContext2D, poly: { x: number; y: number }[], gap: number, color: string, cross: boolean) {
  const xs = poly.map(p => p.x), ys = poly.map(p => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  ctx.save();
  ctx.beginPath(); polyPath(ctx, poly); ctx.clip();
  ctx.strokeStyle = color; ctx.lineWidth = Math.max(0.6, gap * 0.12);
  ctx.beginPath();
  // lines on a fixed world grid (x - y = k·gap, and x + y for the cross) so neighbouring tiles' hatching lines up
  for (let k = Math.floor((x0 - y1) / gap) * gap; k <= x1 - y0; k += gap) { ctx.moveTo(k + y0, y0); ctx.lineTo(k + y1, y1); }
  if (cross) for (let k = Math.floor((x0 + y0) / gap) * gap; k <= x1 + y1; k += gap) { ctx.moveTo(k - y0, y0); ctx.lineTo(k - y1, y1); }
  ctx.stroke();
  ctx.restore();
}

/** A small health bar (health battles only); hidden at full health. */
function drawHpBar(ctx: CanvasRenderingContext2D, cx: number, y: number, w: number, h: number, frac: number, px: number) {
  if (frac >= 1) return;
  ctx.fillStyle = '#efe3c6'; ctx.fillRect(cx - w / 2, y, w, h);
  ctx.fillStyle = frac > 0.5 ? '#5a7a3a' : frac > 0.25 ? '#b08a2e' : '#8b2a1f';
  ctx.fillRect(cx - w / 2, y, w * Math.max(0, frac), h);
  ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 0.8 * px; ctx.strokeRect(cx - w / 2, y, w, h);
}
