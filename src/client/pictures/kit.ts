// Parts shared by the Holy, Undead and Nature pictures: drawings set inside other drawings, whole figures, mounts and wings.
import { both, cut, holed, mirror, of, oval, tube, type Layer } from '../figureTools';

const r = (n: number) => +n.toFixed(2);
/** Move a path: scale by `k`, turn by `deg`, then shift. Knows absolute M L H V Q C Z and the ovals' relative a. */
function shift(d: string, k: number, deg: number, dx: number, dy: number): string {
  const c = Math.cos(deg * Math.PI / 180) * k, s = Math.sin(deg * Math.PI / 180) * k;
  const at = (x: number, y: number) => `${r(x * c - y * s + dx)} ${r(x * s + y * c + dy)}`;
  let x = 0, y = 0, out = '';
  for (const [, cmd, rest] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const v = (rest.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    if (cmd === 'Z') out += 'Z';
    else if (cmd === 'H') for (const n of v) { x = n; out += `L${at(x, y)}`; }
    else if (cmd === 'V') for (const n of v) { y = n; out += `L${at(x, y)}`; }
    else if (cmd === 'a') for (let i = 0; i < v.length; i += 7) { const [w, h, t, big, sweep, p, q] = v.slice(i, i + 7); x += p; y += q; out += `a${r(w * k)} ${r(h * k)} ${r(t + deg)} ${big} ${sweep} ${r(p * c - q * s)} ${r(p * s + q * c)}`; }
    else { const pts: string[] = []; for (let i = 0; i < v.length; i += 2) { x = v[i]; y = v[i + 1]; pts.push(at(x, y)); } out += cmd + pts.join(' '); }
  }
  return out;
}
/** A drawing set inside another: the middle of its box lands on (x, y), `k` times the size, turned by `deg`. */
export const put = (ls: Layer[] | Layer[][], k: number, x: number, y: number, deg = 0): Layer[] => {
  const a = deg * Math.PI / 180, dx = x - 12 * k * (Math.cos(a) - Math.sin(a)), dy = y - 12 * k * (Math.sin(a) + Math.cos(a));
  return (ls.flat() as Layer[]).map(l => ({ ...l, d: shift(l.d, k, deg, dx, dy) }));
};
/** Ink for paper and paper for ink: a drawing cut into a dark shape. */
export const inlay = (ls: Layer[] | Layer[][]): Layer[] => (ls.flat() as Layer[]).map(({ paper, m, ...l }) => paper ? l : { ...l, paper: true, m: 'cr' });
export const flip = (ls: Layer[] | Layer[][]): Layer[] => (ls.flat() as Layer[]).map(l => ({ ...l, d: mirror(l.d) }));
export const halo = (x = 12, y = 1.9, w = 4.2): Layer[] => holed(oval(x, y, w, w * 0.4), oval(x, y, w * 0.68, w * 0.2)).map(l => ({ ...l, m: 'go' }));

/** A person on foot, hands at (5, 15) and (19, 15), the head at (12, 5.6). */
export const man: Layer[] = [...of('sk', oval(12, 5.6, 2.9, 3.1)), ...of('le', tube([9.8, 16, 9, 22.4], 2.6), tube([14.2, 16, 15, 22.4], 2.6)), ...of('ti', 'M8 9.4H16L17 17H7Z', both(tube([15.4, 10.8, 18.6, 12.6, 19, 15], 2)))];
/** The same in a long robe. */
export const robed: Layer[] = [...of('sk', oval(12, 5.6, 2.9, 3.1)), ...of('ti', 'M8.6 9.4H15.4L18.6 23.4H5.4Z', both(tube([15, 10.8, 18.4, 12.6, 19, 15], 2.2)))];
/** A skeleton, hands at the same places. */
export const bones: Layer[] = [
  ...of('bo', oval(12, 4.6, 3.6, 3.4), 'M10 6.6H14V9.2H10Z', tube([12, 9, 12, 16], 1.1), 'M8.4 9.8H15.6V11H8.4Z', 'M8.8 12H15.2V13.1H8.8Z', 'M9.4 14.1H14.6V15.1H9.4Z', 'M8.8 16H15.2L13.8 18.2H10.2Z', both(tube([13.8, 17.4, 14.8, 20.2, 14.6, 23], 1.3), tube([15.4, 10.4, 18.4, 12.4, 19, 15], 1.2))),
  ...cut(both(oval(13.4, 4.7, 1))),
];
/** A skull with a jaw, to fill the box. */
export const skull: Layer[] = [
  ...of('bo', 'M12 1.6Q21.6 1.8 21.4 10.6Q21.2 15 17.6 16.6V22.4H6.4V16.6Q2.8 15 2.6 10.6Q2.4 1.8 12 1.6Z'),
  ...cut(both(oval(16, 11, 2.7, 2.8)), 'M12 13.4L13.6 16.6H10.4Z', 'M9.3 19H10.1V22.4H9.3Z', 'M11.6 19H12.4V22.4H11.6Z', 'M13.9 19H14.7V22.4H13.9Z'),
];
/** A horse walking to the left, its back at (14, 12). */
export const horse: Layer[] = of('fu', 'M0.8 11L4.4 7.6L5.4 5.4L7 7.2Q9 9.4 10 12H17.6Q20.6 12.2 20.8 15.4L20.2 23.6H18L17 18.2H11L10.4 23.6H8.2L7.6 16Q6.2 13.6 6 11.4L2 12.8Z', tube([20, 13.6, 22.6, 15.4, 22.8, 19.4], 1.5));
/** A rider's upper body for that horse, the hand at (9, 8). */
export const rider: Layer[] = [...of('sk', oval(14.4, 3.4, 2.2, 2.4)), ...of('ti', 'M12.4 6.2H16.6L17.4 12.6H11.8Z', tube([12.8, 7.4, 9.4, 9], 1.6)), ...of('le', tube([13.6, 12.4, 12, 16.4, 12.8, 18.6], 1.8))];
/** Feathered wings behind a figure, spread to the corners. */
export const wings: Layer[] = of('wh', both('M12.6 11Q15.6 2.6 23.6 2.4Q23.6 6.4 22 8.4L23.2 9Q22 12.8 19.6 13.6L20.4 14.6Q17.6 18 12.6 16.4Z'));
/** Clear paper round a robed figure, so that it stands off its wings. */
export const clear: Layer[] = cut(oval(12, 5.6, 3.8, 4), 'M7.8 8.6H16.2L19.6 24H4.4Z').map(l => ({ ...l, m: 'xx' }));
export const gown: Layer[] = [...of('sk', oval(12, 5.8, 2.7, 2.9)), ...of('wh', 'M9 9.4H15L18.2 23.6H5.8Z')];
