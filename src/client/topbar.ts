// The client: the top bar.
import { loadFrames } from './panels/spellArt';
import { openSchool } from './panels/spells';
import { photoAllowed } from './photo';
import { lookOn } from './looks';
import { GREAT_KINDS, MECHANIC_IDS, type Mechanics, type Orders, type Topic } from '../core/types';
import type { ViewCity } from '../core/view';
import { esc, foodSVG } from './cards';
import { drawFoundNote, foundPending, openFound } from './found';
import { resourceSVG } from './ink';
import { drawIdle, focusTile } from './input';
import { battleSummary, lastBattle } from './fieldNotes';
import { TOGGLES } from './options';
import { type UILane, acting, choicesOf, cityBuild, cityBuy, cityBuyTile, cityFocus, cityShots, diploAnswers, found, foundName, laneV, lanesHere, paths, pendingCivics, promoOrder, levelOrder, joinOrder, faithOrder, setLane, shots, topicOf, workOrder } from './orders';
import { goldLeft } from './panels/gold';
import { fits, freeSlots, govCards, govSlots, slotTotal } from './panels/governments';
import { closeScreen, renderScreen } from './screens';
import { openCard, renderPanel } from './sidepanel';
import { $, renderer, topbar, ui } from './state';
import { toast } from './toast';
import { faithReady, faithReadyText } from './faithready';
import { needsLearningChoice } from './treeIncome';
import { layoutPhone, narrowScreen } from './phone';

