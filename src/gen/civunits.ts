// Civ 5 roster: a pass over generated content that replaces the army with a fixed roster in the shape of
// Civilization V's: by era, each unit with that game's combat and ranged strength, range, moves, cost (as a share
// of a Settler's), strategic resource and class bonuses (spears against horses, siege against cities, guns against
// armour). The names are our own. Each roster unit takes over a unit discovery of its era; units beyond the
// tree's slots come bundled with a discovery of their era, and unit discoveries left over teach nothing of their own.
import type { Content, Die, Domain, Effect, KnowledgeDef, TechDef, UnitTypeDef } from '../core/types';
import { CIV_SCALE } from '../core/types';
import { rewriteNames } from './themes';

export type CivClass = 'recon' | 'melee' | 'ranged' | 'mounted' | 'siege' | 'gun' | 'armor' | 'naval' | 'navalRanged';
export type CivRes = 'horses' | 'iron' | 'coal' | 'oil' | 'aluminum' | 'uranium' | 'niter';
export interface CivUnitSpec {
  name: string; teach: string; era: number; cls: CivClass;
  /** combat strength (melee, and defence for all) */
  str: number;
  /** ranged strength and range (ranged units only) */
  rs?: number; range?: number;
  /** hand-picked dice faces, in the same units as `str` (e.g. [2, 3, 4, 4, 5, 6]); left out, the die is built from `rs`/`str` as before */
  attackDie?: number[]; defenseDie?: number[];
  /** food the unit eats each turn; left out, it eats 1 as before */
  food?: number;
  mv: number; cost: number; res?: CivRes;
  vsMounted?: number; vsCity?: number; vsArmor?: number;
  /** trainable from the start, with no discovery */
  basic?: boolean;
  /** carries land units across water */
  carry?: number;
  /** Support units (Civ 6 roster): joins a fighter and lends it this much (the aid verb); left out when support units are off */
  aid?: number;
}

/** a Civ 5 Settler's cost: the roster's costs keep their share of it */
const CIV_SETTLER = 106;

