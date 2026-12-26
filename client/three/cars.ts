// The traffic of the 3D city: the city's own (shared/city/traffic.ts), with the 3D models its pictures were made from, and
// its lamps as they have them (client/city/vehicle.ts). The agents' own cars and the snowploughs too.
import * as THREE from 'three';
import type { When } from '../../shared/city/day.ts';
import { HIGH } from '../../shared/city/flyover.ts';
import { Lanes } from '../../shared/city/lanes.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import type { Scenery } from '../../shared/city/scenery.ts';
import { lookOf } from '../../shared/city/siteTrucks.ts';
import { Traffic, type Pose } from '../../shared/city/traffic.ts';
import type { CityView } from '../../shared/city/view.ts';
import { drawnAt, rowId, vehicleModel, type Lamp, type Paint, type VehicleSheet } from '../../shared/vehicles.ts';
import { BEAM, GLOW, Lights, POOL, PX, SOFT } from './lights.ts';
import { Stock } from './stock.ts';

const DECK = 0.5 * HIGH; // cells a raised road stands up
// As client/city/vehicle.ts.
const WHITE = 0xfff1c4, RED = 0xff3a2a, AMBER = 0xffa21f, BLINK = 0.36, REACH = 2.6, SPREAD = 0.62;
const ROOF: Record<string, Lamp> = { police: [0.09, 0.45, -0.02], ambulance: [0.14, 0.7, 0.13], 'fire-engine': [0.15, 0.63, 0.7] }, BLUE = 0x2f6bff, SCARLET = 0xff2b22, BEAT = 0.76;
type Size = { size: number; long: number; head: Lamp; tail: Lamp; roof?: Lamp | undefined };
type Signals = { brake?: boolean; turn?: number; hazard?: boolean; flash?: boolean; dark?: boolean }; // turn: -1 left; dark: nobody is in it

export const carsOf = (sheet: VehicleSheet): string[] => Object.keys(sheet).map(id => { const [look, paint] = id.split('/') as [string, Paint]; return vehicleModel(look, paint); });

export class Cars {
  readonly group = new THREE.Group();
  readonly traffic: Traffic;
  private readonly sheet: VehicleSheet;
  private readonly stock = new Stock('made');
  private readonly lights = new Lights();
  private time = 0;

  constructor(view: CityView, scenery: Scenery, sheet: VehicleSheet, when: When, share: number, lanes: Lanes) {
    this.sheet = sheet;
    this.traffic = new Traffic(view, scenery, lanes, share, (kind, paint) => sheet[rowId(kind, paint)]!.long, view.world.seed, when);
    this.group.add(this.stock.group, this.lights.mesh);
  }
  setCity(view: CityView, scenery: Scenery, lanes: Lanes, keep?: (cells: number[]) => boolean): void { this.traffic.setCity(view, scenery, lanes, keep && (s => keep(s.cells))); }

  // Everybody moves; those in view (a circle, in tiles) are drawn. level: how simple (solids.ts).
  update(dt: number, when: When, x: number, y: number, reach: number, level: number): void {
    const { traffic, lights } = this;
    this.time += dt;
    traffic.when = when;
    traffic.unseen = p => Math.hypot(p.x - x, p.y - y) > reach + 6;
    traffic.emergencies.inView = (p, wide) => Math.hypot(p.x - x, p.y - y) < reach * 0.4 * wide;
    traffic.update(dt);
    this.stock.begin(level); lights.clear();
    const { now: trouble } = traffic.emergencies;
    for (const car of traffic.cars) {
      if (car.away > 0 || car.gone) continue;
      const pose = traffic.pose(car); if (Math.hypot(pose.at.x - x, pose.at.y - y) > reach) continue;
      this.put(pose, lookOf(car), car.paint, Math.max(0, (car.bus ?? car.plough)?.seen ?? 1), {
        brake: car.brake, turn: traffic.signal(car), dark: car.spot?.doing === 'parked', flash: !!car.lights && trouble?.stage !== 'over',
        hazard: !!car.plough || (!!car.works && !!car.haul?.halt) || (car === trouble?.broken && car.stand?.now !== 'off'),
      });
    }
    for (const d of traffic.drivers.all) if (!d.rush && d.here && Math.hypot(d.now.at.x - x, d.now.at.y - y) < reach) this.put(d.now, d.kind.id, d.paint, d.seen, { brake: d.brake });
    this.more?.(this, x, y, reach);
    this.stock.done(); lights.done();
  }

