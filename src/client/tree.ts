// The Knowledge tree: everything the player knows, laid out by how it was found.
// Only known items appear. No placeholders, nothing that hints at the hidden tree's shape.
import type { PlayerView } from '../core/view';
import type { Lane } from '../core/types';
import { treeName } from '../core/treeDefs';
import { esc } from './cards';
import { resourceSVG } from './ink';
import { ILLUM_DEFS, roundel } from './parchment';

/** Knowledge and school trees, Inked: branches and illuminated roundels; `grow` holds what was learned last turn, whose branch grows into place. */
export interface TreeInk { inked: boolean; grow?: Set<string>; /** Tree progress bars (Science only): a bar on each discovery not yet learned */ bars?: boolean; /** Knowledge vignettes: the tree's id (and a skill tree's colour), for the pictures in its tooltips */ vig?: { lane: string; tint?: string } }
/** A point on a cubic curve, and the curve's direction there. */
function onCurve(p: number[], t: number) {
  const u = 1 - t, b = (i: number) => u * u * u * p[i] + 3 * u * u * t * p[i + 2] + 3 * u * t * t * p[i + 4] + t * t * t * p[i + 6];
  const d = (i: number) => 3 * u * u * (p[i + 2] - p[i]) + 6 * u * t * (p[i + 4] - p[i + 2]) + 3 * t * t * (p[i + 6] - p[i + 4]);
  return { x: b(0), y: b(1), a: Math.atan2(d(1), d(0)) * 180 / Math.PI };
}
/** Leaves along a known branch: one or two small inked leaves, alternating sides. */
function leaves(p: number[], n: number, salt: number): string {
  let out = '';
  for (let i = 0; i < n; i++) {
    const t = 0.35 + i * 0.3, c = onCurve(p, t), side = (i + salt) % 2 ? 1 : -1;
    out += `<path class="leaf" d="M0 0 C3 ${-4 * side} 8 ${-4 * side} 10 0 C8 ${2 * side} 3 ${2 * side} 0 0 Z" transform="translate(${c.x.toFixed(1)} ${c.y.toFixed(1)}) rotate(${(c.a + side * 38).toFixed(0)})"/>`;
  }
  return out;
}

export interface TreeNode {
  id: string; label: string; sub?: string;
  kind: 'root' | 'group' | 'resource' | 'unit' | 'building' | 'bonus' | 'tech' | 'ability' | 'spell' | 'work';
  parent?: string; turn: number;
  /** what to open when tapped: 'unit:u1' | 'building:b2' | 'res:r1' | 'know:k3' | 'tech:4' | 'effect:e9' */
  card?: string;
  glyph?: number;
}

