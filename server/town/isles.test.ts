import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGrid, isWalkable } from '../../shared/grid.ts';
import { harboursOf } from '../../shared/harbour.ts';
import { planJourney, type Journey } from '../../shared/journey.ts';
import { ferryLinks, sailed, SeaChart } from '../../shared/seaLanes.ts';
import { terrainOf, wetnessOf } from '../../shared/terrain.ts';
import { deckOf, lotOf, type TownMap } from '../../shared/town.ts';
import { buildTown } from './layout.ts';
import { growTown } from './grow.ts';
import { assertSoundTown, deskFiles } from './townChecks.ts';

// Small towns, grown ten folders at a time until they have this many islands besides the first.
function spread(project: string, isles: number): { steps: TownMap[]; files: string[] } {
  let files = ['a.md', 'src/x.ts', 'docs/z.md'], town = buildTown(project, files);
  const steps = [town];
  for (let round = 0; round < 40 && (town.world.isles?.length ?? 0) < isles; round++) {
    files = [...files, ...Array.from({ length: 80 }, (_, i) => `${i % 2 ? 'src/' : ''}n${round}_${i % 10}/f${i}.ts`)];
    town = growTown(town, files, false);
    steps.push(town);
  }
  return { steps, files };
}

const towns = Array.from({ length: 8 }, (_, i) => spread(`/p/isles${i}`, 2));

test('a town that runs out of land opens new islands, each with a big bridge, or a port and a ferry', () => {
  for (const { steps, files } of towns) {
    const town = steps.at(-1)!;
    assert.equal(town.world.isles?.length, 2);
    const ports = town.ports?.length ?? 0;
    assert.equal((town.bridges?.length ?? 0) + ports, 2);
    assert.equal(town.ferries?.length ?? 0, ports);
    assert.deepEqual(deskFiles(town), [...files].sort());
    for (const step of steps) assertSoundTown(step);
    for (const isle of town.world.isles!) assert.notEqual(wetnessOf(isle), 'watery');
  }
});

test('hardly any building stands on filled-in water', () => {
  for (const { steps } of towns) {
    const town = steps.at(-1)!, terrain = terrainOf(town);
    let wet = 0, all = 0;
    for (const { rect } of town.buildings) {
      const lot = lotOf(rect);
      for (let y = lot.y; y < lot.y + lot.h; y++) for (let x = lot.x; x < lot.x + lot.w; x++, all++) if (terrain.isWater(x, y)) wet++;
    }
    assert.ok(wet / all < 0.05, `${town.project}: ${Math.round((100 * wet) / all)}% on water`);
  }
});

test('new islands leave the old land, the harbours and everything built as they were', () => {
  for (const { steps } of towns) {
    for (let n = 1; n < steps.length; n++) {
      const before = steps[n - 1]!, after = steps[n]!;
      const was = terrainOf(before), is = terrainOf(after);
      for (let y = 0; y < before.height; y++) for (let x = 0; x < before.width; x++) {
        if (was.isSea(x, y)) continue;
        assert.equal(is.isHill(x, y), was.isHill(x, y));
        assert.equal(is.isWater(x, y), was.isWater(x, y));
        assert.ok(!is.isSea(x, y));
      }
      const ports = harboursOf(before);
      assert.deepEqual(harboursOf(after).slice(0, ports.length), ports);
      assert.deepEqual((after.ferries ?? []).slice(0, before.ferries?.length ?? 0), before.ferries ?? []);
      for (const list of ['roads', 'paths', 'structures'] as const) assert.deepEqual(after[list].slice(0, before[list].length), before[list]);
      for (const b of before.buildings) assert.ok(after.buildings.some((a) => a.folder === b.folder && a.rect.x === b.rect.x && a.rect.y === b.rect.y));
    }
  }
});

test('a worker can get from the gate to every building, over the bridges and by ferry', () => {
  let crossings = 0;
  for (const { steps } of towns) {
    const town = steps.at(-1)!, grid = buildGrid(town);
    const links = ferryLinks(town, new SeaChart(town));
    const stops = links.map((link, ferry) => ({ ferry, ends: link!.ends.map((e) => e.spots) as [{ x: number; y: number }[], { x: number; y: number }[]] }));
    for (const b of town.buildings) {
      const goal = { x: b.door.x, y: b.door.y + 1 };
      let journey: Journey | null = planJourney(grid, grid, stops, town.gate, [goal]);
      assert.ok(journey, `${b.folder} can be reached`);
      for (; journey.by; journey = journey.by.then, crossings++) assert.ok(isWalkable(grid, journey.by.land.x, journey.by.land.y));
      assert.deepEqual(journey.path.at(-1), goal);
    }
    for (const bridge of town.bridges ?? []) {
      const deck = deckOf(bridge);
      for (let y = deck.y; y < deck.y + deck.h; y++) for (let x = deck.x; x < deck.x + deck.w; x++) assert.ok(isWalkable(grid, x, y));
      assert.equal(Math.min(deck.w, deck.h), 3);
    }
  }
  assert.ok(crossings > 0, 'some of them over the sea');
});

test('ferries have a berth of their own, leave one for other ships, and never sail too far', () => {
  let ferries = 0;
  for (const { steps } of towns) {
    for (const town of steps) {
      const docks = (town.ferries ?? []).flatMap((f) => [f.a, f.b]);
      assert.equal(new Set(docks.map((d) => `${d.port}:${d.berth}`)).size, docks.length, 'one ferry to a berth');
      harboursOf(town).forEach((h, port) => assert.ok(h.berths.length > docks.filter((d) => d.port === port).length));
      for (const link of town.ferries ? ferryLinks(town, new SeaChart(town)) : []) {
        ferries++;
        assert.ok(link && sailed(link) <= 320);
      }
    }
  }
  assert.ok(ferries > 0);
});

test('island ports differ from the town\'s harbour and each other', () => {
  for (const { steps } of towns) {
    const town = steps.at(-1)!;
    const designs = [town.harbour!, ...(town.ports ?? []).map((p) => p.harbour)].map((d) => JSON.stringify({ ...d, seed: 0 }));
    assert.equal(new Set(designs).size, designs.length);
  }
});
