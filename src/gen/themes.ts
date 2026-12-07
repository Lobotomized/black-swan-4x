// Tree themes: a pass over generated content that renames the base tree after a real-world history.
// The structure, numbers and abilities stay exactly as generated; only names change, and every text that
// quotes an old name is rewritten to the new one. Monsters, spells, wonders and the Culture/Magic trees keep
// their generated names.
import type { BuildingDef, Content, Domain, KnowledgeDef, Terrain, UnitTypeDef } from '../core/types';

export type TreeTheme = 'civ';

type Role = 'striker' | 'guard' | 'runner' | 'sage' | 'hybrid';
/** [name, the discovery that teaches it] for each tier (index 0 = tier 1) */
type Ladder = [string, string][][];

// ---------------- the historical tree: Ancient, Classical, Medieval, Renaissance, Industrial, Modern, Atomic, Information
export const CIV_ERAS = ['Ancient', 'Classical', 'Medieval', 'Renaissance', 'Industrial', 'Modern', 'Atomic', 'Information'];

const CIV_RESOURCES: Record<Terrain, [string, string][]> = {
  plains: [['Wheat', 'Agriculture'], ['Horses', 'Animal Husbandry'], ['Cattle', 'Herding'], ['Cotton', 'Weaving']],
  hills: [['Iron', 'Iron Working'], ['Copper', 'Bronze Working'], ['Stone', 'Masonry'], ['Coal', 'Coal Mining']],
  mountains: [['Gold', 'Mining'], ['Silver', 'Silversmithing'], ['Marble', 'Stone Carving'], ['Gems', 'Gem Cutting']],
  forest: [['Furs', 'Trapping'], ['Deer', 'Hunting'], ['Dyes', 'Dyeing'], ['Timber', 'Lumbering']],
  desert: [['Incense', 'Caravan Trade'], ['Salt', 'Salt Panning'], ['Spices', 'Spice Trade'], ['Oil', 'Refining']],
  water: [['Fish', 'Fishing'], ['Whales', 'Whaling'], ['Pearls', 'Pearl Diving'], ['Crabs', 'Shellfishing']],
};

