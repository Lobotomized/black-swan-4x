// The client: the spells panel.
import { esc } from '../cards';
import { instant } from '../orders';
import { renderPanel } from '../sidepanel';
import { panel, ui } from '../state';
import { hideToast, toast } from '../toast';
import { drawTop } from '../topbar';
import { burnSpell, isBurning, livePages } from './spellLife';
import { pageLook, spellEmblem, spellPainting, spellPlate } from './spellArt';
import { firstOpening } from './spellReady';
import { keepPages, turnPage } from './spellTurn';
import { coverArt, pageBorder, versal } from './spellOrnament';

export const AIM_WORD: Record<string, string> = { foeUnit: "a foe's unit", ownUnit: 'one of your units', tile: 'a tile', foeCity: "a foe's city", ownCity: 'one of your cities' };
/** What to tap for this spell. */
const aimWord = (sp?: { target: string; land?: string }) => (sp?.land === 'food' ? 'a Food resource' : sp?.land ? `a free ${sp.land} tile` : AIM_WORD[sp?.target ?? 'tile']);
type BookSpell = NonNullable<NonNullable<typeof ui.view>['spells']>[number];
/** A chapter of the book: a school (Holy, Death and Nature), or a spellbook of its own (Skill trees, or the one Spellbook). */
/* (`corner` is the spell whose picture shows under a folded corner that turns to it; `whole` says that its spells are shared out over as many pages as they need) */
interface Chapter { id: string; name: string; mark: string; color: string; note: string; spells: { id: string; sign?: string; html: string }[]; none?: string; corner?: string; whole?: boolean }
/** One opening of the book: a chapter's title page and its first spells, or (`n` above 0) more of its spells. */
interface Leaf { of: Chapter; n: number; spells: Chapter['spells'] }
/** Which chapter the book is open at, and which of its openings. */
let openAt: string | null = null, openLeaf = 0;
/** Open the book at this school (the mana chips in the top bar). */
export function openSchool(id: string) { openAt = id; openLeaf = 0; }

