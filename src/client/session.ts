// Sessions connect the UI to a game: locally (single player / hotseat) or through the server.
import { decideOrders } from '../ai/ai';
import { activePlayer, awaiting, moveNow, playTurn, realtimeOn, sequentialOn } from '../core/engine';
import type { GameState, Orders } from '../core/types';
import { STATE_VERSION } from '../core/types';
import { viewFor, type PlayerView } from '../core/view';
import { createGame, type NewGameOptions } from '../gen/game';
import { restoreSchoolPrerequisites } from '../core/mech/schoolTrees';

export type SessionEvent =
  | { type: 'view'; view: PlayerView; /** real time: ms until the turn resolves, and the interval */ clock?: { ms: number; tick: number } }
  | { type: 'handoff'; seat: number; name: string; color: string }
  | { type: 'waiting'; waitingFor: string[] }
  | { type: 'lobby'; code: string; seats: { name: string; isAI: boolean; taken: boolean }[]; you: number }
  | { type: 'error'; message: string };

export interface Session {
  readonly kind: 'local' | 'remote';
  submit(orders: Orders): void;
  subscribe(fn: (e: SessionEvent) => void): void;
  /** Moves at once (turn by turn): carry out these move orders now, without ending the turn */
  move?(orders: Orders): void;
  /** real time: the orders as they stand right now (used if the clock runs out before End turn) */
  draft?(orders: Orders): void;
  /** local only: let AIs play out the rest of the game (after the humans are gone) */
  autoplay?(): void;
  close?(): void;
}

const SAVE_KEY = 'blackswan.save';

export class LocalSession implements Session {
  readonly kind = 'local';
  private state: GameState;
  private listeners: ((e: SessionEvent) => void)[] = [];
  private pending = new Map<number, Orders>();
  private seat = 0;
  /** real time: the shown player's orders as they stand, and the turn clock */
  private drafts = new Map<number, Orders>();
  private timer?: ReturnType<typeof setTimeout>;
  private endsAt = 0;

  /** a try-out from the version editor: never saved, so it leaves the saved match alone */
  private readonly trial: boolean;

  constructor(opts: NewGameOptions | { resume: GameState; trial?: boolean }) {
    this.trial = 'trial' in opts && !!opts.trial;
    this.state = 'resume' in opts ? opts.resume : createGame(opts);
    if ('resume' in opts) restoreSchoolPrerequisites(this.state);
    // turn by turn: if an AI moves first, let it (and any AI after it) play before the first human
    if (sequentialOn(this.state) && this.state.players[activePlayer(this.state)].isAI && this.humans().length) playTurn(this.state, [], decideOrders);
    this.seat = this.nextHuman() ?? this.humans()[0] ?? 0;
  }

  /** The human whose orders the game waits for next (turn by turn: the active one). */
  private nextHuman(): number | undefined {
    const hs = this.humans();
    return awaiting(this.state).find(h => hs.includes(h) && !this.pending.has(h));
  }

