// The version editor: knowledge trees. Discoveries are cards on a sheet: drag one to move it, drag from the ring on its
// right edge to another to lead there, tap a line to cut it. Everything can also be done from the panel beside the sheet.
import type { KnowledgeDef, SkillTree } from '../../core/types';
import { BONUSES, TREE_COLORS, TREE_MARKS, addBuilding, addDiscovery, addTree, addUnit, bonusOf, bonusesFor, comesAfter, dflts, discoveryText, dropBonus, giftOf, inTree, learnCost, link, moveDiscovery, parentsOf, refreshTexts, removeDiscovery, removeTree, renameTree, sentence, setBonus, setGift, setLearnCost, sourceOf, treesOf, unlink, type Gift } from '../../gen/version';
import { esc } from '../cards';
import { ask, btn, buildingPic, chip, pick, sentenceHTML, stepper, unitPic, type Option, type Page, type Studio } from './shared';
import { freshName, nameFocus } from './units';

const W = 208, H = 82, NW = 164, NH = 60, PAD = 14;
const cur = (st: Studio): KnowledgeDef | undefined => st.set.content.knowledge[st.open.trees!];
const tree = (st: Studio) => { const ts = treesOf(st.set); return ts.find(t => t.id === st.tree) ?? ts[0]; };
const nodes = (st: Studio) => inTree(st.set.content, tree(st).id);
const at = (k: KnowledgeDef) => ({ x: PAD + (k.col ?? 0) * W, y: PAD + (k.row ?? 0) * H });
const curve = (x1: number, y1: number, x2: number, y2: number) => { const m = (x1 + x2) / 2; return `M${x1} ${y1} C${m} ${y1} ${m} ${y2} ${x2} ${y2}`; };

