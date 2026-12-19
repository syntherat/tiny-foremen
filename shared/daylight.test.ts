import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lightAt, mixColor } from './daylight.ts';

const at = (h: number, m = 0) => new Date(2026, 11, 19, h, m);

test('noon is plain day: white tint, no window glow', () => {
  assert.deepEqual(lightAt(at(12)), { phase: 'day', tint: 0xffffff, glow: 0 });
});

test('midnight and 3am are full night', () => {
  for (const h of [0, 3, 23]) {
    const light = lightAt(at(h));
    assert.equal(light.phase, 'night');
    assert.equal(light.tint, 0x4a5590);
    assert.equal(light.glow, 1);
  }
});

test('dawn and dusk sit between, and change smoothly', () => {
  assert.equal(lightAt(at(6, 30)).phase, 'dawn');
  assert.equal(lightAt(at(6, 30)).glow, 0.5);
  assert.equal(lightAt(at(19)).phase, 'dusk');
  const a = lightAt(at(19, 30)).glow, b = lightAt(at(19, 45)).glow;
  assert.ok(a > 0.5 && b > a && b < 1);
});

test('fixed modes ignore the clock', () => {
  assert.equal(lightAt(at(12), 'night').phase, 'night');
  assert.equal(lightAt(at(2), 'day').tint, 0xffffff);
});

test('mixColor goes channel by channel', () => {
  assert.equal(mixColor(0x000000, 0xffffff, 0.5), 0x808080);
  assert.equal(mixColor(0xff0000, 0x0000ff, 0), 0xff0000);
  assert.equal(mixColor(0xff0000, 0x0000ff, 1), 0x0000ff);
});
