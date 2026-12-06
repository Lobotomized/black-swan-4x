// The client: the victory panel.
import { esc } from '../cards';
import { ui } from '../state';

/** Every way to win in play, with each realm's progress. All of it is public. */
export function victoryPanel(): string {
  const v = ui.view!;
  const name = (id: number) => `<b style="color:${v.players[id].color}">${esc(v.players[id].name)}</b>`;
  let h = `<h2>Victory</h2><div class="meta">${v.victory.length === 1 ? 'one way' : `${v.victory.length} ways`} to win in this match; the first to reach any of them wins</div>`;
  for (const c of v.victory) {
    h += `<div class="win-cond"><h3>${esc(c.name)}</h3><p class="muted">${esc(c.text)}</p>`;
    for (const p of c.progress) {
      const pct = p.target > 0 ? Math.min(100, Math.round(100 * p.value / p.target)) : null;
      h += `<div class="win-row">${name(p.player)}${p.player === v.me ? ' <i class="muted">(you)</i>' : ''}<span class="win-label">${esc(p.label)}</span>${pct !== null ? `<span class="win-bar"><span style="width:${pct}%;background:${v.players[p.player].color}"></span></span>` : ''}</div>`;
    }
    if (c.id === 'centre' && v.centreTile !== undefined) h += `<button class="ink-btn small" id="v-centre">Show the centre</button>`;
    h += `</div>`;
  }
  if (v.wonders) {
    h += `<h3>Wonders of the world</h3>`;
    if (!v.wonders.length) h += `<p class="muted">You know of no wonder yet. They are discoveries; a raised wonder is known to all.</p>`;
    for (const w of v.wonders) h += `<p class="small">★ <a href="#" data-card="building:${esc(w.id)}">${esc(w.name)}</a>: ${w.city !== undefined ? `stands in ${esc(w.city)} (${name(w.owner!)})` : '<span class="muted">not raised yet</span>'}</p>`;
  }
  return h;
}
