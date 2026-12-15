import type { GameEvent } from '../core/types';
import type { PlayerView } from '../core/view';

// Logs can overlap between views or be replaced within a turn. Count occurrences
// so a second identical hit is animated without replaying the first one.
export function freshMapEvents(before: GameEvent[], after: GameEvent[]) {
  const counts = new Map<string, number>();
  const onMap = (e: GameEvent) => e.kind === 'combat' || e.kind === 'siege' || e.kind === 'city';
  const key = (e: GameEvent) => JSON.stringify([e.turn, e.step, e.kind, e.tile, e.text, e.data]);
  for (const e of before.filter(onMap)) {
    const k = key(e);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return after.filter(onMap).filter(e => {
    const k = key(e), remaining = counts.get(k) ?? 0;
    if (!remaining) return true;
    counts.set(k, remaining - 1);
    return false;
  });
}

interface Badge { tile: number; face: number; total: number; role: string }
export interface BattleDice { sides: [Badge, Badge]; start: number }
export const DICE_MS = 2400;

export function battleBadges(e: GameEvent, v: PlayerView, prev?: PlayerView): BattleDice['sides'] | undefined {
  const d = e.data, tile = e.tile;
  const witnessed = tile !== undefined && (v.visible[tile] || (e.players.includes(v.me) && prev?.me === v.me && prev.visible[tile]));
  if (!d || tile === undefined || !witnessed || typeof d.faceA !== 'number' || typeof d.faceB !== 'number'
    || typeof d.ra !== 'number' || typeof d.rb !== 'number') return;
  const unitTile = (id: unknown) => v.units.find(u => u.id === id)?.tile ?? prev?.units.find(u => u.id === id)?.tile;
  const anchor = (t?: number) => t !== undefined && v.visible[t] ? t : tile;
  return [
    { tile: anchor(d.fromCity !== undefined ? v.cities.find(c => c.id === d.fromCity)?.tile : unitTile(d.a)),
      face: d.faceA, total: d.ra, role: d.mode === 'ambush' ? 'DEF' : 'ATK' },
    { tile: anchor(unitTile(d.b)), face: d.faceB, total: d.rb, role: d.mode === 'clash' || d.mode === 'ambush' ? 'ATK' : 'DEF' },
  ];
}

/** Animations On: the die is thrown in from its own side, bounces twice and settles; then the higher roll swells and the lower dims. */
export interface DieThrow { from: -1 | 1; won: boolean }
const THROW_MS = 650;

export function drawBattleDie(ctx: CanvasRenderingContext2D, x: number, y: number, badge: Badge, age: number, showTotal: boolean, thrown?: DieThrow) {
  const spin = Math.max(0, 1 - age / 650);
  ctx.save();
  if (thrown) {
    const t = Math.min(1, age / THROW_MS);
    // three arcs, each lower than the last: in from the side, then two bounces
    const arcs = [[0, 0.5, 26], [0.5, 0.8, 9], [0.8, 1, 3]] as const;
    const arc = arcs.find(([a, b]) => t >= a && t < b);
    const hop = arc ? Math.sin(Math.PI * ((t - arc[0]) / (arc[1] - arc[0]))) * arc[2] : 0;
    const slide = (1 - (1 - t) ** 2) - 1; // from -1 (off to the side) to 0
    const land = arcs.slice(1).map(([a]) => Math.abs(t - a)).reduce((m, d) => Math.min(m, d), 1);
    const squash = land < 0.05 ? (0.05 - land) * 3 : 0; // a short squash where it hits the table
    const settled = Math.max(0, age - THROW_MS);
    const swell = thrown.won ? 1 + 0.14 * Math.sin(Math.min(1, settled / 320) * Math.PI) : 1;
    ctx.translate(x + slide * 46 * thrown.from, y - hop);
    ctx.scale(1.25 * swell * (1 + squash), 1.25 * swell * (1 - squash));
    ctx.rotate((1 - t) ** 2 * Math.PI * 3 * -thrown.from);
    ctx.globalAlpha = Math.min(1, (DICE_MS - age) / 200, age / 80) * (!thrown.won && settled > 320 ? 0.72 : 1);
    if (thrown.won && settled > 0 && settled < 700) {
      ctx.beginPath(); ctx.roundRect(-21, -19, 42, 38, 7);
      ctx.strokeStyle = badge.role === 'ATK' ? '#883b27' : '#305471'; ctx.lineWidth = 1.5;
      ctx.globalAlpha *= 1 - settled / 700; ctx.stroke(); ctx.globalAlpha = Math.min(1, (DICE_MS - age) / 200);
    }
  } else {
    ctx.translate(x, y - 8 * Math.sin(spin * Math.PI));
    ctx.scale(1.25, 1.25);
    ctx.rotate(spin * Math.sin(spin * 13) * 0.45);
    ctx.globalAlpha = Math.min(1, (DICE_MS - age) / 200);
  }
  ctx.fillStyle = '#fff6df';
  ctx.strokeStyle = badge.role === 'ATK' ? '#883b27' : '#305471';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(-18, -16, 36, 32, 5); ctx.fill(); ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = ctx.strokeStyle;
  ctx.font = 'bold 9px sans-serif'; ctx.fillText(badge.role, 0, -9);
  ctx.font = 'bold 16px Georgia, serif';
  const rollingFaces = ['\u2680', '\u2683', '\u2681', '\u2684', '\u2682', '\u2685'];
  ctx.fillText(spin ? rollingFaces[Math.floor(age / 50) % rollingFaces.length] : String(badge.face), 0, 5, 31);
  if (!spin && showTotal && badge.total !== badge.face) {
    ctx.fillStyle = '#302923'; ctx.fillRect(-18, 16, 36, 12);
    ctx.fillStyle = '#fff6df'; ctx.font = 'bold 10px sans-serif';
    ctx.fillText(`= ${badge.total}`, 0, 22, 34);
  }
  ctx.restore();
}
