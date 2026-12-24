import assert from 'node:assert/strict';
import { test } from 'node:test';
import { airportOf, GRANDS, KINDS } from './airport.ts';
import { DropOff } from './dropOff.ts';

test('before every airport cars stop at the doors and drive on, and nobody hits anybody', () => {
  for (const kind of [...KINDS, ...GRANDS]) for (const level of [2, 4, 6] as const) {
    const d = new DropOff(airportOf(kind, 'garden'), level, 4711), came = new Set<number>(), stopped = new Set<number>(), stood = new Map<number, number>(), name = `${kind} ${level}`;
    for (let t = 0; t < 400; t += 0.05) {
      d.update(0.05, 9);
      for (const [i, a] of d.cars.entries()) {
        came.add(a.id); const p = d.pose(a), on = (q: typeof p, k: number) => ({ x: q.x + Math.sin(q.head) * k, y: q.y + Math.cos(q.head) * k });
        if (a.until !== undefined) stopped.add(a.id); else if (a.v < 0.01) { stood.set(a.id, (stood.get(a.id) ?? 0) + 0.05); assert.ok(stood.get(a.id)! < 30, `${name}: car ${a.id} is stuck`); }
        for (const b of d.cars.slice(i + 1)) if (d.seen(a) === 1 && d.seen(b) === 1) { const q = d.pose(b); for (const j of [-0.2, 0, 0.2]) for (const k of [-0.2, 0, 0.2]) { const e = on(p, j), f = on(q, k); assert.ok(Math.hypot(e.x - f.x, e.y - f.y) > 0.15, `${name}: cars ${a.id} and ${b.id} at ${t}`); } }
        if (a.v > 0.05) for (const w of d.walkers) if (w.zebra !== undefined) for (const j of [-0.2, 0, 0.2]) { const e = on(p, j), f = d.on(w); assert.ok(Math.hypot(e.x - f.x, e.y - f.y) > 0.15, `${name}: car ${a.id} and somebody on foot at ${t}`); }
      }
    }
    assert.ok(came.size > 8 && stopped.size > came.size / 3, `${name}: ${stopped.size} of ${came.size} stopped`);
  }
});