const HOURGLASS = '<svg viewBox="0 0 14 18" aria-hidden="true"><path d="M1.5 1h11M1.5 17h11M3 1.5c0 4 3 5 3 7.5s-3 3.5-3 7.5h8c0-4-3-5-3-7.5s3-3.5 3-7.5z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/><path d="M4.3 15.8c.4-1.9 1.7-2.5 2.7-3.4 1 .9 2.3 1.5 2.7 3.4zM4.9 4.5h4.2C8.6 6 7.5 6.7 7 7.6 6.5 6.7 5.4 6 4.9 4.5z" fill="currentColor"/></svg>';
const REACH = '<svg viewBox="0 0 18 18" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="9" cy="9" r="7.5"/><circle cx="9" cy="9" r="3.5"/></g><circle cx="9" cy="9" r="1.2" fill="currentColor"/></svg>';
/** A small sign on a spell, with its meaning for a pointer resting on it and for a screen reader. */
const sign = (cls: string, words: string, inner: string) => `<span class="sb-sign ${cls}" role="img" title="${esc(words)}" aria-label="${esc(words)}">${inner}</span>`;
/** A spell's name with its signs: the cost in a gem when it is a single power ("30 Holy mana"), the turns it rests, its reach, and a lozenge for each tier. */
function heading(sp: { name: string; costText: string; cooldown: number; tier?: number; radius?: number }): string {
  const one = sp.costText.includes(' and ') ? null : sp.costText.match(/^(\d+) ([^()]+)$/);
  const signs = `${sp.radius ? sign('', `Reach ${sp.radius}`, `${REACH}${sp.radius}`) : ''}${sign('', sp.cooldown > 1 ? `Cooldown: ${sp.cooldown} turns` : 'Once a turn', `${HOURGLASS}${sp.cooldown > 1 ? sp.cooldown : 1}`)}${sp.tier ? sign('sb-tier', `Tier ${sp.tier}`, '<i></i>'.repeat(sp.tier)) : ''}`;
  return `<header class="sb-head"><h3>${esc(sp.name)}</h3><span class="sb-signs">${signs}${one ? sign('sb-gem', sp.costText, one[1]) : ''}</span></header>${one ? '' : `<p class="sb-cost">Costs ${esc(sp.costText)}</p>`}`;
}
/** One spell as an entry on the page: its picture, and its words under it (the part that burns away as it is cast). */
function entry(sp: BookSpell): string {
  const queued = ui.pendingCasts.some(c => c.spell === sp.id), atOnce = sp.target === 'realm' || sp.target === 'army';
  const ref = sp.refined, refs = [ref.power && `power +${ref.power}`, ref.cheaper && `cost −${ref.cheaper * 25}%`, ref.radius && `reach +${ref.radius}`, ref.quicker && `cooldown −${ref.quicker}`].filter(Boolean).join(', ');
  return `<article class="sb-spell">${spellEmblem(sp.id, sp.sign)}<div class="sb-ink">${heading(sp)}<div class="sb-foot">${sp.problem || queued ? '' : `<button class="ink-btn small primary" data-cast="${esc(sp.id)}" ${atOnce ? '' : `title="Pick ${esc(aimWord(sp))} on the map" `}${ui.submitted ? 'disabled' : ''}>${atOnce ? 'Cast' : 'Cast…'}</button>`}<p>${esc(sp.text)}</p></div>
    ${refs ? `<p class="sb-cost">Refined: ${refs}</p>` : ''}${sp.problem ? `<p class="sb-why">${esc(sp.problem)}</p>` : queued ? '<p class="sb-why">Cast this turn.</p>' : ''}</div></article>`;
}
/** The spell of each school whose picture is best known by its lower right corner. */
const CORNER: Record<string, string> = { death: 'hdnPlagueSpell', nature: 'hdnWallOfThorns' };
/** The book's chapters, in the order of its tabs. */
function chapters(): Chapter[] {
  const v = ui.view!, book = v.spells ?? [], books = v.spellbooks ?? ['Spellbook'];
  const schools = (v.spellSchools ?? []).map(s => ({
    id: s.id, name: s.name, mark: s.mark, color: s.color, note: `${s.power} ${s.mana ? 'mana' : 'gathered'}, +${s.gain} a turn`,
    corner: CORNER[s.id], whole: !!pageLook(s.id),
    // every spell of the school is written in the book, learned or not
    spells: s.spells.map(x => {
      const mine = book.find(b => b.id === x.id);
      return { id: x.id, sign: x.sign, html: mine ? entry(mine) : `<article class="sb-spell unlearned">${spellEmblem(x.id, x.sign)}<div class="sb-ink">${heading(x)}<div class="sb-foot"><p>${esc(x.text)}</p></div><p class="sb-why">Not learned yet: learn it on the ${esc(s.name)} tree.</p></div></article>` };
    }),
  }));
  const rest = book.filter(sp => !sp.school);
  const others = books.map(b => ({ b, of: books.length > 1 ? rest.filter(sp => (sp.book ?? 'Spellbook') === b) : rest })).filter(x => x.of.length || !schools.length)
    .map(({ b, of }) => ({ id: `book:${b}`, name: b, mark: '✦', color: '#7a3b16', note: `${of.length} ${of.length === 1 ? 'spell' : 'spells'} known`,
      spells: of.map(sp => ({ id: sp.id, sign: sp.sign, html: entry(sp) })), none: `<p class="sb-why">You know no spells ${books.length > 1 ? 'of this book ' : ''}yet. They are discoveries: ${v.research ? 'set one as your research goal on the knowledge tree' : 'ponder to find them'}.</p>` }));
  return [...schools, ...others];
}
const PER_PAGE = 2, narrow = () => innerWidth <= 760;
/** The openings of the whole book, in order. A school's spells stand two to a page, so that each is seen whole; on a phone the title shares its page with the first of them. */
function leaves(): Leaf[] {
  return chapters().flatMap(of => {
    if (!of.whole) return [{ of, n: 0, spells: of.spells }];
    const first = narrow() ? 1 : PER_PAGE, out: Leaf[] = [{ of, n: 0, spells: of.spells.slice(0, first) }];
    for (let i = first; i < of.spells.length; i += PER_PAGE) out.push({ of, n: out.length, spells: of.spells.slice(i, i + PER_PAGE) });
    return out;
  });
}
/** The opening the book lies at (the last of its chapter, if that has fewer now). */
function openNow(all: Leaf[]): Leaf {
  const mine = all.filter(l => l.of.id === openAt);
  return mine.length ? mine[Math.min(openLeaf, mine.length - 1)] : all[0];
}
/** The picture on the left page: the school's own on its title page, else the painting of the spells beside it. */
const plateOf = (l: Leaf) => (l.n && !l.spells[0].sign && spellPainting(l.spells[0].id)) || spellPlate(l.of.id);
/** What shows under a curled corner: the page it turns to, on its own paper, with a picture of that page in the corner (one of its spells' on the right, the painting on the left). */
function under(leaf: Leaf, way: 'next' | 'prev'): string {
  const to = leaf.of, look = pageLook(to.id), own = look ? '' : ` style="--school:${esc(to.color)}"`, corner = leaf.spells.find(x => x.id === to.corner) ?? leaf.spells[0];
  return `<span class="sb-under${look}" aria-hidden="true"${own}><span class="sb-pages${look}"><span class="sb-page ${way === 'next' ? 'sb-list' : 'sb-title'}"></span></span><span class="sb-peek${look}">${way === 'prev' ? plateOf(leaf) : corner ? spellEmblem(corner.id, corner.sign) : ''}</span></span>`;
}
/** The curled corners at the foot of the book: the right one shows there is a page after this one, the left one a page before it, with a little of it under the curl. A press turns to it. */
function folds(all: Leaf[], at: Leaf): string {
  const i = all.indexOf(at);
  const called = (to: Leaf) => (to.of.id !== at.of.id ? to.of.name : to.n > at.n ? `More ${to.of.name} spells` : `Back in ${to.of.name}`);
  const fold = (to: Leaf | undefined, way: 'next' | 'prev') => to ? `<button class="sb-fold ${way}" data-chapter="${esc(to.of.id)}" data-leaf="${to.n}" title="${esc(called(to))}" aria-label="${way === 'next' ? 'Next' : 'Previous'} page: ${esc(called(to))}">${under(to, way)}<span class="sb-curl"></span></button>` : '';
  return `<div class="sb-folds${pageLook(at.of.id)}">${fold(all[i - 1], 'prev')}${fold(all[i + 1], 'next')}</div>`;
}
/** The two pages of an opening: the title page (`more` goes at its foot) or a painting (`more` goes over it), and the spells. */
const pagesOf = ({ of: at, n, spells }: Leaf, more = '', tabbed = false) => `<div class="sb-pages${pageLook(at.id)}" ${pageLook(at.id) ? '' : `style="${esc(pageBorder())};--school:${esc(at.color)}"`}>
    <section class="sb-page sb-title${n ? ' sb-leaf' : ''}">${n ? more : ''}${plateOf({ of: at, n, spells })}${n ? '' : `<h2>${versal(at.name, at.id)}</h2><p class="sb-note">${esc(at.note)}</p>${more}`}</section>
    <section class="sb-page sb-list${at.whole ? ' sb-set' : ''}" id="sb-spells"${tabbed ? ' role="tabpanel"' : ''} aria-label="${esc(at.name)} spells">${spells.map(x => x.html).join('') || (at.none ?? '')}</section></div>`;
