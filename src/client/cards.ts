// Cards: one look for everything you can inspect (unit types, units, buildings, resources).
// Built only from the PlayerView, so they can never show what the player doesn't know.
import { blessedShot } from './fieldNotes';
import type { PlayerView, ViewFace, ViewUnit, ViewUnitType } from '../core/view';
import { FLYING_DESCRIPTION } from '../core/types';
import { mapLookOn } from './mapLooks';
import { withToken } from './tokens';
import { CLASS_NAME, MAP_RESOURCE_LOOKS, faceSVG, resourceSVG, sigilSVG, sigilSpec } from './ink';
import type { MapResourceId } from '../core/mech/mapResources';
import { incomeLines } from './treeIncome';
import { lookOn } from './looks';
import { unitPortrait } from './unitArt';
import { knowledgeVignette } from './vignettes';

export const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export function effectText(v: PlayerView, id?: string) { return id && v.effects[id] ? v.effects[id].text : ''; }

/** One die as a row of faces. `base` (own units) marks faces an upgrade changed. */
export function diceRow(v: PlayerView, faces: (ViewFace | null)[], base?: ViewFace[], why?: string, aside?: { faces: number[]; why: string }): string {
  return `<div class="dice">${faces.map((f, i) => {
    const temp = f?.until !== undefined;
    if (aside?.faces.includes(i)) {
      // on its home ground: this face is set aside in a fight here
      const tip = `${f ? `Face ${f.value}` : 'A face'}: set aside in a fight here, by ${aside.why}. It comes back elsewhere.`;
      return `<span class="face aside" data-tip="${esc(tip)}" tabindex="0" aria-label="${esc(tip)}">${faceSVG(f, f?.effect ? v.effects[f.effect]?.kind : undefined)}</span>`;
    }
    const changed = !temp && !!base && !!f && (i >= base.length || base[i].value !== f.value);
    const eff = f?.effect ? v.effects[f.effect] : undefined;
    const tip = [eff ? `${eff.name ? `${eff.name}: ` : ''}${eff.text}` : '', temp ? `Cursed face: gone at the start of turn ${f!.until}` : '', changed ? `Upgraded${why ? ' by ' + why : ''}${i < (base?.length ?? 0) ? ` (was ${base![i].value})` : ' (new face)'}` : ''].filter(Boolean).join(' · ');
    // a face with something to say shows it on hover (and on a tap, on a phone): see wireFaceTips
    return `<span class="face ${changed ? 'up' : ''} ${temp ? 'temp' : ''} ${eff ? 'ability' : ''}" ${tip ? `data-tip="${esc(`${f ? `Face ${f.value}` : 'A face'}${eff ? ' with an ability' : ''}. ${tip}`)}" tabindex="0" aria-label="${esc(tip)}"` : ''}>${faceSVG(f, f?.effect ? v.effects[f.effect]?.kind : undefined)}</span>`;
  }).join('')}</div>`;
}

