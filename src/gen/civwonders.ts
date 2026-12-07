// Civ 5 wonders: a pass over generated content that replaces the world wonders (not natural wonders) with a fixed
// set in the shape of Civilization V's, under names of our own: by era, each with the role its Civ 5 model plays
// (faith, a free discovery, gold, Food, a burst of culture toward a policy, defence, happiness, culture, science),
// costing its share of a Settler. Each takes a wonder discovery of its era, or comes bundled with one; wonder
// discoveries left over teach nothing of their own.
import type { BuildingDef, Content, Effect, KnowledgeDef, WonderSite } from '../core/types';
import type { CivBuildingFacts } from './civbuildings';
import { rewriteNames } from './themes';

export interface CivWonderSpec extends CivBuildingFacts {
  name: string; teach: string; era: number; cost: number; model: string;
  food?: number; gold?: number; culture?: number; coastal?: boolean;
  /** when built: free discoveries (each a eureka of this tier) */
  eureka?: number; eurekas?: number;
  /** when built: culture at once (toward a policy) */
  zeal?: number;
  /** Civ 6 wonders: housing and amenities it adds, and where it may stand (Wonders on tiles) */
  housing?: number; amenity?: number; site?: WonderSite;
}
/** How a fixed set of wonders is laid over the generated ones. */
export interface WonderSetSpec { list: CivWonderSpec[]; settler: number; prefix: string }
const CIV_SETTLER = 106;

export const CIV_WONDERS: CivWonderSpec[] = [
  { era: 1, name: 'Stone Circle', teach: 'Solstice Lore', model: 'Stonehenge', cost: 185, faith: 5 },
  { era: 1, name: 'Hall of Scrolls', teach: 'Archives', model: 'Great Library', cost: 185, sci: 3, eureka: 2 },
  { era: 1, name: 'Bronze Giant', teach: 'Bronze Casting Arts', model: 'Colossus', cost: 185, gold: 4, coastal: true },
  { era: 2, name: 'Hanging Terraces', teach: 'Terracing', model: 'Hanging Gardens', cost: 250, food: 6, happy: 1 },
  { era: 2, name: 'Oracle of Mists', teach: 'Divination', model: 'Oracle', cost: 250, zeal: 40 },
  { era: 2, name: 'Great Rampart', teach: 'Frontier Works', model: 'Great Wall', cost: 250, defense: 10 },
  { era: 3, name: 'Cloud Citadel', teach: 'Mountain Roads', model: 'Machu Picchu', cost: 300, goldPct: 25, gold: 2 },
  { era: 3, name: 'Cathedral of Dawn', teach: 'Holy Orders', model: 'Notre Dame', cost: 300, happy: 5, faith: 3 },
  { era: 4, name: 'Chapel of Frescoes', teach: 'Patronage', model: 'Sistine Chapel', cost: 500, culture: 6 },
  { era: 4, name: 'Porcelain Spire', teach: 'Glazing', model: 'Porcelain Tower', cost: 625, sci: 3, eureka: 4 },
  { era: 5, name: 'Iron Lattice', teach: 'Steel Frames', model: 'Eiffel Tower', cost: 1000, culture: 6, happy: 1 },
  { era: 5, name: 'Grand Gallery', teach: 'Collections', model: 'Louvre', cost: 1000, culture: 6 },
  { era: 5, name: 'Clock Tower', teach: 'Public Finance', model: 'Big Ben', cost: 1000, gold: 6, goldPct: 15 },
  { era: 6, name: 'Harbor Redeemer', teach: 'Monumental Casting', model: 'Cristo Redentor', cost: 1250, culture: 4, zeal: 60 },
  { era: 7, name: 'Shell Opera', teach: 'Modern Acoustics', model: 'Sydney Opera House', cost: 1600, culture: 4, zeal: 80 },
  { era: 7, name: 'Star Mirror', teach: 'Orbital Optics', model: 'Hubble Space Telescope', cost: 1600, sciPct: 25, eureka: 7, eurekas: 2 },
  { era: 8, name: 'Sky Spire', teach: 'Tall Structures', model: 'CN Tower', cost: 1600, food: 4, happy: 5 },
];

export const applyCivWonders = (c0: Content): Content => applyWonderSet(c0, { list: CIV_WONDERS, settler: CIV_SETTLER, prefix: 'cwn' });

