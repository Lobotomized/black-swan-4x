// Black Swan multiplayer server.
// - Serves the built client (dist/) over HTTP, if it exists.
// - WebSocket rooms: players submit orders, the server resolves each turn with the core engine
//   once every living human has submitted. Clients only ever receive their own PlayerView.
// Usage: npm run build && npm run server   (PORT env var, default 8787)
import { SKILL_CHOICES } from '../core/trees';
import { TREE_DEFS } from '../core/treeDefs';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { randomBytes } from 'node:crypto';
import { WebSocketServer, type WebSocket } from 'ws';
import { decideOrders } from '../ai/ai';
import { activePlayer, awaiting, cleanDiplomacy, moveNow, playTurn, realtimeOn, resolveTurn, sequentialOn } from '../core/engine';
import { GRID_SHAPES, type GridShape } from '../core/grid';
import type { GameState, Mechanics, Orders, SkillTreeSetup, SettingChoice, ToggleChoice, VictorySettings, MonsterSettings } from '../core/types';
import { restoreSchoolPrerequisites } from '../core/mech/schoolTrees';
import { DEFAULT_VICTORY, DEFAULT_EXPANSION, type ExpansionSettings, RULE_KEYS, type RuleKey, isChoice, isToggle, MECHANIC_IDS, STATE_VERSION } from '../core/types';
const choiceOf = (c: unknown): SettingChoice | undefined => (isChoice(c) ? c : undefined);
import { viewFor } from '../core/view';
import { cleanTreeSetups, createGame, PLAYER_NAMES } from '../gen/game';
import { checkCustomSet, parseCustomSet, type CustomSet } from '../gen/custom';
import { parseMap, type PaintedMap } from '../gen/paintedMap';
import { MAP_TYPES, type MapType } from '../gen/map';
/** a custom set sent by the host, if it is one and nothing in it is broken */
function customOf(raw: unknown): CustomSet | undefined {
  if (!raw) return undefined;
  const s = parseCustomSet(raw);
  return typeof s === 'object' && !checkCustomSet(s).broken.length ? s : undefined;
}

const PORT = Number(process.env.PORT ?? 8787);
const ROOT = normalize(join(import.meta.dirname, '..', '..'));
const DIST = join(ROOT, 'dist');
const SAVES = join(ROOT, 'saves');

interface Seat { name: string; isAI: boolean; token: string | null }
interface Room {
  code: string;
  seats: Seat[];
  seed: number;
  shape?: GridShape;
  shapes?: GridShape[];
  tree?: { depth?: SettingChoice; breadth?: SettingChoice };
  food?: SettingChoice;
  tick?: SettingChoice;
  victory?: Partial<Record<keyof VictorySettings, SettingChoice>>;
  monsters?: Partial<Record<keyof MonsterSettings, SettingChoice>>;
  expansion?: Partial<Record<keyof ExpansionSettings, SettingChoice>>;
  rules?: Partial<Record<RuleKey, SettingChoice>>;
  seasons?: SettingChoice;
  mapSize?: SettingChoice;
  mapType?: MapType | 'random';
  draftCards?: SettingChoice;
  prebuilt?: string;
  /** Skill trees: the trees besides Knowledge, as set on the start menu */
  trees?: SkillTreeSetup[];
  /** a custom content set from the editor (its content and rules) */
  custom?: CustomSet;
  /** a painted map from the version editor */
  map?: PaintedMap;
  /** real time: drafts (orders as they stand) and the turn clock */
  drafts?: Map<number, Orders>;
  timer?: ReturnType<typeof setTimeout>;
  endsAt?: number;
  mechanics?: Partial<Record<keyof Mechanics, ToggleChoice>>;
  state: GameState | null;
  pending: Map<number, Orders>;
}

const rooms = new Map<string, Room>();
const sockets = new Map<WebSocket, { room: string; seat: number }>();

