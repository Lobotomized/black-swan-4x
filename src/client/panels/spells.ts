// The client: the spells panel.
import { esc } from '../cards';
import { instant } from '../orders';
import { renderPanel } from '../sidepanel';
import { panel, ui } from '../state';
import { hideToast, toast } from '../toast';
import { drawTop } from '../topbar';
import { loadFrames, pageLook, spellEmblem, spellPlate } from './spellArt';
import { coverArt, pageBorder, versal } from './spellOrnament';

export const AIM_WORD: Record<string, string> = { foeUnit: "a foe's unit", ownUnit: 'one of your units', tile: 'a tile', foeCity: "a foe's city", ownCity: 'one of your cities' };
/** What to tap for this spell. */
const aimWord = (sp?: { target: string; land?: string }) => (sp?.land === 'food' ? 'a Food resource' : sp?.land ? `a free ${sp.land} tile` : AIM_WORD[sp?.target ?? 'tile']);
type BookSpell = NonNullable<NonNullable<typeof ui.view>['spells']>[number];
/** A chapter of the book: a school (Holy, Death and Nature), or a spellbook of its own (Skill trees, or the one Spellbook). */
interface Chapter { id: string; name: string; mark: string; color: string; note: string; spells: string }
/** Which chapter the book is open at, and the way its page is turning (only as it is drawn right after a tab is pressed). */
let openAt: string | null = null, turning: 'on' | 'back' | null = null;
/** Open the book at this school (the mana chips in the top bar). */
export function openSchool(id: string) { openAt = id; }

