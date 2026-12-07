// Civ 6 buildings (option civ6Buildings): the cities' buildings (not wonders) become a fixed set in the shape of
// Civilization VI's, under names of our own: by era, each with that game's numbers (science, production, gold,
// culture, faith, Food, housing, amenities, defence) and costing its share of a Settler (80). With Districts on,
// each stands in its district (a Library needs a Scholars' Quarter); the city-centre ones need none.
import type { Content } from '../core/types';
import { type CivBuildingSpec, applyBuildingSet } from './civbuildings';

export const CIV6_BUILDINGS: CivBuildingSpec[] = [
  // the city centre
  { era: 1, name: 'Monument', teach: 'Memorial Stones', cost: 60, culture: 2 },
  { era: 1, name: 'Granary', teach: 'Grain Stores', cost: 65, food: 1, housing: 2 },
  { era: 1, name: 'Water Mill', teach: 'Mill Wheels', cost: 80, food: 1, prod: 1 },
  { era: 1, name: 'Ancient Walls', teach: 'Wall Building', cost: 80, defense: 3 },
  { era: 3, name: 'Medieval Walls', teach: 'Curtain Walls', cost: 225, defense: 5 },
  { era: 4, name: 'Renaissance Walls', teach: 'Star Forts', cost: 305, defense: 7 },
  { era: 6, name: 'Sewer', teach: 'Sewers', cost: 200, housing: 2 },
  // Scholars' Quarter (Campus)
  { era: 1, name: 'Library', teach: 'Scrolls', cost: 90, sci: 2, district: 'campus' },
  { era: 3, name: 'University', teach: 'Universities', cost: 250, sci: 4, housing: 1, district: 'campus' },
  { era: 7, name: 'Research Lab', teach: 'Laboratories', cost: 580, sci: 5, district: 'campus' },
  // Sacred Grove (Holy Site)
  { era: 1, name: 'Shrine', teach: 'Shrines', cost: 70, faith: 2, district: 'holySite' },
  { era: 2, name: 'Temple', teach: 'Temples', cost: 120, faith: 4, district: 'holySite' },
  // Garrison Grounds (Encampment)
  { era: 1, name: 'Barracks', teach: 'Drill Yards', cost: 90, prod: 1, housing: 1, district: 'encampment' },
  { era: 3, name: 'Armory', teach: 'Armories', cost: 195, prod: 1, district: 'encampment' },
  { era: 5, name: 'Military Academy', teach: 'Staff Schools', cost: 390, prod: 2, housing: 1, district: 'encampment' },
  // Market Quarter (Commercial Hub)
  { era: 2, name: 'Market', teach: 'Marketplaces', cost: 120, gold: 3, district: 'commercialHub' },
  { era: 4, name: 'Bank', teach: 'Counting Houses', cost: 290, gold: 5, district: 'commercialHub' },
  { era: 6, name: 'Stock Exchange', teach: 'Exchanges', cost: 330, gold: 7, district: 'commercialHub' },
  // Docks (Harbor)
  { era: 2, name: 'Lighthouse', teach: 'Lighthouses', cost: 120, food: 1, gold: 1, housing: 1, coastal: true, district: 'harbor' },
  { era: 4, name: 'Shipyard', teach: 'Slipways', cost: 290, prod: 2, coastal: true, district: 'harbor' },
  { era: 5, name: 'Seaport', teach: 'Deep Ports', cost: 330, food: 2, gold: 2, housing: 1, coastal: true, district: 'harbor' },
  // Arts Quarter (Theater Square)
  { era: 2, name: 'Amphitheater', teach: 'Theaters', cost: 150, culture: 2, district: 'theater' },
  { era: 5, name: 'Art Museum', teach: 'Galleries', cost: 290, culture: 2, district: 'theater' },
  { era: 6, name: 'Broadcast Center', teach: 'Broadcasting', cost: 440, culture: 4, district: 'theater' },
  // Works Quarter (Industrial Zone)
  { era: 3, name: 'Workshop', teach: 'Workshops', cost: 195, prod: 3, district: 'industrialZone' },
  { era: 5, name: 'Factory', teach: 'Factories', cost: 390, prod: 3, district: 'industrialZone' },
  { era: 6, name: 'Power Plant', teach: 'Power Stations', cost: 480, prod: 4, district: 'industrialZone' },
  // Pleasure Grounds (Entertainment Complex)
  { era: 2, name: 'Arena', teach: 'Arenas', cost: 150, amenity: 1, district: 'entertainment' },
  { era: 5, name: 'Zoo', teach: 'Menageries', cost: 445, amenity: 1, district: 'entertainment' },
  { era: 6, name: 'Stadium', teach: 'Stadiums', cost: 660, amenity: 2, district: 'entertainment' },
];

export const applyCiv6Buildings = (c0: Content): Content => applyBuildingSet(c0, { list: CIV6_BUILDINGS, settler: 80, prefix: 'c6b' });
