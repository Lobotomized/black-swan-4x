// The version editor: maps. Pick a brush and paint: land, water, resources, and where each player starts.
import { Grid, type GridShape } from '../../core/grid';
import { MAP_RESOURCES, type MapResourceId } from '../../core/mech/mapResources';
import { Rng } from '../../core/rng';
import type { Terrain } from '../../core/types';
import { PLAYER_COLORS } from '../../gen/game';
import { MAP_SIDE, MAX_STARTS, TERRAIN_LETTER, blankMap, landOf, mapProblems, resizeMap, rolledMap, type PaintedMap } from '../../gen/paintedMap';
import { esc, foodSVG, mapResourceSVG } from '../cards';
import { TERRAIN_FILL, drawFood, drawInkedGlyph, drawMapResource } from '../ink';
import { ask, btn, chip, stepper, type Page, type Studio } from './shared';
import { nameFocus } from './units';

const SHAPES: [GridShape, string][] = [['hex', 'Hexes'], ['square', 'Squares'], ['oct', 'Octagons'], ['pent', 'Pentagons'], ['hept', 'Heptagons'], ['tri', 'Triangles']];
const LANDS: [Terrain, string][] = [['plains', 'Plains'], ['forest', 'Forest'], ['hills', 'Hills'], ['mountains', 'Mountains'], ['desert', 'Desert'], ['water', 'Water']];
type Brush = Terrain | 'food' | 'start' | 'erase' | 'hand' | MapResourceId;
let brush: Brush = 'forest', size = 1, zoom = 1, newShape: GridShape = 'hex', newSize = 1;
let scroll = { x: 0, y: 0 }, last = '';

const maps = (st: Studio) => st.set.maps ?? [];
const cur = (st: Studio): PaintedMap | undefined => (st.open.maps ? maps(st)[Number(st.open.maps) - 1] : undefined);
const WATER_FILL = '#a9c0c4';

