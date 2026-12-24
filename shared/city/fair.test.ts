// The festival ground: on free land beside a street, and there only while something is on.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bridged, crowded, small } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { viewOf } from '../../server/city/view.ts';
import { Terrain } from '../terrain.ts';
import { eventsOn } from './events.ts';
import { FAIR_ID, fairIn, viewAt, withFair } from './fair.ts';

for (const [name, town] of [['island city', bridged()], ['crowded city', crowded()], ['small town', small()]] as const) {
  const { plan, city } = rebuild(town), view = viewOf(plan, city, town), land = new Terrain(view.world, view.width, view.height), site = fairIn(view, land);

  test(`${name}: the festival ground is on free, dry land, and its door on a street beside it`, () => {
    if (!site) return; // no room: its events are on a square
    const { x, y, w, h } = site.rect, streets = new Set(view.streets.built);
    assert.equal(w * h, 48);
    for (const s of view.sites) assert.ok(s.rect.x >= x + w || s.rect.x + s.rect.w <= x || s.rect.y >= y + h || s.rect.y + s.rect.h <= y, s.name);
    for (let b = y; b < y + h; b++) for (let a = x; a < x + w; a++) { assert.ok(!streets.has(b * view.cols + a)); assert.ok(!land.isWater(a * 3 + 1, b * 3 + 1) && !land.isHill(a * 3 + 1, b * 3 + 1)); }
    const dx = site.door % view.cols, dy = Math.floor(site.door / view.cols);
    assert.ok(streets.has(site.door));
    assert.ok(site.front === 'S' ? dy === y + h : site.front === 'N' ? dy === y - 1 : site.front === 'E' ? dx === x + w : dx === x - 1);
  });

  test(`${name}: it is there on the day of an event and gone after it, and the city itself never changes`, () => {
    const sites = view.sites.length, fair = withFair(view, land), on = Array.from({ length: 365 }, (_, d) => eventsOn(fair, land.biome, new Date(2026, 0, 1 + d))).flat().find(e => e.site === FAIR_ID && !e.off);
    if (site) {
      assert.ok(on);
      assert.ok(viewAt(view, land, new Date(on.starts)).sites.some(s => s.id === FAIR_ID));
      assert.equal(viewAt(view, land, new Date(on.starts + 9e6)), viewAt(view, land, new Date(on.starts)), 'the same view as long as it is there');
      assert.equal(viewAt(view, land, new Date(on.starts - 5 * 36e5)), view);
    }
    assert.equal(view.sites.length, sites);
  });
}
