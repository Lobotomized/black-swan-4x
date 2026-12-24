// The version editor: the few rules people change most. Every other one is in the Content editor.
import { DEFAULT_RULES, RULE_RANGES, type Mechanics } from '../../core/types';
import { MAP_RESOURCES } from '../../core/mech/mapResources';
import { refreshTexts } from '../../gen/version';
import { esc } from '../cards';
import { btn, changeDie, chip, dieHTML, stepper, type Page, type Studio } from './shared';

const SWITCHES: [keyof Mechanics, string, string][] = [
  ['fog', 'Fog of war', 'You see only the land near your units and cities.'], ['food', 'Food', 'Units eat Food, which limits how large an army you can keep.'],
  ['spells', 'Spellbook', 'Spells can be learned and cast.'], ['ranged', 'Shooting', 'Units can shoot from afar.'],
  ['shootAfterMove', 'Move, then shoot', 'A unit with moves left can still shoot.'], ['highGround', 'High ground', 'Units on hills and mountains defend better.'],
];
const numberOf = (st: Studio, k: string, dflt: number) => { const n = st.set.numbers?.[k]; return typeof n === 'number' ? n : dflt; };
export const rulesPage: Page = {
  html(st) {
    const m = st.set.content.mechanics!, school = (id: string) => !!st.set.trees?.some(t => id.toLowerCase().endsWith(t.id));
    const res = MAP_RESOURCES.filter(r => r.id === 'stone' || school(r.id));
    const onOff = (id: keyof Mechanics) => `<span class="chips tight">${chip(`turn:${id}:1`, 'On', !!m[id])}${chip(`turn:${id}:0`, 'Off', !m[id])}</span>`;
    return `<div class="st-main solo"><section class="st-box"><h4>About this version</h4><textarea class="ink" data-in="notes" rows="2" maxlength="300" placeholder="A few words about it (optional)" aria-label="About this version">${esc(st.set.notes ?? '')}</textarea></section>
      <section class="st-box">${dieHTML('city', 'Every city\'s defence die', st.set.content.cityDefense)}</section>
      <section class="st-box st-stats"><h4>Cities</h4>${m.food ? `<label>Food from every city ${stepper('num', 'foodPerCity', numberOf(st, 'foodPerCity', DEFAULT_RULES.foodPerCity), ...RULE_RANGES.foodPerCity, 'Food from every city')}</label><label>Food from every Food resource a city works ${stepper('num', 'foodPerDeposit', numberOf(st, 'foodPerDeposit', DEFAULT_RULES.foodPerDeposit), ...RULE_RANGES.foodPerDeposit, 'Food from every resource')}</label>` : ''}<label>Buildings a city can hold ${stepper('num', 'buildingSlots', numberOf(st, 'buildingSlots', DEFAULT_RULES.buildingSlots), ...RULE_RANGES.buildingSlots, 'Buildings')}</label></section>
      <section class="st-box"><h4>Rules</h4>${SWITCHES.map(([id, l, h]) => `<div class="st-row wide"><span><b>${l}</b><small>${h}</small></span>${onOff(id)}</div>`).join('')}</section>
      <section class="st-box"><h4>Resources on the map</h4>${res.map(r => `<div class="st-row wide"><span><b>${esc(r.plural[0].toUpperCase() + r.plural.slice(1))}</b></span>${onOff(r.id)}</div>`).join('')}<p class="st-note">Generated maps place them by themselves. On a painted map, only the ones you paint are there.</p></section>
      <p class="st-note">Every other rule is in the full Content editor, with its technical names. ${btn('full', 'Open the Content editor', 'small')}</p></div>`;
  },
  acts: {
    city: (st, a) => { const [what, i] = a.split(':'); st.change(() => changeDie(st.set.content.cityDefense, what, i)); },
    turn: (st, a) => { const [id, v] = a.split(':'); st.change(() => { st.set.content.mechanics![id as keyof Mechanics] = v === '1'; if (id === 'spells' && v === '1') st.set.content.spells ??= {}; if (id.startsWith('shrine') && v === '1') st.set.content.mechanics!.spells = true; refreshTexts(st.set); }); },
    full: st => st.root.dispatchEvent(new CustomEvent('st-full')),
  },
  inputs: { notes: (st, _, v) => st.change(() => { st.set.notes = v.trim() || undefined; }) },
  field(st, h, key, value) {
    if (h === 'num') return st.change(() => { (st.set.numbers ??= {})[key] = Number(value); }, `r:${key}`);
    st.change(() => { st.set.content.cityDefense[Number(h.split(':')[1])].value = Number(value); }, `r:${h}`);
  },
};
