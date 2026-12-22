import test from 'node:test';
import assert from 'node:assert/strict';
import { type CityPlan, OPEN, ZONES, BUILT_SHARE } from './cityPlan.ts';
import { Placement, sizePreference } from './placement.ts';
import { start, develop } from './development.ts';
import { cells, footprints, frontage } from './siteFit.ts';
import { folderKinds, styleTarget } from './selection.ts';
import { testCity } from '../../scripts/testCity.ts';

const styles = { dominant: 'traditional', complement: 'contemporary' } as const;
const request = { id: 'root', folder: { path: '', files: 5 }, level: 0 } as const;

function smallPlan() {
  const cols = 24, n = cols * cols;
  const road = new Uint8Array(n);
  road.fill(2, cols * 4, cols * 5);
  return {
    seed: 88, cols, rows: cols, centres: [{ cell: { x: 8, y: 4 } }], road,
    sites: [], zone: new Int8Array(n).fill(ZONES.indexOf('downtown')),
    rail: new Uint8Array(n), open: new Uint8Array(n),
    plots: [{ front: 'N', rect: { x: 7, y: 5, w: 3, h: 3 }, zone: 'downtown', district: 0 }],
  } as unknown as CityPlan;
}

test('a medical campus only needs ten more cells at the hospital, facing any direction', () => {
  const rect = { x: 7, y: 5, w: 5, h: 5 };
  for (const front of ['N', 'E', 'S', 'W'] as const) {
    const variants = footprints({ rect, front }, { width: 7, depth: 5 });
    assert.equal(variants.length, 3);
    for (const bigger of variants) {
      const extra = cells(bigger, 24).filter(i => !cells(rect, 24).includes(i));
      assert.equal(extra.length, 10);
      assert.ok(cells(frontage(rect, front), 24).every(i => cells(frontage(bigger, front), 24).includes(i)));
    }
  }
});

test('a blocked expansion preserves site, entrance, level and history, with no idle growth', () => {
  const plan = smallPlan();
  plan.rail.fill(1, 24 * 8, 24 * 9);
  const city = new Placement(plan, styles);
  const b = start(city, request)!;
  const before = city.sites.get('root');
  develop(city, b, 9);
  assert.equal(b.history.length, 1);
  develop(city, b, 300);
  assert.deepEqual(b.history.map(m => m.level), [0, 1, 2, 3, 4]);
  assert.equal(b.history.at(-1)?.change, 'Level retained');
  assert.equal(city.sites.get('root'), before);
  const snapshot = structuredClone(b);
  for (const n of [0, 40, 300, 999, NaN]) develop(city, b, n);
  assert.deepEqual(b, snapshot);
});

test('local expansion changes only the necessary cells and preserves the original plan', () => {
  const p = smallPlan();
  for (let i = 8 * 24; i < 9 * 24; i++) p.zone[i] = ZONES.indexOf('commercial');
  const original = structuredClone(p);
  const city = new Placement(p, styles);
  const b = start(city, request)!;
  const old = city.sites.get('root')!;
  develop(city, b, 120);
  const c = city.sites.get('root')!;
  assert.equal(c.door, old.door);
  assert.equal(c.design.id, 'hall1');
  assert.equal(c.extra.length, 7);
  assert.equal(city.zones.filter((z, i) => z !== p.zone[i]).length, 4);
  assert.deepEqual(p, original);
});

test('a new building tries another site when the first is blocked, with a shared address as last resort', () => {
  const p = smallPlan();
  p.open[5 * 24 + 7] = OPEN.park;
  p.plots.push({ ...p.plots[0]!, rect: { x: 15, y: 5, w: 3, h: 3 } });
  const city = new Placement(p, styles);
  assert.equal(city.place(request)?.rect.x, 15);
  const docs = { id: 'docs', folder: { path: 'docs', files: 1 }, level: 0 } as const;
  // The hall could not fit beside the park, but a one-cell fallback can.
  const compact = city.place(docs)!;
  assert.equal(compact.design.id, 'compact-ledger');
  assert.ok(!cells(compact.rect, p.cols).includes(5 * 24 + 7));
  const more = { id: 'manual', folder: { path: 'manual', files: 1 }, level: 0 } as const;
  assert.equal(city.place(more), city.sites.get('root'));
  assert.equal(city.shared.get('manual'), 'root');
  assert.equal(city.sites.size, 2);
});

test('file count preferences, content and named folders keep purpose and development separate', () => {
  for (const [files, width, depth] of [[1,2,2],[19,3,2],[20,3,3],[79,4,3],[80,4,4]] as const)
    assert.equal(sizePreference(files, { width, depth }), 0);
  assert.equal(folderKinds({ path: 'src/tests', files: 80, contents: 'data' })[0], 'Laboratory');
  assert.equal(folderKinds({ path: 'manual', files: 20, contents: 'doc' })[0], 'Library or archive');
  const draws = Array.from({ length: 10000 }, (_, i) => styleTarget(88, String(i), styles));
  for (const [style, share] of [['traditional', .6], ['contemporary', .3], ['accent', .1]] as const)
    assert.ok(Math.abs(draws.filter(d => d === style).length / draws.length - share) < .02);
});

test('the fictional city has reachable, disjoint sites and keeps protected land and earned upgrades', () => {
  const { city, buildings } = testCity();
  const p = city.plan, taken = new Set<number>();
  assert.ok(city.fallbacks.has('assets'));
  assert.ok(buildings.some(b => b.history.some(m => m.change === 'Larger sibling')));
  assert.ok(buildings.some(b => b.children.length));
  for (const [id, c] of city.sites) {
    assert.ok(city.distance[c.door]! >= 0);
    assert.ok(cells(frontage(c.rect, c.lot.front), p.cols).includes(c.door));
    for (const i of cells(c.rect, p.cols)) {
      assert.ok(!taken.has(i) && !p.road[i] && !p.rail[i], id);
      assert.ok(p.open[i] === OPEN.none || (c.lot.reservedFor === c.design.kind && p.open[i] === OPEN.reserved));
      taken.add(i);
    }
  }
  for (const [z, n] of city.used) assert.ok(n <= city.land.get(z)! * BUILT_SHARE[z][1]);
});
