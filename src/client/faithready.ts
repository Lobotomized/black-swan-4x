// The client: is there enough faith to take a pantheon or found a religion? No DOM here.

type FaithView = { pantheon?: unknown; founder?: unknown; pantheonProblem: string; foundProblem: string };

/** What your faith can buy right now and you haven't chosen yet: a pantheon, a religion, or nothing. */
export function faithReady(f: FaithView | undefined | null, pending: { pantheon?: unknown; found?: unknown } | null): 'pantheon' | 'found' | null {
  if (!f || pending?.pantheon || pending?.found) return null;
  if (!f.pantheon && !f.pantheonProblem) return 'pantheon';
  if (f.pantheon && !f.founder && !f.foundProblem) return 'found';
  return null;
}
/** The note shown when faith becomes enough. */
export function faithReadyText(what: 'pantheon' | 'found'): string {
  return what === 'pantheon' ? 'You have enough faith to take a pantheon.' : 'You have enough faith to found a religion.';
}
/** Say so only when it is new: nothing was ready on the turn before, or it was the other step. */
export function faithNewlyReady(before: 'pantheon' | 'found' | null, now: 'pantheon' | 'found' | null): boolean {
  return !!now && now !== before;
}
