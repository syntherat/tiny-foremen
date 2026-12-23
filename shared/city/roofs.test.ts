import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { noise } from '../noise.ts';
import { HALF, packRoof, roofOf, unpackRoof } from './roofs.ts';

test('a roof is packed and comes back the same', () => {
  const w = 211, h = 97, on = Uint8Array.from({ length: w * h }, (_, i) => Number(noise(Math.floor(i % w / 9), Math.floor(i / w / 5), 3) < 0.5)), roof = { x: 300, y: 4, w, h, on };
  assert.deepEqual(unpackRoof(packRoof(roof)), roof);
  const full = { x: 0, y: 0, w: 20, h: 20, on: new Uint8Array(400).fill(1) };
  assert.deepEqual(unpackRoof(packRoof(full)), full);
});

test('only what is white in the picture counts, and nothing if that is a speck', () => {
  const width = 80, data = new Uint8ClampedArray(width * 60 * 4), white = (x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.fill(255, (y * width + x) * 4, (y * width + x) * 4 + 4); };
  white(2, 2, 6, 6);
  assert.equal(roofOf(data, width, 60), undefined);
  white(20, 10, 60, 30);
  white(4, 40, 70, 44); // a ledge, two small pixels high
  const roof = roofOf(data, width, 60)!;
  assert.deepEqual([roof.x, roof.y, roof.w, roof.h], [10, 5, 20, 10]);
  assert.equal(roof.on.reduce((a, b) => a + b, 0), 20 * 10 - 4, 'all but its four corners');
});

test('the buildings have theirs, inside their pictures', () => {
  const art = new URL('../../client/public/art/city/', import.meta.url), read = (f: string) => JSON.parse(fs.readFileSync(new URL(f, art), 'utf8'));
  const roofs = read('roofs.json') as Record<string, string>, manifest = read('manifest.json') as Record<string, { width: number; height: number }>;
  // The pieces of the older town, in gardens and yards, have their pictures' sizes elsewhere.
  const kits = new Map(['made', 'suburban', 'industrial'].map(k => [k, JSON.parse(fs.readFileSync(new URL(`../kenney/${k}/origins.json`, art), 'utf8')) as typeof manifest]));
  for (const [id, text] of Object.entries(roofs)) {
    const r = unpackRoof(text), p = manifest[id] ?? kits.get(id.slice(0, id.indexOf('-')))?.[id];
    assert.ok(p && (r.x + r.w) * HALF <= p.width && (r.y + r.h) * HALF <= p.height, id);
  }
  for (const id of Object.keys(manifest)) if (/^(tower|flats|warehouse|hospital|fire|police|hotel|school)[^/]*-\d$/.test(id)) assert.ok(roofs[id], id);
  for (const id of ['made-fountain', 'made-playground', 'suburban-planter', 'suburban-tree-large']) for (const turn of ['', '-t1', '-t2', '-t3']) assert.ok(roofs[id + turn], id + turn);
});
