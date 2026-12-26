// The trains of the 3D city (docs/trains.md): the ones that run in shared/city/trains.ts, each car the model its pictures
// were made from (scripts/render/trainModels.ts), in the colour of its line, with its lamps.
import * as THREE from 'three';
import { CELL } from '../../shared/city/planGrid.ts';
import type { Trains } from '../../shared/city/trains.ts';
import type { CityView } from '../../shared/city/view.ts';
import { AGES, type TrainSheets } from '../../shared/trains.ts';
import { GLOW, PX, type Lights } from './lights.ts';
import { Stock } from './stock.ts';

const RAIL = 0.6 / 58.8, LAMP = 5 / 58.8, WHITE = 0xfff1c4, RED = 0xff3a2a, GOODS = 0x5b4636; // cells up; as client/city/trains.ts
const KINDS = [...AGES, 'goods'], up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);

export class Rolling {
  readonly stock = new Stock('train', true); // train:car:colour
  private readonly sheets: TrainSheets;
  private readonly m = new THREE.Matrix4(); private readonly at = new THREE.Vector3(); private readonly turn = new THREE.Quaternion();
  constructor(sheets: TrainSheets) { this.sheets = sheets; }

  private looks(view: CityView, goods: boolean, line: number): { train: number; colour: number } {
    return goods ? { train: KINDS.length - 1, colour: GOODS } : { train: Math.min(4, view.townLevel), colour: parseInt((view.routes?.[line]?.colour ?? '#888888').slice(1), 16) };
  }
  private nameOf(train: number, row: number, colour: number): string { return `${train}:${this.sheets[KINDS[train]!]!.cars.findIndex(c => c.row === row)}:${colour}`; }
  // Those in view (a circle, in tiles).
  update(trains: Trains, view: CityView, lights: Lights, x: number, y: number, reach: number, level: number): void {
    this.stock.begin(level);
    for (const t of trains.all) {
      const middle = trains.middle(t); if (t.seen < 0.01 || Math.hypot(middle.x - x, middle.y - y) > reach + t.long / 2) continue;
      const { train, colour } = this.looks(view, !!t.goods, t.way.line), sheet = this.sheets[KINDS[train]!]!, last = sheet.cars.length - 1, turned = trains.backwards(t);
      let ahead = t.long / 2;
      sheet.cars.forEach(({ row, back }, i) => {
        const { long } = sheet.rows[row]!, { at, way } = trains.car(t, ahead - long / 2, long), sign = back ? -1 : 1;
        ahead -= long + sheet.gap;
        this.stock.put(this.nameOf(train, row, colour), this.m.compose(this.at.set(at.x / CELL, RAIL, at.y / CELL), this.turn.setFromAxisAngle(up, Math.atan2(way.x * sign, way.y * sign)), one), t.seen);
        // White in front, red behind.
        for (const end of [0, 1]) if (i === (end ? last : 0)) {
          const out = end ? -1 : 1, front = (end === 0) !== turned, faces = { x: way.x * out, y: way.y * out };
          lights.add(GLOW, (at.x + faces.x * long / 2) / CELL, LAMP, (at.y + faces.y * long / 2) / CELL, (front ? 26 : 13) / PX, front ? WHITE : RED, 0, (front ? 0.95 : 0.75) * t.seen, faces);
        }
      });
    }
    this.stock.done();
  }
  async warm(trains: Trains, view: CityView): Promise<void> {
    await this.stock.warm(new Set(trains.all.flatMap(t => { const { train, colour } = this.looks(view, !!t.goods, t.way.line); return this.sheets[KINDS[train]!]!.cars.map(c => this.nameOf(train, c.row, colour)); })));
  }
}
