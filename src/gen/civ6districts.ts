// Districts (option districts): Civ 6's specialty districts, under names of our own, added to the match's content.
// Each comes with a discovery: the Civ 6 tech (or civic) it comes with when that tree is in play, else the
// discovery that brings its first building, else a discovery of its era.
import type { Content, DistrictDef } from '../core/types';

export interface DistrictSpec extends Omit<DistrictDef, 'cost' | 'tier' | 'id'> {
  id: string;
  era: number;
  /** the Civ 6 tech or civic that brings it */
  tech?: string; civic?: string;
}

/** Civ 6's base district cost (Gathering Storm, standard speed), as a share of a Settler's 80 */
export const DISTRICT_COST = 54;

export const CIV6_DISTRICTS: DistrictSpec[] = [
  { id: 'campus', name: 'Scholars\' Quarter', model: 'Campus', era: 1, tech: 'Writing', gives: 'ponder', adj: [{ near: 'mountains', per: 1, amount: 1 }, { near: 'jungle', per: 2, amount: 1 }, { near: 'district', per: 2, amount: 1 }], text: 'Science: +1 for each mountain beside it, +1 for every 2 jungles or other districts.' },
  { id: 'holySite', name: 'Sacred Grove', model: 'Holy Site', era: 1, tech: 'Astrology', gives: 'faith', adj: [{ near: 'naturalWonder', per: 1, amount: 2 }, { near: 'mountains', per: 1, amount: 1 }, { near: 'forest', per: 2, amount: 1 }, { near: 'district', per: 2, amount: 1 }], text: 'Faith: +2 for a natural wonder beside it, +1 for each mountain, +1 for every 2 forests or other districts.' },
  { id: 'encampment', name: 'Garrison Grounds', model: 'Encampment', era: 1, tech: 'Bronze Working', gives: 'none', adj: [], text: 'Holds the barracks and armouries. It may not stand next to the city centre.' },
  { id: 'commercialHub', name: 'Market Quarter', model: 'Commercial Hub', era: 2, tech: 'Currency', gives: 'gold', adj: [{ near: 'water', per: 1, amount: 2 }, { near: 'district:harbor', per: 1, amount: 2 }, { near: 'district', per: 2, amount: 1 }], text: 'Gold: +2 by the water (Civ 6: a river), +2 next to Docks, +1 for every 2 other districts.' },
  { id: 'harbor', name: 'Docks', model: 'Harbor', era: 2, tech: 'Celestial Navigation', gives: 'gold', water: true, adj: [{ near: 'city', per: 1, amount: 2 }, { near: 'deposit', per: 1, amount: 1 }, { near: 'district', per: 2, amount: 1 }], text: 'On the coast. Gold: +2 next to the city centre, +1 for each resource beside it, +1 for every 2 other districts.' },
  { id: 'theater', name: 'Arts Quarter', model: 'Theater Square', era: 2, civic: 'Drama and Poetry', gives: 'culture', adj: [{ near: 'wonder', per: 1, amount: 2 }, { near: 'district', per: 2, amount: 1 }], text: 'Culture: +2 for each wonder beside it, +1 for every 2 other districts.' },
  { id: 'entertainment', name: 'Pleasure Grounds', model: 'Entertainment Complex', era: 2, civic: 'Games and Recreation', gives: 'none', amenity: 1, adj: [], text: '+1 amenity in its city.' },
  { id: 'aqueduct', name: 'Water Channel', model: 'Aqueduct', era: 2, tech: 'Engineering', gives: 'none', housing: 4, free: true, adj: [], text: '+4 housing in its city (Civ 6: +6 without fresh water, +2 with it). It must stand next to the city centre, and does not count against the cap.' },
  { id: 'industrialZone', name: 'Works Quarter', model: 'Industrial Zone', era: 3, tech: 'Apprenticeship', gives: 'production', adj: [{ near: 'work', per: 1, amount: 1 }, { near: 'district', per: 2, amount: 1 }], text: 'Production: +1 for each work beside it (a mine, a quarry), +1 for every 2 other districts.' },
  { id: 'govPlaza', name: 'Seat of Government', model: 'Government Plaza', era: 2, civic: 'State Workforce', gives: 'none', realmOnce: true, adj: [], text: 'One in the realm: +1 to the adjacency of every district beside it.' },
  { id: 'neighborhood', name: 'Residential Ward', model: 'Neighborhood', era: 5, civic: 'Urbanization', gives: 'none', housing: 4, free: true, adj: [], text: '+4 housing in its city (Civ 6: 2 to 6 by the appeal of its land). It does not count against the cap.' },
];