function saveRoom(r: Room) {
  try {
    if (!existsSync(SAVES)) mkdirSync(SAVES, { recursive: true });
    const { timer: _t, drafts: _d, endsAt: _e, ...keep } = r;
    writeFileSync(join(SAVES, `${r.code}.json`), JSON.stringify({ ...keep, pending: [...r.pending.entries()] }));
  } catch (e) { console.warn('save failed', e); }
}
function loadRooms() {
  if (!existsSync(SAVES)) return;
  for (const f of readdirSync(SAVES)) {
    if (!f.endsWith('.json')) continue;
    try {
      const raw = JSON.parse(readFileSync(join(SAVES, f), 'utf8'));
      if (raw.state && raw.state.version !== STATE_VERSION) continue; // older rules
      if (raw.state) restoreSchoolPrerequisites(raw.state);
      rooms.set(raw.code, { ...raw, pending: new Map(raw.pending) });
    } catch { /* skip broken save */ }
  }
  console.log(`loaded ${rooms.size} saved rooms`);
}

function newCode(): string {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c = '';
  do { c = Array.from(randomBytes(5), b => A[b % A.length]).join(''); } while (rooms.has(c));
  return c;
}

function send(ws: WebSocket, msg: unknown) { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg)); }

function socketsOf(room: Room) { return [...sockets].filter(([, s]) => s.room === room.code); }

function broadcastLobby(room: Room) {
  for (const [ws, s] of socketsOf(room)) {
    send(ws, { t: 'lobby', code: room.code, you: s.seat, token: room.seats[s.seat].token, seats: room.seats.map(x => ({ name: x.name, isAI: x.isAI, taken: !!x.token })) });
  }
}

function sendViews(room: Room) {
  if (!room.state) return;
  if (realtimeOn(room.state) && !room.timer && room.state.winner === null) schedule(room);
  for (const [ws, s] of socketsOf(room)) send(ws, { t: 'view', view: viewFor(room.state, s.seat), clock: clockOf(room) });
}

