// Map legend (start menu look): a parchment key beside the map that explains its terrain and resource marks, drawn in
// the map's own style. A look only. It sits outside the tiles, to the right of the map or under it (whichever leaves the
// map bigger on the screen), so it never covers a tile.
import type { Grid } from '../core/grid';
import type { MapResourceId } from '../core/mech/mapResources';
import { TERRAINS, type Terrain } from '../core/types';
import type { PlayerView } from '../core/view';
import { drawFood, drawInkedGlyph, drawMapResource, drawResource, drawTerrainGlyph, INK, PAPER_LIGHT, SEPIA, seeded, TERRAIN_FILL, WATER_INK } from './ink';
import { drawInkedFood, drawInkedMapResource } from './inkedPieces';

export type LegendSide = 'right' | 'below';
export type LegendEntry =
  | { kind: 'terrain'; terrain: Terrain; label: string }
  | { kind: 'food'; water: boolean; label: string }
  | { kind: 'mapResource'; id: MapResourceId; label: string }
  | { kind: 'deposit'; glyph: number; label: string };

/** Sizes in tile widths. */
const ROW = 0.7, COL = 2.7, HEAD = 0.66, PAD = 0.22, GAP = 0.45;

export interface LegendSites {
  x: number; y: number; w: number; h: number;
  cols: number;
  entries: LegendEntry[];
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** What the legend lists: the six terrains, then the marks this match has (Food, fish, stone, altars, resources found). */
export function legendEntries(v: PlayerView): LegendEntry[] {
  const out: LegendEntry[] = TERRAINS.map(t => ({ kind: 'terrain', terrain: t, label: cap(t) }));
  if (v.mechanics.food) {
    out.push({ kind: 'food', water: false, label: 'Food' });
    out.push({ kind: 'food', water: true, label: 'Food (in water)' });
  }
  for (const r of v.mapResources ?? []) out.push({ kind: 'mapResource', id: r.id as MapResourceId, label: r.name });
  const seen = new Set<string>();
  for (const d of v.deposits) {
    if (!d || seen.has(d) || !v.resources[d]) continue;
    seen.add(d);
    out.push({ kind: 'deposit', glyph: v.resources[d].glyph, label: v.resources[d].name });
  }
  return out;
}

/** The legend's size and number of columns for each side, before it is placed. */
function shapeFor(g: Grid, n: number, side: LegendSide) {
  const b = g.planeBounds();
  if (side === 'right') {
    const cols = Math.max(1, Math.ceil((n * ROW) / Math.max(ROW * 4, b.h * 0.8 - HEAD - PAD * 2)));
    const rows = Math.ceil(n / cols);
    return { cols, w: cols * COL + PAD * 2, h: HEAD + rows * ROW + PAD * 2 };
  }
  // under the map: three rows when the width allows, so it stays a compact panel in the middle
  const cols = Math.max(1, Math.min(Math.ceil(n / 3), Math.floor((b.w + 0.6 - PAD * 2) / COL)));
  const rows = Math.ceil(n / cols);
  return { cols, w: cols * COL + PAD * 2, h: HEAD + rows * ROW + PAD * 2 };
}

/** The room the legend needs beside the map (right) or under it (below), in tile widths: for the camera's fit. */
export function legendRoom(g: Grid, v: PlayerView, side: LegendSide): { right: number; below: number } {
  const s = shapeFor(g, legendEntries(v).length, side);
  return side === 'right' ? { right: s.w + GAP, below: 0 } : { right: 0, below: s.h + GAP };
}

/** Two worlds sit side by side, so there the legend always goes under the map. */
export const legendSides = (g: Grid): LegendSide[] => (g.planes > 1 ? ['below'] : ['right', 'below']);

/**
 * Where the legend goes: to the right of the first world, level with its bottom (clear of the buttons along the top), or under the map (after `bottom`, the room the map
 * frame keeps for its rose and cartouche), centred.
 */
export function legendSites(g: Grid, v: PlayerView, side: LegendSide, bottom: number): LegendSites {
  const entries = legendEntries(v), b = g.planeBounds();
  const s = shapeFor(g, entries.length, side);
  if (side === 'right') return { x: b.w + 0.3 + GAP, y: b.h + 0.3 - s.h, w: s.w, h: s.h, cols: s.cols, entries };
  return { x: b.w / 2 - s.w / 2, y: b.h + 0.3 + bottom + GAP * 0.5, w: s.w, h: s.h, cols: s.cols, entries };
}

/** One mark, drawn at pixel size P around (0, 0) in the map's style. */
const P = 64;
function drawMark(ctx: CanvasRenderingContext2D, e: LegendEntry, inked: boolean, pieces: boolean) {
  const rng = seeded(7);
  if (e.kind === 'terrain' || (e.kind === 'food' && !pieces)) {
    // a small tile: its wash and its glyph (a Food mark sits on plains or water)
    const t: Terrain = e.kind === 'terrain' ? e.terrain : e.water ? 'water' : 'plains';
    ctx.beginPath();
    for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k + Math.PI / 6; ctx.lineTo(Math.cos(a) * P * 0.5, Math.sin(a) * P * 0.5); }
    ctx.closePath();
    ctx.fillStyle = TERRAIN_FILL[t]; ctx.globalAlpha = inked ? (t === 'water' ? 0.8 : 0.65) : 0.95; ctx.fill(); ctx.globalAlpha = 1;
    if (inked && t === 'water') {
      ctx.save(); ctx.clip(); ctx.strokeStyle = WATER_INK; ctx.globalAlpha = 0.3; ctx.lineWidth = 0.8; ctx.beginPath();
      for (let y = -P * 0.5; y < P * 0.5; y += P * 0.1) { ctx.moveTo(-P * 0.5, y); ctx.lineTo(P * 0.5, y); }
      ctx.stroke(); ctx.restore();
    }
    ctx.strokeStyle = INK; ctx.lineWidth = 1.1; ctx.stroke();
    if (e.kind === 'terrain') (inked ? drawInkedGlyph : drawTerrainGlyph)(ctx, t, { x: 0, y: 0 }, P * 0.9, rng);
    else drawFood(ctx, { x: 0, y: 0 }, P * 0.24, false, e.water);
    return;
  }
  if (e.kind === 'food') {
    if (e.water) { ctx.beginPath(); ctx.ellipse(0, P * 0.1, P * 0.48, P * 0.32, 0, 0, Math.PI * 2); ctx.fillStyle = TERRAIN_FILL.water; ctx.fill(); }
    drawInkedFood(ctx, { x: 0, y: 0 }, P * 0.36, false, 3, e.water);
    return;
  }
  if (e.kind === 'mapResource') { if (pieces) drawInkedMapResource(ctx, { x: 0, y: 0 }, P * 0.36, e.id, 3); else drawMapResource(ctx, { x: 0, y: 0 }, P * 0.3, e.id); return; }
  drawResource(ctx, { x: 0, y: 0 }, P * 0.3, e.glyph);
}