/** The spellbook, as an open book: a tab on its left edge for each school, its title page on the left and its spells on the right. */
export function spellPanel(): string {
  const v = ui.view!, schools = v.spellSchools, book = v.spells ?? [], all = leaves(), books = all.filter(l => !l.n).map(l => l.of);
  const leaf = openNow(all), at = leaf.of, name = (id: string) => esc(book.find(x => x.id === id)?.name ?? id);
  const tabs = books.length > 1 ? `<div class="sb-tabs" role="tablist" aria-label="Pages of the spellbook">${books.map(c => `<button role="tab" class="sb-tab${c === at ? ' on' : ''}${pageLook(c.id)}" aria-selected="${c === at}" aria-controls="sb-spells" data-chapter="${esc(c.id)}" style="--school:${esc(c.color)}" title="${esc(c.name)}"><span class="sb-tab-mark">${esc(c.mark)}</span><span class="sb-tab-name">${esc(c.name)}</span></button>`).join('')}</div>` : '';
  const queued = ui.pendingCasts.length ? `<div class="sb-queued"><h3>Cast when you end the turn</h3>${ui.pendingCasts.map((c, i) => `<p>${name(c.spell)}${c.tile !== undefined ? ' <span class="muted">(on the map)</span>' : ''} <button class="ink-btn small" data-uncast="${i}">Remove</button></p>`).join('')}</div>` : '';
  const aiming = ui.aiming ? `<p class="warn">Pick ${aimWord(book.find(x => x.id === ui.aiming))} on the map for ${name(ui.aiming)}. <button class="ink-btn small" id="sp-cancel">Cancel</button></p>` : '';
  const how = schools ? schools.every(s => s.mana) ? 'Learned on the trees; a cast costs mana of its school, won from its shrines.' : schools.some(s => s.mana) ? 'Learned on the trees; a cast costs mana of its school, or the power its tree has gathered.' : 'Learned on the trees; a cast is paid with the power its tree has gathered.' : 'Spells are learned like any discovery and refined like any tech; casting spends resources.';
  return `${tabs}${pagesOf(leaf, aiming + queued + (leaf.n ? '' : howSpellsWork(how)), !!tabs)}${folds(all, leaf)}<span class="sb-corners${pageLook(at.id)}${pageLook(at.id) && ' sb-framed'}" aria-hidden="true" style="${esc(coverArt())}${pageLook(at.id) ? '' : `;--school:${esc(at.color)}`}"><i></i><i></i><i></i><i></i><span class="sb-ribbon" aria-hidden="true"></span></span>`;
}
/** The book as it is laid out before it is scaled up to the window, in pixels. */
const BOOK = { w: 960, h: 740, maxW: 1120, maxH: 800, tab: 74 };
/** Size the open book to fill the window: everything in it grows together. In a low window it also covers the top bar. (Phones: the stylesheet does it.) */
export function sizeBook() {
  const open = panel.classList.contains('spellbook'), W = innerWidth, H = innerHeight, set = (k: string, v: string) => panel.style.setProperty(k, v);
  if (!open || W <= 760) { panel.classList.remove('sb-low', 'sb-side'); return; }
  const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top')) || 76, top = H < 820 ? 22 : bar + 10;
  const roomW = W - 10, roomH = H - top - 24;
  const zoom = Math.max(1, Math.min(1.8, roomH / BOOK.h, roomW / (BOOK.w + 2 * BOOK.tab)));
  const w = Math.min(BOOK.maxW, roomW / zoom - 2 * BOOK.tab), h = Math.min(BOOK.maxH, roomH / zoom);
  set('--sb-zoom', zoom.toFixed(3)); set('--sb-top', `${(top / zoom).toFixed(1)}px`); set('--sb-w', `${Math.floor(w)}px`); set('--sb-h', `${Math.floor(h)}px`);
  panel.classList.toggle('sb-low', h < 660); panel.classList.toggle('sb-side', h < 715);
}
addEventListener('resize', sizeBook);
// (a phone's pages hold fewer spells: share them out anew when the window becomes that narrow, or wide again)
matchMedia('(max-width: 760px)').addEventListener('change', () => { if (panel.classList.contains('spellbook') && !panel.hidden) renderPanel(); });
/** The small print, behind a question mark on the title page. */
function howSpellsWork(how: string): string {
  const v = ui.view!, schools = v.spellSchools;
  const when = instant() ? 'It is cast at once, on your turn: the cost is spent' : 'The cast happens when you end the turn, before anyone moves: the resources are spent then';
  return `<details class="sb-help"><summary aria-label="How spells work" title="How spells work">?</summary><div><h3>How spells work</h3><p>${how}</p><p>The number in the gem is what a cast costs, the hourglass how many turns the spell then rests, and the lozenges its tier.</p><p>Choose a spell; if it needs a target, tap it on the map (you must be able to see it, unless the spell says you need only have explored there). ${when}, and the spell rests for its cooldown. Each spell can be cast once a turn.</p>${schools ? `<p>${schools.some(s => s.mana) ? `${schools.filter(s => s.mana).map(s => s.name).join(', ')} spells cost mana of their own school. Each ${schools.filter(s => s.mana).map(s => `${s.name} Shrine`).join(', ')} on the map gives +${v.mapResources?.find(r => r.id.startsWith('shrine'))?.each.amount ?? 2} of its mana a turn while it lies in one of your cities' land. ${v.mechanics.schoolDynasty ? 'Your ruler brings mana too: Holy for Grace, Death for Malice, Nature for Bloom. ' : ''}Unspent mana is kept. ` : ''}${schools.some(s => !s.mana) ? `${schools.filter(s => !s.mana).map(s => s.name).join(', ')} spells are paid with the power their tree has gathered toward its next discovery, so a cast sets that discovery back. ` : ''}A unit called up by a spell acts from your next turn.</p></div></details>` : `<p>Pondering a spell you know (or, with Science, picking a refinement) makes it stronger, cheaper, quicker or farther-reaching.</p></div></details>`}`;
}
/** Say what became of a cast, now that the book is closed over it. */
const castNote = (name: string) => toast(instant() ? `${name} is cast.` : `${name} will be cast when you end the turn.`, 2500);
/** Moves at once: a spell is cast right away; otherwise it waits for the end of the turn. */
function castOrQueue(cast: { spell: string; tile?: number }) {
  const v = ui.view!;
  if (instant() && v.turnOrder?.active === v.me) { ui.session!.move!({ player: v.me, units: [], cities: [], casts: [cast] }); return; }
  ui.pendingCasts.push(cast);
}
export function wireSpells() {
  void firstOpening(() => { const all = leaves(), at = openNow(all); return all.filter(l => l !== at).map(l => pagesOf(l)).join('') + all.map(l => folds(all, l)).join(''); });
  livePages(panel.querySelector('.sb-pages[class*="sb-look-"]')?.className.match(/sb-look-(\w+)/)?.[1] ?? '');
  panel.querySelectorAll<HTMLButtonElement>('[data-cast]').forEach(b => { b.onclick = () => {
    if (isBurning()) return;
    burnSpell(b.closest<HTMLElement>('.sb-spell')!, whole => {
      // (closed, or the turn moved on, while the ink was burning: nothing is cast)
      const sp = ui.view?.spells?.find(x => x.id === b.dataset.cast);
      if (!whole || !sp || sp.problem || ui.submitted) return;
      // the book closes: the spell is on its way, or waits for a tap on the map
      ui.selection = null;
      if (sp.target === 'realm' || sp.target === 'army') { castOrQueue({ spell: sp.id }); castNote(sp.name); drawTop(); }
      else { ui.aiming = sp.id; toast(`Pick ${aimWord(sp)} for ${sp.name}. Esc to cancel.`, 8000); }
      renderPanel();
    });
  }; });
  panel.querySelectorAll<HTMLButtonElement>('[data-uncast]').forEach(b => { b.onclick = () => { ui.pendingCasts.splice(Number(b.dataset.uncast), 1); drawTop(); renderPanel(); }; });
  panel.querySelectorAll<HTMLButtonElement>('[data-chapter]').forEach(b => { b.onclick = () => {
    const fold = b.classList.contains('next') ? ':scope > .sb-folds > .next' : b.classList.contains('prev') ? ':scope > .sb-folds > .prev' : '.sb-tab.on';
    const all = leaves(), from = all.indexOf(openNow(all)), n = Number(b.dataset.leaf ?? 0), to = all.findIndex(l => l.of.id === b.dataset.chapter && l.n === n);
    if (from === to || to < 0) return;
    const old = keepPages(); openAt = all[to].of.id; openLeaf = n; renderPanel(); turnPage(old, to > from);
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
  ui.aiming = null; hideToast(); castNote(sp.name);
  drawTop(); renderPanel();
}
