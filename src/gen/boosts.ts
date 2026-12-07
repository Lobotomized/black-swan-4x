// Eurekas and Inspirations (option boosts), as in Civilization VI: every discovery of the trees in play gets a feat;
// a realm that does it researches that discovery 40% cheaper. Techs of the Civ 6 tree take their own Eureka (the
// nearest feat our game has), the rest a feat rolled for their era from the match seed.
import type { BoostFeat, BoostKind, Content, Mechanics } from '../core/types';

const F = (kind: BoostKind, n = 1): BoostFeat => ({ kind, n });
/** Civ 6's Eurekas, by tech, as the nearest feat in our game (none: Pottery, Animal Husbandry, Mining, the Future era). */
export const CIV6_EUREKAS: Record<string, BoostFeat> = {
  Sailing: F('coastal'), // found a city on the coast
  Astrology: F('explore', 60), // find a natural wonder
  Irrigation: F('works'), // farm a resource
  Writing: F('met'), // meet another civilization
  Archery: F('army', 3), // kill a unit with a slinger
  Masonry: F('works'), // build a quarry
  'Bronze Working': F('army', 4), // kill 3 barbarians
  'The Wheel': F('works', 2), // mine a resource
  'Celestial Navigation': F('coastal', 2), // improve 2 sea resources
  Currency: F('route'), // make a trade route
  'Horseback Riding': F('works', 2), // build a pasture
  'Iron Working': F('works', 3), // build an iron mine
  Shipbuilding: F('coastal', 2), // own 2 galleys
  Mathematics: F('district', 3), // build 3 specialty districts
  Construction: F('buildings', 3), // build a water mill
  Engineering: F('buildings', 3), // build ancient walls
  'Military Tactics': F('army', 5), // kill a unit with a spearman
  Apprenticeship: F('works', 4), // build 3 mines
  Machinery: F('army', 5), // own 3 archers
  Buttress: F('wonder'), // build a wonder
  Education: F('buildings', 6), // earn a great scientist
  Stirrups: F('known', 6), // adopt Feudalism
  'Military Engineering': F('district', 2), // build an aqueduct
  Castles: F('government'), // a government with 6 slots
  Cartography: F('coastal', 3), // build 2 harbors
  'Mass Production': F('works', 6), // build a lumber mill
  Banking: F('known', 10), // adopt Guilds
  Gunpowder: F('buildings', 8), // build an armory
  Printing: F('cities', 5), // build 2 aqueducts
  'Square Rigging': F('army', 8), // kill a unit with a musketman
  Astronomy: F('buildings', 10), // a university next to a mountain
  'Metal Casting': F('district', 5), // build 2 encampments
  'Siege Tactics': F('army', 10), // own 2 corps
  Industrialization: F('buildings', 12), // build 3 workshops
  'Scientific Theory': F('known', 14), // adopt The Enlightenment
  Ballistics: F('works', 8), // own 2 forts
  'Military Science': F('army', 12), // kill a unit with a knight
  'Steam Power': F('buildings', 14), // build 2 shipyards
  Sanitation: F('size', 10), // build 2 neighborhoods
  Economics: F('gold', 300), // build 2 banks
  Rifling: F('works', 10), // build a niter mine
  Flight: F('wonder', 3), // build an industrial-era wonder
  'Replaceable Parts': F('army', 14), // own 3 musketmen
  Steel: F('works', 12), // build a coal mine
  Refining: F('buildings', 18), // build 2 coal power plants
  Electricity: F('army', 14), // own 3 privateers
  Radio: F('cities', 8), // build a national park
  Chemistry: F('known', 20), // complete a research agreement
  Combustion: F('wonder', 4), // extract an artifact
  'Advanced Ballistics': F('buildings', 22), // build 2 power plants
  'Advanced Flight': F('army', 18), // build 3 biplanes
  Rocketry: F('buildings', 24), // a great scientist
  'Combined Arms': F('cities', 10), // build an airstrip
  Plastics: F('works', 14), // build an oil well
  Computers: F('government'), // a government with 8 slots
  'Nuclear Fission': F('buildings', 26), // a great scientist
  'Synthetic Materials': F('district', 10), // build 2 aerodromes
  Telecommunications: F('buildings', 30), // build 2 broadcast centers
  Satellites: F('buildings', 32), // a great scientist
  'Guidance Systems': F('army', 22), // kill a fighter
  Lasers: F('buildings', 34), // a great scientist
  Composites: F('army', 24), // own 3 tanks
  'Stealth Technology': F('buildings', 36), // a great scientist
  Robotics: F('buildings', 38), // a great scientist
  Nanotechnology: F('works', 16), // build an aluminum mine
  'Nuclear Fusion': F('buildings', 40), // a great scientist
};

