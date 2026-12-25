// The fifty kings and fifty queens: what each looks like all their life (royalArt.ts draws them at five ages). Each row:
// name, skin, hair colour, eyes' colour | face, eyes, brows, nose, mouth | hair, beard (kings), crown, clothes |
// cloth, trim, gem and background colours | anything else (balds, greys early, a mark, earrings).
// The names are those a match gives its people (src/core/mech/schoolDynasty.ts), in the same order.
import type { Eye, Hair, Skin } from './royalArt';

export interface Royal {
  name: string; skin: Skin; tone: Hair; eye: Eye;
  face: 'oval' | 'round' | 'long' | 'square' | 'heart' | 'gaunt';
  eyes: 'round' | 'almond' | 'narrow' | 'sad' | 'wide';
  brows: 'thin' | 'soft' | 'heavy' | 'arched' | 'stern' | 'flat';
  nose: 'straight' | 'hooked' | 'button' | 'broad' | 'long' | 'roman' | 'snub';
  mouth: 'full' | 'thin' | 'smile' | 'stern' | 'small' | 'wry';
  hair: 'bald' | 'cropped' | 'side' | 'swept' | 'slick' | 'bowl' | 'curly' | 'long' | 'waves' | 'topknot' | 'braids' | 'coils' | 'locs' | 'bob' | 'highBun' | 'crownBraid' | 'sideBraid' | 'horns' | 'ringlets' | 'pigtails' | 'veil';
  beard?: 'none' | 'stubble' | 'moustache' | 'handlebar' | 'goatee' | 'chops' | 'short' | 'full' | 'long' | 'forked' | 'plaited';
  crown: 'points' | 'lilies' | 'arched' | 'iron' | 'laurel' | 'antlers' | 'bone' | 'rays' | 'flowers' | 'tiara' | 'fan' | 'spires' | 'turban' | 'band';
  garb: 'ermine' | 'plate' | 'mail' | 'collar' | 'fur' | 'stole' | 'doublet' | 'ruff' | 'gown' | 'brooch' | 'leaves' | 'shroud' | 'robe' | 'plain';
  cloth: string; trim: string; gem: string; ground: string;
  /** kings who lose the hair on top; people whose hair whitens early */
  balds?: boolean; greys?: boolean;
  mark?: 'freckles' | 'mole' | 'browMole' | 'scar' | 'cheekScar' | 'patch' | 'paint' | 'chinMark' | 'brand';
  earring?: 'gold' | 'pearl';
}
const MARKS = ['freckles', 'mole', 'browMole', 'scar', 'cheekScar', 'patch', 'paint', 'chinMark', 'brand'];
function read(rows: string, king: boolean): Royal[] {
  return rows.trim().split('\n').map(row => {
    const [who, face, wear, colours, more] = row.split('|').map(x => x.trim().split(/\s+/).filter(Boolean));
    const [hair, beard, crown, garb] = king ? wear : [wear[0], undefined, wear[1], wear[2]];
    const mark = more?.find(x => MARKS.includes(x)), ring = more?.find(x => x === 'gold' || x === 'pearl');
    const [cloth, trim, gem, ground] = colours.map(c => `#${c}`);
    return { name: who[0], skin: who[1], tone: who[2], eye: who[3], face: face[0], eyes: face[1], brows: face[2], nose: face[3], mouth: face[4], hair, ...(beard ? { beard } : {}), crown, garb, cloth, trim, gem, ground,
      ...(more?.includes('balds') ? { balds: true } : {}), ...(more?.includes('greys') ? { greys: true } : {}), ...(mark ? { mark } : {}), ...(ring ? { earring: ring } : {}) } as Royal;
  });
}

