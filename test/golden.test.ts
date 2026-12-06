// Golden matches: a fixed set of AI-played matches across many mixes of options, each reduced to fingerprints
// of its content, its state every few turns, and every player's view. A refactor that is meant to change nothing
// must leave every fingerprint as it was. When a change is meant to alter play, regenerate with
//   UPDATE_GOLDEN=1 npx vitest run test/golden.test.ts
// and say in the commit why the matches changed.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, afterAll } from 'vitest';
import { cases, play } from './golden-cases';

const FILE = fileURLToPath(new URL('./golden.json', import.meta.url));
const UPDATE = !!process.env.UPDATE_GOLDEN;
const saved: Record<string, string[]> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
const fresh: Record<string, string[]> = {};

describe('golden matches play exactly as before', () => {
  for (const c of cases) {
    it(c.name, () => {
      const got = play(c);
      fresh[c.name] = got;
      if (UPDATE) return;
      expect(saved[c.name], `no golden record for "${c.name}": run with UPDATE_GOLDEN=1`).toBeDefined();
      expect(got).toEqual(saved[c.name]);
    }, 120000);
  }
  afterAll(() => { if (UPDATE) writeFileSync(FILE, JSON.stringify(fresh, null, 1) + '\n'); });
});
