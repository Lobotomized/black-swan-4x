// Civ 5 tile improvements: a pass over generated content that replaces the works with Civilization V's basic
// improvements. Each one adds to the yield of the tile it stands on, for the citizen who works it (as in Civ 5),
// instead of to the whole city: Farm +1 Food, Mine +1 production, Lumber Mill +1 production, Trading Post +1 gold,
// and a Fort that steadies the units on and beside it. Each takes a work discovery of its era (the rest come bundled
// with one), and work discoveries left over teach nothing of their own.
import type { Content, KnowledgeDef, Terrain, WorkDef } from '../core/types';
import { rewriteNames } from './themes';

export interface CivWorkSpec {
  name: string; teach: string; era: number; cost: number; terrains: Terrain[];
  food?: number; prod?: number; gold?: number; fortify?: number;
}
export const CIV_WORKS: CivWorkSpec[] = [
  { era: 1, name: 'Farm', teach: 'Agriculture', cost: 13, terrains: ['plains', 'desert'], food: 1 },
  { era: 1, name: 'Mine', teach: 'Mining', cost: 13, terrains: ['hills'], prod: 1 },
  { era: 1, name: 'Trading Post', teach: 'Trapping', cost: 13, terrains: ['plains', 'forest', 'desert', 'hills'], gold: 1 },
  { era: 2, name: 'Lumber Mill', teach: 'Construction', cost: 18, terrains: ['forest'], prod: 1 },
  { era: 3, name: 'Fort', teach: 'Engineering', cost: 18, terrains: ['plains', 'hills', 'forest', 'desert'], fortify: 2 },
];

export function applyCivWorks(c0: Content): Content {
  if (!c0.works) return c0;
  const nodeIn = (c: Content, wid: string) => Object.values(c.knowledge).find(k => !k.tree && k.unlocks.work === wid);
  const slots = Object.values(c0.works).filter(w => nodeIn(c0, w.id)).sort((a, b) => a.tier - b.tier || a.id.localeCompare(b.id, undefined, { numeric: true }));
  const depth = Math.max(1, c0.tree?.depth ?? Math.max(1, ...Object.values(c0.knowledge).filter(k => !k.tree).map(k => k.tier)));
  const tierOf = (s: CivWorkSpec) => depth === 1 ? 1 : 1 + Math.round((s.era - 1) * (depth - 1) / 7);
  const free = [...slots];
  const assigned = new Map<string, CivWorkSpec>();
  const rest: CivWorkSpec[] = [];
  for (const spec of CIV_WORKS) {
    const i = free.findIndex(w => w.tier === tierOf(spec));
    if (i >= 0) { assigned.set(free[i].id, spec); free.splice(i, 1); } else rest.push(spec);
  }
  const ren = new Map<string, string>();
  const used = new Set(Object.values(c0.knowledge).map(k => k.name));
  for (const [wid, spec] of assigned) {
    if (c0.works[wid].name !== spec.name) ren.set(c0.works[wid].name, spec.name);
    const k = nodeIn(c0, wid)!;
    if (k.name !== c0.works[wid].name && !used.has(spec.teach)) { ren.set(k.name, spec.teach); used.add(spec.teach); }
  }
  // works left over (and their discoveries) go
  const c = rewriteNames(c0, ren);
  const works = c.works!;
  for (const w of free) {
    const k = nodeIn(c, w.id);
    if (k) { k.kind = 'bonus'; k.unlocks = { effects: [] }; k.text = 'A step on the way: it opens later discoveries.'; }
    delete works[w.id];
  }
  const build = (id: string, spec: CivWorkSpec, tier: number, glyph: number): WorkDef => {
    const gives = [spec.food ? `+${spec.food} Food` : '', spec.prod ? `+${spec.prod} production` : '', spec.gold ? `+${spec.gold} gold` : ''].filter(Boolean).join(', ');
    return {
      id, name: spec.name, tier, cost: spec.cost, resources: {}, terrains: spec.terrains, glyph,
      action: spec.fortify ? { kind: 'fortify', amount: spec.fortify } : { kind: 'industry', amount: 0 },
      text: spec.fortify ? `Your units on it or next to it roll ${spec.fortify} higher when defending.` : `${gives} on its tile, for the citizen who works it.`,
      ...(spec.fortify ? {} : { civ: { food: spec.food, prod: spec.prod, gold: spec.gold } }),
    };
  };
  for (const [wid, spec] of assigned) works[wid] = build(wid, spec, nodeIn(c, wid)!.tier, works[wid].glyph);
  const leads = (t: number) => Object.values(c.knowledge).filter(k => !k.tree && !k.partOf && k.tier === t);
  let n = 0;
  for (const spec of rest) {
    const t = tierOf(spec);
    const pool = leads(t).length ? leads(t) : Object.values(c.knowledge).filter(k => !k.tree && !k.partOf).sort((a, b) => Math.abs(a.tier - t) - Math.abs(b.tier - t));
    const lead: KnowledgeDef | undefined = [...pool].sort((a, b) => (a.bundle?.length ?? 0) - (b.bundle?.length ?? 0) || a.id.localeCompare(b.id, undefined, { numeric: true }))[0];
    if (!lead) continue;
    const id = `cw${n}`, kid = `kcw${n++}`;
    works[id] = build(id, spec, lead.tier, spec.cost * 37 + spec.era);
    const name = used.has(spec.teach) ? `${spec.name} Craft` : spec.teach;
    used.add(name);
    c.knowledge[kid] = { id: kid, name, tier: lead.tier, kind: 'work', unlocks: { work: id }, related: [lead.id], sources: [...lead.sources], text: `Lets you raise ${spec.name === 'Fort' ? 'Forts' : `${spec.name}s`}.`, partOf: lead.id };
    lead.bundle = [...(lead.bundle ?? []), kid];
  }
  return c;
}
