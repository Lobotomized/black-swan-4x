// The client: the population panel.
import { CITY_FOCI, type CityFocus } from '../../core/types';
import type { ViewCity } from '../../core/view';
import { esc } from '../cards';
import { cityFocus } from '../orders';

export const FOCUS_LABEL: Record<CityFocus, string> = { balanced: 'Balanced', food: 'Food', production: 'Production', knowledge: 'Knowledge' };
/** Population: size, growth, and the focus that decides which tiles the citizens work. */
export function popSection(c: ViewCity): string {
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
