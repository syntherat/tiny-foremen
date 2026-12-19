// The farm yards: the farmland (to-do lists) and the pasture (builds).
//
//   farmland   tilled soil sown with the latest to-do list (shared/plan.ts):
//              each item gets a run of tiles, in order from the back row;
//                pending      sown: rows of seedlings
//                in progress  growing: young corn, on greener soil
//                completed    ripe: tall corn, on golden soil
//                dropped      withered: brown stalks, on dark soil
//              and a scarecrow; workers bend over the crops while they plan
//   pasture    grass with sheep, cows and chickens that wander about; workers
//              bend down to tend them while a build runs
//
// The animals are drawn in code (the art packs have none): a few shapes
// each, facing left or right, at the depth of the tile they stand on.
// They don't block walking, so workers and animals pass through each other.

import * as Phaser from 'phaser';
import { placePiece } from './art.ts';
import { depthOf, drawFlat, iso } from './iso.ts';
import { noise } from '../shared/noise.ts';
import { progressOf, type Todo, type TodoStatus } from '../shared/plan.ts';
import type { Point, Rect } from '../shared/town.ts';

const ANIMALS_PER_TILE = 0.12;
const MEADOW = 0x8fb85a; // greener than the town's grass
const WANDER_SECONDS = [2, 6]; // pause between strolls, at least / at most
const RIPE = 0xffe08a; //     corn that's done: golden
const WITHERED = 0x9a7a50; // dropped: brown
const SOIL: Record<TodoStatus, { color: number; alpha: number }> = {
  pending: { color: 0x000000, alpha: 0.06 },
  in_progress: { color: 0x6fbf3a, alpha: 0.28 },
  completed: { color: 0xf0c03a, alpha: 0.45 },
  dropped: { color: 0x5a3a1e, alpha: 0.35 },
};
const STATUS_WORDS: Record<TodoStatus, string> = { pending: 'sown', in_progress: 'growing', completed: 'ripe: done', dropped: 'withered: dropped' };

// The farmland: soil, a fence's worth of inside, and the crops of a to-do list.
export class PlanField {
  readonly objects: Phaser.GameObjects.GameObject[] = []; // soil and scarecrow: they stay
  readonly crops: Phaser.GameObjects.GameObject[] = []; //   change with the list
  private scene: Phaser.Scene;
  private tiles: Point[] = []; // where crops grow, in sowing order
  private owner = new Map<string, number>(); // "x,y" -> the item growing there
  private todos: Todo[] = [];
  private label: Phaser.GameObjects.Text | null = null;
  private flatDepth: number;

  constructor(scene: Phaser.Scene, r: Rect, flatDepth: number) {
    this.scene = scene;
    this.flatDepth = flatDepth;
    const gateX = r.x + Math.floor(r.w / 2);
    for (let x = r.x; x < r.x + r.w; x++) {
      for (let y = r.y; y < r.y + r.h; y++) this.objects.push(placePiece(scene, 'kenney/farm/dirtFarmland_S', x, y, flatDepth));
    }
    // Inside the fence, row by row from the back, but the gate's column (the way
    // in) and the back corners (props stand there, see shared/decor.ts).
    for (let y = r.y + 1; y < r.y + r.h - 1; y++) {
      for (let x = r.x + 1; x < r.x + r.w - 1; x++) {
        const corner = y === r.y + 1 && (x === r.x + 1 || x === r.x + r.w - 2);
        if (!corner && x !== gateX) this.tiles.push({ x, y });
      }
    }
    this.objects.push(scarecrow(scene, gateX + 0.5, r.y + 1.5)); // by the back fence, in the middle
  }

  // Take the crops away (the town is being drawn again).
  clear(): void {
    for (const o of this.crops) o.destroy();
    this.crops.length = 0;
  }

  // The yard's name tag, to show how far through the plan is.
  setLabel(label: Phaser.GameObjects.Text): void {
    this.label = label;
    this.showProgress();
  }

