// Ships: whatever comes from outside the town comes by sea (shared/harbour.ts).
//
//   a web search or fetch   -> a small boat      steam launch, motor runabout, pilot boat
//   a few named packages    -> a medium ship     steam tug, steam lighter, paddle steamer
//   a whole install         -> a large ship      coastal steamer, tramp freighter, cargo liner
//
// The age of steam and early motor ships, about 1900 to 1930: between the town's
// old stonework and anything modern. No sailing ships. Which ship of its size comes follows from the
// job (the same search, the same boat), so the harbour sees all kinds.
//
// A ship's life:
//
//   arriving  sails in from out at sea (fading in), slowing as it nears its berth
//   waiting   its berth is taken: it lies off the pier, in a queue, bobbing
//   docked    tied up beside the pier: cargo hops onto the pier, by its worker
//   leaving   turns about and sails out (fading away); a failed job leaves with its cargo
//
// It's drawn in code with the structures' lit solids (client/structures.ts),
// along whichever axis the pier runs, facing in or out.
//
// A modern town's harbour (the agents build it) gets modern ships instead: the Watercraft Kit's
// speedboats, workboats, tugs and cargo ships (MODERN_SHIPS in shared/modernLooks.ts), as pictures
// turned to the four ways a ship lies in the harbour.

import * as Phaser from 'phaser';
import { puff } from './construction.ts';
import { depthOf, iso, shade } from './iso.ts';
import { solidsKit, type Sketch } from './structures.ts';
import {
  dockSpots, harboursOf, mooring, offing, OFFING, queueSpot, QUEUE_GAP, SHIP_LENGTH,
  workBerths, type Berth, type Harbour, type ShipSize,
} from '../shared/harbour.ts';
import type { Point, TownMap } from '../shared/town.ts';
import { drawWake } from './wake.ts';
import { MODERN_SHIPS, pictureKey } from '../shared/modernLooks.ts';
import { originOf } from './modernBuildings.ts';

const SHARP = 2; // pictures are drawn at twice the town's size (scripts/render/scene.ts)

export type ShipKind =
  | 'fishingBoat' // only out at sea (client/rovers.ts)
  | 'launch' | 'runabout' | 'pilotBoat'
  | 'tug' | 'lighter' | 'paddleSteamer'
  | 'coaster' | 'freighter' | 'liner'
  | 'speedboat' | 'workboat' | 'fishingCutter' | 'motorTug' | 'harbourTug' | 'towboat' // a modern harbour's
  | 'feeder' | 'containerShip' | 'bulkCarrier';

const KINDS: Record<ShipSize, ShipKind[]> = {
  small: ['launch', 'runabout', 'pilotBoat'],
  medium: ['tug', 'lighter', 'paddleSteamer'],
  large: ['coaster', 'freighter', 'liner'],
};
const MODERN_KINDS: Record<ShipSize, ShipKind[]> = {
  small: ['speedboat', 'workboat', 'fishingCutter'],
  medium: ['motorTug', 'harbourTug', 'towboat'],
  large: ['feeder', 'containerShip', 'bulkCarrier'],
};
// Each modern kind's picture, in the order of MODERN_SHIPS.
const PICTURE_OF = new Map<ShipKind, string>((Object.keys(MODERN_KINDS) as ShipSize[]).flatMap((size) => MODERN_KINDS[size].map((kind, i) => [kind, MODERN_SHIPS[size][i]!] as const)));
const BEAM: Record<ShipSize, number> = { small: 1.2, medium: 1.4, large: 1.9 }; // tiles across, at most: clear of the pier at its berth

export function isModernShip(kind: ShipKind): boolean {
  return PICTURE_OF.has(kind);
}

// Show a modern ship's picture on `image`, heading `angle` (radians, 0 = +x, in tiles), as long as its
// size says (SHIP_LENGTH) but no broader than clears a pier. There are 8 pictures, an eighth of a turn
// apart: the kit's ships point their bows to +y as drawn (the pointed end; the cargo ships' bridge is
// forward), each turn (`-t<n>`) swings them a quarter round (S, E, N, W), and each half turn (`-h<n>`)
// an eighth past that. Returns where its picture's ground origin is from the ship's middle, in tiles,
// and how long it's drawn (for its wake).
export function showShipPicture(image: Phaser.GameObjects.Image, kind: ShipKind, size: ShipSize, angle: number): Point & { length: number } {
  const id = PICTURE_OF.get(kind)!;
  const view = ((Math.round((Math.PI / 2 - angle) / (Math.PI / 4)) % 8) + 8) % 8;
  const key = view % 2 === 0 ? pictureKey(id, view / 2) : `${pictureKey(id, 0)}-h${(view - 1) / 2}`;
  const scene = image.scene;
  const [l0, w0, l1, w1] = originOf(scene, pictureKey(id, 0)).base;
  const scale = Math.min(SHIP_LENGTH[size] / Math.max(l1 - l0, w1 - w0), BEAM[size] / Math.min(l1 - l0, w1 - w0));
  const origin = originOf(scene, key);
  const [x0, y0, x1, y1] = origin.base;
  image.setTexture(key).setOrigin(origin.originX / origin.width, origin.originY / origin.height).setScale(scale / SHARP);
  return { x: -((x0 + x1) / 2) * scale, y: -((y0 + y1) / 2) * scale, length: Math.max(l1 - l0, w1 - w0) * scale };
}

export const SHIP_LABEL: Record<ShipKind, string> = {
  fishingBoat: 'fishing boat',
  launch: 'steam launch', runabout: 'motor runabout', pilotBoat: 'pilot boat',
  tug: 'steam tug', lighter: 'steam lighter', paddleSteamer: 'paddle steamer',
  coaster: 'coastal steamer', freighter: 'tramp freighter', liner: 'cargo liner',
  speedboat: 'speedboat', workboat: 'workboat', fishingCutter: 'fishing cutter',
  motorTug: 'tug', harbourTug: 'harbour tug', towboat: 'tow boat',
  feeder: 'feeder ship', containerShip: 'container ship', bulkCarrier: 'cargo ship',
};

// Which ship of this size brings this job: the same job, the same ship.
export function shipKindFor(size: ShipSize, job: string, modern = false): ShipKind {
  let h = 2166136261;
  for (let i = 0; i < job.length; i++) h = Math.imul(h ^ job.charCodeAt(i), 16777619);
  const kinds = (modern ? MODERN_KINDS : KINDS)[size];
  return kinds[(h >>> 0) % kinds.length]!;
}

