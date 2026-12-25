// The trains on the screen (docs/trains.md): a picture for every car near the camera, of all the trains there
// are (shared/city/trains.ts), and the signals, which change with them.
import { ART_AT } from '../artAt.ts';
import * as Phaser from 'phaser';
import type { Barriers } from '../../shared/city/barriers.ts';
import type { When } from '../../shared/city/day.ts';
import type { Scenery } from '../../shared/city/scenery.ts';
import { blockOf, depthOf, type Block } from '../../shared/city/slices.ts';
import { Trains, type Pose, type Train } from '../../shared/city/trains.ts';
import type { CityView } from '../../shared/city/view.ts';
import type { Light } from '../../shared/daylight.ts';
import type { Point } from '../../shared/town.ts';
import { AGES, HEADINGS, lengthOf, SHARP, type TrainSheet, type TrainSheets } from '../../shared/trains.ts';
import { iso } from '../iso.ts';
import { lampGlow } from './night.ts';
import type { Side } from './side.ts';
import { TrainArt } from './trainArt.ts';
import type { Card } from './turn.ts';

const ROUND = 60; //  pixels round the screen where they are drawn already
const HIDDEN = 180; // and this far from it a train may come or go
const RAIL = 0.6; //  pixels the rails lie above the ground
const LAMP = 5; //    pixels up to its lamps
const WHITE = 0xfff1c4, RED = 0xff3a2a, GOODS = '#5b4636';

type Car = { body: Phaser.GameObjects.Image; lit: Phaser.GameObjects.Image; pose: Pose };
type Shown = { cars: Car[]; lamps: Phaser.GameObjects.Image[]; ends?: { at: Point; faces: Point; colour: number; wide: number }[]; key?: string };

export function loadTrains(scene: Phaser.Scene, base = ART_AT): void { scene.load.json('trains', base + 'trains/trains.json'); }

export class Rails {
  readonly trains: Trains;
  private readonly sheets: TrainSheets;
  private readonly art: TrainArt;
  private readonly shown = new Map<Train, Shown>();
  private readonly scene: Phaser.Scene;
  private view: CityView;
  private side?: Side;
  private scenery: Scenery;
  private platforms: Block[] = []; // of the side shown

  constructor(scene: Phaser.Scene, view: CityView, scenery: Scenery, when: When, bars?: Barriers) {
    this.scene = scene; this.view = view; this.scenery = scenery; this.art = new TrainArt(scene);
    this.sheets = scene.cache.json.get('trains') as TrainSheets;
    this.trains = new Trains(view, scenery.signals, this.lengths(view), when, bars);
  }
  private age(view: CityView): string { return AGES[Math.min(4, view.townLevel) as 0]; }
  private lengths(view: CityView) { return { line: lengthOf(this.sheets[this.age(view)]!), goods: lengthOf(this.sheets.goods!) }; }

  // The city as it is after it grew.
  setCity(view: CityView, scenery: Scenery): void {
    this.view = view; this.scenery = scenery;
    this.trains.lengths = this.lengths(view);
    this.trains.setCity(view, scenery.signals);
    this.sweep();
  }
  private sweep(): void { for (const [t, s] of this.shown) if (t.gone) { for (const o of this.objects(s)) o.destroy(); this.shown.delete(t); } }
  private objects(s: Shown): Phaser.GameObjects.Image[] { return [...s.cars.flatMap(c => [c.body, c.lit]), ...s.lamps]; }

  // `held`: the view is turning, and every train waits.
  update(dt: number, side: Side, camera: Phaser.Cameras.Scene2D.Camera, light: Light, when: When, held: boolean): void {
    const { trains } = this, { left, right, top, bottom } = camera.worldView, spot = (q: Point) => { const p = side.by.point(q); return iso(p.x, p.y); };
    trains.when = when;
    trains.unseen = q => { const p = spot(q); return p.x < left - HIDDEN || p.x > right + HIDDEN || p.y < top - HIDDEN || p.y > bottom + HIDDEN; };
    if (!held) trains.update(dt);
    this.sweep();
    if (side !== this.side) { this.platforms = this.scenery.stations.filter(s => !s.over).map(s => blockOf(side.by.rect(s.rect))); this.side = side; for (const s of this.shown.values()) side.take(this.objects(s)); }
    side.signal(trains.lights);
    for (const t of trains.all) {
      const id = t.goods ? 'goods' : this.age(this.view), sheet = this.sheets[id]!, middle = spot(trains.middle(t)), reach = ROUND + t.long * 16;
      let s = this.shown.get(t);
      if (middle.x < left - reach || middle.x > right + reach || middle.y < top - reach || middle.y > bottom + reach) { if (s?.cars[0]?.body.visible) for (const o of this.objects(s)) o.setVisible(false); continue; }
      const key = this.art.texture(id, sheet, t.goods ? GOODS : this.view.routes?.[t.way.line]?.colour ?? '#888888');
      if (!key) continue;
      if (!s) { s = this.make(sheet, key); this.shown.set(t, s); side.take(this.objects(s)); }
      this.place(t, s, sheet, side, light, light.glow > 0.02 ? this.art.lit(id, sheet) : undefined);
    }
  }

