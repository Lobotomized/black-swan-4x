// Civ 5 buildings: a pass over generated content that replaces the cities' buildings (not wonders) with a fixed set in
// the shape of Civilization V's: by era, each with that game's role and numbers (food, production and its percent,
// science per citizen and its percent, gold and its percent, culture, faith, happiness, defence, food kept on growth),
// costing its share of a Settler. Each takes a building discovery of its era; extra buildings come bundled with a
// discovery of their era, and building discoveries left over teach nothing of their own.
import type { BuildingDef, Content, Effect, KnowledgeDef } from '../core/types';
import { rewriteNames } from './themes';

export interface CivBuildingFacts {
  /** production, and percent more */
  prod?: number; prodPct?: number;
  /** science: flat, per citizen, and percent more of the city's science */
  sci?: number; sciPerPop?: number; sciPct?: number;
  /** percent more of the city's gold */
  goldPct?: number;
  faith?: number;
  /** local happiness (no more than the city's citizens) */
  happy?: number;
  /** city strength */
  defense?: number;
  /** percent of the Food box kept when the city grows */
  keep?: number;
}
export interface CivBuildingSpec extends CivBuildingFacts {
  name: string; teach: string; era: number; cost: number;
  food?: number; gold?: number; culture?: number; coastal?: boolean;
  /** Civ 6 buildings: the district it stands in (its model's name), housing and amenities it adds */
  district?: string; housing?: number; amenity?: number;
  /** the core game's own numbers (the Starter tree): Food limit, ponder power, flat production */
  foodCap?: number; ponder?: number; flatProd?: number;
}
/** How a fixed set of buildings is laid over the generated ones. */
export interface BuildingSetSpec { list: CivBuildingSpec[]; settler: number; prefix: string; /** how many eras the set has (8 by default) */ eras?: number }

/** a Civ 5 Settler's cost: the buildings' costs keep their share of it */
const CIV_SETTLER = 106;

export const CIV_BUILDINGS: CivBuildingSpec[] = [
  { era: 1, name: 'Monument', teach: 'Oral Lore', cost: 40, culture: 2 },
  { era: 1, name: 'Granary', teach: 'Pottery', cost: 60, food: 2 },
  { era: 1, name: 'Library', teach: 'Writing', cost: 75, sciPerPop: 0.5 },
  { era: 1, name: 'Walls', teach: 'Masonry', cost: 75, defense: 5 },
  { era: 1, name: 'Shrine', teach: 'Rites', cost: 40, faith: 1 },
  { era: 1, name: 'Water Mill', teach: 'Water Wheels', cost: 75, food: 1, prod: 1 },
  { era: 2, name: 'Market', teach: 'Coinage', cost: 100, gold: 2, goldPct: 25 },
  { era: 2, name: 'Temple', teach: 'Priesthood', cost: 100, faith: 2 },
  { era: 2, name: 'Arena', teach: 'Games', cost: 75, happy: 3 },
  { era: 2, name: 'Aqueduct', teach: 'Waterworks', cost: 100, keep: 40 },
  { era: 2, name: 'Lighthouse', teach: 'Seafaring', cost: 75, food: 2, coastal: true },
  { era: 2, name: 'Grand Arena', teach: 'Spectacle', cost: 100, happy: 4 },
  { era: 3, name: 'University', teach: 'Scholarship', cost: 160, sciPct: 33 },
  { era: 3, name: 'Workshop', teach: 'Guild Crafts', cost: 120, prod: 2, prodPct: 10 },
  { era: 3, name: 'Castle', teach: 'Fortification', cost: 160, defense: 7 },
  { era: 3, name: 'Harbor', teach: 'Charting', cost: 120, food: 2, coastal: true },
  { era: 4, name: 'Bank', teach: 'Banking Houses', cost: 200, gold: 2, goldPct: 25 },
  { era: 4, name: 'Observatory', teach: 'Star Charts', cost: 200, sciPct: 50 },
  { era: 4, name: 'Opera House', teach: 'Acoustics', cost: 200, culture: 3 },
  { era: 4, name: 'Windmill', teach: 'Windworks', cost: 250, prod: 2, prodPct: 10 },
  { era: 4, name: 'Seaport', teach: 'Deep Water Ports', cost: 250, prod: 2, coastal: true },
  { era: 5, name: 'Factory', teach: 'Mass Production', cost: 300, prodPct: 25 },
  { era: 5, name: 'Public School', teach: 'Schooling', cost: 300, sci: 3, sciPerPop: 0.5 },
  { era: 5, name: 'Museum', teach: 'Curation', cost: 300, culture: 4 },
  { era: 5, name: 'Zoo', teach: 'Menageries', cost: 300, happy: 4 },
  { era: 5, name: 'Stock Exchange', teach: 'Exchanges', cost: 650, gold: 3, goldPct: 25 },
  { era: 5, name: 'Hospital', teach: 'Medicine', cost: 360, food: 5 },
  { era: 5, name: 'Arsenal', teach: 'Munitions', cost: 300, defense: 10 },
  { era: 6, name: 'Hydro Plant', teach: 'Hydropower', cost: 360, prodPct: 25 },
  { era: 6, name: 'Broadcast Tower', teach: 'Radio', cost: 500, culture: 4 },
  { era: 6, name: 'Stadium', teach: 'Mass Sport', cost: 500, happy: 4 },
  { era: 6, name: 'Military Base', teach: 'Defense Grid', cost: 450, defense: 12 },
  { era: 7, name: 'Research Lab', teach: 'Laboratories', cost: 500, sci: 4, sciPct: 50 },
  { era: 7, name: 'Nuclear Plant', teach: 'Fission Power', cost: 500, prodPct: 25 },
  { era: 7, name: 'Medical Lab', teach: 'Genetics', cost: 500, keep: 25 },
  { era: 8, name: 'Solar Plant', teach: 'Photovoltaics', cost: 580, prodPct: 25 },
];

