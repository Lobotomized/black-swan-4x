import type { BuildOption, PlayerView } from '../core/view';
import { describeTreeIncome } from '../core/treeDefs';

const OPTIONAL_LEARNING_INCOME = 1;

export function needsLearningChoice(lane: Pick<PlayerView, 'ponder' | 'research' | 'atlas'>, choice: string): boolean {
  if (choice || lane.ponder.power <= OPTIONAL_LEARNING_INCOME) return false;
  return lane.research
    ? !!lane.atlas?.some(n => n.open) || lane.research.refinements.length > 0
    : lane.ponder.topics.length > 0;
}

function treeWords(v: PlayerView, id: string) {
  if (id === 'knowledge' && !v.noKnowledge) return { name: 'Knowledge', unit: v.research ? 'research' : 'ponder power', research: !!v.research };
  const lane = v.lanes.find(l => l.id === id);
  if (lane) return { name: lane.name, unit: lane.unit === lane.name.toLowerCase() ? lane.name : lane.unit, research: !!lane.research };
}

export function incomeLines(v: PlayerView, income?: Record<string, number>) {
  return Object.entries(income ?? {}).flatMap(([id, n]) => {
    const t = treeWords(v, id);
    if (!t) return [];
    return [describeTreeIncome(n, t.unit, t.name)];
  });
}

export function optionIncome(v: PlayerView, o: BuildOption) {
  const id = o.id.slice(o.kind.length + 1);
  return o.kind === 'building' ? v.buildings[id]?.treeIncome : o.kind === 'unit' ? v.unitTypes[id]?.treeIncome : undefined;
}

export function incomeHint(v: PlayerView, lane: string, pending: ReadonlyMap<number, string | null>) {
  const t = treeWords(v, lane);
  const account = lane === 'knowledge' ? v.ponder : v.lanes.find(l => l.id === lane)?.ponder;
  if (!t || account?.power !== 0) return;
  const cities = v.cities.filter(c => c.mine);
  const sources = cities.flatMap(c => (c.buildOptions ?? []).flatMap(o => {
    const amount = optionIncome(v, o)?.[lane];
    if (amount === undefined || amount <= 0) return [];
    const build = pending.has(c.id) ? pending.get(c.id) : c.build;
    const queued = build === o.id || !!build?.startsWith(`${o.id}:`);
    if (!queued && (o.blocked || !o.affordable)) return [];
    return [{ c, o, amount, queued }];
  }));
  const source = sources.sort((a, b) => Number(b.queued) - Number(a.queued) || a.o.cost - b.o.cost)[0];
  const start = `${t.unit.charAt(0).toUpperCase() + t.unit.slice(1)} income is 0 per turn.`;
  if (!source) {
    if (account.basePerCity && account.basePerCity > 0) return { text: `${start} Each city supplies +${account.basePerCity} ${t.unit} per turn.` };
    if (!cities.length) {
      const first = Object.values(v.buildings).filter(b => b.known && b.treeIncome?.[lane]).sort((a, b) => (a.cost ?? 0) - (b.cost ?? 0))[0];
      return { text: `${start} Found a city${first ? `, then build ${first.name} for +${first.treeIncome![lane]} ${t.unit} per turn` : ' to access production'}.` };
    }
    return { text: `${start} No direct source is available in city production right now.` };
  }
  const { c, o, amount, queued } = source;
  const yieldText = `+${amount} ${t.unit} per turn`;
  const next = queued ? `${c.name} has ${o.label} queued (${yieldText} when finished).`
    : `${o.kind === 'unit' ? 'Train' : 'Build'} ${o.label} in ${c.name} for ${yieldText}.`;
  return { text: `${start} ${next}`, city: c.id, build: o.id };
}

/** Tracks only hints the player saw; an already-funded tree needs no onboarding banner. */
export class IncomeGuide {
  private entries = new Map<string, 'waiting' | 'dismissed' | number>();
  reset() { this.entries.clear(); }
  dismiss(player: number, lane: string) { this.entries.set(`${player}:${lane}`, 'dismissed'); }
  update(v: PlayerView) {
    for (const [lane, power] of [['knowledge', v.ponder.power], ...v.lanes.map(l => [l.id, l.ponder.power])] as [string, number][]) {
      const key = `${v.me}:${lane}`, last = this.entries.get(key);
      if (last === 'waiting' && power > 0) this.entries.set(key, v.turn);
      if (typeof last === 'number' && last < v.turn) this.entries.delete(key);
    }
  }
  notice(v: PlayerView, lane: string, pending: ReadonlyMap<number, string | null>) {
    const key = `${v.me}:${lane}`, last = this.entries.get(key);
    if (last === 'dismissed') return;
    const hint = incomeHint(v, lane, pending);
    if (hint) {
      this.entries.set(key, 'waiting');
      return { ...hint, title: 'Suggested next step' };
    }
    if (last !== v.turn) return;
    const power = lane === 'knowledge' ? v.ponder.power : v.lanes.find(l => l.id === lane)?.ponder.power;
    const tree = treeWords(v, lane);
    if (tree && power && power > 0) return { title: 'Income started', text: `You now earn ${power} ${tree.unit} per turn.`, city: undefined, build: undefined };
  }
}

export const incomeGuide = new IncomeGuide();