/** Food's mark: a sheaf. */
/** A map resource's mark (Stone, the Altars), as in the map's emblem. */
export function mapResourceSVG(id: MapResourceId, size = 16): string {
  return `<svg width="${size}" height="${size}" viewBox="-1.3 -1.3 2.6 2.6"><circle r="1.15" fill="#f3e7c9" stroke="#2a1d12" stroke-width="0.12"/>${(MAP_RESOURCE_LOOKS[id] ?? []).map(l => `<path d="${l.d}" fill="${l.fill}" stroke="#2a1d12" stroke-width="${l.w ?? 0.12}" stroke-linejoin="round"/>`).join('')}</svg>`;
}
export function foodSVG(size = 16, missing = false): string {
  return `<svg width="${size}" height="${size}" viewBox="-1.3 -1.3 2.6 2.6"><circle r="1.15" fill="#f3e7c9" stroke="${missing ? '#b02a1a' : '#2a1d12'}" stroke-width="${missing ? 0.24 : 0.12}"/><path d="M0 0.8 L0 -0.6 M0 0.1 L-0.45 -0.45 M0 0.1 L0.45 -0.45 M0 -0.2 L-0.35 -0.75 M0 -0.2 L0.35 -0.75" stroke="#9a6a12" stroke-width="0.2" stroke-linecap="round" fill="none"/></svg>`;
}
/** A unit's appetite: the Food mark and how much it eats, dark when you can feed it now. */
export function foodChip(v: PlayerView, n: number): string {
  if (!v.food) return '';
  const spare = v.food.cap - v.food.used;
  const st = spare >= n ? 'have' : 'missing';
  return `<span class="rchip ${st}" data-res="food" title="${esc(`Eats ${n} Food (you have ${Math.max(0, spare)} to spare)`)}">${foodSVG(15, st === 'missing')}<b>${n}</b></span>`;
}
export function foodCard(v: PlayerView): string {
  const f = v.food;
  if (!f) return '<p class="muted">There is no Food in this world.</p>';
  let h = `<div class="headrow">${foodSVG(40)}<div><h2>Food</h2><div class="meta">the universal resource: a limit on cities and units</div></div></div>`;
  h += `<p>Food is a limit, not a store. Your realm feeds <b>${f.cap}</b> and eats <b>${f.used}</b>${f.used > f.cap ? ': <b class="warn">too much, a unit starves each turn until it fits</b>' : f.used === f.cap ? ': full, no new units until the limit grows' : `: ${f.cap - f.used} to spare`}.</p>`;
  h += `<h3>Where it comes from</h3><ul class="abilities">${f.parts.map(x => `<li>${esc(x.label)}: ${x.amount > 0 ? '+' : '−'}${Math.abs(x.amount)}</li>`).join('') || '<li class="muted">Nothing.</li>'}</ul>`;
  h += `<h3>Who eats it</h3><ul class="abilities">${f.eaters.map(x => `<li>${esc(x.label)}: ${x.amount}</li>`).join('') || '<li class="muted">No one.</li>'}</ul>`;
  const worked = v.foodDeposits.map((f, i) => ({ f, i })).filter(x => x.f > 0 && v.cities.find(c => c.id === v.owner[x.i])?.mine).sort((a, b) => a.f - b.f);
  if (worked.length) h += `<h3>Food deposits you work</h3><p>${worked.length}, with ${worked.map(x => x.f).join(', ')} turns of harvest left.</p>`;
  h += `<p class="muted">Each city gives its own Food and eats 1. Each Food deposit inside a city's land adds ${v.foodPerDeposit} until it is exhausted: a worked deposit loses a turn of harvest every turn. Most units eat 1, heavy ones 2. Granaries and some discoveries add more. If you eat more than your limit, a random unit (or a city that eats more than it gives, never your capital) starves each turn.</p>`;
  return h;
}

export type ResStatus = 'have' | 'gathering' | 'missing' | 'unknown';
export function resStatus(v: PlayerView, rid: string, need: number): ResStatus {
  const r = v.resources[rid];
  if (!r) return 'unknown';
  if (r.amount >= need) return 'have';
  return r.income > 0 ? 'gathering' : 'missing';
}
const STATUS_TIP: Record<ResStatus, string> = {
  have: 'in your stores',
  gathering: 'not enough yet; your cities are gathering it',
  missing: 'none of your cities works this: not in your territory',
  unknown: 'requires a resource you have not discovered',
};

/** Resource requirement chips: glyph, amount, colored by whether you have it. */
export function resChips(v: PlayerView, req: Record<string, number> | undefined): string {
  if (!req) return '';
  return Object.entries(req).map(([rid, n]) => {
    const r = v.resources[rid];
    const st = resStatus(v, rid, n);
    const name = r ? r.name : 'an unknown resource';
    const have = r?.slots ? ` (your units hold ${r.slots.used} of the ${r.slots.cap} your sources support)` : r ? ` (you have ${r.amount}${r.income ? `, +${r.income}/turn` : ''})` : '';
    return `<span class="rchip ${st}" data-res="${r ? esc(rid) : ''}" title="${esc(`${n} ${name}${have}: ${STATUS_TIP[st]}`)}">${resourceSVG(r ? r.glyph : null, 15, st === 'missing')}<b>${n}</b>${r ? '' : '<i>?</i>'}</span>`;
  }).join('');
}

export function resStatusLine(v: PlayerView, req: Record<string, number> | undefined): string {
  if (!req || !Object.keys(req).length) return '';
  const lines = Object.entries(req).map(([rid, n]) => {
    const r = v.resources[rid];
    const st = resStatus(v, rid, n);
    return `<li class="rs-${st}">${resourceSVG(r ? r.glyph : null, 14, st === 'missing')} ${n} ${esc(r ? r.name : 'unknown resource')}: <i>${STATUS_TIP[st]}${r ? ` (have ${r.amount})` : ''}</i></li>`;
  });
  return `<ul class="reqs">${lines.join('')}</ul>`;
}

