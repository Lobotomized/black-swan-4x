// The client: the start menu.
import { GRID_SHAPES, type GridShape } from '../core/grid';
import { blockedBy } from '../core/mechanics';
import { MAP_RESOURCE_IDS } from '../core/mech/mapResources';
import { type Preset as ModePreset, PRESETS, presetMechanics, presetTree, presetTrees } from '../core/presets';
import { TREE_BLUEPRINTS, blueprintOf } from '../core/trees';
import { DEFAULT_MECHANICS, MECHANIC_IDS, type Mechanics, type SettingChoice, type ToggleChoice, isChoice, isToggle } from '../core/types';
import { type CustomSet, checkCustomSet } from '../gen/custom';
import { PLAYER_COLORS, PLAYER_NAMES } from '../gen/game';
import { numberOptions } from '../gen/setupOptions';
import type { MapType } from '../gen/map';
import { esc } from './cards';
import { loadSets, openEditor } from './editor';
import { endTrial, openStudio } from './studio/studio';
import { mapProblems, type PaintedMap } from '../gen/paintedMap';
import { startSession } from './game';
import { SETTINGS, type SettingKey, TOGGLES, needsWords } from './options';
import { showOverlay } from './overlays';
import { closeScreen } from './screens';
import { setTrees, skillTreesSection, treeSetups, wireSkillTrees } from './panels/trees';
import { LocalSession, RemoteSession } from './session';
import type { FogStyle, MapStyle } from './render';
import type { CityStyle } from './inkedCities';
import type { CityPlacement } from './blendedCities';
import type { MotionStyle } from './motion';
import type { AmbientStyle } from './ambient';
import { SURFACE_IDS, SURFACE_KEY, SURFACE_LOOKS, type SurfaceId, type SurfaceStyle } from './surface';
import { leavePhoto } from './photo';
import { MAP_LOOK_IDS, MAP_LOOKS, mapLookChoices, setMapLook, type MapLookChoice, type MapLookId } from './mapLooks';
import { $, AMBIENT_KEY, MAP_TYPE_KEY, CITY_PLACEMENT_KEY, CITY_STYLE_KEY, FOG_STYLE_KEY, MAP_STYLE_KEY, MOTION_KEY, overlay, panel, renderer, topbar, ui } from './state';
import { toast } from './toast';
import { LOOK_IDS, type LookId, applyLooks as wearLooks, lookRow, menuLookOn, menuMistSheet, menuPaintingOn, menuRoll, setLooks, wireLookRows } from './looks';
import { menuChartSVG, menuTitle } from './parchment';
import { motionLook, reducedMotion } from './motion';