function giftPic(st: Studio, k: KnowledgeDef): string {
  const g = giftOf(k);
  if (g && 'unit' in g) return unitPic(st.set, g.unit);
  if (g && 'freeUnit' in g) return unitPic(st.set, g.freeUnit);
  if (g && 'building' in g) return buildingPic(st.set, g.building);
  return `<i>${g ? '✦' : k.bonuses?.length || k.unlocks.effects?.length ? '⬆' : '?'}</i>`;
}
function sheet(st: Studio): string {
  const ks = nodes(st), c = st.set.content, cols = Math.max(2, ...ks.map(k => (k.col ?? 0) + 1)) + 1, rows = Math.max(3, ...ks.map(k => (k.row ?? 0) + 1)) + 1;
  const w = cols * W + PAD, h = rows * H + PAD;
  const lines = ks.flatMap(k => parentsOf(k).filter(p => c.knowledge[p]).map(p => { const a = at(c.knowledge[p]), b = at(k), d = curve(a.x + NW, a.y + NH / 2, b.x, b.y + NH / 2); return `<g data-link="${esc(p)}>${esc(k.id)}" tabindex="0" role="button" aria-label="Cut the line from ${esc(c.knowledge[p].name)} to ${esc(k.name)}"><path class="hit" d="${d}"/><path class="line" d="${d}"/></g>`; })).join('');
  return `<div class="st-sheet" style="--tree:${tree(st).color}"><div class="st-canvas" style="width:${w}px;height:${h}px"><svg width="${w}" height="${h}">${lines}<path class="draft" d=""/></svg>
    ${ks.map(k => { const p = at(k); return `<div class="st-node ${st.open.trees === k.id ? 'on' : ''}" data-node="${esc(k.id)}" style="left:${p.x}px;top:${p.y}px;width:${NW}px;height:${NH}px" tabindex="0" role="button" aria-label="${esc(k.name)}"><span class="st-node-pic">${giftPic(st, k)}</span><span><b>${esc(k.name)}</b><small>${learnCost(k)} to learn</small></span><span class="st-ring" data-ring title="Drag to the discovery this leads to"></span></div>`; }).join('')}
    ${ks.length ? '' : '<p class="st-empty">This tree is empty. Add its first discovery with the button above.</p>'}</div></div>`;
}
function giftWords(st: Studio, k: KnowledgeDef): string {
  const g = giftOf(k), c = st.set.content;
  if (!g) return 'nothing new to make';
  if ('unit' in g) return `the ${c.units[g.unit].name}`;
  if ('freeUnit' in g) return `a free ${c.units[g.freeUnit].name}, each time it is learned`;
  if ('building' in g) return `the ${c.buildings[g.building].name}`;
  return `the spell ${c.spells![g.spell].name}`;
}
function panel(st: Studio): string {
  const k = cur(st), c = st.set.content;
  if (!k || (k.tree ?? '') !== tree(st).id) return treePanel(st, tree(st) as SkillTree);
  const g = giftOf(k), before = parentsOf(k), open = g && ('unit' in g ? `units:${g.unit}` : 'freeUnit' in g ? `units:${g.freeUnit}` : 'building' in g ? `buildings:${g.building}` : `spells:${g.spell}`);
  const more = (k.bonuses ?? []).map((b, i) => { const r = bonusOf(b, 'discovery'); return `<li><div><span class="st-say">${r ? sentenceHTML(st, `bonus:${i}`, r.kind.text, r.kind.fields, r.values) : esc(b.text)}</span></div><button type="button" class="st-x" data-a="dropBonus:${i}" aria-label="Remove">×</button></li>`; });
  const fx = (k.unlocks.effects ?? []).filter(id => c.effects[id]).map(id => `<li><div><span class="st-say">${esc(c.effects[id].text)}</span></div><button type="button" class="st-x" data-a="dropEffect:${esc(id)}" aria-label="Remove">×</button></li>`);
  return `<aside class="st-panel"><div class="st-row"><input class="ink st-name" data-in="name" value="${esc(k.name)}" maxlength="40" aria-label="Name" placeholder="Name"><button type="button" class="st-x" data-a="node:" aria-label="Close">×</button></div>
    <label class="st-row">Costs ${stepper('node', 'cost', learnCost(k), 2, 9999, 'Cost')} ${esc(tree(st).name)} to learn</label>
    <h4>It teaches</h4><p>${open ? `<button type="button" class="st-link" data-a="goto:${esc(open)}">${esc(giftWords(st, k))}</button>` : esc(giftWords(st, k))} ${btn('gift', 'Change', 'small')}</p>
    <h4>It also improves</h4>${more.length || fx.length ? `<ul class="st-list">${more.join('')}${fx.join('')}</ul>` : ''}${btn('addBonus', '+ Add an improvement', 'small')}
    <h4>Comes after</h4><p class="st-pills">${before.map(p => `<span class="st-pill">${esc(c.knowledge[p]?.name ?? p)}<button type="button" class="st-x" data-a="cut:${esc(p)}>${esc(k.id)}" aria-label="No longer after ${esc(c.knowledge[p]?.name ?? p)}">×</button></span>`).join('') || '<span class="st-note">Nothing: it can be learned first.</span>'} ${btn('addBefore', '+ Add', 'small')}</p>
    ${before.length > 1 ? `<div class="chips tight">${chip('needs:all', 'All of them are needed', !!k.needsAll)}${chip('needs:any', 'Any one is enough', !k.needsAll)}</div>` : ''}
    <div class="row">${btn('after', '+ New discovery after this', 'small')}${btn('del', 'Delete', 'small')}</div></aside>`;
}
function treePanel(st: Studio, t: SkillTree): string {
  const real = !!t.id;
  const makers = real ? [...Object.values(st.set.content.buildings), ...Object.values(st.set.content.units)].filter(x => x.effects.some(e => { const a = st.set.content.effects[e]?.action; return a?.kind === 'treePower' && a.tree === t.id; })).map(x => x.name) : [];
  return `<aside class="st-panel">${real ? `<h4>This tree</h4><input class="ink st-name" data-in="treeName" value="${esc(t.name)}" maxlength="24" aria-label="Name of the tree">
    <div class="st-row"><span>Sign</span><span class="st-marks">${[...new Set([t.mark!, ...TREE_MARKS])].map(m => `<button type="button" class="${m === t.mark ? 'on' : ''}" data-a="mark:${m}" aria-label="Sign ${m}">${m}</button>`).join('')}</span></div>
    <div class="st-row"><span>Colour</span><span class="st-marks">${[...new Set([t.color!, ...TREE_COLORS])].map(m => `<button type="button" class="${m === t.color ? 'on' : ''}" data-a="color:${m}" style="background:${m}" aria-label="Colour ${m}"></button>`).join('')}</span></div>
    <label class="st-row">${esc(t.name)} from every city ${stepper('tree', 'power', t.cityPower ?? 0, 0, 20, 'Power')}</label>
    <p class="st-note">${makers.length ? `Also made by: ${esc(makers.join(', '))}.` : 'Nothing else makes it yet. A building or a unit can: add it on their pages.'}</p>
    <div class="row">${btn('delTree', 'Delete this tree', 'small')}</div>` : '<h4>The Knowledge tree</h4><p class="st-note">Every city researches it.</p>'}
    <h4>How to</h4><p class="st-note">Tap a discovery to change it. Drag it to move it. Drag from the ring on its right edge to another discovery to lead there. Tap a line to cut it.</p></aside>`;
}

