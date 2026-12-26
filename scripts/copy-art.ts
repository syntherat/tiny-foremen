// Copy the wild land's art (Kenney "Nature Kit", CC0, kenney.nl) into client/public/art/kenney/nature.
// Download and unzip it, then:
//
//   node scripts/copy-art.ts --nature <folder>
//
// Only the pieces the page plants (NATURE in client/nature.ts) are copied, with their original names, plus the licence.
// Run it again after changing that list.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { NATURE } from '../client/nature.ts';

const OUT = fileURLToPath(new URL('../client/public/art/kenney/nature/', import.meta.url));

const { values: { nature } } = parseArgs({ options: { nature: { type: 'string' } } });
if (!nature) {
  console.error('missing --nature; see the top of scripts/copy-art.ts');
  process.exit(1);
}

// [from, to (relative to OUT)]
const files: [string, string][] = [
  [path.join(nature, 'License.txt'), 'License.txt'],
  ...NATURE.map((p): [string, string] => [path.join(nature, 'Isometric', `${p}.png`), `${p}.png`]),
];
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const [from, to] of files) fs.copyFileSync(from, path.join(OUT, to));
console.log(`copied ${files.length} files to ${OUT}`);
