// The client: overlays: handoff, lobby, game over.
import { PLAYER_COLORS } from '../gen/game';
import { esc } from './cards';
import { lookOf } from './looks';
import { pagesSection, wirePagesSection } from './eventPages';
import { showMenu } from './menu';
import { closeScreen } from './screens';
import { LocalSession, type SessionEvent } from './session';
import { $, overlay, panel, renderer, topbar, ui } from './state';

// ---------------------------------------------------------------- overlays: menu, handoff, lobby, game over
export function showOverlay(html: string, size = '', keepScroll = false) {
  closeScreen();
  // re-rendering the same screen (the menu after a choice) keeps where you were scrolled to, and open sections open
  const oldSheet = overlay.querySelector<HTMLElement>('.sheet');
  const sheetTop = keepScroll && !overlay.hidden ? oldSheet?.scrollTop ?? 0 : 0;
  const overlayTop = keepScroll && !overlay.hidden ? overlay.scrollTop : 0;
  const open = keepScroll ? [...overlay.querySelectorAll<HTMLDetailsElement>('details[open]')].map(d => d.className) : [];
  overlay.innerHTML = `<div class="sheet ${size}">${html}</div>`;
  overlay.classList.remove('menu-veil');
  overlay.hidden = false;
  for (const cls of open) overlay.querySelectorAll<HTMLDetailsElement>('details').forEach(d => { if (d.className === cls) d.open = true; });
  const sheet = overlay.querySelector<HTMLElement>('.sheet');
  if (sheet) sheet.scrollTop = sheetTop;
  overlay.scrollTop = overlayTop;
}
export function showHandoff(name: string, color: string) {
  topbar.hidden = true; panel.hidden = true; $("rules").hidden = true; ui.rulesKey = ""; closeScreen();
  ui.view = null;
  renderer.view = null;
  showOverlay(`<h1 style="color:${color}">${esc(name)}</h1><div class="tag">Pass the device to ${esc(name)}. Others, look away.</div><div class="center"><button class="ink-btn primary" id="h-go">I am ${esc(name)}</button></div>`);
  $('h-go').onclick = () => (ui.session as LocalSession).reveal();
}
export function showLobby(e: Extract<SessionEvent, { type: 'lobby' }>) {
  showOverlay(`<h1>LOBBY</h1><div class="tag">Share this code: <b style="font-size:22px;letter-spacing:3px">${esc(e.code)}</b></div>
    <div class="stack">${e.seats.map((s, i) => `<div class="seat"><span class="swatch" style="background:${PLAYER_COLORS[i]}"></span>${esc(s.name)} ${s.isAI ? '<i class="muted">(AI)</i>' : s.taken ? (i === e.you ? '<i>(you)</i>' : '<i>joined</i>') : '<i class="muted">waiting…</i>'}</div>`).join('')}</div>
    <p class="muted center">The game starts when every seat is filled.</p>`);
}
export function showGameOver() {
  const v = ui.view!;
  const won = v.winner === v.me;
  const w = v.winner !== null && v.winner >= 0 ? v.players[v.winner] : null;
  const how: Record<string, string> = { conquest: 'stands alone', 'last standing': 'is the last realm standing', dominion: 'wins by Dominion', centre: 'holds the centre', food: 'wins by Food surplus', stockpile: 'wins by Stockpile', score: 'has the highest score' };
  if (lookOf('victory', v.seed) === 'on') { setTimeout(() => showIlluminated(how), 900); return; }
  setTimeout(() => {
    showOverlay(`<h1>${won ? 'VICTORY' : 'THE END'}</h1><div class="tag">${w ? `${esc(w.name)} ${how[v.winReason ?? 'conquest'] ?? 'wins'} after ${v.turn - 1} turns.` : 'No one remains.'}</div>
      ${pagesSection(v)}<p class="center muted">The map is now fully revealed. A new match will hold a world and a body of knowledge no one has seen before.</p>
      <div class="center row" style="justify-content:center"><button class="ink-btn" id="g-look">Look at the map</button><button class="ink-btn primary" id="g-new">New match</button></div>`);
    wirePagesSection(overlay, v);
    $('g-look').onclick = () => { overlay.hidden = true; };
    $('g-new').onclick = () => showMenu();
  }, 900);
}
export function showDefeat() {
  showOverlay(`<h1>DEFEAT</h1><div class="tag">Your capital has fallen.</div><div class="center row" style="justify-content:center">
    ${ui.session?.kind === 'local' ? '<button class="ink-btn" id="d-watch">Watch the rest</button>' : ''}<button class="ink-btn primary" id="d-new">New match</button></div>`);
  const w = document.getElementById('d-watch');
  if (w) w.onclick = () => { overlay.hidden = true; ui.session?.autoplay?.(); };
  $('d-new').onclick = () => showMenu();
}

