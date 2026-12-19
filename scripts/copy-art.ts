// Copy the art the town uses into client/public/art/, one folder per pack.
//
//   kenney/dungeon, kenney/library, kenney/farm   Kenney "Isometric Miniature" packs (CC0, kenney.nl)
//   kenney/nature                                 Kenney "Nature Kit" (CC0, kenney.nl)
//   kenney/male                                   the worker, from the Dungeon pack (CC0)
//   plants                                        "Free isometric plants-pack" by rubberduck (CC0, opengameart.org)
//   trees                                         "Isometric Trees" by Chibizilla (CC-BY 4.0, opengameart.org)
//
// Download and unzip them, then:
//
//   node scripts/copy-art.ts --dungeon <folder> --library <folder> --farm <folder> \
//                            --nature <folder> --plants <folder> --trees <isometricTrees_green.png>
//
// Only the pieces listed below are copied, with their original names, plus
// each pack's licence. Run it again after changing the list.

import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

const OUT = new URL('../client/public/art/', import.meta.url).pathname;
const TURNS = ['N', 'E', 'S', 'W'];

const { values: src } = parseArgs({
  options: {
    dungeon: { type: 'string' }, library: { type: 'string' }, farm: { type: 'string' },
    nature: { type: 'string' },
    plants: { type: 'string' }, trees: { type: 'string' },
  },
});
for (const name of ['dungeon', 'library', 'farm', 'nature', 'plants', 'trees'] as const) {
  if (!src[name]) {
    console.error(`missing --${name}; see the top of scripts/copy-art.ts`);
    process.exit(1);
  }
}

const turned = (names: string[]) => names.flatMap((n) => TURNS.map((t) => `${n}_${t}`));

// [from (absolute), to (relative to OUT)]
const files: [string, string][] = [
  ...kenney(src.dungeon!, 'dungeon', [
    'stone_S', 'planks_S', 'stoneUneven_S', 'barrel_S', 'barrels_S', 'woodenCrate_S', 'woodenCrates_S',
    'stoneWallDoor_S', ...turned(['stoneWall', 'stoneWallWindow', 'tableShort']),
  ]),
  ...kenney(src.library!, 'library', turned(['bookcaseHalfBooks', 'displayCase'])),
  ...kenney(src.farm!, 'farm', [
    'planks_S', 'dirt_S', 'hayBales_S', 'sacksCrate_S', 'cornDouble_S', 'woodWallDoorway_S',
    'dirtFarmland_S', 'corn_S', 'cornYoung_S', 'cornYoungDouble_S', 'hay_S', 'hayBalesStacked_S',
    ...turned(['woodWall', 'woodWallWindow', 'fenceLow', 'fenceHigh']),
  ]),
  ...kenney(src.nature!, 'nature', naturePieces()),
  ...fs.readdirSync(path.join(src.dungeon!, 'Characters', 'Male'))
    .filter((n) => n.endsWith('.png'))
    .map((n): [string, string] => [path.join(src.dungeon!, 'Characters', 'Male', n), `kenney/male/${n}`]),
  ...plantNames().map((n): [string, string] => [path.join(src.plants!, 'isometric tiles', `${n}.png`), `plants/${n}.png`]),
  [src.trees!, 'trees/isometricTrees_green.png'],
];

function kenney(pack: string, name: string, pieces: string[]): [string, string][] {
  return [
    [path.join(pack, 'License.txt'), `kenney/${name}/License.txt`],
    ...pieces.map((p): [string, string] => [path.join(pack, 'Isometric', `${p}.png`), `kenney/${name}/${p}.png`]),
  ];
}

// The same files as NATURE in client/nature.ts (which can't be imported here: it
// needs Phaser, so a browser).
function naturePieces(): string[] {
  const letters = (name: string, to: string) =>
    Array.from({ length: to.charCodeAt(0) - 64 }, (_, i) => `${name}${String.fromCharCode(65 + i)}`);
  const turnedToo = [ // these also face SW
    'tent_detailedOpen', 'tent_smallClosed', 'tent_smallOpen', 'canoe', 'log', 'log_stack', 'log_stackLarge', 'sign',
    'statue_head', 'statue_ring', 'tree_palmBend', 'tree_palmDetailedShort',
  ];
  return [
    ...[
      'tree_default', 'tree_default_fall', 'tree_oak', 'tree_fat', 'tree_cone', 'tree_cone_fall', 'tree_thin', 'tree_thin_fall',
      'tree_simple_fall', 'tree_plateau', 'tree_tall', 'tree_palmTall', 'tree_palmDetailedTall',
      'tree_pineRoundA', 'tree_pineRoundC', 'tree_pineRoundF', 'tree_pineDefaultA', 'tree_pineTallC',
      'cactus_tall', 'cactus_short', 'plant_bushDetailed', 'plant_bushLarge',
      'grass', 'grass_large', 'grass_leafs', 'grass_leafsLarge', 'crops_wheatStageA', 'crops_leafsStageB', 'lily_large', 'lily_small',
      'flower_redA', 'flower_redC', 'flower_yellowA', 'flower_yellowB', 'flower_purpleA', 'flower_purpleC',
      'mushroom_red', 'mushroom_redTall', 'mushroom_redGroup', 'mushroom_tanGroup',
      'stone_smallA', 'stone_smallB', 'stone_smallD', ...letters('stone_tall', 'J'), ...letters('stone_large', 'F'),
      ...letters('rock_tall', 'C'), ...letters('rock_large', 'F'),
      'statue_obelisk', 'statue_column', 'statue_columnDamaged', 'statue_block',
      'campfire_logs', 'campfire_stones', 'stump_round', 'stump_old', 'pot_large', 'path_stone',
      ...turnedToo,
    ].map((n) => `${n}_SE`),
    ...turnedToo.map((n) => `${n}_SW`),
  ];
}

function plantNames(): string[] {
  const numbered = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${String(i + 1).padStart(2, '0')}`);
  return [...numbered('pine-none', 4), ...numbered('bush', 5), ...numbered('shrub2-', 3), ...numbered('grasses', 5), ...numbered('weed', 2)];
}

for (const pack of ['kenney', 'plants', 'trees']) fs.rmSync(path.join(OUT, pack), { recursive: true, force: true }); // README.md stays
for (const [from, to] of files) {
  fs.mkdirSync(path.dirname(path.join(OUT, to)), { recursive: true });
  fs.copyFileSync(from, path.join(OUT, to));
}
fs.writeFileSync(path.join(OUT, 'plants/LICENSE.txt'),
  'Free isometric plants-pack by rubberduck, CC0 (public domain).\nhttps://opengameart.org/content/free-isometric-plants-pack\n');
fs.writeFileSync(path.join(OUT, 'trees/LICENSE.txt'),
  'Isometric Trees by Chibizilla, CC-BY 4.0 (https://creativecommons.org/licenses/by/4.0/).\n' +
  'Copyright/attribution: Jaqueline Martin - www.jaqmarti.de\nhttps://opengameart.org/content/isometric-trees\n');
console.log(`copied ${files.length} files to ${OUT}`);
