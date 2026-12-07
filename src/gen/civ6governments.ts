// Civ 6 governments (option civ6Governments): the governments become Civilization VI's 13 (Gathering Storm's, the
// Future era's three included), each with that game's policy slots and brought by its civic, and the policy cards
// become Civ 6's, each brought by its civic, in its own kind of slot (great-person cards only in wildcard slots).
// Under names of our own. What a government or card does comes from our effect grammar, in the spirit of Civ 6's.
import type { Action, SlotKind } from '../core/types';

export interface Civ6Government {
  civ: string; name: string; civic: string;
  slots: Record<SlotKind, number>;
  /** the verbs its own bonus is drawn from (in the spirit of Civ 6's) */
  verbs: Action['kind'][];
}
const S = (military: number, economic: number, diplomatic: number, wildcard: number) => ({ military, economic, diplomatic, wildcard });
export const CIV6_GOVERNMENTS: Civ6Government[] = [
  { civ: 'Chiefdom', name: 'Elders\' Council', civic: 'Code of Laws', slots: S(1, 1, 0, 0), verbs: ['produce'] },
  { civ: 'Autocracy', name: 'Sole Rule', civic: 'Political Philosophy', slots: S(1, 1, 1, 1), verbs: ['produce', 'amplify'] },
  { civ: 'Oligarchy', name: 'Rule of the Few', civic: 'Political Philosophy', slots: S(2, 1, 0, 1), verbs: ['improveFace', 'toughness'] },
  { civ: 'Classical Republic', name: 'Citizens\' Assembly', civic: 'Political Philosophy', slots: S(0, 2, 1, 1), verbs: ['culture', 'acclaim'] },
  { civ: 'Monarchy', name: 'Crowned Realm', civic: 'Divine Right', slots: S(3, 1, 1, 1), verbs: ['cityDefense', 'envoy'] },
  { civ: 'Theocracy', name: 'Temple Rule', civic: 'Reformed Church', slots: S(2, 2, 1, 1), verbs: ['zeal', 'improveFace'] },
  { civ: 'Merchant Republic', name: 'Trading League', civic: 'Exploration', slots: S(1, 2, 2, 1), verbs: ['tariff', 'barter'] },
  { civ: 'Fascism', name: 'Iron State', civic: 'Totalitarianism', slots: S(4, 1, 1, 2), verbs: ['improveFace', 'movement'] },
  { civ: 'Communism', name: 'Common State', civic: 'Class Struggle', slots: S(3, 3, 1, 1), verbs: ['produce', 'amplify'] },
  { civ: 'Democracy', name: 'People\'s Rule', civic: 'Suffrage', slots: S(1, 3, 2, 2), verbs: ['barter', 'ponderPower'] },
  { civ: 'Corporate Libertarianism', name: 'Company State', civic: 'Venture Politics', slots: S(2, 4, 1, 1), verbs: ['tariff', 'produce'] },
  { civ: 'Digital Democracy', name: 'Networked Rule', civic: 'Distributed Sovereignty', slots: S(1, 2, 4, 1), verbs: ['acclaim', 'culture'] },
  { civ: 'Synthetic Technocracy', name: 'Machine Council', civic: 'Optimization Imperative', slots: S(2, 2, 2, 2), verbs: ['ponderPower', 'amplify'] },
];
/** our name for each Civ 6 policy card */
export const CIV6_CARD_NAMES: Record<string, string> = {
  Discipline: 'Hard Drill', 'Urban Planning': 'Town Plans', Ilkum: 'Field Dues', Agoge: 'Youth Barracks', Caravansaries: 'Road Inns', 'Maritime Industries': 'Harbour Crafts',
  Maneuver: 'Swift Columns', Corvee: 'Labour Levy', Conscription: 'The Draft', Colonization: 'Settler Grants', 'Land Surveyors': 'Boundary Stones', Revelation: 'Prophets\' Calling', Inspiration: 'Scholars\' Calling',
  Insulae: 'Tenement Blocks', 'Charismatic Leader': 'Silver Tongue', 'Diplomatic League': 'League of Envoys', 'Literary Tradition': 'Bards\' Calling', Raid: 'Pillage Rights', Veterancy: 'Old Hands',
  Bastions: 'Strong Walls', Limes: 'Border Forts', 'Natural Philosophy': 'Lore of Nature', Praetorium: 'Governors\' Halls', Scripture: 'Holy Writ', 'Naval Infrastructure': 'Quays',
  Navigation: 'Admirals\' Calling', Serfdom: 'Bound Labour', 'Feudal Contract': 'Oath of Service', Meritocracy: 'Rule of Merit', Retainers: 'Household Guard', 'Professional Army': 'Paid Soldiery',
  Sack: 'Plunder', Aesthetics: 'Fine Arts', 'Medina Quarter': 'Old Quarter', 'Trade Confederation': 'Merchant Pact', Craftsmen: 'Master Builders', 'Town Charters': 'Borough Rights',
  'Traveling Merchants': 'Peddlers', Chivalry: 'Knightly Code', 'Gothic Architecture': 'Spired Halls', 'Press Gangs': 'Shanghaiing', 'Colonial Offices': 'Overseas Bureau', Frescoes: 'Painters\' Calling',
  Invention: 'Engineers\' Calling', Machiavellianism: 'Statecraft of Shadows', Wisselbanken: 'Exchange Banks', Simultaneum: 'Shared Altars', Logistics: 'Supply Trains', 'Triangular Trade': 'Sea Lanes',
  'Free Market': 'Open Markets', Liberalism: 'Liberty', Rationalism: 'Reason', 'Colonial Taxes': 'Colony Levies', Raj: 'Paramountcy', 'Public Works': 'Civic Works', Skyscrapers: 'Towers of Trade',
  'Grande Armee': 'Grand Host', 'National Identity': 'One People', Symphonies: 'Composers\' Calling', 'Grand Opera': 'Grand Stage', 'Public Transport': 'City Trams', 'Military Research': 'War Labs',
  'Total War': 'Total War Footing', 'Military Organization': 'General Staff', 'Resource Management': 'Thrift', 'Market Economy': 'Trade Economy', 'Laissez-Faire': 'Tycoons\' Calling',
  Propaganda: 'Posters', 'Levee en Masse': 'Mass Levy', 'Nobel Prize': 'Laureates\' Calling', 'Nuclear Espionage': 'Atom Spies', 'New Deal': 'Fair Shares', 'Martial Law': 'Curfew', 'Third Alternative': 'Third Way',
  Collectivization: 'Collective Farms', 'Defense of the Motherland': 'Hold the Line', 'Heritage Tourism': 'Old Sites', Containment: 'Bulwark Policy', 'International Waters': 'Open Seas',
  'Second Strike': 'Retaliation', Cryptography: 'Ciphers', 'Sports Media': 'Broadcast Games', 'Military First': 'Arms First', 'After Action Reports': 'Debriefs', 'Integrated Space Cell': 'Orbital Command',
  'Satellite Broadcasts': 'Sky Signals', 'Strategic Air Force': 'Air Command', Ecommerce: 'Online Trade', 'International Space Agency': 'Joint Space Office', 'Online Communities': 'Forums',
  'Collective Activism': 'Campaigners\' Calling', 'Communications Office': 'Press Office', 'Integrated Attack Logistics': 'Joint Strike', Rabblerousing: 'Agitators', 'Carbon Recapture': 'Clean Air',
  Hallyu: 'Cultural Wave', 'Non-State Actors': 'Proxies', 'Diplomatic Capital': 'Seat of Talks', 'Global Coalition': 'World Coalition', 'Aerospace Contractors': 'Rocket Works', 'Space Tourism': 'Star Tours',
};