  static saved(): GameState | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      const st = raw ? (JSON.parse(raw) as GameState) : null;
      return st && st.version === STATE_VERSION ? st : null; // saves from an older version of the rules can't be resumed
    } catch { return null; }
  }
  static clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ } }

  private save() {
    if (this.trial) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.state)); } catch { /* storage full or unavailable */ }
  }

  private humans(): number[] {
    return this.state.players.filter(p => !p.isAI && p.alive).map(p => p.id);
  }

  subscribe(fn: (e: SessionEvent) => void) {
    this.listeners.push(fn);
    queueMicrotask(() => this.emitStart());
  }

  private emit(e: SessionEvent) { for (const l of this.listeners) l(e); }

  private emitStart() {
    const hs = this.humans();
    if (hs.length > 1) {
      const p = this.state.players[this.seat];
      this.emit({ type: 'handoff', seat: this.seat, name: p.name, color: p.color });
    } else this.emitView(hs[0] ?? this.lastHuman());
  }

  private lastHuman(): number {
    const h = this.state.players.filter(p => !p.isAI);
    return h.length ? h[0].id : 0;
  }

  /** Called by the UI after a handoff screen is dismissed. */
  reveal() { this.emitView(this.seat); }

  private emitView(seat: number) {
    if (realtimeOn(this.state) && this.state.winner === null && !this.timer) this.schedule();
    this.emit({ type: 'view', view: viewFor(this.state, seat), clock: this.clock() });
  }
  private clock() {
    return realtimeOn(this.state) && this.state.winner === null ? { ms: Math.max(0, this.endsAt - Date.now()), tick: this.state.settings.tickSeconds ?? 10 } : undefined;
  }
  private schedule() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    if (!realtimeOn(this.state) || this.state.winner !== null || !this.humans().length) return;
    const ms = (this.state.settings.tickSeconds ?? 10) * 1000;
    this.endsAt = Date.now() + ms;
    this.timer = setTimeout(() => { this.timer = undefined; this.resolve(); }, ms);
  }
  draft(orders: Orders) { this.drafts.set(orders.player, orders); }
  move(orders: Orders) {
    if (this.pending.has(orders.player) || !moveNow(this.state, orders)) return;
    this.save();
    this.emitView(orders.player);
  }
  close() { if (this.timer) clearTimeout(this.timer); this.timer = undefined; }

  submit(orders: Orders) {
    this.pending.set(orders.player, orders);
    const next = this.nextHuman();
    if (next !== undefined) {
      this.seat = next;
      const p = this.state.players[next];
      this.emit({ type: 'handoff', seat: next, name: p.name, color: p.color });
      return;
    }
    this.resolve();
  }

  private resolve() {
    const orders = [...this.pending.values()];
    // real time: whoever hasn't ended their turn plays the orders they have so far
    if (realtimeOn(this.state)) for (const [pid, d] of this.drafts) if (!this.pending.has(pid)) orders.push(d);
    playTurn(this.state, orders, decideOrders);
    this.pending.clear(); this.drafts.clear();
    if (realtimeOn(this.state)) this.schedule();
    this.save();
    const hs = this.humans();
    if (this.state.winner !== null && !this.trial) LocalSession.clearSave();
    if (!hs.length) { this.emit({ type: 'view', view: viewFor(this.state, this.lastHuman()) }); return; }
    if (realtimeOn(this.state)) {
      // real time: no handoff while the clock runs; whoever holds the device keeps playing
      if (!hs.includes(this.seat)) this.seat = hs[0];
      this.emitView(this.seat);
      return;
    }
    this.seat = this.nextHuman() ?? hs[0];
    if (hs.length > 1) {
      const p = this.state.players[this.seat];
      this.emit({ type: 'handoff', seat: this.seat, name: p.name, color: p.color });
    } else this.emitView(this.seat);
  }

  autoplay() {
    if (this.state.winner !== null) return;
    const step = () => {
      if (this.state.winner !== null || this.humans().length) return;
      this.resolve();
      setTimeout(step, 120);
    };
    step();
  }
}

/** Online play through the Node server (see src/server). */
export class RemoteSession implements Session {
  readonly kind = 'remote';
  private ws: WebSocket;
  private listeners: ((e: SessionEvent) => void)[] = [];
  private queue: SessionEvent[] = [];

  constructor(url: string, hello: Record<string, unknown>) {
    this.ws = new WebSocket(url);
    this.ws.onopen = () => this.ws.send(JSON.stringify(hello));
    this.ws.onmessage = ev => {
      const msg = JSON.parse(String(ev.data));
      let e: SessionEvent | null = null;
      if (msg.t === 'view') e = { type: 'view', view: msg.view, clock: msg.clock };
      else if (msg.t === 'waiting') e = { type: 'waiting', waitingFor: msg.waitingFor };
      else if (msg.t === 'lobby') {
        e = { type: 'lobby', code: msg.code, seats: msg.seats, you: msg.you };
        try { localStorage.setItem('blackswan.remote', JSON.stringify({ url, code: msg.code, token: msg.token, seat: msg.you })); } catch { /* ignore */ }
      } else if (msg.t === 'error') e = { type: 'error', message: msg.message };
      if (!e) return;
      if (this.listeners.length) for (const l of this.listeners) l(e); else this.queue.push(e);
    };
    this.ws.onclose = () => { for (const l of this.listeners) l({ type: 'error', message: 'Disconnected from the server.' }); };
  }

  subscribe(fn: (e: SessionEvent) => void) {
    this.listeners.push(fn);
    for (const e of this.queue.splice(0)) fn(e);
  }
  submit(orders: Orders) { this.ws.send(JSON.stringify({ t: 'orders', orders })); }
  move(orders: Orders) { this.ws.send(JSON.stringify({ t: 'move', orders })); }
  private lastDraft = '';
  draft(orders: Orders) {
    const j = JSON.stringify(orders);
    if (j === this.lastDraft || this.ws.readyState !== WebSocket.OPEN) return;
    this.lastDraft = j;
    this.ws.send(JSON.stringify({ t: 'draft', orders }));
  }
  close() { this.ws.close(); }
}
