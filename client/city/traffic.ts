// The traffic on the screen: a picture for every car there is (shared/city/traffic.ts), kept on the
// side of the city being shown, and only drawn where the camera looks.
import * as Phaser from 'phaser';
import type { When } from '../../shared/city/day.ts';
import { HIGH } from '../../shared/city/flyover.ts';
import { doing } from '../../shared/city/freight.ts';
import { Lanes, type Path } from '../../shared/city/lanes.ts';
import type { Scenery } from '../../shared/city/scenery.ts';
import { lookOf } from '../../shared/city/siteTrucks.ts';
import type { Drive } from '../../shared/city/drivers.ts';
import { Traffic, type Car, type Pose } from '../../shared/city/traffic.ts';
import { blockOf, depthOf } from '../../shared/city/slices.ts';
import type { CityView } from '../../shared/city/view.ts';
import type { Point } from '../../shared/town.ts';
import type { Light } from '../../shared/daylight.ts';
import { rowId, type VehicleSheet } from '../../shared/vehicles.ts';
import { iso } from '../iso.ts';
import { DECK } from './everybody.ts';
import type { Details } from './card.ts';
import { EmergencyArt } from './emergency.ts';
import { Porters } from './porters.ts';
import type { Side } from './side.ts';
import { Vehicle } from './vehicle.ts';

const ROUND = 40; //  pixels round the screen where cars are drawn already
const INNER = 0.42; // of the screen, from its middle: an emergency in view is not right at the edge
const HIDDEN = 90; // and this far from it they may come and go

export class Cars {
  readonly traffic: Traffic;
  private readonly shown = new Map<Car, Vehicle>();
  private readonly agents = new Map<Drive, Vehicle>(); // the agents' own cars
  private readonly porters: Porters; // who loads and unloads
  private readonly art: EmergencyArt; // what there is to see of an emergency
  private side?: Side;
  private tint = 0xffffff;
  private readonly scene: Phaser.Scene;

  constructor(scene: Phaser.Scene, view: CityView, scenery: Scenery, share: number, when: When) {
    this.scene = scene; this.porters = new Porters(scene); this.art = new EmergencyArt(scene);
    const sheet = scene.cache.json.get('vehicles') as VehicleSheet;
    this.traffic = new Traffic(view, scenery, new Lanes(view, scenery), share, (kind, paint) => sheet[rowId(kind, paint)]!.long, view.world.seed, when);
  }

  // The city as it is after it grew.
  // keep: do these road works go on?
  setCity(view: CityView, scenery: Scenery, lanes: Lanes, keep?: (cells: number[]) => boolean): void {
    this.traffic.setCity(view, scenery, lanes, s => !keep || keep(s.cells));
    for (const [car, v] of this.shown) if (!this.traffic.cars.includes(car)) { v.destroy(); this.shown.delete(car); }
  }

  // `held`: the view is turning, and everybody waits.
  update(dt: number, time: number, side: Side, camera: Phaser.Cameras.Scene2D.Camera, light: Light, when: When, held: boolean): void {
    this.traffic.when = when;
    this.traffic.unseen = q => { const at = side.by.point(q), p = iso(at.x, at.y), v = camera.worldView; return p.x < v.left - HIDDEN || p.x > v.right + HIDDEN || p.y < v.top - HIDDEN || p.y > v.bottom + HIDDEN; };
    this.traffic.emergencies.hidden = q => side.hides(q);
    this.traffic.emergencies.inView = (q, wide) => { const at = side.by.point(q), p = iso(at.x, at.y), v = camera.worldView; return Math.abs(p.x - v.centerX) < v.width * INNER * wide && Math.abs(p.y - v.centerY) < v.height * INNER * wide; };
    if (!held) this.traffic.update(dt);
    for (const [car, v] of this.shown) if (car.gone) { v.destroy(); this.shown.delete(car); }
    if (side !== this.side) { this.side = side; for (const v of [...this.shown.values(), ...this.agents.values()]) side.take(v.objects); }
    const { left, right, top, bottom } = camera.worldView, far = camera.zoom < 0.7, dark = this.tint !== light.tint;
    this.tint = light.tint;
    const { now: trouble } = this.traffic.emergencies;
    for (const car of this.traffic.cars) {
      let v = this.shown.get(car);
      const pose = this.traffic.pose(car), at = side.by.point(pose.at), p = iso(at.x, at.y);
      if (car.away > 0 || p.x < left - ROUND || p.x > right + ROUND || p.y < top - ROUND || p.y > bottom + ROUND * 2) { v?.show(false); continue; }
      const look = lookOf(car);
      if (v && v.kind !== look) { v.destroy(); v = undefined; } // loaded, or empty again
      if (!v) {
        this.shown.set(car, v = new Vehicle(this.scene, look, car.paint));
        v.tint(light.tint);
        side.take(v.objects);
      } else if (dark) v.tint(light.tint);
      const way = side.by.step(pose.way);
      v.show(true); v.far(far);
      v.place(at, Math.atan2(way.x, way.y), car.spot?.doing === 'parked' ? 0 : light.glow, time, { brake: car.brake, turn: this.traffic.signal(car), hazard: !!car.plough || (!!car.works && !!car.haul?.halt) || (car === trouble?.broken && car.stand?.now !== 'off'), flash: !!car.lights && trouble?.stage !== 'over' }, undefined, DECK * HIGH * pose.z, DECK * HIGH * pose.climb, this.deep(car, at, way, side), this.over(car.spot ? undefined : car.path, car.s, car.long, at, side));
      if (car.bus ?? car.plough) v.fade(Math.max(0, (car.bus ?? car.plough)!.seen));
    }
    this.drives(side, light, time, far);
    this.art.update(trouble, this.traffic.clock, side, camera.worldView, light, trouble?.broken && this.traffic.pose(trouble.broken));
    this.porters.update([...this.shown].flatMap(([car, v]) => v.visible && !far ? [car] : []), side, light);
  }