const DOMAIN_TEXT = { land: 'land', water: 'ship (water only)', amphibious: 'amphibious' } as const;

function statLine(t: ViewUnitType, movement: number, baseMove?: number): string {
  const bits: string[] = [];
  bits.push(`<span class="${baseMove !== undefined && baseMove !== movement ? 'upt' : ''}">Movement ${movement}${baseMove !== undefined && baseMove !== movement ? ` (was ${baseMove})` : ''}</span>`);
  if (t.vision !== undefined) bits.push(`Vision ${t.vision}`);
  if (!t.flying) bits.push(DOMAIN_TEXT[t.domain]);
  if (!t.flying && t.domain === 'amphibious') bits.push(`−1 on every face ${t.home === 'water' ? 'on land' : 'on water'}`);
  if (t.ponderPower) bits.push(`<span class="${t.ponderPower > 0 ? 'pp-plus' : 'pp-minus'}">${t.ponderPower > 0 ? '+' : '−'}${Math.abs(t.ponderPower)} ponder power</span>`);
  if (t.carry) bits.push(`carries ${t.carry}`);
  if (t.waterMove) bits.push(`+${t.waterMove} move on water`);
  if (t.strikesWater) bits.push('strikes adjacent water');
  return bits.join(' · ');
}

export function unitRole(t: ViewUnitType, unit?: ViewUnit): string {
  if (t.canFound) return 'Settle new territory by founding a city.';
  if (t.canWork) return 'Improve tiles around your cities.';
  if (unit?.religious) return 'Spread your religion to nearby cities.';
  if (unit?.support || t.cls === 'civilian') return 'Accompany a fighter to support it in the field.';
  if (unit?.raiseTargets) return 'Trade a full turn of movement for another unit.';
  if (t.carry) return 'Carry land units across water.';
  if (unit?.island) return 'Sail out and turn into an island with a city of yours on it.';
  if (unit?.range || t.shot) return 'Attack from a distance, behind your front line.';
  const move = unit?.movement ?? t.movement;
  if (t.flying && move >= 3) return 'Scout ahead quickly across land and water.';
  const avg = (faces: (ViewFace | null)[]) => faces.length && faces.every(f => f !== null)
    ? faces.reduce((n, f) => n + f!.value, 0) / faces.length : undefined;
  const atk = avg(unit?.attack ?? t.attack), def = avg(unit?.defense ?? t.defense);
  if (def !== undefined && atk !== undefined && def > atk)
    return move <= 1 ? 'Hold a key tile: stronger on defense and slow to redeploy.' : 'Hold contested tiles: stronger on defense than attack.';
  if (t.flying) return 'Cross land and water to reach otherwise isolated tiles.';
  if (move >= 3) return 'Explore ahead or reinforce a distant position quickly.';
  if (t.domain === 'water') return 'Patrol the water and contest sea routes.';
  return 'Cover nearby tiles and contest enemy advances.';
}

export function rewardOutcome(name: string): string {
  return `Each completion grants ${name} at or near a random owned city. No production is needed. If there is no room, the unit waits for space.`;
}

