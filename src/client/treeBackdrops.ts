// Tree backdrops (start menu, Screens and effects): each tree screen gets a backdrop of its own behind the discoveries.
// Holy is drawn like a stained-glass window, Death like a carved crypt wall with niches, Nature as a living tree with
// its roots; Knowledge gets a ruled ledger, Culture a woven tapestry and Magic a star chart. Any other tree (a skill
// tree from the start menu, a generated one) picks one from the words of its name, else from its colour. The backdrop
// is faint, so the tree stays easy to read, and it is made from the tree's id, so it is the same every time.
// A look only: nothing here changes play.
export type BackdropStyle = 'glass' | 'crypt' | 'roots' | 'ledger' | 'tapestry' | 'stars';
export const BACKDROP_STYLES: readonly BackdropStyle[] = ['glass', 'crypt', 'roots', 'ledger', 'tapestry', 'stars'];

const BY_ID: Record<string, BackdropStyle> = { holy: 'glass', death: 'crypt', nature: 'roots', knowledge: 'ledger', culture: 'tapestry', magic: 'stars' };

/** The backdrop a tree gets: its own for the built-in trees, else by the words of its name, else by its colour. */
export function backdropFor(id: string, name = '', color = ''): BackdropStyle {
  if (BY_ID[id]) return BY_ID[id];
  const n = name.toLowerCase();
  if (/\b(holy|faith|light|sun|saint\w*|church|divine|heaven\w*|angel\w*|temple)\b/.test(n)) return 'glass';
  if (/\b(death|necro\w*|bone\w*|grave\w*|shadow\w*|night|crypt|doom|blood)\b/.test(n)) return 'crypt';
  if (/\b(nature|wild\w*|beast\w*|grove|forest|druid\w*|green|earth|life)\b/.test(n)) return 'roots';
  if (/\b(magic|arcane|star\w*|mana|sorcer\w*|mystic\w*|astral|sky)\b/.test(n)) return 'stars';
  if (/\b(culture|art\w*|song\w*|poet\w*|saga|lore|music)\b/.test(n)) return 'tapestry';
  if (/\b(knowledge|science|learning|craft\w*|war\w*|trade|industry|engineer\w*)\b/.test(n)) return 'ledger';
  const m = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return 'ledger';
  const v = parseInt(m[1], 16), r = (v >> 16) / 255, g = ((v >> 8) & 255) / 255, b = (v & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max - min < 0.08) return max < 0.4 ? 'crypt' : 'ledger';
  const h = max === r ? ((g - b) / (max - min) + 6) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
  const deg = h * 60;
  if (deg < 20 || deg >= 330) return 'tapestry';
  if (deg < 65) return 'glass';
  if (deg < 170) return 'roots';
  if (deg < 250) return 'stars';
  return 'crypt';
}

function rng(seed: number) { let s = (seed >>> 0) || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296; }
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h; }
const f = (n: number) => n.toFixed(1);

