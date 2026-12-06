// The client: the draft panel.
import type { Mechanics } from '../../core/types';
import { esc } from '../cards';
import { TOGGLES } from '../options';
import { ui } from '../state';
import { RULE_MARK } from '../topbar';

/** Draft mode: the cards the match dealt, face up. */
export function dealPanel(): string {
  const v = ui.view!;
  const ids = (v.dealt ?? []) as (keyof Mechanics)[];
  let h = `<h2>The deal</h2><div class="meta">${ids.length} rules for this match, dealt before turn 1</div>`;
  h += `<div class="deal">${ids.map((id, i) => `<div class="deal-card" style="animation-delay:${i * 90}ms"><div class="deal-mark">${RULE_MARK[id] ?? '•'}</div><div class="deal-title">${esc(TOGGLES[id]?.title ?? id)}</div><div class="deal-help">${esc(TOGGLES[id]?.help ?? '')}</div></div>`).join('')}</div>`;
  h += `<p class="muted">Every other option the deal draws from is off. The rules strip at the bottom keeps them all in view.</p>`;
  h += `<div class="center"><button class="ink-btn primary" id="deal-begin">Begin</button></div>`;
  return h;
}
