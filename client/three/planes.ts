// The airport's planes, tugs and trucks in the 3D city (docs/airport.md), where client/city/onField.ts has them, as their
// models (scripts/render/planeModels.ts, airportModels.ts), with a plane's lamps while it moves.
import * as THREE from 'three';
import { CELL } from '../../shared/city/planGrid.ts';
import type { CityView } from '../../shared/city/view.ts';
import { OnField } from '../city/onField.ts';
import { SOFT, type Lights } from './lights.ts';
import { Stock } from './stock.ts';

const one = new THREE.Vector3(1, 1, 1);

export class Flying {
  readonly field: OnField;
  // A plane is kind:colour:gear, a helper has the name of its model.
  readonly stock = new Stock('plane');
  private readonly m = new THREE.Matrix4(); private readonly at = new THREE.Vector3(); private readonly turn = new THREE.Quaternion(); private readonly way = new THREE.Euler(0, 0, 0, 'YXZ');
  constructor(view: CityView) { this.field = new OnField(view); }

  update(dt: number, hour: number, lights: Lights, x: number, y: number, reach: number, level: number): void {
    const { field, stock } = this;
    stock.begin(level);
    field.update(dt, hour, (id, model, p, alpha = 1, plane, moving = false) => {
      const placed = field.placed!, at = placed.tile(p); if (alpha < 0.01 || Math.hypot(at.x - x, at.y - y) > reach + 8 + p.up * CELL * 2) return;
      const s = Math.sin(p.head), c = Math.cos(p.head), way = placed.step({ x: s, y: c });
      stock.put(model, this.m.compose(this.at.set(at.x / CELL, p.up, at.y / CELL), this.turn.setFromEuler(this.way.set(-p.tip, Math.atan2(way.x, way.y), 0)), one), alpha, 0, p.up > 0.05 ? 0.12 : 0.34);
      if (plane && moving) field.lamps(plane, p).forEach(([a, r, up, colour, wide, bright], i) => { const q = placed.tile({ x: p.x + s * a - c * r, y: p.y + c * a + s * r }); if (bright) lights.add(SOFT, q.x / CELL, p.up + up, q.y / CELL, wide, colour, 0, bright * alpha, i > 3 ? way : undefined); });
    });
    stock.done();
  }
  // Every plane the airport may have, as it stands, flies and lands.
  async warm(): Promise<void> { const all = new Set<string>(); for (const p of this.field.tower?.planes ?? []) for (const g of ['still', 'down', 'up']) all.add(`${p.kind}:${p.color}:${g}`); await this.stock.warm(all); }
}
