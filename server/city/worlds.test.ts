// Worlds that once could not be planned or grown. Each found by trying many generated ones.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildModernTown } from '../town/planned.ts';
import { folderOf, withLevels } from '../../shared/work.ts';
import { follow } from './grow.ts';
import { rebuild } from './rebuild/rebuild.ts';

const FILES = ['README.md', 'src/a.ts', 'src/b.ts', 'docs/x.md', 'release/big.bin'];
const little = (name: string) => withLevels(buildModernTown('/fixtures/' + name, FILES), { folders: { src: 12 }, total: 12, trips: 0 });

test('a parking lot nobody uses any more gives its land back', () => {
  const { city } = rebuild(little('w0'));
  for (const s of city.sites) if (s.use === 'parking') assert.ok(city.parking.some(l => l.lot === s.id), s.id);
});

test('a hall whose only plot is under the railway gets a clear one', () => {
  const { city } = rebuild(little('w37'));
  assert.ok(city.addresses.some(a => !a.folder));
  assert.ok(!city.unplaced.some(u => u.why.includes('railway')));
});

test('a folder deleted since the town was saved does not stop the city growing', () => {
  const town = little('w1'), { plan, city } = rebuild(town), files = [...FILES.slice(0, 4), 'tests/t.ts'];
  assert.deepEqual(follow(plan, city, town, files).city.addresses.map(a => a.folder).sort(), ['', 'docs', 'src', 'tests']);
});

test('a building that moved off the railway does not look for its old parking', () => {
  const files = Array.from({ length: 150 }, (_, k) => `top${k % 7}/d${k % 45}/f${k}.ts`);
  const folders = Object.fromEntries(files.slice(0, 40).map(f => [folderOf(f), 60]));
  const { city } = rebuild(withLevels(buildModernTown('/fixtures/w63big', files), { folders, total: 2400, trips: 9 }));
  for (const l of city.parking) assert.ok(l.route.length <= 5);
});