export const TOP_SPEED = 14; //    tiles per second, out at sea
const FADE_TILES = 4; //    it fades in (and out) over its first (and last) tiles at sea
const LEAST_SPEED = 0.6; // creeping the last bit to the berth
const SLOW_DOWN = 1.1; //   speed per tile still to go: eases in
const MIN_DOCKED = 1.5; //  seconds a ship stays tied up, even for a job already done
const HOP_EVERY = 0.75; //  seconds between pieces of cargo hopping onto the pier
const SMOKE_EVERY = 0.5; // seconds between puffs from a funnel
export const STEAMERS = new Set<ShipKind>(['launch', 'tug', 'lighter', 'paddleSteamer', 'coaster', 'freighter', 'liner']);
const PARKED_SHARE = 0.4; // of the berths, ships lie at even with no work going on
const TRAFFIC_EVERY = [15, 35]; // seconds between one coming or going, at least / at most
const WHEEL_FASTEST = 9; // radians per second, at TOP_SPEED: faster, and its paddles would seem to turn backwards
const SIZES: ShipSize[] = ['small', 'medium', 'medium', 'large', 'large'];

type State = 'arriving' | 'waiting' | 'docked' | 'leaving';

class Ship {
  readonly key: string; // the worker whose job it brings (or 'parked:n')
  readonly parked: boolean; // no job: lies at its berth a while, for the harbour's life
  readonly kind: ShipKind;
  readonly size: ShipSize;
  pos: Point; // its middle, in tiles
  target: Point;
  heading: Point; // unit step it faces: in towards the shore, or out to sea
  state: State = 'arriving';
  berth: BerthState;
  released = false; // the job is over
  ok = true;
  dockedFor = 0;
  sinceHop = 0;
  sinceSmoke = 0;
  clock = Math.random() * 10;
  speedNow = 0; // tiles per second, this frame (for its wake)
  readonly body: Phaser.GameObjects.Graphics;
  readonly cargo: Phaser.GameObjects.Graphics;
  readonly wheel: Phaser.GameObjects.Graphics; // the paddle steamer's turning spokes
  readonly wake: Phaser.GameObjects.Graphics;
  private deck: Deck | undefined;
  private wheelAngle = 0;
  private drawnFacing = '';
  readonly picture: Phaser.GameObjects.Image | null = null; // a modern ship's
  private pictureAt = { x: 0, y: 0, length: 0 }; // its ground origin from the ship's middle, in tiles; its length drawn

  constructor(scene: Phaser.Scene, key: string, kind: ShipKind, size: ShipSize, start: Point, berth: BerthState) {
    this.key = key;
    this.parked = key.startsWith('parked:');
    this.kind = kind;
    this.size = size;
    this.pos = { ...start };
    this.target = { ...start };
    this.berth = berth;
    this.heading = { x: 0, y: 0 };
    this.wake = scene.add.graphics();
    this.body = scene.add.graphics();
    this.wheel = scene.add.graphics();
    this.cargo = scene.add.graphics();
    if (PICTURE_OF.has(kind)) this.picture = scene.add.image(0, 0, '__DEFAULT');
  }

  get objects(): Phaser.GameObjects.GameObject[] {
    return [this.wake, this.body, this.wheel, this.cargo, ...(this.picture ? [this.picture] : [])];
  }

  // Where its picture goes on screen, from where its middle is.
  // How long it's drawn, in tiles.
  get length(): number {
    return this.picture ? this.pictureAt.length : SHIP_LENGTH[this.size];
  }

  pictureSpot(p: Point): Point {
    return iso(p.x + this.pictureAt.x, p.y + this.pictureAt.y);
  }

  // Redraw if it turned about.
  face(heading: Point, kit: Sketch): void {
    this.heading = heading;
    const facing = `${heading.x},${heading.y}`;
    if (facing === this.drawnFacing) return;
    this.drawnFacing = facing;
    if (this.picture) return this.showPicture(heading);
    this.body.clear();
    this.cargo.clear();
    this.deck = new Deck(kit, heading, this.body, this.cargo, SCALE[this.size]);
    drawShip(this.deck, this.kind);
    this.turnWheel(0, 1);
  }

  // A modern ship: its picture turned the way it heads.
  private showPicture(heading: Point): void {
    this.pictureAt = showShipPicture(this.picture!, this.kind, this.size, Math.atan2(heading.y, heading.x));
  }

  // It sailed `distance` tiles in `dt` seconds: its paddle wheel turns with it, the top
  // going forwards.
  turnWheel(distance: number, dt: number): void {
    if (this.kind !== 'paddleSteamer') return;
    const speed = distance / dt;
    this.wheelAngle -= wheelTurn(speed) * dt;
    this.deck?.wheel(this.wheel.clear(), this.wheelAngle, speed);
  }

  destroy(): void {
    for (const o of this.objects) o.destroy();
  }
}

// How fast a paddle wheel turns at this speed, in radians per second. Not quite in step:
// it gains less the faster the ship goes, so you can see it turn while the ship
// creeps in and still see it speed up at sea.
export function wheelTurn(speed: number): number {
  return WHEEL_FASTEST * Math.min(1, speed / TOP_SPEED) ** 0.6;
}

type BerthState = { berth: Berth; occupant: Ship | null; queue: Ship[] };

// All the ships that come to one harbour (`port`: which of harboursOf()), but for its ferries.
export class Fleet {
  private scene: Phaser.Scene;
  readonly port: number;
  private harbour: Harbour | undefined;
  private berths: BerthState[] = [];
  private ships: Ship[] = [];
  private kit: Sketch;
  private parkedMade = 0;
  private nextTraffic = TRAFFIC_EVERY[0]!;
  private modern = false; // a modern town's harbour: modern ships

  constructor(scene: Phaser.Scene, map: TownMap, port: number) {
    this.scene = scene;
    this.port = port;
    this.kit = solidsKit(scene);
    this.setMap(map);
  }

  // A new map: if the harbour is as it was, the ships carry on; else a new
  // harbour, with its ships already lying at some of the berths.
  setMap(map: TownMap): void {
    this.modern = !!map.world.modern && this.scene.cache.json.exists('kenney/ships/origins');
    const next = harboursOf(map)[this.port], berths = next ? workBerths(map, this.port) : [];
    if (this.berths.length > 0 && JSON.stringify([next, berths]) === JSON.stringify([this.harbour, this.berths.map((b) => b.berth)])) return;
    for (const ship of this.ships) ship.destroy();
    this.ships = [];
    this.harbour = next;
    this.berths = berths.map((berth) => ({ berth, occupant: null, queue: [] }));
    for (let i = 0; i < this.parkedWanted; i++) this.park(true);
  }

  // Is every berth taken by a ship with work (or a queue for it)? A parked one makes way, so it doesn't count.
  get full(): boolean {
    return this.berths.length > 0 && this.berths.every((b) => b.queue.length > 0 || (b.occupant !== null && !b.occupant.parked));
  }

  // Is a ship unloading for a worker (the cranes work hard)?
  get unloading(): boolean {
    return this.ships.some((s) => s.state === 'docked' && !s.released && !s.parked);
  }

