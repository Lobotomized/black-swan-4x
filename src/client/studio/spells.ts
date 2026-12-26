// The version editor: spells, each written as a sentence, beside a preview of its entry in the spellbook.
import type { SpellDef, SpellTarget } from '../../core/types';
import { AIMS, SPELLS, addSpell, dflts, refreshTexts, removeSpell, sentence, setSpell, spellKindOf, spellKindsFor, spellText, treesOf } from '../../gen/version';
import { esc } from '../cards';
import { hasPainting, spellEmblem } from '../panels/spellArt';
import { PICTURE_LIST } from '../pictures';
import { SPELL_SIGNS } from '../spellSigns';
import { ask, btn, pick, pickSource, sentenceHTML, sourceHTML, stepper, type Page, type Studio } from './shared';
import { freshName, nameFocus } from './units';

const all = (st: Studio) => Object.values(st.set.content.spells ?? {});
const cur = (st: Studio): SpellDef => st.set.content.spells?.[st.open.spells!] as SpellDef;
const schoolOf = (st: Studio, s: SpellDef) => st.set.trees?.find(t => t.id === s.tree);
const mana = (st: Studio, tree?: string) => { const m = st.set.content.mechanics; return !!m && (!!m.schoolDynasty || (tree === 'holy' && m.shrineHoly) || (tree === 'death' && m.shrineDeath) || (tree === 'nature' && m.shrineNature)); };
const costWords = (st: Studio, s: SpellDef) => { const t = schoolOf(st, s); if (t && s.treeCost) return `${s.treeCost} ${t.name}${mana(st, t.id) ? ' mana' : ''}`; const r = Object.entries(s.cost).map(([id, n]) => `${n} ${st.set.content.resources[id]?.name ?? id}`); return r.join(' and ') || 'nothing'; };