const CIV_UNITS: Record<Domain, Partial<Record<Role, Ladder>>> = {
  land: {
    striker: [
      [['Warriors', 'Warrior Code'], ['Axemen', 'Axe Forging']],
      [['Swordsmen', 'Swordsmithing'], ['Legion', 'Discipline'], ['Catapult', 'Mathematics']],
      [['Knights', 'Chivalry'], ['Longswordsmen', 'Steel'], ['Trebuchet', 'Siegecraft']],
      [['Cannon', 'Metallurgy'], ['Cuirassiers', 'Heavy Cavalry']],
      [['Artillery', 'Ballistics'], ['Shock Infantry', 'Conscription']],
      [['Tanks', 'Combustion'], ['Mechanized Infantry', 'Mechanization']],
      [['Main Battle Tanks', 'Composite Armor'], ['Attack Helicopters', 'Rotorcraft']],
      [['Robotic Infantry', 'Robotics'], ['Drone Swarms', 'Autonomous Systems']],
    ],
    guard: [
      [['Spearmen', 'Spear Drill'], ['Slingers', 'Slingcraft']],
      [['Phalanx', 'Shield Wall'], ['Hoplites', 'Citizen Levy']],
      [['Pikemen', 'Feudalism'], ['Men-at-Arms', 'Retinues']],
      [['Musketmen', 'Gunpowder'], ['Fusiliers', 'Flintlock']],
      [['Riflemen', 'Rifling'], ['Grenadiers', 'Chemistry']],
      [['Infantry', 'Mobilization'], ['Machine Gunners', 'Automatic Weapons']],
      [['Paratroopers', 'Airborne Doctrine'], ['Anti-Tank Guns', 'Shaped Charges']],
      [['Mobile SAM', 'Guided Missiles'], ['Peacekeepers', 'Global Security']],
    ],
    runner: [
      [['Horsemen', 'Horseback Riding'], ['Scouts', 'Pathfinding']],
      [['Chariots', 'The Wheel'], ['Horse Archers', 'Mounted Archery']],
      [['Lancers', 'Stirrups'], ['Camel Riders', 'Caravans']],
      [['Cavalry', 'Military Science'], ['Dragoons', 'Mounted Infantry']],
      [['Hussars', 'Light Cavalry'], ['Cossacks', 'Steppe Riding']],
      [['Armored Cars', 'Motor Vehicles']],
      [['Jeeps', 'Light Vehicles']],
      [['Hovercraft', 'Ground Effect']],
    ],
    sage: [
      [['Shamans', 'Mysticism'], ['Elders', 'Oral Tradition']],
      [['Scribes', 'Literacy'], ['Priests', 'Priesthood']],
      [['Monks', 'Monasticism'], ['Missionaries', 'Theology']],
      [['Scholars', 'Humanism'], ['Explorers', 'Cartography']],
      [['Surveyors', 'Physics'], ['Inventors', 'Invention']],
      [['Professors', 'Scientific Theory']],
      [['Engineers', 'Nuclear Physics']],
      [['Analysts', 'Computing']],
    ],
    hybrid: [
      [['Archers', 'Archery'], ['Skirmishers', 'Ambush']],
      [['Composite Bowmen', 'Composite Bows'], ['Javelineers', 'Javelins']],
      [['Crossbowmen', 'Machinery'], ['Longbowmen', 'Longbows']],
      [['Arquebusiers', 'Firearms'], ['Musketeers', 'Matchlocks']],
      [['Gatling Guns', 'Mechanics'], ['Sharpshooters', 'Precision Rifling']],
      [['Machine Guns', 'Rapid Fire']],
      [['Rocket Artillery', 'Rocketry']],
      [['Missile Batteries', 'Lasers']],
    ],
  },
  water: {
    runner: [[['Rafts', 'Rafting']], [['Galley', 'Sailing']], [['Caravel', 'Navigation']], [['Galleon', 'Shipbuilding']], [['Transport', 'Steam Power']], [['Freighter', 'Diesel Engines']], [['Landing Craft', 'Amphibious Logistics']], [['Container Ship', 'Containerization']]],
    striker: [[['War Canoes', 'Canoe Building']], [['Trireme', 'Map Making']], [['Galleass', 'Naval Tactics']], [['Frigate', 'Naval Gunnery']], [['Ironclad', 'Steam Engines']], [['Destroyer', 'Electricity']], [['Submarine', 'Sonar']], [['Missile Cruiser', 'Satellites']]],
    guard: [[['Coast Guards', 'Coastal Watch']], [['Bireme', 'Shipwrights']], [['Carrack', 'Hull Design']], [['Ship of the Line', 'Line Tactics']], [['Monitor', 'Armor Plating']], [['Battleship', 'Dreadnoughts']], [['Aircraft Carrier', 'Carrier Aviation']], [['Nuclear Submarine', 'Nuclear Propulsion']]],
    hybrid: [[['Longboats', 'Boatbuilding']], [['Longship', 'Seafaring']], [['Cog', 'Hanseatic Trade']], [['Privateer', 'Privateering']], [['Corvette', 'Screw Propellers']], [['Cruiser', 'Steel Hulls']], [['Escort Carrier', 'Radar']], [['Stealth Frigate', 'Stealth']]],
  },
  amphibious: {
    striker: [[['Raiders', 'Seaborne Raids']], [['Raiders', 'Seaborne Raids']], [['Marauders', 'Coastal Raiding']], [['Marines', 'Amphibious Warfare']], [['Marines', 'Amphibious Warfare']], [['Commandos', 'Special Forces']], [['Marine Raiders', 'Assault Doctrine']], [['Special Operators', 'Advanced Training']]],
  },
};