  // Where a worker waits for its ship: on its berth's pier, beside where it ties up.
  dockSpotsOf(key: string): Point[] {
    const ship = this.ships.find((s) => s.key === key && s.state !== 'leaving');
    return ship && this.harbour ? dockSpots(this.harbour, ship.berth.berth, ship.size) : [];
  }

  private get parkedWanted(): number {
    return this.berths.length >= 3 ? Math.round(this.berths.length * PARKED_SHARE) : 0;
  }

  // A ship with no job comes to lie at a free berth, the outermost first.
  private park(instant: boolean): void {
    const free = this.berths.filter((b) => !b.occupant && b.queue.length === 0);
    if (free.length <= 1) return; // always leave room for work
    const n = this.parkedMade++;
    const pick = (salt: number) => Math.abs(Math.sin((n + 1) * 12.9898 + salt * 78.233) * 43758.5453) % 1;
    const berth = free[free.length - 1 - Math.floor(pick(1) * Math.min(2, free.length - 1))]!;
    const size = SIZES[Math.floor(pick(2) * SIZES.length)]!;
    this.launch(`parked:${n}`, size, `${n}:${pick(3)}`, berth, instant);
  }

  // A worker's job needs a ship. `instant`: catching up, so it's already tied up
  // (or waiting, if the berths are full).
  call(key: string, size: ShipSize, job: string, instant = false): void {
    const h = this.harbour;
    if (!h || this.berths.length === 0) return;
    this.release(key, true); // one ship per worker: an older one goes
    // A free berth, nearest the main pier; else one a parked ship lies at (it
    // makes way); else the one with the shortest queue.
    const berth = this.berths.find((b) => !b.occupant && b.queue.length === 0)
      ?? this.berths.find((b) => b.occupant?.parked && b.queue.length === 0)
      ?? [...this.berths].sort((a, b) => this.load(a) - this.load(b))[0]!;
    if (berth.occupant?.parked) this.release(berth.occupant.key, true);
    this.launch(key, size, job, berth, instant);
  }

  private launch(key: string, size: ShipSize, job: string, berth: BerthState, instant: boolean): void {
    const h = this.harbour!;
    const ship = new Ship(this.scene, key, shipKindFor(size, job, this.modern), size, { x: 0, y: 0 }, berth);
    const moor = mooring(h, berth.berth, size);
    ship.pos = offing(h, moor);
    ship.face({ x: -h.out.x, y: -h.out.y }, this.kit);
    this.ships.push(ship);
    if (!berth.occupant) {
      berth.occupant = ship;
      ship.target = moor;
    } else {
      berth.queue.push(ship);
      this.requeue(berth);
    }
    if (instant) {
      ship.pos = { ...ship.target };
      if (berth.occupant === ship) this.dock(ship);
      else ship.state = 'waiting';
    }
    this.place(ship);
  }

  // The job is over: its ship sails once it has tied up and unloaded a moment.
  // `ok` false: it leaves with its cargo.
  release(key: string, ok: boolean): void {
    for (const ship of this.ships) {
      if (ship.key !== key || ship.released) continue;
      ship.released = true;
      ship.ok = ok;
    }
  }

  // Where a worker's ship is now (to face it), if it has one.
  shipOf(key: string): Point | undefined {
    const ship = this.ships.find((s) => s.key === key && s.state !== 'leaving');
    return ship ? { ...ship.pos } : undefined;
  }

  places(): Point[] {
    return this.ships.map((s) => s.pos);
  }

  describe(tile: Point): string | null {
    for (const ship of this.ships) {
      const length = SHIP_LENGTH[ship.size];
      const along = (tile.x + 0.5 - ship.pos.x) * ship.heading.x + (tile.y + 0.5 - ship.pos.y) * ship.heading.y;
      const across = (tile.x + 0.5 - ship.pos.x) * ship.heading.y - (tile.y + 0.5 - ship.pos.y) * ship.heading.x;
      if (Math.abs(along) <= length / 2 && Math.abs(across) <= 0.7) {
        const doing = ship.parked
          ? { arriving: 'coming in', waiting: 'waiting for a berth', docked: 'lying at its berth', leaving: 'putting to sea' }[ship.state]
          : { arriving: 'coming in', waiting: 'waiting for a berth', docked: 'unloading', leaving: ship.ok ? 'leaving, unloaded' : 'leaving with its cargo' }[ship.state];
        return `${SHIP_LABEL[ship.kind]} (${doing})`;
      }
    }
    return null;
  }

  // Every frame. `workerAt`: where a worker stands while it waits on the pier
  // for its ship (null if it isn't there yet), for the cargo to hop to.
  update(dt: number, workerAt: (key: string) => Point | null): void {
    const h = this.harbour;
    if (!h) return;
    this.traffic(dt);
    for (const ship of [...this.ships]) {
      ship.clock += dt;
      this.steer(ship, dt, h);
      if (ship.state === 'docked') {
        ship.dockedFor += dt;
        const at = ship.parked ? null : workerAt(ship.key);
        if (at && !ship.released) {
          ship.sinceHop += dt;
          if (ship.sinceHop >= HOP_EVERY) {
            ship.sinceHop = 0;
            this.hop(ship, at);
          }
        }
        if (ship.released && ship.dockedFor >= MIN_DOCKED) this.sail(ship, h);
      } else if (ship.state === 'waiting' && ship.released && ship.berth.occupant !== ship) {
        // Done before its turn came: it gives up its place and goes.
        ship.berth.queue = ship.berth.queue.filter((s) => s !== ship);
        this.requeue(ship.berth);
        this.sail(ship, h);
      }
      const idle = ship.state === 'waiting' || (ship.parked && ship.state === 'docked');
      if (STEAMERS.has(ship.kind) && !idle) {
        ship.sinceSmoke += dt;
        if (ship.sinceSmoke >= SMOKE_EVERY) {
          ship.sinceSmoke = 0;
          const top = this.funnelTop(ship);
          puff(this.scene, top.x, top.y, ship.body.depth + 0.5, 0x6f6f6f, 16, 1800, 0.5);
        }
      }
      this.place(ship);
    }
  }

  destroy(): void {
    for (const ship of this.ships) ship.destroy();
    this.ships = [];
  }

  // ---------- inside ----------

  // Now and then a parked ship sails, or another comes in, so the harbour lives
  // even with no work going on. Not while ships wait for a berth.
  private traffic(dt: number): void {
    this.nextTraffic -= dt;
    if (this.nextTraffic > 0) return;
    const [least, most] = TRAFFIC_EVERY as [number, number];
    this.nextTraffic = least + Math.random() * (most - least);
    if (this.berths.some((b) => b.queue.length > 0)) return;
    const parked = this.ships.filter((s) => s.parked && s.state === 'docked' && !s.released);
    if (parked.length >= this.parkedWanted && parked.length > 0) {
      this.release(parked[Math.floor(Math.random() * parked.length)]!.key, true);
    } else {
      this.park(false);
    }
  }

