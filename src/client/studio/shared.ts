// The version editor: what its pages share: the version being edited, undo, dialogs to pick from, and the sentences with
// a control where each number or word can be changed.
import { unitClassOf, type PlayerView } from '../../core/view';
import type { CustomSet } from '../../gen/custom';
import { DIE_WORD, LAND_PICK, LAND_WORD, fieldWord, inTree, makeBasic, sourceOf, teach, treesOf, type Field, type Values } from '../../gen/version';
import { buildingPicture } from '../buildingArt';
import { esc } from '../cards';
import { unitPortrait } from '../unitArt';

export type Tab = 'units' | 'buildings' | 'trees' | 'spells' | 'maps' | 'rules';
export interface Option { id: string; label: string; sub?: string; pic?: string; group?: string }
export interface Studio {
  set: CustomSet;
  /** the open entry of each page ('' or absent: the page's overview) */
  open: Partial<Record<Tab, string>>;
  tab: Tab;
  /** the tree shown on the Trees page */
  tree: string;
  /** Make a change: it can be undone, is saved, and the page is drawn again. Changes with one `run` in a row undo together. */
  change(fn: () => void, run?: string): void;
  render(): void;
  go(tab: Tab, id?: string): void;
  say(msg: string): void;
  tryIt(of?: import('../../gen/trial').TrialOf): void;
  root: HTMLElement;
}
/** A page: its HTML, what its buttons do (data-a="name:argument"), and what to do once it is on screen. */
export interface Page {
  html(st: Studio): string;
  acts: Record<string, (st: Studio, arg: string, el: HTMLElement) => void>;
  /** a sentence's control was changed: `host` is the sentence (its data-h) */
  field?(st: Studio, host: string, key: string, value: number | string): void;
  /** a box was filled in (data-in="name:argument") */
  inputs?: Record<string, (st: Studio, arg: string, value: string) => void>;
  shown?(st: Studio): void;
}

/** Just enough of a match's view for the drawings of units and buildings. */
function pictureView(set: CustomSet): PlayerView {
  const c = set.content;
  return { seed: 7, mechanics: c.mechanics, unitTypes: Object.fromEntries(Object.values(c.units).map(u => [u.id, { ...u, cls: unitClassOf(c, u) }])), buildings: c.buildings } as unknown as PlayerView;
}
export const unitPic = (set: CustomSet, id: string, cls = '') => unitPortrait(pictureView(set), id, '#8c2b1e', cls);
export const buildingPic = (set: CustomSet, id: string) => buildingPicture(pictureView(set), id);

export const btn = (act: string, label: string, cls = '', more = '') => `<button type="button" class="ink-btn ${cls}" data-a="${esc(act)}" ${more}>${label}</button>`;
export const chip = (act: string, label: string, on: boolean, more = '') => `<button type="button" class="chip-opt ${on ? 'on' : ''}" aria-pressed="${on}" data-a="${esc(act)}" ${more}>${label}</button>`;
/** − 5 + : a number to step or type. Without `h` it is a page's own number (`key` names it). */
export const stepper = (h: string, key: string, value: number, min: number, max: number, label = key) =>
  `<span class="st-num" data-h="${esc(h)}" data-k="${esc(key)}" data-min="${min}" data-max="${max}"><button type="button" data-step="-1" aria-label="${esc(label)}: less" ${value <= min ? 'disabled' : ''}>−</button><input inputmode="numeric" value="${value}" aria-label="${esc(label)}" size="${Math.max(2, String(value).length)}"><button type="button" data-step="1" aria-label="${esc(label)}: more" ${value >= max ? 'disabled' : ''}>+</button></span>`;
/** A sentence with a control where each field stands. */
export function sentenceHTML(st: Studio, h: string, text: string, fields: Field[], v: Values): string {
  return text.split(/(\{\w+\})/).map(part => {
    const key = part.match(/^\{(\w+)\}$/)?.[1], f = key && fields.find(x => x.key === key);
    if (!key || !f) return esc(part);
    if (f.kind === 'number') return stepper(h, key, Number(v[key]), f.min ?? 1, f.max ?? 99, 'Number');
    return `<button type="button" class="st-slot" data-slot="${f.kind}" data-h="${esc(h)}" data-k="${esc(key)}">${esc(fieldWord(st.set, f, v[key]))}</button>`;
  }).join('');
}
export function fieldOptions(st: Studio, kind: string): Option[] {
  const c = st.set.content;
  switch (kind) {
    case 'terrain': return Object.entries(LAND_WORD).filter(([t]) => t !== 'water').map(([id, label]) => ({ id, label }));
    case 'land': return Object.entries(LAND_PICK).filter(([id]) => id !== 'food').map(([id, label]) => ({ id, label }));
    case 'die': return Object.entries(DIE_WORD).map(([id, label]) => ({ id, label }));
    case 'tree': return (st.set.trees ?? []).map(t => ({ id: t.id, label: `${t.mark ?? ''} ${t.name}` }));
    case 'unit': return Object.values(c.units).filter(u => !u.monster && !u.canFound).map(u => ({ id: u.id, label: u.name, pic: unitPic(st.set, u.id) }));
    case 'building': return Object.values(c.buildings).filter(b => !b.natural).map(b => ({ id: b.id, label: b.name, pic: buildingPic(st.set, b.id) }));
    default: return [];
  }
}

