// Civ 6 civics tree (option civ6Civics): the Culture tree becomes the civics of Civilization VI (Gathering Storm's,
// with the Future era), each in its place, with its prerequisites and its cost (Civ 6's culture cost, in proportion, on
// the Civ 6 tech tree's scale) under names of our own. What the generated Culture tree held (abilities, buildings,
// policies) goes to the civics of its era; with Civ 6 governments, the civics also bring the governments and policy
// cards they bring in Civ 6. Districts that come with a civic in Civ 6 (Government Plaza, Theater Square,
// Entertainment Complex, Neighborhood) come with it here.
import type { CardKind, Content, KnowledgeDef } from '../core/types';
import { CIV6_TREE_SCALE } from './civ6tree';

export interface Civ6Civic {
  /** the Civ 6 civic it stands for */
  civ: string;
  name: string;
  col: number; row: number;
  /** Civ 6's culture cost (standard speed, Gathering Storm) */
  cost: number;
  pre: string[];
  /** Civ 6 governments it brings */
  govs?: string[];
  /** Civ 6 policy cards it brings, with their slot (wildcard as 'wildcard') */
  cards?: [string, CardKind | 'wildcard'][];
}

/** our era (tier) of each column */
export const CIV6_CIVIC_ERA = [1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 8, 8];

