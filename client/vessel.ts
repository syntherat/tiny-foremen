// A ship that sails freely, in any direction: one that roams (client/rovers.ts) or a
// ferry (client/ferries.ts). It knows where it is, which way it points, and how to
// draw itself there with its wake and smoke; its owner decides where it goes.

import * as Phaser from 'phaser';
import { puff } from './construction.ts';
import { depthOf, iso } from './iso.ts';
import { Deck, drawShip, FUNNEL, isModernShip, SCALE, showShipPicture, STEAMERS, wheelTurn, type ShipKind } from './ships.ts';
import type { Sketch } from './structures.ts';
import { drawWake } from './wake.ts';
import { SHIP_LENGTH, type ShipSize } from '../shared/harbour.ts';
import type { Point } from '../shared/town.ts';

const DIRECTIONS = 48; // it's drawn again each time it turns by this part of a circle

export class Vessel {
  readonly kind: ShipKind;
  readonly size: ShipSize;
  pos: Point; // its middle, in tiles
  angle = Math.random() * Math.PI * 2; // which way it points: 0 = +x
  off = 0; //  tiles it bears off to the right of its line
  age = 0; //  seconds
  readonly body: Phaser.GameObjects.Graphics;
  private scene: Phaser.Scene;
  private kit: Sketch;
  private wheel: Phaser.GameObjects.Graphics;
  private cargo: Phaser.GameObjects.Graphics;
  private wake: Phaser.GameObjects.Graphics;
  private deck: Deck | null = null;
  private drawn = -1; // which of DIRECTIONS
  private picture: Phaser.GameObjects.Image | null = null; // a modern ship's (shared with the harbour's ships: client/ships.ts)
  private pictureAt = { x: 0, y: 0, length: 0 };
  private wheelAngle = 0;
  private sinceSmoke = 0;

  constructor(scene: Phaser.Scene, kit: Sketch, kind: ShipKind, size: ShipSize, at: Point) {
    this.scene = scene;
    this.kit = kit;
    this.kind = kind;
    this.size = size;
    this.pos = { ...at };
    this.wake = scene.add.graphics();
    this.body = scene.add.graphics();
    this.wheel = scene.add.graphics();
    this.cargo = scene.add.graphics();
    if (isModernShip(kind)) this.picture = scene.add.image(0, 0, '__DEFAULT');
  }

  destroy(): void {
    for (const o of this.objects) o.destroy();
  }

  private get objects(): Phaser.GameObjects.GameObject[] {
    return [this.wake, this.body, this.wheel, this.cargo, ...(this.picture ? [this.picture] : [])];
  }

  // Turn towards this angle, by at most `most` radians.
  turnTo(wanted: number, most: number): void {
    const turn = angleBetween(this.angle, wanted);
    this.angle += Math.sign(turn) * Math.min(Math.abs(turn), most);
  }

  // Go `step` tiles along the line, taking off it what's behind.
  sailAlong(line: Point[], step: number): void {
    while (step > 0 && line.length > 0) {
      const to = line[0]!, far = apart(this.pos, to);
      if (far <= step) {
        this.pos = { ...to };
        line.shift();
        step -= far;
      } else {
        this.pos = { x: this.pos.x + ((to.x - this.pos.x) / far) * step, y: this.pos.y + ((to.y - this.pos.y) / far) * step };
        step = 0;
      }
    }
  }

  // Where a place on it is on screen: `along` towards the bow, `across` to its right
  // (tiles at its drawing's base size), `z` pixels up.
  onDeck(along: number, across: number, z: number): Point {
    const k = SCALE[this.size], c = Math.cos(this.angle), s = Math.sin(this.angle);
    const at = this.kit.at((c * along - s * across) * k, (s * along + c * across) * k, z * k);
    return { x: this.body.x + at.x, y: this.body.y + at.y };
  }

