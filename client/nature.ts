// The wild land's art: trees, rocks, flowers, statues and camp things from
// Kenney's Nature Kit (CC0), copied by scripts/copy-art.ts.
//
// Every image is a 512 x 512 canvas, nearly all of it empty, with a tile 130
// pixels wide whose centre is at (256, 316). The kit is painted in teal and
// orange, so once per town we make one picture (an atlas) holding every piece
// the biome needs, cut out tight and repainted in the biome's own colours:
//
//   loadNature()     the raw images
//   prepareNature()  raw images -> one atlas texture, 'nature', a frame per look
//   placeNature()    one piece by name; placeWild() one by kind, for the biome
//
// One shared texture keeps GPU memory small and lets Phaser draw a whole forest
// in one go. Its sides are powers of two, because only such textures get mipmaps.

import * as Phaser from 'phaser';
import { iso, lighten, TILE_W } from './iso.ts';
import { PALETTES } from './palette.ts';
import { noise } from '../shared/noise.ts';
import type { Biome } from '../shared/terrain.ts';
import type { WildKind } from '../shared/wilds.ts';

const CENTRE = { x: 256, y: 316 }; // the tile's centre on the kit's canvas
const NATURE_SCALE = TILE_W / 130;
const ATLAS = 'nature';
const ATLAS_WIDTH = 1024;
const GAP = 6; // empty pixels between pieces, so shrunken copies don't bleed into each other

// ---------- pieces placed by name (statues, camps, stones), all turned SE ----------

const letters = (name: string, to: string) =>
  Array.from({ length: to.charCodeAt(0) - 64 }, (_, i) => `${name}${String.fromCharCode(65 + i)}`);

// These have a front or a long side, so a second turn is worth having: 'canoe_SW'.
const TURNED = ['tent_detailedOpen', 'tent_smallClosed', 'tent_smallOpen', 'canoe', 'log', 'log_stack', 'log_stackLarge', 'sign', 'statue_head', 'statue_ring'];

const NAMED = [
  'statue_obelisk', 'statue_column', 'statue_columnDamaged', 'statue_block',
  'campfire_logs', 'campfire_stones', 'stump_round', 'stump_old', 'pot_large', 'path_stone',
  ...letters('rock_tall', 'C'), ...letters('rock_large', 'F'),
  ...letters('stone_tall', 'J'), ...letters('stone_large', 'F'),
  ...TURNED, ...TURNED.map((n) => `${n}_SW`),
];

// ---------- what grows where ----------

// How one wild thing looks: the piece, its leaf colour, and how tall it stands
// in world pixels (a storey of wall is 22, a worker 24). `snow`: white on top.
// `crown`: only the leaves, without the trunk: a round bush.
type Look = { piece: string; leaf: number; tall: number; snow?: boolean; crown?: boolean };

// Trees ending in _fall have pale birch bark; the others brown.
const look = (piece: string, leaf: number, tall: number): Look => ({ piece, leaf, tall });
const snowy = (piece: string, leaf: number, tall: number): Look => ({ piece, leaf, tall, snow: true });
const round = (piece: string, leaf: number, tall: number): Look => ({ piece, leaf, tall, crown: true });

const TREES: Record<Biome, Look[]> = {
  meadow: [
    look('tree_default', 0x7fae45, 46), look('tree_oak', 0x6a9c3f, 44), look('tree_fat', 0x8ab54c, 38),
    look('tree_cone', 0x5d9143, 45), look('tree_thin', 0x96b94f, 44), look('tree_default_fall', 0x9cc25a, 47),
    look('tree_plateau', 0x74a342, 41), look('tree_tall', 0x558a45, 50),
  ],
  autumn: [
    look('tree_default', 0xd9822f, 46), look('tree_oak', 0xc4552d, 44), look('tree_default_fall', 0xe3ac3c, 47),
    look('tree_fat', 0xb9472f, 38), look('tree_cone_fall', 0xd99a35, 45), look('tree_thin_fall', 0xcf6a2e, 44),
    look('tree_oak', 0x94993f, 43), look('tree_tall', 0xddb04a, 49),
  ],
  boreal: [
    look('tree_cone_fall', 0x7f9f5c, 45), look('tree_thin_fall', 0x8aa564, 44), look('tree_simple_fall', 0x719660, 46),
    look('tree_default', 0x56805a, 45), look('tree_tall', 0x4b7857, 49),
  ],
  desert: [
    look('tree_plateau', 0x9a9a52, 39), look('tree_thin', 0xa6a05a, 37), look('tree_plateau', 0x85894a, 35),
    look('tree_oak', 0x8f9350, 35),
  ],
  tropics: [
    look('tree_default', 0x4f9c3c, 47), look('tree_oak', 0x3f8d3f, 46), look('tree_plateau', 0x62ab3f, 44),
    look('tree_fat', 0x58a644, 40), look('tree_thin', 0x79b845, 45), look('tree_tall', 0x35803f, 51),
  ],
  blossom: [
    look('tree_default', 0xeba0b6, 46), look('tree_oak', 0xf3bccb, 44), look('tree_plateau', 0xe58fab, 42),
    look('tree_fat', 0xf6dfe2, 38), look('tree_thin', 0xf0adc0, 44), look('tree_oak', 0xdd7f9f, 43),
    look('tree_default', 0x86b25a, 45), look('tree_cone', 0x9cbf68, 44),
  ],
};