  // How busy a berth is: its ship, and the lengths of those waiting.
  private load(b: BerthState): number {
    return (b.occupant ? 1 : 0) + b.queue.reduce((n, s) => n + SHIP_LENGTH[s.size] + QUEUE_GAP, 0);
  }

  // Waiting ships move up to their place in the queue.
  private requeue(b: BerthState): void {
    if (!this.harbour) return;
    let ahead = 0;
    for (const ship of b.queue) {
      ship.target = queueSpot(this.harbour, b.berth, ship.size, ahead);
      ahead += SHIP_LENGTH[ship.size] + QUEUE_GAP;
    }
  }

  private steer(ship: Ship, dt: number, h: Harbour): void {
    const dx = ship.target.x - ship.pos.x, dy = ship.target.y - ship.pos.y;
    const dist = Math.hypot(dx, dy);
    ship.speedNow = 0;
    if (dist < 0.01) {
      if (ship.state === 'arriving') {
        if (ship.berth.occupant === ship) this.dock(ship);
        else ship.state = 'waiting';
      } else if (ship.state === 'leaving') {
        this.ships = this.ships.filter((s) => s !== ship);
        ship.destroy();
      }
      return;
    }
    const speed = ship.state === 'leaving'
      ? Math.min(TOP_SPEED, 1 + Math.hypot(ship.pos.x - h.gate.x, ship.pos.y - h.gate.y) * 0.9) // gathers way
      : Math.max(LEAST_SPEED, Math.min(TOP_SPEED, dist * SLOW_DOWN));
    const step = Math.min(dist, speed * dt);
    ship.speedNow = dt > 0 ? step / dt : 0;
    ship.pos = { x: ship.pos.x + (dx / dist) * step, y: ship.pos.y + (dy / dist) * step };
    ship.turnWheel(step, dt);
    if (ship.state === 'waiting' && dist > 0.05) ship.state = 'arriving'; // moving up the queue
  }

  private dock(ship: Ship): void {
    ship.state = 'docked';
    ship.dockedFor = 0;
    ship.sinceHop = HOP_EVERY * 0.6; // the first piece soon
  }

  // Turn about and sail out; its berth goes to the next in the queue.
  private sail(ship: Ship, h: Harbour): void {
    ship.state = 'leaving';
    ship.face(h.out, this.kit);
    ship.target = offing(h, ship.pos);
    if (ship.ok) ship.cargo.setVisible(false); // unloaded
    const b = ship.berth;
    if (b.occupant === ship) {
      b.occupant = b.queue.shift() ?? null;
      if (b.occupant) {
        b.occupant.target = mooring(h, b.berth, b.occupant.size);
        b.occupant.state = 'arriving';
      }
      this.requeue(b);
    }
  }

  // A crate or sack hops from the ship's deck to the pier by its worker.
  private hop(ship: Ship, to: Point): void {
    const from = iso(ship.pos.x, ship.pos.y);
    const end = iso(to.x + 0.5, to.y + 0.5);
    const g = this.scene.add.graphics().setDepth(Math.max(ship.body.depth, depthOf(to.x, to.y)) + 0.7);
    const color = [0xb5452f, 0x2f5d8a, 0x4f7f3a, 0xd09a2e, 0xc8a36a][Math.floor(Math.random() * 5)]!;
    g.fillStyle(color).fillRect(-3, -6, 6, 5).lineStyle(1, shade(color, 0.6)).strokeRect(-3, -6, 6, 5);
    const state = { t: 0 };
    this.scene.tweens.add({
      targets: state, t: 1, duration: 550, ease: 'Sine.easeInOut',
      onUpdate: () => {
        const x = from.x + (end.x - from.x) * state.t, y = from.y - 10 + (end.y - from.y + 10) * state.t;
        g.setPosition(x, y - Math.sin(state.t * Math.PI) * 18);
      },
      onComplete: () => this.scene.tweens.add({ targets: g, alpha: 0, duration: 250, onComplete: () => g.destroy() }),
    });
  }

  private place(ship: Ship): void {
    const p = iso(ship.pos.x, ship.pos.y);
    const bob = Math.sin(ship.clock * 2.2) * (ship.size === 'large' ? 0.6 : 1.1);
    const depth = depthOf(Math.floor(ship.pos.x), Math.floor(ship.pos.y)) + 0.6;
    ship.body.setPosition(p.x, p.y + bob).setDepth(depth);
    ship.wheel.setPosition(p.x, p.y + bob).setDepth(depth + 0.005);
    ship.cargo.setPosition(p.x, p.y + bob).setDepth(depth + 0.01);
    if (ship.picture) {
      const at = ship.pictureSpot(ship.pos);
      ship.picture.setPosition(at.x, at.y + bob).setDepth(depth);
    }
    // Fade in from (and out to) the open sea: how far it is from there, along its line.
    const h = this.harbour!;
    const seaward = (q: Point) => q.x * h.out.x + q.y * h.out.y;
    const line = mooring(h, ship.berth.berth, ship.size);
    const fromOffing = seaward(line) + OFFING - seaward(ship.pos);
    const alpha = Math.max(0, Math.min(1, fromOffing / FADE_TILES));
    for (const o of ship.objects) (o as Phaser.GameObjects.Image).setAlpha(alpha);
    // Its wake while it moves (client/wake.ts), by how fast it goes. Backing in, its heading is the
    // other way: the wash is at whichever end leads away from where it's going.
    ship.wake.setPosition(p.x, p.y).setDepth(depth - 0.5).clear();
    const { x: hx, y: hy } = ship.heading;
    const pace = Math.min(1, ship.speedNow / 5);
    drawWake(ship.wake, (along, across) => this.kit.at(hx * along - hy * across, hy * along + hx * across), ship.length, pace, ship.clock, alpha);
  }

  // The top of its funnel on screen, for the smoke.
  private funnelTop(ship: Ship): Point {
    const at = FUNNEL[ship.kind] ?? { a: 0, z: 20 }, k = SCALE[ship.size];
    const p = iso(ship.pos.x + ship.heading.x * at.a * k, ship.pos.y + ship.heading.y * at.a * k);
    return { x: p.x, y: p.y - at.z * k };
  }
}

// Where each steamer's (first) funnel is: tiles along from its middle, pixels up.
export const FUNNEL: Partial<Record<ShipKind, { a: number; z: number }>> = {
  launch: { a: 0.1, z: 14 }, tug: { a: 0, z: 24 }, lighter: { a: -1, z: 24 }, paddleSteamer: { a: 0.3, z: 27 },
  coaster: { a: -1.6, z: 30 }, freighter: { a: -0.2, z: 36 }, liner: { a: 0.05, z: 42 },
};

// ---------- drawing ----------

