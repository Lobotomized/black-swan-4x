// Procedural names. Theme-neutral on purpose (science vs magic is undecided).
import type { Rng } from '../core/rng';

const ON = ['v', 'k', 'th', 'm', 'r', 's', 'dr', 'l', 'n', 'z', 'br', 'g', 'h', 'c', 'sh', 'qu', 't', 'f'];
const NU = ['a', 'e', 'i', 'o', 'u', 'ae', 'y', 'ei', 'ou'];
const CO = ['l', 'r', 'n', 'st', 'th', 'm', 'rk', 'x', 'nd', 'sh', 's', 'v'];
const SUFFIX = ['ite', 'um', 'ar', 'en', 'ash', 'ine', 'or', 'is', 'eth', 'yl'];

function cap(s: string) { return s[0].toUpperCase() + s.slice(1); }

export function root(rng: Rng, syll = 2): string {
  let s = '';
  for (let i = 0; i < syll; i++) s += rng.pick(ON) + rng.pick(NU) + (i === syll - 1 ? rng.pick(CO) : '');
  return s;
}

export function resourceName(rng: Rng, used: Set<string>): string {
  for (let i = 0; i < 50; i++) {
    const n = cap(root(rng, 1) + rng.pick(SUFFIX));
    if (!used.has(n) && n.length <= 9) { used.add(n); return n; }
  }
  const n = cap(root(rng, 2));
  used.add(n);
  return n;
}

export const ADJ = ['Ashen', 'Cinder', 'Hollow', 'Iron', 'Pale', 'Silent', 'Thorn', 'Vesper', 'Grey', 'Amber', 'Briar', 'Storm', 'Moth', 'Salt', 'Ember', 'Gloam', 'Rook', 'Tallow', 'Umber', 'Willow', 'Frost', 'Copper', 'Lantern', 'Hearth', 'Bramble', 'Dusk', 'Marrow', 'Glass'];
export const ROLE_NOUNS: Record<string, string[]> = {
  striker: ['Reaver', 'Lancer', 'Raider', 'Blade', 'Hunter', 'Spear'],
  guard: ['Warden', 'Bulwark', 'Keeper', 'Shield', 'Sentinel', 'Wall'],
  runner: ['Outrider', 'Courier', 'Strider', 'Scout', 'Runner', 'Rider'],
  sage: ['Seer', 'Scholar', 'Augur', 'Listener', 'Reader', 'Witness'],
  hybrid: ['Host', 'Band', 'Company', 'Vanguard', 'Cohort', 'Order'],
  ship: ['Galley', 'Skiff', 'Cog', 'Barque', 'Corsair', 'Ketch', 'Longship', 'Raft'],
};
/** Spells: a word for the working, by what it targets. */
export const SPELL_NOUNS: Record<string, string[]> = {
  foeUnit: ['Bolt', 'Hex', 'Blight', 'Curse', 'Lance', 'Sting'],
  ownUnit: ['Blessing', 'Ward', 'Mending', 'Boon', 'Vigour', 'Grace'],
  army: ['Chorus', 'Banner', 'Hymn', 'Rally', 'Tide'],
  tile: ['Calling', 'Summons', 'Veil', 'Rending', 'Gate'],
  foeCity: ['Rot', 'Famine', 'Leech', 'Pall', 'Withering'],
  realm: ['Bounty', 'Harvest', 'Reverie', 'Windfall', 'Wellspring'],
};
/** Roaming monsters, by where they roam. */
export const MONSTER_NOUNS: Record<'land' | 'water' | 'amphibious', string[]> = {
  land: ['Howler', 'Gorehorn', 'Stalker', 'Barrow-thing', 'Ravener', 'Tusker', 'Gloomhound', 'Cairn-troll'],
  water: ['Deepmaw', 'Reef-coil', 'Tidewyrm', 'Brine-hag', 'Shoal-eater', 'Gulfback'],
  amphibious: ['Mire-drake', 'Bog-strider', 'Shore-crawler', 'Fen-serpent', 'Marsh-lurker', 'Silt-beast'],
};
export const BUILDING_NOUNS: Record<string, string[]> = {
  producer: ['Works', 'Pit', 'Yard', 'Mill', 'Kiln', 'Delve'],
  granary: ['Granary', 'Storehouse', 'Larder', 'Orchard', 'Fold', 'Fishpond'],
  study: ['Archive', 'Hall of Echoes', 'Reading Room', 'Spire', 'Cloister', 'Lens'],
  defense: ['Wall', 'Bastion', 'Rampart', 'Ward', 'Palisade', 'Keep'],
  growth: ['Beacon', 'Market', 'Road House', 'Fountain', 'Commons', 'Well'],
  harbor: ['Harbor', 'Quay', 'Wharf', 'Pier', 'Dock', 'Lighthouse'],
  drill: ['Barracks', 'Training Ground', 'Muster', 'Lodge', 'Armory', 'Drill Yard'],
};
export const CONCEPTS = ['Insight', 'Doctrine', 'Pact', 'Tide', 'Omen', 'Rite', 'Method', 'Accord', 'Measure', 'Reckoning', 'Custom', 'Habit', 'Principle', 'Canon'];