// ---------------------------------------------------------------- pieces more than one page uses
/** A die, face by face: step a number, type it, drop a face, add one. */
export function dieHTML(act: string, title: string, faces: { value: number; effect?: string }[], least = 1, note = ''): string {
  const mean = faces.length ? faces.reduce((s, f) => s + f.value, 0) / faces.length : 0;
  const words = !faces.length ? 'none' : mean > 999 ? 'almost always wins' : `rolls ${Math.round(mean * 10) / 10} on average`;
  return `<section class="st-die"><h4>${esc(title)} <small>${words}</small></h4><div class="st-faces">${faces.map((f, i) => `<span class="st-face">${faces.length > least ? `<button type="button" class="st-face-x" data-a="${act}:drop:${i}" aria-label="${esc(title)}: remove the ${f.value} face">×</button>` : ''}${stepper(`${act}:${i}`, 'face', f.value, 0, 999999999, `${title}, face ${i + 1}`)}</span>`).join('')}${faces.length < 12 ? `<button type="button" class="st-face-add" data-a="${act}:add" aria-label="${esc(title)}: add a face">+<small>face</small></button>` : ''}</div>${note ? `<p class="st-note">${note}</p>` : ''}</section>`;
}
export function changeDie(faces: { value: number }[], what: string, i: string) {
  if (what === 'add') faces.push({ value: faces.length ? faces[faces.length - 1].value : 2 });
  else if (what === 'drop') faces.splice(Number(i), 1);
}
export type Thing = 'unit' | 'building' | 'spell';
/** "Where it comes from", as a sentence with a button to change it. */
export function sourceHTML(st: Studio, kind: Thing, id: string): string {
  const c = st.set.content, src = sourceOf(c, kind, id), verb = kind === 'unit' ? 'train' : kind === 'building' ? 'build' : 'cast';
  const treeName = (t?: string) => treesOf(st.set).find(x => x.id === (t ?? ''))?.name ?? 'Knowledge';
  const say = src.from === 'start' ? `Any city can ${verb} it from the first turn.` : src.from === 'nowhere' ? `<b class="st-bad">Nobody can ${kind === 'spell' ? 'learn' : 'get'} it yet.</b>`
    : `${src.free ? 'One joins you each time you learn' : `You can ${verb} it once you learn`} <button type="button" class="st-link" data-a="toNode:${esc(src.id)}">${esc(c.knowledge[src.id].name)}</button> on the ${esc(treeName(c.knowledge[src.id].tree))} tree.`;
  return `<section class="st-box"><h4>Where it comes from</h4><p>${say}</p>${btn(`source:${kind}:${id}`, 'Change', 'small')}</section>`;
}
export function pickSource(st: Studio, kind: Thing, id: string) {
  const c = st.set.content, src = sourceOf(c, kind, id), opts: Option[] = [];
  if (kind !== 'spell') opts.push({ id: 'start', label: 'From the first turn', sub: `Any city can ${kind === 'unit' ? 'train' : 'build'} it, with nothing to learn` });
  for (const t of treesOf(st.set)) {
    const g = `${t.name} tree`;
    opts.push({ id: `tree:${t.id}`, label: `First step of the ${t.name} tree`, sub: 'A new discovery with nothing before it', group: g });
    for (const k of inTree(c, t.id).sort((a, b) => (a.col ?? 0) - (b.col ?? 0) || (a.row ?? 0) - (b.row ?? 0))) if (!(src.from === 'discovery' && src.id === k.id)) opts.push({ id: `after:${k.id}`, label: `After ${k.name}`, group: g });
  }
  pick(st, 'Where does it come from?', opts, to => st.change(() => {
    if (to === 'start') { if (kind !== 'spell') makeBasic(st.set, kind, id); return; }
    const after = to.startsWith('after:') ? to.slice(6) : undefined;
    teach(st.set, kind, id, after ? c.knowledge[after].tree ?? '' : to.slice(5), after);
  }), src.from === 'start' ? 'start' : undefined);
}

