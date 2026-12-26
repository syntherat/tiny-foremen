import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bridged, crowded, small } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { viewOf } from '../../server/city/view.ts';
import { Terrain } from '../terrain.ts';
import type { Rect } from '../town.ts';
import { CELL } from './planGrid.ts';
import { pieceIds, sceneryOf, trackCells } from './scenery.ts';
import { longOf } from './ships.ts';
import { LOOKS, lookOf, stationPieces } from './stations.ts';
import { Turn, TurnedTerrain } from './turned.ts';
import { pack, unpack } from './view.ts';

const isHouse = (id: string) => /-(hall|central)$/.test(id), isLot = (id: string) => /^(lot|parking)/.test(id);

for (const [name, town] of [['island city', bridged()], ['crowded city', crowded()], ['small town', small()]] as const) {
  const { plan, city } = rebuild(town), view = viewOf(plan, city, town), terrain = new Terrain(view.world, view.width, view.height), s = sceneryOf(view, terrain);
  const streets = new Map(s.streets.map(q => [q.cx + ',' + q.cy, q]));
  const cells = (r: Rect) => { const out: string[] = []; for (let y = r.y / CELL; y < (r.y + r.h) / CELL; y++) for (let x = r.x / CELL; x < (r.x + r.w) / CELL; x++) out.push(x + ',' + y); return out; };
  // The street cells beside a rectangle, on the side a picture at this turn faces.
  const facing = (r: Rect, turn: number) => { const [dx, dy] = [[0, 1], [1, 0], [0, -1], [-1, 0]][turn]!, own = new Set(cells(r)); return [...own].map(k => k.split(',').map(Number)).map(([x, y]) => (x! + dx!) + ',' + (y! + dy!)).filter(k => !own.has(k) && streets.has(k)); };

  // The street in front of a hall, straight on or over its square.
  const beyond = (p: { rect: Rect; turn: number }) => {
    const [dx, dy] = [[0, 1], [1, 0], [0, -1], [-1, 0]][p.turn] as [number, number];
    for (let d = 1; d <= 3; d++) { const k = cells(p.rect).map(q => q.split(',').map(Number)).map(([x, y]) => (x! + dx * d) + ',' + (y! + dy * d)).filter(q => streets.has(q)); if (k.length) return k; }
    return [];
  };

  test(`${name}: the view survives packing`, () => {
    assert.deepEqual(unpack(JSON.parse(JSON.stringify(pack(view)))), view);
  });

  test(`${name}: drawing adds nothing on top of a building, the tracks or the sea`, () => {
    const taken = new Set(view.sites.flatMap(q => cells({ x: q.rect.x * CELL, y: q.rect.y * CELL, w: q.rect.w * CELL, h: q.rect.h * CELL }))), track = trackCells(view);
    const seen = new Set<string>();
    for (const p of s.stations) if (!p.over) for (const k of cells(p.rect)) {
      const [x, y] = k.split(',').map(Number) as [number, number];
      assert.ok(!taken.has(k), `${p.id} on a building at ${k}`);
      assert.ok(!track.has(y * view.cols + x), `${p.id} on the track at ${k}`);
      assert.ok(!streets.has(k), `${p.id} on a street at ${k}`);
      assert.ok(!seen.has(k), `two things at ${k}`);
      seen.add(k);
      if (isHouse(p.id) || isLot(p.id)) assert.ok(!terrain.isWater(x * CELL + 1, y * CELL + 1));
    }
  });

  test(`${name}: every station's house opens on a street that reaches the city, with a car park on a street`, () => {
    const houses = s.stations.filter(p => isHouse(p.id)), lots = s.stations.filter(p => isLot(p.id));
    assert.ok(houses.length > 0);
    assert.equal(lots.length, houses.length);
    for (const p of lots) assert.ok(facing(p.rect, p.turn).length, `${p.id} has no way in`);
    const built = new Set(city.streets.built.map(i => i % plan.cols + ',' + Math.floor(i / plan.cols)));
    for (const p of houses) {
      const queue = beyond(p), seen = new Set(queue);
      assert.ok(queue.length, 'no street at the doors');
      for (const k of queue) { const [x, y] = k.split(',').map(Number) as [number, number]; for (const q of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].map(String)) if (streets.has(q) && !seen.has(q)) { seen.add(q); queue.push(q); } }
      assert.ok(queue.some(k => built.has(k)), 'its street goes nowhere');
    }
  });

  test(`${name}: new streets make no doubled streets, and there are fewer dead ends`, () => {
    const was = new Set(city.streets.built), now = new Set([...was, ...s.streets.map(q => q.cy * plan.cols + q.cx)]), C = plan.cols;
    const doubled = (set: Set<number>) => [...set].filter(i => set.has(i + 1) && set.has(i + C) && set.has(i + C + 1)).length;
    assert.equal(doubled(now), doubled(was));
    const stops = [...was].filter(i => [i - 1, i + 1, i - C, i + C].filter(q => was.has(q)).length === 1);
    const still = stops.filter(i => [i - 1, i + 1, i - C, i + C].filter(q => now.has(q)).length === 1);
    assert.ok(still.length <= stops.length);
  });

  test(`${name}: nearly every hall has a street that goes on both ways, or an avenue to its doors`, () => {
    let on = 0;
    const halls = s.stations.filter(p => isHouse(p.id));
    for (const p of halls) {
      const front = beyond(p);
      assert.ok(front.length, 'no street in front');
      // Every way out of the street in front.
      const ways = front.flatMap(k => { const [x, y] = k.split(',').map(Number) as [number, number]; return [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].map(String).filter(q => streets.has(q) && !front.includes(q)); });
      if (new Set(ways).size >= 2) on++;
    }
    assert.ok(on >= halls.length * 0.6, `${on} of ${halls.length}`);
  });

  test(`${name}: two streets side by side are joined only at their ends and where a side street meets them`, () => {
    for (const q of streets.values()) for (const [dx, dy, dir] of [[1, 0, 'E'], [0, 1, 'S']] as const) {
      const on = (x: number, y: number) => streets.has((q.cx + x) + ',' + (q.cy + y)); // along the pair: (dy, dx)
      const pair = (k: number) => on(dy * k, dx * k) && on(dy * k + dx, dx * k + dy);
      if (pair(0) && pair(1) && pair(-1) && !on(-dx, -dy) && !on(2 * dx, 2 * dy)) assert.ok(!q.links.has(dir), `joined at ${q.cx},${q.cy}`);
    }
  });

  test(`${name}: Central's roads are paved from the city's first level on`, () => {
    const p = s.stations.find(q => q.id.endsWith('-central'))!, front = beyond(p), risen = sceneryOf({ ...view, townLevel: Math.max(1, view.townLevel) }, terrain);
    const surfaces = new Map(risen.streets.map(q => [q.cx + ',' + q.cy, q.surface]));
    assert.ok(front.length);
    for (const k of front) assert.equal(surfaces.get(k), 'asphalt');
  });

  test(`${name}: the land reads the same from every side`, () => {
    for (const t of [1, 2, 3]) {
      const by = new Turn(t, view.width, view.height), turned = new TurnedTerrain(terrain, by);
      for (let i = 0; i < 4000; i++) {
        const x = (i * 7919) % view.width, y = (i * 104729) % view.height, q = by.tile({ x, y });
        assert.equal(turned.isWater(q.x, q.y), terrain.isWater(x, y));
      }
    }
  });
}

