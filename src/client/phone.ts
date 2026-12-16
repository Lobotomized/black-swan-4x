// Phone layout: on a narrow screen the map comes first. The top bar is one slim row (the realm and turn, then the
// points and resources, which scroll sideways), the buttons sit in a dock at the bottom (Menu, Next unit, End turn)
// with every other button in the Menu, the strip of rules is behind a button in the Menu, and the card at the bottom
// folds down to its title. A layout only: the computer's layout is left exactly as it was.
import { $, canvas, panel, topbar, ui } from './state';

/** Phones and narrow windows (the stylesheet's own break). */
export const narrowScreen = () => typeof window !== 'undefined' && window.innerWidth <= 760;

const actions = () => topbar.querySelector<HTMLElement>('.actions');
/** The buttons that stay in the dock; the rest go in the Menu. */
const DOCKED = ['btn-more', 'btn-idle', 'btn-end', 'clock'];

let wired = false;
/** The card folded down to its title, and what it showed when it was folded or opened. */
let folded = false;
let foldedFor: string | null = null;

/** What the card shows: a new selection opens it again. */
const cardKey = () => JSON.stringify(ui.selection ?? null);

function setMenu(open: boolean) {
  document.body.classList.toggle('more-open', open);
  $('btn-more')?.setAttribute('aria-expanded', String(open));
  layoutPhone();
}

function setFolded(f: boolean) {
  folded = f;
  foldedFor = cardKey();
  panel.classList.toggle('folded', f);
  const h = panel.querySelector<HTMLButtonElement>('.sheet-grip');
  if (h) { h.setAttribute('aria-expanded', String(!f)); h.title = f ? 'Show the card' : 'Fold the card down'; }
  layoutPhone();
}

/** The grip at the top of the card (phones only; the stylesheet hides it on a computer). Put back each time the card is redrawn. */
function addGrip() {
  if (panel.querySelector('.sheet-grip')) return;
  const g = document.createElement('button');
  g.type = 'button'; g.className = 'sheet-grip'; g.setAttribute('aria-label', 'Fold or show the card');
  g.onclick = e => { e.stopPropagation(); setFolded(!folded); };
  panel.prepend(g);
  // a new card opens; the hint shown with nothing selected starts folded, so the map is free on the first turn
  const key = cardKey();
  if (key !== foldedFor) { folded = !ui.selection; foldedFor = key; }
  panel.classList.toggle('folded', folded);
  g.setAttribute('aria-expanded', String(!folded));
  g.title = folded ? 'Show the card' : 'Fold the card down';
}

function wire() {
  if (wired) return;
  const act = actions();
  if (!act) return;
  wired = true;
  // the Menu button and the Rules button live in the bar's own markup only on a phone (hidden on a computer)
  const more = document.createElement('button');
  more.id = 'btn-more'; more.type = 'button'; more.className = 'ink-btn phone-only'; more.textContent = '☰ Menu';
  more.title = 'Every other button'; more.setAttribute('aria-expanded', 'false');
  more.onclick = () => setMenu(!document.body.classList.contains('more-open'));
  act.prepend(more);
  const rules = document.createElement('button');
  rules.id = 'btn-rules'; rules.type = 'button'; rules.className = 'ink-btn phone-only'; rules.textContent = 'Rules in play';
  rules.title = 'Show the marks for the rules in play';
  rules.onclick = () => { document.body.classList.toggle('rules-open'); layoutPhone(); };
  act.insertBefore(rules, $('btn-end'));
  // a button in the Menu closes it once used; so does a touch on the map
  act.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button');
    if (b && !DOCKED.includes(b.id) && document.body.classList.contains('more-open')) setMenu(false);
  });
  canvas.addEventListener('pointerdown', () => { if (document.body.classList.contains('more-open')) setMenu(false); });
  // a folded card opens on a tap anywhere on it
  panel.addEventListener('click', e => { if (folded && narrowScreen() && !(e.target as HTMLElement).closest('.close, .sheet-grip')) { e.preventDefault(); e.stopPropagation(); setFolded(false); } }, true);
  // the card's grip, after every redraw of the card
  new MutationObserver(() => { if (!panel.hidden) addGrip(); layoutPhone(); }).observe(panel, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  addEventListener('resize', layoutPhone);
}

/** Called after the top bar is drawn: the dock's height for the card and messages above it, and a mark on Menu when
 *  a button inside it wants attention. On a computer it only keeps the space for the rules strip, as before. */
export function layoutPhone() {
  wire();
  const root = document.documentElement.style, rules = document.getElementById('rules');
  if (!narrowScreen()) {
    document.body.classList.remove('more-open', 'rules-open');
    if (rules && !rules.hidden) root.setProperty('--rules-h', `${rules.getBoundingClientRect().height + 8}px`);
    root.setProperty('--dock-h', '0px');
    return;
  }
  const act = actions();
  const dock = act && !topbar.hidden ? act.getBoundingClientRect().height : 0;
  // the dock's own row (without the open Menu), so the card does not jump when the Menu opens
  const row = act ? Math.max(0, ...[...act.children].filter(c => DOCKED.includes(c.id) && !(c as HTMLElement).hidden).map(c => act.getBoundingClientRect().bottom - c.getBoundingClientRect().top)) : 0;
  const dockH = document.body.classList.contains('more-open') ? row : dock;
  root.setProperty('--dock-h', `${Math.round(dockH)}px`);
  const rulesH = rules && !rules.hidden && document.body.classList.contains('rules-open') ? rules.getBoundingClientRect().height + 6 : 0;
  root.setProperty('--rules-h', `${Math.round(dockH + rulesH)}px`);
  const more = document.getElementById('btn-more');
  if (more && act) {
    const waiting = [...act.querySelectorAll<HTMLElement>('.must-ponder')].some(b => !DOCKED.includes(b.id) && !b.hidden);
    more.classList.toggle('calls', waiting);
  }
}
