// School walls (start menu, Map section): a city's school buildings show on its drawing on the map. Each kind of
// building has its own place, so a city with all of them shows all of them and nothing hides another:
// - the wall ring belongs to buildings that raise the city's defence: a thorn hedge for Nature (a Living Wall), bone
//   ramparts for Death (a Bone Fortress), white stone with gilt for the Holy; with Nature and Death both, bone ramparts
//   with thorns growing through them. A defence building of no school is left to the city's own drawing of its walls.
// - the centre belongs to the building that gives the most school power or faith: a dome for a Temple (or any small
//   shrine), a spire for a Church (or anything giving 5 or more), a bone tower for Death, a great tree for Nature.
// - small extras sit around the inside: a pool for a well (a Moonwell), a chimney with grey smoke for a factory or forge
//   (a Bone Factory), a little banner in its school's colour for each School and every other power building.
// It reads only what a building is called and gives (its school, its words, its power), so Civ and generated buildings
// fit too. When the city is small on screen only the wall ring and the centre are drawn. A look only.
import type { Point } from '../core/grid';
import type { PlayerView, ViewBuilding } from '../core/view';
import { buildingSchool } from './buildingArt';
import { SCHOOL_BUILDINGS } from '../gen/schooltrees';
import { type School, SCHOOL_INK } from './unitKinds';

export type WallStyle = 'thorn' | 'bone' | 'thornBone' | 'holy';
export type CentreStyle = 'dome' | 'spire' | 'boneTower' | 'greatTree';
export type ExtraKind = 'pool' | 'chimney' | 'banner';
export interface Extra { kind: ExtraKind; school?: School }
export interface CityDress { wall?: WallStyle; centre?: { style: CentreStyle; school?: School }; extras: Extra[] }

const words = (s: string) => s.toLowerCase();
const DEFENCE = /\b(wall\w*|fort\w*|rampart\w*|palisade\w*|bastion\w*|castle\w*|citadel\w*|stockade\w*|hedge\w*)\b/;
const DEFENCE_TEXT = /defen[cs]e die|defen[cs]e dice|city's defen[cs]e|defen[cs]e of the city/;
const POOL = /\b(\w*well\w*|pool\w*|fountain\w*|bath\w*|spring\w*|cistern\w*|aqueduct\w*|pond\w*)\b/;
const CHIMNEY = /\b(factor\w*|forge\w*|smith\w*|foundr\w*|works|workshop\w*|mill\w*|kiln\w*|smelter\w*)\b/;
const BIG = /\b(church\w*|cathedral\w*|basilica\w*|abbey\w*|minster\w*)\b/;
const SHRINE = /\b(temple\w*|shrine\w*|chapel\w*|church\w*|cathedral\w*|basilica\w*|monaster\w*|abbey\w*|pagoda\w*|mosque\w*|altar\w*)\b/;

/** All the power a building gives a realm or city each turn: school powers and faith. */
const SCHOOL_POWER = new Map(SCHOOL_BUILDINGS.filter(b => b.power).map(b => [b.id, b.power!]));
const powerOf = (b: ViewBuilding) => Object.values({ ...(b.treeIncome ?? {}), ...(SCHOOL_POWER.get(b.id) ?? {}) }).reduce((n, x) => n + (x ?? 0), 0) + (b.produces?.faith ?? 0);
const isDefence = (b: ViewBuilding) => DEFENCE.test(words(b.name)) || [...(b.abilityText ?? []), ...(b.civ ?? [])].some(t => DEFENCE_TEXT.test(words(t)));

