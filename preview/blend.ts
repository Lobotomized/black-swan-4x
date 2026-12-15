// Preview only: one forest town, today's look beside the blended look, in Classic and Inked.
import { Grid } from '../src/core/grid';
import { drawTerrainGlyph, drawInkedGlyph, roughPolygon, seeded, TERRAIN_FILL, INK, makePaper } from '../src/client/ink';
import { drawClassicCity, drawInkedTown } from '../src/client/inkedCities';

const g = new Grid({ shape: 'hex', width: 5, height: 5 });
const mid = g.id(2, 2);
const S = 150, W = 560, H = 470, color = '#2c4f8a';
const terrainOf = (i: number) => (i === g.id(3, 1) || i === g.id(1, 3) ? 'plains' : 'forest') as 'forest' | 'plains';
const params = new URLSearchParams(location.search);
const bld = Number(params.get('b') ?? 3), cap = params.get('cap') === '1';
const city = { id: Number(params.get('id') ?? 7), buildings: Array(bld).fill('x'), capital: cap, name: 'Mirteeth' } as any;

function panel(title: string, inked: boolean, blended: boolean) {
  const box = document.createElement('div');
  box.innerHTML = `<div style="font-size:18px;color:#2a1d12;margin:0 0 6px 4px">${title}</div>`;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; box.appendChild(cv);
  document.getElementById('out')!.appendChild(box);
  const ctx = cv.getContext('2d')!;
  ctx.drawImage(makePaper(W, H), 0, 0);
  const c0 = g.center(mid);
  ctx.translate(W / 2 - c0.x * S, H / 2 - c0.y * S);
  const ts = g.tileScale() * S;
  for (let i = 0; i < g.size; i++) {
    const poly = g.polygon(i).map(p => ({ x: p.x * S, y: p.y * S })), cc = g.center(i), rng = seeded(i * 31 + 5);
    const t = terrainOf(i);
    roughPolygon(ctx, poly, rng, S * 0.035);
    ctx.fillStyle = TERRAIN_FILL[t]; ctx.globalAlpha = inked ? 0.55 : 0.95; ctx.fill(); ctx.globalAlpha = 1;
    ctx.strokeStyle = INK; ctx.lineWidth = inked ? 0.8 : 1.1; ctx.globalAlpha = inked ? 0.5 : 1; ctx.stroke(); ctx.globalAlpha = 1;
    if (blended && i === mid) continue; // Blended: the town draws the tile's trees itself
    (inked ? drawInkedGlyph : drawTerrainGlyph)(ctx, t, { x: cc.x * S, y: cc.y * S }, ts, rng);
  }
  const p = { x: c0.x * S, y: c0.y * S };
  const poly = g.polygon(mid).map(q => ({ x: q.x * S, y: q.y * S }));
  const tileR = Math.min(...poly.map((a, k) => { const b = poly[(k + 1) % poly.length]; return Math.hypot((a.x + b.x) / 2 - p.x, (a.y + b.y) / 2 - p.y); }));
  const blend = blended ? { terrain: 'forest', tileR, inkedMap: inked } : undefined;
  const r = inked ? drawInkedTown(ctx, p, ts, 1, city, color, blend) : drawClassicCity(ctx, p, ts, 1, city, color, blend);
  // the name scroll, as the game draws it
  const fs = 15; ctx.font = `italic ${fs}px Georgia, serif`;
  const tw = ctx.measureText(city.name).width + fs * 1.6, y = p.y + r * (inked ? 1.15 : 1.25), h = fs * 1.45;
  ctx.beginPath(); ctx.moveTo(p.x - tw / 2, y); ctx.lineTo(p.x + tw / 2, y); ctx.lineTo(p.x + tw / 2 - h * 0.35, y + h / 2); ctx.lineTo(p.x + tw / 2, y + h);
  ctx.lineTo(p.x - tw / 2, y + h); ctx.lineTo(p.x - tw / 2 + h * 0.35, y + h / 2); ctx.closePath();
  ctx.fillStyle = '#f3e9cf'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = INK; ctx.stroke();
  ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.fillText(city.name, p.x, y + h * 0.72);
}
panel('Classic — today', false, false);
panel('Classic — blended', false, true);
panel('Inked — today', true, false);
panel('Inked — blended', true, true);
(window as any).done = true;
