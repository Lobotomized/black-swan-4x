// Roster units can name their own dice faces (attackDie / defenseDie); left out, the dice come from str / rs as before.
import { describe, expect, it } from 'vitest';
import { PRESETS, presetMechanics } from '../src/core/presets';
import { createGame } from '../src/gen/game';
import { validateContent } from '../src/gen/content';
import { CIV_ROSTER } from '../src/gen/civunits';
import { CIV6_ROSTER, CIV6_STR } from '../src/gen/civ6units';

const civ5 = PRESETS.find(p => p.id === 'civilization')!;
const civ6Mix = () => ({ ...presetMechanics(civ5), civTech: true, civTree: false, civUnits: false, civBuildings: false, civWonders: false, civTechYields: false, civEmbark: false, civRoads: false, civWorkerActions: false, civPacts: false, civ6Tree: true, civ6Units: true, civ6Combat: true, onePower: false } as const);
const game5 = () => createGame({ seed: 7101, players: [{ isAI: true }, { isAI: true }], mechanics: { ...presetMechanics(civ5), onePower: false }, prebuilt: 'civ', shape: 'hex' });
const unitNamed = (s: ReturnType<typeof createGame>, name: string) => Object.values(s.content.units).find(u => u.name === name)!;
const faces = (d: { value: number }[]) => d.map(f => f.value);

function withDice<T>(spec: { attackDie?: number[]; defenseDie?: number[] }, a: number[] | undefined, d: number[] | undefined, run: () => T): T {
  spec.attackDie = a; spec.defenseDie = d;
  try { return run(); } finally { delete spec.attackDie; delete spec.defenseDie; }
}

describe('Custom dice on roster units', () => {
  it('uses the hand-picked faces when a unit names them', () => {
    const club = CIV_ROSTER.find(s => s.name === 'Clubmen')!;
    const s = withDice(club, [2, 3, 4, 4, 5, 20], [1, 1, 9], game5);
    expect(validateContent(s.content)).toEqual([]);
    const u = unitNamed(s, 'Clubmen');
    expect(faces(u.attack)).toEqual([2, 3, 4, 4, 5, 20]);
    expect(faces(u.defense)).toEqual([1, 1, 9]);
    expect(u.tags).toContain('fierce'); // attack averages more than defense
  });

  it('builds the other die from the numbers when only one is named', () => {
    const club = CIV_ROSTER.find(s => s.name === 'Clubmen')!;
    const before = unitNamed(game5(), 'Clubmen');
    const u = unitNamed(withDice(club, [1, 2, 3], undefined, game5), 'Clubmen');
    expect(faces(u.attack)).toEqual([1, 2, 3]);
    expect(faces(u.defense)).toEqual(faces(before.defense));
  });

  it('leaves every unit as before when no dice are named', () => {
    const a = game5(), b = game5();
    expect(CIV_ROSTER.some(s => s.attackDie || s.defenseDie)).toBe(false);
    expect(Object.values(a.content.units).map(u => [faces(u.attack), faces(u.defense)])).toEqual(Object.values(b.content.units).map(u => [faces(u.attack), faces(u.defense)]));
    expect(faces(unitNamed(a, 'Clubmen').attack)).toEqual([6, 7, 8, 8, 9, 10]);
  });

  it('scales the faces like str on the Civ 6 roster', () => {
    const spec = CIV6_ROSTER.find(s => s.basic && s.cls === 'melee') ?? CIV6_ROSTER[0];
    const s = withDice(spec, [10, 20, 30], undefined, () => createGame({ seed: 7102, players: [{ isAI: true }, { isAI: true }], mechanics: civ6Mix(), prebuilt: 'civ', shape: 'hex' }));
    expect(faces(unitNamed(s, spec.name).attack)).toEqual([10, 20, 30].map(v => Math.round(v / CIV6_STR)));
  });
});

describe('Custom dice with one Power die', () => {
  it('blends the hand-picked faces into the one die, as it does the built ones', () => {
    const club = CIV_ROSTER.find(s => s.name === 'Clubmen')!;
    const s = withDice(club, [2, 3, 4, 4, 5, 20], [1, 1, 9], () => createGame({ seed: 7101, players: [{ isAI: true }, { isAI: true }], mechanics: { ...presetMechanics(civ5), onePower: true }, prebuilt: 'civ', shape: 'hex' }));
    const u = unitNamed(s, 'Clubmen');
    expect(faces(u.attack)).toEqual(faces(u.defense));
    expect(faces(u.attack)).not.toEqual([6, 7, 8, 8, 9, 10]);
  });
});