// ---------------------------------------------------------------- top bar
/** The topic pondered, or (Science) the research goal. */
export function currentTopic(): Topic { return topicOf(ui.uiLane); }
export function goalLabel(id: string): string {
  const v = laneV();
  return v.atlas?.find(n => n.id === id)?.name ?? v.research?.refinements.find(x => x.id === id)?.name ?? (id === v.research?.target ? v.research.targetLabel : id);
}
export function topicLabel(t: Topic) {
  const lv = laneV();
  if (lv.research) return t ? goalLabel(t) : 'Choose a research goal';
  return t ? lv.ponder.topics.find(x => x.topic === t)?.label ?? t : 'Choose what to ponder';
}
export const SEASON_MARK: Record<string, string> = { spring: '❀', summer: '☀', autumn: '❦', winter: '❄' };
/** The rules in play, as a strip of marks at the bottom of the map; each explains itself on hover or tap. */
export const RULE_MARK: Partial<Record<keyof Mechanics, string>> = {
  food: '🌾', fog: '☁', unitVision: '👁', peace: '🕊', trade: '⚖', lore: '📜', sequential: '⇄', realtime: '⏱', health: '♥',
  winConquest: '⚔', winDominion: '◩', winScore: '★', winCentre: '◎', winFood: '🍞', winStock: '⛁', winScience: '⚛', winCulture: '❦', winDiplo: '☮', winReligion: '☼', winWonder: '✵', starterTree: '❀', schoolTrees: '☠', diceClassBonus: '⚂', evenEras: '☰', strategic: '⛓', bundles: '⧉',
  monstersLand: '🐺', monstersWater: '🐙', monstersAmphibious: '🐊', openTree: '🌳', science: '⚗', spells: '✦',
  works: '⛏', neighbourhood: '⬡', razeCities: '🔥', strictOrder: '⇢', policies: '⚑', governments: '♔', gold: '●', housing: '⌂', amenities: '♫', naturalWonders: '✺', stone: '▲', altarNature: '☘', altarDeath: '☠', altarHoly: '✠', shrineNature: '❧', shrineDeath: '☥', shrineHoly: '✝', support: '✚', botPersonalities: '♟', civics: '⚖', characters: '♕', schoolDynasty: '♚', siegeEngines: '⛫', cultureTree: '✿', magicTree: '✦', seasons: '❄', wonders: '♜', production: '⚙', population: '☺', ruins: 'Ω', actionPoints: '◆', twoWorlds: '◎', draft: '♠', ranged: '➶', cityCap: '▣', settlerCost: '↗', startUnits: '♞', basicUnits: '⚒', wideCost: '⇲', settlerStart: '⚐', happiness: '☀', tradeRoutes: '⇄', workers: '⚒', greatPeople: '✪', religion: '☼', cityStates: '♖', worldCongress: '⚖', civGrowth: '⤴', civTerrain: '▦', civCombat: '⚔', civUnits: '♙', civTech: '⚗', civBuildings: '⌂', civWorks: '⚘', civDomination: '♛', civWonders: '⛩', civPace: '⏳', civFood: '❦', civTree: '⚛', civTechYields: '⊕', civEmbark: '⛵', civRoads: '═', civWorkerActions: '⚒', civPacts: '✍', civUpkeep: '⚖', civDeficit: '⚠', instantMoves: '➔', onePower: '⚀', terrainDefense: '⛰', highGround: '◭', flanking: '⇶', fortifying: '⛉', promotions: '★', generals: '✠', borderGrowth: '⛶', civ6Tree: '⚛', civ6Units: '♙', civ6Combat: '⚔', civ6Buildings: '⌂', civ6Wonders: '⛩', districts: '▣', builderCharges: '⚒', boosts: '✧', civ6Civics: '✿', civ6Governments: '♔', loyalty: '⚑', governors: '⚜', ages: '⌛', envoys: '✉', grievances: '⚡', alliances: '⚭', emergencies: '⚠', corps: '⚔', traderRoads: '═', tileWonders: '♜', theology: '✝', disasters: '☄', climate: '♨', cityNames: '✎', unitMana: '✧', unitLevels: '⬆', levelChoice: '☝', levelShared: '⚭',
};
export function drawRules() {
  const el = $('rules');
  if (!ui.view) { el.hidden = true; return; }
  const on = MECHANIC_IDS.filter(id => ui.view!.mechanics[id] && !(id === 'realtime' && ui.view!.mechanics.sequential) && !(id === 'science' && !ui.view!.mechanics.openTree));
  const key = on.join(',');
  el.hidden = false;
  if (key === ui.rulesKey) return;
  ui.rulesKey = key;
  const tip = (id: keyof Mechanics) => { const d = TOGGLES[id]; const title = id === 'sequential' ? 'Turn order: one after another' : id === 'realtime' ? 'Turn order: real time' : id === 'health' ? 'Battles: health' : id === 'razeCities' ? 'Taken cities are destroyed' : d.title; return `${title}. ${(d.on ?? d.help)}`; };
  el.innerHTML = `<span class="rules-label">Rules</span>${on.map(id => `<button class="rule" data-rule="${id}" title="${esc(tip(id))}" aria-label="${esc(tip(id))}">${RULE_MARK[id] ?? '•'}</button>`).join('')}`;
  el.querySelectorAll<HTMLButtonElement>('[data-rule]').forEach(b => { b.onclick = () => toast(b.title, 6000); });
  // messages float above the strip
  document.documentElement.style.setProperty('--rules-h', `${el.getBoundingClientRect().height + 8}px`);
}
export function drawTop() {
  drawRules();
  if (!ui.view) return;
  if (ui.view.spellSchools) loadFrames();
  const me = ui.view.players[ui.view.me];
  $('turn').innerHTML = `${esc(me.name)} · turn ${ui.view.turn}`;
  $('turn').style.color = me.color;
  const res = Object.values(ui.view.resources).map(r => `<button class="chip res" data-res="${esc(r.id)}" title="${esc(r.name)}: ${r.amount} stored, +${r.income}/turn">${resourceSVG(r.glyph, 14)} ${esc(r.name)} <b>${r.amount}</b>${r.income ? `<small>+${r.income}</small>` : ''}</button>`).join('');
  // Holy, Death and Nature: there is no Knowledge tree, so a tree of its own is shown first
  if (ui.view.noKnowledge && ui.uiLane === 'knowledge' && lanesHere().length) setLane(lanesHere()[0]);
  const shown = ui.uiLane;
  const chips = lanesHere().map(l => {
    setLane(l);
    const lv = laneV(l), pw = lv.ponder.power, t = currentTopic(), tree = l === 'knowledge' ? '' : `${lv.name} tree: `;
    const required = needsLearningChoice(lv, t);
    const label = !t && !required ? lv.name : topicLabel(t);
    const h = `<button class="chip ponder lane-${l} ${pw === 0 ? 'zero' : ''} ${required ? 'unset' : ''}" ${l === 'knowledge' ? 'id="chip-ponder"' : ''} data-lane-chip="${l}" title="${esc(`${tree}${t ? topicLabel(t) : lv.research ? 'No research goal' : 'No topic chosen'}, ${pw} ${lv.unit} per turn`)}">${l === 'knowledge' ? lv.mark : `${lv.mark}${lv.research ? '⚗' : ''}`} ${esc(label)} <b>+${pw}</b></button>`;
    return h;
  }).join('');
  setLane(shown);
  // Realm-wide points (pondering, culture, faith, the gold treasury, great people) are drawn apart from the ordinary resources.
  const special =
    chips +
    (ui.view.policies ? `<button class="chip culture ${canAdoptPolicy() ? 'ready' : ''}" id="chip-culture" title="${esc(`Culture: ${ui.view.policies.culture} stored, +${ui.view.policies.perTurn} a turn. The next policy costs ${ui.view.policies.cost}.`)}">✿ Culture <b>${ui.view.policies.culture}/${ui.view.policies.cost}</b>${ui.view.policies.perTurn ? `<small>+${ui.view.policies.perTurn}</small>` : ''}</button>`
 : '') +
    (ui.view.faith ? (() => { const f = ui.view.faith!, ready = !!faithReady(f, ui.pendingFaith); const next = !f.pantheon ? f.pantheonCost : !f.founder && f.founded < f.max ? f.foundCost : f.founder ? (f.units ? 0 : f.missionCost) : 0; return `<button class="chip faith ${ready ? 'ready' : ''}" id="chip-faith" title="${esc(`Faith: ${f.amount} stored, +${f.income} a turn.${f.pantheon ? ` Pantheon: +1 ${f.words[f.pantheon]} a city.` : ''}${f.founder ? ` Your religion: +1 ${f.words[f.founder]} for every follower city.` : ''}`)}">☼ Faith <b>${f.amount}${next ? `/${next}` : ''}</b><small>+${f.income}</small></button>`; })() : '') +
    (ui.view.gold ? `<span class="chip gold" title="${esc(`Gold: ${ui.view.gold.amount} in the treasury, ${ui.view.gold.net >= 0 ? '+' : '−'}${Math.abs(ui.view.gold.net)} a turn. In: ${ui.view.gold.income.map(x => `${x.label} +${x.amount}`).join(', ') || 'nothing'}. Upkeep: ${ui.view.gold.upkeep.map(x => `${x.label} −${x.amount}`).join(', ') || 'none'}. ${ui.view.gold.debt === null ? 'If the treasury runs dry, units are disbanded.' : `If the treasury runs dry, what it is short comes out of research (or culture), and after ${ui.view.gold.debt.at} rounds in debt a unit is disbanded each round.${ui.view.gold.debt.turns ? ` In debt for ${ui.view.gold.debt.turns} ${ui.view.gold.debt.turns === 1 ? 'round' : 'rounds'}.` : ''}`}`)}">● Gold <b>${goldLeft()}</b><small>${ui.view.gold.net >= 0 ? '+' : '−'}${Math.abs(ui.view.gold.net)}</small></span>` : '') +
    (ui.view.greats ? (() => { const g = ui.view.greats!, w = g.waiting.length - ui.pendingGreats.length, top = GREAT_KINDS.reduce((a, k) => g.points[k] / Math.max(1, g.rates[k]) > g.points[a] / Math.max(1, g.rates[a]) ? k : a, GREAT_KINDS[0]); return `<button class="chip greats ${w > 0 ? 'ready' : ''}" id="chip-greats" title="${esc(`Great people: ${GREAT_KINDS.map(k => `${g.names[k]} ${g.points[k]}/${g.need} (+${g.rates[k]})`).join(', ')}.${w > 0 ? ` ${w} waiting to be used.` : ''}`)}">✪ ${w > 0 ? `<b>${w} waiting</b>` : `<b>${g.points[top]}/${g.need}</b>`}</button>`; })() : '');
  $('resources').innerHTML =
    (special ? `<span class="res-group special" title="Realm points: pondering, culture, faith, gold and great people, gathered by the whole realm">${special}</span>` : '') +
    `<span class="res-group ordinary">` +
    (ui.view.food ? `<button class="chip res ${ui.view.food.used >= ui.view.food.cap ? 'full' : ''}" data-res="food" title="${esc(`Food: your cities and units eat ${ui.view.food.used} of ${ui.view.food.cap}. Each city eats 1, most units 1, heavy ones 2.`)}">${foodSVG(14)} Food <b>${ui.view.food.used}/${ui.view.food.cap}</b></button>`
      : ui.view.supply ? `<span class="chip ${ui.view.supply.penalty ? 'full' : ''}" title="${esc(ui.view.supply.penalty !== undefined ? `Units / supply (5, +1 a city, +1 for every 2 citizens). Each unit past it slows every city's production by 10%, up to 70%${ui.view.supply.penalty ? `: now −${ui.view.supply.penalty}%` : ''}.` : 'Units / supply limit')}">Units <b>${ui.view.supply.used}/${ui.view.supply.cap}</b>${ui.view.supply.penalty ? `<small> −${ui.view.supply.penalty}%</small>` : ''}</span>` : '') +
    (ui.view.cityStates ? (() => { const cs = ui.view.cityStates!, f = cs.list.filter(m => m.alive && m.standing > 0).length, a = cs.list.filter(m => m.alive && m.standing === 2).length; return `<button class="chip minors" id="chip-minors" title="${esc(`City-states: ${cs.list.filter(m => m.alive).map(m => `${m.name} ${m.influence}${m.standing === 2 ? ' (your ally)' : m.standing ? ' (friend)' : ''}`).join(', ') || 'none'}.`)}">♖ <b>${f}</b>${a ? `<small> ${f === 1 ? 'friend' : 'friends'}, ${a} allied</small>` : `<small> ${f === 1 ? 'friend' : 'friends'}</small>`}</button>`; })() : '') +
    (ui.view.climate ? `<span class="chip" title="${esc(`Climate: phase ${ui.view.climate.phase} of 7. The world has emitted ${ui.view.climate.co2}${ui.view.climate.next ? `; phase ${ui.view.climate.phase + 1} comes at ${ui.view.climate.next}` : ''}. Your realm emits ${ui.view.climate.emits} a round. Each phase makes disasters likelier; from the third the seas rise.`)}">♨ <small>phase ${ui.view.climate.phase}</small></span>` : '') +
    (ui.view.age ? `<span class="chip" title="${esc(`Era ${ui.view.age.era}, a ${ui.view.age.kind} age. Era score ${ui.view.age.score}: under ${ui.view.age.dark} the next age is dark, at ${ui.view.age.golden} or more golden.`)}">${ui.view.age.kind === 'dark' ? '☾' : ui.view.age.kind === 'normal' ? '⌛' : '☀'} <small>${ui.view.age.kind} · ${ui.view.age.score}</small></span>` : '') +
    (ui.view.happiness ? `<span class="chip happy ${ui.view.happiness.total < 0 ? 'zero' : ''}" title="${esc(`Happiness ${ui.view.happiness.total >= 0 ? '+' : '−'}${Math.abs(ui.view.happiness.total)}: ${ui.view.happiness.parts.map(x => `${x.label} ${x.amount >= 0 ? '+' : '−'}${Math.abs(x.amount)}`).join(', ') || 'no cities yet'}.${ui.view.happiness.production ? ` Cities build ${ui.view.happiness.production > 0 ? '+' : '−'}${Math.abs(ui.view.happiness.production)}%.` : ''} ${ui.view.happiness.golden ? `Golden age: ${ui.view.happiness.golden} ${ui.view.happiness.golden === 1 ? 'turn' : 'turns'} left.` : `Golden age: ${ui.view.happiness.points} of ${ui.view.happiness.need} stored.`}`)}">${ui.view.happiness.golden ? '☀' : ui.view.happiness.total < 0 ? '☹' : '☺'} <b>${ui.view.happiness.total >= 0 ? '+' : '−'}${Math.abs(ui.view.happiness.total)}</b><small>${ui.view.happiness.golden ? `golden ${ui.view.happiness.golden}` : `${ui.view.happiness.points}/${ui.view.happiness.need}`}</small></span>` : '') +
    (ui.view.ap ? `<span class="chip ap ${acting().length >= ui.view.ap.total ? 'full' : ''}" title="${esc(`Action points: ${ui.view.ap.total} orders this turn (${ui.view.ap.parts.map(x => `${x.label} ${x.amount}`).join(', ')}). Every unit you move, or that founds a city, spends one. Units without orders hold. Unspent points are lost.`)}">◆ Orders <b>${acting().length}/${ui.view.ap.total}</b></span>` : '') +
    (ui.view.season ? `<span class="chip season" title="${esc(`Seasons turn every ${ui.view.season.length} turns. Only abilities that name a season care which one it is.`)}">${SEASON_MARK[ui.view.season.name] ?? ''} ${ui.view.season.name[0].toUpperCase() + ui.view.season.name.slice(1)} <small>${ui.view.season.turnsLeft} left</small></span>` : '') +
    (ui.view.spellSchools ?? []).filter(s => s.mana).map(s => `<button class="chip res" data-mana="${esc(s.id)}" title="${esc(`${s.name} mana: ${s.power} stored, +${s.gain} a turn from the ${s.name} Shrines in your cities' land${ui.view!.mechanics.schoolDynasty ? ' and your ruler' : ''}. It pays for ${s.name} spells.`)}"><span style="color:${esc(s.color)}">${esc(s.mark)}</span> ${esc(s.name)} mana <b>${s.power}</b>${s.gain ? `<small>+${s.gain}</small>` : ''}</button>`).join('') +
    (res || '<span class="chip"><i>no resources known yet</i></span>') + '</span>';
  $('resources').querySelectorAll<HTMLButtonElement>('[data-res]').forEach(b => { b.onclick = () => openCard(`res:${b.dataset.res}`); });
  $('resources').querySelectorAll<HTMLButtonElement>('[data-lane-chip]').forEach(b => { b.onclick = () => { const l = b.dataset.laneChip as UILane; ui.selection = ui.selection?.kind === 'ponder' && ui.uiLane === l ? null : { kind: 'ponder' }; setLane(l); drawTop(); renderPanel(); }; });
  $('resources').querySelectorAll<HTMLButtonElement>('[data-mana]').forEach(b => { b.onclick = () => { openSchool(b.dataset.mana!); ui.selection = { kind: 'spells' }; renderPanel(); }; });
  const cc = document.getElementById('chip-culture');
  if (cc) cc.onclick = () => { ui.selection = ui.selection?.kind === 'policies' ? null : { kind: 'policies' }; renderPanel(); };
  const cm = document.getElementById('chip-minors');
  if (cm) cm.onclick = () => { ui.selection = ui.selection?.kind === 'minors' ? null : { kind: 'minors' }; renderPanel(); };
  const cf = document.getElementById('chip-faith');
  if (cf) cf.onclick = () => { ui.selection = ui.selection?.kind === 'faith' ? null : { kind: 'faith' }; renderPanel(); };
  const cg = document.getElementById('chip-greats');
  if (cg) cg.onclick = () => { ui.selection = ui.selection?.kind === 'greats' ? null : { kind: 'greats' }; renderPanel(); };
  drawFoundNote();
  const report = lastBattle(ui.view.me), battle = $('btn-battle');
  battle.hidden = !report;
  if (report) {
    battle.textContent = `Last battle: ${battleSummary(report)}`;
    battle.title = report.text;
  }
  const end = $<HTMLButtonElement>('btn-end');
  const notMine = !!ui.view.turnOrder && ui.view.turnOrder.active !== ui.view.me;
  end.disabled = ui.submitted || ui.view.winner !== null || !me.alive || notMine;
  const pickLane = laneNeedingPick(), mustPick = pickLane !== undefined, idle = idleCities().length, adopt = ui.selection?.kind !== 'policies' && needsPolicy(), pray = ui.selection?.kind !== 'faith' && needsFaith(), wed = ui.selection?.kind !== 'dynasty' && needsMarriage();
  end.textContent = notMine ? `${ui.view.players[ui.view.turnOrder!.active].name}'s turn` : ui.submitted ? 'Waiting…' : foundPending() ? 'See what you found' : mustPick ? (laneV(pickLane).research ? 'Pick a research goal' : 'Pick what to ponder') : idle ? `Choose production (${idle})` : adopt ? 'Adopt a policy' : pray === 'pantheon' ? 'Choose a pantheon' : pray ? 'Found a religion' : wed ? 'Choose a suitor' : 'End turn';
  end.title = !ui.submitted && !mustPick && idle ? `${idle} ${idle === 1 ? 'city is' : 'cities are'} producing nothing` : !ui.submitted && !mustPick && adopt ? 'You can adopt a policy' : !ui.submitted && !mustPick && pray ? faithReadyText(pray) : '';
  end.classList.toggle('sealed', ui.submitted && !notMine);
  end.classList.toggle('must-ponder', (mustPick || !!idle || adopt || !!pray || wed || foundPending()) && !ui.submitted);
  $('btn-victory').classList.toggle('must-ponder', !ui.victorySeen && ui.view.turn <= 1);
  const sb = $<HTMLButtonElement>('btn-spells');
  sb.hidden = !ui.view.spells;
  const sbName = ui.view.spellbooks?.length === 1 ? ui.view.spellbooks[0] : 'Spells';
  sb.textContent = ui.pendingCasts.length ? `${sbName} (${ui.pendingCasts.length})` : sbName;
  const pb = $<HTMLButtonElement>('btn-policies');
  pb.hidden = !ui.view.policies;
  const canAdopt = canAdoptPolicy();
  pb.textContent = ui.pendingPolicy ? 'Policies (1)' : 'Policies';
  pb.title = ui.view.policies ? `Social policies: ${ui.view.policies.culture} culture (+${ui.view.policies.perTurn} a turn); the next costs ${ui.view.policies.cost}` : '';
  pb.classList.toggle('must-ponder', canAdopt && !ui.submitted);
  const gob = $<HTMLButtonElement>('btn-governors');
  gob.hidden = !ui.view.governors;
  if (ui.view.governors) {
    const free = ui.view.governors.free - ui.pendingGovernors.filter(o => o.appoint || o.promote).length;
    gob.textContent = free > 0 ? `Governors (${free})` : 'Governors';
    gob.classList.toggle('must-ponder', free > 0 && !ui.submitted);
  }
  const cvb = $<HTMLButtonElement>('btn-civics');
  cvb.hidden = !ui.view.civics;
  if (ui.view.civics) {
    const waiting = ui.view.civics.open.filter(c => !pendingCivics.has(c.id)).length;
    cvb.textContent = waiting ? `Civics (${waiting})` : 'Civics';
    cvb.title = waiting ? `${waiting} civic ${waiting === 1 ? 'decision waits' : 'decisions wait'} for you` : 'Civics: your ideology and the decisions you settled';
    cvb.classList.toggle('must-ponder', !!waiting && !ui.submitted);
  }
  const dyb = $<HTMLButtonElement>('btn-dynasty');
  dyb.hidden = !ui.view.dynasty;
  if (ui.view.dynasty) {
    const r = ui.view.dynasty.people.find(c => c.id === ui.view!.dynasty!.ruler);
    const ask = suitorsWaiting().length;
    dyb.textContent = ask ? `Dynasty (${ask})` : 'Dynasty';
    dyb.classList.toggle('must-ponder', !!ask && !ui.submitted);
    dyb.title = ask ? 'Three suitors wait for your answer' : r ? `House ${ui.view.dynasty.house}: ${r.name}, aged ${r.age}, rules` : 'Your ruling family';
  }
  const gb = $<HTMLButtonElement>('btn-government');
  gb.hidden = !ui.view.governments;
  if (ui.view.governments) {
    const gv = ui.view.governments, empty = freeSlots() > 0 && gv.deck.some(c => !c.problem && !govCards().includes(c.id) && fits([...govCards(), c.id]));
    gb.textContent = ui.pendingGov ? 'Government •' : 'Government';
    gb.title = gv.current ? `Government: ${gv.governments.find(g => g.id === gv.current)?.name}; ${govCards().length} of ${slotTotal(govSlots())} slots filled` : 'Governments: take a government and fill its slots with policy cards';
    gb.classList.toggle('must-ponder', !ui.submitted && !ui.pendingGov && (!gv.current ? gv.governments.some(g => !g.problem) : empty));
  }
  // Trees: a button for each, so every tree is one tap away
  const here = lanesHere();
  $('btn-book').textContent = here.length > 1 ? '∴ Knowledge' : 'Knowledge';
  $('btn-book').hidden = !!ui.view.noKnowledge;
  $('btn-book').classList.toggle('on-tree', ui.openScreen === 'tree' && ui.uiLane === 'knowledge' && here.length > 1);
  const tb = $('tree-btns');
  tb.innerHTML = (ui.view.lanes ?? []).map(lv => `<button class="ink-btn tree-btn lane-${esc(lv.id)} ${ui.openScreen === 'tree' && ui.uiLane === lv.id ? 'on-tree' : ''}" style="--lane:${esc(lv.color)}" data-tree-btn="${esc(lv.id)}" title="The ${esc(lv.name)} tree">${lv.mark} ${esc(lv.name)}</button>`).join('');
  tb.querySelectorAll<HTMLButtonElement>('[data-tree-btn]').forEach(b => { b.onclick = () => openTree(b.dataset.treeBtn!); });
  drawIdle();
  const mv = $<HTMLButtonElement>('btn-march');
  // always in the bar during a match, so it can be found; greyed out until there is a unit to send
  const movers = ui.view.units.filter(u => u.mine && (u.carriedBy === undefined || u.guarded)).length;
  mv.hidden = !ui.view.players[ui.view.me]?.alive;
  mv.disabled = movers === 0 || ui.submitted;
  mv.title = movers ? `Send all your units (${movers}, settlers too) toward one place` : 'No units to send yet: train one in a city first';
  mv.classList.toggle('on-tree', ui.marching);
  const ow = $<HTMLButtonElement>('btn-world');
  ow.hidden = (ui.view.grid.planes ?? 1) < 2;
  ow.textContent = renderer.viewPlane() ? 'Known world' : 'Otherworld';
  // Photo mode (a look): its button, only when the match has it
  $<HTMLButtonElement>('btn-photo').hidden = !photoAllowed();
  // Chronicle (a look): its button, only when the match has it
  $<HTMLButtonElement>('btn-chronicle').hidden = !lookOn('chronicle', ui.view);
  const dip = $<HTMLButtonElement>('btn-diplo');
  dip.hidden = !ui.view.diplomacy;
  const waiting = ui.view.diplomacy?.incoming.filter(d => !diploAnswers.has(d.id)).length ?? 0;
  dip.textContent = waiting ? `Diplomacy (${waiting})` : 'Diplomacy';
  dip.classList.toggle('must-ponder', waiting > 0 && !ui.submitted);
  // the panel starts below the top bar, however many rows it wraps to
  document.documentElement.style.setProperty('--top', `${Math.max(narrowScreen() ? 0 : 76, topbar.getBoundingClientRect().bottom + 8)}px`);
  // phones: the dock at the bottom and the Menu
  layoutPhone();
}
/** The tree buttons: one per tree (Knowledge, and every other tree in play); each opens its own tree. */
export function openTree(l: UILane) {
  if (ui.openScreen === 'tree' && ui.uiLane === l) { closeScreen(); return; }
  setLane(l); ui.openScreen = 'tree'; drawTop(); renderScreen();
}
/** Social policies: is there a policy you could adopt now (and none chosen yet)? */
export function canAdoptPolicy(): boolean {
  const pv = ui.view?.policies;
  return !!pv && !ui.pendingPolicy && pv.culture >= pv.cost && pv.branches.some(b => (!b.open && !b.problem) || b.policies.some(x => !x.adopted && !x.problem));
}
/** Next asks for a policy while one can be adopted, unless you chose to keep your culture this turn. */
export function needsPolicy(): boolean {
  return !!ui.view && ui.view.winner === null && ui.view.players[ui.view.me].alive && ui.policyLater !== ui.view.turn && canAdoptPolicy();
}
/** Religion: Next asks for a pantheon or a religion once your faith is enough, unless you chose to keep your faith this turn. */
export function needsFaith(): 'pantheon' | 'found' | null {
  if (!ui.view || ui.view.winner !== null || !ui.view.players[ui.view.me].alive || ui.faithLater === ui.view.turn) return null;
  return faithReady(ui.view.faith, ui.pendingFaith);
}
/** Dynasties: who of your family has three suitors waiting and no answer yet. */
export const suitorsWaiting = () => (ui.view?.dynasty?.suits ?? []).filter(s => s.offers.length && !ui.pendingMarry.has(s.person));
/** Next asks for an answer to the suitors, unless you chose to let them wait this turn. */
export const needsMarriage = (): boolean => !!ui.view && ui.view.winner === null && ui.view.players[ui.view.me].alive && ui.marryLater !== ui.view.turn && suitorsWaiting().length > 0;
/** Whether a learning choice is required before ending this turn. */
export function needsPonder(): boolean { return !!laneNeedingPick(); }
/** Each tree qualifies independently, using its current income, not a queued source. */
export function laneNeedingPick(): UILane | undefined {
  if (!ui.view || !ui.view.players[ui.view.me].alive || ui.view.winner !== null) return undefined;
  return lanesHere().find(l => needsLearningChoice(laneV(l), topicOf(l)));
}
/** Your cities with nothing in production and no choice made this turn ("Nothing" picked on purpose counts as a choice). */
export function idleCities(): ViewCity[] {
  if (!ui.view || ui.view.winner !== null || !ui.view.players[ui.view.me].alive) return [];
  return ui.view.cities.filter(c => c.mine && !c.build && !(ui.buildQueues.get(c.id) ?? c.buildQueue)?.length && !cityBuild.has(c.id) && (c.buildOptions ?? []).some(o => !o.blocked));
}
export function promptIdleCity(): boolean {
  const c = idleCities()[0];
  if (!c) return false;
  ui.selection = { kind: 'city', id: c.id };
  renderPanel();
  focusTile(c.tile);
  return true;
}
/** What stands on a tile, for a shot's wording: a foe's unit, or a city. */
export function targetName(tile: number): string {
  const v = ui.view!;
  const u = v.units.find(x => x.tile === tile && x.carriedBy === undefined), c = v.cities.find(x => x.tile === tile);
  return u ? `${v.players[u.owner].name}'s ${v.unitTypes[u.type]?.name ?? 'unit'}` : c ? c.name : 'that tile';
}
export function endTurn() {
  if (!ui.view || !ui.session || ui.submitted) return;
  if (foundPending()) { openFound(); return; }
  if (needsPonder()) { setLane(laneNeedingPick()!); ui.selection = { kind: 'ponder' }; drawTop(); renderPanel(); return; }
  if (promptIdleCity()) return;
  if (needsPolicy() && ui.selection?.kind !== 'policies') { ui.selection = { kind: 'policies' }; renderPanel(); return; }
  if (needsFaith() && ui.selection?.kind !== 'faith') { ui.selection = { kind: 'faith' }; renderPanel(); return; }
  if (needsMarriage() && ui.selection?.kind !== 'dynasty') { ui.dynastyPick = null; ui.selection = { kind: 'dynasty' }; renderPanel(); return; }
  const orders = buildOrders();
  ui.submitted = true;
  drawTop();
  ui.session.submit(orders);
}
/** The orders as they stand right now. */
export function buildOrders(): Orders {
  const v = ui.view!;
  const orders: Orders = { player: v.me, units: [], cities: [] };
  const kc = choicesOf('knowledge');
  if (kc.ponder) orders.ponder = kc.ponder;
  if (kc.research !== null) orders.research = kc.research;
  for (const l of lanesHere().filter(x => x !== 'knowledge')) {
    const c = choicesOf(l);
    if (c.ponder || c.research !== null) (orders.lanes ??= {})[l] = { ...(c.ponder ? { ponder: c.ponder } : {}), ...(c.research !== null ? { research: c.research } : {}) };
  }
  if (ui.pendingCasts.length) orders.casts = [...ui.pendingCasts];
  if (ui.pendingMarry.size) orders.marry = [...ui.pendingMarry].map(([person, pick]) => ({ person, pick }));
  if (ui.pendingGreats.length) orders.greats = [...ui.pendingGreats];
  if (ui.pendingFaith) orders.religion = { ...ui.pendingFaith };
  if (ui.pendingBuys.length) orders.religion = { ...(orders.religion ?? {}), buy: [...ui.pendingBuys] };
  if (ui.pendingGifts.length) orders.gifts = [...ui.pendingGifts];
  if (ui.pendingEnvoys.length) orders.envoys = [...ui.pendingEnvoys];
  if (ui.pendingWar.length) orders.war = [...ui.pendingWar];
  if (ui.pendingPolicy) orders.policy = ui.pendingPolicy;
  if (ui.pendingGovernors.length) orders.governors = [...ui.pendingGovernors];
  if (pendingCivics.size) orders.civics = [...pendingCivics].map(([id, choice]) => ({ id, choice }));
  if (ui.pendingGov) orders.government = { ...(ui.pendingGov.id ? { id: ui.pendingGov.id } : {}), cards: [...ui.pendingGov.cards] };
  if (v.diplomacy) orders.diplomacy = [...[...diploAnswers].map(([deal, kind]) => ({ kind, deal })), ...ui.draftOffers];
  const first = acting();
  for (const u of [...v.units].sort((a, b) => (first.includes(a.id) ? first.indexOf(a.id) : 1e9) - (first.includes(b.id) ? first.indexOf(b.id) : 1e9))) {
    if (!u.mine) continue;
    const o: Orders['units'][number] = { unit: u.id };
    if (workOrder.has(u.id) && !paths.get(u.id)?.length) o.work = workOrder.get(u.id);
    if (promoOrder.has(u.id)) o.promote = promoOrder.get(u.id);
    if (levelOrder.has(u.id)) o.levelPick = levelOrder.get(u.id);
    if (joinOrder.has(u.id)) o.join = joinOrder.get(u.id);
    if (faithOrder.has(u.id)) Object.assign(o, faithOrder.get(u.id));
    if (found.has(u.id)) { o.found = true; if (foundName.has(u.id)) o.name = foundName.get(u.id); }
    else if (ui.raises.has(u.id)) o.raise = ui.raises.get(u.id);
    else if (shots.has(u.id)) o.shoot = shots.get(u.id);
    else if (paths.get(u.id)?.length) o.path = paths.get(u.id);
    if (ui.unloads.has(u.id)) o.unload = ui.unloads.get(u.id);
    orders.units.push(o);
  }
  for (const c of v.cities) {
    if (!c.mine) continue;
    const o: Orders['cities'][number] = { city: c.id };
    if (cityBuild.has(c.id)) o.build = cityBuild.get(c.id)!;
    if (ui.buildQueues.has(c.id)) o.buildQueue = ui.buildQueues.get(c.id)!;
    if (cityFocus.has(c.id)) o.focus = cityFocus.get(c.id)!;
    if (cityShots.has(c.id)) o.shoot = cityShots.get(c.id)!;
    if (cityBuy.has(c.id)) o.buy = true;
    if (cityBuyTile.has(c.id)) o.buyTile = cityBuyTile.get(c.id)!;
    orders.cities.push(o);
  }
  return orders;
}