// eras: 1 Ancient, 2 Classical, 3 Medieval, 4 Renaissance, 5 Industrial, 6 Modern, 7 Atomic, 8 Information.
// Inside an era, the most important unit first (it takes a slot before the others).
export const CIV_ROSTER: CivUnitSpec[] = [
  { era: 1, name: 'Clubmen', teach: 'Tribal War', cls: 'melee', str: 8, mv: 2, cost: 40, basic: true },
  { era: 1, name: 'Pathfinders', teach: 'Trailcraft', cls: 'recon', str: 4, mv: 2, cost: 25, basic: true },
  { era: 1, name: 'Bowmen', teach: 'Bowcraft', cls: 'ranged', str: 5, rs: 7, range: 2, mv: 2, cost: 40 },
  { era: 1, name: 'Spear Levy', teach: 'Bronze Casting', cls: 'melee', str: 11, mv: 2, cost: 56, vsMounted: 1 },
  { era: 1, name: 'Cart Archers', teach: 'Wheelwrights', cls: 'ranged', str: 6, rs: 10, range: 2, mv: 4, cost: 56, res: 'horses' },
  { era: 1, name: 'Oar Galleys', teach: 'Hull Lashing', cls: 'naval', str: 10, mv: 4, cost: 45, carry: 2 },
  { era: 2, name: 'Blademen', teach: 'Smelting', cls: 'melee', str: 14, mv: 2, cost: 75, res: 'iron' },
  { era: 2, name: 'Riders', teach: 'Horse Taming', cls: 'mounted', str: 12, mv: 4, cost: 75, res: 'horses', vsCity: -0.33 },
  { era: 2, name: 'Recurve Archers', teach: 'Laminated Bows', cls: 'ranged', str: 7, rs: 11, range: 2, mv: 2, cost: 75 },
  { era: 2, name: 'Stone Throwers', teach: 'Torsion', cls: 'siege', str: 7, rs: 8, range: 2, mv: 2, cost: 75, res: 'iron', vsCity: 2 },
  { era: 3, name: 'Greatswords', teach: 'Tempered Steel', cls: 'melee', str: 21, mv: 2, cost: 120, res: 'iron' },
  { era: 3, name: 'Mailed Riders', teach: 'Knighthood', cls: 'mounted', str: 20, mv: 4, cost: 120, res: 'horses', vsCity: -0.33 },
  { era: 3, name: 'Pike Squares', teach: 'Levy Rolls', cls: 'melee', str: 16, mv: 2, cost: 90, vsMounted: 1 },
  { era: 3, name: 'Arbalesters', teach: 'Gearwork', cls: 'ranged', str: 13, rs: 18, range: 2, mv: 2, cost: 120 },
  { era: 3, name: 'Counterweights', teach: 'Leverage', cls: 'siege', str: 12, rs: 14, range: 2, mv: 2, cost: 120, res: 'iron', vsCity: 2 },
  { era: 3, name: 'Oared Gunships', teach: 'Lodestone', cls: 'navalRanged', str: 16, rs: 17, range: 2, mv: 3, cost: 100 },
  { era: 4, name: 'Arquebusiers', teach: 'Black Powder', cls: 'gun', str: 24, mv: 2, cost: 150 },
  { era: 4, name: 'Lance Riders', teach: 'Light Horse', cls: 'mounted', str: 25, mv: 4, cost: 185, res: 'horses', vsMounted: 0.33 },
  { era: 4, name: 'Bombards', teach: 'Cast Barrels', cls: 'siege', str: 14, rs: 20, range: 2, mv: 2, cost: 185, vsCity: 2 },
  { era: 4, name: 'Carracks', teach: 'Deep Hulls', cls: 'naval', str: 20, mv: 4, cost: 120, carry: 2 },
  { era: 4, name: 'Gun Frigates', teach: 'Broadsides', cls: 'navalRanged', str: 25, rs: 28, range: 2, mv: 5, cost: 185, res: 'iron' },
  { era: 4, name: 'Corsairs', teach: 'Letters of Marque', cls: 'naval', str: 25, mv: 5, cost: 150 },
  { era: 5, name: 'Line Infantry', teach: 'Rifled Bores', cls: 'gun', str: 34, mv: 2, cost: 225 },
  { era: 5, name: 'Sabre Cavalry', teach: 'Cavalry Drill', cls: 'mounted', str: 34, mv: 4, cost: 225, res: 'horses', vsCity: -0.33 },
  { era: 5, name: 'Field Guns', teach: 'Ballistic Tables', cls: 'siege', str: 21, rs: 32, range: 3, mv: 2, cost: 250, vsCity: 2 },
  { era: 5, name: 'Crank Guns', teach: 'Repeaters', cls: 'ranged', str: 30, rs: 30, range: 1, mv: 2, cost: 225 },
  { era: 5, name: 'Steam Rams', teach: 'Steam Power', cls: 'naval', str: 45, mv: 4, cost: 250, res: 'coal' },
  { era: 6, name: 'Infantry Corps', teach: 'Conscript Armies', cls: 'gun', str: 70, mv: 2, cost: 375 },
  { era: 6, name: 'Trench Infantry', teach: 'Trench Warfare', cls: 'gun', str: 50, mv: 2, cost: 320 },
  { era: 6, name: 'Land Cruisers', teach: 'Tracked Hulls', cls: 'armor', str: 60, mv: 4, cost: 350, res: 'oil' },
  { era: 6, name: 'Machine Gunners', teach: 'Belt Feeds', cls: 'ranged', str: 60, rs: 60, range: 1, mv: 2, cost: 350 },
  { era: 6, name: 'Tank Hunters', teach: 'Shaped Shells', cls: 'gun', str: 50, mv: 2, cost: 375, vsArmor: 1 },
  { era: 6, name: 'Escort Destroyers', teach: 'Turbines', cls: 'naval', str: 55, mv: 8, cost: 375, res: 'oil' },
  { era: 6, name: 'Dreadnoughts', teach: 'Big Guns', cls: 'navalRanged', str: 55, rs: 65, range: 3, mv: 5, cost: 375, res: 'oil' },
  { era: 7, name: 'Battle Tanks', teach: 'Combustion Drives', cls: 'armor', str: 70, mv: 5, cost: 375, res: 'oil' },
  { era: 7, name: 'Air Troops', teach: 'Air Drops', cls: 'gun', str: 65, mv: 2, cost: 375 },
  { era: 7, name: 'Rocket Batteries', teach: 'Solid Fuel', cls: 'siege', str: 45, rs: 60, range: 3, mv: 3, cost: 425, res: 'aluminum', vsCity: 2 },
  { era: 7, name: 'Gunship Rotors', teach: 'Rotor Flight', cls: 'armor', str: 60, mv: 6, cost: 425, res: 'aluminum', vsArmor: 1 },
  { era: 8, name: 'Heavy Armor', teach: 'Composite Plating', cls: 'armor', str: 100, mv: 5, cost: 425, res: 'aluminum' },
  { era: 8, name: 'Armored Infantry', teach: 'Mobile Warfare', cls: 'gun', str: 90, mv: 3, cost: 375 },
  { era: 8, name: 'War Mechs', teach: 'Robotics', cls: 'armor', str: 150, mv: 5, cost: 425, res: 'uranium' },
];

