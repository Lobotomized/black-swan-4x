import { beforeEach, expect, it } from 'vitest';
import { Grid } from '../src/core/grid';
import { viewFor } from '../src/core/view';
import { createGame } from '../src/gen/game';
import { attackPreview, battleMath, clearFieldNotes, isWaiting, lastBattle, updateFieldNotes, waitUnit } from '../src/client/fieldNotes';

function setup() {
  const s = createGame({ seed: 51, players: [{ isAI: false }, { isAI: false }], mechanics: { fog: false, startUnits: true } });
  const v = viewFor(s, 0), g = new Grid(v.grid);
  const a = v.units.find(u => u.mine)!, b = v.units.find(u => !u.mine)!;
  v.units = [a, b]; b.tile = g.neighbors(a.tile)[0]; v.cities = [];
  return { v, g, a, b };
}
beforeEach(clearFieldNotes);
it('waits across turns and wakes only for a newly visible hostile in personal sight', () => {
  const { v, g, a, b } = setup();
  waitUnit(v, g, a); v.turn++;
  expect(updateFieldNotes(v, g)).toEqual([]);
  v.visible[b.tile] = false; updateFieldNotes(v, g);
  v.visible[b.tile] = true; v.players[b.owner].truceUntil = v.turn + 1;
  expect(updateFieldNotes(v, g)).toEqual([]);
  v.turn++; expect(updateFieldNotes(v, g)).toEqual([a.id]);
  expect(isWaiting(v.me, a.id)).toBe(false);
});
it('previews known faces, not a hidden defense die', () => {
  const { v, a, b } = setup();
  b.defense = [null, { value: 4 }];
  expect(attackPreview(v, a, b.tile, false)).toContain('Defense die: ?, 4');
  v.visible[b.tile] = false;
  expect(attackPreview(v, a, b.tile, false)).toContain('Defense die: unknown');
});
it('retains the last report per seat and explains modified rolls and assault ties', () => {
  const { v, g, a } = setup();
  const e = { turn: 1, kind: 'combat' as const, text: 'The walls held.', players: [0], tile: a.tile,
    data: { mode: 'assault', faceA: 4, ra: 6, faceB: 6, rb: 6 } };
  v.events = [e]; updateFieldNotes(v, g);
  v.events = []; updateFieldNotes(v, g);
  expect(lastBattle(0)).toEqual(e); expect(lastBattle(1)).toBeUndefined();
  expect(battleMath(e, false)).toBe('Attack 4 + 2 = 6 vs defense 6. Defender wins ties.');
  expect(battleMath(e, true)).toBe('');
});
