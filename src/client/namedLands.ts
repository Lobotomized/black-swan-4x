// Named lands (start menu, Map section): the ranges, hills, forests, deserts, seas and lakes you have explored get
// hand-lettered names, as on an old map: "the Grey Fells", "Ashwood", "the Sea of Brine". A look only: it reads the
// explored map in the view and letters over it, and changes nothing in play. Off (the default) draws nothing.
// The names come from the match seed and the place, so every player and every device reads the same names. A land is
// named once enough of it is known, and its lettering grows and turns to follow it as more of it is explored.
import type { Grid, Point } from '../core/grid';
import type { PlayerView } from '../core/view';
import type { Terrain } from '../core/types';
import { seeded } from './ink';

export type LandKind = 'range' | 'hills' | 'forest' | 'desert' | 'sea' | 'lake';

export interface NamedLand { kind: LandKind; name: string; tiles: number[]; at: Point; angle: number; length: number }

/** Which kind of land a terrain counts toward (plains are left unnamed: they are the paper between the named places). */
const GROUP: Partial<Record<Terrain, 'range' | 'hills' | 'forest' | 'desert' | 'water'>> = { mountains: 'range', hills: 'hills', forest: 'forest', desert: 'desert', water: 'water' };
/** The fewest known tiles a land needs before it is named. */
const MIN_TILES: Record<LandKind, number> = { range: 2, hills: 3, forest: 3, desert: 3, sea: 5, lake: 2 };

const ADJ = ['Grey', 'Black', 'Silver', 'Iron', 'Hollow', 'Weeping', 'Old', 'Pale', 'Red', 'Bitter', 'Whispering', 'Broken', 'Frost', 'Amber', 'Crooked', 'Lonely', 'Golden', 'Shrouded', 'Wolf', 'Raven', 'Thorn', 'Ash', 'Sorrow', 'Dusk', 'Bright', 'Hungry', 'Sleeping', 'Sundered', 'Long', 'Green'];
const NAMES: Record<LandKind, { nouns: string[]; ofs: string[]; joins: string[] }> = {
  range: { nouns: ['Fells', 'Peaks', 'Teeth', 'Spires', 'Crags', 'Mountains', 'Heights', 'Horns', 'Pikes'], ofs: ['the Mountains of', 'the Peaks of', 'the Spine of', 'the Teeth of'], joins: ['crag', 'peak', 'horn', 'spire', 'fell'] },
  hills: { nouns: ['Downs', 'Hills', 'Tors', 'Knolls', 'Barrows', 'Wolds', 'Ridges'], ofs: ['the Hills of', 'the Downs of', 'the Barrows of'], joins: ['down', 'tor', 'wold', 'hill', 'ridge'] },
  forest: { nouns: ['Wood', 'Weald', 'Forest', 'Thicket', 'Holt', 'Greenwood', 'Wilds'], ofs: ['the Forest of', 'the Wood of', 'the Weald of'], joins: ['wood', 'holt', 'weald', 'shaw', 'grove'] },
  desert: { nouns: ['Waste', 'Sands', 'Barrens', 'Dunes', 'Desolation', 'Flats'], ofs: ['the Sands of', 'the Waste of', 'the Barrens of'], joins: ['sand', 'waste', 'dune'] },
  sea: { nouns: ['Sea', 'Deep', 'Reach', 'Main', 'Waters', 'Sound', 'Gulf'], ofs: ['the Sea of', 'the Gulf of', 'the Bay of', 'the Deeps of'], joins: ['mere', 'water', 'sound'] },
  lake: { nouns: ['Mere', 'Water', 'Pool', 'Tarn', 'Lake', 'Loch'], ofs: ['the Mere of', 'Lake', 'the Tarn of', 'Loch'], joins: ['mere', 'tarn', 'water', 'pool'] },
};
const OF = ['Brine', 'Tears', 'Morrow', 'Kings', 'the Drowned', 'Ashes', 'Echoes', 'the Lost', 'Ravens', 'Storms', 'Ys', 'Nerath', 'Calder', 'Mists', 'Thorns', 'Silence', 'Saints', 'Gloaming', 'Embers', 'Wyrms'];
const STEMS = ['Ash', 'Thorn', 'Elder', 'Black', 'Grey', 'Raven', 'Wolf', 'Mist', 'Cold', 'Oak', 'Hart', 'Stag', 'Bram', 'Wyn', 'Har', 'Sorrow', 'Fen', 'Brack', 'Lang', 'Wither'];

