// The client: the spells panel.
import { esc } from '../cards';
import { instant } from '../orders';
import { renderPanel } from '../sidepanel';
import { panel, ui } from '../state';
import { hideToast, toast } from '../toast';
import { drawTop } from '../topbar';

export const AIM_WORD: Record<string, string> = { foeUnit: "a foe's unit", ownUnit: 'one of your units', tile: 'a tile', foeCity: "a foe's city" };
/** What to tap for this spell. */
const aimWord = (sp?: { target: string; land?: string }) => (sp?.land === 'food' ? 'a Food resource' : sp?.land ? `a free ${sp.land} tile` : AIM_WORD[sp?.target ?? 'tile']);
/** The spellbook: spells you know, what they cost, and casting. */
export function spellPanel(): string {
  const v = ui.view!, schools = v.spellSchools, book = v.spells ?? [], books = v.spellbooks ?? ['Spellbook'];
  let h = `<h2>${esc(books.length === 1 ? books[0] : 'Spellbooks')}</h2><div class="meta">${schools ? schools.every(s => s.mana) ? 'learned on the trees; a cast costs mana of its school, won from its shrines' : schools.some(s => s.mana) ? 'learned on the trees; a cast costs mana of its school, or the power its tree has gathered' : 'learned on the trees; a cast is paid with the power its tree has gathered' : 'spells are learned like any discovery and refined like any tech; casting spends resources'}</div>`;
  if (ui.aiming) h += `<p class="warn">Pick ${aimWord(book.find(x => x.id === ui.aiming))} on the map for ${esc(book.find(x => x.id === ui.aiming)?.name ?? '')}. <button class="ink-btn small" id="sp-cancel">Cancel</button></p>`;
  if (ui.pendingCasts.length) h += `<h3>Cast when you end the turn</h3>${ui.pendingCasts.map((c, i) => `<p>${esc(book.find(x => x.id === c.spell)?.name ?? c.spell)}${c.tile !== undefined ? ' <span class="muted">(on the map)</span>' : ''} <button class="ink-btn small" data-uncast="${i}">Remove</button></p>`).join('')}`;
  if (!book.length && !schools) h += `<p class="muted">You know no spells yet. They are discoveries: ${v.research ? 'set one as your research goal on the knowledge tree' : 'ponder to find them'}.</p>`;
  // Skill trees: with several spellbooks, each under its own name
  const order: { sp: NonNullable<typeof v.spells>[number]; head: string }[] = schools ? book.filter(sp => !sp.school).map(sp => ({ sp, head: '' })) : books.length > 1 ? books.flatMap(b => book.filter(sp => (sp.book ?? 'Spellbook') === b).map((sp, i) => ({ sp, head: i === 0 ? b : '' }))) : book.map(sp => ({ sp, head: '' }));
  const card = (sp: NonNullable<typeof v.spells>[number]) => {
    const queued = ui.pendingCasts.some(c => c.spell === sp.id);
    const ref = sp.refined, refs = [ref.power && `power +${ref.power}`, ref.cheaper && `cost −${ref.cheaper * 25}%`, ref.radius && `reach +${ref.radius}`, ref.quicker && `cooldown −${ref.quicker}`].filter(Boolean).join(', ');
    return `<div class="deal spell"><p><b>${esc(sp.name)}</b> <span class="muted">tier ${sp.tier}${refs ? ` · refined: ${refs}` : ''}</span></p><p>${esc(sp.text)}</p>
      <p class="muted small">Costs ${esc(sp.costText)}${sp.cooldown > 1 ? ` · cooldown ${sp.cooldown} turns` : ' · once a turn'}${sp.radius ? ` · reach ${sp.radius}` : ''}</p>
      ${sp.problem ? `<p class="muted small">${esc(sp.problem)}</p>` : queued ? '<p class="muted small">Cast this turn.</p>' : `<button class="ink-btn small primary" data-cast="${esc(sp.id)}" ${ui.submitted ? 'disabled' : ''}>${sp.target === 'realm' || sp.target === 'army' ? 'Cast' : 'Cast… (pick a target)'}</button>`}</div>`;
  };
  // Holy, Death and Nature: the book by school, with the mana (or gathered power) each has; spells not learned yet are listed too
  for (const s of schools ?? []) {
    h += `<h3 class="spell-school"><span style="color:${esc(s.color)}">${esc(s.mark)}</span> ${esc(s.name)} <small>${s.power} ${s.mana ? 'mana' : 'gathered'}, +${s.gain} a turn</small></h3>`;
    for (const x of s.spells) {
      const mine = book.find(b => b.id === x.id);
      h += mine ? card(mine) : `<div class="deal spell unlearned"><p><b>${esc(x.name)}</b> <span class="muted">not learned yet</span></p><p>${esc(x.text)}</p>
      <p class="muted small">Costs ${esc(x.costText)}${x.cooldown > 1 ? ` · cooldown ${x.cooldown} turns` : ' · once a turn'} · learn it on the ${esc(s.name)} tree</p></div>`;
    }
  }
  for (const { sp, head } of order) h += `${head ? `<h3>${esc(head)}</h3>` : ''}${card(sp)}`;
  const when = instant() ? 'It is cast at once, on your turn: the cost is spent' : 'The cast happens when you end the turn, before anyone moves: the resources are spent then';
  h += `<details class="how"><summary>How spells work</summary><p>Choose a spell; if it needs a target, tap it on the map (you must be able to see it, unless the spell says you need only have explored there). ${when}, and the spell rests for its cooldown. Each spell can be cast once a turn.</p>${schools ? `<p>${schools.some(s => s.mana) ? `${schools.filter(s => s.mana).map(s => s.name).join(', ')} spells cost mana of their own school. Each ${schools.filter(s => s.mana).map(s => `${s.name} Shrine`).join(', ')} on the map gives +${v.mapResources?.find(r => r.id.startsWith('shrine'))?.each.amount ?? 2} of its mana a turn while it lies in one of your cities' land; unspent mana is kept. ` : ''}${schools.some(s => !s.mana) ? `${schools.filter(s => !s.mana).map(s => s.name).join(', ')} spells are paid with the power their tree has gathered toward its next discovery, so a cast sets that discovery back. ` : ''}A unit called up by a spell acts from your next turn.</p></details>` : `<p>Pondering a spell you know (or, with Science, picking a refinement) makes it stronger, cheaper, quicker or farther-reaching.</p></details>`}`;
  return h;
}
/** Moves at once: a spell is cast right away; otherwise it waits for the end of the turn. */
function castOrQueue(cast: { spell: string; tile?: number }) {
  const v = ui.view!;
  if (instant() && v.turnOrder?.active === v.me) { ui.session!.move!({ player: v.me, units: [], cities: [], casts: [cast] }); return; }
  ui.pendingCasts.push(cast);
}
export function wireSpells() {
  panel.querySelectorAll<HTMLButtonElement>('[data-cast]').forEach(b => { b.onclick = () => {
    const sp = ui.view!.spells!.find(x => x.id === b.dataset.cast)!;
    if (sp.target === 'realm' || sp.target === 'army') { castOrQueue({ spell: sp.id }); drawTop(); renderPanel(); return; }
    // the panel steps aside so the map can be tapped (it comes back after the pick)
    ui.aiming = sp.id; toast(`Pick ${aimWord(sp)} for ${sp.name}. Esc to cancel.`, 8000); ui.selection = null; renderPanel();
  }; });
  panel.querySelectorAll<HTMLButtonElement>('[data-uncast]').forEach(b => { b.onclick = () => { ui.pendingCasts.splice(Number(b.dataset.uncast), 1); drawTop(); renderPanel(); }; });
  const c = document.getElementById('sp-cancel'); if (c) c.onclick = () => { ui.aiming = null; hideToast(); renderPanel(); };
}
/** A tap while a spell waits for its target. */
export function aimAt(tile: number) {
  const v = ui.view!, sp = v.spells?.find(x => x.id === ui.aiming);
  if (!sp) { ui.aiming = null; return; }
  const u = v.units.find(x => x.tile === tile && x.carriedBy === undefined), c = v.cities.find(x => x.tile === tile);
  const okT = sp.land === 'food' ? v.foodDeposits[tile] > 0 : sp.land ? v.terrain[tile] === sp.land && !u && !c : v.visible[tile] && (sp.target === 'foeUnit' ? !!u && !u.mine : sp.target === 'ownUnit' ? !!u && u.mine : sp.target === 'foeCity' ? !!c && !c.mine : true);
  if (!okT) { toast(`That is not ${aimWord(sp)} ${sp.land ? 'you have explored' : 'you can see'}.`, 2500); return; }
  castOrQueue({ spell: sp.id, tile });
  ui.aiming = null; hideToast();
  ui.selection = { kind: 'spells' }; drawTop(); renderPanel();
}