const M = 'military' as const, E = 'economic' as const, D = 'diplomatic' as const, W = 'wildcard' as const;
export const CIV6_CIVICS: Civ6Civic[] = [
  // Ancient
  { civ: 'Code of Laws', name: 'First Edicts', col: 0, row: 3, cost: 20, pre: [], govs: ['Chiefdom'], cards: [['Discipline', M], ['Urban Planning', E]] },
  { civ: 'Craftsmanship', name: 'Handicraft', col: 1, row: 1, cost: 40, pre: ['Code of Laws'], cards: [['Ilkum', E], ['Agoge', M]] },
  { civ: 'Foreign Trade', name: 'Far Barter', col: 1, row: 5, cost: 40, pre: ['Code of Laws'], cards: [['Caravansaries', E], ['Maritime Industries', M]] },
  { civ: 'Military Tradition', name: 'War Lore', col: 2, row: 0, cost: 50, pre: ['Craftsmanship'], cards: [['Maneuver', M]] },
  { civ: 'State Workforce', name: 'Corvée Rolls', col: 2, row: 2, cost: 70, pre: ['Craftsmanship'], cards: [['Corvee', E], ['Conscription', M]] },
  { civ: 'Early Empire', name: 'First Dominion', col: 2, row: 4, cost: 70, pre: ['Foreign Trade'], cards: [['Colonization', E], ['Land Surveyors', E]] },
  { civ: 'Mysticism', name: 'Hidden Rites', col: 2, row: 6, cost: 50, pre: ['Foreign Trade'], cards: [['Revelation', W], ['Inspiration', W]] },
  // Classical
  { civ: 'Games and Recreation', name: 'Festivals', col: 3, row: 1, cost: 110, pre: ['State Workforce'], cards: [['Insulae', E]] },
  { civ: 'Political Philosophy', name: 'Statecraft', col: 3, row: 3, cost: 110, pre: ['State Workforce', 'Early Empire'], govs: ['Autocracy', 'Oligarchy', 'Classical Republic'], cards: [['Charismatic Leader', D], ['Diplomatic League', D]] },
  { civ: 'Drama and Poetry', name: 'Verse and Stage', col: 3, row: 5, cost: 110, pre: ['Early Empire'], cards: [['Literary Tradition', W]] },
  { civ: 'Military Training', name: 'Drill Fields', col: 4, row: 0, cost: 120, pre: ['Military Tradition', 'Games and Recreation'], cards: [['Raid', M], ['Veterancy', M]] },
  { civ: 'Defensive Tactics', name: 'Shield Walls', col: 4, row: 2, cost: 175, pre: ['Games and Recreation', 'Political Philosophy'], cards: [['Bastions', M], ['Limes', M]] },
  { civ: 'Recorded History', name: 'Chronicles', col: 4, row: 4, cost: 175, pre: ['Political Philosophy', 'Drama and Poetry'], cards: [['Natural Philosophy', E], ['Praetorium', D]] },
  { civ: 'Theology', name: 'Divinity', col: 4, row: 6, cost: 120, pre: ['Drama and Poetry', 'Mysticism'], cards: [['Scripture', E]] },
  // Medieval
  { civ: 'Naval Tradition', name: 'Sea Lore', col: 5, row: 0, cost: 220, pre: ['Defensive Tactics'], cards: [['Naval Infrastructure', E], ['Navigation', W]] },
  { civ: 'Feudalism', name: 'Fealty', col: 5, row: 2, cost: 300, pre: ['Defensive Tactics'], cards: [['Serfdom', E], ['Feudal Contract', M]] },
  { civ: 'Civil Service', name: 'Bureaucracy', col: 5, row: 4, cost: 300, pre: ['Defensive Tactics', 'Recorded History'], cards: [['Meritocracy', E], ['Retainers', M]] },
  { civ: 'Mercenaries', name: 'Sellswords', col: 6, row: 0, cost: 340, pre: ['Military Training', 'Feudalism'], cards: [['Professional Army', M], ['Sack', M]] },
  { civ: 'Medieval Faires', name: 'Market Fairs', col: 6, row: 2, cost: 420, pre: ['Feudalism'], cards: [['Aesthetics', E], ['Medina Quarter', E], ['Trade Confederation', E]] },
  { civ: 'Guilds', name: 'Brotherhoods', col: 6, row: 4, cost: 420, pre: ['Feudalism', 'Civil Service'], cards: [['Craftsmen', E], ['Town Charters', E], ['Traveling Merchants', E]] },
  { civ: 'Divine Right', name: 'Anointed Crown', col: 6, row: 6, cost: 340, pre: ['Civil Service', 'Theology'], govs: ['Monarchy'], cards: [['Chivalry', M], ['Gothic Architecture', E]] },
  // Renaissance
  { civ: 'Exploration', name: 'Far Voyages', col: 7, row: 0, cost: 440, pre: ['Mercenaries', 'Medieval Faires'], govs: ['Merchant Republic'], cards: [['Press Gangs', M], ['Colonial Offices', E]] },
  { civ: 'Humanism', name: 'The New Learning', col: 7, row: 2, cost: 600, pre: ['Medieval Faires', 'Guilds'], cards: [['Frescoes', W], ['Invention', W]] },
  { civ: 'Diplomatic Service', name: 'Envoyship', col: 7, row: 4, cost: 600, pre: ['Guilds'], cards: [['Machiavellianism', D], ['Wisselbanken', D]] },
  { civ: 'Reformed Church', name: 'Reformation', col: 7, row: 6, cost: 440, pre: ['Divine Right'], govs: ['Theocracy'], cards: [['Simultaneum', E]] },
  { civ: 'Mercantilism', name: 'Trade Balance', col: 8, row: 1, cost: 720, pre: ['Humanism'], cards: [['Logistics', M], ['Triangular Trade', E]] },
  { civ: 'The Enlightenment', name: 'Age of Reason', col: 8, row: 4, cost: 720, pre: ['Diplomatic Service'], cards: [['Free Market', E], ['Liberalism', E], ['Rationalism', E]] },
  // Industrial
  { civ: 'Colonialism', name: 'Overseas Holdings', col: 9, row: 0, cost: 800, pre: ['Mercantilism'], cards: [['Colonial Taxes', E], ['Raj', D]] },
  { civ: 'Civil Engineering', name: 'Public Building', col: 9, row: 2, cost: 1010, pre: ['Mercantilism'], cards: [['Public Works', E], ['Skyscrapers', E]] },
  { civ: 'Nationalism', name: 'Fatherland', col: 9, row: 4, cost: 1010, pre: ['The Enlightenment'], cards: [['Grande Armee', M], ['National Identity', M]] },
  { civ: 'Opera and Ballet', name: 'Grand Stages', col: 9, row: 6, cost: 800, pre: ['The Enlightenment'], cards: [['Symphonies', W], ['Grand Opera', E]] },
  { civ: 'Natural History', name: 'Collections', col: 10, row: 0, cost: 1050, pre: ['Colonialism'] },
  { civ: 'Urbanization', name: 'City Growth', col: 10, row: 2, cost: 1210, pre: ['Civil Engineering', 'Nationalism'], cards: [['Public Transport', E], ['Military Research', M]] },
  { civ: 'Scorched Earth', name: 'Burnt Fields', col: 10, row: 5, cost: 1210, pre: ['Nationalism'], cards: [['Total War', M], ['Military Organization', M]] },
  // Modern
  { civ: 'Conservation', name: 'Stewardship', col: 11, row: 0, cost: 1540, pre: ['Natural History', 'Urbanization'], cards: [['Resource Management', E]] },
  { civ: 'Capitalism', name: 'Free Capital', col: 11, row: 2, cost: 1580, pre: ['Urbanization'], cards: [['Market Economy', D], ['Laissez-Faire', W]] },
  { civ: 'Mass Media', name: 'Broadsheets', col: 11, row: 4, cost: 1540, pre: ['Urbanization'], cards: [['Propaganda', D]] },
  { civ: 'Mobilization', name: 'Call to Arms', col: 11, row: 6, cost: 1540, pre: ['Urbanization'], cards: [['Levee en Masse', M]] },
  { civ: 'Ideology', name: 'Creeds', col: 12, row: 5, cost: 1640, pre: ['Mass Media', 'Mobilization'] },
  { civ: 'Nuclear Program', name: 'Atom Project', col: 14, row: 0, cost: 1715, pre: ['Ideology'], cards: [['Nobel Prize', W], ['Nuclear Espionage', D]] },
  { civ: 'Suffrage', name: 'The Vote', col: 13, row: 3, cost: 1640, pre: ['Ideology'], govs: ['Democracy'], cards: [['New Deal', E]] },
  { civ: 'Totalitarianism', name: 'Iron Rule', col: 13, row: 5, cost: 1640, pre: ['Ideology'], govs: ['Fascism'], cards: [['Martial Law', M], ['Third Alternative', E]] },
  { civ: 'Class Struggle', name: 'Workers\' Cause', col: 13, row: 7, cost: 1640, pre: ['Ideology'], govs: ['Communism'], cards: [['Collectivization', E], ['Defense of the Motherland', M]] },
  // Atomic
  { civ: 'Cultural Heritage', name: 'Heritage', col: 12, row: 0, cost: 1955, pre: ['Conservation'], cards: [['Heritage Tourism', E]] },
  { civ: 'Cold War', name: 'Long Standoff', col: 13, row: 1, cost: 2185, pre: ['Ideology'], cards: [['Containment', D], ['International Waters', M], ['Second Strike', M], ['Cryptography', D]] },
  { civ: 'Professional Sports', name: 'Great Games', col: 14, row: 6, cost: 2185, pre: ['Ideology'], cards: [['Sports Media', E]] },
  { civ: 'Rapid Deployment', name: 'Swift Response', col: 14, row: 1, cost: 2415, pre: ['Cold War'], cards: [['Military First', M], ['After Action Reports', W]] },
  { civ: 'Space Race', name: 'Star Reach', col: 14, row: 3, cost: 2415, pre: ['Cold War'], cards: [['Integrated Space Cell', M], ['Satellite Broadcasts', E]] },
  // Information
  { civ: 'Environmentalism', name: 'Green Pact', col: 15, row: 0, cost: 2880, pre: ['Cultural Heritage', 'Rapid Deployment'] },
  { civ: 'Globalization', name: 'One World', col: 15, row: 2, cost: 2880, pre: ['Rapid Deployment', 'Space Race'], cards: [['Strategic Air Force', M], ['Ecommerce', E], ['International Space Agency', D]] },
  { civ: 'Social Media', name: 'Open Networks', col: 15, row: 5, cost: 2880, pre: ['Professional Sports', 'Space Race'], cards: [['Online Communities', E], ['Collective Activism', W], ['Communications Office', D]] },
  { civ: 'Near Future Governance', name: 'Tomorrow\'s Order', col: 16, row: 2, cost: 3100, pre: ['Environmentalism', 'Globalization'] },
  // Future (folded into the last era)
  { civ: 'Venture Politics', name: 'Venture Rule', col: 17, row: 0, cost: 3000, pre: ['Near Future Governance'], govs: ['Corporate Libertarianism'] },
  { civ: 'Distributed Sovereignty', name: 'Shared Sovereignty', col: 17, row: 1, cost: 3000, pre: ['Near Future Governance'], govs: ['Digital Democracy'] },
  { civ: 'Optimization Imperative', name: 'Calculated Rule', col: 17, row: 2, cost: 3000, pre: ['Near Future Governance'], govs: ['Synthetic Technocracy'] },
  { civ: 'Information Warfare', name: 'Signal War', col: 17, row: 3, cost: 3300, pre: ['Social Media'], cards: [['Integrated Attack Logistics', M], ['Rabblerousing', D]] },
  { civ: 'Global Warming Mitigation', name: 'Cooling Accord', col: 17, row: 4, cost: 3300, pre: ['Environmentalism'], cards: [['Carbon Recapture', E]] },
  { civ: 'Cultural Hegemony', name: 'Soft Empire', col: 17, row: 5, cost: 3300, pre: ['Social Media'], cards: [['Hallyu', E], ['Non-State Actors', D]] },
  { civ: 'Smart Power Doctrine', name: 'Smart Power', col: 17, row: 6, cost: 3300, pre: ['Social Media'], cards: [['Diplomatic Capital', D], ['Global Coalition', D]] },
  { civ: 'Exodus Imperative', name: 'Exodus', col: 17, row: 7, cost: 3300, pre: ['Globalization'], cards: [['Aerospace Contractors', E], ['Space Tourism', E]] },
  { civ: 'Future Civic', name: 'Next Chapter', col: 18, row: 4, cost: 3500, pre: ['Venture Politics', 'Distributed Sovereignty', 'Optimization Imperative', 'Information Warfare', 'Global Warming Mitigation', 'Cultural Hegemony', 'Smart Power Doctrine', 'Exodus Imperative'] },
];