/** A land's name, made from the seed and the place it starts (its first known tile). Three forms, as old maps have:
 *  "the Grey Fells", "the Sea of Brine", "Ashwood". */
export function landName(kind: LandKind, seed: number, anchor: number): string {
  const r = seeded(seed * 31 + anchor * 7919 + kind.length * 104729 + 0x1a2d);
  const n = NAMES[kind], form = r.next();
  if (form < 0.45) return `the ${r.pick(ADJ)} ${r.pick(n.nouns)}`;
  if (form < 0.75) return `${r.pick(n.ofs)} ${r.pick(OF)}`;
  const word = r.pick(STEMS) + r.pick(n.joins);
  return kind === 'range' || kind === 'hills' || kind === 'desert' ? `the ${word}s` : word;
}

/** Every land to letter in the view: each run of known tiles of one kind, big enough, with its name and where (and at
 *  what angle) its name goes. A name is never given twice in a match. */
export function namedLands(g: Grid, v: PlayerView): NamedLand[] {
  const group = (i: number) => { const t = v.terrain[i]; return t ? GROUP[t] : undefined; };
  const done = new Uint8Array(g.size), out: NamedLand[] = [], used = new Set<string>();
  for (let i = 0; i < g.size; i++) {
    const kg = group(i);
    if (done[i] || !kg) continue;
    // the run: every known tile of the same kind joined to this one (mountains with their foothills make one range)
    const tiles: number[] = [], queue = [i];
    done[i] = 1;
    let open = false;
    for (let q = 0; q < queue.length; q++) {
      const t = queue[q];
      tiles.push(t);
      for (const n of g.neighbors(t)) {
        if (!v.terrain[n]) { open = true; continue; }
        if (!done[n] && group(n) === kg) { done[n] = 1; queue.push(n); }
      }
    }
    // water: a sea, or a lake when it is small and you know every shore of it
    const kind: LandKind = kg === 'water' ? (!open && tiles.length <= 8 ? 'lake' : 'sea') : kg;
    if (tiles.length < MIN_TILES[kind]) continue;
    // the name, from the first tile of the run (re-rolled, rarely, if another land already has it)
    let name = landName(kind, v.seed, tiles[0]);
    for (let k = 1; used.has(name) && k < 8; k++) name = landName(kind, v.seed + k * 977, tiles[0]);
    used.add(name);
    out.push({ kind, name, tiles, ...placeName(g, v, tiles) });
  }
  return out;
}

/** Where a name goes: through the middle of its land, along its longest line (kept within about 30° of level so it
 *  reads easily), nudged off any city. `length`: how long the land is along that line. */
function placeName(g: Grid, v: PlayerView, tiles: number[]): { at: Point; angle: number; length: number } {
  const pts = tiles.map(t => g.center(t));
  const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length, cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of pts) { sxx += (p.x - cx) ** 2; syy += (p.y - cy) ** 2; sxy += (p.x - cx) * (p.y - cy); }
  let angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  if (angle > Math.PI / 2) angle -= Math.PI; if (angle < -Math.PI / 2) angle += Math.PI;
  angle = Math.max(-0.5, Math.min(0.5, angle));
  const ux = Math.cos(angle), uy = Math.sin(angle);
  let lo = Infinity, hi = -Infinity;
  for (const p of pts) { const d = (p.x - cx) * ux + (p.y - cy) * uy; lo = Math.min(lo, d); hi = Math.max(hi, d); }
  // the tile nearest the middle with no city on it carries the name
  const cities = new Set(v.cities.map(c => c.tile));
  let best = -1, bd = Infinity;
  tiles.forEach((t, k) => { const d = (pts[k].x - cx) ** 2 + (pts[k].y - cy) ** 2 + (cities.has(t) ? 1e6 : 0); if (d < bd) { bd = d; best = k; } });
  const at = tiles.length > 2 && !cities.has(tiles[best]) && Math.hypot(pts[best].x - cx, pts[best].y - cy) > 0.8 ? pts[best] : { x: cx, y: cy };
  return { at, angle, length: hi - lo + g.tileScale() };
}

