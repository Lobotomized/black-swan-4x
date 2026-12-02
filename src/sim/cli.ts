// Usage: npm run sim -- [matches=20] [players=2] [shape]
import type { GridShape } from '../core/grid';
import { runMatch } from './sim';

const n = Number(process.argv[2] ?? 20);
const players = Number(process.argv[3] ?? 2);
const shape = process.argv[4] as GridShape | undefined;
const results = [];
const t0 = Date.now();
for (let i = 0; i < n; i++) {
  const r = runMatch(1000 + i, players, shape);
  results.push(r);
  console.log(`seed ${r.seed} ${r.shape.padEnd(6)} turns ${String(r.turns).padStart(3)} winner ${r.winner ?? '-'} knowledge ${r.knowledge.join('/')} cities ${r.cities}${r.timedOut ? ' TIMEOUT' : ''}`);
}
const done = results.filter(r => !r.timedOut);
const avg = done.reduce((s, r) => s + r.turns, 0) / Math.max(1, done.length);
const sorted = done.map(r => r.turns).sort((a, b) => a - b);
const wins: Record<string, number> = {};
for (const r of done) wins[String(r.winner)] = (wins[String(r.winner)] ?? 0) + 1;
console.log(`\n${n} matches, ${players} players, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
console.log(`finished ${done.length}/${n}, avg turns ${avg.toFixed(1)}, median ${sorted[Math.floor(sorted.length / 2)] ?? '-'}, range ${sorted[0] ?? '-'}-${sorted[sorted.length - 1] ?? '-'}`);
console.log(`wins by seat: ${JSON.stringify(wins)}`);
