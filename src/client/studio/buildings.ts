// The version editor: buildings: what each costs, what it makes, and where it comes from.
import type { BuildingDef } from '../../core/types';
import { addBuilding, bonusOf, bonusesFor, buildingWords, dflts, dropBonus, powerOf, refreshTexts, removeBuilding, sentence, setBonus, setPower, BONUSES } from '../../gen/version';
import { BUILDING_FIGURES } from '../buildingArt';
import { BUILDING_GROUPS } from '../pictures/city';
import { esc } from '../cards';
import { ask, btn, buildingPic, pick, pickSource, sentenceHTML, sourceHTML, stepper, type Page, type Studio } from './shared';
import { freshName, nameFocus } from './units';

const cur = (st: Studio): BuildingDef => st.set.content.buildings[st.open.buildings!];
const shown = (st: Studio) => Object.values(st.set.content.buildings).filter(b => !b.natural);

function overview(st: Studio): string {
  return `<div class="st-bar"><p>Pick a building to change it.</p>${btn('new', '+ New building', 'primary')}</div>
    <div class="st-cards">${shown(st).map(b => `<button type="button" class="st-card" data-a="open:${esc(b.id)}"><span class="st-pic">${buildingPic(st.set, b.id)}</span><span class="st-card-words"><b>${esc(b.name)}</b><small>${esc(buildingWords(st.set, b) || 'Does nothing yet')}</small><small>${b.cost} production${b.basic ? ' · from the first turn' : ''}</small></span></button>`).join('') || '<p class="st-note">No buildings yet.</p>'}</div>`;
}
function detail(st: Studio, b: BuildingDef): string {
  const c = st.set.content;
  const power = powerOf(c, b).map(p => `<li><div><span class="st-say">It makes ${stepper(`power:${p.tree}`, 'n', p.n, 1, 50, 'Power')} ${esc(st.set.trees?.find(t => t.id === p.tree)?.name ?? p.tree)} each turn.</span></div><button type="button" class="st-x" data-a="dropPower:${esc(p.tree)}" aria-label="Remove">×</button></li>`);
  const food = b.produces.food ? [`<li><div><span class="st-say">It makes ${stepper('food', 'n', b.produces.food, 1, 50, 'Food')} Food.</span></div><button type="button" class="st-x" data-a="dropFood" aria-label="Remove">×</button></li>`] : [];
  const more = (b.bonuses ?? []).map((x, i) => { const r = bonusOf(x, 'building'); return `<li><div><span class="st-say">${r ? sentenceHTML(st, `bonus:${i}`, r.kind.text, r.kind.fields, r.values) : esc(x.text)}</span></div><button type="button" class="st-x" data-a="dropBonus:${i}" aria-label="Remove">×</button></li>`; });
  const other = b.effects.map(id => c.effects[id]).filter(e => e && e.action.kind !== 'treePower').map(e => `<li><div><span class="st-say">${esc(e.text)}</span></div><button type="button" class="st-x" data-a="dropEffect:${esc(e.id)}" aria-label="Remove">×</button></li>`);
  const rows = [...power, ...food, ...more, ...other];
  return `<div class="st-bar">${btn('open:', '← All buildings')}<span class="st-grow"></span>${btn('try', '▶ Try this building', 'primary')}</div>
  <div class="st-one"><aside class="st-face-side"><button type="button" class="st-bigpic" data-a="picture" aria-label="Change the picture">${buildingPic(st.set, b.id)}<span>Change picture</span></button><input class="ink st-name" data-in="name" value="${esc(b.name)}" maxlength="30" aria-label="Name" placeholder="Name"><div class="row">${btn('del', 'Delete', 'small')}</div></aside>
    <div class="st-main"><section class="st-box st-stats"><label>Production to build it ${stepper('building', 'cost', b.cost, 1, 999, 'Production')}</label></section>
      <section class="st-box"><h4>What it does</h4>${rows.length ? `<ul class="st-list">${rows.join('')}</ul>` : '<p class="st-note">Nothing yet.</p>'}${btn('add', '+ Add something it does', 'small')}</section>${sourceHTML(st, 'building', b.id)}</div></div>`;
}
export const buildingsPage: Page = {
  html: st => (cur(st) ? detail(st, cur(st)) : overview(st)),
  acts: {
    open: (st, id) => st.go('buildings', id),
    new: st => { st.change(() => { st.open.buildings = addBuilding(st.set, freshName(st, 'New building')).id; }); nameFocus(st); },
    del: st => { const b = cur(st); ask(st, `Delete the ${b.name}?`, 'Its discovery goes too. You can undo this.', 'Delete', () => { st.change(() => { removeBuilding(st.set, b.id); st.open.buildings = ''; }); st.say(`The ${b.name} is gone. Undo brings it back.`); }); },
    picture: st => {
      const b = cur(st), was = b.figure;
      const face = (id: string) => { b.figure = id; const pic = buildingPic(st.set, b.id); if (was) b.figure = was; else delete b.figure; return pic; };
      pick(st, `A picture for the ${b.name}`, BUILDING_GROUPS.map(([id, group]) => ({ id, label: BUILDING_FIGURES[id], pic: face(id), group })), id => st.change(() => { b.figure = id; }), was);
    },
    try: st => st.tryIt({ building: cur(st).id }),
    add: st => {
      const b = cur(st), has = new Set(powerOf(st.set.content, b).map(p => p.tree));
      const opts = [...(st.set.trees ?? []).filter(t => !has.has(t.id)).map(t => ({ id: `power:${t.id}`, label: `Makes ${t.name}`, sub: `Power to learn the ${t.name} tree, every turn` })),
        ...(b.produces.food || !st.set.content.mechanics?.food ? [] : [{ id: 'food', label: 'Makes Food', sub: 'Lets you keep a larger army' }]),
        ...bonusesFor(st.set, 'building').filter(k => k.id !== 'own_food').map(k => ({ id: `bonus:${k.id}`, label: { own_production: 'Makes production', own_raise: 'Strengthens its city\'s defence', own_radius: 'Gives its city more land' }[k.id] ?? k.label, sub: sentence(st.set, k.text, k.fields, dflts(k.fields, st.set)) }))];
      pick(st, `What does the ${b.name} do?`, opts, id => st.change(() => {
        const [k, x] = id.split(':');
        if (k === 'power') setPower(st.set, b, x, 2); else if (k === 'food') { b.produces.food = 2; refreshTexts(st.set); } else { const kind = BONUSES.find(q => q.id === x)!; setBonus(st.set, b, kind, dflts(kind.fields, st.set)); }
      }));
    },
    dropPower: (st, t) => st.change(() => { const p = powerOf(st.set.content, cur(st)).find(x => x.tree === t)!; setPower(st.set, cur(st), t, 0, p.id); }),
    dropFood: st => st.change(() => { delete cur(st).produces.food; refreshTexts(st.set); }),
    dropBonus: (st, i) => st.change(() => { dropBonus(st.set, cur(st), Number(i)); refreshTexts(st.set); }),
    dropEffect: (st, id) => st.change(() => { cur(st).effects = cur(st).effects.filter(e => e !== id); refreshTexts(st.set); }),
    source: (st, a) => pickSource(st, 'building', a.split(':')[1]),
    toNode: (st, id) => st.go('trees', id),
  },
  inputs: { name: (st, _, v) => st.change(() => { const b = cur(st); b.name = v.trim() || b.name; for (const k of Object.values(st.set.content.knowledge)) if (k.id.startsWith('k_') && k.unlocks.building === b.id && !k.bonuses?.length) k.name = b.name; refreshTexts(st.set); }) },
  field(st, h, key, value) {
    const b = cur(st), n = Number(value);
    st.change(() => {
      if (h === 'building') b.cost = n;
      else if (h === 'food') b.produces.food = n;
      else if (h.startsWith('power:')) { const t = h.slice(6); setPower(st.set, b, t, n, powerOf(st.set.content, b).find(p => p.tree === t)?.id); }
      else { const i = Number(h.slice(6)), r = bonusOf(b.bonuses![i], 'building')!; setBonus(st.set, b, r.kind, { ...r.values, [key]: value }, i); }
      refreshTexts(st.set);
    }, `b:${h}:${key}`);
  },
};
