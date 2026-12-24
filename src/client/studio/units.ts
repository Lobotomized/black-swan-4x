// The version editor: units, as cards with a picture, and one unit with its dice, abilities and where it comes from.
import type { UnitTypeDef } from '../../core/types';
import { UNIT_ICONS, lookupUnitIcon, type UnitIcon } from '../../core/unitIcons';
import { ABILITIES, abilitiesFor, abilityOf, addUnit, dflts, rangeOf, removeUnit, setAbility, setElement, setRange, sourceOf, touchUnit, treesOf } from '../../gen/version';
import { esc } from '../cards';
import { HELD, BEASTS, MORE_FIGURE_NAMES } from '../moreFigures';
import { PICTURE_LIST, PICTURES } from '../pictures';
import { TOKEN_FIGURES } from '../tokens';
import { ask, btn, changeDie, chip, dieHTML, pick, pickSource, sentenceHTML, sourceHTML, stepper, unitPic, type Page, type Studio } from './shared';

const FIGURE_NAME: Record<string, string> = { sword: 'Sword', spear: 'Spear and shield', bow: 'Bow', horse: 'Horse', catapult: 'Catapult', musket: 'Musket', armor: 'Tank', eye: 'Scout\'s eye', ship: 'Ship', house: 'House', pick: 'Pickaxe', book: 'Holy book', banner: 'Banner', staff: 'Magic staff', maw: 'Beast\'s maw', serpent: 'Sea serpent', ...MORE_FIGURE_NAMES };
/** The picker's headings: arms a person holds, beasts, then engines and ships. */
const GROUPS = ['Arms and tools', 'Beasts', 'Engines and ships', 'Holy, Death and Nature'];
const groupOf = (id: string) => GROUPS[id in HELD || ['sword', 'spear', 'bow', 'musket', 'eye', 'house', 'pick', 'book', 'banner', 'staff'].includes(id) ? 0 : id in BEASTS || ['horse', 'maw', 'serpent'].includes(id) ? 1 : 2];
const mean = (d: { value: number }[]) => { if (!d.length) return '–'; const m = d.reduce((s, f) => s + f.value, 0) / d.length; return m > 999 ? '∞' : String(Math.round(m * 10) / 10); };
const shown = (st: Studio) => Object.values(st.set.content.units).filter(u => !u.monster);
const cur = (st: Studio): UnitTypeDef => st.set.content.units[st.open.units!];
const element = (u: UnitTypeDef) => (u.flying || u.domain === 'amphibious' ? 'air' : u.domain) as 'air' | 'land' | 'water';

