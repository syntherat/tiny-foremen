import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alongFence, allOver, builderAt, cage, digging, heapsOf, lift, pouring, type Machine } from './siteWork.ts';

const PLOTS = [[1, 1], [2, 1], [1, 2], [2, 2], [3, 2], [3, 3], [4, 3], [4, 4], [6, 6], [10, 9]] as const, LUCKS = [0.1, 0.52, 0.93];
const apart = (a: Machine, b: Machine) => Math.hypot(a.x - b.x, a.z - b.z);

test('machines stay on their plot, clear of each other, and never jump', () => {
  for (const [w, d] of PLOTS) for (const luck of LUCKS) for (const rolls of [false, true]) {
    let was: Machine[] | undefined;
    for (let t = 0; t < 170; t += 0.1) {
      const now = digging(w, d, t, luck, { rolls }), say = `${w}x${d} at ${t.toFixed(1)}`;
      for (const [i, m] of now.entries()) {
        assert.ok(Math.abs(m.x) <= w / 2 - 0.34 && Math.abs(m.z) <= d / 2 - 0.34, `${say}: ${m.kind} is off the plot (${m.x}, ${m.z})`);
        for (const o of now.slice(i + 1)) assert.ok(Math.abs(m.x - o.x) >= 0.4 || Math.abs(m.z - o.z) > 0.7, `${say}: ${m.kind} in ${o.kind}`);
        if (was) { assert.ok(apart(m, was[i]!) < 0.06, `${say}: ${m.kind} jumps`); if (m.arm !== undefined) assert.ok(Math.abs(m.arm - was[i]!.arm!) < 0.75, `${say}: its arm jumps`); }
      }
      was = now;
    }
  }
});

test('a big plot has more of them, the smallest just an excavator', () => {
  assert.deepEqual(digging(1, 1, 5, 0.3).map(m => m.kind), ['excavator']);
  assert.deepEqual(digging(3, 3, 5, 0.3).map(m => m.kind), ['excavator', 'tipper', 'bulldozer']);
  assert.equal(digging(10, 9, 5, 0.3).length, 12);
  assert.equal(heapsOf(10, 9).length, 4);
});

test('the pump stands beside the footing, where a lorry has room', () => {
  const base = { x0: -1.2, z0: -1.2, x1: 1.2, z1: 1.1 }, now = pouring(3, 3, base, 4);
  assert.deepEqual(now.map(m => m.kind), ['pump', 'mixer']);
  for (const m of now) assert.ok(m.z > base.z1 && m.z < 1.5);
  assert.deepEqual(pouring(3, 3, { x0: -1.4, z0: -1.4, x1: 1.4, z1: 1.4 }, 4), []);
});

test('builders walk from place to place without a jump, and work there', () => {
  for (const places of [alongFence(3, 4), allOver({ x0: -1, z0: -1, x1: 1, z1: 1 }), [{ x: 0, z: 0 }]]) for (let i = 0; i < 4; i++) {
    let was = builderAt(places, i, 4, 0, 0.4), worked = 0;
    for (let t = 0.1; t < 200; t += 0.1) {
      const now = builderAt(places, i, 4, t, 0.4);
      assert.ok(Math.hypot(now.x - was.x, now.z - was.z) < 0.1, `builder ${i} jumps at ${t}`);
      if (now.does !== 'stand') worked++;
      was = now;
    }
    assert.ok(worked > 600);
  }
});

test('the crane carries a load over and comes back empty', () => {
  let was = lift(0, 0.2);
  for (let t = 0.1; t < 80; t += 0.1) {
    const now = lift(t, 0.2);
    assert.ok(Math.abs(now.round - was.round) < 0.05 && Math.abs(now.down - was.down) < 0.12, `jumps at ${t}`);
    if (now.round > 0.02 && now.round < 0.98) assert.ok(now.down < 0.1);
    was = now;
  }
  for (let t = 0; t < 50; t += 0.5) assert.ok(cage(t) >= 0 && cage(t) <= 1);
});