/** How a city is dressed, from the buildings it holds (as this player sees them). */
export function cityDress(v: Pick<PlayerView, 'buildings'>, buildings: readonly string[]): CityDress {
  const defs = buildings.map(id => v.buildings[id]).filter((b): b is ViewBuilding => !!b && !b.wonder);
  const school = (b: ViewBuilding) => buildingSchool(b.id, b.name) ?? undefined;
  // the wall ring
  const walls = new Set(defs.filter(isDefence).map(school).filter((s): s is School => !!s));
  const wall: WallStyle | undefined = walls.has('death') && walls.has('nature') ? 'thornBone' : walls.has('death') ? 'bone' : walls.has('nature') ? 'thorn' : walls.has('holy') ? 'holy' : undefined;
  // the centre: the strongest power building (the first built, on a tie), or else a shrine by its name
  let best: ViewBuilding | undefined;
  for (const b of defs) if (!isDefence(b) && !POOL.test(words(b.name)) && !CHIMNEY.test(words(b.name)) && powerOf(b) > 0 && (!best || powerOf(b) > powerOf(best))) best = b;
  best ??= defs.find(b => SHRINE.test(words(b.name)));
  let centre: CityDress['centre'];
  if (best) {
    const s = school(best), n = words(best.name);
    const look: CentreStyle = s === 'death' ? 'boneTower' : s === 'nature' ? 'greatTree' : BIG.test(n) || powerOf(best) >= 5 ? 'spire' : 'dome';
    centre = { style: look, ...(s ? { school: s } : {}) };
  }
  // the extras: a well, a chimney, and a banner for every other building that gives power (the Schools among them)
  const extras: Extra[] = [];
  for (const b of defs) {
    if (isDefence(b)) continue;
    const n = words(b.name), s = school(b);
    if (POOL.test(n)) extras.push({ kind: 'pool', ...(s ? { school: s } : {}) });
    else if (CHIMNEY.test(n)) extras.push({ kind: 'chimney', ...(s ? { school: s } : {}) });
    else if (b !== best && (powerOf(b) > 0 || /\bschool\b/.test(n)) && s) extras.push({ kind: 'banner', school: s });
  }
  return { ...(wall ? { wall } : {}), ...(centre ? { centre } : {}), extras: extras.slice(0, 6) };
}

/** Is there anything to draw? */
export const dressed = (d: CityDress) => !!d.wall || !!d.centre || d.extras.length > 0;

/** Draws a city's dress over its drawing: `p` its middle, `R` the radius the city's drawing took, `px` one screen pixel. */
export function drawCityDress(ctx: CanvasRenderingContext2D, d: CityDress, p: Point, R: number, px: number, now: number, still: boolean, seed: number) {
  const ry = 0.8, wr = R * 1.1;
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const lw = Math.max(0.7 * px, R * 0.035), ink = '#2a1d12';
  const small = R < 14 * px; // too small on screen to read the extras
  // the back half of the wall first, then the centre and extras, then the front half over them
  if (d.wall) drawWall(ctx, d.wall, p, wr, ry, Math.PI, Math.PI * 2, lw, seed);
  if (d.centre) drawCentre(ctx, d.centre.style, d.centre.school, { x: p.x, y: p.y - R * 0.08 }, R, lw, ink);
  if (!small) {
    d.extras.forEach((e, k) => {
      const a = -Math.PI * 0.85 + (k + 0.5) * (Math.PI * 1.7 / Math.max(d.extras.length, 3)), at = { x: p.x + Math.cos(a) * R * 0.62, y: p.y + Math.sin(a) * R * 0.5 * ry - R * 0.05 };
      if (e.kind === 'pool') drawPool(ctx, at, R * 0.17, e.school, lw, ink, now, still);
      else if (e.kind === 'chimney') drawChimney(ctx, at, R * 0.16, lw, ink, now, still, seed + k);
      else drawPennant(ctx, at, R * 0.2, e.school, lw, ink, now, still, seed + k);
    });
  }
  if (d.wall) drawWall(ctx, d.wall, p, wr, ry, 0, Math.PI, lw, seed);
  ctx.restore();
}

