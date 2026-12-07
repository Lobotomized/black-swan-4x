// The first Chronicle entry's words for the Civilization VI options (empty when none is in play).
import { mechanicOn } from '../core/base/helpers';
import type { GameState } from '../core/types';

export function civ6Words(state: GameState): string {
  const c = state.content, on = (id: Parameters<typeof mechanicOn>[1]) => mechanicOn(state, id);
  const parts: string[] = [];
  const techs = Object.values(c.knowledge).filter(k => !k.tree && !k.partOf && k.id.startsWith('c6t'));
  if (techs.length) parts.push(`the Civ 6 tech tree: ${techs.length} techs in that game's places, with its prerequisites and costs (no tech known at the start)`);
  const civics = Object.values(c.knowledge).filter(k => k.tree === 'culture' && !k.partOf && k.id.startsWith('c6c'));
  if (civics.length) parts.push(`Civ 6 civics: the Culture tree is ${civics.length} civics in that game's places, with its prerequisites and costs`);
  const g6 = c.governments ? Object.values(c.governments.governments).filter(g => g.model) : [];
  if (on('civ6Governments') && g6.length) parts.push(`Civ 6 governments: ${g6.length} governments with that game's slots and ${Object.values(c.governments!.cards).length} policy cards, each brought by its civic`);
  if (on('civ6Units')) parts.push(`the Civ 6 roster: ${Object.values(c.units).filter(u => u.civ).length} units by era with that game's strengths (÷ 2.5), ranges, moves, costs, resources and class bonuses${Object.values(c.units).some(u => u.civ && u.support) ? ', support units among them' : ''}`);
  if (on('civ6Combat')) parts.push('Civ 6 combat: damage 30 × e^(D / 25) from the difference of the strengths');
  if (on('civ6Buildings')) parts.push(`Civ 6 buildings: ${Object.values(c.buildings).filter(b => b.civ && !b.wonder).length} buildings with that game's numbers`);
  if (on('civ6Wonders') && on('wonders')) parts.push(`Civ 6 wonders: ${Object.values(c.buildings).filter(b => b.wonder && !b.natural).length} wonders in the roles of that game's`);
  if (on('districts') && c.districts) parts.push(`districts: ${Object.values(c.districts).map(d => d.name).join(', ')}, built on tiles and earning adjacency bonuses; one specialty district a city, and one more every 3 citizens`);
  if (on('builderCharges') && Object.values(c.units).some(u => u.canWork)) parts.push('builder charges: a Worker raises a work in one round, using one of its 3 charges');
  const boosted = Object.values(c.knowledge).filter(k => k.boost);
  if (on('boosts') && boosted.length) parts.push(`Eurekas and Inspirations: ${boosted.length} discoveries each have a feat that makes them 40% cheaper to research`);
  if (on('loyalty')) parts.push('loyalty: cities feel the pull of the citizens around them, and a city with none left declares for its neighbour');
  if (on('governors')) parts.push('governors: seven governors, appointed and promoted with titles earned by learning, each running a city');
  if (on('ages')) parts.push('golden and dark ages: historic moments earn era score, judged as each new era begins');
  if (on('envoys') && on('cityStates')) parts.push('envoys: city-states are won with envoys (one every 8 rounds), and the most envoys makes a suzerain');
  if (on('grievances')) parts.push('grievances: taking a realm\'s city earns its grievances, and 20 of them are a casus belli');
  if (on('alliances')) parts.push('alliances: realms at peace may ally for 30 turns, sharing sight and wars');
  if (on('emergencies')) parts.push('emergencies: taking a capital or a city-state calls the world against the taker');
  if (on('corps')) parts.push('corps and armies: two or three units of a type join into one stronger unit');
  if (on('traderRoads')) parts.push('trader roads: each new trade route lays a road between its cities');
  if (on('theology') && c.units.missionary) parts.push('religious units: faith buys Missionaries and Apostles, which spread religion and meet in theological combat');
  if (on('disasters')) parts.push(`natural disasters at intensity ${state.settings.disasters ?? 2}: storms, floods and eruptions strike now and then, and floods and eruptions leave richer land`);
  if (on('climate')) parts.push('climate change: industry warms the world through seven phases, disasters come oftener and the seas rise');
  if (on('tileWonders') && Object.values(c.buildings).some(b => b.wonder && b.site)) parts.push('wonders on tiles: each wonder stands on a tile of its city\'s land that fits it');
  return parts.map(p => `; ${p}`).join('');
}