// ---------------------------------------------------------------- real time: the server keeps the clock
function clockOf(room: Room): { ms: number; tick: number } | undefined {
  if (!room.state || !realtimeOn(room.state) || room.endsAt === undefined) return undefined;
  return { ms: Math.max(0, room.endsAt - Date.now()), tick: room.state.settings.tickSeconds ?? 10 };
}
function schedule(room: Room) {
  if (room.timer) clearTimeout(room.timer);
  room.timer = undefined;
  if (!room.state || !realtimeOn(room.state) || room.state.winner !== null) return;
  const ms = (room.state.settings.tickSeconds ?? 10) * 1000;
  room.endsAt = Date.now() + ms;
  room.timer = setTimeout(() => { room.timer = undefined; resolveNow(room); }, ms);
}
/** Resolve the turn with what everyone has: submitted orders, else the latest drafts, else holding. */
function resolveNow(room: Room) {
  const st = room.state;
  if (!st || st.winner !== null) return;
  const orders = humansAlive(room).map(h => room.pending.get(h) ?? room.drafts?.get(h)).filter((o): o is Orders => !!o);
  playTurn(st, orders, decideOrders);
  room.pending.clear(); room.drafts?.clear();
  while (st.winner === null && humansAlive(room).length === 0) resolveTurn(st, st.players.filter(p => p.alive).map(p => decideOrders(st, p.id)));
  saveRoom(room);
  schedule(room);
  sendViews(room);
}
function cleanCasts(casts: Orders['casts']): Orders['casts'] {
  return Array.isArray(casts) ? casts.slice(0, 8).filter(c => c && typeof c.spell === 'string' && (c.tile === undefined || Number.isInteger(c.tile))).map(c => ({ spell: c.spell, ...(c.tile !== undefined ? { tile: c.tile } : {}) })) : undefined;
}
function cleanOrders(seat: number, o: Orders): Orders {
  return { player: seat, units: Array.isArray(o.units) ? o.units : [], cities: Array.isArray(o.cities) ? o.cities : [], ponder: typeof o.ponder === 'string' ? o.ponder : undefined, diplomacy: cleanDiplomacy(o.diplomacy),
    research: typeof o.research === 'string' ? o.research : undefined,
    policy: typeof o.policy === 'string' ? o.policy : undefined,
    governors: Array.isArray(o.governors) ? o.governors.slice(0, 16).filter(g => g && typeof g === 'object').map(g => ({
      ...(typeof g.appoint === 'string' ? { appoint: g.appoint } : {}), ...(typeof g.promote === 'string' ? { promote: g.promote } : {}),
      ...(g.assign && typeof g.assign.id === 'string' && Number.isInteger(g.assign.city) ? { assign: { id: g.assign.id, city: g.assign.city } } : {}),
    })) : undefined,
    religion: o.religion && typeof o.religion === 'object' ? {
      ...(typeof o.religion.pantheon === 'string' ? { pantheon: o.religion.pantheon } : {}), ...(typeof o.religion.found === 'string' ? { found: o.religion.found } : {}),
      ...(Array.isArray(o.religion.buy) ? { buy: o.religion.buy.slice(0, 8).filter(b => b && (b.unit === 'missionary' || b.unit === 'apostle') && Number.isInteger(b.city)).map(b => ({ unit: b.unit, city: b.city })) } : {}),
    } : undefined,
    envoys: Array.isArray(o.envoys) ? o.envoys.slice(0, 16).filter(n => Number.isInteger(n)) : undefined,
    civics: Array.isArray(o.civics) ? o.civics.slice(0, 16).filter(c => c && typeof c.id === 'string' && (c.choice === 0 || c.choice === 1)).map(c => ({ id: c.id, choice: c.choice })) : undefined,
    government: o.government && typeof o.government === 'object' ? { id: typeof o.government.id === 'string' ? o.government.id : undefined, cards: Array.isArray(o.government.cards) ? o.government.cards.filter((c: unknown) => typeof c === 'string').slice(0, 16) : undefined } : undefined,
    lanes: o.lanes && typeof o.lanes === 'object' ? Object.fromEntries(TREE_DEFS.map(t => t.id).filter(l => o.lanes![l] && typeof o.lanes![l] === 'object').map(l => [l, {
      ...(typeof o.lanes![l]!.ponder === 'string' ? { ponder: o.lanes![l]!.ponder } : {}),
      ...(typeof o.lanes![l]!.research === 'string' ? { research: o.lanes![l]!.research } : {}),
    }])) : undefined,
    casts: cleanCasts(o.casts),
    marry: Array.isArray(o.marry) ? o.marry.slice(0, 4).filter(m => m && Number.isInteger(m.person) && Number.isInteger(m.pick)).map(m => ({ person: m.person, pick: m.pick })) : undefined };
}

function maybeStart(room: Room) {
  if (room.state) return;
  if (room.seats.some(s => !s.isAI && !s.token)) { broadcastLobby(room); return; }
  room.state = createGame({ seed: room.seed, map: room.map, shape: room.shape, shapes: room.shapes, tree: room.tree, food: room.food, tick: room.tick, victory: room.victory, monsters: room.monsters, expansion: room.expansion, rules: room.rules, seasons: room.seasons, mapSize: room.mapSize, mapType: room.mapType, draftCards: room.draftCards, prebuilt: room.prebuilt, trees: room.trees, mechanics: room.mechanics, custom: room.custom, players: room.seats.map(s => ({ name: s.name, isAI: s.isAI })) });
  // turn by turn: AIs ahead of the first human take their turns now
  if (sequentialOn(room.state) && room.state.players[activePlayer(room.state)].isAI) playTurn(room.state, [], decideOrders);
  saveRoom(room);
  sendViews(room);
}

function humansAlive(room: Room): number[] {
  return room.state ? room.state.players.filter(p => p.alive && !p.isAI).map(p => p.id) : [];
}

function tryResolve(room: Room) {
  const st = room.state!;
  const missing = humansAlive(room).filter(h => awaiting(st).includes(h) && !room.pending.has(h));
  if (missing.length) {
    const names = missing.map(m => st.players[m].name);
    for (const [ws, s] of socketsOf(room)) if (room.pending.has(s.seat)) send(ws, { t: 'waiting', waitingFor: names });
    return;
  }
  if (realtimeOn(st)) return resolveNow(room); // everyone ended early: don't wait for the clock
  playTurn(st, [...room.pending.values()], decideOrders);
  room.pending.clear();
  // if no humans remain, let the AIs finish the game
  while (st.winner === null && humansAlive(room).length === 0) resolveTurn(st, st.players.filter(p => p.alive).map(p => decideOrders(st, p.id)));
  saveRoom(room);
  sendViews(room);
}

