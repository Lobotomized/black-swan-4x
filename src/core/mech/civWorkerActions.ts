// A mechanic: civWorkerActions. Split from engine.ts; engine.ts re-exports everything.
import { event, mechanicOn } from '../base/helpers';
import { territory } from '../base/world';
import { RAIL_COST, ROAD_COST, knowsCiv, roadProblem } from '../mech/civRoads';
import { builderChargesOn, spendCharge } from '../mech/builderCharges';
import { WORKER_RATE, workersOn } from '../mech/workers';
import { canBuildWork, landCity, workSiteProblem } from '../mech/works';
import { standsFree } from '../mech/civilians';
import type { GameState, Unit, UnitTypeDef } from '../types';

// ---------------------------------------------------------------- Civ 5 worker actions (optional)
// With the Civ 5 tech tree and Workers: improvements on resources (pastures, plantations, camps, quarries, oil wells: see
// the works), and clearing: a Worker cuts down a forest (with Mining; its wood gives the city 20 production, on Civ 5's
// scale), clears a jungle (Bronze Working) or drains a marsh (Masonry), on its realm's land.
export const civWorkerActionsOn = (state: GameState) => mechanicOn(state, 'civWorkerActions') && workersOn(state) && !!state.content.knowledge.cv0?.model;
export type Clearing = { what: 'forest' | 'jungle' | 'marsh'; tech: string; cost: number };
export const CLEARINGS: Clearing[] = [{ what: 'forest', tech: 'Mining', cost: 12 }, { what: 'jungle', tech: 'Bronze Working', cost: 28 }, { what: 'marsh', tech: 'Masonry', cost: 24 }];
/** Civ 5 worker actions: what clearing this tile would take (undefined: nothing here to clear). */
export function clearingAt(state: GameState, t: number): Clearing | undefined {
  const k = state.land?.[t];
  return CLEARINGS.find(c => k ? k === c.what : state.terrain[t] === c.what);
}
export function clearProblem(state: GameState, u: Unit, terr = territory(state)): string | null {
  if (!civWorkerActionsOn(state) || !isWorker(state, u) || !standsFree(state, u)) return 'unknown';
  const cl = clearingAt(state, u.tile);
  if (!cl) return 'nothing to clear here';
  if (!knowsCiv(state, state.players[u.owner], cl.tech)) return 'not yet known to you';
  const c = landCity(state, u.tile, terr);
  if (!c || c.owner !== u.owner) return 'only on the land of your cities';
  if (state.works?.[u.tile]) return 'a work stands there';
  return null;
}
export function finishClearing(state: GameState, u: Unit, terr: Int32Array) {
  const cl = clearingAt(state, u.tile)!, t = u.tile;
  state.terrain[t] = 'plains';
  if (state.land) state.land[t] = cl.what === 'marsh' ? 'grassland' : 'plains';
  let wood = '';
  if (cl.what === 'forest') {
    const c = landCity(state, t, terr);
    if (c) { const n = Math.max(1, Math.round(20 * (state.content.units[state.content.settler]?.cost ?? 106) / 106)); c.progress += n; wood = ` Its wood gave ${c.name} ${n} production.`; }
  }
  event(state, 'building', `A Worker of ${state.players[u.owner].name} ${cl.what === 'forest' ? 'cut down a forest' : cl.what === 'jungle' ? 'cleared a jungle' : 'drained a marsh'}.${wood}`, [u.owner], t);
}
export function workerDef(): UnitTypeDef {
  return { id: 'worker', name: 'Worker', attack: [{ value: 1 }, { value: 1 }, { value: 1 }, { value: 2 }], defense: [{ value: 1 }, { value: 1 }, { value: 2 }, { value: 2 }],
    movement: 2, ponderPower: 0, canFound: false, canWork: true, domain: 'land', cost: 10, resources: {}, food: 1, tags: [], effects: [], tier: 0, sigil: 2 };
}
export const isWorker = (state: GameState, u: { type: string }) => !!state.content.units[u.type]?.canWork;
/** Why this unit can't raise that work where it stands; null if it can. */
export function workerProblem(state: GameState, u: Unit, workId: string, terr = territory(state)): string | null {
  if (workId === 'road' || workId === 'rail') return roadProblem(state, u, workId, terr);
  if (workId === 'clear') return clearProblem(state, u, terr);
  const w = state.content.works?.[workId];
  if (!workersOn(state) || !w || !isWorker(state, u) || !standsFree(state, u)) return 'unknown';
  if (!canBuildWork(state, state.players[u.owner], workId)) return 'not yet known to you';
  const c = landCity(state, u.tile, terr);
  if (!c || c.owner !== u.owner) return 'only on the land of your cities';
  return workSiteProblem(state, c, w, u.tile, terr);
}
/** Each turn: every Worker puts its production into the work it is raising; a finished work stands. */
export function updateWorkers(state: GameState, terr: Int32Array) {
  for (const u of Object.values(state.units).sort((a, b) => a.id - b.id)) {
    const job = u.working;
    if (!job) continue;
    if (u.tile !== job.tile || workerProblem(state, u, job.work, terr)) { delete u.working; continue; }
    if (job.work === 'clear') {
      const cost = clearingAt(state, u.tile)!.cost;
      job.progress = builderChargesOn(state) ? cost : Math.min(cost, job.progress + WORKER_RATE);
      if (job.progress < cost) continue;
      finishClearing(state, u, terr);
      delete u.working;
      if (builderChargesOn(state)) spendCharge(state, u);
      continue;
    }
    if (job.work === 'road' || job.work === 'rail') {
      const cost = job.work === 'road' ? ROAD_COST : RAIL_COST;
      job.progress = Math.min(cost, job.progress + WORKER_RATE);
      if (job.progress < cost) continue;
      (state.roads ??= {})[u.tile] = job.work === 'road' ? 1 : 2;
      delete u.working;
      event(state, 'building', `A Worker of ${state.players[u.owner].name} built a ${job.work === 'road' ? 'road' : 'railroad'}.`, [u.owner], u.tile);
      continue;
    }
    const w = state.content.works![job.work], p = state.players[u.owner];
    job.progress = builderChargesOn(state) ? w.cost : Math.min(w.cost, job.progress + WORKER_RATE);
    if (job.progress < w.cost) continue;
    if (Object.entries(w.resources).some(([r, n]) => (p.resources[r] ?? 0) < n)) continue; // waits for the resources
    for (const [r, n] of Object.entries(w.resources)) p.resources[r] -= n;
    (state.works ??= {})[u.tile] = job.work;
    delete u.working;
    event(state, 'building', `A Worker of ${p.name} raised a ${w.name}.`, [u.owner], u.tile);
    if (builderChargesOn(state)) spendCharge(state, u);
  }
}
