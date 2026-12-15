// The client: Name your cities. Founding a city first asks its name, with a rolled one filled in.
// With the City naming box look on Charter, the box is a founding charter: a flowing hand with a quill, a carved die
// for Roll, a picture of the tile with its name ribbon, and a wax seal in the realm's colour; the name is then inked
// onto the map. Nothing moves with Animations off or reduce motion set on the device.
import { CITY_A, CITY_B, CITY_C } from '../core/base/naming';
import { CITY_NAME_MAX, cleanCityName } from '../core/mech/cityNames';
import { esc } from './cards';
import { lookOf } from './looks';
import { canvas, overlay, renderer, ui } from './state';

/** Is Name your cities in play in this match? */
export const namingCities = () => !!ui.view?.mechanics.cityNames;

/** A rolled name, the same kind the game gives, that no city you can see has yet. */
export function suggestCityName(): string {
  const taken = new Set(ui.view?.cities.map(c => c.name) ?? []);
  const pick = (a: string[]) => a[Math.floor(Math.random() * a.length)];
  let name = '';
  for (let i = 0; i < 20 && (!name || taken.has(name)); i++) name = pick(CITY_A) + pick(CITY_B) + pick(CITY_C);
  return name;
}

/** Ask the name of the city a settler founds on `tile`. Resolves to the name, or null if the player calls the founding off. */
export function askCityName(opts: { suggested?: string; tile?: number } = {}): Promise<string | null> {
  const suggested = opts.suggested ?? suggestCityName();
  const v = ui.view;
  const charter = !!v && lookOf('charter', v.seed) === 'on';
  return charter ? askCharter(suggested, opts.tile) : askPlain(suggested);
}

function askPlain(suggested: string): Promise<string | null> {
  return new Promise(resolve => {
    overlay.innerHTML = `<form class="sheet city-name" id="cn-form" autocomplete="off">
      <h3>Found a city</h3>
      <label class="city-name-label" for="cn-input">Name it</label>
      <div class="city-name-row"><input class="ink" id="cn-input" maxlength="${CITY_NAME_MAX}" value="${esc(suggested)}" enterkeyhint="done" spellcheck="false" />
        <button type="button" class="ink-btn small" id="cn-roll" title="Roll another name">⚄ Roll</button></div>
      <div class="row city-name-actions"><button type="submit" class="ink-btn primary">Found city</button><button type="button" class="ink-btn" id="cn-cancel">Cancel</button></div>
    </form>`;
    const { input, done } = wire(resolve, suggested);
    overlay.querySelector<HTMLButtonElement>('#cn-roll')!.onclick = () => { input.value = suggestCityName(); input.focus(); input.select(); };
    overlay.querySelector<HTMLFormElement>('#cn-form')!.onsubmit = e => { e.preventDefault(); done(cleanCityName(input.value) ?? suggested); };
  });
}

/** The box's shared wiring: Cancel, Escape and a tap outside call it off. */
function wire(resolve: (v: string | null) => void, suggested: string) {
  overlay.hidden = false;
  const input = overlay.querySelector<HTMLInputElement>('#cn-input')!;
  let closed = false;
  const done = (v: string | null) => { if (closed) return; closed = true; overlay.hidden = true; overlay.innerHTML = ''; overlay.onclick = null; overlay.classList.remove('charter-veil'); resolve(v); };
  overlay.querySelector<HTMLButtonElement>('#cn-cancel')!.onclick = () => done(null);
  input.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); done(null); } };
  overlay.onclick = e => { if (e.target === overlay) done(null); };
  input.focus(); input.select();
  void suggested;
  return { input, done };
}

