// The Knowledge tree: everything the player knows, laid out by how it was found.
// Only known items appear. No placeholders, nothing that hints at the hidden tree's shape.
import type { PlayerView } from '../core/view';
import { esc } from './cards';
import { resourceSVG } from './ink';

export interface TreeNode {
  id: string; label: string; sub?: string;
  kind: 'root' | 'group' | 'resource' | 'unit' | 'building' | 'bonus' | 'tech' | 'ability';
  parent?: string; turn: number;
  /** what to open when tapped: 'unit:u1' | 'building:b2' | 'res:r1' | 'know:k3' | 'tech:4' | 'effect:e9' */
  card?: string;
  glyph?: number;
}

export function buildTree(v: PlayerView): TreeNode[] {
  const nodes = new Map<string, TreeNode>();
  const add = (n: TreeNode) => { if (!nodes.has(n.id)) nodes.set(n.id, n); return nodes.get(n.id)!; };
  add({ id: 'root', label: 'What you know', kind: 'root', turn: 0 });
  const byUnlock = (key: 'unit' | 'building', id: string) => v.knowledge.find(k => k.unlocks[key] === id);
  const groupFor = (topic: string): string => {
    if (topic === 'everything') return 'root';
    const [kind, id] = topic.split(':');
    if (kind === 'knowledge') return v.knowledge.some(k => k.id === id) ? `k:${id}` : 'root';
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

const KIND_MARK: Record<TreeNode['kind'], string> = { root: '✶', group: '◌', resource: '◆', unit: '⚔', building: '⌂', bonus: '✧', tech: '▲', ability: '∴' };
const KIND_COLOR: Record<TreeNode['kind'], string> = { root: '#2a1d12', group: '#6b4a2b', resource: '#7a3b16', unit: '#8c2b1e', building: '#3e5a2a', bonus: '#6b3d74', tech: '#24406b', ability: '#6b3d74' };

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

export function treeSVG(v: PlayerView, nodes: TreeNode[]): string {
  const { pos, width, height } = layoutTree(nodes);
  const BW = 176, BH = 34;
  const out: string[] = [`<svg class="tree" xmlns="http://www.w3.org/2000/svg" viewBox="-20 -30 ${width + 40} ${height + 40}" width="${width + 40}" height="${height + 40}"><g class="tree-g">`];
  for (const n of nodes) {
    if (!n.parent) continue;
    const a = pos.get(n.parent), b = pos.get(n.id);
    if (!a || !b) continue;
    const x1 = a.x + BW, y1 = a.y, x2 = b.x, y2 = b.y, mx = (x1 + x2) / 2;
    out.push(`<path d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" fill="none" stroke="#6b4a2b" stroke-width="1.2" ${n.kind === 'ability' || n.kind === 'tech' ? 'stroke-dasharray="3 3"' : ''}/>`);
  }
  for (const n of nodes) {
    const p = pos.get(n.id);
    if (!p) continue;
    const col = KIND_COLOR[n.kind];
    const mark = n.kind === 'resource' && n.glyph !== undefined ? `<g transform="translate(${p.x + 15},${p.y - 7})">${resourceSVG(n.glyph, 14)}</g>` : `<text x="${p.x + 22}" y="${p.y + 5}" text-anchor="middle" font-size="14" fill="${col}">${KIND_MARK[n.kind]}</text>`;
    const label = n.label.length > 22 ? n.label.slice(0, 21) + '…' : n.label;
    out.push(`<g class="tnode ${n.card ? 'click' : ''}" data-card="${esc(n.card ?? '')}">
      <rect x="${p.x}" y="${p.y - BH / 2}" width="${BW}" height="${BH}" rx="${n.kind === 'group' || n.kind === 'root' ? 17 : 4}" fill="#faf3e0" stroke="${col}" stroke-width="${n.kind === 'root' ? 2 : 1.3}" ${n.kind === 'group' ? 'stroke-dasharray="4 3"' : ''}/>
      ${mark}
      <text x="${p.x + 34}" y="${p.y + (n.sub ? -1 : 5)}" font-size="13" fill="#2a1d12" font-family="Georgia,serif">${esc(label)}</text>
      ${n.sub ? `<text x="${p.x + 34}" y="${p.y + 12}" font-size="10" fill="#6b4a2b" font-style="italic" font-family="Georgia,serif">${esc(n.sub.length > 30 ? n.sub.slice(0, 29) + '…' : n.sub)}</text>` : ''}
    </g>`);
  }
  out.push('</g></svg>');
  return out.join('');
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