/** The districts, added to the content; each one's discovery is marked. */
export function applyDistricts(c0: Content): Content {
  const scale = (c0.units[c0.settler]?.cost ?? 14) / 80;
  const c: Content = { ...c0, knowledge: { ...c0.knowledge }, buildings: { ...c0.buildings }, districts: {} };
  // generated buildings go to a district by what they do (the rest stand in the city centre)
  for (const b of Object.values(c.buildings)) {
    if (b.district || b.wonder || b.natural) continue;
    const kinds = b.effects.map(e => c.effects[e]?.action.kind);
    const d = b.coastal ? 'harbor' : b.ponderPower > 0 ? 'campus' : kinds.includes('culture') ? 'theater' : kinds.includes('coin') ? 'commercialHub'
      : kinds.includes('delight') ? 'entertainment' : kinds.includes('amplify') || kinds.includes('industry') || Object.keys(b.produces).length ? 'industrialZone' : undefined;
    if (d) c.buildings[b.id] = { ...b, district: d };
  }
  const main = Object.values(c.knowledge).filter(k => !k.tree && !k.partOf);
  const depth = Math.max(1, c0.tree?.depth ?? Math.max(1, ...main.map(k => k.tier)));
  const tierOf = (era: number) => depth === 1 ? 1 : 1 + Math.round((era - 1) * (depth - 1) / 7);
  const lead = (id: string) => c.knowledge[id]?.partOf ?? id;
  for (const spec of CIV6_DISTRICTS) {
    const { era, tech, civic, ...rest } = spec;
    // its discovery: the Civ 6 tech (or civic) by its model's name, the one with its first building, or one of its era
    const byModel = Object.values(c.knowledge).find(k => !k.partOf && ((tech && k.model === tech && !k.tree) || (civic && k.model === civic && k.tree === 'culture')));
    const firstB = Object.values(c.buildings).filter(b => b.district === spec.id).sort((a, b) => a.tier - b.tier || a.id.localeCompare(b.id))[0];
    const byB = firstB ? Object.values(c.knowledge).find(k => !k.tree && k.unlocks.building === firstB.id) : undefined;
    const t = tierOf(era);
    const byEra = main.filter(k => k.tier === t).sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))[0] ?? main[0];
    const k = byModel ?? (byB ? c.knowledge[lead(byB.id)] : undefined) ?? byEra;
    if (!k) continue;
    c.districts![spec.id] = { ...rest, id: spec.id, tier: k.tier, cost: Math.max(3, Math.round(DISTRICT_COST * scale)) };
    if (k.unlocks.district) {
      // one district a discovery: a second one rides along as a bundled part
      const kid = `kd_${spec.id}`;
      c.knowledge[kid] = { id: kid, name: spec.name, tier: k.tier, kind: 'bonus', unlocks: { effects: [], district: spec.id }, related: [k.id], sources: [...k.sources], text: `Lets your cities build the ${spec.name} district.`, partOf: k.id };
      c.knowledge[k.id] = { ...k, bundle: [...(k.bundle ?? []), kid] };
    } else c.knowledge[k.id] = { ...k, unlocks: { ...k.unlocks, district: spec.id } };
  }
  return c;
}