// The drawings below are made at a base size and scaled up per size (lengths and
// heights alike), to SHIP_LENGTH: small 2 -> 2.8 tiles, medium 3 -> 3.9, large 5 -> 6.
export const SCALE: Record<ShipSize, number> = { small: 1.4, medium: 1.3, large: 1.2 };
//
// Places on a ship are (a, b, z): tiles along it (+a: its bow), tiles across
// (+b: its right side), pixels above the water. Deck turns them into the
// kit's (u, v, z) for the way it faces.

type P3 = { x: number; y: number; z: number };

export class Deck {
  private kit: Sketch;
  private h: Point;
  readonly g: Phaser.GameObjects.Graphics;
  readonly cargoG: Phaser.GameObjects.Graphics;
  private items: { order: number; draw: () => void }[] = [];
  private k: number; // scale
  private shape = { L: 0, B: 0, nose: 0, high: 0 }; // the hull's half length and beam, its bow's length, its height
  readonly near: number; // which side (+1: right, -1: left) faces the viewer

  constructor(kit: Sketch, heading: Point, g: Phaser.GameObjects.Graphics, cargo: Phaser.GameObjects.Graphics, scale: number) {
    this.kit = kit;
    this.h = heading;
    this.g = g;
    this.cargoG = cargo;
    this.k = scale;
    // The right side (+b) points along (-h.y, h.x): towards you if that goes down the screen.
    this.near = -heading.y + heading.x > 0 ? 1 : -1;
  }

  p(a: number, b: number, z = 0): P3 {
    const k = this.k;
    return { x: (a * this.h.x - b * this.h.y) * k, y: (a * this.h.y + b * this.h.x) * k, z: z * k };
  }

  // A point on screen, relative to the ship's middle.
  at(a: number, b: number, z: number): Phaser.Math.Vector2 {
    const q = this.p(a, b, z);
    return this.kit.at(q.x, q.y, q.z);
  }

  // The hull: a pointed bow, a square stern, its sides a little narrower below.
  // `boot`: the colour of its waterline stripe.
  hull(length: number, beam: number, high: number, color: number, boot: number, deck: number): void {
    const L = length / 2, B = beam / 2, nose = Math.min(beam * 0.9, length * 0.35);
    this.shape = { L, B, nose, high };
    const outline = (k: number, z: number) => [
      this.p(-L * k + (1 - k) * 0.1, -B * k, z), this.p(L - nose, -B * k, z), this.p(L * (0.92 + 0.08 * k), 0, z),
      this.p(L - nose, B * k, z), this.p(-L * k + (1 - k) * 0.1, B * k, z),
    ];
    this.kit.solid(this.g, between(outline(0.82, 0), outline(0.9, 2.5), boot), 0.7);
    this.kit.solid(this.g, between(outline(0.9, 2.5), outline(1, high), color), 0.7);
    const top = outline(0.96, high).map((q) => this.kit.at(q.x, q.y, q.z));
    this.g.fillStyle(deck).fillPoints(top, true);
    // Planking on the deck, along its length.
    this.g.lineStyle(0.6, shade(deck, 0.82), 0.7);
    for (let b = -B * 0.7; b <= B * 0.7 + 0.001; b += B * 0.35) {
      const p = this.at(-L * 0.9, b, high), q = this.at(L - nose, b, high);
      this.g.lineBetween(p.x, p.y, q.x, q.y);
    }
    // On the side you see: a painted line under the rail, and an anchor at the bow.
    const side = this.near * B;
    const sheer = [this.at(-L, side, high - 1.2), this.at(L - nose, side, high - 1.2), this.at(L * 0.96, side * 0.12, high - 1.2)];
    this.g.lineStyle(1.2, color === WHITE ? NAVY : shade(color, 1.6), 0.9).strokePoints(sheer, false);
    const anchorA = L - nose * 0.75;
    const anchor = this.at(anchorA, this.near * this.sideAt(anchorA, high - 2.5), high - 2.5);
    this.g.lineStyle(1, 0x2b2b2b).lineBetween(anchor.x, anchor.y - 2, anchor.x, anchor.y + 2.5).lineBetween(anchor.x - 2, anchor.y + 2, anchor.x + 2, anchor.y + 2);
    // A rail round the deck, on posts.
    const rail = outline(0.97, high + 4).map((q) => this.kit.at(q.x, q.y, q.z));
    this.g.lineStyle(0.7, 0xe9e4d8, 0.9).strokePoints(rail, true);
    for (const [i, q] of top.entries()) this.g.lineBetween(q.x, q.y, rail[i]!.x, rail[i]!.y);
  }

  // How far the hull's side is from its middle line at (a, z): it's a little narrower
  // lower down, and comes to a point over the bow. The same shape as hull() draws.
  private sideAt(a: number, z: number): number {
    const { L, B, nose, high } = this.shape;
    const k = z < 2.5 ? 0.82 + 0.08 * (z / 2.5) : 0.9 + 0.1 * ((z - 2.5) / (high - 2.5));
    const bow = L - nose, tip = L * (0.92 + 0.08 * k);
    return B * k * Math.min(1, Math.max(0, (tip - a) / (tip - bow)));
  }

  // A row of round windows along the hull's near side, from a0 to a1.
  portholes(a0: number, a1: number, z: number): void {
    for (let a = a0; a <= a1 + 0.001; a += 0.3) {
      const q = this.at(a, this.near * this.sideAt(a, z), z);
      this.g.fillStyle(0x24313d).fillCircle(q.x, q.y, 1.1).lineStyle(0.6, BRASS).strokeCircle(q.x, q.y, 1.1);
    }
  }

  // Windows on a cabin's near side (b: its side's distance from the middle).
  windows(a0: number, a1: number, b: number, z0: number, z1: number, step = 0.22): void {
    for (let a = a0; a + step * 0.6 <= a1; a += step) {
      const q = [this.at(a, this.near * b, z0), this.at(a + step * 0.6, this.near * b, z0), this.at(a + step * 0.6, this.near * b, z1), this.at(a, this.near * b, z1)];
      this.g.fillStyle(0x3b5a74).fillPoints(q, true);
    }
  }

  // The cover over a paddle wheel at the side `b` (+/-): a curved strip of boards. The
  // far wheel is hidden behind the ship but for its top, so that one is closed in.
  wheelCover(b: number): void {
    const { hub, inner, outer } = PADDLE, steps = 12, over = 1.16;
    const sign = Math.sign(b), isNear = sign === this.near;
    const arc = (side: number) => Array.from({ length: steps + 1 }, (_, i) => this.onWheel(sign * side, Math.PI * (0.06 + (0.88 * i) / steps), over));
    const back = arc(inner - 0.03), front = arc(outer + 0.03);
    if (!isNear) this.sheet(shade(WHITE, 0.7), back);
    for (let i = 0; i < steps; i++) this.sheet(shade(WHITE, 0.8 + 0.2 * Math.sin((Math.PI * (i + 0.5)) / steps)), [back[i]!, front[i]!, front[i + 1]!, back[i + 1]!]);
    if (!isNear) return;
    const edge = front.map(([a, bb, z]) => this.at(a, bb, z));
    this.g.lineStyle(1.6, RED).strokePoints(edge, false);
    this.pole(0, sign * (inner - 0.05), hub, 0, sign * outer, hub, 2, 0x4a4e55); // the axle
  }

