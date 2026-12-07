// The route preview's turn count: a unit out of moves (moves at once) only starts next turn.
import { describe, expect, it } from 'vitest';
import { stepsThisTurn, turnStops } from '../src/client/turnplan';

const turns = (len: number, u: { movement: number; movesLeft?: number }) => turnStops(len, u.movement, stepsThisTurn(u)).length;

describe('route turn count', () => {
  it('a unit with no moves left needs one more turn', () => {
    expect(turns(1, { movement: 2, movesLeft: 0 })).toBe(2);
    expect(turns(2, { movement: 2, movesLeft: 0 })).toBe(2);
    expect(turns(3, { movement: 2, movesLeft: 0 })).toBe(3);
    // no ring this turn: it stays where it is
    expect(turnStops(3, 2, 0)).toEqual([0, 2, 3]);
  });
  it('counts the moves left this turn', () => {
    expect(turns(1, { movement: 2, movesLeft: 1 })).toBe(1);
    expect(turns(2, { movement: 2, movesLeft: 1 })).toBe(2);
    expect(turns(3, { movement: 2, movesLeft: 1 })).toBe(2);
    expect(turnStops(3, 2, 1)).toEqual([1, 3]);
    // half a move left (roads) still allows a step
    expect(turns(1, { movement: 2, movesLeft: 0.5 })).toBe(1);
  });
  it('a unit that has not moved counts as before', () => {
    for (const m of [1, 2, 3]) for (let len = 1; len <= 9; len++) {
      expect(turns(len, { movement: m })).toBe(Math.ceil(len / m));
      expect(turns(len, { movement: m, movesLeft: m })).toBe(Math.ceil(len / m));
    }
  });
});
