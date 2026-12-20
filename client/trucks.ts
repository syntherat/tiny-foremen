// The outside road's trucks (see docs/workers.md, "The outside road's trucks"): until a town has its harbour,
// what comes from outside comes by road. For a web search or fetch, or an install, a truck
// leaves the depot, drives the streets and the outside road over its bridge, off the edge of
// the map; it waits out there while the job runs, then drives back, and a crate hops off it
// to its worker, who waited at the depot's gate (shared/targets.ts).
//
//   out:    from the depot's gate along the route (shared/outside.ts), fading out past the edge
//   away:   off the map, until the job is done (and at least AWAY seconds)
//   back:   the same way home, on the other side of the road
//   home:   at the gate: the crate hops to the worker, and it drives into the yard
//
// The van, box truck and flatbed are Kenney's Car Kit (CC0), rendered by `npm run render`.
// Like the roaming ships, they're this page's own: nothing about them is stored.

import * as Phaser from 'phaser';
import { iso, shade } from './iso.ts';
import { edgeOf, truckRoute } from '../shared/outside.ts';
import type { Point, TownMap } from '../shared/town.ts';

export type Load = 'small' | 'medium' | 'large'; // as a ship's size: a search, a few packages, a whole install

const SPEED = 9; //      tiles a second, at full speed
const START = 1.2; //    seconds to get up to speed, and to slow down at the end
const AWAY = 1.5; //     seconds off the map, at least
const LANE = 0.38; //    tiles right of the road's middle
const SCALE = 0.5; //    the pictures are drawn twice the town's size, for zooming in
const PICTURE: Record<Load, string> = { small: 'cars-van', medium: 'cars-delivery', large: 'cars-delivery-flat' };
// The picture for each way it can head, by its turn: 0 faces +y, 1 +x, 2 -y, 3 -x.
const TURN = (dx: number, dy: number): string => (dy > 0 ? '' : dx > 0 ? '-t1' : dy < 0 ? '-t2' : '-t3');
const ORIGINS = 'kenney/cars/origins';

type Truck = {
  key: string; //       its worker
  load: Load;
  image: Phaser.GameObjects.Image;
  at: number; //        how far along the route, in tiles
  state: 'out' | 'away' | 'back' | 'home';
  speed: number;
  waited: number; //    seconds away
  done: boolean; //     its job is over: it can come back
};

export function loadTrucks(scene: Phaser.Scene, base: string): void {
  scene.load.json(ORIGINS, `${base}kenney/cars/origins.json`);
  for (const name of Object.values(PICTURE)) {
    for (const turn of ['', '-t1', '-t2', '-t3']) scene.load.image(`kenney/cars/${name}${turn}`, `${base}kenney/cars/${name}${turn}.png`);
  }
}

export class Trucks {
  private scene: Phaser.Scene;
  private route: Point[] = [];
  private edge = 0;
  private trucks: Truck[] = [];

  constructor(scene: Phaser.Scene, map: TownMap) {
    this.scene = scene;
    this.setMap(map);
  }

  // Can a truck go? Not with no depot or no outside road (an old town, or one with a harbour).
  get usable(): boolean {
    return this.route.length > 1;
  }

  setMap(map: TownMap): void {
    this.route = truckRoute(map); // with a harbour too: the trucks keep the small jobs when it's full (client/townScene.ts)
    this.edge = edgeOf(this.route, map);
    for (const t of this.trucks) t.at = Math.min(t.at, this.route.length - 1);
  }

  // A job for this worker: its truck goes out (an older one of its own comes back).
  // `instant`: it's already away (a replay jumping ahead).
  call(key: string, load: Load, instant = false): void {
    if (!this.usable) return;
    this.release(key);
    const image = this.scene.add.image(0, 0, `kenney/cars/${PICTURE[load]}`).setScale(SCALE);
    const truck: Truck = { key, load, image, at: 0, state: 'out', speed: 0, waited: 0, done: false };
    if (instant) [truck.state, truck.at] = ['away', this.route.length - 1];
    this.trucks.push(truck);
    this.place(truck);
  }

  // Its job is over: its truck comes back.
  release(key: string): void {
    for (const t of this.trucks) if (t.key === key) t.done = true;
  }

