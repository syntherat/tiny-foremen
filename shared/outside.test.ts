import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildModernTown } from '../server/town/planned.ts';
import { BEYOND, crossingsOf, deckTiles, design } from './modernBridges.ts';
import { edgeOf, truckRoute } from './outside.ts';
import { terrainOf } from './terrain.ts';

const FILES = ['README.md', 'src/a.ts', 'src/b.ts', 'docs/x.md', 'data/y.json', 'tests/t.test.ts'];
const PROJECTS = ['/p/demo', '/p/land', '/a/app', '/b/app', '/x/y', '/work/tiny'];

test('a truck drives from the depot, along the streets and the outside road, off the map', () => {
  for (const project of PROJECTS) {
    const town = buildModernTown(project, FILES);
    const route = truckRoute(town);
    assert.ok(route.length > 10, project);
    assert.deepEqual(route[0], town.depot!.gate, `${project}: from the depot's gate`);
    route.slice(1).forEach((p, i) => assert.equal(Math.abs(p.x - route[i]!.x) + Math.abs(p.y - route[i]!.y), 1, `${project}: one step at a time`));
    const edge = edgeOf(route, town);
    assert.equal(route.length - edge, BEYOND, `${project}: on past the edge`);
    assert.deepEqual(route[edge - 1], town.outside!.at(-1), `${project}: leaving by the outside road`);
  }
});

test('the outside road crosses on a big bridge; it and every other crossing are fully covered', () => {
  for (const project of PROJECTS) {
    const town = buildModernTown(project, FILES);
    const terrain = terrainOf(town);
    const crossings = crossingsOf(town, terrain);
    const big = crossings.filter((c) => c.big);
    assert.equal(big.length, 1, `${project}: one big bridge, the outside road's`);
    for (const c of crossings) {
      const s = c.stretches;
      assert.ok(s[0]!.from <= c.wet[0] - 0.5, `${project}: the deck starts before the water`);
      for (let i = 1; i < s.length; i++) assert.equal(s[i]!.from, s[i - 1]!.to, `${project}: stretches end to end`);
      assert.ok(s.at(-1)!.to >= c.wet[1] + 1, `${project}: and goes past it`);
      for (const p of deckTiles(c)) assert.ok(terrain.isWater(p.x, p.y), `${project}: its deck tiles are over water`);
      for (const st of s) for (const a of [...st.piers, ...st.towers]) assert.ok(a >= st.from && a <= st.to, `${project}: ${st.kind}'s supports are on it`);
    }
    assert.ok(big[0]!.line.length > town.outside!.length - big[0]!.wet[0], `${project}: it goes on past the edge`);
  }
});

test('bridges vary: different kinds, the same one every time', () => {
  const line = Array.from({ length: 60 }, (_, x) => ({ x, y: 7 }));
  const kinds = new Set<string>();
  for (let y = 0; y < 60; y++) {
    const row = line.map((p) => ({ x: p.x, y }));
    const one = design(row, [1, 40], true, 60);
    assert.deepEqual(design(row, [1, 40], true, 60), one);
    for (const s of one.stretches) kinds.add(s.kind);
    for (const s of design(row, [1, 8], false, 10).stretches) kinds.add(s.kind);
  }
  for (const kind of ['viaduct', 'suspension', 'stayed', 'tiedArch', 'truss', 'boxGirder', 'beam', 'deckArch']) assert.ok(kinds.has(kind), kind);
});