/** What a spell costs, its number set in a gem when it is a single power ("30 Holy mana"). */
function costLine(costText: string): string {
  const one = costText.match(/^(\d+) ([^()]+)$/);
  return one && !costText.includes(' and ') ? `<span class="sb-gem">${one[1]}</span> ${esc(one[2])}` : `Costs ${esc(costText)}`;
}
/** One spell as an entry on the page. */
function entry(sp: BookSpell): string {
  const queued = ui.pendingCasts.some(c => c.spell === sp.id);
  const ref = sp.refined, refs = [ref.power && `power +${ref.power}`, ref.cheaper && `cost −${ref.cheaper * 25}%`, ref.radius && `reach +${ref.radius}`, ref.quicker && `cooldown −${ref.quicker}`].filter(Boolean).join(', ');
  return `<article class="sb-spell">${spellEmblem(sp.id)}<h3>${esc(sp.name)}</h3><p>${esc(sp.text)}</p>
    <p class="sb-cost">${costLine(sp.costText)}${sp.cooldown > 1 ? ` · cooldown ${sp.cooldown} turns` : ' · once a turn'}${sp.radius ? ` · reach ${sp.radius}` : ''} · tier ${sp.tier}${refs ? ` · refined: ${refs}` : ''}</p>
    ${sp.problem ? `<p class="sb-why">${esc(sp.problem)}</p>` : queued ? '<p class="sb-why">Cast this turn.</p>' : `<button class="ink-btn small primary" data-cast="${esc(sp.id)}" ${ui.submitted ? 'disabled' : ''}>${sp.target === 'realm' || sp.target === 'army' ? 'Cast' : 'Cast… (pick a target)'}</button>`}</article>`;
}
/** The book's chapters, in the order of its tabs. */
function chapters(): Chapter[] {
  const v = ui.view!, book = v.spells ?? [], books = v.spellbooks ?? ['Spellbook'];
  const schools = (v.spellSchools ?? []).map(s => ({
    id: s.id, name: s.name, mark: s.mark, color: s.color, note: `${s.power} ${s.mana ? 'mana' : 'gathered'}, +${s.gain} a turn`,
    // every spell of the school is written in the book, learned or not
    spells: s.spells.map(x => {
      const mine = book.find(b => b.id === x.id);
      return mine ? entry(mine) : `<article class="sb-spell unlearned">${spellEmblem(x.id)}<h3>${esc(x.name)}</h3><p>${esc(x.text)}</p>
        <p class="sb-cost">${costLine(x.costText)}${x.cooldown > 1 ? ` · cooldown ${x.cooldown} turns` : ' · once a turn'}</p><p class="sb-why">Not learned yet: learn it on the ${esc(s.name)} tree.</p></article>`;
    }).join(''),
  }));
  const rest = book.filter(sp => !sp.school);
  const others = books.map(b => ({ b, of: books.length > 1 ? rest.filter(sp => (sp.book ?? 'Spellbook') === b) : rest })).filter(x => x.of.length || !schools.length)
    .map(({ b, of }) => ({ id: `book:${b}`, name: b, mark: '✦', color: '#7a3b16', note: `${of.length} ${of.length === 1 ? 'spell' : 'spells'} known`,
      spells: of.map(entry).join('') || `<p class="sb-why">You know no spells ${books.length > 1 ? 'of this book ' : ''}yet. They are discoveries: ${v.research ? 'set one as your research goal on the knowledge tree' : 'ponder to find them'}.</p>` }));
  return [...schools, ...others];
}
/** The folded corners at the foot of the book: the right one shows there is a page after this one, the left one a page before it. A press turns to it. */
function folds(all: Chapter[], at: Chapter): string {
  const i = all.indexOf(at);
  const fold = (to: Chapter | undefined, way: 'next' | 'prev') => to ? `<button class="sb-fold ${way}" data-chapter="${esc(to.id)}" title="${esc(to.name)}" aria-label="${way === 'next' ? 'Next' : 'Previous'} page: ${esc(to.name)}"><span class="sb-under${pageLook(to.id)}"></span><svg viewBox="0 0 72 72" aria-hidden="true"><defs><linearGradient id="sb-curl-${way}" x1=".1" y1=".1" x2=".62" y2=".62"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".45" stop-color="#fff" stop-opacity=".12"/><stop offset=".8" stop-color="#000" stop-opacity=".12"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></linearGradient></defs><path class="sb-flap" d="M72 0Q46 17 13 13Q17 46 0 72Z"/><path d="M72 0Q46 17 13 13Q17 46 0 72Z" fill="url(#sb-curl-${way})"/></svg></button>` : '';
  return `<div class="sb-folds${pageLook(at.id)}">${fold(all[i - 1], 'prev')}${fold(all[i + 1], 'next')}</div>`;
}
/** The spellbook, as an open book: a tab on its left edge for each school, its title page on the left and its spells on the right. */
export function spellPanel(): string {
  const v = ui.view!, schools = v.spellSchools, book = v.spells ?? [], all = chapters();
  const at = all.find(c => c.id === openAt) ?? all[0], name = (id: string) => esc(book.find(x => x.id === id)?.name ?? id);
  const tabs = all.length > 1 ? `<div class="sb-tabs" role="tablist" aria-label="Pages of the spellbook">${all.map(c => `<button role="tab" class="sb-tab${c === at ? ' on' : ''}${pageLook(c.id)}" aria-selected="${c === at}" aria-controls="sb-spells" data-chapter="${esc(c.id)}" style="--school:${esc(c.color)}" title="${esc(c.name)}"><span class="sb-tab-mark">${esc(c.mark)}</span><span class="sb-tab-name">${esc(c.name)}</span></button>`).join('')}</div>` : '';
  const queued = ui.pendingCasts.length ? `<div class="sb-queued"><h3>Cast when you end the turn</h3>${ui.pendingCasts.map((c, i) => `<p>${name(c.spell)}${c.tile !== undefined ? ' <span class="muted">(on the map)</span>' : ''} <button class="ink-btn small" data-uncast="${i}">Remove</button></p>`).join('')}</div>` : '';
  const aiming = ui.aiming ? `<p class="warn">Pick ${aimWord(book.find(x => x.id === ui.aiming))} on the map for ${name(ui.aiming)}. <button class="ink-btn small" id="sp-cancel">Cancel</button></p>` : '';
  const how = schools ? schools.every(s => s.mana) ? 'Learned on the trees; a cast costs mana of its school, won from its shrines.' : schools.some(s => s.mana) ? 'Learned on the trees; a cast costs mana of its school, or the power its tree has gathered.' : 'Learned on the trees; a cast is paid with the power its tree has gathered.' : 'Spells are learned like any discovery and refined like any tech; casting spends resources.';
  if (schools) loadFrames();
  const leaf = turning ? `<div class="sb-leaf ${turning}" aria-hidden="true"></div>` : '';
  turning = null;
  return `${tabs}<div class="sb-pages${pageLook(at.id)}" ${pageLook(at.id) ? '' : `style="${esc(pageBorder())};--school:${esc(at.color)}"`}>
    <section class="sb-page sb-title">${spellPlate(at.id)}<h2>${versal(at.name, at.id)}</h2><p class="sb-note">${esc(at.note)}</p>${aiming}${queued}<p class="sb-how">${how}</p>${howSpellsWork()}</section>
    <section class="sb-page sb-list" id="sb-spells"${tabs ? ' role="tabpanel"' : ''} aria-label="${esc(at.name)} spells">${at.spells}</section>${leaf}</div>${folds(all, at)}<span class="sb-corners${pageLook(at.id)}${pageLook(at.id) && ' sb-framed'}" aria-hidden="true" style="${esc(coverArt())}${pageLook(at.id) ? '' : `;--school:${esc(at.color)}`}"><i></i><i></i><i></i><i></i><span class="sb-ribbon" aria-hidden="true"></span></span>`;
}
/** The book as it is laid out before it is scaled up to the window, in pixels. */
const BOOK = { w: 960, h: 690, maxW: 1120, maxH: 800, tab: 74 };
/** Size the open book to fill the window: everything in it grows together. In a low window it also covers the top bar. (Phones: the stylesheet does it.) */
export function sizeBook() {
  const open = panel.classList.contains('spellbook'), W = innerWidth, H = innerHeight, set = (k: string, v: string) => panel.style.setProperty(k, v);
  if (!open || W <= 760) { panel.classList.remove('sb-low'); return; }
  const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top')) || 76, top = H < 820 ? 22 : bar + 10;
  const roomW = W - 10, roomH = H - top - 24;
  const zoom = Math.max(1, Math.min(1.8, roomH / BOOK.h, roomW / (BOOK.w + 2 * BOOK.tab)));
  const w = Math.min(BOOK.maxW, roomW / zoom - 2 * BOOK.tab), h = Math.min(BOOK.maxH, roomH / zoom);
  set('--sb-zoom', zoom.toFixed(3)); set('--sb-top', `${(top / zoom).toFixed(1)}px`); set('--sb-w', `${Math.floor(w)}px`); set('--sb-h', `${Math.floor(h)}px`);
  panel.classList.toggle('sb-low', h < 660);
}
addEventListener('resize', sizeBook);
/** The small print under the title page. */
function howSpellsWork(): string {
  const v = ui.view!, schools = v.spellSchools;
  const when = instant() ? 'It is cast at once, on your turn: the cost is spent' : 'The cast happens when you end the turn, before anyone moves: the resources are spent then';
  return `<details class="how"><summary>How spells work</summary><p>Choose a spell; if it needs a target, tap it on the map (you must be able to see it, unless the spell says you need only have explored there). ${when}, and the spell rests for its cooldown. Each spell can be cast once a turn.</p>${schools ? `<p>${schools.some(s => s.mana) ? `${schools.filter(s => s.mana).map(s => s.name).join(', ')} spells cost mana of their own school. Each ${schools.filter(s => s.mana).map(s => `${s.name} Shrine`).join(', ')} on the map gives +${v.mapResources?.find(r => r.id.startsWith('shrine'))?.each.amount ?? 2} of its mana a turn while it lies in one of your cities' land; unspent mana is kept. ` : ''}${schools.some(s => !s.mana) ? `${schools.filter(s => !s.mana).map(s => s.name).join(', ')} spells are paid with the power their tree has gathered toward its next discovery, so a cast sets that discovery back. ` : ''}A unit called up by a spell acts from your next turn.</p></details>` : `<p>Pondering a spell you know (or, with Science, picking a refinement) makes it stronger, cheaper, quicker or farther-reaching.</p></details>`}`;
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
  panel.querySelectorAll<HTMLButtonElement>('[data-chapter]').forEach(b => { b.onclick = () => {
    const fold = b.classList.contains('next') ? '.sb-fold.next' : b.classList.contains('prev') ? '.sb-fold.prev' : '.sb-tab.on';
    const ids = [...panel.querySelectorAll<HTMLElement>('.sb-tab')].map(x => x.dataset.chapter!), from = ids.findIndex(id => panel.querySelector('.sb-tab.on')?.getAttribute('data-chapter') === id), to = ids.indexOf(b.dataset.chapter!);
    if (from === to) return;
    openAt = ids[to]; turning = to > from ? 'on' : 'back'; renderPanel();
    (panel.querySelector<HTMLButtonElement>(fold) ?? panel.querySelector<HTMLButtonElement>('.sb-tab.on'))?.focus();
  }; });
  const c = document.getElementById('sp-cancel'); if (c) c.onclick = () => { ui.aiming = null; hideToast(); renderPanel(); };
}
/** A tap while a spell waits for its target. */
export function aimAt(tile: number) {
  const v = ui.view!, sp = v.spells?.find(x => x.id === ui.aiming);
  if (!sp) { ui.aiming = null; return; }
  const u = v.units.find(x => x.tile === tile && x.carriedBy === undefined), c = v.cities.find(x => x.tile === tile);
  const okT = sp.land === 'food' ? v.foodDeposits[tile] > 0 : sp.land ? v.terrain[tile] === sp.land && !u && !c : v.visible[tile] && (sp.target === 'foeUnit' ? !!u && !u.mine : sp.target === 'ownUnit' ? !!u && u.mine : sp.target === 'foeCity' ? !!c && !c.mine : sp.target === 'ownCity' ? !!c && c.mine : true);
  if (!okT) { toast(`That is not ${aimWord(sp)} ${sp.land ? 'you have explored' : sp.target === 'ownCity' ? '' : 'you can see'}`.trim() + '.', 2500); return; }
  castOrQueue({ spell: sp.id, tile });
  ui.aiming = null; hideToast();
  ui.selection = { kind: 'spells' }; drawTop(); renderPanel();
}
