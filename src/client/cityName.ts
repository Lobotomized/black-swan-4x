// The client: Name your cities. Founding a city first asks its name, with a rolled one filled in.
import { CITY_A, CITY_B, CITY_C } from '../core/base/naming';
import { CITY_NAME_MAX, cleanCityName } from '../core/mech/cityNames';
import { esc } from './cards';
import { overlay, ui } from './state';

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

/** Ask the name of the city a settler founds. Resolves to the name, or null if the player calls the founding off. */
export function askCityName(suggested = suggestCityName()): Promise<string | null> {
  return new Promise(resolve => {
    overlay.innerHTML = `<form class="sheet city-name" id="cn-form" autocomplete="off">
      <h3>Found a city</h3>
      <label class="city-name-label" for="cn-input">Name it</label>
      <div class="city-name-row"><input class="ink" id="cn-input" maxlength="${CITY_NAME_MAX}" value="${esc(suggested)}" enterkeyhint="done" spellcheck="false" />
        <button type="button" class="ink-btn small" id="cn-roll" title="Roll another name">⚄ Roll</button></div>
      <div class="row city-name-actions"><button type="submit" class="ink-btn primary">Found city</button><button type="button" class="ink-btn" id="cn-cancel">Cancel</button></div>
    </form>`;
    overlay.hidden = false;
    const form = overlay.querySelector<HTMLFormElement>('#cn-form')!, input = overlay.querySelector<HTMLInputElement>('#cn-input')!;
    const done = (v: string | null) => { overlay.hidden = true; overlay.innerHTML = ''; overlay.onclick = null; resolve(v); };
    form.onsubmit = e => { e.preventDefault(); done(cleanCityName(input.value) ?? suggested); };
    overlay.querySelector<HTMLButtonElement>('#cn-cancel')!.onclick = () => done(null);
    overlay.querySelector<HTMLButtonElement>('#cn-roll')!.onclick = () => { input.value = suggestCityName(); input.focus(); input.select(); };
    input.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); done(null); } };
    overlay.onclick = e => { if (e.target === overlay) done(null); };
    input.focus(); input.select();
  });
}