function drawWall(ctx: CanvasRenderingContext2D, w: WallStyle, p: Point, R: number, ry: number, from: number, to: number, lw: number, seed: number) {
  const pt = (a: number, r = R) => ({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r * ry });
  if (w === 'bone' || w === 'thornBone') {
    // a rampart of packed earth, crowned with bones set upright like pickets, and a skull over every few
    ctx.beginPath(); ctx.ellipse(p.x, p.y, R, R * ry, 0, from, to);
    ctx.strokeStyle = '#2a1d12'; ctx.lineWidth = R * 0.11; ctx.stroke();
    ctx.strokeStyle = '#8a7656'; ctx.lineWidth = R * 0.08; ctx.stroke();
    for (let a = from + 0.06, k = 0; a < to; a += 0.16, k++) {
      const b = pt(a), top = { x: b.x, y: b.y - R * 0.15 };
      ctx.strokeStyle = '#2a1d12'; ctx.lineWidth = R * 0.055; ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(top.x, top.y); ctx.stroke();
      ctx.strokeStyle = '#efe6cf'; ctx.lineWidth = R * 0.03; ctx.stroke();
      ctx.fillStyle = '#efe6cf'; ctx.beginPath(); ctx.arc(top.x, top.y, R * 0.028, 0, Math.PI * 2); ctx.fill();
      if (k % 4 === 1) {
        ctx.beginPath(); ctx.arc(top.x, top.y - R * 0.03, R * 0.045, 0, Math.PI * 2); ctx.fillStyle = '#efe6cf'; ctx.fill(); ctx.strokeStyle = '#2a1d12'; ctx.lineWidth = lw * 0.6; ctx.stroke();
        ctx.fillStyle = '#2a1d12'; ctx.beginPath(); ctx.arc(top.x - R * 0.015, top.y - R * 0.035, R * 0.01, 0, Math.PI * 2); ctx.arc(top.x + R * 0.015, top.y - R * 0.035, R * 0.01, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (w === 'thornBone') thorns(ctx, p, R * 1.0, ry, from, to, lw, seed, 0.55);
    return;
  }
  if (w === 'thorn') {
    // a thick hedge of brambles: a dark green band, its edge broken by leaves and thorns
    ctx.beginPath(); ctx.ellipse(p.x, p.y, R, R * ry, 0, from, to);
    ctx.strokeStyle = '#1f2d14'; ctx.lineWidth = R * 0.13; ctx.stroke();
    ctx.strokeStyle = '#4f7a35'; ctx.lineWidth = R * 0.1; ctx.stroke();
    thorns(ctx, p, R, ry, from, to, lw, seed, 1);
    return;
  }
  // the Holy: a white stone wall with a gilt coping and a small cross on every few merlons
  ctx.beginPath(); ctx.ellipse(p.x, p.y, R, R * ry, 0, from, to);
  ctx.strokeStyle = '#2a1d12'; ctx.lineWidth = R * 0.1; ctx.stroke();
  ctx.strokeStyle = '#f4efe2'; ctx.lineWidth = R * 0.075; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(p.x, p.y - R * 0.035, R, R * ry, 0, from, to);
  ctx.strokeStyle = SCHOOL_INK.holy.ink; ctx.lineWidth = R * 0.02; ctx.stroke();
  for (let a = from + 0.1, k = 0; a < to; a += 0.3, k++) {
    if (k % 3) continue;
    const b = pt(a), y = b.y - R * 0.1;
    ctx.strokeStyle = SCHOOL_INK.holy.ink; ctx.lineWidth = R * 0.02;
    ctx.beginPath(); ctx.moveTo(b.x, y - R * 0.06); ctx.lineTo(b.x, y + R * 0.04); ctx.moveTo(b.x - R * 0.03, y - R * 0.025); ctx.lineTo(b.x + R * 0.03, y - R * 0.025); ctx.stroke();
  }
}

function thorns(ctx: CanvasRenderingContext2D, p: Point, R: number, ry: number, from: number, to: number, lw: number, seed: number, amount: number) {
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let a = from + 0.03; a < to; a += 0.09 / amount) {
    const x = p.x + Math.cos(a) * R, y = p.y + Math.sin(a) * R * ry;
    const out = rnd() < 0.5 ? -1 : 1, len = R * (0.06 + rnd() * 0.05), ang = a + Math.PI / 2 + (rnd() - 0.5);
    ctx.strokeStyle = '#2a1d12'; ctx.lineWidth = lw * 0.6;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(ang) * len * out, y + Math.sin(ang) * len * out - len * 0.4); ctx.stroke();
    if (rnd() < 0.5) {
      // a leaf
      const lx = x + (rnd() - 0.5) * R * 0.08, ly = y - R * 0.04 - rnd() * R * 0.03, ls = R * 0.035;
      ctx.fillStyle = rnd() < 0.5 ? '#6f9c3f' : '#3f6a2a';
      ctx.beginPath(); ctx.ellipse(lx, ly, ls, ls * 0.55, rnd() * Math.PI, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawCentre(ctx: CanvasRenderingContext2D, style: CentreStyle, school: School | undefined, at: Point, R: number, lw: number, ink: string) {
  const s = R * 0.3, gilt = SCHOOL_INK.holy.ink;
  ctx.strokeStyle = ink; ctx.lineWidth = lw;
  if (style === 'dome') {
    // a round temple: a drum, a dome and a gilt finial
    ctx.fillStyle = '#efe6cf'; ctx.fillRect(at.x - s * 0.55, at.y - s * 0.35, s * 1.1, s * 0.55); ctx.strokeRect(at.x - s * 0.55, at.y - s * 0.35, s * 1.1, s * 0.55);
    ctx.beginPath(); for (let k = 1; k < 4; k++) { const x = at.x - s * 0.55 + (k * s * 1.1) / 4; ctx.moveTo(x, at.y - s * 0.35); ctx.lineTo(x, at.y + s * 0.2); } ctx.lineWidth = lw * 0.6; ctx.stroke(); ctx.lineWidth = lw;
    ctx.fillStyle = school === 'holy' || !school ? '#e7cf7a' : SCHOOL_INK[school].glow;
    ctx.beginPath(); ctx.arc(at.x, at.y - s * 0.35, s * 0.55, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = gilt; ctx.beginPath(); ctx.moveTo(at.x, at.y - s * 0.9); ctx.lineTo(at.x, at.y - s * 1.15); ctx.moveTo(at.x - s * 0.1, at.y - s * 1.05); ctx.lineTo(at.x + s * 0.1, at.y - s * 1.05); ctx.stroke();
  } else if (style === 'spire') {
    // a church: a nave with a tall spire and a cross at its tip
    ctx.fillStyle = '#efe6cf';
    ctx.beginPath(); ctx.rect(at.x - s * 0.7, at.y - s * 0.3, s * 1.0, s * 0.5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#b5a27a'; ctx.beginPath(); ctx.moveTo(at.x - s * 0.75, at.y - s * 0.3); ctx.lineTo(at.x - s * 0.2, at.y - s * 0.62); ctx.lineTo(at.x + s * 0.3, at.y - s * 0.3); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#efe6cf'; ctx.beginPath(); ctx.rect(at.x + s * 0.25, at.y - s * 0.75, s * 0.4, s * 0.95); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#7d6a4c'; ctx.beginPath(); ctx.moveTo(at.x + s * 0.2, at.y - s * 0.75); ctx.lineTo(at.x + s * 0.45, at.y - s * 1.75); ctx.lineTo(at.x + s * 0.7, at.y - s * 0.75); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = gilt; ctx.lineWidth = lw * 1.2;
    ctx.beginPath(); ctx.moveTo(at.x + s * 0.45, at.y - s * 1.75); ctx.lineTo(at.x + s * 0.45, at.y - s * 2.05); ctx.moveTo(at.x + s * 0.34, at.y - s * 1.94); ctx.lineTo(at.x + s * 0.56, at.y - s * 1.94); ctx.stroke();
    ctx.fillStyle = gilt; ctx.beginPath(); ctx.arc(at.x + s * 0.45, at.y - s * 0.45, s * 0.08, 0, Math.PI * 2); ctx.fill();
  } else if (style === 'boneTower') {
    // a tapering ossuary tower of stacked bones, a skull on top and a violet light in its window
    ctx.fillStyle = '#d9cfb4';
    ctx.beginPath(); ctx.moveTo(at.x - s * 0.4, at.y + s * 0.2); ctx.lineTo(at.x - s * 0.22, at.y - s * 1.2); ctx.lineTo(at.x + s * 0.22, at.y - s * 1.2); ctx.lineTo(at.x + s * 0.4, at.y + s * 0.2); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.lineWidth = lw * 0.6; ctx.beginPath(); for (let k = 1; k < 6; k++) { const y = at.y + s * 0.2 - k * s * 0.24, hw = s * (0.4 - k * 0.035); ctx.moveTo(at.x - hw, y); ctx.lineTo(at.x + hw, y); } ctx.stroke(); ctx.lineWidth = lw;
    ctx.fillStyle = '#efe6cf'; ctx.beginPath(); ctx.arc(at.x, at.y - s * 1.36, s * 0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(at.x - s * 0.07, at.y - s * 1.38, s * 0.045, 0, Math.PI * 2); ctx.arc(at.x + s * 0.07, at.y - s * 1.38, s * 0.045, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = SCHOOL_INK.death.glow; ctx.beginPath(); ctx.ellipse(at.x, at.y - s * 0.55, s * 0.08, s * 0.14, 0, 0, Math.PI * 2); ctx.fill();
  } else {
    // a great tree: a broad crown of three greens over a gnarled trunk
    ctx.fillStyle = '#6b4c2e'; ctx.beginPath(); ctx.moveTo(at.x - s * 0.18, at.y + s * 0.2); ctx.quadraticCurveTo(at.x - s * 0.1, at.y - s * 0.4, at.x - s * 0.05, at.y - s * 0.8); ctx.lineTo(at.x + s * 0.08, at.y - s * 0.8); ctx.quadraticCurveTo(at.x + s * 0.12, at.y - s * 0.4, at.x + s * 0.22, at.y + s * 0.2); ctx.closePath(); ctx.fill(); ctx.stroke();
    for (const [dx, dy, rr, c] of [[-0.4, -0.95, 0.45, '#3f6a2a'], [0.4, -0.95, 0.45, '#4f7a35'], [0, -1.3, 0.55, '#5f8a3f']] as const) {
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(at.x + dx * s, at.y + dy * s, rr * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = '#e9cf6a'; for (const [dx, dy] of [[-0.3, -1.1], [0.25, -1.4], [0.45, -0.9]] as const) { ctx.beginPath(); ctx.arc(at.x + dx * s, at.y + dy * s, s * 0.05, 0, Math.PI * 2); ctx.fill(); }
  }
}

function drawPool(ctx: CanvasRenderingContext2D, at: Point, s: number, school: School | undefined, lw: number, ink: string, now: number, still: boolean) {
  ctx.fillStyle = '#b5ad98'; ctx.strokeStyle = ink; ctx.lineWidth = lw;
  ctx.beginPath(); ctx.ellipse(at.x, at.y, s * 1.1, s * 0.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  const glow = school === 'nature' ? '#cfe6f0' : '#9fc3d0';
  ctx.fillStyle = glow; ctx.beginPath(); ctx.ellipse(at.x, at.y, s * 0.8, s * 0.4, 0, 0, Math.PI * 2); ctx.fill();
  if (school === 'nature') {
    // a Moonwell: a silver glimmer on its water
    const k = still ? 0.6 : 0.5 + 0.4 * Math.sin(now / 700);
    ctx.globalAlpha = k; ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(at.x - s * 0.2, at.y - s * 0.08, s * 0.25, s * 0.08, 0, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
  }
}

function drawChimney(ctx: CanvasRenderingContext2D, at: Point, s: number, lw: number, ink: string, now: number, still: boolean, seed: number) {
  ctx.fillStyle = '#9c7a5a'; ctx.strokeStyle = ink; ctx.lineWidth = lw;
  ctx.beginPath(); ctx.rect(at.x - s * 0.25, at.y - s * 1.3, s * 0.5, s * 1.4); ctx.fill(); ctx.stroke();
  for (let k = 0; k < 3; k++) {
    const f = still ? k / 3 : ((now / 2200 + k / 3 + seed * 0.13) % 1);
    ctx.globalAlpha = 0.45 * (1 - f); ctx.fillStyle = '#7d7a74';
    ctx.beginPath(); ctx.arc(at.x + f * s * 0.8, at.y - s * 1.4 - f * s * 1.6, s * (0.22 + f * 0.3), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPennant(ctx: CanvasRenderingContext2D, at: Point, s: number, school: School | undefined, lw: number, ink: string, now: number, still: boolean, seed: number) {
  const col = SCHOOL_INK[school ?? 'plain'].ink, wave = still ? 0 : Math.sin(now / 400 + seed) * s * 0.08;
  ctx.strokeStyle = ink; ctx.lineWidth = lw;
  ctx.beginPath(); ctx.moveTo(at.x, at.y); ctx.lineTo(at.x, at.y - s * 1.6); ctx.stroke();
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.moveTo(at.x, at.y - s * 1.6); ctx.quadraticCurveTo(at.x + s * 0.5, at.y - s * 1.5 + wave, at.x + s * 0.95, at.y - s * 1.35 + wave); ctx.lineTo(at.x + s * 0.65, at.y - s * 1.25 + wave * 0.5); ctx.lineTo(at.x + s * 0.95, at.y - s * 1.1 + wave); ctx.quadraticCurveTo(at.x + s * 0.5, at.y - s * 1.1 + wave, at.x, at.y - s * 1.05); ctx.closePath();
  ctx.fill(); ctx.lineWidth = lw * 0.7; ctx.stroke();
}
