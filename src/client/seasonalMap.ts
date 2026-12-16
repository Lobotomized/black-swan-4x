// Seasonal map (start menu, Map section): the land itself changes with the season. Spring greens the grass and sets
// blossom in the woods, summer ripens the fields, autumn turns the forests russet and the fields gold, and winter lays
// snow on the forests, hills and mountains. The season is the Seasons option's when it is on, otherwise the year of the
// Day and season tint (four seasons of four turns). A look only: Off draws the map as before.
import type { Grid, Point } from '../core/grid';
import type { PlayerView } from '../core/view';
import { seeded } from './ink';
import { dayLight } from './surface';

export type SeasonName = 'spring' | 'summer' | 'autumn' | 'winter';
/** The season the map shows on a turn. */
export const mapSeason = (v: Pick<PlayerView, 'turn' | 'season'>): SeasonName => dayLight(v.turn, v.season?.name).season as SeasonName;

type Wash = [string, number];
/** The wash each kind of ground takes in each season: a colour and its strength. Unlisted ground keeps its colour. */
const WASH: Record<SeasonName, Record<string, Wash>> = {
  spring: { grassland: ['#86c25a', 0.2], plains: ['#a9c86a', 0.16], forest: ['#79b44c', 0.18], jungle: ['#6fb04a', 0.12], hills: ['#9cbc6a', 0.12], marsh: ['#7fb276', 0.12], floodplain: ['#a2c460', 0.18] },
  summer: { grassland: ['#9bb447', 0.14], plains: ['#e3c45a', 0.16], forest: ['#4f8034', 0.16], jungle: ['#4f8a34', 0.12], desert: ['#eaa954', 0.14], hills: ['#c9b058', 0.1], floodplain: ['#d8c450', 0.14] },
  autumn: { grassland: ['#c9a637', 0.26], plains: ['#dba52c', 0.3], forest: ['#c25e22', 0.32], jungle: ['#9a7a2a', 0.16], hills: ['#b98238', 0.2], marsh: ['#a68a48', 0.16], floodplain: ['#d6a430', 0.26], tundra: ['#b48a5a', 0.14] },
  winter: { grassland: ['#f4f6f8', 0.38], plains: ['#f4f6f8', 0.4], forest: ['#f2f5f8', 0.3], jungle: ['#e4ece6', 0.12], hills: ['#f6f8fa', 0.52], mountains: ['#ffffff', 0.62], tundra: ['#fbfcfd', 0.6], snow: ['#ffffff', 0.4], marsh: ['#e6edf0', 0.34], desert: ['#f0ece4', 0.08], floodplain: ['#f2f4f6', 0.32], water: ['#dfe8ee', 0.16], coast: ['#dfe8ee', 0.16], ocean: ['#d6e0e8', 0.12] },
};

const groundOf = (v: PlayerView, i: number): string | null => (v.terrain[i] ? (v.land?.[i] ?? v.terrain[i]) : null);

/** Draws a season over every known tile of a cached layer (scale S, the terrain layer's). Tiles you only remember take it
 *  more faintly, under their fog. */
