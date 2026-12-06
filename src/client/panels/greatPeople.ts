// The client: the greatPeople panel.
import { GREAT_KINDS } from '../../core/types';
import { esc } from '../cards';
import { cityBuild } from '../orders';
import { ui } from '../state';

export function greatsPanel(): string {
  const g = ui.view!.greats;
  if (!g) return '';
  let h = `<h2>Great people</h2><p class="muted">Your realm gathers points toward each kind every turn. The first to reach ${g.need} is born; each birth raises the need by 50.</p>`;
  for (const k of GREAT_KINDS) h += `<p class="small">✪ ${esc(g.names[k])} · <b>${g.points[k]}/${g.need}</b> <span class="muted">(+${g.rates[k]} a turn)</span></p>`;
  if (!g.waiting.length) return h + `<p class="muted">No great person waits to be used.</p>`;
  h += `<h3>Waiting</h3>`;
  const left = [...g.waiting];
  for (const x of ui.pendingGreats) { const i = left.indexOf(x.kind); if (i >= 0) left.splice(i, 1); }
  for (const x of ui.pendingGreats) h += `<p>✪ <b>${esc(g.names[x.kind])}</b>: will be used this turn${x.city !== undefined ? ` in ${esc(ui.view!.cities.find(c => c.id === x.city)?.name ?? 'a city')}` : ''}. <button class="ink-btn small" data-great-undo="${x.kind}">Undo</button></p>`;
  for (const k of left) {
    h += `<p>✪ <b>${esc(g.names[k])}</b>: ${esc(g.texts[k])}.</p>`;
    if (k === 'architect') {
      const cs = ui.view!.cities.filter(c => c.mine && (cityBuild.has(c.id) ? cityBuild.get(c.id) : c.build));
      h += cs.length ? `<div class="row">${cs.map(c => `<button class="ink-btn small" data-great="architect" data-great-city="${c.id}">In ${esc(c.name)}</button>`).join('')}</div>` : `<p class="muted small">None of your cities is building anything.</p>`;
    } else h += `<div class="row"><button class="ink-btn small" data-great="${k}">Use now</button></div>`;
  }
  return h;
}