/** One tree's discoveries (Knowledge, Culture or Magic), each under what led to it. */
export function buildTree(v: PlayerView, lane: Lane = 'knowledge'): TreeNode[] {
  const nodes = new Map<string, TreeNode>();
  const nameOf = (l?: string) => v.lanes.find(x => x.id === l)?.name ?? treeName(l);
  const add = (n: TreeNode) => { if (!nodes.has(n.id)) nodes.set(n.id, n); return nodes.get(n.id)!; };
  add({ id: 'root', label: lane === 'knowledge' ? 'What you know' : `${nameOf(lane)} you know`, kind: 'root', turn: 0 });
  const all = v.knowledge;
  v = { ...v, knowledge: all.filter(k => (k.lane ?? 'knowledge') === lane), upgrades: v.upgrades.filter(u => (u.lane ?? 'knowledge') === lane) };
  const byUnlock = (key: 'unit' | 'building', id: string) => v.knowledge.find(k => k.unlocks[key] === id);
  const groupFor = (topic: string): string => {
    if (topic === 'everything') return 'root';
    const [kind, id] = topic.split(':');
    if (kind === 'knowledge') {
      if (v.knowledge.some(k => k.id === id)) return `k:${id}`;
      // led to by a discovery in another tree: name it, and that tree
      const other = all.find(k => k.id === id);
      return other ? add({ id: `g:${topic}`, label: other.name, sub: `from the ${nameOf(other.lane)} tree`, kind: 'group', parent: 'root', turn: 0, card: `know:${id}` }).id : 'root';
    }
    if (kind === 'terrain') return add({ id: `g:${topic}`, label: id[0].toUpperCase() + id.slice(1), sub: 'pondering the land', kind: 'group', parent: 'root', turn: 0, card: `topic:${topic}` }).id;
    if (kind === 'unit') {
      const k = byUnlock('unit', id);
      if (k) return `k:${k.id}`;
      return add({ id: `g:${topic}`, label: v.unitTypes[id]?.name ?? 'A unit', sub: 'observed', kind: 'group', parent: 'root', turn: 0, card: `unit:${id}` }).id;
    }
    if (kind === 'building') {
      const k = byUnlock('building', id);
      if (k) return `k:${k.id}`;
      return add({ id: `g:${topic}`, label: v.buildings[id]?.name ?? 'A building', sub: 'seen', kind: 'group', parent: 'root', turn: 0, card: `building:${id}` }).id;
    }
    return 'root';
  };
  const known = [...v.knowledge].sort((a, b) => a.turn - b.turn);
  for (const k of known) {
    const kind = k.kind as TreeNode['kind'];
    const card = `know:${k.id}`;
    const glyph = k.unlocks.resource ? v.resources[k.unlocks.resource]?.glyph : undefined;
    nodes.set(`k:${k.id}`, { id: `k:${k.id}`, label: k.name, sub: `turn ${k.turn}`, kind, turn: k.turn, card, glyph, parent: 'root' });
  }
  // parents after all known nodes exist (a node's source is always something found earlier)
  for (const k of known) nodes.get(`k:${k.id}`)!.parent = groupFor(k.from);
  v.upgrades.forEach((u, i) => {
    add({ id: `t:${i}`, label: u.name, sub: `turn ${u.turn}`, kind: 'tech', parent: groupFor(u.topic), turn: u.turn, card: `tech:${i}` });
  });
  // abilities whose text needed another discovery hang under their unit or building
  for (const k of known) {
    const host = k.unlocks.unit ? v.unitTypes[k.unlocks.unit] : k.unlocks.building ? v.buildings[k.unlocks.building] : undefined;
    if (!host) continue;
    const faces = 'attack' in host ? [...host.attack, ...host.defense].map(f => f?.effect).filter((x): x is string => !!x) : [];
    for (const e of new Set([...host.effects, ...faces])) {
      const eff = v.effects[e];
      if (!eff || !eff.gatedBy.length) continue;
      const by = eff.gatedBy.map(g => v.knowledge.find(x => x.id === g)).filter(Boolean);
      const turn = Math.max(k.turn, ...by.map(b => b!.turn));
      add({ id: `a:${e}:${k.id}`, label: eff.name || 'Ability', sub: `revealed by ${by.map(b => b!.name).join(', ')}`, kind: 'ability', parent: `k:${k.id}`, turn, card: `effect:${e}` });
    }
  }
  return [...nodes.values()];
}

const KIND_MARK: Record<TreeNode['kind'], string> = { root: '✶', group: '◌', resource: '◆', unit: '⚔', building: '⌂', bonus: '✧', tech: '▲', ability: '∴', spell: '✺', work: '⚒' };
const KIND_COLOR: Record<TreeNode['kind'], string> = { root: '#2a1d12', group: '#6b4a2b', resource: '#7a3b16', unit: '#8c2b1e', building: '#3e5a2a', bonus: '#6b3d74', tech: '#24406b', ability: '#6b3d74', spell: '#7a2e5c', work: '#5a4a1e' };

/** Layered left-to-right layout. Returns positioned nodes and canvas size. */
export function layoutTree(nodes: TreeNode[]) {
  const kids = new Map<string, TreeNode[]>();
  for (const n of nodes) if (n.parent) (kids.get(n.parent) ?? kids.set(n.parent, []).get(n.parent)!).push(n);
  for (const list of kids.values()) list.sort((a, b) => a.turn - b.turn || a.label.localeCompare(b.label));
  const pos = new Map<string, { x: number; y: number; depth: number }>();
  let leaf = 0;
  const W = 210, H = 44;
  const walk = (n: TreeNode, depth: number): number => {
    const ch = kids.get(n.id) ?? [];
    let y: number;
    if (!ch.length) y = leaf++ * H;
    else { const ys = ch.map(c => walk(c, depth + 1)); y = (ys[0] + ys[ys.length - 1]) / 2; }
    pos.set(n.id, { x: depth * W, y, depth });
    return y;
  };
  walk(nodes.find(n => n.id === 'root')!, 0);
  const maxDepth = Math.max(...[...pos.values()].map(p => p.depth));
  return { pos, width: (maxDepth + 1) * W, height: Math.max(1, leaf) * H };
}