const PINES = (a: number, b: number, c: number): Look[] => [
  look('tree_pineRoundA', a, 43), look('tree_pineDefaultA', b, 47), look('tree_pineRoundC', c, 41),
  look('tree_pineTallC', a, 50), look('tree_pineRoundF', b, 42),
];
const SNOWY_PINES: Look[] = [
  snowy('tree_pineRoundA', 0x3f7360, 44), look('tree_pineDefaultA', 0x386a5a, 48), snowy('tree_pineRoundC', 0x4a7d68, 42),
  snowy('tree_pineTallC', 0x35665a, 51), look('tree_pineRoundF', 0x467a5e, 43), snowy('tree_pineDefaultA', 0x427463, 47),
];

const PALMS = (a: number, b: number): Look[] => [
  look('tree_palmDetailedTall', a, 46), look('tree_palmBend', b, 45), look('tree_palmDetailedShort', b, 37), look('tree_palmTall', a, 42),
  look('tree_palmBend_SW', a, 44), look('tree_palmDetailedShort_SW', a, 38), // leaning the other way
];

const ROUND_BUSHES = (a: number, b: number): Look[] => [
  round('tree_oak', a, 11), round('tree_fat', b, 10), look('plant_bushDetailed', b, 9), look('plant_bushLarge', a, 9),
];

const FLOWERS = ['flower_redA', 'flower_yellowA', 'flower_purpleA', 'flower_redC', 'flower_yellowB', 'flower_purpleC'];
const MUSHROOMS = ['mushroom_redGroup', 'mushroom_tanGroup', 'mushroom_redTall', 'mushroom_red'];

// A biome's colours for everything that isn't a full-grown tree.
const GREENS: Record<Biome, { pines: Look[]; palm: [number, number]; bush: [number, number]; grass: number }> = {
  meadow: { pines: PINES(0x4c8250, 0x437848, 0x5a8d52), palm: [0x6fa546, 0x7fb350], bush: [0x6a9c3f, 0x7fae45], grass: 0x8fb454 },
  autumn: { pines: PINES(0x5f7d43, 0x56733f, 0x6d8647), palm: [0x93994a, 0xa39f4c], bush: [0xc0702f, 0x9a9440], grass: 0xbfa653 },
  boreal: { pines: SNOWY_PINES, palm: [0x6b9560, 0x78a06a], bush: [0x587f5b, 0x6b8f62], grass: 0x8aa678 },
  desert: { pines: PINES(0x7a8449, 0x6f7a45, 0x87904f), palm: [0x84994a, 0x94a552], bush: [0x93944f, 0xa39c5a], grass: 0xb5a75d },
  tropics: { pines: PINES(0x3f8345, 0x397a40, 0x4b9048), palm: [0x55a53c, 0x6bb845], bush: [0x4a973b, 0x62ab3f], grass: 0x7cbc4b },
  blossom: { pines: PINES(0x5f9360, 0x548857, 0x6d9d66), palm: [0x7bab55, 0x8cb862], bush: [0xe9a3b8, 0x86b25a], grass: 0xa3c26c },
};