function onMessage(ws: WebSocket, raw: string) {
  let msg: Record<string, unknown>;
  try { msg = JSON.parse(raw); } catch { return; }
  const t = msg.t;
  if (t === 'create') {
    const players = (Array.isArray(msg.players) ? msg.players : []).slice(0, 6) as { name?: string; isAI?: boolean }[];
    if (players.length < 2) return send(ws, { t: 'error', message: 'A match needs at least two players.' });
    const room: Room = {
      code: newCode(), seed: Number(msg.seed) >>> 0 || Math.floor(Math.random() * 2 ** 31),
      shape: GRID_SHAPES.includes(msg.shape as GridShape) ? (msg.shape as GridShape) : undefined,
      shapes: Array.isArray(msg.shapes) ? GRID_SHAPES.filter(s => (msg.shapes as unknown[]).includes(s)) : undefined,
      tree: { depth: choiceOf((msg.tree as Record<string, unknown> | undefined)?.depth), breadth: choiceOf((msg.tree as Record<string, unknown> | undefined)?.breadth) },
      food: choiceOf(msg.food),
      tick: choiceOf(msg.tick),
      seasons: choiceOf(msg.seasons),
      mapSize: choiceOf(msg.mapSize),
      mapType: msg.mapType === 'random' || MAP_TYPES.includes(msg.mapType as MapType) ? (msg.mapType as MapType | 'random') : undefined,
      draftCards: choiceOf(msg.draftCards),
      prebuilt: [...SKILL_CHOICES(), 'random', 'any'].includes(String(msg.prebuilt)) ? String(msg.prebuilt) : undefined,
      trees: cleanTreeSetups(msg.trees),
      custom: customOf(msg.custom), map: parseMap(msg.map),
      monsters: Object.fromEntries((['density', 'strength'] as const).map(k => [k, choiceOf((msg.monsters as Record<string, unknown> | undefined)?.[k])]).filter(([, v]) => v !== undefined)),
      expansion: Object.fromEntries((Object.keys(DEFAULT_EXPANSION) as (keyof ExpansionSettings)[]).map(k => [k, choiceOf((msg.expansion as Record<string, unknown> | undefined)?.[k])]).filter(([, v]) => v !== undefined)),
      rules: Object.fromEntries(RULE_KEYS.map(k => [k, choiceOf((msg.rules as Record<string, unknown> | undefined)?.[k])]).filter(([, v]) => v !== undefined)),
      victory: Object.fromEntries((Object.keys(DEFAULT_VICTORY) as (keyof VictorySettings)[]).map(k => [k, choiceOf((msg.victory as Record<string, unknown> | undefined)?.[k])]).filter(([, v]) => v !== undefined)),
      mechanics: Object.fromEntries(MECHANIC_IDS.filter(id => isToggle((msg.mechanics as Record<string, unknown> | undefined)?.[id])).map(id => [id, (msg.mechanics as Record<string, ToggleChoice>)[id]])),
      seats: players.map((p, i) => ({ name: String(p.name || PLAYER_NAMES[i]).slice(0, 16), isAI: !!p.isAI, token: null })),
      state: null, pending: new Map(),
    };
    if (!room.seats.some(s => !s.isAI)) room.seats[0].isAI = false;
    const seat = room.seats.findIndex(s => !s.isAI);
    room.seats[seat].token = randomBytes(12).toString('hex');
    rooms.set(room.code, room);
    sockets.set(ws, { room: room.code, seat });
    return maybeStart(room);
  }
  if (t === 'join') {
    const room = rooms.get(String(msg.code ?? '').toUpperCase());
    if (!room) return send(ws, { t: 'error', message: 'No match with that code.' });
    if (room.state) return send(ws, { t: 'error', message: 'That match has already started.' });
    const seat = room.seats.findIndex(s => !s.isAI && !s.token);
    if (seat < 0) return send(ws, { t: 'error', message: 'That match is full.' });
    room.seats[seat].token = randomBytes(12).toString('hex');
    if (msg.name) room.seats[seat].name = String(msg.name).slice(0, 16);
    sockets.set(ws, { room: room.code, seat });
    return maybeStart(room);
  }
  if (t === 'rejoin') {
    const room = rooms.get(String(msg.code ?? '').toUpperCase());
    const seat = room ? room.seats.findIndex(s => s.token && s.token === msg.token) : -1;
    if (!room || seat < 0) return send(ws, { t: 'error', message: 'Could not rejoin that match.' });
    sockets.set(ws, { room: room.code, seat });
    if (!room.state) return broadcastLobby(room);
    return send(ws, { t: 'view', view: viewFor(room.state, seat) });
  }
  if (t === 'orders') {
    const s = sockets.get(ws);
    const room = s && rooms.get(s.room);
    if (!s || !room?.state || room.state.winner !== null) return;
    const o = msg.orders as Orders;
    if (!o || typeof o !== 'object') return;
    if (!awaiting(room.state).includes(s.seat)) return; // turn by turn: not your turn
    room.pending.set(s.seat, cleanOrders(s.seat, o));
    return tryResolve(room);
  }
  if (t === 'move') {
    // Moves at once (turn by turn): the active player's move orders, carried out right away
    const s = sockets.get(ws);
    const room = s && rooms.get(s.room);
    if (!s || !room?.state || room.state.winner !== null) return;
    const o = msg.orders as Orders;
    if (!o || typeof o !== 'object' || !Array.isArray(o.units)) return;
    if (!awaiting(room.state).includes(s.seat) || room.pending.has(s.seat)) return;
    // a move, (a settler with moves left) founding a city, or (Ranged attacks) a shot
    const units = o.units.slice(0, 500).filter(u => u && Number.isInteger(u.unit) && (Array.isArray(u.path) || u.found === true || Number.isInteger(u.shoot)))
      .map(u => u.found === true ? { unit: u.unit, found: true, ...(typeof u.name === 'string' ? { name: u.name.slice(0, 100) } : {}) } : Number.isInteger(u.shoot) ? { unit: u.unit, shoot: u.shoot } : { unit: u.unit, path: u.path!.slice(0, 200).filter(x => Number.isInteger(x)) });
    // Gold: a tile bought for a city, and (Ranged attacks) a walled city's shot, also at once
    const cities = (Array.isArray(o.cities) ? o.cities : []).slice(0, 50).filter(c => c && Number.isInteger(c.city) && (Number.isInteger(c.buyTile) || Number.isInteger(c.shoot)))
      .map(c => Number.isInteger(c.shoot) ? { city: c.city, shoot: c.shoot } : { city: c.city, buyTile: c.buyTile });
    if (!moveNow(room.state, { player: s.seat, units, cities, casts: cleanCasts(o.casts) })) return;
    saveRoom(room);
    return sendViews(room);
  }
  if (t === 'draft') {
    // real time: orders as they stand, used if the clock runs out before the player ends the turn
    const s = sockets.get(ws);
    const room = s && rooms.get(s.room);
    if (!s || !room?.state || !realtimeOn(room.state)) return;
    const o = msg.orders as Orders;
    if (!o || typeof o !== 'object') return;
    (room.drafts ??= new Map()).set(s.seat, cleanOrders(s.seat, o));
  }
}

// ---------------------------------------------------------------- http (static client)
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
};
const http = createServer((req, res) => {
  if (!existsSync(DIST)) { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('Black Swan server is running. Build the client with "npm run build" to serve it here.'); return; }
  const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
  let file = normalize(join(DIST, url));
  if (!file.startsWith(DIST)) { res.writeHead(403); res.end(); return; }
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
});

const wss = new WebSocketServer({ server: http });
wss.on('connection', ws => {
  ws.on('message', d => onMessage(ws, String(d)));
  ws.on('close', () => sockets.delete(ws));
});

loadRooms();
http.listen(PORT, () => console.log(`Black Swan server on http://localhost:${PORT} (ws on the same port)`));