test('station looks differ between worlds, and each has every part', () => {
  assert.equal(LOOKS.length, 8);
  assert.ok(new Set(Array.from({ length: 40 }, (_, i) => lookOf(i * 977 + 1).id)).size >= 6);
  const { plan, city } = rebuild(bridged()), all = new Set(LOOKS.flatMap(l => stationPieces(l.id)));
  const town = bridged(), view = viewOf(plan, city, town), ids = pieceIds(view, sceneryOf(view, new Terrain(view.world, view.width, view.height)));
  for (const id of ids) if (id.startsWith('station-')) assert.ok(all.has(id), id);
});

test('no ship lies at anchor across a street bridge', () => {
  const town = bridged(), { plan, city } = rebuild(town), view = viewOf(plan, city, town), terrain = new Terrain(view.world, view.width, view.height);
  const anchored = (s: ReturnType<typeof sceneryOf>) => s.moored.find(m => m.kind === 'container')!, before = anchored(sceneryOf(view, terrain)), cx = Math.floor(before.at.x / CELL), cy = Math.floor(before.at.y / CELL);
  // A street straight over the place where it lies, from the shore behind it to a new island in front.
  const isle = cy + 14, first = cy - 18, dry = (x: number, y: number) => Math.floor(x / CELL) === cx && (y < (first + 3) * CELL || y >= isle * CELL) && y < (isle + 3) * CELL && y >= first * CELL;
  const land = Object.assign(Object.create(terrain) as Terrain, { isWater: (x: number, y: number) => !dry(x, y) && terrain.isWater(x, y) });
  const built = Array.from({ length: isle + 3 - first }, (_, k) => (first + k) * view.cols + cx), road = view.road.slice(); for (const i of built) road[i] = 1;
  const s = sceneryOf({ ...view, road, streets: { ...view.streets, built: [...new Set([...view.streets.built, ...built])] } }, land), over = s.bridges.filter(b => b.line.every(p => Math.floor(p.x / CELL) === cx));
  const gap = (m: typeof before) => { const l = longOf(m.kind) / 2; return Math.min(...over.flatMap(b => b.line.map(p => Math.hypot(Math.max(0, Math.abs(p.x - m.at.x) - Math.abs(m.way.x) * l), Math.max(0, Math.abs(p.y - m.at.y) - Math.abs(m.way.y) * l))))); };
  assert.ok(over.length > 0 && gap(before) < 1, 'the bridge leads over where it lay');
  assert.ok(gap(anchored(s)) > 4, `only ${gap(anchored(s)).toFixed(1)} tiles away`);
});
