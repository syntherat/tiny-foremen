// Pure preferences, shared by the generated city and placement checks.
import { noise } from '../noise.ts';
import type { FileKind } from '../kinds.ts';
import type { Design } from './catalogue.ts';
import type { CityPlan } from './cityPlan.ts';
import { matchesStyle, type Style } from './designRules.ts';
import { STEPS } from './planGrid.ts';

export type Architecture = { dominant: Style; complement: Style };
export type Folder = { path: string; contents?: FileKind; files: number };
const kinds = {
  root: ['Town hall or headquarters'],
  source: ['Office', 'Workshop or garage', 'Skyscraper', 'Landmark tower'],
  server: ['Data centre', 'Office', 'Factory'],
  client: ['Studio', 'Shop', 'Office'],
  components: ['Workshop or garage', 'Shop', 'Office'],
  shared: ['Laboratory', 'Office'],
  doc: ['Library or archive', 'School'],
  media: ['Studio', 'Museum'],
  tests: ['Laboratory'],
  scripts: ['Workshop or garage'],
  data: ['Data centre', 'Warehouse'],
  config: ['Administrative building'],
  packages: ['Shopping mall', 'Industrial campus', 'Office'],
};
const groups: [string[], string[]][] = [
  [['tests', 'test', 'spec', 'e2e', '__tests__'], kinds.tests],
  [['scripts', 'tools', 'bin'], kinds.scripts],
  [['docs', 'wiki'], kinds.doc],
  [['config', 'settings'], kinds.config],
  [['assets', 'images', 'media'], kinds.media],
  [['data', 'database'], kinds.data],
  [['server', 'backend', 'api'], kinds.server],
  [['client', 'frontend', 'ui'], kinds.client],
  [['components'], kinds.components],
  [['shared', 'lib', 'core'], kinds.shared],
  [['packages', 'modules'], kinds.packages],
  [['src', 'app'], kinds.source],
];

export function folderKinds(folder: Folder) {
  if (!folder.path) return kinds.root;
  const name = folder.path.toLowerCase().split('/').at(-1)!;
  const match = groups.find(([names]) => names.includes(name));
  if (match) return match[1];
  const content = folder.contents;
  return content && content !== 'other' && content !== 'code' ? kinds[content] : kinds.source;
}

// The mix is a seeded preference, never a reason to reject an otherwise suitable site.
export function styleTarget(seed: number, key: string, styles: Architecture) {
  let hash = 0;
  for (const c of key) hash = Math.imul(hash, 31) + c.charCodeAt(0);
  const roll = noise(hash, 60, seed);
  return roll < 0.6 ? styles.dominant : roll < 0.9 ? styles.complement : 'accent';
}

export function styleMatch(d: Design, target: Style | 'accent', styles: Architecture) {
  if (target === 'accent') return d.primary !== styles.dominant && d.primary !== styles.complement;
  return matchesStyle(d, target);
}

// Route distance along the plan's joined streets. Water and disconnected roads never win.
export function walks(plan: CityPlan, start: number) {
  const { cols, rows, road } = plan;
  const distance = new Int32Array(road.length).fill(-1);
  const queue = [start];
  if (!road[start]) return distance;
  distance[start] = 0;
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head]!;
    for (const [, dx, dy] of STEPS) {
      const x = i % cols + dx, y = Math.floor(i / cols) + dy;
      const j = y * cols + x;
      if (x < 0 || x >= cols || y < 0 || y >= rows || !road[j] || distance[j] !== -1) continue;
      distance[j] = distance[i]! + 1;
      queue.push(j);
    }
  }
  return distance;
}