/** Card for a unit type (from the build list), or for a unit on the map. */
export function unitCard(v: PlayerView, typeId: string, unit?: ViewUnit): string {
  const t = v.unitTypes[typeId];
  if (!t) return '<p class="muted">Unknown.</p>';
  const owner = unit ? v.players[unit.owner] : v.players[v.me];
  const mine = unit ? unit.mine : true;
  const attack = unit ? unit.attack : t.attack;
  const defense = unit ? unit.defense : t.defense;
  const movement = unit ? unit.movement : t.movement;
  const spec = withToken(sigilSpec({ ...t, attack, defense, movement }), t, mapLookOn('unitTokens', v.seed));
  const ups = mine ? t.upgrades ?? [] : [];
  const lastUp = ups.length ? ups[ups.length - 1].name : undefined;
  const ownerText = unit ? (unit.mine ? 'yours' : esc(owner.name)) : 'unit type';
  // Unit portraits (a look): its portrait, with its seal small in the corner, in place of the seal alone
  const face = lookOn('unitPortraits', v) ? `<span class="up-head">${unitPortrait(v, typeId, owner.color)}<span class="up-seal">${sigilSVG(spec, owner.color, 40)}</span></span>` : sigilSVG(spec, owner.color);
  let h = `<div class="headrow">${face}<div><h2>${esc(t.name)}</h2><div class="meta">${ownerText} · ${t.className ? `Class: ${esc(t.className)}` : CLASS_NAME[spec.cls]} · tier ${t.tier}${unit?.shield ? ' · warded' : ''}${ups.length ? ` · <span class="upt">${ups.length} upgrade${ups.length > 1 ? 's' : ''}</span>` : ''}</div></div></div>`;
  h += `<p><b>Role:</b> ${unitRole(t, unit)}</p><!--unit-head-->`;
  h += `<p class="stats">${statLine(t, movement, mine && t.base ? t.base.movement : undefined)}</p>`;
  if (t.flying) h += `<p><b>Flying:</b> ${FLYING_DESCRIPTION}</p>`;
  if (unit?.xp !== undefined) h += `<p class="stats">Experience ${unit.xp}/${unit.nextXp}${unit.promos?.length ? ` · ${esc(unit.promos.join(', '))}` : ''}${unit.promoChoices?.length ? ' · <b>a promotion is ready</b>' : ''}</p>`;
  if (unit?.general) h += `<p class="stats"><b>✠ A Great General rides with it:</b> your units within 2 tiles fight 15% stronger.</p>`;
  for (const w of unit?.wards ?? []) h += `<p class="stats"><b>${w.amount < 0 ? '☠' : '✠'} ${esc(w.name)}:</b> ${w.amount < 0 ? '−' : '+'}${Math.abs(w.amount)} on every face of its ${w.die ? `${w.die === 'attack' ? 'Attack' : 'Defense'} die` : 'dice'} until turn ${w.until}.</p>`;
  if (unit?.fortified) h += `<p class="stats">Fortified: defends ${25 * unit.fortified}% stronger.</p>`;
  // Mana: what it holds now (your units) and its most, and what it regains each turn
  if (t.mana) h += `<p class="stats mana-line"><b>✧ Mana</b> ${unit?.mana !== undefined ? `${unit.mana} of ${unit.manaMax ?? t.mana}` : `up to ${t.mana}`} · regains ${t.manaRegen ?? 0} a turn</p>`;
  // Unit levels: its level and experience, what its levels gave and taught
  const lv = unit?.level;
  if (lv) h += `<p class="stats level-line"><b>⬆ Level ${lv.level}</b> of ${lv.max} · ${lv.next === null ? `experience ${lv.xp} (the last level)` : `experience ${lv.xp}/${lv.next}`}${lv.choices?.length ? ' · <b>a level is waiting: pick its gain</b>' : ''}${lv.gains.length ? ` · from its levels: ${esc(lv.gains.join(', '))}` : ''}</p>${lv.skills.length ? `<ul class="abilities">${lv.skills.map(s => `<li>${esc(s.name)}: ${esc(s.text)} <span class="gate">learned by levelling</span></li>`).join('')}</ul>` : ''}`;
  if (unit?.penalty) h += `<p class="warn">Out of its element here: −${unit.penalty} on every face.</p>`;
  // On its home ground (a Wild Boar in a forest): the faces it sets aside in a fight here are struck out, and the die says it is upgraded
  const home = unit?.homeGround;
  const homeTag = (d: (ViewFace | null)[], aside: number[]) => {
    if (!home || !aside.length) return '';
    const left = d.filter((_, i) => !aside.includes(i));
    return ` <span class="home-up" title="${esc(`Upgraded here by ${home.why}`)}">▲ upgraded here${left.every(f => f) ? `: rolls ${left.map(f => f!.value).join('-')}` : ''}</span>`;
  };
  const aside = (faces: number[]) => (home && faces.length ? { faces, why: home.why } : undefined);
  // On a hill or a mountain (Hill and Mountain defence): the face it sets aside defending here is struck out too, and the die says so and why
  const high = unit?.highGround;
  const highWhy = high ? `${high.name} (defending here)${home?.why ? ` and ${home.why}` : ''}` : '';
  const highTag = (d: (ViewFace | null)[]) => {
    if (!high) return '';
    const left = d.filter((_, i) => !high.defense.includes(i));
    const rolls = left.every(f => f) ? `rolls ${left.map(f => f!.value).join('-')}${high.bonus ? ` +${high.bonus}` : ''}` : high.bonus ? `+${high.bonus} to its roll` : 'weakest face set aside';
    return ` <span class="home-up" title="${esc(high.why)}">▲ ${esc(high.name.toLowerCase())}: ${rolls}${v.mechanics.onePower ? ' defending' : ''}</span>`;
  };
  if (high) h += `<p class="high-ground"><b>◭ On a ${esc(high.name.toLowerCase())}:</b> defending here, it sets aside the weakest face of its ${v.mechanics.onePower ? 'Power' : 'Defense'} die${high.bonus ? ` and gets +${high.bonus} to its roll` : ''} (Hill and Mountain defence). It comes back when it leaves.</p>`;
  const defAside = (faces: number[]) => (high ? (high.defense.length || faces.length ? { faces: [...new Set([...faces, ...high.defense])], why: highWhy } : undefined) : aside(faces));
  // One Power die: one die, rolled to attack and to defend
  if (v.mechanics.onePower) h += `<h3>Power die <span class="dsz">${attack.length} faces</span>${homeTag(attack, home?.attack ?? [])}${highTag(attack)}</h3>${diceRow(v, attack, mine ? t.base?.attack : undefined, lastUp, defAside(home?.attack ?? []))}`;
  else h += `<h3>Attack die <span class="dsz">${attack.length ? `${attack.length} faces` : 'none'}</span>${homeTag(attack, home?.attack ?? [])}</h3>${attack.length ? '' : '<p class="muted">No Attack die: it never attacks, only defends.</p>'}${diceRow(v, attack, mine ? t.base?.attack : undefined, lastUp, aside(home?.attack ?? []))}<h3>Defense die <span class="dsz">${defense.length} faces</span>${high ? highTag(defense) : homeTag(defense, home?.defense ?? [])}</h3>${diceRow(v, defense, mine ? t.base?.defense : undefined, lastUp, defAside(home?.defense ?? []))}${t.shot ? `<h3>Ranged die <span class="dsz">${t.shot.length} faces</span></h3>${diceRow(v, blessedShot(t.shot, unit), undefined, lastUp)}` : ''}`;
  const faceEffects = [...attack, ...defense].filter(f => f?.effect).map(f => f!.effect!);
  const abil = [...t.effects, ...new Set(faceEffects)].filter(e => v.effects[e]);
  if (abil.length) h += `<h3>Abilities</h3><ul class="abilities">${abil.map(e => `<li>${esc(effectText(v, e))}${v.effects[e].mana ? ` <span class="gate mana-cost" title="Mana it spends each time it works">✧ ${v.effects[e].mana} mana</span>` : ''}${v.effects[e].gatedBy.length ? ` <span class="gate">revealed by ${esc(v.effects[e].gatedBy.map(k => v.knowledge.find(x => x.id === k)?.name ?? '').filter(Boolean).join(', '))}</span>` : ''}</li>`).join('')}</ul>`;
  if (t.levels?.length) h += `<h3>Levels</h3><ol class="abilities levels">${t.levels.map((st, i) => `<li${lv && i < lv.level ? ' class="done"' : ''}>${st.length > 1 && v.mechanics.levelChoice ? 'one of: ' : ''}${esc((v.mechanics.levelChoice ? st : st.slice(0, 1)).join(' or '))}</li>`).join('')}</ol>`;
  if (t.bonuses?.length) h += `<h3>Bonuses</h3><ul class="abilities">${t.bonuses.map(b => `<li>${esc(b)}</li>`).join('')}</ul>`;
  if (!mine) {
    const hidden = [...attack, ...(v.mechanics.onePower ? [] : defense)].filter(f => !f).length;
    if (hidden) h += `<p class="muted">${hidden} faces unknown. Watch it fight to learn more.</p>`;
    if (!t.effects.length) h += `<p class="muted">Its abilities, if any, are unknown.</p>`;
    return h;
  }
  if (t.cost !== undefined) {
    h += `<h3>Cost</h3><p>${t.cost} production${t.resources && Object.keys(t.resources).length ? ' and:' : '.'}</p>${resStatusLine(v, t.resources)}${v.food ? `<p>Eats ${foodChip(v, t.food)} Food for as long as it lives.</p>` : ''}`;
  }
  if (ups.length) {
    h += `<h3>Upgrades</h3><ul class="abilities ups">${ups.map(u => `<li><b>${esc(u.name)}</b> <span class="muted">turn ${u.turn}</span><br>${esc(u.changes.join('; '))}</li>`).join('')}</ul>`;
  }
  return h;
}