export const PREBUILT_KEY = 'blackswan.prebuilt';
export const CUSTOM_KEY = 'blackswan.custom';
export interface SeatSetup { name: string; isAI: boolean }
export const SETUP_KEY = 'blackswan.setup';
export const setup: Record<SettingKey, SettingChoice> = (() => {
  const out = Object.fromEntries((Object.keys(SETTINGS) as SettingKey[]).map(k => [k, SETTINGS[k].dflt])) as Record<SettingKey, SettingChoice>;
  try { const saved = JSON.parse(localStorage.getItem(SETUP_KEY) ?? '{}'); for (const k of Object.keys(out) as SettingKey[]) if (isChoice(saved[k])) out[k] = saved[k]; } catch { /* keep defaults */ }
  return out;
})();
export const saveSetup = () => localStorage.setItem(SETUP_KEY, JSON.stringify(setup));
export const TOGGLE_KEY = 'blackswan.mechanics';
export const toggles: Record<keyof Mechanics, ToggleChoice> = (() => {
  const out = { ...DEFAULT_MECHANICS } as Record<keyof Mechanics, ToggleChoice>;
  try { const saved = JSON.parse(localStorage.getItem(TOGGLE_KEY) ?? '{}'); for (const id of MECHANIC_IDS) if (isToggle(saved[id])) out[id] = saved[id]; } catch { /* keep defaults */ }
  return out;
})();
/** Turn order is one choice of three (plus Random over all three); it sets the sequential and realtime toggles. */
export const TURN_ORDERS = [
  { id: 'simultaneous', label: 'Simultaneous', seq: false, rt: false, now: 'Everyone plans at once; orders resolve together when all have ended their turn.' },
  { id: 'sequential', label: 'One after another', seq: true, rt: false, now: 'Each player moves in turn and sees the moves before theirs; production and pondering happen at the end of each round.' },
  { id: 'realtime', label: 'Real time', seq: false, rt: true, now: 'Like simultaneous, but the turn resolves on a timer whether or not everyone is done.' },
  { id: 'random', label: 'Random', seq: 'random', rt: 'random', now: 'One of the three, decided when the match starts.' },
] as const;
export function turnOrderRow(): string {
  const cur = TURN_ORDERS.find(o => o.seq === toggles.sequential && o.rt === toggles.realtime) ?? TURN_ORDERS[0];
  return `<div class="setting">
    <div class="setting-head"><span class="setting-title">Turn order</span><span class="setting-help">How players take their turns.</span></div>
    <div class="chips">${TURN_ORDERS.map(o => `<button class="chip-opt ${o === cur ? 'on' : ''}" data-turn-order="${o.id}">${o.label}</button>`).join('')}</div>
    <div class="setting-now">${esc(cur.now)}</div>
  </div>`;
}
/** Map type: the kind of world the match is played on (it changes play: realms on different lands meet only by ship). */
const MAP_TYPE_CHOICES: { id: MapType | 'random'; label: string; now: string }[] = [
  { id: 'standard', label: 'Standard', now: 'The map as it always was: one main land holding every realm, with seas, lakes and a few small islands.' },
  { id: 'continents', label: 'Continents', now: 'Two great lands (three with five or more players), split by the sea. The realms are shared out between them, so rivals across the water are reached only by ship.' },
  { id: 'islands', label: 'Islands', now: 'Many islands: every realm starts on an island of its own, with spare islands to settle. Rivals are reached only by ship.' },
  { id: 'landmass', label: 'Huge Landmass', now: 'One huge land with only a thin rim of sea and no lakes. Every realm is on it, and every rival can be reached on foot.' },
  { id: 'lakes', label: 'Huge Landmass with lakes', now: 'One huge land with lakes scattered through it and a thin rim of sea. Every realm is on it, and every rival can be reached on foot.' },
  { id: 'random', label: 'Random', now: 'Continents, Islands, Huge Landmass or Huge Landmass with lakes, picked when the match starts.' },
];
export function mapTypeRow(): string {
  const cur = MAP_TYPE_CHOICES.find(t => t.id === ui.mapType) ?? MAP_TYPE_CHOICES[0];
  return `<div class="setting">
    <div class="setting-head"><span class="setting-title">Map type</span><span class="setting-help">The kind of world: how land and sea are laid out, and whether rivals share a land.</span></div>
    <div class="chips">${MAP_TYPE_CHOICES.map(t => `<button class="chip-opt ${t === cur ? 'on' : ''}" data-map-type="${t.id}">${t.label}</button>`).join('')}</div>
    <div class="setting-now">${esc(cur.now)}</div>
  </div>`;
}
/** How fog of war is drawn: a look only, it changes nothing in play. */
const FOG_STYLES: { id: FogStyle; label: string; now: string }[] = [
  { id: 'classic', label: 'Classic', now: 'Unexplored land is a dark cross-hatched blank; land seen before is veiled in grey-sepia.' },
  { id: 'sketch', label: 'Sketch', now: 'Unexplored land is an unfinished drawing: bare parchment with faint pencil lines. Land seen before fades toward the paper under pencil shading.' },
  { id: 'random', label: 'Random', now: 'Classic or Sketch, decided by the match seed.' },
];
export function fogStyleRow(): string {
  const cur = FOG_STYLES.find(f => f.id === renderer.fogStyle) ?? FOG_STYLES[0];
  return `<div class="setting">
    <div class="setting-head"><span class="setting-title">Fog style</span><span class="setting-help">How unexplored and remembered land is drawn. Only the look changes.</span></div>
    <div class="chips">${FOG_STYLES.map(f => `<button class="chip-opt ${f === cur ? 'on' : ''}" data-fog-style="${f.id}">${f.label}</button>`).join('')}</div>
    <div class="setting-now">${esc(cur.now)}</div>
  </div>`;
}
/** How the map is drawn: a look only, it changes nothing in play. */
const MAP_STYLES: { id: MapStyle; label: string; now: string }[] = [
  { id: 'classic', label: 'Classic', now: 'Coloured tiles, each outlined in ink.' },
  { id: 'inked', label: 'Inked', now: 'An engraved chart: thin washes on parchment, heavy inked coastlines with ripples, ruled seas, hatched forests and hills. Lines between alike tiles are only faint dots.' },
  { id: 'random', label: 'Random', now: 'Classic or Inked, decided by the match seed.' },
];
export function mapStyleRow(): string {
  const cur = MAP_STYLES.find(f => f.id === renderer.mapStyle) ?? MAP_STYLES[0];
  return `<div class="setting">
    <div class="setting-head"><span class="setting-title">Map style</span><span class="setting-help">How the map is drawn. Only the look changes.</span></div>
    <div class="chips">${MAP_STYLES.map(f => `<button class="chip-opt ${f === cur ? 'on' : ''}" data-map-style="${f.id}">${f.label}</button>`).join('')}</div>
    <div class="setting-now">${esc(cur.now)}</div>
  </div>`;
}
/** How cities and borders are drawn: a look only, it changes nothing in play. */
const CITY_STYLES: { id: CityStyle; label: string; now: string }[] = [
  { id: 'classic', label: 'Classic', now: 'Each city is a walled ring with a few roofs; borders are solid lines over a flat wash of the realm\'s colour.' },
  { id: 'inked', label: 'Inked', now: 'Each city is a small inked town that grows with its buildings, from a hamlet to a palisaded town to a walled city. Borders are painted brush lines in the realm\'s colour, with the wash pooling along the edge.' },
  { id: 'random', label: 'Random', now: 'Classic or Inked, decided by the match seed.' },
];
export function cityStyleRow(): string {
  const cur = CITY_STYLES.find(f => f.id === renderer.cityStyle) ?? CITY_STYLES[0];
  return `<div class="setting">
    <div class="setting-head"><span class="setting-title">Cities and borders</span><span class="setting-help">How cities and the land they hold are drawn. Only the look changes.</span></div>
    <div class="chips">${CITY_STYLES.map(f => `<button class="chip-opt ${f === cur ? 'on' : ''}" data-city-style="${f.id}">${f.label}</button>`).join('')}</div>
    <div class="setting-now">${esc(cur.now)}</div>
  </div>`;
}
/** Whether cities sit on their own plot or are drawn into their tile: a look only, it changes nothing in play. */
const CITY_PLACEMENTS: { id: CityPlacement; label: string; now: string }[] = [
  { id: 'top', label: 'On top', now: 'Each city sits on its own pale plot over its tile, as it always has.' },
  { id: 'blended', label: 'Blended', now: 'Each city is drawn into its tile: it stands on a clearing of trodden earth ringed in the realm\'s colour, with its tile\'s land round it: trees (and between the houses, in a wood or jungle), hills, peaks behind it, dunes and palms, reeds and pools, grass, snow drifts and pines. Its houses are drawn larger so it still stands out.' },
  { id: 'random', label: 'Random', now: 'On top or Blended, decided by the match seed.' },
];
export function cityPlacementRow(): string {
  const cur = CITY_PLACEMENTS.find(f => f.id === renderer.cityPlacement) ?? CITY_PLACEMENTS[0];
  return `<div class="setting">
    <div class="setting-head"><span class="setting-title">City placement</span><span class="setting-help">Whether cities sit on top of their tile or are drawn into its land. Only the look changes.</span></div>
    <div class="chips">${CITY_PLACEMENTS.map(f => `<button class="chip-opt ${f === cur ? 'on' : ''}" data-city-placement="${f.id}">${f.label}</button>`).join('')}</div>
    <div class="setting-now">${esc(cur.now)}</div>
  </div>`;
}
/** Animations on the map: a look only, it changes nothing in play. */
const MOTION_STYLES: { id: MotionStyle; label: string; now: string }[] = [
  { id: 'off', label: 'Off', now: 'The map moves as it always has: units slide to their new tile, the battle dice wobble, a fallen unit fades under a cross.' },
  { id: 'on', label: 'On', now: 'Units hop tile by tile along their way, attackers lunge (or their shot flies) and the blow lands, battle dice are thrown and bounce, the winner swells, the fallen topple, and newly claimed land washes over in its owner\'s colour. All under a second, so turns are not slowed. Your system\'s "reduce motion" setting keeps them off.' },
  { id: 'random', label: 'Random', now: 'Off or On, decided by the match seed.' },
];
export function motionRow(): string {
  const cur = MOTION_STYLES.find(f => f.id === renderer.motion) ?? MOTION_STYLES[0];
  return `<div class="setting">
    <div class="setting-head"><span class="setting-title">Animations</span><span class="setting-help">Motion for moves, dice, attacks and claimed land. Only the look changes.</span></div>
    <div class="chips">${MOTION_STYLES.map(f => `<button class="chip-opt ${f === cur ? 'on' : ''}" data-motion="${f.id}">${f.label}</button>`).join('')}</div>
    <div class="setting-now">${esc(cur.now)}</div>
  </div>`;
}
/** Ambient life on the map: a look only, it changes nothing in play. */
const AMBIENT_STYLES: { id: AmbientStyle; label: string; now: string }[] = [
  { id: 'off', label: 'Off', now: 'The map stays still, as before.' },
  { id: 'on', label: 'On', now: 'Birds wheel over forests, waves lap along coasts and smoke rises from capitals and cities with 2 or more buildings, only on tiles you can see. With reduce motion set on your device, they hold still.' },
  { id: 'random', label: 'Random', now: 'On or Off, decided by the match seed.' },
];
export function ambientRow(): string {
  const cur = AMBIENT_STYLES.find(f => f.id === renderer.ambientStyle) ?? AMBIENT_STYLES[0];
  return `<div class="setting">
    <div class="setting-head"><span class="setting-title">Ambient life</span><span class="setting-help">Small moving touches on the map. Only the look changes.</span></div>
    <div class="chips">${AMBIENT_STYLES.map(f => `<button class="chip-opt ${f === cur ? 'on' : ''}" data-ambient="${f.id}">${f.label}</button>`).join('')}</div>
    <div class="setting-now">${esc(cur.now)}</div>
  </div>`;
}
/** Map surface looks (terrain blending, school marks, worn roads, weather, reflections, day tint, battle scars): each a look only. */
export function surfaceRow(id: SurfaceId): string {
  const d = SURFACE_LOOKS[id], cur = renderer.surface[id];
  const opts: [SurfaceStyle, string, string][] = [['off', 'Off', 'Off: the map looks as before.'], ['on', 'On', d.on], ['random', 'Random', 'On or Off, decided by the match seed.']];
  return `<div class="setting">
    <div class="setting-head"><span class="setting-title">${d.title}</span><span class="setting-help">${esc(d.help)}</span></div>
    <div class="chips">${opts.map(([v, label]) => `<button class="chip-opt ${v === cur ? 'on' : ''}" data-surface="${id}" data-v="${v}">${label}</button>`).join('')}</div>
    <div class="setting-now">${esc(opts.find(o => o[0] === cur)![2])}</div>
  </div>`;
}
/** Map pieces and frame: one On / Off / Random row per look (unit tokens, inked pieces, frame, zoom detail, quill). */
export function mapLookRow(id: MapLookId): string {
  const def = MAP_LOOKS.find(l => l.id === id)!, cur = mapLookChoices[id];
  const chips = (['off', 'on', 'random'] as const).map(c => `<button class="chip-opt ${c === cur ? 'on' : ''}" data-map-look="${id}" data-look-choice="${c}">${c === 'off' ? 'Off' : c === 'on' ? 'On' : 'Random'}</button>`).join('');
  return `<div class="setting">
    <div class="setting-head"><span class="setting-title">${esc(def.title)}</span><span class="setting-help">${esc(def.help)}</span></div>
    <div class="chips">${chips}</div>
    <div class="setting-now">${esc(def.now[cur])}</div>
  </div>`;
}
/** A number that belongs to an option: greyed out with it. */
export const dependent = (id: keyof Mechanics, html: string) => (blockedBy(toggles, id) ? `<div class="disabled-setting">${html}</div>` : html);
export function toggleRow(id: keyof Mechanics): string {
  const d = TOGGLES[id], c = toggles[id];
  const opt = (v: ToggleChoice, label: string) => `<button class="chip-opt ${c === v ? 'on' : ''}" data-toggle="${id}" data-v="${v}">${label}</button>`;
  const blocked = blockedBy(toggles, id), needs = needsWords(id);
  return `<div class="setting ${ui.customChoice || blocked ? 'disabled-setting' : ''}">
    <div class="setting-head"><span class="setting-title">${d.title}</span><span class="setting-help">${esc(d.help)}${needs ? ` <i>${esc(needs)}</i>` : ''}</span></div>
    <div class="chips">${opt(true, d.labels?.[0] ?? 'On')}${opt(false, d.labels?.[1] ?? 'Off')}${opt('random', 'Random')}</div>
    <div class="setting-now">${esc(c === true ? d.on ?? 'On.' : c === false ? d.off : d.labels ? `${d.labels[0]} or ${d.labels[1].toLowerCase()}, decided when the match starts.` : 'On or off, decided when the match starts.')}</div>
  </div>`;
}
export const sameChoice = (a: SettingChoice, b: SettingChoice) => JSON.stringify(a) === JSON.stringify(b);
/** Preset modes: the numbers a preset sets (the rest back to their defaults, or all Random). */
export const presetSetting = (p: ModePreset, k: SettingKey): SettingChoice => (p.allRandom ? 'random' : p.settings?.[k] ?? SETTINGS[k].dflt);
/** Settings a mode does not own: changing them keeps the mode selected (Ivan's choice for map size). */
const MODE_FREE_SETTINGS: SettingKey[] = ['mapSize'];
/** The preset the menu matches right now, if any. */
export function activePreset(): ModePreset | undefined {
  return PRESETS.find(p => {
    const m = presetMechanics(p);
    return presetTree(p) === ui.prebuilt && sameChoice(presetTrees(p) as never, treeSetups() as never) && MECHANIC_IDS.every(id => m[id] === toggles[id] || TREE_SWITCHES.includes(id) || PLAYER_SWITCHES.includes(id)) && (Object.keys(SETTINGS) as SettingKey[]).every(k => MODE_FREE_SETTINGS.includes(k) || sameChoice(presetSetting(p, k), setup[k]));
  });
}
export function applyPreset(p: ModePreset) {
  const kept = Object.fromEntries(PLAYER_SWITCHES.map(id => [id, toggles[id]]));
  Object.assign(toggles, presetMechanics(p), kept);
  for (const k of Object.keys(SETTINGS) as SettingKey[]) setup[k] = presetSetting(p, k);
  setPrebuilt(presetTree(p));
  setTrees(presetTrees(p));
  if (p.shape) ui.shape = p.shape;
  else if (p.shapes) ui.shape = 'random';
  ui.shapePool = p.shapes ? [...p.shapes] : [...GRID_SHAPES];
  applyLooks(p);
  localStorage.setItem(TOGGLE_KEY, JSON.stringify(toggles)); saveSetup();
}
/** A mode's looks (Holy, Death and Nature: Sketch fog, Inked map and cities, Blended cities, Animations, Ambient life, and the map pieces and frame), saved like a click on each.
 *  Looks are not part of a mode's match, so changing one afterwards keeps the mode selected. */
