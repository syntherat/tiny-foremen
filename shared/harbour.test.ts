import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dockSpots, harbourOf, harbourTile, mooring, offing, PIER_LENGTH, queueSpot, SHIP_LENGTH } from './harbour.ts';
import { buildGrid, findPath, isWalkable } from './grid.ts';
import { designOf } from './harbourDesign.ts';
import { terrainOf } from './terrain.ts';
import { withHarbourDesign } from '../server/town/harbours.ts';
import { buildTown } from '../server/town/layout.ts';

const FILES = ['a.ts', 'src/b.ts', 'src/c.ts', 'lib/d.ts', 'docs/e.md'];
const PROJECTS = Array.from({ length: 12 }, (_, i) => `/p/harbour-${i}`);
const towns = PROJECTS.map((p) => buildTown(p, FILES));

test('every town has a harbour: piers out to sea, berths beside them, open sea past the end', () => {
  let fingers = 0, berths = 0;
  for (const town of towns) {
    const h = harbourOf(town);
    assert.ok(h, town.project);
    assert.equal(h.pier.length, PIER_LENGTH + 1);
    assert.deepEqual(h.pier.at(-1), town.gate);
    assert.ok(h.berths.length >= 2, `${town.project}: ${h.berths.length} berths`);
    fingers += h.piers.length - 1;
    berths += h.berths.length;
    const terrain = terrainOf(town);
    for (let k = 1; k < 25; k++) {
      const x: number = town.gate.x + h.out.x * k, y: number = town.gate.y + h.out.y * k;
      if (x >= town.width || y >= town.height) break;
      assert.ok(terrain.isSea(x, y), `${town.project}: sea past the gate`);
    }
  }
  assert.ok(fingers / towns.length >= 2, `most harbours have finger piers (${fingers} in ${towns.length})`);
  assert.ok(berths / towns.length >= 6, `and many berths (${berths} in ${towns.length})`);
});

test('a moored ship lies on open sea, beside its pier, clear of the shore', () => {
  for (const town of towns) {
    const h = harbourOf(town)!, terrain = terrainOf(town);
    for (const berth of h.berths) {
      for (const size of ['small', 'medium', 'large'] as const) {
        const m = mooring(h, berth, size);
        const L = SHIP_LENGTH[size];
        for (let t = -L / 2; t <= L / 2; t += 0.5) {
          const x = Math.floor(m.x + h.out.x * t), y = Math.floor(m.y + h.out.y * t);
          assert.ok(terrain.isSea(x, y), `${town.project} ${size} at pier ${berth.pier}${berth.side > 0 ? '+' : '-'}: sea under it`);
        }
        const q = queueSpot(h, berth, size, 0), out = (p: { x: number; y: number }) => p.x * h.out.x + p.y * h.out.y;
        assert.ok(out(q) > out(m));
        assert.ok(out(offing(h, m)) - out(m) >= 15);
      }
    }
  }
});

test('workers can walk from the gate along the quay to every berth', () => {
  for (const town of towns) {
    const h = harbourOf(town)!, grid = buildGrid(town);
    for (const berth of h.berths) {
      const spots = dockSpots(h, berth, 'medium').filter((p) => isWalkable(grid, p.x, p.y));
      assert.ok(spots.length > 0, `${town.project}: somewhere to stand at pier ${berth.pier}`);
      assert.ok(findPath(grid, town.gate, spots), `${town.project}: pier ${berth.pier} reachable`);
    }
  }
});

test('the frontage stands behind the quay, on land kept for it', () => {
  let blocks = 0;
  for (const town of towns) {
    const h = harbourOf(town)!, grid = buildGrid(town);
    blocks += h.frontage.length;
    for (const r of h.frontage) {
      assert.ok(!isWalkable(grid, r.x + 1, r.y + 1), 'a warehouse blocks walking');
      for (const b of town.buildings) {
        const apart = b.rect.x >= r.x + r.w || r.x >= b.rect.x + b.rect.w || b.rect.y >= r.y + r.h || r.y >= b.rect.y + b.rect.h;
        assert.ok(apart, `${town.project}: ${b.folder} not on the harbour`);
      }
    }
    assert.ok(isWalkable(grid, harbourTile(h, 1, 0).x, harbourTile(h, 1, 0).y), 'the main pier is open');
  }
  assert.ok(blocks / towns.length >= 2, `warehouses and yards (${blocks} in ${towns.length})`);
});

test('no harbour without a pier', () => {
  assert.equal(harbourOf({ ...towns[0]!, roads: [] }), undefined);
});

test('harbours differ from world to world, and come in every size', () => {
  const designs = Array.from({ length: 300 }, (_, i) => designOf(i * 977));
  const sizes = new Set(designs.map((d) => d.size));
  assert.deepEqual([...sizes].sort(), ['jetty', 'large', 'massive', 'medium', 'small']);
  const looks = new Set(towns.map((t) => JSON.stringify({ ...t.harbour!, seed: 0 })));
  assert.equal(looks.size, towns.length, 'no two alike');
});

test('a harbour keeps what it was built with, also on a bigger map', () => {
  for (const town of towns) {
    const h = harbourOf(town)!, bigger = harbourOf({ ...town, width: town.width + 60, height: town.height + 60 })!;
    for (const part of ['piers', 'moles', 'quay', 'frontage', 'berths', 'area'] as const) assert.deepEqual(bigger[part], h[part], `${town.project}: ${part}`);
  }
});

test('a town from before designs gets one that keeps clear of everything built', () => {
  for (let i = 0; i < 6; i++) {
    const { harbour: _, ...old } = buildTown(`/p/old-${i}`, FILES);
    const fitted = withHarbourDesign(old);
    const h = harbourOf(fitted)!;
    assert.deepEqual(h.gate, old.gate);
    for (const { rect: r } of [...fitted.buildings, ...fitted.structures]) {
      assert.ok(r.x >= h.area.x + h.area.w || h.area.x >= r.x + r.w || r.y >= h.area.y + h.area.h || h.area.y >= r.y + r.h);
    }
    assert.equal(withHarbourDesign(fitted), fitted, 'only once');
  }
});