export function buildingCard(v: PlayerView, id: string, slots?: { used: number; max: number }): string {
  const b = v.buildings[id];
  if (!b) return '<p class="muted">Unknown.</p>';
  let h = `<h2>${b.natural ? '✺' : b.wonder ? '★' : '⌂'} ${esc(b.name)}</h2><div class="meta">${b.natural ? 'natural wonder · every city whose land holds or borders it has this gift' : b.wonder ? `wonder · one city in the world may raise it · ${b.heldBy ? `stands in ${esc(b.heldBy)}` : 'not raised yet'}` : 'building'}${b.coastal ? ' · harbor: coastal cities only' : ''}</div>`;
  const does: string[] = [];
  if (b.abilityText) does.push(...b.abilityText);
  else {
    if (b.ponderPower) does.push(`${b.ponderPower > 0 ? '+' : '−'}${Math.abs(b.ponderPower)} ponder power while it stands.`);
    if (b.civ) does.push(...b.civ);
    for (const e of b.effects) if (v.effects[e]) does.push(effectText(v, e));
    does.push(...incomeLines(v, b.treeIncome).map(line => line.description));
  }
  if (b.prod) does.push(`${b.prod > 0 ? '+' : '−'}${Math.abs(b.prod)} production in this city each turn while it stands.`);
  for (const [r, n] of Object.entries(b.produces)) does.push(r === 'food' ? `+${n} Food limit while it stands.` : `+${n} ${v.resources[r]?.name ?? 'of something'} each turn.`);
  if (b.waterProduction) does.push(`+1 production for every ${b.waterProduction} water tiles the city holds.`);
  if (b.navalDiscount) does.push(`Ships cost ${Math.round(b.navalDiscount * 100)}% less to build here.`);
  h += `<h3>What it does</h3>${does.length ? `<ul class="abilities">${does.map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : '<p class="muted">Nothing you can name yet.</p>'}`;
  if (b.cost !== undefined) h += `<h3>Cost</h3><p>${b.cost} production${b.resources && Object.keys(b.resources).length ? ' and:' : '.'}</p>${resStatusLine(v, b.resources)}`;
  if (b.adjacency) h += `<h3>Neighbourhood</h3><p>${esc(b.adjacency)}.</p>`;
  if (b.wonder && !b.natural) h += `<p class="muted">Takes no building slot. If another city finishes it first, the work on it here is lost.</p>`;
  else if (slots) h += `<p class="muted">Takes one of this city's ${slots.max} building slots (${slots.used} used).</p>`;
  return h;
}