/** What a discovery can teach: everything in the version, and new things to make on the spot. */
function giftOptions(st: Studio): Option[] {
  const c = st.set.content, k = cur(st)!, where = (kind: 'unit' | 'building' | 'spell', id: string) => { const s = sourceOf(c, kind, id); return s.from === 'start' ? 'now from the first turn' : s.from === 'nowhere' ? 'not taught anywhere yet' : s.id === k.id ? 'taught here' : `now taught by ${c.knowledge[s.id].name}`; };
  const units = Object.values(c.units).filter(u => !u.monster && u.id !== c.settler);
  return [
    { id: 'none', label: 'Nothing new to make', sub: 'Only the improvements below' },
    { id: 'newUnit', label: '+ A new unit', group: 'Make something new' }, { id: 'newBuilding', label: '+ A new building', group: 'Make something new' },
    ...units.map(u => ({ id: `unit:${u.id}`, label: u.name, sub: where('unit', u.id), pic: unitPic(st.set, u.id), group: 'Train a unit' })),
    ...Object.values(c.buildings).filter(b => !b.natural).map(b => ({ id: `building:${b.id}`, label: b.name, sub: where('building', b.id), pic: buildingPic(st.set, b.id), group: 'Build a building' })),
    ...Object.values(c.spells ?? {}).map(s => ({ id: `spell:${s.id}`, label: s.name, sub: where('spell', s.id), group: 'Cast a spell' })),
    ...units.map(u => ({ id: `freeUnit:${u.id}`, label: `A free ${u.name}`, sub: 'One joins you each time it is learned, and it can be learned again', pic: unitPic(st.set, u.id), group: 'Get a unit at once' })),
  ];
}
/** What a discovery newly teaches is called after it, as the Crusader is, unless something to make already has that name. */
function nameFor(st: Studio, k: KnowledgeDef, plain: string): string {
  const c = st.set.content, taken = [...Object.values(c.units), ...Object.values(c.buildings), ...Object.values(c.spells ?? {})].some(x => x.name === k.name);
  return /^New discovery/.test(k.name) || taken ? freshName(st, /^New discovery/.test(k.name) ? plain : k.name) : k.name;
}
/** Taught here from now on, and no longer where it was taught before. */
function teachHere(st: Studio, k: KnowledgeDef, kind: 'unit' | 'building' | 'spell', id: string) {
  const c = st.set.content;
  for (const o of Object.values(c.knowledge)) if (o !== k && o.unlocks[kind] === id) setGift(st.set, o, null);
  const old = giftOf(k), named = old && ('unit' in old ? c.units[old.unit].name : 'building' in old ? c.buildings[old.building].name : 'spell' in old ? c.spells![old.spell].name : c.units[old.freeUnit].name);
  setGift(st.set, k, { [kind]: id } as Gift);
  // a discovery still called after what it taught, or never named, takes the new thing's name
  if (/^New discovery( \d+)?$/.test(k.name) || k.name === named) k.name = (kind === 'unit' ? c.units : kind === 'building' ? c.buildings : c.spells!)[id].name;
}

