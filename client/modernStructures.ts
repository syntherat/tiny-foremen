// A modern town's structures, landmarks and yards (see docs/town.md, "Modern structures"): pictures
// from the kits and made in their style (shared/modernLooks.ts), laid out on their plot as a
// building's are (shared/plotLayout.ts).
//
//   drawModernStructure()  a water tower, a playground, a stadium...: built up from the ground by the crew
//   drawYardPictures()     the sports pitch, the tractor, the livestock shed and its hay
//   drawModernFence()      a low metal fence round a yard, with a gap for its gate

import * as Phaser from 'phaser';
import { depthOf, iso } from './iso.ts';
import { originOf, place } from './modernBuildings.ts';
import type { StructureView } from './structures.ts';
import { lookOfStructure, TILES_PER_UNIT, UNIT_UP, YARD_LOOKS, type ModernLook } from '../shared/modernLooks.ts';
import type { Spot } from '../shared/plotLayout.ts';
import { layOutPlot } from '../shared/plotLayout.ts';
import type { Dir } from '../shared/masterPlan.ts';
import type { ModernStructureKind, Point, Rect, Structure, StructureKind, YardKind } from '../shared/town.ts';

const MODERN = new Set<StructureKind>(['waterTower', 'windTurbine', 'busStop', 'playground', 'modernFountain', 'monument', 'radioMast', 'tankFarm', 'stadium', 'tvTower', 'botanicGarden']);
const FENCE = { post: 0x6d7380, rail: 0x9aa1ad, high: 6 }; // pixels high

export function isModernStructure(s: Structure): boolean {
  return MODERN.has(s.kind);
}

export function drawModernStructure(scene: Phaser.Scene, s: Structure): StructureView {
  const images = drawLook(scene, lookOfStructure(s.kind as ModernStructureKind), s.rect, s.front ?? 'S');
  return {
    structure: s,
    objects: images,
    live: [],
    update: () => {},
    setBusy: () => {},
    // Each picture rises from the ground in turn, the main one first.
    build(progress: number): boolean {
      images.forEach((image, i) => {
        const start = 0.1 + (0.5 * i) / Math.max(1, images.length);
        reveal(image, Math.min(1, Math.max(0, (progress - start) / 0.4)));
      });
      return progress >= 1;
    },
  };
}

// A yard's pictures (its gate faces S, as every yard's).
export function drawYardPictures(scene: Phaser.Scene, kind: YardKind, rect: Rect): Phaser.GameObjects.Image[] {
  return drawLook(scene, YARD_LOOKS[kind], rect, 'S');
}

// Back to front, each at the depth of its middle, but never behind what it stands in front of.
function drawLook(scene: Phaser.Scene, look: ModernLook, rect: Rect, front: Dir): Phaser.GameObjects.Image[] {
  let depth = -Infinity;
  const spots = layOutPlot(look, rect, front, (key) => originOf(scene, key).base);
  // The main picture first in the list (it's built first), drawn in its place among the others.
  const drawn = spots.map((spot) => {
    depth = Math.max(depth + 0.001, depthOf((spot.box.x0 + spot.box.x1) / 2, (spot.box.y0 + spot.box.y1) / 2));
    return { main: spot.main, image: place(scene, spot).setDepth(depth).setData('spot', spot) };
  });
  return [...drawn.filter((d) => d.main), ...drawn.filter((d) => !d.main)].map((d) => d.image);
}

// Show a picture from the ground up to `share` of its height.
function reveal(image: Phaser.GameObjects.Image, share: number): void {
  if (share >= 1) {
    image.setCrop().setVisible(true);
    return;
  }
  const { width, height } = image.frame;
  image.setVisible(share > 0).setCrop(0, height * (1 - share), width, height * share);
}

// A low metal fence on a yard's edge tiles, a post at each corner of a tile, two rails between;
// none at the gate. One graphic a tile, at that tile's depth, so workers pass in front and behind.
export function drawModernFence(scene: Phaser.Scene, r: Rect, gate: Point): Phaser.GameObjects.Graphics[] {
  const out: Phaser.GameObjects.Graphics[] = [];
  for (let x = r.x; x < r.x + r.w; x++) {
    for (let y = r.y; y < r.y + r.h; y++) {
      if (x === gate.x && y === gate.y) continue;
      const sides: [Point, Point][] = [];
      if (y === r.y) sides.push([{ x, y }, { x: x + 1, y }]);
      if (x === r.x) sides.push([{ x, y }, { x, y: y + 1 }]);
      if (y === r.y + r.h - 1) sides.push([{ x, y: y + 1 }, { x: x + 1, y: y + 1 }]);
      if (x === r.x + r.w - 1) sides.push([{ x: x + 1, y }, { x: x + 1, y: y + 1 }]);
      if (sides.length === 0) continue;
      const g = scene.add.graphics().setDepth(depthOf(x, y));
      for (const [a, b] of sides) {
        const p = iso(a.x, a.y), q = iso(b.x, b.y);
        g.lineStyle(1, FENCE.rail, 0.9).lineBetween(p.x, p.y - FENCE.high, q.x, q.y - FENCE.high).lineBetween(p.x, p.y - FENCE.high / 2, q.x, q.y - FENCE.high / 2);
        g.lineStyle(1.2, FENCE.post, 1).lineBetween(p.x, p.y, p.x, p.y - FENCE.high - 1).lineBetween(q.x, q.y, q.x, q.y - FENCE.high - 1);
      }
      out.push(g);
    }
  }
  return out;
}