export function resourceCard(v: PlayerView, rid: string): string {
  const r = v.resources[rid];
  if (!r) return '<p class="muted">Unknown.</p>';
  const deposits = v.deposits.filter(d => d === rid).length;
  const worked = v.deposits.filter((d, i) => d === rid && v.owner[i] >= 0 && v.cities.find(c => c.id === v.owner[i])?.mine).length;
  let h = `<div class="headrow">${resourceSVG(r.glyph, 40)}<div><h2>${esc(r.name)}</h2><div class="meta">found in ${esc(r.terrains.join(' and '))}</div></div></div>`;
  h += `<p>In your stores: <b>${r.amount}</b>. Gathering <b>+${r.income}</b> per turn${worked ? ` from ${worked} deposit${worked > 1 ? 's' : ''} in your land` : ''}.</p>`;
  h += `<p class="muted">${deposits} known deposit${deposits === 1 ? '' : 's'} on the map. A city gathers from deposits inside its territory.</p>`;
  if (r.neededBy.length) h += `<h3>Needed by</h3><ul class="abilities">${r.neededBy.map(n => `<li>${n.kind === 'building' ? '⌂ ' : ''}<a href="#" data-card="${n.kind}:${esc(n.id)}">${esc(n.name)}</a>: ${n.amount}</li>`).join('')}</ul>`;
  else h += `<p class="muted">Nothing you know of needs it yet.</p>`;
  return h;
}

