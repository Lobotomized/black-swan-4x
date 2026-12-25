// The client: the dynasty panel.
import type { PlayerView } from '../../core/view';
import { esc } from '../cards';
import { ui } from '../state';
import { lookOn } from '../looks';
import { rulerPortrait, rulerPortraitAt, type Sitter } from '../rulerArt';

// ---------------- Characters and family tree
export const STAT_SHORT = ['W', 'V', 'C', 'S'];
export const STAT_NAMES = ['Wisdom', 'Valor', 'Charisma', 'Stewardship'];
/** Dynasties of Holy, Death and Nature: the seven numbers, by letter and by name. */
const SEVEN_SHORT = ['F', 'D', 'W', 'G', 'M', 'B', 'I'];
const SEVEN_NAMES = ['Faith', 'Dread', 'Wildness', 'Grace', 'Malice', 'Bloom', 'Industry'];
const seven = () => ui.view?.dynasty?.points !== undefined;
const shortOf = (i: number) => (seven() ? SEVEN_SHORT : STAT_SHORT)[i];
const nameOf = (i: number) => (seven() ? SEVEN_NAMES : STAT_NAMES)[i];
/** What a portrait shows of someone's numbers, as the four it draws by (a book, mail, a jewel, a chain of office). */
const looksOf = (s: number[]) => (s.length === 7 ? [Math.max(s[0], s[3]), Math.max(s[1], s[4]), Math.max(s[2], s[5]), s[6]] : s);
const titleFor = (sex?: string) => (sex === 'f' ? 'Queen' : 'King');
export type Person = NonNullable<PlayerView['dynasty']>['people'][number];
/** Ruler portraits (a look): is it on in this match? */
const portraitsOn = () => lookOn('rulerPortraits', ui.view);
/** A family member as a portrait's sitter: their rank in the family picks the crown or circlet. */
function sitter(c: Person, d: NonNullable<PlayerView['dynasty']>): Sitter {
  const rank = c.id === d.ruler ? (c.regent ? 'regent' : 'ruler') : c.reign ? 'reigned' : c.id === d.heir ? 'heir' : null;
  return { name: c.name, house: c.house, age: c.age, born: c.born, died: c.died, stats: looksOf(c.stats), rank, ...(c.sex ? { sex: c.sex } : {}) };
}
/** The family tree as SVG: each generation a row, a person beside their spouse, lines down to their children. */
export function familyTree(d: NonNullable<PlayerView['dynasty']>): string {
  const byId = new Map(d.people.map(c => [c.id, c]));
  const pics = portraitsOn(), W = (pics ? 146 : 104) + (seven() ? 28 : 0), H = pics ? 58 : 50, GX = 10, GY = 34, TX = pics ? 46 : 6;
  // a spouse with no parents of their own in the family sits beside their partner; everyone else heads a unit
  const married = new Map<number, number[]>();
  for (const c of d.people) if (c.spouse !== null && byId.has(c.spouse)) {
    const s = byId.get(c.spouse)!;
    if (!s.parents.length && c.parents.length + (c.reign ? 1 : 0) >= (s.reign ? 1 : 0)) married.set(c.id, [...(married.get(c.id) ?? []), s.id]);
  }
  const besides = new Set([...married.values()].flat());
  const units = d.people.filter(c => !besides.has(c.id));
  const kidsOf = (c: Person) => c.children.filter(k => byId.has(k)).sort((a, b) => byId.get(a)!.born - byId.get(b)!.born);
  const roots = units.filter(c => !c.parents.some(pp => byId.has(pp))).sort((a, b) => (a.reign?.[0] ?? 0) - (b.reign?.[0] ?? 0) || a.id - b.id);
  const unitW = (c: Person) => (1 + (married.get(c.id)?.length ?? 0)) * (W + GX) - GX;
  const widthOf = new Map<number, number>();
  const width = (c: Person): number => {
    const kids = kidsOf(c).filter(k => !besides.has(k)).map(k => width(byId.get(k)!));
    const w = Math.max(unitW(c), kids.reduce((a, b) => a + b, 0) + GX * 2 * Math.max(0, kids.length - 1));
    widthOf.set(c.id, w);
    return w;
  };
  const pos = new Map<number, { x: number; y: number }>();
  const lines: string[] = [];
  let maxY = 0;
  const place = (c: Person, left: number, gen: number) => {
    const w = widthOf.get(c.id)!, y = gen * (H + GY);
    maxY = Math.max(maxY, y);
    let x = left + (w - unitW(c)) / 2;
    pos.set(c.id, { x, y });
    for (const s of married.get(c.id) ?? []) { x += W + GX; pos.set(s, { x, y }); lines.push(`<line x1="${x - GX}" y1="${y + H / 2}" x2="${x}" y2="${y + H / 2}" class="ft-wed"/>`); }
    let kl = left;
    const kids = kidsOf(c).filter(k => !besides.has(k));
    const total = kids.reduce((a, k) => a + widthOf.get(k)!, 0) + GX * 2 * Math.max(0, kids.length - 1);
    kl = left + (w - total) / 2;
    const from = pos.get(c.id)!, fx = from.x + unitW(c) / 2, fy = y + H;
    for (const k of kids) {
      const kc = byId.get(k)!;
      place(kc, kl, gen + 1);
      const kp = pos.get(k)!;
      lines.push(`<path d="M${fx},${fy} V${fy + GY / 2} H${kp.x + W / 2} V${kp.y}" class="ft-line"/>`);
      kl += widthOf.get(k)! + GX * 2;
    }
  };
  let left = 0;
  // a regent starts a new branch one row below the ruler they followed
  const genOf = (c: Person) => {
    if (!c.reign) return 0;
    const before = d.people.filter(o => o.reign && o.reign[1] !== null && o.reign[1] === c.reign![0] && pos.has(o.id));
    return before.length ? Math.round(pos.get(before[0].id)!.y / (H + GY)) + 1 : 0;
  };
  for (const r of roots) { width(r); place(r, left, genOf(r)); left += widthOf.get(r.id)! + GX * 3; }
  const box = (c: Person) => {
    const p = pos.get(c.id);
    if (!p) return '';
    const cls = ['ft-person', c.died !== null ? 'dead' : '', c.id === d.ruler ? 'ruler' : '', c.id === d.heir ? 'heir' : '', c.id === ui.dynastyPick ? 'sel' : ''].join(' ');
    const crown = c.reign ? '♔ ' : '';
    const age = c.died !== null ? `† ${c.age}` : `${c.age}`;
    return `<g class="${cls}" data-person="${c.id}" transform="translate(${p.x},${p.y})"><title>${esc(c.name)} of House ${esc(c.house)}</title><rect width="${W}" height="${H}" rx="6"/>${pics ? rulerPortraitAt(sitter(c, d), 4, 3, H - 6) : ''}<text x="${TX}" y="16" class="ft-name">${crown}${esc(c.name)}</text><text x="${W - 6}" y="16" class="ft-age" text-anchor="end">${age}</text><text x="${TX}" y="31" class="ft-stats">${c.stats.map((v, i) => `${shortOf(i)}${v}`).join(' ')}</text><text x="${TX}" y="44" class="ft-traits">${esc(c.traits.map(t => t.name).join(', ') || (c.house !== d.house ? `House ${c.house}` : ''))}</text></g>`;
  };
  const wTot = Math.max(...[...pos.values()].map(p => p.x + W), W), hTot = maxY + H;
  const focus = pos.get(ui.dynastyPick ?? d.ruler);
  return `<div class="ft-wrap" data-focus-x="${focus ? focus.x + W / 2 : 0}" data-focus-y="${focus ? focus.y + H / 2 : 0}"><svg class="family-tree" width="${wTot + 4}" height="${hTot + 4}" viewBox="-2 -2 ${wTot + 4} ${hTot + 4}">${lines.join('')}${d.people.map(box).join('')}</svg></div>`;
}
export const statRow = (v: number[], than?: number[]) => v.map((x, i) => `<span class="stat" title="${nameOf(i)}">${shortOf(i)} <b>${x}</b>${than ? (x > than[i] ? '<i class="up">▲</i>' : x < than[i] ? '<i class="down">▼</i>' : '') : ''}</span>`).join('');
export function personCard(c: Person, role: string, than?: number[], d = ui.view?.dynasty ?? undefined): string {
  const when = c.died !== null ? `died aged ${c.age} (turn ${c.died})` : `aged ${c.age}`;
  const reign = c.reign ? `; ${c.reign[1] !== null ? `reigned turns ${c.reign[0]} to ${c.reign[1]}` : `on the throne since turn ${c.reign[0]}`}${c.regent ? ' (a distant cousin)' : ''}` : '';
  if (d && portraitsOn()) return `<div class="person-card with-portrait">${rulerPortrait(sitter(c, d))}<div class="pc-body"><h4>${role ? `<span class="muted small">${esc(role)}</span> ` : ''}${esc(c.name)} <span class="muted small">of House ${esc(c.house)}, ${when}${reign}</span></h4><div class="stats">${statRow(c.stats, than)}</div>${c.traits.length ? traitList(c.traits) : '<p class="muted small">No traits.</p>'}</div></div>`;
  return `<div class="person-card"><h4>${role ? `<span class="muted small">${esc(role)}</span> ` : ''}${esc(c.name)} <span class="muted small">of House ${esc(c.house)}, ${when}${reign}</span></h4><div class="stats">${statRow(c.stats, than)}</div>${c.traits.length ? traitList(c.traits) : '<p class="muted small">No traits.</p>'}</div>`;
}
/** Traits as a list, a flaw marked as one. */
const traitList = (t: { name: string; text: string; flaw?: boolean }[]) => `<ul class="abilities">${t.map(x => `<li${x.flaw ? ' class="flaw"' : ''}><b>${esc(x.name)}</b>${x.flaw ? ' <span class="small">(flaw)</span>' : ''}: <span class="small">${esc(x.text)}</span></li>`).join('')}</ul>`;
/** Dynasties of Holy, Death and Nature: the three suitors waiting for whoever of the family may marry, and the answer so far. */
function suitorCards(d: NonNullable<PlayerView['dynasty']>): string {
  return (d.suits ?? []).map(s => {
    const c = d.people.find(x => x.id === s.person);
    if (!c) return '';
    const who = `${c.id === d.ruler ? titleFor(c.sex) : 'Your heir'} ${c.name}`, word = c.sex === 'f' ? 'husband' : 'wife';
    if (!s.offers.length) return `<p class="small muted">${esc(who)} is unmarried. New suitors come on turn ${s.next}.</p>`;
    const pick = ui.pendingMarry.get(s.person);
    const said = pick === undefined ? '' : pick === -1 ? 'You turn all three down when you end the turn.' : `${c.name} marries ${s.offers[pick].name} when you end the turn.`;
    return `<section class="suitors"><h3>Choose a ${word} for ${esc(c.name)}</h3><p class="small">${esc(who)}, aged ${c.age}: <span class="stats">${statRow(c.stats)}</span></p><p class="small muted">Only the children matter: they take after both parents. <b>F</b>aith, <b>D</b>read and <b>W</b>ildness bring Holy, Death and Nature knowledge; <b>G</b>race, <b>M</b>alice and <b>B</b>loom their mana; <b>I</b>ndustry production.</p>
      ${s.offers.map((o, i) => `<div class="person-card suitor${pick === i ? ' chosen' : ''}${portraitsOn() ? ' with-portrait' : ''}">${portraitsOn() ? rulerPortrait({ name: o.name, house: o.house, age: o.age, born: o.born, stats: looksOf(o.stats), sex: o.sex }) : ''}<div class="pc-body"><h4>${esc(o.name)} <span class="muted small">of House ${esc(o.house)} (${esc(o.school)}), aged ${o.age}</span></h4><div class="stats">${statRow(o.stats)}</div>${traitList(o.traits)}<button class="ink-btn small${pick === i ? '' : ' primary'}" data-marry="${s.person}:${i}"${ui.submitted ? ' disabled' : ''}>${pick === i ? 'Chosen (tap to undo)' : 'Marry'}</button></div></div>`).join('')}
      <p><button class="ink-btn small" data-marry="${s.person}:-1"${ui.submitted ? ' disabled' : ''}>${pick === -1 ? 'All turned down (tap to undo)' : 'Turn all three down'}</button> <span class="small muted">New ones come in ${d.wait} ${d.wait === 1 ? 'turn' : 'turns'}.</span></p>${said ? `<p class="small"><b>${esc(said)}</b></p>` : '<p><button class="ink-btn small" id="marry-later">Decide later</button></p>'}</section>`;
  }).join('');
}
/** Characters: your ruler and what their stats give, the heir and the line of succession, the family tree, and the rival rulers. */
export function dynastyPanel(): string {
  const d = ui.view!.dynasty!;
  const byId = new Map(d.people.map(c => [c.id, c]));
  const r = byId.get(d.ruler)!, heir = d.heir !== null ? byId.get(d.heir) : undefined;
  let h = `<h2>House ${esc(d.house)}</h2>`;
  const wed = suitorCards(d), asks = (d.suits ?? []).some(s => s.offers.length);
  if (asks) h += wed;
  h += personCard(r, seven() ? titleFor(r.sex) : 'Ruler');
  if (!asks) h += wed;
  h += `<ul class="abilities small">${d.stats.map(s => `<li>${esc(s.name)} ${s.value}: ${esc(s.gives)}</li>`).join('')}</ul>`;
  if (heir) {
    h += personCard(heir, 'Heir', r.stats);
    if (d.line.length > 1) h += `<p class="small muted">Then: ${d.line.slice(1).map(id => esc(byId.get(id)?.name ?? '')).join(', ')}.</p>`;
  } else h += `<p class="warn">No heir. If ${esc(r.name)} dies now, a distant cousin takes the throne.</p>`;
  h += `<h3>Family tree</h3>${familyTree(d)}<p class="muted small">♔ reigned; † died. Tap a person for more.</p>`;
  const pick = ui.dynastyPick !== null ? byId.get(ui.dynastyPick) : undefined;
  if (pick && pick.id !== r.id && pick.id !== heir?.id) h += personCard(pick, '', r.stats);
  if (d.rivals.length) h += `<h3>Rival rulers</h3><ul class="abilities">${d.rivals.map(x => `<li${portraitsOn() ? ' class="rival-row"' : ''}>${portraitsOn() ? rulerPortrait({ name: x.name, house: x.house, age: x.age, stats: looksOf(x.stats), rank: 'ruler', ...(x.sex ? { sex: x.sex } : {}) }, x.color, 'rp-small') : ''}<span><b style="color:${x.color}">${esc(x.realm)}</b>: ${x.sex ? `${titleFor(x.sex)} ` : ''}${esc(x.name)} of House ${esc(x.house)}, aged ${x.age}. <span class="stats">${statRow(x.stats)}</span>${x.traits.length ? ` <span class="small">${esc(x.traits.join(', '))}</span>` : ''}</span></li>`).join('')}</ul>`;
  if (seven()) return h + `<details class="how"><summary>How rulers work</summary><p>Every ${d.points === 1 ? 'point' : `${d.points} points`} of a ruler's number give +1 a turn. Faith, Dread and Wildness (F, D, W) give Holy, Death and Nature knowledge. Grace, Malice and Bloom (G, M, B) give Holy, Death and Nature mana. Industry (I) gives production in your capital. Traits are held from birth and count while their bearer reigns.</p><p>One turn is a year. When your ruler or heir turns 18 or is widowed, three suitors come: one from a Holy, one from a Death and one from a Nature house. The strongest of the three has a drawback: a flaw, or more years and so fewer children. Only the ruler's own numbers and traits count, but children take after both parents: each number is near the parents' average, and each parent passes on a trait half of the time. The throne goes to the eldest child, son or daughter, then to that child's own children, then to the next child.</p></details>`;
  h += `<details class="how"><summary>How rulers work</summary><p>Your ruler's four stats each count: Wisdom adds ponder power, Valor at 7 or more lifts every roll your units make by 1 (at 2 or less it drags them down), Charisma adds production in your capital, and Stewardship raises your Food limit. Each of the ruler's traits is an ability your realm holds while they reign. One turn is a year: rulers marry, have children, age and die. The throne goes to the eldest child (then that child's own children, then the next child; then brothers and sisters). Children take after their parents, give or take, and sometimes inherit a trait, so an heir may be better or worse. Some buildings and discoveries tutor your heir.</p></details>`;
  return h;
}