/** Is a kind of feat possible in a match with these options? */
export function featPossible(kind: BoostKind, m: Partial<Mechanics>): boolean {
  switch (kind) {
    case 'size': return !!m.population;
    case 'works': return !!m.works;
    case 'wonder': return !!m.wonders;
    case 'met': return !!(m.peace || m.trade || m.lore);
    case 'district': return !!m.districts && !!m.population;
    case 'gold': return !!m.gold;
    case 'known': return !!m.cultureTree;
    case 'government': return !!m.governments;
    case 'pantheon': return !!m.religion;
    case 'route': return !!m.tradeRoutes;
    default: return true;
  }
}
/** A feat the match can't have becomes the nearest one it can. */
function settle(f: BoostFeat, m: Partial<Mechanics>, tier: number): BoostFeat {
  if (featPossible(f.kind, m)) return f;
  if (f.kind === 'size') return F('cities', Math.max(2, Math.ceil(f.n / 2)));
  if (f.kind === 'met') return F('explore', 40);
  return F('buildings', Math.max(f.n, 2 * tier));
}
/** A feat for a discovery of this era (tier), rolled from h. */
function rolled(h: number, tier: number, m: Partial<Mechanics>): BoostFeat {
  const kinds: BoostKind[] = ['cities', 'coastal', 'size', 'works', 'buildings', 'wonder', 'army', 'explore', 'met', 'district', 'gold', 'known', 'pantheon', 'route'];
  const ok = kinds.filter(k => featPossible(k, m));
  const kind = ok[h % ok.length];
  const n = { cities: 1 + tier, coastal: Math.ceil(tier / 2), size: 2 + 2 * tier, works: 2 * tier, buildings: 2 * tier, wonder: Math.ceil(tier / 3), army: 2 + 2 * tier, explore: 40 * tier,
    met: Math.min(3, Math.ceil(tier / 2)), district: tier, gold: 50 * tier, known: 2 * tier, government: 1, pantheon: 1, route: Math.ceil(tier / 2) }[kind];
  return F(kind, n);
}
const hash = (s: string, seed: number) => { let h = (seed ^ 0x9e3779b9) >>> 0; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 2654435761) >>> 0; return (h ^ (h >>> 15)) >>> 0; };

/** Eurekas and Inspirations: gives every discovery that is researched on its own (not a bundled one) its feat. */
export function applyBoosts(c: Content, m: Partial<Mechanics>, seed: number): Content {
  const knowledge = { ...c.knowledge };
  for (const k of Object.values(knowledge)) {
    if (k.partOf || k.tree === 'magic') continue;
    const civ6 = k.id.startsWith('c6t') && k.model ? CIV6_EUREKAS[k.model] : undefined;
    if (k.id.startsWith('c6t') && !civ6) continue; // Civ 6 techs without a Eureka have none here either
    const f = civ6 ?? rolled(hash(k.id, seed), k.tier, m);
    knowledge[k.id] = { ...k, boost: settle(f, m, k.tier) };
  }
  return { ...c, knowledge };
}