type BKind = 'producer' | 'granary' | 'study' | 'defense' | 'growth' | 'drill' | 'harbor';
const CIV_BUILDINGS: Record<BKind, Ladder> = {
  producer: [[['Mine', 'Shaft Mining'], ['Quarry', 'Quarrying']], [['Market', 'Currency'], ['Forge', 'Smelting']], [['Bank', 'Banking'], ['Workshop', 'Guilds']], [['Mint', 'Coinage'], ['Manufactory', 'Division of Labor']], [['Factory', 'Industrialization'], ['Stock Exchange', 'Economics']], [['Power Plant', 'Electrification']], [['Nuclear Plant', 'Nuclear Fission'], ['Refinery', 'Petrochemistry']], [['Solar Plant', 'Ecology'], ['Automated Factory', 'Automation']]],
  granary: [[['Granary', 'Pottery']], [['Aqueduct', 'Engineering']], [['Water Mill', 'Hydraulics']], [['Windmill', 'Crop Rotation']], [['Cannery', 'Preservation']], [['Supermarket', 'Refrigeration']], [['Fertilizer Plant', 'Fertilizers']], [['Vertical Farm', 'Genetics']]],
  study: [[['Library', 'Writing']], [['Academy', 'Philosophy']], [['University', 'Education']], [['Observatory', 'Astronomy']], [['Laboratory', 'Scientific Method']], [['Research Lab', 'Electronics']], [['Research Institute', 'Atomic Theory']], [['Data Center', 'The Internet']]],
  defense: [[['Walls', 'Fortification'], ['Palisade', 'Carpentry']], [['Citadel', 'Construction']], [['Castle', 'Castle Building']], [['Star Fort', 'Bastion Design']], [['Arsenal', 'Ordnance']], [['Bunker', 'Concrete']], [['Air Defense', 'Radar Networks']], [['Missile Shield', 'Ballistic Defense']]],
  growth: [[['Monument', 'Ceremonial Burial'], ['Shrine', 'Ancestor Worship']], [['Amphitheater', 'Drama'], ['Colosseum', 'Games']], [['Cathedral', 'Monotheism'], ['Courthouse', 'Civil Service']], [['Opera House', 'Acoustics'], ['Museum', 'Archaeology']], [['Hospital', 'Medicine'], ['Public School', 'Public Education']], [['Stadium', 'Mass Media']], [['Broadcast Tower', 'Television'], ['Recreation Center', 'Leisure']], [['Media Hub', 'Telecommunications']]],
  drill: [[['Barracks', 'Military Training']], [['Stable', 'Stabling']], [['Armory', 'Armoring']], [['Military Academy', 'Military Doctrine']], [['Drill Yard', 'Standing Armies']], [['Training Grounds', 'Combined Arms']], [['Airbase', 'Aviation Doctrine']], [['Command Center', 'Networked Warfare']]],
  harbor: [[['Lighthouse', 'Pilotage']], [['Harbor', 'Harbor Works']], [['Shipyard', 'Dry Docks']], [['Seaport', 'Port Engineering']], [['Docks', 'Dredging']], [['Naval Base', 'Logistics']], [['Naval Yard', 'Naval Aviation']], [['Container Port', 'Globalization']]],
};

