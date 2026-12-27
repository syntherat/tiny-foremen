// The wild land's plants and stones: which looks each kind has in a biome, and in which colours. Their shapes are our own
// (greenery.ts); client/three/plantSheet.ts draws them all into one picture, so a whole forest is drawn in one go.
//
//   looksOf()     every look a biome needs
//   wildLook()    which of them a wild thing gets
import type { Form } from './greenery.ts';
import { lighten } from './iso.ts';
import { PALETTES } from './palette.ts';
import type { Sort } from './three/plantSheet.ts';
import { noise } from '../shared/noise.ts';
import type { Biome } from '../shared/terrain.ts';
import type { WildKind } from '../shared/wilds.ts';

// ---------- what grows where ----------

// How one wild thing looks: its shape, the colour of its leaves (or of the grass that grows on it), and how tall it stands in
// world pixels (a storey of wall is 22, a worker 24). petal: of its flowers, or its cap. frosted: always white on top.
type Look = { form: Form; leaf: number; tall: number; petal?: number; frosted?: boolean };
const look = (form: Form, leaf: number, tall: number, petal?: number): Look => ({ form, leaf, tall, ...petal === undefined ? {} : { petal } });
const frosted = (form: Form, leaf: number, tall: number): Look => ({ form, leaf, tall, frosted: true });

const TREES: Record<Biome, Look[]> = {
  meadow: [
    look('default', 0x7fae45, 47), look('oak', 0x62983c, 46), look('fat', 0x86b24a, 40), look('cone', 0x5d9143, 46), look('thin', 0x96b94f, 44), look('birch', 0x9cc25a, 48),
    look('plateau', 0x74a342, 42), look('tall', 0x4f8543, 50), look('oak', 0x79a843, 43), look('default', 0x5f9a48, 45), look('fat', 0x6d9f40, 42), look('birch', 0xaac658, 45),
  ],
  autumn: [
    look('default', 0xd9822f, 47), look('oak', 0xc4552d, 46), look('birch', 0xe3ac3c, 48), look('fat', 0xb9472f, 40), look('cone', 0xd99a35, 46), look('thin', 0xcf6a2e, 44),
    look('oak', 0x94993f, 45), look('tall', 0xddb04a, 49), look('default', 0xb8652c, 45), look('birch', 0xecc04e, 45),
  ],
  boreal: [look('birch', 0x7f9f5c, 46), look('birch', 0x93ad66, 44), look('cone', 0x719660, 46), look('default', 0x56805a, 45), look('tall', 0x4b7857, 49)],
  desert: [look('plateau', 0x9a9a52, 39), look('thin', 0xa6a05a, 37), look('plateau', 0x85894a, 35), look('oak', 0x8f9350, 35)],
  tropics: [
    look('default', 0x4f9c3c, 47), look('oak', 0x3f8d3f, 47), look('plateau', 0x62ab3f, 45), look('fat', 0x58a644, 41), look('thin', 0x79b845, 45), look('tall', 0x35803f, 51),
    look('plateau', 0x3f9440, 48), look('oak', 0x6cb044, 44),
  ],
  blossom: [
    look('default', 0xeba0b6, 47, 0xffe6ee), look('oak', 0xf3bccb, 46, 0xfff2f5), look('plateau', 0xe58fab, 43, 0xffd9e4), look('fat', 0xf6dfe2, 40, 0xfffafa), look('thin', 0xf0adc0, 44, 0xffe6ee), look('oak', 0xdd7f9f, 44, 0xfac6d6),
    look('default', 0x86b25a, 45), look('cone', 0x9cbf68, 44),
  ],
};

const PINES = (a: number, b: number, c: number): Look[] => [look('pineRound', a, 44), look('pine', b, 48), look('pineRound', c, 41), look('pineTall', a, 51), look('pine', c, 43), look('pineTall', b, 46)];
const FROSTED_PINES: Look[] = [frosted('pineRound', 0x3f7360, 44), look('pine', 0x386a5a, 48), frosted('pineRound', 0x4a7d68, 42), frosted('pineTall', 0x35665a, 51), look('pine', 0x467a5e, 43), frosted('pine', 0x427463, 47)];
const PALMS = (a: number, b: number): Look[] => [look('palm', a, 47), look('palmBend', b, 46), look('palmShort', b, 37), look('palm', b, 43), look('palmBend', a, 44), look('palmShort', a, 39)]; // every other one leans the other way
const BUSHES = (a: number, b: number): Look[] => [look('bush', a, 11), look('bush', b, 10), look('shrub', b, 9), look('shrub', a, 9.5)];
const FLOWERS: [Form, number][] = [['tulip', 0xd8413f], ['daisy', 0xfafaf2], ['bell', 0x7f68c8], ['daisy', 0xf0a8c4], ['tulip', 0xf3bb35], ['bell', 0x5f8fd8], ['daisy', 0xf5cf4a]];

