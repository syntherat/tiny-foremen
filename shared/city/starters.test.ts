import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { viewOf } from '../../server/city/view.ts';
import { bridged, small } from '../../scripts/migration/fixtures.ts';
import { Terrain } from '../terrain.ts';
import { noWork, withLevels } from '../work.ts';
import { catalogue } from './catalogue.ts';
import { GARDEN, sceneryOf } from './scenery.ts';
import { fitsDirt, modernAt, starterOf, STARTERS, stillOld } from './starters.ts';

const isOld = (s: { design: string }) => s.design.startsWith('starter-');

test('every kind of modern building a new city can be given has an old look of its size', () => {
  for (const d of catalogue.filter(d => d.minLevel === 0 && d.collection !== 'utilities' && !fitsDirt({ design: d.id, kind: d.kind }) && !/arking/.test(d.kind)))
    for (const luck of [0, 0.5, 0.999]) assert.ok(STARTERS.some(s => s.id === starterOf(d.kind, d.width, d.depth, luck)?.id && s.w === d.width && s.d === d.depth), d.id);
});

test('a building turns modern by its own work, or with the city, nearest the hall first, and never back', () => {
  const b = { kind: 'Office', w: 1, d: 1, level: 0, zone: 'downtown', districtLevel: 0, away: 10, luck: 0.4 }, across = 200;
  assert.ok(stillOld(b, { edits: 0, across }));
  assert.equal(stillOld({ ...b, level: 1 }, { edits: 0, across }), undefined);
  assert.ok(modernAt(5, across) < modernAt(50, across));
  let modern = false;
  for (let edits = 0; edits <= 1500; edits += 10) { const now = !stillOld(b, { edits, across }); assert.ok(now || !modern); modern = now; }
  assert.ok(modern);
  // In a village only its own work or its district's does.
  assert.ok(stillOld({ ...b, zone: 'village' }, { edits: 1500, across }));
  assert.equal(stillOld({ ...b, zone: 'village', districtLevel: 1 }, { edits: 0, across }), undefined);
});

for (const make of [small, bridged]) test(`${make.name}: old buildings and dirt at first, and no modern building on dirt later`, () => {
  const worked = make(), none = { ...noWork(), trips: worked.work?.trips ?? 0 }, made = withLevels({ ...worked, levels: undefined }, none);
  const { plan, city: fresh } = rebuild(made);
  const surfaces = (town: typeof made, of: typeof fresh) => {
    const v = viewOf(plan, of, town), s = sceneryOf(v, new Terrain(v.world, v.width, v.height));
    return { v, streets: s.streets, at: new Map(s.streets.map(q => [q.cy * v.cols + q.cx, q.surface])) };
  };
  const first = surfaces(made, fresh);
  assert.ok(first.v.sites.filter(isOld).length > first.v.sites.filter(s => !isOld(s) && s.folders).length);
  // On its first day nothing is paved but the road out of town, the bridges and the harbour's way.
  const paved = first.streets.filter(s => s.surface === 'asphalt').length;
  assert.ok(paved < first.streets.length * 0.2, `${paved} of ${first.streets.length} paved`);
  for (const work of [none, { ...none, total: 60 }, { ...none, total: 250 }, { ...none, total: 1500 }]) {
    const { v, at } = surfaces(withLevels(made, work), { ...fresh, work });
    for (const s of v.sites) if (!fitsDirt(s)) assert.notEqual(at.get(s.door), 'gravel', `${s.id} (${s.design}) at ${work.total} edits`);
  }
  // What it looks like is all that changes: the saved plots, doors and kinds are as they were.
  // A landmark shown as a garden (server/city/view.ts) says so.
  const saved = new Map(fresh.sites.map(s => [s.id, s.kind]));
  for (const s of first.v.sites) if (s.kind === GARDEN) assert.equal(s.use, 'structure');
  assert.deepEqual(first.v.sites.map(s => [s.id, s.kind === GARDEN ? saved.get(s.id) : s.kind, s.rect, s.door]), fresh.sites.filter(s => !s.reserved).map(s => [s.id, s.kind, s.rect, s.door]));
});