/** The roster's class facts a unit carries into battle. */
export interface CivUnitFacts { cls: CivClass; vsMounted?: number; vsCity?: number; vsArmor?: number; basic?: boolean }

const RES_NAMES: Record<CivRes, string[]> = {
  horses: ['Horses', 'Cattle'], iron: ['Iron', 'Copper'], coal: ['Coal', 'Iron'], oil: ['Oil', 'Coal'],
  aluminum: ['Aluminum', 'Silver', 'Stone'], uranium: ['Uranium', 'Gems', 'Gold'], niter: ['Niter', 'Saltpeter', 'Salt', 'Sulfur'],
};
const RES_LAND: Record<CivRes, string[]> = {
  horses: ['plains'], iron: ['hills'], coal: ['hills', 'mountains'], oil: ['desert'], aluminum: ['mountains', 'hills'], uranium: ['mountains'], niter: ['desert', 'plains'],
};
/** How a fixed roster is laid over the generated army. */
export interface RosterSpec {
  roster: CivUnitSpec[];
  /** that game's Settler cost: the roster's costs keep their share of it */
  settler: number;
  /** strengths are multiplied by this (Civ 6's numbers stand on the Civ 5 roster's scale at 1/2.5) */
  strScale: number;
  /** the strategic resources, in the order they take a resource of the map */
  resOrder: CivRes[];
  /** prefix of the ids of roster units with no discovery of their own */
  prefix: string;
  /** the last era of the roster (8 for both) */
  eras: number;
  /** barbarians are made stronger to fight on the roster's scale (default true; false for a roster on the generated scale) */
  scaleMonsters?: boolean;
}
const CIV5_ROSTER: RosterSpec = { roster: CIV_ROSTER, settler: CIV_SETTLER, strScale: 1, resOrder: ['horses', 'iron', 'oil', 'coal', 'aluminum', 'uranium'], prefix: 'cv', eras: 8 };
/** a die that averages `mean`, spread a little either side (whole faces) */
function civDie(mean: number): Die {
  const f = [0.75, 0.875, 1, 1, 1.125, 1.25].map(x => Math.max(1, Math.round(mean * x)));
  const off = mean * 6 - f.reduce((s, x) => s + x, 0);
  f[2] += Math.round(off);
  return f.map(value => ({ value }));
}
const mean = (d: Die) => d.reduce((s, f) => s + f.value, 0) / Math.max(1, d.length);

