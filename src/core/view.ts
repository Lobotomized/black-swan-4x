// What one player is allowed to know. Clients only ever receive a PlayerView.
import {
  canBuildBuilding, canBuildUnit, canFoundAt, canPonderFrom, citiesOf, cityTiles, gridOf, isBuildable,
  knownResources, playerUnitStats, supplyCap, territory, topicLabel, unitsOf, visibleTiles,
} from './engine';
import type { GridSpec } from './grid';
import type { Effect, Face, GameEvent, GameState, Terrain, Topic } from './types';

export interface ViewFace { value: number; effect?: string }
export interface ViewUnitType {
  id: string; name: string; movement: number; canPonder: boolean; canFound: boolean; ponderPower: number;
  attack: (ViewFace | null)[]; defense: (ViewFace | null)[]; effects: string[]; tags: string[]; sigil: number; tier: number;
  cost?: number; resources?: Record<string, number>; known: boolean;
}
export interface ViewUnit {
  id: number; owner: number; type: string; tile: number; movement: number; shield: number; moved: boolean;
  attack: (ViewFace | null)[]; defense: (ViewFace | null)[]; ponder?: Topic; mine: boolean;
  canPonderTopics?: { topic: Topic; label: string }[]; canFoundHere?: boolean;
}
export interface ViewCity {
  id: number; owner: number; tile: number; name: string; capital: boolean; radius: number; buildings: string[];
  defense: ViewFace[]; mine: boolean; build?: string | null; progress?: number; buildCost?: number; ponder?: Topic;
  ponderLabel?: string; production?: number; ponderPower?: number;
  buildOptions?: { id: string; label: string; cost: number; resources: Record<string, number>; affordable: boolean; kind: 'unit' | 'building' }[];
  ponderTopics?: { topic: Topic; label: string }[];
}
export interface ViewKnowledge { id: string; name: string; kind: string; text: string; tier: number }
export interface PlayerView {
  turn: number; me: number; seed: number; grid: GridSpec;
  terrain: (Terrain | null)[]; visible: boolean[]; owner: number[]; // owner: city id per tile (-1) for explored tiles
  players: { id: number; name: string; color: string; alive: boolean; isAI: boolean; truceUntil?: number }[];
  units: ViewUnit[]; cities: ViewCity[];
  unitTypes: Record<string, ViewUnitType>;
  buildings: Record<string, { id: string; name: string; ponderPower: number; produces: Record<string, number>; effects: string[]; glyph: number; cost?: number }>;
  resources: Record<string, { id: string; name: string; terrains: Terrain[]; amount: number; glyph: number }>;
  knowledge: ViewKnowledge[];
  effects: Record<string, Pick<Effect, 'id' | 'name' | 'text'> & { kind: string }>;
  pondering: { topic: Topic; label: string; progress: number }[];
  barren: { topic: Topic; label: string }[];
  events: GameEvent[];
  winner: number | null;
  supply: { used: number; cap: number };
}

function viewDie(die: Face[], seen: number[] | undefined, full: boolean): (ViewFace | null)[] {
  return die.map((f, i) => (full || seen?.includes(i) ? { value: f.value, effect: f.effect } : null));
}

