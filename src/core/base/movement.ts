// The core game: movement. Split from engine.ts; engine.ts re-exports everything.
import { bombardCity, cityAssault, strike, unitCombat } from '../base/combat';
import { fire } from '../base/effects';
import { dieMean, event, isWater, terrainOk, unarmed, unitAt } from '../base/helpers';
import { canUnload } from './unload';
import { bounce, embark } from '../base/placement';
import { canStrikeWater, carrySpace, cityAt } from '../base/world';
import { isMonster } from '../mech/monsters';
import { exploreRuin } from '../mech/ruins';
import { cityOnly } from '../mech/siege';
import { canCapture, canGuard, captureCivilian, civiliansOn, isCivilian, isGuarded, settleCivilians } from '../mech/civilians';
import { canEscort, captureLoneSupport, captureSupport, isSupport, supportOn } from '../mech/support';
import { isReligious } from '../mech/theology';
import type { GameState, Unit } from '../types';

// ---------------------------------------------------------------- movement

export function atWar(state: GameState, a: number, b: number) {
  return a !== b && !(state.players[a].truces[b] > state.turn);
}
export function resolveMovement(state: GameState, paths: Map<number, number[]>) {
  const remaining = new Map(paths);
  for (const id of paths.keys()) { const u = state.units[id]; if (u) u.moved = true; }
  const maxSteps = Math.max(0, ...[...paths.values()].map(p => p.length));
  for (let step = 0; step < maxSteps; step++) {
    // intended moves
    const intents = new Map<number, number>(); // unit -> tile
    for (const [id, p] of remaining) {
      const u = state.units[id];
      if (!u || !p.length) { remaining.delete(id); continue; }
      intents.set(id, p[0]);
    }
    if (!intents.size) break;

    // steps across the shoreline: boarding a carrier, or striking without moving
    for (const id of [...intents.keys()].sort((a, b) => a - b)) {
      const u = state.units[id];
      const t = intents.get(id)!;
      if (!u || terrainOk(state, u.domain, t)) continue;
      intents.delete(id); remaining.delete(id);
      const holder = unitAt(state, t);
      if (u.domain === 'land' && holder && holder.owner === u.owner) {
        if (carrySpace(state, holder) > 0 && !intents.has(holder.id)) embark(u, holder);
        continue;
      }
      if (holder && holder.owner !== u.owner && atWar(state, u.owner, holder.owner)) {
        if ((u.domain === 'water' || canStrikeWater(state, u)) && !unarmed(u)) strike(state, u, holder);
        continue;
      }
      const city = cityAt(state, t);
      if (u.domain === 'water' && !unarmed(u) && city && city.owner !== u.owner && atWar(state, u.owner, city.owner)) bombardCity(state, u, city);
    }

    // friendly blocking: a unit can't enter a tile held by a friendly unit that isn't leaving,
    // and two friendlies can't enter the same tile (lower id goes first; same player so no bias).
    let changed = true;
    while (changed) {
      changed = false;
      const claims = new Map<number, number[]>();
      for (const [id, t] of [...intents]) {
        if (!state.units[id]) { intents.delete(id); remaining.delete(id); continue; }
        (claims.get(t) ?? claims.set(t, []).get(t)!).push(id);
      }
      for (const [id, t] of [...intents]) {
        const u = state.units[id];
        if (!u) { intents.delete(id); remaining.delete(id); changed = true; continue; }
        const holder = unitAt(state, t);
        const holderLeaving = holder && intents.has(holder.id);
        // Support units: one joins a friendly fighter that holds still; it never steps onto a foe or a foreign city
        if (supportOn(state) && isSupport(state, u)) {
          if (holder && !holderLeaving && canEscort(state, u, holder)) { embark(u, holder); intents.delete(id); remaining.delete(id); changed = true; continue; }
          const fc = cityAt(state, t);
          if ((holder && holder.owner !== u.owner) || (fc && fc.owner !== u.owner)) { intents.delete(id); remaining.delete(id); changed = true; continue; }
        }
        // Civilians stack: a civilian joins a friendly fighter that holds still; it never steps onto a foe or into a foreign city
        if (civiliansOn(state) && isCivilian(state, u)) {
          if (holder && !holderLeaving && canGuard(state, u, holder)) { embark(u, holder); intents.delete(id); remaining.delete(id); changed = true; continue; }
          const fc = cityAt(state, t);
          if ((holder && holder.owner !== u.owner) || (fc && fc.owner !== u.owner)) { intents.delete(id); remaining.delete(id); changed = true; continue; }
        }
        // Religious units: never step onto a foe or into a foreign city
        if (isReligious(state, u) && ((holder && holder.owner !== u.owner) || (cityAt(state, t) && cityAt(state, t)!.owner !== u.owner))) { intents.delete(id); remaining.delete(id); changed = true; continue; }
        // Siege engines: never step onto a foe's unit in the field
        if (holder && holder.owner !== u.owner && !cityAt(state, t) && cityOnly(state, u)) { intents.delete(id); remaining.delete(id); changed = true; continue; }
        // ...and a fighter that steps onto a friendly support unit standing alone takes it along
        if (holder && !holderLeaving && supportOn(state) && canEscort(state, holder, u)) { holder.carriedBy = u.id; continue; }
        // ...and a fighter that steps onto a friendly civilian standing alone guards it
        if (holder && !holderLeaving && canGuard(state, holder, u)) { holder.carriedBy = u.id; continue; }
        if (holder && holder.owner === u.owner && !holderLeaving) { intents.delete(id); remaining.delete(id); changed = true; continue; }
        const c = cityAt(state, t);
        if (c && c.owner !== u.owner && !atWar(state, u.owner, c.owner)) { intents.delete(id); remaining.delete(id); changed = true; continue; }
        // (Civilians stack: a civilian and a fighter may both step onto one tile; only two of a kind compete)
        const sameOwnerClaims = (claims.get(t) ?? []).filter(o => state.units[o]?.owner === u.owner && (!civiliansOn(state) || isCivilian(state, state.units[o]) === isCivilian(state, u))).sort((a, b) => a - b);
        if (sameOwnerClaims[0] !== id) { intents.delete(id); remaining.delete(id); changed = true; }
      }
    }

    // swaps: A→B's tile while B→A's tile, enemies → clash
    const prevTile = new Map<number, number>();
    for (const id of intents.keys()) prevTile.set(id, state.units[id].tile);
    const fought = new Set<number>();
    const ids = [...intents.keys()].sort((a, b) => a - b);
    for (const id of ids) {
      if (fought.has(id) || !state.units[id]) continue;
      const u = state.units[id];
      if (u.carriedBy !== undefined) continue;
      const t = intents.get(id)!;
      const other = unitAt(state, t);
      if (!other || fought.has(other.id) || other.owner === u.owner) continue;
      if (intents.get(other.id) === u.tile) {
        fought.add(id); fought.add(other.id);
        if (!atWar(state, u.owner, other.owner) || isReligious(state, u) || isReligious(state, other) || (unarmed(u) && unarmed(other))) { intents.delete(id); intents.delete(other.id); continue; }
        // they meet in the middle: winner ends on the loser's tile (a unit with no Attack die never attacks: it only defends)
        const [x, y] = unarmed(u) ? [other, u] : [u, other];
        const tx = x.tile, ty = y.tile;
        const res = unitCombat(state, x, y, 'clash', tx, ty);
        if (res === 'a' && state.units[x.id]) x.tile = ty;
        else if (res === 'b' && state.units[y.id]) y.tile = tx;
        intents.delete(id); intents.delete(other.id);
        remaining.delete(id); remaining.delete(other.id);
      }
    }

    // apply moves (units stepping off a carrier disembark)
    for (const [id, t] of intents) {
      const u = state.units[id];
      if (!u) continue;
      // the Unload skill: a ship sets the unit it carried down on land (told to its realm, like any skill)
      const ship = u.carriedBy !== undefined ? state.units[u.carriedBy] : undefined;
      if (ship && !isWater(state, t) && canUnload(state, ship.type)) event(state, 'unit', `Your ${state.content.units[ship.type].name} set its ${state.content.units[u.type].name} down on the shore.`, [u.owner], t, { unit: u.id, unloadedBy: ship.id });
      u.carriedBy = undefined;
      u.tile = t;
      const p = remaining.get(id);
      if (p) p.shift();
    }

    // collisions per tile
    const byTile = new Map<number, Unit[]>();
    for (const u of Object.values(state.units)) if (u.carriedBy === undefined) (byTile.get(u.tile) ?? byTile.set(u.tile, []).get(u.tile)!).push(u);
    for (const [tile, us] of [...byTile].sort((a, b) => a[0] - b[0])) {
      const city = cityAt(state, tile);
      const owners = new Set(us.map(u => u.owner));
      if (owners.size > 1) {
        const movers = us.filter(u => intents.has(u.id));
        const holders = us.filter(u => !intents.has(u.id));
        let holder: Unit | undefined = holders[0];
        const holderStayed = !!holder && !holder.moved;
        const ordered = movers.sort((a, b) => dieMean(b.attack) - dieMean(a.attack) || a.id - b.id);
        for (const m of ordered) {
          if (!state.units[m.id]) continue;
          remaining.delete(m.id);
          if (!holder || !state.units[holder.id]) { holder = m; continue; }
          if (holder.owner === m.owner) { bounce(state, m, prevTile.get(m.id)); continue; }
          if (!atWar(state, m.owner, holder.owner)) { bounce(state, m, prevTile.get(m.id)); continue; }
          // Civilians stack: an enemy fighter takes a civilian standing alone; a civilian never attacks
          if (canCapture(state, m, holder, !!city)) { const h = holder; captureCivilian(state, h, m); holder = m; continue; }
          if (civiliansOn(state) && isCivilian(state, m)) { if (canCapture(state, holder, m, !!city)) captureCivilian(state, m, holder); else bounce(state, m, prevTile.get(m.id)); continue; }
          if (supportOn(state) && isSupport(state, holder) && !isSupport(state, m)) { const h = holder; h.tile = prevTile.get(h.id) ?? h.startTile; captureSupport(state, h, m.owner); holder = m; continue; }
          if (supportOn(state) && isSupport(state, m)) { bounce(state, m, prevTile.get(m.id)); continue; }
          // Religious units: one never attacks; a soldier meeting one in the field ends it
          if (isReligious(state, m)) { bounce(state, m, prevTile.get(m.id)); continue; }
          if (isReligious(state, holder)) { const h = holder; delete state.units[h.id]; event(state, 'theology', `${state.players[m.owner].name}'s soldiers drove off ${state.players[h.owner].name}'s ${state.content.units[h.type].name}.`, [m.owner, h.owner], tile); holder = m; continue; }
          // a unit with no Attack die never attacks
          if (unarmed(m)) { bounce(state, m, prevTile.get(m.id)); continue; }
          // a siege engine meeting a foe in the field (both stepping onto an empty tile) falls back: it never attacks there
          if (!city && cityOnly(state, m)) { bounce(state, m, prevTile.get(m.id)); continue; }
          const mode = holder === holders[0] && holderStayed ? 'assault' : 'clash';
          const res = unitCombat(state, m, holder, mode, prevTile.get(m.id) ?? m.startTile, prevTile.get(holder.id) ?? holder.startTile);
          void res;
          holder = unitAt(state, tile); // whoever stands on the tile now (a swap may have changed who that is)
          if (holder) remaining.delete(holder.id);
        }
      }
      // enemy city on this tile: the unit standing here assaults it
      const occupant = us.find(u => state.units[u.id] && state.units[u.id].tile === tile && state.units[u.id].carriedBy === undefined);
      if (city && occupant && occupant.owner !== city.owner && state.cities[city.id]) {
        remaining.delete(occupant.id);
        if (atWar(state, occupant.owner, city.owner) && !unarmed(occupant)) cityAssault(state, occupant, city, prevTile.get(occupant.id) ?? occupant.startTile);
        else bounce(state, occupant, prevTile.get(occupant.id));
      }
    }

    // cargo rides with its carrier (Civilians stack: a guarded civilian stays where it is when its fighter moves on)
    for (const u of Object.values(state.units)) {
      if (u.carriedBy === undefined) continue;
      const car = state.units[u.carriedBy];
      if (civiliansOn(state) && car && isGuarded(state, u) && car.tile !== u.tile) { u.carriedBy = undefined; continue; }
      if (!car || car.owner !== u.owner) delete state.units[u.id];
      else u.tile = car.tile;
    }

    settleCivilians(state);
    captureLoneSupport(state);
    // enter-tile triggers for units that actually arrived
    for (const [id, t] of intents) {
      const u = state.units[id];
      if (u && u.tile === t) fire(state, 'enterTile', { player: u.owner, unit: u, depth: 0 });
    }
    if (state.ruins?.length) for (const [id, t] of [...intents].sort((a, b) => a[0] - b[0])) {
      const u = state.units[id];
      if (u && u.tile === t && u.carriedBy === undefined && !isMonster(state, u) && state.ruins.includes(t)) exploreRuin(state, u, t);
    }
  }
}