export const applyCivUnits = (c0: Content): Content => applyRoster(c0, CIV5_ROSTER);

export function applyRoster(c0: Content, rs: RosterSpec): Content {
  const CIV_ROSTER = rs.roster.filter(s => !s.aid || !!c0.mechanics?.support);
  const settler = c0.units[c0.settler];
  const scale = (settler?.cost ?? 14) / rs.settler;
  const strategic = !!c0.mechanics?.strategic, ranged = !!c0.mechanics?.ranged;
  const isWater = (d: Domain) => d !== 'land';
  const nodeIn = (c: Content, uid: string) => Object.values(c.knowledge).find(k => !k.tree && k.unlocks.unit === uid);
  const takesSupport = CIV_ROSTER.some(s => s.aid);
  const slots = Object.values(c0.units).filter(u => !u.monster && !u.canFound && !u.canWork && (takesSupport || !u.support) && u.id !== c0.settler && nodeIn(c0, u.id))
    .sort((a, b) => a.tier - b.tier || a.id.localeCompare(b.id));
  const depth = Math.max(1, c0.tree?.depth ?? Math.max(1, ...Object.values(c0.knowledge).filter(k => !k.tree).map(k => k.tier)));
  const naval = (s: CivUnitSpec) => s.cls === 'naval' || s.cls === 'navalRanged';
  const tierOf = (s: CivUnitSpec) => {
    const t = depth === 1 ? 1 : 1 + Math.round((Math.min(s.era, rs.eras) - 1) * (depth - 1) / (rs.eras - 1));
    return naval(s) ? Math.min(depth, Math.max(2, t)) : t;
  };
  const ren = new Map<string, string>();
  // strategic resources: Horses, Iron, Oil and Coal each take a resource of their land (renamed after it); Aluminum and Uranium take one if any is left
  const resOf = new Map<CivRes, string>();
  const land = Object.values(c0.resources).filter(r => !r.terrains.includes('water'));
  const taken = new Set<string>();
  for (const r of rs.resOrder) {
    const late = r === 'aluminum' || r === 'uranium';
    const pick = land.find(x => !taken.has(x.id) && RES_NAMES[r].includes(x.name)) ?? land.find(x => !taken.has(x.id) && RES_LAND[r].includes(x.terrains[0]))
      ?? land.find(x => !taken.has(x.id) && x.terrains.some(t => RES_LAND[r].includes(t))) ?? (late ? undefined : land.find(x => !taken.has(x.id)));
    if (pick) { taken.add(pick.id); resOf.set(r, pick.id); const nm = RES_NAMES[r][0]; if (pick.name !== nm && !Object.values(c0.resources).some(x => x.name === nm)) ren.set(pick.name, nm); }
    else resOf.set(r, resOf.get(r === 'aluminum' ? 'coal' : 'oil') ?? land[0]?.id ?? Object.keys(c0.resources)[0]);
  }
  // each roster unit takes a unit discovery of its era (its own kind first, then any), or comes bundled with one
  const free = [...slots];
  const assigned = new Map<string, CivUnitSpec>(); // unit id → spec
  const rest: CivUnitSpec[] = [];
  for (const spec of CIV_ROSTER) {
    const t = tierOf(spec), i = free.findIndex(u => u.tier === t && isWater(u.domain) === naval(spec) && !!u.support === !!spec.aid);
    if (i >= 0) { assigned.set(free[i].id, spec); free.splice(i, 1); } else rest.push(spec);
  }
  const bundled: { spec: CivUnitSpec; host: string }[] = [];
  for (const spec of rest) {
    const t = tierOf(spec), i = free.findIndex(u => u.tier === t && !!u.support === !!spec.aid);
    if (i >= 0) { assigned.set(free[i].id, spec); free.splice(i, 1); continue; }
    const host = slots.find(u => u.tier === t && isWater(u.domain) === naval(spec)) ?? slots.find(u => u.tier === t)
      ?? [...slots].sort((a, b) => Math.abs(a.tier - t) - Math.abs(b.tier - t))[0];
    if (host) bundled.push({ spec, host: host.id });
  }
  const used = new Set(Object.values(c0.knowledge).map(k => k.name));
  for (const [uid, spec] of assigned) {
    const old = c0.units[uid];
    if (old.name !== spec.name) ren.set(old.name, spec.name);
    const k = nodeIn(c0, uid)!;
    if (!used.has(spec.teach)) { ren.set(k.name, spec.teach); used.add(spec.teach); }
  }
  // unit discoveries left over: their unit goes (anything that named it names the nearest roster unit instead)
  const swap = new Map<string, string>(), emptied: string[] = [];
  for (const u of free) {
    const rep = [...assigned.keys()].sort((a, b) => Math.abs(c0.units[a].tier - u.tier) - Math.abs(c0.units[b].tier - u.tier))[0];
    if (!rep) continue;
    swap.set(u.id, rep);
    emptied.push(nodeIn(c0, u.id)!.id);
  }
  const oldStats = new Map(slots.map(u => [u.id, { a: mean(u.attack), d: mean(u.defense), name: u.name }]));
  // names first (so no roster name is caught by the rewrite), then the numbers
  const c = rewriteNames(swap.size ? swapIds(c0, swap) : c0, ren);
  for (const kid of emptied) {
    const k = c.knowledge[kid], uid = [...swap].find(([, rep]) => rep === k.unlocks.unit)?.[0];
    k.kind = 'bonus'; k.unlocks = { effects: [] }; k.text = 'A step on the way: it opens later discoveries.';
    delete c.techs[`knowledge:${kid}`];
    if (uid) { delete c.units[uid]; delete c.techs[`unit:${uid}`]; }
  }
  for (const id of swap.keys()) delete c.units[id];
  const units = c.units;
  const fx = (id: string, action: Effect['action'], text: string, cost: number): string => {
    if (!c.effects[id]) c.effects[id] = { id, trigger: 'passive', conditions: [], action, target: 'self', chance: 1, cost, text, name: 'Drill' } as Effect;
    return id;
  };
  const build = (id: string, spec: CivUnitSpec, tier: number, sigil: number): UnitTypeDef => {
    const water = naval(spec);
    const effects: string[] = [];
    if (ranged && spec.rs && spec.range) effects.push(fx(`cvr${spec.range}`, { kind: 'ranged', range: spec.range }, `It shoots at foes up to ${spec.range} tile${spec.range > 1 ? 's' : ''} away instead of moving; the target cannot strike back.`, 3));
    if (spec.carry) effects.push(fx(`cvc${spec.carry}`, { kind: 'carry', amount: spec.carry }, `It carries ${spec.carry} land unit${spec.carry > 1 ? 's' : ''}.`, 2));
    if (spec.aid) effects.push(fx(`${rs.prefix}aid${spec.aid}`, { kind: 'aid', amount: spec.aid }, `Support: the fighter it escorts is ${spec.aid} stronger in every fight.`, 2));
    const st = (n: number) => Math.max(1, Math.round(n * rs.strScale * 10) / 10);
    const faces = (list: number[] | undefined, fallback: number): Die => list?.length ? list.map(v => ({ value: Math.max(1, Math.round(v * rs.strScale)) })) : civDie(st(fallback));
    const attack = faces(spec.attackDie, spec.rs ?? spec.str), defense = faces(spec.defenseDie, spec.str);
    const res: Record<string, number> = {};
    if (spec.res) { const r = resOf.get(spec.res); if (r) res[r] = strategic ? 1 : 2 + tier * 2; }
    const tags: string[] = [];
    if (spec.mv >= 4 && !water) tags.push('swift');
    if (water) tags.push('naval');
    if (spec.attackDie?.length || spec.defenseDie?.length ? mean(attack) > mean(defense) : spec.rs && spec.rs > spec.str) tags.push('fierce');
    return {
      id, name: spec.name, attack, defense, movement: spec.mv, ponderPower: 0, canFound: false, ...(spec.aid ? { support: true } : {}),
      domain: water ? 'water' : 'land', cost: Math.max(3, Math.round(spec.cost * scale)), resources: res, food: spec.food ?? 1, tags, effects, tier, sigil,
      civ: { cls: spec.cls, vsMounted: spec.vsMounted, vsCity: spec.vsCity, vsArmor: spec.vsArmor, basic: spec.basic },
    };
  };
  // refinements keep their share of the unit's strength
  const rescale = (list: TechDef[] | undefined, uid: string, oldA: number, oldD: number) => {
    for (const t of list ?? []) {
      if (t.subject.unit !== uid) continue;
      const a = t.action as { kind: string; die?: string; amount?: number; value?: number };
      const f = a.die === 'attack' ? mean(units[uid].attack) / Math.max(0.5, oldA) : mean(units[uid].defense) / Math.max(0.5, oldD);
      if (a.kind === 'improveFace' && a.amount) a.amount = Math.max(1, Math.round(a.amount * f));
      if (a.kind === 'addFace' && a.value) a.value = Math.max(1, Math.round(a.value * f));
    }
  };
  for (const [uid, spec] of assigned) {
    const o = oldStats.get(uid)!, k = nodeIn(c, uid)!;
    units[uid] = build(uid, spec, k.tier, units[uid].sigil);
    rescale(c.techs[`unit:${uid}`], uid, o.a, o.d);
    rescale(c.techs[`knowledge:${k.id}`], uid, o.a, o.d);
  }
  // the roster units with no discovery of their own: bundled with one of their era
  let n = 0;
  for (const { spec, host } of bundled) {
    const node = nodeIn(c, host)!, lead = node.partOf ? c.knowledge[node.partOf] : node;
    const id = `${rs.prefix}${n}`, kid = `k${rs.prefix}${n++}`;
    units[id] = build(id, spec, lead.tier, spec.str * 7919 + spec.era);
    const name = used.has(spec.teach) ? `${spec.name} Drill` : spec.teach;
    used.add(name);
    c.knowledge[kid] = { id: kid, name, tier: lead.tier, kind: 'unit', unlocks: { unit: id }, related: [lead.id], sources: [...lead.sources], text: `Lets you train ${spec.name}.`, partOf: lead.id };
    lead.bundle = [...(lead.bundle ?? []), kid];
    const src = c.techs[`unit:${host}`], hostName = units[host].name;
    if (src) c.techs[`unit:${id}`] = src.map((t, lvl) => ({ ...t, id: `t${rs.prefix}${n}_${lvl}`, topic: `unit:${id}`, subject: { unit: id }, action: { ...t.action }, name: t.name.split(hostName).join(spec.name), text: t.text.split(hostName).join(spec.name) }));
    rescale(c.techs[`unit:${id}`], id, mean(units[host].attack), mean(units[host].defense));
  }
  // barbarians fight on the roster's scale
  if (rs.scaleMonsters !== false) for (const u of Object.values(units)) if (u.monster) for (const d of [u.attack, u.defense]) for (const f of d) f.value = Math.max(1, Math.round(f.value * CIV_SCALE));
  return c;
}

/** Every value that names a removed unit (its id, or its topic) names its stand-in instead. */
function swapIds(c: Content, swap: Map<string, string>): Content {
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') {
      if (swap.has(v)) return swap.get(v);
      if (v.startsWith('unit:') && swap.has(v.slice(5))) return `unit:${swap.get(v.slice(5))}`;
      return v;
    }
    if (Array.isArray(v)) { const out = v.map(walk); return out.every(x => typeof x === 'string') ? [...new Set(out)] : out; }
    if (v && typeof v === 'object') { const o: Record<string, unknown> = {}; for (const [k, x] of Object.entries(v)) o[k] = walk(x); return o; }
    return v;
  };
  return walk(c) as Content;
}
