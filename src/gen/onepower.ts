// One Power die: a pass over the content that gives every unit a single die, its Power, rolled both to attack and
// to defend (one strength, as in Civilization V). The Power die blends the unit's two dice face by face, so a unit
// keeps about the average of its attack and its defense. Abilities that named either die name the Power die.
// The engine keeps a unit's two dice the same from then on (see onePowerOn in the engine).
import type { Action, Content, Die, Face } from '../core/types';

/** the two dice blended into one: as many faces as the larger, each the rounded mean of the matching faces (low to high) */
export function blendDice(a: Die, d: Die): Die {
  if (!a.length) return d.map(f => ({ ...f }));
  if (!d.length) return a.map(f => ({ ...f }));
  const sa = [...a].sort((x, y) => x.value - y.value), sd = [...d].sort((x, y) => x.value - y.value);
  const n = Math.max(sa.length, sd.length);
  const out: Die = [];
  for (let i = 0; i < n; i++) {
    const fa = sa[Math.floor(i * sa.length / n)], fd = sd[Math.floor(i * sd.length / n)];
    const face: Face = { value: Math.max(1, Math.round((fa.value + fd.value) / 2)) };
    const effect = fa.effect ?? fd.effect;
    if (effect) face.effect = effect;
    out.push(face);
  }
  return out;
}

/** "Attack Die" and "Defense face" in a text become "Power Die" and "Power face" */
export const powerText = (t: string) => t.replace(/\b(Attack|Defense) (Die|face)/g, 'Power $2');

const toPower = (a: Action): Action => ('die' in a && a.die === 'defense' ? { ...a, die: 'attack' } as Action : a);

export function applyOnePower(c: Content): Content {
  const units = Object.fromEntries(Object.entries(c.units).map(([id, u]) => {
    const power = blendDice(u.attack, u.defense);
    return [id, { ...u, attack: power, defense: power.map(f => ({ ...f })) }];
  }));
  const effects = Object.fromEntries(Object.entries(c.effects).map(([id, e]) => [id, { ...e, action: toPower(e.action), text: powerText(e.text) }]));
  const techs = Object.fromEntries(Object.entries(c.techs).map(([k, list]) => [k, list.map(t => ({ ...t, action: toPower(t.action), text: powerText(t.text) }))]));
  const knowledge = Object.fromEntries(Object.entries(c.knowledge).map(([id, k]) => [id, k.text ? { ...k, text: powerText(k.text) } : k]));
  return { ...c, units, effects, techs, knowledge };
}
