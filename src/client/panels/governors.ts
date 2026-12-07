// The client: the governors panel (Governors option).
import { esc } from '../cards';
import { ui } from '../state';

/** Governors: titles to spend, each governor (appoint, promote, send to a city). Orders wait in ui.pendingGovernors. */
export function governorsPanel(): string {
  const gv = ui.view!.governors!, pend = ui.pendingGovernors;
  const spent = pend.filter(o => o.appoint || o.promote).length, free = gv.free - spent;
  let h = `<h2>Governors</h2><p class="${free > 0 ? 'warn' : 'muted'}">${gv.titles} ${gv.titles === 1 ? 'title' : 'titles'} earned, ${free} to spend. A title appoints a governor or promotes one.</p><ul class="abilities">`;
  for (const g of gv.list) {
    const appointing = pend.some(o => o.appoint === g.id), promoting = pend.some(o => o.promote === g.id), sending = pend.find(o => o.assign?.id === g.id)?.assign?.city;
    const has = g.rank > 0 || appointing;
    let row = `<li><b>${esc(g.name)}</b> <span class="small muted">${esc(g.role)}</span>${g.rank ? ` · rank ${g.rank}` : ''}: ${esc(g.text)}`;
    if (g.rank) row += g.cityName ? ` <span class="small">In ${esc(g.cityName)}${g.settlesIn ? `, established in ${g.settlesIn} ${g.settlesIn === 1 ? 'round' : 'rounds'}` : ', established'}.</span>` : ' <span class="small muted">Not sent to a city.</span>';
    if (!g.rank) row += appointing ? ` <button class="ink-btn small" data-gov-undo="appoint:${g.id}">Cancel</button>` : ` <button class="ink-btn small" data-gov-appoint="${g.id}" ${free > 0 && !ui.submitted ? '' : 'disabled'}>Appoint</button>`;
    else if (g.next) row += promoting ? ` <button class="ink-btn small" data-gov-undo="promote:${g.id}">Cancel</button>` : ` <button class="ink-btn small" data-gov-promote="${g.id}" ${free > 0 && !ui.submitted ? '' : 'disabled'} title="${esc(g.next)}">Promote</button>`;
    if (has) row += ` <select class="small" data-gov-send="${g.id}" ${ui.submitted ? 'disabled' : ''}><option value="">${sending !== undefined ? 'Stay' : 'Send to…'}</option>${gv.cities.filter(c => c.id !== g.city).map(c => `<option value="${c.id}" ${sending === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>`;
    h += row + '</li>';
  }
  h += `</ul>`;
  if (pend.length) h += `<p class="muted small">These take hold when you end the turn.</p>`;
  h += `<details class="how"><summary>How governors work</summary><p>As your realm learns, it earns titles. Spend one to appoint a governor or to promote one (up to rank 4). Send a governor to one of your cities: after 5 rounds there it is established, and the city gains its bonus${ui.view!.cities.some(c => c.loyalty) ? ' and 8 loyalty a round' : ''}. Moving it starts the 5 rounds again; one governor a city.</p></details>`;
  return h;
}
