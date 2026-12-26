// Where a modern building and what stands round it go on their plot (docs/town.md, "Modern buildings").
//
//   1. the main building, scaled to fit the room its look gives it (shared/modernLooks.ts)
//   2. each extra on the free ground nearest to where it would like to be, never touching
//      the building or another extra; a bit smaller if it doesn't fit; left out if it can't
//   3. back to front, so they can be drawn over each other in the right order
//
// The ground each picture stands on (`base`) comes with the pictures (origins.json, measured from
// the 3D models by scripts/render/page.ts). No Phaser here, so it can be tested.

import { pictureKey, pictureTurn, placeOnPlot, type ModernLook, type Placed } from './modernLooks.ts';
import type { Dir } from './masterPlan.ts';
import type { Point, Rect } from './town.ts';

export type Base = [number, number, number, number]; // x0, y0, x1, y1 in tiles, from the picture's ground origin
export type Box = { x0: number; y0: number; x1: number; y1: number };
export type Spot = { id: string; turn: number; at: Point; scale: number; box: Box; main: boolean };

const BIGGEST = 1.25; //  a main building is scaled up this much at most
const GAP = 0.08; //      tiles between things
const STEP = 0.25; //     tiles between the places tried
const SMALLER = [1, 0.85, 0.7, 0.55];

export function layOutPlot(look: ModernLook, rect: Rect, front: Dir, baseOf: (key: string) => Base): Spot[] {
  const spots: Spot[] = [];
  const spotFor = (p: Placed, at: Point, scale: number, main: boolean): Spot => {
    // `at`: the middle of its ground (some models stand off to one side of their origin).
    const turn = pictureTurn(p.id, front);
    const [x0, y0, x1, y1] = baseOf(pictureKey(p.id, turn)).map((n) => n * scale) as Base;
    const w = x1 - x0, h = y1 - y0;
    const x = Math.min(Math.max(at.x, rect.x + w / 2), rect.x + rect.w - w / 2);
    const y = Math.min(Math.max(at.y, rect.y + h / 2), rect.y + rect.h - h / 2);
    return {
      id: p.id, turn, scale, main, at: { x: x - (x0 + x1) / 2, y: y - (y0 + y1) / 2 },
      box: { x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 },
    };
  };

  const { main, room } = look;
  const [x0, y0, x1, y1] = baseOf(pictureKey(main.id, pictureTurn(main.id, front)));
  const alongX = front === 'S' || front === 'N';
  const space = alongX ? { w: rect.w * room.across, h: rect.h * room.deep } : { w: rect.w * room.deep, h: rect.h * room.across };
  const scale = Math.min(BIGGEST, space.w / (x1 - x0), space.h / (y1 - y0));
  spots.push(spotFor(main, placeOnPlot(rect, front, main.u, main.v), scale, true));

  for (const extra of look.extras) {
    const wish = placeOnPlot(rect, front, extra.u, extra.v);
    const freeAt = (at: Point, scale: number) => {
      const spot = spotFor(extra, at, scale, false);
      return spots.some((o) => touches(spot.box, o.box)) ? undefined : spot;
    };
    for (const smaller of SMALLER) {
      const scale = (extra.size ?? 1) * smaller, spot = freeAt(wish, scale) ?? nearest(rect, wish, (at) => freeAt(at, scale));
      if (!spot) continue;
      spots.push(spot);
      break;
    }
  }
  return backToFront(spots);
}

// What is found at the place on the plot nearest to the wish that has something.
function nearest<T>(rect: Rect, wish: Point, at: (p: Point) => T | undefined): T | undefined {
  let best: T | undefined, least = Infinity;
  for (let x = rect.x; x <= rect.x + rect.w; x += STEP) for (let y = rect.y; y <= rect.y + rect.h; y += STEP) {
    const far = Math.hypot(x - wish.x, y - wish.y), found = far < least ? at({ x, y }) : undefined;
    if (found) { best = found; least = far; }
  }
  return best;
}

export function touches(a: Box, b: Box, gap = GAP): boolean {
  return a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap;
}

// Of two things that don't touch, the one further up x or y is behind. Take them from the back.
function backToFront(spots: Spot[]): Spot[] {
  const left = [...spots], sorted: Spot[] = [];
  const isBehind = (a: Box, b: Box) => a.x1 <= b.x0 || a.y1 <= b.y0;
  while (left.length > 0) {
    const next = left.findIndex((s) => left.every((o) => o === s || !isBehind(o.box, s.box) || isBehind(s.box, o.box)));
    sorted.push(...left.splice(Math.max(0, next), 1));
  }
  return sorted;
}