export const CIV6_CIVIC_SCALE = CIV6_TREE_SCALE;
/** The Culture tree becomes the Civ 6 civics; what it held goes to the civics of its era. */
export function applyCiv6Civics(c0: Content): Content {
  const c: Content = { ...c0, knowledge: { ...c0.knowledge } };
  const old = Object.values(c0.knowledge).filter(k => k.tree === 'culture');
  if (!old.length) return c0;
  const T = Math.max(1, ...old.map(k => k.tier));
  const eraOf = (tier: number) => T === 1 ? 1 : Math.min(8, Math.max(1, 1 + Math.round((tier - 1) * 7 / (T - 1))));
  // every discovery of the old tree (bundled ones too) goes to the civic of its era with the fewest so far
  const plan: KnowledgeDef[][] = CIV6_CIVICS.map(() => []);
  for (const k of [...old].sort((a, b) => a.tier - b.tier || a.id.localeCompare(b.id, undefined, { numeric: true }))) {
    const era = eraOf(k.tier);
    const pool = CIV6_CIVICS.map((_, i) => i).filter(i => CIV6_CIVIC_ERA[CIV6_CIVICS[i].col] === era);
    const i = (pool.length ? pool : [0]).sort((a, b) => plan[a].length - plan[b].length || a - b)[0];
    plan[i].push(k);
  }
  const idOf = new Map(CIV6_CIVICS.map((t, i) => [t.civ, `c6c${i}`]));
  const oldTo = new Map<string, string>();
  for (const k of old) delete c.knowledge[k.id];
  CIV6_CIVICS.forEach((t, i) => {
    const id = `c6c${i}`, tier = CIV6_CIVIC_ERA[t.col];
    const sources = t.pre.length ? t.pre.map(p => `knowledge:${idOf.get(p)}`) : ['everything'];
    const related = [...t.pre.map(p => idOf.get(p)!), ...CIV6_CIVICS.filter(x => x.pre.includes(t.civ)).map(x => idOf.get(x.civ)!)];
    const base = { tier, related, sources, model: t.civ, col: t.col, row: t.row, cost: Math.max(2, Math.round(t.cost * CIV6_CIVIC_SCALE)), tree: 'culture' as const };
    const [first, ...more] = plan[i];
    if (!first) { c.knowledge[id] = { id, name: t.name, kind: 'bonus', unlocks: { effects: [] }, text: 'A step on the way: it opens later civics.', ...base }; return; }
    oldTo.set(first.id, id);
    c.knowledge[id] = { id, name: t.name, kind: first.kind, unlocks: first.unlocks, text: first.text, ...base };
    if (more.length) c.knowledge[id].bundle = more.map((_, j) => `${id}m${j}`);
    more.forEach((k, j) => {
      const mid = `${id}m${j}`;
      oldTo.set(k.id, mid);
      c.knowledge[mid] = { id: mid, name: k.name, kind: k.kind, unlocks: k.unlocks, text: k.text, tier, related: [id], sources, partOf: id, tree: 'culture' };
    });
  });
  // what pointed at the old discoveries points at where they went
  c.effects = Object.fromEntries(Object.entries(c0.effects).map(([id, e]) => [id, e.conditions.some(x => x.kind === 'knows' && oldTo.has(x.knowledge))
    ? { ...e, conditions: e.conditions.map(x => x.kind === 'knows' && oldTo.has(x.knowledge) ? { ...x, knowledge: oldTo.get(x.knowledge)! } : x) } : e]));
  for (const k of Object.values(c.knowledge)) if (k.tree !== 'culture') {
    const fix = (s: string) => s.startsWith('knowledge:') && oldTo.has(s.slice(10)) ? `knowledge:${oldTo.get(s.slice(10))}` : s;
    if (k.sources.some(s => s !== fix(s)) || k.related.some(r => oldTo.has(r))) c.knowledge[k.id] = { ...k, sources: [...new Set(k.sources.map(fix))], related: [...new Set(k.related.map(r => oldTo.get(r) ?? r))] };
  }
  // Civ 6 governments: each government and card names its civic's discovery, and the civic says what it brings
  if (c0.governments && Object.values(c0.governments.governments).some(g => g.civic)) {
    const res = (m?: string) => m && idOf.has(m) ? idOf.get(m) : m;
    const govs = Object.fromEntries(Object.entries(c0.governments.governments).map(([id, g]) => [id, { ...g, civic: res(g.civic) }]));
    const cards = Object.fromEntries(Object.entries(c0.governments.cards).map(([id, x]) => [id, { ...x, civic: res(x.civic) }]));
    c.governments = { governments: govs, cards };
    for (const [m, id] of idOf) {
      const gs = Object.values(govs).filter(g => g.civic === id).map(g => g.name), cs = Object.values(cards).filter(x => x.civic === id).map(x => x.name);
      if (!gs.length && !cs.length) continue;
      const k = c.knowledge[id], extra = `${gs.length ? `Brings the government${gs.length > 1 ? 's' : ''} ${gs.join(', ')}. ` : ''}${cs.length ? `Policy cards: ${cs.join(', ')}.` : ''}`.trim();
      c.knowledge[id] = { ...k, text: k.text.startsWith('A step on the way') ? extra : `${k.text} ${extra}` };
      void m;
    }
  }
  if (c0.policies) c.policies = { ...c0.policies, policies: Object.fromEntries(Object.entries(c0.policies.policies).map(([id, p]) => [id, p.culture && oldTo.has(p.culture) ? { ...p, culture: oldTo.get(p.culture) } : p])) };
  return c;
}
