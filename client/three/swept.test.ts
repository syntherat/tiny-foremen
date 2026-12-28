import assert from 'node:assert/strict';
import test from 'node:test';
import type * as THREE from 'three';
import { Ploughs } from '../../shared/city/ploughs.ts';
import type { Car, Pose } from '../../shared/city/traffic.ts';
import { Swept } from './swept.ts';

test('a plough clears a strip as wide as its blade with a bank beside it, and salt melts the rest of the street later', () => {
  const swept = new Swept(12, 12), marks = new Map<number, number>(), car = { path: { cell: 5 * 12 + 3 }, long: 0, away: 0 } as unknown as Car;
  const ploughs = { all: [car], marks } as unknown as Ploughs, renderer = { copyTextureToTexture() {} } as unknown as THREE.WebGLRenderer;
  const { data, width } = swept.map.image as { data: Uint8Array; width: number }, fine = width / 12, at = (x: number, y: number, k = 0) => data[(Math.floor(y * fine) * width + Math.floor(x * fine)) * 2 + k]!;
  let x = 3.1; const pose = () => ({ at: { x: x * 3, y: 5.6 * 3 }, way: { x: 1, y: 0 } }) as Pose;
  for (; x < 3.9; x += 0.05) { marks.set(car.path.cell, 0.04); swept.update(renderer, ploughs, pose, 0.6, 1 / 60); }
  assert.ok(at(3.5, 5.6) < 20, 'clear behind the blade');
  assert.equal(at(3.5, 5.2), 255, 'the other lane is as it was');
  assert.ok(at(3.5, 5.8, 1) > 100 && at(3.5, 5.2, 1) === 0, 'a bank on the right');
  (ploughs as unknown as { all: Car[] }).all = [];
  for (let i = 0; i < 60 * 30; i++) swept.update(renderer, ploughs, pose, 0.6, 1 / 60);
  assert.ok(at(3.5, 5.45) < 60, 'melted in the middle');
  assert.ok(at(3.02, 5.45) > at(3.5, 5.45) + 30, 'and softly into the next street');
  marks.clear(); for (let i = 0; i < 40; i++) swept.update(renderer, ploughs, pose, 0.6, 1 / 60);
  assert.ok(data.every((n, i) => n === (i % 2 ? 0 : 255)), 'as untouched once it has snowed enough');
});