function card(st: Studio, u: UnitTypeDef): string {
  const r = rangeOf(st.set.content, u);
  return `<button type="button" class="st-card" data-a="open:${esc(u.id)}"><span class="st-pic">${unitPic(st.set, u.id)}</span><span class="st-card-words"><b>${esc(u.name)}</b><small>${u.canFound ? 'Founds cities' : `⚔ ${mean(u.attack)} &nbsp; ⛨ ${mean(u.defense)}${r ? ` &nbsp; ➶ ${r}` : ''}`}</small><small>${u.cost} production · ${u.movement} speed</small></span></button>`;
}
function overview(st: Studio): string {
  const c = st.set.content, groups: [string, UnitTypeDef[]][] = [['From the first turn', []], ...treesOf(st.set).map((t): [string, UnitTypeDef[]] => [`${t.mark ?? ''} ${t.name}`, []]), ['Only from spells, or not in play yet', []]];
  for (const u of shown(st)) {
    const s = sourceOf(c, 'unit', u.id);
    const at = s.from === 'start' ? 0 : s.from === 'nowhere' ? groups.length - 1 : 1 + Math.max(0, treesOf(st.set).findIndex(t => t.id === (c.knowledge[s.id].tree ?? '')));
    groups[at][1].push(u);
  }
  return `<div class="st-bar"><p>Pick a unit to change it.</p>${btn('new', '+ New unit', 'primary')}</div>
    ${groups.filter(g => g[1].length).map(([name, us]) => `<h3>${esc(name)}</h3><div class="st-cards">${us.map(u => card(st, u)).join('')}</div>`).join('')}`;
}
function detail(st: Studio, u: UnitTypeDef): string {
  const c = st.set.content, r = rangeOf(c, u), settler = u.id === c.settler, at = element(u);
  const abilities = u.effects.map(id => ({ id, e: c.effects[id] })).filter(x => x.e && x.e.action.kind !== 'ranged').map(({ id, e }) => {
    const a = abilityOf(e);
    return `<li><div><b>${esc(a?.kind.label ?? e.name)}</b><span class="st-say">${a ? sentenceHTML(st, `ability:${id}`, a.kind.text, a.kind.fields, a.values) : esc(e.text)}</span></div><button type="button" class="st-x" data-a="dropAbility:${esc(id)}" aria-label="Remove ${esc(a?.kind.label ?? e.name)}">×</button></li>`;
  }).join('');
  return `<div class="st-bar">${btn('open:', '← All units')}<span class="st-grow"></span>${settler ? '' : btn('try', '▶ Try this unit', 'primary')}</div>
  <div class="st-one">
    <aside class="st-face-side"><button type="button" class="st-bigpic" data-a="picture" aria-label="Change the picture">${unitPic(st.set, u.id)}<span>Change picture</span></button>
      <input class="ink st-name" data-in="name" value="${esc(u.name)}" maxlength="30" aria-label="Name" placeholder="Name">
      ${settler ? '<p class="st-note">Every realm starts with this unit. It founds cities.</p>' : `<div class="row">${btn('copy', 'Make a copy', 'small')}${btn('del', 'Delete', 'small')}</div>`}</aside>
    <div class="st-main">
      <section class="st-box st-stats"><label>Production to train it ${stepper('unit', 'cost', u.cost, 1, 999, 'Production')}</label><label>Speed ${stepper('unit', 'movement', u.movement, 1, 20, 'Speed')}</label>${c.mechanics?.food ? `<label>Food it eats ${stepper('unit', 'food', u.food, 0, 20, 'Food')}</label>` : ''}${c.mechanics?.fog ? `<label>Sees this far ${stepper('unit', 'vision', u.vision ?? 2, 0, 9, 'Vision')}</label>` : ''}
        ${settler ? '' : `<div class="st-row"><span>Moves</span><span class="chips tight">${chip('element:land', 'On land', at === 'land')}${chip('element:water', 'On water', at === 'water')}${chip('element:air', 'Flies over both', at === 'air')}</span></div>`}</section>
      <section class="st-box">${dieHTML('attack', 'Attack die', u.attack, 0, u.attack.length ? '' : 'With no Attack die it never attacks.')}${dieHTML('defense', 'Defence die', u.defense)}
        <div class="st-row"><span>Shoots from afar</span>${r ? `${stepper('unit', 'range', r, 1, 9, 'Range')}<span>${r === 1 ? 'tile' : 'tiles'} away</span>${btn('range:0', 'Stop shooting', 'small')}` : btn('range:2', 'Let it shoot', 'small')}</div>
        ${r ? dieHTML('shot', 'Ranged die', u.shot ?? u.attack) : ''}</section>
      ${settler ? '' : `<section class="st-box"><h4>Abilities</h4>${abilities ? `<ul class="st-list">${abilities}</ul>` : '<p class="st-note">None yet.</p>'}${btn('addAbility', '+ Add an ability', 'small')}${u.id === 'hdnNecromancer' ? '<p class="st-note">It also raises skeletons next to it instead of moving. That belongs to this unit alone: a copy of it cannot.</p>' : ''}</section>${sourceHTML(st, 'unit', u.id)}`}
    </div></div>`;
}

