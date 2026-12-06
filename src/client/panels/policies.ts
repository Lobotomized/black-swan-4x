// The client: the policies panel.
import { esc } from '../cards';
import { ui } from '../state';
import { canAdoptPolicy } from '../topbar';

export function policyPanel(): string {
  const v = ui.view!, pv = v.policies!;
  const short = pv.culture < pv.cost;
  let h = `<h2>Social policies</h2><div class="meta">${pv.culture} culture, +${pv.perTurn} each turn · the next policy costs ${pv.cost} · ${pv.adopted} adopted</div>`;
  h += `<p class="muted small">Culture: ${pv.parts.map(x => `${esc(x.label)} +${x.amount}`).join(', ') || 'none yet'}. Each policy raises the price of the next; more cities raise it a little too.</p>`;
  if (ui.pendingPolicy) {
    const name = ui.pendingPolicy.startsWith('branch:') ? pv.branches.find(b => `branch:${b.id}` === ui.pendingPolicy)?.name : pv.branches.flatMap(b => b.policies).find(x => x.id === ui.pendingPolicy)?.name;
    h += `<p><b>Adopting ${esc(name ?? '')}</b> when you end the turn.</p>`;
  } else if (canAdoptPolicy() && !ui.submitted) {
    h += `<p class="warn">You can adopt a policy: pick one below${ui.policyLater === v.turn ? '' : ', or keep your culture for later'}.</p>`;
    if (ui.policyLater !== v.turn) h += `<p><button class="ink-btn small" id="policy-later">Keep culture for later</button></p>`;
  } else if (short) h += `<p class="muted">${pv.cost - pv.culture} more culture until you can adopt a policy${pv.perTurn ? ` (about ${Math.ceil((pv.cost - pv.culture) / pv.perTurn)} turns)` : ''}.</p>`;
  const btn = (id: string, problem: string) => {
    const sel = ui.pendingPolicy === id;
    if (problem) return `<span class="muted small">${esc(problem)}</span>`;
    if (short && !sel) return `<span class="muted small">needs ${pv.cost} culture</span>`;
    return `<button class="ink-btn small ${sel ? '' : 'primary'}" data-adopt="${esc(id)}" ${ui.submitted ? 'disabled' : ''}>${sel ? 'Cancel' : 'Adopt'}</button>`;
  };
  for (const b of pv.branches) {
    const ex = b.excludes ? pv.branches.find(x => x.id === b.excludes)?.name : undefined;
    h += `<div class="deal branch"><p><b>${esc(b.name)}</b> <span class="muted">${b.crowned ? '· complete' : b.open ? '· embraced' : b.minKnown ? `· opens after ${b.minKnown} discoveries` : ''}${ex ? ` · shuts out ${esc(ex)}` : ''}</span></p>`;
    h += `<p class="small">Embracing it: ${esc(b.opener)}</p>`;
    if (!b.open) h += `<p>${btn(`branch:${b.id}`, b.problem)}</p>`;
    h += `<ul class="abilities">${b.policies.map(x => `<li>${x.adopted ? '✓ ' : ''}<b>${esc(x.name)}</b>: ${esc(x.text)}${x.requires && !x.adopted ? ` <span class="muted small">(after ${esc(b.policies.find(y => y.id === x.requires)?.name ?? '')})</span>` : ''}${b.open && !x.adopted ? ` ${btn(x.id, x.problem)}` : ''}</li>`).join('')}</ul>`;
    h += `<p class="small ${b.crowned ? '' : 'muted'}">Crown (all ${b.policies.length} adopted): ${esc(b.crown)}</p></div>`;
  }
  if (pv.rivals.length) h += `<h3>Rivals</h3>${pv.rivals.map(r => `<p class="small"><b style="color:${v.players[r.id].color}">${esc(v.players[r.id].name)}</b>: ${r.adopted} adopted${r.branches.length ? ` (${r.branches.map(esc).join(', ')})` : ''}</p>`).join('')}`;
  h += `<details class="how"><summary>How policies work</summary><p>Every city makes culture each turn, and some buildings and discoveries make more. Spend it to embrace a branch (its opening effect) or adopt a policy in a branch you have embraced; some policies need another first. Adopt every policy of a branch to win its crown. Later branches open only after enough discoveries, and some branches shut each other out. Adoption happens when you end the turn.</p></details>`;
  return h;
}