export const treesPage: Page = {
  html(st) {
    st.tree = tree(st).id;
    return `<div class="st-bar"><span class="chips tight">${treesOf(st.set).map(t => chip(`tree:${t.id}`, `${esc(t.mark ?? '')} ${esc(t.name)}`, t.id === st.tree, `style="--tree:${t.color}"`)).join('')}${(st.set.trees?.length ?? 0) < 8 ? btn('newTree', '+ New tree', 'small') : ''}</span><span class="st-grow"></span>${cur(st) ? btn('try', '▶ Try with this learned') : ''}${btn('new', '+ New discovery', 'primary')}</div>
      <div class="st-treework">${sheet(st)}${panel(st)}</div>`;
  },
  acts: {
    tree: (st, id) => { st.tree = id; st.open.trees = ''; st.render(); },
    node: (st, id) => { st.open.trees = id; st.render(); },
    newTree: st => { st.change(() => { let n = 'New tree', i = 2; while (st.set.trees?.some(t => t.name === n)) n = `New tree ${i++}`; st.tree = addTree(st.set, n).id; st.open.trees = ''; }); nameFocus(st); },
    delTree: st => { const t = tree(st); const n = nodes(st).length; ask(st, `Delete the ${t.name} tree?`, `${n ? `Its ${n} ${n === 1 ? 'discovery goes' : 'discoveries go'} too. The units and buildings they teach stay, but nobody can get them until you put them somewhere else. ` : ''}You can undo this.`, 'Delete', () => st.change(() => { removeTree(st.set, t.id); st.tree = treesOf(st.set)[0].id; st.open.trees = ''; })); },
    mark: (st, m) => st.change(() => { (tree(st) as SkillTree).mark = m; }), color: (st, m) => st.change(() => { (tree(st) as SkillTree).color = m; }),
    new: st => { st.change(() => { const k = addDiscovery(st.set, tree(st).id, freshName(st, 'New discovery')); setLearnCost(k, 12); st.open.trees = k.id; }); nameFocus(st); reveal(st); },
    after: st => { const p = cur(st)!; st.change(() => { const k = addDiscovery(st.set, p.tree ?? '', freshName(st, 'New discovery'), { col: (p.col ?? 0) + 1, row: p.row ?? 0 }); link(st.set, p.id, k.id); setLearnCost(k, learnCost(p) + 6); st.open.trees = k.id; }); nameFocus(st); reveal(st); },
    try: st => st.tryIt({ discovery: cur(st)!.id }),
    del: st => { const k = cur(st)!; st.change(() => { removeDiscovery(st.set, k.id); st.open.trees = ''; }); st.say(`${k.name} is gone. Undo brings it back.`); },
    goto: (st, a) => { const [tab, id] = a.split(':'); st.go(tab as 'units', id); },
    gift: st => pick(st, 'What does it teach?', giftOptions(st), id => st.change(() => {
      const k = cur(st)!, [kind, x] = id.split(':');
      if (kind === 'none') setGift(st.set, k, null);
      else if (kind === 'newUnit') { const u = addUnit(st.set, nameFor(st, k, 'New unit')); teachHere(st, k, 'unit', u.id); }
      else if (kind === 'newBuilding') { const b = addBuilding(st.set, nameFor(st, k, 'New building')); teachHere(st, k, 'building', b.id); }
      else if (kind === 'freeUnit') setGift(st.set, k, { freeUnit: x });
      else teachHere(st, k, kind as 'unit', x);
    }), (g => (g ? Object.entries(g)[0].join(':') : 'none'))(giftOf(cur(st)!))),
    addBonus: st => pick(st, 'What does it improve?', bonusesFor(st.set, 'discovery').map(b => ({ id: b.id, label: b.label, sub: sentence(st.set, b.text, b.fields, dflts(b.fields, st.set)) })), id => { const b = BONUSES.find(x => x.id === id)!; st.change(() => setBonus(st.set, cur(st)!, b, dflts(b.fields, st.set))); }),
    dropBonus: (st, i) => st.change(() => dropBonus(st.set, cur(st)!, Number(i))),
    dropEffect: (st, id) => st.change(() => { const k = cur(st)!; k.unlocks.effects = k.unlocks.effects!.filter(e => e !== id); k.text = discoveryText(st.set, k); }),
    addBefore: st => { const k = cur(st)!, c = st.set.content; pick(st, `What comes before ${k.name}?`, nodes(st).filter(o => o !== k && !parentsOf(k).includes(o.id) && !comesAfter(c, o.id, k.id)).sort((a, b) => (a.col ?? 0) - (b.col ?? 0)).map(o => ({ id: o.id, label: o.name })), id => st.change(() => link(st.set, id, k.id))); },
    cut: (st, a) => { const [p, k] = a.split('>'); st.change(() => unlink(st.set, p, k)); },
    needs: (st, v) => st.change(() => { const k = cur(st)!; if (v === 'all') k.needsAll = true; else delete k.needsAll; }),
  },
  inputs: {
    name: (st, _, v) => st.change(() => { const k = cur(st)!; k.name = v.trim() || k.name; }),
    treeName: (st, _, v) => st.change(() => { const t = tree(st) as SkillTree; renameTree(st.set, t, v.replace(/[<>&"'`]/g, '').trim() || t.name); }),
  },
  field(st, h, key, value) {
    st.change(() => {
      if (h === 'node') setLearnCost(cur(st)!, Number(value));
      else if (h === 'tree') (tree(st) as SkillTree).cityPower = Number(value);
      else { const k = cur(st)!, i = Number(h.slice(6)), r = bonusOf(k.bonuses![i], 'discovery')!; setBonus(st.set, k, r.kind, { ...r.values, [key]: value }, i); }
      refreshTexts(st.set);
    }, `t:${st.open.trees}:${h}:${key}`);
  },
  shown: wire,
};

/** Bring the chosen discovery into sight on its sheet. */
function reveal(st: Studio) {
  const box = st.root.querySelector<HTMLElement>('.st-sheet'), n = st.root.querySelector<HTMLElement>('.st-node.on');
  if (!box || !n) return;
  if (n.offsetLeft < box.scrollLeft || n.offsetLeft + NW > box.scrollLeft + box.clientWidth) box.scrollLeft = n.offsetLeft - 40;
  if (n.offsetTop < box.scrollTop || n.offsetTop + NH > box.scrollTop + box.clientHeight) box.scrollTop = n.offsetTop - 40;
}
function wire(st: Studio) {
  const box = st.root.querySelector<HTMLElement>('.st-sheet')!, canvas = box.querySelector<HTMLElement>('.st-canvas')!, draft = box.querySelector<SVGPathElement>('.draft')!;
  const spot = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const under = (e: PointerEvent) => (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('.st-node') ?? null;
  box.querySelectorAll<SVGGElement>('[data-link]').forEach(g => {
    const cut = () => { const [p, k] = g.dataset.link!.split('>'), c = st.set.content; st.change(() => unlink(st.set, p, k)); st.say(`${c.knowledge[p].name} no longer leads to ${c.knowledge[k].name}. Undo brings it back.`); };
    g.addEventListener('click', cut);
    g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cut(); } });
  });
  box.querySelectorAll<HTMLElement>('.st-node').forEach(n => {
    const id = n.dataset.node!, k = st.set.content.knowledge[id];
    n.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); st.open.trees = id; st.render(); } });
    n.addEventListener('pointerdown', e => {
      if (e.button) return;
      const ring = !!(e.target as HTMLElement).closest('[data-ring]');
      // on a touch screen a finger scrolls the sheet: only the ring and the chosen discovery are dragged
      if (e.pointerType === 'touch' && !ring && !n.classList.contains('on')) { n.addEventListener('click', () => { st.open.trees = id; st.render(); }, { once: true }); return; }
      e.preventDefault();
      const from = spot(e), start = at(k);
      let moved = false, over: HTMLElement | null = null;
      const ghost = document.createElement('div');
      ghost.className = 'st-spot';
      const drag = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        const p = spot(ev);
        if (!moved && Math.hypot(p.x - from.x, p.y - from.y) < 6) return;
        moved = true;
        // near an edge the sheet scrolls along
        const r = box.getBoundingClientRect();
        if (ev.clientX > r.right - 30) box.scrollLeft += 12; else if (ev.clientX < r.left + 30) box.scrollLeft -= 12;
        if (ev.clientY > r.bottom - 30) box.scrollTop += 12; else if (ev.clientY < r.top + 30) box.scrollTop -= 12;
        if (ring) {
          draft.setAttribute('d', curve(start.x + NW, start.y + NH / 2, p.x, p.y));
          over?.classList.remove('aim'); over = under(ev); if (over === n) over = null; over?.classList.add('aim');
        } else {
          n.classList.add('lifted');
          n.style.left = `${start.x + p.x - from.x}px`; n.style.top = `${start.y + p.y - from.y}px`;
          const c = cell(start.x + p.x - from.x, start.y + p.y - from.y);
          ghost.style.cssText = `left:${PAD + c.col * W}px;top:${PAD + c.row * H}px;width:${NW}px;height:${NH}px`;
          if (!ghost.isConnected) canvas.prepend(ghost);
        }
      };
      const stop = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return;
        window.removeEventListener('pointermove', drag); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop);
        ghost.remove();
        if (ev.type === 'pointercancel') { st.render(); return; }
        if (!moved) { st.open.trees = id; st.render(); return; }
        if (ring) {
          const to = under(ev)?.dataset.node;
          draft.setAttribute('d', '');
          if (!to || to === id) { st.render(); if (!to) st.say('Drop the line on the discovery it should lead to.'); return; }
          let why = '';
          st.change(() => { why = link(st.set, id, to); });
          if (why) st.say(why);
          return;
        }
        const p = spot(ev), c = cell(start.x + p.x - from.x, start.y + p.y - from.y);
        st.change(() => { moveDiscovery(st.set, id, c.col, c.row); st.open.trees = id; });
        if ((k.col ?? 0) > c.col) st.say(`${k.name} comes after ${parentsOf(k).map(x => st.set.content.knowledge[x].name).join(' and ')}, so it stays to the right.`);
      };
      window.addEventListener('pointermove', drag); window.addEventListener('pointerup', stop); window.addEventListener('pointercancel', stop);
    });
  });
}
const cell = (x: number, y: number) => ({ col: Math.max(0, Math.round((x - PAD) / W)), row: Math.max(0, Math.round((y - PAD) / H)) });