const CIV_IDEAS: string[][] = [
  ['Calendar', 'Alphabet', 'Sun Worship', 'Tribal Councils', 'Bartering', 'Fire Keeping', 'Star Lore', 'Animism', 'Herbalism', 'Kinship', 'Tool Making'],
  ['Code of Laws', 'Monarchy', 'Trade', 'Republic', 'Logic', 'Geometry', 'Coinage Standards', 'Roads', 'Currency Exchange', 'Rhetoric', 'Aqueduct Engineering', 'Road Building', 'Census'],
  ['Optics', 'Compass', 'Chivalric Code', 'Universities', 'Algebra', 'Scholasticism', 'Charters', 'Divine Right', 'Feudal Oaths', 'Guild System', 'Physic', 'Heraldry', 'Crop Rotation Lore'],
  ['Printing Press', 'Theory of Gravity', 'Mercantilism', 'Perspective', 'Enlightenment', 'Calculus', 'Nation State', 'Banking Theory', 'Navigation Science', 'Anatomy', 'Mapmaking', 'Patronage of Arts'],
  ['Railroad', 'Telegraph', 'Democracy', 'Thermodynamics', 'Evolution', 'Sanitation', 'Corporations', 'Steam Theory', 'Germ Theory', 'Electromagnetism', 'Steelmaking', 'Photography', 'Public Health'],
  ['Radio', 'Flight', 'Ideology', 'Penicillin', 'Mass Production', 'Plastics', 'Refrigeration Theory', 'Assembly Lines', 'Quantum Theory', 'Cinema', 'Aerodynamics', 'Economics of Scale'],
  ['Atomic Age', 'Mass Communication', 'Space Flight', 'Antibiotics', 'Superconductors', 'Advanced Ballistics', 'Ballistic Theory', 'Transistors', 'Jet Propulsion', 'Ecology Movement', 'Cryptography', 'Plastics Industry'],
  ['Particle Physics', 'Nanotechnology', 'Information Theory', 'Genetic Engineering', 'Miniaturization', 'Future Studies', 'Robotics Theory', 'Mobile Networks', 'Fusion Research', 'Biotechnology', 'Artificial Intelligence', 'Globalized Trade'],
];
// more ideas for any tier that runs out (diplomacy, victory and other parts add discoveries)
const CIV_IDEAS_MORE = ['Diplomacy', 'Astrology', 'Rhetoric', 'Medicine Lore', 'Cartography Guilds', 'Patronage', 'Chronicles', 'Taxation', 'Census Taking', 'Irrigation', 'Metalcasting', 'Navigation Charts', 'Jurisprudence', 'Statecraft', 'Mysteries', 'Heraldry', 'Annals', 'Postal Roads', 'Double-Entry Bookkeeping', 'Natural History'];
const CIV_WONDERS: string[][] = [
  ['Pyramids', 'Stonehenge', 'Hanging Gardens', 'Colossus', 'Temple of Artemis', 'Great Lighthouse', 'Mausoleum', 'Oracle'],
  ['Great Library', 'Parthenon', 'Great Wall', 'Statue of Zeus', 'Petra', 'Terracotta Army', 'Chichen Itza', 'Angkor Wat'],
  ['Notre Dame', 'Hagia Sophia', 'Forbidden City', 'Machu Picchu', 'Alhambra', 'Himeji Castle', 'Great Mosque', 'Leaning Tower'],
  ['Sistine Chapel', 'Taj Mahal', 'Porcelain Tower', 'Kremlin', 'Globe Theatre', 'Uffizi'],
  ['Big Ben', 'Eiffel Tower', 'Statue of Liberty', 'Brandenburg Gate', 'Neuschwanstein'],
  ['Empire Tower', 'Grand Dam', 'Space Needle'],
  ['Sydney Opera House', 'Cristo Redentor', 'Atomium'],
  ['International Space Station', 'CN Tower', 'Burj Khalifa'],
];
const CIV_WORKS: Record<string, string[]> = {
  plains: ['Pasture', 'Plantation', 'Farmstead'], hills: ['Mine', 'Quarry', 'Pit Mine'], mountains: ['Gold Mine', 'Silver Mine', 'Stone Works'],
  forest: ['Camp', 'Lumber Mill', 'Hunting Lodge'], desert: ['Trading Post', 'Salt Works', 'Oasis Farm'], water: ['Fishing Boats', 'Whaling Station', 'Pearl Beds'],
};
const CIV_WORKS_BY_ACT: Record<string, string[]> = {
  harvest: ['Farm', 'Terrace Farm', 'Orchard'], ward: ['Fort', 'Stockade', 'Watch Post'], sight: ['Watchtower', 'Beacon', 'Signal Tower'],
  ponderPower: ['Academy Grounds', 'Monastery', 'Observatory Hill'], cityDefense: ['Citadel Works', 'Redoubt'], other: ['Trading Post', 'Customs House', 'Caravanserai', 'Village', 'Town'],
};
const CIV_BRANCHES: [string, string[]][] = [
  ['Heritage', ['Aristocracy', 'Legalism', 'Oligarchy', 'Landed Elite', 'Royal Court']],
  ['Liberty', ['Citizenship', 'Meritocracy', 'Representation', 'Collective Rule', 'Civic Pride']],
  ['Valor', ['Military Caste', 'Mercenaries', 'Conscript Levies', 'Warrior Ethos', 'Feudal Levies']],
  ['Faith', ['Organized Religion', 'Tithes', 'Pilgrimage', 'Reformation', 'Divine Kingship']],
  ['Commerce', ['Guild Charters', 'Trade Fairs', 'Merchant Navy', 'Protectionism', 'Banking Houses']],
  ['Reason', ['Free Thought', 'Scientific Societies', 'Secularism', 'Learned Circles', 'Free Press']],
  ['Statecraft', ['Bureaucracy', 'Censuses', 'Rule of Law', 'Public Works', 'Free Markets']],
];
const BARBARIANS: string[][] = [
  ['Barbarian Warband', 'Barbarian Raiders'], ['Barbarian Axemen', 'Barbarian Horsemen'], ['Barbarian Horde', 'Barbarian Berserkers'], ['Barbarian Warlord'], ['Barbarian King'],
];