const ORDINAL = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
/** Victory screen, Illuminated (start menu): the end of the match as a page of an illuminated manuscript. A look only. */
function showIlluminated(how: Record<string, string>) {
  const v = ui.view!;
  const won = v.winner === v.me;
  const w = v.winner !== null && v.winner >= 0 ? v.players[v.winner] : null;
  const turns = Math.max(1, v.turn - 1);
  const tale = w ? `In the ${ORDINAL(turns)} year of the reckoning, ${esc(w.name)} ${how[v.winReason ?? 'conquest'] ?? 'wins'}, and the chart of the world is closed.` : `In the ${ORDINAL(turns)} year of the reckoning, the last of the realms fell, and no one remained to read the chart.`;
  const initial = tale.charAt(0), rest = tale.slice(1);
  const realms = [...v.players].sort((a, b) => Number(b.id === v.winner) - Number(a.id === v.winner) || Number(b.alive) - Number(a.alive) || a.id - b.id);
  const rows = realms.map(p => {
    const cities = v.cities.filter(c => c.owner === p.id).length, units = v.units.filter(u => u.owner === p.id).length;
    const fate = p.id === v.winner ? 'Victor' : p.alive ? 'Endured' : 'Fallen';
    return `<tr class="${p.id === v.winner ? 'victor' : p.alive ? '' : 'fallen'}"><td><span class="swatch" style="background:${p.color}"></span>${esc(p.name)}${p.id === v.me ? ' <i>(you)</i>' : ''}</td><td>${fate}</td><td>${cities}</td><td>${units}</td></tr>`;
  }).join('');
  const learned = v.knowledge.length;
  const deeds = `Your realm learned ${learned} ${learned === 1 ? 'discovery' : 'discoveries'}${v.upgrades.length ? ` and made ${v.upgrades.length} ${v.upgrades.length === 1 ? 'refinement' : 'refinements'}` : ''}${v.cities.some(c => c.mine) ? `, and holds ${v.cities.filter(c => c.mine).length} ${v.cities.filter(c => c.mine).length === 1 ? 'city' : 'cities'} at the end` : ''}.`;
  showOverlay(`<div class="illum-body">
      <div class="illum-kicker">Here endeth the chronicle</div>
      <h1>${won ? 'Victory' : w ? 'The End' : 'Desolation'}</h1>
      <p class="illum-tale"><span class="dropcap" aria-hidden="true">${esc(initial)}</span><span class="sr-only">${esc(initial)}</span>${rest}</p>
      <div class="illum-rule" aria-hidden="true">❦</div>
      <table class="illum-roll"><thead><tr><th>Realm</th><th>Fate</th><th>Cities</th><th>Armies</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="illum-deeds">${esc(deeds)}</p>
      ${pagesSection(v)}
      <p class="center muted">The map is now fully revealed. A new match will hold a world and a body of knowledge no one has seen before.</p>
      <div class="center row" style="justify-content:center"><button class="ink-btn" id="g-look">Look at the map</button><button class="ink-btn primary" id="g-new">New match</button></div>
    </div>`, 'illuminated');
  wirePagesSection(overlay, v);
  $('g-look').onclick = () => { overlay.hidden = true; };
  $('g-new').onclick = () => showMenu();
}