// ---------------------------------------------------------------- the charter
/** The pips of a die face, 1-6, on a 0..24 square. */
const PIPS: Record<number, [number, number][]> = {
  1: [[12, 12]], 2: [[7, 7], [17, 17]], 3: [[7, 7], [12, 12], [17, 17]], 4: [[7, 7], [17, 7], [7, 17], [17, 17]],
  5: [[7, 7], [17, 7], [12, 12], [7, 17], [17, 17]], 6: [[7, 6], [17, 6], [7, 12], [17, 12], [7, 18], [17, 18]],
};
const dieFace = (n: number) => `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1.5" y="1.5" width="21" height="21" rx="4.5" class="die-body"/><path d="M4 4.5 Q12 2.5 20 4.5" class="die-grain"/><path d="M4 19.5 Q12 21.5 20 19.5" class="die-grain"/>${PIPS[n].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.1" class="die-pip"/>`).join('')}</svg>`;
const QUILL = `<svg viewBox="0 0 40 40" aria-hidden="true"><path class="q-vane" d="M37 2 C25 4 14 13 8 27 L12 29 C19 17 28 9 37 2 Z"/><path class="q-shaft" d="M37 2 C27 10 17 20 7 33"/><path class="q-nib" d="M8 27 L4 37 L12 29 Z"/></svg>`;
/** A blot of wax: a wavy ring round the realm's initial. */
function sealSVG(initial: string) {
  const pts: string[] = [];
  for (let i = 0; i <= 36; i++) { const a = (i / 36) * Math.PI * 2, r = 46 + (i % 2 ? 3.2 : -1.5) + Math.sin(i * 1.7) * 1.4; pts.push(`${(50 + Math.cos(a) * r).toFixed(1)},${(50 + Math.sin(a) * r).toFixed(1)}`); }
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><polygon points="${pts.join(' ')}" class="wax"/><circle cx="50" cy="50" r="33" class="wax-ring"/><circle cx="50" cy="50" r="27" class="wax-ring thin"/><text x="50" y="62" text-anchor="middle" class="wax-letter">${esc(initial)}</text><ellipse cx="38" cy="30" rx="12" ry="6" class="wax-shine"/></svg>`;
}