const WILD_KINDS: WildKind[] = [
  'tree', 'pine', 'palm', 'cactus', 'bush', 'grass', 'flower', 'mushroom', 'rock', 'boulder', 'lily', 'stump', 'log', 'reeds',
];
// Mirroring swaps the lit and the dark side, which shows on anything big, so only small things are mirrored.
const MIRRORED: WildKind[] = ['bush', 'grass', 'flower', 'mushroom', 'lily', 'reeds'];

// Every look a kind of wild thing can have in a biome.
function poolOf(kind: WildKind, biome: Biome): Look[] {
  const { pines, palm, bush, grass } = GREENS[biome];
  const all = (pieces: string[], tall: number, leaf = grass) => pieces.map((p) => look(p, leaf, tall));
  switch (kind) {
    case 'tree': return TREES[biome];
    case 'pine': return pines;
    case 'palm': return PALMS(...palm);
    case 'cactus': return [look('cactus_tall', 0x7d9a56, 21), look('cactus_short', 0x8aa35c, 14), look('cactus_tall', 0x6f8f57, 25)];
    case 'bush': return ROUND_BUSHES(...bush);
    case 'grass': { // a touch brighter than the ground, or it vanishes into it
      const blade = lighten(grass, 0.18);
      return [look('grass', blade, 8), look('grass_large', blade, 8), look('grass_leafs', blade, 5.5), look('grass_leafsLarge', blade, 8)];
    }
    case 'flower': return FLOWERS.map((p) => look(p, grass, p.endsWith('A') ? 7 : 5.5)); // the B and C ones are lower and wider
    case 'mushroom': return all(MUSHROOMS, 6);
    case 'rock': return all(['stone_smallA', 'stone_smallB', 'stone_smallD', 'stone_tallE'], 7);
    case 'boulder': return [
      look('rock_largeA', grass, 11), look('rock_largeC', grass, 14), look('stone_largeB', grass, 14),
      look('stone_largeF', grass, 16), look('stone_tallF', grass, 17), look('rock_largeE', grass, 14),
    ];
    case 'lily': return [look('lily_large', 0x5f9c4c, 6.5), look('lily_small', 0x6ba653, 5)];
    case 'stump': return all(['stump_round', 'stump_old'], 7.5);
    case 'log': return all(['log', 'log_SW'], 10);
    case 'reeds': return [look('crops_wheatStageA', 0x8f9f4f, 14), look('crops_leafsStageB', 0x7f9a4a, 14), look('crops_wheatStageA', 0xa8a35c, 11)];
  }
}

// ---------- loading ----------

const turnedFile = (piece: string) => (/_(SE|SW)$/.test(piece) ? piece : `${piece}_SE`);

// The files used, over every biome. scripts/copy-art.ts copies these: keep its list in step.
export const NATURE: string[] = [...new Set([
  ...NAMED,
  ...(Object.keys(GREENS) as Biome[]).flatMap((b) => WILD_KINDS.flatMap((k) => poolOf(k, b).map((l) => l.piece))),
].map(turnedFile))].sort();

// The raw images, kept out of the GPU once the atlas is made (they'd take a
// megabyte each there), but held here in case the scene starts again.
const raw = new Map<string, CanvasImageSource>();
const rawKey = (file: string) => `kenney/nature/${file}`;

export function loadNature(scene: Phaser.Scene): void {
  for (const file of NATURE) {
    if (!raw.has(file)) scene.load.image(rawKey(file), `art/kenney/nature/${file}.png`);
  }
}

// ---------- repainting ----------

type Paint = { leaf: number; wood: number; stone: number };
type Cut = { canvas: HTMLCanvasElement; baseX: number; baseY: number }; // base: the tile's centre in the cut-out

// What a pixel is made of, told by the kit's few colours. 'keep': petals, tents, birch bark.
function materialOf(piece: string, r: number, g: number, b: number): 'leaf' | 'wood' | 'stone' | 'keep' {
  const max = Math.max(r, g, b);
  const saturation = max === 0 ? 0 : (max - Math.min(r, g, b)) / max;
  // A brown-barked tree is all leaf or wood, also where the two blend to a grey.
  if (/^tree_(?!.*_fall)/.test(piece)) return g >= r && saturation >= 0.32 ? 'leaf' : 'wood';
  if (saturation < 0.32) return b > r ? 'stone' : 'keep'; // the stones are icy blue, birch and cut wood cream
  if (g >= r) return 'leaf'; // teal
  if (/^(flower|mushroom|lily)/.test(piece)) return 'keep';
  if (b > g) return 'keep'; // red cloth
  const orange = (g - b) / (r - b) > 0.1; // red cloth has g about the same as b
  if (!orange) return 'keep';
  if (piece.includes('_fall')) return 'leaf'; // autumn leaves
  return piece.startsWith('rock_') ? 'stone' : 'wood';
}