  private readonly m = new THREE.Matrix4(); private readonly turn = new THREE.Quaternion(); private readonly way = new THREE.Euler(0, 0, 0, 'YXZ'); private readonly at = new THREE.Vector3(); private readonly size = new THREE.Vector3();
  more?: (cars: Cars, x: number, y: number, reach: number) => void; // others who drive: at the airport's doors
  put({ at, way, z, climb }: Pose, look: string, paint: Paint, seen: number, { brake, turn = 0, hazard, flash, dark }: Signals): void {
    const k = this.sizeOf(look, paint), { lights } = this, slope = climb * DECK, y = 0.02 + z * DECK; // slope: cells up for a tile ahead
    this.way.set(-Math.atan(slope * CELL), Math.atan2(way.x, way.y), 0);
    this.stock.put(vehicleModel(look, paint), this.m.compose(this.at.set(at.x / CELL, y, at.y / CELL), this.turn.setFromEuler(this.way), this.size.setScalar(k.size)), seen, y - 0.02);
    const spot = ([side, up, ahead]: Lamp, left: boolean): [number, number, number] => { const s = left ? side : -side; return [(at.x + ahead * way.x + s * way.y) / CELL, y + up / CELL + ahead * slope, (at.y + ahead * way.y - s * way.x) / CELL]; };
    const blinks = (turn !== 0 || hazard) && this.time % (BLINK * 2) < BLINK, back = { x: -way.x, y: -way.y };
    for (const front of [true, false]) for (const left of [true, false]) {
      const amber = blinks && (hazard || turn === (left ? -1 : 1)), stop = !front && brake;
      if (dark && !amber && !stop) continue;
      lights.add(GLOW, ...spot(front ? k.head : k.tail, left), (amber || stop ? 15 : front ? 13 : 10) / PX, amber ? AMBER : front ? WHITE : RED, amber || stop ? 0.95 * seen : 0, amber || stop ? 0 : (front ? 0.9 : 0.55) * seen, front ? way : back);
    }
    if (flash && k.roof) {
      // Red on the left and blue on the right, two flashes at a time.
      const beat = this.time % BEAT / BEAT, red = beat < 0.5, lit = beat % 0.5 < 0.36 && Math.floor(beat % 0.5 / 0.12) !== 1, colour = red ? SCARLET : BLUE;
      if (lit) { const p = spot(k.roof, red); lights.add(SOFT, ...p, 7 / PX, colour, 1, 0); lights.add(SOFT, ...p, 34 / PX, colour, 0.6, 0.15); lights.add(POOL, p[0], y - 0.005, p[2], 96 / PX, colour, 0.1, 0.4); }
    }
    if (!dark) { const ahead = k.long / 2 - 0.1; lights.add(BEAM, (at.x + ahead * way.x) / CELL, y + ahead * slope + 0.004, (at.y + ahead * way.y) / CELL, REACH / CELL, 0xffd68a, 0, 0.5 * seen, way, SPREAD * 2 / CELL); }
  }

  // Every kind beforehand.
  async warm(): Promise<void> { await this.stock.warm(carsOf(this.sheet)); }
  private readonly sizes = new Map<string, Size>();
  private sizeOf(look: string, paint: Paint): Size {
    const id = rowId(look, paint), had = this.sizes.get(id); if (had) return had;
    const row = this.sheet[id]!, size = drawnAt(row.wide), grown = (l: Lamp) => l.map(n => n * size) as Lamp;
    const s = { size, long: row.long * size, head: grown(row.head), tail: grown(row.tail), roof: ROOF[look] && grown(ROOF[look]) };
    this.sizes.set(id, s); return s;
  }
}