export function treeSVG(v: PlayerView, nodes: TreeNode[], ink: TreeInk = { inked: false }): string {
  const { pos, width, height } = layoutTree(nodes);
  const BW = 176, BH = 34;
  const out: string[] = [`<svg class="tree${ink.inked ? ' inked' : ''}" xmlns="http://www.w3.org/2000/svg" viewBox="-20 -30 ${width + 40} ${height + 40}" width="${width + 40}" height="${height + 40}">${ink.inked ? ILLUM_DEFS : ''}<g class="tree-g">`];
  for (const n of nodes) {
    if (!n.parent) continue;
    const a = pos.get(n.parent), b = pos.get(n.id);
    if (!a || !b) continue;
    const x1 = a.x + BW, y1 = a.y, x2 = b.x, y2 = b.y, mx = (x1 + x2) / 2;
    if (ink.inked) {
      // a branch: thick near the root, thinner as it reaches out; a twig (dashed) for abilities and upgrades
      const twig = n.kind === 'ability' || n.kind === 'tech', grow = ink.grow?.has(n.id);
      const w = twig ? 1.3 : Math.max(1.6, 4.6 - a.depth * 0.9);
      const d = `M${x1},${y1} C${mx},${y1 + (y2 - y1) * 0.08} ${mx},${y2} ${x2},${y2}`;
      out.push(`<g class="branch${twig ? ' twig' : ''}${grow ? ' grow' : ''}"><path class="bark" d="${d}" style="stroke-width:${w.toFixed(1)}px"${grow ? ' pathLength="1"' : ''}/>${twig ? '' : leaves([x1, y1, mx, y1 + (y2 - y1) * 0.08, mx, y2, x2, y2], Math.abs(y2 - y1) > 30 ? 2 : 1, b.depth)}</g>`);
      continue;
    }
    out.push(`<path d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" fill="none" stroke="#6b4a2b" stroke-width="1.2" ${n.kind === 'ability' || n.kind === 'tech' ? 'stroke-dasharray="3 3"' : ''}/>`);
  }
  for (const n of nodes) {
    const p = pos.get(n.id);
    if (!p) continue;
    const col = KIND_COLOR[n.kind];
    const mark = ink.inked
      ? (n.kind === 'resource' && n.glyph !== undefined ? `${roundel(p.x + 17, p.y, col, '', true)}<g transform="translate(${p.x + 10},${p.y - 7})">${resourceSVG(n.glyph, 14)}</g>` : roundel(p.x + 17, p.y, col, KIND_MARK[n.kind], n.kind !== 'group'))
      : n.kind === 'resource' && n.glyph !== undefined ? `<g transform="translate(${p.x + 15},${p.y - 7})">${resourceSVG(n.glyph, 14)}</g>` : `<text x="${p.x + 22}" y="${p.y + 5}" text-anchor="middle" font-size="14" fill="${col}">${KIND_MARK[n.kind]}</text>`;
    const label = n.label.length > 22 ? n.label.slice(0, 21) + '…' : n.label;
    out.push(`<g class="tnode ${n.card ? 'click' : ''}${ink.grow?.has(n.id) ? ' fresh' : ''}" data-card="${esc(n.card ?? '')}">
      <rect x="${p.x}" y="${p.y - BH / 2}" width="${BW}" height="${BH}" rx="${n.kind === 'group' || n.kind === 'root' ? 17 : 4}" fill="#faf3e0" stroke="${col}" stroke-width="${n.kind === 'root' ? 2 : 1.3}" ${n.kind === 'group' ? 'stroke-dasharray="4 3"' : ''}/>
      ${mark}
      <text x="${p.x + 34}" y="${p.y + (n.sub ? -1 : 5)}" font-size="13" fill="#2a1d12" font-family="Georgia,serif">${esc(label)}</text>
      ${n.sub ? `<text x="${p.x + 34}" y="${p.y + 12}" font-size="10" fill="#6b4a2b" font-style="italic" font-family="Georgia,serif">${esc(n.sub.length > 30 ? n.sub.slice(0, 29) + '…' : n.sub)}</text>` : ''}
    </g>`);
  }
  out.push('</g></svg>');
  return out.join('');
}

