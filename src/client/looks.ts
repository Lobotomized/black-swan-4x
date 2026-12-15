// Screens and effects (start menu): panels and type, dice, the flourish for a new discovery, the turn transition and the
// victory screen. Each is a look only: it changes nothing in play, and its first choice (Classic or Off) is the game as it was.
// Random is settled by the match seed, so a match keeps the same look all the way through.
import { esc } from './cards';
import { seeded } from './ink';
import { reducedMotion } from './motion';

export type LookId = 'panels' | 'dice' | 'flourish' | 'turnSweep' | 'victory' | 'charter';
interface LookChoice { id: string; label: string; now: string }
interface LookDef { title: string; help: string; salt: number; choices: LookChoice[] }

export const LOOKS: Record<LookId, LookDef> = {
  panels: {
    title: 'Panels and type', help: 'How the tree, city and diplomacy screens and the side panel are dressed. Only the look changes.', salt: 0x9a11,
    choices: [
      { id: 'off', label: 'Classic', now: 'Plain paper panels with a single ink rule, and the usual book type.' },
      { id: 'on', label: 'Engraved', now: 'One engraved display face for every title, and a shared panel style: aged paper, a double ink rule with corner flourishes and an ornament under each heading, on the knowledge and skill trees, the city panel, diplomacy and every other sheet.' },
      { id: 'random', label: 'Random', now: 'Classic or Engraved, decided by the match seed.' },
    ],
  },
  dice: {
    title: 'Dice', help: 'How dice are drawn, in panels and in battles on the map. Only the look changes.', salt: 0xd1ce,
    choices: [
      { id: 'off', label: 'Classic', now: 'Plain paper dice; an upgraded face has a blue ring.' },
      { id: 'bone', label: 'Bone', now: 'Dice carved from yellowed bone, with a gold glow on every face an upgrade changed. A face set aside on home ground (a Wild Boar in a forest) is still struck out.' },
      { id: 'wood', label: 'Wood', now: 'Dice carved from grained wood, with a gold glow on every face an upgrade changed. A face set aside on home ground (a Wild Boar in a forest) is still struck out.' },
      { id: 'random', label: 'Random', now: 'Classic, Bone or Wood, decided by the match seed.' },
    ],
  },
  flourish: {
    title: 'Discovery flourish', help: 'A short mark when your realm learns something. Only the look changes.', salt: 0xf10a,
    choices: [
      { id: 'off', label: 'Off', now: 'Discoveries are told only in the research note, as before.' },
      { id: 'on', label: 'On', now: 'When you learn a discovery, an inked flourish draws itself around its name at the top of the screen for about two seconds. It never blocks a tap. With reduce motion set on your device it just appears and fades.' },
      { id: 'random', label: 'Random', now: 'On or Off, decided by the match seed.' },
    ],
  },
  turnSweep: {
    title: 'Turn transition', help: 'A sweep across the screen as a new turn begins. Only the look changes.', salt: 0x7e2b,
    choices: [
      { id: 'off', label: 'Off', now: 'The new turn simply appears, as before.' },
      { id: 'page', label: 'Page turn', now: 'A page turns across the map as each new round begins (under a second). It never waits for you and never blocks a tap, so moves at once and one-after-another turns are as quick as before. Not shown in Real time play, or with reduce motion set on your device.' },
      { id: 'ink', label: 'Ink wash', now: 'A wash of ink sweeps across the map as each new round begins (under a second). It never waits for you and never blocks a tap, so moves at once and one-after-another turns are as quick as before. Not shown in Real time play, or with reduce motion set on your device.' },
      { id: 'random', label: 'Random', now: 'Off, Page turn or Ink wash, decided by the match seed.' },
    ],
  },
  victory: {
    title: 'Victory screen', help: 'How the end of a match is told. Only the look changes.', salt: 0x71c7,
    choices: [
      { id: 'off', label: 'Classic', now: 'A short card that says who won and how.' },
      { id: 'on', label: 'Illuminated', now: 'An illuminated manuscript page: a gilded border, a painted initial, the tale of the match and a roll of every realm with its cities, armies and fate.' },
      { id: 'random', label: 'Random', now: 'Classic or Illuminated, decided by the match seed.' },
    ],
  },
  charter: {
    title: 'City naming box', help: 'How the box that asks a new city\'s name looks (with Name your cities on). Only the look changes.', salt: 0xc4a7,
    choices: [
      { id: 'off', label: 'Plain', now: 'A plain box: the name, Roll, Found city and Cancel.' },
      { id: 'on', label: 'Charter', now: 'A founding charter on parchment: the name written in a flowing hand with a quill that follows it, a carved die that tumbles to roll another name, a small picture of the tile whose name ribbon changes as you type, and a wax seal in your realm\'s colour that stamps down when you found the city. The name is then inked onto the map with a flourish. With Animations off, or reduce motion set on your device, nothing moves.' },
      { id: 'random', label: 'Random', now: 'Plain or Charter, decided by the match seed.' },
    ],
  },
};
export const LOOK_IDS = Object.keys(LOOKS) as LookId[];
export const LOOKS_KEY = 'blackswan.looks';
/** The choice on the menu for each look (Classic or Off unless the player picked another). */
export const looks: Record<LookId, string> = (() => {
  const out = Object.fromEntries(LOOK_IDS.map(id => [id, 'off'])) as Record<LookId, string>;
  try {
    const saved = typeof localStorage === 'undefined' ? {} : JSON.parse(localStorage.getItem(LOOKS_KEY) ?? '{}');
    for (const id of LOOK_IDS) if (LOOKS[id].choices.some(c => c.id === saved[id])) out[id] = saved[id];
  } catch { /* keep the defaults */ }
  return out;
})();
export const saveLooks = () => { if (typeof localStorage !== 'undefined') localStorage.setItem(LOOKS_KEY, JSON.stringify(looks)); };
/** A mode's choices (the Holy, Death and Nature mode turns every one of them on: see `PresetLooks.screens`). */
export function setLooks(to: Partial<Record<LookId, string>>) { for (const id of LOOK_IDS) if (to[id] && LOOKS[id].choices.some(c => c.id === to[id])) looks[id] = to[id]!; saveLooks(); }

