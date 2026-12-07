// The client: telling a realm that one of its cities was taken. Not a mechanic: it works the same with every option
// (taken cities changing hands or razed, loyalty, a fallen capital, any turn order), because it only compares
// the cities a seat held in its last view with the ones it holds now.
import type { PlayerView } from '../core/view';

/** The cities each seat held at its last view (hot seat: one list per seat). */
const held = new Map<number, Map<number, string>>();
export function forgetHeldCities() { held.clear(); }

/** What became of a city that left a realm's hands, as one short line; null when it was not taken (it starved). */
export function lossText(v: PlayerView, id: number, name: string): string | null {
  const evs = v.events.filter(e => e.data?.city === id);
  if (evs.some(e => e.kind === 'starve')) return null;
  const now = v.cities.find(c => c.id === id);
  const realm = (pid: number | undefined) => pid !== undefined && v.players[pid] ? v.players[pid].name : null;
  const byEvent = evs.map(e => e.data?.by).find((b): b is number => typeof b === 'number');
  const by = realm(now?.owner ?? byEvent);
  if (evs.some(e => e.kind === 'razed' || e.data?.razed)) return `${name} was razed${by ? ` by ${by}` : ''}.`;
  if (evs.some(e => /declared for/.test(e.text))) return `${name} lost all loyalty and declared for ${by ?? 'another realm'}.`;
  if (!now && evs.some(e => e.data?.capital)) return `Your capital ${name} fell.`;
  return `${name} was taken${by ? ` by ${by}` : ''}.`;
}

/** The cities the seat lost since its last view, each as a line (and remember what it holds now). */
export function citiesLost(v: PlayerView, tell = true): string[] {
  const before = held.get(v.me);
  const now = new Map(v.cities.filter(c => c.mine).map(c => [c.id, c.name]));
  held.set(v.me, now);
  if (!before || !tell) return [];
  const out: string[] = [];
  for (const [id, name] of before) {
    if (now.has(id)) continue;
    const t = lossText(v, id, name);
    if (t) out.push(t);
  }
  return out;
}
