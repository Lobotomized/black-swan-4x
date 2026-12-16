import { describe, expect, it } from 'vitest';
import { viewFor } from '../src/core/view';
import { createGame, PLAYER_COLORS } from '../src/gen/game';
import { armsOf, bannerSvg, inkedView, REALM_INKS } from '../src/client/realmInks';
import { mapSeason } from '../src/client/seasonalMap';

describe('Realm inks and banners', () => {
  it('turns each realm colour into its ink and changes nothing else in the view', () => {
    const s = createGame({ seed: 4, players: [{ isAI: false }, { isAI: true }, { isAI: true }] });
    const v = viewFor(s, 0), inked = inkedView(v);
    inked.players.forEach((p, i) => expect(p.color).toBe(REALM_INKS[PLAYER_COLORS.indexOf(v.players[i].color)].color));
    expect(v.players[0].color).toBe(PLAYER_COLORS[0]); // the view it came from is left alone
    expect({ ...inked, players: v.players }).toEqual(v);
  });
  it('gives every realm of a match its own arms, the same for the same seed', () => {
    for (const seed of [1, 2, 99]) {
      const arms = REALM_INKS.map((ink, i) => armsOf(seed, i, ink.color));
      expect(new Set(arms.map(a => a.division)).size).toBe(6);
      expect(new Set(arms.map(a => a.charge)).size).toBe(6);
      expect(armsOf(seed, 3, '#000')).toEqual(armsOf(seed, 3, '#000'));
    }
    expect(bannerSvg(armsOf(1, 0, REALM_INKS[0].color))).toContain(REALM_INKS[0].color);
  });
});

describe('Seasonal map', () => {
  it('follows the Seasons option when it is on, else a 16-turn year', () => {
    expect(mapSeason({ turn: 1, season: null })).toBe('spring');
    expect(mapSeason({ turn: 9, season: null })).toBe('autumn');
    expect(mapSeason({ turn: 13, season: null })).toBe('winter');
    expect(mapSeason({ turn: 1, season: { name: 'winter', turnsLeft: 2, length: 5 } })).toBe('winter');
  });
});
