// The one list of how options depend on each other (src/core/mechanics.ts): sound, used by the setup, and
// an option whose parent is off leaves no trace at all.
import { describe, expect, it } from 'vitest';
import { MECHANIC_RULES, blockedBy, mechanicActive, settleSetup, type MechanicId } from '../src/core/mechanics';
import { DEFAULT_MECHANICS, MECHANIC_IDS, type Mechanics } from '../src/core/types';
import { createGame, resolveSetup } from '../src/gen/game';

const rules = Object.entries(MECHANIC_RULES) as [MechanicId, NonNullable<(typeof MECHANIC_RULES)[MechanicId]>][];
const players = [{ isAI: true }, { isAI: true }];

describe('the dependency list', () => {
  it('names only real options', () => {
    for (const [id, r] of rules) {
      expect(MECHANIC_IDS).toContain(id);
      for (const x of [...(r.requires ?? []), ...(r.requiresAny ?? []), ...(r.excludedBy ?? [])]) expect(MECHANIC_IDS, `${id} names ${x}`).toContain(x);
    }
  });
  it('has no loops', () => {
    const visit = (id: MechanicId, path: MechanicId[]): void => {
      expect(path, `loop through ${id}`).not.toContain(id);
      for (const x of [...(MECHANIC_RULES[id]?.requires ?? []), ...(MECHANIC_RULES[id]?.requiresAny ?? [])]) visit(x, [...path, id]);
    };
    for (const id of MECHANIC_IDS) visit(id, []);
  });
  it('an option is in play only with everything it needs', () => {
    const m: Mechanics = { ...DEFAULT_MECHANICS, civUnits: true, civCombat: true, health: true, sequential: false };
    expect(mechanicActive(m, 'civUnits')).toBe(false);
    m.sequential = true;
    expect(mechanicActive(m, 'civUnits')).toBe(true);
    expect(mechanicActive({ ...m, realtime: true }, 'realtime')).toBe(false);
    expect(mechanicActive({ ...m, civPacts: true, civTree: true, civTech: true, science: true, openTree: true }, 'civPacts')).toBe(false);
    expect(mechanicActive({ ...m, civPacts: true, civTree: true, civTech: true, science: true, openTree: true, lore: true }, 'civPacts')).toBe(true);
  });
  it('with every way to win off, Conquest comes back, and what hangs on it stays', () => {
    const m = settleSetup({ ...DEFAULT_MECHANICS, winConquest: false, winFood: true, food: false, civDomination: true });
    expect(m.winFood).toBe(false);
    expect(m.winConquest).toBe(true);
    expect(m.civDomination).toBe(true);
  });
});

describe('the setup follows it', () => {
  it('whatever is rolled, nothing out of play is left on', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const m = resolveSetup({ seed, mechanics: Object.fromEntries(MECHANIC_IDS.map(id => [id, 'random'])) }).mechanics;
      for (const id of MECHANIC_IDS) if (m[id]) expect(mechanicActive(m, id), `seed ${seed}: ${id}`).toBe(true);
    }
  });
  for (const [id, r] of rules) {
    const parent = r.requires?.[0] ?? r.requiresAny?.[0];
    if (!parent) continue;
    it(`${id} with ${parent} off is the same match as ${id} off`, () => {
      // everything else on (turn by turn, so the battle options can be in play), the parent off
      const base: Partial<Mechanics> = { ...Object.fromEntries(MECHANIC_IDS.map(x => [x, true])), realtime: false, draft: false, [parent]: false };
      if (r.requiresAny) for (const x of r.requiresAny) base[x] = false;
      const a = createGame({ seed: 77, players, mechanics: { ...base, [id]: true } });
      const b = createGame({ seed: 77, players, mechanics: { ...base, [id]: false } });
      expect(a.settings.mechanics![id]).toBe(false);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    });
  }
});

describe('the menu follows it', () => {
  it('greys an option out only when what it needs is surely off', () => {
    expect(blockedBy({ sequential: false }, 'health')).toBe('sequential');
    expect(blockedBy({ sequential: 'random' }, 'health')).toBeUndefined();
    expect(blockedBy({ sequential: true }, 'health')).toBeUndefined();
    // a grandparent counts too
    expect(blockedBy({ sequential: false, health: true, civCombat: true }, 'civUnits')).toBe('civCombat');
    expect(blockedBy({ sequential: true }, 'realtime')).toBe('sequential');
    expect(blockedBy({ peace: false, trade: false, lore: false, openTree: true, science: true, civTech: true, civTree: true }, 'civPacts')).toBe('peace');
    expect(blockedBy({ peace: false, trade: 'random', lore: false, openTree: true, science: true, civTech: true, civTree: true }, 'civPacts')).toBeUndefined();
  });
});
