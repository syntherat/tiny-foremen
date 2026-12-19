import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SeaChart } from './seaLanes.ts';
import { harbourOf } from './harbour.ts';
import { terrainOf } from './terrain.ts';
import { deckOf, openingOf, type Point, type Rect, type TownMap } from './town.ts';
import { buildTown } from '../server/town/layout.ts';
import { growTown } from '../server/town/grow.ts';

// Towns of three islands.
const towns = Array.from({ length: 6 }, (_, i) => {
  let files = ['a.md', 'src/x.ts'], town = buildTown(`/p/sea${i}`, files);
  for (let round = 0; round < 40 && (town.world.isles?.length ?? 0) < 2; round++) {
    files = [...files, ...Array.from({ length: 80 }, (_, n) => `n${round}_${n % 10}/f${n}.ts`)];
    town = growTown(town, files, false);
  }
  return town;
});
const inside = (r: Rect, p: Point) => p.x >= r.x && p.y >= r.y && p.x < r.x + r.w && p.y < r.y + r.h;

function assertAtSea(town: TownMap, line: Point[]): void {
  const terrain = terrainOf(town), { area } = harbourOf(town)!;
  for (const p of line) {
    for (const [dx, dy] of [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]] as const) {
      const q = { x: Math.floor(p.x + dx), y: Math.floor(p.y + dy) };
      const onMap = q.x >= 0 && q.y >= 0 && q.x < town.width && q.y < town.height;
      assert.ok(!onMap || terrain.isSea(q.x, q.y), `aground at ${q.x},${q.y}`);
      assert.ok(!inside(area, q), 'in the harbour');
      for (const b of town.bridges ?? []) assert.ok(!inside(deckOf(b), q), 'through a bridge');
    }
  }
}

test('ships that roam keep clear of land, the harbour and bridges', () => {
  for (const town of towns) {
    const chart = new SeaChart(town);
    assert.ok(chart.open.length > 500, 'there is open sea');
    for (let n = 0; n < 12; n++) {
      const at = (k: number) => chart.middleOf(chart.open[(k * 7919) % chart.open.length]!);
      const line = chart.route(at(n), at(n + 50));
      assert.ok(line, 'everywhere on the open sea can be reached');
      assertAtSea(town, line);
    }
  }
});

test('some bridges open, over open sea, and ships can reach both their sides', () => {
  let opening = 0, bridges = 0;
  for (const town of towns) {
    const chart = new SeaChart(town), terrain = terrainOf(town);
    for (const b of town.bridges!) {
      bridges++;
      const gate = openingOf(b);
      if (!gate) continue;
      opening++;
      for (let t = 0; t <= 1; t += 0.05) {
        const x = Math.floor(gate.in.x + (gate.out.x - gate.in.x) * t), y = Math.floor(gate.in.y + (gate.out.y - gate.in.y) * t);
        assert.ok(terrain.isSea(x, y));
      }
      assert.ok(inside(deckOf(b), gate.tiles) && Math.max(gate.tiles.w, gate.tiles.h) === 6);
    }
    for (const g of chart.gates) assert.ok(chart.route(g.in, g.out), 'and round to the other side');
  }
  assert.ok(opening > 0 && opening < bridges, `${opening} of ${bridges} open`);
});
