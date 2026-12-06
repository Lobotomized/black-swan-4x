// Black Swan client: menus, input, orders and panels on top of the ink map.
import { Grid } from '../core/grid';
import type { GridShape } from '../core/grid';
import type { SpellCast, DealTerms, PactKind, DiploOrder, Orders, SettingChoice, Topic } from '../core/types';
import { type Gift, GREAT_KINDS, type GreatKind, CITY_FOCI, type CityFocus, BREADTH_RANGE, SEASON_RANGE, MAP_SIZE_RANGE, DRAFT_RANGE, DEFAULT_MECHANICS, DEPTH_RANGE, DOMINION_RANGE, FOOD_RANGE, MONSTER_DENSITY_RANGE, MONSTER_STRENGTH_RANGE, HOLD_RANGE, SCORE_TURNS_RANGE, SCIENCE_PCT_RANGE, CULTURE_BRANCHES_RANGE, DIPLO_TURNS_RANGE, BASIC_UNITS_RANGE, WIDE_COST_RANGE, STRATEGIC_RANGE, FREE_UNITS_RANGE, CITY_STATES_RANGE, CITY_CAP_RANGE, SETTLER_GROWTH_RANGE, START_UNITS_RANGE, STOCK_RANGE, SURPLUS_RANGE, TICK_RANGE, type VictorySettings, isChoice, isToggle, MECHANIC_IDS, type Mechanics, type ToggleChoice } from '../core/types';
import { MECHANIC_RULES, blockedBy } from '../core/mechanics';
import type { PlayerView, ViewCity, ViewUnit } from '../core/view';
import { PRESETS, presetMechanics, presetTree, type Preset as ModePreset } from '../core/presets';
import { TREE_BLUEPRINTS, TREE_CHOICES, blueprintOf } from '../core/trees';
import { PLAYER_COLORS, PLAYER_NAMES } from '../gen/game';
import { wireFaceTips, buildingCard, effectText, esc, foodCard, foodChip, foodSVG, resChips, resourceCard, unitCard, diceRow, knowledgeCard, knowledgeDoes, DOES_NOTHING_ALONE, workCard, WORK_MARK } from './cards';
import { resourceSVG } from './ink';
import { MapRenderer } from './render';
import { LocalSession, RemoteSession, type Session, type SessionEvent } from './session';
import { openEditor, loadSets } from './editor';
import { checkCustomSet, type CustomSet } from '../gen/custom';
import { atlasSVG, focusAtlas, buildTree, enablePanZoom, treeSVG } from './tree';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>('map');
const renderer = new MapRenderer(canvas);
const panel = $('panel');
const overlay = $('overlay');
const screen = $('screen');
const topbar = $('topbar');

let session: Session | null = null;
let view: PlayerView | null = null;
let grid: Grid | null = null;

// ---------------------------------------------------------------- orders kept by the client
const goals = new Map<number, number>(); // unit → destination tile (kept across turns)
const paths = new Map<number, number[]>();
const found = new Set<number>();
/** Workers: the work each Worker is told to raise where it stands ('' stops it) */
const workOrder = new Map<number, string>();
/** Promotions: the promotion picked for a unit (sent with the orders, or at once with moves at once) */
const promoOrder = new Map<number, string>();
/** Ranged attacks: the tile each of your units, and each of your walled cities, shoots at this turn */
const shots = new Map<number, number>();
const cityShots = new Map<number, number>();
const cityBuild = new Map<number, string | null>();
/** Gold: cities whose build is bought this turn, tiles bought for cities, and a city picking a tile to buy */
const cityBuy = new Set<number>();
const cityBuyTile = new Map<number, number>();
let buyingTile: { city: number; prices: Record<number, number> } | null = null;
/** Population: a new focus picked for a city this turn */
const cityFocus = new Map<number, CityFocus>();
/** Action points: the units given an order this turn, in the order they were given (the engine pays for them in this order) */
function acting(): number[] {
  return [...new Set([...found, ...shots.keys(), ...[...paths].filter(([, p]) => p.length).map(([id]) => id), ...(view?.units.filter(u => u.movesLeft !== undefined).map(u => u.id) ?? [])])];
}
/** Moves at once (turn by turn): a move order is carried out as soon as it is given. */
function instant(): boolean {
  return !!view?.mechanics.sequential && !!view.mechanics.instantMoves && !!session?.move;
}
/** A foe's unit or city stands here (as far as you can see). */
function foeOn(tile: number): boolean {
  return !!view && (view.units.some(x => x.tile === tile && !x.mine) || view.cities.some(c => c.tile === tile && !c.mine));
}
/** Moves at once: send these moves now (and forget them as plans). */
function moveNowAll(moves: { unit: number; path: number[] }[]) {
  if (!view || !session?.move || !moves.length) return;
  for (const m of moves) paths.delete(m.unit);
  session.move({ player: view.me, units: moves, cities: [] });
}
/** Action points: may this unit take an order (it already has one, or there is a point left)? Says why not. */
function canOrder(uid: number, moving = true): boolean {
  const left = view?.units.find(u => u.id === uid)?.movesLeft;
  if (left !== undefined && left <= 0 && moving) { toast('It has no moves left this turn.', 2500); return false; }
  if (left !== undefined) return true; // its action point is spent already
  const ap = view?.ap;
  if (!ap) return true;
  const a = acting();
  if (a.includes(uid) || a.length < ap.total) return true;
  toast(`No action points left: all ${ap.total} are spent this turn. Hold another unit to free one.`, 3500);
  return false;
}
let ponderChoice: Topic | null = null;
/** Science: the goal picked this turn (sent with the orders) */
let researchChoice: string | null = null;
/** Three trees: the tree the ponder panel and the tree screen show; ponderChoice and researchChoice hold its choices, laneChoices the others' */
type UILane = 'knowledge' | 'culture' | 'magic';
let uiLane: UILane = 'knowledge';
const laneChoices: Record<UILane, { ponder: Topic | null; research: string | null }> = { knowledge: { ponder: null, research: null }, culture: { ponder: null, research: null }, magic: { ponder: null, research: null } };
/** Switch the tree being shown, keeping each tree's choices. */
function setLane(l: UILane) {
  if (l === uiLane) return;
  laneChoices[uiLane] = { ponder: ponderChoice, research: researchChoice };
  uiLane = l;
  ({ ponder: ponderChoice, research: researchChoice } = laneChoices[l]);
}
/** A tree's choices, whichever is shown. */
const choicesOf = (l: UILane) => l === uiLane ? { ponder: ponderChoice, research: researchChoice } : laneChoices[l];
/** The view of a tree: the Knowledge tree's parts of the view, or a Culture or Magic tree's. */
function laneV(l: UILane = uiLane): Pick<PlayerView, 'ponder' | 'research' | 'atlas' | 'barren'> & { name: string; mark: string; unit: string } {
  const v = view!;
  if (l === 'knowledge') return { ponder: v.ponder, research: v.research, atlas: v.atlas, barren: v.barren, name: 'Knowledge', mark: v.research ? '⚗' : '∴', unit: v.research ? 'research' : 'ponder power' };
  const lv = v.lanes.find(x => x.id === l)!;
  return { ponder: lv.ponder, research: lv.research, atlas: lv.atlas, barren: lv.barren, name: lv.name, mark: lv.mark, unit: lv.unit };
}
/** The trees in this match. */
const lanesHere = (): UILane[] => ['knowledge', ...(view?.lanes ?? []).map(l => l.id)];
/** A tree's topic, or (Science) its goal. */
function topicOf(l: UILane): Topic { const lv = laneV(l), ch = choicesOf(l); return lv.research ? ch.research ?? lv.research.target : ch.ponder ?? lv.ponder.topic; }
/** Global Effects: spells to cast when the turn ends, and the spell waiting for a target */
let pendingCasts: SpellCast[] = [];
/** Great people to use this turn */
let pendingGreats: { kind: GreatKind; city?: number }[] = [];
/** Religion: the pantheon to take or the religion to found this turn */
let pendingFaith: { pantheon?: Gift; found?: Gift } | null = null;
/** City-states: gold to give this turn */
let pendingGifts: { to: number; gold: number }[] = [];
/** City-states: the ones to go to war with this turn */
let pendingWar: number[] = [];
let aiming: string | null = null;
/** Buildings outside cities: a work waiting for its tile */
let placing: { city: number; work: string; sites: number[] } | null = null;
/** Quick order: the next tap on the map sends every unit there */
let marching = false;
/** Social policies: the policy (or branch) to adopt when the turn ends */
let pendingPolicy: string | null = null;
/** Social policies: the turn on which you chose to keep your culture for later (Next stops asking until the next turn) */
let policyLater = 0;
/** Governments: the government to take and the cards to slot when the turn ends (null: no change) */
let pendingGov: { id?: string; cards: string[] } | null = null;
/** Civics: the options picked this turn (decision id → option) */
const pendingCivics = new Map<string, 0 | 1>();
let submitted = false;
// diplomacy this turn: answers to offers, and new offers drafted
const diploAnswers = new Map<number, 'accept' | 'decline'>();
let draftOffers: Extract<DiploOrder, { kind: 'offer' }>[] = [];
let offerTo: number | null = null;

type Selection =
  | { kind: 'unit'; id: number } | { kind: 'city'; id: number } | { kind: 'tile'; tile: number }
  | { kind: 'log' } | { kind: 'ponder' } | { kind: 'diplo' } | { kind: 'victory' } | { kind: 'deal' } | { kind: 'spells' } | { kind: 'policies' } | { kind: 'greats' } | { kind: 'faith' } | { kind: 'minors' } | { kind: 'government' } | { kind: 'civics' } | { kind: 'dynasty' } | { kind: 'card'; key: string; back: Selection }
  | null;
let selection: Selection = null;
let openScreen: 'tree' | 'tech' | 'diplo' | null = null;
/** the diplomacy screen: the realm picked on the ring (its deals only), or null for all */
let diploFocus: number | null = null;

// ---------------------------------------------------------------- loop
function frame(now: number) {
  renderer.draw(now);
  requestAnimationFrame(frame);
}
function resize() { renderer.resize(); }
window.addEventListener('resize', resize);
resize();
requestAnimationFrame(frame);

// ---------------------------------------------------------------- session wiring
function startSession(s: Session) {
  session?.close?.();
  session = s;
  goals.clear(); paths.clear(); found.clear(); workOrder.clear(); promoOrder.clear(); cityBuild.clear(); cityFocus.clear(); ponderChoice = null; researchChoice = null; for (const l of ['knowledge', 'culture', 'magic'] as const) laneChoices[l] = { ponder: null, research: null }; pendingCasts = []; pendingGreats = []; pendingFaith = null; pendingGifts = []; pendingWar = []; aiming = null; placing = null; marching = false; pendingPolicy = null; pendingGov = null; pendingCivics.clear(); cityBuy.clear(); cityBuyTile.clear(); buyingTile = null;
  view = null; unseenFound.clear();
  closeScreen();
  s.subscribe(onSessionEvent);
}

function onSessionEvent(e: SessionEvent) {
  if (e.type === 'view') { clockTick = e.clock?.tick ?? 0; clockEndsAt = Date.now() + (e.clock?.ms ?? 0); return applyView(e.view); }
  if (e.type === 'handoff') return showHandoff(e.name, e.color);
  if (e.type === 'waiting') return toast(`Waiting for ${e.waitingFor.join(', ')}…`, 0);
  if (e.type === 'lobby') return showLobby(e);
  if (e.type === 'error') return toast(e.message, 5000);
}

function applyView(v: PlayerView) {
  const animate = !!view && view.me === v.me && (v.turn !== view.turn || (!!v.mechanics.sequential && !!v.mechanics.instantMoves));
  const newTurn = !view || v.turn !== view.turn || v.me !== view.me || (v.turnOrder?.step ?? 0) !== (view.turnOrder?.step ?? 0);
  const hadView = !!view;
  // Moves at once: what a move just now led to (a battle, a ruin, a city taken) is told at once
  const told = !newTurn && view && view.me === v.me && v.mechanics.sequential && v.mechanics.instantMoves
    ? v.events.filter(e => !view!.events.some(o => o.text === e.text && o.step === e.step && o.tile === e.tile)) : [];
  view = v;
  grid = new Grid(v.grid);
  overlay.hidden = true;
  topbar.hidden = false;
  renderer.setView(v, animate);
  if (newTurn) {
    submitted = false;
    paths.clear(); found.clear(); workOrder.clear(); promoOrder.clear(); shots.clear(); cityShots.clear(); cityBuild.clear(); cityFocus.clear(); ponderChoice = null; researchChoice = null; for (const l of ['knowledge', 'culture', 'magic'] as const) laneChoices[l] = { ponder: null, research: null }; pendingCasts = []; pendingGreats = []; pendingFaith = null; pendingGifts = []; pendingWar = []; aiming = null; placing = null; marching = false; pendingPolicy = null; pendingGov = null; pendingCivics.clear(); cityBuy.clear(); cityBuyTile.clear(); buyingTile = null;
    diploAnswers.clear(); draftOffers = [];
    // a pondering found something: say so (not when a saved match is opened)
    if (hadView) collectFound(v);
    // keep marching toward stored destinations
    for (const [uid, goal] of [...goals]) {
      const u = v.units.find(x => x.id === uid && x.mine);
      if (!u || u.tile === goal) { goals.delete(uid); continue; }
      const p = planPath(u, goal);
      if (!p.length) { goals.delete(uid); continue; }
      if (v.ap && acting().length >= v.ap.total) continue; // no point left this turn: it marches on next turn
      paths.set(uid, p);
    }
    // Moves at once: on your own turn, units marching somewhere carry on at once
    if (instant() && v.turnOrder?.active === v.me && v.winner === null) {
      // a march never walks into a fight on its own: a foe in the way calls it off
      for (const [uid, p] of [...paths]) if (p.some(foeOn)) { paths.delete(uid); goals.delete(uid); }
      moveNowAll([...paths].filter(([, p]) => p.length).map(([unit, path]) => ({ unit, path })));
    }
    if (!renderer.selectedUnit && !renderer.selectedCity) {
      // the first turn opens on the capital (or, with Start with a settler, on the settler that will found it)
      const home = v.cities.find(c => c.mine && c.capital)?.tile ?? (v.cities.some(c => c.mine) ? undefined : v.units.find(u => u.mine && u.canFoundHere !== undefined)?.tile ?? v.units.find(u => u.mine)?.tile);
      if (home !== undefined && v.turn <= 1) { renderer.cam.scale = Math.max(renderer.cam.scale, Math.min(70, window.innerWidth / 12)); renderer.centerOn(home); }
    }
    hideToast();
  }
  const sel = selection;
  if (sel?.kind === 'unit' && !v.units.some(u => u.id === sel.id)) selection = null;
  if (sel?.kind === 'city' && !v.cities.some(c => c.id === sel.id)) selection = null;
  renderer.plannedPaths = paths;
  drawTop();
  if (told.length) toast(told.map(e => e.text).join(' '), 6000);
  if (newTurn && v.events.length && v.turn > 1 && (!selection || selection.kind === 'log')) selection = { kind: 'log' };
  // nothing chosen to ponder: ask, and explain how it works
  if (newTurn && v.dealt && v.turn <= 1 && dealSeen !== v.seed) selection = { kind: 'deal' };
  // Start with a settler: before the capital stands, the settler comes first
  else if (newTurn && !v.cities.some(c => c.mine) && v.units.some(u => u.mine && u.canFoundHere !== undefined)) selection = { kind: 'unit', id: v.units.find(u => u.mine && u.canFoundHere !== undefined)!.id };
  else if (newTurn && needsPonder()) { setLane(laneNeedingPick()!); selection = { kind: 'ponder' }; }
  else if (newTurn && v.turn > 1 && idleCities().length && (!selection || selection.kind === 'log')) { const c = idleCities()[0]; selection = { kind: 'city', id: c.id }; }
  renderPanel();
  if (openScreen) renderScreen();
  if (v.winner !== null) showGameOver();
  else if (!v.players[v.me].alive) showDefeat();
}

// ---------------------------------------------------------------- top bar
/** The topic pondered, or (Science) the research goal. */
function currentTopic(): Topic { return topicOf(uiLane); }
function goalLabel(id: string): string {
  const v = laneV();
  return v.atlas?.find(n => n.id === id)?.name ?? v.research?.refinements.find(x => x.id === id)?.name ?? (id === v.research?.target ? v.research.targetLabel : id);
}
function topicLabel(t: Topic) {
  const lv = laneV();
  if (lv.research) return t ? goalLabel(t) : 'Choose a research goal';
  return t ? lv.ponder.topics.find(x => x.topic === t)?.label ?? t : 'Choose what to ponder';
}

const SEASON_MARK: Record<string, string> = { spring: '❀', summer: '☀', autumn: '❦', winter: '❄' };
/** The rules in play, as a strip of marks at the bottom of the map; each explains itself on hover or tap. */
const RULE_MARK: Partial<Record<keyof Mechanics, string>> = {
  food: '🌾', fog: '☁', peace: '🕊', trade: '⚖', lore: '📜', sequential: '⇄', realtime: '⏱', health: '♥',
  winConquest: '⚔', winDominion: '◩', winScore: '★', winCentre: '◎', winFood: '🍞', winStock: '⛁', winScience: '⚛', winCulture: '❦', winDiplo: '☮', evenEras: '☰', strategic: '⛓', bundles: '⧉',
  monstersLand: '🐺', monstersWater: '🐙', monstersAmphibious: '🐊', openTree: '🌳', science: '⚗', spells: '✦',
  works: '⛏', neighbourhood: '⬡', razeCities: '🔥', strictOrder: '⇢', policies: '⚑', governments: '♔', gold: '●', housing: '⌂', amenities: '♫', naturalWonders: '✺', support: '✚', civics: '⚖', characters: '♕', siegeEngines: '⛫', cultureTree: '✿', magicTree: '✦', seasons: '❄', wonders: '♜', production: '⚙', population: '☺', ruins: 'Ω', actionPoints: '◆', twoWorlds: '◎', draft: '♠', ranged: '➶', cityCap: '▣', settlerCost: '↗', startUnits: '♞', basicUnits: '⚒', wideCost: '⇲', settlerStart: '⚐', happiness: '☀', tradeRoutes: '⇄', workers: '⚒', greatPeople: '✪', religion: '☼', cityStates: '♖', worldCongress: '⚖', civGrowth: '⤴', civTerrain: '▦', civCombat: '⚔', civUnits: '♙', civTech: '⚗', civBuildings: '⌂', civWorks: '⚘', civDomination: '♛', civWonders: '⛩', civPace: '⏳', civFood: '❦', civTree: '⚛', civTechYields: '⊕', civEmbark: '⛵', civRoads: '═', civWorkerActions: '⚒', civPacts: '✍', civUpkeep: '⚖', civDeficit: '⚠', instantMoves: '➔', onePower: '⚀', terrainDefense: '⛰', flanking: '⇶', fortifying: '⛉', promotions: '★', generals: '✠', borderGrowth: '⛶',
};
let rulesKey = '';
function drawRules() {
  const el = $('rules');
  if (!view) { el.hidden = true; return; }
  const on = MECHANIC_IDS.filter(id => view!.mechanics[id] && !(id === 'realtime' && view!.mechanics.sequential) && !(id === 'science' && !view!.mechanics.openTree));
  const key = on.join(',');
  el.hidden = false;
  if (key === rulesKey) return;
  rulesKey = key;
  const tip = (id: keyof Mechanics) => { const d = TOGGLES[id]; const title = id === 'sequential' ? 'Turn order: one after another' : id === 'realtime' ? 'Turn order: real time' : id === 'health' ? 'Battles: health' : id === 'razeCities' ? 'Taken cities are destroyed' : d.title; return `${title}. ${(d.on ?? d.help)}`; };
  el.innerHTML = `<span class="rules-label">Rules</span>${on.map(id => `<button class="rule" data-rule="${id}" title="${esc(tip(id))}" aria-label="${esc(tip(id))}">${RULE_MARK[id] ?? '•'}</button>`).join('')}`;
  el.querySelectorAll<HTMLButtonElement>('[data-rule]').forEach(b => { b.onclick = () => toast(b.title, 6000); });
  // messages float above the strip
  document.documentElement.style.setProperty('--rules-h', `${el.getBoundingClientRect().height + 8}px`);
}

