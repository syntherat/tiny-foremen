import assert from 'node:assert/strict';
import test from 'node:test';
import { crossingStudy } from './crossingStudy.ts';
import { drawnTrack } from '../../shared/city/drawnTrack.ts';
import { cells } from '../../shared/city/siteFit.ts';
import { bridged, busy, small } from './fixtures.ts';

test('every road cell on the railway belongs to exactly one crossing', () => {
  const { plan, meetings } = crossingStudy(small());
  const cells = meetings.flatMap(m => m.cells);
  assert.equal(new Set(cells).size, cells.length);
  const covered = new Set(cells);
  plan.road.forEach((r, i) => { if (r && plan.rail[i]) assert.ok(covered.has(i)); });
  for (const m of meetings) if (m.kind === 'crosses') assert.ok(m.angle > 22 && m.angle <= 90 && m.tracks > 0);
});

const bridgedTown = crossingStudy(bridged()), busyTown = crossingStudy(busy());

test('the kept road bridge stands clear of the railway', () => {
  const { plan, crossings } = bridgedTown, [b] = plan.bridges;
  assert.ok(!crossings.some(c => c.verdict === 'together' && c.meeting.kind !== 'runs along'));
  const track = drawnTrack(plan);
  plan.rail.forEach((r, i) => { if (r) track.add(i); });
  for (let y = b!.to.y; y <= b!.from.y; y++) {
    assert.ok(plan.road[y * plan.cols + b!.from.x]);
    for (const i of track) assert.ok(Math.hypot(i % plan.cols - b!.from.x, Math.floor(i / plan.cols) - y) > 2);
  }
});

test('only buildings under the drawn track move, and nothing new opens onto it', () => {
  for (const { plan, carried } of [bridgedTown, busyTown]) {
    const track = drawnTrack(plan), { city, moved } = carried;
    assert.ok(moved.every(m => m.to));
    for (const { from, to } of moved) {
      assert.ok(cells(from.rect, plan.cols).some(i => track.has(i)));
      assert.equal(to!.design, from.design);
      assert.deepEqual([to!.rect.w * to!.rect.h, city.noDoors.has(to!.door)], [from.rect.w * from.rect.h, false]);
    }
    for (const s of city.sites.values()) for (const i of cells(s.rect, plan.cols)) assert.ok(!track.has(i) && !plan.rail[i] && !plan.road[i]);
  }
  assert.ok(busyTown.carried.moved.length, 'one had to');
  // A building or two beside Heath's Central keep the doors they had on a crossing. None got a new one there.
  const { city, moved } = busyTown.carried, on = [...city.sites].filter(([, s]) => city.noDoors.has(s.door)).map(([id]) => id);
  assert.ok(on.length <= 2 && !moved.some(m => on.includes(m.id)), on.join());
});

test('each crossing gets the approved treatment', () => {
  for (const { plan, crossings } of [bridgedTown, busyTown]) for (const { meeting: m, verdict, signals, clearStop } of crossings) {
    const level = verdict.includes('barriers');
    if (verdict === 'together') { assert.equal(m.kind, 'runs along'); continue; } // a lane beside the track: laid apart later (railway/relay.ts)
    if (m.kind === 'only touches') assert.equal(verdict, 'fence');
    else if (m.road < 3 || m.tracks < 3) assert.equal(verdict, 'barriers');
    else assert.equal(verdict, m.ramps ? 'bridge' : 'full barriers');
    assert.equal(signals, level && m.junction <= 1);
    assert.equal(clearStop, level && m.platform);
    if (verdict === 'bridge') for (const i of m.over) assert.ok(plan.road[i]);
  }
  const sets = new Map<number, number>();
  for (const c of bridgedTown.crossings) sets.set(c.set, (sets.get(c.set) ?? 0) + 1);
  assert.ok([...sets.values()].some(n => n > 1), 'close crossings share barriers');
});
