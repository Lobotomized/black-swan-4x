// Knowledge vignettes (start menu look): every discovery in a tree gets a small picture of its own, drawn in its
// tree's style. The words of its name pick the emblem in the middle (a book, a plough, a ship, a sword, a flask ...),
// falling back on what kind of discovery it is; the rest of the name picks the sky, the land and small details. The
// tree picks the style: Knowledge is a sepia scholar's woodcut, Culture has laurels, Magic a violet night of stars,
// Holy gilt rays and a halo, Death a dusk with a moon and a crow, Nature leaves and a green wood, and a skill tree of
// the start menu wears its own colour. Shown on the discovery's card and, with a mouse, in the tree's tooltip.
// A look only: nothing here changes play. Off: cards and tooltips are as they were.
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h; }
function rnd(seed: number) { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x6d2b79f5) >>> 0; s ^= s >>> 13; return (s >>> 0) / 4294967296; }; }
const f = (n: number) => n.toFixed(1);

/** Emblems on a 24 × 24 box. Classes: e (ink body), p (paper cut), g (gold), l (line). */
const EMBLEMS = {
  book: '<path class="e" d="M3 6 Q8 4 12 7 Q16 4 21 6 V19 Q16 17 12 20 Q8 17 3 19 Z"/><path class="p" d="M5 7.4 Q8.4 6.2 11 8.2 V17.6 Q8.4 16 5 17 Z M13 8.2 Q15.6 6.2 19 7.4 V17 Q15.6 16 13 17.6 Z"/><path class="l" d="M6.4 10 H9.6 M6.4 12.4 H9.6 M14.4 10 H17.6 M14.4 12.4 H17.6"/>',
  quill: '<path class="e" d="M19 2 C11 4 6 11 5 20 L7 20 C8 14 11 10 15 8 C12 11 10 14 9 17 C15 15 19 9 19 2 Z"/><path class="l" d="M4 22 L7 18"/><path class="e" d="M12 21 Q15 19 18 21 Q15 23 12 21 Z"/>',
  scroll: '<path class="e" d="M5 5 H17 Q20 5 20 8 V18 Q20 21 17 21 H7"/><path class="p" d="M6 6 H16.5 Q18.8 6 18.8 8 V18 Q18.8 20 16.5 20 H7.5 V8 Z"/><circle class="e" cx="6" cy="19" r="2.4"/><circle class="e" cx="6" cy="7" r="2.4"/><path class="l" d="M9.5 10 H16.5 M9.5 13 H16.5 M9.5 16 H14.5"/>',
  sword: '<path class="e" d="M12 1.5 L14 4 V15 H10 V4 Z"/><path class="g" d="M6 15 H18 V17 H6 Z"/><path class="e" d="M11 17 H13 V21 H11 Z"/><circle class="g" cx="12" cy="22.4" r="1.4"/><path class="l" d="M12 4 V14.4"/>',
  shield: '<path class="e" d="M12 2.5 L20 5 V11 C20 16.5 16 20 12 22 C8 20 4 16.5 4 11 V5 Z"/><path class="p" d="M12 4.6 L18 6.5 V11 C18 15 15 18 12 19.6 Z"/><path class="g" d="M8.5 9 H15.5 M12 6 V18" style="fill:none;stroke-width:1.6"/>',
  spear: '<path class="l" d="M5 21 L18 4" style="stroke-width:1.6"/><path class="e" d="M16 2.5 L21.5 2.5 L21 8 L17.5 6.5 Z"/><path class="g" d="M7 17 L9.5 19.5 M6 18.4 L8 20.4"/>',
  bow: '<path class="e" d="M7 2 Q20 12 7 22 L8 23 Q22.5 12 8 1 Z"/><path class="l" d="M7.4 2 V22"/><path class="l" d="M3 12 H20"/><path class="e" d="M20 12 L17 10 V14 Z M3 12 L5 10.5 M3 12 L5 13.5"/>',
  horse: '<path class="e" d="M6 22 L7 15 C5 13 5 10 7 8 L10 4 L11 6 L14 4 L13 7 C17 8 19 11 18 15 L19 22 H17 L16 17 H10 L9 22 Z"/><circle class="p" cx="10.5" cy="8" r=".9"/><path class="l" d="M14 7 C15 9 15.5 11 15 13"/>',
  plough: '<path class="l" d="M3 6 L15 16" style="stroke-width:1.6"/><path class="e" d="M13 14 L21 15 L19 20 L11 19 Z"/><path class="l" d="M3 6 L2 3 M3 6 L6 5"/><path class="l" d="M2 22 Q8 20 14 22 T24 21"/>',
  sheaf: '<path class="l" d="M12 22 V8 M12 22 L8 9 M12 22 L16 9 M12 22 L5 11 M12 22 L19 11"/><path class="e" d="M12 4 Q10 6 12 9 Q14 6 12 4 Z M8 5.5 Q6.5 8 8.5 10 Q10 7.5 8 5.5 Z M16 5.5 Q14 7.5 15.5 10 Q17.5 8 16 5.5 Z M5 8 Q3.5 10 5.5 12 Q7 9.8 5 8 Z M19 8 Q17 9.8 18.5 12 Q20.5 10 19 8 Z"/><path class="g" d="M8.5 16 H15.5 V17.6 H8.5 Z"/>',
  hammer: '<path class="e" d="M4 5 H15 V10 H4 Z"/><path class="e" d="M15 6 H19 L20 9 H15 Z"/><path class="l" d="M9.5 10 V22" style="stroke-width:2"/><path class="e" d="M3 20 H16 L14 23 H5 Z" opacity=".55"/>',
  gear: '<path class="e" d="M19.0 9.5 L22.2 9.9 L22.2 14.1 L19.0 14.5 L18.7 15.2 L20.7 17.7 L17.7 20.7 L15.2 18.7 L14.5 19.0 L14.1 22.2 L9.9 22.2 L9.5 19.0 L8.8 18.7 L6.3 20.7 L3.3 17.7 L5.3 15.2 L5.0 14.5 L1.8 14.1 L1.8 9.9 L5.0 9.5 L5.3 8.8 L3.3 6.3 L6.3 3.3 L8.8 5.3 L9.5 5.0 L9.9 1.8 L14.1 1.8 L14.5 5.0 L15.2 5.3 L17.7 3.3 L20.7 6.3 L18.7 8.8 Z"/><circle class="p" cx="12" cy="12" r="3.2"/>',
  tower: '<path class="e" d="M8 22 V7 H7 V3 H9 V5 H11 V3 H13 V5 H15 V3 H17 V7 H16 V22 Z"/><path class="p" d="M10.5 22 V18 Q12 16.4 13.5 18 V22 Z"/><path class="p" d="M11.2 9 H12.8 V12 H11.2 Z"/>',
  column: '<path class="e" d="M6 4 H18 V6 H6 Z M7 20 H17 V22 H7 Z"/><path class="e" d="M8 6 H16 V20 H8 Z"/><path class="l" style="stroke:#f6ecd0" d="M10 7 V19 M12 7 V19 M14 7 V19"/>',
  ship: '<path class="e" d="M2 15 H22 L19 20 H5 Z"/><path class="l" d="M12 15 V2"/><path class="e" d="M12.6 3 Q19 8 12.6 13.6 Z"/><path class="e" d="M11.4 4 Q6 8.4 11.4 13.6 Z" opacity=".7"/><path class="l" d="M1 22 Q4 21 7 22 T13 22 T19 22 T24 22"/>',
  anchor: '<circle class="l" cx="12" cy="4" r="2"/><path class="l" d="M12 6 V21 M8 9 H16" style="stroke-width:1.6"/><path class="l" d="M4 14 Q5 21 12 21 Q19 21 20 14" style="stroke-width:1.6"/><path class="e" d="M2.5 15 L4 12 L5.5 15 Z M18.5 15 L20 12 L21.5 15 Z"/>',
  star: '<path class="g" d="M12 1.5 L14.6 9 L22.5 9.2 L16.2 14 L18.6 21.6 L12 17 L5.4 21.6 L7.8 14 L1.5 9.2 L9.4 9 Z"/>',
  moon: '<path class="g" d="M15 2 A10 10 0 1 0 22 18 A8 8 0 1 1 15 2 Z"/>',
  sun: '<circle class="g" cx="12" cy="12" r="5"/><path class="l" d="M12 1.5 V4.5 M12 19.5 V22.5 M1.5 12 H4.5 M19.5 12 H22.5 M4.6 4.6 L6.7 6.7 M17.3 17.3 L19.4 19.4 M4.6 19.4 L6.7 17.3 M17.3 6.7 L19.4 4.6"/>',
  eye: '<path class="e" d="M1.5 12 Q12 2 22.5 12 Q12 22 1.5 12 Z"/><path class="p" d="M4 12 Q12 5 20 12 Q12 19 4 12 Z"/><circle class="e" cx="12" cy="12" r="3.6"/><circle class="g" cx="12" cy="12" r="1.4"/>',
  flask: '<path class="e" d="M9.5 2 H14.5 V8 L20.5 19 Q21.5 22 18 22 H6 Q2.5 22 3.5 19 L9.5 8 Z"/><path class="p" d="M10.8 3.2 H13.2 V8.6 L15.4 12.6 H8.6 L10.8 8.6 Z"/><circle class="p" cx="10" cy="17" r="1.2"/><circle class="p" cx="14.5" cy="18.4" r=".9"/>',
  key: '<circle class="e" cx="7" cy="12" r="5"/><circle class="p" cx="7" cy="12" r="2"/><path class="e" d="M11.5 11 H22 V13 H20.5 V16 H18.5 V13 H17 V15.4 H15 V13 H11.5 Z"/>',
  crown: '<path class="g" d="M3 18 L2 7 L7.4 11.4 L12 4 L16.6 11.4 L22 7 L21 18 Z"/><path class="e" d="M3 18.4 H21 V21 H3 Z"/><circle class="p" cx="12" cy="14" r="1.4"/>',
  coin: '<circle class="g" cx="10" cy="14" r="7"/><circle class="l" cx="10" cy="14" r="5"/><circle class="g" cx="15" cy="9" r="6"/><circle class="l" cx="15" cy="9" r="4.2"/><path class="l" d="M15 6.6 V11.4 M13.2 8 H16.8"/>',
  gem: '<path class="g" d="M5 9 L9 4 H15 L19 9 L12 21 Z"/><path class="l" d="M5 9 H19 M9 4 L12 9 L15 4 M12 9 V21 M9 9 L12 21 L15 9"/>',
  chalice: '<path class="g" d="M5 3 H19 Q19 11 12 12.6 Q5 11 5 3 Z"/><path class="e" d="M11 12.4 H13 V18 H11 Z M7 20 Q12 17 17 20 V22 H7 Z"/><path class="l" d="M7 6 H17"/>',
  leaf: '<path class="e" d="M4 20 C4 10 10 3 21 3 C21 14 14 20 4 20 Z"/><path class="l" style="stroke:#f6ecd0" d="M5 19 C9 14 13 10 18 6 M10 14 L9 10 M13 11 L13.5 7.6 M10 14 L14 14.6"/>',
  tree: '<path class="e" d="M12 2 C6 3 5 8 7 10 C3 12 5 17 10 16 H14 C19 17 21 12 17 10 C19 8 18 3 12 2 Z"/><path class="e" d="M11 15 H13 V22 H11 Z"/><path class="l" d="M7 22 H17"/>',
  fish: '<path class="e" d="M2 12 Q9 4 17 12 Q9 20 2 12 Z M17 12 L22 7 V17 Z"/><circle class="p" cx="6.5" cy="11" r="1"/><path class="l" style="stroke:#f6ecd0" d="M10 9 Q12 12 10 15"/>',
  mountain: '<path class="e" d="M1 21 L9 6 L13 13 L16 9 L23 21 Z"/><path class="p" d="M9 6 L11.4 10.6 L9.6 10 L8 11.4 L6.8 10.2 Z M16 9 L17.8 12.4 L16.4 12 L15 13 Z"/>',
  flame: '<path class="e" d="M12 2 C14 7 19 9 19 15 C19 19.5 15.8 22 12 22 C8.2 22 5 19.5 5 15 C5 11 8 10 8 6 C10 8 10 10 12 11 C12.6 8 12 5 12 2 Z"/><path class="g" d="M12 13 C13.4 15 15.4 16 15.4 18.4 C15.4 20.2 13.8 21 12 21 C10.2 21 8.6 20.2 8.6 18.4 C8.6 16.6 10.6 15.6 12 13 Z"/>',
  skull: '<path class="e" d="M12 2 C6.5 2 4 6 4 10 C4 13 5.5 14.6 7 15.4 V19 H17 V15.4 C18.5 14.6 20 13 20 10 C20 6 17.5 2 12 2 Z"/><circle class="p" cx="8.8" cy="10.4" r="2.2"/><circle class="p" cx="15.2" cy="10.4" r="2.2"/><path class="p" d="M11 15 L12 13 L13 15 Z"/><path class="l" style="stroke:#f6ecd0" d="M10 17 V19 M12 17 V19 M14 17 V19"/>',
  lyre: '<path class="e" d="M5 3 Q3 10 8 14 V20 H16 V14 Q21 10 19 3 Q17 5 17 9 Q17 12 15 13 H9 Q7 12 7 9 Q7 5 5 3 Z"/><path class="l" style="stroke:#f6ecd0" d="M10 13 V19.4 M12 13 V19.4 M14 13 V19.4"/><path class="g" d="M7.4 20 H16.6 V22 H7.4 Z"/>',
  mask: '<path class="e" d="M3 5 Q12 2 21 5 Q21 15 12 21 Q3 15 3 5 Z"/><path class="p" d="M6 9 Q8 7.4 10 9 Q8 10.6 6 9 Z M14 9 Q16 7.4 18 9 Q16 10.6 14 9 Z M8 15 Q12 18 16 15"/>',
  compass: '<circle class="l" cx="12" cy="12" r="9.5"/><path class="e" d="M12 2.5 L14 12 L12 21.5 L10 12 Z"/><path class="g" d="M2.5 12 L12 10 L21.5 12 L12 14 Z"/><circle class="p" cx="12" cy="12" r="1.2"/>',
  pick: '<path class="e" d="M2 8 Q12 0 22 8 Q12 4.4 2 8 Z"/><path class="l" d="M12 5 L13 22" style="stroke-width:2"/>',
  wheel: '<circle class="l" cx="12" cy="12" r="9" style="stroke-width:2"/><circle class="e" cx="12" cy="12" r="2.4"/><path class="l" d="M12 3 V21 M3 12 H21 M5.6 5.6 L18.4 18.4 M5.6 18.4 L18.4 5.6"/>',
  house: '<path class="e" d="M4 12 L12 4 L20 12 V21 H4 Z"/><path class="p" d="M10 21 V15 H14 V21 Z M6.6 13 H9 V15.4 H6.6 Z"/>',
  lamp: '<path class="g" d="M3 15 Q6 11 12 12 H19 L22 10 L20 14 Q18 17 12 17 Q6 17 3 15 Z"/><path class="e" d="M9 17 H15 L16 21 H8 Z"/><path class="e" d="M4.5 13 C3 10 6 8.6 5 6 C7.4 7.4 7.4 10 6 12.4 Z"/>',
} as const;
export type Emblem = keyof typeof EMBLEMS;

