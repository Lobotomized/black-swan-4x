import type { Grid } from '../core/grid';
import type { GameEvent } from '../core/types';
import type { PlayerView, ViewCity, ViewFace, ViewUnit } from '../core/view';

const battles = new Map<number, GameEvent>();
const watches = new Map<number, Map<number, Set<number>>>();
export function clearFieldNotes() { battles.clear(); watches.clear(); }
export const lastBattle = (seat: number) => battles.get(seat);
export const isWaiting = (seat: number, id: number) => watches.get(seat)?.has(id) ?? false;
export function wakeUnit(seat: number, id: number) { watches.get(seat)?.delete(id); }
function threats(v: PlayerView, g: Grid, u: ViewUnit) {
  const inSight = new Set(g.within(u.tile, u.sightRadius ?? 1));
  return new Set(v.units.filter(x => !x.mine && v.visible[x.tile] && (v.players[x.owner]?.truceUntil ?? 0) <= v.turn
    && inSight.has(x.tile)).map(x => x.id));
}
export function waitUnit(v: PlayerView, g: Grid, u: ViewUnit) {
  const list = watches.get(v.me) ?? new Map<number, Set<number>>();
  list.set(u.id, threats(v, g, u)); watches.set(v.me, list);
}
export function updateFieldNotes(v: PlayerView, g: Grid): number[] {
  for (const e of v.events) {
    if ((e.kind === 'combat' || e.kind === 'siege') && e.tile !== undefined && (e.players.includes(v.me) || v.terrain[e.tile])) battles.set(v.me, e);
  }
  const woke: number[] = [];
  const list = watches.get(v.me);
  if (list) for (const [id, old] of list) {
    const u = v.units.find(x => x.mine && x.id === id);
    if (!u) { list.delete(id); continue; }
    const nearby = threats(v, g, u);
    if ([...nearby].some(x => !old.has(x))) { list.delete(id); woke.push(id); }
    else list.set(id, nearby);
  }
  return woke;
}
function rolled(face: unknown, total: unknown) {
  if (typeof face !== 'number' || typeof total !== 'number') return '';
  const delta = total - face;
  return delta ? `${face} ${delta > 0 ? '+' : '-'} ${Math.abs(delta)} = ${total}` : String(face);
}
export function battleMath(e: GameEvent, strength: boolean) {
  const d = e.data;
  if (!d || strength) return '';
  const a = rolled(d.faceA, d.ra), b = rolled(d.faceB, d.rb);
  if (!a || !b) return '';
  if (d.mode === 'ambush') return `Ambush ${b} vs defense ${a}`;
  if (d.mode === 'clash') return `Clashing attacks: ${a} vs ${b}`;
  return `Attack ${a} vs defense ${b}${d.ra === d.rb && (d.mode === 'assault' || e.kind === 'siege') ? '. Defender wins ties.' : ''}`;
}
export function battleSummary(e: GameEvent) {
  const result = e.text.split(/(?:\. |; )/).filter(Boolean).pop()?.replace(/\.$/, '');
  if (result && result !== e.text.replace(/\.$/, '') && result.length <= 38) return result;
  return e.kind === 'siege' ? 'siege report' : 'combat report';
}
function faces(die: (ViewFace | null)[]) {
  return die.some(Boolean) ? die.map(f => f?.value ?? '?').join(', ') : 'unknown';
}
/** A kind's ranged die as this unit rolls it now (Blessing by the angels raises its faces). */
export function blessedShot(shot: (ViewFace | null)[], unit?: Pick<ViewUnit, 'wards'>): (ViewFace | null)[] {
  const up = (unit?.wards ?? []).reduce((s, w) => s + (w.die ? 0 : w.amount), 0);
  return up ? shot.map(f => f && { ...f, value: Math.max(0, f.value + up) }) : shot;
}
export function attackPreview(v: PlayerView, actor: ViewUnit | ViewCity, tile: number, shot: boolean) {
  const defender = v.units.find(x => !x.mine && x.tile === tile && x.carriedBy === undefined);
  const city = v.cities.find(c => !c.mine && c.tile === tile);
  if (!defender && !city) return '';
  const u = 'type' in actor ? actor : undefined, type = u && v.unitTypes[u.type];
  const die = 'type' in actor ? (shot && type?.shot ? blessedShot(type.shot, actor) : actor.attack) : actor.defense;
  const defense = v.visible[tile] ? defender?.defense ?? city?.defense ?? [] : [];
  const notes = [city && u?.breach && (!shot || !defender) ? `Breach +${u.breach}` : '', ...(type?.bonuses ?? []),
    defender?.fortified ? `Defender fortified (${defender.fortified} turns)` : '',
    city && !defender && u?.domain === 'water' && !shot && city.coastalDefense ? `Coastal defense +${city.coastalDefense}` : ''].filter(Boolean);
  return [`${shot ? 'Shot' : 'Attack'} die: ${faces(die)}`, `Defense die: ${faces(defense)}`, ...notes,
    v.mechanics.civCombat ? 'Damage uses strength, not the higher face.' : 'Effects can change the final rolls.'].join('\n');
}