function askCharter(suggested: string, tile: number | undefined): Promise<string | null> {
  const v = ui.view!, me = v.players.find(p => p.id === v.me);
  const lively = renderer.lively(v);
  const color = me?.color ?? '#8c2b1e', realm = me?.name ?? 'Your realm';
  return new Promise(resolve => {
    overlay.classList.add('charter-veil');
    overlay.innerHTML = `<form class="charter${lively ? ' lively' : ''}" id="cn-form" autocomplete="off" style="--seal:${esc(color)}">
      <div class="ch-rod top" aria-hidden="true"></div>
      <div class="ch-body">
        <div class="ch-title">Charter of Founding</div>
        <p class="ch-decree">Be it known that <b>${esc(realm)}</b>, in turn ${v.turn}, raises a city upon this ground, to be called</p>
        <div class="ch-main">
          ${tile !== undefined ? `<figure class="ch-preview" aria-hidden="true"><canvas width="192" height="192"></canvas><span class="ch-mark">${cityMark()}</span><figcaption class="ch-ribbon"><span id="cn-ribbon"></span></figcaption></figure>` : ''}
          <div class="ch-write">
            <label class="sr-only" for="cn-input">City name</label>
            <div class="ch-line"><input id="cn-input" class="ch-name" maxlength="${CITY_NAME_MAX}" value="${esc(suggested)}" enterkeyhint="done" spellcheck="false" autocapitalize="words" /><span class="ch-measure" aria-hidden="true"></span><span class="ch-quill" aria-hidden="true">${QUILL}</span><span class="ch-stroke" aria-hidden="true"></span></div>
            <button type="button" class="ch-die" id="cn-roll" title="Roll another name" aria-label="Roll another name">${dieFace(1 + Math.floor(Math.random() * 6))}</button>
          </div>
        </div>
        <div class="ch-foot">
          <div class="ch-actions"><button type="submit" class="ink-btn primary" id="cn-ok">Found city</button><button type="button" class="ink-btn" id="cn-cancel">Cancel</button></div>
          <div class="ch-seal" aria-hidden="true">${sealSVG((realm.trim()[0] ?? '✦').toUpperCase())}</div>
        </div>
      </div>
      <div class="ch-rod bottom" aria-hidden="true"></div>
    </form>`;
    const { input, done } = wire(resolve, suggested);
    const form = overlay.querySelector<HTMLFormElement>('#cn-form')!;
    const measure = form.querySelector<HTMLElement>('.ch-measure')!, quill = form.querySelector<HTMLElement>('.ch-quill')!, stroke = form.querySelector<HTMLElement>('.ch-stroke')!;
    const ribbon = form.querySelector<HTMLElement>('#cn-ribbon');
    // the quill sits at the end of the writing, and an ink line runs under it
    const follow = (scratch: boolean) => {
      const text = input.value || ' ';
      measure.textContent = text;
      const w = Math.min(measure.offsetWidth, input.clientWidth - 4);
      quill.style.transform = `translateX(${w}px)`;
      stroke.style.width = `${w}px`;
      if (ribbon) ribbon.textContent = cleanCityName(input.value) ?? suggested;
      if (scratch && lively) { quill.classList.remove('scratch'); void quill.offsetWidth; quill.classList.add('scratch'); }
    };
    input.addEventListener('input', () => follow(true));
    if (document.fonts?.ready) void document.fonts.ready.then(() => follow(false));
    follow(false);
    if (tile !== undefined) drawPreview(form.querySelector('canvas')!, tile);
    // Roll: the die tumbles and lands on a new face, and a new name is written
    const die = form.querySelector<HTMLButtonElement>('#cn-roll')!;
    die.onclick = () => {
      const next = () => { die.innerHTML = dieFace(1 + Math.floor(Math.random() * 6)); input.value = suggestCityName(); follow(true); input.focus(); input.select(); };
      if (!lively) { next(); return; }
      die.classList.remove('tumble'); void die.offsetWidth; die.classList.add('tumble');
      setTimeout(next, 260);
    };
    // Found city: the seal stamps down, then the box goes and the name is inked onto the map
    form.onsubmit = e => {
      e.preventDefault();
      const name = cleanCityName(input.value) ?? suggested;
      if (form.classList.contains('sealed')) return;
      form.classList.add('sealed');
      const finish = () => { if (tile !== undefined && lively) renderer.inkCityName(tile); done(name); };
      if (lively) setTimeout(finish, 720); else finish();
    };
  });
}

/** A small inked city: walls and three towers, in the realm's colour. */
function cityMark() {
  return `<svg viewBox="0 0 40 40"><path class="cm-wall" d="M6 34 L6 22 L10 22 L10 18 L14 18 L14 22 L17 22 L17 12 L20 8 L23 12 L23 22 L26 22 L26 18 L30 18 L30 22 L34 22 L34 34 Z"/><path class="cm-gate" d="M17 34 L17 28 Q20 24 23 28 L23 34"/><path class="cm-flag" d="M20 8 L20 2 L26 4 L20 6"/></svg>`;
}

/** The picture of the tile: the map around the settler, cut from the map as it is drawn now. */
function drawPreview(target: HTMLCanvasElement, tile: number) {
  const g = ui.grid, ctx = target.getContext('2d');
  if (!g || !ctx) return;
  const pts = g.polygon(tile).map(p => renderer.toScreen(p));
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 2.1;
  const k = canvas.width / Math.max(1, canvas.getBoundingClientRect().width);
  ctx.fillStyle = '#eadcb8'; ctx.fillRect(0, 0, target.width, target.height);
  try { ctx.drawImage(canvas, (cx - size / 2) * k, (cy - size / 2) * k, size * k, size * k, 0, 0, target.width, target.height); } catch { /* the map isn't drawn yet */ }
  // the tile itself, ringed in ink
  const s = target.width / size;
  ctx.beginPath();
  pts.forEach((p, i) => { const x = (p.x - cx) * s + target.width / 2, y = (p.y - cy) * s + target.height / 2; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
  ctx.closePath(); ctx.lineWidth = 3; ctx.strokeStyle = '#2a1d12'; ctx.setLineDash([7, 5]); ctx.stroke();
}