// A colour in light `t`: 1 = the piece's brightest side, less = turned away.
// Shade leans to blue and light to yellow, as outdoors, so it doesn't look grey.
function lit(color: number, t: number, channel: 0 | 1 | 2): number {
  const base = (color >> (16 - channel * 8)) & 0xff;
  const cool = [38, 52, 78][channel]!, warm = [255, 240, 180][channel]!;
  const shaded = base * (0.18 + 0.86 * t);
  const dark = (1 - t) * 0.3, bright = Math.max(0, t - 0.8) * 0.4;
  return (shaded * (1 - dark) + cool * dark) * (1 - bright) + warm * bright;
}

function cutOut(file: string, paint: Paint, style: { snow?: boolean; crown?: boolean } = {}): Cut {
  const image = raw.get(file)!;
  const full = document.createElement('canvas');
  full.width = full.height = 512;
  const ctx = full.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, 512, 512);
  const d = pixels.data;
  const materials = new Map<number, 'leaf' | 'wood' | 'stone' | 'keep'>(); // by pixel offset, solid or not
  const brightest = { leaf: 1, wood: 1, stone: 1, keep: 255 };
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const m = materialOf(file, d[i]!, d[i + 1]!, d[i + 2]!);
    materials.set(i, m);
    if (d[i + 3]! > 250 && m !== 'keep') brightest[m] = Math.max(brightest[m], d[i]!, d[i + 1]!, d[i + 2]!);
  }

  const box = { left: 512, top: 512, right: 0, bottom: 0 };
  const columnTop = new Map<number, number>(); // where each column of the picture starts, for the snow
  for (const [i, m] of materials) { // row by row, from the top
    const x = (i / 4) % 512, y = Math.floor(i / 4 / 512);
    if (style.crown && m !== 'leaf') {
      d[i + 3] = 0;
      continue;
    }
    if (!columnTop.has(x)) columnTop.set(x, y);
    box.left = Math.min(box.left, x);
    box.right = Math.max(box.right, x + 1);
    box.top = Math.min(box.top, y);
    box.bottom = Math.max(box.bottom, y + 1);

    if (m === 'keep') { // only a little quieter than the kit's neon
      for (let c = 0; c < 3; c++) d[i + c] = d[i + c]! * 0.88 + 14;
      continue;
    }
    const t = Math.min(1, Math.max(d[i]!, d[i + 1]!, d[i + 2]!) / brightest[m]);
    const snowy = style.snow && m === 'leaf' && y - columnTop.get(x)! < 7 + 2 * Math.sin(x / 3); // lies on the branches' outer edges
    const color = snowy ? 0xeef4f6 : paint[m];
    for (const c of [0, 1, 2] as const) d[i + c] = lit(color, snowy ? 0.5 + t / 2 : t, c);
  }
  ctx.putImageData(pixels, 0, 0);

  const canvas = document.createElement('canvas');
  canvas.width = box.right - box.left;
  canvas.height = box.bottom - box.top;
  canvas.getContext('2d')!.drawImage(full, -box.left, -box.top);
  // A crown without its trunk sits on the ground, a little sunk in.
  const groundY = style.crown ? box.bottom - 8 : CENTRE.y;
  return { canvas, baseX: CENTRE.x - box.left, baseY: groundY - box.top };
}

// ---------- the atlas ----------

const wildFrame = (kind: WildKind, index: number) => `${kind}:${index}`;