/** Buildings outside cities: a kind of work. */
export function workCard(v: PlayerView, id: string): string {
  const w = v.works?.types[id];
  if (!w) return '<p class="muted">Unknown.</p>';
  let h = `<h2>${WORK_MARK[w.kind] ?? '⚒'} ${esc(w.name)}</h2><div class="meta">work outside the city · stands on ${esc(w.terrains.join(' or '))}</div>`;
  h += `<h3>What it does</h3><p>${esc(w.text)}</p>`;
  if (w.adjacency) h += `<h3>Neighbourhood</h3><p>${esc(w.adjacency)}.</p>`;
  if (w.cost !== undefined) h += `<h3>Cost</h3><p>${w.cost} production${w.resources && Object.keys(w.resources).length ? ' and:' : '.'}</p>${w.resources && Object.keys(w.resources).length ? resStatusLine(v, w.resources) : ''}`;
  const mine = (v.works?.tiles ?? []).filter(x => x.id === id && x.owner === v.me).length;
  h += `<p class="muted">A city raises it on a free tile of its land (pick the tile on the map). It needs no building slot. A foe at war that ends its move on it razes it.${mine ? ` You have ${mine}.` : ''}</p>`;
  return h;
}
/** Districts: a kind of district. */
export function districtCard(v: PlayerView, id: string): string {
  const d = v.districts?.types[id];
  if (!d) return '<p class="muted">Unknown.</p>';
  let h = `<h2>${DISTRICT_MARK[id] ?? '▣'} ${esc(d.name)}</h2><div class="meta">district · in the role of Civ 6's ${esc(d.model)}</div>`;
  h += `<h3>What it does</h3><p>${esc(d.text)}</p>`;
  const mine = (v.districts?.tiles ?? []).filter(x => x.kind === id && x.owner === v.me).length;
  h += `<p class="muted">A city builds it on a tile of its land (pick the tile on the map). Its cost rises as your realm learns its tree. Buildings that belong to it need it. A city may have one specialty district, and one more for every 3 citizens past the first.${mine ? ` You have ${mine}.` : ''}</p>`;
  return h;
}
/** Map marks for districts. */
export const DISTRICT_MARK: Record<string, string> = { campus: '☉', holySite: '✝', encampment: '⚔', commercialHub: '¤', harbor: '⚓', theater: '♫', entertainment: '✦', aqueduct: '≈', industrialZone: '⚙', govPlaza: '♛', neighborhood: '⌂' };
/** Map marks for works, by what they do. */
export const WORK_MARK: Record<string, string> = { produce: '⚒', harvest: '❦', ponderPower: '☉', industry: '⚙', fortify: '⛨', sight: '◉', ward: '✶', road: '═', clear: '⸙', gold: '●' };

export const DOES_NOTHING_ALONE = 'Does nothing by itself. It only works together with something you have not discovered yet.';

/** What a discovery does for you right now, one plain line per thing. Empty when it does nothing on its own. */
export function knowledgeDoes(v: PlayerView, kid: string): { text: string; card?: string }[] {
  const k = v.knowledge.find(x => x.id === kid);
  if (!k) return [];
  const out: { text: string; card?: string }[] = [];
  if (k.rewardUnitName) out.push({ text: rewardOutcome(k.rewardUnitName) });
  const u = k.unlocks.unit ? v.unitTypes[k.unlocks.unit] : undefined;
  const b = k.unlocks.building ? v.buildings[k.unlocks.building] : undefined;
  const r = k.unlocks.resource ? v.resources[k.unlocks.resource] : undefined;
  if (u) out.push({ text: `Lets you train ${u.name}${u.domain === 'water' ? ' (a ship)' : ''}${u.cost !== undefined ? ` for ${u.cost} production` : ''}.`, card: `unit:${u.id}` });
  if (b) out.push({ text: `Lets you build ${b.name}${b.coastal ? ' in coastal cities' : ''}${b.cost !== undefined ? ` for ${b.cost} production` : ''}.`, card: `building:${b.id}` });
  const w = k.unlocks.work ? v.works?.types[k.unlocks.work] : undefined;
  if (w) out.push({ text: `Lets your cities raise a ${w.name} on ${w.terrains.join(' or ')} in their land.`, card: `work:${w.id}` });
  if (r) out.push({ text: `${r.name} deposits now show on the map. Your cities gather from the ones in their land.`, card: `res:${r.id}` });
  for (const e of k.unlocks.effects ?? []) if (v.effects[e]) out.push({ text: v.effects[e].text });
  // tech bonuses (hand-made trees): what it improves besides its unlocks
  for (const t of k.bonuses ?? []) out.push({ text: t });
  // abilities elsewhere whose text this discovery made readable
  for (const e of Object.values(v.effects)) {
    if (!e.gatedBy.includes(kid)) continue;
    const host = Object.values(v.unitTypes).find(t => t.effects.includes(e.id) || [...t.attack, ...t.defense].some(f => f?.effect === e.id));
    const hostB = Object.values(v.buildings).find(x => x.effects.includes(e.id));
    const hostK = v.knowledge.find(x => x.id !== kid && x.unlocks.effects?.includes(e.id));
    const of = host ? ` of ${host.name}` : hostB ? ` of ${hostB.name}` : hostK ? ` from ${hostK.name}` : '';
    out.push({ text: `Reveals ${e.name || 'an ability'}${of}: ${e.text}`, card: `effect:${e.id}` });
  }
  return out;
}

