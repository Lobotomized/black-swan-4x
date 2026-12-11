import { expect, it } from 'vitest';
import { buildingCard } from '../src/client/cards';
import { IncomeGuide, incomeHint, incomeLines, needsLearningChoice, optionIncome } from '../src/client/treeIncome';
import { viewFor } from '../src/core/view';
import { createGame } from '../src/gen/game';

const setup = { seed: 31, players: [{ isAI: false }, { isAI: true }] };
const schools = (settlerStart = false) => createGame({ ...setup, prebuilt: 'schools', mechanics: { settlerStart } });
const pending = new Map<number, string | null>();

it('replaces a shown suggestion with actual income for one turn and isolates dismissals', () => {
  const guide = new IncomeGuide(), s = schools(), v = viewFor(s, 0);
  const c = v.cities.find(x => x.mine)!, school = c.buildOptions!.find(o => o.label === 'School of Nature')!;
  expect(guide.notice(v, 'nature', pending)?.build).toBe(school.id);
  guide.dismiss(0, 'holy');
  expect(guide.notice(v, 'holy', pending)).toBeUndefined();
  expect(guide.notice(viewFor(s, 1), 'holy', pending)).toBeDefined();
  s.cities[c.id].buildings.push(school.id.slice(9));
  const funded = viewFor(s, 0);
  guide.update(funded);
  expect(guide.notice(funded, 'nature', pending)?.text).toBe('You now earn 2 Nature per turn.');
  funded.turn++;
  guide.update(funded);
  expect(guide.notice(funded, 'nature', pending)).toBeUndefined();
  guide.reset();
  expect(guide.notice(v, 'holy', pending)).toBeDefined();
});

it('asks only the tree that has started earning more than one per turn', () => {
  const s = schools(), v = viewFor(s, 0), city = v.cities.find(c => c.mine)!;
  const school = city.buildOptions!.find(o => o.label === 'School of Nature')!;
  s.cities[city.id].build = school.id;
  const needsPick = () => viewFor(s, 0).lanes.filter(l => needsLearningChoice(l, '')).map(l => l.name);
  expect(needsPick()).toEqual([]);
  s.cities[city.id].build = null;
  s.cities[city.id].buildings.push(school.id.slice(9));
  expect(needsPick()).toEqual(['Nature']);
  const lane = viewFor(s, 0).lanes.find(l => l.name === 'Nature')!;
  expect(needsLearningChoice(lane, 'already-chosen')).toBe(false);
  lane.ponder.power = 1;
  expect(needsLearningChoice(lane, '')).toBe(false);
});

it('uses the same threshold for pondering, without asking when no topics remain', () => {
  const v = viewFor(createGame({ ...setup, mechanics: { science: false } }), 0);
  v.ponder.power = 1;
  expect(needsLearningChoice(v, '')).toBe(false);
  v.ponder.power = 2;
  expect(needsLearningChoice(v, '')).toBe(true);
  v.ponder.topics = [];
  expect(needsLearningChoice(v, '')).toBe(false);
});

it('connects the production row, building card and zero-income hint to the same tree', () => {
  const s = schools(), v = viewFor(s, 0), c = v.cities.find(c => c.mine)!;
  const o = c.buildOptions!.find(o => o.label === 'School of Nature')!;
  expect(incomeLines(v, optionIncome(v, o))[0].yield).toBe('+2 Nature per turn');
  const purpose = 'Nature is the resource with which you learn skills in the Nature knowledge tree.';
  expect(buildingCard(v, o.id.slice(9))).toContain(`+2 Nature per turn. ${purpose}`);
  expect(v.lanes.find(l => l.id === 'nature')!.atlas!.find(n => n.name === 'Moonwell')!.does).toContain(`+3 Nature per turn. ${purpose}`);
  expect(incomeHint(v, 'nature', pending)).toMatchObject({ city: c.id, build: o.id, text: expect.stringContaining(`Build School of Nature in ${c.name}`) });
  expect(incomeHint(v, 'nature', new Map([[c.id, o.id]]))?.text).toContain('queued');
  s.cities[c.id].build = o.id;
  const queued = viewFor(s, 0);
  expect(incomeHint(queued, 'nature', pending)?.text).toContain('queued');
  expect(incomeHint(queued, 'nature', new Map([[c.id, null]]))?.text).not.toContain('queued');
  o.blocked = 'no free building slot';
  expect(incomeHint(v, 'nature', pending)?.build).toBeUndefined();
  s.cities[c.id].buildings.push(o.id.slice(9));
  expect(incomeHint(viewFor(s, 0), 'nature', pending)).toBeUndefined();
});

it('explains the first step before a city exists without offering a nonexistent city button', () => {
  const hint = incomeHint(viewFor(schools(true), 0), 'death', pending);
  expect(hint?.text).toContain('Found a city, then build School of Death for +2 Death per turn');
  expect(hint?.city).toBeUndefined();
});

it('uses a custom tree name, its discovery mode and the actual passive yield of a unit', () => {
  const s = createGame({ ...setup, trees: [{ name: 'Lore', science: false }], mechanics: { settlerStart: false } });
  s.settings.trees![0].cityPower = 0;
  const effect = Object.values(s.content.effects).find(e => e.trigger === 'passive' && e.action.kind === 'treePower')!;
  s.content.units[s.content.settler].effects.push(effect.id);
  const v = viewFor(s, 0), lane = v.lanes[0], c = v.cities.find(c => c.mine)!;
  const unit = c.buildOptions!.find(o => o.id === `unit:${s.content.settler}`)!;
  expect(incomeLines(v, optionIncome(v, unit))[0].purpose).toBe('Lore is the resource with which you learn skills in the Lore knowledge tree.');
  expect(incomeHint(v, lane.id, new Map([[c.id, unit.id]]))?.text).toContain(`${unit.label} queued`);
});