export function drawSeasonLayer(ctx: CanvasRenderingContext2D, g: Grid, v: PlayerView, S: number, season: SeasonName) {
  ctx.save();
  ctx.lineCap = 'round';
  const ts = g.tileScale() * S;
  for (let i = 0; i < g.size; i++) {
    const ground = groundOf(v, i);
    if (!ground) continue;
    const terrain = v.terrain[i]!;
    const wash = WASH[season][ground] ?? WASH[season][terrain];
    if (!wash) continue;
    const poly = g.polygon(i).map(p => ({ x: p.x * S, y: p.y * S }));
    const c = g.center(i), cx = c.x * S, cy = c.y * S;
    const seen = v.visible[i] ? 1 : 0.45;
    ctx.save();
    ctx.beginPath(); ctx.moveTo(poly[0].x, poly[0].y); for (const p of poly.slice(1)) ctx.lineTo(p.x, p.y); ctx.closePath(); ctx.clip();
    // the wash over the whole tile
    ctx.fillStyle = wash[0]; ctx.globalAlpha = wash[1] * seen;
    ctx.fill();
    ctx.globalAlpha = 1;
    const rng = seeded(i * 4513 + v.seed);
    const spot = (): Point => ({ x: cx + (rng.next() - 0.5) * ts * 0.8, y: cy + (rng.next() - 0.5) * ts * 0.72 });
    if (season === 'winter') {
      // snow: drifts on high ground and caps among the trees; ice along the coast is left to the wash
      const n = terrain === 'mountains' ? 10 : terrain === 'hills' ? 8 : terrain === 'forest' ? 12 : terrain === 'water' ? 0 : ground === 'tundra' || ground === 'snow' ? 8 : terrain === 'desert' ? 0 : 5;
      for (let k = 0; k < n; k++) {
        const p = spot(), r = ts * (0.025 + rng.next() * 0.035);
        ctx.globalAlpha = 0.85 * seen; ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 1.5, r * 0.8, 0, Math.PI, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.25 * seen; ctx.strokeStyle = '#7d8ea0'; ctx.lineWidth = Math.max(0.6, S * 0.012);
        ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 1.5, r * 0.8, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      }
    } else if (season === 'autumn') {
      if (terrain === 'forest' || ground === 'jungle') {
        // fallen leaves: russet, ochre and crimson dabs
        const cols = ['#b4471c', '#d07a1f', '#e0a42a', '#8e2e1a'];
        for (let k = 0; k < 14; k++) {
          const p = spot(), r = ts * (0.018 + rng.next() * 0.016);
          ctx.globalAlpha = 0.75 * seen; ctx.fillStyle = cols[rng.int(cols.length)];
          ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 1.4, r * 0.8, rng.next() * Math.PI, 0, Math.PI * 2); ctx.fill();
        }
      } else if (ground === 'plains' || ground === 'grassland' || ground === 'floodplain') {
        // golden fields: a few rows of stubble and sheaves
        ctx.strokeStyle = '#a77a18'; ctx.lineWidth = Math.max(0.7, S * 0.018);
        for (let k = 0; k < 4; k++) {
          const p = spot(), l = ts * (0.12 + rng.next() * 0.1);
          ctx.globalAlpha = 0.45 * seen;
          for (let j = 0; j < 4; j++) { const x = p.x - l / 2 + (j * l) / 3; ctx.beginPath(); ctx.moveTo(x, p.y); ctx.lineTo(x + ts * 0.012, p.y - ts * 0.05); ctx.stroke(); }
        }
      }
    } else if (season === 'spring') {
      if (terrain === 'forest' || ground === 'grassland' || ground === 'plains' || ground === 'floodplain') {
        // blossom: pink and white flowers among the green
        const cols = ['#f4c2cf', '#ffffff', '#f1a7bb', '#fff4c8'];
        for (let k = 0; k < (terrain === 'forest' ? 10 : 6); k++) {
          const p = spot(), r = ts * (0.013 + rng.next() * 0.01);
          ctx.globalAlpha = 0.85 * seen; ctx.fillStyle = cols[rng.int(cols.length)];
          for (let j = 0; j < 4; j++) { const a = (j * Math.PI) / 2; ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, r * 0.75, 0, Math.PI * 2); ctx.fill(); }
          ctx.fillStyle = '#d9a12a'; ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.45, 0, Math.PI * 2); ctx.fill();
        }
      }
    } else if (ground === 'plains' || ground === 'grassland') {
      // summer: ripening grain, a few tall strokes
      ctx.strokeStyle = '#b49230'; ctx.lineWidth = Math.max(0.6, S * 0.014);
      for (let k = 0; k < 6; k++) {
        const p = spot();
        ctx.globalAlpha = 0.4 * seen;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.quadraticCurveTo(p.x + ts * 0.02, p.y - ts * 0.04, p.x + ts * 0.01, p.y - ts * 0.08); ctx.stroke();
      }
    }
    ctx.restore();
  }
  ctx.restore();
}
