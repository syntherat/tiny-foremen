import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import type { FolkSheet } from '../../shared/city/folk.ts';
import { vehicleModel, VEHICLES } from '../../shared/vehicles.ts';
import './carModels.ts';
import { MADE } from './made.ts';

// The people are drawn large on purpose. No vehicle may stand taller than any of them, the smallest child included.
const UP = 19.6, TILES = 3; //           client/city/vehicle.ts: pixels for a tile of height; tiles to a road unit
const UNIT = 29.5, SIZE = 0.84; //       client/city/{foreman,townspeople}.ts: a person's height in pixels, and a townsperson's share of it

test('no vehicle is taller than the people beside it', () => {
  const read = (f: string) => fs.readFileSync(new URL('../../client/' + f, import.meta.url), 'utf8');
  assert.ok(read('city/vehicle.ts').includes(`UP = ${UP}`) && read('city/foreman.ts').includes(`UNIT = ${UNIT}`) && read('city/townspeople.ts').includes(`SIZE = ${SIZE}`), 'the sizes above are the page\'s');
  const sheets = ['townspeople', 'porters'].map(n => JSON.parse(read(`public/art/cast/${n}.json`)) as FolkSheet);
  const smallest = Math.min(...sheets.flatMap(s => Object.values(s.first).map(i => (s.frames[i] as unknown as number[])[3]! * UNIT * SIZE / s.tall)));
  for (const { id, paints } of VEHICLES) {
    const tall = new THREE.Box3().setFromObject(MADE[vehicleModel(id, paints[0]!)]!()).getSize(new THREE.Vector3()).y * TILES * UP;
    assert.ok(tall < smallest, `${id}: ${tall.toFixed(1)} px beside somebody of ${smallest.toFixed(1)}`);
  }
});
