import { Rng } from './rng';

// Each recipe builds a filled 24 x 24 silhouette. Subpaths inside a silhouette cut out negative space.
type Recipe = (rng: Rng) => string;
const poly = (...xy: number[]) => `M${xy.join(' ')}Z`;
const ellipse = (x: number, y: number, w: number, h: number) =>
  `M${x-w} ${y}a${w} ${h} 0 1 0 ${2*w} 0a${w} ${h} 0 1 0 ${-2*w} 0Z`;
const star = (x: number, y: number, radius: number, points: number) => {
  const xy: number[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = Math.PI * (i / points - .5), r = i % 2 ? radius * .44 : radius;
    xy.push(+(x + r * Math.cos(a)).toFixed(2), +(y + r * Math.sin(a)).toFixed(2));
  }
  return poly(...xy);
};
const wings = (r: Rng, feathered: boolean) => {
  const spread = r.range(9, 12), rise = r.range(0, 6) + (feathered ? 4 : 0);
  const tips = r.range(2, 4), base = r.range(15, 19);
  return [-1, 1].map(side => {
    const x = (n: number) => 12 + side * n;
    let d = `M${x(1)} 12Q${x(5)} 11 ${x(spread)} ${rise}`;
    for (let i = 0; i < tips; i++) {
      const w = spread - (i + 1) * (spread - 2) / tips, y = base + i;
      d += feathered ? `L${x(w+2)} ${y}L${x(w)} ${y-3}` : `Q${x(Math.min(12,w+4))} ${y+2} ${x(w)} ${y-2}`;
    }
    return d + `L${x(1)} 15Z`;
  }).join('');
};
const oak: Recipe = r => {
  const trunk = r.range(2, 4), crown = r.range(8, 12), whorls = r.range(2, 4);
  const edge = Array.from({ length: whorls }, (_, i) => [4 + i * (crown-4)/(whorls-1), 5 + i * 9/(whorls-1)]);
  const rounded = r.chance(.5);
  const half = (s: number) => {
    const x = (w: number) => 12+s*w;
    let d = 'M12 1';
    for (const [w,y] of edge) d += rounded ? `Q${x(w)} ${y-3} ${x(w)} ${y+2}H${x(w-2)}` : `L${x(w)} ${y+2}L${x(w-3)} ${y+1}`;
    return d + `L${x(trunk)} 16L${x(trunk+1)} 20L${x(8)} 23L${x(1)} 21L12 23Z`;
  };
  return half(1) + half(-1);
};
const skull: Recipe = r => {
  const w = r.range(7, 11), jaw = r.range(4, 6), brow = r.range(7, 11), teeth = r.range(2, 4);
  let d = `M${12-w} 11Q${11-w} 1 12 1Q${13+w} 1 ${12+w} 11L${12+jaw} 16V21`;
  for (let i = 1; i <= teeth; i++) {
    const x = 12+jaw-i*2*jaw/teeth;
    d += `H${x+1}V18H${x}V21`;
  }
  return d + `V16Z` + poly(13-w,brow,10,brow+1,9,14,15-w,13) + poly(11+w,brow,14,brow+1,15,14,9+w,13) + poly(12,13,10,16,14,16);
};
const boar: Recipe = r => {
  const hump = r.range(3, 5), bristles = r.range(4, 6), rump = r.range(9, 11), stride = r.range(0, 2), tusk = r.range(0, 1);
  const f = (n: number) => +n.toFixed(2);
  // bristled back rising from the rump to the shoulder hump
  let d = `M2 ${rump}`;
  for (let i = 1; i <= bristles; i++) {
    const t = i / bristles, x = 2 + t * 11, y = rump - t * (rump - hump);
    d += `L${f(x - 2.2)} ${f(y - 2.6)}L${f(x)} ${f(y)}`;
  }
  // ear, long head sloping down to a flat snout, legs, tail
  d += `L14.5 ${hump - 1.5}L15.8 ${hump + 3}Q19 ${hump + 4.5} 23.6 11.6Q24 14 23.6 16.2H20.5Q18 17.2 16 17` +
    `L16.5 22.5H${14.5 - stride}L${13.5 - stride} 18Q9.5 18.8 ${6 + stride} 17.6L${5.5 + stride} 22.5H3.5L3 16.6` +
    `Q0.8 14.6 1.5 12.4L0 14.4L0.4 10.8Z`;
  // tusk and eye cut out of the head
  return d + `M18.6 15.4Q21.4 15.6 21 ${12.6 - tusk * .5}Q22.4 15.6 19.2 16.2Z` + ellipse(17.4, hump + 5, .85, .85);
};
const emblem = (family: string, name: string, draw: Recipe) => ({ family, name, draw });
export const UNIT_ICONS = {
  faerie: emblem('Nature', 'Faerie wings', r => wings(r, false) + ellipse(12, r.range(8,10), 1.6, 2) + poly(12,12,14,16,12,r.range(19,23),10,16)),
  ent: emblem('Nature', 'Rooted tree', oak),
  boar: emblem('Nature', 'Tusked boar', boar),
  turtle: emblem('Nature', 'Sea turtle', r => {
    const shell = r.range(7,9), fl = r.range(4,6);
    return ellipse(12,13,shell,shell-2) + ellipse(12,4,2.5,3) +
      poly(12-shell+2,9,12-shell-fl,6,12-shell-1,12) + poly(12+shell-2,9,12+shell+fl,6,12+shell+1,12) +
      poly(12-shell+2,17,12-shell-2,22,12-shell+4,19) + poly(12+shell-2,17,12+shell+2,22,12+shell-4,19) +
      poly(9,11,12,9,15,11,15,15,12,17,9,15);
  }),
  elf: emblem('Nature', 'Leaf arrow', r => {
    const base = r.range(8,13), tip = r.range(17,23), flare = r.range(2,7);
    return `M1 21L${base} 12Q${flare} 5 ${tip} 1Q24 ${r.range(10,17)} 14 16L4 23Z` +
      poly(base+2,13,tip-2,4,15,13) + poly(1,13,6,14,7,17,3,18);
  }),
  skeleton: emblem('Necromancy', 'Skull', skull),
  boneBow: emblem('Necromancy', 'Bone bow', r => {
    const end = r.range(1,7), belly = r.range(14,19), head = r.range(3,6);
    return `M${end} 1Q${belly} 2 ${belly+1} 10H16V${12-head}L24 12L16 ${12+head}V14H${belly+1}Q${belly} 22 ${end} 23L6 14H1V10H6Z` +
      `M${end+2} 4L8 10H${belly-2}ZM8 14L${end+2} 20L${belly-2} 14Z`;
  }),
  plagueMask: emblem('Necromancy', 'Plague mask', r => {
    const brim = r.range(7,11), hat = r.range(4,9), tip = r.range(12,19);
    return poly(1,brim,5,brim-2,hat,1,14,2,17,brim-2,21,brim,20,brim+1,1,brim+1) +
      `M4 ${brim+2}H15L23 ${tip}Q21 21 13 22L16 ${tip+1}L10 ${brim+6}L7 23L3 20Z` + ellipse(9,brim+4,2,1.4);
  }),
  cerberos: emblem('Necromancy', 'Three hounds', r => {
    const ears = r.range(0,5), snout = r.range(10,15), jaw = r.range(17,21);
    return [-1,1].map(s => { const x = (w: number) => 12+s*w;
      return poly(x(11),ears+2,x(6),8,x(4),12,x(6),jaw-3,x(11),14,x(12),snout,x(10),10);
    }).join('') + poly(7,ears,12,ears+3,17,ears,16,10,14,14,10,14,8,10) + poly(8,15,12,17,16,15,19,jaw,12,23,5,jaw);
  }),
  scythe: emblem('Necromancy', 'Harvest scythe', r => {
    const heel = r.range(4,10), tip = r.range(8,19), grip = r.range(1,7);
    return `M${heel-3} 2Q18 0 23 ${tip}Q16 ${r.range(3,8)} ${heel+1} 7L${grip+2} 23L${grip-1} 22L${heel-2} 7L1 9Z`;
  }),
  golem: emblem('Necromancy', 'Runestone golem', r => {
    const head = r.range(3,6), shoulder = r.range(7,11), hip = r.range(3,6);
    return poly(12-head,3,14,1,13+head,6,15,10,9,10,11-head,7) +
      poly(2,shoulder,9,12,15,12,22,shoulder,24,17,20,21,18,16,12+hip,23,12-hip,23,6,16,4,21,0,17) +
      star(12,16,r.range(2,4),r.range(3,5));
  }),
  crusader: emblem('Holy', 'Cross shield', r => {
    const w = r.range(8,11), rim = r.range(2,6), bar = r.range(8,11), arm = r.range(4,6);
    return `M${12-w} ${rim}L12 1L${12+w} ${rim}L${11+w} 13Q19 20 12 23Q5 20 ${13-w} 13Z` +
      poly(11,4,13,4,13,bar,12+arm,bar,12+arm,bar+2,13,bar+2,13,18,11,18,11,bar+2,12-arm,bar+2,12-arm,bar,11,bar);
  }),
  chalice: emblem('Holy', 'Chalice', r => {
    const w = r.range(7,11), lip = r.range(8,11), foot = r.range(4,8);
    return `M${12-w} ${lip}H${12+w}Q${12+w} 15 14 17V20L${12+foot} 22V23H${12-foot}V22L10 20V17Q${12-w} 15 ${12-w} ${lip}Z` +
      star(12,4,r.range(3,4),r.range(4,7));
  }),
  angel: emblem('Holy', 'Halo and wings', r => {
    const halo = r.range(4,7);
    return ellipse(12,4,halo,3.5) + ellipse(12,4,halo-2,1.4) + wings(r,true);
  }),
} as const;

export type UnitIcon = keyof typeof UNIT_ICONS;
export function lookupUnitIcon(id: UnitIcon | undefined, seed: number) {
  if (!id || !Object.prototype.hasOwnProperty.call(UNIT_ICONS, id)) return undefined;
  const { family, name, draw } = UNIT_ICONS[id];
  return { family, name, path: draw(Rng.derive(seed, id)) };
}