export function knowledgeCard(v: PlayerView, kid: string, inner?: (key: string) => string): string {
  const k = v.knowledge.find(x => x.id === kid);
  if (!k) return '<p class="muted">Unknown.</p>';
  const does = knowledgeDoes(v, kid);
  let h = `<h2>${esc(k.name)}</h2><div class="meta">${k.kind === 'bonus' ? 'insight' : esc(k.kind)} · found turn ${k.turn} pondering ${esc(k.fromLabel)}</div>`;
  // Knowledge vignettes: the discovery's picture, in its tree's style
  if (lookOn('vignettes', v)) h += `<div class="kv-card">${knowledgeVignette(k.name, k.kind, k.lane, v.lanes.find(l => l.id === k.lane)?.color)}</div>`;
  h += `<h3>What it does</h3>`;
  h += does.length
    ? `<ul class="abilities">${does.map(d => `<li>${d.card ? `<a href="#" data-card="${esc(d.card)}">${esc(d.text)}</a>` : esc(d.text)}</li>`).join('')}</ul>`
    : `<p class="warn">${DOES_NOTHING_ALONE}</p>`;
  h += `<p class="muted">You can ponder on it to find what it leads to.</p>`;
  // the thing it unlocked, in full, so one tap shows everything
  const main = k.unlocks.unit ? `unit:${k.unlocks.unit}` : k.unlocks.building ? `building:${k.unlocks.building}` : k.unlocks.work ? `work:${k.unlocks.work}` : k.unlocks.resource ? `res:${k.unlocks.resource}` : '';
  if (main && inner) h += `<div class="inner-card">${inner(main)}</div>`;
  return h;
}

/**
 * Tooltips for dice faces: hovering (or tapping, or focusing) a face with an ability, a curse or an upgrade
 * explains it in a small box beside the face. One listener for the whole page, so every die shown anywhere has it.
 */
export function wireFaceTips() {
  const tip = document.createElement('div');
  tip.className = 'map-tip face-tip';
  tip.hidden = true;
  tip.setAttribute('role', 'tooltip');
  document.body.appendChild(tip);
  let shown: HTMLElement | null = null;
  const show = (el: HTMLElement) => {
    shown = el;
    // Knowledge vignettes: a tree node's tip carries its discovery's picture
    const d = el.dataset;
    if (d.vigName) tip.innerHTML = `<div class="kv-tip">${knowledgeVignette(d.vigName, d.vigKind ?? '', d.vigLane, d.vigTint)}</div><div>${esc(d.tip ?? '')}</div>`;
    else tip.textContent = d.tip ?? '';
    // why an action can't be taken: the dark ink tip, with a pointer
    const why = el.matches('.why-tip');
    tip.className = why ? 'map-tip face-tip why' : 'map-tip face-tip';
    tip.hidden = false;
    const r = el.getBoundingClientRect(), w = Math.min(260, window.innerWidth - 16);
    tip.style.maxWidth = `${w}px`;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - tw - 8, r.left + r.width / 2 - tw / 2));
    const top = r.top - th - 8 >= 8 ? r.top - th - 8 : r.bottom + 8;
    tip.style.left = `${left}px`; tip.style.top = `${top}px`;
    tip.dataset.side = top < r.top ? 'above' : 'below';
    tip.style.setProperty('--arrow', `${Math.max(10, Math.min(tw - 10, r.left + r.width / 2 - left))}px`);
  };
  const hide = () => { shown = null; tip.hidden = true; };
  const faceOf = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>('.face[data-tip], .why-tip[data-tip]') : null);
  // a mouse also gets the tip of a tree node (a tap on a node opens its card instead)
  const tipOf = (t: EventTarget | null) => faceOf(t) ?? (t instanceof Element ? t.closest<HTMLElement>('.tnode[data-tip]') : null);
  document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const f = tipOf(e.target); if (f) { if (f !== shown) show(f); } else if (shown) hide(); });
  document.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') return; const f = faceOf(e.target); if (f && f !== shown) show(f); else hide(); }, true);
  document.addEventListener('focusin', e => { const f = faceOf(e.target); if (f) show(f); });
  document.addEventListener('focusout', () => hide());
  document.addEventListener('scroll', hide, true);
  // the panel redraws: a tip whose face is gone goes too
  new MutationObserver(() => { if (shown && !shown.isConnected) hide(); }).observe(document.body, { childList: true, subtree: true });
}