function applyLooks(p: ModePreset) {
  const l = p.looks; if (!l) return;
  if (l.fogStyle) { renderer.fogStyle = l.fogStyle; localStorage.setItem(FOG_STYLE_KEY, l.fogStyle); }
  if (l.mapStyle) { renderer.mapStyle = l.mapStyle; localStorage.setItem(MAP_STYLE_KEY, l.mapStyle); }
  if (l.cityStyle) { renderer.cityStyle = l.cityStyle; localStorage.setItem(CITY_STYLE_KEY, l.cityStyle); }
  if (l.cityPlacement) { renderer.cityPlacement = l.cityPlacement; localStorage.setItem(CITY_PLACEMENT_KEY, l.cityPlacement); }
  if (l.motion) { renderer.motion = l.motion; localStorage.setItem(MOTION_KEY, l.motion); }
  if (l.ambient) { renderer.ambientStyle = l.ambient; localStorage.setItem(AMBIENT_KEY, l.ambient); }
  for (const id of SURFACE_IDS) { const s = l.surface?.[id]; if (s) { renderer.surface[id] = s; localStorage.setItem(SURFACE_KEY(id), s); } }
  if (l.screens) setLooks(l.screens as Partial<Record<LookId, string>>);
  // map pieces and frame: unit tokens, inked pieces, the frame, zoom detail, the quill
  for (const id of MAP_LOOK_IDS) { const c = l[id]; if (c) setMapLook(id, c); }
}
/** Switches about the players, not the mode: a mode leaves them as they are. */
const PLAYER_SWITCHES: (keyof Mechanics)[] = ['botPersonalities'];
/** Switches the menu sets through the skill trees and their lists, not as rows of their own. */
const TREE_SWITCHES: (keyof Mechanics)[] = ['cultureTree', 'magicTree', 'civTech', 'civTree', 'civ6Tree', 'starterTree', 'schoolTrees'];
export function setPrebuilt(v: string) { ui.prebuilt = v; localStorage.setItem(PREBUILT_KEY, v); }
export function prebuiltRow(): string {
  const opts: [string, string, string][] = [['generated', 'Generated', 'A new tree every match, made from the seed (the standard).'], ...TREE_BLUEPRINTS.map(b => [b.id, b.name, b.blurb] as [string, string, string]), ['random', 'Random', 'Any of these, chosen when the match starts.']];
  const now = opts.find(o => o[0] === ui.prebuilt) ?? opts[0];
  const bp = blueprintOf(ui.prebuilt);
  return `<div class="setting"><div class="setting-head"><span class="setting-title">Tree</span><span class="setting-help">A generated tree, or a pre-built one: the same tree in every match that picks it, chosen for balance. A pre-built tree sets its own depth and breadth.</span></div>
    <div class="chips">${opts.map(([id, name, blurb]) => `<button class="chip-opt ${ui.prebuilt === id ? 'on' : ''}" data-prebuilt="${esc(id)}" title="${esc(blurb)}">${esc(name)}</button>`).join('')}</div>
    <div class="setting-now">${esc(now[1])}: ${esc(now[2])}${bp ? ` ${bp.depth} tiers, breadth ×${bp.breadth}.` : ''}</div></div>`;
}
export function setCustom(v: string) { ui.customChoice = v; localStorage.setItem(CUSTOM_KEY, v); }
export function customRow(): string {
  const sets = loadSets();
  if (ui.customChoice && ui.customChoice !== 'random' && !sets.some(s => s.name === ui.customChoice)) setCustom('');
  if (ui.customChoice === 'random' && !sets.length) setCustom('');
  const chosen = sets.find(s => s.name === ui.customChoice);
  const now = !ui.customChoice ? 'None: content is generated (or pre-built) as usual.' : ui.customChoice === 'random' ? `Random: one of your ${sets.length} sets, picked from the seed when the match starts.` : `${chosen!.name}: its knowledge tree, units, abilities, spells, buildings and techs, and its rules (the toggles below are set by it).`;
  const c = chosen ? checkCustomSet(chosen) : null;
  return `<div class="setting"><div class="setting-head"><span class="setting-title">Custom set</span><span class="setting-help">Hand-made content from the editor, to test the engine under rules of your own. A set replaces the generated tree and every rule toggle; the map, Food abundance, monster numbers and victory numbers still come from this menu.</span></div>
    <div class="chips"><button class="chip-opt ${!ui.customChoice ? 'on' : ''}" data-custom="">None</button>${sets.map(s => `<button class="chip-opt ${ui.customChoice === s.name ? 'on' : ''}" data-custom="${esc(s.name)}">${esc(s.name)}</button>`).join('')}${sets.length ? `<button class="chip-opt ${ui.customChoice === 'random' ? 'on' : ''}" data-custom="random">Random</button>` : ''}<button class="chip-opt" id="m-editor">Open the editor…</button></div>
    <div class="setting-now">${esc(now)}${c?.broken.length ? ` <b class="bad">${c.broken.length} broken references: fix them in the editor before starting.</b>` : ''}</div></div>`;
}
/** The set a new match uses (Random picks one from the seed), or undefined. */
export function customFor(seed: number): CustomSet | undefined {
  if (!ui.customChoice) return undefined;
  const sets = loadSets();
  if (ui.customChoice === 'random') return sets.length ? sets[(Math.imul(seed >>> 0, 2654435761) >>> 0) % sets.length] : undefined;
  return sets.find(s => s.name === ui.customChoice);
}
export function showEditor(pick?: string) {
  closeScreen();
  openEditor({ root: overlay, back: showMenu, labels: TOGGLES, choose: setCustom, menuChoices: () => ({ tree: { depth: setup.depth, breadth: setup.breadth }, mechanics: { ...toggles } }) }, pick);
}
// ---------------------------------------------------------------- versions of the game (the version editor)
/** The version chosen on the menu, if one is (a set made in the version editor). */
const chosenVersion = (): CustomSet | undefined => loadSets().find(s => s.base && s.name === ui.customChoice);
/** Choose a version: the mode it was copied from sets every number and look, then the version's own numbers and map. */
export function chooseVersion(name: string) {
  const s = loadSets().find(x => x.name === name);
  const base = PRESETS.find(p => p.id === s?.base);
  if (base) applyPreset(base);
  for (const [k, v] of Object.entries(s?.numbers ?? {})) if (k in SETTINGS) setup[k as SettingKey] = v;
  saveSetup();
  setCustom(name);
  ui.paintedMap = s?.maps?.length ? s.maps[0].name : '';
}
/** The painted map a match is played on, if the version has one and it is chosen ('random': any of them, by the seed). */
export function mapFor(seed: number): PaintedMap | undefined {
  const maps = chosenVersion()?.maps ?? [];
  if (ui.paintedMap === 'random') return maps.length ? maps[(Math.imul(seed >>> 0, 2654435761) >>> 0) % maps.length] : undefined;
  return maps.find(m => m.name === ui.paintedMap);
}
function openVersions(name?: string) { closeScreen(); openStudio({ back: showMenu, choose: chooseVersion, full: showEditor }, name); }
function versionRow(): string {
  const mine = loadSets().filter(s => s.base), on = chosenVersion();
  return `<div class="setting"><div class="setting-head"><span class="setting-title">Your versions</span><span class="setting-help">Your own games: units, spells, knowledge trees and maps you made.</span></div>
    <div class="chips">${mine.map(s => `<button class="chip-opt ${on?.name === s.name ? 'on' : ''}" data-version-pick="${esc(s.name)}">${esc(s.name)}</button>`).join('')}<button class="ink-btn" id="m-versions">${mine.length ? 'Edit or make a version…' : 'Make your own version…'}</button></div>
    ${on ? `<div class="setting-now">${esc(on.name)}${on.notes ? `: ${esc(on.notes)}` : ''} <button class="ink-btn small" id="m-version-edit">Edit ${esc(on.name)}</button></div>` : ''}</div>`;
}
const mapChosen = () => !!ui.paintedMap && !!chosenVersion()?.maps?.length;
function paintedMapRow(): string {
  const maps = chosenVersion()?.maps ?? [];
  if (!maps.length) return '';
  const opts: [string, string][] = [['', 'Generated'], ...maps.map((m): [string, string] => [m.name, m.name]), ...(maps.length > 1 ? [['random', 'Random'] as [string, string]] : [])];
  const m = maps.find(x => x.name === ui.paintedMap), bad = m && mapProblems(m, ui.seats.length)[0];
  return `<div class="setting"><div class="setting-head"><span class="setting-title">Painted map</span><span class="setting-help">Play on a map from this version, or on a new generated one.</span></div>
    <div class="chips">${opts.map(([id, l]) => `<button class="chip-opt ${ui.paintedMap === id ? 'on' : ''}" data-painted="${esc(id)}">${esc(l)}</button>`).join('')}</div>
    <div class="setting-now">${bad ? `<b class="bad">${esc(m!.name)} can't be played yet: ${esc(bad)}.</b>` : m ? `${esc(m.name)}: ${m.width} × ${m.height} tiles, up to ${m.starts.length} players.` : ui.paintedMap === 'random' ? 'Any of them, picked when the match starts.' : 'A new map every match, by the settings below.'}</div></div>`;
}
export function presetRow(): string {
  const on = activePreset();
  return `<div class="setting">
    <div class="setting-head"><span class="setting-title">Mode</span><span class="setting-help">One click sets every option below to a ready-made mix. Each of them can still be changed afterwards.</span></div>
    <div class="chips">${PRESETS.map(p => `<button class="chip-opt ${on?.id === p.id ? 'on' : ''}" data-preset-mode="${p.id}" title="${esc(p.blurb)}">${esc(p.name)}</button>`).join('')}</div>
    <div class="setting-now">${on ? `${esc(on.name)}: ${esc(on.blurb)}` : 'Custom: your own mix.'}</div>
  </div>`;
}
/** The modes the main menu shows; every other mode and option is under Advanced. */
export const MAIN_MODES = ['schools', 'schoolspells', 'schooldynasty'];
export function mainModeRow(): string {
  const on = chosenVersion() ? undefined : activePreset();
  const modes = PRESETS.filter(p => MAIN_MODES.includes(p.id));
  return `<div class="setting">
    <div class="setting-head"><span class="setting-title">Mode</span><span class="setting-help">The game to play. Players, map type and map size are below; Starter, every other mode and each option are under Advanced.</span></div>
    <div class="chips">${modes.map(p => `<button class="chip-opt ${on?.id === p.id ? 'on' : ''}" data-preset-mode="${p.id}" title="${esc(p.blurb)}">${esc(p.name)}</button>`).join('')}</div>
    <div class="setting-now">${on ? `${esc(on.name)}: ${esc(on.blurb)}` : chosenVersion() ? 'Your own version, chosen below.' : 'Custom: your own mix, set under Advanced.'}</div>
  </div>`;
}
export const isExact = (k: SettingKey) => typeof setup[k] === 'number' && !SETTINGS[k].presets.some(p => sameChoice(p.value, setup[k]));
export function describeChoice(k: SettingKey): string {
  const d = SETTINGS[k], c = setup[k];
  if (c === 'random') return `Random: anywhere in ${d.range(d.full[0], d.full[1])}, rolled when the match starts.`;
  if (Array.isArray(c)) return `Rolled in ${d.range(c[0], c[1])} when the match starts.`;
  return `Exactly ${d.fmt(c)}.`;
}
export function settingRow(k: SettingKey): string {
  const d = SETTINGS[k], c = setup[k];
  const exact = isExact(k);
  const chips = d.presets.map((p, i) => `<button class="chip-opt ${sameChoice(p.value, c) ? 'on' : ''}" data-set="${k}" data-preset="${i}" title="${esc(p.tip)}">${p.label}${p.tip.length <= 12 ? `<small>${esc(p.tip)}</small>` : ''}</button>`).join('');
  const val = typeof c === 'number' ? c : Array.isArray(c) ? c[0] : d.full[0];
  return `<div class="setting">
    <div class="setting-head"><span class="setting-title">${d.title}</span><span class="setting-help">${esc(d.help)}</span></div>
    <div class="chips">${chips}
      <button class="chip-opt ${c === 'random' ? 'on' : ''}" data-set="${k}" data-random="1" title="Anything in ${esc(d.range(d.full[0], d.full[1]))}">Random<small>${esc(d.range(d.full[0], d.full[1]))}</small></button>
      <label class="chip-opt exact ${exact ? 'on' : ''}">Exact <input type="number" data-exact="${k}" min="${d.full[0]}" max="${d.full[1]}" step="${d.step}" value="${val}" /></label>
    </div>
    <div class="setting-now">${esc(describeChoice(k))}</div>
  </div>`;
}
/** The shapes a Random grid picks from, or undefined for all of them (so the standard game is unchanged). */
const shapesFor = (): GridShape[] | undefined => ui.shape !== 'random' || GRID_SHAPES.every(s => ui.shapePool.includes(s)) ? undefined : GRID_SHAPES.filter(s => ui.shapePool.includes(s));
export function defaultServer(): string {
  const saved = localStorage.getItem('blackswan.server');
  if (saved) return saved;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  // in development the client runs on Vite and the server on 8787; in production the server serves the client
  return import.meta.env.DEV || !location.host ? `${proto}://${location.hostname || 'localhost'}:8787` : `${proto}://${location.host}`;
}
/** Start menu, Charter: the sea chart behind the menu (kept while the menu is redrawn; gone once a match is shown). */
let menuDrawn = false;
function menuChart(on: boolean, drawing: boolean) {
  let el = document.getElementById('menu-chart');
  if (!on) { el?.remove(); return; }
  if (el) { el.classList.remove('drawing'); return; }
  el = document.createElement('div');
  el.id = 'menu-chart';
  el.className = drawing ? 'drawing' : '';
  el.innerHTML = menuChartSVG(menuRoll);
  overlay.before(el);
}
/** Start menu painting: Friedrich's Wanderer above the Sea of Fog behind the menu (public domain, bundled so it works offline). */
function menuPainting(on: boolean) {
  let el = document.getElementById('menu-painting');
  if (!on) { el?.remove(); return; }
  if (el) return;
  el = document.createElement('div');
  el.id = 'menu-painting';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'Wanderer above the Sea of Fog, by Caspar David Friedrich');
  el.innerHTML = '<div class="mp-caption">Caspar David Friedrich, <i>Wanderer above the Sea of Fog</i>, about 1818</div>';
  overlay.before(el);
}
/** Each time the game loads, the menu opens on the Holy, Death and Nature mode; the player can change any choice from there. */
let firstOpen = true;
export function showMenu() {
  if (firstOpen) { firstOpen = false; const first = PRESETS.find(p => p.id === MAIN_MODES[0]); if (first) applyPreset(first); }
  leavePhoto(); endTrial();
  topbar.hidden = true; panel.hidden = true; $("rules").hidden = true; ui.rulesKey = "";
  wearLooks(null);
  const saved = LocalSession.saved();
  const seatHtml = ui.seats.map((s, i) => `<div class="seat"><span class="swatch" style="background:${PLAYER_COLORS[i]}"></span>
    <input class="ink" data-seat-name="${i}" value="${esc(s.name)}" maxlength="16" aria-label="Player ${i + 1} name" />
    <span class="chips tight"><button class="chip-opt ${s.isAI ? '' : 'on'}" data-seat-kind="${i}" data-ai="0">Human</button><button class="chip-opt ${s.isAI ? 'on' : ''}" data-seat-kind="${i}" data-ai="1">AI</button></span>
    ${ui.seats.length > 2 ? `<button class="ink-btn small" data-seat-del="${i}" aria-label="Remove player">×</button>` : ''}</div>`).join('');
  const SHAPE_NAME: Record<string, string> = { random: 'Random', hex: 'Hexes', square: 'Squares', tri: 'Triangles', pent: 'Pentagons', hept: 'Heptagons', oct: 'Octagons' };
  const shapes = (['random', 'hex', 'square', 'tri', 'pent', 'hept', 'oct'] as const).map(sh => `<button class="chip-opt ${ui.shape === sh ? 'on' : ''}" data-shape="${sh}">${SHAPE_NAME[sh]}</button>`).join('');
  const pool = (['hex', 'square', 'tri', 'pent', 'hept', 'oct'] as const).filter(sh => ui.shapePool.includes(sh));
  const shapePool = ui.shape !== 'random' ? '' : `<div class="setting"><div class="setting-head"><span class="setting-title">Random grid picks from</span><span class="setting-help">Turn a shape off to leave it out of Random. At least one stays on.</span></div>
    <div class="chips">${(['hex', 'square', 'tri', 'pent', 'hept', 'oct'] as const).map(sh => `<button class="chip-opt ${pool.includes(sh) ? 'on' : ''}" data-shape-pool="${sh}">${SHAPE_NAME[sh]}</button>`).join('')}</div>
    <div class="setting-now">${pool.length === GRID_SHAPES.length ? 'Any shape, picked when the match starts.' : `${esc(pool.map(sh => SHAPE_NAME[sh]).join(', '))}, picked when the match starts.`}</div></div>`;
  const seedVal = (document.getElementById('m-seed') as HTMLInputElement | null)?.value ?? '';
  // Start menu, Charter: a charter between two rods, a sea chart drawn behind it; it draws itself once each load
  const charter = menuLookOn();
  const drawing = charter && !menuDrawn && motionLook(renderer.motion, menuRoll) === 'on' && !reducedMotion();
  if (charter) menuDrawn = true;
  const painting = menuPaintingOn();
  menuChart(charter && !painting, drawing && !painting);
  menuPainting(painting);
  showOverlay(`<div class="menu">
    ${charter ? '<div class="mc-rod top" aria-hidden="true"></div>' : ''}
    <header class="menu-head">${charter ? menuTitle('BLACK SWAN') : '<h1>BLACK SWAN</h1>'}<div class="tag">a chart of what cannot be known</div>${painting ? '<figure class="mp-plate" aria-hidden="true"><div class="mp-canvas"></div></figure>' : ''}</header>
    ${saved && saved.winner === null ? `<div class="center"><button class="ink-btn primary" id="m-continue">Continue saved match (turn ${saved.turn})</button></div>` : ''}
    <section class="menu-sec"><h2>Mode</h2>${mainModeRow()}${versionRow()}</section>
    <section class="menu-sec"><h2>Players</h2>${seatHtml}
      ${ui.seats.length < 6 ? '<button class="ink-btn small" id="m-add">+ Add player</button>' : ''}<div style="margin-top:14px">${toggleRow('botPersonalities')}</div></section>
    <section class="menu-sec"><h2>Map</h2>${paintedMapRow()}<div class="${mapChosen() ? 'disabled-setting' : ''}">${mapTypeRow()}${settingRow('mapSize')}</div></section>
    <div class="menu-start"><button class="ink-btn primary big" id="m-start">Start on this device</button>
      <div class="setting-help center">Two or more humans here play hotseat, passing the device each turn.</div></div>
    <details class="menu-sec advanced"><summary><h2>Advanced</h2></summary>
    <div class="setting-help">Every other mode, the rest of the map and each rule on its own. A change here keeps the mode above only while it still matches it.</div>
    <section class="menu-sec"><h2>Modes</h2>${presetRow()}</section>
    <section class="menu-sec"><h2>Custom content</h2>${customRow()}</section>
    <section class="menu-sec"><h2>Draft</h2>${toggleRow('draft')}${toggles.draft !== false && !ui.customChoice ? settingRow('draftCards') : ''}</section>
    <section class="menu-sec"><h2>Map</h2>
      <div class="setting"><div class="setting-head"><span class="setting-title">Grid</span><span class="setting-help">The shape of every tile.</span></div><div class="chips">${shapes}</div></div>
      ${shapePool}
      ${mapStyleRow()}
      ${motionRow()}
      <div class="setting"><div class="setting-head"><span class="setting-title">Seed</span><span class="setting-help">Leave empty for a random world. The same seed and settings make the same world.</span></div>
        <input class="ink" id="m-seed" placeholder="random" inputmode="numeric" value="${esc(seedVal)}" /></div>
      ${toggleRow('twoWorlds')}
      ${toggleRow('fog')}
      ${toggles.fog !== false ? fogStyleRow() : ''}
      ${cityStyleRow()}
      ${cityPlacementRow()}
      ${ambientRow()}
      ${SURFACE_IDS.map(surfaceRow).join('')}
      ${MAP_LOOK_IDS.map(mapLookRow).join('')}
      ${toggleRow('unitVision')}
    </section>
    <section class="menu-sec"><h2>Screens and effects</h2>${LOOK_IDS.map(lookRow).join('')}</section>
    ${skillTreesSection()}
    <section class="menu-sec"><h2>Cities</h2><div class="${toggles.civBuildings === true || toggles.civ6Buildings === true ? 'disabled-setting' : ''}">${settingRow('buildingSlots')}</div>${toggleRow('population')}${toggleRow('civGrowth')}${toggleRow('civFood')}${toggleRow('borderGrowth')}${toggleRow('production')}${toggleRow('works')}${toggleRow('workers')}${toggleRow('builderCharges')}${toggleRow('neighbourhood')}${toggleRow('districts')}${toggleRow('wonders')}${toggleRow('policies')}${toggleRow('governments')}${toggleRow('civ6Governments')}${toggleRow('civics')}${toggleRow('characters')}${toggleRow('schoolDynasty')}${toggles.schoolDynasty !== false ? dependent('schoolDynasty', settingRow('dynastyPoints') + settingRow('suitorWait')) : ''}${toggleRow('gold')}${toggleRow('civUpkeep')}${toggles.civUpkeep !== false ? dependent('civUpkeep', settingRow('freeUnits')) : ''}${toggleRow('civDeficit')}${toggleRow('housing')}${toggleRow('amenities')}${toggleRow('loyalty')}${toggleRow('governors')}${toggleRow('ages')}${toggleRow('happiness')}${toggleRow('tradeRoutes')}${toggleRow('traderRoads')}${toggleRow('greatPeople')}${toggleRow('religion')}${toggleRow('theology')}</section>
    <section class="menu-sec"><h2>Expansion</h2>${toggleRow('cityNames')}${toggleRow('settlerStart')}${toggleRow('startUnits')}${toggles.startUnits !== false ? settingRow('startUnits') : ''}${toggleRow('basicUnits')}${toggles.basicUnits !== false ? settingRow('basicUnits') : ''}${toggleRow('wideCost')}${toggles.wideCost !== false ? settingRow('wideCost') : ''}${toggleRow('cityCap')}${toggles.cityCap !== false ? settingRow('cityCap') : ''}${toggleRow('settlerCost')}${toggles.settlerCost !== false ? settingRow('settlerGrowth') : ''}</section>
    <section class="menu-sec"><h2>World</h2>${toggleRow('civTerrain')}${toggleRow('civPace')}${toggleRow('civBuildings')}${toggleRow('civWorks')}${toggleRow('civWonders')}${toggleRow('civ6Buildings')}${toggleRow('civ6Wonders')}${toggleRow('tileWonders')}${toggleRow('strategic')}${toggles.strategic !== false ? settingRow('strategic') : ''}${toggleRow('cityStates')}${toggleRow('envoys')}${toggles.cityStates !== false ? settingRow('cityStates') : ''}${toggleRow('ruins')}${toggleRow('naturalWonders')}${MAP_RESOURCE_IDS.map(id => `${toggleRow(id)}${toggles[id] !== false ? dependent(id, settingRow(id)) : ''}`).join('')}${toggleRow('seasons')}${toggles.seasons !== false ? settingRow('seasons') : ''}${toggleRow('disasters')}${toggles.disasters !== false ? dependent('disasters', settingRow('disasters')) : ''}${toggleRow('climate')}</section>
    <section class="menu-sec"><h2>Food</h2>${toggleRow('food')}<div class="${toggles.food === false ? 'disabled-setting' : ''}">${settingRow('food')}${settingRow('foodPerCity')}${settingRow('foodPerDeposit')}</div></section>
    <section class="menu-sec"><h2>Mana</h2>${toggleRow('unitMana')}<div class="${toggles.unitMana === false ? 'disabled-setting' : ''}">${settingRow('manaPool')}${settingRow('manaRegen')}${settingRow('manaUnits')}${settingRow('manaCosts')}</div></section>
    <section class="menu-sec"><h2>Unit levels</h2>${toggleRow('unitLevels')}${toggleRow('levelChoice')}${toggleRow('levelShared')}<div class="${toggles.unitLevels === false ? 'disabled-setting' : ''}">${settingRow('levelUnits')}${settingRow('levelMax')}${settingRow('levelKills')}</div></section>
    <section class="menu-sec"><h2>Turns and battles</h2>${turnOrderRow()}${toggleRow('instantMoves')}${toggleRow('actionPoints')}${toggles.realtime !== false && toggles.sequential !== true ? settingRow('tick') : ''}${toggleRow('health')}${toggleRow('civCombat')}${toggleRow('civUnits')}${toggleRow('civ6Units')}${toggleRow('civ6Combat')}${toggleRow('ranged')}${toggleRow('shootAfterMove')}${toggleRow('onePower')}${toggleRow('diceClassBonus')}${toggleRow('terrainDefense')}${toggleRow('highGround')}${toggleRow('flanking')}${toggleRow('fortifying')}${toggleRow('promotions')}${toggleRow('generals')}${toggleRow('corps')}${toggleRow('support')}${toggleRow('civilians')}${toggleRow('siegeEngines')}${toggleRow('razeCities')}</section>
    <section class="menu-sec"><h2>Diplomacy</h2>
      <div class="setting"><div class="setting-head"><span class="setting-title">Quick pick</span><span class="setting-help">Each part below is its own On / Off / Random.</span></div>
        <div class="chips"><button class="chip-opt" data-diplo="true">All on</button><button class="chip-opt" data-diplo="false">All off</button><button class="chip-opt" data-diplo="random">Random subset</button></div></div>
      ${toggleRow('peace')}${toggleRow('trade')}${toggleRow('lore')}${toggleRow('civPacts')}${toggleRow('grievances')}${toggleRow('alliances')}${toggleRow('emergencies')}
    </section>
    <section class="menu-sec"><h2>Monsters</h2>
      <div class="setting-help">Roaming beasts belong to no one. They wander near their lairs and attack nearby units. With any of them on, abilities deal with them: hunt them better (bane), tame one you beat (tame), keep them off your land (ward), call one over to your side (beckon), turn them on your rivals so they hunt their units and raid their cities (rouse), and gain thought for each one slain (bounty).</div>
      ${toggleRow('monstersLand')}${toggleRow('monstersWater')}${toggleRow('monstersAmphibious')}
      ${toggles.monstersLand !== false || toggles.monstersWater !== false || toggles.monstersAmphibious !== false ? settingRow('monsterDensity') + settingRow('monsterStrength') : ''}
    </section>
    <section class="menu-sec"><h2>Victory</h2>
      <div class="setting-help">At least one way to win is always in play: if all are off or roll off, Conquest is used. Every match shows what is in play from turn one.</div>
      ${toggleRow('winConquest')}${toggleRow('civDomination')}
      ${toggleRow('winDominion')}${toggles.winDominion !== false ? settingRow('dominionPct') : ''}
      ${toggleRow('winCentre')}
      ${toggleRow('winScore')}${toggles.winScore !== false ? settingRow('scoreTurns') : ''}
      ${toggleRow('winFood')}${toggles.winFood !== false ? dependent('winFood', settingRow('foodSurplus')) : ''}
      ${toggleRow('winStock')}${toggles.winStock !== false ? settingRow('stockpile') : ''}
      ${toggleRow('winScience')}${toggles.winScience !== false ? settingRow('sciencePct') : ''}
      ${toggleRow('winCulture')}${toggles.winCulture !== false ? dependent('winCulture', settingRow('cultureBranches')) : ''}
      ${toggleRow('winDiplo')}${toggles.winDiplo !== false ? dependent('winDiplo', settingRow('diploTurns')) + toggleRow('worldCongress') : ''}
      ${toggleRow('winReligion')}
      ${toggleRow('winWonder')}
      ${toggles.winDominion !== false || toggles.winCentre !== false || toggles.winFood !== false ? settingRow('holdTurns') : ''}
    </section>
    </details>
    <details class="menu-sec online"><summary><h2>Online</h2></summary>
      <div class="setting-help">Online play needs the Black Swan server running (npm run server). Hosting uses the settings above.</div>
      <div class="row"><input class="ink" id="m-server" value="${esc(defaultServer())}" style="flex:1;min-width:200px" aria-label="Server address" /></div>
      <div class="row"><button class="ink-btn" id="m-host">Host these seats online</button></div>
      <div class="row"><input class="ink" id="m-code" placeholder="code" style="width:96px;text-transform:uppercase" aria-label="Match code" /><input class="ink" id="m-name" placeholder="your name" style="width:140px" aria-label="Your name" /><button class="ink-btn" id="m-join">Join</button></div>
    </details>
    ${charter ? '<div class="mc-rod bottom" aria-hidden="true"></div>' : ''}
  </div>`, `wide${charter ? ` menu-charter${drawing ? ' drawing' : ''}` : ''}${menuMistSheet(painting) ? ' menu-painted' : ''}`, true);
  overlay.classList.toggle('menu-veil', charter || painting);
  overlay.querySelectorAll<HTMLInputElement>('[data-seat-name]').forEach(inp => { inp.oninput = () => { ui.seats[Number(inp.dataset.seatName)].name = inp.value; }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-seat-kind]').forEach(b => { b.onclick = () => { ui.seats[Number(b.dataset.seatKind)].isAI = b.dataset.ai === '1'; showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-seat-del]').forEach(b => { b.onclick = () => { ui.seats.splice(Number(b.dataset.seatDel), 1); showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-custom]').forEach(b => { b.onclick = () => { setCustom(b.dataset.custom!); showMenu(); }; });
  $('m-versions').onclick = () => openVersions();
  document.getElementById('m-version-edit')?.addEventListener('click', () => openVersions(ui.customChoice));
  overlay.querySelectorAll<HTMLButtonElement>('[data-version-pick]').forEach(b => { b.onclick = () => { chooseVersion(b.dataset.versionPick!); showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-painted]').forEach(b => { b.onclick = () => { ui.paintedMap = b.dataset.painted!; showMenu(); }; });
  $('m-editor').onclick = () => showEditor(ui.customChoice && ui.customChoice !== 'random' ? ui.customChoice : undefined);
  wireSkillTrees(overlay, showMenu);
  overlay.querySelectorAll<HTMLButtonElement>('[data-map-type]').forEach(b => { b.onclick = () => { ui.mapType = b.dataset.mapType as MapType | 'random'; localStorage.setItem(MAP_TYPE_KEY, ui.mapType); showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-shape]').forEach(b => { b.onclick = () => { ui.shape = b.dataset.shape as GridShape | 'random'; showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-map-style]').forEach(b => { b.onclick = () => { renderer.mapStyle = b.dataset.mapStyle as MapStyle; localStorage.setItem(MAP_STYLE_KEY, renderer.mapStyle); showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-city-style]').forEach(b => { b.onclick = () => { renderer.cityStyle = b.dataset.cityStyle as CityStyle; localStorage.setItem(CITY_STYLE_KEY, renderer.cityStyle); showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-motion]').forEach(b => { b.onclick = () => { renderer.motion = b.dataset.motion as MotionStyle; localStorage.setItem(MOTION_KEY, renderer.motion); showMenu(); }; });
  wireLookRows(overlay, showMenu);
  overlay.querySelectorAll<HTMLButtonElement>('[data-map-look]').forEach(b => { b.onclick = () => { setMapLook(b.dataset.mapLook as MapLookId, b.dataset.lookChoice as MapLookChoice); showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-city-placement]').forEach(b => { b.onclick = () => { renderer.cityPlacement = b.dataset.cityPlacement as CityPlacement; localStorage.setItem(CITY_PLACEMENT_KEY, renderer.cityPlacement); showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-ambient]').forEach(b => { b.onclick = () => { renderer.ambientStyle = b.dataset.ambient as AmbientStyle; localStorage.setItem(AMBIENT_KEY, renderer.ambientStyle); showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-surface]').forEach(b => { b.onclick = () => { const id = b.dataset.surface as SurfaceId; renderer.surface[id] = b.dataset.v as SurfaceStyle; localStorage.setItem(SURFACE_KEY(id), renderer.surface[id]); showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-fog-style]').forEach(b => { b.onclick = () => { renderer.fogStyle = b.dataset.fogStyle as FogStyle; localStorage.setItem(FOG_STYLE_KEY, renderer.fogStyle); showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-shape-pool]').forEach(b => { b.onclick = () => {
    const sh = b.dataset.shapePool as GridShape, has = ui.shapePool.includes(sh);
    if (has && ui.shapePool.length === 1) return; // at least one shape stays on
    ui.shapePool = has ? ui.shapePool.filter(s => s !== sh) : [...ui.shapePool, sh];
    showMenu();
  }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach(b => { b.onclick = () => { const k = b.dataset.set as SettingKey; setup[k] = SETTINGS[k].presets[Number(b.dataset.preset)].value; saveSetup(); showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-diplo]').forEach(b => {
    b.onclick = () => { const v = b.dataset.diplo; for (const id of ['peace', 'trade', 'lore'] as const) toggles[id] = v === 'random' ? 'random' : v === 'true'; localStorage.setItem(TOGGLE_KEY, JSON.stringify(toggles)); showMenu(); };
  });
  overlay.querySelectorAll<HTMLButtonElement>('[data-turn-order]').forEach(b => {
    b.onclick = () => { const o = TURN_ORDERS.find(x => x.id === b.dataset.turnOrder)!; toggles.sequential = o.seq; toggles.realtime = o.rt; localStorage.setItem(TOGGLE_KEY, JSON.stringify(toggles)); showMenu(); };
  });
  overlay.querySelectorAll<HTMLButtonElement>('[data-preset-mode]').forEach(b => { b.onclick = () => { if (chosenVersion()) setCustom(''); applyPreset(PRESETS.find(p => p.id === b.dataset.presetMode)!); showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach(b => {
    b.onclick = () => { const v = b.dataset.v; toggles[b.dataset.toggle as keyof Mechanics] = v === 'random' ? 'random' : v === 'true'; localStorage.setItem(TOGGLE_KEY, JSON.stringify(toggles)); showMenu(); };
  });
  overlay.querySelectorAll<HTMLButtonElement>('[data-random]').forEach(b => { b.onclick = () => { setup[b.dataset.set as SettingKey] = 'random'; saveSetup(); showMenu(); }; });
  overlay.querySelectorAll<HTMLInputElement>('[data-exact]').forEach(inp => {
    const k = inp.dataset.exact as SettingKey, d = SETTINGS[k];
    const apply = () => { const n = Number(inp.value); if (!Number.isFinite(n) || inp.value === '') return; setup[k] = Math.round(Math.min(d.full[1], Math.max(d.full[0], n)) / d.step) * d.step; setup[k] = Math.round((setup[k] as number) * 100) / 100; saveSetup(); showMenu(); };
    inp.onchange = apply;
    inp.onfocus = () => { if (!isExact(k)) { setup[k] = Number(inp.value); saveSetup(); inp.closest('.chip-opt')?.classList.add('on'); inp.closest('.chips')?.querySelectorAll('button.chip-opt').forEach(x => x.classList.remove('on')); const now = inp.closest('.setting')?.querySelector('.setting-now'); if (now) now.textContent = describeChoice(k); } };
  });
  document.getElementById('m-add')?.addEventListener('click', () => { ui.seats.push({ name: PLAYER_NAMES[ui.seats.length], isAI: true }); showMenu(); });
  document.getElementById('m-continue')?.addEventListener('click', () => startSession(new LocalSession({ resume: saved! })));
  const seedOf = () => { const s = ($<HTMLInputElement>('m-seed')).value.trim(); return s ? Number(s.replace(/\D/g, '')) || hashStr(s) : Math.floor(Math.random() * 2 ** 31); };
  const choices = () => ({ prebuilt: ui.prebuilt, trees: structuredClone(treeSetups()), mapType: ui.mapType, mechanics: { ...toggles }, ...numberOptions(setup) });
  /** the chosen custom set, unless it has broken references (then the match is not started) */
  const customOk = (seed: number): { custom?: CustomSet; map?: PaintedMap } | null => {
    const custom = customFor(seed);
    if (custom && checkCustomSet(custom).broken.length) { toast(`The custom set ${custom.name} has broken references: fix them in the editor first.`, 4000); return null; }
    const map = mapFor(seed), bad = map && mapProblems(map, ui.seats.length)[0];
    if (bad) { toast(`${map.name} can't be played yet: ${bad}.`, 5000); return null; }
    return { ...(custom ? { custom } : {}), ...(map ? { map } : {}) };
  };
  $('m-start').onclick = () => {
    if (!ui.seats.some(s => !s.isAI)) ui.seats[0].isAI = false;
    const seed = seedOf(), cu = customOk(seed);
    if (!cu) return;
    startSession(new LocalSession({ seed, players: ui.seats.map(s => ({ name: s.name || undefined, isAI: s.isAI })), shape: ui.shape === 'random' ? undefined : ui.shape, shapes: shapesFor(), ...choices(), ...cu }));
  };
  const server = () => { const u = $<HTMLInputElement>('m-server').value.trim(); localStorage.setItem('blackswan.server', u); return u; };
  $('m-host').onclick = () => { const seed = seedOf(), cu = customOk(seed); if (!cu) return; startSession(new RemoteSession(server(), { t: 'create', seed, shape: ui.shape === 'random' ? undefined : ui.shape, shapes: shapesFor(), ...choices(), ...cu, players: ui.seats.map(s => ({ name: s.name, isAI: s.isAI })) })); };
  $('m-join').onclick = () => startSession(new RemoteSession(server(), { t: 'join', code: $<HTMLInputElement>('m-code').value.trim().toUpperCase(), name: $<HTMLInputElement>('m-name').value.trim() || 'Guest' }));
}
export function hashStr(s: string) { let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) >>> 0; return h; }