export function viewFor(state: GameState, pid: number): PlayerView {
  const p = state.players[pid];
  const grid = gridOf(state);
  const vis = p.alive ? visibleTiles(state, pid) : new Set<number>(Array.from({ length: grid.size }, (_, i) => i));
  const everything = !p.alive || state.winner !== null;
  const explored = (t: number) => everything || p.explored[t];
  const terr = territory(state);
  const c = state.content;

  const effectIds = new Set<string>();
  const unitTypes: PlayerView['unitTypes'] = {};
  const addType = (id: string) => {
    if (unitTypes[id]) return;
    const d = c.units[id];
    const own = canBuildUnit(state, p, id) || unitsOf(state, pid).some(u => u.type === id);
    const st = own ? playerUnitStats(state, p, id) : d;
    const seen = p.seenFaces[id];
    unitTypes[id] = {
      id, name: d.name, movement: st.movement, canPonder: d.canPonder, canFound: d.canFound, ponderPower: d.ponderPower,
      attack: viewDie(st.attack, seen?.attack, own || everything), defense: viewDie(st.defense, seen?.defense, own || everything),
      effects: own || everything ? d.effects : [], tags: d.tags, sigil: d.sigil, tier: d.tier, known: own,
      cost: own ? d.cost : undefined, resources: own ? d.resources : undefined,
    };
    if (own || everything) for (const e of d.effects) effectIds.add(e);
    for (const f of [...st.attack, ...st.defense]) if (f.effect) effectIds.add(f.effect);
  };
  for (const t of p.seenUnitTypes) addType(t);
  for (const k of p.known) { const u = c.knowledge[k].unlocks.unit; if (u) addType(u); }

  const units: ViewUnit[] = [];
  for (const u of Object.values(state.units)) {
    if (!vis.has(u.tile)) continue;
    addType(u.type);
    const mine = u.owner === pid;
    const seen = p.seenFaces[u.type];
    const vu: ViewUnit = {
      id: u.id, owner: u.owner, type: u.type, tile: u.tile, movement: u.movement + u.tempMove, shield: u.shield, moved: u.moved,
      attack: viewDie(u.attack, seen?.attack, mine || everything), defense: viewDie(u.defense, seen?.defense, mine || everything), mine,
    };
    if (mine) {
      vu.ponder = u.ponder;
      const d = c.units[u.type];
      if (d.canPonder) vu.canPonderTopics = topicsFor(state, pid, u.tile, 2);
      if (d.canFound) vu.canFoundHere = canFoundAt(state, u.tile);
      for (const f of [...u.attack, ...u.defense]) if (f.effect) effectIds.add(f.effect);
    }
    units.push(vu);
  }

  const buildings: PlayerView['buildings'] = {};
  const addB = (id: string) => {
    const b = c.buildings[id];
    buildings[id] = { id, name: b.name, ponderPower: b.ponderPower, produces: b.produces, effects: b.effects, glyph: b.glyph, cost: canBuildBuilding(state, p, id) ? b.cost : undefined };
    for (const e of b.effects) effectIds.add(e);
  };
  const cities: ViewCity[] = [];
  for (const city of Object.values(state.cities)) {
    if (!explored(city.tile)) continue;
    const mine = city.owner === pid;
    const vc: ViewCity = {
      id: city.id, owner: city.owner, tile: city.tile, name: city.name, capital: city.capital, radius: city.radius,
      buildings: mine || vis.has(city.tile) ? [...city.buildings] : [], defense: city.defense.map(f => ({ value: f.value })), mine,
    };
    for (const b of vc.buildings) addB(b);
    if (mine) {
      const tiles = cityTiles(state, city, terr);
      vc.build = city.build; vc.progress = city.progress; vc.ponder = city.ponder; vc.ponderLabel = topicLabel(state, city.ponder);
      vc.production = state.settings.cityBaseProduction + Math.floor(tiles.filter(t => state.terrain[t] !== 'water').length / 3);
      vc.ponderPower = state.settings.cityPonderPower + city.buildings.reduce((s, b) => s + c.buildings[b].ponderPower, 0);
      if (city.build) {
        const [kind, id] = city.build.split(':');
        vc.buildCost = kind === 'unit' ? c.units[id].cost : c.buildings[id].cost;
      }
      const opts: NonNullable<ViewCity['buildOptions']> = [];
      for (const u of Object.values(c.units)) if (canBuildUnit(state, p, u.id)) {
        addType(u.id);
        opts.push({ id: `unit:${u.id}`, label: u.name, cost: u.cost, resources: u.resources, kind: 'unit', affordable: Object.entries(u.resources).every(([r, n]) => (p.resources[r] ?? 0) >= n) });
      }
      for (const b of Object.values(c.buildings)) if (isBuildable(state, p, city, `building:${b.id}`)) {
        addB(b.id);
        opts.push({ id: `building:${b.id}`, label: b.name, cost: b.cost, resources: b.resources, kind: 'building', affordable: Object.entries(b.resources).every(([r, n]) => (p.resources[r] ?? 0) >= n) });
      }
      vc.buildOptions = opts;
      vc.ponderTopics = topicsFor(state, pid, city.tile, city.radius + 1);
    }
    cities.push(vc);
  }
  for (const k of p.known) { const b = c.knowledge[k].unlocks.building; if (b && !buildings[b]) addB(b); }

  const resources: PlayerView['resources'] = {};
  for (const r of knownResources(state, p)) {
    const d = c.resources[r];
    resources[r] = { id: r, name: d.name, terrains: d.terrains, amount: p.resources[r] ?? 0, glyph: d.glyph };
  }
  const knowledge: ViewKnowledge[] = p.known.map(k => {
    const d = c.knowledge[k];
    for (const e of d.unlocks.effects ?? []) effectIds.add(e);
    return { id: k, name: d.name, kind: d.kind, text: d.text, tier: d.tier };
  });
  for (const e of p.globalEffects) effectIds.add(e);
  const effects: PlayerView['effects'] = {};
  for (const id of effectIds) { const e = c.effects[id]; if (e) effects[id] = { id, name: e.name, text: e.text, kind: e.action.kind }; }

  const terrain: (Terrain | null)[] = state.terrain.map((t, i) => (explored(i) ? t : null));
  const visible = Array.from({ length: grid.size }, (_, i) => vis.has(i));
  const owner = Array.from(terr, (cid, i) => (explored(i) && cid >= 0 ? cid : -1));

  return {
    turn: state.turn, me: pid, seed: state.seed, grid: state.grid, terrain, visible, owner,
    players: state.players.map(x => ({ id: x.id, name: x.name, color: x.color, alive: x.alive, isAI: x.isAI, truceUntil: p.truces[x.id] })),
    units, cities, unitTypes, buildings, resources, knowledge, effects,
    pondering: Object.entries(p.ponder).map(([topic, ps]) => ({ topic, label: topicLabel(state, topic), progress: ps.progress })),
    barren: p.barren.map(t => ({ topic: t, label: topicLabel(state, t) })),
    events: state.events.filter(e => !e.players.length || e.players.includes(pid)),
    winner: state.winner,
    supply: { used: unitsOf(state, pid).length, cap: supplyCap(state, pid) },
  };
}

export function topicsFor(state: GameState, pid: number, tile: number, reach: number): { topic: Topic; label: string }[] {
  const p = state.players[pid];
  const out: { topic: Topic; label: string }[] = [];
  const add = (t: Topic) => { if (canPonderFrom(state, p, t, tile, reach)) out.push({ topic: t, label: topicLabel(state, t) }); };
  add('everything');
  for (const t of ['plains', 'forest', 'hills', 'mountains', 'desert']) add(`terrain:${t}`);
  for (const u of p.seenUnitTypes) add(`unit:${u}`);
  const seenB = new Set<string>();
  for (const c of Object.values(state.cities)) if (c.owner === pid || p.explored[c.tile]) for (const b of c.buildings) seenB.add(b);
  for (const b of seenB) add(`building:${b}`);
  for (const k of p.known) add(`knowledge:${k}`);
  return out;
}

export { citiesOf };
