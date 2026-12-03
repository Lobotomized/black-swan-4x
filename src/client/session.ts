// Sessions connect the UI to a game: locally (single player / hotseat) or through the server.
import { decideOrders } from '../ai/ai';
import { resolveTurn } from '../core/engine';
import type { GameState, Orders } from '../core/types';
import { STATE_VERSION } from '../core/types';
import { viewFor, type PlayerView } from '../core/view';
import { createGame, type NewGameOptions } from '../gen/game';

export type SessionEvent =
  | { type: 'view'; view: PlayerView }
  | { type: 'handoff'; seat: number; name: string; color: string }
  | { type: 'waiting'; waitingFor: string[] }
  | { type: 'lobby'; code: string; seats: { name: string; isAI: boolean; taken: boolean }[]; you: number }
  | { type: 'error'; message: string };

export interface Session {
  readonly kind: 'local' | 'remote';
  submit(orders: Orders): void;
  subscribe(fn: (e: SessionEvent) => void): void;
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

  constructor(opts: NewGameOptions | { resume: GameState }) {
    this.state = 'resume' in opts ? opts.resume : createGame(opts);
    this.seat = this.humans()[0] ?? 0;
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
    } else this.emit({ type: 'view', view: viewFor(this.state, hs[0] ?? this.lastHuman()) });
  }

  private lastHuman(): number {
    const h = this.state.players.filter(p => !p.isAI);
    return h.length ? h[0].id : 0;
  }

  /** Called by the UI after a handoff screen is dismissed. */
  reveal() { this.emit({ type: 'view', view: viewFor(this.state, this.seat) }); }

  submit(orders: Orders) {
    this.pending.set(orders.player, orders);
    const hs = this.humans();
    const next = hs.find(h => !this.pending.has(h));
    if (next !== undefined) {
      this.seat = next;
      const p = this.state.players[next];
      this.emit({ type: 'handoff', seat: next, name: p.name, color: p.color });
      return;
    }
    this.resolve();
  }

  private resolve() {
    const all: Orders[] = [...this.pending.values()];
    for (const p of this.state.players) if (p.alive && p.isAI) all.push(decideOrders(this.state, p.id));
    resolveTurn(this.state, all);
    this.pending.clear();
    this.save();
    const hs = this.humans();
    if (this.state.winner !== null) LocalSession.clearSave();
    if (!hs.length) { this.emit({ type: 'view', view: viewFor(this.state, this.lastHuman()) }); return; }
    this.seat = hs[0];
    if (hs.length > 1) {
      const p = this.state.players[this.seat];
      this.emit({ type: 'handoff', seat: this.seat, name: p.name, color: p.color });
    } else this.emit({ type: 'view', view: viewFor(this.state, this.seat) });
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
      if (msg.t === 'view') e = { type: 'view', view: msg.view };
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
  close() { this.ws.close(); }
}