  // The near paddle wheel, turned by `angle`: two iron rims on spokes with wooden
  // paddle boards between them, its lowest part under water; the faster the ship
  // (`speed`, tiles per second), the more water it throws up. On its own layer, so it can turn.
  wheel(g: Phaser.GameObjects.Graphics, angle: number, speed: number): void {
    const pace = wheelTurn(speed) / WHEEL_FASTEST;
    const { hub, inner, outer, count } = PADDLE;
    const dry = (p: [number, number, number]): [number, number, number] => [p[0], p[1], Math.max(0, p[2])]; // what's lower is under water
    const on = (side: number, t: number, out: number) => { const [a, b, z] = dry(this.onWheel(this.near * side, t, out)); return this.at(a, b, z); };
    const turns = Array.from({ length: count }, (_, i) => angle + (i / count) * Math.PI * 2);
    const face = (side: number, color: number, thick: number) => {
      for (const out of [0.98, 0.62]) {
        g.lineStyle(out > 0.9 ? thick : thick * 0.7, color);
        for (let i = 0; i < 28; i++) {
          const a = (i / 28) * Math.PI * 2, b = ((i + 1) / 28) * Math.PI * 2;
          if (this.onWheel(side, a, out)[2] < 0 && this.onWheel(side, b, out)[2] < 0) continue;
          const p = on(side, a, out), q = on(side, b, out);
          g.lineBetween(p.x, p.y, q.x, q.y);
        }
      }
      const axle = this.at(0, this.near * side, hub);
      g.lineStyle(thick * 0.75, color);
      for (const t of turns) { const p = on(side, t, 0.98); g.lineBetween(axle.x, axle.y, p.x, p.y); }
    };

    face(inner, shade(RED, 0.5), 1);
    // The boards, the lowest first: each reaches from rim to rim.
    for (const t of [...turns].sort((a, b) => Math.sin(a) - Math.sin(b))) {
      if (this.onWheel(outer, t, 0.68)[2] < 0) continue;
      const board = [on(inner, t, 0.68), on(outer, t, 0.68), on(outer, t, 1.06), on(inner, t, 1.06)];
      const light = 0.78 + 0.3 * Math.abs(Math.cos(t)); // lying flat, a board catches the light
      g.fillStyle(shade(WOOD_LIGHT, light)).fillPoints(board, true).lineStyle(0.6, shade(WOOD, 0.6)).strokePoints(board, true);
    }
    face(outer, RED, 1.4);
    const axle = this.at(0, this.near * outer, hub);
    g.fillStyle(0x4a4e55).fillCircle(axle.x, axle.y, 2.2).fillStyle(BRASS).fillCircle(axle.x, axle.y, 1.1);

    // Foam where it meets the water, thrown up and trailing behind the more the faster it turns.
    for (let i = 0; i < 7; i++) {
      const a = 0.34 - i * (0.1 + 0.07 * pace), wobble = Math.sin(angle * 3 + i * 2.1);
      const p = this.at(a, this.near * (outer + 0.03), 0.6 + pace * (1.5 + wobble * 1.5));
      g.fillStyle(0xffffff, (0.3 + 0.5 * pace) * (1 - i / 9)).fillEllipse(p.x, p.y, 3.5 + 3 * pace + wobble, 1.6 + 1.6 * pace);
    }
  }

  // A place on a paddle wheel: `t` radians round from dead ahead, `out` of its radius from the hub.
  private onWheel(side: number, t: number, out: number): [number, number, number] {
    return [Math.cos(t) * PADDLE.R * out, side, PADDLE.hub + Math.sin(t) * PADDLE.up * out];
  }

  // A white lifeboat in its davits, on the near side.
  lifeboat(a: number, b: number, z: number): void {
    const s = this.near * b;
    this.box(a - 0.28, s - 0.1, a + 0.28, s + 0.1, z, z + 3, WHITE);
    this.box(a - 0.24, s - 0.08, a + 0.24, s + 0.08, z + 3, z + 4, 0xd9a441);
    for (const da of [-0.3, 0.3]) this.pole(a + da, s, z - 2, a + da, s, z + 7, 0.8, 0x4a4e55);
  }

  // Something on deck. Drawn after the hull, back to front.
  add(a: number, b: number, draw: () => void): void {
    const q = this.p(a, b);
    this.items.push({ order: q.x + q.y, draw });
  }

  box(a0: number, b0: number, a1: number, b1: number, z0: number, z1: number, color: number, g = this.g): void {
    const ring = (z: number) => [this.p(a0, b0, z), this.p(a1, b0, z), this.p(a1, b1, z), this.p(a0, b1, z)];
    this.kit.solid(g, between(ring(z0), ring(z1), color));
  }

  round(a: number, b: number, r: number, z0: number, z1: number, color: number, g = this.g): void {
    const q = this.p(a, b);
    this.kit.prism(g, 12, q.x, q.y, r * this.k, z0 * this.k, r * this.k, z1 * this.k, color);
  }

  pole(a0: number, b0: number, z0: number, a1: number, b1: number, z1: number, width = 1.4, color = 0x7a5532): void {
    const p = this.p(a0, b0, z0), q = this.p(a1, b1, z1);
    this.kit.beam(this.g, [p.x, p.y, p.z], [q.x, q.y, q.z], width, color);
  }

  // A flat sail or panel through these corners.
  sheet(color: number, corners: [number, number, number][], alpha = 1): void {
    const pts = corners.map(([a, b, z]) => { const q = this.p(a, b, z); return this.kit.at(q.x, q.y, q.z); });
    this.g.fillStyle(color, alpha).fillPoints(pts, true);
    this.g.lineStyle(0.8, shade(color, 0.75), alpha).strokePoints(pts, true);
  }

  // Cargo on deck: it's what comes ashore, so it's drawn apart (and hidden once unloaded).
  crates(a0: number, a1: number, beam: number, z: number, colors: number[]): void {
    this.add((a0 + a1) / 2, 0, () => {
      let i = 0;
      for (let a = a0; a + 0.35 <= a1 + 0.01; a += 0.42) {
        for (const b of [-beam / 4, beam / 4]) {
          const color = colors[i++ % colors.length]!;
          this.box(a, b - beam / 5, a + 0.36, b + beam / 5, z, z + 5, color, this.cargoG);
        }
      }
    });
  }

  finish(): void {
    for (const item of this.items.sort((x, y) => x.order - y.order)) item.draw();
  }
}