/** The words of a name that pick its emblem (the first match from the end of the name wins). */
const WORDS: [Emblem, RegExp][] = [
  ['book', /\b(book|books|writing|letters|alphabet|literacy|grammar|lore|libra\w*|tome|codex|annals|scripture\w*)\b/],
  ['quill', /\b(quill|ink|poetry|poem|drama|rhetoric|law|laws|code|philosophy|logic|education|scribe\w*)\b/],
  ['scroll', /\b(scroll|charter|treaty|decree|census|record\w*|history|chronicle\w*|edict|diplomacy|civil\w*)\b/],
  ['sword', /\b(sword\w*|blade|iron working|bronze working|steel|warrior\w*|knight\w*|chivalry|legion\w*|war|warfare|battle)\b/],
  ['shield', /\b(shield\w*|guard\w*|defen[cs]e|armou?r|ward\w*|fortif\w*|garrison|wall\w*|mason\w*|bulwark)\b/],
  ['spear', /\b(spear\w*|pike\w*|lance\w*|hoplite\w*|phalanx|javelin\w*)\b/],
  ['bow', /\b(bow|bows|archer\w*|archery|crossbow\w*|ranger\w*|hunt\w*)\b/],
  ['horse', /\b(horse\w*|riding|cavalry|stirrup\w*|chariot\w*|rider\w*|mount\w*|steed|husbandry)\b/],
  ['plough', /\b(plough|plow|agricultur\w*|farming|tilling|irrigation|soil|furrow\w*)\b/],
  ['sheaf', /\b(wheat|grain|harvest|sheaf|bread|granary|pottery|food|crop\w*|millet|rice|barley|corn)\b/],
  ['hammer', /\b(hammer|smith\w*|forge\w*|craft\w*|construction|building|engineering|industr\w*|tool\w*|metal\w*)\b/],
  ['gear', /\b(gear\w*|machin\w*|mechanic\w*|clock\w*|engine\w*|steam|invention|automat\w*|electric\w*)\b/],
  ['tower', /\b(tower\w*|castle\w*|keep|citadel\w*|fort\w*|siege)\b/],
  ['column', /\b(column\w*|architecture|temple\w*|monument\w*|civic\w*|republic|monarchy|government|state\w*)\b/],
  ['ship', /\b(ship\w*|sail\w*|boat\w*|galley|navigation|seafaring|harbou?r|caravel\w*|fleet|navy|naval)\b/],
  ['anchor', /\b(anchor\w*|dock\w*|port\w*|wharf|pier|coast\w*)\b/],
  ['star', /\b(star\w*|astronom\w*|astrolog\w*|celestial|heaven\w*|constellation\w*|comet)\b/],
  ['moon', /\b(moon\w*|lunar|night\w*|tide\w*|dream\w*)\b/],
  ['sun', /\b(sun|solar|dawn|day\w*|light|radian\w*)\b/],
  ['eye', /\b(eye\w*|sight|vision\w*|scry\w*|seer\w*|insight\w*|watch\w*|oracle\w*|mystic\w*|mysticism)\b/],
  ['flask', /\b(flask\w*|alchem\w*|chemi\w*|potion\w*|elixir\w*|medicine|herbal\w*|tonic\w*|apothecar\w*|science|brew\w*)\b/],
  ['key', /\b(key\w*|secret\w*|lock\w*|cipher\w*|mysteri\w*|riddle\w*)\b/],
  ['crown', /\b(crown\w*|king\w*|queen\w*|throne|royal\w*|feudal\w*|nobil\w*|dynast\w*|divine right|empire)\b/],
  ['coin', /\b(coin\w*|currency|gold|silver|trade|market\w*|bank\w*|tax\w*|merchant\w*|commerce|tribute)\b/],
  ['gem', /\b(gem\w*|jewel\w*|crystal\w*|ruby|sapphire|diamond\w*|amethyst|emerald\w*|stone)\b/],
  ['chalice', /\b(chalice|grail|cup|wine|faith|holy|sacred|blessing\w*|prayer\w*|monastic\w*|priest\w*|theolog\w*|relig\w*)\b/],
  ['leaf', /\b(leaf|leaves|herb\w*|garden\w*|bloom\w*|flower\w*|seed\w*|sprout\w*|growth|vine\w*|moss)\b/],
  ['tree', /\b(tree\w*|forest\w*|wood\w*|grove\w*|timber|oak\w*|elder\w*|druid\w*)\b/],
  ['fish', /\b(fish\w*|sea|ocean\w*|whal\w*|net\w*|river\w*|lake\w*|pearl\w*)\b/],
  ['mountain', /\b(mountain\w*|hill\w*|peak\w*|stone\w*|rock\w*|quarr\w*|cliff\w*)\b/],
  ['flame', /\b(fire|flame\w*|ember\w*|burn\w*|pyre\w*|kiln\w*|blaze\w*|gunpowder|explos\w*)\b/],
  ['skull', /\b(skull\w*|bone\w*|death|dead|grave\w*|necro\w*|plague\w*|tomb\w*|undead|crypt\w*|curse\w*|reaper\w*)\b/],
  ['lyre', /\b(lyre|music\w*|song\w*|hymn\w*|ballad\w*|chant\w*|bard\w*|ode)\b/],
  ['mask', /\b(mask\w*|theat\w*|festival\w*|mytholog\w*|myth\w*|masque|fable\w*|saga\w*|epic)\b/],
  ['compass', /\b(compass\w*|map\w*|cartograph\w*|survey\w*|explor\w*|geograph\w*|optics|mathemat\w*|geometr\w*)\b/],
  ['pick', /\b(pick\w*|mining|mine\w*|delv\w*|dig\w*|ore\w*|copper)\b/],
  ['wheel', /\b(wheel\w*|road\w*|cart\w*|wagon\w*|transport\w*)\b/],
  ['house', /\b(house\w*|home\w*|village\w*|settle\w*|town\w*|city|cities|urban\w*|sanitation|housing)\b/],
  ['lamp', /\b(lamp\w*|lantern\w*|candle\w*|oil|wisdom|learning|study|scholar\w*|knowledge)\b/],
];
/** When the name says nothing: by kind of discovery. */
const BY_KIND: Record<string, Emblem[]> = {
  unit: ['sword', 'spear', 'bow', 'shield', 'horse'],
  building: ['tower', 'column', 'house', 'hammer'],
  resource: ['gem', 'coin', 'sheaf', 'mountain', 'fish'],
  bonus: ['eye', 'lamp', 'star', 'book', 'key'],
  tech: ['gear', 'compass', 'flask', 'wheel'],
  spell: ['star', 'flame', 'moon', 'eye'],
  work: ['pick', 'hammer', 'wheel', 'plough'],
  ability: ['key', 'eye', 'star'],
};
export function emblemOf(name: string, kind: string): Emblem {
  const n = name.toLowerCase();
  let best: Emblem | null = null, at = -1;
  for (const [e, re] of WORDS) {
    const g = new RegExp(re.source, 'g');
    for (let m = g.exec(n); m; m = g.exec(n)) if (m.index > at) { best = e; at = m.index; }
  }
  if (best) return best;
  const list = BY_KIND[kind] ?? (Object.keys(EMBLEMS) as Emblem[]);
  return list[hash(n) % list.length];
}

