// The client: how many turns a route takes, counting the moves a unit has left this turn. No DOM here.

/** The steps a unit can still take this turn: its moves left (moves at once), or its full movement. */
export function stepsThisTurn(u: { movement: number; movesLeft?: number }): number {
  return u.movesLeft === undefined ? Math.max(1, u.movement) : Math.max(0, Math.ceil(u.movesLeft - 1e-9));
}
/**
 * Where each turn's march ends along a route of `len` steps: for turn n (counting this one as 1), the number of
 * steps taken by its end. A unit with no moves left takes none this turn, so it gets there a turn later.
 */
export function turnStops(len: number, perTurn: number, first: number): number[] {
  const per = Math.max(1, perTurn), out: number[] = [];
  let done = Math.min(len, Math.max(0, first));
  out.push(done);
  while (done < len) { done = Math.min(len, done + per); out.push(done); }
  return out;
}