function between(bottom: P3[], top: P3[], color: number) {
  const faces = [{ points: bottom, color }, { points: top, color }];
  for (let i = 0; i < bottom.length; i++) {
    const j = (i + 1) % bottom.length;
    faces.push({ points: [bottom[i]!, bottom[j]!, top[j]!, top[i]!], color });
  }
  return faces;
}

const WOOD = 0x8f6238, WOOD_LIGHT = 0xb9854f, VARNISH = 0xa8632e, WHITE = 0xf3efe6, BLACK = 0x2b2d31;
const RED = 0xb23a2e, BRASS = 0xd6a94a, NAVY = 0x2f4a6b;
const CARGO = [0xb5452f, 0x2f5d8a, 0x4f7f3a, 0xd09a2e, 0x7a7f86];
// The paddle wheels: their radius in tiles along the ship and in pixels up, their hub's
// height, the two rims' distance from the ship's middle line, and how many boards.
const PADDLE = { R: 0.44, up: 11.5, hub: 6.5, inner: 0.4, outer: 0.56, count: 9 };
const SACKS = [0xc8a36a, 0xb8925a, 0xd6b47a];

export function drawShip(d: Deck, kind: ShipKind): void {
  DRAW_SHIP[kind]?.(d); // a modern one is a picture (Ship.showPicture)
  d.finish();
}