  // Sow this list (empty: the field lies fallow).
  setPlan(todos: Todo[]): void {
    if (JSON.stringify(todos) === JSON.stringify(this.todos)) return;
    this.todos = todos;
    this.clear();
    this.owner.clear();
    const shown = todos.slice(0, this.tiles.length); // one tile each at least
    const each = shown.length > 0 ? Math.floor(this.tiles.length / shown.length) : 0;
    const seedlings = this.scene.add.graphics().setDepth(this.flatDepth + 0.3);
    const ground = this.scene.add.graphics().setDepth(this.flatDepth + 0.2);
    this.crops.push(seedlings, ground);
    shown.forEach((todo, i) => {
      // The soil says how the item stands (the corn alone is hard to read from afar);
      // every other item a little stronger, so neighbours don't run together.
      const { color, alpha } = SOIL[todo.status];
      for (const p of this.tiles.slice(i * each, (i + 1) * each)) {
        this.owner.set(`${p.x},${p.y}`, i);
        ground.fillStyle(color, alpha * (i % 2 === 1 ? 1.3 : 1));
        const corners = [iso(p.x, p.y), iso(p.x + 1, p.y), iso(p.x + 1, p.y + 1), iso(p.x, p.y + 1)];
        ground.fillPoints(corners.map((q) => new Phaser.Math.Vector2(q.x, q.y)), true);
        this.sow(seedlings, p, todo.status);
      }
    });
    this.showProgress();
  }

  // What's growing on this tile, for the hover tooltip.
  describe(tile: Point): string | null {
    const i = this.owner.get(`${Math.floor(tile.x)},${Math.floor(tile.y)}`);
    if (i === undefined) return null;
    const todo = this.todos[i]!;
    return `to-do ${i + 1} of ${this.todos.length}: ${todo.text} (${STATUS_WORDS[todo.status]})`;
  }

  private sow(seedlings: Phaser.GameObjects.Graphics, p: Point, status: TodoStatus): void {
    const lush = noise(p.x, p.y, 11) < 0.5;
    if (status === 'pending') {
      // Two rows of little green shoots.
      for (const [fx, fy] of [[0.3, 0.35], [0.55, 0.3], [0.75, 0.4], [0.3, 0.7], [0.5, 0.62], [0.72, 0.72]] as const) {
        const q = iso(p.x + fx, p.y + fy);
        seedlings.fillStyle(0x5f9a3a).fillEllipse(q.x, q.y - 1, 3, 2);
      }
      return;
    }
    const key = status === 'completed' ? (lush ? 'kenney/farm/cornDouble_S' : 'kenney/farm/corn_S')
      : lush ? 'kenney/farm/cornYoungDouble_S' : 'kenney/farm/cornYoung_S';
    const crop = placePiece(this.scene, key, p.x, p.y, depthOf(p.x, p.y));
    if (status === 'completed') crop.setTint(RIPE);
    if (status === 'dropped') crop.setTint(WITHERED).setAlpha(0.85);
    this.crops.push(crop);
  }

  private showProgress(): void {
    if (!this.label) return;
    const { done, total } = progressOf(this.todos);
    this.label.setText(total === 0 ? 'farmland: no plan yet' : `farmland: plan ${done} of ${total} done`);
  }
}

function scarecrow(scene: Phaser.Scene, tx: number, ty: number): Phaser.GameObjects.Graphics {
  const p = iso(tx, ty);
  const g = scene.add.graphics().setPosition(p.x, p.y).setDepth(depthOf(Math.floor(tx), Math.floor(ty)) + 0.5);
  g.lineStyle(2, 0x6b4a2a).lineBetween(0, 0, 0, -26).lineBetween(-9, -18, 9, -18); // post and arms
  g.fillStyle(0x3a6ea5).fillRect(-5, -20, 10, 9); //       shirt
  g.fillStyle(0xe8c070).fillCircle(0, -24, 3.5); //        straw head
  g.fillStyle(0x8a5a2b).fillTriangle(-6, -26, 6, -26, 0, -32); // hat
  return g;
}

type AnimalKind = 'sheep' | 'cow' | 'chicken';

// The pasture: grass, and animals that wander inside the fence.
export class Pasture {
  readonly objects: Phaser.GameObjects.GameObject[] = [];
  private scene: Phaser.Scene;
  private rect: Rect;

