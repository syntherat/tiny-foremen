// The cars, taxis and people before an airport's doors, as pictures (docs/airport.md); shared/city/dropOff.ts drives them.
import type * as Phaser from 'phaser';
import type { Light } from '../../shared/daylight.ts';
import type { AirportLevel } from '../../shared/city/airport.ts';
import type { Placed } from '../../shared/city/airportSite.ts';
import { DropOff, type Caller, type Walker } from '../../shared/city/dropOff.ts';
import { folkFrame, FOLK_SHOWS, type FolkSheet } from '../../shared/city/folk.ts';
import { facingOf } from '../../shared/walk.ts';
import { iso } from '../iso.ts';
import { UNIT } from './foreman.ts';
import type { Side } from './side.ts';
import { put, sheetOf, SIZE } from './townspeople.ts';
import type { Card } from './turn.ts';
import { Vehicle } from './vehicle.ts';

const ROUND = 60, SMALL = 0.3; // pixels round the screen where they are drawn already; zoomed out further than this, nobody is seen on foot

export class Arrivals {
  private readonly scene: Phaser.Scene;
  private readonly placed: Placed;
  private readonly goes: DropOff;
  private readonly cars = new Map<Caller, Vehicle>();
  private readonly people = new Map<Walker, { image: Phaser.GameObjects.Image; dir: number }>();
  private sheet?: FolkSheet;
  private side?: Side;
  private glow = 0;

  constructor(scene: Phaser.Scene, placed: Placed, level: AirportLevel, seed: number) {
    this.scene = scene; this.placed = placed; this.goes = new DropOff(placed.airport, level, seed);
    sheetOf(scene, 'townspeople').then(s => { this.sheet = s; }, () => { /* said already */ });
  }

  onto(side: Side): void { if (side === this.side) return; this.side = side; side.take([...[...this.cars.values()].flatMap(v => v.objects), ...[...this.people.values()].map(p => p.image)]); }

  update(dt: number, side: Side, cam: Phaser.Cameras.Scene2D.Camera, light: Light, hour: number, time: number): void {
    this.onto(side); this.goes.update(dt, hour); this.glow = light.glow;
    const { worldView: v, zoom } = cam, { placed, goes, sheet } = this, out = (p: { x: number; y: number }) => p.x < v.x - ROUND || p.x > v.right + ROUND || p.y < v.y - ROUND || p.y > v.bottom + ROUND;
    for (const c of goes.cars) {
      const pose = goes.pose(c), at = side.by.point(placed.tile(pose)), way = side.by.step(placed.step({ x: Math.sin(pose.head), y: Math.cos(pose.head) })); let car = this.cars.get(c);
      if (out(iso(at.x, at.y))) { car?.show(false); continue; }
      if (!car) { this.cars.set(c, car = new Vehicle(this.scene, c.kind, c.paint)); side.take(car.objects); }
      car.tint(light.tint); car.show(true); car.far(zoom < 0.7);
      car.place(at, Math.atan2(way.x, way.y), light.glow, time, { brake: c.brake, turn: c.turn }); car.fade(goes.seen(c));
    }
    for (const [c, car] of this.cars) if (!goes.cars.includes(c)) { car.destroy(); this.cars.delete(c); }
    if (sheet && zoom > SMALL) for (const w of goes.walkers) {
      const at = side.by.point(placed.tile(goes.on(w))), p = iso(at.x, at.y), way = side.by.step(placed.step({ x: w.to.x - w.from.x, y: w.to.y - w.from.y })); let o = this.people.get(w);
      if (!o) { this.people.set(w, o = { image: this.scene.add.image(0, 0, 'townspeople', 0).setScale(UNIT * SIZE / sheet.tall), dir: 3 }); side.take([o.image]); }
      o.dir = facingOf(way.x, way.y, o.dir); put(o.image, sheet, folkFrame(sheet, FOLK_SHOWS, w.who, 'walk', o.dir, w.walked * 2.6));
      o.image.setPosition(p.x, p.y).setDepth(at.x + at.y + 0.02).setTint(light.tint).setAlpha(Math.max(0, Math.min(1, w.walked / 0.1, (w.long - w.walked) / 0.1))).setVisible(!out(p));
    }
    for (const [w, { image }] of this.people) if (!goes.walkers.includes(w) || zoom <= SMALL) { image.destroy(); this.people.delete(w); }
  }

  // As they are now, for the live turn.
  cards(): Card[] {
    const { placed, goes } = this;
    return [...[...this.cars].filter(([, v]) => v.visible).flatMap(([c, v]) => { const p = goes.pose(c), w = placed.step({ x: Math.sin(p.head), y: Math.cos(p.head) }); return v.cards(placed.tile(p), w, 0, this.glow); }),
      ...[...this.people].filter(([, p]) => p.image.visible).map(([w, { image: { frame, scaleX, originX, originY } }]) => ({ at: placed.tile(goes.on(w)), up: 0, frame, scale: scaleX, originX, originY }))];
  }
  destroy(): void { for (const v of this.cars.values()) v.destroy(); for (const p of this.people.values()) p.image.destroy(); this.cars.clear(); this.people.clear(); }
}