function drawTop() {
  drawRules();
  if (!view) return;
  const me = view.players[view.me];
  $('turn').innerHTML = `${esc(me.name)} · turn ${view.turn}`;
  $('turn').style.color = me.color;
  const res = Object.values(view.resources).map(r => `<button class="chip res" data-res="${esc(r.id)}" title="${esc(r.name)}: ${r.amount} stored, +${r.income}/turn">${resourceSVG(r.glyph, 14)} ${esc(r.name)} <b>${r.amount}</b>${r.income ? `<small>+${r.income}</small>` : ''}</button>`).join('');
  const shown = uiLane;
  const chips = lanesHere().map(l => {
    setLane(l);
    const lv = laneV(l), pw = lv.ponder.power, t = currentTopic(), tree = l === 'knowledge' ? '' : `${lv.name} tree: `;
    const h = `<button class="chip ponder lane-${l} ${pw === 0 ? 'zero' : ''} ${t ? '' : 'unset'}" ${l === 'knowledge' ? 'id="chip-ponder"' : ''} data-lane-chip="${l}" title="${esc(`${tree}${lv.research ? `research goal ${topicLabel(t)}, ${pw} ${l === 'knowledge' ? 'research' : lv.unit} per turn` : `pondering ${topicLabel(t)} with ${pw} ${lv.unit} per turn`}`)}">${l === 'knowledge' ? lv.mark : `${lv.mark}${lv.research ? '⚗' : ''}`} ${esc(topicLabel(t))} <b>+${pw}</b></button>`;
    return h;
  }).join('');
  setLane(shown);
  // Realm-wide points (pondering, culture, faith, the gold treasury, great people) are drawn apart from the ordinary resources.
  const special =
    chips +
    (view.policies ? `<button class="chip culture ${canAdoptPolicy() ? 'ready' : ''}" id="chip-culture" title="${esc(`Culture: ${view.policies.culture} stored, +${view.policies.perTurn} a turn. The next policy costs ${view.policies.cost}.`)}">✿ Culture <b>${view.policies.culture}/${view.policies.cost}</b>${view.policies.perTurn ? `<small>+${view.policies.perTurn}</small>` : ''}</button>`
 : '') +
    (view.faith ? (() => { const f = view.faith!, ready = !pendingFaith && (!f.pantheonProblem || !f.foundProblem); const next = !f.pantheon ? f.pantheonCost : !f.founder && f.founded < f.max ? f.foundCost : f.founder ? f.missionCost : 0; return `<button class="chip faith ${ready ? 'ready' : ''}" id="chip-faith" title="${esc(`Faith: ${f.amount} stored, +${f.income} a turn.${f.pantheon ? ` Pantheon: +1 ${f.words[f.pantheon]} a city.` : ''}${f.founder ? ` Your religion: +1 ${f.words[f.founder]} for every follower city.` : ''}`)}">☼ Faith <b>${f.amount}${next ? `/${next}` : ''}</b><small>+${f.income}</small></button>`; })() : '') +
    (view.gold ? `<span class="chip gold" title="${esc(`Gold: ${view.gold.amount} in the treasury, ${view.gold.net >= 0 ? '+' : '−'}${Math.abs(view.gold.net)} a turn. In: ${view.gold.income.map(x => `${x.label} +${x.amount}`).join(', ') || 'nothing'}. Upkeep: ${view.gold.upkeep.map(x => `${x.label} −${x.amount}`).join(', ') || 'none'}. ${view.gold.debt === null ? 'If the treasury runs dry, units are disbanded.' : `If the treasury runs dry, what it is short comes out of research (or culture), and after ${view.gold.debt.at} rounds in debt a unit is disbanded each round.${view.gold.debt.turns ? ` In debt for ${view.gold.debt.turns} ${view.gold.debt.turns === 1 ? 'round' : 'rounds'}.` : ''}`}`)}">● Gold <b>${goldLeft()}</b><small>${view.gold.net >= 0 ? '+' : '−'}${Math.abs(view.gold.net)}</small></span>` : '') +
    (view.greats ? (() => { const g = view.greats!, w = g.waiting.length - pendingGreats.length, top = GREAT_KINDS.reduce((a, k) => g.points[k] / Math.max(1, g.rates[k]) > g.points[a] / Math.max(1, g.rates[a]) ? k : a, GREAT_KINDS[0]); return `<button class="chip greats ${w > 0 ? 'ready' : ''}" id="chip-greats" title="${esc(`Great people: ${GREAT_KINDS.map(k => `${g.names[k]} ${g.points[k]}/${g.need} (+${g.rates[k]})`).join(', ')}.${w > 0 ? ` ${w} waiting to be used.` : ''}`)}">✪ ${w > 0 ? `<b>${w} waiting</b>` : `<b>${g.points[top]}/${g.need}</b>`}</button>`; })() : '');
  $('resources').innerHTML =
    (special ? `<span class="res-group special" title="Realm points: pondering, culture, faith, gold and great people, gathered by the whole realm">${special}</span>` : '') +
    `<span class="res-group ordinary">` +
    (view.food ? `<button class="chip res ${view.food.used >= view.food.cap ? 'full' : ''}" data-res="food" title="${esc(`Food: your cities and units eat ${view.food.used} of ${view.food.cap}. Each city eats 1, most units 1, heavy ones 2.`)}">${foodSVG(14)} Food <b>${view.food.used}/${view.food.cap}</b></button>`
      : view.supply ? `<span class="chip ${view.supply.penalty ? 'full' : ''}" title="${esc(view.supply.penalty !== undefined ? `Units / supply (5, +1 a city, +1 for every 2 citizens). Each unit past it slows every city's production by 10%, up to 70%${view.supply.penalty ? `: now −${view.supply.penalty}%` : ''}.` : 'Units / supply limit')}">Units <b>${view.supply.used}/${view.supply.cap}</b>${view.supply.penalty ? `<small> −${view.supply.penalty}%</small>` : ''}</span>` : '') +
    (view.cityStates ? (() => { const cs = view.cityStates!, f = cs.list.filter(m => m.alive && m.standing > 0).length, a = cs.list.filter(m => m.alive && m.standing === 2).length; return `<button class="chip minors" id="chip-minors" title="${esc(`City-states: ${cs.list.filter(m => m.alive).map(m => `${m.name} ${m.influence}${m.standing === 2 ? ' (your ally)' : m.standing ? ' (friend)' : ''}`).join(', ') || 'none'}.`)}">♖ <b>${f}</b>${a ? `<small> ${f === 1 ? 'friend' : 'friends'}, ${a} allied</small>` : `<small> ${f === 1 ? 'friend' : 'friends'}</small>`}</button>`; })() : '') +
    (view.happiness ? `<span class="chip happy ${view.happiness.total < 0 ? 'zero' : ''}" title="${esc(`Happiness ${view.happiness.total >= 0 ? '+' : '−'}${Math.abs(view.happiness.total)}: ${view.happiness.parts.map(x => `${x.label} ${x.amount >= 0 ? '+' : '−'}${Math.abs(x.amount)}`).join(', ') || 'no cities yet'}.${view.happiness.production ? ` Cities build ${view.happiness.production > 0 ? '+' : '−'}${Math.abs(view.happiness.production)}%.` : ''} ${view.happiness.golden ? `Golden age: ${view.happiness.golden} ${view.happiness.golden === 1 ? 'turn' : 'turns'} left.` : `Golden age: ${view.happiness.points} of ${view.happiness.need} stored.`}`)}">${view.happiness.golden ? '☀' : view.happiness.total < 0 ? '☹' : '☺'} <b>${view.happiness.total >= 0 ? '+' : '−'}${Math.abs(view.happiness.total)}</b><small>${view.happiness.golden ? `golden ${view.happiness.golden}` : `${view.happiness.points}/${view.happiness.need}`}</small></span>` : '') +
    (view.ap ? `<span class="chip ap ${acting().length >= view.ap.total ? 'full' : ''}" title="${esc(`Action points: ${view.ap.total} orders this turn (${view.ap.parts.map(x => `${x.label} ${x.amount}`).join(', ')}). Every unit you move, or that founds a city, spends one. Units without orders hold. Unspent points are lost.`)}">◆ Orders <b>${acting().length}/${view.ap.total}</b></span>` : '') +
    (view.season ? `<span class="chip season" title="${esc(`Seasons turn every ${view.season.length} turns. Only abilities that name a season care which one it is.`)}">${SEASON_MARK[view.season.name] ?? ''} ${view.season.name[0].toUpperCase() + view.season.name.slice(1)} <small>${view.season.turnsLeft} left</small></span>` : '') +
    (res || '<span class="chip"><i>no resources known yet</i></span>') + '</span>';
  $('resources').querySelectorAll<HTMLButtonElement>('[data-res]').forEach(b => { b.onclick = () => openCard(`res:${b.dataset.res}`); });
  $('resources').querySelectorAll<HTMLButtonElement>('[data-lane-chip]').forEach(b => { b.onclick = () => { const l = b.dataset.laneChip as UILane; selection = selection?.kind === 'ponder' && uiLane === l ? null : { kind: 'ponder' }; setLane(l); drawTop(); renderPanel(); }; });
  const cc = document.getElementById('chip-culture');
  if (cc) cc.onclick = () => { selection = selection?.kind === 'policies' ? null : { kind: 'policies' }; renderPanel(); };
  const cm = document.getElementById('chip-minors');
  if (cm) cm.onclick = () => { selection = selection?.kind === 'minors' ? null : { kind: 'minors' }; renderPanel(); };
  const cf = document.getElementById('chip-faith');
  if (cf) cf.onclick = () => { selection = selection?.kind === 'faith' ? null : { kind: 'faith' }; renderPanel(); };
  const cg = document.getElementById('chip-greats');
  if (cg) cg.onclick = () => { selection = selection?.kind === 'greats' ? null : { kind: 'greats' }; renderPanel(); };
  drawFoundNote();
  const end = $<HTMLButtonElement>('btn-end');
  const notMine = !!view.turnOrder && view.turnOrder.active !== view.me;
  end.disabled = submitted || view.winner !== null || !me.alive || notMine;
  const mustPick = needsPonder(), idle = idleCities().length, adopt = needsPolicy();
  end.textContent = notMine ? `${view.players[view.turnOrder!.active].name}'s turn` : submitted ? 'Waiting…' : foundPending() ? 'See what you found' : mustPick ? (view.research ? 'Pick a research goal' : 'Pick what to ponder') : idle || adopt ? 'Next' : 'End turn';
  end.title = !submitted && !mustPick && idle ? `${idle} ${idle === 1 ? 'city is' : 'cities are'} producing nothing` : !submitted && !mustPick && adopt ? 'You can adopt a policy' : '';
  end.classList.toggle('must-ponder', (mustPick || !!idle || adopt || foundPending()) && !submitted);
  $('btn-victory').classList.toggle('must-ponder', !victorySeen && view.turn <= 1);
  const sb = $<HTMLButtonElement>('btn-spells');
  sb.hidden = !view.spells;
  sb.textContent = pendingCasts.length ? `Spells (${pendingCasts.length})` : 'Spells';
  const pb = $<HTMLButtonElement>('btn-policies');
  pb.hidden = !view.policies;
  const canAdopt = canAdoptPolicy();
  pb.textContent = pendingPolicy ? 'Policies (1)' : 'Policies';
  pb.title = view.policies ? `Social policies: ${view.policies.culture} culture (+${view.policies.perTurn} a turn); the next costs ${view.policies.cost}` : '';
  pb.classList.toggle('must-ponder', canAdopt && !submitted);
  const cvb = $<HTMLButtonElement>('btn-civics');
  cvb.hidden = !view.civics;
  if (view.civics) {
    const waiting = view.civics.open.filter(c => !pendingCivics.has(c.id)).length;
    cvb.textContent = waiting ? `Civics (${waiting})` : 'Civics';
    cvb.title = waiting ? `${waiting} civic ${waiting === 1 ? 'decision waits' : 'decisions wait'} for you` : 'Civics: your ideology and the decisions you settled';
    cvb.classList.toggle('must-ponder', !!waiting && !submitted);
  }
  const dyb = $<HTMLButtonElement>('btn-dynasty');
  dyb.hidden = !view.dynasty;
  if (view.dynasty) {
    const r = view.dynasty.people.find(c => c.id === view!.dynasty!.ruler);
    dyb.title = r ? `House ${view.dynasty.house}: ${r.name}, aged ${r.age}, rules` : 'Your ruling family';
  }
  const gb = $<HTMLButtonElement>('btn-government');
  gb.hidden = !view.governments;
  if (view.governments) {
    const gv = view.governments, empty = freeSlots() > 0 && gv.deck.some(c => !c.problem && !govCards().includes(c.id) && fits([...govCards(), c.id]));
    gb.textContent = pendingGov ? 'Government •' : 'Government';
    gb.title = gv.current ? `Government: ${gv.governments.find(g => g.id === gv.current)?.name}; ${govCards().length} of ${slotTotal(govSlots())} slots filled` : 'Governments: take a government and fill its slots with policy cards';
    gb.classList.toggle('must-ponder', !submitted && !pendingGov && (!gv.current ? gv.governments.some(g => !g.problem) : empty));
  }
  // Three trees: a button for each, so every tree is one tap away
  const here = lanesHere();
  $<HTMLButtonElement>('btn-culture-tree').hidden = !here.includes('culture');
  $<HTMLButtonElement>('btn-magic-tree').hidden = !here.includes('magic');
  $('btn-book').textContent = here.length > 1 ? '∴ Knowledge' : 'Knowledge';
  for (const [id, l] of [['btn-book', 'knowledge'], ['btn-culture-tree', 'culture'], ['btn-magic-tree', 'magic']] as const) $(id).classList.toggle('on-tree', openScreen === 'tree' && uiLane === l && here.length > 1);
  drawIdle();
  const mv = $<HTMLButtonElement>('btn-march');
  // always in the bar during a match, so it can be found; greyed out until there is a unit to send
  const movers = view.units.filter(u => u.mine && u.carriedBy === undefined).length;
  mv.hidden = !view.players[view.me]?.alive;
  mv.disabled = movers === 0 || submitted;
  mv.title = movers ? `Send all your units (${movers}, settlers too) toward one place` : 'No units to send yet: train one in a city first';
  mv.classList.toggle('on-tree', marching);
  const ow = $<HTMLButtonElement>('btn-world');
  ow.hidden = (view.grid.planes ?? 1) < 2;
  ow.textContent = renderer.viewPlane() ? 'Known world' : 'Otherworld';
  const dip = $<HTMLButtonElement>('btn-diplo');
  dip.hidden = !view.diplomacy;
  const waiting = view.diplomacy?.incoming.filter(d => !diploAnswers.has(d.id)).length ?? 0;
  dip.textContent = waiting ? `Diplomacy (${waiting})` : 'Diplomacy';
  dip.classList.toggle('must-ponder', waiting > 0 && !submitted);
  // the panel starts below the top bar, however many rows it wraps to
  document.documentElement.style.setProperty('--top', `${Math.max(76, topbar.getBoundingClientRect().bottom + 8)}px`);
}

$('btn-end').onclick = () => endTurn();
/** The tree buttons: one per tree (Knowledge, and the Culture and Magic trees when they are in play); each opens its own tree. */
function openTree(l: UILane) {
  if (openScreen === 'tree' && uiLane === l) { closeScreen(); return; }
  setLane(l); openScreen = 'tree'; drawTop(); renderScreen();
}
$('btn-book').onclick = () => openTree('knowledge');
$('btn-march').onclick = () => {
  if (!view || submitted) return;
  marching = !marching;
  if (marching) { selection = null; renderPanel(); toast('Tap a tile on the map: all your units, settlers too, head there turn after turn (a settler told to found a city stays). Esc to cancel.', 0); }
  else hideToast();
  drawTop();
};
$('btn-culture-tree').onclick = () => openTree('culture');
$('btn-idle').onclick = () => nextIdleUnit();
$('btn-magic-tree').onclick = () => openTree('magic');
$('btn-tech').onclick = () => toggleScreen('tech');
$('btn-diplo').onclick = () => toggleScreen('diplo');
$('btn-world').onclick = () => { renderer.otherWorld(); drawTop(); };
$('btn-spells').onclick = () => { aiming = null; selection = selection?.kind === 'spells' ? null : { kind: 'spells' }; renderPanel(); };
$('btn-policies').onclick = () => { selection = selection?.kind === 'policies' ? null : { kind: 'policies' }; renderPanel(); };
$('btn-dynasty').onclick = () => { selection = selection?.kind === 'dynasty' ? null : { kind: 'dynasty' }; renderPanel(); };
$('btn-civics').onclick = () => { selection = selection?.kind === 'civics' ? null : { kind: 'civics' }; renderPanel(); };
$('btn-government').onclick = () => { selection = selection?.kind === 'government' ? null : { kind: 'government' }; renderPanel(); };
$('btn-victory').onclick = () => { selection = selection?.kind === 'victory' ? null : { kind: 'victory' }; renderPanel(); };
$('btn-log').onclick = () => { selection = selection?.kind === 'log' ? null : { kind: 'log' }; renderPanel(); };

/** Social policies: is there a policy you could adopt now (and none chosen yet)? */
function canAdoptPolicy(): boolean {
  const pv = view?.policies;
  return !!pv && !pendingPolicy && pv.culture >= pv.cost && pv.branches.some(b => (!b.open && !b.problem) || b.policies.some(x => !x.adopted && !x.problem));
}
/** Next asks for a policy while one can be adopted, unless you chose to keep your culture this turn. */
function needsPolicy(): boolean {
  return !!view && view.winner === null && view.players[view.me].alive && policyLater !== view.turn && canAdoptPolicy();
}
/** A turn can't end while nothing is being pondered (unless there is nothing you could ponder). */
function needsPonder(): boolean { return !!laneNeedingPick(); }
/** The first tree with nothing pondered (or no goal) while something could be: a turn can't end until it has one. */
function laneNeedingPick(): UILane | undefined {
  if (!view || !view.players[view.me].alive || view.winner !== null) return undefined;
  return lanesHere().find(l => {
    if (topicOf(l)) return false;
    const lv = laneV(l);
    if (lv.research) return !!lv.atlas?.some(n => n.open) || lv.research.refinements.length > 0;
    return lv.ponder.topics.length > 0;
  });
}
/** Your cities with nothing in production and no choice made this turn ("Nothing" picked on purpose counts as a choice). */
function idleCities(): ViewCity[] {
  if (!view || view.winner !== null || !view.players[view.me].alive) return [];
  return view.cities.filter(c => c.mine && !c.build && !cityBuild.has(c.id) && (c.buildOptions ?? []).some(o => !o.blocked));
}
function promptIdleCity(): boolean {
  const c = idleCities()[0];
  if (!c) return false;
  selection = { kind: 'city', id: c.id };
  renderPanel();
  focusTile(c.tile);
  return true;
}
/** What stands on a tile, for a shot's wording: a foe's unit, or a city. */
function targetName(tile: number): string {
  const v = view!;
  const u = v.units.find(x => x.tile === tile && x.carriedBy === undefined), c = v.cities.find(x => x.tile === tile);
  return u ? `${v.players[u.owner].name}'s ${v.unitTypes[u.type]?.name ?? 'unit'}` : c ? c.name : 'that tile';
}
function endTurn() {
  if (!view || !session || submitted) return;
  if (foundPending()) { openFound(); return; }
  if (needsPonder()) { setLane(laneNeedingPick()!); selection = { kind: 'ponder' }; drawTop(); renderPanel(); return; }
  if (promptIdleCity()) return;
  if (needsPolicy() && selection?.kind !== 'policies') { selection = { kind: 'policies' }; renderPanel(); return; }
  const orders = buildOrders();
  submitted = true;
  drawTop();
  session.submit(orders);
}

/** The orders as they stand right now. */
function buildOrders(): Orders {
  const v = view!;
  const orders: Orders = { player: v.me, units: [], cities: [] };
  const kc = choicesOf('knowledge');
  if (kc.ponder) orders.ponder = kc.ponder;
  if (kc.research !== null) orders.research = kc.research;
  for (const l of lanesHere().slice(1) as ('culture' | 'magic')[]) {
    const c = choicesOf(l);
    if (c.ponder || c.research !== null) (orders.lanes ??= {})[l] = { ...(c.ponder ? { ponder: c.ponder } : {}), ...(c.research !== null ? { research: c.research } : {}) };
  }
  if (pendingCasts.length) orders.casts = [...pendingCasts];
  if (pendingGreats.length) orders.greats = [...pendingGreats];
  if (pendingFaith) orders.religion = { ...pendingFaith };
  if (pendingGifts.length) orders.gifts = [...pendingGifts];
  if (pendingWar.length) orders.war = [...pendingWar];
  if (pendingPolicy) orders.policy = pendingPolicy;
  if (pendingCivics.size) orders.civics = [...pendingCivics].map(([id, choice]) => ({ id, choice }));
  if (pendingGov) orders.government = { ...(pendingGov.id ? { id: pendingGov.id } : {}), cards: [...pendingGov.cards] };
  if (v.diplomacy) orders.diplomacy = [...[...diploAnswers].map(([deal, kind]) => ({ kind, deal })), ...draftOffers];
  const first = acting();
  for (const u of [...v.units].sort((a, b) => (first.includes(a.id) ? first.indexOf(a.id) : 1e9) - (first.includes(b.id) ? first.indexOf(b.id) : 1e9))) {
    if (!u.mine) continue;
    const o: Orders['units'][number] = { unit: u.id };
    if (workOrder.has(u.id) && !paths.get(u.id)?.length) o.work = workOrder.get(u.id);
    if (promoOrder.has(u.id)) o.promote = promoOrder.get(u.id);
    if (found.has(u.id)) o.found = true;
    else if (shots.has(u.id)) o.shoot = shots.get(u.id);
    else if (paths.get(u.id)?.length) o.path = paths.get(u.id);
    orders.units.push(o);
  }
  for (const c of v.cities) {
    if (!c.mine) continue;
    const o: Orders['cities'][number] = { city: c.id };
    if (cityBuild.has(c.id)) o.build = cityBuild.get(c.id)!;
    if (cityFocus.has(c.id)) o.focus = cityFocus.get(c.id)!;
    if (cityShots.has(c.id)) o.shoot = cityShots.get(c.id)!;
    if (cityBuy.has(c.id)) o.buy = true;
    if (cityBuyTile.has(c.id)) o.buyTile = cityBuyTile.get(c.id)!;
    orders.cities.push(o);
  }
  return orders;
}

// ---------------------------------------------------------------- real time: countdown, and drafts so moves count without End turn
let clockEndsAt = 0, clockTick = 0;
setInterval(() => {
  const el = $('clock');
  if (!view || !clockTick || view.winner !== null) { el.hidden = true; return; }
  const left = Math.max(0, Math.ceil((clockEndsAt - Date.now()) / 1000));
  el.hidden = false;
  el.textContent = `⧗ ${left}s`;
  el.classList.toggle('urgent', left <= 3);
  if (!submitted && session?.draft && view.players[view.me].alive) session.draft(buildOrders());
}, 250);

// ---------------------------------------------------------------- pathing (client side, on known tiles)
function canStand(u: ViewUnit, t: number): boolean {
  const ter = view!.terrain[t];
  if (!ter) return false;
  if (u.domain === 'amphibious') return true;
  return (ter === 'water') === (u.domain === 'water');
}
/** A last step that isn't a normal move: boarding a carrier, or a strike across the shore. */
function specialStep(u: ViewUnit, t: number): string | null {
  const v = view!;
  const ter = v.terrain[t];
  if (!ter || canStand(u, t)) return null;
  const there = v.units.find(x => x.tile === t && x.carriedBy === undefined);
  const city = v.cities.find(c => c.tile === t);
  if (u.domain === 'land' && ter === 'water') {
    if (there?.mine && (there.carrySpace ?? 0) > 0) return 'board';
    if (there && !there.mine && v.unitTypes[u.type]?.strikesWater) return 'strike';
  }
  if (u.domain === 'water' && ter !== 'water') {
    if (there && !there.mine) return 'strike';
    if (city && !city.mine) return 'bombard';
  }
  return null;
}
/** The whole known way to a tile, over as many turns as it takes. */
function routeTo(u: ViewUnit, goal: number): number[] {
  if (!view || !grid) return [];
  const v = view;
  const pass = (t: number) => (t === goal && specialStep(u, t) !== null) || (canStand(u, t) && !v.cities.some(c => c.tile === t && !c.mine && t !== goal));
  const p = grid.path(u.tile, goal, pass);
  if (!p) return [];
  // a special step always ends the path
  const out: number[] = [];
  for (const t of p) { out.push(t); if (!canStand(u, t)) break; }
  return out;
}
/** This turn's part of the way. */
function planPath(u: ViewUnit, goal: number): number[] {
  return routeTo(u, goal).slice(0, u.movement);
}
const turnsFor = (u: ViewUnit, route: number[]) => Math.ceil(route.length / Math.max(1, u.movement));
const turnWord = (n: number) => `${n} ${n === 1 ? 'turn' : 'turns'}`;

// ---------------------------------------------------------------- route preview
/** On a touch screen the first tap on a destination previews it; a second tap on it gives the order. */
let pendingMove: number | null = null;
let lastPointer = 'mouse';
/** The selected unit of yours that a tap on this tile would send moving, if any. */
function moverFor(tile: number): ViewUnit | null {
  if (!view || submitted || aiming || placing || buyingTile || marching || selection?.kind !== 'unit') return null;
  const sid = selection.id;
  const sel = view.units.find(u => u.id === sid);
  if (!sel || !sel.mine || tile === sel.tile) return null;
  const unit = view.units.find(u => u.tile === tile && u.carriedBy === undefined);
  const boarding = unit?.mine && specialStep(sel, tile) === 'board';
  return !(unit && unit.mine) || boarding ? sel : null;
}
/** Show the route the selected unit already follows (to its destination), or nothing. */
function showRoute() {
  renderer.preview = null;
  if (!view || selection?.kind !== 'unit') return;
  const sid = selection.id;
  const u = view.units.find(x => x.id === sid);
  const gl = u && goals.get(u.id);
  if (!u || !u.mine || gl === undefined || gl === u.tile) return;
  const r = routeTo(u, gl);
  if (r.length) renderer.preview = { unit: u.id, path: r, perTurn: u.movement, firm: true };
}
/** Preview the way to a tile for the selected unit (on hover, or on a first tap). Returns the route. */
function previewTo(tile: number): number[] {
  const u = moverFor(tile);
  if (!u) { showRoute(); return []; }
  const r = routeTo(u, tile);
  if (r.length) renderer.preview = { unit: u.id, path: r, perTurn: u.movement, firm: false };
  else showRoute();
  return r;
}

// ---------------------------------------------------------------- next idle unit
/** Centre a tile in the part of the map the panel and top bar leave open (the panel is a bottom sheet on a phone, a side card on a desktop). */
function focusTile(t: number) {
  if (!grid) return;
  renderer.centerOn(t);
  const cr = canvas.getBoundingClientRect(), pr = panel.hidden ? null : panel.getBoundingClientRect();
  let x0 = cr.left, x1 = cr.right, y1 = cr.bottom;
  const y0 = Math.max(cr.top, topbar.getBoundingClientRect().bottom);
  if (pr && pr.width) {
    if (pr.top > cr.top + cr.height * 0.3) y1 = Math.min(y1, pr.top);
    else if (pr.left > cr.left + cr.width / 2) x1 = Math.min(x1, pr.left);
    else x0 = Math.max(x0, pr.right);
  }
  renderer.pan((x0 + x1) / 2 - (cr.left + cr.width / 2), (y0 + y1) / 2 - (cr.top + cr.height / 2));
}
/** Your units with nothing to do this turn: no move, no destination, not founding a city. */
function idleUnits(): ViewUnit[] {
  if (!view) return [];
  return view.units.filter(u => u.mine && u.carriedBy === undefined && u.movement > 0 && !(u.movesLeft !== undefined && u.movesLeft <= 0) && !found.has(u.id) && !workOrder.get(u.id) && !(u.working && !workOrder.has(u.id)) && !shots.has(u.id) && !paths.get(u.id)?.length && !goals.has(u.id)).sort((a, b) => a.id - b.id);
}
function drawIdle() {
  const b = $<HTMLButtonElement>('btn-idle');
  const n = view && !submitted && view.players[view.me]?.alive ? idleUnits().length : 0;
  b.hidden = n === 0;
  b.textContent = `◎ Next unit (${n})`;
}
/** Select the next (or, going back, the previous) unit with no orders and bring it into view. */
function nextIdleUnit(back = false) {
  if (!view) return;
  const list = idleUnits();
  if (!list.length) { toast('Every unit has its orders.', 1800); return; }
  const cur = selection?.kind === 'unit' ? selection.id : back ? Infinity : -1;
  const u = back ? [...list].reverse().find(x => x.id < cur) ?? list[list.length - 1] : list.find(x => x.id > cur) ?? list[0];
  aiming = null; placing = null; buyingTile = null; marching = false; pendingMove = null; hideToast();
  selection = { kind: 'unit', id: u.id };
  renderPanel(); drawTop();
  focusTile(u.tile);
}

function reachableFrom(u: ViewUnit): Set<number> {
  const out = new Set<number>();
  if (!grid || !view) return out;
  let frontier = [u.tile];
  const seen = new Set([u.tile]);
  for (let d = 0; d < u.movement; d++) {
    const next: number[] = [];
    for (const t of frontier) for (const n of grid.neighbors(t)) {
      if (seen.has(n)) continue;
      seen.add(n);
      if (canStand(u, n)) { out.add(n); next.push(n); }
      else if (specialStep(u, n)) out.add(n);
    }
    frontier = next;
  }
  return out;
}

// ---------------------------------------------------------------- input: pan, zoom, tap
const pointers = new Map<number, { x: number; y: number }>();
let dragged = false;
let pinchDist = 0;
let downAt = { x: 0, y: 0 };

canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) { dragged = false; downAt = { x: e.clientX, y: e.clientY }; }
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinchDist = Math.hypot(a.x - b.x, a.y - b.y); }
});
canvas.addEventListener('pointermove', e => {
  const prev = pointers.get(e.pointerId);
  if (!prev) {
    const r = canvas.getBoundingClientRect();
    renderer.hoverTile = e.pointerType === 'mouse' ? renderer.tileAt(e.clientX - r.left, e.clientY - r.top) : null;
    if (e.pointerType === 'mouse') { if (renderer.hoverTile !== null) previewTo(renderer.hoverTile); else showRoute(); }
    showDepositTip(renderer.hoverTile, e.clientX, e.clientY);
    return;
  }
  const cur = { x: e.clientX, y: e.clientY };
  if (pointers.size === 1) {
    if (Math.hypot(cur.x - downAt.x, cur.y - downAt.y) > 6) dragged = true;
    if (dragged) renderer.pan(cur.x - prev.x, cur.y - prev.y);
    if (dragged) depositTip.hidden = true;
  } else if (pointers.size === 2) {
    pointers.set(e.pointerId, cur);
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    const r = canvas.getBoundingClientRect();
    if (pinchDist) renderer.zoomAt((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, d / pinchDist);
    pinchDist = d; dragged = true;
    return;
  }
  pointers.set(e.pointerId, cur);
});
canvas.addEventListener('pointerleave', e => { renderer.hoverTile = null; showDepositTip(null, 0, 0); if (e.pointerType === 'mouse') showRoute(); });

/** Hovering a tile with a known resource deposit names the resource and says who works it. */
wireFaceTips();
const depositTip = document.createElement('div');
depositTip.className = 'map-tip';
depositTip.hidden = true;
document.body.appendChild(depositTip);
function showDepositTip(tile: number | null, x: number, y: number) {
  const v = view;
  const d = v && tile !== null ? v.deposits[tile] : null;
  const r = v && d ? v.resources[d] : undefined;
  const food = v && tile !== null ? v.foodDeposits[tile] : 0;
  const nw = v && tile !== null ? v.naturalWonders?.find(x => x.tile === tile) : undefined;
  if (!v || tile === null || (!r && !food && !nw)) { depositTip.hidden = true; return; }
  const city = v.cities.find(c => c.id === v.owner[tile]);
  let html = '';
  if (r) {
    const who = city?.mine ? `${esc(city.name)} gathers it: +2 each turn` : city ? `held by ${esc(v.players[city.owner].name)}` : 'no city works it';
    const need = r.neededBy.length ? `<br><span class="muted">Needed by ${r.neededBy.map(n => esc(n.name)).join(', ')}</span>` : '';
    html += `${resourceSVG(r.glyph, 16)} <b>${esc(r.name)}</b> deposit<br><span class="muted">${who}. You have ${r.amount}.</span>${need}`;
  }
  if (food) {
    const who = city?.mine ? `${esc(city.name)} works it: +${v.foodPerDeposit} Food limit` : city ? `held by ${esc(v.players[city.owner].name)}` : 'no city works it yet';
    const left = city ? `${food} turn${food === 1 ? '' : 's'} of harvest left${v.visible[tile] ? '' : ' when last seen'}` : `${food} turns of harvest; it runs down only while a city works it`;
    html += `${r ? '<hr>' : ''}${foodSVG(16, food <= 5)} <b>Food</b> deposit<br><span class="muted">${who}. ${left}.</span>`;
  }
  if (nw) html = `✺ <b>${esc(nw.name)}</b>, a natural wonder<br><span class="muted">${nw.foundBy !== null ? `Found by ${esc(v.players[nw.foundBy]?.name ?? 'a realm')}` : `The first to come near gains: ${esc(nw.find)}`}. Cities beside it gain: ${nw.gift.map(esc).join(' ')}</span>${html ? '<hr>' + html : ''}`;
  depositTip.innerHTML = html;
  depositTip.hidden = false;
  const w = depositTip.offsetWidth, ht = depositTip.offsetHeight;
  depositTip.style.left = `${Math.min(x + 14, window.innerWidth - w - 8)}px`;
  depositTip.style.top = `${Math.min(y + 14, window.innerHeight - ht - 8)}px`;
}
const up = (e: PointerEvent) => {
  const had = pointers.has(e.pointerId);
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchDist = 0;
  if (had && pointers.size === 0 && !dragged) {
    const r = canvas.getBoundingClientRect();
    const t = renderer.tileAt(e.clientX - r.left, e.clientY - r.top);
    lastPointer = e.pointerType;
    if (t !== null) onTap(t);
  }
};
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); pinchDist = 0; });
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const r = canvas.getBoundingClientRect();
  renderer.zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.12 : 1 / 1.12);
}, { passive: false });
window.addEventListener('keydown', e => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  if (e.key === 'Enter' && !openScreen) endTurn();
  if (e.key === 'Tab' && view && overlay.hidden && !openScreen && !(e.target as HTMLElement).closest?.('#panel, #screen')) { e.preventDefault(); nextIdleUnit(e.shiftKey); return; }
  if (e.key === 'Escape' && pendingMove !== null) { pendingMove = null; hideToast(); showRoute(); return; }
  if (e.key === 'Escape' && marching) { marching = false; hideToast(); drawTop(); return; }
  if (e.key === 'Escape' && buyingTile) { const c = buyingTile.city; buyingTile = null; hideToast(); selection = { kind: 'city', id: c }; renderPanel(); return; }
  if (e.key === 'Escape') { if (placing) { const c = placing.city; placing = null; hideToast(); selection = { kind: 'city', id: c }; renderPanel(); } else if (aiming) { aiming = null; hideToast(); renderPanel(); } else if (openScreen) closeScreen(); else { selection = null; renderPanel(); } }
});

