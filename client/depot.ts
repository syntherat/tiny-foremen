// The depot by the outside road (shared/town.ts, Depot; see docs/workers.md, "The outside road's trucks"): a
// concrete yard behind a wire fence, a loading shed at the back with roller doors, a van
// parked by the gate. The trucks for web research and installs drive out of its gate
// (client/trucks.ts), and its workers wait outside it.

import * as Phaser from 'phaser';
import { depthOf, drawFlat, iso, shade } from './iso.ts';
import { solidsKit } from './structures.ts';
import type { Depot, Rect } from '../shared/town.ts';

const CONCRETE = 0xb4b1a8;
const SHED = 0xd8d2c2; //   cladding
const ROOF = 0x7d8790;
const DOOR = 0x8a949c;
const FENCE = 0x6f777f;
const STRIPE = 0xe1b23a; // the loading bay's lines

export function drawDepot(scene: Phaser.Scene, depot: Depot, flatDepth: number, vanPicture = 'cars/cars-van', vanMiddle = 0.73): Phaser.GameObjects.GameObject[] {
  const { rect: r, front, gate } = depot;
  const kit = solidsKit(scene);
  const objects: Phaser.GameObjects.GameObject[] = [];
  const graphics = (depth: number) => {
    const g = scene.add.graphics().setDepth(depth);
    objects.push(g);
    return g;
  };

  // The yard: concrete, with the loading bay marked out in front of the shed.
  const ground = graphics(flatDepth + 0.2);
  drawFlat(ground, r.x, r.y, r.x + r.w, r.y + r.h, CONCRETE);
  const shed = backHalf(r, front);
  const bay = frontHalf(r, front);
  const v = (x: number, y: number) => {
    const q = iso(x, y);
    return new Phaser.Math.Vector2(q.x, q.y);
  };
  const p = [v(bay.x + 0.15, bay.y + 0.15), v(bay.x + bay.w - 0.15, bay.y + 0.15), v(bay.x + bay.w - 0.15, bay.y + bay.h - 0.15), v(bay.x + 0.15, bay.y + bay.h - 0.15)];
  ground.lineStyle(1, STRIPE, 0.8).strokePoints(p, true);

  // The shed: a box with a low roof, roller doors on the side facing the yard (if it faces you).
  const g = graphics(depthOf(shed.x + shed.w - 1, shed.y + shed.h - 1) + 0.4);
  kit.box(g, shed.x + 0.1, shed.y + 0.1, shed.x + shed.w - 0.1, shed.y + shed.h - 0.1, 0, 20, SHED);
  kit.box(g, shed.x, shed.y, shed.x + shed.w, shed.y + shed.h, 20, 23, ROOF);
  if (front === 'S' || front === 'E') {
    const along = front === 'S' ? shed.w : shed.h;
    for (let n = 0; n < 2; n++) {
      const a0 = 0.35 + n * (along / 2), a1 = a0 + along / 2 - 0.7;
      const at = (a: number, z: number): [number, number, number] => (front === 'S' ? [shed.x + a, shed.y + shed.h - 0.1, z] : [shed.x + shed.w - 0.1, shed.y + a, z]);
      kit.patch(g, DOOR, [at(a0, 0), at(a1, 0), at(a1, 13), at(a0, 13)]);
      for (let z = 2; z < 13; z += 2.2) {
        const q0 = kit.at(...at(a0, z)), q1 = kit.at(...at(a1, z));
        g.lineStyle(0.6, shade(DOOR, 0.75)).lineBetween(q0.x, q0.y, q1.x, q1.y);
      }
    }
  }

  // The fence, all round but the gate: the back and left sides behind the yard, the rest in front.
  const back = graphics(depthOf(r.x, r.y) + 0.3), fore = graphics(depthOf(r.x + r.w - 1, r.y + r.h - 1) + 0.9);
  const sides: [number, number, number, number][] = [
    [r.x, r.y, r.x + r.w, r.y], [r.x, r.y, r.x, r.y + r.h], // north and west: behind
    [r.x, r.y + r.h, r.x + r.w, r.y + r.h], [r.x + r.w, r.y, r.x + r.w, r.y + r.h], // south and east: in front
  ];
  sides.forEach(([x0, y0, x1, y1], i) => {
    const pen = i < 2 ? back : fore;
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2;
    for (let s = 0; s < steps; s++) {
      const ax = x0 + ((x1 - x0) * s) / steps, ay = y0 + ((y1 - y0) * s) / steps;
      const bx = x0 + ((x1 - x0) * (s + 1)) / steps, by = y0 + ((y1 - y0) * (s + 1)) / steps;
      if (inGateway(ax, ay, bx, by, gate)) continue;
      const a = iso(ax, ay), b = iso(bx, by);
      pen.fillStyle(FENCE, 0.22).fillPoints([new Phaser.Math.Vector2(a.x, a.y), new Phaser.Math.Vector2(b.x, b.y), new Phaser.Math.Vector2(b.x, b.y - 6), new Phaser.Math.Vector2(a.x, a.y - 6)], true);
      pen.lineStyle(0.8, FENCE).lineBetween(a.x, a.y - 6, b.x, b.y - 6).lineBetween(a.x, a.y, a.x, a.y - 7);
    }
  });

  // A van parked in the yard, beside the gate.
  const spot = front === 'S' || front === 'N' ? { x: gate.x === r.x + r.w - 1 ? r.x + 0.8 : r.x + r.w - 0.9, y: bay.y + bay.h / 2 } : { x: bay.x + bay.w / 2, y: gate.y === r.y + r.h - 1 ? r.y + 0.8 : r.y + r.h - 0.9 };
  if (scene.textures.exists(`kenney/${vanPicture}-t1`)) {
    const turn = front === 'S' || front === 'N' ? '' : '-t1';
    const at = iso(spot.x, spot.y);
    const van = scene.add.image(at.x, at.y, `kenney/${vanPicture}${turn}`).setScale(0.5).setOrigin(0.5, vanMiddle).setDepth(spot.x + spot.y);
    objects.push(van);
  }
  return objects;
}

// The tiles nearest the back, and nearest the front (where the gate is), of the yard.
function backHalf(r: Rect, front: Depot['front']): Rect {
  const h = Math.floor(r.h / 2), w = Math.floor(r.w / 2);
  switch (front) {
    case 'S': return { x: r.x, y: r.y, w: r.w, h };
    case 'N': return { x: r.x, y: r.y + r.h - h, w: r.w, h };
    case 'E': return { x: r.x, y: r.y, w, h: r.h };
    case 'W': return { x: r.x + r.w - w, y: r.y, w, h: r.h };
  }
}

function frontHalf(r: Rect, front: Depot['front']): Rect {
  const b = backHalf(r, front);
  return front === 'S' || front === 'N' ? { x: r.x, y: b.y === r.y ? r.y + b.h : r.y, w: r.w, h: r.h - b.h } : { x: b.x === r.x ? r.x + b.w : r.x, y: r.y, w: r.w - b.w, h: r.h };
}

// Is this bit of fence across the gate's tile?
function inGateway(ax: number, ay: number, bx: number, by: number, gate: { x: number; y: number }): boolean {
  const mx = (ax + bx) / 2, my = (ay + by) / 2;
  return mx > gate.x - 0.05 && mx < gate.x + 1.05 && my > gate.y - 0.05 && my < gate.y + 1.05;
}
