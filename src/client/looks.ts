// Screens and effects (start menu): panels and type, dice, the flourish for a new discovery, the turn transition and the
// victory screen. Each is a look only: it changes nothing in play, and its first choice (Classic or Off) is the game as it was.
// Random is settled by the match seed, so a match keeps the same look all the way through.
import { esc } from './cards';
import { LAND_FILL, TERRAIN_FILL, seeded } from './ink';
import { reducedMotion } from './motion';

import { ensureMist, mistFills } from './mist';
export type LookId = 'panels' | 'dice' | 'flourish' | 'turnSweep' | 'victory' | 'charter' | 'menuCharter' | 'menuPainting' | 'mist' | 'treeInk' | 'citySheet' | 'diploSeals' | 'battleScene' | 'slips' | 'typePalette' | 'panelMotion' | 'unitPortraits' | 'eventPages' | 'wonderArt' | 'vignettes' | 'chronicle' | 'rulerPortraits' | 'treeProgress';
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
  menuCharter: {
    title: 'Start menu', help: 'How this start menu is dressed. Only the look changes.', salt: 0x3e4c,
    choices: [
      { id: 'off', label: 'Classic', now: 'A plain paper sheet with boxed sections.' },
      { id: 'on', label: 'Charter', now: 'A charter on parchment between two rods: each section a parchment leaf under a ribbon heading, the title inked in letter by letter with a swan flourish, and a sea chart drawing itself behind the menu (coasts, rhumb lines and a compass rose). With Animations off, or reduce motion set on your device, it is all drawn at once.' },
      { id: 'random', label: 'Random', now: 'Classic or Charter, picked each time the game loads.' },
    ],
  },
  menuPainting: {
    title: 'Start menu painting', help: 'What hangs behind this start menu. Only the look changes.', salt: 0x5f0d,
    choices: [
      { id: 'off', label: 'Classic', now: 'No painting: the plain backdrop, or the sea chart with the Charter menu.' },
      { id: 'on', label: 'Wanderer', now: 'Caspar David Friedrich\'s Wanderer above the Sea of Fog (about 1818) fills the screen behind the menu, dimmed at the edges so the menu stays easy to read.' },
      { id: 'random', label: 'Random', now: 'Classic or Wanderer, picked each time the game loads.' },
    ],
  },
  mist: {
    title: 'Colours', help: 'The colours of the map paper, the panels and the screens in a match. Only the look changes.', salt: 0x7d21,
    choices: [
      { id: 'off', label: 'Parchment', now: 'Warm parchment and brown ink.' },
      { id: 'on', label: 'Mist', now: 'The colours of the Wanderer painting: mist-grey paper, coat-black ink and slate where the browns were. Realm colours, reds and golds stay as they are.' },
      { id: 'random', label: 'Random', now: 'Parchment or Mist, decided by the match seed.' },
    ],
  },
  treeInk: {
    title: 'Knowledge and school trees', help: 'How the lines and marks of every tree screen are drawn. Only the look changes.', salt: 0x7ee1,
    choices: [
      { id: 'off', label: 'Classic', now: 'Thin lines between boxes, with a small sign for each kind of discovery.' },
      { id: 'on', label: 'Inked', now: 'Inked branches that thicken and sprout leaves as you learn: what you know is joined by dark ink, what you can reach by a lighter stroke, the rest by faint pencil. Each discovery has an illuminated roundel (gold leaf and its kind\'s colour) once known. A branch to something learned last turn grows into place when the tree opens (not with Animations off or reduce motion).' },
      { id: 'random', label: 'Random', now: 'Classic or Inked, decided by the match seed.' },
    ],
  },
  citySheet: {
    title: 'City panel', help: 'How a city\'s panel is laid out. Only the look changes.', salt: 0xc175,
    choices: [
      { id: 'off', label: 'Classic', now: 'Lists of buildings and of what the city can make.' },
      { id: 'on', label: 'City sheet', now: 'A parchment city sheet: the name on a ribbon in its realm\'s colour, the walls\' dice in a framed box, each building as a small drawn card, and each thing it can make as a card with its own inked picture.' },
      { id: 'random', label: 'Random', now: 'Classic or City sheet, decided by the match seed.' },
    ],
  },
  diploSeals: {
    title: 'Diplomacy', help: 'How the diplomacy screen and panel draw peace and war. Only the look changes.', salt: 0xd1b5,
    choices: [
      { id: 'off', label: 'Classic', now: 'Coloured discs round a table, a green line for each peace.' },
      { id: 'on', label: 'Wax seals', now: 'Every realm is a wax seal in its colour. A peace is a ribbon between two seals with a small seal telling the turns it has left; a war is a broken seal between them. The realms in the diplomacy panel carry the same seals.' },
      { id: 'random', label: 'Random', now: 'Classic or Wax seals, decided by the match seed.' },
    ],
  },
  battleScene: {
    title: 'Battle results', help: 'A small picture when one of your units or cities fights. Only the look changes.', salt: 0xb47e,
    choices: [
      { id: 'off', label: 'Off', now: 'Battles are told in a note and the Last battle panel, as before.' },
      { id: 'on', label: 'Woodcut', now: 'A small woodcut-style scene of the two sides with their dice pops up at the bottom of the screen for a few seconds (tap it to close; it never blocks the map), and the Last battle panel shows the same scene. With Animations off, or reduce motion set on your device, the dice are drawn still.' },
      { id: 'random', label: 'Random', now: 'Off or Woodcut, decided by the match seed.' },
    ],
  },
  slips: {
    title: 'Tooltips and End turn', help: 'How tooltips and the End turn button look. Only the look changes.', salt: 0x5119,
    choices: [
      { id: 'off', label: 'Classic', now: 'Plain boxes for tooltips, and a plain End turn button.' },
      { id: 'on', label: 'Slips and seal', now: 'Tooltips are small torn parchment slips. End turn is a parchment button pressed with a wax seal in your realm\'s colour, which stamps down when you end the turn (with Animations off, or reduce motion set on your device, it does not move).' },
      { id: 'random', label: 'Random', now: 'Classic or Slips and seal, decided by the match seed.' },
    ],
  },
  typePalette: {
    title: 'Type and colour', help: 'One typeface and one set of colours on every screen, the start menu included. Only the look changes.', salt: 0x7f9e,
    choices: [
      { id: 'off', label: 'Classic', now: 'Each screen keeps its own type and colours, as before: the usual book type, and the start menu in the painting\'s greys even when the match is on warm parchment.' },
      { id: 'on', label: 'One hand', now: 'One book face for all text and one engraved face for every title, heading and main button, on the start menu and in the match alike. One set of colours: ink, paper, a quiet tone for notes, vermilion for headings and warnings, and gilt for ornaments, the selected choice and focus. With Mist they are the painting\'s greys, with Parchment the warm browns, and the start menu follows your Colours choice, so the menu and the match always look like the same game.' },
      { id: 'random', label: 'Random', now: 'Classic or One hand, decided by the match seed (on the start menu, picked each time the game loads).' },
    ],
  },
  panelMotion: {
    title: 'Opening panels', help: 'How panels, screens and boxes appear. Only the look changes.', salt: 0x9b3d,
    choices: [
      { id: 'off', label: 'Pop in', now: 'Panels, screens and boxes appear at once, as before.' },
      { id: 'slide', label: 'Slide', now: 'The side panel slides in from the right (on a phone the card rises from the bottom), screens and boxes rise into place, and notes float in, each in about a fifth of a second. Nothing waits for them and they never block a tap. With reduce motion set on your device they appear at once.' },
      { id: 'unfurl', label: 'Unfurl', now: 'Panels and boxes unroll from the top like a scroll (on a phone the card unrolls upward), and full screens open from the middle like a book, each in about a third of a second. Nothing waits for them and they never block a tap. With reduce motion set on your device they appear at once.' },
      { id: 'random', label: 'Random', now: 'Pop in, Slide or Unfurl, decided by the match seed (on the start menu, picked each time the game loads).' },
    ],
  },
  unitPortraits: {
    title: 'Unit portraits', help: 'A small inked portrait for every kind of unit, on its card and in a city\'s list of what it can make. Only the look changes.', salt: 0x9047,
    choices: [
      { id: 'off', label: 'Off', now: 'Unit cards show the unit\'s seal, as before.' },
      { id: 'on', label: 'On', now: 'Every kind of unit has its own portrait in an arched niche, made from what it is and its name: a figure with the tool of its trade (or a beast, an engine or a ship drawn whole), a tabard in your realm\'s colour with an emblem, and a sky and land behind it. Units of Holy, Death and Nature get their school\'s style: a halo and gilt, a skull and a crow at dusk, or leaves and a green wood. The seal stays small in the corner of the card.' },
      { id: 'random', label: 'Random', now: 'Off or On, decided by the match seed.' },
    ],
  },
  eventPages: {
    title: 'Event pages', help: 'A short illuminated page for the great moments of a match, kept for the end. Only the look changes.', salt: 0xe7a6,
    choices: [
      { id: 'off', label: 'Off', now: 'Great moments are told in the turn\'s news only, as before.' },
      { id: 'on', label: 'On', now: 'Your first city, your first battle with each rival, every wonder raised, your first city taken and a realm\'s fall each get a short illuminated page with a painted miniature. Tap anywhere to close it; it never ends your turn. Every page is gathered into the victory screen at the end of the match.' },
      { id: 'random', label: 'Random', now: 'Off or On, decided by the match seed.' },
    ],
  },
  wonderArt: {
    title: 'Wonder illustrations', help: 'A large engraved plate when your realm finishes a wonder, and a mark on the map for every city that holds one. Only the look changes.', salt: 0x3a0d,
    choices: [
      { id: 'off', label: 'Off', now: 'A finished wonder is told in the turn\'s news only, and the map shows no mark for it, as before.' },
      { id: 'on', label: 'On', now: 'When your realm finishes a wonder, a large engraving of it fills the screen for a moment: the monument its name tells of (a tower, a colossus, a temple, a pyramid, gardens, a cathedral ...) in engraved ink, with your banner over it. Tap anywhere to close it; it never ends your turn. Every city that holds a wonder carries a small gilt obelisk on the map (with a number for more than one). With Event pages on, a wonder\'s page carries the engraving.' },
      { id: 'random', label: 'Random', now: 'Off or On, decided by the match seed.' },
    ],
  },
  vignettes: {
    title: 'Knowledge vignettes', help: 'A small picture for every discovery in the knowledge and school trees. Only the look changes.', salt: 0x51e7,
    choices: [
      { id: 'off', label: 'Off', now: 'Discoveries are told in words only, as before.' },
      { id: 'on', label: 'On', now: 'Every discovery has a small picture in an arched window, made from its name (a book, a plough, a ship, a flask ...), in its tree\'s style: a sepia woodcut for Knowledge, laurels for Culture, a starry night for Magic, gilt rays for Holy, a dusk with a crow for Death, leaves and a green wood for Nature, and a skill tree\'s own colour. It is shown on the discovery\'s card and, with a mouse, in the tree\'s tooltip.' },
      { id: 'random', label: 'Random', now: 'Off or On, decided by the match seed.' },
    ],
  },
  chronicle: {
    title: 'Chronicle', help: 'An illuminated history of the match that you can read at any time. Only the look changes.', salt: 0xc4e0,
    choices: [
      { id: 'off', label: 'Off', now: 'No Chronicle button: each turn\'s news is in Since last turn only, as before.' },
      { id: 'on', label: 'On', now: 'A Chronicle button (on a phone, in the Menu) opens a scroll with the whole match written out year by year: books of ten years, each opening with a painted initial, a red heading for every year and small marks in the margin for cities, battles, discoveries and wonders. With Knowledge vignettes, Wonder illustrations or Event pages on, their pictures stand in it too. It is kept in this browser for your last few matches.' },
      { id: 'random', label: 'Random', now: 'Off or On, decided by the match seed.' },
    ],
  },
  rulerPortraits: {
    title: 'Ruler portraits', help: 'An inked portrait for your ruler, heir and family and for rival rulers, in the Characters panel and family tree (with Characters or Dynasties on). Only the look changes.', salt: 0x7a1e,
    choices: [
      { id: 'off', label: 'Off', now: 'The Characters panel and family tree show names and stats only, as before.' },
      { id: 'on', label: 'On', now: 'Every member of your family and every rival ruler has an inked portrait in an oval medallion, beside their card, in their box in the family tree and in the list of rival rulers. Each keeps the same face all their life: a child, then grown, then grey and lined with age. Whoever reigns wears a crown in a gilt frame (a smaller crown for those who reigned before), the heir a gold circlet and a regent a plain cap. Their stats show: mail and pauldrons for great Valor, a book for Wisdom, a jewel and a smile for Charisma, a chain of office for Stewardship. Your family wears its house\'s colours, rivals their realm\'s. The dead are drawn faded, with a black mourning band. With Dynasties, everyone is one of fifty kings or fifty queens instead, each drawn at five ages (child, young, grown, middle-aged, old). Nothing shows while both Characters and Dynasties are off.' },
      { id: 'random', label: 'Random', now: 'Off or On, decided by the match seed.' },
    ],
  },
  treeProgress: {
    title: 'Tree progress bars', help: 'A bar on each discovery of a visible tree in Science, Schools trees included, showing how much research has gone into it. Only the look changes.', salt: 0x7b9a,
    choices: [
      { id: 'off', label: 'Off', now: 'Research progress is shown only in the side panel, as before.' },
      { id: 'on', label: 'On', now: 'Every discovery you have not learned on a visible tree carries a bar, filled as far as your research has gone into it, with the step at hand reading research done out of its cost. Only with Science: under Pondering the thought a discovery needs stays hidden, so no bars are drawn.' },
      { id: 'random', label: 'Random', now: 'On or Off, decided by the match seed.' },
    ],
  },
};
export const LOOK_IDS = Object.keys(LOOKS) as LookId[];
export const LOOKS_KEY = 'blackswan.looks';
/** The choice on the menu for each look (Classic or Off unless the player picked another). */
export const looks: Record<LookId, string> = (() => {
  const out = Object.fromEntries(LOOK_IDS.map(id => [id, 'off'])) as Record<LookId, string>;
  out.menuPainting = 'on'; out.mist = 'on'; // asked for on the start screen: shown unless the player picks Classic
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

/** Is this look on in the match being played? (false with no match) */
export function lookOn(id: LookId, v: { seed: number } | null | undefined): boolean { return !!v && lookOf(id, v.seed) !== 'off'; }
/** The start menu has no match seed: its Random is settled once each time the game loads. */
export const menuRoll = Math.floor(Math.random() * 2 ** 31);
export const menuLookOn = (): boolean => lookOf('menuCharter', menuRoll) === 'on';
export const menuPaintingOn = (): boolean => lookOf('menuPainting', menuRoll) === 'on';
/** Type and colour, One hand: the start menu wears the Colours choice (Mist or Parchment) rather than the painting's. */
export const menuMistSheet = (painting: boolean): boolean => lookOf('typePalette', menuRoll) === 'on' ? lookOf('mist', menuRoll) === 'on' : painting;

/** The page wears the match's panel and dice looks (body classes the stylesheet reads); the menu takes them off. */
export function applyLooks(seed: number | null) {
  const b = document.body.classList;
  // Type and colour, and Opening panels, also dress the start menu: with no match its Random is settled on loading
  const s = seed ?? menuRoll;
  b.toggle('look-type', lookOf('typePalette', s) === 'on');
  document.body.dataset.panelMotion = lookOf('panelMotion', s);
  b.toggle('look-panels', seed !== null && lookOf('panels', seed) === 'on');
  // the parchment screens: the trees, city panel, diplomacy and battle results read lookOn() as they are drawn
  b.toggle('look-slips', seed !== null && lookOf('slips', seed) === 'on');
  b.toggle('look-city-sheet', seed !== null && lookOf('citySheet', seed) === 'on');
  b.toggle('look-diplo-seals', seed !== null && lookOf('diploSeals', seed) === 'on');
  const mist = seed !== null && lookOf('mist', seed) === 'on';
  if (mist) ensureMist();
  b.toggle('look-mist', mist);
  mistFills(mist, TERRAIN_FILL, LAND_FILL);
  b.toggle('look-tree-ink', seed !== null && lookOf('treeInk', seed) === 'on');
  // the menu's sea chart goes when a match is on the screen
  if (seed !== null) { document.getElementById('menu-chart')?.remove(); document.getElementById('menu-painting')?.remove(); }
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