export function prepareNature(scene: Phaser.Scene, biome: Biome): void {
  for (const file of NATURE) {
    if (raw.has(file)) continue;
    raw.set(file, scene.textures.get(rawKey(file)).getSourceImage() as HTMLImageElement);
    scene.textures.remove(rawKey(file));
  }

  const { grass } = PALETTES[biome];
  const rock = biome === 'desert' ? 0xb98a52 : PALETTES[biome].rock; // yellower than its hills: paled, their red turns pink
  const paint = { leaf: biome === 'boreal' ? 0xe6edf0 : lighten(grass, 0.08), wood: 0x9a6f4a, stone: lighten(rock, 0.28) };
  const cuts: [string, Cut][] = NAMED.map((name) => {
    // Worked stone is paler than the wild rocks, so a statue stands out.
    const stone = name.startsWith('statue') ? lighten(rock, 0.5) : paint.stone;
    return [name, cutOut(turnedFile(name), { ...paint, stone })];
  });
  for (const kind of WILD_KINDS) {
    poolOf(kind, biome).forEach((l, i) => {
      const leaf = l.piece.startsWith('rock_') ? paint.leaf : l.leaf; // grass, or snow, on a rock
      cuts.push([wildFrame(kind, i), cutOut(turnedFile(l.piece), { ...paint, leaf }, l)]);
    });
  }

  // Pack them in rows, tallest first.
  cuts.sort((a, b) => b[1].canvas.height - a[1].canvas.height);
  let x = GAP, y = GAP, rowHeight = 0;
  const places = cuts.map(([name, cut]) => {
    if (x + cut.canvas.width + GAP > ATLAS_WIDTH) {
      x = GAP;
      y += rowHeight + GAP;
      rowHeight = 0;
    }
    const place = { name, cut, x, y };
    x += cut.canvas.width + GAP;
    rowHeight = Math.max(rowHeight, cut.canvas.height);
    return place;
  });

  if (scene.textures.exists(ATLAS)) scene.textures.remove(ATLAS);
  const atlas = scene.textures.createCanvas(ATLAS, ATLAS_WIDTH, 2 ** Math.ceil(Math.log2(y + rowHeight + GAP)))!;
  for (const { name, cut, x, y } of places) {
    const { width, height } = cut.canvas;
    atlas.context.drawImage(cut.canvas, x, y);
    const frame = atlas.add(name, 0, x, y, width, height)!;
    // The pivot is the tile's centre, as a share of the cut-out: Phaser makes it
    // the image's origin, so x, y of a placed image are still the tile's centre.
    frame.customPivot = true;
    frame.pivotX = cut.baseX / width;
    frame.pivotY = cut.baseY / height;
  }
  atlas.refresh(); // to the GPU
}

// ---------- placing ----------

// A piece by name ('statue_head', 'canoe_SW'), standing on tile (tx, ty).
// `lift` raises it (pixels); `scale` 1 is the kit's own size next to our tiles.
export function placeNature(
  scene: Phaser.Scene, name: string, tx: number, ty: number, depth: number, lift = 0, scale = 1,
): Phaser.GameObjects.Image {
  const p = iso(tx + 0.5, ty + 0.5);
  return scene.add.image(p.x, p.y - lift, ATLAS, name.replace(/_SE$/, '')).setScale(NATURE_SCALE * scale).setDepth(depth);
}

// A wild thing (see shared/wilds.ts) as this biome grows it. `variant`, any
// whole number, picks the look; the tile decides its exact size and mirroring,
// so neighbours with the same look still differ.
export function placeWild(
  scene: Phaser.Scene, wild: { x: number; y: number; kind: WildKind; variant: number }, biome: Biome, depth: number, lift = 0,
): Phaser.GameObjects.Image {
  const { frame, scale, tall } = wildLook(wild, biome);
  const image = placeNature(scene, frame, wild.x, wild.y, depth, lift);
  // Mirroring with setFlipX keeps the origin where it is on the picture, not on
  // the plant, so a lopsided one would step sideways: turn the scale over instead.
  return image.setScale((scale * tall) / image.frame.height, Math.abs(scale * tall) / image.frame.height);
}

// Its picture, how tall it stands, and its own size (below 0: mirrored).
export function wildLook(wild: { x: number; y: number; kind: WildKind; variant: number }, biome: Biome): { frame: string; scale: number; tall: number } {
  const pool = poolOf(wild.kind, biome), index = wild.variant % pool.length;
  const size = 0.9 + 0.2 * noise(wild.x, wild.y, 71);
  const mirrored = MIRRORED.includes(wild.kind) && noise(wild.x, wild.y, 72) < 0.5;
  return { frame: wildFrame(wild.kind, index), scale: mirrored ? -size : size, tall: pool[index]!.tall };
}

export const NATURE_ATLAS = ATLAS;
