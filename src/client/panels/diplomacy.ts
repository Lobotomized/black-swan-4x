// The client: the diplomacy panel.
import type { DealTerms, DiploOrder, PactKind } from '../../core/types';
import { esc } from '../cards';
import { lookOn } from '../looks';
import { sealIcon } from '../parchment';
import { mapLookOn } from '../mapLooks';
import { armsOf, bannerSvg } from '../realmInks';
import { diploAnswers } from '../orders';
import { renderPanel } from '../sidepanel';
import { panel, ui } from '../state';
import { toast } from '../toast';
import { drawTop } from '../topbar';

// ---------------------------------------------------------------- diplomacy
export function termsText(t: DealTerms | undefined): string {
  const v = ui.view!;
  const names = new Map<string, string>();
  for (const r of v.diplomacy?.rivals ?? []) { for (const x of [...r.resources, ...r.theirLore, ...r.myLore]) names.set(x.id, x.name); }
  return [...Object.entries(t?.resources ?? {}).map(([r, n]) => `${n} ${v.resources[r]?.name ?? names.get(r) ?? r}`), ...(t?.knowledge ?? []).map(k => names.get(k) ?? v.knowledge.find(x => x.id === k)?.name ?? k)].join(', ');
}
export function draftText(o: Extract<DiploOrder, { kind: 'offer' }>): string {
  const bits: string[] = [];
  if (o.peace) bits.push(`peace for ${o.peace} turns`);
  if (o.pact) bits.push(({ borders: 'open borders', research: 'a research agreement', defense: 'a defensive pact', alliance: 'an alliance' } as const)[o.pact]);
  if (termsText(o.give)) bits.push(`you give ${termsText(o.give)}`);
  if (termsText(o.take)) bits.push(`they give ${termsText(o.take)}`);
  return bits.join('; ');
}
export function diploPanel(): string {
  const v = ui.view!, d = v.diplomacy!;
  const name = (id: number) => `<b style="color:${v.players[id].color}">${esc(v.players[id].name)}</b>`;
  const parts = [d.parts.peace && 'peace', d.parts.trade && 'resources', d.parts.lore && 'discoveries', d.rivals.some(r => r.pacts) && 'agreements'].filter(Boolean).join(', ');
  let h = `<h2>Diplomacy</h2><div class="meta">in this match you can deal in ${parts}</div>`;
  // Realm inks and banners: your own arms at the head of the panel
  if (mapLookOn('realmInks', v.seed)) h += `<p class="realm-arms">${bannerSvg(armsOf(v.seed, v.me, v.players[v.me].color), 30)}${name(v.me)}<span class="muted"> · your banner</span></p>`;
  const c6 = v.civ6Diplo;
  if (c6) {
    const nm = (id: number) => esc(v.players[id]?.name ?? 'a realm');
    if (c6.grievances?.length) h += `<h3>Grievances</h3><ul class="abilities">${c6.grievances.map(g => `<li>${nm(g.id)}: you hold ${g.mine}${g.mine >= c6.casusBelliAt! ? ' (a casus belli: +10% attacking them)' : ''}; they hold ${g.theirs}${g.theirs >= c6.casusBelliAt! ? ' (a casus belli against you)' : ''}.</li>`).join('')}</ul>`;
    if (c6.alliances?.length) h += `<h3>Alliances</h3><ul class="abilities">${c6.alliances.map(a => `<li>${nm(a.id)}: level ${a.level}, until turn ${a.until}.</li>`).join('')}</ul>`;
    if (c6.emergencies?.length) h += `<h3>Emergencies</h3><ul class="abilities">${c6.emergencies.map(e => `<li>Against ${nm(e.target)} for ${esc(e.city)}, until turn ${e.until}${e.member ? ' (you are in it: +10% attacking them)' : ''}.</li>`).join('')}</ul>`;
  }
  h += `<h3>Offers to you</h3>`;
  if (!d.incoming.length) h += `<p class="muted">None this turn.</p>`;
  for (const x of d.incoming) {
    const a = diploAnswers.get(x.id);
    h += `<div class="deal"><p>${name(x.from)} offers: ${esc(x.text)}</p>${x.problem ? `<p class="warn">Can't be done now: ${esc(x.problem)}.</p>` : ''}
      <div class="chips tight"><button class="chip-opt ${a === 'accept' ? 'on' : ''}" data-answer="${x.id}" data-v="accept" ${x.problem ? 'disabled' : ''}>Accept</button><button class="chip-opt ${a === 'decline' ? 'on' : ''}" data-answer="${x.id}" data-v="decline">Decline</button></div>
      <div class="muted small">Open until turn ${x.expires}. Your answer takes effect when the turn ends.</div></div>`;
  }
  if (d.outgoing.length) {
    h += `<h3>Your offers, waiting</h3>`;
    for (const x of d.outgoing) h += `<p>To ${name(x.to)}: ${esc(x.text)} <span class="muted">(open until turn ${x.expires})</span></p>`;
  }
  if (ui.draftOffers.length) {
    h += `<h3>Sent when you end the turn</h3>`;
    ui.draftOffers.forEach((o, i) => { h += `<p>To ${name(o.to)}: ${esc(draftText(o))} <button class="ink-btn small" data-undraft="${i}">Remove</button></p>`; });
  }
  h += `<h3>Realms</h3>`;
  const waxed = lookOn('diploSeals', v);
  const banners = mapLookOn('realmInks', v.seed);
  for (const r of d.rivals) {
    const held = (r.pacts ?? []).filter(x => x.until);
    h += `<div class="deal"><p>${waxed ? sealIcon(v.players[r.id].color, v.players[r.id].name.slice(0, 1).toUpperCase(), !r.atPeace, 24) : ''}${banners ? bannerSvg(armsOf(v.seed, r.id, v.players[r.id].color), 24) : ''}${name(r.id)} · ${r.atPeace ? `at peace until turn ${r.atPeace}` : 'at war'}${held.length ? ` · ${held.map(x => `${esc(x.name.replace(/^An? /, ''))} until turn ${x.until}`).join(', ')}` : ''}</p>`;
    if (ui.offerTo !== r.id) { h += `<button class="ink-btn small" data-offer-to="${r.id}">Make an offer…</button></div>`; continue; }
    const opt = (xs: { id: string; name: string }[]) => `<option value="">nothing</option>${xs.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}`;
    h += `<div class="offer-form">`;
    if (d.parts.peace && !r.atPeace) h += `<label><input type="checkbox" id="o-peace" /> Peace for <input type="number" id="o-peace-n" min="${d.peaceTurns[0]}" max="${d.peaceTurns[1]}" value="10" class="ink num" /> turns</label>`;
    if (d.parts.trade) {
      if (r.resources.length) h += `<label>You give <input type="number" id="o-give-n" min="0" value="5" class="ink num" /> <select id="o-give-r" class="ink">${opt(r.resources)}</select></label>
        <label>They give <input type="number" id="o-take-n" min="0" value="5" class="ink num" /> <select id="o-take-r" class="ink">${opt(r.resources)}</select></label>`;
      else h += `<p class="muted small">You and ${esc(r.name)} know no resource in common yet.</p>`;
    }
    if (r.pacts) h += `<label>Agreement <select id="o-pact" class="ink"><option value="">none</option>${r.pacts.filter(x => !x.until).map(x => `<option value="${x.kind}" ${x.problem ? 'disabled' : ''}>${esc(x.name)}${x.cost ? ` (${x.cost} gold each)` : ''}${x.problem ? ` (${esc(x.problem)})` : ''}</option>`).join('')}</select></label>`;
    if (d.parts.lore) h += `<label>You teach <select id="o-give-k" class="ink">${opt(r.myLore)}</select></label><label>They teach <select id="o-take-k" class="ink">${opt(r.theirLore)}</select></label>`;
    h += `<div class="chips tight"><button class="ink-btn small primary" id="o-add" data-to="${r.id}">Add offer</button><button class="ink-btn small" id="o-cancel">Cancel</button></div></div></div>`;
  }
  h += `<h3>History</h3>`;
  if (!d.history.length) h += `<p class="muted">No offers yet.</p>`;
  else h += `<ul class="deal-log">${d.history.map(x => `<li class="out-${x.outcome.replace(' ', '-')}"><span class="when">T${x.made}${x.closed !== x.made ? `–${x.closed}` : ''}</span> ${x.from === v.me ? `You → ${name(x.to)}` : `${name(x.from)} → you`}: ${esc(x.text)} <b>${x.outcome}</b>${x.why ? ` <span class="muted">(${esc(x.why)})</span>` : ''}</li>`).join('')}</ul>`;
  h += `<details class="how"><summary>How deals work</summary><p>An offer is sent when you end your turn. The other realm can answer it in either of its next two turns. If they accept, the deal happens at the start of that turn's resolution, before anyone moves.</p>${d.parts.peace ? '<p>While a peace holds, neither side can attack the other or enter the other\'s cities.</p>' : ''}<p>If either side no longer has what it promised when the deal is accepted, it falls through.</p>${d.rivals.some(r => r.pacts) ? '<p>Agreements last 30 turns and keep the peace while they hold. Open borders (Writing) let units enter each other\'s land in peace, which is shut without them. A research agreement (Philosophy) costs each side gold, and when it ends each gains research worth a discovery. A defensive pact (Chivalry): whoever attacks one of you is at war with both.</p>' : ''}</details>`;
  return h;
}
export function wireDiplo() {
  panel.querySelectorAll<HTMLButtonElement>('[data-answer]').forEach(b => { b.onclick = () => { diploAnswers.set(Number(b.dataset.answer), b.dataset.v as 'accept' | 'decline'); drawTop(); renderPanel(); }; });
  panel.querySelectorAll<HTMLButtonElement>('[data-undraft]').forEach(b => { b.onclick = () => { ui.draftOffers.splice(Number(b.dataset.undraft), 1); renderPanel(); }; });
  panel.querySelectorAll<HTMLButtonElement>('[data-offer-to]').forEach(b => { b.onclick = () => { ui.offerTo = Number(b.dataset.offerTo); renderPanel(); }; });
  const cancel = document.getElementById('o-cancel');
  if (cancel) cancel.onclick = () => { ui.offerTo = null; renderPanel(); };
  const add = document.getElementById('o-add');
  if (add) add.onclick = () => {
    const val = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null)?.value ?? '';
    const o: Extract<DiploOrder, { kind: 'offer' }> = { kind: 'offer', to: Number(add.dataset.to), give: {}, take: {} };
    if ((document.getElementById('o-peace') as HTMLInputElement | null)?.checked) o.peace = Math.round(Number(val('o-peace-n')));
    const gr = val('o-give-r'), gn = Math.round(Number(val('o-give-n'))), tr = val('o-take-r'), tn = Math.round(Number(val('o-take-n')));
    if (gr && gn > 0) o.give!.resources = { [gr]: gn };
    if (tr && tn > 0) o.take!.resources = { [tr]: tn };
    if (val('o-give-k')) o.give!.knowledge = [val('o-give-k')];
    if (val('o-take-k')) o.take!.knowledge = [val('o-take-k')];
    if (val('o-pact')) o.pact = val('o-pact') as PactKind;
    if (!o.peace && !o.pact && !o.give!.resources && !o.take!.resources && !o.give!.knowledge && !o.take!.knowledge) { toast('Put something in the offer first.', 3000); return; }
    ui.draftOffers.push(o); ui.offerTo = null; renderPanel();
  };
}
