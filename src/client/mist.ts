/**
 * Colours look, Mist: the game in the palette of Friedrich's Wanderer above the Sea of Fog
 * (mist-grey paper, coat-black ink, slate for the quiet browns). A look only.
 *
 * Rather than keep a second stylesheet in step by hand, the page's own rules are read once and every rule that
 * sets a colour is copied under body.look-mist, with its parchment browns and creams turned to mist greys and slates.
 * Strong accents (realm colours, reds, golds, greens) are left as they are, so meaning carried by colour is kept.
 */
const COLOUR_PROP = /color|background|border|outline|shadow|fill|stroke|^--/;
/** The spellbook keeps its leather and parchment. */
const OWN_COLOURS = /\.spellbook|\.sb-/;
const COLOUR = /#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|rgba?\([^)]*\)/gi;

function rgbOf(c: string): [number, number, number, number] | null {
  if (c[0] === '#') {
    const h = c.length === 4 ? c.slice(1).split('').map(x => x + x).join('') : c.slice(1);
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1];
  }
  const n = c.match(/[\d.]+%?/g);
  if (!n || n.length < 3 || n.slice(0, 3).some(x => x.endsWith('%'))) return null;
  return [+n[0], +n[1], +n[2], n[3] !== undefined ? (n[3].endsWith('%') ? parseFloat(n[3]) / 100 : +n[3]) : 1];
}

/** A parchment brown or cream becomes the matching mist grey or slate; anything else is kept. */
export function mistColour(c: string): string {
  const rgb = rgbOf(c);
  if (!rgb) return c;
  const [r, g, b] = rgb.slice(0, 3).map(x => x / 255), a = rgb[3];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (d < 0.02) return c; // already grey
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  const warm = h >= 12 && h <= 60;
  if (!warm) return c;
  // three bands, after the painting: the pale sky's ivory for paper, the mist's slate blue for the browns, the coat for ink
  let H: number, S: number, L = l;
  if (l > 0.72 && s < 0.9) { H = 44 / 360; S = Math.min(0.3, s * 0.45); }
  else if (l > 0.28 && (s < 0.55 || (l < 0.45 && h < 32))) { H = 212 / 360; S = Math.max(0.16, Math.min(0.3, s * 0.6)); L = Math.min(l, 0.6); }
  else if (l <= 0.28) { H = 205 / 360; S = 0.16; L = l * 0.95; }
  else return c; // golds and bright oranges stay
  const q = L < 0.5 ? L * (1 + S) : L + S - L * S, p = 2 * L - q;
  const ch = (t: number) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  const out = [ch(H + 1 / 3), ch(H), ch(H - 1 / 3)].map(x => Math.round(x * 255));
  return a < 1 ? `rgba(${out.join(',')},${a})` : `#${out.map(x => x.toString(16).padStart(2, '0')).join('')}`;
}

/** Split a selector list on its top-level commas (not the ones inside :is() or :not()). */
function selectors(list: string): string[] {
  const out: string[] = []; let depth = 0, cur = '';
  for (const ch of list) {
    if (ch === '(') depth++; else if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}
const scoped = (sel: string) => selectors(sel).map(s => {
  s = s.trim();
  if (s === ':root' || s === 'html' || s === 'body') return 'body.look-mist';
  if (/^body\b/.test(s)) return s.replace(/^body/, 'body.look-mist');
  if (/^html\b/.test(s)) return s.replace(/^html\s*/, '').trim() ? `body.look-mist ${s.replace(/^html\s*/, '')}` : 'body.look-mist';
  return `body.look-mist ${s}`;
}).join(', ');

/** A rule's declarations, split on the semicolons that are not inside brackets or quotes (data URLs have some). */
function declarations(css: string): string[] {
  const out: string[] = []; let depth = 0, quote = '', cur = '';
  for (const ch of css) {
    if (quote) { if (ch === quote) quote = ''; }
    else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ';' && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function copyRules(rules: CSSRuleList, out: string[]) {
  for (const rule of Array.from(rules)) {
    if (rule instanceof CSSMediaRule) {
      const inner: string[] = [];
      copyRules(rule.cssRules, inner);
      if (inner.length) out.push(`@media ${rule.conditionText} { ${inner.join('\n')} }`);
    } else if (rule instanceof CSSStyleRule) {
      const decl: string[] = [];
      for (const d of declarations(rule.style.cssText)) {
        const at = d.indexOf(':');
        if (at < 0 || !COLOUR_PROP.test(d.slice(0, at).trim())) continue;
        decl.push(OWN_COLOURS.test(rule.selectorText) ? d : d.replace(COLOUR, mistColour));
      }
      // a rule is copied whenever it sets a colour, changed or not, so that later rules still win over earlier ones
      if (decl.length) out.push(`${scoped(rule.selectorText)} { ${decl.join('; ')} }`);
    }
  }
}

/** Map fills: half way from the parchment tint toward the mist, so the land still reads as land (greens stay greenish). */
function towardMist(c: string, t = 0.35): string {
  const m = coolGrey(c);
  const a = rgbOf(c)!, b = rgbOf(m)!;
  return `#${[0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * t).toString(16).padStart(2, '0')).join('')}`;
}
function coolGrey(c: string): string {
  const [r, g, b] = rgbOf(c)!; const l = (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
  return `#${[l - 8, l - 2, l + 10].map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('')}`;
}
const fillsKept = new Map<Record<string, string>, Record<string, string>>();
/** Mist on the map: the land fills shift toward the mist; off puts them back. */
export function mistFills(on: boolean, ...tables: Record<string, string>[]) {
  for (const tb of tables) {
    if (!fillsKept.has(tb)) fillsKept.set(tb, { ...tb });
    const orig = fillsKept.get(tb)!;
    for (const k of Object.keys(orig)) tb[k] = on ? towardMist(orig[k]) : orig[k];
  }
}

let built = false;
/** Copy the page's colour rules under body.look-mist, once. */
export function ensureMist() {
  if (built || typeof document === 'undefined') return;
  built = true;
  const out: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    if ((sheet.ownerNode as Element | null)?.id === 'mist-look') continue;
    try { copyRules(sheet.cssRules, out); } catch { /* a sheet from another origin cannot be read */ }
  }
  const el = document.createElement('style');
  el.id = 'mist-look';
  el.textContent = out.join('\n');
  document.head.append(el);
}
/** Is the map drawn on mist paper now? */
export const mistOn = (): boolean => typeof document !== 'undefined' && document.body.classList.contains('look-mist');