// ---------------- the pass
function roleOf(u: UnitTypeDef): Role {
  if (u.ponderPower > 0) return 'sage';
  if (u.tags.includes('swift')) return 'runner';
  if (u.tags.includes('fierce')) return 'striker';
  if (u.tags.includes('stalwart')) return 'guard';
  return 'hybrid';
}
function kindOf(b: BuildingDef, c: Content): BKind {
  if (b.coastal) return 'harbor';
  if (b.produces.food) return 'granary';
  if (Object.keys(b.produces).length) return 'producer';
  const acts = b.effects.map(e => c.effects[e]?.action.kind);
  if (acts.includes('cityDefense')) return 'defense';
  if (acts.includes('cityRadius') || acts.includes('produce')) return 'growth';
  if (acts.includes('shield') || acts.includes('movement')) return 'drill';
  if (b.ponderPower > 0) return 'study';
  return 'growth';
}
const at = <T,>(l: T[], i: number) => l[Math.max(0, Math.min(l.length - 1, i))];

/** Rename the base tree after the theme. Deterministic: depends only on the content. */
export function applyTheme(c: Content, theme: TreeTheme): Content {
  if (theme !== 'civ') return c;
  const used = new Set<string>();
  const ren = new Map<string, string>(); // old name → new name
  const take = (cands: string[], fallback: string): string => {
    for (const n of cands) if (!used.has(n)) { used.add(n); return n; }
    let f = fallback, i = 2;
    while (used.has(f)) f = `${fallback} ${i++}`;
    used.add(f); return f;
  };
  const kOf = (key: 'resource' | 'unit' | 'building', id: string): KnowledgeDef | undefined => Object.values(c.knowledge).find(k => !k.tree && k.unlocks[key] === id);
  const setK = (k: KnowledgeDef | undefined, name: string) => { if (k && k.name !== name) ren.set(k.name, name); };

  // resources: by the land they are found in
  for (const r of Object.values(c.resources)) {
    const pool = CIV_RESOURCES[r.terrains[0]] ?? CIV_RESOURCES.plains;
    const pair = pool.find(([n]) => !used.has(n)) ?? Object.values(CIV_RESOURCES).flat().find(([n]) => !used.has(n));
    const name = take(pair ? [pair[0]] : [], 'Ore');
    ren.set(r.name, name);
    setK(kOf('resource', r.id), take(pair ? [pair[1]] : [], `${name} Lore`));
  }
  // units: by domain, role and era; techs teach them
  const base = Object.values(c.units).filter(u => u.id !== c.settler && !u.monster).sort((a, b) => a.tier - b.tier || a.id.localeCompare(b.id));
  // Support units: the support corps of history, by era
  const SUPPORT: [string, string][] = [['Battering Ram', 'Siegecraft'], ['Siege Tower', 'Military Engineering'], ['Medic', 'Field Medicine'], ['Observation Balloon', 'Aerial Scouting'], ['Supply Convoy', 'Logistics Corps']];
  for (const u of base) {
    if (u.support) {
      const pick = SUPPORT.slice(u.tier - 1).find(([n]) => !used.has(n)) ?? SUPPORT.find(([n]) => !used.has(n));
      const name = take(pick ? [pick[0]] : [], `${at(CIV_ERAS, u.tier - 1)} Support`);
      ren.set(u.name, name);
      setK(kOf('unit', u.id), take(pick ? [pick[1]] : [], `${name} Drill`));
      continue;
    }
    const ladders = CIV_UNITS[u.domain] ?? CIV_UNITS.land;
    const role = roleOf(u);
    const order: Role[] = [role, 'striker', 'guard', 'hybrid', 'runner', 'sage'];
    const cands: [string, string][] = [];
    for (const ro of order) { const l = ladders[ro]; if (l) cands.push(...at(l, u.tier - 1)); }
    const pick = cands.find(([n]) => !used.has(n));
    const name = take(pick ? [pick[0]] : [], `${at(CIV_ERAS, u.tier - 1)} ${u.domain === 'water' ? 'Fleet' : 'Regiment'}`);
    ren.set(u.name, name);
    setK(kOf('unit', u.id), take(pick ? [pick[1]] : [], `${name} Tactics`));
  }
  // buildings: by what they do, and when
  const blds = Object.values(c.buildings).filter(b => !b.wonder && !kOf('building', b.id)?.tree && kOf('building', b.id)).sort((a, b) => a.tier - b.tier || a.id.localeCompare(b.id));
  for (const b of blds) {
    const kind = kindOf(b, c);
    const cands = at(CIV_BUILDINGS[kind], b.tier - 1);
    const pick = cands.find(([n]) => !used.has(n)) ?? (Object.values(CIV_BUILDINGS).map(l => at(l, b.tier - 1)).flat().find(([n]) => !used.has(n)));
    const name = take(pick ? [pick[0]] : [], `${at(CIV_ERAS, b.tier - 1)} Hall`);
    const k = kOf('building', b.id)!;
    ren.set(b.name, name); // the building and (as generated) its discovery share the name
    if (k.name !== b.name) setK(k, take(pick ? [pick[1]] : [], `${name} Craft`));
    else (k as KnowledgeDef & { _rename?: string })._rename = take(pick ? [pick[1]] : [], `${name} Craft`);
  }
  // ideas (discoveries that bring a realm-wide ability)
  for (const k of Object.values(c.knowledge).filter(x => !x.tree && x.kind === 'bonus').sort((a, b) => a.tier - b.tier || a.id.localeCompare(b.id))) {
    const name = take([...at(CIV_IDEAS, k.tier - 1), ...CIV_IDEAS_MORE], `${at(CIV_ERAS, k.tier - 1)} Thought`);
    setK(k, name);
  }
  // wonders, works, policy branches and policies, and the barbarians (land monsters), when in play
  for (const b of Object.values(c.buildings).filter(x => x.wonder).sort((a, b) => a.tier - b.tier || a.id.localeCompare(b.id))) {
    ren.set(b.name, take([...at(CIV_WONDERS, b.tier - 1), ...CIV_WONDERS.flat()], `${at(CIV_ERAS, b.tier - 1)} Wonder`));
  }
  for (const w of Object.values(c.works ?? {}).sort((a, b) => a.tier - b.tier || a.id.localeCompare(b.id))) {
    const a = w.action.kind;
    const pool = a === 'produce' ? CIV_WORKS[w.terrains[0]] ?? CIV_WORKS_BY_ACT.other : CIV_WORKS_BY_ACT[a] ?? CIV_WORKS_BY_ACT.other;
    ren.set(w.name, take([...pool, ...CIV_WORKS_BY_ACT.other], 'Improvement'));
  }
  if (c.policies) {
    Object.values(c.policies.branches).forEach((br, i) => {
      const [bn, pool] = CIV_BRANCHES[i % CIV_BRANCHES.length];
      ren.set(br.name, take([bn], 'Tradition of State'));
      for (const pid of br.policies) { const p = c.policies!.policies[pid]; if (p) ren.set(p.name, take([...pool, ...CIV_BRANCHES.flatMap(x => x[1])], 'Edict')); }
    });
  }
  if (c.governments) {
    // forms of rule in the order history tried them; cards by their slot
    const GOVS = ['Chiefdom', 'Autocracy', 'Oligarchy', 'Classical Republic', 'Monarchy', 'Theocracy', 'Merchant Republic', 'Democracy'];
    // (a discovery may already be called Monarchy: then the next form takes its place)
    const CARDS: Record<string, string[]> = {
      military: ['Conscription', 'Standing Army', 'Levée en Masse', 'Mercenaries', 'Garrison Duty', 'Martial Law', 'Chivalry', 'Logistics'],
      economic: ['Land Surveys', 'Trade Guilds', 'Public Granaries', 'Serfdom', 'Craftsmen', 'Free Markets', 'Tariffs', 'Town Charters'],
      diplomatic: ['Diplomatic League', 'Royal Embassy', 'Grand Tour', 'Patronage', 'Cultural Exchange', 'Envoys Abroad', 'Protectorates', 'Non-Aggression Pacts'],
    };
    if (!Object.values(c.governments.governments).some(g => g.model)) Object.values(c.governments.governments).sort((a, b) => a.minKnown - b.minKnown || a.id.localeCompare(b.id)).forEach((g, i) => ren.set(g.name, take([...GOVS.slice(i), 'Federation', 'Constitutional Monarchy', 'Republic'], 'Commonwealth')));
    for (const card of Object.values(c.governments.cards).filter(x => !x.model).sort((a, b) => a.minKnown - b.minKnown || a.id.localeCompare(b.id))) ren.set(card.name, take(CARDS[card.kind], 'Decree'));
  }
  for (const u of Object.values(c.units).filter(x => x.monster && x.domain === 'land').sort((a, b) => a.tier - b.tier || a.id.localeCompare(b.id))) {
    ren.set(u.name, take(at(BARBARIANS, u.tier - 1), 'Barbarian Band'));
  }

  // ids and topics never hold names, so a full walk is safe; keep the building-discovery split after it
  const marks = new Map(Object.values(c.knowledge).filter(k => (k as { _rename?: string })._rename).map(k => [k.id, (k as { _rename?: string })._rename!]));
  for (const k of Object.values(c.knowledge)) delete (k as { _rename?: string })._rename;
  const out = rewriteNames(c, ren);
  for (const [id, name] of marks) out.knowledge[id].name = name;
  // building discoveries: "raise a Granary", "raise an Aqueduct", "raise Walls"
  const art = (n: string) => (/s$/.test(n) && !/ss$/.test(n) ? n : `${/^[AEIOU]/.test(n) ? 'an' : 'a'} ${n}`);
  for (const k of Object.values(out.knowledge)) if (!k.tree && k.unlocks.building && out.buildings[k.unlocks.building] && !out.buildings[k.unlocks.building].wonder) k.text = `Lets your cities raise ${art(out.buildings[k.unlocks.building].name)}.`;
  // bonus discoveries name their ability after themselves
  for (const k of Object.values(out.knowledge)) if (!k.tree && k.kind === 'bonus') for (const e of k.unlocks.effects ?? []) if (out.effects[e]) out.effects[e].name = k.name;
  return out;
}

/** Rewrites every name everywhere (longest first; through tokens, so no new name is renamed again). */
export function rewriteNames(c: Content, ren: Map<string, string>): Content {
  const pairs = [...ren].filter(([a, b]) => a && a !== b).sort((a, b) => b[0].length - a[0].length);
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rewrite = (s: string) => {
    let out = s;
    pairs.forEach(([a], i) => { out = out.replace(new RegExp(`(?<![\\w'-])${esc(a)}(?![\\w'-])`, 'g'), `\u0001${i}\u0002`); });
    return out.replace(/\u0001(\d+)\u0002/g, (_, i) => pairs[Number(i)][1]);
  };
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return rewrite(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') { const o: Record<string, unknown> = {}; for (const [k, x] of Object.entries(v)) o[k] = walk(x); return o; }
    return v;
  };
  return walk(c) as Content;
}
