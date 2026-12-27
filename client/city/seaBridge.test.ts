import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bedOf, sideways, STEP, type BridgeKind, type SeaBridge } from '../../shared/city/seaBridges.ts';
import type { Point } from '../../shared/town.ts';
import { built, type Spot } from './seaBridge.ts';

const KINDS: BridgeKind[] = ['timber', 'truss', 'arch', 'viaduct', 'cables'];
const straight = (n: number): Point[] => Array.from({ length: n + 1 }, (_, i) => ({ x: i * STEP, y: 10 }));
// Two lines over one bridge that part just off the shore: what goes on alone is on the land after a few tiles.
function parting(kind: BridgeKind, form: 0 | 1): SeaBridge[] {
  const half = 1.06 + bedOf(true), wide = straight(80), arm = (way: number) => Array.from({ length: 20 }, (_, i) => ({ x: 38.5 + i * STEP, y: 10 + way * (1.06 - Math.max(0, i - 3) * 0.16) }));
  const arms = [arm(1), arm(-1)].map(line => ({ line, half: bedOf(true), arm: true as const })), whole = { line: wide, half };
  return [
    { line: wide, long: 37, tracks: [{ off: -1.06, double: true }, { off: 1.06, double: true }], half, kind, form, paint: 0, open: [false, true], mates: arms, body: [0, 32] },
    ...arms.map((a, i): SeaBridge => ({ line: a.line, long: 6, tracks: [{ off: 0, double: true }], half: a.half, kind, form, paint: 0, open: [true, false], mates: [whole, arms[1 - i]!] })),
  ];
}
const alone = (kind: BridgeKind, form: 0 | 1): SeaBridge => ({ line: straight(140), long: 67, tracks: [{ off: 0, double: true }], half: bedOf(true), kind, form, paint: 0 });

// How far a place is beside a line's middle, within its length.
function beside(line: Point[], [x, y]: Spot): number {
  let best = Infinity;
  line.forEach((p, i) => { const d = sideways(line, i), dx = x - p.x, dy = y - p.y; if (Math.abs(dx * d.y - dy * d.x) <= STEP / 2) best = Math.min(best, Math.abs(dx * d.x + dy * d.y)); });
  return best;
}

test('nothing stands in the way of a train, on any kind of bridge, also where two lines part by the shore', () => {
  for (const kind of KINDS) for (const form of [0, 1] as const) {
    const group = parting(kind, form), beds = [...group, alone(kind, form)].flatMap(b => b.tracks.map(t => ({ b, line: b.line.map((p, i) => { const d = sideways(b.line, i); return { x: p.x + d.x * t.off, y: p.y + d.y * t.off }; }) })));
    for (const b of [...group, alone(kind, form)]) {
      const { bars, faces } = built(b), lines = beds.filter(o => (group.includes(b) ? group.includes(o.b) : o.b.line.length === b.line.length)).map(o => o.line);
      for (const f of faces) if (f.layer === 0) assert.ok(f.dots.every(d => d[2] <= 0.001), `${kind} ${form}: what is under the deck stays under it`);
      for (const { a, b: z } of bars) for (let k = 0; k <= 8; k++) {
        const p = a.map((v, i) => v + (z[i]! - v) * k / 8) as Spot;
        if (p[2] > 0.04 && p[2] < 1) assert.ok(lines.every(l => beside(l, p) > 0.9), `${kind} ${form}: a bar across the track at ${p.map(v => v.toFixed(1))}`);
      }
    }
  }
});

test('the track runs from end to end, with lamps beside it', () => {
  for (const kind of KINDS) {
    const { faces, lamps } = built(alone(kind, 0)), rails = faces.filter(f => f.track && f.colour === 0xeef1f4), seen = rails.flatMap(f => f.dots.map(d => d[0]));
    assert.ok(Math.min(...seen) < 0.01 && Math.max(...seen) > 69.99, kind);
    assert.ok(lamps.length > 4, kind);
  }
});