  // On a bridge over the sea: how deep in the picture its deck is there.
  private over(path: Path | undefined, s: number, long: number, at: Point, side: Side): number | undefined {
    const on = path?.span;
    return on && side.onSpan(on.bridge, (on.back ? path.long - s : s) / path.long * on.bridge.long, long + 0.6, at.x + at.y);
  }

  // On a station's forecourt it stands before the building, though on the same plot.
  private deep(car: Car, at: Point, way: Point, side: Side): number | undefined {
    const own = car.spot?.space.place.own;
    if (!own) return undefined;
    const plot = blockOf(side.by.rect(own.plot));
    return depthOf(at, way, car.long, [{ ...side.by.rect(own.behind), depths: plot.depths, whole: plot.whole }]);
  }

  // The lorry on an errand that is drawn at this place, in the pixels of this side.
  hit(x: number, y: number): Car | undefined {
    return [...this.shown].filter(([c, v]) => c.haul && v.visible && Math.abs(x - v.at.x) < 17 && y < v.at.y + 9 && y > v.at.y - 20).sort((a, b) => b[1].at.y - a[1].at.y)[0]?.[0];
  }
  whereIs(car: Car): { x: number; y: number } | undefined { return this.shown.get(car)?.at; }
  // Its card.
  tell(car: Car): Details | undefined {
    if (car.gone || car.away > 0 || !car.haul) return undefined;
    const d = doing(car.haul);
    return { title: d.goods, kind: car.kind.name, lines: [['From', d.from], ['To', d.to], ['Now', d.now]] };
  }

  // Every frame, like the others; it comes and goes softly.
  private drives(side: Side, light: Light, time: number, far: boolean): void {
    const { drivers } = this.traffic;
    for (const [d, v] of this.agents) if (!drivers.all.includes(d)) { v.destroy(); this.agents.delete(d); }
    for (const d of drivers.all) {
      if (d.rush) continue; // drawn with the traffic
      let v = this.agents.get(d);
      if (!d.here) { v?.show(false); continue; }
      if (!v) { this.agents.set(d, v = new Vehicle(this.scene, d.kind.id, d.paint)); side.take(v.objects); }
      const pose = d.now, way = side.by.step(pose.way);
      v.tint(light.tint); v.show(true); v.far(far);
      v.place(side.by.point(pose.at), Math.atan2(way.x, way.y), light.glow, time, { brake: d.brake }, undefined, DECK * HIGH * pose.z, DECK * HIGH * pose.climb, undefined, this.over(d.lane.path, d.lane.s, d.long, side.by.point(pose.at), side));
      v.fade(d.seen);
    }
  }

  // Those on the screen as they stand, for the live turn.
  cards(glow: number) {
    const cards = ({ at, way, z }: Pose, v: Vehicle, on = glow) => v.cards(at, way, DECK * HIGH * z, on);
    return [...this.porters.cards(), ...this.art.cards(), ...[...this.shown].filter(([, v]) => v.visible).flatMap(([car, v]) => cards(this.traffic.pose(car), v, car.spot?.doing === 'parked' ? 0 : glow)), ...[...this.agents].filter(([, v]) => v.visible).flatMap(([d, v]) => cards(d.now, v))];
  }
}
