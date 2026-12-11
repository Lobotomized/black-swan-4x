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

export function drawBattleDie(ctx: CanvasRenderingContext2D, x: number, y: number, badge: Badge, age: number, showTotal: boolean) {
  const spin = Math.max(0, 1 - age / 650);
  ctx.save();
  ctx.translate(x, y - 8 * Math.sin(spin * Math.PI));
  ctx.scale(1.25, 1.25);
  ctx.rotate(spin * Math.sin(spin * 13) * 0.45);
  ctx.globalAlpha = Math.min(1, (DICE_MS - age) / 200);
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