  constructor(scene: Phaser.Scene, r: Rect, flatDepth: number) {
    this.scene = scene;
    this.rect = r;
    const meadow = scene.add.graphics().setDepth(flatDepth);
    drawFlat(meadow, r.x, r.y, r.x + r.w, r.y + r.h, MEADOW);
    this.objects.push(meadow);
    const inside = (r.w - 2) * (r.h - 2);
    const count = Math.max(3, Math.round(inside * ANIMALS_PER_TILE));
    const kinds: AnimalKind[] = ['sheep', 'sheep', 'cow', 'chicken', 'chicken'];
    for (let i = 0; i < count; i++) {
      const kind = kinds[i % kinds.length]!;
      const spot = this.randomSpot();
      const animal = drawAnimal(scene, kind);
      this.put(animal, spot.x, spot.y);
      this.objects.push(animal);
      this.wander(animal, kind);
    }
  }

  // A random point inside the fence and clear of the back-corner props.
  private randomSpot(): { x: number; y: number } {
    const r = this.rect;
    return {
      x: r.x + 1.3 + Math.random() * (r.w - 2.6),
      y: r.y + 2.2 + Math.random() * (r.h - 3.5),
    };
  }

  private put(animal: Phaser.GameObjects.Graphics, tx: number, ty: number): void {
    const p = iso(tx, ty);
    animal.setPosition(p.x, p.y).setDepth(depthOf(Math.floor(tx), Math.floor(ty)) + 0.4);
    animal.setData('tile', { x: tx, y: ty });
  }

  // Pause, then stroll somewhere nearby; again and again, until it's destroyed.
  private wander(animal: Phaser.GameObjects.Graphics, kind: AnimalKind): void {
    const [least, most] = WANDER_SECONDS as [number, number];
    this.scene.time.delayedCall((least + Math.random() * (most - least)) * 1000, () => {
      if (!animal.active) return;
      const from = animal.getData('tile') as { x: number; y: number };
      const to = this.randomSpot();
      const near = { x: from.x + (to.x - from.x) * 0.4, y: from.y + (to.y - from.y) * 0.4 }; // a short stroll
      const end = iso(near.x, near.y);
      animal.scaleX = end.x < animal.x ? -1 : 1; // face the way it goes
      const state = { t: 0 };
      const speed = kind === 'chicken' ? 1.5 : 0.8; // tiles per second
      this.scene.tweens.add({
        targets: state, t: 1,
        duration: (Math.hypot(near.x - from.x, near.y - from.y) / speed) * 1000,
        onUpdate: () => animal.active && this.put(animal, from.x + (near.x - from.x) * state.t, from.y + (near.y - from.y) * state.t),
        onComplete: () => animal.active && this.wander(animal, kind),
      });
    });
  }
}

// An animal facing right, its feet at (0, 0).
function drawAnimal(scene: Phaser.Scene, kind: AnimalKind): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  const legs = (color: number, xs: number[], top: number, length: number) => {
    g.lineStyle(1.5, color);
    for (const x of xs) g.lineBetween(x, top, x, top + length);
  };
  switch (kind) {
    case 'sheep':
      legs(0x333333, [-3, 3], -3, 3);
      g.fillStyle(0xf4f1ea);
      g.fillCircle(-3, -6, 3.5).fillCircle(1, -7, 4).fillCircle(4, -5.5, 3); // fleece
      g.fillStyle(0x333333).fillEllipse(7, -6.5, 3.5, 4.5); //                  face
      break;
    case 'cow':
      legs(0x5a4a40, [-5, -2, 3, 6], -4, 4);
      g.fillStyle(0xf6f2ea).fillEllipse(0, -7, 15, 7.5); //        body
      g.fillStyle(0x2d2a28).fillCircle(-3, -8, 2).fillCircle(2.5, -6, 1.8); // patches
      g.fillStyle(0xf6f2ea).fillEllipse(8.5, -9, 4.5, 4); //       head
      g.fillStyle(0xe6a6a0).fillEllipse(10, -8, 2.5, 2); //        nose
      g.lineStyle(1, 0xd8c8a8).lineBetween(7.5, -11, 7, -12.5).lineBetween(9.5, -11, 10, -12.5); // horns
      break;
    case 'chicken':
      legs(0xd8902a, [-0.8, 0.8], -2, 2);
      g.fillStyle(0xfafafa).fillEllipse(0, -3.5, 5, 3.8); //      body
      g.fillCircle(2.2, -5.5, 1.6); //                              head
      g.fillStyle(0xe03b2a).fillCircle(2.3, -7, 0.8); //           comb
      g.fillStyle(0xf0a020).fillTriangle(3.6, -5.8, 3.6, -5, 4.8, -5.4); // beak
      break;
  }
  return g;
}