/** Quick order: every unit of yours (settlers too, but not a unit told to found a city) heads for this tile, and keeps going on the turns after. */
function marchAll(tile: number) {
  const v = view!;
  marching = false;
  let sent = 0, stuck = 0, noPoints = 0;
  const ap = v.ap;
  for (const u of v.units.filter(x => x.mine && x.carriedBy === undefined && !found.has(x.id) && !shots.has(x.id) && x.tile !== tile).sort((a, b) => a.id - b.id)) {
    const p = planPath(u, tile);
    if (!p.length) { stuck++; continue; }
    // Moves at once: a unit that has moved this turn sets off next turn
    if (u.movesLeft !== undefined && u.movesLeft <= 0) { if (canStand(u, tile)) goals.set(u.id, tile); noPoints++; continue; }
    if (ap && !acting().includes(u.id) && acting().length >= ap.total) { noPoints++; goals.set(u.id, tile); continue; }
    paths.set(u.id, p);
    if (canStand(u, tile) && !(instant() && foeOn(tile))) goals.set(u.id, tile); else goals.delete(u.id);
    sent++;
  }
  if (instant()) moveNowAll([...paths].filter(([id, p]) => p.length && v.units.some(u => u.id === id && u.mine && !(u.movesLeft !== undefined && u.movesLeft <= 0))).map(([unit, path]) => ({ unit, path })));
  toast(`${sent} ${sent === 1 ? 'unit heads' : 'units head'} there${noPoints ? `; ${noPoints} more set off as action points allow` : ''}${stuck ? `; ${stuck} can't find a way` : ''}.`, 4000);
  drawTop(); renderPanel();
}

function onTap(tile: number) {
  if (!view) return;
  const v = view;
  if (aiming) { aimAt(tile); return; }
  if (placing) { placeAt(tile); return; }
  if (buyingTile) { buyTileAt(tile); return; }
  if (marching) { marchAll(tile); return; }
  const unit = v.units.find(u => u.tile === tile && u.carriedBy === undefined);
  const city = v.cities.find(c => c.tile === tile);
  // Ranged attacks: with a shooter selected, a marked foe in range is shot (again: the shot is called off)
  if (!submitted && selection?.kind === 'unit') {
    const sid = selection.id, su = v.units.find(u => u.id === sid);
    if (su?.mine && su.targets?.includes(tile)) {
      if (shots.get(su.id) === tile) { shots.delete(su.id); toast('Shot called off.', 1500); }
      else { if (!canOrder(su.id)) return; shots.set(su.id, tile); paths.delete(su.id); goals.delete(su.id); found.delete(su.id); toast(`${v.unitTypes[su.type]?.name ?? 'It'} will shoot at ${targetName(tile)} when the turn ends (instead of moving).`, 3000); }
      renderPanel(); return;
    }
  }
  if (!submitted && selection?.kind === 'city') {
    const cid = selection.id, sc = v.cities.find(c => c.id === cid);
    if (sc?.mine && sc.targets?.includes(tile)) {
      if (cityShots.get(sc.id) === tile) { cityShots.delete(sc.id); toast('Shot called off.', 1500); }
      else { cityShots.set(sc.id, tile); toast(`${sc.name} will shoot at ${targetName(tile)} when the turn ends.`, 3000); }
      renderPanel(); return;
    }
  }
  if (selection?.kind === 'unit') {
    const sel = v.units.find(u => u.id === (selection as { id: number }).id);
    const boarding = sel && unit?.mine && specialStep(sel, tile) === 'board';
    // Support units: a support unit joins a fighter, or a fighter takes a lone support unit along
    const fighter = (x: ViewUnit) => !x.support && x.domain !== 'water' && !x.carrySpace && !v.unitTypes[x.type]?.canFound && x.escort === undefined;
    const joining = !!sel && !!unit?.mine && unit.id !== sel.id && ((!!sel.support && fighter(unit)) || (!!unit.support && fighter(sel)));
    if (sel && sel.mine && tile !== sel.tile && (!(unit && unit.mine) || boarding || joining) && !submitted) {
      // order a move; on a touch screen the first tap shows the way and how long it takes
      if (lastPointer !== 'mouse' && pendingMove !== tile) {
        const r = previewTo(tile);
        if (r.length) { pendingMove = tile; toast(`${turnWord(turnsFor(sel, r))} to get there. Tap again to go.`, 0); }
        else { pendingMove = null; toast(sel.domain === 'water' ? 'No known waterway there.' : 'No known way there.', 2000); }
        return;
      }
      if (pendingMove !== null) { pendingMove = null; hideToast(); }
      if (!canOrder(sel.id)) return;
      // Moves at once: no attack on a realm you are at peace with (say so, rather than nothing happening)
      if (instant()) {
        const foe = v.units.find(x => x.tile === tile && !x.mine)?.owner ?? v.cities.find(c => c.tile === tile && !c.mine)?.owner;
        const until = foe !== undefined ? v.players[foe]?.truceUntil : undefined;
        if (foe !== undefined && until !== undefined && until > v.turn) { toast(`You are at peace with ${v.players[foe].name}${until < 1e8 ? ` until turn ${until}` : ''}: no attacks on them.`, 4000); return; }
      }
      found.delete(sel.id); workOrder.delete(sel.id);
      const p = planPath(sel, tile);
      // Moves at once: an attack is a one-off, not a destination to keep marching on next turn
      if (p.length) { paths.set(sel.id, p); if (canStand(sel, tile) && !(instant() && foeOn(tile))) goals.set(sel.id, tile); else goals.delete(sel.id); if (instant()) moveNowAll([{ unit: sel.id, path: p }]); }
      else toast(sel.domain === 'water' ? 'No known waterway there.' : 'No known way there.', 2000);
      renderPanel();
      return;
    }
    if (sel && tile === sel.tile && city?.mine) { selection = { kind: 'city', id: city.id }; renderPanel(); return; }
  }
  if (pendingMove !== null) { pendingMove = null; hideToast(); }
  if (unit) selection = { kind: 'unit', id: unit.id };
  else if (city) selection = { kind: 'city', id: city.id };
  else selection = { kind: 'tile', tile };
  renderPanel();
}

// ---------------------------------------------------------------- panels
function openCard(key: string) {
  const back = selection?.kind === 'card' ? selection.back : selection;
  selection = { kind: 'card', key, back };
  renderPanel();
}

function renderPanel() {
  if (view?.ap) drawTop(); // the orders chip counts the moves given so far
  renderer.selectedUnit = selection?.kind === 'unit' ? selection.id : null;
  renderer.selectedCity = selection?.kind === 'city' ? selection.id : null;
  renderer.reachable = new Set();
  renderer.sites = new Set(placing?.sites ?? (buyingTile ? Object.keys(buyingTile.prices).map(Number) : []));
  // Ranged attacks: the selected shooter's targets, and every shot planned this turn
  const selU = selection?.kind === 'unit' ? view?.units.find(u => u.id === (selection as { id: number }).id) : undefined;
  const selC = selection?.kind === 'city' ? view?.cities.find(c => c.id === (selection as { id: number }).id) : undefined;
  renderer.targets = new Set(!submitted ? (selU?.mine ? selU.targets : selC?.mine ? selC.targets : undefined) ?? [] : []);
  renderer.shots = [...[...shots].map(([id, to]) => ({ from: view?.units.find(u => u.id === id)?.tile ?? -1, to })), ...[...cityShots].map(([id, to]) => ({ from: view?.cities.find(c => c.id === id)?.tile ?? -1, to }))].filter(s => s.from >= 0);
  showRoute(); drawIdle();
  if (!placing && !buyingTile && selection?.kind === 'city') {
    const sc = view?.cities.find(x => x.id === (selection as { id: number }).id);
    if (sc?.pop) renderer.sites = new Set(sc.pop.plans[cityFocus.get(sc.id) ?? sc.pop.focus].worked);
  }
  if (!view || !selection) { panel.hidden = true; return; }
  panel.hidden = false;
  let html = '<button class="close" id="pclose" aria-label="Close">×</button>';
  if (selection.kind === 'unit') {
    const u = view.units.find(x => x.id === (selection as { id: number }).id);
    if (!u) { panel.hidden = true; return; }
    if (u.mine && !submitted) renderer.reachable = reachableFrom(u);
    html += unitPanel(u);
  } else if (selection.kind === 'city') {
    const c = view.cities.find(x => x.id === (selection as { id: number }).id);
    if (!c) { panel.hidden = true; return; }
    html += cityPanel(c);
  } else if (selection.kind === 'tile') html += tilePanel(selection.tile);
  else if (selection.kind === 'log') html += logPanel();
  else if (selection.kind === 'ponder') html += ponderPanel();
  else if (selection.kind === 'diplo') html += diploPanel();
  else if (selection.kind === 'spells') html += spellPanel();
  else if (selection.kind === 'policies') html += policyPanel();
  else if (selection.kind === 'greats') html += greatsPanel();
  else if (selection.kind === 'faith') html += faithPanel();
  else if (selection.kind === 'minors') html += minorsPanel();
  else if (selection.kind === 'government') html += governmentPanel();
  else if (selection.kind === 'civics') html += civicsPanel();
  else if (selection.kind === 'dynasty') html += dynastyPanel();
  else if (selection.kind === 'victory') { html += victoryPanel(); victorySeen = true; drawTop(); }
  else if (selection.kind === 'deal') html += dealPanel();
  else if (selection.kind === 'card') html += cardPanel(selection.key, selection.back);
  panel.innerHTML = html;
  $('pclose').onclick = () => { selection = null; renderPanel(); };
  wirePanel();
  keepSelectionVisible();
}

/** On phones the panel is a bottom sheet: slide the map so the selected thing stays above it. */
function keepSelectionVisible() {
  if (!view || !grid || window.innerWidth > 760) return;
  const sel = selection;
  const tile = sel?.kind === 'unit' ? view.units.find(u => u.id === sel.id)?.tile : sel?.kind === 'city' ? view.cities.find(c => c.id === sel.id)?.tile : sel?.kind === 'tile' ? sel.tile : undefined;
  if (tile === undefined) return;
  const top = panel.getBoundingClientRect().top;
  const p = renderer.toScreen(grid.center(tile));
  if (p.y > top - 60) renderer.pan(0, (top * 0.45) - p.y);
}

function cardHTML(key: string): string {
  const v = view!;
  const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  if (kind === 'unit') return unitCard(v, id);
  if (kind === 'building') {
    const city = selection?.kind === 'card' && selection.back?.kind === 'city' ? v.cities.find(c => c.id === (selection as { back: { id: number } }).back.id) : undefined;
    return buildingCard(v, id, city && !v.mechanics.civBuildings ? { used: city.buildings.filter(b => !v.buildings[b]?.wonder).length, max: 4 } : undefined);
  }
  if (kind === 'work') return workCard(v, id);
  if (kind === 'res' && id === 'food') return foodCard(v);
  if (kind === 'res') return resourceCard(v, id);
  if (kind === 'know') return knowledgeCard(v, id, cardHTML);
  if (kind === 'topic') {
    const led = v.knowledge.filter(k => k.from === id);
    const label = id.startsWith('terrain:') ? id.slice(8)[0].toUpperCase() + id.slice(9) : id;
    return `<h2>◌ ${esc(label)}</h2><div class="meta">a topic you pondered</div><p>Pondering the ${esc(label.toLowerCase())} itself does nothing. It is a place to look for discoveries.</p>` +
      (led.length ? `<h3>It led to</h3><ul class="abilities">${led.map(k => `<li><a href="#" data-card="know:${esc(k.id)}">${esc(k.name)}</a>: ${esc(knowledgeDoes(v, k.id)[0]?.text ?? DOES_NOTHING_ALONE)}</li>`).join('')}</ul>` : '');
  }
  if (kind === 'tech') {
    const u = v.upgrades[Number(id)];
    if (!u) return '';
    const subj = u.subject.unit ? v.unitTypes[u.subject.unit]?.name : u.subject.building ? v.buildings[u.subject.building]?.name : u.subject.resource ? v.resources[u.subject.resource]?.name : '';
    return `<h2>▲ ${esc(u.name)}</h2><div class="meta">upgrade${subj ? ` of ${esc(subj)}` : ''} · turn ${u.turn}</div><ul class="abilities">${u.changes.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` +
      (u.subject.unit ? `<p><a href="#" data-card="unit:${esc(u.subject.unit)}">See ${esc(subj ?? 'the unit')}</a></p>` : '');
  }
  if (kind === 'effect') {
    const e = v.effects[id];
    if (!e) return '';
    const host = Object.values(v.unitTypes).find(t => t.effects.includes(id) || [...t.attack, ...t.defense].some(f => f?.effect === id));
    const hostB = Object.values(v.buildings).find(b => b.effects.includes(id));
    return `<h2>∴ ${esc(e.name || 'Ability')}</h2><div class="meta">${host ? `ability of ${esc(host.name)}` : hostB ? `effect of ${esc(hostB.name)}` : 'ability'}${e.gatedBy.length ? ` · revealed by ${esc(e.gatedBy.map(g => v.knowledge.find(k => k.id === g)?.name ?? '').join(', '))}` : ''}</div><p>${esc(e.text)}</p>` +
      (host ? `<p><a href="#" data-card="unit:${esc(host.id)}">See ${esc(host.name)}</a></p>` : hostB ? `<p><a href="#" data-card="building:${esc(hostB.id)}">See ${esc(hostB.name)}</a></p>` : '');
  }
  return '';
}

function cardPanel(key: string, back: Selection): string {
  const backLabel = back?.kind === 'city' ? view!.cities.find(c => c.id === back.id)?.name : back?.kind === 'unit' ? 'unit' : back?.kind === 'tile' ? 'tile' : back?.kind === 'ponder' ? 'pondering' : null;
  return (backLabel ? `<button class="back" id="pback">‹ ${esc(backLabel)}</button>` : '') + cardHTML(key);
}

function unitPanel(u: ViewUnit): string {
  const v = view!;
  const t = v.unitTypes[u.type];
  let h = unitCard(v, u.type, u);
  if (u.maxHp) h += hpBar(u.hp ?? u.maxHp, u.maxHp);
  const hostOf = u.carriedBy !== undefined ? v.units.find(x => x.id === u.carriedBy) : undefined;
  if (u.support && hostOf && !hostOf.support && hostOf.domain !== 'water') h += `<p class="muted">Escorting ${esc(v.unitTypes[hostOf.type]?.name ?? 'a unit')}: it moves with it, and its abilities work through it. Tap a tile next to it to step away.</p>`;
  else if (u.carriedBy !== undefined) h += `<p class="muted">Aboard a ship. Tap the shore next to it to step off.</p>`;
  if (u.support && u.carriedBy === undefined) h += `<p class="muted">A support unit: it never attacks. Move it onto one of your fighters (or a fighter onto it) to join it: it then moves with it and lends it its abilities. Left alone beside an enemy, it is captured.</p>`;
  if (u.escort !== undefined) { const e = v.units.find(x => x.id === u.escort); h += `<p class="muted">Escorted by ${esc(v.unitTypes[e?.type ?? '']?.name ?? 'a support unit')}: its abilities work through this unit.</p>`; }
  if (u.cargo.length) h += `<p class="muted">Carrying ${u.cargo.map(id => esc(v.unitTypes[v.units.find(x => x.id === id)?.type ?? '']?.name ?? 'a unit')).join(', ')}.</p>`;
  if (!u.mine) return h;
  h += `<h3>Orders</h3>`;
  const p = paths.get(u.id);
  const last = p?.length ? p[p.length - 1] : undefined;
  const special = last !== undefined ? specialStep(u, last) : null;
  const there = last !== undefined ? v.units.find(x => x.tile === last && x.carriedBy === undefined && x.mine && x.id !== u.id) : undefined;
  const what = there && (u.support || there.support) ? `then ${u.support ? 'join' : 'take along'} the ${esc(v.unitTypes[there.type]?.name ?? 'unit')}` : special === 'board' ? 'then board the ship' : special === 'strike' ? 'then strike across the shore' : special === 'bombard' ? 'then bombard the city' : '';
  if (u.range) {
    const st = shots.get(u.id);
    h += `<p class="muted">${st !== undefined ? `<b>Will shoot at ${esc(targetName(st))}</b> when the turn ends (tap it again to call the shot off).` : u.targets?.length ? `Shoots up to ${u.range} tiles. ${u.targets.length} ${u.targets.length === 1 ? 'foe is' : 'foes are'} in range (ringed in red): tap one to shoot instead of moving.` : `Shoots up to ${u.range} tiles; no foe in range and in sight now.`}</p>`;
  }
  const busy = !!u.workHere && !p?.length && (workOrder.has(u.id) ? !!workOrder.get(u.id) : !!u.working);
  if (!shots.has(u.id) && !busy) h += `<p class="muted">${found.has(u.id) ? 'Will found a city here.' : p?.length ? `Moving ${p.length} step${p.length > 1 ? 's' : ''}${what ? ', ' + what : goals.get(u.id) !== last ? ' toward its destination' : ''}.` : u.movesLeft !== undefined ? (u.movesLeft > 0 ? `${+u.movesLeft.toFixed(2)} ${u.movesLeft === 1 ? 'move' : 'moves'} left this turn. Tap a tile to move on.` : 'Done for this turn.') : `Holding. Tap a tile to move${t.carry ? '' : u.domain === 'water' ? ', or an enemy on the shore to strike it' : ''}.`}</p>`;
  h += `<div class="row">`;
  const gl = goals.get(u.id);
  if (u.mine && gl !== undefined && gl !== u.tile) { const r = routeTo(u, gl); if (r.length) h += `<p class="muted small">Arrives in ${turnWord(turnsFor(u, r))}. The numbered rings on the map show where each turn ends.</p>`; }
  if (p?.length || shots.has(u.id)) h += `<button class="ink-btn small" id="u-hold">Hold</button>`;
  if (u.workHere) {
    const told = workOrder.get(u.id), now = told === undefined ? u.working?.work : told || undefined;
    if (now) { const w = u.workHere.find(x => x.id === now); h += `<p class="muted">${u.working?.work === now ? `Raising the ${esc(u.working.name)}: ${u.working.progress}/${u.working.cost} (4 a turn).` : `Will raise the ${esc(w?.name ?? 'work')} here.`}</p>`; }
    else if (!u.workHere.length) h += `<p class="muted small">No work you know can stand on this tile.</p>`;
    h += `</div><div class="opts">` + u.workHere.map(w => `<div class="opt ${now === w.id ? 'sel' : ''} ${w.blocked ? 'blocked' : ''}"><button class="pick" data-work="${esc(w.id)}" ${w.blocked && now !== w.id ? 'disabled' : ''}><span class="nm">${WORK_MARK[v.works?.types[w.id]?.kind ?? ''] ?? '⚒'} ${now === w.id ? 'Stop raising' : 'Raise'} ${esc(w.name)}</span><span class="cost">${w.cost}⚒ ${resChips(v, w.resources)}</span>${w.blocked ? `<span class="why">${esc(w.blocked)}</span>` : ''}</button><button class="info" data-card="work:${esc(w.id)}" aria-label="What is this?" title="What is this?">ⓘ</button></div>`).join('') + `</div><div class="row">`;
  }
  // Promotions: pick one when it is ready
  if (u.promoChoices?.length) {
    const picked = promoOrder.get(u.id);
    h += `</div><p class="muted">${picked ? `Will take ${esc(u.promoChoices.find(x => x.id === picked)?.name ?? picked)} when the turn ends (tap it again to undo).` : 'A promotion is ready: pick one.'}</p><div class="opts">` + u.promoChoices.map(c => `<div class="opt ${picked === c.id ? 'sel' : ''}"><button class="pick" data-promo="${esc(c.id)}"><span class="nm">★ ${esc(c.name)}</span><span class="why">${esc(c.text)}</span></button></div>`).join('') + `</div><div class="row">`;
  }
  if (t.canFound) h += `<button class="ink-btn small" id="u-found" ${u.canFoundHere ? '' : 'disabled title="Too close to another city, or not on land"'}>Found city here</button>`;
  h += `</div>`;
  return h;
}

function hpBar(hp: number, max: number): string {
  return `<div class="hp"><span class="hp-label">Health <b>${hp}/${max}</b></span><span class="hp-bar"><i style="width:${Math.round((hp / max) * 100)}%;background:${hp / max > 0.5 ? '#5a7a3a' : hp / max > 0.25 ? '#b08a2e' : '#8b2a1f'}"></i></span></div>`;
}
function cityPanel(c: ViewCity): string {
  const v = view!;
  const owner = v.players[c.owner];
  let h = `<h2 style="color:${owner.color}">${esc(c.name)}</h2><div class="meta">${c.capital ? 'capital · ' : ''}${c.mine ? 'yours' : esc(owner.name)} · reach ${c.radius} (highlighted)${c.coastal ? ' · coastal' : ''}</div>`;
  if (c.maxHp) h += hpBar(c.hp ?? c.maxHp, c.maxHp);
  h += `<h3>Walls</h3>${diceRow(v, c.defense)}${c.coastalDefense ? `<p class="muted">+${c.coastalDefense} against attacks from the water.</p>` : ''}`;
  if (c.range) {
    const st = cityShots.get(c.id);
    h += `<p class="muted">${!c.mine ? `Its walls shoot at foes up to ${c.range} tiles away.` : st !== undefined ? `<b>Will shoot at ${esc(targetName(st))}</b> when the turn ends (tap it again to call the shot off).` : c.targets?.length ? `The walls shoot up to ${c.range} tiles with the wall die. ${c.targets.length} ${c.targets.length === 1 ? 'foe is' : 'foes are'} in range (ringed in red): tap one to shoot.` : `The walls shoot up to ${c.range} tiles; no foe in range and in sight now.`}</p>`;
  }
  if (c.buildings.length) h += `<h3>Buildings</h3><div class="opts">${c.buildings.map(b => `<button class="opt" data-card="building:${esc(b)}"><span>${v.buildings[b]?.natural ? '✺' : v.buildings[b]?.wonder ? '★' : '⌂'} ${esc(v.buildings[b]?.name ?? b)}</span><span class="info">ⓘ</span></button>`).join('')}</div>`;
  if (!c.mine) {
    const ponders = v.players[c.owner]?.ponders;
    if (c.foreseen || ponders) h += `<h3>Foresight</h3><p>${c.foreseen ? `Building <b>${esc(c.foreseen)}</b>. ` : 'Building nothing. '}${ponders ? `${esc(v.players[c.owner].name)} ponders <b>${esc(ponders)}</b>.` : ''}</p><p class="muted">You see this until turn ${v.foresight}.</p>`;
    return h;
  }
  const build = cityBuild.has(c.id) ? cityBuild.get(c.id) : c.build;
  if (c.extras?.length) h += `<h3>${v.works ? 'Works and neighbourhood' : 'Neighbourhood'}</h3><ul class="abilities">${c.extras.map(x => `<li>${esc(x.label)}: +${x.amount} ${esc(giveWord(v, x.gives))}</li>`).join('')}</ul>`;
  if (c.pop) h += popSection(c);
  if (c.housing || c.amenities) h += moodSection(c);
  if (c.border) h += `<p class="small">⛶ Borders: ${c.border.points}/${c.border.need} culture toward the next tile (+${c.border.perTurn} a turn).</p>`;
  if (c.faith !== undefined || c.pull) h += `<p class="small">☼ ${c.faith !== undefined ? `Follows the religion of ${esc(v.players[c.faith]?.name ?? 'a realm')}${c.holy ? ' (its holy city)' : ''}.` : 'Follows no religion.'}${c.pull ? ` ${esc(v.players[c.pull.by]?.name ?? 'A realm')}'s religion pulls on it: ${c.pull.points}/${c.pull.need}.` : ''}</p>`;
  if (c.routes?.length) h += `<h3>Trade routes</h3>` + c.routes.map(r => `<p class="small">⇄ ${r.out ? `To ${esc(r.to)}` : `From ${esc(r.from)}`}${r.abroad ? ' (abroad)' : ''}: ${r.amount ? `+${r.amount} ${r.gives}${r.out ? '' : ' here'}` : `+production in ${esc(r.to)}`} a turn, ${r.left} ${r.left === 1 ? 'turn' : 'turns'} left</p>`).join('');
  h += `<h3>Production · ${c.production}/turn</h3>`;
  if (c.amp) h += `<p class="muted">${c.amp.base} production × ${c.amp.total}% amplifier${c.amp.parts.length ? ` (100%${c.amp.parts.map(x => ` ${x.amount < 0 ? '−' : '+'}${Math.abs(x.amount)}% ${esc(x.label)}`).join(',')})` : ''}</p>`;
  if (!c.build && !cityBuild.has(c.id)) h += `<p class="warn">This city is producing nothing. Pick something to produce.</p>`;
  if (c.build && c.buildCost) {
    h += `<div class="bar"><div style="width:${Math.min(100, (100 * (c.progress ?? 0)) / c.buildCost)}%"></div></div><p class="muted">${c.progress}/${c.buildCost}</p>`;
    if (c.stalled) h += `<p class="warn">Stalled: waiting for ${foodShort(v, c.build) ? `Food (it eats ${foodChip(v, buildFood(c.build))}, you have ${v.food ? Math.max(0, v.food.cap - v.food.used) : 0} to spare)` : `resources ${resChips(v, buildReq(c.build))}`}</p>`;
  }
  if (v.gold) h += goldSection(c, build ?? null);
  h += `<div class="opts">`;
  for (const o of c.buildOptions ?? []) {
    const here = o.kind === 'work' && !!build && build.startsWith(o.id + ':');
    const cls = `opt ${o.id === build || here ? 'sel' : ''} ${o.blocked ? 'blocked' : ''}`;
    const mark = o.kind === 'route' ? '⇄ ' : o.kind === 'building' ? (v.buildings[o.id.slice(9)]?.wonder ? '★ ' : '⌂ ') : o.kind === 'work' ? `${WORK_MARK[v.works?.types[o.id.slice(5)]?.kind ?? ''] ?? '⚒'} ` : '';
    h += `<div class="${cls}"><button class="pick" data-build="${esc(o.id)}" ${o.blocked ? 'disabled' : ''}><span class="nm">${mark}${esc(o.label)}${o.kind === 'work' ? ` <span class="muted">(outside${here ? ', placed' : ', pick a tile'})</span>` : ''}</span>` +
      `<span class="cost">${o.cost}⚒ ${resChips(v, o.resources)}${o.kind === 'unit' && v.food ? foodChip(v, o.food) : ''}</span>${o.yields ? `<span class="why">${esc(o.yields)}</span>` : ''}${o.blocked ? `<span class="why">${esc(o.blocked)}</span>` : ''}</button>` +
      (allable(o) ? `<button class="all" data-build-all="${esc(o.id)}" title="Build this in every city that can" aria-label="Build this in every city that can">All</button>` : '') +
      (o.kind === 'route' ? '' : `<button class="info" data-card="${esc(o.id)}" aria-label="What is this?" title="What is this?">ⓘ</button>`) + `</div>`;
  }
  h += `<div class="opt ${!build && cityBuild.has(c.id) ? 'sel' : ''}"><button class="pick" data-build=""><span class="muted">Nothing</span></button></div></div>`;
  return h;
}

// ---------------- Gold
/** Gold you have left this turn, after the purchases you've ordered. */
function goldLeft(except?: number): number {
  const v = view!;
  let g = v.gold?.amount ?? 0;
  for (const id of cityBuy) if (id !== except) g -= buyCost(v.cities.find(c => c.id === id)!, cityBuild.has(id) ? cityBuild.get(id) ?? null : v.cities.find(c => c.id === id)?.build ?? null) ?? 0;
  for (const [id, t] of cityBuyTile) if (id !== except) g -= v.cities.find(c => c.id === id)?.buyTiles?.[t] ?? 0;
  for (const x of pendingGifts) g -= x.gold;
  return g;
}
/** The price of buying this build in this city (null: it can't be bought). */
function buyCost(c: ViewCity | undefined, build: string | null): number | null {
  if (!c || !build) return null;
  if (build === c.build) return c.buy?.price ?? null;
  return c.buildOptions?.find(o => o.id === build)?.goldPrice ?? null;
}
/** Gold in a city panel: buy what it builds, and buy a tile. */
function goldSection(c: ViewCity, build: string | null): string {
  const v = view!;
  let h = `<h3>Gold · ${v.gold!.amount} in the treasury</h3>`;
  const price = buyCost(c, build), left = goldLeft(c.id);
  if (build && price !== null) {
    const opt = c.buildOptions?.find(o => o.id === build);
    const why = build === c.build && c.buy?.problem && !c.buy.problem.startsWith('costs') ? c.buy.problem : opt && !opt.affordable ? 'missing resources or Food' : left < price ? `you have ${left} gold to spend` : '';
    if (cityBuy.has(c.id)) h += `<p><b>Bought for ${price} gold</b>: it is done when the turn ends. <button class="ink-btn small" id="c-unbuy">Cancel</button></p>`;
    else h += `<p><button class="ink-btn small" id="c-buy" ${why || submitted ? 'disabled' : ''}>Buy now for ${price} gold</button>${why ? ` <span class="muted small">(${esc(why)})</span>` : ''}</p>`;
  } else if (build?.startsWith('building:') && v.buildings[build.slice(9)]?.wonder) h += `<p class="muted small">Wonders cannot be bought.</p>`;
  const tiles = Object.values(c.buyTiles ?? {});
  if (cityBuyTile.has(c.id)) h += `<p><b>Buying a tile for ${c.buyTiles?.[cityBuyTile.get(c.id)!] ?? '?'} gold</b> when the turn ends. <button class="ink-btn small" id="c-untile">Cancel</button></p>`;
  else if (tiles.length) h += `<p><button class="ink-btn small" id="c-tile" ${submitted || left < Math.min(...tiles) ? 'disabled' : ''}>Buy a tile</button> <span class="muted small">${goldRange(tiles)}, next to this city's land</span></p>`;
  return h;
}
const goldRange = (ps: number[]) => Math.min(...ps) === Math.max(...ps) ? `${ps[0]} gold` : `${Math.min(...ps)} to ${Math.max(...ps)} gold`;
/** A tap while a city picks a tile to buy. */
function buyTileAt(tile: number) {
  const bt = buyingTile!;
  const price = bt.prices[tile];
  if (price === undefined) { toast('Pick one of the highlighted tiles next to this city\'s land.', 2500); return; }
  if (goldLeft(bt.city) < price) { toast(`That tile costs ${price} gold.`, 2500); return; }
  cityBuyTile.set(bt.city, tile);
  buyingTile = null; hideToast();
  selection = { kind: 'city', id: bt.city }; drawTop(); renderPanel();
}

const MOOD_WORD: Record<string, string> = { ecstatic: 'Ecstatic', happy: 'Happy', content: 'Content', displeased: 'Displeased', unrest: 'In unrest' };
/** Housing and Amenities in a city panel. */
function moodSection(c: ViewCity): string {
  let h = '';
  const parts = (ps: { label: string; amount: number }[]) => ps.map(x => `${esc(x.label)} ${x.amount < 0 ? '−' : '+'}${Math.abs(x.amount)}`).join(', ');
  if (c.housing) {
    const size = c.pop?.size ?? 1, full = size >= c.housing.total;
    h += `<h3>Housing · ${size} of ${c.housing.total}</h3><p class="${full ? 'warn' : 'muted'} small">${full ? 'No room: the city cannot grow until it has more housing. ' : size >= c.housing.total - 1 ? 'Nearly full: growth is halved. ' : ''}From ${parts(c.housing.parts)}.</p>`;
  }
  if (c.amenities) {
    const a = c.amenities, d = a.have - a.need;
    const cls = d < 0 ? 'warn' : 'muted';
    h += `<h3>Amenities · ${a.have} of ${a.need} needed</h3><p class="${cls} small"><b>${MOOD_WORD[a.mood] ?? a.mood}</b>${a.production ? `: production ${a.production > 0 ? '+' : '−'}${Math.abs(a.production)}%` : ''}${a.mood === 'displeased' ? ', growth halved' : a.mood === 'unrest' ? ', no growth' : ''}. From ${parts(a.parts)}.</p>`;
  }
  if (c.growthShare && c.growthShare.pct < 100 && c.growthShare.why) h += `<p class="muted small">Growth: ${c.growthShare.pct}% of the spare Food (${esc(c.growthShare.why)}).</p>`;
  return h;
}

const FOCUS_LABEL: Record<CityFocus, string> = { balanced: 'Balanced', food: 'Food', production: 'Production', knowledge: 'Knowledge' };
/** Population: size, growth, and the focus that decides which tiles the citizens work. */
function popSection(c: ViewCity): string {
  const pop = c.pop!;
  const f = cityFocus.get(c.id) ?? pop.focus;
  const k = pop.plans[f];
  // Housing and Amenities: only a share of the surplus may go to growth
  const share = c.growthShare?.pct ?? 100, gain = k.net > 0 ? Math.floor(k.net * share / 100) : k.net;
  const turns = gain > 0 ? Math.ceil((pop.need - pop.growth) / gain) : 0;
  let h = `<h3>Population · size ${pop.size}</h3>`;
  h += `<div class="bar"><div style="width:${Math.min(100, (100 * pop.growth) / pop.need)}%"></div></div>`;
  h += `<p class="muted">${pop.growth}/${pop.need} Food stored. ${k.food} Food made, ${k.eats} eaten: ${k.net > 0 ? (gain > 0 ? `+${k.net} a turn${gain < k.net ? ` (${gain} to growth)` : ''}, grows in ${turns} ${turns === 1 ? 'turn' : 'turns'}` : `+${k.net} a turn, but it cannot grow now${c.growthShare?.why ? ` (${esc(c.growthShare.why)})` : ''}`) : k.net === 0 ? 'no surplus, it holds its size' : `${k.net} a turn, it will shrink`}.</p>`;
  h += `<p class="muted">${k.worked.length} working tiles (highlighted), ${k.prod} production with the centre${k.specialists ? `, ${k.specialists} ${k.specialists === 1 ? 'specialist' : 'specialists'} in buildings (+${k.specialists * 2} ponder power)` : ''}${k.idle ? `, ${k.idle} idle` : ''}.${pop.grow ? ` Buildings add ${pop.grow} Food.` : ''}</p>`;
  h += `<div class="focus" role="group" aria-label="City focus">${CITY_FOCI.map(x => `<button class="opt ${x === f ? 'sel' : ''}" data-focus="${x}">${FOCUS_LABEL[x]}</button>`).join('')}</div>`;
  if (f !== pop.focus) h += `<p class="muted">The citizens switch to ${FOCUS_LABEL[f]} when the turn ends.</p>`;
  return h;
}

/** Quick order: can this be given to every city at once? (not works, which need a tile, nor wonders, which only one city may raise) */
function allable(o: { id: string; kind: string; blocked?: string }): boolean {
  if (o.kind === 'work' || o.kind === 'route' || o.blocked) return false;
  if (o.kind === 'building' && view?.buildings[o.id.slice(9)]?.wonder) return false;
  return (view?.cities.filter(c => c.mine).length ?? 0) > 1;
}
/** Quick order: every city of yours that is able to builds this. */
function buildEverywhere(id: string) {
  const v = view!;
  const mine = v.cities.filter(c => c.mine);
  const able = mine.filter(c => c.buildOptions?.some(o => o.id === id && !o.blocked));
  for (const c of able) cityBuild.set(c.id, id);
  const name = mine.flatMap(c => c.buildOptions ?? []).find(o => o.id === id)?.label ?? id;
  toast(`${able.length} ${able.length === 1 ? 'city builds' : 'cities build'} ${name}${able.length < mine.length ? `; ${mine.length - able.length} can't` : ''}.`, 3500);
  drawTop(); renderPanel();
}

function giveWord(v: PlayerView, gives: string): string {
  return gives === 'production' ? 'production' : gives === 'ponder' ? 'ponder power' : gives === 'food' ? 'Food' : v.resources[gives]?.name ?? 'of a resource';
}
/** A tap while a work waits for its tile. */
function placeAt(tile: number) {
  const pl = placing!;
  if (!pl.sites.includes(tile)) { toast('Pick one of the highlighted tiles of this city\'s land.', 2500); return; }
  cityBuild.set(pl.city, `work:${pl.work}:${tile}`);
  placing = null; hideToast();
  selection = { kind: 'city', id: pl.city }; drawTop(); renderPanel();
}

function buildFood(build: string): number {
  const [kind, id] = build.split(':');
  return kind === 'unit' ? view!.unitTypes[id]?.food ?? 1 : 0;
}
/** Is a stalled unit waiting on Food (rather than on a resource)? */
function foodShort(v: PlayerView, build: string): boolean {
  if (!build.startsWith('unit:')) return false;
  const haveRes = Object.entries(buildReq(build)).every(([r, n]) => (v.resources[r]?.amount ?? 0) >= n);
  return !!v.food && haveRes && v.food.cap - v.food.used < buildFood(build);
}

function buildReq(build: string): Record<string, number> {
  const v = view!;
  const [kind, id] = build.split(':');
  return (kind === 'unit' ? v.unitTypes[id]?.resources : kind === 'work' ? v.works?.types[id]?.resources : kind === 'route' ? {} : v.buildings[id]?.resources) ?? {};
}

function tilePanel(tile: number): string {
  const v = view!;
  const t = v.terrain[tile];
  if (!t) return `<h2>Terra Incognita</h2><p class="muted">No one you know has seen this place.</p>`;
  const cid = v.owner[tile];
  const city = v.cities.find(c => c.id === cid);
  const lk = v.land?.[tile];
  let h = `<h2>${lk ? esc(v.landNames![lk]) : t[0].toUpperCase() + t.slice(1)}</h2><div class="meta">${city ? `land of ${esc(city.name)}${city.mine ? ' (yours)' : ''}` : 'unclaimed'}${v.visible[tile] ? '' : ' · remembered'}</div>`;
  if (lk) { const [f, p, g] = v.landYield![lk]; h += `<p class="small">A citizen working it gets ${[f && `${f} Food`, p && `${p} production`, g && `${g} gold`].filter(Boolean).join(', ') || 'nothing'}${v.foodDeposits[tile] > 0 ? ' (+1 Food from the deposit)' : ''}${v.deposits[tile] && v.resources[v.deposits[tile]!] ? ' (+1 production from the resource)' : ''}.</p>`; }
  const nw = v.naturalWonders?.find(x => x.tile === tile);
  if (nw) h += `<p>✺ <b>${esc(nw.name)}</b>, a natural wonder. No unit may enter it.</p><p class="small"><b>Find</b> (the first realm to come near): ${esc(nw.find)}. ${nw.foundBy !== null ? `Found by ${esc(v.players[nw.foundBy]?.name ?? 'a realm')}.` : 'Not found yet.'}</p><p class="small"><b>Gift</b> to every city whose land holds or borders it: ${nw.gift.map(esc).join(' ')}</p>`;
  const work = v.works?.tiles.find(x => x.tile === tile);
  if (work) {
    const w = v.works!.types[work.id];
    h += `<p>${WORK_MARK[w?.kind ?? ''] ?? '⚒'} <b>${esc(w?.name ?? 'A work')}</b>${work.owner >= 0 ? ` of ${esc(v.players[work.owner].name)}` : ' (no city holds this land: it does nothing)'}. <a href="#" data-card="work:${esc(work.id)}">What it does</a></p>`;
  }
  const d = v.deposits[tile];
  if (d && v.resources[d]) {
    const r = v.resources[d];
    h += `<div class="headrow" style="margin-top:8px">${resourceSVG(r.glyph, 30)}<div><b>${esc(r.name)}</b> deposit<br><span class="muted">${city?.mine ? `${esc(city.name)} gathers it: +2 each turn.` : city ? `${esc(v.players[city.owner].name)} holds it.` : 'No city works it. Bring it inside a city\'s territory to gather it.'}</span></div></div>`;
    if (r.neededBy.length) h += `<h3>Needed by</h3><ul class="abilities">${r.neededBy.map(n => `<li><a href="#" data-card="${n.kind}:${esc(n.id)}">${esc(n.name)}</a>: ${n.amount}</li>`).join('')}</ul>`;
    h += `<p><a href="#" data-card="res:${esc(d)}">About ${esc(r.name)}</a></p>`;
  } else h += `<p class="muted">${t === 'water' ? 'Open water. Ships sail here; land units need a ship to cross.' : 'You know of nothing here. Pondering this land may reveal what it holds.'}</p>`;
  return h;
}

/** Science: the goal, the step at hand, the way there, and refinements. */
function sciencePanel(): string {
  const v = view!, L = laneV(), r = L.research!;
  const goal = currentTopic();
  const changed = researchChoice !== null && researchChoice !== r.target;
  let h = laneTabs() + `<h2>${uiLane === 'knowledge' ? '⚗ Research' : `${L.mark} ${L.name} tree: research`}</h2><div class="meta">${r.power} ${uiLane === 'knowledge' ? 'research' : L.unit} per turn · pick any discovery in the tree as your goal</div>`;
  if (!goal) h += `<p class="warn">Choose a goal. Open the tree and tap any discovery, however far: the whole way there is chosen, and research learns it step by step.</p>`;
  else {
    h += `<h3>Goal</h3><p><b>${esc(goalLabel(goal))}</b>${changed ? ' <span class="muted">(from next turn)</span>' : ''}</p>`;
    if (changed && goalPath(goal).length > 1) h += `<p class="muted small">The way there: ${goalPath(goal).map(id => esc(goalLabel(id))).join(' → ')}</p>`;
    if (!changed && r.step) {
      const pct = Math.min(100, Math.round(100 * r.progress / Math.max(1, r.cost)));
      h += `<p>Now: <b>${esc(r.stepLabel ?? '')}</b> ${r.progress}/${r.cost}${r.step !== r.target && !r.path.includes(r.step) ? ' <span class="muted">(a higher tier opens after more discoveries; this one fills the wait)</span>' : ''}</p><div class="win-bar"><span style="width:${pct}%;background:#24406b"></span></div>`;
      if (r.path.length > 1) h += `<p class="muted small">The way there: ${r.path.map(id => esc(goalLabel(id))).join(' → ')}</p>`;
      const left = r.path.reduce((s, id) => s + (L.atlas?.find(n => n.id === id)?.cost ?? r.cost), 0) - r.progress;
      if (r.power > 0) h += `<p class="muted small">About ${Math.max(1, Math.ceil(left / r.power))} turns at this pace.</p>`;
    } else if (!changed && r.power === 0) h += `<p class="warn">Your research is 0 per turn.</p>`;
  }
  h += `<div class="chips tight"><button class="ink-btn small primary" id="r-tree">Open the ${uiLane === 'knowledge' ? (lanesHere().length > 1 ? 'Knowledge tree' : 'tree') : `${L.name} tree`}</button>${goal ? '<button class="ink-btn small" id="r-clear">Clear the goal</button>' : ''}</div>`;
  const open = (L.atlas ?? []).filter(n => n.open).sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));
  if (open.length) h += `<h3>Open now</h3><div class="opts">${open.map(n => `<div class="opt ${n.id === goal ? 'sel' : ''}"><button class="pick" data-goal="${esc(n.id)}"><span class="nm">${esc(n.name)}</span><span class="cost">${n.cost} research · tier ${n.tier}</span></button></div>`).join('')}</div>`;
  if (r.refinements.length) h += `<h3>Refinements</h3><div class="opts">${r.refinements.map(x => `<div class="opt ${x.id === goal ? 'sel' : ''}"><button class="pick" data-goal="${esc(x.id)}" title="${esc(x.text)}"><span class="nm">${esc(x.name)}</span><span class="cost">${x.cost} research · ${esc(x.text)}</span></button></div>`).join('')}</div>`;
  h += `<h3>${uiLane === 'knowledge' ? 'Research' : L.name} per turn</h3><ul class="breakdown">${L.ponder.parts.map(p => `<li><span>${esc(p.label)}</span><b class="${p.amount < 0 ? 'neg' : ''}">${p.amount >= 0 ? '+' : '−'}${Math.abs(p.amount)}</b></li>`).join('')}<li class="tot"><span>Total</span><b>${L.ponder.power}</b></li></ul>`;
  h += `<details class="how"><summary>How Science works</summary><p>Every discovery in the match is on the tree from the start. Pick any of them as your goal. Each turn your research goes into the next missing step on the cheapest way there, and a step is learned as soon as it is paid for. Higher tiers open once you know enough (3 discoveries per tier).</p><p>Research left over carries on to the next step. Effects that add thought add research instead.</p></details>`;
  return h;
}