  // `speed`: tiles per second, for its wheel; `pace`: how hard it goes, 0 to 1, for its
  // wake; `steaming`: smoke from its funnel. `view`: the camera's worldView.
  draw(dt: number, view: Phaser.Geom.Rectangle, speed: number, pace: number, steaming: boolean): void {
    this.age += dt;
    // To the right of its line, seen along its heading.
    const x = this.pos.x - Math.sin(this.angle) * this.off, y = this.pos.y + Math.cos(this.angle) * this.off;
    const p = iso(x, y);
    const bob = Math.sin(this.age * 1.9) * (this.size === 'large' ? 0.6 : 1.1);
    const depth = depthOf(Math.floor(x), Math.floor(y)) + 0.6;
    const alpha = Math.min(1, this.age / 2);
    this.body.setPosition(p.x, p.y + bob).setDepth(depth).setAlpha(alpha); // always: someone may be on deck

    const seen = p.x > view.x - 150 && p.x < view.right + 150 && p.y > view.y - 100 && p.y < view.bottom + 150;
    for (const o of this.objects) (o as Phaser.GameObjects.Graphics).setVisible(seen);
    if (!seen) return;

    const facing = ((Math.round((this.angle / (Math.PI * 2)) * DIRECTIONS) % DIRECTIONS) + DIRECTIONS) % DIRECTIONS;
    if (this.picture) {
      if (facing !== this.drawn) {
        this.drawn = facing;
        this.pictureAt = showShipPicture(this.picture, this.kind, this.size, this.angle);
      }
      const at = iso(x + this.pictureAt.x, y + this.pictureAt.y);
      this.picture.setPosition(at.x, at.y + bob).setDepth(depth).setAlpha(alpha);
    } else if (facing !== this.drawn) {
      this.drawn = facing;
      const a = (facing / DIRECTIONS) * Math.PI * 2;
      this.body.clear();
      this.cargo.clear();
      this.deck = new Deck(this.kit, { x: Math.cos(a), y: Math.sin(a) }, this.body, this.cargo, SCALE[this.size]);
      drawShip(this.deck, this.kind);
    }
    if (this.kind === 'paddleSteamer') {
      this.wheelAngle -= wheelTurn(speed) * dt;
      this.deck!.wheel(this.wheel.clear(), this.wheelAngle, speed);
    }
    this.wheel.setPosition(p.x, p.y + bob).setDepth(depth + 0.005).setAlpha(alpha);
    this.cargo.setPosition(p.x, p.y + bob).setDepth(depth + 0.01).setAlpha(alpha);

    // Its wake (client/wake.ts): propeller wash and the V behind it, the harder it goes the more.
    const wake = this.wake.setPosition(p.x, p.y).setDepth(depth - 0.5).clear();
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    drawWake(wake, (along, across) => this.kit.at(c * along - s * across, s * along + c * across), this.picture ? this.pictureAt.length : SHIP_LENGTH[this.size], pace, this.age, alpha);
    if (!STEAMERS.has(this.kind) || !steaming) return;
    this.sinceSmoke += dt;
    if (this.sinceSmoke < 0.8) return;
    this.sinceSmoke = 0;
    const { a, z } = FUNNEL[this.kind] ?? { a: 0, z: 20 }, top = this.onDeck(a, 0, z);
    puff(this.scene, top.x, top.y, depth + 0.5, 0x7a7a7a, 14, 2000, 0.4);
  }
}

export const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// The shortest turn from one angle to another, -PI to PI.
export function angleBetween(a: number, b: number): number {
  const d = (b - a) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
}

// The place this far along the line from here (its end, if it's shorter).
export function pointAlong(line: Point[], from: Point, far: number): Point {
  let at = from;
  for (const p of line) {
    const d = apart(at, p);
    if (d >= far) return { x: at.x + ((p.x - at.x) / d) * far, y: at.y + ((p.y - at.y) / d) * far };
    far -= d;
    at = p;
  }
  return at;
}

// How long the line still is, but no need to count past `most`.
export function lengthOf(line: Point[], from: Point, most: number): number {
  let sum = 0, at = from;
  for (const p of line) {
    sum += apart(at, p);
    if (sum > most) return most;
    at = p;
  }
  return sum;
}