/** What a look is in a match: Random is settled by the seed, among every other choice (Classic or Off included). */
export function lookOf(id: LookId, seed: number, choice = looks[id]): string {
  if (choice !== 'random') return choice;
  const opts = LOOKS[id].choices.filter(c => c.id !== 'random');
  return opts[Math.floor(seeded(seed + LOOKS[id].salt).next() * opts.length)].id;
}

/** The page wears the match's panel and dice looks (body classes the stylesheet reads); the menu takes them off. */
export function applyLooks(seed: number | null) {
  const b = document.body.classList;
  b.toggle('look-panels', seed !== null && lookOf('panels', seed) === 'on');
  const dice = seed === null ? 'off' : lookOf('dice', seed);
  b.toggle('dice-bone', dice === 'bone');
  b.toggle('dice-wood', dice === 'wood');
}

// ---------------------------------------------------------------- the menu rows
export function lookRow(id: LookId): string {
  const d = LOOKS[id], cur = d.choices.find(c => c.id === looks[id]) ?? d.choices[0];
  return `<div class="setting">
    <div class="setting-head"><span class="setting-title">${esc(d.title)}</span><span class="setting-help">${esc(d.help)}</span></div>
    <div class="chips">${d.choices.map(c => `<button class="chip-opt ${c === cur ? 'on' : ''}" data-look="${id}" data-v="${c.id}">${esc(c.label)}</button>`).join('')}</div>
    <div class="setting-now">${esc(cur.now)}</div>
  </div>`;
}
export function wireLookRows(root: HTMLElement, again: () => void) {
  root.querySelectorAll<HTMLButtonElement>('[data-look]').forEach(b => { b.onclick = () => { looks[b.dataset.look as LookId] = b.dataset.v!; saveLooks(); again(); }; });
}

// ---------------------------------------------------------------- effects over the map
const host = () => document.getElementById('app') ?? document.body;

/** Discovery flourish: an inked flourish drawn around the names of what was just learned, at the top of the screen. */
export function showFlourish(names: string[]) {
  if (!names.length) return;
  document.querySelectorAll('.flourish').forEach(n => n.remove());
  const still = reducedMotion();
  const el = document.createElement('div');
  el.className = `flourish${still ? ' still' : ''}`;
  el.setAttribute('role', 'status');
  const shown = names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} more`] : names;
  const text = shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : shown[0];
  // two mirrored swashes and a small diamond, drawn by their stroke
  const swash = 'M150 30 C120 30 108 12 86 14 C66 16 64 34 80 36 C92 37 94 24 84 22 M86 14 C60 8 34 28 6 22';
  el.innerHTML = `<svg class="fl-top" viewBox="0 0 300 44" aria-hidden="true"><path pathLength="1" d="${swash}"/><path pathLength="1" d="${swash}" transform="translate(300 0) scale(-1 1)"/><path pathLength="1" class="gem" d="M150 22 L156 30 L150 38 L144 30 Z"/></svg>
    <div class="fl-word">A new discovery</div><div class="fl-name">${esc(text)}</div>
    <svg class="fl-bottom" viewBox="0 0 300 20" aria-hidden="true"><path pathLength="1" d="M40 10 C90 2 120 18 150 10 C180 2 210 18 260 10"/></svg>`;
  host().appendChild(el);
  // just under the top bar (it wraps to more rows on a phone), never over its buttons
  const bar = document.getElementById('topbar');
  if (bar && !bar.hidden) el.style.top = `${Math.round(bar.getBoundingClientRect().bottom + 10)}px`;
  setTimeout(() => el.remove(), still ? 2400 : 2300);
}

/** Turn transition: a page turn or a wash of ink across the screen. It never blocks a tap and nothing waits for it. */
export function showTurnSweep(kind: string) {
  if (kind !== 'page' && kind !== 'ink' || reducedMotion()) return;
  document.querySelectorAll('.turn-sweep').forEach(n => n.remove());
  const el = document.createElement('div');
  el.className = `turn-sweep ${kind}`;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = kind === 'page' ? '<div class="leaf"></div>' : '<div class="wash"></div>';
  host().appendChild(el);
  setTimeout(() => el.remove(), 950);
}
