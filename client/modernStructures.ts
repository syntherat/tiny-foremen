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
import { DOCK_LOOKS, lookOfStructure, TILES_PER_UNIT, UNIT_UP, YARD_LOOKS, type ModernLook } from '../shared/modernLooks.ts';
import type { Spot } from '../shared/plotLayout.ts';
import type { DockKind } from '../shared/harbourDesign.ts';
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

// A modern harbour's frontage block: a warehouse, a container crane and its stacks, a transit shed,
// a timber shed or tanks, facing the quay (`front`). Built up like a structure; its cranes don't move.
export function drawModernDock(scene: Phaser.Scene, rect: Rect, dock: DockKind, front: Dir): StructureView {
  const images = drawLook(scene, DOCK_LOOKS[dock], rect, front);
  const crane = dock === 'containers' ? new CraneLoad(scene, images[0]!, front) : null;
  let busy = false;
  return {
    structure: { kind: 'docks', rect, dock },
    objects: [...images, ...(crane ? [crane.g] : [])],
    live: crane ? [crane.g] : [],
    update: (time) => crane?.update(time / 1000, busy),
    setBusy: (on) => {
      busy = on;
    },
    build(progress: number): boolean {
      images.forEach((image, i) => reveal(image, Math.min(1, Math.max(0, (progress - (0.6 * i) / Math.max(1, images.length)) / 0.4))));
      return progress >= 1;
    },
  };
}

// What a container crane moves (its picture is the portal and boom only): the trolley running along
// the boom, its ropes, the spreader and, half the time, a container. While a ship unloads, round and
// round: out over the ship, down, up with a box, back over the quay, down, up empty. Idle, it parks
// part way out with the spreader raised.
const CYCLE = 7; // seconds, one box
const BOOM_UP = 0.56; // kit units: the trolley's top, under the boom
const OVER_QUAY = 0.02, OVER_SHIP = 0.74, PARKED = 0.3; // kit units along the boom, from the crane's middle
const DECK = 0.08, QUAY = 0.02; // kit units up: where a box is set down
const BOXES = [0xd8584e, 0x5b7fd0, 0x58a65c, 0xf2b134, 0xe8e4da];

class CraneLoad {
  readonly g: Phaser.GameObjects.Graphics;
  private base: Point; //   the crane's middle, in tiles
  private out: Point; //    one kit unit along the boom, in tiles
  private scale: number;

  constructor(scene: Phaser.Scene, image: Phaser.GameObjects.Image, front: Dir) {
    const spot = image.getData('spot') as Spot;
    this.scale = spot.scale;
    this.base = spot.at;
    const [dx, dy] = ({ N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] } as Record<Dir, [number, number]>)[front];
    this.out = { x: dx * TILES_PER_UNIT * this.scale, y: dy * TILES_PER_UNIT * this.scale };
    this.g = scene.add.graphics().setDepth(image.depth + 0.0005);
  }

  update(t: number, busy: boolean): void {
    const ease = (k: number) => k * k * (3 - 2 * k);
    let along = PARKED, hook = BOOM_UP - 0.08, load = false, n = 0;
    if (busy) {
      n = Math.floor(t / CYCLE);
      const p = (t / CYCLE) % 1;
      const span = (a: number, b: number) => ease(Math.min(1, Math.max(0, (p - a) / (b - a))));
      const top = BOOM_UP - 0.08;
      if (p < 0.22) along = OVER_QUAY + (OVER_SHIP - OVER_QUAY) * span(0, 0.22);
      else if (p < 0.55) along = OVER_SHIP;
      else if (p < 0.78) along = OVER_SHIP - (OVER_SHIP - OVER_QUAY) * span(0.55, 0.78);
      else along = OVER_QUAY;
      if (p >= 0.22 && p < 0.55) hook = p < 0.38 ? top - (top - DECK) * span(0.22, 0.38) : DECK + (top - DECK) * span(0.38, 0.55);
      else if (p >= 0.78) hook = p < 0.89 ? top - (top - QUAY) * span(0.78, 0.89) : QUAY + (top - QUAY) * span(0.89, 1);
      else hook = top;
      load = p >= 0.38 && p < 0.89;
    }
    const g = this.g.clear();
    const at = (z: number, up: number) => {
      const p = iso(this.base.x + this.out.x * z, this.base.y + this.out.y * z);
      return { x: p.x, y: p.y - up * UNIT_UP * this.scale };
    };
    // Sizes in kit units, so they're in proportion with the crane however big it's drawn.
    const px = UNIT_UP * this.scale; // pixels a kit unit stands up
    // The trolley, under the boom.
    const tr = at(along, BOOM_UP);
    g.fillStyle(0xf2f4f7).fillRect(tr.x - 0.05 * px, tr.y - 0.04 * px, 0.1 * px, 0.05 * px);
    g.lineStyle(0.8, 0x7d8298).strokeRect(tr.x - 0.05 * px, tr.y - 0.04 * px, 0.1 * px, 0.05 * px);
    // The ropes down to the spreader.
    const sp = at(along, hook + 0.07);
    g.lineStyle(0.8, 0x3a3a40, 0.9).lineBetween(tr.x - 0.03 * px, tr.y + 0.01 * px, sp.x - 0.03 * px, sp.y).lineBetween(tr.x + 0.03 * px, tr.y + 0.01 * px, sp.x + 0.03 * px, sp.y);
    g.fillStyle(0xffc14a).fillRect(sp.x - 0.09 * px, sp.y - 0.012 * px, 0.18 * px, 0.024 * px);
    // A box on it: a container in proportion (about 0.16 long, 0.06 high), shaded on its far half.
    if (load) {
      const color = BOXES[n % BOXES.length]!;
      const c = at(along, hook);
      const w = 0.09 * px, h = 0.065 * px, d = 0.035 * px;
      g.fillStyle(color).fillRect(c.x - w, c.y - h, w * 2, h);
      g.fillStyle(0x000000, 0.2).fillRect(c.x, c.y - h, w, h);
      g.fillStyle(0xffffff, 0.3).fillRect(c.x - w, c.y - h - d, w * 2, d);
      g.lineStyle(0.6, 0x000000, 0.25).strokeRect(c.x - w, c.y - h, w * 2, h);
    }
  }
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
