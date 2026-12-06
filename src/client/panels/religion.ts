// The client: the religion panel.
import { esc } from '../cards';
import { ui } from '../state';

export function faithPanel(): string {
  const f = ui.view!.faith;
  if (!f) return '';
  const name = (pid: number) => esc(ui.view!.players[pid]?.name ?? 'a realm');
  let h = `<h2>Faith</h2><p class="muted">${f.amount} faith stored, +${f.income} a turn (1 a city, 2 more for every wonder).</p>`;
  const pick = (what: 'pantheon' | 'found') => `<div class="row">${f.gifts.map(g => `<button class="ink-btn small ${ui.pendingFaith?.[what] === g ? 'primary' : ''}" data-faith="${what}" data-gift="${g}">+1 ${esc(f.words[g])}</button>`).join('')}</div>`;
  h += `<h3>Pantheon</h3>`;
  if (f.pantheon) h += `<p>+1 ${esc(f.words[f.pantheon])} in each of your cities.</p>`;
  else h += `<p class="muted">For ${f.pantheonCost} faith: a gift in each of your cities.${f.pantheonProblem ? ` (${esc(f.pantheonProblem)})` : ui.pendingFaith?.pantheon ? ' Taken when the turn ends.' : ''}</p>` + (f.pantheonProblem ? '' : pick('pantheon'));
  h += `<h3>Religion</h3>`;
  if (f.founder) h += `<p>Yours gives you +1 ${esc(f.words[f.founder])} for every city that follows it. Every ${f.missionCost} faith sends a mission to the nearest city that does not.</p>`;
  else h += `<p class="muted">For ${f.foundCost} faith, after a pantheon: your capital becomes a holy city, and you gain a gift for every city that follows your religion. ${f.founded}/${f.max} religions founded.${f.foundProblem ? ` (${esc(f.foundProblem)})` : ui.pendingFaith?.found ? ' Founded when the turn ends.' : ''}</p>` + (f.foundProblem ? '' : pick('found'));
  if (f.religions.length) h += `<h3>Religions of this world</h3>` + f.religions.map(r => `<p class="small">☼ ${name(r.pid)}: holy city ${esc(r.holy)}, ${r.followers} ${r.followers === 1 ? 'city follows' : 'cities follow'} (+1 ${esc(f.words[r.gift])} each to its founder)</p>`).join('');
  return h;
}