/** How each kind is lettered: seas in wide-spaced blue italic, lakes smaller, ranges and hills in spaced capitals,
 *  forests and deserts in sepia italic. */
const STYLE: Record<LandKind, { font: (px: number) => string; color: string; inked: string; caps: boolean; spread: number; max: number }> = {
  sea: { font: s => `italic ${s}px Georgia, serif`, color: '#2f5878', inked: '#203f66', caps: false, spread: 0.32, max: 0.46 },
  lake: { font: s => `italic ${s}px Georgia, serif`, color: '#2f5878', inked: '#203f66', caps: false, spread: 0.08, max: 0.26 },
  range: { font: s => `${s}px Georgia, serif`, color: '#4a3020', inked: '#2b1d12', caps: true, spread: 0.28, max: 0.3 },
  hills: { font: s => `${s}px Georgia, serif`, color: '#5a4026', inked: '#3a2a1a', caps: true, spread: 0.22, max: 0.26 },
  forest: { font: s => `italic ${s}px Georgia, serif`, color: '#2f4a22', inked: '#1f3418', caps: false, spread: 0.12, max: 0.3 },
  desert: { font: s => `italic ${s}px Georgia, serif`, color: '#6a4a22', inked: '#4a3216', caps: false, spread: 0.18, max: 0.3 },
};

const inRect = (p: Point, r: { x0: number; y0: number; x1: number; y1: number }, pad: number) => p.x > r.x0 - pad && p.x < r.x1 + pad && p.y > r.y0 - pad && p.y < r.y1 + pad;

/** Letters every land in `rect`: each letter set along a gentle arc through its land, over a faint paper halo. */
export function drawLandNames(ctx: CanvasRenderingContext2D, lands: NamedLand[], unit: number, px: number,
  rect: { x0: number; y0: number; x1: number; y1: number }, inked: boolean) {
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  for (const l of lands) {
    if (!inRect(l.at, rect, l.length)) continue;
    const st = STYLE[l.kind];
    const text = st.caps ? l.name.toUpperCase() : l.name;
    // the size: as big as the land allows, between a small hand and the kind's largest
    let size = unit * st.max;
    ctx.font = st.font(size);
    const spreadAt = (s: number) => s * st.spread;
    const widthAt = (s: number) => { ctx.font = st.font(s); return ctx.measureText(text).width + spreadAt(s) * (text.length - 1); };
    const room = Math.max(l.length * 0.92, unit * 1.2);
    if (widthAt(size) > room) size = Math.max(unit * 0.15, size * room / widthAt(size));
    ctx.font = st.font(size);
    const gap = spreadAt(size), widths = [...text].map(c => ctx.measureText(c).width);
    const total = widths.reduce((a, b) => a + b, 0) + gap * (text.length - 1);
    // a gentle arc: letters bow up a little through the middle, as a cartographer letters along the land
    const bow = l.kind === 'sea' || l.kind === 'range' ? total * 0.06 : total * 0.03;
    ctx.save();
    ctx.translate(l.at.x, l.at.y); ctx.rotate(l.angle);
    ctx.lineWidth = Math.max(size * 0.22, 1.5 * px);
    ctx.strokeStyle = 'rgba(244, 236, 216, 0.7)';
    ctx.fillStyle = inked ? st.inked : st.color;
    ctx.globalAlpha = 0.88;
    let x = -total / 2;
    for (let k = 0; k < text.length; k++) {
      const cx = x + widths[k] / 2, f = total ? cx / (total / 2) : 0;
      const y = bow * (f * f - 1) * 0.5 + bow * 0.25, rot = Math.atan(bow * f / (total / 2));
      ctx.save(); ctx.translate(cx, y); ctx.rotate(rot);
      if (text[k] !== ' ') { ctx.strokeText(text[k], 0, 0); ctx.fillText(text[k], 0, 0); }
      ctx.restore();
      x += widths[k] + gap;
    }
    ctx.restore();
  }
  ctx.restore();
}

/** The name of the land a tile lies in, if it has one (for the tile's tooltip). */
export function landNameAt(lands: NamedLand[], tile: number): string | undefined {
  for (const l of lands) if (l.tiles.includes(tile)) return l.name;
  return undefined;
}