function overview(st: Studio): string {
  const trees = treesOf(st.set);
  return `<div class="st-bar"><p>${all(st).length ? 'Pick a spell to change it.' : 'This version has no spells yet. The first one you make adds a spellbook to it.'}</p>${btn('new', '+ New spell', 'primary')}</div>
    ${trees.map(t => [t, all(st).filter(s => (s.tree ?? '') === t.id)] as const).filter(x => x[1].length).map(([t, ss]) => `<h3>${esc(`${t.mark ?? ''} ${t.name}`)}</h3><div class="st-cards wide">${ss.map(s => `<button type="button" class="st-card" data-a="open:${esc(s.id)}" style="--school:${t.color}"><span class="st-card-words"><b>${esc(s.name)}</b><small>${esc(s.text)}</small><small>Costs ${esc(costWords(st, s))}</small></span></button>`).join('')}</div>`).join('')}`;
}
function detail(st: Studio, s: SpellDef): string {
  const r = spellKindOf(s), t = schoolOf(st, s), aim = AIMS.find(a => a[0] === s.target)!;
  const land = r?.kind.fields.find(f => f.key === 'land');
  const res = Object.entries(s.cost)[0];
  return `<div class="st-bar">${btn('open:', '← All spells')}<span class="st-grow"></span>${btn('try', '▶ Try this spell', 'primary')}</div>
  <div class="st-one spells"><div class="st-main">
    <section class="st-box"><input class="ink st-name" data-in="name" value="${esc(s.name)}" maxlength="40" aria-label="Name" placeholder="Name">
      <p class="st-big">Cast on <button type="button" class="st-slot" data-a="aim">${esc(aim[1])}</button>${land && r ? `: <button type="button" class="st-slot" data-slot="land" data-h="spell" data-k="land">${esc(st.set ? sentence(st.set, '{land}', [land], r.values) : '')}</button>` : ''}.
      <span class="st-what">${r ? sentenceHTML(st, 'spell', `${r.kind.text[0].toUpperCase()}${r.kind.text.slice(1)}.`, r.kind.fields, r.values) : esc(s.text)}</span></p>
      ${btn('what', 'Change what it does', 'small')}
      ${r?.kind.reach ? `<div class="st-row"><span>It also reaches others within</span>${stepper('num', 'radius', s.radius, 0, 5, 'Reach')}<span>${s.radius === 1 ? 'tile' : s.radius ? 'tiles' : 'tiles (0: only the one you pick)'}</span></div>` : ''}</section>
    <section class="st-box st-stats">${t ? `<label>Each cast costs ${stepper('num', 'treeCost', s.treeCost ?? 0, 1, 999, 'Cost')} ${esc(t.name)}${mana(st, t.id) ? ' mana' : ''}</label>` : `<label>Each cast costs ${stepper('num', 'res', res?.[1] ?? 0, 0, 99, 'Cost')} <button type="button" class="st-slot" data-a="resource">${esc(res ? st.set.content.resources[res[0]]?.name ?? res[0] : 'of a resource')}</button></label>`}
      <label>It can be cast again after ${stepper('num', 'cooldown', s.cooldown, 1, 50, 'Turns')} ${s.cooldown === 1 ? 'turn' : 'turns'}</label></section>
    ${sourceHTML(st, 'spell', s.id)}<div class="row">${btn('del', 'Delete this spell', 'small')}</div></div>
    <aside class="st-page" style="--school:${t?.color ?? '#7a3b16'}"><small>In the spellbook</small>${spellEmblem(s.id, s.sign)}${btn('picture', 'Change picture', 'small')}<h3>${esc(s.name)}</h3><p>${esc(s.text)}</p><p class="st-cost">Costs ${esc(costWords(st, s))}${s.cooldown > 1 ? `, then rests ${s.cooldown} turns` : ''}</p></aside></div>`;
}
export const spellsPage: Page = {
  html: st => (cur(st) ? detail(st, cur(st)) : overview(st)),
  acts: {
    open: (st, id) => st.go('spells', id),
    new: st => {
      const make = (tree: string) => { st.change(() => { st.open.spells = addSpell(st.set, freshName(st, 'New spell'), tree).id; }); nameFocus(st); };
      const trees = treesOf(st.set);
      if (trees.length === 1) make(trees[0].id); else pick(st, 'Which tree teaches it?', trees.map(t => ({ id: t.id, label: `${t.mark ?? ''} ${t.name}` })), make);
    },
    del: st => { const s = cur(st); ask(st, `Delete ${s.name}?`, 'Its discovery goes too. You can undo this.', 'Delete', () => { st.change(() => { removeSpell(st.set, s.id); st.open.spells = ''; }); st.say(`${s.name} is gone. Undo brings it back.`); }); },
    picture: st => {
      const s = cur(st), face = (sign?: string) => `<span class="st-sign" style="--school:${schoolOf(st, s)?.color ?? '#7a3b16'}">${spellEmblem(sign === undefined ? s.id : '', sign)}</span>`;
      pick(st, `A picture for ${s.name}`, [{ id: '', label: hasPainting(s.id) ? 'Its painting' : 'Star', pic: face(), group: 'Signs' }, ...Object.entries(SPELL_SIGNS).map(([id, x]) => ({ id, label: x.name, pic: face(id), group: 'Signs' })), ...PICTURE_LIST.map(x => ({ ...x, pic: face(x.id) }))], id => st.change(() => { if (id) s.sign = id; else delete s.sign; }), s.sign ?? '');
    },
    try: st => st.tryIt({ spell: cur(st).id }),
    aim: st => { const s = cur(st); pick(st, 'What is it cast on?', AIMS.filter(a => spellKindsFor(st.set, a[0]).length).map(a => ({ id: a[0], label: a[1][0].toUpperCase() + a[1].slice(1) })), id => choose(st, id as SpellTarget), s.target); },
    what: st => choose(st, cur(st).target),
    resource: st => { const s = cur(st), now = Object.entries(s.cost)[0]; pick(st, 'Paid with', Object.values(st.set.content.resources).map(r => ({ id: r.id, label: r.name })), id => st.change(() => { s.cost = { [id]: now?.[1] || 1 }; }), now?.[0]); },
    source: (st, a) => pickSource(st, 'spell', a.split(':')[1]),
    toNode: (st, id) => st.go('trees', id),
  },
  inputs: { name: (st, _, v) => st.change(() => { const s = cur(st); s.name = v.trim() || s.name; for (const k of Object.values(st.set.content.knowledge)) if (k.unlocks.spell === s.id) k.name = s.name; }) },
  field(st, h, key, value) {
    const s = cur(st);
    st.change(() => {
      if (h === 'spell') { const r = spellKindOf(s)!; setSpell(st.set, s, r.kind, { ...r.values, [key]: value }); return; }
      const n = Number(value);
      if (key === 'res') s.cost = n ? { [Object.keys(s.cost)[0] ?? Object.keys(st.set.content.resources)[0]]: n } : {};
      else (s as unknown as Record<string, number>)[key] = n;
      if (key === 'radius') s.text = spellText(st.set, s);
      refreshTexts(st.set);
    }, `s:${h}:${key}`);
  },
};
/** Pick what happens to the target; its numbers start at their usual values. */
function choose(st: Studio, target: SpellTarget) {
  const s = cur(st), kinds = spellKindsFor(st.set, target);
  const set = (id: string) => st.change(() => { const k = SPELLS.find(x => x.id === id)!; setSpell(st.set, s, k, dflts(k.fields, st.set)); });
  if (kinds.length === 1 && s.target !== target) set(kinds[0].id);
  else pick(st, 'What does it do?', kinds.map(k => { const t = sentence(st.set, k.text, k.fields, dflts(k.fields, st.set)); return { id: k.id, label: k.label, sub: `${t[0].toUpperCase()}${t.slice(1)}` }; }), set, spellKindOf(s)?.kind.id);
}