export const KINGS: Royal[] = read(`
Aldric fair brown blue | square almond heavy straight stern | side full points ermine | 7a2a24 c9a43a 9a1e2a 8a6a4a | greys
Bertram rose sand green | round round soft button smile | bowl none lilies doublet | 3c5e34 d8b45a 2e6a4a 6e8a5a | freckles
Cedric pale red green | long almond arched long wry | waves goatee points brooch | 2a4a6e c9a43a 2e5a8a 5a7a8a | freckles
Dorian olive black dark | oval almond stern roman full | swept short laurel collar | 5e2a4a c9a43a 7a2a5a 9a6a6a | mole
Edmund fair gold blue | oval round soft straight smile | side none lilies stole | 8a6a24 efe6d2 2e5a8a b89a5a |
Faramond tan chestnut hazel | square narrow heavy broad stern | long full iron fur | 4a3a2a 8a6a48 6a3a1a 7a6a4a | cheekScar
Godfrey rose ash grey | round sad flat broad small | cropped chops arched ermine | 6e2a3a c9a43a 7a1e2e 8a5a5a | balds greys
Hadrian bronze black brown | square almond heavy roman stern | curly short laurel robe | 8a2a2a d8b45a 9a1e2a a86a4a |
Isidor olive black brown | gaunt sad thin hooked thin | slick goatee band robe | 2e2a3a 8a7a9a 5a4a8a 6a6080 | balds
Joram deep black dark | oval almond soft broad full | coils short points brooch | 8a5a1e e0c070 a8461e a8804a | gold
Kasimir pale raven grey | long narrow stern long thin | long forked spires plate | 3a3a5e aab2c0 3a5a9a 5a6480 | greys
Leofric fair auburn green | square almond heavy straight wry | braids plaited antlers fur | 3e5434 9a7a50 4a7a3a 6a7a4a |
Magnus rose gold blue | square narrow stern broad stern | long long iron mail | 6e2a24 d8b45a 2e4a7a 7a7a7a | scar
Nikander tan chestnut amber | heart wide arched straight smile | curly none laurel gown | 2e5a5a efe6d2 2a7a6a 6a9a90 |
Osric pale sand grey | long sad flat hooked thin | bowl moustache band shroud | 4a4a4a 6a5a6a 5a5a6a 7a7a7a | balds
Percival fair flax blue | oval wide soft straight small | waves none rays plate | c9b48a 3a5a8a 2e5a9a a8a080 |
Quentin rose brown hazel | round round arched snub wry | curly handlebar arched ruff | 5e3a6e c9a43a 6a2a7a 8a6a90 |
Roland tan brown brown | square almond heavy straight smile | cropped short iron plate | 2a4a6e c9a43a 9a1e2a 6a7a8a | scar
Sigurd pale flax blue | long narrow stern straight stern | braids forked iron fur | 3a4a5a c8bca0 3a6a9a 7a8a94 | paint
Tancred olive raven dark | gaunt narrow stern roman wry | slick stubble bone shroud | 5a2a34 3a2a30 7a1e2e 6a4a54 | patch
Ulric fair ash grey | square sad heavy broad stern | swept full antlers leaves | 4e4a2e 7f9650 4a6a2e 7a7a50 | greys
Valerian bronze brown hazel | oval almond soft roman full | side none laurel stole | 7a2a5a d8b45a 9a2a6a a8708a | mole
Wystan pale auburn green | heart round soft button small | bob none flowers leaves | 5a7a3e c9a04a a8462e 8a9a5a | freckles
Yorick rose sand hazel | long wide arched long smile | bald moustache lilies ruff | 8a3a24 e0c070 9a1e2a a87050 | balds
Alaric fair black grey | gaunt almond stern hooked thin | long goatee bone collar | 2a2430 6a5a7a 5a2a6a 5a5068 | cheekScar
Baldwin rose red blue | round round heavy broad smile | cropped full points mail | 2e5a3a d8b45a 9a1e2a 6a8a6a | balds
Corvin pale raven violet | long narrow arched straight wry | swept none bone shroud | 3a2a4a 1f1a28 6a3a8a 6a5a80 | browMole
Emeric tan sand amber | oval sad soft roman small | waves short arched ermine | 2a4a6e c9a43a 2e5a8a 6a7a94 | greys
Gawain brown black dark | heart almond arched straight smile | cropped goatee rays plate | 8a2a34 e0c070 9a1e2a a86a5a |
Ivo pale brown green | round wide thin snub small | side none flowers brooch | 6a7a3a c98a5a c04a5a 90a070 | freckles
Lucan olive chestnut brown | square almond flat straight full | curly stubble laurel mail | 9a4a24 efe6d2 7a1e2a a88060 |
Theodric fair gold grey | square narrow heavy hooked stern | swept long arched ermine | 3a5a4a c9a43a 2a6a4a 6a8070 | greys
Amadeo olive black hazel | oval almond arched long smile | waves moustache lilies doublet | 9a2a3a e0c070 9a1e2a b07860 | gold
Bohemond rose auburn brown | square sad heavy broad wry | bald forked iron fur | 5a3a24 b08a5a 7a4a1a 806a50 | scar
Cassius brown brown amber | gaunt narrow stern roman thin | cropped none laurel robe | c9b48a 7a2a24 9a2a2a a89a80 | greys
Demetrius bronze raven brown | long sad thin straight small | curly full turban robe | 2a5a6a d8b45a 1f7a8a 6a8a90 |
Evander deep black brown | square round soft broad smile | locs none points stole | 3c6a4a e0c070 2e8a5a 7a9a70 | gold
Fulk pale chestnut grey | gaunt almond flat hooked wry | bowl stubble band mail | 6e3a24 8a8a80 6a5a4a 8a7a68 | balds chinMark
Gideon brown black hazel | oval wide soft broad full | coils full rays stole | 5e3a6e e0c070 7a3a9a 8a7090 |
Harald rose red grey | square narrow heavy snub stern | topknot long antlers fur | 3a4a34 a08058 3a6a4a 707a60 | chinMark
Idris bronze black green | heart almond arched straight wry | long short turban brooch | 7a4a1a efe6d2 1f7a5a b0905a | pearl
Jarek tan brown blue | round narrow stern button stern | topknot plaited iron mail | 4a5a6a 9a3a2a 2a5a8a 7a8890 | paint
Konrad fair black blue | long almond heavy long stern | side chops spires plate | 24344e c9a43a 2e4a8a 5a6a84 | greys
Lothar rose ash hazel | square sad flat roman thin | slick full arched collar | 4a2a2a b8b0a0 7a1e2e 7a6060 | balds
Marek deep black amber | gaunt narrow arched straight thin | bald goatee bone shroud | 2e3a3a 4a5a50 3a7a5a 6a7a74 | brand
Nestor olive ash brown | round sad soft hooked smile | curly long laurel leaves | 6a5a2e 7f9650 7a8a2e 9a905a | balds
Orlando tan auburn hazel | oval wide arched straight full | waves handlebar fan doublet | 2a5a4a d8b45a a8462e 70907a | gold
Rurik pale gold green | long almond stern broad wry | braids short antlers leaves | 5a4a2e 6f8f4c 3a7a3a 8a8a5a | cheekScar
Silvan brown chestnut green | heart round soft snub smile | locs stubble flowers leaves | 3a5a2e a8b060 c07a2a 7a9a5a | paint
Tiberius fair brown dark | round almond flat roman stern | cropped none laurel ermine | 6a2a5a c9a43a 6a1e6a 8a6a8a | balds greys
`, true);