/** Focus one discovery on the open tree: its own links (both ways) and the discoveries at their ends stand out,
 * everything else fades. null clears the focus. */
export function focusAtlas(svg: SVGSVGElement, id: string | null) {
  // already in focus: nothing to redo (redoing it restarts the fades)
  if ((svg.dataset.focus ?? '') === (id ?? '')) return;
  svg.dataset.focus = id ?? '';
  svg.classList.toggle('focused', !!id); // not 'focus': that class is the focus-picker grid, whose margin shifted the tree
  svg.querySelectorAll('.edge.on, .tnode.on').forEach(e => e.classList.remove('on', 'in', 'out'));
  if (!id) return;
  svg.querySelectorAll<SVGPathElement>('.edge').forEach(e => {
    const a = e.dataset.a, b = e.dataset.b;
    if (a !== id && b !== id) return;
    e.classList.add('on', b === id ? 'in' : 'out');
    svg.querySelector(`[data-atlas="${CSS.escape(a === id ? b! : a!)}"]`)?.classList.add('on');
  });
  svg.querySelector(`[data-atlas="${CSS.escape(id)}"]`)?.classList.add('on');
}

/** Pan (drag) and zoom (wheel / pinch) for an SVG inside a scrolling-free box. */
export function enablePanZoom(box: HTMLElement, svg: SVGSVGElement) {
  const g = svg.querySelector('.tree-g') as SVGGElement;
  let s = 1, tx = 0, ty = 0;
  const vb = svg.viewBox.baseVal;
  // fit: start at a readable scale, anchored on the root
  // fit the whole tree if that stays readable, else start readable and let the player pan
  s = Math.max(0.6, Math.min(1, box.clientWidth / vb.width, box.clientHeight / vb.height));
  ty = (box.clientHeight / s - vb.height) / 2 > 0 ? (box.clientHeight / s - vb.height) / 2 : 0;
  svg.setAttribute('width', String(box.clientWidth)); svg.setAttribute('height', String(box.clientHeight));
  svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${box.clientWidth} ${box.clientHeight}`);
  const apply = () => g.setAttribute('transform', `scale(${s}) translate(${tx},${ty})`);
  apply();
  const pts = new Map<number, { x: number; y: number }>();
  let pinch = 0, moved = false;
  box.addEventListener('pointerdown', e => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = false; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); } });
  box.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p) return;
    const cur = { x: e.clientX, y: e.clientY };
    if (pts.size === 1) { const dx = cur.x - p.x, dy = cur.y - p.y; if (!moved && Math.abs(dx) + Math.abs(dy) > 3) { moved = true; box.setPointerCapture(e.pointerId); }
      if (!moved) return; tx += dx / s; ty += dy / s; apply(); }
    pts.set(e.pointerId, cur);
    if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) { s = Math.max(0.3, Math.min(2.5, s * d / pinch)); apply(); } pinch = d; moved = true; }
  });
  const end = (e: PointerEvent) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = 0; };
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
  box.addEventListener('wheel', e => { e.preventDefault(); s = Math.max(0.3, Math.min(2.5, s * (e.deltaY < 0 ? 1.12 : 1 / 1.12))); apply(); }, { passive: false });
  return { wasDrag: () => moved };
}

/**
 * The visible knowledge tree: every discovery in the match, one column per tier, with a line from each
 * discovery that can lead to it. Known ones are solid, ones open now are bold, the rest faint.
 * `goal` and `path` (Science) are drawn in gold.
 */
export function atlasSVG(v: PlayerView, goal = '', path: string[] = [], ink: TreeInk = { inked: false }): string {
  const nodes = v.atlas ?? [];
  // Tree progress bars (Science) make each box a little taller, to give the bar room under the name
  const tall = !!ink.bars && !!v.research;
  const BW = 200, BH = tall ? 50 : 40, COL = 270, ROW = tall ? 62 : 54, dy = tall ? -4 : 0;
  const kindOrder: Record<string, number> = { resource: 0, unit: 1, building: 2, bonus: 3 };
  const tiers = [...new Set(nodes.map(n => n.tier))].sort((a, b) => a - b);
  const byId = new Map(nodes.map(n => [n.id, n]));
  // links between discoveries (a → b: knowing a can lead to b)
  const links: { a: string; b: string }[] = [];
  for (const n of nodes) for (const s of n.sources) if (s.via && byId.has(s.via) && s.via !== n.id && !links.some(l => l.a === s.via && l.b === n.id)) links.push({ a: s.via, b: n.id });
  // order each tier to cut crossings: start by kind and name, then sweep left and right, placing each node at the
  // mean height of its links in the neighbouring tiers (the barycentre method)
  const cols = tiers.map(t => nodes.filter(n => n.tier === t).sort((a, b) => (kindOrder[a.kind] ?? 9) - (kindOrder[b.kind] ?? 9) || a.name.localeCompare(b.name)).map(n => n.id));
  const colOf = new Map<string, number>(); cols.forEach((c, ci) => c.forEach(id => colOf.set(id, ci)));
  const nb = new Map<string, string[]>();
  for (const l of links) if (colOf.get(l.a) !== colOf.get(l.b)) { (nb.get(l.a) ?? nb.set(l.a, []).get(l.a)!).push(l.b); (nb.get(l.b) ?? nb.set(l.b, []).get(l.b)!).push(l.a); }
  const rank = new Map<string, number>();
  const setRanks = () => cols.forEach(c => c.forEach((id, i) => rank.set(id, (i + 0.5) / c.length)));
  setRanks();
  for (let sweep = 0; sweep < 8; sweep++) {
    const order = sweep % 2 === 0 ? cols.map((_, i) => i) : cols.map((_, i) => cols.length - 1 - i);
    for (const ci of order) {
      const side = (id: string) => (nb.get(id) ?? []).filter(o => sweep % 2 === 0 ? colOf.get(o)! < ci : colOf.get(o)! > ci);
      const key = new Map(cols[ci].map(id => { const ns = side(id).length ? side(id) : nb.get(id) ?? []; return [id, ns.length ? ns.reduce((s, o) => s + rank.get(o)!, 0) / ns.length : rank.get(id)!]; }));
      cols[ci].sort((a, b) => key.get(a)! - key.get(b)! || rank.get(a)! - rank.get(b)!);
      cols[ci].forEach((id, i) => rank.set(id, (i + 0.5) / cols[ci].length));
    }
  }
  // columns are centred on the tallest, so short tiers sit in the middle of what they link to
  // Civ 5 tech tree: every tech in its own place (column and row), an era's name over its first column
  const placed = nodes.length > 0 && nodes.every(n => n.col !== undefined);
  const maxRows = placed ? 1 + Math.max(...nodes.map(n => n.row ?? 0)) : Math.max(1, ...cols.map(c => c.length));
  const pos = new Map<string, { x: number; y: number }>();
  if (placed) for (const n of nodes) pos.set(n.id, { x: n.col! * COL, y: 30 + n.row! * ROW });
  else cols.forEach((c, ci) => { const off = ((maxRows - c.length) * ROW) / 2; c.forEach((id, i) => pos.set(id, { x: ci * COL, y: 30 + off + i * ROW })); });
  const nCols = placed ? 1 + Math.max(...nodes.map(n => n.col!)) : tiers.length;
  const width = nCols * COL, height = 30 + maxRows * ROW;
  const headX = (t: number, ci: number) => placed ? Math.min(...nodes.filter(n => n.tier === t).map(n => n.col!)) * COL : ci * COL;
  const onPath = new Set(path);
  const out: string[] = [`<svg class="tree atlas${ink.inked ? ' inked' : ''}" xmlns="http://www.w3.org/2000/svg" viewBox="-60 -30 ${width + 80} ${height + 40}" width="${width + 80}" height="${height + 40}">${ink.inked ? ILLUM_DEFS : ''}<g class="tree-g">`];
  tiers.forEach((t, ci) => out.push(`<text x="${headX(t, ci) + BW / 2}" y="-6" text-anchor="middle" font-size="13" fill="#6b4a2b" font-family="Georgia,serif" letter-spacing="2">${v.eras?.[t - 1] ? esc(v.eras[t - 1].toUpperCase()) : `TIER ${t}`}</text>`));
  // links: faint by default (stronger into what you know or can reach); a link inside one tier or back to an
  // earlier one is drawn only when its node is in focus; the way to your goal is gold
  const gold: string[] = [];
  for (const { a: ia, b: ib } of links) {
    const a = pos.get(ia)!, b = pos.get(ib)!, n = byId.get(ib)!;
    const isGold = onPath.has(ib) && (onPath.has(ia) || byId.get(ia)!.known);
    const back = b.x <= a.x;
    // inside one tier: a loop out to the left; back to an earlier tier: from its left side to the other's right
    const d = back && b.x === a.x
      ? `M${a.x},${a.y} C${a.x - 50},${a.y} ${b.x - 50},${b.y} ${b.x},${b.y}`
      : back ? `M${a.x},${a.y} C${(a.x + b.x + BW) / 2},${a.y} ${(a.x + b.x + BW) / 2},${b.y} ${b.x + BW},${b.y}`
      : `M${a.x + BW},${a.y} C${(a.x + BW + b.x) / 2},${a.y} ${(a.x + BW + b.x) / 2},${b.y} ${b.x},${b.y}`;
    const both = ink.inked && n.known && byId.get(ia)!.known, grow = both && !back && ink.grow?.has(ib);
    const cls = `edge${back ? ' side' : ''}${n.known || n.open ? ' near' : ''}${both ? ' known' : ''}${grow ? ' grow' : ''}`;
    // Inked: a branch between two things you know sprouts a leaf (drawn under the edge, so focus still dims the edge)
    const leaf = both && !back && !isGold ? `<g class="edge-leaves">${leaves([a.x + BW, a.y, (a.x + BW + b.x) / 2, a.y, (a.x + BW + b.x) / 2, b.y, b.x, b.y], 1, a.y > b.y ? 1 : 0)}</g>` : '';
    const el = `${leaf}<path class="${cls}${isGold ? ' gold' : ''}" data-a="${esc(ia)}" data-b="${esc(ib)}" d="${d}" fill="none"${grow ? ' pathLength="1"' : ''}/>`;
    if (isGold) gold.push(el); else out.push(el);
  }
  out.push(...gold);
  for (const n of nodes) {
    const p = pos.get(n.id)!;
    const col = KIND_COLOR[(n.kind as TreeNode['kind'])] ?? '#6b4a2b';
    const isGoal = n.id === goal, inPath = onPath.has(n.id);
    const glyph = n.kind === 'resource' ? undefined : KIND_MARK[n.kind as TreeNode['kind']] ?? '·';
    const land = n.sources.filter(s => s.topic.startsWith('terrain:')).map(s => s.label.toLowerCase());
    // pondering: an open discovery names what you can ponder now to find it (all of it; a few, then "+N"); others name their land
    const ponderable = !v.research && n.open ? n.sources.filter(s => v.ponder?.topics.some(t => t.topic === s.topic)).map(s => s.topic.startsWith('terrain:') ? s.label.toLowerCase() : s.label) : [];
    const listed = (xs: string[], room: number) => { const out: string[] = []; for (const x of xs) { if ((out.join(', ') + ', ' + x).length > room && out.length) break; out.push(x); } return out.join(', ') + (xs.length > out.length ? ` +${xs.length - out.length}` : ''); };
    // Tree progress bars (Science): research done into this discovery (only the step at hand holds any)
    const bar = ink.bars && v.research && (!n.known || n.rewardUnitName) ? (n.id === v.research.step ? Math.min(1, v.research.progress / Math.max(1, v.research.cost)) : 0) : null;
    const sub = bar !== null && n.id === v.research!.step ? `${v.research!.progress}/${v.research!.cost} research` : n.rewardUnitName ? `Repeatable${v.research ? ` · ${n.cost} research` : ''}` : n.known ? 'known' : v.research ? `${n.open ? 'open · ' : ''}${n.cost} research${n.boost?.done ? ' ✧' : ''}` : ponderable.length ? `ponder ${listed(ponderable, 24)}` : `${n.open ? 'open · ' : ''}${land.length ? `from ${land.join(', ')}` : `tier ${n.tier}`}`;
    const pct = (x: number) => x >= 0.995 ? '100%' : x < 0.01 ? '<1%' : `${Math.round(x * 100)}%`;
    const tip = n.odds?.length && !n.known
      ? `${n.name} · ponder to find it: ${n.odds.map(o => `${o.label} ${pct(o.chance)}`).join(', ')}`
      : `${n.name}${n.sources.length ? ` · comes from ${n.sources.map(s => s.label).join(', ')}` : ''}${ponderable.length ? ` · ponder one of: ${ponderable.join(', ')}` : ''}${n.boost ? ` · ${n.boost.name}: ${n.boost.text} (${n.boost.done ? 'done' : `${n.boost.have}/${n.boost.need}`})` : ''}`;
    const label = n.name.length > 24 ? n.name.slice(0, 23) + '…' : n.name;
    out.push(`<g class="tnode click ${n.known ? 'known' : n.open ? 'open' : 'far'}${inPath || isGoal ? ' path' : ''}${ink.grow?.has(n.id) ? ' fresh' : ''}" data-atlas="${esc(n.id)}" data-tip="${esc(tip)}"${ink.vig ? ` data-vig-name="${esc(n.name)}" data-vig-kind="${esc(n.kind)}" data-vig-lane="${esc(ink.vig.lane)}"${ink.vig.tint ? ` data-vig-tint="${esc(ink.vig.tint)}"` : ''}` : ''}>
      <rect x="${p.x}" y="${p.y - BH / 2}" width="${BW}" height="${BH}" rx="5" fill="${n.known ? '#efe2c4' : '#faf3e0'}" stroke="${isGoal || inPath ? '#b08428' : col}" stroke-width="${isGoal ? 3.5 : inPath ? 2.4 : n.open ? 2 : 1}" ${n.known || n.open || isGoal ? '' : 'stroke-dasharray="4 3"'}/>
      ${ink.inked ? (glyph ? roundel(p.x + 15, p.y, col, glyph, n.known) : `${roundel(p.x + 15, p.y, col, '', n.known)}<g transform="translate(${p.x + 8},${p.y - 7})">${resourceSVG(0, 14)}</g>`) : glyph ? `<text x="${p.x + 18}" y="${p.y + 5}" text-anchor="middle" font-size="14" fill="${col}">${glyph}</text>` : `<g transform="translate(${p.x + 11},${p.y - 7})">${resourceSVG(0, 14)}</g>`}
      <text x="${p.x + 32}" y="${p.y - 2 + dy}" font-size="13" fill="#2a1d12" font-family="Georgia,serif">${esc(label)}${isGoal ? ' ★' : ''}</text>
${bar !== null ? progressBar(p.x + 33, p.x + BW - 12, p.y + 17, bar, isGoal || inPath ? '#8a6418' : col) : ''}
      <text x="${p.x + 32}" y="${p.y + 13 + dy}" font-size="10" fill="#6b4a2b" font-style="italic" font-family="Georgia,serif">${esc(sub.length > 34 ? sub.slice(0, 33) + '…' : sub)}</text>
    </g>`);
  }
  out.push('</g></svg>');
  return out.join('');
}

/** Tree progress bars: a hand-ruled channel in the discovery's colour, ticked at each quarter, the research done
 *  laid in as an ink stroke with a pale sheen, and a small gold lozenge, like a nib, where the ink has reached. */
function progressBar(x0: number, x1: number, y: number, done: number, col: string): string {
  const w = x1 - x0, xe = x0 + w * done;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => { const x = (x0 + w * f).toFixed(1), h = f % 1 === 0 ? 3.4 : 2; return `<line x1="${x}" y1="${(y - h).toFixed(1)}" x2="${x}" y2="${(y + h).toFixed(1)}"/>`; }).join('');
  const rule = `<g stroke="${col}" stroke-opacity=".45" stroke-width=".7" fill="none"><line x1="${x0}" y1="${y - 2}" x2="${x1}" y2="${y - 2}"/><line x1="${x0}" y1="${y + 2}" x2="${x1}" y2="${y + 2}"/>${ticks}</g>`;
  const ink = done > 0 ? `<line x1="${x0}" y1="${y}" x2="${xe.toFixed(1)}" y2="${y}" stroke="${col}" stroke-width="3.3"/><line x1="${x0 + 1}" y1="${y - 0.8}" x2="${Math.max(x0 + 1, xe - 2).toFixed(1)}" y2="${y - 0.8}" stroke="#fff" stroke-opacity=".35" stroke-width=".7"/><path d="M${xe.toFixed(1)},${y - 3.6} l3,3.6 l-3,3.6 l-3,-3.6 z" fill="#d9b25a" stroke="#6b4a2b" stroke-width=".6"/>` : '';
  return `<g class="tbar" stroke-linecap="butt">${rule}${ink}</g>`;
}