/** The backdrop as an SVG picture, 600 × 400, meant to cover the tree screen. */
export function backdropSVG(style: BackdropStyle, id: string): string {
  const rnd = rng(hash(id + style)), W = 600, H = 400, out: string[] = [];
  switch (style) {
    case 'glass': {
      // a tall pointed window: panes of coloured glass in a lead grid, a rose at the top
      const cols = ['#c9a43c', '#3f5f9a', '#9a3a2e', '#4f7a45', '#e2cf8e', '#6b4f8a'];
      const cx = W / 2, top = 20, bot = H - 10, hw = 220;
      out.push(`<clipPath id="win"><path d="M${cx - hw} ${bot} V${top + 150} Q${cx - hw} ${top} ${cx} ${top} Q${cx + hw} ${top} ${cx + hw} ${top + 150} V${bot} Z"/></clipPath><g clip-path="url(#win)">`);
      const step = 46;
      for (let y = top - step; y < bot + step; y += step) for (let x = cx - hw - step; x < cx + hw + step; x += step) {
        const j = () => (rnd() - 0.5) * 18;
        const a = [x + j(), y + j()], b = [x + step + j(), y + j()], c = [x + step + j(), y + step + j()], d = [x + j(), y + step + j()];
        const col1 = cols[Math.floor(rnd() * cols.length)], col2 = cols[Math.floor(rnd() * cols.length)];
        out.push(`<path d="M${f(a[0])} ${f(a[1])} L${f(b[0])} ${f(b[1])} L${f(c[0])} ${f(c[1])} Z" fill="${col1}"/><path d="M${f(a[0])} ${f(a[1])} L${f(c[0])} ${f(c[1])} L${f(d[0])} ${f(d[1])} Z" fill="${col2}"/>`);
        out.push(`<path d="M${f(a[0])} ${f(a[1])} L${f(b[0])} ${f(b[1])} L${f(c[0])} ${f(c[1])} L${f(d[0])} ${f(d[1])} Z M${f(a[0])} ${f(a[1])} L${f(c[0])} ${f(c[1])}" fill="none" stroke="#2a1d12" stroke-width="3"/>`);
      }
      out.push(`<circle cx="${cx}" cy="${top + 110}" r="70" fill="#e2cf8e" stroke="#2a1d12" stroke-width="5"/>`);
      for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; out.push(`<path d="M${cx} ${top + 110} L${f(cx + Math.cos(a) * 70)} ${f(top + 110 + Math.sin(a) * 70)}" stroke="#2a1d12" stroke-width="3"/><circle cx="${f(cx + Math.cos(a + 0.26) * 48)}" cy="${f(top + 110 + Math.sin(a + 0.26) * 48)}" r="11" fill="${cols[k % cols.length]}" stroke="#2a1d12" stroke-width="3"/>`); }
      out.push(`<circle cx="${cx}" cy="${top + 110}" r="16" fill="#c9a43c" stroke="#2a1d12" stroke-width="3"/></g>`);
      out.push(`<path d="M${cx - hw} ${bot} V${top + 150} Q${cx - hw} ${top} ${cx} ${top} Q${cx + hw} ${top} ${cx + hw} ${top + 150} V${bot}" fill="none" stroke="#6b5a3a" stroke-width="12"/>`);
      return wrap(out.join(''), 0.22);
    }
    case 'crypt': {
      // courses of dressed stone, with arched niches holding skulls
      out.push(`<rect width="${W}" height="${H}" fill="#8f8a84"/>`);
      const ch = 34;
      for (let y = 0, row = 0; y < H; y += ch, row++) {
        let x = row % 2 ? -40 : 0;
        while (x < W) {
          const w = 60 + rnd() * 50, shade = 120 + Math.floor(rnd() * 30);
          out.push(`<rect x="${f(x + 2)}" y="${y + 2}" width="${f(w - 4)}" height="${ch - 4}" fill="rgb(${shade},${shade - 6},${shade + 4})" stroke="#2a1d12" stroke-width="1.5"/>`);
          x += w;
        }
      }
      for (let k = 0; k < 5; k++) {
        const x = 50 + k * 120 + (rnd() - 0.5) * 20, y = 90 + (k % 2) * 160;
        out.push(`<path d="M${f(x - 30)} ${y + 50} V${y} Q${f(x - 30)} ${y - 32} ${f(x)} ${y - 32} Q${f(x + 30)} ${y - 32} ${f(x + 30)} ${y} V${y + 50} Z" fill="#2c2433" stroke="#1a141f" stroke-width="3"/>`);
        out.push(`<circle cx="${f(x)}" cy="${y + 22}" r="14" fill="#e6dcc0"/><rect x="${f(x - 8)}" y="${y + 32}" width="16" height="10" fill="#e6dcc0"/><circle cx="${f(x - 5)}" cy="${y + 21}" r="3.5" fill="#1a141f"/><circle cx="${f(x + 5)}" cy="${y + 21}" r="3.5" fill="#1a141f"/>`);
        out.push(`<path d="M${f(x - 22)} ${y + 50} L${f(x - 10)} ${y + 44} M${f(x + 6)} ${y + 46} L${f(x + 20)} ${y + 50}" stroke="#e6dcc0" stroke-width="4" stroke-linecap="round"/>`);
      }
      // a few cracks, and violet moss in the joints
      for (let k = 0; k < 7; k++) { let x = rnd() * W, y = rnd() * H; let d = `M${f(x)} ${f(y)}`; for (let s = 0; s < 4; s++) { x += (rnd() - 0.3) * 40; y += rnd() * 30; d += ` L${f(x)} ${f(y)}`; } out.push(`<path d="${d}" fill="none" stroke="#2a1d12" stroke-width="1.5"/>`); }
      return wrap(out.join(''), 0.26);
    }
    case 'roots': {
      // a great tree on the left, its branches reaching right (the way the tree screen grows) and its roots below
      const tx = 70, ty = H * 0.55;
      out.push(`<path d="M${tx - 30} ${H} C${tx - 20} ${ty + 60} ${tx - 25} ${ty} ${tx - 10} ${ty - 60} L${tx + 18} ${ty - 60} C${tx + 30} ${ty} ${tx + 25} ${ty + 60} ${tx + 40} ${H} Z" fill="#6b4c2e"/>`);
      const branch = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
        if (depth === 0 || len < 12) { out.push(`<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(10 + rnd() * 10)}" ry="${f(6 + rnd() * 6)}" fill="${rnd() < 0.5 ? '#4f7a35' : '#6f9c3f'}" transform="rotate(${f(rnd() * 180)} ${f(x)} ${f(y)})"/>`); return; }
        const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
        out.push(`<path d="M${f(x)} ${f(y)} Q${f((x + x2) / 2 + (rnd() - 0.5) * 20)} ${f((y + y2) / 2 + (rnd() - 0.5) * 20)} ${f(x2)} ${f(y2)}" stroke="#5a4026" stroke-width="${f(w)}" fill="none" stroke-linecap="round"/>`);
        branch(x2, y2, a - 0.35 - rnd() * 0.3, len * 0.72, w * 0.65, depth - 1);
        branch(x2, y2, a + 0.3 + rnd() * 0.3, len * 0.72, w * 0.65, depth - 1);
      };
      for (const a of [-0.9, -0.4, 0.05]) branch(tx + 4, ty - 50, a, 120, 16, 5);
      for (let k = 0; k < 8; k++) { const a = 0.2 + k * 0.35; let x = tx, y = H - 30; let d = `M${x} ${y}`; for (let s = 0; s < 5; s++) { x += Math.cos(a) * 40 + (rnd() - 0.5) * 25; y += Math.sin(a) * 10 + rnd() * 6; d += ` L${f(x)} ${f(y)}`; } out.push(`<path d="${d}" stroke="#5a4026" stroke-width="5" fill="none" stroke-linecap="round"/>`); }
      out.push(`<path d="M0 ${H - 30} Q${W / 2} ${H - 45} ${W} ${H - 25} V${H} H0 Z" fill="#8a7a4a"/>`);
      return wrap(out.join(''), 0.2);
    }
    case 'ledger': {
      // a ruled ledger page: blue lines, a red margin, and faint pencil diagrams
      for (let y = 30; y < H; y += 22) out.push(`<path d="M0 ${y} H${W}" stroke="#5b7fa8" stroke-width="1"/>`);
      out.push(`<path d="M60 0 V${H} M64 0 V${H}" stroke="#a8453a" stroke-width="1.5"/>`);
      for (let k = 0; k < 4; k++) {
        const x = 120 + rnd() * 420, y = 60 + rnd() * 280, r = 20 + rnd() * 40;
        out.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="none" stroke="#6b4a2b" stroke-width="1.2"/><path d="M${f(x - r * 1.3)} ${f(y)} H${f(x + r * 1.3)} M${f(x)} ${f(y - r * 1.3)} V${f(y + r * 1.3)} M${f(x)} ${f(y)} L${f(x + r * 0.8)} ${f(y - r * 0.6)}" stroke="#6b4a2b" stroke-width="1"/>`);
      }
      return wrap(out.join(''), 0.22);
    }
    case 'tapestry': {
      // a woven cloth: warp and weft, a diamond pattern, and a laurel border
      out.push(`<rect width="${W}" height="${H}" fill="#b0643a"/>`);
      for (let x = 0; x < W; x += 6) out.push(`<path d="M${x} 0 V${H}" stroke="#8a4a2a" stroke-width="2"/>`);
      for (let y = 0; y < H; y += 6) out.push(`<path d="M0 ${y} H${W}" stroke="#c97a4a" stroke-width="1.5" opacity="0.6"/>`);
      for (let y = 40; y < H; y += 80) for (let x = 40; x < W; x += 80) out.push(`<path d="M${x} ${y - 26} L${x + 26} ${y} L${x} ${y + 26} L${x - 26} ${y} Z" fill="#e2b85a" stroke="#5a2e1a" stroke-width="3"/><circle cx="${x}" cy="${y}" r="6" fill="#3f6b3a"/>`);
      for (let x = 10; x < W; x += 24) out.push(`<ellipse cx="${x}" cy="12" rx="9" ry="4" fill="#3f6b3a" transform="rotate(-25 ${x} 12)"/><ellipse cx="${x}" cy="${H - 12}" rx="9" ry="4" fill="#3f6b3a" transform="rotate(25 ${x} ${H - 12})"/>`);
      return wrap(out.join(''), 0.2);
    }
    case 'stars': {
      // a star chart: a dusk-blue sky, stars, constellations joined in gold, and a ring of degrees
      out.push(`<rect width="${W}" height="${H}" fill="#24304f"/>`);
      const stars: [number, number][] = [];
      for (let k = 0; k < 90; k++) { const x = rnd() * W, y = rnd() * H; stars.push([x, y]); out.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(0.8 + rnd() * 2.2)}" fill="#f4ecd0"/>`); }
      for (let c = 0; c < 6; c++) { const k = Math.floor(rnd() * 80); out.push(`<path d="M${stars.slice(k, k + 5).map(s => `${f(s[0])} ${f(s[1])}`).join(' L')}" fill="none" stroke="#d9b75a" stroke-width="1.2"/>`); }
      out.push(`<circle cx="${W / 2}" cy="${H / 2}" r="170" fill="none" stroke="#d9b75a" stroke-width="1.5"/><circle cx="${W / 2}" cy="${H / 2}" r="160" fill="none" stroke="#d9b75a" stroke-width="0.8"/>`);
      for (let k = 0; k < 72; k++) { const a = (k / 72) * Math.PI * 2, r1 = k % 6 ? 163 : 156; out.push(`<path d="M${f(W / 2 + Math.cos(a) * r1)} ${f(H / 2 + Math.sin(a) * r1)} L${f(W / 2 + Math.cos(a) * 170)} ${f(H / 2 + Math.sin(a) * 170)}" stroke="#d9b75a" stroke-width="1"/>`); }
      return wrap(out.join(''), 0.24);
    }
  }
}

function wrap(body: string, opacity: number) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400" preserveAspectRatio="xMidYMid slice"><g opacity="${opacity}">${body}</g></svg>`;
}
/** The backdrop as a CSS background (an SVG data URL). */
export const backdropCSS = (style: BackdropStyle, id: string) => `url("data:image/svg+xml,${encodeURIComponent(backdropSVG(style, id))}")`;