export function applyWonderSet(c0: Content, set: WonderSetSpec): Content {
  const CIV_WONDERS = set.list;
  const scale = (c0.units[c0.settler]?.cost ?? 14) / set.settler;
  const nodeIn = (c: Content, bid: string) => Object.values(c.knowledge).find(k => !k.tree && k.unlocks.building === bid);
  const slots = Object.values(c0.buildings).filter(b => b.wonder && !b.natural && nodeIn(c0, b.id))
    .sort((a, b) => a.tier - b.tier || a.id.localeCompare(b.id, undefined, { numeric: true }));
  const depth = Math.max(1, c0.tree?.depth ?? Math.max(1, ...Object.values(c0.knowledge).filter(k => !k.tree).map(k => k.tier)));
  const tierOf = (s: CivWonderSpec) => depth === 1 ? 1 : 1 + Math.round((s.era - 1) * (depth - 1) / 7);
  const free = [...slots];
  const assigned = new Map<string, CivWonderSpec>();
  const rest: CivWonderSpec[] = [];
  for (const spec of CIV_WONDERS) {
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
  const c = rewriteNames(c0, ren);
  for (const b of free) {
    const k = nodeIn(c, b.id);
    if (k) { k.kind = 'bonus'; k.unlocks = { effects: [] }; k.text = 'A step on the way: it opens later discoveries.'; }
    delete c.buildings[b.id];
  }
  const fx = (id: string, e: Omit<Effect, 'id' | 'conditions' | 'chance' | 'cost' | 'name'>): string => {
    if (!c.effects[id]) c.effects[id] = { id, conditions: [], chance: 1, cost: 2, name: 'Wonder', ...e } as Effect;
    return id;
  };
  const build = (id: string, spec: CivWonderSpec, tier: number, glyph: number): BuildingDef => {
    const effects: string[] = [];
    if (spec.food) effects.push(fx(`cwf${spec.food}`, { trigger: 'passive', target: 'self', action: { kind: 'grow', amount: spec.food }, text: `+${spec.food} Food for this city's growth each turn.` }));
    if (spec.culture) effects.push(fx(`cwc${spec.culture}`, { trigger: 'passive', target: 'self', action: { kind: 'culture', amount: spec.culture }, text: `+${spec.culture} culture each turn.` }));
    if (spec.gold) effects.push(fx(`cwg${spec.gold}`, { trigger: 'passive', target: 'self', action: { kind: 'coin', amount: spec.gold }, text: `+${spec.gold} gold each turn in it.` }));
    if (spec.eureka) for (let i = 0; i < (spec.eurekas ?? 1); i++) effects.push(fx(`cwe${spec.eureka}_${i}`, { trigger: 'buildingBuilt', target: 'owner', action: { kind: 'eureka', tier: spec.eureka }, text: `When built: a free discovery: your current research step is learned at once if it is tier ${spec.eureka} or lower (otherwise it gains a tier-${spec.eureka} step's worth).` }));
    if (spec.housing) effects.push(fx(`cwh${spec.housing}`, { trigger: 'passive', target: 'self', action: { kind: 'shelter', amount: spec.housing }, text: `This city houses ${spec.housing} more citizens.` }));
    if (spec.amenity) effects.push(fx(`cwa${spec.amenity}`, { trigger: 'passive', target: 'self', action: { kind: 'delight', amount: spec.amenity }, text: `+${spec.amenity} ${spec.amenity > 1 ? 'amenities' : 'amenity'} in this city.` }));
    if (spec.zeal) effects.push(fx(`cwz${spec.zeal}`, { trigger: 'buildingBuilt', target: 'owner', action: { kind: 'zeal', amount: spec.zeal }, text: `When built: you gain ${spec.zeal} culture at once (toward a policy).` }));
    const civ: CivBuildingFacts = {};
    for (const key of ['prod', 'prodPct', 'sci', 'sciPerPop', 'sciPct', 'goldPct', 'faith', 'happy', 'defense', 'keep'] as const) if (spec[key]) civ[key] = spec[key];
    return {
      id, name: spec.name, cost: Math.max(10, Math.round(spec.cost * scale)), resources: {}, produces: {}, ponderPower: 0, effects, tier, glyph, wonder: true,
      ...(spec.coastal ? { coastal: true } : {}), ...(spec.site ? { site: spec.site } : {}), civ,
    };
  };
  for (const [bid, spec] of assigned) c.buildings[bid] = build(bid, spec, nodeIn(c, bid)!.tier, c.buildings[bid].glyph);
  const leads = (t: number) => Object.values(c.knowledge).filter(k => !k.tree && !k.partOf && k.tier === t);
  let n = 0;
  for (const spec of rest) {
    const t = tierOf(spec);
    const pool = leads(t).length ? leads(t) : Object.values(c.knowledge).filter(k => !k.tree && !k.partOf).sort((a, b) => Math.abs(a.tier - t) - Math.abs(b.tier - t));
    const lead: KnowledgeDef | undefined = [...pool].sort((a, b) => (a.bundle?.length ?? 0) - (b.bundle?.length ?? 0) || a.id.localeCompare(b.id, undefined, { numeric: true }))[0];
    if (!lead) continue;
    const id = `${set.prefix}${n}`, kid = `k${set.prefix}${n++}`;
    c.buildings[id] = build(id, spec, lead.tier, spec.cost * 13 + spec.era);
    const name = used.has(spec.teach) ? `${spec.name} Works` : spec.teach;
    used.add(name);
    c.knowledge[kid] = { id: kid, name, tier: lead.tier, kind: 'building', unlocks: { building: id }, related: [lead.id], sources: [...lead.sources], text: `Lets one city in the world raise the ${spec.name}.`, partOf: lead.id };
    lead.bundle = [...(lead.bundle ?? []), kid];
  }
  return c;
}
