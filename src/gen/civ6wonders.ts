// Civ 6 wonders (option civ6Wonders): the world wonders become a fixed set in the shape of Civilization VI's, under
// names of our own: by era, each in the role its Civ 6 model plays, costing its share of a Settler (80), and each
// with the tile it needs (used when Wonders on tiles is on): a kind of land, and what must lie next to it.
import type { Content } from '../core/types';
import { type CivWonderSpec, applyWonderSet } from './civwonders';

export const CIV6_WONDERS: CivWonderSpec[] = [
  { era: 1, name: 'Sun Stones', teach: 'Stone Rings', model: 'Stonehenge', cost: 180, faith: 2, site: { terrains: ['plains', 'desert'], near: ['hills', 'mountains'], text: 'flat land next to stone (hills or mountains)' } },
  { era: 1, name: 'Terraced Gardens', teach: 'Terrace Farming', model: 'Hanging Gardens', cost: 180, food: 3, housing: 2, site: { terrains: ['plains'], near: ['water'], text: 'flat land by the water' } },
  { era: 1, name: 'Great Tombs', teach: 'Tomb Building', model: 'Pyramids', cost: 220, prod: 2, site: { terrains: ['desert'], text: 'desert' } },
  { era: 1, name: 'Huntress Shrine', teach: 'Hunting Rites', model: 'Temple of Artemis', cost: 180, food: 2, housing: 3, amenity: 1, site: { near: ['forest'], text: 'next to a forest (Civ 6: a camp)' } },
  { era: 1, name: 'Stepped Tower', teach: 'Ziggurats', model: 'Etemenanki', cost: 220, sci: 2, prod: 1, site: { terrains: ['plains'], near: ['water'], text: 'marsh or flood plains (here: flat land by the water)' } },
  { era: 2, name: 'Harbor Titan', teach: 'Giant Casting', model: 'Colossus', cost: 400, gold: 3, coastal: true, site: { near: ['water'], text: 'on the coast' } },
  { era: 2, name: 'Beacon Tower', teach: 'Beacons', model: 'Great Lighthouse', cost: 290, gold: 3, coastal: true, site: { near: ['water', 'district:harbor'], text: 'on the coast, next to Docks' } },
  { era: 2, name: 'Rose City', teach: 'Rock Carving', model: 'Petra', cost: 400, food: 2, gold: 2, prod: 1, site: { terrains: ['desert'], text: 'desert' } },
  { era: 2, name: 'Clay Legion', teach: 'Clay Soldiers', model: 'Terracotta Army', cost: 400, defense: 4, site: { terrains: ['plains'], near: ['district:encampment'], text: 'flat land next to Garrison Grounds' } },
  { era: 2, name: 'Desert Shrine', teach: 'Sand Temples', model: 'Jebel Barkal', cost: 400, faith: 4, site: { terrains: ['hills'], near: ['desert'], text: 'hills by the desert' } },
  { era: 3, name: 'Red Fortress', teach: 'Fort Palaces', model: 'Alhambra', cost: 710, amenity: 2, defense: 3, site: { terrains: ['hills'], near: ['district:encampment'], text: 'hills next to Garrison Grounds' } },
  { era: 3, name: 'Holy Dome', teach: 'Domes', model: 'Hagia Sophia', cost: 710, faith: 4, site: { terrains: ['plains'], near: ['district:holySite'], text: 'flat land next to a Sacred Grove' } },
  { era: 3, name: 'Lake Temple', teach: 'Lake Rites', model: 'Huey Teocalli', cost: 710, food: 2, amenity: 1, site: { near: ['water'], text: 'next to a lake (here: by the water)' } },
  { era: 4, name: 'Stone Enclosure', teach: 'Cattle Wealth', model: 'Great Zimbabwe', cost: 920, gold: 5, site: { near: ['district:commercialHub'], text: 'next to a Market Quarter' } },
  { era: 4, name: 'Shipwright Yards', teach: 'Naval Arsenal', model: 'Venetian Arsenal', cost: 920, prod: 4, coastal: true, site: { near: ['water', 'district:industrialZone'], text: 'on the coast, next to a Works Quarter' } },
  { era: 4, name: 'Closed Palace', teach: 'Inner Court', model: 'Forbidden City', cost: 920, culture: 5, site: { terrains: ['plains'], near: ['city'], text: 'flat land next to the city centre' } },
  { era: 4, name: 'Mountain Palace', teach: 'High Halls', model: 'Potala Palace', cost: 1060, culture: 2, faith: 3, site: { terrains: ['hills'], near: ['mountains'], text: 'hills next to a mountain' } },
  { era: 5, name: 'Old College', teach: 'Colleges', model: 'Oxford University', cost: 1240, sci: 3, eureka: 5, eurekas: 2, site: { terrains: ['plains'], near: ['district:campus'], text: 'flat land next to a Scholars\' Quarter' } },
  { era: 5, name: 'Iron Valley', teach: 'Heavy Industry', model: 'Ruhr Valley', cost: 1240, prodPct: 20, site: { near: ['water', 'district:industrialZone'], text: 'by the water, next to a Works Quarter (Civ 6: a river)' } },
  { era: 5, name: 'Clock Spire', teach: 'Clockwork', model: 'Big Ben', cost: 1450, gold: 6, goldPct: 10, site: { near: ['water', 'district:commercialHub'], text: 'by the water, next to a Market Quarter' } },
  { era: 6, name: 'Iron Needle', teach: 'Lattice Towers', model: 'Eiffel Tower', cost: 1620, amenity: 2, culture: 2, site: { near: ['city'], text: 'next to the city centre' } },
];

export const applyCiv6Wonders = (c0: Content): Content => applyWonderSet(c0, { list: CIV6_WONDERS, settler: 80, prefix: 'c6w' });