function ponderPanel(): string {
  const v = view!;
  const L = laneV();
  if (L.research) return sciencePanel();
  const cur = currentTopic();
  let h = laneTabs() + `<h2>${uiLane === 'knowledge' ? '∴ Pondering' : `${L.mark} ${L.name} tree: pondering`}</h2><div class="meta">one topic at a time · ${L.ponder.power} ${L.unit} per turn</div>`;
  if (!cur) h += `<p class="warn">Choose what your realm ponders${uiLane === 'knowledge' ? '' : ` in the ${L.name} tree`}. Each turn your ${L.unit} adds thought to it, and when enough gathers you discover something linked to it${uiLane === 'knowledge' ? '' : ` in this tree`}.</p>`;
  let power = `<h3>${uiLane === 'knowledge' ? 'Ponder power' : `${L.name} per turn`}</h3><ul class="breakdown">${L.ponder.parts.map(p => `<li><span>${esc(p.label)}</span><b class="${p.amount < 0 ? 'neg' : ''}">${p.amount >= 0 ? '+' : '−'}${Math.abs(p.amount)}</b></li>`).join('')}<li class="tot"><span>Total</span><b>${L.ponder.power}</b></li></ul>`;
  if (L.ponder.power === 0) power += `<p class="warn">Your ponder power is 0: no thought advances until it rises.</p>`;
  let topics = `<h3>Topic</h3><div class="opts">`;
  for (const t of L.ponder.topics) {
    const barren = L.barren.some(b => b.topic === t.topic);
    topics += `<div class="opt ${t.topic === cur ? 'sel' : ''}"><button class="pick" data-topic="${esc(t.topic)}"><span class="nm">${esc(t.label)}</span><span class="cost">${t.progress ? `${t.progress} thought stored` : ''}${barren ? ' · yielded nothing last time' : ''}</span></button></div>`;
  }
  topics += `</div>`;
  // when asking, the choices come first
  h += cur ? power + topics : topics + power;
  h += `<details class="how" ${cur ? '' : 'open'}><summary>How pondering works</summary>
    <p>Pondering is how your realm discovers things: resources, units, buildings, insights and upgrades${v.food ? ' (pondering land can also teach you to grow more Food)' : ''}.</p>
    <p>Choose <b>one topic</b>. Each turn your ponder power is added to it as thought. When enough thought gathers (how much is never shown), you discover something linked to that topic. The topic decides what you can find: the forest leads to things of the forest, your Settler to early units, a discovery to what follows from it.</p>
    <p>Ponder power is 2 for each city, plus or minus some buildings and units. You can switch topics at any time, and the thought already stored in a topic stays there.</p>
    <p>You can ponder the land and water inside your territory, units you can train, buildings you have seen, and anything you have discovered.</p></details>`;
  return h;
}

// ---------------------------------------------------------------- diplomacy
function termsText(t: DealTerms | undefined): string {
  const v = view!;
  const names = new Map<string, string>();
  for (const r of v.diplomacy?.rivals ?? []) { for (const x of [...r.resources, ...r.theirLore, ...r.myLore]) names.set(x.id, x.name); }
  return [...Object.entries(t?.resources ?? {}).map(([r, n]) => `${n} ${v.resources[r]?.name ?? names.get(r) ?? r}`), ...(t?.knowledge ?? []).map(k => names.get(k) ?? v.knowledge.find(x => x.id === k)?.name ?? k)].join(', ');
}
function draftText(o: Extract<DiploOrder, { kind: 'offer' }>): string {
  const bits: string[] = [];
  if (o.peace) bits.push(`peace for ${o.peace} turns`);
  if (o.pact) bits.push(({ borders: 'open borders', research: 'a research agreement', defense: 'a defensive pact' } as const)[o.pact]);
  if (termsText(o.give)) bits.push(`you give ${termsText(o.give)}`);
  if (termsText(o.take)) bits.push(`they give ${termsText(o.take)}`);
  return bits.join('; ');
}
const AIM_WORD: Record<string, string> = { foeUnit: "a foe's unit", ownUnit: 'one of your units', tile: 'a tile', foeCity: "a foe's city" };
/** The spellbook: spells you know, what they cost, and casting. */
function spellPanel(): string {
  const v = view!, book = v.spells ?? [];
  let h = `<h2>Spellbook</h2><div class="meta">spells are learned like any discovery and refined like any tech; casting spends resources</div>`;
  if (aiming) h += `<p class="warn">Pick ${AIM_WORD[book.find(x => x.id === aiming)?.target ?? 'tile']} on the map for ${esc(book.find(x => x.id === aiming)?.name ?? '')}. <button class="ink-btn small" id="sp-cancel">Cancel</button></p>`;
  if (pendingCasts.length) h += `<h3>Cast when you end the turn</h3>${pendingCasts.map((c, i) => `<p>${esc(book.find(x => x.id === c.spell)?.name ?? c.spell)}${c.tile !== undefined ? ' <span class="muted">(on the map)</span>' : ''} <button class="ink-btn small" data-uncast="${i}">Remove</button></p>`).join('')}`;
  if (!book.length) h += `<p class="muted">You know no spells yet. They are discoveries: ${v.research ? 'set one as your research goal on the knowledge tree' : 'ponder to find them'}.</p>`;
  for (const sp of book) {
    const queued = pendingCasts.some(c => c.spell === sp.id);
    const ref = sp.refined, refs = [ref.power && `power +${ref.power}`, ref.cheaper && `cost −${ref.cheaper * 25}%`, ref.radius && `reach +${ref.radius}`, ref.quicker && `cooldown −${ref.quicker}`].filter(Boolean).join(', ');
    h += `<div class="deal spell"><p><b>${esc(sp.name)}</b> <span class="muted">tier ${sp.tier}${refs ? ` · refined: ${refs}` : ''}</span></p><p>${esc(sp.text)}</p>
      <p class="muted small">Costs ${esc(sp.costText)} · cooldown ${sp.cooldown} ${sp.cooldown === 1 ? 'turn' : 'turns'}${sp.radius ? ` · reach ${sp.radius}` : ''}</p>
      ${sp.problem ? `<p class="muted small">${esc(sp.problem)}</p>` : queued ? '<p class="muted small">Cast this turn.</p>' : `<button class="ink-btn small primary" data-cast="${esc(sp.id)}" ${submitted ? 'disabled' : ''}>${sp.target === 'realm' || sp.target === 'army' ? 'Cast' : 'Cast… (pick a target)'}</button>`}</div>`;
  }
  h += `<details class="how"><summary>How spells work</summary><p>Choose a spell; if it needs a target, tap it on the map (you must be able to see it). The cast happens when you end the turn, before anyone moves: the resources are spent then, and the spell rests for its cooldown. Each spell can be cast once a turn.</p><p>Pondering a spell you know (or, with Science, picking a refinement) makes it stronger, cheaper, quicker or farther-reaching.</p></details>`;
  return h;
}
function wireSpells() {
  panel.querySelectorAll<HTMLButtonElement>('[data-cast]').forEach(b => { b.onclick = () => {
    const sp = view!.spells!.find(x => x.id === b.dataset.cast)!;
    if (sp.target === 'realm' || sp.target === 'army') { pendingCasts.push({ spell: sp.id }); drawTop(); renderPanel(); return; }
    // the panel steps aside so the map can be tapped (it comes back after the pick)
    aiming = sp.id; toast(`Pick ${AIM_WORD[sp.target]} for ${sp.name}. Esc to cancel.`, 8000); selection = null; renderPanel();
  }; });
  panel.querySelectorAll<HTMLButtonElement>('[data-uncast]').forEach(b => { b.onclick = () => { pendingCasts.splice(Number(b.dataset.uncast), 1); drawTop(); renderPanel(); }; });
  const c = document.getElementById('sp-cancel'); if (c) c.onclick = () => { aiming = null; hideToast(); renderPanel(); };
}
/** A tap while a spell waits for its target. */
function aimAt(tile: number) {
  const v = view!, sp = v.spells?.find(x => x.id === aiming);
  if (!sp) { aiming = null; return; }
  const u = v.units.find(x => x.tile === tile && x.carriedBy === undefined), c = v.cities.find(x => x.tile === tile);
  const okT = v.visible[tile] && (sp.target === 'foeUnit' ? !!u && !u.mine : sp.target === 'ownUnit' ? !!u && u.mine : sp.target === 'foeCity' ? !!c && !c.mine : true);
  if (!okT) { toast(`That is not ${AIM_WORD[sp.target]} you can see.`, 2500); return; }
  pendingCasts.push({ spell: sp.id, tile });
  aiming = null; hideToast();
  selection = { kind: 'spells' }; drawTop(); renderPanel();
}

// ---------------- Civics
/** Civics: the decisions open now, where your realm stands on each axis, and what you settled. */
function civicsPanel(): string {
  const cv = view!.civics!;
  let h = `<h2>Civics</h2>`;
  if (cv.open.length) {
    h += `<p class="warn">${cv.open.length === 1 ? 'A decision waits' : `${cv.open.length} decisions wait`}. Each choice lasts for good and moves your realm along its ideals.</p>`;
    for (const c of cv.open) {
      const pick = pendingCivics.get(c.id);
      h += `<div class="branch"><h4>${esc(c.name)}</h4><div class="civic-opts">${c.options.map((o, k) => `<button class="civic-opt ${pick === k ? 'sel' : ''}" data-civic="${c.id}" data-choice="${k}" ${submitted ? 'disabled' : ''}><b>${esc(o.name)}</b><span>${esc(o.text)}</span><small>Leans ${esc(o.shifts)}</small></button>`).join('')}</div></div>`;
    }
    if (pendingCivics.size) h += `<p class="muted small">Your choices take hold when you end the turn.</p>`;
  } else h += `<p class="muted">No decision waits now.${cv.next ? ` The next opens ${esc(cv.next)}.` : ''}</p>`;
  h += `<h3>Ideals</h3>`;
  for (const a of cv.axes) {
    const pct = 50 + (a.value / 10) * 50;
    h += `<div class="axis"><div class="axis-row"><span class="${a.value < 0 ? 'lean' : ''}">${esc(a.poles[0])}</span><div class="axis-bar"><div class="axis-mid"></div><div class="axis-dot" style="left:${pct}%"></div></div><span class="${a.value > 0 ? 'lean' : ''}">${esc(a.poles[1])}</span></div>`;
    const held = a.effects.filter(e => e.active);
    h += `<p class="small ${held.length ? '' : 'muted'}">${held.length ? held.map(e => `<b>${esc(a.poles[e.pole])}</b>: ${esc(e.text)}`).join(' ') : `Lean ${a.effects[0].step} toward a side for its first ideal, ${a.effects[1].step} for its second.`}</p></div>`;
  }
  if (cv.decided.length) h += `<h3>Settled</h3><ul class="abilities">${cv.decided.map(d => `<li>${esc(d.name)}: <b>${esc(d.option)}</b>. <span class="small">${esc(d.text)}</span></li>`).join('')}</ul>`;
  h += `<details class="how"><summary>How civics work</summary><p>Now and then, as you make discoveries or found cities, your realm faces a decision between two options. The option you pick keeps its effect for good, and moves your realm along one or two of four axes: ${esc(cv.axes.map(a => `${a.poles[0]} or ${a.poles[1]}`).join(', '))}. Lean 3 toward a side and you gain its first ideal; lean 6 and you gain its second. Drift back, and they go.</p></details>`;
  return h;
}

// ---------------- Characters and family tree
let dynastyPick: number | null = null;
let dynastyScroll: [number, number] | null = null;
const STAT_SHORT = ['W', 'V', 'C', 'S'];
const STAT_NAMES = ['Wisdom', 'Valor', 'Charisma', 'Stewardship'];
type Person = NonNullable<PlayerView['dynasty']>['people'][number];
/** The family tree as SVG: each generation a row, a person beside their spouse, lines down to their children. */
function familyTree(d: NonNullable<PlayerView['dynasty']>): string {
  const byId = new Map(d.people.map(c => [c.id, c]));
  const W = 104, H = 50, GX = 10, GY = 34;
  // a spouse with no parents of their own in the family sits beside their partner; everyone else heads a unit
  const married = new Map<number, number[]>();
  for (const c of d.people) if (c.spouse !== null && byId.has(c.spouse)) {
    const s = byId.get(c.spouse)!;
    if (!s.parents.length && c.parents.length + (c.reign ? 1 : 0) >= (s.reign ? 1 : 0)) married.set(c.id, [...(married.get(c.id) ?? []), s.id]);
  }
  const besides = new Set([...married.values()].flat());
  const units = d.people.filter(c => !besides.has(c.id));
  const kidsOf = (c: Person) => c.children.filter(k => byId.has(k)).sort((a, b) => byId.get(a)!.born - byId.get(b)!.born);
  const roots = units.filter(c => !c.parents.some(pp => byId.has(pp))).sort((a, b) => (a.reign?.[0] ?? 0) - (b.reign?.[0] ?? 0) || a.id - b.id);
  const unitW = (c: Person) => (1 + (married.get(c.id)?.length ?? 0)) * (W + GX) - GX;
  const widthOf = new Map<number, number>();
  const width = (c: Person): number => {
    const kids = kidsOf(c).filter(k => !besides.has(k)).map(k => width(byId.get(k)!));
    const w = Math.max(unitW(c), kids.reduce((a, b) => a + b, 0) + GX * 2 * Math.max(0, kids.length - 1));
    widthOf.set(c.id, w);
    return w;
  };
  const pos = new Map<number, { x: number; y: number }>();
  const lines: string[] = [];
  let maxY = 0;
  const place = (c: Person, left: number, gen: number) => {
    const w = widthOf.get(c.id)!, y = gen * (H + GY);
    maxY = Math.max(maxY, y);
    let x = left + (w - unitW(c)) / 2;
    pos.set(c.id, { x, y });
    for (const s of married.get(c.id) ?? []) { x += W + GX; pos.set(s, { x, y }); lines.push(`<line x1="${x - GX}" y1="${y + H / 2}" x2="${x}" y2="${y + H / 2}" class="ft-wed"/>`); }
    let kl = left;
    const kids = kidsOf(c).filter(k => !besides.has(k));
    const total = kids.reduce((a, k) => a + widthOf.get(k)!, 0) + GX * 2 * Math.max(0, kids.length - 1);
    kl = left + (w - total) / 2;
    const from = pos.get(c.id)!, fx = from.x + unitW(c) / 2, fy = y + H;
    for (const k of kids) {
      const kc = byId.get(k)!;
      place(kc, kl, gen + 1);
      const kp = pos.get(k)!;
      lines.push(`<path d="M${fx},${fy} V${fy + GY / 2} H${kp.x + W / 2} V${kp.y}" class="ft-line"/>`);
      kl += widthOf.get(k)! + GX * 2;
    }
  };
  let left = 0;
  // a regent starts a new branch one row below the ruler they followed
  const genOf = (c: Person) => {
    if (!c.reign) return 0;
    const before = d.people.filter(o => o.reign && o.reign[1] !== null && o.reign[1] === c.reign![0] && pos.has(o.id));
    return before.length ? Math.round(pos.get(before[0].id)!.y / (H + GY)) + 1 : 0;
  };
  for (const r of roots) { width(r); place(r, left, genOf(r)); left += widthOf.get(r.id)! + GX * 3; }
  const box = (c: Person) => {
    const p = pos.get(c.id);
    if (!p) return '';
    const cls = ['ft-person', c.died !== null ? 'dead' : '', c.id === d.ruler ? 'ruler' : '', c.id === d.heir ? 'heir' : '', c.id === dynastyPick ? 'sel' : ''].join(' ');
    const crown = c.reign ? '♔ ' : '';
    const age = c.died !== null ? `† ${c.age}` : `${c.age}`;
    return `<g class="${cls}" data-person="${c.id}" transform="translate(${p.x},${p.y})"><title>${esc(c.name)} of House ${esc(c.house)}</title><rect width="${W}" height="${H}" rx="6"/><text x="6" y="16" class="ft-name">${crown}${esc(c.name)}</text><text x="${W - 6}" y="16" class="ft-age" text-anchor="end">${age}</text><text x="6" y="31" class="ft-stats">${c.stats.map((v, i) => `${STAT_SHORT[i]}${v}`).join(' ')}</text><text x="6" y="44" class="ft-traits">${esc(c.traits.map(t => t.name).join(', ') || (c.house !== d.house ? `House ${c.house}` : ''))}</text></g>`;
  };
  const wTot = Math.max(...[...pos.values()].map(p => p.x + W), W), hTot = maxY + H;
  const focus = pos.get(dynastyPick ?? d.ruler);
  return `<div class="ft-wrap" data-focus-x="${focus ? focus.x + W / 2 : 0}" data-focus-y="${focus ? focus.y + H / 2 : 0}"><svg class="family-tree" width="${wTot + 4}" height="${hTot + 4}" viewBox="-2 -2 ${wTot + 4} ${hTot + 4}">${lines.join('')}${d.people.map(box).join('')}</svg></div>`;
}
const statRow = (v: number[], than?: number[]) => v.map((x, i) => `<span class="stat" title="${STAT_NAMES[i]}">${STAT_SHORT[i]} <b>${x}</b>${than ? (x > than[i] ? '<i class="up">▲</i>' : x < than[i] ? '<i class="down">▼</i>' : '') : ''}</span>`).join('');
function personCard(c: Person, role: string, than?: number[]): string {
  const when = c.died !== null ? `died aged ${c.age} (turn ${c.died})` : `aged ${c.age}`;
  const reign = c.reign ? `; ${c.reign[1] !== null ? `reigned turns ${c.reign[0]} to ${c.reign[1]}` : `on the throne since turn ${c.reign[0]}`}${c.regent ? ' (a distant cousin)' : ''}` : '';
  return `<div class="person-card"><h4>${role ? `<span class="muted small">${esc(role)}</span> ` : ''}${esc(c.name)} <span class="muted small">of House ${esc(c.house)}, ${when}${reign}</span></h4><div class="stats">${statRow(c.stats, than)}</div>${c.traits.length ? `<ul class="abilities">${c.traits.map(t => `<li><b>${esc(t.name)}</b>: <span class="small">${esc(t.text)}</span></li>`).join('')}</ul>` : '<p class="muted small">No traits.</p>'}</div>`;
}
/** Characters: your ruler and what their stats give, the heir and the line of succession, the family tree, and the rival rulers. */
function dynastyPanel(): string {
  const d = view!.dynasty!;
  const byId = new Map(d.people.map(c => [c.id, c]));
  const r = byId.get(d.ruler)!, heir = d.heir !== null ? byId.get(d.heir) : undefined;
  let h = `<h2>House ${esc(d.house)}</h2>`;
  h += personCard(r, 'Ruler');
  h += `<ul class="abilities small">${d.stats.map(s => `<li>${esc(s.name)} ${s.value}: ${esc(s.gives)}</li>`).join('')}</ul>`;
  if (heir) {
    h += personCard(heir, 'Heir', r.stats);
    if (d.line.length > 1) h += `<p class="small muted">Then: ${d.line.slice(1).map(id => esc(byId.get(id)?.name ?? '')).join(', ')}.</p>`;
  } else h += `<p class="warn">No heir. If ${esc(r.name)} dies now, a distant cousin takes the throne.</p>`;
  h += `<h3>Family tree</h3>${familyTree(d)}<p class="muted small">♔ reigned; † died. Tap a person for more.</p>`;
  const pick = dynastyPick !== null ? byId.get(dynastyPick) : undefined;
  if (pick && pick.id !== r.id && pick.id !== heir?.id) h += personCard(pick, '', r.stats);
  if (d.rivals.length) h += `<h3>Rival rulers</h3><ul class="abilities">${d.rivals.map(x => `<li><b style="color:${x.color}">${esc(x.realm)}</b>: ${esc(x.name)} of House ${esc(x.house)}, aged ${x.age}. <span class="stats">${statRow(x.stats)}</span>${x.traits.length ? ` <span class="small">${esc(x.traits.join(', '))}</span>` : ''}</li>`).join('')}</ul>`;
  h += `<details class="how"><summary>How rulers work</summary><p>Your ruler's four stats each count: Wisdom adds ponder power, Valor at 7 or more lifts every roll your units make by 1 (at 2 or less it drags them down), Charisma adds production in your capital, and Stewardship raises your Food limit. Each of the ruler's traits is an ability your realm holds while they reign. One turn is a year: rulers marry, have children, age and die. The throne goes to the eldest child (then that child's own children, then the next child; then brothers and sisters). Children take after their parents, give or take, and sometimes inherit a trait, so an heir may be better or worse. Some buildings and discoveries tutor your heir.</p></details>`;
  return h;
}

// ---------------- Governments
type SlotK = 'military' | 'economic' | 'diplomatic' | 'wildcard';
const SLOT_ORDER: SlotK[] = ['military', 'economic', 'diplomatic', 'wildcard'];
const SLOT_WORD: Record<SlotK, string> = { military: 'Military', economic: 'Economic', diplomatic: 'Diplomatic', wildcard: 'Wildcard' };
const SLOT_MARK: Record<SlotK, string> = { military: '⚔', economic: '⚖', diplomatic: '✉', wildcard: '★' };
/** The government shown: the one chosen this turn, or the one in power. */
const govId = () => pendingGov?.id ?? view?.governments?.current ?? null;
const govCards = () => pendingGov?.cards ?? view?.governments?.cards ?? [];
function govSlots(id = govId()): Record<SlotK, number> {
  const gv = view!.governments!, g = gv.governments.find(x => x.id === id);
  return g ? { ...g.slots, wildcard: g.slots.wildcard + gv.charter } : { military: 0, economic: 0, diplomatic: 0, wildcard: 0 };
}
const slotTotal = (s: Record<SlotK, number>) => SLOT_ORDER.reduce((n, k) => n + s[k], 0);
/** Do these cards fit the slots (each in its kind, the rest in wildcards)? */
function fits(cards: string[], slots = govSlots()): boolean {
  const deck = view!.governments!.deck;
  let over = 0;
  for (const k of ['military', 'economic', 'diplomatic'] as const) over += Math.max(0, cards.filter(c => deck.find(d => d.id === c)?.kind === k).length - slots[k]);
  return over <= slots.wildcard;
}
const freeSlots = () => view?.governments ? slotTotal(govSlots()) - govCards().length : 0;
/** Which slot each card sits in (its kind first, then a wildcard). */
function seating(cards: string[], slots: Record<SlotK, number>): { kind: SlotK; card?: string }[] {
  const deck = view!.governments!.deck, out: { kind: SlotK; card?: string }[] = [];
  const left = [...cards];
  for (const k of SLOT_ORDER.slice(0, 3)) for (let i = 0; i < slots[k]; i++) {
    const j = left.findIndex(c => deck.find(d => d.id === c)?.kind === k);
    out.push({ kind: k, card: j >= 0 ? left.splice(j, 1)[0] : undefined });
  }
  for (let i = 0; i < slots.wildcard; i++) out.push({ kind: 'wildcard', card: left.shift() });
  return out;
}
function setGov(next: { id?: string; cards: string[] }) {
  const gv = view!.governments!;
  const same = (next.id ?? gv.current) === gv.current && next.cards.length === gv.cards.length && next.cards.every(c => gv.cards.includes(c));
  pendingGov = same ? null : next;
  drawTop(); renderPanel();
}
/** Governments: the government in power, its slots and cards, every government, and the card deck. */
function governmentPanel(): string {
  const v = view!, gv = v.governments!;
  const id = govId(), g = gv.governments.find(x => x.id === id), cards = govCards(), slots = govSlots();
  const card = (cid: string) => gv.deck.find(d => d.id === cid)!;
  let h = `<h2>Government</h2>`;
  if (!g) h += `<p class="warn">You have no government yet. Take one below: its bonus holds while it rules, and its slots take policy cards.</p>`;
  else {
    h += `<div class="meta">${esc(g.name)}${pendingGov?.id && pendingGov.id !== gv.current ? ' (from the end of this turn)' : ''} · ${cards.length} of ${slotTotal(slots)} slots filled${gv.current && gv.changeIn ? ` · can change in ${gv.changeIn} ${gv.changeIn === 1 ? 'turn' : 'turns'}` : ''}</div>`;
    h += `<p><b>Bonus:</b> ${esc(g.text)}</p>`;
    h += `<ul class="slots">${seating(cards, slots).map(s => `<li class="slot ${s.kind}"><span class="slot-kind" title="${SLOT_WORD[s.kind]} slot">${SLOT_MARK[s.kind]} ${SLOT_WORD[s.kind]}</span>${s.card ? `<b>${esc(card(s.card).name)}</b> <span class="small">${esc(card(s.card).text)}</span> <button class="ink-btn small" data-unslot="${s.card}" ${submitted ? 'disabled' : ''}>Remove</button>` : '<i class="muted">empty</i>'}</li>`).join('')}</ul>`;
    if (gv.charter) h += `<p class="muted small">${gv.charter} wildcard ${gv.charter === 1 ? 'slot comes' : 'slots come'} from your buildings.</p>`;
    if (pendingGov) h += `<p class="small">Changes take hold when you end the turn. <button class="ink-btn small" id="gov-undo">Undo changes</button></p>`;
  }
  if (g) {
    h += `<h3>Policy cards</h3>`;
    for (const k of SLOT_ORDER.slice(0, 3)) {
      const list = gv.deck.filter(d => d.kind === k);
      h += `<div class="branch"><h4>${SLOT_MARK[k]} ${SLOT_WORD[k]}</h4><ul class="abilities">${list.map(d => {
        const inUse = cards.includes(d.id);
        const why = d.problem || (inUse ? '' : !fits([...cards, d.id]) ? 'no free slot' : '');
        const btn = inUse ? `<button class="ink-btn small" data-unslot="${d.id}" ${submitted ? 'disabled' : ''}>Remove</button>` : `<button class="ink-btn small" data-slot="${d.id}" ${why || submitted ? 'disabled' : ''} title="${esc(why)}">Slot</button>`;
        return `<li class="${d.problem ? 'muted' : ''}">${inUse ? '✓ ' : ''}<b>${esc(d.name)}</b>: ${esc(d.text)} ${d.problem ? `<span class="small">(${esc(d.problem)})</span>` : btn}</li>`;
      }).join('')}</ul></div>`;
    }
  }
  h += `<h3>Governments</h3><ul class="abilities">${gv.governments.map(x => {
    const cur = x.id === gv.current, chosen = pendingGov?.id === x.id;
    const slotsTxt = SLOT_ORDER.filter(k => x.slots[k]).map(k => `${x.slots[k]} ${SLOT_MARK[k]}`).join(' ');
    const btn = cur ? '<span class="small">in power</span>' : chosen ? `<button class="ink-btn small" data-gov="">Cancel</button>` : x.problem ? `<span class="small muted">(${esc(x.problem)})</span>` : `<button class="ink-btn small" data-gov="${x.id}" ${submitted ? 'disabled' : ''}>Take</button>`;
    return `<li class="${x.problem && !cur ? 'muted' : ''}">${cur ? '♔ ' : ''}<b>${esc(x.name)}</b> <span class="small" title="slots: military, economic, diplomatic, wildcard">${slotsTxt}</span>: ${esc(x.text)} ${btn}</li>`;
  }).join('')}</ul>`;
  const rivals = gv.rivals.filter(r => v.players[r.id]);
  if (rivals.length) h += `<p class="muted small">Rivals: ${rivals.map(r => `${esc(v.players[r.id].name)}: ${r.government ? esc(r.government) : 'no government'}`).join('; ')}.</p>`;
  h += `<details class="how"><summary>How governments work</summary><p>A government gives one bonus and a set of slots: military, economic, diplomatic, and wildcard (which take any card). Fill the slots with policy cards; a card's effect holds only while it sits in a slot. Swap cards any turn, for free. The government itself can change once every 5 turns, and a new one keeps the cards that still fit. Better governments and cards open as you make more discoveries; some buildings add a wildcard slot.</p></details>`;
  return h;
}

/** Social policies: culture, the next adoption, and every branch. */
function minorsPanel(): string {
  const cs = view!.cityStates;
  if (!cs) return '';
  const KIND: Record<string, string> = { cultured: 'Cultured', maritime: 'Maritime', mercantile: 'Mercantile', militaristic: 'Militaristic' };
  let h = `<h2>City-states</h2><p class="muted">At ${cs.friendAt} influence you are a friend; the realm with the most, at ${cs.allyAt} or more, is the ally and gets twice as much. Influence fades by 1 a turn.${cs.goldOn ? ` Gold buys influence: ${cs.goldPer} gold a point.` : ''} Trade routes to a city-state (+2 a turn) and your religion in it (+1) win influence too.</p>`;
  const given = (id: number) => pendingGifts.filter(g => g.to === id).reduce((s, g) => s + g.gold, 0);
  const purse = goldLeft();
  for (const m of cs.list) {
    if (!m.alive) { h += `<p class="muted small">♖ ${esc(m.name)} has fallen.</p>`; continue; }
    const ally = m.ally !== undefined ? (m.ally === view!.me ? 'you' : esc(view!.players[m.ally]?.name ?? 'a realm')) : 'no one';
    h += `<div class="deal"><p>♖ <b style="color:${m.color}">${esc(m.name)}</b> · ${KIND[m.kind]}${m.met ? '' : ' <span class="muted">(not yet found)</span>'}</p><p class="small">Gives its friends ${esc(m.gives)}.</p><p class="small">Your influence <b>${m.influence}</b>${m.standing === 2 ? ' · <b>your ally</b>' : m.standing ? ' · friend' : ''} · ally: ${ally}</p>`;
    if (m.atWar) h += `<p class="warn small">At war with you${m.peaceOn ? `: it offers peace on turn ${m.peaceOn}` : ''}.</p>`;
    else if (m.met && !m.warProblem) h += `<div class="row"><button class="ink-btn small" data-minor-war="${m.id}">${pendingWar.includes(m.id) ? 'Call off the war' : 'Go to war'}</button>${pendingWar.includes(m.id) ? '<span class="muted small"> War begins when the turn ends: your influence there is lost.</span>' : ''}</div>`;
    if (cs.goldOn && m.met && !m.atWar) h += `<div class="row">${[50, 100].map(n => `<button class="ink-btn small" data-gift="${m.id}" data-gold="${n}" ${purse < n ? 'disabled' : ''}>Give ${n} gold (+${n / cs.goldPer})</button>`).join('')}${given(m.id) ? `<button class="ink-btn small" data-ungift="${m.id}">Take back ${given(m.id)}</button>` : ''}</div>`;
    h += `</div>`;
  }
  return h;
}
function faithPanel(): string {
  const f = view!.faith;
  if (!f) return '';
  const name = (pid: number) => esc(view!.players[pid]?.name ?? 'a realm');
  let h = `<h2>Faith</h2><p class="muted">${f.amount} faith stored, +${f.income} a turn (1 a city, 2 more for every wonder).</p>`;
  const pick = (what: 'pantheon' | 'found') => `<div class="row">${f.gifts.map(g => `<button class="ink-btn small ${pendingFaith?.[what] === g ? 'primary' : ''}" data-faith="${what}" data-gift="${g}">+1 ${esc(f.words[g])}</button>`).join('')}</div>`;
  h += `<h3>Pantheon</h3>`;
  if (f.pantheon) h += `<p>+1 ${esc(f.words[f.pantheon])} in each of your cities.</p>`;
  else h += `<p class="muted">For ${f.pantheonCost} faith: a gift in each of your cities.${f.pantheonProblem ? ` (${esc(f.pantheonProblem)})` : pendingFaith?.pantheon ? ' Taken when the turn ends.' : ''}</p>` + (f.pantheonProblem ? '' : pick('pantheon'));
  h += `<h3>Religion</h3>`;
  if (f.founder) h += `<p>Yours gives you +1 ${esc(f.words[f.founder])} for every city that follows it. Every ${f.missionCost} faith sends a mission to the nearest city that does not.</p>`;
  else h += `<p class="muted">For ${f.foundCost} faith, after a pantheon: your capital becomes a holy city, and you gain a gift for every city that follows your religion. ${f.founded}/${f.max} religions founded.${f.foundProblem ? ` (${esc(f.foundProblem)})` : pendingFaith?.found ? ' Founded when the turn ends.' : ''}</p>` + (f.foundProblem ? '' : pick('found'));
  if (f.religions.length) h += `<h3>Religions of this world</h3>` + f.religions.map(r => `<p class="small">☼ ${name(r.pid)}: holy city ${esc(r.holy)}, ${r.followers} ${r.followers === 1 ? 'city follows' : 'cities follow'} (+1 ${esc(f.words[r.gift])} each to its founder)</p>`).join('');
  return h;
}
function greatsPanel(): string {
  const g = view!.greats;
  if (!g) return '';
  let h = `<h2>Great people</h2><p class="muted">Your realm gathers points toward each kind every turn. The first to reach ${g.need} is born; each birth raises the need by 50.</p>`;
  for (const k of GREAT_KINDS) h += `<p class="small">✪ ${esc(g.names[k])} · <b>${g.points[k]}/${g.need}</b> <span class="muted">(+${g.rates[k]} a turn)</span></p>`;
  if (!g.waiting.length) return h + `<p class="muted">No great person waits to be used.</p>`;
  h += `<h3>Waiting</h3>`;
  const left = [...g.waiting];
  for (const x of pendingGreats) { const i = left.indexOf(x.kind); if (i >= 0) left.splice(i, 1); }
  for (const x of pendingGreats) h += `<p>✪ <b>${esc(g.names[x.kind])}</b>: will be used this turn${x.city !== undefined ? ` in ${esc(view!.cities.find(c => c.id === x.city)?.name ?? 'a city')}` : ''}. <button class="ink-btn small" data-great-undo="${x.kind}">Undo</button></p>`;
  for (const k of left) {
    h += `<p>✪ <b>${esc(g.names[k])}</b>: ${esc(g.texts[k])}.</p>`;
    if (k === 'architect') {
      const cs = view!.cities.filter(c => c.mine && (cityBuild.has(c.id) ? cityBuild.get(c.id) : c.build));
      h += cs.length ? `<div class="row">${cs.map(c => `<button class="ink-btn small" data-great="architect" data-great-city="${c.id}">In ${esc(c.name)}</button>`).join('')}</div>` : `<p class="muted small">None of your cities is building anything.</p>`;
    } else h += `<div class="row"><button class="ink-btn small" data-great="${k}">Use now</button></div>`;
  }
  return h;
}
function policyPanel(): string {
  const v = view!, pv = v.policies!;
  const short = pv.culture < pv.cost;
  let h = `<h2>Social policies</h2><div class="meta">${pv.culture} culture, +${pv.perTurn} each turn · the next policy costs ${pv.cost} · ${pv.adopted} adopted</div>`;
  h += `<p class="muted small">Culture: ${pv.parts.map(x => `${esc(x.label)} +${x.amount}`).join(', ') || 'none yet'}. Each policy raises the price of the next; more cities raise it a little too.</p>`;
  if (pendingPolicy) {
    const name = pendingPolicy.startsWith('branch:') ? pv.branches.find(b => `branch:${b.id}` === pendingPolicy)?.name : pv.branches.flatMap(b => b.policies).find(x => x.id === pendingPolicy)?.name;
    h += `<p><b>Adopting ${esc(name ?? '')}</b> when you end the turn.</p>`;
  } else if (canAdoptPolicy() && !submitted) {
    h += `<p class="warn">You can adopt a policy: pick one below${policyLater === v.turn ? '' : ', or keep your culture for later'}.</p>`;
    if (policyLater !== v.turn) h += `<p><button class="ink-btn small" id="policy-later">Keep culture for later</button></p>`;
  } else if (short) h += `<p class="muted">${pv.cost - pv.culture} more culture until you can adopt a policy${pv.perTurn ? ` (about ${Math.ceil((pv.cost - pv.culture) / pv.perTurn)} turns)` : ''}.</p>`;
  const btn = (id: string, problem: string) => {
    const sel = pendingPolicy === id;
    if (problem) return `<span class="muted small">${esc(problem)}</span>`;
    if (short && !sel) return `<span class="muted small">needs ${pv.cost} culture</span>`;
    return `<button class="ink-btn small ${sel ? '' : 'primary'}" data-adopt="${esc(id)}" ${submitted ? 'disabled' : ''}>${sel ? 'Cancel' : 'Adopt'}</button>`;
  };
  for (const b of pv.branches) {
    const ex = b.excludes ? pv.branches.find(x => x.id === b.excludes)?.name : undefined;
    h += `<div class="deal branch"><p><b>${esc(b.name)}</b> <span class="muted">${b.crowned ? '· complete' : b.open ? '· embraced' : b.minKnown ? `· opens after ${b.minKnown} discoveries` : ''}${ex ? ` · shuts out ${esc(ex)}` : ''}</span></p>`;
    h += `<p class="small">Embracing it: ${esc(b.opener)}</p>`;
    if (!b.open) h += `<p>${btn(`branch:${b.id}`, b.problem)}</p>`;
    h += `<ul class="abilities">${b.policies.map(x => `<li>${x.adopted ? '✓ ' : ''}<b>${esc(x.name)}</b>: ${esc(x.text)}${x.requires && !x.adopted ? ` <span class="muted small">(after ${esc(b.policies.find(y => y.id === x.requires)?.name ?? '')})</span>` : ''}${b.open && !x.adopted ? ` ${btn(x.id, x.problem)}` : ''}</li>`).join('')}</ul>`;
    h += `<p class="small ${b.crowned ? '' : 'muted'}">Crown (all ${b.policies.length} adopted): ${esc(b.crown)}</p></div>`;
  }
  if (pv.rivals.length) h += `<h3>Rivals</h3>${pv.rivals.map(r => `<p class="small"><b style="color:${v.players[r.id].color}">${esc(v.players[r.id].name)}</b>: ${r.adopted} adopted${r.branches.length ? ` (${r.branches.map(esc).join(', ')})` : ''}</p>`).join('')}`;
  h += `<details class="how"><summary>How policies work</summary><p>Every city makes culture each turn, and some buildings and discoveries make more. Spend it to embrace a branch (its opening effect) or adopt a policy in a branch you have embraced; some policies need another first. Adopt every policy of a branch to win its crown. Later branches open only after enough discoveries, and some branches shut each other out. Adoption happens when you end the turn.</p></details>`;
  return h;
}

