// What is afloat in the 3D city (docs/sea.md): the ships of shared/city/shipping.ts and the ferries of client/city/ferries.ts,
// as their models (scripts/render/shipModels.ts), with the foam behind them while they sail.
import * as THREE from 'three';
import { CELL } from '../../shared/city/planGrid.ts';
import type { Fleet, Sea } from '../../shared/city/shipping.ts';
import { longOf, wideOf, type Moored, type ShipKind } from '../../shared/city/ships.ts';
import type { Point } from '../../shared/town.ts';
import type { Ferries } from '../city/ferries.ts';
import { POOL, PX, type Lights } from './lights.ts';
import { Stock } from './stock.ts';

const EVERY = 0.45, LASTS = 2.6, FOAM = 0xeaf6fa; // as client/city/afloat.ts: tiles from one patch to the next; seconds each is seen
type Trail = { last: Point; foam: { at: Point; age: number }[]; seen: number };
const up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);

export class Afloat3 {
  readonly stock = new Stock('ship', true);
  private readonly trails = new Map<string, Trail>();
  private round = 0;
  private readonly m = new THREE.Matrix4(); private readonly at = new THREE.Vector3(); private readonly turn = new THREE.Quaternion();

  // lying: the harbour's ships till the painter has worked out the ways of all.
  update(dt: number, sea: Sea, ferries: Ferries, lying: Moored[], lights: Lights, x: number, y: number, reach: number, level: number): void {
    this.stock.begin(level); this.round++;
    const show = (id: string, kind: ShipKind, paint: number, at: Point, way: Point, seen: number) => {
      if (seen < 0.01 || Math.hypot(at.x - x, at.y - y) > reach + longOf(kind)) return;
      this.stock.put(`${kind}:${paint}`, this.m.compose(this.at.set(at.x / CELL, 0, at.y / CELL), this.turn.setFromAxisAngle(up, Math.atan2(way.x, way.y)), one), seen);
      this.trail(id, kind, at, way, dt, lights);
    };
    for (const { ferry, kind, paint, pos, h } of ferries.all) show('ferry' + ferry, kind, paint, pos, h, 1);
    for (const { kind, paint, at, way } of lying) show(`${kind} ${Math.round(at.x)},${Math.round(at.y)}`, kind, paint, at, way, 1);
    for (const { hull, pose } of sea.all()) if (!pose.away) show(hull.id, hull.kind, hull.paint, pose.at, pose.way, pose.seen);
    for (const [id, t] of this.trails) if (t.seen !== this.round) this.trails.delete(id);
    this.stock.done();
  }
  private trail(id: string, kind: ShipKind, at: Point, h: Point, dt: number, lights: Lights): void {
    let t = this.trails.get(id);
    if (!t) this.trails.set(id, t = { last: { ...at }, foam: [], seen: 0 });
    t.seen = this.round;
    if (Math.hypot(at.x - t.last.x, at.y - t.last.y) > EVERY) { const back = longOf(kind) * 0.46; t.foam.push({ at: { x: at.x - h.x * back, y: at.y - h.y * back }, age: 0 }); t.last = { ...at }; }
    t.foam = t.foam.filter(f => (f.age += dt) < LASTS);
    for (const f of t.foam) { const k = f.age / LASTS, white = 0.32 * (1 - k) ** 1.5; lights.add(POOL, f.at.x / CELL, 0.01, f.at.y / CELL, wideOf(kind) * (1 + k * 1.6) * 26 / PX, FOAM, white, -white * 0.75); }
  }
  async warm(fleet: Fleet, ferries: Ferries): Promise<void> { await this.stock.warm(new Set([...ferries.all, ...fleet].map(s => `${s.kind}:${s.paint}`))); }
}
