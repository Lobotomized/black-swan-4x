// The client: the civics panel.
import { esc } from '../cards';
import { pendingCivics } from '../orders';
import { ui } from '../state';

// ---------------- Civics
/** Civics: the decisions open now, where your realm stands on each axis, and what you settled. */
export function civicsPanel(): string {
  const cv = ui.view!.civics!;
  let h = `<h2>Civics</h2>`;
  if (cv.open.length) {
    h += `<p class="warn">${cv.open.length === 1 ? 'A decision waits' : `${cv.open.length} decisions wait`}. Each choice lasts for good and moves your realm along its ideals.</p>`;
    for (const c of cv.open) {
      const pick = pendingCivics.get(c.id);
      h += `<div class="branch"><h4>${esc(c.name)}</h4><div class="civic-opts">${c.options.map((o, k) => `<button class="civic-opt ${pick === k ? 'sel' : ''}" data-civic="${c.id}" data-choice="${k}" ${ui.submitted ? 'disabled' : ''}><b>${esc(o.name)}</b><span>${esc(o.text)}</span><small>Leans ${esc(o.shifts)}</small></button>`).join('')}</div></div>`;
    }
    if (pendingCivics.size) h += `<p class="muted small">Your choices take hold when you end the turn.</p>`;
  } else h += `<p class="muted">No decision waits now.${cv.next ? ` The next opens ${esc(cv.next)}.` : ''}</p>`;
  h += `<h3>Ideals</h3>`;
  for (const a of cv.axes) {
    const pct = 50 + (a.value / 10) * 50;
    h += `<div class="axis"><div class="axis-row"><span class="${a.value < 0 ? 'lean' : ''}">${esc(a.poles[0])}</span><div class="axis-bar"><div class="axis-mid"></div><div class="axis-dot" style="left:${pct}%"></div></div><span class="${a.value > 0 ? 'lean' : ''}">${esc(a.poles[1])}</span></div>`;
    const held = a.effects.filter(e => e.active);
    h += `<p class="small ${held.length ? '' : 'muted'}">${held.length ? held.map(e => `<b>${esc(a.poles[e.pole])}</b>: ${esc(e.text)}`).join(' ') : `Lean ${a.effects[0].step} toward a side for its first ideal, ${a.effects[1].step} for its second.`}</p></div>`;
  }
  if (cv.decided.length) h += `<h3>Settled</h3><ul class="abilities">${cv.decided.map(d => `<li>${esc(d.name)}: <b>${esc(d.option)}</b>. <span class="small">${esc(d.text)}</span></li>`).join('')}</ul>`;
  h += `<details class="how"><summary>How civics work</summary><p>Now and then, as you make discoveries or found cities, your realm faces a decision between two options. The option you pick keeps its effect for good, and moves your realm along one or two of four axes: ${esc(cv.axes.map(a => `${a.poles[0]} or ${a.poles[1]}`).join(', '))}. Lean 3 toward a side and you gain its first ideal; lean 6 and you gain its second. Drift back, and they go.</p></details>`;
  return h;
}
