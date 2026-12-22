// Saves the eight approved towns do not cover: every one is rebuilt whole, or refused with a reason.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepare } from '../../server/city/rebuild/prepare.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { growTown } from '../../server/town/grow.ts';
import type { TownMap } from '../../shared/town.ts';
import { withLevels } from '../../shared/work.ts';
import { fixture } from './fixtures.ts';

const base = () => fixture('Shape', { '': [6, 60], src: [20, 50], docs: [5, 10], server: [30, 45] }, 1);
const saved = (town: TownMap, version = 2) => prepare(JSON.stringify({ version, town }));
const run = (town: TownMap, version = 2) => { const p = saved(town, version); return { ...p, ...rebuild(p.town) }; };
function grown(folder: string) {
  const t = base(), files = t.buildings.flatMap(b => b.desks.map(d => d.file));
  return withLevels(growTown(t, [...files, ...Array.from({ length: 150 }, (_, i) => folder + 'n' + i + '.ts')], false), t.work!);
}

test('no files in the root: the hall keeps its site, with nothing built and no address', () => {
  const { city } = run(fixture('Noroot', { src: [20, 50], docs: [5, 10] }, 1));
  assert.deepEqual(city.sites.filter(s => s.reserved).map(s => [s.id, s.kind]), [['hall', 'Town hall or headquarters']]);
  assert.deepEqual(city.addresses.map(a => a.folder).sort(), ['docs', 'src']);
});

test('a town with no buildings still gets its plan and the hall site', () => {
  const { city } = run(fixture('Empty', {}, 0));
  assert.equal(city.addresses.length, 0);
  assert.ok(city.sites.find(s => s.id === 'hall')!.reserved);
});

for (const [name, folder] of [['the root', ''], ['a folder', 'src']] as const) test(`${name} with two buildings: one address, an annex of its kind, edits counted once`, () => {
  const old = grown(folder ? folder + '/' : ''), n = old.buildings.filter(b => b.folder === folder).length;
  assert.ok(n > 1);
  const { city } = run(old), home = city.sites.find(s => s.id === city.addresses.find(a => a.folder === folder)!.site)!;
  const annexes = city.sites.filter(s => s.use === 'annex');
  assert.equal(annexes.length + city.unplaced.filter(u => u.what.includes('annex')).length, n - 1);
  for (const a of annexes) assert.equal(a.kind, home.kind);
  assert.equal(city.addresses.reduce((s, a) => s + a.edits, 0), 165);
});