/** Every value that names a removed building (its id, or its topic) names its stand-in instead. */
function swapIds(c: Content, swap: Map<string, string>): Content {
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') {
      if (swap.has(v)) return swap.get(v);
      if (v.startsWith('building:') && swap.has(v.slice(9))) return `building:${swap.get(v.slice(9))}`;
      return v;
    }
    if (Array.isArray(v)) { const out = v.map(walk); return out.every(x => typeof x === 'string') ? [...new Set(out)] : out; }
    if (v && typeof v === 'object') { const o: Record<string, unknown> = {}; for (const [k, x] of Object.entries(v)) o[k] = walk(x); return o; }
    return v;
  };
  return walk(c) as Content;
}

export const applyCivBuildings = (c0: Content): Content => applyBuildingSet(c0, { list: CIV_BUILDINGS, settler: CIV_SETTLER, prefix: 'cb' });

export function applyBuildingSet(c0: Content, set: BuildingSetSpec): Content {
  const CIV_BUILDINGS = set.list;
  const scale = (c0.units[c0.settler]?.cost ?? 14) / set.settler;
  const nodeIn = (c: Content, bid: string) => Object.values(c.knowledge).find(k => !k.tree && k.unlocks.building === bid);
  const slots = Object.values(c0.buildings).filter(b => !b.wonder && !b.natural && nodeIn(c0, b.id))
    .sort((a, b) => a.tier - b.tier || a.id.localeCompare(b.id, undefined, { numeric: true }));
  const depth = Math.max(1, c0.tree?.depth ?? Math.max(1, ...Object.values(c0.knowledge).filter(k => !k.tree).map(k => k.tier)));
  const tierOf = (s: CivBuildingSpec) => depth === 1 ? 1 : 1 + Math.round((s.era - 1) * (depth - 1) / ((set.eras ?? 8) - 1));
  const free = [...slots];
  const assigned = new Map<string, CivBuildingSpec>();
  const rest: CivBuildingSpec[] = [];
  for (const spec of CIV_BUILDINGS) {
    const i = free.findIndex(b => b.tier === tierOf(spec));
    if (i >= 0) { assigned.set(free[i].id, spec); free.splice(i, 1); } else rest.push(spec);
  }
  const ren = new Map<string, string>();
  const used = new Set(Object.values(c0.knowledge).map(k => k.name));
  for (const [bid, spec] of assigned) {
    const old = c0.buildings[bid];
    if (old.name !== spec.name) ren.set(old.name, spec.name);
    const k = nodeIn(c0, bid)!;
    if (k.name !== old.name && !used.has(spec.teach)) { ren.set(k.name, spec.teach); used.add(spec.teach); }
  }
  const swap = new Map<string, string>(), emptied: string[] = [];
  for (const b of free) {
    const rep = [...assigned.keys()].sort((x, y) => Math.abs(c0.buildings[x].tier - b.tier) - Math.abs(c0.buildings[y].tier - b.tier))[0];
    if (!rep) continue;
    swap.set(b.id, rep);
    emptied.push(nodeIn(c0, b.id)!.id);
  }
  const c = rewriteNames(swap.size ? swapIds(c0, swap) : c0, ren);
  for (const kid of emptied) {
    const k = c.knowledge[kid];
    k.kind = 'bonus'; k.unlocks = { effects: [] }; k.text = 'A step on the way: it opens later discoveries.';
  }
  for (const id of swap.keys()) { delete c.buildings[id]; delete c.techs[`building:${id}`]; }
  const fx = (id: string, action: Effect['action'], text: string): string => {
    if (!c.effects[id]) c.effects[id] = { id, trigger: 'passive', conditions: [], action, target: 'self', chance: 1, cost: 1, text, name: 'Civic' } as Effect;
    return id;
  };
  const build = (id: string, spec: CivBuildingSpec, tier: number, glyph: number): BuildingDef => {
    const effects: string[] = [];
    if (spec.food) effects.push(fx(`cbf${spec.food}`, { kind: 'grow', amount: spec.food }, `+${spec.food} Food for this city's growth each turn.`));
    if (spec.culture) effects.push(fx(`cbc${spec.culture}`, { kind: 'culture', amount: spec.culture }, `+${spec.culture} culture each turn.`));
    if (spec.gold) effects.push(fx(`cbg${spec.gold}`, { kind: 'coin', amount: spec.gold }, `+${spec.gold} gold each turn in it.`));
    if (spec.defense && !c.mechanics?.civUnits && !c.mechanics?.civ6Units) effects.push(fx(`cbd${spec.defense}`, { kind: 'cityDefense', value: 3 + Math.ceil(spec.defense / 3) }, `Adds a ${3 + Math.ceil(spec.defense / 3)} face to this city's walls.`));
    if (spec.prodPct) effects.push(fx(`cbp${spec.prodPct}`, { kind: 'amplify', amount: spec.prodPct }, `This city's production is amplified by ${spec.prodPct}%.`));
    if (spec.housing) effects.push(fx(`cbh${spec.housing}`, { kind: 'shelter', amount: spec.housing }, `This city houses ${spec.housing} more citizen${spec.housing > 1 ? 's' : ''}.`));
    if (spec.amenity) effects.push(fx(`cba${spec.amenity}`, { kind: 'delight', amount: spec.amenity }, `+${spec.amenity} ${spec.amenity > 1 ? 'amenities' : 'amenity'} in this city.`));
    const civ: CivBuildingFacts = {};
    for (const key of ['prod', 'sci', 'sciPerPop', 'sciPct', 'goldPct', 'faith', 'happy', 'defense', 'keep'] as const) if (spec[key]) civ[key] = spec[key];
    return {
      id, name: spec.name, cost: Math.max(3, Math.round(spec.cost * scale)), resources: {}, produces: spec.foodCap ? { food: spec.foodCap } : {}, ponderPower: spec.ponder ?? 0, effects, tier, glyph,
      ...(spec.flatProd ? { prod: spec.flatProd } : {}),
      ...(spec.coastal ? { coastal: true } : {}), ...(spec.district ? { district: spec.district } : {}), civ,
    };
  };
  for (const [bid, spec] of assigned) c.buildings[bid] = build(bid, spec, nodeIn(c, bid)!.tier, c.buildings[bid].glyph);
  // the buildings with no discovery of their own: bundled with the discovery of their era that brings the least
  const leads = (t: number) => Object.values(c.knowledge).filter(k => !k.tree && !k.partOf && k.tier === t);
  let n = 0;
  for (const spec of rest) {
    const t = tierOf(spec);
    const pool = leads(t).length ? leads(t) : Object.values(c.knowledge).filter(k => !k.tree && !k.partOf).sort((a, b) => Math.abs(a.tier - t) - Math.abs(b.tier - t));
    const lead: KnowledgeDef | undefined = [...pool].sort((a, b) => (a.bundle?.length ?? 0) - (b.bundle?.length ?? 0) || a.id.localeCompare(b.id, undefined, { numeric: true }))[0];
    if (!lead) continue;
    const id = `${set.prefix}${n}`, kid = `k${set.prefix}${n++}`;
    c.buildings[id] = build(id, spec, lead.tier, spec.cost * 31 + spec.era);
    const name = used.has(spec.teach) ? `${spec.name} Craft` : spec.teach;
    used.add(name);
    c.knowledge[kid] = { id: kid, name, tier: lead.tier, kind: 'building', unlocks: { building: id }, related: [lead.id], sources: [...lead.sources], text: `Lets your cities raise ${/s$/.test(spec.name) ? spec.name : `a ${spec.name}`}.`, partOf: lead.id };
    lead.bundle = [...(lead.bundle ?? []), kid];
  }
  return c;
}