  // `waiting(key)`: where its worker waits for it, if it still does.
  update(dt: number, waiting: (key: string) => Point | null): void {
    const end = this.route.length - 1;
    for (const t of [...this.trucks]) {
      if (t.state === 'out' || t.state === 'back') {
        const left = t.state === 'out' ? end - t.at : t.at;
        // Up to speed, and slow for the last stretch home (out past the edge, nobody sees it).
        const top = t.state === 'back' ? Math.min(SPEED, 1.2 + left * 1.4) : SPEED;
        t.speed = Math.min(top, t.speed + (SPEED / START) * dt);
        const step = Math.min(left, t.speed * dt);
        t.at += t.state === 'out' ? step : -step;
        if (left - step <= 1e-6) {
          if (t.state === 'out') [t.state, t.waited] = ['away', 0];
          else this.arrive(t, waiting(t.key));
        }
      } else if (t.state === 'away') {
        t.waited += dt;
        if (t.done && t.waited >= AWAY) [t.state, t.speed] = ['back', SPEED];
      }
      this.place(t);
    }
  }

  destroy(): void {
    for (const t of this.trucks) t.image.destroy();
    this.trucks = [];
  }

  // Home: the crate goes to the worker if it's still there; the truck drives into the yard.
  private arrive(t: Truck, worker: Point | null): void {
    t.state = 'home';
    if (worker) this.hop(t, worker);
    this.scene.tweens.add({
      targets: t.image, alpha: 0, duration: 600, delay: 350,
      onComplete: () => {
        t.image.destroy();
        this.trucks = this.trucks.filter((x) => x !== t);
      },
    });
  }

  // Where it is: `at` tiles along the route, on the right of the road for the way it's going.
  private place(t: Truck): void {
    const route = this.route, last = route.length - 1;
    if (last < 1) return;
    const i = Math.max(0, Math.min(last - 1, Math.floor(t.at))), f = t.at - i;
    const a = route[i]!, b = route[i + 1]!;
    let dx = b.x - a.x, dy = b.y - a.y;
    if (t.state === 'back' || t.state === 'home') [dx, dy] = [-dx, -dy];
    const x = a.x + (b.x - a.x) * f + 0.5 - dy * LANE, y = a.y + (b.y - a.y) * f + 0.5 + dx * LANE;
    const p = iso(x, y);
    const id = `kenney/cars/${PICTURE[t.load]}${TURN(dx, dy)}`;
    if (t.image.texture.key !== id) t.image.setTexture(id);
    const origin = (this.scene.cache.json.get(ORIGINS) as Record<string, { width: number; height: number; originX: number; originY: number }> | undefined)?.[id.slice('kenney/cars/'.length)];
    if (origin) t.image.setOrigin(origin.originX / origin.width, origin.originY / origin.height);
    t.image.setPosition(p.x, p.y).setDepth(x + y);
    // Fading into the haze past the map's edge, and out of it again.
    if (t.state !== 'home') t.image.setAlpha(t.state === 'away' ? 0 : Math.max(0, Math.min(1, 1 - (t.at - this.edge) / 6)));
  }

  // A crate hops from the truck's back to its worker.
  private hop(t: Truck, to: Point): void {
    const from = { x: t.image.x, y: t.image.y - 10 };
    const end = iso(to.x + 0.5, to.y + 0.5);
    const g = this.scene.add.graphics().setDepth(Math.max(t.image.depth, to.x + to.y + 1) + 0.7);
    const color = [0xb5452f, 0x2f5d8a, 0x4f7f3a, 0xd09a2e, 0xc8a36a][Math.floor(Math.random() * 5)]!;
    g.fillStyle(color).fillRect(-3, -6, 6, 5).lineStyle(1, shade(color, 0.6)).strokeRect(-3, -6, 6, 5);
    const state = { t: 0 };
    this.scene.tweens.add({
      targets: state, t: 1, duration: 550, ease: 'Sine.easeInOut',
      onUpdate: () => g.setPosition(from.x + (end.x - from.x) * state.t, from.y + (end.y - from.y) * state.t - Math.sin(state.t * Math.PI) * 16),
      onComplete: () => this.scene.tweens.add({ targets: g, alpha: 0, duration: 250, onComplete: () => g.destroy() }),
    });
  }
}