export const QUEENS: Royal[] = read(`
Adela fair chestnut hazel | oval almond soft straight small | crownBraid points gown | 7a2a24 c9a43a 9a1e2a a87a60 |
Beatrix rose gold blue | round round arched button smile | ringlets lilies ermine | 2a4a6e c9a43a 2e5a9a 7a8aa0 | pearl
Cordelia pale red green | heart wide soft snub full | long flowers leaves | 4e6a34 a8b060 c04a5a 90a070 | freckles
Damaris olive black dark | oval almond heavy roman full | waves laurel robe | 8a5a1e efe6d2 a8461e b0905a | gold
Eleanor fair brown grey | long sad thin long thin | veil arched ermine | 5e2a4a efe6d2 7a1e4a 8a6a7a | greys
Freya pale flax blue | square narrow stern straight stern | braids iron fur | 3a4a5a c8bca0 3a6a9a 7a8a94 | paint
Gisela rose sand green | round round soft broad smile | horns tiara collar | 3c5e34 efe6d2 2e7a4a 7a9070 | mole
Helewise pale ash grey | gaunt sad flat hooked thin | veil band shroud | 3a3a44 c8c0b8 5a5a7a 78787e | greys
Isolde pale raven violet | heart almond arched straight small | long tiara gown | 3a2a5e aab2d0 6a3a9a 7a6a90 | pearl
Jocasta bronze black brown | square almond heavy roman stern | highBun rays stole | 8a2a2a d8b45a 9a1e2a b07050 | gold
Katrin fair auburn hazel | oval round soft button wry | sideBraid flowers brooch | 6a7a3a c98a5a c06a2a 909a68 | freckles
Lucretia tan black amber | heart narrow arched long wry | ringlets fan ruff | 6e1e2e e0c070 8a1428 9a5a5a | gold mole
Mathilda rose brown blue | square almond heavy broad stern | crownBraid iron plate | 3a4a6e aab2c0 2e4a8a 6a7a90 | cheekScar
Nerys pale raven green | oval wide thin straight full | waves spires robe | 2e5a5a c0d0c8 1f7a6a 6a9088 |
Ottilie rose gold hazel | round sad soft snub small | horns arched doublet | 7a4a6a efe6d2 8a2a5a a08090 |
Philippa olive chestnut brown | long almond flat roman smile | highBun lilies collar | 2a5a3a d8b45a 2a7a3a 7a9468 | pearl
Rosamund fair red blue | heart round arched button full | ringlets flowers gown | a84a5a f0d8d0 c03a5a c09088 | freckles pearl
Sabina bronze brown hazel | oval almond soft straight full | bob laurel robe | c9b48a 7a2a24 9a2a2a b0a080 | gold
Theodora olive black dark | long almond heavy straight stern | highBun arched stole | 4a2a6e d8b45a 6a1e8a 80689a | pearl
Una pale ash green | round wide soft snub small | pigtails flowers leaves | 5a6a4a 7f9650 d0a040 8a9a78 | freckles
Viviane fair raven blue | gaunt almond arched long wry | bob spires shroud | 2a3a5a 5a6a8a 2a5a9a 68788e | browMole
Winifred rose sand grey | square sad flat broad smile | veil points plain | 6a4a2e e8dcc0 9a5a1e a09070 | greys
Ysolde tan black violet | heart narrow arched straight small | long bone collar | 2a1e30 6a4a7a 7a2a9a 70607e | chinMark
Zenobia brown black amber | oval almond arched roman full | locs rays brooch | a8501e e0c070 c0381e b88050 | gold
Aveline pale gold green | oval round thin straight smile | sideBraid tiara gown | 4a7a6a efe6d2 2a8a6a 80a898 | pearl
Brunhild rose flax blue | square narrow stern straight stern | braids antlers mail | 4a5a3a c9a43a 3a6a3a 788868 | scar
Clemence fair brown brown | round sad soft button small | crownBraid rays stole | c8b890 8a5a24 b0801e b0a07a |
Emmeline rose auburn hazel | heart wide soft snub smile | curly flowers gown | c07a3a f0e0c0 b83a2a c0a070 | freckles
Guinevere fair chestnut green | long almond arched straight full | waves lilies ermine | 2e5a3a c9a43a 1f7a3a 709078 |
Ingrid pale flax grey | long narrow flat long thin | crownBraid spires fur | 5a6a7a d8dce0 5a8ab0 90a0ac | greys
Melisende olive raven dark | gaunt sad arched roman wry | veil turban robe | 1f4a5a 4a8a94 1f8a9a 5a8490 | gold
Sunniva rose red amber | square round heavy broad smile | locs iron leaves | 6a5a2e 8aa050 a8601e 94905c | paint
Amara deep black dark | oval almond soft broad full | coils points gown | 8a2a5a e0c070 b02a6a a86a80 | gold
Branwen pale black grey | heart sad thin straight thin | long bone shroud | 34283a 1f1a28 6a2a5a 685c70 | mole
Calista bronze brown amber | oval wide arched roman smile | curly laurel robe | 3a6a7a efe6d2 2a7a9a 78a0a8 | gold
Dagny rose sand blue | round narrow stern snub stern | topknot antlers fur | 5a4a34 b89868 3a6a5a 8a8268 | chinMark
Esmeralda tan black green | heart almond heavy straight wry | waves fan doublet | 1f6a4a e0c070 1f9a5a 6aa080 | gold mole
Fiora fair chestnut brown | round round soft button full | bob flowers brooch | d09a4a 8a3a24 d05a3a c8a868 |
Genevieve pale brown violet | oval sad arched long small | horns lilies ruff | 4a3a6e d8c8e0 6a4a9a 8a80a4 | pearl
Hildegard fair ash hazel | square almond flat broad smile | veil rays stole | 4a5a4a f0e8d4 b0901e 8a947c | greys
Imara brown black hazel | long almond arched straight full | coils spires collar | 24506a d0dce0 2a8ac0 6a92a4 | pearl
Jessamine tan auburn green | heart wide soft snub smile | ringlets flowers gown | 6a8a4a f0e8c0 e0b040 a0b080 | freckles
Kerensa olive brown grey | gaunt narrow stern hooked stern | slick bone plate | 3a3a3a a8a49a 8a1e2a 80807a | scar
Leonora bronze black dark | round sad heavy straight small | sideBraid arched ermine | 8a1e2e e0c070 a8142a a8605a | pearl
Morwenna pale raven green | long narrow arched hooked wry | locs bone shroud | 2e3e34 5a6a58 3a8a4a 6a7c70 | browMole
Nadia deep raven brown | heart almond thin straight smile | highBun turban robe | a86a1e efe6d2 d0901e c0a060 | gold
Odette fair flax violet | oval round thin button small | highBun tiara ruff | 8aa0c0 f4f0e8 6a7ac0 a8b8cc | pearl
Perpetua brown brown hazel | square sad soft broad full | bald band stole | 7a5a8a f0e4c8 9a5ac0 9a88a4 | brand gold
Rowena rose auburn blue | square almond stern straight wry | braids points brooch | 1f4a4a c98a4a 1f7a7a 648c88 | freckles
Seraphine deep black amber | oval wide arched broad full | locs rays gown | f0e0b0 c08a2a d0a020 c8b078 | gold
`, false);
