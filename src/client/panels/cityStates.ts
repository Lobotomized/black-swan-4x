// The client: the cityStates panel.
import { esc } from '../cards';
import { ui } from '../state';
import { goldLeft } from './gold';

/** Social policies: culture, the next adoption, and every branch. */
export function minorsPanel(): string {
  const cs = ui.view!.cityStates;
  if (!cs) return '';
  const KIND: Record<string, string> = { cultured: 'Cultured', maritime: 'Maritime', mercantile: 'Mercantile', militaristic: 'Militaristic' };
  let h = cs.envoys ? `<h2>City-states</h2><p class="${cs.envoys.free - ui.pendingEnvoys.length > 0 ? 'warn' : 'muted'}">${cs.envoys.free - ui.pendingEnvoys.length} ${cs.envoys.free - ui.pendingEnvoys.length === 1 ? 'envoy' : 'envoys'} to send (one more every ${cs.envoys.every} rounds). 1 envoy in a city-state makes you its friend; 3 and 6 give more; the most envoys, at least 3, makes you its suzerain. Envoys stay for good, unless you go to war with it.</p>` : `<h2>City-states</h2><p class="muted">At ${cs.friendAt} influence you are a friend; the realm with the most, at ${cs.allyAt} or more, is the ally and gets twice as much. Influence fades by 1 a turn.${cs.goldOn ? ` Gold buys influence: ${cs.goldPer} gold a point.` : ''} Trade routes to a city-state (+2 a turn) and your religion in it (+1) win influence too.</p>`;
  const freeEnv = cs.envoys ? cs.envoys.free - ui.pendingEnvoys.length : 0;
  const given = (id: number) => ui.pendingGifts.filter(g => g.to === id).reduce((s, g) => s + g.gold, 0);
  const purse = goldLeft();
  for (const m of cs.list) {
    if (!m.alive) { h += `<p class="muted small">♖ ${esc(m.name)} has fallen.</p>`; continue; }
    const ally = m.ally !== undefined ? (m.ally === ui.view!.me ? 'you' : esc(ui.view!.players[m.ally]?.name ?? 'a realm')) : 'no one';
    h += `<div class="deal" data-minor="${m.id}"><p>♖ <b style="color:${m.color}">${esc(m.name)}</b> · ${KIND[m.kind]}${m.met ? '' : ' <span class="muted">(not yet found)</span>'}</p><p class="small">Gives its friends ${esc(m.gives)}.</p><p class="small">Your influence <b>${m.influence}</b>${m.standing === 2 ? ' · <b>your ally</b>' : m.standing ? ' · friend' : ''} · ally: ${ally}</p>`;
    if (m.atWar) h += `<p class="warn small">At war with you${m.peaceOn ? `: it offers peace on turn ${m.peaceOn}` : ''}.</p>`;
    else if (m.met && !m.warProblem) h += `<div class="row"><button class="ink-btn small" data-minor-war="${m.id}">${ui.pendingWar.includes(m.id) ? 'Call off the war' : 'Go to war'}</button>${ui.pendingWar.includes(m.id) ? '<span class="muted small"> War begins when the turn ends: your influence there is lost.</span>' : ''}</div>`;
    if (m.envoys) { const sent = ui.pendingEnvoys.filter(x => x === m.id).length; h += `<p class="small">Your envoys: ${m.envoys.mine}${sent ? ` (+${sent} this turn)` : ''}; the most of any other realm: ${m.envoys.rival}.</p><div class="row"><button class="ink-btn small" data-envoy="${m.id}" ${freeEnv > 0 && (!m.envoys.problem || m.envoys.problem === 'no envoy to send') && !ui.submitted ? '' : 'disabled'} title="${esc(m.envoys.problem)}">Send an envoy</button>${sent ? `<button class="ink-btn small" data-unenvoy="${m.id}">Call back</button>` : ''}</div>`; }
    if (cs.goldOn && m.met && !m.atWar) h += `<div class="row">${[50, 100].map(n => `<button class="ink-btn small" data-gift="${m.id}" data-gold="${n}" ${purse < n ? 'disabled' : ''}>Give ${n} gold (+${n / cs.goldPer})</button>`).join('')}${given(m.id) ? `<button class="ink-btn small" data-ungift="${m.id}">Take back ${given(m.id)}</button>` : ''}</div>`;
    h += `</div>`;
  }
  return h;
}