  private make(sheet: TrainSheet, key: string): Shown {
    const { scene } = this, lamp = () => scene.add.image(0, 0, lampGlow(scene)).setBlendMode(Phaser.BlendModes.ADD).setVisible(false).setData('light', 1);
    return { lamps: [lamp(), lamp()], cars: sheet.cars.map(() => ({ body: scene.add.image(0, 0, key, '0:0').setScale(1 / SHARP), lit: scene.add.image(0, 0, key, '0:0').setScale(1 / SHARP).setVisible(false).setData('light', 1), pose: { at: { x: 0, y: 0 }, way: { x: 0, y: 1 } } })) };
  }

  private place(t: Train, s: Shown, sheet: TrainSheet, side: Side, { tint, glow }: Light, lit: string | undefined): void {
    const { trains } = this, turnBy = Math.PI * 2 / HEADINGS;
    let ahead = t.long / 2;
    s.cars.forEach((c, i) => {
      const { row, back } = sheet.cars[i]!, { long, at } = sheet.rows[row]!;
      c.pose = trains.car(t, ahead - long / 2, long);
      ahead -= long + sheet.gap;
      const way = side.by.step(c.pose.way), q = side.by.point(c.pose.at), p = iso(q.x, q.y), sign = back ? -1 : 1, heading = Math.atan2(way.x * sign, way.y * sign), k = ((Math.round(heading / turnBy) % HEADINGS) + HEADINGS) % HEADINGS;
      const [, , w, h, midX, midY] = at[k]!, name = `${row}:${k}`;
      // Turned the little that is left between two headings, so the cars keep in line on a bend.
      const is = iso(way.x * sign, way.y * sign), drawn = iso(Math.sin(k * turnBy), Math.cos(k * turnBy)), rest = Math.atan2(is.y, is.x) - Math.atan2(drawn.y, drawn.x), spin = Math.atan2(Math.sin(rest), Math.cos(rest));
      const depth = depthOf(q, way, long, this.platforms);
      for (const image of lit ? [c.body, c.lit] : [c.body]) {
        if (image === c.lit && lit && image.texture.key !== lit) image.setTexture(lit, name);
        image.setFrame(name, true, false).setOrigin(midX / w, midY / h).setPosition(p.x, p.y - RAIL).setRotation(spin).setDepth(depth + (image === c.lit ? 0.01 : 0)).setVisible(true).setAlpha(t.seen * (image === c.lit ? glow : 1));
      }
      c.body.setTint(tint);
      if (!lit) c.lit.setVisible(false);
    });
    // Its lamps: white in front, red behind.
    const turned = trains.backwards(t);
    s.ends = [];
    s.lamps.forEach((lamp, end) => {
      const c = s.cars[end ? s.cars.length - 1 : 0]!, { long } = sheet.rows[sheet.cars[end ? s.cars.length - 1 : 0]!.row]!, out = end ? -1 : 1, way = side.by.step(c.pose.way), q = side.by.point(c.pose.at);
      const p = iso(q.x + way.x * out * long / 2, q.y + way.y * out * long / 2), front = (end === 0) !== turned, faces = (way.x + way.y) * out > -0.1, { at, way: on } = c.pose;
      s.ends!.push({ at: { x: at.x + on.x * out * long / 2, y: at.y + on.y * out * long / 2 }, faces: { x: on.x * out, y: on.y * out }, colour: front ? WHITE : RED, wide: front ? 26 : 13 });
      lamp.setVisible(faces && glow > 0.02).setPosition(p.x, p.y - LAMP).setDisplaySize(front ? 26 : 13, front ? 26 : 13).setTint(front ? WHITE : RED).setAlpha(glow * (front ? 0.95 : 0.75) * t.seen).setDepth(c.body.depth + 0.015);
    });
  }

  // Those on the screen as they stand, for the live turn: each car, and its lit windows.
  cards(glow: number): Card[] {
    return [...this.shown].filter(([, s]) => s.cars[0]!.body.visible).flatMap(([t, s]) => {
      const sheet = this.sheets[t.goods ? 'goods' : this.age(this.view)]!;
      const lamps = glow > 0.02 ? (s.ends ?? []).map(({ at, faces, colour, wide }, i): Card => { const { frame } = s.lamps[i]!; return { at, up: LAMP, frame, originX: 0.5, originY: 0.5, scale: wide / frame.width, glow: { colour, faces, alpha: glow * (colour === WHITE ? 0.95 : 0.75) * t.seen } }; }) : [];
      return [...lamps, ...s.cars.flatMap(({ body, lit, pose: { at, way } }, i) => {
        const { row, back } = sheet.cars[i]!, sign = back ? -1 : 1;
        return [body, lit].filter(o => o.visible).map(({ texture, frame, originX, originY }) => ({
          at, up: RAIL, frame, originX, originY, scale: 1 / SHARP, ...(texture.key === body.texture.key ? {} : { lit: true }),
          heads: { way: { x: way.x * sign, y: way.y * sign }, of: HEADINGS, long: sheet.rows[row]!.long, leans: true, shot: (k: number) => { const [, , w, h, midX, midY] = sheet.rows[row]!.at[k]!; return { frame: texture.get(`${row}:${k}`), originX: midX / w, originY: midY / h }; } },
        }));
      })];
    });
  }
}