const DRAW_SHIP: Partial<Record<ShipKind, (d: Deck) => void>> = {
  // A fishing boat: a blue hull, a little wheelhouse aft, nets hung from its
  // mast, and fish boxes and floats on deck.
  fishingBoat(d) {
    d.hull(1.9, 0.62, 5, 0x2f6f8f, RED, WOOD_LIGHT);
    d.add(-0.5, 0, () => { d.box(-0.75, -0.2, -0.3, 0.2, 5, 14, WHITE); d.windows(-0.7, -0.3, 0.2, 9, 12); d.box(-0.79, -0.24, -0.26, 0.24, 14, 15.2, 0xd8483a); });
    d.add(0.05, 0, () => {
      d.pole(0.05, 0, 5, 0.05, 0, 29, 1.3, WOOD);
      d.sheet(0x6f8f6a, [[0.05, 0, 25], [0.62, 0, 7], [0.2, 0, 6.5]], 0.5); // the net, drying
      d.pole(0.05, 0, 24, 0.7, 0, 13, 0.9, WOOD);
    });
    d.add(0.4, 0.1, () => { for (const [a, b, c] of [[0.3, 0.12, 0xd9842e], [0.42, 0.04, 0xe3c14d], [0.36, 0.17, 0xd9842e]] as const) d.round(a, b, 0.05, 5, 7.5, c); });
    d.crates(-0.2, 0.1, 0.45, 5, SACKS);
  },
  // A white steam launch with a striped canopy and a brass funnel.
  launch(d) {
    d.hull(1.9, 0.55, 5, WHITE, RED, WOOD_LIGHT);
    d.add(-0.3, 0, () => {
      for (const [a, b] of [[-0.75, -0.18], [-0.75, 0.18], [-0.05, -0.18], [-0.05, 0.18]] as const) d.pole(a, b, 5, a, b, 13, 1, WOOD);
      d.box(-0.82, -0.24, 0.02, 0.24, 13, 14.5, 0xd8483a);
    });
    d.add(0.1, 0, () => d.round(0.1, 0, 0.07, 5, 14, BRASS));
    d.portholes(-0.6, 0.3, 3.2);
    d.crates(0.3, 0.6, 0.4, 5, SACKS);
  },
  // A varnished wooden motorboat with a windscreen and a little flag.
  runabout(d) {
    d.hull(1.9, 0.5, 4, VARNISH, WHITE, 0xd8b483);
    d.add(0.1, 0, () => {
      d.sheet(0xbfe3f0, [[0.15, -0.2, 4], [0.15, 0.2, 4], [0.05, 0.2, 8], [0.05, -0.2, 8]], 0.75);
      d.box(-0.55, -0.2, -0.15, 0.2, 4, 6, 0x8a3b2e);
    });
    d.add(-0.9, 0, () => { d.pole(-0.9, 0, 4, -0.9, 0, 12, 0.8, WOOD); d.sheet(NAVY, [[-0.9, 0, 12], [-1.2, 0, 11], [-0.9, 0, 9]]); });
    d.crates(-0.75, -0.4, 0.36, 4, CARGO.slice(0, 2));
  },
  // A pilot boat: a dark blue motor boat with a tall wheelhouse, a mast with the
  // pilot flag, and a white band.
  pilotBoat(d) {
    d.hull(2, 0.6, 6, NAVY, WHITE, 0x9a8264);
    d.add(-0.05, 0, () => {
      d.box(-0.45, -0.22, 0.3, 0.22, 6, 15, WHITE);
      d.windows(-0.4, 0.25, 0.22, 10, 13, 0.16);
      d.box(-0.5, -0.26, 0.35, 0.26, 15, 16.5, NAVY);
    });
    d.add(0.45, 0, () => { d.pole(0.45, 0, 6, 0.45, 0, 26, 1.1, 0x4a4e55); d.sheet(RED, [[0.45, 0, 26], [0.45, 0, 22], [0.75, 0, 22], [0.75, 0, 26]]); d.sheet(WHITE, [[0.45, 0, 26], [0.45, 0, 24], [0.75, 0, 24], [0.75, 0, 26]]); });
    d.portholes(-0.7, 0.5, 3.6);
    d.crates(-0.85, -0.55, 0.44, 6, SACKS);
  },
  // A black steam tug: a big wheelhouse, a fat red funnel with a black top, fenders.
  tug(d) {
    d.hull(2.7, 0.85, 7, BLACK, RED, 0x9a7a55);
    d.add(0.2, 0, () => {
      d.box(-0.45, -0.3, 0.55, 0.3, 7, 16, WHITE);
      d.windows(-0.35, 0.5, 0.3, 10, 13.5);
      d.box(0.15, -0.28, 0.55, 0.28, 16, 22, WHITE);
      d.sheet(0x34485c, [[0.55, -0.2, 17], [0.55, 0.2, 17], [0.55, 0.2, 20.5], [0.55, -0.2, 20.5]]);
    });
    d.portholes(-1, 0.6, 4);
    d.add(0, 0, () => { d.round(0, 0, 0.17, 16, 26, RED); d.round(0, 0, 0.18, 26, 29, BLACK); });
    for (const a of [-0.9, -0.3, 0.4]) d.add(a, 0.45, () => d.round(a, 0.44, 0.08, 3, 6, 0x5a4636));
    d.crates(-1.25, -0.75, 0.6, 7, CARGO.slice(1, 4));
  },
  // A steam lighter: a low, broad hull with an open hold full of cargo, a
  // derrick mast forward, and its wheelhouse and funnel right aft.
  lighter(d) {
    d.hull(3, 0.9, 6, 0x5a4a3a, RED, 0x8f7a60);
    d.add(-0.2, 0, () => d.box(-0.75, -0.36, 0.85, 0.36, 6, 8, 0x3f362c)); // the hold's coaming
    d.crates(-0.7, 0.8, 0.7, 8, CARGO);
    d.add(1.05, 0, () => { d.pole(1.05, 0, 6, 1.05, 0, 30, 1.6, 0x4a4e55); d.pole(1.05, 0, 10, 0.2, 0.05, 24, 1.1, 0x4a4e55); });
    d.add(-1.2, 0, () => {
      d.box(-1.45, -0.32, -0.9, 0.32, 6, 15, 0x6f7780);
      d.windows(-1.4, -0.95, 0.32, 10, 13, 0.16);
    });
    d.add(-1, 0, () => { d.round(-1, 0, 0.13, 15, 24, BLACK); d.round(-1, 0, 0.14, 19, 21, RED); });
    d.portholes(-1.3, -0.95, 3.8);
  },
  // A paddle steamer: paddle boxes on both sides, two tall thin funnels, a long deckhouse.
  paddleSteamer(d) {
    d.hull(3, 0.75, 6, WHITE, BLACK, WOOD_LIGHT);
    // The paddle boxes: a half-round housing over the wheel on each side, as tall as
    // the deckhouse, with the slats of the wheel showing as rays on the side you see.
    for (const b of [-1, 1]) d.add(0, b * 0.5, () => d.wheelCover(b));
    d.add(-0.2, 0, () => { d.box(-1, -0.28, 0.7, 0.28, 6, 13, 0xf6e7c6); d.windows(-0.95, 0.65, 0.28, 8, 11.5, 0.18); });
    d.portholes(-1.3, 1, 3.6);
    d.add(0.3, 0, () => { d.round(0.3, 0, 0.09, 13, 30, BLACK); d.round(0.3, 0, 0.1, 22, 25, 0xe3c14d); });
    d.add(-0.4, 0, () => { d.round(-0.4, 0, 0.09, 13, 30, BLACK); d.round(-0.4, 0, 0.1, 22, 25, 0xe3c14d); });
    d.crates(0.85, 1.15, 0.5, 6, SACKS);
  },
  // A grey coastal steamer: holds and cargo forward, a derrick, the bridge and funnel aft.
  coaster(d) {
    d.hull(4.9, 1, 8, 0x6f7780, RED, 0x8f7a60);
    d.crates(-0.4, 1.7, 0.8, 8, CARGO);
    d.add(0.8, 0, () => { d.pole(0.8, 0, 8, 0.8, 0, 40, 1.8, 0x4a4e55); d.pole(0.8, 0, 14, 1.6, 0.1, 30, 1.2, 0x4a4e55); });
    d.portholes(-2.2, 1.9, 5);
    d.add(-1.5, 0, () => {
      d.box(-2.1, -0.38, -1.05, 0.38, 8, 18, WHITE);
      d.windows(-2, -1.1, 0.38, 12, 15.5);
      d.lifeboat(-1.9, 0.5, 19);
      d.box(-1.6, -0.35, -1.1, 0.35, 18, 25, WHITE);
      d.sheet(0x34485c, [[-1.1, -0.25, 20], [-1.1, 0.25, 20], [-1.1, 0.25, 23], [-1.1, -0.25, 23]]);
    });
    d.add(-1.6, 0, () => { d.round(-1.6, 0, 0.17, 18, 30, BLACK); d.round(-1.6, 0, 0.18, 24, 27, RED); });
  },
  // A big tramp freighter: black with a red boot-top, a bridge amidships, holds
  // and stacked containers fore and aft, two masts with derricks, a tall banded funnel.
  freighter(d) {
    d.hull(5, 1.1, 10, BLACK, RED, 0x9a8264);
    d.crates(0.6, 2, 0.9, 10, CARGO);
    d.crates(-2.15, -0.9, 0.9, 10, CARGO.slice(1));
    for (const a of [1.3, -1.5]) d.add(a, 0, () => { d.pole(a, 0, 10, a, 0, 48, 2, 0x4a4e55); d.pole(a, 0, 16, a + (a > 0 ? 0.8 : -0.8), 0.05, 32, 1.2, 0x4a4e55); });
    d.portholes(-2.2, 2, 6);
    d.add(-0.1, 0, () => {
      d.box(-0.6, -0.45, 0.4, 0.45, 10, 21, WHITE);
      d.windows(-0.55, 0.35, 0.45, 14, 17.5, 0.18);
      d.lifeboat(-0.75, 0.58, 18);
      d.box(-0.25, -0.42, 0.4, 0.42, 21, 28, WHITE);
      d.sheet(0x34485c, [[0.4, -0.3, 23], [0.4, 0.3, 23], [0.4, 0.3, 26], [0.4, -0.3, 26]]);
    });
    d.add(-0.2, 0, () => { d.round(-0.2, 0, 0.2, 21, 36, BLACK); d.round(-0.2, 0, 0.21, 28, 32, 0xe3c14d); });
  },
  // A cargo liner: a long white-banded hull, two raked funnels, three decks of
  // cabins amidships with lifeboats, holds of containers fore and aft, derrick masts.
  liner(d) {
    d.hull(5, 1.1, 11, 0x2a3a4f, RED, 0xa08a6a);
    d.crates(1, 2.05, 0.9, 11, CARGO);
    d.crates(-2.2, -1.3, 0.9, 11, CARGO.slice(2).concat(CARGO.slice(0, 2)));
    for (const a of [1.6, -1.75]) d.add(a, 0, () => { d.pole(a, 0, 11, a, 0, 46, 2, 0x4a4e55); d.pole(a, 0, 17, a + (a > 0 ? 0.6 : -0.6), 0.05, 32, 1.2, 0x4a4e55); });
    d.add(-0.1, 0, () => {
      d.box(-1.05, -0.48, 0.85, 0.48, 11, 19, WHITE);
      d.windows(-1, 0.8, 0.48, 13.5, 16.5, 0.2);
      d.lifeboat(-0.75, 0.6, 19);
      d.lifeboat(0.15, 0.6, 19);
      d.box(-0.85, -0.42, 0.7, 0.42, 19, 25, WHITE);
      d.windows(-0.8, 0.65, 0.42, 20.5, 23.5, 0.2);
      d.box(0.25, -0.38, 0.7, 0.38, 25, 31, WHITE);
      d.sheet(0x34485c, [[0.7, -0.3, 27], [0.7, 0.3, 27], [0.7, 0.3, 29.5], [0.7, -0.3, 29.5]]);
    });
    for (const a of [-0.55, 0.05]) d.add(a, 0, () => { d.round(a, 0, 0.19, 25, 42, 0xb23a2e); d.round(a, 0, 0.2, 38, 42, BLACK); });
    d.portholes(-2.2, 2.1, 7);
  },
};