// ---------------------------------------------------------------- dialogs
let dialog: HTMLElement | null = null;
let backTo: HTMLElement | null = null;
export const dialogOpen = () => !!dialog;
export function closeDialog() { dialog?.remove(); dialog = null; if (backTo?.isConnected) backTo.focus(); backTo = null; }
function openDialog(st: Studio, title: string, inner: string): HTMLElement {
  closeDialog();
  backTo = document.activeElement as HTMLElement | null;
  dialog = document.createElement('div');
  dialog.className = 'st-veil';
  dialog.innerHTML = `<div class="st-dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header><h3>${esc(title)}</h3><button type="button" class="st-x" data-close aria-label="Close">×</button></header>${inner}</div>`;
  st.root.append(dialog);
  dialog.addEventListener('click', e => { if (e.target === dialog || (e.target as HTMLElement).closest('[data-close]')) closeDialog(); });
  return dialog;
}
/** Pick one from a list (with a box to search it when it is long). */
export function pick(st: Studio, title: string, options: Option[], done: (id: string) => void, now?: string) {
  const long = options.length > 10;
  let group = '';
  const groups = [...new Set(options.map(o => o.group ?? ''))].filter(Boolean), jump = options.length > 80 && groups.length > 1;
  const list = options.map(o => { const head = o.group && o.group !== group ? `<h4 data-group="${esc(o.group)}">${esc(group = o.group)}</h4>` : ''; return `${head}<button type="button" class="st-opt ${o.id === now ? 'on' : ''}" data-id="${esc(o.id)}">${o.pic ? `<span class="st-opt-pic">${o.pic}</span>` : ''}<span><b>${esc(o.label)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span></button>`; }).join('');
  const d = openDialog(st, title, `${long ? '<input class="ink st-find" placeholder="Search" aria-label="Search">' : ''}${jump ? `<label class="st-jump">Go to <select class="ink">${groups.map(g => `<option>${esc(g)}</option>`).join('')}</select></label>` : ''}<p class="st-note st-none" hidden>Nothing has that name. Try a shorter or plainer word.</p><div class="st-opts ${options.length > 10 && options.every(o => o.pic && !o.sub) ? 'grid' : ''}">${list || '<p class="st-note">There is nothing to pick yet.</p>'}</div>`);
  d.querySelectorAll<HTMLElement>('.st-opt').forEach(b => { b.onclick = () => { closeDialog(); done(b.dataset.id!); }; });
  const box = d.querySelector<HTMLElement>('.st-opts')!, heads = [...d.querySelectorAll<HTMLElement>('h4[data-group]')], to = d.querySelector<HTMLSelectElement>('.st-jump select');
  const show = (x: HTMLElement) => { box.scrollTop += x.getBoundingClientRect().top - box.getBoundingClientRect().top; };
  if (to) {
    to.onchange = () => { if (find?.value) { find.value = ''; find.dispatchEvent(new Event('input')); } show(heads[to.selectedIndex]); };
    // the list names the group in view
    box.onscroll = () => { const top = box.getBoundingClientRect().top + 8; to.selectedIndex = Math.max(0, heads.filter(h => h.getBoundingClientRect().top <= top).length - 1); };
    const on = d.querySelector<HTMLElement>('.st-opt.on');
    if (on) { show(on); box.scrollTop -= 60; }
  }
  const find = d.querySelector<HTMLInputElement>('.st-find');
  if (find) {
    find.oninput = () => {
      const q = find.value.trim().toLowerCase();
      d.querySelectorAll<HTMLElement>('.st-opt').forEach(b => { b.hidden = !b.textContent!.toLowerCase().includes(q); });
      d.querySelectorAll<HTMLElement>('h4').forEach(x => { x.hidden = !!q; });
      const way = d.querySelector<HTMLElement>('.st-jump');
      if (way) way.hidden = !!q;
      d.querySelector<HTMLElement>('.st-none')!.hidden = !!d.querySelector('.st-opt:not([hidden])');
    };
    find.onkeydown = e => { if (e.key === 'Enter') d.querySelector<HTMLElement>('.st-opt:not([hidden])')?.click(); };
    if (matchMedia('(hover: hover)').matches) find.focus();
  } else d.querySelector<HTMLElement>('.st-opt.on, .st-opt')?.focus();
}
/** Ask before something goes. */
export function ask(st: Studio, title: string, text: string, yes: string, done: () => void) {
  const d = openDialog(st, title, `<p>${esc(text)}</p><div class="row st-end"><button type="button" class="ink-btn" data-close>Keep it</button><button type="button" class="ink-btn primary" data-yes>${esc(yes)}</button></div>`);
  d.querySelector<HTMLElement>('[data-yes]')!.onclick = () => { closeDialog(); done(); };
  d.querySelector<HTMLElement>('.ink-btn')!.focus();
}
