import assert from 'node:assert/strict';
import { test } from 'node:test';
import { slide } from '../../server/city/railway/slide.ts';
import { SHARP, sharpest, smoothed } from './smoothTrack.ts';

const line = (long: number) => Array.from({ length: long * 10 + 1 }, (_, i) => ({ x: i / 10, y: 5 }));

test('a spike in a track becomes a gentle bend, and the rest stays as it was', () => {
  const track = line(30).map((p, i) => i === 150 ? { x: 14.2, y: 5.7 } : i === 149 || i === 151 ? { x: p.x, y: 5.3 } : p), out = smoothed(track);
  assert.ok(sharpest(track) > 90 && sharpest(out) <= SHARP, `${sharpest(out)}`);
  assert.deepEqual([out.length, out[0], out.at(-1), out.slice(0, 60), out.slice(-60)], [track.length, track[0], track.at(-1), track.slice(0, 60), track.slice(-60)]);
});

test('a track with nothing wrong is left alone', () => {
  const arc = Array.from({ length: 60 }, (_, i) => ({ x: Math.cos(i / 48) * 4.8, y: Math.sin(i / 48) * 4.8 }));
  assert.equal(smoothed(arc), arc);
});

// What made the spikes: something right beside a stretch that must stay where it is.
test('a track that slides clear of what is beside a platform or a crossing never turns on the spot', () => {
  let slid = 0;
  for (let x = 16; x < 26; x += 0.5) for (const y of [3.6, 4, 4.4, 5]) for (const tracks of [1, 2] as const) {
    const [out] = slide([{ curve: line(40), tracks }], [{ x, y, w: 1, h: 1 }, { x: x + 1, y: y > 4 ? 3.7 : 5.3, w: 1, h: 1 }], [{ x: 17, y: 5.5, w: 3, h: 2 }], [5 * 50 + 23], 50);
    if (out!.curve.some(p => Math.abs(p.y - 5) > 0.05)) slid++;
    assert.ok(sharpest(out!.curve) <= SHARP, `${sharpest(out!.curve).toFixed(0)} degrees with a plot at ${x}, ${y}`);
  }
  assert.ok(slid > 25, `${slid}`);
});
