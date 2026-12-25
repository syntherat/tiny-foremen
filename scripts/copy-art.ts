// Copy the wild land's art (Kenney "Nature Kit", CC0, kenney.nl) into client/public/art/kenney/nature.
// Download and unzip it, then:
//
//   node scripts/copy-art.ts --nature <folder>
//
// Only the pieces listed below are copied, with their original names, plus the licence. Run it again
// after changing the list.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const OUT = fileURLToPath(new URL('../client/public/art/kenney/nature/', import.meta.url));

const { values: { nature } } = parseArgs({ options: { nature: { type: 'string' } } });
if (!nature) {
  console.error('missing --nature; see the top of scripts/copy-art.ts');
  process.exit(1);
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

// [from, to (relative to OUT)]
const files: [string, string][] = [
  [path.join(nature, 'License.txt'), 'License.txt'],
  ...naturePieces().map((p): [string, string] => [path.join(nature, 'Isometric', `${p}.png`), `${p}.png`]),
];
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const [from, to] of files) fs.copyFileSync(from, path.join(OUT, to));
console.log(`copied ${files.length} files to ${OUT}`);