export type VigStyle = 'knowledge' | 'culture' | 'magic' | 'holy' | 'death' | 'nature' | 'tree';
/** A tree's style: the built-in ones by id, a skill tree of the start menu by its colour. */
export function styleOfTree(lane: string | undefined): VigStyle {
  const l = lane ?? 'knowledge';
  return l === 'knowledge' || l === 'culture' || l === 'magic' || l === 'holy' || l === 'death' || l === 'nature' ? l : 'tree';
}
const SKIES: Record<VigStyle, string[]> = {
  knowledge: ['#efe2bf', '#eadbb4', '#f2e7c9'], culture: ['#efe6c4', '#e9e3c2'], magic: ['#3b2e5e', '#31284f', '#43345f'],
  holy: ['#f5e7b6', '#f7ecc8'], death: ['#9d93a0', '#8b8292', '#a79aa0'], nature: ['#dce5bd', '#d2dfb2'], tree: ['#efe6cf', '#ece2c6'],
};
const LANDS: Record<VigStyle, string[]> = {
  knowledge: ['#c9b083', '#bca674'], culture: ['#b6b17a', '#a8a36e'], magic: ['#251d3c', '#2c2346'],
  holy: ['#d8c28d', '#cdb47d'], death: ['#5e554f', '#544b47'], nature: ['#6f8a45', '#5f7b3c'], tree: ['#c3b48d', '#b8aa84'],
};

