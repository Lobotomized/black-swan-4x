// npm run icons:export regenerates the portable sprite and its illustrated key.
import { writeFileSync } from 'node:fs';
import { lookupUnitIcon, UNIT_ICONS, type UnitIcon } from '../core/unitIcons';

const seed = Number(process.argv[2] ?? 1);
if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Expected a 32-bit unsigned seed.');
const icons = (Object.keys(UNIT_ICONS) as UnitIcon[]).map(id => [id, lookupUnitIcon(id, seed)!] as const);
const families = ['Nature', 'Necromancy', 'Holy'] as const;
const colors = ['#396341', '#58445e', '#86621e'];
const defs = icons.map(([id, icon]) => `<symbol id="${id}" viewBox="0 0 24 24"><path d="${icon.path}" fill="currentColor" fill-rule="evenodd"/></symbol>`);
const rows = families.map((family, index) => {
  const members = icons.filter(([, icon]) => icon.family === family);
  const cells = members.map(([id, icon], i) => {
    const x = 76 + i * 142;
    return `<use href="#${id}" x="${x - 24}" y="22" width="48" height="48"/><text x="${x}" y="94" text-anchor="middle" font-size="14">${icon.name}</text>`;
  });
  return `<g transform="translate(16 ${74 + index * 116})" color="${colors[index]}"><text font-size="18" font-weight="bold">${family}</text>${cells.join('')}</g>`;
});
const sheet = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 890 424" role="img" aria-labelledby="title">
<title id="title">Unit emblems: Nature, Necromancy and Holy</title><defs>${defs.join('\n')}</defs>
<rect width="890" height="424" rx="8" fill="#f4ead0"/>
<g font-family="Georgia,serif" fill="#30271e"><text x="16" y="36" font-size="26">Unit emblems: seed ${seed}</text>${rows.join('\n')}</g></svg>
`;
writeFileSync(new URL('../../public/unit-emblems.svg', import.meta.url), sheet);
