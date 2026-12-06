// The client: the amenities panel.
import type { ViewCity } from '../../core/view';
import { esc } from '../cards';

export const MOOD_WORD: Record<string, string> = { ecstatic: 'Ecstatic', happy: 'Happy', content: 'Content', displeased: 'Displeased', unrest: 'In unrest' };
/** Housing and Amenities in a city panel. */
export function moodSection(c: ViewCity): string {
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
