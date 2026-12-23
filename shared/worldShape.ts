// The shape of a modern world (see docs/world.md, "Modern worlds"): big from the start, whatever the
// project's size, and made of one or more islands, none joined yet. The town starts on the
// first (the home island); the agents build bridges to the others as it grows.
//
//   seed -> a shape (one big island, a big and a small one, ...) -> islands and the map's size
//
// Nothing here is stored but the World it returns (with its isles), as now: the land on
// it is worked out by shared/terrain.ts, which already knows several islands.

import { noise } from './noise.ts';
import { COAST_WOBBLE, isOnIsle, seaBetween, type Isle, type World } from './terrain.ts';

export type Shape = 'one big' | 'big and small' | 'two medium' | 'several medium' | 'big and a chain';

// How often each comes up, and its islands' radiuses (tiles, before the coast's wobble).
// The total land is about the same for all: room for a few hundred buildings.
export const SHAPES: Record<Shape, { share: number; radii: number[] }> = {
  'one big': { share: 0.25, radii: [140] },
  'big and small': { share: 0.25, radii: [122, 64] },
  'two medium': { share: 0.2, radii: [104, 96] },
  'several medium': { share: 0.15, radii: [84, 78, 72, 66] },
  'big and a chain': { share: 0.15, radii: [112, 48, 42, 36] },
};

export const CHANNEL = { least: 12, most: 30 }; // tiles of sea between two coasts
export const MARGIN = 12; // tiles of open sea round the outermost coast
const TRIES = 48; // places to try for each island

export function shapeOf(seed: number): Shape {
  let n = noise(seed, 21, 1);
  for (const [shape, { share }] of Object.entries(SHAPES) as [Shape, { share: number }][]) {
    if (n < share) return shape;
    n -= share;
  }
  return 'one big';
}

export type ModernWorld = { world: World; width: number; height: number; shape: Shape };

// The world for a seed: the home island first, then the others round it, each kept a
// channel of open sea away from all the rest. Then everything is moved so the map starts at 0.
// grow: islands this many times wider (1 for today's towns; the city plan uses CITY_GROW,
// shared/city/cityPlan.ts, for the approved 1.5 to 2 times larger worlds).
// homeGrow: the main island this many times wider again.
export function modernWorld(seed: number, grow = 1, homeGrow = 1): ModernWorld {
  const shape = shapeOf(seed);
  const radii = SHAPES[shape].radii.map((r, i) => Math.round(r * grow * (i ? 1 : homeGrow)));
  const isles: Isle[] = [{ seed, cx: 0, cy: 0, radius: radii[0]! }];
  radii.slice(1).forEach((radius, i) => {
    const isleSeed = seed + 7919 * (i + 1);
    const chain = shape === 'big and a chain';
    // A chain goes on from the last island; the others gather round the home island.
    const from = chain ? isles.at(-1)! : isles[0]!;
    let best: Isle | undefined;
    let bestScore = Infinity;
    for (let t = 0; t < TRIES; t++) {
      const angle = (noise(seed, i, 30 + t) + t / TRIES) * Math.PI * 2;
      const gap = CHANNEL.least + noise(seed, i, 80 + t) * (CHANNEL.most - CHANNEL.least);
      const reach = (from.radius + radius) * COAST_WOBBLE * 0.92 + gap;
      const isle: Isle = { seed: isleSeed, cx: Math.round(from.cx + Math.cos(angle) * reach), cy: Math.round(from.cy + Math.sin(angle) * reach), radius };
      if (!clearOfAll(isle, isles, CHANNEL.least)) continue;
      // Keep the whole world compact: nearest to the middle of what's there.
      const mid = middleOf(isles);
      const score = Math.hypot(isle.cx - mid.x, isle.cy - mid.y) + noise(seed, i, 140 + t) * 10;
      if (score < bestScore) [best, bestScore] = [isle, score];
    }
    if (best) isles.push(best);
  });

  // Move it all so the furthest headland is MARGIN from the edges, which start at 0.
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const isle of isles) {
    const reach = Math.ceil(isle.radius * COAST_WOBBLE);
    minX = Math.min(minX, isle.cx - reach);
    minY = Math.min(minY, isle.cy - reach);
    maxX = Math.max(maxX, isle.cx + reach);
    maxY = Math.max(maxY, isle.cy + reach);
  }
  const dx = MARGIN - minX, dy = MARGIN - minY;
  const moved = isles.map((isle) => ({ ...isle, cx: isle.cx + dx, cy: isle.cy + dy }));
  const [home, ...others] = moved;
  return {
    world: { ...home!, ...(others.length > 0 ? { isles: others } : {}), modern: true, ...(homeGrow === 1 ? {} : { homeGrow }) },
    width: maxX - minX + 2 * MARGIN + 1,
    height: maxY - minY + 2 * MARGIN + 1,
    shape,
  };
}

function middleOf(isles: Isle[]): { x: number; y: number } {
  const all = isles.reduce((a, i) => a + i.radius ** 2, 0);
  return {
    x: isles.reduce((a, i) => a + i.cx * i.radius ** 2, 0) / all,
    y: isles.reduce((a, i) => a + i.cy * i.radius ** 2, 0) / all,
  };
}

// Is this island at least `gap` tiles of sea from every other's coast? Every point of its
// land that's near enough to another island to matter is checked.
export function clearOfAll(isle: Isle, others: Isle[], gap: number): boolean {
  const reach = Math.ceil(isle.radius * COAST_WOBBLE);
  return others.every((other) => {
    const d = Math.hypot(isle.cx - other.cx, isle.cy - other.cy);
    const otherReach = other.radius * COAST_WOBBLE;
    if (d > reach + otherReach + gap) return true;
    if (d < (isle.radius + other.radius) * 0.9) return false;
    for (let y = isle.cy - reach; y <= isle.cy + reach; y += 2) {
      for (let x = isle.cx - reach; x <= isle.cx + reach; x += 2) {
        if (Math.hypot(x - other.cx, y - other.cy) > otherReach + gap) continue; // too far to matter
        if (isOnIsle(isle, x, y) && seaBetween(other, x, y) < gap) return false;
      }
    }
    return true;
  });
}