// A biome's colours for everything that isn't a full-grown tree.
const GREENS: Record<Biome, { pines: Look[]; palm: [number, number]; bush: [number, number]; grass: number }> = {
  meadow: { pines: PINES(0x4c8250, 0x437848, 0x5a8d52), palm: [0x6fa546, 0x7fb350], bush: [0x6a9c3f, 0x7fae45], grass: 0x8fb454 },
  autumn: { pines: PINES(0x5f7d43, 0x56733f, 0x6d8647), palm: [0x93994a, 0xa39f4c], bush: [0xc0702f, 0x9a9440], grass: 0xbfa653 },
  boreal: { pines: FROSTED_PINES, palm: [0x6b9560, 0x78a06a], bush: [0x587f5b, 0x6b8f62], grass: 0x8aa678 },
  desert: { pines: PINES(0x7a8449, 0x6f7a45, 0x87904f), palm: [0x84994a, 0x94a552], bush: [0x93944f, 0xa39c5a], grass: 0xb5a75d },
  tropics: { pines: PINES(0x3f8345, 0x397a40, 0x4b9048), palm: [0x55a53c, 0x6bb845], bush: [0x4a973b, 0x62ab3f], grass: 0x7cbc4b },
  blossom: { pines: PINES(0x5f9360, 0x548857, 0x6d9d66), palm: [0x7bab55, 0x8cb862], bush: [0xe9a3b8, 0x86b25a], grass: 0xa3c26c },
};

const WILD_KINDS: WildKind[] = ['tree', 'pine', 'palm', 'cactus', 'bush', 'grass', 'flower', 'mushroom', 'rock', 'boulder', 'lily', 'stump', 'log', 'reeds'];
// Mirroring swaps the lit and the dark side, which shows on anything big, so only small things are mirrored.
const MIRRORED: WildKind[] = ['grass', 'flower', 'mushroom', 'lily', 'reeds'];

// Every look a kind of wild thing can have in a biome.
function poolOf(kind: WildKind, biome: Biome): Look[] {
  const { pines, palm, bush, grass } = GREENS[biome], all = (tall: number, ...forms: Form[]) => forms.map(f => look(f, grass, tall));
  switch (kind) {
    case 'tree': return TREES[biome];
    case 'pine': return pines;
    case 'palm': return PALMS(...palm);
    case 'cactus': return [look('cactus', 0x6f9456, 23), look('cactusLow', 0x7d9f5c, 13), look('cactus', 0x648a52, 26), look('cactusLow', 0x86a35a, 15)];
    case 'bush': return BUSHES(...bush);
    case 'grass': { const blade = lighten(grass, 0.12); return [look('grass', blade, 7.5), look('grassWide', blade, 7), look('clover', blade, 5.5), look('grassWide', lighten(grass, 0.24), 8)]; } // a touch brighter than the ground, or it vanishes into it
    case 'flower': return FLOWERS.map(([form, petal]) => look(form, grass, form === 'daisy' ? 7.5 : 9, petal));
    case 'mushroom': return [look('mushrooms', grass, 6.5, 0xcf4436), look('mushrooms', grass, 6, 0xc79a62), look('mushroomTall', grass, 6.5, 0xcf4436), look('mushroomTall', grass, 5.5, 0xc79a62)];
    case 'rock': return all(7, 'rock', 'rock', 'rockTall', 'rock');
    case 'boulder': return [...all(13, 'boulder', 'boulderWide'), ...all(16.5, 'boulderTall', 'boulder'), ...all(12, 'boulderWide')];
    case 'lily': return [look('lilyFlower', 0x5f9c4c, 7), look('lily', 0x6ba653, 5.5), look('lily', 0x5a9448, 6)];
    case 'stump': return all(7.5, 'stump', 'stump');
    case 'log': return all(9, 'log', 'log');
    case 'reeds': return [look('reeds', 0x8f9f4f, 14), look('cattail', 0x7f9a4a, 14.5), look('reeds', 0xa8a35c, 11)];
  }
}

// ---------- the looks a biome needs ----------

const wildFrame = (kind: WildKind, index: number) => `${kind}:${index}`;
const GROWS: Record<Biome, Partial<Record<WildKind, false>>> = { meadow: { palm: false, cactus: false }, autumn: { palm: false, cactus: false }, boreal: { palm: false, cactus: false }, desert: { pine: false, tree: false }, tropics: { pine: false, cactus: false }, blossom: { palm: false, cactus: false } }; // what never does there

export function looksOf(biome: Biome): Sort[] {
  const { grass, rock } = PALETTES[biome], stone = lighten(biome === 'desert' ? 0xb98a52 : rock, 0.24); // yellower than its hills: paled, their red turns pink
  return WILD_KINDS.filter(kind => GROWS[biome][kind] !== false).flatMap(kind => poolOf(kind, biome).map((l, i): Sort => ({
    name: wildFrame(kind, i), high: l.tall > 30 ? 276 : l.tall > 18 ? 180 : l.tall * 9, frosted: l.frosted ?? false,
    growing: { form: l.form, leaf: l.leaf, wood: 0x9c7250, stone, moss: biome === 'boreal' ? 0xe6edf0 : biome === 'desert' ? lighten(stone, 0.15) : lighten(grass, 0.05), seed: i * 13 + kind.length + (i % 2), ...l.petal === undefined ? {} : { petal: l.petal } },
  })));
}

// ---------- placing ----------

// Its picture, how tall it stands, and its own size (below 0: mirrored).
export function wildLook(wild: { x: number; y: number; kind: WildKind; variant: number }, biome: Biome): { frame: string; scale: number; tall: number } {
  const pool = poolOf(wild.kind, biome), index = wild.variant % pool.length;
  const size = 0.9 + 0.2 * noise(wild.x, wild.y, 71);
  const mirrored = MIRRORED.includes(wild.kind) && noise(wild.x, wild.y, 72) < 0.5;
  return { frame: wildFrame(wild.kind, index), scale: mirrored ? -size : size, tall: pool[index]!.tall };
}