export function uniqueName(rng: Rng, used: Set<string>, make: () => string): string {
  for (let i = 0; i < 80; i++) {
    const n = make();
    if (!used.has(n)) { used.add(n); return n; }
  }
  const n = make() + ' ' + cap(root(rng, 1));
  used.add(n);
  return n;
}
/** Buildings outside cities: names by what the work does. */
export const WORK_NOUNS: Record<string, string[]> = {
  produce: ['Mine', 'Quarry', 'Diggings', 'Pit Head', 'Camp', 'Drift'],
  harvest: ['Farm', 'Pasture', 'Terraces', 'Fishery', 'Paddock', 'Croft'],
  ponderPower: ['Observatory', 'Shrine', 'Standing Stones', 'Hermitage', 'Oracle'],
  industry: ['Sawmill', 'Smelter', 'Workshop', 'Foundry', 'Lumber Camp'],
  fortify: ['Fort', 'Redoubt', 'Stockade', 'Earthwork', 'Blockhouse'],
  sight: ['Watchtower', 'Lookout', 'Signal Fire', 'Beacon Hill'],
  ward: ['Totem', 'Warding Stones', 'Ward Circle', 'Bone Fence'],
};
/** Social policies: branch and policy names. */
export const BRANCH_NOUNS = ['Way', 'Creed', 'Covenant', 'Charter', 'Doctrine', 'Canon', 'Accord', 'Oath'];
/** Governments: the forms of rule, and the policy cards that fill their slots. */
export const GOVERNMENT_NOUNS = ['Chiefdom', 'Council', 'Kingdom', 'Republic', 'Assembly', 'Dominion', 'Commonwealth', 'Regency', 'Hegemony', 'Synod', 'Tribunate', 'Concord'];
export const CARD_NOUNS: Record<'military' | 'economic' | 'diplomatic', string[]> = {
  military: ['Levy', 'Drill', 'Muster', 'Garrison', 'Warband', 'Vanguard', 'Phalanx', 'Watch', 'Conscription', 'Discipline'],
  economic: ['Tithe', 'Granary Law', 'Market Day', 'Survey', 'Guild', 'Toll', 'Mint', 'Harvest Rite', 'Corvee', 'Charter'],
  diplomatic: ['Envoys', 'Embassy', 'Hostage Pact', 'Courtesy', 'Concord', 'Accord', 'Pilgrimage', 'Patronage', 'Heralds', 'Treaty'],
};
export const POLICY_NOUNS = ['Edict', 'Custom', 'Rite', 'Vow', 'Decree', 'Precept', 'Writ', 'Usage', 'Mandate', 'Tithe', 'Muster', 'Assembly', 'Festival', 'Office'];
/** Wonders: the great works only one city in the world may raise. */
export const CULTURE_NOUNS = ['Saga', 'Canon', 'Ode', 'Mythos', 'Chant', 'Fresco', 'Epic', 'Liturgy', 'Ballad', 'Tapestry', 'Masque', 'Hymnal', 'Elegy', 'Chronicle', 'Mosaic', 'Fable'];
export const CULTURE_BUILDING_NOUNS = ['Theatre', 'Amphitheatre', 'Gallery', 'Conservatory', 'Odeon', 'Scriptorium', 'Bard Hall', 'Archive', 'Opera', 'Atelier', 'Museum', 'Lyceum'];
/** Natural wonders: landmarks of the land itself. */
export const NATURAL_NOUNS = ['Falls', 'Spire', 'Crater', 'Canyon', 'Monolith', 'Geyser', 'Grove', 'Peak', 'Mere', 'Arch', 'Caldera', 'Dunes', 'Glacier', 'Chasm'];
export const WONDER_NOUNS = ['Colossus', 'Obelisk', 'Ziggurat', 'Beacon Tower', 'Hanging Gardens', 'Star Vault', 'Step Pyramid', 'Great Archive', 'Bell of Ages', 'Gate of Dawn', 'Empty Throne', 'Monolith', 'Sunken Temple', 'Clockwork Spire'];