/** A discovery's vignette: 96 × 64, in its tree's style. `tint` is a skill tree's own colour. */
export function knowledgeVignette(name: string, kind: string, lane?: string, tint?: string): string {
  const style = styleOfTree(lane), h = hash(`${name}|${kind}`), r = rnd(h);
  const em = emblemOf(name, kind), id = `kv${h.toString(36)}`;
  const sky = SKIES[style][Math.floor(r() * SKIES[style].length)], land = LANDS[style][Math.floor(r() * LANDS[style].length)];
  const accent = style === 'tree' && tint ? tint : style === 'culture' ? '#3f6b3a' : style === 'magic' ? '#b79ce0' : style === 'holy' ? '#b8892a' : style === 'death' ? '#2e2630' : style === 'nature' ? '#2f6a34' : '#6b4a2b';
  const out: string[] = [];
  // an arched window, its sky and land inside
  const arch = 'M10 62 V24 Q10 4 48 4 Q86 4 86 24 V62 Z';
  out.push(`<defs><clipPath id="${id}"><path d="${arch}"/></clipPath></defs>`);
  out.push(`<g clip-path="url(#${id})"><rect x="0" y="0" width="96" height="64" style="fill:${sky}"/>`);
  if (style === 'holy') out.push(`<g class="kv-rays">${Array.from({ length: 18 }, (_, i) => { const a = (i / 18) * Math.PI * 2; return `<path d="M48 30 L${f(48 + Math.cos(a) * 60)} ${f(30 + Math.sin(a) * 60)}"/>`; }).join('')}</g>`);
  if (style === 'magic') out.push(`<g class="kv-stars">${Array.from({ length: 9 }, () => { const x = 14 + r() * 68, y = 8 + r() * 26, s = 0.8 + r() * 1.2; return `<path d="M${f(x - s)} ${f(y)} H${f(x + s)} M${f(x)} ${f(y - s)} V${f(y + s)}"/>`; }).join('')}</g>`);
  if (style === 'death' || style === 'magic') out.push(`<path class="kv-moon" d="M${f(22 + r() * 8)} 13 a6 6 0 1 0 6 8 a4.6 4.6 0 1 1 -6 -8 Z"/>`);
  if (style === 'knowledge' || style === 'tree') out.push(`<path class="kv-ruled" d="${Array.from({ length: 8 }, (_, i) => `M8 ${8 + i * 4} H88`).join(' ')}"/>`);
  const y1 = 46 + r() * 4;
  out.push(`<path style="fill:${land}" class="kv-land" d="M0 ${f(y1)} Q24 ${f(y1 - 6 - r() * 4)} 48 ${f(y1 - 1)} T96 ${f(y1 - 3)} V64 H0 Z"/>`);
  if (style === 'nature') out.push(`<g class="kv-wood">${Array.from({ length: 5 }, (_, i) => { const x = 12 + i * 18 + r() * 6, y = y1 - 2; return `<path d="M${f(x)} ${f(y)} v-4"/><circle cx="${f(x)}" cy="${f(y - 7)}" r="${f(3.4 + r() * 1.6)}"/>`; }).join('')}</g>`);
  if (style === 'death') out.push(`<path class="kv-crack" d="M20 60 l4 -5 l-2 -3 l5 -4 M70 62 l-3 -6 l4 -3"/><path class="kv-crow" d="M${f(66 + r() * 8)} 14 c1.6 -1.6 3.2 -1.2 3.8 0 c.6 -1.2 2.2 -1.6 3.8 0 c-1.5 -.6 -2.8 0 -3.8 1.3 c-1 -1.3 -2.3 -1.9 -3.8 -1.3 Z"/>`);
  out.push('</g>');
  // the halo or roundel behind the emblem
  if (style === 'holy') out.push('<circle class="kv-halo" cx="48" cy="31" r="20"/>');
  else out.push(`<circle class="kv-disc ${style}" cx="48" cy="31" r="19.5"/>`);
  out.push(`<g class="kv-em ${style}" transform="translate(32.4 15.4) scale(1.3)">${EMBLEMS[em]}</g>`);
  // the style's ornaments on the frame
  if (style === 'culture' || style === 'nature') {
    const sprig = (x: number, flip: number) => `<g transform="translate(${x} 0) scale(${flip} 1)"><path class="kv-stem" d="M0 60 Q-6 42 -2 24"/>${Array.from({ length: 5 }, (_, i) => `<path class="kv-leaf ${style}" d="M${f(-3 + i * 0.4)} ${58 - i * 7} q-6 -2 -6 -6 q5 1 6 6 Z"/>`).join('')}</g>`;
    out.push(sprig(10, 1), sprig(86, -1));
  }
  out.push(`<path class="kv-frame" style="stroke:${accent}" d="${arch}"/><path class="kv-frame thin" style="stroke:${accent}" d="M13 62 V24.5 Q13 7 48 7 Q83 7 83 24.5 V62"/>`);
  if (style === 'holy') out.push('<path class="kv-gilt" d="M46 2 h4 M48 0 v4"/>');
  if (style === 'death') out.push('<path class="kv-bones" d="M30 62 l8 -4 M30 58 l8 4 M58 62 l8 -4 M58 58 l8 4"/>');
  return `<svg class="kvig st-${style}" viewBox="0 0 96 64" data-emblem="${em}" role="img" aria-label="${esc(`A picture of ${name}`)}">${out.join('')}</svg>`;
}
