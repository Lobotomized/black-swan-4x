// Religion: the game tells you when your faith is enough for a pantheon or a religion.
import { describe, expect, it } from 'vitest';
import { faithNewlyReady, faithReady, faithReadyText } from '../src/client/faithready';
import { createGame } from '../src/gen/game';
import { viewFor } from '../src/core/view';
import { FOUND_COST, PANTHEON_COST } from '../src/core/engine';

const game = (mechanics: Record<string, boolean>) => createGame({ seed: 1900, players: [{ isAI: true }, { isAI: true }], mechanics });
const short = { pantheonProblem: `needs ${PANTHEON_COST} faith`, foundProblem: 'take a pantheon first' };

describe('faith ready', () => {
  it('is ready for a pantheon once there is enough faith', () => {
    expect(faithReady(short, null)).toBeNull();
    expect(faithReady({ pantheonProblem: '', foundProblem: 'take a pantheon first' }, null)).toBe('pantheon');
  });
  it('is ready to found a religion after the pantheon', () => {
    expect(faithReady({ pantheon: 'production', pantheonProblem: 'you already have a pantheon', foundProblem: `needs ${FOUND_COST} faith` }, null)).toBeNull();
    expect(faithReady({ pantheon: 'production', pantheonProblem: 'you already have a pantheon', foundProblem: '' }, null)).toBe('found');
  });
  it('stays quiet when the choice is made, the religion founded, or all religions are taken', () => {
    expect(faithReady({ pantheonProblem: '', foundProblem: 'take a pantheon first' }, { pantheon: 'thought' })).toBeNull();
    expect(faithReady({ pantheon: 'production', founder: 'gold', pantheonProblem: 'x', foundProblem: 'you already have a religion' }, null)).toBeNull();
    expect(faithReady({ pantheon: 'production', pantheonProblem: 'x', foundProblem: 'all 2 religions of this world are founded' }, null)).toBeNull();
    expect(faithReady(undefined, null)).toBeNull();
  });
  it('tells you only when it is new', () => {
    expect(faithNewlyReady(null, 'pantheon')).toBe(true);
    expect(faithNewlyReady('pantheon', 'pantheon')).toBe(false);
    expect(faithNewlyReady('pantheon', 'found')).toBe(true);
    expect(faithNewlyReady('found', null)).toBe(false);
    expect(faithReadyText('pantheon')).toMatch(/pantheon/);
    expect(faithReadyText('found')).toMatch(/religion/);
  });
  it('follows the view of a real match', () => {
    const s = game({ religion: true });
    const p = s.players[0];
    expect(faithReady(viewFor(s, 0).faith, null)).toBeNull();
    p.faith = { amount: PANTHEON_COST };
    expect(faithReady(viewFor(s, 0).faith, null)).toBe('pantheon');
    p.faith = { amount: FOUND_COST, pantheon: 'production' };
    expect(faithReady(viewFor(s, 0).faith, null)).toBe('found');
  });
  it('never fires with Religion off', () => {
    const s = game({});
    expect(viewFor(s, 0).faith).toBeUndefined();
    expect(faithReady(viewFor(s, 0).faith, null)).toBeNull();
  });
});