let victorySeen = false;
/** Draft mode: the match whose deal has been shown (by seed) */
let dealSeen = -1;
/** Draft mode: the cards the match dealt, face up. */
function dealPanel(): string {
  const v = view!;
  const ids = (v.dealt ?? []) as (keyof Mechanics)[];
  let h = `<h2>The deal</h2><div class="meta">${ids.length} rules for this match, dealt before turn 1</div>`;
  h += `<div class="deal">${ids.map((id, i) => `<div class="deal-card" style="animation-delay:${i * 90}ms"><div class="deal-mark">${RULE_MARK[id] ?? '•'}</div><div class="deal-title">${esc(TOGGLES[id]?.title ?? id)}</div><div class="deal-help">${esc(TOGGLES[id]?.help ?? '')}</div></div>`).join('')}</div>`;
  h += `<p class="muted">Every other option the deal draws from is off. The rules strip at the bottom keeps them all in view.</p>`;
  h += `<div class="center"><button class="ink-btn primary" id="deal-begin">Begin</button></div>`;
  return h;
}
/** Every way to win in play, with each realm's progress. All of it is public. */
function victoryPanel(): string {
  const v = view!;
  const name = (id: number) => `<b style="color:${v.players[id].color}">${esc(v.players[id].name)}</b>`;
  let h = `<h2>Victory</h2><div class="meta">${v.victory.length === 1 ? 'one way' : `${v.victory.length} ways`} to win in this match; the first to reach any of them wins</div>`;
  for (const c of v.victory) {
    h += `<div class="win-cond"><h3>${esc(c.name)}</h3><p class="muted">${esc(c.text)}</p>`;
    for (const p of c.progress) {
      const pct = p.target > 0 ? Math.min(100, Math.round(100 * p.value / p.target)) : null;
      h += `<div class="win-row">${name(p.player)}${p.player === v.me ? ' <i class="muted">(you)</i>' : ''}<span class="win-label">${esc(p.label)}</span>${pct !== null ? `<span class="win-bar"><span style="width:${pct}%;background:${v.players[p.player].color}"></span></span>` : ''}</div>`;
    }
    if (c.id === 'centre' && v.centreTile !== undefined) h += `<button class="ink-btn small" id="v-centre">Show the centre</button>`;
    h += `</div>`;
  }
  if (v.wonders) {
    h += `<h3>Wonders of the world</h3>`;
    if (!v.wonders.length) h += `<p class="muted">You know of no wonder yet. They are discoveries; a raised wonder is known to all.</p>`;
    for (const w of v.wonders) h += `<p class="small">★ <a href="#" data-card="building:${esc(w.id)}">${esc(w.name)}</a>: ${w.city !== undefined ? `stands in ${esc(w.city)} (${name(w.owner!)})` : '<span class="muted">not raised yet</span>'}</p>`;
  }
  return h;
}

function diploPanel(): string {
  const v = view!, d = v.diplomacy!;
  const name = (id: number) => `<b style="color:${v.players[id].color}">${esc(v.players[id].name)}</b>`;
  const parts = [d.parts.peace && 'peace', d.parts.trade && 'resources', d.parts.lore && 'discoveries', d.rivals.some(r => r.pacts) && 'agreements'].filter(Boolean).join(', ');
  let h = `<h2>Diplomacy</h2><div class="meta">in this match you can deal in ${parts}</div>`;
  h += `<h3>Offers to you</h3>`;
  if (!d.incoming.length) h += `<p class="muted">None this turn.</p>`;
  for (const x of d.incoming) {
    const a = diploAnswers.get(x.id);
    h += `<div class="deal"><p>${name(x.from)} offers: ${esc(x.text)}</p>${x.problem ? `<p class="warn">Can't be done now: ${esc(x.problem)}.</p>` : ''}
      <div class="chips tight"><button class="chip-opt ${a === 'accept' ? 'on' : ''}" data-answer="${x.id}" data-v="accept" ${x.problem ? 'disabled' : ''}>Accept</button><button class="chip-opt ${a === 'decline' ? 'on' : ''}" data-answer="${x.id}" data-v="decline">Decline</button></div>
      <div class="muted small">Open until turn ${x.expires}. Your answer takes effect when the turn ends.</div></div>`;
  }
  if (d.outgoing.length) {
    h += `<h3>Your offers, waiting</h3>`;
    for (const x of d.outgoing) h += `<p>To ${name(x.to)}: ${esc(x.text)} <span class="muted">(open until turn ${x.expires})</span></p>`;
  }
  if (draftOffers.length) {
    h += `<h3>Sent when you end the turn</h3>`;
    draftOffers.forEach((o, i) => { h += `<p>To ${name(o.to)}: ${esc(draftText(o))} <button class="ink-btn small" data-undraft="${i}">Remove</button></p>`; });
  }
  h += `<h3>Realms</h3>`;
  for (const r of d.rivals) {
    const held = (r.pacts ?? []).filter(x => x.until);
    h += `<div class="deal"><p>${name(r.id)} · ${r.atPeace ? `at peace until turn ${r.atPeace}` : 'at war'}${held.length ? ` · ${held.map(x => `${esc(x.name.replace(/^An? /, ''))} until turn ${x.until}`).join(', ')}` : ''}</p>`;
    if (offerTo !== r.id) { h += `<button class="ink-btn small" data-offer-to="${r.id}">Make an offer…</button></div>`; continue; }
    const opt = (xs: { id: string; name: string }[]) => `<option value="">nothing</option>${xs.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}`;
    h += `<div class="offer-form">`;
    if (d.parts.peace && !r.atPeace) h += `<label><input type="checkbox" id="o-peace" /> Peace for <input type="number" id="o-peace-n" min="${d.peaceTurns[0]}" max="${d.peaceTurns[1]}" value="10" class="ink num" /> turns</label>`;
    if (d.parts.trade) {
      if (r.resources.length) h += `<label>You give <input type="number" id="o-give-n" min="0" value="5" class="ink num" /> <select id="o-give-r" class="ink">${opt(r.resources)}</select></label>
        <label>They give <input type="number" id="o-take-n" min="0" value="5" class="ink num" /> <select id="o-take-r" class="ink">${opt(r.resources)}</select></label>`;
      else h += `<p class="muted small">You and ${esc(r.name)} know no resource in common yet.</p>`;
    }
    if (r.pacts) h += `<label>Agreement <select id="o-pact" class="ink"><option value="">none</option>${r.pacts.filter(x => !x.until).map(x => `<option value="${x.kind}" ${x.problem ? 'disabled' : ''}>${esc(x.name)}${x.cost ? ` (${x.cost} gold each)` : ''}${x.problem ? ` (${esc(x.problem)})` : ''}</option>`).join('')}</select></label>`;
    if (d.parts.lore) h += `<label>You teach <select id="o-give-k" class="ink">${opt(r.myLore)}</select></label><label>They teach <select id="o-take-k" class="ink">${opt(r.theirLore)}</select></label>`;
    h += `<div class="chips tight"><button class="ink-btn small primary" id="o-add" data-to="${r.id}">Add offer</button><button class="ink-btn small" id="o-cancel">Cancel</button></div></div></div>`;
  }
  h += `<h3>History</h3>`;
  if (!d.history.length) h += `<p class="muted">No offers yet.</p>`;
  else h += `<ul class="deal-log">${d.history.map(x => `<li class="out-${x.outcome.replace(' ', '-')}"><span class="when">T${x.made}${x.closed !== x.made ? `–${x.closed}` : ''}</span> ${x.from === v.me ? `You → ${name(x.to)}` : `${name(x.from)} → you`}: ${esc(x.text)} <b>${x.outcome}</b>${x.why ? ` <span class="muted">(${esc(x.why)})</span>` : ''}</li>`).join('')}</ul>`;
  h += `<details class="how"><summary>How deals work</summary><p>An offer is sent when you end your turn. The other realm can answer it in either of its next two turns. If they accept, the deal happens at the start of that turn's resolution, before anyone moves.</p>${d.parts.peace ? '<p>While a peace holds, neither side can attack the other or enter the other\'s cities.</p>' : ''}<p>If either side no longer has what it promised when the deal is accepted, it falls through.</p>${d.rivals.some(r => r.pacts) ? '<p>Agreements last 30 turns and keep the peace while they hold. Open borders (Writing) let units enter each other\'s land in peace, which is shut without them. A research agreement (Philosophy) costs each side gold, and when it ends each gains research worth a discovery. A defensive pact (Chivalry): whoever attacks one of you is at war with both.</p>' : ''}</details>`;
  return h;
}
function wireDiplo() {
  panel.querySelectorAll<HTMLButtonElement>('[data-answer]').forEach(b => { b.onclick = () => { diploAnswers.set(Number(b.dataset.answer), b.dataset.v as 'accept' | 'decline'); drawTop(); renderPanel(); }; });
  panel.querySelectorAll<HTMLButtonElement>('[data-undraft]').forEach(b => { b.onclick = () => { draftOffers.splice(Number(b.dataset.undraft), 1); renderPanel(); }; });
  panel.querySelectorAll<HTMLButtonElement>('[data-offer-to]').forEach(b => { b.onclick = () => { offerTo = Number(b.dataset.offerTo); renderPanel(); }; });
  const cancel = document.getElementById('o-cancel');
  if (cancel) cancel.onclick = () => { offerTo = null; renderPanel(); };
  const add = document.getElementById('o-add');
  if (add) add.onclick = () => {
    const val = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null)?.value ?? '';
    const o: Extract<DiploOrder, { kind: 'offer' }> = { kind: 'offer', to: Number(add.dataset.to), give: {}, take: {} };
    if ((document.getElementById('o-peace') as HTMLInputElement | null)?.checked) o.peace = Math.round(Number(val('o-peace-n')));
    const gr = val('o-give-r'), gn = Math.round(Number(val('o-give-n'))), tr = val('o-take-r'), tn = Math.round(Number(val('o-take-n')));
    if (gr && gn > 0) o.give!.resources = { [gr]: gn };
    if (tr && tn > 0) o.take!.resources = { [tr]: tn };
    if (val('o-give-k')) o.give!.knowledge = [val('o-give-k')];
    if (val('o-take-k')) o.take!.knowledge = [val('o-take-k')];
    if (val('o-pact')) o.pact = val('o-pact') as PactKind;
    if (!o.peace && !o.pact && !o.give!.resources && !o.take!.resources && !o.give!.knowledge && !o.take!.knowledge) { toast('Put something in the offer first.', 3000); return; }
    draftOffers.push(o); offerTo = null; renderPanel();
  };
}

/** What each seat's ponderings turned up and it has not looked at yet. Only opening the knowledge tree from the note clears it. */
type Found = { kid: string; name: string; via: string; what: string };
const unseenFound = new Map<number, Found[]>();
function collectFound(v: PlayerView) {
  const list = unseenFound.get(v.me) ?? [];
  for (const e of v.events) {
    if ((e.kind !== 'discovery' && e.kind !== 'tech') || !e.players.includes(v.me) || typeof e.data?.via !== 'string') continue;
    const kid = e.kind === 'discovery' && typeof e.data?.knowledge === 'string' ? e.data.knowledge : '';
    const name = kid ? v.knowledge.find(k => k.id === kid)?.name ?? v.atlas?.find(k => k.id === kid)?.name ?? kid : `Refined ${e.text.replace(/^.*? refined (.*?) by pondering.*$/, '$1')}`;
    const does = kid ? knowledgeDoes(v, kid) : [];
    if (!list.some(f => f.name === name)) list.push({ kid, name, via: String(e.data.via), what: kid ? (does.length ? does[0].text : DOES_NOTHING_ALONE) : '' });
  }
  if (list.length) unseenFound.set(v.me, list);
}
const foundPending = () => !!view && !!unseenFound.get(view.me)?.length;
/** The note: it stays (turn after turn) until it is clicked, which opens the knowledge tree on what was found. */
function drawFoundNote() {
  const box = $('found-note'), list = view ? unseenFound.get(view.me) ?? [] : [];
  if (!list.length) { box.hidden = true; return; }
  box.innerHTML = `<h3>∴ ${list.length === 1 ? 'A discovery' : `${list.length} discoveries`}</h3>${list.map(f => `<p><b>${esc(f.name)}</b> <span class="via">from pondering ${esc(f.via)}</span>.${f.what ? ` ${esc(f.what)}` : ''}</p>`).join('')}<p class="go">Open the knowledge tree to see ${list.length === 1 ? 'it' : 'them'} →</p>`;
  box.hidden = false;
  // just under the top bar (it wraps to more rows on a phone), never over its buttons
  box.style.top = `${Math.round(topbar.getBoundingClientRect().bottom + 8)}px`;
}
function openFound() {
  if (!view) return;
  const list = unseenFound.get(view.me) ?? [];
  unseenFound.delete(view.me);
  $('found-note').hidden = true;
  selection = null; renderPanel();
  setLane('knowledge'); openScreen = 'tree'; drawTop(); renderScreen();
  // show the (first) discovery found: its card, lit in the tree
  const kid = list.find(f => f.kid)?.kid;
  if (kid) { if (laneV().atlas && treeTab === 'atlas' && laneV().atlas!.some(n => n.id === kid)) showAtlasCard(kid); else showScreenCard(`know:${kid}`); }
}
{
  const box = $('found-note');
  box.setAttribute('role', 'button'); box.tabIndex = 0;
  box.onclick = () => openFound();
  box.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openFound(); } };
}

function logPanel(): string {
  const v = view!;
  return `<h2>Chronicle</h2><div class="meta">${v.turnOrder ? 'what happened since your last turn' : `what happened at the end of turn ${v.turn - 1}`}</div><div class="log">${v.events.length ? v.events.map(e => {
    const kid = e.kind === 'discovery' && typeof e.data?.knowledge === 'string' ? e.data.knowledge : '';
    const does = kid ? knowledgeDoes(v, kid) : [];
    const what = kid ? ` <a href="#" data-card="know:${esc(kid)}">${esc(does.length ? does[0].text : DOES_NOTHING_ALONE)}</a>` : '';
    return `<p class="${e.kind === 'stalled' ? 'warn' : ''}">${esc(e.text)}${what}</p>`;
  }).join('') : '<p class="muted">A quiet turn.</p>'}</div>`;
}

function wireCards(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('[data-card]').forEach(b => {
    if (!b.dataset.card) return;
    b.onclick = e => { e.preventDefault(); e.stopPropagation(); if (openScreen) showScreenCard(b.dataset.card!); else openCard(b.dataset.card!); };
  });
  root.querySelectorAll<HTMLElement>('.rchip[data-res]').forEach(b => {
    if (!b.dataset.res) return;
    b.onclick = e => { e.preventDefault(); e.stopPropagation(); if (openScreen) showScreenCard(`res:${b.dataset.res}`); else openCard(`res:${b.dataset.res}`); };
  });
}

function wirePanel() {
  const begin = document.getElementById('deal-begin');
  if (begin) begin.onclick = () => {
    dealSeen = view!.seed;
    selection = needsPonder() ? (setLane(laneNeedingPick()!), { kind: 'ponder' }) : null;
    drawTop(); renderPanel();
  };
  if (selection?.kind === 'spells') wireSpells();
  const later = document.getElementById('policy-later');
  if (later) later.onclick = () => { policyLater = view?.turn ?? 0; drawTop(); renderPanel(); };
  if (selection?.kind === 'dynasty') {
    const wrap = panel.querySelector<HTMLElement>('.ft-wrap');
    // keep the tree where it was after a tap; otherwise open it on the ruler
    if (wrap) {
      if (dynastyScroll) { wrap.scrollLeft = dynastyScroll[0]; wrap.scrollTop = dynastyScroll[1]; }
      else { wrap.scrollLeft = Number(wrap.dataset.focusX) - wrap.clientWidth / 2; wrap.scrollTop = Number(wrap.dataset.focusY) - wrap.clientHeight / 2; }
    }
    panel.querySelectorAll<SVGGElement>('[data-person]').forEach(g => { g.onclick = () => { dynastyPick = Number(g.dataset.person); dynastyScroll = wrap ? [wrap.scrollLeft, wrap.scrollTop] : null; renderPanel(); }; });
  } else dynastyScroll = null;
  if (selection?.kind === 'civics') panel.querySelectorAll<HTMLButtonElement>('[data-civic]').forEach(b => { b.onclick = () => {
    const id = b.dataset.civic!, k = Number(b.dataset.choice) as 0 | 1;
    if (pendingCivics.get(id) === k) pendingCivics.delete(id); else pendingCivics.set(id, k);
    drawTop(); renderPanel();
  }; });
  if (selection?.kind === 'government' && view?.governments) {
    panel.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach(b => { b.onclick = () => setGov({ ...(pendingGov?.id ? { id: pendingGov.id } : {}), cards: [...govCards(), b.dataset.slot!] }); });
    panel.querySelectorAll<HTMLButtonElement>('[data-unslot]').forEach(b => { b.onclick = () => setGov({ ...(pendingGov?.id ? { id: pendingGov.id } : {}), cards: govCards().filter(c => c !== b.dataset.unslot) }); });
    panel.querySelectorAll<HTMLButtonElement>('[data-gov]').forEach(b => { b.onclick = () => {
      const id = b.dataset.gov || undefined, slots = govSlots(id ?? view!.governments!.current);
      // the cards that still fit the new slots stay
      const kept: string[] = [];
      for (const c of govCards()) if (fits([...kept, c], slots)) kept.push(c);
      setGov({ ...(id ? { id } : {}), cards: kept });
    }; });
    const undo = document.getElementById('gov-undo');
    if (undo) undo.onclick = () => { pendingGov = null; drawTop(); renderPanel(); };
  }
  if (selection?.kind === 'minors') {
    panel.querySelectorAll<HTMLButtonElement>('[data-gift]').forEach(b => { b.onclick = () => { pendingGifts.push({ to: Number(b.dataset.gift), gold: Number(b.dataset.gold) }); drawTop(); renderPanel(); }; });
    panel.querySelectorAll<HTMLButtonElement>('[data-minor-war]').forEach(b => { b.onclick = () => { const id = Number(b.dataset.minorWar); pendingWar = pendingWar.includes(id) ? pendingWar.filter(x => x !== id) : [...pendingWar, id]; renderPanel(); }; });
    panel.querySelectorAll<HTMLButtonElement>('[data-ungift]').forEach(b => { b.onclick = () => { pendingGifts = pendingGifts.filter(g => g.to !== Number(b.dataset.ungift)); drawTop(); renderPanel(); }; });
  }
  if (selection?.kind === 'faith') panel.querySelectorAll<HTMLButtonElement>('[data-faith]').forEach(b => { b.onclick = () => {
    const what = b.dataset.faith as 'pantheon' | 'found', g = b.dataset.gift as Gift;
    pendingFaith = pendingFaith?.[what] === g ? null : { [what]: g }; drawTop(); renderPanel();
  }; });
  if (selection?.kind === 'greats') {
    panel.querySelectorAll<HTMLButtonElement>('[data-great]').forEach(b => { b.onclick = () => { pendingGreats.push({ kind: b.dataset.great as GreatKind, ...(b.dataset.greatCity ? { city: Number(b.dataset.greatCity) } : {}) }); drawTop(); renderPanel(); }; });
    panel.querySelectorAll<HTMLButtonElement>('[data-great-undo]').forEach(b => { b.onclick = () => { const i = pendingGreats.findIndex(x => x.kind === b.dataset.greatUndo); if (i >= 0) pendingGreats.splice(i, 1); drawTop(); renderPanel(); }; });
  }
  if (selection?.kind === 'policies') panel.querySelectorAll<HTMLButtonElement>('[data-adopt]').forEach(b => { b.onclick = () => { pendingPolicy = pendingPolicy === b.dataset.adopt ? null : b.dataset.adopt!; drawTop(); renderPanel(); }; });
  const vc = document.getElementById('v-centre');
  if (vc && view?.centreTile !== undefined) { const t = view.centreTile; vc.onclick = () => renderer.centerOn(t); }
  const hold = document.getElementById('u-hold');
  if (hold && selection?.kind === 'unit') { const id = selection.id; hold.onclick = () => { paths.delete(id); goals.delete(id); shots.delete(id); renderPanel(); }; }
  if (selection?.kind === 'unit') { const id = selection.id; panel.querySelectorAll<HTMLButtonElement>('[data-work]').forEach(b => { b.onclick = () => {
    if (!canOrder(id, false)) return;
    const u = view!.units.find(x => x.id === id), told = workOrder.get(id), now = told === undefined ? u?.working?.work : told || undefined;
    if (now === b.dataset.work) workOrder.set(id, ''); else { workOrder.set(id, b.dataset.work!); paths.delete(id); goals.delete(id); shots.delete(id); }
    drawTop(); renderPanel();
  }; }); }
  if (selection?.kind === 'unit') { const id = selection.id; panel.querySelectorAll<HTMLButtonElement>('[data-promo]').forEach(b => { b.onclick = () => {
    const pr = b.dataset.promo!;
    // moves at once: a promotion is taken at once too
    if (instant()) { session!.move!({ player: view!.me, units: [{ unit: id, promote: pr }], cities: [] }); return; }
    if (promoOrder.get(id) === pr) promoOrder.delete(id); else promoOrder.set(id, pr);
    renderPanel();
  }; }); }
  const fb = document.getElementById('u-found');
  if (fb && selection?.kind === 'unit') { const id = selection.id; fb.onclick = () => { if (!canOrder(id, false)) return; found.add(id); shots.delete(id); paths.delete(id); goals.delete(id); renderPanel(); }; }
  const back = document.getElementById('pback');
  if (back && selection?.kind === 'card') { const b = selection.back; back.onclick = () => { selection = b; renderPanel(); }; }
  if (selection?.kind === 'city') {
    const id = selection.id;
    panel.querySelectorAll<HTMLButtonElement>('[data-build]').forEach(b => { b.onclick = () => {
      const bid = b.dataset.build || null;
      const opt = view!.cities.find(x => x.id === id)?.buildOptions?.find(o => o.id === bid);
      if (opt?.kind === 'work' && opt.sites?.length) {
        // the panel steps aside so the map can be tapped; the city's free tiles light up
        placing = { city: id, work: opt.id.slice(5), sites: opt.sites };
        toast(`Tap a highlighted tile for the ${opt.label}. Esc to cancel.`, 8000); selection = null; renderPanel();
        return;
      }
      cityBuild.set(id, bid); cityBuy.delete(id); drawTop(); renderPanel();
    }; });
    const cb = document.getElementById('c-buy'); if (cb) cb.onclick = () => { cityBuy.add(id); drawTop(); renderPanel(); };
    const cu = document.getElementById('c-unbuy'); if (cu) cu.onclick = () => { cityBuy.delete(id); drawTop(); renderPanel(); };
    const ct = document.getElementById('c-tile'); if (ct) ct.onclick = () => {
      const prices = view!.cities.find(x => x.id === id)?.buyTiles ?? {};
      buyingTile = { city: id, prices };
      const ps = Object.values(prices);
      toast(`Tap a highlighted tile to buy it (${goldRange(ps)}). Esc to cancel.`, 8000); selection = null; renderPanel();
    };
    const cn = document.getElementById('c-untile'); if (cn) cn.onclick = () => { cityBuyTile.delete(id); drawTop(); renderPanel(); };
    panel.querySelectorAll<HTMLButtonElement>('[data-build-all]').forEach(b => { b.onclick = () => buildEverywhere(b.dataset.buildAll!); });
    panel.querySelectorAll<HTMLButtonElement>('[data-focus]').forEach(b => { b.onclick = () => {
      const f = b.dataset.focus as CityFocus;
      if (view!.cities.find(x => x.id === id)?.pop?.focus === f) cityFocus.delete(id); else cityFocus.set(id, f);
      renderPanel();
    }; });
  }
  if (selection?.kind === 'diplo') wireDiplo();
  if (selection?.kind === 'ponder') {
    wireLaneTabs(panel);
    panel.querySelectorAll<HTMLButtonElement>('[data-topic]').forEach(b => { b.onclick = () => { ponderChoice = b.dataset.topic!; drawTop(); renderPanel(); }; });
    panel.querySelectorAll<HTMLButtonElement>('[data-goal]').forEach(b => { b.onclick = () => { researchChoice = b.dataset.goal!; drawTop(); renderPanel(); }; });
    const rt = document.getElementById('r-tree'); if (rt) rt.onclick = () => { openScreen = 'tree'; renderScreen(); };
    const rc = document.getElementById('r-clear'); if (rc) rc.onclick = () => { researchChoice = ''; drawTop(); renderPanel(); };
  }
  wireCards(panel);
}

// ---------------------------------------------------------------- full screens: knowledge tree, tech
function toggleScreen(which: 'tree' | 'tech' | 'diplo') { if (openScreen === which) closeScreen(); else { openScreen = which; renderScreen(); } }
function closeScreen() { openScreen = null; screen.hidden = true; screen.innerHTML = ''; screen.className = ''; if (view) drawTop(); }

function renderScreen() {
  if (!view || !openScreen) return;
  const v = view, L = laneV();
  const laneKnown = v.knowledge.filter(k => (k.lane ?? 'knowledge') === uiLane), laneUps = v.upgrades.filter(u => (u.lane ?? 'knowledge') === uiLane);
  screen.hidden = false;
  if (openScreen === 'diplo') { if (v.diplomacy) renderDiploScreen(); else closeScreen(); return; }
  const title = openScreen === 'tree' ? (uiLane === 'knowledge' ? 'Knowledge' : `${L.name} tree`) : 'Tech';
  const sub = openScreen === 'tree' ? (L.atlas && treeTab === 'atlas' ? `Every discovery in this ${uiLane === 'knowledge' ? 'match' : 'tree'}: you know ${L.atlas.filter(n => n.known).length} of ${L.atlas.length}. ${L.research ? 'Tap any to make it your goal: the whole way there lights up, and research learns it step by step.' : 'Bold ones are within reach of your pondering.'}` : `${laneKnown.length} ${laneKnown.length === 1 ? 'discovery' : 'discoveries'}${laneUps.length || uiLane === 'knowledge' ? `, ${laneUps.length} ${laneUps.length === 1 ? 'upgrade' : 'upgrades'}` : ''} in this tree. Only what you know is drawn.`) : 'Your units and the upgrades you have made for them';
  const switcher = openScreen === 'tree' && lanesHere().length > 1
    ? `<div class="tree-switch" role="tablist" aria-label="Trees">${lanesHere().map(l => { const lv = laneV(l); return `<button class="tree-switch-btn lane-${l} ${l === uiLane ? 'on' : ''}" role="tab" aria-selected="${l === uiLane}" data-lane-tab="${l}"><span class="mark">${l === 'knowledge' ? '∴' : lv.mark}</span> ${l === 'knowledge' ? 'Knowledge tree' : `${lv.name} tree`}${topicOf(l) ? '' : ' <small>(nothing chosen)</small>'}</button>`; }).join('')}</div>`
    : '';
  screen.className = openScreen === 'tree' ? `tree-screen lane-${uiLane}` : '';
  screen.innerHTML = `<div class="screen-head"><h1>${openScreen === 'tree' && uiLane !== 'knowledge' ? `${L.mark} ` : ''}${title}${openScreen === 'tree' && uiLane === 'knowledge' && lanesHere().length > 1 ? ' tree' : ''}</h1><span class="muted">${sub}</span><button class="ink-btn small" id="s-close">Close</button>${switcher}</div><div class="screen-body"><div class="screen-main" id="s-main"></div><aside class="screen-card" id="s-card" hidden></aside></div>`;
  $('s-close').onclick = closeScreen;
  wireLaneTabs(screen.querySelector('.screen-head') as HTMLElement);
  const main = $('s-main');
  if (openScreen === 'tree' && L.atlas && treeTab === 'atlas') {
    const goal = L.research ? currentTopic() : '';
    const path = L.research ? goalPath(goal) : [];
    main.innerHTML = `${treeTabs()}<div class="tree-box" id="tree-box">${atlasSVG({ ...v, atlas: L.atlas, research: L.research, ponder: L.ponder }, goal, path)}</div>`;
    wireTreeTabs();
    const box = $('tree-box');
    const pz = enablePanZoom(box, box.querySelector('svg')!);
    atlasFocus = null;
    // hovering a discovery shows its own links; leaving it goes back to the one whose card is open, after a moment,
    // so that moving from one discovery to the next swaps the focus instead of flashing the whole tree back and forth.
    // A drag (a button held) pans the tree and leaves the focus alone.
    box.querySelectorAll<SVGGElement>('[data-atlas]').forEach(n => {
      n.addEventListener('pointerenter', e => { if (e.pointerType !== 'mouse' || e.buttons) return; clearTimeout(atlasHoverOut); setAtlasFocus(n.dataset.atlas!); });
      n.addEventListener('pointerleave', e => { if (e.pointerType !== 'mouse' || e.buttons) return; clearTimeout(atlasHoverOut); atlasHoverOut = window.setTimeout(() => setAtlasFocus(atlasFocus), 180); });
    });
    box.querySelectorAll<SVGGElement>('[data-atlas]').forEach(n => n.addEventListener('click', () => {
      if (pz.wasDrag()) return;
      const id = n.dataset.atlas!, node = L.atlas!.find(x => x.id === id);
      // Science: a click on a discovery you can reach makes it your goal; the whole way there lights up
      if (L.research && node && !node.known && node.path && !submitted && currentTopic() !== id) { setGoal(id); return; }
      showAtlasCard(id);
    }));
    markPondered();
  } else if (openScreen === 'tree') {
    const empty = `<p class="muted pad">Nothing in this tree yet. ${uiLane === 'knowledge' ? 'Choose something to ponder from the ∴ chip at the top.' : `Choose what this tree works on from its ${L.mark} chip at the top.`}</p>`;
    if (!laneKnown.length && !laneUps.length) { main.innerHTML = `${L.atlas ? treeTabs() : ''}${empty}`; if (L.atlas) wireTreeTabs(); return; }
    main.innerHTML = `${L.atlas ? treeTabs() : ''}<div class="tree-box" id="tree-box">${treeSVG(v, buildTree(v, uiLane))}</div>`;
    if (L.atlas) wireTreeTabs();
    const box = $('tree-box');
    const pz = enablePanZoom(box, box.querySelector('svg')!);
    box.querySelectorAll<SVGGElement>('.tnode.click').forEach(n => n.addEventListener('click', () => { if (!pz.wasDrag()) showScreenCard(n.dataset.card!); }));
    markPondered();
  } else {
    main.innerHTML = techHTML();
    wireCards(main);
  }
}

/** The diplomacy screen: every realm you have met around a table, the peaces between them, and your deals. */
function renderDiploScreen() {
  const v = view!, d = v.diplomacy!;
  const met = d.realms.filter(r => r.met && r.alive);
  const unmet = d.realms.filter(r => !r.met && r.alive).length;
  if (diploFocus !== null && !met.some(r => r.id === diploFocus)) diploFocus = null;
  const seats = [v.me, ...met.map(r => r.id)];
  const R = 150, C = 200;
  // you sit at the bottom; the others around the table
  const pos = new Map(seats.map((id, i) => { const a = Math.PI / 2 + (2 * Math.PI * i) / seats.length; return [id, { x: C + R * Math.cos(a), y: C + R * Math.sin(a) }]; }));
  const left = (until: number) => until - v.turn;
  let svg = `<svg class="council" viewBox="-30 -20 460 450" role="img" aria-label="Realms and the peaces between them"><circle cx="${C}" cy="${C}" r="${R - 62}" class="table" />`;
  for (const rel of d.relations) {
    const a = pos.get(rel.a), b = pos.get(rel.b);
    if (!a || !b) continue; // only realms seated at the table get a line
    const lit = diploFocus === null || rel.a === diploFocus || rel.b === diploFocus;
    svg += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="peace-line ${lit ? '' : 'dim'}" />`;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    svg += `<g class="peace-tag ${lit ? '' : 'dim'}"><rect x="${mx - 30}" y="${my - 11}" width="60" height="22" rx="11" /><text x="${mx}" y="${my + 4}">${left(rel.until)} ${left(rel.until) === 1 ? 'turn' : 'turns'}</text></g>`;
  }
  for (const id of seats) {
    const p = pos.get(id)!, pl = v.players[id];
    if (!pl) continue;
    svg += `<g class="seal ${id === v.me ? 'me' : 'click'} ${diploFocus === id ? 'on' : ''}" ${id === v.me ? '' : `data-realm="${id}" tabindex="0" role="button"`}>
      <circle cx="${p.x}" cy="${p.y}" r="30" style="fill:${pl.color}" /><text x="${p.x}" y="${p.y + 6}" class="initial">${esc(pl.name.slice(0, 1))}</text>
      <text x="${p.x}" y="${p.y + 48}" class="seal-name">${esc(pl.name)}${id === v.me ? ' (you)' : ''}</text></g>`;
  }
  svg += `</svg>`;
  const name = (id: number) => `<b style="color:${v.players[id].color}">${esc(v.players[id].name)}</b>`;
  const peaceWith = (id: number) => d.relations.filter(r => r.a === id || r.b === id).map(r => ({ other: r.a === id ? r.b : r.a, until: r.until }));
  let side = '';
  if (diploFocus !== null) {
    const ps = peaceWith(diploFocus), mine = ps.find(x => x.other === v.me), others = ps.filter(x => x.other !== v.me);
    side += `<div class="realm-card"><h2>${name(diploFocus)}</h2>
      <p>${mine ? `At peace with you until turn ${mine.until} (${left(mine.until)} turns left).` : 'At war with you.'}</p>
      <p>${others.length ? `Also at peace with ${others.map(x => `${name(x.other)} (until turn ${x.until})`).join(', ')}.` : 'At peace with no other realm you know.'}</p>
      <div class="chips tight"><button class="ink-btn small primary" id="ds-offer" data-to="${diploFocus}">Make an offer…</button><button class="ink-btn small" id="ds-all">Show all deals</button></div></div>`;
  } else side += `<p class="muted">Pick a realm on the table to see only your deals with it.</p>`;
  const deals = d.history.filter(x => x.outcome === 'accepted' && (diploFocus === null || x.from === diploFocus || x.to === diploFocus));
  side += `<h3>Your deals${diploFocus !== null ? ` with ${name(diploFocus)}` : ''}</h3>`;
  side += deals.length ? `<ul class="deal-log">${deals.map(x => `<li><span class="when">T${x.closed}</span> ${x.from === v.me ? `You → ${name(x.to)}` : `${name(x.from)} → you`}: ${esc(x.text)}</li>`).join('')}</ul>` : `<p class="muted">No deals agreed yet.</p>`;
  const waiting = d.incoming.filter(x => !diploAnswers.has(x.id)).length;
  screen.innerHTML = `<div class="screen-head"><h1>Diplomacy</h1><span class="muted">${met.length ? `${met.length} ${met.length === 1 ? 'realm' : 'realms'} met` : 'You have met no one yet'}${unmet ? `, ${unmet} not yet met` : ''}. A line is a peace, with the turns it has left; no line means war.</span>
    <button class="ink-btn small ${waiting ? 'must-ponder' : ''}" id="ds-offers">Offers${waiting ? ` (${waiting})` : ''}</button><button class="ink-btn small" id="s-close">Close</button></div>
    <div class="screen-body diplo-screen"><div class="screen-main council-box">${svg}</div><aside class="diplo-side">${side}</aside></div>`;
  $('s-close').onclick = closeScreen;
  $('ds-offers').onclick = () => { closeScreen(); selection = { kind: 'diplo' }; renderPanel(); };
  screen.querySelectorAll<SVGGElement>('[data-realm]').forEach(g => {
    const pick = () => { const id = Number(g.dataset.realm); diploFocus = diploFocus === id ? null : id; renderDiploScreen(); };
    g.addEventListener('click', pick);
    g.addEventListener('keydown', e => { if ((e as KeyboardEvent).key === 'Enter') pick(); });
  });
  const all = document.getElementById('ds-all');
  if (all) all.onclick = () => { diploFocus = null; renderDiploScreen(); };
  const off = document.getElementById('ds-offer');
  if (off) off.onclick = () => { offerTo = Number(off.dataset.to); closeScreen(); selection = { kind: 'diplo' }; renderPanel(); };
}

