import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bridged } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { support } from '../../server/city/support.ts';
import { viewOf } from '../../server/city/view.ts';
import type { ViewSite } from '../../shared/city/view.ts';
import { detailsOf } from './card.ts';

const town = bridged(), { plan, city } = rebuild(town), grown = support(plan, city).city, view = viewOf(plan, grown, town);

test('every folder is in the view once, with its saved work and level', () => {
  const shown = view.sites.flatMap(s => s.folders ?? []);
  assert.deepEqual(shown.map(f => f.path).sort(), grown.addresses.map(a => a.folder).sort());
  for (const s of view.sites) for (const f of s.folders ?? []) {
    const a = grown.addresses.find(q => q.folder === f.path)!;
    assert.deepEqual([a.site, a.level, a.edits, a.files], [s.id, f.level, f.edits, f.files]);
  }
});

test("a folder's card gives its path, level and the work the next level takes", () => {
  const s = view.sites.find(q => q.folders?.[0]?.path === 'src/unit-1')!, d = detailsOf(s, view.name);
  assert.equal(d.title, 'src/unit-1');
  assert.equal(d.level, 2);
  assert.deepEqual(d.lines.slice(0, 2), [['Work done', '60 edits'], ['Files', '3']]);
  assert.deepEqual(d.next, { left: 60, share: 0.25 });
  const top = detailsOf(view.sites.find(q => q.folders?.[0]?.path === '')!, view.name);
  assert.ok(top.title.includes('top folder') && !top.next === (top.level === 4));
});

test('a building for the people says so; one shared by folders names them all', () => {
  const home = view.sites.find(q => q.use === 'support' && q.people!.residents > 0)!, d = detailsOf(home, view.name);
  assert.ok(d.lines.some(([k]) => k === 'Homes for') && d.lines.some(([k]) => k === 'Built for'));
  const f = (path: string) => ({ path, level: 1, edits: 12, files: 2 });
  const shared: ViewSite = { ...home, use: 'folder', folders: [f('src/a'), f('src/b'), f('src/c')] };
  assert.deepEqual(detailsOf(shared, 'Town').folders, ['src/b', 'src/c']);
});