/** Draw a map; `s` is a tile's radius in pixels. */
function draw(ctx: CanvasRenderingContext2D, m: PaintedMap, grid: Grid, s: number, tiles?: Iterable<number>) {
  const land = landOf(m), food = new Set(m.food), res = new Map<number, MapResourceId>(Object.entries(m.resources).flatMap(([id, ts]) => ts!.map(t => [t, id as MapResourceId] as [number, MapResourceId])));
  for (const t of tiles ?? land.keys()) {
    const poly = grid.polygon(t), c = grid.center(t), at = { x: c.x * s, y: c.y * s };
    ctx.save();
    ctx.beginPath(); poly.forEach((p, i) => (i ? ctx.lineTo(p.x * s, p.y * s) : ctx.moveTo(p.x * s, p.y * s))); ctx.closePath();
    ctx.fillStyle = land[t] === 'water' ? WATER_FILL : TERRAIN_FILL[land[t]]; ctx.fill();
    ctx.lineWidth = Math.max(0.5, s * 0.03); ctx.strokeStyle = 'rgba(42,29,18,.45)'; ctx.stroke();
    ctx.clip();
    if (s > 9) drawInkedGlyph(ctx, land[t], at, s * 1.35, new Rng(t * 977 + 5));
    if (food.has(t)) drawFood(ctx, at, s * 0.36, false, land[t] === 'water');
    const r = res.get(t); if (r) drawMapResource(ctx, at, s * 0.38, r);
    const p = m.starts.indexOf(t);
    if (p >= 0) {
      ctx.beginPath(); ctx.arc(at.x, at.y, s * 0.5, 0, 7); ctx.fillStyle = PLAYER_COLORS[p]; ctx.fill(); ctx.lineWidth = s * 0.08; ctx.strokeStyle = '#fff6dc'; ctx.stroke();
      ctx.fillStyle = '#fff6dc'; ctx.font = `bold ${s * 0.62}px Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(p + 1), at.x, at.y + s * 0.04);
    }
    ctx.restore();
  }
}
/** The resources the version's rules put on a map. */
const resources = (st: Studio) => MAP_RESOURCES.filter(r => st.set.content.mechanics?.[r.id]);
const swatch = (t: Terrain) => `<canvas class="st-sw" width="44" height="44" data-sw="${t}"></canvas>`;

function overview(st: Studio): string {
  return `<div class="st-bar"><p>${maps(st).length ? 'Pick a map to paint it.' : 'No painted maps yet. Without one, every match gets a new generated map.'}</p></div>
    ${maps(st).length ? `<div class="st-cards">${maps(st).map((m, i) => `<button type="button" class="st-card tall" data-a="open:${i + 1}"><canvas class="st-mini" data-mini="${i}" width="300" height="180"></canvas><span class="st-card-words"><b>${esc(m.name)}</b><small>${m.width} × ${m.height} · ${m.starts.length ? `up to ${m.starts.length} players` : 'no starting places yet'}</small></span></button>`).join('')}</div>` : ''}
    <section class="st-box"><h4>Make a new map</h4>
      <div class="st-row"><span>Tiles</span><span class="chips tight">${SHAPES.map(([id, l]) => chip(`shape:${id}`, l, newShape === id)).join('')}</span></div>
      <div class="st-row"><span>Size</span><span class="chips tight">${([[0.7, 'Small'], [1, 'Standard'], [1.6, 'Large']] as const).map(([n, l]) => chip(`size:${n}`, l, newSize === n)).join('')}</span></div>
      <div class="row">${btn('make:rolled', 'Start from a random world', 'primary')}${btn('make:plains', 'Start from empty plains')}${btn('make:water', 'Start from open sea')}</div></section>`;
}
function painter(st: Studio, m: PaintedMap): string {
  const tool = (id: Brush, label: string, pic: string) => `<button type="button" class="st-brush ${brush === id ? 'on' : ''}" aria-pressed="${brush === id}" data-a="brush:${id}">${pic}<small>${esc(label)}</small></button>`;
  const problems = mapProblems(m, Math.max(2, m.starts.length));
  return `<div class="st-bar">${btn('open:', '← All maps')}<input class="ink st-name inline" data-in="name" value="${esc(m.name)}" maxlength="40" aria-label="Name of the map"><span class="st-grow"></span>${btn('try', '▶ Try this map', 'primary')}</div>
    <div class="st-paint"><div class="st-tools"><div class="st-brushes">${LANDS.map(([t, l]) => tool(t, l, swatch(t))).join('')}</div>
      <div class="st-brushes">${tool('start', m.starts.length < MAX_STARTS ? `Player ${m.starts.length + 1} starts` : 'Player starts', '<b class="st-flag">⚑</b>')}${st.set.content.mechanics?.food ? tool('food', 'Food', foodSVG(26)) : ''}${resources(st).map(r => tool(r.id, r.name.replace(/^Altar of /, '').replace(/ Shrine$/, '') + (r.id.startsWith('altar') ? ' altar' : r.id.startsWith('shrine') ? ' shrine' : ''), mapResourceSVG(r.id, 26))).join('')}${tool('erase', 'Clear a tile', '<b class="st-flag">⌫</b>')}${tool('hand', 'Move the map', '<b class="st-flag">✥</b>')}</div>
      <div class="st-row"><span>Brush</span><span class="chips tight">${[1, 2, 3].map(n => chip(`wide:${n}`, ['Small', 'Medium', 'Large'][n - 1], size === n)).join('')}</span></div>
      <div class="st-row"><span>Zoom</span>${btn('zoom:-1', '−', 'small', 'aria-label="Zoom out"')}${btn('zoom:1', '+', 'small', 'aria-label="Zoom in"')}</div>
      <details class="st-more"><summary>Size and more</summary><div class="st-row"><span>Wide</span>${stepper('map', 'width', m.width, MAP_SIDE[0], MAP_SIDE[1], 'Width')}</div><div class="st-row"><span>High</span>${stepper('map', 'height', m.height, MAP_SIDE[0], MAP_SIDE[1], 'Height')}</div>
        ${st.set.content.mechanics?.food || resources(st).length ? `<div class="row">${btn('scatter', 'Scatter resources for me', 'small')}</div>` : ''}<div class="row">${btn('copy', 'Make a copy', 'small')}${btn('del', 'Delete', 'small')}</div></details></div>
      <div class="st-mapside"><p class="st-mapsay ${problems.length ? 'bad' : ''}">${problems.length ? `Before you play: ${esc(problems[0])}.` : `Ready for up to ${m.starts.length} players.`}</p><div class="st-mapbox"><canvas class="st-map"></canvas></div></div></div>`;
}
const pushMap = (st: Studio, m: PaintedMap) => { (st.set.maps ??= []).push(m); st.open.maps = String(st.set.maps.length); };
const freshMapName = (st: Studio, base: string) => { let n = base, i = 2; while (maps(st).some(m => m.name === n)) n = `${base} ${i++}`; return n; };

export const mapsPage: Page = {
  html: st => { const m = cur(st); return m ? painter(st, m) : overview(st); },
  acts: {
    open: (st, id) => { zoom = 1; scroll = { x: 0, y: 0 }; st.go('maps', id); },
    shape: (st, s) => { newShape = s as GridShape; st.render(); }, size: (st, n) => { newSize = Number(n); st.render(); },
    make: (st, from) => {
      zoom = 1; scroll = { x: 0, y: 0 };
      st.change(() => {
        const name = freshMapName(st, 'New map'), w = Math.round(15 * Math.sqrt(newSize)), h = Math.round(11 * Math.sqrt(newSize));
        const m = from === 'rolled' ? rolledMap(name, Math.floor(Math.random() * 2 ** 31), 2, newShape, newSize) : blankMap(name, newShape, newShape === 'tri' ? w * 2 : w, h, from as Terrain);
        if (from === 'rolled') scatter(st, m);
        pushMap(st, m);
      });
      brush = from === 'water' ? 'plains' : 'forest'; st.render(); nameFocus(st);
    },
    brush: (st, b) => { brush = b as Brush; st.render(); }, wide: (st, n) => { size = Number(n); st.render(); },
    zoom: (st, d) => { zoom = Math.min(4, Math.max(1, zoom * (Number(d) > 0 ? 1.4 : 1 / 1.4))); if (zoom < 1.05) zoom = 1; st.render(); },
    scatter: st => { st.change(() => scatter(st, cur(st)!)); st.say('Resources scattered as on a generated map. Undo takes them away.'); },
    copy: st => { const m = cur(st)!; st.change(() => pushMap(st, { ...structuredClone(m), name: freshMapName(st, `${m.name} copy`) })); nameFocus(st); },
    del: st => { const m = cur(st)!; ask(st, `Delete ${m.name}?`, 'You can undo this.', 'Delete', () => st.change(() => { st.set.maps = maps(st).filter(x => x !== m); st.open.maps = ''; })); },
    try: st => { const p = mapProblems(cur(st)!, 2); if (p.length) st.say(`This map can't be played yet: ${p[0]}.`); else st.tryIt(); },
  },
  inputs: { name: (st, _, v) => st.change(() => { const m = cur(st)!, n = v.replace(/[<>&"'`]/g, '').trim(); if (n && n !== m.name) { m.name = ''; m.name = freshMapName(st, n); } }) },
  field: (st, _, key, v) => st.change(() => { const i = Number(st.open.maps) - 1, m = st.set.maps![i]; st.set.maps![i] = resizeMap(m, key === 'width' ? Number(v) : m.width, key === 'height' ? Number(v) : m.height); }, `m:${key}`),
  shown(st) {
    st.root.querySelectorAll<HTMLCanvasElement>('[data-sw]').forEach(c => { const m = blankMap('', 'square', 6, 6, c.dataset.sw as Terrain); draw(c.getContext('2d')!, m, new Grid({ shape: 'square', width: 6, height: 6 }), 44 / 1.6, [0]); });
    st.root.querySelectorAll<HTMLCanvasElement>('[data-mini]').forEach(c => { const m = maps(st)[Number(c.dataset.mini)], g = new Grid(m), b = g.planeBounds(), s = Math.min(c.width / b.w, c.height / b.h), ctx = c.getContext('2d')!; ctx.translate((c.width - b.w * s) / 2, (c.height - b.h * s) / 2); draw(ctx, m, g, s); });
    const m = cur(st); if (m) wire(st, m);
  },
};
/** Food and the version's map resources, about as many as on a generated map (one a tile, off the starting places). */
function scatter(st: Studio, m: PaintedMap) {
  const land = landOf(m), rng = new Rng(Math.floor(Math.random() * 2 ** 31)), grid = new Grid(m), taken = new Set(m.starts);
  m.food = []; m.resources = {};
  const dry = [...land.keys()].filter(t => land[t] !== 'water');
  if (st.set.content.mechanics?.food) {
    for (const s of m.starts) for (const t of rng.shuffle(grid.within(s, 1).filter(x => x !== s)).slice(0, 3)) if (!taken.has(t)) { taken.add(t); m.food.push(t); }
    for (const t of land.keys()) if (!taken.has(t) && rng.chance(land[t] === 'water' ? 0.1 : 0.14)) { taken.add(t); m.food.push(t); }
  }
  for (const r of resources(st)) {
    const want = Math.max(2, Math.round(dry.length / r.per * Number(st.set.numbers?.[r.id] ?? 1) || 0)), at: number[] = [];
    for (const t of rng.shuffle([...dry])) { if (at.length >= want) break; if (taken.has(t) || at.some(x => grid.distance(x, t) < 2)) continue; taken.add(t); at.push(t); }
    m.resources[r.id] = at.sort((a, b) => a - b);
  }
}
function wire(st: Studio, m: PaintedMap) {
  const box = st.root.querySelector<HTMLElement>('.st-mapbox')!, canvas = box.querySelector('canvas')!, grid = new Grid(m), b = grid.planeBounds(), dpr = Math.min(2, window.devicePixelRatio || 1);
  const key = `${m.shape}${m.width}x${m.height}`; if (key !== last) { last = key; scroll = { x: 0, y: 0 }; }
  const s = Math.max(5, Math.min((box.clientWidth - 4) / b.w, (box.clientHeight - 4) / b.h)) * zoom;
  canvas.width = Math.ceil(b.w * s * dpr); canvas.height = Math.ceil(b.h * s * dpr);
  canvas.style.width = `${canvas.width / dpr}px`; canvas.style.height = `${canvas.height / dpr}px`;
  const ctx = canvas.getContext('2d')!; ctx.scale(dpr, dpr);
  draw(ctx, m, grid, s);
  box.scrollLeft = scroll.x; box.scrollTop = scroll.y;
  box.onscroll = () => { scroll = { x: box.scrollLeft, y: box.scrollTop }; };
  canvas.style.touchAction = brush === 'hand' ? 'auto' : 'none';
  canvas.style.cursor = brush === 'hand' ? 'grab' : 'crosshair';
  const centers = Array.from({ length: grid.cells }, (_, t) => grid.center(t));
  const tileAt = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left) / s, y = (e.clientY - r.top) / s; let best = -1, d = 1.3; centers.forEach((c, t) => { const n = (c.x - x) ** 2 + (c.y - y) ** 2; if (n < d) { d = n; best = t; } }); return best; };
  canvas.onpointerdown = e => {
    if (e.button) return;
    e.preventDefault(); canvas.setPointerCapture(e.pointerId);
    if (brush === 'hand') { let x = e.clientX, y = e.clientY; canvas.onpointermove = ev => { box.scrollLeft -= ev.clientX - x; box.scrollTop -= ev.clientY - y; x = ev.clientX; y = ev.clientY; }; canvas.onpointerup = canvas.onpointercancel = () => { canvas.onpointermove = null; }; return; }
    // a whole stroke is one change: painted straight on the canvas, kept when the finger lifts
    const next = structuredClone(m), land = [...next.land];
    let before = -1, why = '';
    const clear = (t: number) => { next.food = next.food.filter(x => x !== t); for (const id of Object.keys(next.resources) as MapResourceId[]) next.resources[id] = next.resources[id]!.filter(x => x !== t); next.starts = next.starts.filter(x => x !== t); };
    const dab = (t: number) => {
      const single = brush === 'start' || brush === 'food' || brush in TERRAIN_LETTER === false && brush !== 'erase';
      const tiles = single ? [t] : grid.within(t, size - 1);
      for (const x of tiles) {
        if (brush in TERRAIN_LETTER) { land[x] = TERRAIN_LETTER[brush as Terrain]; if (brush === 'water') { const had = next.food.includes(x); clear(x); if (had) next.food.push(x); } continue; }
        if (brush === 'erase') { clear(x); continue; }
        if (land[x] === TERRAIN_LETTER.water && brush !== 'food') { why = brush === 'start' ? 'Players start on land.' : 'That goes on land.'; continue; }
        if (brush === 'start') { if (next.starts.includes(x)) { next.starts = next.starts.filter(y => y !== x); continue; } if (next.starts.length >= MAX_STARTS) { why = `A map has at most ${MAX_STARTS} starting places. Clear one first.`; continue; } clear(x); next.starts.push(x); continue; }
        if (next.starts.includes(x)) { why = 'A player starts there.'; continue; }
        clear(x);
        if (brush === 'food') next.food.push(x); else (next.resources[brush as MapResourceId] ??= []).push(x);
      }
      next.land = land.join('');
      draw(ctx, next, grid, s, next.starts.length !== m.starts.length ? undefined : tiles);
    };
    const stroke = (ev: PointerEvent) => {
      const t = tileAt(ev); if (t < 0 || t === before) return;
      if (brush === 'start' && before >= 0) return; // one place a tap
      // a quick drag skips no tile
      const way = before >= 0 ? grid.path(before, t, () => true) ?? [t] : [t];
      before = t;
      for (const x of way) dab(x);
    };
    stroke(e);
    canvas.onpointermove = stroke;
    canvas.onpointerup = canvas.onpointercancel = () => {
      canvas.onpointermove = canvas.onpointerup = canvas.onpointercancel = null;
      if (JSON.stringify(next) !== JSON.stringify(m)) st.change(() => { st.set.maps![Number(st.open.maps) - 1] = next; });
      if (why) st.say(why);
    };
  };
}