/** Science: the steps to a goal, in order: the server's plan for the goal in play, the atlas's plan for a new one. */
function goalPath(goal: string): string[] {
  if (!view || !goal) return [];
  const v = laneV();
  if (!v.research) return [];
  if (goal === v.research.target && researchChoice === null) return v.research.path;
  return v.atlas?.find(n => n.id === goal)?.path ?? (goal === v.research.target ? v.research.path : [goal]);
}
/** Science: make this the research goal, redraw the tree with its path, and show its card. */
function setGoal(id: string) {
  researchChoice = id;
  drawTop();
  if (selection?.kind === 'ponder') renderPanel();
  if (openScreen === 'tree') { renderScreen(); if (view?.atlas?.some(n => n.id === id)) showAtlasCard(id); }
}
/** Visible tree: the whole tree, or the story of what you found. */
let treeTab: 'atlas' | 'history' = 'atlas';
const treeTabs = () => `<div class="chips tight tree-tabs"><button class="chip-opt ${treeTab === 'atlas' ? 'on' : ''}" data-tree-tab="atlas">The whole tree</button><button class="chip-opt ${treeTab === 'history' ? 'on' : ''}" data-tree-tab="history">What you found</button></div>`;
function wireTreeTabs() { screen.querySelectorAll<HTMLButtonElement>('[data-tree-tab]').forEach(b => { b.onclick = () => { treeTab = b.dataset.treeTab as 'atlas' | 'history'; renderScreen(); }; }); wireLaneTabs(screen); }
/** Three trees: tabs to switch between the Knowledge, Culture and Magic trees (none when there is only one). */
function laneTabs(): string {
  if (!view?.lanes.length) return '';
  return `<div class="chips tight lane-tabs">${lanesHere().map(l => { const lv = laneV(l); return `<button class="chip-opt ${l === uiLane ? 'on' : ''} ${topicOf(l) ? '' : 'unset'}" data-lane-tab="${l}">${l === 'knowledge' ? '∴' : lv.mark} ${lv.name}</button>`; }).join('')}</div>`;
}
function wireLaneTabs(root: HTMLElement) {
  root.querySelectorAll<HTMLButtonElement>('[data-lane-tab]').forEach(b => { b.onclick = () => { setLane(b.dataset.laneTab as UILane); drawTop(); if (openScreen) renderScreen(); if (selection?.kind === 'ponder') renderPanel(); }; });
}
/** The open tree: the discovery in focus (its card is open), shown with its links. */
let atlasFocus: string | null = null;
let atlasHoverOut = 0;
function setAtlasFocus(id: string | null) {
  const svg = document.querySelector<SVGSVGElement>('#tree-box svg.atlas');
  if (svg) focusAtlas(svg, id);
}
function showAtlasCard(id: string) {
  const v = { ...view!, ...laneV() }, n = v.atlas!.find(x => x.id === id)!;
  const c = $('s-card');
  c.hidden = false;
  const kindWord: Record<string, string> = { resource: 'A resource', unit: 'A unit', building: 'A building', bonus: 'An insight', work: 'A work (a building outside the city)', spell: 'A spell' };
  const from = n.sources.map(s => s.via ? `<a href="#" data-atlas-go="${esc(s.via)}">${esc(s.label)}</a>` : esc(s.label)).join(', ');
  let h = `<button class="close" id="sc-close" aria-label="Close">×</button><h2>${esc(n.name)}</h2><div class="meta">${kindWord[n.kind] ?? 'A discovery'} · tier ${n.tier}${n.known ? ' · known' : n.open ? ' · open now' : ''}</div>`;
  if (!v.research) h += ponderButton(`atlas:${id}`);
  if (n.detail) h += `<p>${esc(n.detail)}</p>`;
  // Several unlocks a discovery: everything that comes with it
  if (n.bundle?.length) h += `<h3>Comes with</h3><ul class="abilities">${n.bundle.map(m => `<li><b>${esc(m.name)}</b>${m.detail ? ` ${esc(m.detail)}` : m.text ? ` ${esc(m.text)}` : ''}</li>`).join('')}</ul>`;
  // a unit's dice, drawn as dice (hover or tap a face with an ability to read it)
  if (n.dice) { const dv = { ...view!, effects: { ...n.dice.faceEffects, ...view!.effects } }; h += view!.mechanics.onePower ? `<h3>Power die <span class="dsz">${n.dice.attack.length} faces</span></h3>${diceRow(dv, n.dice.attack)}` : `<h3>Attack die <span class="dsz">${n.dice.attack.length} faces</span></h3>${diceRow(dv, n.dice.attack)}<h3>Defense die <span class="dsz">${n.dice.defense.length} faces</span></h3>${diceRow(dv, n.dice.defense)}`; }
  if (n.text && n.text !== n.detail) h += `<p>${esc(n.text)}</p>`;
  if (n.does?.length) h += `<h3>What it does</h3><ul class="abilities">${n.does.map(d => `<li>${esc(d)}</li>`).join('')}</ul>`;
  h += `<p class="muted">Comes from: ${from || 'anywhere'}.</p>`;
  const leads = v.atlas!.filter(x => x.id !== n.id && x.sources.some(s => s.via === n.id));
  if (leads.length) h += `<p class="muted">Leads to: ${leads.map(x => `<a href="#" data-atlas-go="${esc(x.id)}">${esc(x.name)}</a>${x.known ? ' ✓' : ''}`).join(', ')}.</p>`;
  h += `<p class="muted small"><span class="lk in">━</span> lines lead here, <span class="lk out">━</span> lines lead on.</p>`;
  if (n.needs?.length) h += `<p class="muted">Learned only after: ${n.needs.map(x => `<a href="#" data-atlas-go="${esc(x.id)}">${esc(x.name)}</a>${x.known ? ' ✓' : ''}`).join(', ')}.</p>`;
  if (v.research && !n.known) {
    const isGoal = currentTopic() === n.id;
    if (n.path) {
      const steps = n.path, total = steps.reduce((s, id) => s + (v.atlas!.find(x => x.id === id)?.cost ?? 0), 0);
      const pace = v.research.power > 0 ? ` · about ${Math.max(1, Math.ceil(total / v.research.power))} turns at ${v.research.power} a turn` : '';
      h += `<h3>The way there</h3><ol class="small path-steps">${steps.map(id => { const s = v.atlas!.find(x => x.id === id); return `<li><a href="#" data-atlas-go="${esc(id)}">${esc(s?.name ?? id)}</a> <span class="muted">${s?.cost ?? ''} research</span></li>`; }).join('')}</ol>`;
      h += `<p class="muted small">${steps.length} ${steps.length === 1 ? 'step' : 'steps'}, ${total} research${pace}. They are learned one after the other.</p>`;
      const top = Math.max(...steps.map(id => v.atlas!.find(x => x.id === id)?.tier ?? 1));
      const need = (top - 1) * 3, have = view!.knowledge.length;
      if (need > have + steps.length - 1) h += `<p class="muted small">Tier ${top} opens once you know ${need} discoveries (you know ${have}): until then research also takes the cheapest open discoveries, and the full route shows in the research panel from next turn.</p>`;
      h += isGoal ? `<p><b>★ This is your goal.</b> <button class="ink-btn small" id="ac-clear" ${submitted ? 'disabled' : ''}>Clear the goal</button></p>` : `<button class="ink-btn small primary" id="ac-goal" ${submitted ? 'disabled' : ''}>Make this my goal</button>`;
    } else h += `<p class="muted">${n.cost} research. Out of reach for now: the way to it is shut (a resource or discovery it needs can't be researched yet).</p>`;
  } else if (!n.known && !v.research) {
    h += `<p class="muted">${n.open ? 'You could find it now by pondering one of the things it comes from.' : 'Not within reach yet: it needs more of what you know first.'}</p>`;
    // the things it comes from that you can ponder now: pick one here
    // with the chance each one gives of finding it on the next pondering, best first
    const pct = (x: number) => x >= 0.995 ? '100%' : x < 0.01 ? '<1%' : `${Math.round(x * 100)}%`;
    const from = n.odds?.length ? n.odds.map(o => ({ t: o.topic, label: o.label, ch: o.chance as number | undefined }))
      : (n.open ? [...new Set(n.sources.map(s => s.topic))].filter(t => v.ponder.topics.some(x => x.topic === t)).map(t => ({ t, label: v.ponder.topics.find(x => x.topic === t)!.label, ch: undefined as number | undefined })) : []);
    if (n.odds?.length) h += `<h3>Chance when pondering</h3>`;
    if (from.length) h += `<p class="ponder-here">${from.map(({ t, label, ch }) => { const odd = ch !== undefined ? ` <b class="odds">${pct(ch)}</b>` : ''; return currentTopic() === t ? `<span class="chip-opt on">∴ ${esc(label)}${odd} (pondering)</span>` : `<button class="ink-btn small" data-ponder-topic="${esc(t)}" ${submitted ? 'disabled' : ''}>∴ Ponder ${esc(label)}${odd}</button>`; }).join(' ')}</p>`;
    if (n.odds?.length) h += `<p class="muted small">The chance this is what a pondering of that topic turns up next.</p>`;
  }
  c.innerHTML = h;
  atlasFocus = id; setAtlasFocus(id);
  $('sc-close').onclick = () => { c.hidden = true; atlasFocus = null; setAtlasFocus(null); };
  c.querySelectorAll<HTMLAnchorElement>('[data-atlas-go]').forEach(a => { a.onclick = e => { e.preventDefault(); showAtlasCard(a.dataset.atlasGo!); }; });
  const g = document.getElementById('ac-goal');
  if (g) g.onclick = () => setGoal(n.id);
  const cl = document.getElementById('ac-clear');
  if (cl) cl.onclick = () => { setGoal(''); };
  wirePonderButton(c, () => showAtlasCard(id));
}

/** Pondering from the tree: the topic a tree node stands for (a discovery, the unit or building it brings, a kind of land), if it can be pondered now. */
function ponderTopicOf(key: string): Topic | null {
  const L = laneV();
  if (L.research) return null;
  const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  const cands: string[] = [];
  if (kind === 'know' || kind === 'atlas') {
    cands.push(`knowledge:${id}`);
    const k = view!.knowledge.find(x => x.id === id);
    if (k?.unlocks.unit) cands.push(`unit:${k.unlocks.unit}`);
    if (k?.unlocks.building) cands.push(`building:${k.unlocks.building}`);
  } else if (kind === 'topic') cands.push(id);
  else if (kind === 'unit' || kind === 'building') cands.push(key);
  return cands.find(t => L.ponder.topics.some(x => x.topic === t)) ?? null;
}
/** The "Ponder this" line on a tree card: pick it as the realm's topic, or say that it is the topic already. */
function ponderButton(key: string): string {
  const t = ponderTopicOf(key);
  if (!t) return '';
  if (currentTopic() === t) return `<p class="ponder-here"><b>∴ Your realm ponders this.</b></p>`;
  const stored = laneV().ponder.topics.find(x => x.topic === t)?.progress ?? 0;
  return `<p class="ponder-here"><button class="ink-btn small primary" data-ponder-topic="${esc(t)}" ${submitted ? 'disabled' : ''}>∴ Ponder this</button>${stored ? ` <span class="muted small">${stored} thought stored</span>` : ''}</p>`;
}
function wirePonderButton(root: HTMLElement, again: () => void) {
  root.querySelectorAll<HTMLButtonElement>('[data-ponder-topic]').forEach(b => { b.onclick = () => {
    ponderChoice = b.dataset.ponderTopic!;
    drawTop();
    if (selection?.kind === 'ponder') renderPanel();
    markPondered();
    again();
  }; });
}
/** The tree node(s) for the topic being pondered get a mark. */
function markPondered() {
  const box = document.getElementById('tree-box');
  if (!box) return;
  const t = currentTopic();
  box.querySelectorAll('.tnode.pondered').forEach(n => n.classList.remove('pondered'));
  if (!t) return;
  box.querySelectorAll<SVGGElement>('[data-atlas]').forEach(n => { if (ponderTopicOf(`atlas:${n.dataset.atlas}`) === t) n.classList.add('pondered'); });
  box.querySelectorAll<SVGGElement>('.tnode[data-card]').forEach(n => { const k = n.dataset.card ?? ''; if (k && ponderTopicOf(k) === t) n.classList.add('pondered'); });
}
function showScreenCard(key: string) {
  const c = $('s-card');
  c.hidden = false;
  c.innerHTML = `<button class="close" id="sc-close" aria-label="Close">×</button>` + cardHTML(key) + (openScreen === 'tree' ? ponderButton(key) : '');
  $('sc-close').onclick = () => { c.hidden = true; };
  wireCards(c);
  wirePonderButton(c, () => showScreenCard(key));
}

function techHTML(): string {
  const v = view!;
  const mine = Object.values(v.unitTypes).filter(t => t.known).sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name));
  const groups: [string, typeof mine][] = [['Land', mine.filter(t => t.domain === 'land')], ['Amphibious', mine.filter(t => t.domain === 'amphibious')], ['Ships', mine.filter(t => t.domain === 'water')]];
  let h = '';
  for (const [label, list] of groups) {
    if (!list.length) continue;
    h += `<h3>${label}</h3><div class="tech-grid">`;
    for (const t of list) {
      const ups = t.upgrades ?? [];
      h += `<div class="tech-row ${ups.length ? 'has-up' : ''}"><div class="tr-head"><a href="#" data-card="unit:${esc(t.id)}"><b>${esc(t.name)}</b></a> <span class="muted">tier ${t.tier} · ${t.alive ?? 0} alive</span>${ups.length ? ` <span class="badge">${ups.length} upgrade${ups.length > 1 ? 's' : ''}</span>` : ''}</div>`;
      if (t.base) {
        const changed = ups.length > 0;
        // drawn as dice; faces an upgrade changed are ringed (hover or tap one to see what it was)
        const why = ups.at(-1)?.name;
        h += `<div class="tech-dice">${v.mechanics.onePower ? `<span class="td-l">Power</span>${diceRow(v, t.attack, changed ? t.base.attack : undefined, why)}` : `<span class="td-l">Attack</span>${diceRow(v, t.attack, changed ? t.base.attack : undefined, why)}<span class="td-l">Defense</span>${diceRow(v, t.defense, changed ? t.base.defense : undefined, why)}`}<span class="td-l">Move</span><span class="td-m">${t.movement}${changed && t.movement !== t.base.movement ? ` <span class="muted small">(was ${t.base.movement})</span>` : ''}</span></div>`;
      }
      if (ups.length) h += `<ol class="ups">${ups.map(u => `<li><b>${esc(u.name)}</b> <span class="muted">turn ${u.turn}</span>: ${esc(u.changes.join('; '))}</li>`).join('')}</ol>`;
      else h += `<p class="muted small">No upgrades yet. Ponder this unit (or its lore) to refine it.</p>`;
      h += `</div>`;
    }
    h += `</div>`;
  }
  const other = v.upgrades.map((u, i) => ({ u, i })).filter(x => !x.u.subject.unit);
  if (other.length) {
    h += `<h3>Buildings and resources</h3><ol class="ups">${other.map(({ u, i }) => `<li><a href="#" data-card="tech:${i}"><b>${esc(u.name)}</b></a> <span class="muted">turn ${u.turn}</span>: ${esc(u.changes.join('; '))}</li>`).join('')}</ol>`;
  }
  return h || '<p class="muted pad">You can only train settlers so far.</p>';
}

void effectText;

// ---------------------------------------------------------------- toasts
let toastTimer = 0;
function toast(msg: string, ms = 2500) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  if (ms) toastTimer = window.setTimeout(() => { t.hidden = true; }, ms);
}
function hideToast() { $('toast').hidden = true; }

// ---------------------------------------------------------------- overlays: menu, handoff, lobby, game over
function showOverlay(html: string, size = '', keepScroll = false) {
  closeScreen();
  // re-rendering the same screen (the menu after a choice) keeps where you were scrolled to, and open sections open
  const oldSheet = overlay.querySelector<HTMLElement>('.sheet');
  const sheetTop = keepScroll && !overlay.hidden ? oldSheet?.scrollTop ?? 0 : 0;
  const overlayTop = keepScroll && !overlay.hidden ? overlay.scrollTop : 0;
  const open = keepScroll ? [...overlay.querySelectorAll<HTMLDetailsElement>('details[open]')].map(d => d.className) : [];
  overlay.innerHTML = `<div class="sheet ${size}">${html}</div>`;
  overlay.hidden = false;
  for (const cls of open) overlay.querySelectorAll<HTMLDetailsElement>('details').forEach(d => { if (d.className === cls) d.open = true; });
  const sheet = overlay.querySelector<HTMLElement>('.sheet');
  if (sheet) sheet.scrollTop = sheetTop;
  overlay.scrollTop = overlayTop;
}

function showHandoff(name: string, color: string) {
  topbar.hidden = true; panel.hidden = true; $("rules").hidden = true; rulesKey = ""; closeScreen();
  view = null;
  renderer.view = null;
  showOverlay(`<h1 style="color:${color}">${esc(name)}</h1><div class="tag">Pass the device to ${esc(name)}. Others, look away.</div><div class="center"><button class="ink-btn primary" id="h-go">I am ${esc(name)}</button></div>`);
  $('h-go').onclick = () => (session as LocalSession).reveal();
}

function showLobby(e: Extract<SessionEvent, { type: 'lobby' }>) {
  showOverlay(`<h1>LOBBY</h1><div class="tag">Share this code: <b style="font-size:22px;letter-spacing:3px">${esc(e.code)}</b></div>
    <div class="stack">${e.seats.map((s, i) => `<div class="seat"><span class="swatch" style="background:${PLAYER_COLORS[i]}"></span>${esc(s.name)} ${s.isAI ? '<i class="muted">(AI)</i>' : s.taken ? (i === e.you ? '<i>(you)</i>' : '<i>joined</i>') : '<i class="muted">waiting…</i>'}</div>`).join('')}</div>
    <p class="muted center">The game starts when every seat is filled.</p>`);
}

function showGameOver() {
  const v = view!;
  const won = v.winner === v.me;
  const w = v.winner !== null && v.winner >= 0 ? v.players[v.winner] : null;
  const how: Record<string, string> = { conquest: 'stands alone', 'last standing': 'is the last realm standing', dominion: 'wins by Dominion', centre: 'holds the centre', food: 'wins by Food surplus', stockpile: 'wins by Stockpile', score: 'has the highest score' };
  setTimeout(() => {
    showOverlay(`<h1>${won ? 'VICTORY' : 'THE END'}</h1><div class="tag">${w ? `${esc(w.name)} ${how[v.winReason ?? 'conquest'] ?? 'wins'} after ${v.turn - 1} turns.` : 'No one remains.'}</div>
      <p class="center muted">The map is now fully revealed. A new match will hold a world and a body of knowledge no one has seen before.</p>
      <div class="center row" style="justify-content:center"><button class="ink-btn" id="g-look">Look at the map</button><button class="ink-btn primary" id="g-new">New match</button></div>`);
    $('g-look').onclick = () => { overlay.hidden = true; };
    $('g-new').onclick = () => showMenu();
  }, 900);
}

function showDefeat() {
  showOverlay(`<h1>DEFEAT</h1><div class="tag">Your capital has fallen.</div><div class="center row" style="justify-content:center">
    ${session?.kind === 'local' ? '<button class="ink-btn" id="d-watch">Watch the rest</button>' : ''}<button class="ink-btn primary" id="d-new">New match</button></div>`);
  const w = document.getElementById('d-watch');
  if (w) w.onclick = () => { overlay.hidden = true; session?.autoplay?.(); };
  $('d-new').onclick = () => showMenu();
}

interface SeatSetup { name: string; isAI: boolean }
let seats: SeatSetup[] = [{ name: PLAYER_NAMES[0], isAI: false }, { name: PLAYER_NAMES[1], isAI: true }];
let shape: GridShape | 'random' = 'random';

/**
 * Start-screen settings. Each is a preset (a range the match rolls inside: a "soft" choice),
 * 'random' (anything in the full range), or an exact number (a "strong" choice).
 */