export const unitsPage: Page = {
  html: st => (cur(st) ? detail(st, cur(st)) : overview(st)),
  acts: {
    open: (st, id) => st.go('units', id),
    new: st => { let id = ''; st.change(() => { id = addUnit(st.set, freshName(st, 'New unit')).id; st.open.units = id; }); nameFocus(st); },
    copy: st => { const u = cur(st); st.change(() => { st.open.units = addUnit(st.set, freshName(st, `${u.name} copy`), u.id).id; }); nameFocus(st); st.say(`This is a copy of the ${u.name}. Give it a name.`); },
    del: st => { const u = cur(st); ask(st, `Delete the ${u.name}?`, 'Its discovery, and the spells that call it, go too. You can undo this.', 'Delete', () => { st.change(() => { removeUnit(st.set, u.id); st.open.units = ''; }); st.say(`The ${u.name} is gone. Undo brings it back.`); }); },
    try: st => st.tryIt({ unit: cur(st).id }),
    element: (st, to) => st.change(() => setElement(st.set, cur(st), to as 'land')),
    range: (st, n) => st.change(() => setRange(st.set, cur(st), Number(n))),
    attack: (st, a) => die(st, 'attack', a), defense: (st, a) => die(st, 'defense', a), shot: (st, a) => die(st, 'shot', a),
    picture: st => {
      const u = cur(st);
      // the figure by itself, as the map shows it: in a portrait a small tool is hard to tell from the next
      const face = (layers: { d: string; paper?: boolean; evenodd?: boolean }[]) => `<svg class="st-figure" viewBox="-1 -1 26 26" aria-hidden="true">${layers.map(l => `<path class="${l.paper ? 'cut' : ''}" d="${l.d}"${l.evenodd ? ' fill-rule="evenodd"' : ''}/>`).join('')}</svg>`;
      const now = u.icon ? `icon:${u.icon}` : u.figure ? `figure:${u.figure}` : undefined;
      const figures = Object.entries(TOKEN_FIGURES).filter(([id]) => !(id in PICTURES)).map(([id, layers]) => ({ id: `figure:${id}`, label: FIGURE_NAME[id] ?? id, pic: face(layers), group: groupOf(id) })).sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group));
      const shelf = PICTURE_LIST.map(x => ({ ...x, id: `figure:${x.id}`, pic: face(PICTURES[x.id]) }));
      pick(st, `A picture for the ${u.name}`, [...figures, ...Object.entries(UNIT_ICONS).map(([id, x]) => ({ id: `icon:${id}`, label: x.name, pic: face([{ d: lookupUnitIcon(id as UnitIcon, u.sigil)!.path, evenodd: true }]), group: GROUPS[3] })), ...shelf], id => st.change(() => wear(u, id)), now);
    },
    addAbility: st => {
      const u = cur(st), can = abilitiesFor(st.set, u);
      pick(st, 'Add an ability', can.map(a => ({ id: a.id, label: a.label, sub: plain(st, a.id) })), id => { const a = ABILITIES.find(x => x.id === id)!; st.change(() => setAbility(st.set, u, a, dflts(a.fields, st.set))); });
    },
    dropAbility: (st, id) => st.change(() => { const u = cur(st); u.effects = u.effects.filter(e => e !== id); touchUnit(st.set, u); }),
    source: (st, a) => pickSource(st, 'unit', a.split(':')[1]),
    toNode: (st, id) => st.go('trees', id),
  },
  inputs: { name: (st, _, v) => st.change(() => { const u = cur(st); u.name = v.trim() || u.name; for (const k of Object.values(st.set.content.knowledge)) if (k.id.startsWith('k_') && k.unlocks.unit === u.id && !k.bonuses?.length) k.name = u.name; touchUnit(st.set, u); }) },
  field(st, h, key, value) {
    const u = cur(st), n = Number(value);
    if (h === 'unit') return st.change(() => { if (key === 'range') setRange(st.set, u, n); else { (u as unknown as Record<string, number>)[key] = n; if (key === 'vision') st.set.content.mechanics!.unitVision = true; touchUnit(st.set, u); } }, `u:${key}`);
    if (h.startsWith('ability:')) { const id = h.slice(8), a = abilityOf(st.set.content.effects[id])!; return st.change(() => setAbility(st.set, u, a.kind, { ...a.values, [key]: value }, id), `a:${a.kind.id}:${key}`); }
    const [d, i] = h.split(':'); // a face of a die
    st.change(() => { (u[d as 'attack'] ?? [])[Number(i)].value = n; touchUnit(st.set, u); }, `f:${h}`);
  },
};
function die(st: Studio, d: 'attack' | 'defense' | 'shot', a: string) { const [what, i] = a.split(':'); st.change(() => { const u = cur(st); changeDie(u[d]!, what, i); touchUnit(st.set, u); }); }
function wear(u: UnitTypeDef, id: string) { const [k, v] = id.split(':'); delete u.icon; delete u.figure; if (k === 'icon') u.icon = v as UnitIcon; else u.figure = v; }
/** An ability's sentence with its usual numbers, for the list to pick from. */
const plain = (st: Studio, id: string) => { const a = ABILITIES.find(x => x.id === id)!, v = dflts(a.fields, st.set); return a.text.replace(/\{(\w+)\}/g, (_, k: string) => { const f = a.fields.find(x => x.key === k)!; return f.kind === 'tree' ? st.set.trees?.find(t => t.id === v[k])?.name ?? 'power' : String(v[k]); }); };
export const nameFocus = (st: Studio) => { const i = st.root.querySelector<HTMLInputElement>('.st-name'); i?.focus(); i?.select(); };
export function freshName(st: Studio, base: string): string {
  const c = st.set.content, taken = new Set([...Object.values(c.units), ...Object.values(c.buildings), ...Object.values(c.spells ?? {}), ...Object.values(c.knowledge)].map(x => x.name));
  if (!taken.has(base)) return base;
  let i = 2; while (taken.has(`${base} ${i}`)) i++;
  return `${base} ${i}`;
}
