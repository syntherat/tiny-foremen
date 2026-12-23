import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bridged, crowded, developed } from '../../scripts/migration/fixtures.ts';
import { layBays, SPACES, stretches, type Bay } from '../../shared/city/bays.ts';
import { sceneryOf } from '../../shared/city/scenery.ts';
import { Walking } from '../../shared/city/walking.ts';
import type { Dir } from '../../shared/masterPlan.ts';
import type { Street } from '../../shared/modernRoads.ts';
import { terrainOf } from '../../shared/terrain.ts';
import { withBays } from './bays.ts';
import { checkCity } from './rebuild/check.ts';
import { rebuild } from './rebuild/rebuild.ts';
import { viewOf } from './view.ts';

const none = () => false;
// A paved street of this many cells with nothing on it, along x or along y.
const street = (n: number, alongX: boolean, level = 1): Street[] => Array.from({ length: n }, (_, i): Street => ({
  cx: alongX ? 5 + i : 5, cy: alongX ? 5 : 5 + i, links: new Set<Dir>(alongX ? ['E', 'W'] : ['N', 'S']), level, surface: 'asphalt', wet: false, piece: { id: 'roads-road-straight', turn: alongX ? 0 : 1 }, props: [],
} as unknown as Street));
const bay = (cell: number, side: Dir, use: Bay['use'] = 'parking'): Bay => ({ cell, side, use, for: [] });

test('a row of bays has a cell before and after it on all four sides, and what stands there is on its side', () => {
  for (const [side, alongX, turn, order] of [['N', true, 0, 1], ['S', true, 2, -1], ['W', false, 1, -1], ['E', false, 3, 1]] as const) {
    const cols = 40, s = street(5, alongX, 3), at = (i: number) => alongX ? 5 * cols + 5 + i : (5 + i) * cols + 5;
    layBays([bay(at(2), side)], s, cols, none);
    assert.deepEqual((order > 0 ? s : s.toReversed()).map(q => q.piece.id), ['roads-road-straight', 'made-bay-before', 'made-bay-3-park', 'made-bay-after', 'roads-road-straight'], side);
    for (const q of s.slice(1, 4)) assert.equal(q.piece.turn, turn, side);
    const { cx, cy, props } = s[2]!;
    assert.ok(props.length >= 4, side);
    for (const p of props) assert.ok({ N: -1, S: 1, W: -1, E: 1 }[side] * (alongX ? p.y / 3 - cy - 0.5 : p.x / 3 - cx - 0.5) > 0.3, side + ' ' + p.id);
  }
});

test('a bay needs a straight paved street, clear of rails, gravel, slopes and its own ends', () => {
  const cols = 40, first = 5 * cols + 5;
  assert.equal(stretches(street(2, true), cols, none).length, 0);
  assert.deepEqual(stretches(street(5, true), cols, i => i === first + 1).map(s => s.cells.length), [3]);
  assert.equal(stretches(street(5, true).map(s => ({ ...s, surface: 'gravel' as const })), cols, none).length, 0);
  for (const b of [bay(first, 'N'), bay(first + 2, 'E'), bay(99, 'N')]) {
    const s = street(5, true);
    layBays([b], s, cols, none);
    assert.ok(s.every(q => q.piece.id === 'roads-road-straight' && !q.props.length), 'a bay that no longer fits is not drawn');
  }
});

for (const [name, town] of [['a mid-sized', developed()], ['a full', crowded()], ['an island', bridged()]] as const) test(name + ' city: bays keep every rule, and nothing else changes', () => {
  const { plan, city } = rebuild(town), saved = structuredClone(city), now = withBays(plan, city, town), { bays, ...rest } = now;
  assert.deepEqual(city, saved, 'the city given is not changed');
  assert.deepEqual(rest, city);
  checkCity(plan, now, { folders: new Set(town.buildings.map(b => b.folder)), edits: town.work?.folders ?? {} });
  assert.deepEqual(withBays(plan, now, town), now, 'done again, it is the same');
  if (name !== 'an island') assert.ok(bays!.length > 0);

  const before = viewOf(plan, city, town), view = viewOf(plan, now, town), plain = sceneryOf(before, terrainOf(before)), scenery = sceneryOf(view, terrainOf(view)), blocked = new Set([...plain.railCells, ...plain.flyovers.flatMap(f => f.cells)]);
  assert.equal(scenery.streets.filter(s => /^made-bay-\d/.test(s.piece.id)).length, bays!.length, 'every bay is drawn');
  assert.equal(new Set(bays!.map(b => b.cell)).size, bays!.length, 'never two at one place');
  const doors = new Map(view.sites.map(s => [s.id, s.door])), rows = stretches(plain.streets, view.cols, i => blocked.has(i));
  for (const b of bays!) {
    const row = rows.find(r => r.cells.slice(1, -1).includes(b.cell));
    assert.ok(row && row.sides.includes(b.side), 'inside a straight stretch');
    assert.ok(bays!.every(o => !row.cells.includes(o.cell) || o.side === b.side), 'one side of a street only');
    assert.ok(b.for.length <= SPACES[b.use]);
    for (const id of b.for) { // near enough to walk, but a loading bay stands along its first building's own side, wherever the door is
      const far = new Map([[doors.get(id)!, 0]]);
      for (const [i, n] of far) if (n < 5) for (const j of plain.ways.get(i) ?? []) if (!far.has(j)) far.set(j, n + 1);
      assert.ok(b.use === 'loading' && b.for[0] === id || far.has(b.cell), id);
    }
  }
  for (const s of scenery.streets) for (const p of s.props) if (p.id.startsWith('roads-light')) assert.ok(!bays!.some(b => b.cell === s.cy * view.cols + s.cx && ({ N: s.cy + 0.5 - p.y / 3, S: p.y / 3 - s.cy - 0.5, W: s.cx + 0.5 - p.x / 3, E: p.x / 3 - s.cx - 0.5 })[b.side] > 0), 'no lamp in a bay');

  // Nobody walks through the parked cars.
  const walking = new Walking(view, scenery), all = view.sites.filter(s => s.use !== 'support'), side = new Map(bays!.map(b => [b.cell, b.side]));
  for (const s of all) for (const leg of walking.route(walking.door(all[0]!), walking.door(s)) ?? []) if ('line' in leg) for (const p of leg.line) {
    const cx = Math.floor(p.x / 3), cy = Math.floor(p.y / 3), d = side.get(cy * view.cols + cx), u = p.x / 3 - cx - 0.5, v = p.y / 3 - cy - 0.5;
    if (!d) continue;
    const [out, along] = { N: [-v, u], S: [v, u], W: [-u, v], E: [u, v] }[d] as [number, number];
    assert.ok(out < 0.24 || out > 0.485 || Math.abs(along) > 0.44, `${s.id} walks through a bay`);
  }
});