interface Preset { label: string; value: SettingChoice; tip: string }
interface SettingDef { key: string; title: string; help: string; presets: Preset[]; full: [number, number]; step: number; dflt: SettingChoice; fmt: (n: number) => string; range: (lo: number, hi: number) => string }
const SETTINGS: Record<'freeUnits' | 'cityStates' | 'strategic' | 'wideCost' | 'basicUnits' | 'cityCap' | 'settlerGrowth' | 'startUnits' | 'draftCards' | 'mapSize' | 'depth' | 'breadth' | 'food' | 'tick' | 'seasons' | 'monsterDensity' | 'monsterStrength' | keyof VictorySettings, SettingDef> = {
  draftCards: {
    key: 'draftCards', title: 'Cards dealt', help: 'How many mechanics the deal hands out.',
    presets: [
      { label: 'Few', value: [3, 4], tip: '3-4' },
      { label: 'Standard', value: [5, 8], tip: '5-8' },
      { label: 'Many', value: [9, 10], tip: '9-10' },
    ],
    full: DRAFT_RANGE, step: 1, dflt: [5, 8], fmt: n => `${n} cards`, range: (a, b) => `${a}-${b}`,
  },
  mapSize: {
    key: 'mapSize', title: 'Map size', help: 'How many tiles the world has, for the number of realms. Larger maps mean more room to settle and longer marches.',
    presets: [
      { label: 'Small', value: 0.6, tip: '×0.6' },
      { label: 'Normal', value: 1, tip: '×1' },
      { label: 'Large', value: 1.6, tip: '×1.6' },
      { label: 'Huge', value: 2.5, tip: '×2.5' },
    ],
    full: MAP_SIZE_RANGE, step: 0.1, dflt: 1, fmt: n => `×${n}`, range: (a, b) => `×${a}-${b}`,
  },
  strategic: {
    key: 'strategic', title: 'Units per source', help: 'How many units each source of a resource supports: a deposit your cities work, or a building or work that yields it.',
    presets: [
      { label: 'Scarce', value: 1, tip: '1 a source' },
      { label: 'Standard', value: 2, tip: '2 a source' },
      { label: 'Ample', value: [3, 4], tip: '3-4 a source' },
      { label: 'Rich', value: [5, 6], tip: '5-6 a source' },
    ],
    full: STRATEGIC_RANGE, step: 1, dflt: 2, fmt: n => `${n} a source`, range: (a, b) => `${a}-${b} a source`,
  },
  freeUnits: {
    key: 'freeUnits', title: 'Free units', help: 'How many units each realm keeps free of gold upkeep (settlers are always free). Each unit past them costs gold.',
    presets: [
      { label: 'None', value: 0, tip: '0' },
      { label: 'Few', value: 1, tip: '1' },
      { label: 'Standard', value: 2, tip: '2' },
      { label: 'Many', value: [3, 4], tip: '3-4' },
      { label: 'Lots', value: [5, 6], tip: '5-6' },
    ],
    full: FREE_UNITS_RANGE, step: 1, dflt: 2, fmt: n => `${n} free`, range: (a, b) => `${a}-${b} free`,
  },
  cityStates: {
    key: 'cityStates', title: 'How many city-states', help: 'How many city-states to place (fewer if the land runs out: each stands 5 tiles or more from every other city).',
    presets: [
      { label: 'Few', value: [1, 2], tip: '1-2' },
      { label: 'Standard', value: 4, tip: '4' },
      { label: 'Many', value: [6, 8], tip: '6-8' },
      { label: 'Crowded', value: [10, 12], tip: '10-12' },
    ],
    full: CITY_STATES_RANGE, step: 1, dflt: 4, fmt: n => `${n}`, range: (a, b) => `${a}-${b}`,
  },
  wideCost: {
    key: 'wideCost', title: 'How much slower', help: 'How much more thought (or research) each discovery costs for every city past your first. At 5%, a realm of 9 cities pays 140%.',
    presets: [
      { label: 'Light', value: [2, 3], tip: '+2-3% a city' },
      { label: 'Standard', value: 5, tip: '+5% a city' },
      { label: 'Heavy', value: [8, 10], tip: '+8-10% a city' },
      { label: 'Crushing', value: [15, 20], tip: '+15-20% a city' },
    ],
    full: WIDE_COST_RANGE, step: 1, dflt: 5, fmt: n => `+${n}% a city`, range: (a, b) => `+${a}-${b}%`,
  },
  basicUnits: {
    key: 'basicUnits', title: 'How many kinds', help: 'How many kinds of unit anyone can build from turn 1 without a discovery. They are the earliest fighters of this tree, the same for every realm, rolled from the seed.',
    presets: [
      { label: 'One', value: 1, tip: '1 kind' },
      { label: 'Two', value: 2, tip: '2 kinds' },
      { label: 'Several', value: [3, 4], tip: '3-4 kinds' },
    ],
    full: BASIC_UNITS_RANGE, step: 1, dflt: 1, fmt: n => `${n} ${n === 1 ? 'kind' : 'kinds'}`, range: (a, b) => `${a}-${b} kinds`,
  },
  cityCap: {
    key: 'cityCap', title: 'How many cities', help: 'How many cities a realm may hold before it can build no more settlers. Settlers already out can still found cities, and cities taken in war count too.',
    presets: [
      { label: 'Tiny', value: [1, 2], tip: '1-2 cities' },
      { label: 'Tight', value: [3, 4], tip: '3-4 cities' },
      { label: 'Standard', value: [5, 7], tip: '5-7 cities' },
      { label: 'Loose', value: [9, 12], tip: '9-12 cities' },
    ],
    full: CITY_CAP_RANGE, step: 1, dflt: 5, fmt: n => `${n} ${n === 1 ? 'city' : 'cities'}`, range: (a, b) => `${a}-${b} cities`,
  },
  settlerGrowth: {
    key: 'settlerGrowth', title: 'Price growth', help: 'How much more a settler costs for each city you have past your first, as a share of its base price. At 30%, with 4 cities a settler costs 190% of its base price.',
    presets: [
      { label: 'Gentle', value: [10, 20], tip: '+10-20% a city' },
      { label: 'Standard', value: [25, 35], tip: '+25-35% a city' },
      { label: 'Steep', value: [50, 60], tip: '+50-60% a city' },
      { label: 'Brutal', value: [80, 100], tip: '+80-100% a city' },
    ],
    full: SETTLER_GROWTH_RANGE, step: 5, dflt: 30, fmt: n => `+${n}% a city`, range: (a, b) => `+${a}-${b}%`,
  },
  startUnits: {
    key: 'startUnits', title: 'How many', help: 'How many units each realm starts with beside its capital. Every realm gets the same kinds: the earliest fighters of this tree, rolled from the seed.',
    presets: [
      { label: 'One', value: 1, tip: '1 unit' },
      { label: 'A pair', value: 2, tip: '2 units' },
      { label: 'A band', value: [3, 4], tip: '3-4 units' },
      { label: 'A host', value: 5, tip: '5 units' },
    ],
    full: START_UNITS_RANGE, step: 1, dflt: 2, fmt: n => `${n} ${n === 1 ? 'unit' : 'units'}`, range: (a, b) => `${a}-${b} units`,
  },
  seasons: {
    key: 'seasons', title: 'Season length', help: 'How many turns each season lasts.',
    presets: [
      { label: 'Fleeting', value: [2, 3], tip: '2-3 turns' },
      { label: 'Standard', value: [4, 6], tip: '4-6 turns' },
      { label: 'Long', value: [8, 10], tip: '8-10 turns' },
      { label: 'Endless', value: [12, 15], tip: '12-15 turns' },
    ],
    full: SEASON_RANGE, step: 1, dflt: 5, fmt: n => `${n} turns`, range: (a, b) => `${a}-${b} turns`,
  },
  monsterDensity: {
    key: 'monsterDensity', title: 'How many', help: 'Lairs per 100 tiles of their ground (land, sea, or the shore). Each lair starts with a beast, and a quiet lair breeds a new one now and then.',
    presets: [
      { label: 'Few', value: [0.5, 1.5], tip: '0.5-1.5' },
      { label: 'Some', value: [1.5, 2.5], tip: '1.5-2.5' },
      { label: 'Many', value: [3, 4], tip: '3-4' },
      { label: 'Swarming', value: [5, 6], tip: '5-6' },
    ],
    full: MONSTER_DENSITY_RANGE, step: 0.1, dflt: 2, fmt: n => `${n} per 100 tiles`, range: (a, b) => `${a}-${b}`,
  },
  monsterStrength: {
    key: 'monsterStrength', title: 'How strong', help: 'The tier of the beasts (1-5), like the tiers of your own units. Each match rolls beasts of that tier or one below.',
    presets: [
      { label: 'Feeble', value: 1, tip: 'tier 1' },
      { label: 'Fair', value: 2, tip: 'tier 2' },
      { label: 'Fierce', value: [3, 4], tip: 'tier 3-4' },
      { label: 'Legendary', value: 5, tip: 'tier 5' },
    ],
    full: MONSTER_STRENGTH_RANGE, step: 1, dflt: 2, fmt: n => `tier ${n}`, range: (a, b) => `tier ${a}-${b}`,
  },
  sciencePct: {
    key: 'sciencePct', title: 'Science: how much of the tree', help: 'The share of the knowledge tree (not the Culture or Magic trees) a realm must know to win by Science.',
    presets: [
      { label: 'Half', value: [50, 60], tip: '50-60%' },
      { label: 'Most', value: [75, 80], tip: '75-80%' },
      { label: 'Nearly all', value: 90, tip: '90%' },
      { label: 'All', value: 100, tip: '100%' },
    ],
    full: SCIENCE_PCT_RANGE, step: 1, dflt: 90, fmt: n => `${n}%`, range: (a, b) => `${a}-${b}%`,
  },
  diploTurns: {
    key: 'diploTurns', title: 'Diplomacy: rounds of peace', help: 'How many rounds in a row a realm must be at peace with every other realm to win by Diplomacy.',
    presets: [
      { label: 'Short', value: [15, 20], tip: '15-20 rounds' },
      { label: 'Standard', value: 40, tip: '40 rounds' },
      { label: 'Long', value: [60, 70], tip: '60-70 rounds' },
      { label: 'An age', value: 100, tip: '100 rounds' },
    ],
    full: DIPLO_TURNS_RANGE, step: 1, dflt: 40, fmt: n => `${n} rounds`, range: (a, b) => `${a}-${b} rounds`,
  },
  cultureBranches: {
    key: 'cultureBranches', title: 'Culture: branches to complete', help: 'How many policy branches a realm must complete (every policy in them adopted) to win by Culture. Never more than the match has.',
    presets: [
      { label: 'Two', value: 2, tip: '2 branches' },
      { label: 'Three', value: 3, tip: '3 branches' },
      { label: 'Five', value: 5, tip: '5 branches' },
      { label: 'All', value: 7, tip: '7 (or every one)' },
    ],
    full: CULTURE_BRANCHES_RANGE, step: 1, dflt: 5, fmt: n => `${n} ${n === 1 ? 'branch' : 'branches'}`, range: (a, b) => `${a}-${b} branches`,
  },
  dominionPct: {
    key: 'dominionPct', title: 'Dominion share', help: 'How much of all land you must hold (in your borders) to win by Dominion.',
    presets: [
      { label: 'Third', value: [30, 40], tip: '30-40%' },
      { label: 'Half', value: [45, 55], tip: '45-55%' },
      { label: 'Most', value: [60, 70], tip: '60-70%' },
      { label: 'Nearly all', value: [75, 80], tip: '75-80%' },
    ],
    full: DOMINION_RANGE, step: 1, dflt: 50, fmt: n => `${n}%`, range: (a, b) => `${a}-${b}%`,
  },
  holdTurns: {
    key: 'holdTurns', title: 'Rounds to hold', help: 'How many rounds in a row you must keep Dominion, the Centre, or a Food surplus.',
    presets: [
      { label: 'Brief', value: [3, 5], tip: '3-5' },
      { label: 'Standard', value: [8, 12], tip: '8-12' },
      { label: 'Long', value: [15, 20], tip: '15-20' },
      { label: 'Siege', value: [25, 30], tip: '25-30' },
    ],
    full: HOLD_RANGE, step: 1, dflt: 10, fmt: n => `${n} rounds`, range: (a, b) => `${a}-${b} rounds`,
  },
  scoreTurns: {
    key: 'scoreTurns', title: 'Time limit', help: 'With Score on, the match ends after this many turns and the highest score wins.',
    presets: [
      { label: 'Sprint', value: [40, 70], tip: '40-70' },
      { label: 'Standard', value: [120, 180], tip: '120-180' },
      { label: 'Long', value: [200, 250], tip: '200-250' },
      { label: 'Epic', value: [270, 300], tip: '270-300' },
    ],
    full: SCORE_TURNS_RANGE, step: 1, dflt: 150, fmt: n => `${n} turns`, range: (a, b) => `${a}-${b} turns`,
  },
  foodSurplus: {
    key: 'foodSurplus', title: 'Food surplus', help: 'How much Food to spare (beyond your upkeep) you must keep to win by Surplus.',
    presets: [
      { label: 'Modest', value: [5, 10], tip: '5-10' },
      { label: 'Ample', value: [15, 20], tip: '15-20' },
      { label: 'Rich', value: [25, 30], tip: '25-30' },
      { label: 'Feast', value: [35, 40], tip: '35-40' },
    ],
    full: SURPLUS_RANGE, step: 1, dflt: 20, fmt: n => `${n} Food`, range: (a, b) => `${a}-${b} Food`,
  },
  stockpile: {
    key: 'stockpile', title: 'Stockpile', help: 'How many resources (all kinds together, not Food) you must hold at once to win by Stockpile.',
    presets: [
      { label: 'Small', value: [100, 250], tip: '100-250' },
      { label: 'Standard', value: [400, 600], tip: '400-600' },
      { label: 'Large', value: [800, 1200], tip: '800-1200' },
      { label: 'Hoard', value: [1500, 2000], tip: '1500-2000' },
    ],
    full: STOCK_RANGE, step: 10, dflt: 500, fmt: n => `${n}`, range: (a, b) => `${a}-${b}`,
  },
  tick: {
    key: 'tick', title: 'Turn every', help: 'How long each real-time turn lasts. When the time is up, the turn resolves with whatever orders you have given; idle cities and an empty pondering topic get picked for you.',
    presets: [
      { label: '5 s', value: 5, tip: 'frantic' },
      { label: '10 s', value: 10, tip: 'brisk' },
      { label: '20 s', value: 20, tip: 'steady' },
      { label: '30 s', value: 30, tip: 'calm' },
    ],
    full: TICK_RANGE, step: 1, dflt: 10, fmt: n => `${n} seconds`, range: (a, b) => `${a}-${b} s`,
  },
  depth: {
    key: 'depth', title: 'Depth', help: 'How many tiers of units, buildings and discoveries there are to climb. Higher tiers take longer to ponder and hold stronger things.',
    presets: [
      { label: 'Shallow', value: [2, 3], tip: '2-3 tiers' },
      { label: 'Standard', value: [3, 5], tip: '3-5 tiers' },
      { label: 'Deep', value: [5, 7], tip: '5-7 tiers' },
    ],
    full: DEPTH_RANGE, step: 1, dflt: [3, 5], fmt: n => `${n} tiers`, range: (a, b) => `${a}-${b} tiers`,
  },
  breadth: {
    key: 'breadth', title: 'Breadth', help: 'How many units, buildings and discoveries each tier holds, compared with the standard game.',
    presets: [
      { label: 'Narrow', value: [0.5, 0.8], tip: '×0.5-0.8' },
      { label: 'Standard', value: [0.8, 1.2], tip: '×0.8-1.2' },
      { label: 'Wide', value: [1.2, 1.7], tip: '×1.2-1.7' },
      { label: 'Vast', value: [1.7, 2.5], tip: '×1.7-2.5' },
    ],
    full: BREADTH_RANGE, step: 0.1, dflt: [0.8, 1.2], fmt: n => `×${n}`, range: (a, b) => `×${a}-${b}`,
  },
  food: {
    key: 'food', title: 'Abundance', help: 'How many Food deposits the map holds and how long each lasts. Every capital still starts with three.',
    presets: [
      { label: 'Scarce', value: 0.5, tip: '×0.5' },
      { label: 'Standard', value: 1, tip: '×1' },
      { label: 'Plentiful', value: 1.5, tip: '×1.5' },
      { label: 'Lavish', value: 2, tip: '×2' },
    ],
    full: FOOD_RANGE, step: 0.1, dflt: 1, fmt: n => `×${n}`, range: (a, b) => `×${a}-${b}`,
  },
};
type SettingKey = keyof typeof SETTINGS;
const SETUP_KEY = 'blackswan.setup';
const setup: Record<SettingKey, SettingChoice> = (() => {
  const out = Object.fromEntries((Object.keys(SETTINGS) as SettingKey[]).map(k => [k, SETTINGS[k].dflt])) as Record<SettingKey, SettingChoice>;
  try { const saved = JSON.parse(localStorage.getItem(SETUP_KEY) ?? '{}'); for (const k of Object.keys(out) as SettingKey[]) if (isChoice(saved[k])) out[k] = saved[k]; } catch { /* keep defaults */ }
  return out;
})();
const saveSetup = () => localStorage.setItem(SETUP_KEY, JSON.stringify(setup));
/** Optional mechanics: each one On / Off / Random on the menu. Add new mechanics here (and in Mechanics in core/types). */
const TOGGLES: Record<keyof Mechanics, { title: string; help: string; off: string; on?: string; labels?: [string, string] }> = {
  food: { title: 'Food', help: 'One universal resource that limits how many cities and units you can keep. Deposits run out; a hungry realm starves.', off: 'Off: the old game, with a supply limit of 4 units per city plus 2.' },
  peace: { title: 'Peace treaties', help: 'Offer a rival peace for 3-20 turns. While it holds, neither side can attack the other.', off: 'Off: no peace offers (truces from abilities still happen).' },
  trade: { title: 'Resource trade', help: 'Offer resources for resources (or for peace, or for discoveries).', off: 'Off: no resource trading.' },
  lore: { title: 'Knowledge trade', help: 'Offer discoveries you know for ones a rival knows: units, buildings, resources and insights.', off: 'Off: no trading of discoveries.' },
  sequential: { title: 'Turn order', help: 'Everyone plans at once and orders resolve together, or players take turns one after another and see each move before theirs.', off: 'Everyone plans at once; orders resolve together.', on: 'One after another: each player moves in turn; production and pondering happen at the end of each round.', labels: ['One after another', 'Simultaneous'] },
  realtime: { title: 'Real time', help: 'Turns resolve on a timer.', off: 'Off.' },
  instantMoves: { title: 'Moves at once', help: 'As in Civilization: a move order is carried out as soon as you give it, and you see the unit go (and any battle on the way) without ending your turn. Each unit moves once a turn; founding, shots and everything else still happen when the turn ends.', off: 'Off: moves are planned and carried out when you end your turn.' },
  onePower: { title: 'One Power die', help: 'Every unit has a single die, its Power, which it rolls both to attack and to defend, like the one combat strength of a unit in Civilization V. The Power die blends the unit\'s two dice face by face (each face the mean of the matching attack and defense faces), so a unit keeps about the average of the two. Abilities and upgrades that named either die change the Power die. With Strength battles, a unit\'s strength is the mean of its Power die, attacking or defending. Cities keep their wall die.', off: 'Off: every unit has an Attack die and a Defense die.' },
  terrainDefense: { title: 'Terrain defence', help: 'As in Civilization V: a unit defending on hills, forest or jungle is 25% stronger (its strength with Strength battles, its roll with dice). Not in a city, whose walls are its own.', off: 'Off: the ground makes no difference in a fight.' },
  flanking: { title: 'Flanking', help: 'As in Civilization V: a unit attacking face to face is 10% stronger for every other unit of its realm next to its target (settlers, workers and support units do not count). Shots get no flanking.', off: 'Off: only the two units in the fight count.' },
  fortifying: { title: 'Fortifying', help: 'As in Civilization V: a land unit that holds still for a whole round, and attacks no one, digs in: it defends 25% stronger, and 50% after two rounds. Moving or attacking loses it. Settlers, workers, ships and the mounted units of the Civ 5 roster never dig in.', off: 'Off: a unit that holds still is no stronger for it.' },
  promotions: { title: 'Experience and promotions', help: 'As in Civilization V: units gain experience in battle (5 for attacking face to face, 4 for defending, 2 for a shot either way; at most 30 from monsters). At 10, 30, 60, 100... points the unit earns a promotion of your choosing, picked on its panel: Shock (+15% in open ground) or Drill (+15% on rough ground), three ranks each; for units that shoot, Accuracy and Barrage instead; Cover (+33% against shots, two ranks); and with health, an Instant heal of 50 health. The AI picks its own.', off: 'Off: units do not gain experience.' },
  generals: { title: 'Great Generals', help: 'In the spirit of Civilization V: the experience your units earn in battle (5 for attacking face to face, 4 for defending, 2 for a shot; none from monsters) gathers toward a Great General, the first at 50 points, the next 100 more, then 150 more. A general rides with the unit that earned it (marked ✠): your units within 2 tiles of it, the general\'s own included, fight 15% stronger, attacking cities too. If that unit falls or is captured, the general is lost.', off: 'Off: no Great Generals.' },
  ranged: { title: 'Ranged attacks', help: 'An archer-like unit in every tier (and a warship or two) shoots at a foe up to 2 or 3 tiles away instead of moving, and cities with walls shoot up to 2 tiles. Our dice decide it: the shooter\'s Attack die (a city\'s wall die) against the target\'s Defense die, ties to the target. The target cannot strike back, so a miss costs nothing. A hit destroys a unit (with health battles: does the difference as damage) and cracks or wears down a city, but a shot never takes one.', off: 'Off: every fight is face to face.' },
  health: { title: 'Battles', help: 'Normal: the loser of a fight dies. Health: units (8) and cities (12) have health; a blow does the attack roll minus the defense roll.', off: 'Normal: the loser of a fight is destroyed.', on: 'Health: blows wear units and cities down; they mend a little each round.', labels: ['Health', 'Normal'] },
  winConquest: { title: 'Conquest', help: 'Take every rival capital.', off: 'Off: a lost capital moves to the next city; a realm is out only when it has no cities left.' },
  winDominion: { title: 'Dominion', help: 'Hold a share of all land for some rounds in a row.', off: 'Off.' },
  winScore: { title: 'Score', help: 'When the time limit is reached, the highest score wins. Score: cities ×10, discoveries ×3, buildings ×2, units, wealth, and acclaim.', off: 'Off: no time limit.' },
  winCentre: { title: 'Hold the centre', help: 'A tile near the middle of the map is marked. Hold it (a unit on it, or inside your borders) for some rounds in a row.', off: 'Off.' },
  winFood: { title: 'Food surplus', help: 'Keep enough Food to spare for some rounds in a row.', off: 'Off.' },
  strategic: { title: 'Strategic resources', help: 'Units no longer use up the resources they need. Instead a unit holds them while it lives, and each source of a resource (a deposit your cities work, or a building or work that yields it) supports only a few such units. Lose the source, and you cannot raise more until a unit falls. Buildings still spend resources as before.', off: 'Off: raising a unit spends the resources it needs from your stockpile.' },
  bundles: { title: 'Several unlocks a discovery', help: 'As in a history tree, a discovery unlocks two or three things at once: the discoveries of each tier are bundled, and one of each bundle stands for it in the tree. Pondering or research finds the bundle, and everything in it is learned together. A bundle can be found from anything any of its parts comes from.', off: 'Off: every discovery unlocks one thing.' },
  evenEras: { title: 'Even eras', help: 'Every tier (era) of the knowledge tree holds about as many discoveries. Generated trees grow thin toward the top; with this on, new ideas (realm-wide abilities, each following a discovery or two of the era before) fill the upper tiers up to the average.', off: 'Off: the tree narrows toward the top.' },
  winScience: { title: 'Science', help: 'Know a share of the knowledge tree: the first realm to learn that much of it wins.', off: 'Off.' },
  winCulture: { title: 'Culture', help: 'Complete a number of policy branches (every policy in each adopted): the first realm to do it wins.', off: 'Off.' },
  winDiplo: { title: 'Diplomacy', help: 'Be at peace with every other living realm at once, and keep it for the rounds set below (with several at once, the highest score wins).', off: 'Off.' },
  winStock: { title: 'Stockpile', help: 'Hold a stockpile of resources at once.', off: 'Off.' },
  monstersLand: { title: 'Land monsters', help: 'Beasts that roam the land near their lairs and attack units that come close. They never take cities.', off: 'Off: no beasts on land.' },
  monstersWater: { title: 'Sea monsters', help: 'Beasts of the open water that attack ships (and coastal units they can reach).', off: 'Off: no beasts at sea.' },
  monstersAmphibious: { title: 'Shore monsters', help: 'Amphibious beasts that lair on the coast and hunt on land and water alike.', off: 'Off: no amphibious beasts.' },
  openTree: { title: 'Visible tree', help: 'Every discovery in the match, and what leads to each, is shown on the tree from the start.', off: 'Off: the tree shows only what you have found; the rest is unknown.' },
  science: { title: 'Discovery', help: 'Pondering: pick a topic and find something linked to it. Science: pick any discovery on the tree as a goal, however far; research works toward it step by step.', off: 'Pondering: choose a topic; what it yields is hidden until found.', on: 'Science: choose any goal on the tree; research pays for each step on the way.', labels: ['Science', 'Pondering'] },
  seasons: { title: 'Seasons', help: 'Spring, summer, autumn and winter turn in a cycle. Seasons change nothing by themselves: only abilities that name a season ("in winter: ...") care, and new verbs can hasten the seasons or make a unit ignore them.', off: 'Off: no seasons.' },
  draft: { title: 'Draft mode', help: 'Before turn 1 the match deals you its rules as cards: 5 to 8 mechanics (or as many as you pick below) drawn from the options on this screen. Those are on; every other dealable option is off, whatever it is set to here. The turn order, battles and Conquest stay as you set them. Mixes that cannot work are never dealt (Science always comes with the open tree).', off: 'Off: the options below are exactly as you set them.' },
  twoWorlds: { title: 'Two worlds', help: 'A second world lies beside the first, with land of its own (little water; more forest, hills, mountains and desert) and its own monsters, a tier fiercer. The only ways between the two are portals: step onto one and the next step takes you through. Every realm starts in the first world. The Otherworld button switches the view.', off: 'Off: one world.' },
  actionPoints: { title: 'Action points', help: 'A shared pool of orders each turn for all your units: 3, plus 1 per city, plus what buildings and abilities add ("+1 action point each turn"). Every unit you move, or that founds a city, spends one; the rest hold. You cannot move everything every turn, so pick what matters.', off: 'Off: every unit can move every turn.' },
  support: { title: 'Support units', help: 'In each of the first three tiers the weakest fighter (when the tier has two or more) becomes a support unit, in the style of Civilization VI: a medic, a ram, a tower, an observer. It never attacks. Move it onto one of your fighters (or a fighter onto it) and it joins it: it moves with it, the fighter rolls higher (the aid verb), and the support unit\'s other abilities work through the fighter. A support unit left alone beside an enemy, or whose fighter falls, is captured. Adds the aid verb.', off: 'Off: every unit fights for itself.' },
  naturalWonders: { title: 'Natural wonders', help: 'Rare landmarks (✺) on the land, 2 or more a map. No unit may enter one. The first realm to bring a unit within 2 tiles, or to hold land next to it, finds it and gains its find at once. Every city whose land holds or borders one gets its gift each turn: production (the marvel verb) and one more ability. Their finds and gifts come from the effect grammar.', off: 'Off: no natural wonders.' },
  ruins: { title: 'Ruins', help: 'Old ruins (Ω) lie scattered on the land. The first unit to enter one searches it, once: usually it finds something (resources, lore for pondering, a relic that raises an attack face, old maps, survivors who join you), but about one time in three it springs a trap (a collapse, a curse, a beast, or the unit is lost). Some units, and some abilities, spring no traps and find more.', off: 'Off: no ruins.' },
  population: { title: 'Population', help: 'Cities grow in size from Food. Each citizen works one tile of the city\'s land (plains and water give Food, hills and forests production, deposits a little more) or a building as a specialist (+2 ponder power). Citizens eat 2 Food each; a surplus grows the city, a shortage shrinks it. Pick a focus for each city. Production comes from the worked tiles.', off: 'Off: a city has no size; its production comes from how much land it holds.' },
  production: { title: 'Production', help: 'Every city has a production amplifier: 100% to start. What it builds each turn is its production times the amplifier. Some buildings raise it for their city, and some abilities for every city you have ("+20% production").', off: 'Off: a city builds exactly its production each turn.' },
  wonders: { title: 'Wonders', help: 'Great buildings, each a discovery, that only one city in the world can raise. They take no building slot and give a lot; if a rival finishes one first, your work on it is lost.', off: 'Off: no wonders.' },
  cultureTree: { title: 'Culture tree', help: 'A second knowledge tree, worked with culture instead of ponder power (every city makes 1 culture a turn; some buildings and abilities more). It follows the Knowledge tree\'s rules: pondered, or researched with Science, hidden or visible, learned in order. Its discoveries are abilities for your realm, buildings, and (with social policies) new policies.', off: 'Off: one knowledge tree.' },
  magicTree: { title: 'Magic tree', help: 'A third knowledge tree, worked with magic (every city makes 1 magic a turn; some buildings and abilities more). It follows the Knowledge tree\'s rules. With the spellbook on, every spell is in it; its other discoveries are magical abilities and buildings.', off: 'Off: no Magic tree; spells (if on) are in the Knowledge tree.' },
  housing: { title: 'Housing', help: 'Each city houses so many citizens: 3, 2 more by the water, plus what its buildings, works on its land and abilities add. One citizen short of the cap, growth is halved; at the cap it stops. Adds the shelter verb.', off: 'Off: cities grow as far as their Food allows.' },
  happiness: { title: 'Empire-wide happiness', help: 'One mood for the whole realm. It starts at +4; every kind of resource flowing in adds 2 and every wonder 1; every city takes 2 away (with Population, every two citizens 1 more). Below zero your cities build slower (4% a point, up to half) and grow half as fast; at −10 or worse no settlers can be trained. A happy realm stores its surplus, and when enough has gathered (50, then 50 more each time) a golden age begins: 8 turns of building 25% faster.', off: 'Off: no realm-wide mood and no golden ages.' },
  tradeRoutes: { title: 'Trade routes', help: 'A city can build a caravan (24 production) for another city 3 to 10 tiles away that you have seen: one of yours, or one of a realm you are at peace with. The route runs for 30 turns and brings 1, one more for every three tiles and one more abroad, every turn. A route abroad brings you gold (without Gold, production in the sending city) and the city it reaches half as much production; a route at home brings the city it reaches production. A realm runs one route, and one more for every two cities; each city sends one. War, or a city changing hands, ends a route.', off: 'Off: no caravans and no trade routes.' },
  workers: { title: 'Workers', help: 'Works are raised by Workers, not built by cities. Anyone can train a Worker (10 production, no discovery needed). It stands on a tile of your cities\' land and raises a work you know there, putting in 4 production a turn; then it can move on and raise the next. Moving it off the tile stops the work. Needs Works.', off: 'Off: cities build works themselves.' },
  greatPeople: { title: 'Great people', help: 'Every turn your realm gathers points toward four kinds of great person: thought makes Scholars, production Architects, gold (or resources) Merchants, culture and wonders Artists. The first kind to reach the need (50, then 50 more for each one born) is born and waits until you use it, once: a Scholar adds eight turns of thought; an Architect puts ten turns of production into what a city builds; a Merchant brings gold; an Artist begins a golden age (or brings culture).', off: 'Off: no great people.' },
  religion: { title: 'Religion', help: 'Cities make faith (1 each, 2 more for every wonder). At 20 faith take a pantheon: +1 production, ponder power, culture or gold in each of your cities. At 80 more found a religion (only so many realms can: half the realms, plus one), your capital its holy city: you gain its gift for every city that follows it, anywhere, and every city that follows a religion builds 1 faster. Religions spread by themselves to cities within 6 tiles of their followers, and after founding every 50 faith sends a mission that wins over the nearest city.', off: 'Off: no faith and no religions.' },
  cityStates: { title: 'City-states', help: 'Small realms of one city each, placed after everything else, at peace with every realm for good; they never expand. Win their friendship with gold (2 gold a point of influence), trade routes to them (+2 a turn) and your religion in their city (+1 a turn); influence fades by 1 a turn. At 30 you are a friend; whoever has the most, at 60 or more, is the ally and gets twice as much. Cultured ones give culture, maritime production in your capital, mercantile gold, militaristic a fighter now and then. With the Diplomacy victory, you must also be the ally of half the city-states.', off: 'Off: no city-states.' },
  worldCongress: { title: 'World congress', help: 'The Diplomacy victory counts only once a realm knows a discovery of the last third of the knowledge tree (tier 6 of 8, say), as if the world first had to found a congress. Until then peace and allies count for nothing toward it.', off: 'Off: the Diplomacy victory counts from the first turn.' },
  civGrowth: { title: 'Steep growth', help: 'With Population: each new citizen takes more Food than the last, on a steep curve (15, 22, 30, 40, 51, ... at size n: 15 + 6(n−1) + (n−1)^1.8), and the Food left over when a city grows is kept toward the next citizen.', off: 'Off: each citizen takes 4 more Food than the last (10, 14, 18, ...), and growth starts again from nothing.' },
  borderGrowth: { title: 'Growing borders', help: 'Each city gathers culture of its own (1 a turn, plus all the culture its buildings make, such as 2 from a Monument, and +2 for every wonder). At 20 (then more for every tile claimed) it claims the best free tile next to its land, out to 3 tiles away.', off: 'Off: a city\'s land is its radius (and what gold buys).' },
  civTerrain: { title: 'Kinds of land', help: 'Every tile is a finer kind of land with its own yields for the citizen who works it: grassland 2 Food, plains 1 Food 1 production, tundra 1 Food, snow nothing, marsh 1 Food, forest 1 Food 1 production, jungle 1 Food, hills 2 production, desert nothing, flood plains 2 Food, oasis 3 Food 1 gold, coast and ocean 1 Food 1 gold. Cold land lies toward the top and bottom of the map, jungle near the middle, flood plains by water in the desert.', off: 'Off: each terrain yields the same everywhere.' },
  civCombat: { title: 'Strength battles', help: 'Units have 100 health and cities 200. In a fight, each side\'s strength is the mean of its die (plus what its abilities add this fight), less up to a third for its wounds. The stronger side deals 24-36 damage times a factor that grows with the ratio of the strengths ((R+3)/4)^4, averaged with 1), and the weaker side deals 24-36 divided by it. In melee both sides take damage; a shot is never answered. Units mend 10 a turn, 15 in your land, 20 in a city; cities mend 20.', off: 'Off: a blow does the attacker\'s roll minus the defender\'s, and only the loser is hurt.' },
  civUnits: { title: 'Civ 5 roster', help: 'The army is a fixed roster by era (Ancient to Information) in the shape of Civilization V\'s, under names of our own: each unit has that game\'s combat strength, ranged strength and range, moves and strategic resource (Horses, Iron, Coal, Oil, Aluminum, Uranium, or the nearest kind in the match), and costs its share of a Settler (a 40 against 106). Spears and pikes get +100% against mounted units, siege +200% against cities, mounted units -33% against cities, tank hunters and gunships +100% against armour. Two units need no discovery; the rest come with a discovery of their era. Barbarians and cities are scaled to match (×2.5).', off: 'Off: the army is generated with the tree.' },
  civTech: { title: 'Civ 5 tech costs', help: 'Research follows Civilization V: a discovery costs its era\'s share of that game\'s cost curve (an Information-era discovery costs 91 times an Ancient one; the first tier costs what it always did, and every tier between is spread over the eight eras), a discovery needs every discovery of an earlier tier it names (one that names none needs a discovery of the tier before), science comes from citizens (1 each, 3 more in the capital) instead of 2 a city, and there are no refinements: research goes only into discoveries.', off: 'Off: tier costs rise gently, each city gives 2 thought, and refinements can be researched.' },
  civBuildings: { title: 'Civ 5 buildings', help: 'The cities\' buildings (not wonders) become a fixed set of 36 by era in the shape of Civilization V\'s, each costing its share of a Settler: Monument +2 culture, Granary +2 Food, Library +1 science per 2 citizens, Walls +5 defence, Shrine +1 faith, Water Mill +1 Food +1 production; Market +2 gold +25% gold, Temple +2 faith, Arena +3 and Grand Arena +4 happiness, Aqueduct keeps 40% of the Food box on growth, Lighthouse +2 Food (coast); University +33% science, Workshop +2 production +10%, Castle +7 defence, Harbor +2 Food (coast); Bank, Observatory +50% science, Opera House +3 culture, Windmill, Seaport; Factory +25% production, Public School, Museum, Zoo, Stock Exchange, Hospital +5 Food, Arsenal +10; Hydro Plant, Broadcast Tower, Stadium, Military Base +12; Research Lab +4 science +50%, Nuclear Plant, Medical Lab (keeps 25%); Solar Plant. Each comes with a discovery of its era. Happiness from buildings is at most the city\'s citizens.', off: 'Off: the buildings are generated with the tree.' },
  civWorks: { title: 'Civ 5 improvements', help: 'The works become Civilization V\'s basic tile improvements, and each adds to the yield of the tile it stands on, for the citizen who works it (not to the whole city): Farm +1 Food (plains and desert land), Mine +1 production (hills), Trading Post +1 gold, Lumber Mill +1 production (forest), and a Fort where your units defend 2 higher.', off: 'Off: works are generated with the tree, and each gives its city its bonus whether or not its tile is worked.' },
  civDomination: { title: 'Civ 5 domination', help: 'As in Civilization V: a taken capital is just a city (the realm\'s capital moves to its oldest city), a realm ends only when it loses its last city, and the Conquest victory goes to the realm that holds its own first capital and the first capital of every rival that still stands.', off: 'Off: a realm whose capital falls is gone, and taking every rival capital wins.' },
  civWonders: { title: 'Civ 5 wonders', help: 'The world wonders become a fixed set of 17 by era, each playing the role of a Civilization V wonder under a name of our own, and costing its share of a Settler: Stone Circle +5 faith, Hall of Scrolls a free discovery and +3 science, Bronze Giant +4 gold (coast); Hanging Terraces +6 Food, Oracle of Mists 40 culture at once, Great Rampart +10 defence; Cloud Citadel +25% gold, Cathedral of Dawn +5 happiness; Chapel of Frescoes +6 culture, Porcelain Spire a free discovery; Iron Lattice and Grand Gallery +6 culture, Clock Tower +6 gold; Harbor Redeemer culture at once; Shell Opera culture at once, Star Mirror two free discoveries and +25% science; Sky Spire +4 Food and +5 happiness. Wonder happiness is not capped by the city\'s size.', off: 'Off: wonders are generated with the tree.' },
  civPace: { title: 'Civ 5 pace', help: 'Civilization V\'s own costs at standard speed: a Settler costs 106 production instead of 14, and every other unit, building and wonder costs that much more with it (the Civ 5 roster, buildings and wonders take their Civ 5 costs exactly: a warrior 40, a Library 75, a Factory 300), a caravan 75, and research and pondering about 3 times as much (a first-era discovery about 45 research). Food, yields and growth are as they are. A long game, as long as a Civ 5 game.', off: 'Off: the short game\'s costs.' },
  civTree: { title: 'Civ 5 tech tree', help: 'With Civ 5 tech costs: the knowledge tree becomes the 74 techs of Civilization V (the original game\'s tree), each in its own place on the tree, with its prerequisites, its cost (Civ 5\'s, in proportion) and what it unlocks there: the Civ 5 units, buildings, wonders, improvements and strategic resources in play, under names of our own. Every realm starts knowing the first tech.', off: 'Off: the tree of discoveries this match generates.' },
  civTechYields: { title: 'Civ 5 tech yields', help: 'With the Civ 5 tech tree and Civ 5 improvements: techs raise improvements\' yields as in Civ 5. Civil Service: +1 Food on farms by water (Civ 5: fresh water). Fertilizer: +1 Food on the other farms. Economics: +1 Gold on trading posts. Steam Power: +1 production on lumber mills.', off: 'Off: improvements keep their first yields.' },
  civEmbark: { title: 'Embarking', help: 'With the Civ 5 tech tree, as in Civ 5: once your realm knows Optics, your land units can embark and move on the water on their own. Stepping between land and water ends the move. An embarked unit cannot attack (nor can anyone attack across the shore), and it defends at a third of its strength.', off: 'Off: land units cross water only aboard ships that carry them.' },
  civRoads: { title: 'Roads and railroads', help: 'With the Civ 5 tech tree and Workers, as in Civ 5: a Worker builds a road (with The Wheel) on any land but another realm\'s, and a railroad over it (with Railroad). A step from road to road costs half a move (a third with Machinery), from railroad to railroad a tenth; a city counts as a road. A city joined to your capital by road earns 1.1 Gold for each of its citizens.', off: 'Off: no roads; every step costs a whole move.' },
  civWorkerActions: { title: 'Civ 5 worker actions', help: 'With the Civ 5 tech tree and Workers, as in Civ 5: Workers also raise improvements on resources, each with its tech: Pasture (Animal Husbandry, +1 production), Plantation (Calendar, +1 gold), Camp (Trapping, +1 gold), Quarry (Masonry, +1 production), Oil Well (Biology, +1 production). They clear land too: cut down a forest (Mining; its wood gives the city 20 production on Civ 5\'s scale), clear a jungle (Bronze Working) or drain a marsh (Masonry).', off: 'Off: Workers raise only the basic improvements.' },
  civUpkeep: { title: 'Civ 5 upkeep', help: 'As in Civilization V, the first units cost nothing: a few units are free (set below; settlers are always free). Past them each unit costs 1 gold, plus 1 for every 4 of them, and the whole bill grows by 1% a turn (×2 by turn 100). So the starting warrior costs nothing while you look for a place to settle, and a big army grows dear.', off: 'Off: every unit costs 1 gold a turn (2 from tier 3), from the first.' },
  civDeficit: { title: 'Civ 5 deficit', help: 'As in Civilization V, running out of gold is not the end of your army: the treasury stops at 0 and the gold you are short comes out of your research (with Science; otherwise out of stored culture). Only after 5 rounds in a row in debt is a unit disbanded, one a round (the costliest first), with a warning the round before.', off: 'Off: when the treasury runs dry, units are disbanded at once until the upkeep is paid.' },
  civPacts: { title: 'Civ 5 agreements', help: 'With the Civ 5 tech tree and diplomacy, as in Civ 5: realms at peace sign agreements for 30 turns. Open Borders (both know Writing): without them, units may not enter the other realm\'s land in peace. Research Agreement (Philosophy): each pays 50 gold an era, and when it ends each gains research worth a discovery. Defensive Pact (Chivalry): whoever attacks one is at war with both. An agreement keeps the peace between the two while it holds.', off: 'Off: no agreements; borders are open to all.' },
  civFood: { title: 'Civ 5 food', help: 'With Population, as in Civ 5: no realm-wide Food limit. Each city feeds only itself (every citizen eats 2 Food), grows on its own surplus and shrinks when hungry, and units eat nothing. A city training a Settler puts its Food surplus into it and stops growing, and needs 2 citizens to start one. Units past your supply (5, +1 a city, +1 for every 2 citizens) slow every city\'s production by 10% each, up to 70%. An unhappy realm\'s cities grow at a quarter of the pace, a very unhappy one\'s not at all.', off: 'Off: the Food limit of this game (units and cities eat from the realm\'s Food; too little starves them).' },
  amenities: { title: 'Amenities', help: 'Cities need amenities as they grow (one for every two citizens; without Population, one plus one for every two buildings). Each city has one (the capital two), one more for every three kinds of resource your realm gathers, and what buildings, wonders and abilities add. A surplus speeds production (+10%, +20% at three or more); a shortfall slows it (−15%, −35% at three or more short) and halves or stops growth. Adds the delight verb.', off: 'Off: no amenities and no moods.' },
  gold: { title: 'Gold and buying', help: 'Cities make gold each turn (3 each, the capital 2 more; markets and some abilities add). Units cost 1 gold a turn (2 from tier 3; settlers nothing) and buildings past the first tier cost 1. If the treasury runs dry, units are disbanded. Spend gold to buy what a city is building (done this turn; wonders cannot be bought) or a tile next to its land. Adds the coin and plunder verbs.', off: 'Off: no gold, no upkeep and no buying.' },
  settlerStart: { title: 'Start with a settler', help: 'No realm begins with a city: each starts with a settler (and any starting units beside it) and founds its capital itself, where it stands or after looking for a better place. Its first city is its capital. Until then nothing starves and the realm cannot be ended, unless it loses its settler.', off: 'Off: every realm begins with its capital already founded.' },
  wideCost: { title: 'Wide realms learn slower', help: 'Every city past your first makes each discovery cost more thought when pondering (or more research with Science), by the share set below. Many small cities no longer out-think a few great ones.', off: 'Off: a discovery costs the same however many cities you have.' },
  basicUnits: { title: 'Basic units', help: 'Like the settler, a few kinds of unit can be built from turn 1 without any discovery: the earliest fighters of this tree (fewer if the first tier has fewer), the same for every realm. Their discovery is still in the tree and still leads on, and you can still ponder it. If there are fewer of them in the tree than asked for, you get all of them.', off: 'Off: only the settler can be built without a discovery.' },
  cityCap: { title: 'City cap', help: 'Once a realm holds this many cities it can no longer build settlers (a settler in production is dropped). Settlers already out can still found cities, and cities taken in war count too.', off: 'Off: no limit on cities.' },
  settlerCost: { title: 'Growing settler price', help: 'Each city you hold past your first makes a settler cost more production, by the share set below. Expanding gets slower the wider you are.', off: 'Off: a settler always costs the same.' },
  startUnits: { title: 'Starting units', help: 'Every realm begins with a few units beside its capital, not only the capital itself. Every realm gets the same kinds: the earliest fighters of this tree (no settlers, ships or support units), rolled from the seed. They can be used from turn 1 even before their discovery is known.', off: 'Off: every realm starts with its capital alone.' },
  siegeEngines: { title: 'Siege engines', help: 'Some units can only attack cities: they assault walls and the units inside a city, but never attack units in the field (they stop short, and fall back if they meet one). In return they roll much higher against cities. In each tier with two land fighters or more, the hardest-hitting one becomes a siege engine, and the grammar can give the ability to other units too. They defend as usual. Adds the breach verb.', off: 'Off: every fighter can attack anything.' },
  characters: { title: 'Characters and family tree', help: 'In the style of Old World. Every realm has a ruler, a person with four stats (Wisdom: ponder power; Valor: 7 or more lifts your units\' rolls by 1, 2 or less drags them down; Charisma: production in your capital; Stewardship: your Food limit) and a few traits, each an effect from the grammar that holds while they reign. One turn is a year: rulers marry, have children, age and die, and the throne passes down the line to an heir who takes after their parents, better or worse. A Dynasty panel shows the family tree. Adds the tutor verb (your heir gains in a stat).', off: 'Off: no rulers, no family, no traits.' },
  civics: { title: 'Civics as choices', help: 'In the style of Humankind. As your realm makes discoveries or founds cities, it faces civic decisions between two lasting options. Each pick keeps its effect for good and moves the realm along four ideal axes (Order or Liberty, Tradition or Progress, Homeland or Openness, Community or Ambition); leaning far enough toward a side brings that side\'s ideals, which go if you drift back. Every option and ideal comes from the effect grammar. Adds the sway verb.', off: 'Off: no civic decisions and no ideals.' },
  governments: { title: 'Governments', help: 'Take a government (in the style of Civilization VI): it gives one bonus and slots for military, economic, diplomatic and wildcard policy cards. Fill the slots with cards and swap them any turn; the government can change every 5 turns. Better governments and cards open with more discoveries, and a building adds a wildcard slot. Governments and cards come from the effect grammar. Works with or without Social policies.', off: 'Off: no governments and no policy cards.' },
  policies: { title: 'Social policies', help: 'Cities make culture each turn; spend it on policies in themed branches (in the style of Civilization V). Embrace a branch, adopt its policies one by one, and finish it for its crown. Later branches open with more discoveries; some shut each other out. Every policy comes from the effect grammar.', off: 'Off: no culture and no policies.' },
  spells: { title: 'Magic (spellbook)', help: 'Spells (Global Effects): spells are discoveries in the knowledge tree, refined like any tech. Cast one by spending resources, on a tile you can see or on your whole realm: bolts, curses, blessings, summons, fog, blight, bounty.', off: 'Off: no spells.' },
  strictOrder: { title: 'Learn in order', help: 'Nothing can be learned before everything it names: a unit whose ability yields a resource needs that resource first, a spell needs the resources it costs, a discovery that acts on a unit needs that unit. Applies to pondering, research, trades and theft alike.', off: 'Off: a discovery can come before what it names (it simply waits to work).', on: 'On: each discovery waits until everything it names is known.' },
  razeCities: { title: 'Taken cities', help: 'What happens to a city when it falls: it changes hands, or it is destroyed. A fallen capital still ends its realm under Conquest; destroyed, its other cities are destroyed with it.', off: 'Conquer: a taken city joins the attacker.', on: 'Destroy: a taken city is razed to the ground, and its land is free again.', labels: ['Destroy', 'Conquer'] },
  works: { title: 'Buildings outside cities', help: 'Cities raise works on tiles of their land: mines and farms that yield, workshops that add production, forts that help defenders, watchtowers, shrines. Each is a discovery. A foe at war standing on one razes it.', off: 'Off: everything is built inside the city.' },
  neighbourhood: { title: 'Neighbourhoods', help: 'Every building (and work) gains from what lies next to it: a kind of land, other works, or a city. A city building looks at the tiles around its city; a work at the tiles around itself. Where you found and build starts to matter.', off: 'Off: no bonuses from neighbouring tiles.' },
  fog: { title: 'Fog of war', help: 'You see only what your units and cities see. Abilities can reveal, hide, blind, scry and veil.', off: 'Off: the whole map, every city and every unit is in plain sight from the first turn.' },
};
const TOGGLE_KEY = 'blackswan.mechanics';
const toggles: Record<keyof Mechanics, ToggleChoice> = (() => {
  const out = { ...DEFAULT_MECHANICS } as Record<keyof Mechanics, ToggleChoice>;
  try { const saved = JSON.parse(localStorage.getItem(TOGGLE_KEY) ?? '{}'); for (const id of MECHANIC_IDS) if (isToggle(saved[id])) out[id] = saved[id]; } catch { /* keep defaults */ }
  return out;
})();
/** Turn order is one choice of three (plus Random over all three); it sets the sequential and realtime toggles. */
const TURN_ORDERS = [
  { id: 'simultaneous', label: 'Simultaneous', seq: false, rt: false, now: 'Everyone plans at once; orders resolve together when all have ended their turn.' },
  { id: 'sequential', label: 'One after another', seq: true, rt: false, now: 'Each player moves in turn and sees the moves before theirs; production and pondering happen at the end of each round.' },
  { id: 'realtime', label: 'Real time', seq: false, rt: true, now: 'Like simultaneous, but the turn resolves on a timer whether or not everyone is done.' },
  { id: 'random', label: 'Random', seq: 'random', rt: 'random', now: 'One of the three, decided when the match starts.' },
] as const;
function turnOrderRow(): string {
  const cur = TURN_ORDERS.find(o => o.seq === toggles.sequential && o.rt === toggles.realtime) ?? TURN_ORDERS[0];
  return `<div class="setting">
    <div class="setting-head"><span class="setting-title">Turn order</span><span class="setting-help">How players take their turns.</span></div>
    <div class="chips">${TURN_ORDERS.map(o => `<button class="chip-opt ${o === cur ? 'on' : ''}" data-turn-order="${o.id}">${o.label}</button>`).join('')}</div>
    <div class="setting-now">${esc(cur.now)}</div>
  </div>`;
}
/** A number that belongs to an option: greyed out with it. */
const dependent = (id: keyof Mechanics, html: string) => (blockedBy(toggles, id) ? `<div class="disabled-setting">${html}</div>` : html);
/** How an option is named when another needs it, where its menu title alone would not say it. */
const NEED_WORD: Partial<Record<keyof Mechanics, string>> = { sequential: 'turn-by-turn play', health: 'Health battles', science: 'Discovery by Science', winConquest: 'the Conquest victory', winDiplo: 'the Diplomacy victory', openTree: 'the visible tree' };
/** What an option needs, from the one list of dependencies (src/core/mechanics.ts), in words. */
function needsWords(id: keyof Mechanics): string {
  const r = MECHANIC_RULES[id];
  if (!r) return '';
  const t = (x: keyof Mechanics) => NEED_WORD[x] ?? TOGGLES[x].title;
  const parts = [...(r.requires ?? []).map(t), ...(r.requiresAny?.length ? [r.requiresAny.map(t).join(' or ')] : [])];
  return [parts.length ? `Needs ${parts.join(' and ')}.` : '', r.excludedBy?.length ? `Not with ${r.excludedBy.map(t).join(' or ')}.` : ''].filter(Boolean).join(' ');
}
function toggleRow(id: keyof Mechanics): string {
  const d = TOGGLES[id], c = toggles[id];
  const opt = (v: ToggleChoice, label: string) => `<button class="chip-opt ${c === v ? 'on' : ''}" data-toggle="${id}" data-v="${v}">${label}</button>`;
  const blocked = blockedBy(toggles, id), needs = needsWords(id);
  return `<div class="setting ${customChoice || blocked ? 'disabled-setting' : ''}">
    <div class="setting-head"><span class="setting-title">${d.title}</span><span class="setting-help">${esc(d.help)}${needs ? ` <i>${esc(needs)}</i>` : ''}</span></div>
    <div class="chips">${opt(true, d.labels?.[0] ?? 'On')}${opt(false, d.labels?.[1] ?? 'Off')}${opt('random', 'Random')}</div>
    <div class="setting-now">${esc(c === true ? d.on ?? 'On.' : c === false ? d.off : d.labels ? `${d.labels[0]} or ${d.labels[1].toLowerCase()}, decided when the match starts.` : 'On or off, decided when the match starts.')}</div>
  </div>`;
}
const sameChoice = (a: SettingChoice, b: SettingChoice) => JSON.stringify(a) === JSON.stringify(b);
/** Preset modes: the numbers a preset sets (the rest back to their defaults, or all Random). */
const presetSetting = (p: ModePreset, k: SettingKey): SettingChoice => (p.allRandom ? 'random' : p.settings?.[k] ?? SETTINGS[k].dflt);
/** The preset the menu matches right now, if any. */
function activePreset(): ModePreset | undefined {
  return PRESETS.find(p => {
    const m = presetMechanics(p);
    return presetTree(p) === prebuilt && MECHANIC_IDS.every(id => m[id] === toggles[id]) && (Object.keys(SETTINGS) as SettingKey[]).every(k => sameChoice(presetSetting(p, k), setup[k]));
  });
}
function applyPreset(p: ModePreset) {
  Object.assign(toggles, presetMechanics(p));
  for (const k of Object.keys(SETTINGS) as SettingKey[]) setup[k] = presetSetting(p, k);
  setPrebuilt(presetTree(p));
  if (p.shape) shape = p.shape;
  localStorage.setItem(TOGGLE_KEY, JSON.stringify(toggles)); saveSetup();
}
/** The tree: generated each match (standard), one of the pre-built trees, or Random. */
const PREBUILT_KEY = 'blackswan.prebuilt';
let prebuilt: string = (() => { const s = localStorage.getItem(PREBUILT_KEY) ?? 'generated'; return [...TREE_CHOICES(), 'random'].includes(s) ? s : 'generated'; })();
function setPrebuilt(v: string) { prebuilt = v; localStorage.setItem(PREBUILT_KEY, v); }
function prebuiltRow(): string {
  const opts: [string, string, string][] = [['generated', 'Generated', 'A new tree every match, made from the seed (the standard).'], ...TREE_BLUEPRINTS.map(b => [b.id, b.name, b.blurb] as [string, string, string]), ['random', 'Random', 'Any of these, chosen when the match starts.']];
  const now = opts.find(o => o[0] === prebuilt) ?? opts[0];
  const bp = blueprintOf(prebuilt);
  return `<div class="setting"><div class="setting-head"><span class="setting-title">Tree</span><span class="setting-help">A generated tree, or a pre-built one: the same tree in every match that picks it, chosen for balance. A pre-built tree sets its own depth and breadth.</span></div>
    <div class="chips">${opts.map(([id, name, blurb]) => `<button class="chip-opt ${prebuilt === id ? 'on' : ''}" data-prebuilt="${esc(id)}" title="${esc(blurb)}">${esc(name)}</button>`).join('')}</div>
    <div class="setting-now">${esc(now[1])}: ${esc(now[2])}${bp ? ` ${bp.depth} tiers, breadth ×${bp.breadth}.` : ''}</div></div>`;
}
// Custom content (the editor): '' = none (the standard game), a set's name, or 'random' (any saved set, from the seed)
const CUSTOM_KEY = 'blackswan.custom';
let customChoice: string = localStorage.getItem(CUSTOM_KEY) ?? '';
function setCustom(v: string) { customChoice = v; localStorage.setItem(CUSTOM_KEY, v); }
function customRow(): string {
  const sets = loadSets();
  if (customChoice && customChoice !== 'random' && !sets.some(s => s.name === customChoice)) setCustom('');
  if (customChoice === 'random' && !sets.length) setCustom('');
  const chosen = sets.find(s => s.name === customChoice);
  const now = !customChoice ? 'None: content is generated (or pre-built) as usual.' : customChoice === 'random' ? `Random: one of your ${sets.length} sets, picked from the seed when the match starts.` : `${chosen!.name}: its knowledge tree, units, abilities, spells, buildings and techs, and its rules (the toggles below are set by it).`;
  const c = chosen ? checkCustomSet(chosen) : null;
  return `<div class="setting"><div class="setting-head"><span class="setting-title">Custom set</span><span class="setting-help">Hand-made content from the editor, to test the engine under rules of your own. A set replaces the generated tree and every rule toggle; the map, Food abundance, monster numbers and victory numbers still come from this menu.</span></div>
    <div class="chips"><button class="chip-opt ${!customChoice ? 'on' : ''}" data-custom="">None</button>${sets.map(s => `<button class="chip-opt ${customChoice === s.name ? 'on' : ''}" data-custom="${esc(s.name)}">${esc(s.name)}</button>`).join('')}${sets.length ? `<button class="chip-opt ${customChoice === 'random' ? 'on' : ''}" data-custom="random">Random</button>` : ''}<button class="chip-opt" id="m-editor">Open the editor…</button></div>
    <div class="setting-now">${esc(now)}${c?.broken.length ? ` <b class="bad">${c.broken.length} broken references: fix them in the editor before starting.</b>` : ''}</div></div>`;
}
/** The set a new match uses (Random picks one from the seed), or undefined. */
function customFor(seed: number): CustomSet | undefined {
  if (!customChoice) return undefined;
  const sets = loadSets();
  if (customChoice === 'random') return sets.length ? sets[(Math.imul(seed >>> 0, 2654435761) >>> 0) % sets.length] : undefined;
  return sets.find(s => s.name === customChoice);
}
function showEditor(pick?: string) {
  closeScreen();
  openEditor({ root: overlay, back: showMenu, labels: TOGGLES, choose: setCustom, menuChoices: () => ({ tree: { depth: setup.depth, breadth: setup.breadth }, mechanics: { ...toggles } }) }, pick);
}
function presetRow(): string {
  const on = activePreset();
  return `<div class="setting">
    <div class="setting-head"><span class="setting-title">Mode</span><span class="setting-help">One click sets every option below to a ready-made mix. Each of them can still be changed afterwards.</span></div>
    <div class="chips">${PRESETS.map(p => `<button class="chip-opt ${on?.id === p.id ? 'on' : ''}" data-preset-mode="${p.id}" title="${esc(p.blurb)}">${esc(p.name)}</button>`).join('')}</div>
    <div class="setting-now">${on ? `${esc(on.name)}: ${esc(on.blurb)}` : 'Custom: your own mix.'}</div>
  </div>`;
}
const isExact = (k: SettingKey) => typeof setup[k] === 'number' && !SETTINGS[k].presets.some(p => sameChoice(p.value, setup[k]));
function describeChoice(k: SettingKey): string {
  const d = SETTINGS[k], c = setup[k];
  if (c === 'random') return `Random: anywhere in ${d.range(d.full[0], d.full[1])}, rolled when the match starts.`;
  if (Array.isArray(c)) return `Rolled in ${d.range(c[0], c[1])} when the match starts.`;
  return `Exactly ${d.fmt(c)}.`;
}
function settingRow(k: SettingKey): string {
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

function defaultServer(): string {
  const saved = localStorage.getItem('blackswan.server');
  if (saved) return saved;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  // in development the client runs on Vite and the server on 8787; in production the server serves the client
  return import.meta.env.DEV || !location.host ? `${proto}://${location.hostname || 'localhost'}:8787` : `${proto}://${location.host}`;
}

function showMenu() {
  topbar.hidden = true; panel.hidden = true; $("rules").hidden = true; rulesKey = "";
  const saved = LocalSession.saved();
  const seatHtml = seats.map((s, i) => `<div class="seat"><span class="swatch" style="background:${PLAYER_COLORS[i]}"></span>
    <input class="ink" data-seat-name="${i}" value="${esc(s.name)}" maxlength="16" aria-label="Player ${i + 1} name" />
    <span class="chips tight"><button class="chip-opt ${s.isAI ? '' : 'on'}" data-seat-kind="${i}" data-ai="0">Human</button><button class="chip-opt ${s.isAI ? 'on' : ''}" data-seat-kind="${i}" data-ai="1">AI</button></span>
    ${seats.length > 2 ? `<button class="ink-btn small" data-seat-del="${i}" aria-label="Remove player">×</button>` : ''}</div>`).join('');
  const shapes = (['random', 'hex', 'square', 'tri', 'pent', 'hept', 'oct'] as const).map(sh => `<button class="chip-opt ${shape === sh ? 'on' : ''}" data-shape="${sh}">${({ random: 'Random', hex: 'Hexes', square: 'Squares', tri: 'Triangles', pent: 'Pentagons', hept: 'Heptagons', oct: 'Octagons' } as Record<string, string>)[sh]}</button>`).join('');
  const seedVal = (document.getElementById('m-seed') as HTMLInputElement | null)?.value ?? '';
  showOverlay(`<div class="menu">
    <header class="menu-head"><h1>BLACK SWAN</h1><div class="tag">a chart of what cannot be known</div></header>
    ${saved && saved.winner === null ? `<div class="center"><button class="ink-btn primary" id="m-continue">Continue saved match (turn ${saved.turn})</button></div>` : ''}
    <section class="menu-sec"><h2>Modes</h2>${presetRow()}</section>
    <section class="menu-sec"><h2>Custom content</h2>${customRow()}</section>
    <section class="menu-sec"><h2>Players</h2>${seatHtml}
      ${seats.length < 6 ? '<button class="ink-btn small" id="m-add">+ Add player</button>' : ''}</section>
    <section class="menu-sec"><h2>Draft</h2>${toggleRow('draft')}${toggles.draft !== false && !customChoice ? settingRow('draftCards') : ''}</section>
    <section class="menu-sec"><h2>Map</h2>
      <div class="setting"><div class="setting-head"><span class="setting-title">Grid</span><span class="setting-help">The shape of every tile.</span></div><div class="chips">${shapes}</div></div>
      <div class="setting"><div class="setting-head"><span class="setting-title">Seed</span><span class="setting-help">Leave empty for a random world. The same seed and settings make the same world.</span></div>
        <input class="ink" id="m-seed" placeholder="random" inputmode="numeric" value="${esc(seedVal)}" /></div>
      ${settingRow('mapSize')}
      ${toggleRow('twoWorlds')}
      ${toggleRow('fog')}
    </section>
    <section class="menu-sec"><h2>Knowledge tree</h2><div class="${customChoice ? 'disabled-setting' : ''}">${prebuiltRow()}</div><div class="${blueprintOf(prebuilt) || customChoice ? 'disabled-setting' : ''}">${settingRow('depth')}${settingRow('breadth')}</div>${toggleRow('evenEras')}${toggleRow('bundles')}${toggleRow('strictOrder')}${toggleRow('openTree')}${toggleRow('spells')}${toggleRow('cultureTree')}${toggleRow('magicTree')}${toggleRow('science')}${toggleRow('civTech')}${toggleRow('civTree')}${toggleRow('civTechYields')}${toggleRow('civEmbark')}${toggleRow('civRoads')}${toggleRow('civWorkerActions')}</section>
    <section class="menu-sec"><h2>Cities</h2>${toggleRow('population')}${toggleRow('civGrowth')}${toggleRow('civFood')}${toggleRow('borderGrowth')}${toggleRow('production')}${toggleRow('works')}${toggleRow('workers')}${toggleRow('neighbourhood')}${toggleRow('wonders')}${toggleRow('policies')}${toggleRow('governments')}${toggleRow('civics')}${toggleRow('characters')}${toggleRow('gold')}${toggleRow('civUpkeep')}${toggles.civUpkeep !== false ? dependent('civUpkeep', settingRow('freeUnits')) : ''}${toggleRow('civDeficit')}${toggleRow('housing')}${toggleRow('amenities')}${toggleRow('happiness')}${toggleRow('tradeRoutes')}${toggleRow('greatPeople')}${toggleRow('religion')}</section>
    <section class="menu-sec"><h2>Expansion</h2>${toggleRow('settlerStart')}${toggleRow('startUnits')}${toggles.startUnits !== false ? settingRow('startUnits') : ''}${toggleRow('basicUnits')}${toggles.basicUnits !== false ? settingRow('basicUnits') : ''}${toggleRow('wideCost')}${toggles.wideCost !== false ? settingRow('wideCost') : ''}${toggleRow('cityCap')}${toggles.cityCap !== false ? settingRow('cityCap') : ''}${toggleRow('settlerCost')}${toggles.settlerCost !== false ? settingRow('settlerGrowth') : ''}</section>
    <section class="menu-sec"><h2>World</h2>${toggleRow('civTerrain')}${toggleRow('civPace')}${toggleRow('civBuildings')}${toggleRow('civWorks')}${toggleRow('civWonders')}${toggleRow('strategic')}${toggles.strategic !== false ? settingRow('strategic') : ''}${toggleRow('cityStates')}${toggles.cityStates !== false ? settingRow('cityStates') : ''}${toggleRow('ruins')}${toggleRow('naturalWonders')}${toggleRow('seasons')}${toggles.seasons !== false ? settingRow('seasons') : ''}</section>
    <section class="menu-sec"><h2>Food</h2>${toggleRow('food')}<div class="${toggles.food === false ? 'disabled-setting' : ''}">${settingRow('food')}</div></section>
    <section class="menu-sec"><h2>Turns and battles</h2>${turnOrderRow()}${toggleRow('instantMoves')}${toggleRow('actionPoints')}${toggles.realtime !== false && toggles.sequential !== true ? settingRow('tick') : ''}${toggleRow('health')}${toggleRow('civCombat')}${toggleRow('civUnits')}${toggleRow('ranged')}${toggleRow('onePower')}${toggleRow('terrainDefense')}${toggleRow('flanking')}${toggleRow('fortifying')}${toggleRow('promotions')}${toggleRow('generals')}${toggleRow('support')}${toggleRow('siegeEngines')}${toggleRow('razeCities')}</section>
    <section class="menu-sec"><h2>Diplomacy</h2>
      <div class="setting"><div class="setting-head"><span class="setting-title">Quick pick</span><span class="setting-help">Each part below is its own On / Off / Random.</span></div>
        <div class="chips"><button class="chip-opt" data-diplo="true">All on</button><button class="chip-opt" data-diplo="false">All off</button><button class="chip-opt" data-diplo="random">Random subset</button></div></div>
      ${toggleRow('peace')}${toggleRow('trade')}${toggleRow('lore')}${toggleRow('civPacts')}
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
      ${toggles.winDominion !== false || toggles.winCentre !== false || toggles.winFood !== false ? settingRow('holdTurns') : ''}
    </section>
    <div class="menu-start"><button class="ink-btn primary big" id="m-start">Start on this device</button>
      <div class="setting-help center">Two or more humans here play hotseat, passing the device each turn.</div></div>
    <details class="menu-sec online"><summary><h2>Online</h2></summary>
      <div class="setting-help">Online play needs the Black Swan server running (npm run server). Hosting uses the settings above.</div>
      <div class="row"><input class="ink" id="m-server" value="${esc(defaultServer())}" style="flex:1;min-width:200px" aria-label="Server address" /></div>
      <div class="row"><button class="ink-btn" id="m-host">Host these seats online</button></div>
      <div class="row"><input class="ink" id="m-code" placeholder="code" style="width:96px;text-transform:uppercase" aria-label="Match code" /><input class="ink" id="m-name" placeholder="your name" style="width:140px" aria-label="Your name" /><button class="ink-btn" id="m-join">Join</button></div>
    </details>
  </div>`, 'wide', true);
  overlay.querySelectorAll<HTMLInputElement>('[data-seat-name]').forEach(inp => { inp.oninput = () => { seats[Number(inp.dataset.seatName)].name = inp.value; }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-seat-kind]').forEach(b => { b.onclick = () => { seats[Number(b.dataset.seatKind)].isAI = b.dataset.ai === '1'; showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-seat-del]').forEach(b => { b.onclick = () => { seats.splice(Number(b.dataset.seatDel), 1); showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-custom]').forEach(b => { b.onclick = () => { setCustom(b.dataset.custom!); showMenu(); }; });
  $('m-editor').onclick = () => showEditor(customChoice && customChoice !== 'random' ? customChoice : undefined);
  overlay.querySelectorAll<HTMLButtonElement>('[data-prebuilt]').forEach(b => { b.onclick = () => { setPrebuilt(b.dataset.prebuilt!); showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-shape]').forEach(b => { b.onclick = () => { shape = b.dataset.shape as GridShape | 'random'; showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach(b => { b.onclick = () => { const k = b.dataset.set as SettingKey; setup[k] = SETTINGS[k].presets[Number(b.dataset.preset)].value; saveSetup(); showMenu(); }; });
  overlay.querySelectorAll<HTMLButtonElement>('[data-diplo]').forEach(b => {
    b.onclick = () => { const v = b.dataset.diplo; for (const id of ['peace', 'trade', 'lore'] as const) toggles[id] = v === 'random' ? 'random' : v === 'true'; localStorage.setItem(TOGGLE_KEY, JSON.stringify(toggles)); showMenu(); };
  });
  overlay.querySelectorAll<HTMLButtonElement>('[data-turn-order]').forEach(b => {
    b.onclick = () => { const o = TURN_ORDERS.find(x => x.id === b.dataset.turnOrder)!; toggles.sequential = o.seq; toggles.realtime = o.rt; localStorage.setItem(TOGGLE_KEY, JSON.stringify(toggles)); showMenu(); };
  });
  overlay.querySelectorAll<HTMLButtonElement>('[data-preset-mode]').forEach(b => { b.onclick = () => { applyPreset(PRESETS.find(p => p.id === b.dataset.presetMode)!); showMenu(); }; });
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
  document.getElementById('m-add')?.addEventListener('click', () => { seats.push({ name: PLAYER_NAMES[seats.length], isAI: true }); showMenu(); });
  document.getElementById('m-continue')?.addEventListener('click', () => startSession(new LocalSession({ resume: saved! })));
  const seedOf = () => { const s = ($<HTMLInputElement>('m-seed')).value.trim(); return s ? Number(s.replace(/\D/g, '')) || hashStr(s) : Math.floor(Math.random() * 2 ** 31); };
  const choices = () => ({ prebuilt, tree: { depth: setup.depth, breadth: setup.breadth }, food: setup.food, tick: setup.tick, seasons: setup.seasons, mapSize: setup.mapSize, draftCards: setup.draftCards, expansion: { freeUnits: setup.freeUnits, cityStates: setup.cityStates, strategic: setup.strategic, wideCost: setup.wideCost, basicUnits: setup.basicUnits, cityCap: setup.cityCap, settlerGrowth: setup.settlerGrowth, startUnits: setup.startUnits }, mechanics: { ...toggles }, monsters: { density: setup.monsterDensity, strength: setup.monsterStrength }, victory: { dominionPct: setup.dominionPct, holdTurns: setup.holdTurns, scoreTurns: setup.scoreTurns, foodSurplus: setup.foodSurplus, stockpile: setup.stockpile, sciencePct: setup.sciencePct, cultureBranches: setup.cultureBranches, diploTurns: setup.diploTurns } });
  /** the chosen custom set, unless it has broken references (then the match is not started) */
  const customOk = (seed: number): { custom?: CustomSet } | null => {
    const custom = customFor(seed);
    if (custom && checkCustomSet(custom).broken.length) { toast(`The custom set ${custom.name} has broken references: fix them in the editor first.`, 4000); return null; }
    return custom ? { custom } : {};
  };
  $('m-start').onclick = () => {
    if (!seats.some(s => !s.isAI)) seats[0].isAI = false;
    const seed = seedOf(), cu = customOk(seed);
    if (!cu) return;
    startSession(new LocalSession({ seed, players: seats.map(s => ({ name: s.name || undefined, isAI: s.isAI })), shape: shape === 'random' ? undefined : shape, ...choices(), ...cu }));
  };
  const server = () => { const u = $<HTMLInputElement>('m-server').value.trim(); localStorage.setItem('blackswan.server', u); return u; };
  $('m-host').onclick = () => { const seed = seedOf(), cu = customOk(seed); if (!cu) return; startSession(new RemoteSession(server(), { t: 'create', seed, shape: shape === 'random' ? undefined : shape, ...choices(), ...cu, players: seats.map(s => ({ name: s.name, isAI: s.isAI })) })); };
  $('m-join').onclick = () => startSession(new RemoteSession(server(), { t: 'join', code: $<HTMLInputElement>('m-code').value.trim().toUpperCase(), name: $<HTMLInputElement>('m-name').value.trim() || 'Guest' }));
}

function hashStr(s: string) { let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) >>> 0; return h; }

// resume an online game after a reload
const remote = (() => { try { return JSON.parse(localStorage.getItem('blackswan.remote') ?? 'null'); } catch { return null; } })();
const params = new URLSearchParams(location.search);
if (params.get('rejoin') === '1' && remote) startSession(new RemoteSession(remote.url, { t: 'rejoin', code: remote.code, token: remote.token }));
else showMenu();

if ('serviceWorker' in navigator && location.protocol !== 'file:' && import.meta.env.PROD) navigator.serviceWorker.register('sw.js').catch(() => {});
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__bs = { renderer, get view() { return view; }, get session() { return session; } };
