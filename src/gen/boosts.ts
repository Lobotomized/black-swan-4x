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

/** Civ 6's Inspirations, by civic, as the nearest feat in our game (none: Code of Laws, Ideology, the Future era). */
export const CIV6_INSPIRATIONS: Record<string, BoostFeat> = {
  Craftsmanship: F('works', 3), // improve 3 tiles
  'Foreign Trade': F('explore', 80), // find a second continent
  'Military Tradition': F('army', 3), // clear a barbarian outpost
  'State Workforce': F('district'), // build any district
  'Early Empire': F('size', 6), // grow to 6 citizens
  Mysticism: F('pantheon'), // found a pantheon
  'Games and Recreation': F('known', 12), // research Construction
  'Political Philosophy': F('met', 2), // meet 3 city-states
  'Drama and Poetry': F('wonder'), // build a wonder
  'Military Training': F('district', 2), // build an encampment
  'Defensive Tactics': F('army', 5), // be declared war on
  'Recorded History': F('district', 3), // build 2 campuses
  Theology: F('pantheon'), // found a religion
  'Naval Tradition': F('coastal', 2), // kill a unit with a quadrireme
  Feudalism: F('works', 6), // build 6 farms
  'Civil Service': F('size', 10), // grow a city to 10
  Mercenaries: F('army', 8), // 8 land combat units
  'Medieval Faires': F('route', 4), // 4 trade routes
  Guilds: F('buildings', 8), // build 2 markets
  'Divine Right': F('buildings', 9), // build 2 temples
  Exploration: F('coastal', 3), // build 2 caravels
  Humanism: F('buildings', 10), // earn a great artist
  'Diplomatic Service': F('met', 3), // an alliance
  'Reformed Church': F('cities', 6), // 6 cities following your religion
  Mercantilism: F('gold', 200), // earn a great merchant
  'The Enlightenment': F('buildings', 12), // earn 3 great people
  Colonialism: F('known', 30), // research Astronomy
  'Civil Engineering': F('district', 7), // 7 specialty districts
  Nationalism: F('army', 12), // declare war with a casus belli
  'Opera and Ballet': F('buildings', 14), // build an art museum
  'Natural History': F('buildings', 15), // build an archaeological museum
  Urbanization: F('size', 15), // grow a city to 15
  'Scorched Earth': F('army', 14), // build 2 field cannons
  Conservation: F('district', 8), // a neighborhood of breathtaking appeal
  'Mass Media': F('known', 48), // research Radio
  Mobilization: F('army', 16), // own 3 corps
  Capitalism: F('gold', 500), // build 2 stock exchanges
  'Nuclear Program': F('buildings', 20), // build a research lab
  Suffrage: F('buildings', 22), // build 4 sewers
  Totalitarianism: F('buildings', 22), // build 3 military academies
  'Class Struggle': F('buildings', 22), // build 3 factories
  'Cultural Heritage': F('wonder', 4), // a themed museum
  'Cold War': F('known', 56), // research Nuclear Fission
  'Professional Sports': F('district', 10), // build 2 entertainment complexes
  'Rapid Deployment': F('cities', 10), // an aerodrome on a foreign continent
  'Space Race': F('buildings', 26), // build a spaceport
  Environmentalism: F('works', 14), // build 2 solar farms
  Globalization: F('cities', 12), // build 2 airports
  'Social Media': F('known', 62), // research Telecommunications
  'Near Future Governance': F('government'), // a government with 8 slots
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
export function applyBoosts(c: Content, m: Partial<Mechanics>, seed: number, trees: ReadonlySet<string> = new Set(['knowledge', 'culture'])): Content {
  const knowledge = { ...c.knowledge };
  for (const k of Object.values(knowledge)) {
    if (k.partOf || !trees.has(k.tree ?? 'knowledge')) continue; // only the trees with Eurekas (Knowledge and Culture, or as the start menu set them)
    const fixed = k.id.startsWith('c6t') ? CIV6_EUREKAS : k.id.startsWith('c6c') ? CIV6_INSPIRATIONS : undefined;
    const civ6 = fixed && k.model ? fixed[k.model] : undefined;
    if (fixed && !civ6) continue; // Civ 6 techs and civics without a boost have none here either
    const f = civ6 ?? rolled(hash(k.id, seed), k.tier, m);
    knowledge[k.id] = { ...k, boost: settle(f, m, k.tier) };
  }
  return { ...c, knowledge };
}
