// Opening panels (Screens and effects): a look only. When the side panel, a full screen, a screen's card, a box over the
// map or a note goes from hidden to shown, it slides or unfurls into place; Pop in (the default) leaves them as they
// were. The motion is CSS (body[data-panel-motion] and the .pm-in class), short, and never waits or blocks a tap.
import { reducedMotion } from './motion';

/** What moves: the side panel, full screens and their cards, the box over the map (its sheet), and the notes. */
const MOVING = '#panel, #screen, .screen-card, #overlay, #toast, #found-note';
const MOTION_MS = 420;

/** Play the opening once on an element that has just been shown. */
export function playOpening(el: HTMLElement) {
  const kind = document.body.dataset.panelMotion;
  if (kind !== 'slide' && kind !== 'unfurl' || reducedMotion()) return;
  el.classList.remove('pm-in');
  void el.offsetWidth; // restart the animation if it was still running
  el.classList.add('pm-in');
  const done = () => el.classList.remove('pm-in');
  el.addEventListener('animationend', e => { if (e.target === el || e.target === el.firstElementChild) done(); }, { once: true });
  setTimeout(done, MOTION_MS);
}

/** Watch the page for panels that open (hidden taken off). A re-drawn panel that stays open does not move again. */
export function watchPanels(root: HTMLElement = document.getElementById('app') ?? document.body) {
  if (typeof MutationObserver === 'undefined') return;
  new MutationObserver(list => {
    for (const m of list) {
      const el = m.target as HTMLElement;
      if (m.oldValue === null || el.hidden || !el.matches(MOVING)) continue;
      playOpening(el);
    }
  }).observe(root, { attributes: true, attributeFilter: ['hidden'], attributeOldValue: true, subtree: true });
}
