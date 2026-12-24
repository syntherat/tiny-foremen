import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogue } from '../../shared/city/catalogue.ts';
import { gallery } from '../render/gallery.ts';
import { exhibit, exhibition } from './layout.ts';

const GROUNDS = ['grounds0', 'wingl0', 'wingl1', 'wingl2', 'wingr0', 'wingr1', 'wingr2', 'sidel0', 'sidel1', 'sider0', 'sider1', 'frontl0', 'frontl1', 'frontr0', 'frontr1', 'frontr2', 'midl0', 'midr0', 'ballpark0', 'football0'];

test('all approved designs have unique IDs and matching render plots', () => {
  const approved = catalogue.slice(0, 138); // what steps 12, 13 and 15 added comes after them (docs/goods.md, docs/utilities.md, docs/events.md)
  assert.ok(approved.every(d => d.collection !== 'goods' && d.collection !== 'utilities'));
  assert.deepEqual(catalogue.slice(138).map(d => d.id), ['foodPlant', 'power', 'waterworks', 'recycling', 'substation'].flatMap(k => [0, 1, 2].map(n => k + n)).concat(GROUNDS));
  assert.equal(new Set(catalogue.map(d => d.id)).size, 153 + GROUNDS.length);
  assert.equal(new Set(approved.map(d => d.kind)).size, 40);
  assert.equal(new Set(catalogue.map(d => d.name)).size, 153 + GROUNDS.length);
  for (const kind of new Set(catalogue.map(d => d.kind))) {
    assert.equal(catalogue.filter(d => d.kind === kind).length, ({ Office: 7, 'Workshop or garage': 7, 'Mixed use': 4, 'Surface parking': 6, 'Parking garage': 6, 'Shopping mall': 6, Stadium: 6, 'Stadium parking': 17 } as Record<string, number>)[kind] ?? 3, kind);
  }
  const images = gallery.flatMap(([, , rows]) => rows.flatMap(row => row.options));
  for (const [i, image] of images.entries()) {
    const [base, home] = image.pieces;
    const id = home?.kit === 'suburban' ? base!.model + '-' + home.model.replace('building-type-', '') : base!.model;
    assert.equal(catalogue[i]!.id, id, image.name);
  }
  assert.deepEqual(catalogue.map(d => [d.name, d.width + ' × ' + d.depth]), images.map(o => [o.name, o.plot]));
});

test('Harbour City still shows exactly the original 81 designs', () => {
  const displayed = new Set(exhibit().flatMap(b => b.sites.flatMap(s => s.design ? [s.design.id] : [])));
  assert.equal(displayed.size, 81);
  assert.deepEqual(displayed, new Set(exhibition.map(d => d.id)));
});

test('every plot faces a street and stays clear of neighbours', () => {
  for (const { x, z, sites } of exhibit()) for (const a of sites) {
    if (!a.design) continue;
    assert.ok(Math.abs(a.x - x - 5) + a.design.width / 2 <= 4.501);
    assert.equal(Math.abs(a.z - z - 4) + a.design.depth / 2, 3.5);
    for (const b of sites) if (b !== a && b.design) {
      assert.ok(Math.abs(a.x - b.x) + 0.001 >= (a.design.width + b.design.width) / 2 ||
        Math.abs(a.z - b.z) >= (a.design.depth + b.design.depth) / 2, a.name + ' overlaps ' + b.name);
    }
  }
});