/** The legend: a parchment panel with a double rule, "Legend" at its head, and each mark with its name. */
export function drawLegend(ctx: CanvasRenderingContext2D, f: LegendSites, px: number, inked: boolean, pieces: boolean) {
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.lineJoin = 'round';
  // the panel, with a soft shadow, and its rules
  ctx.save(); ctx.shadowColor = 'rgba(60, 42, 24, 0.3)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
  ctx.fillStyle = PAPER_LIGHT; ctx.fillRect(0, 0, f.w, f.h); ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(0.03, 2 * px); ctx.strokeRect(0, 0, f.w, f.h);
  ctx.lineWidth = Math.max(0.01, 0.8 * px); ctx.strokeRect(0.08, 0.08, f.w - 0.16, f.h - 0.16);
  // the head
  ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `italic ${HEAD * 0.48}px Georgia, serif`;
  ctx.fillText('Legend', f.w / 2, PAD + HEAD * 0.42);
  ctx.beginPath(); ctx.moveTo(f.w / 2 - 0.7, PAD + HEAD * 0.82); ctx.lineTo(f.w / 2 + 0.7, PAD + HEAD * 0.82); ctx.stroke();
  // the marks, filled down each column in turn
  const rows = Math.ceil(f.entries.length / f.cols);
  ctx.textAlign = 'left';
  ctx.font = `${ROW * 0.38}px Georgia, serif`;
  f.entries.forEach((e, k) => {
    const col = Math.floor(k / rows), row = k % rows;
    const x = PAD + col * COL, y = PAD + HEAD + row * ROW + ROW / 2;
    ctx.save(); ctx.translate(x + ROW * 0.45, y); ctx.scale((ROW * 0.82) / P, (ROW * 0.82) / P);
    drawMark(ctx, e, inked, pieces);
    ctx.restore();
    ctx.fillStyle = e.kind === 'terrain' ? INK : SEPIA;
    let label = e.label;
    const room = COL - ROW * 1.05 - 0.08;
    while (label.length > 3 && ctx.measureText(label).width > room) label = label.slice(0, -2) + '…';
    ctx.fillText(label, x + ROW * 0.98, y + 0.01);
  });
  ctx.restore();
}
