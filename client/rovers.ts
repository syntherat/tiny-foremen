// Ships and boats that roam the open sea, with no job in the town: they pick a place,
// sail there, perhaps lie still a while (a boat fishing), and pick another.
//
// They keep to the sea lanes (shared/seaLanes.ts), clear of land, piers and bridges,
// and bear right when another ship is ahead, so two that meet pass each other. Now
// and then one goes through a bridge that opens (client/bigBridges.ts): it waits
// before it until it's up, sails through, and the bridge closes behind it.

import * as Phaser from 'phaser';
import { isModernShip, SHIP_LABEL, type ShipKind } from './ships.ts';
import { angleBetween, apart, lengthOf, pointAlong, Vessel } from './vessel.ts';
import { solidsKit, type Sketch } from './structures.ts';
import type { Gates } from './bigBridges.ts';
import { SHIP_LENGTH, type ShipSize } from '../shared/harbour.ts';
import { SeaChart, type Gate } from '../shared/seaLanes.ts';
import type { Point, TownMap } from '../shared/town.ts';

// What's about, the commonest most often. Tiles per second when under way.
const ABOUT: { kind: ShipKind; size: ShipSize; speed: number; share: number }[] = [
  { kind: 'fishingBoat', size: 'small', speed: 1.5, share: 5 },
  { kind: 'launch', size: 'small', speed: 2.2, share: 2 },
  { kind: 'runabout', size: 'small', speed: 3.6, share: 2 },
  { kind: 'pilotBoat', size: 'small', speed: 2.8, share: 1 },
  { kind: 'tug', size: 'medium', speed: 1.9, share: 2 },
  { kind: 'lighter', size: 'medium', speed: 1.6, share: 1 },
  { kind: 'paddleSteamer', size: 'medium', speed: 2.4, share: 3 },
  { kind: 'coaster', size: 'large', speed: 1.8, share: 2 },
  { kind: 'freighter', size: 'large', speed: 1.7, share: 2 },
  { kind: 'liner', size: 'large', speed: 2.5, share: 2 },
];
// A modern town's: the Watercraft Kit's (client/ships.ts). No sailing ships, as before.
const MODERN_ABOUT: { kind: ShipKind; size: ShipSize; speed: number; share: number }[] = [
  { kind: 'fishingCutter', size: 'small', speed: 1.5, share: 5 },
  { kind: 'speedboat', size: 'small', speed: 3.8, share: 2 },
  { kind: 'workboat', size: 'small', speed: 2.2, share: 2 },
  { kind: 'motorTug', size: 'medium', speed: 2, share: 2 },
  { kind: 'harbourTug', size: 'medium', speed: 2, share: 1 },
  { kind: 'towboat', size: 'medium', speed: 1.6, share: 2 },
  { kind: 'feeder', size: 'large', speed: 1.8, share: 2 },
  { kind: 'containerShip', size: 'large', speed: 1.9, share: 2 },
  { kind: 'bulkCarrier', size: 'large', speed: 1.6, share: 2 },
];
const SQUARES_EACH = 420; // of open sea per ship...
const FEWEST = 3, MOST = 12; // ...within these
const TURN = 0.7; //       radians per second
const LOOK_AHEAD = 1.6; // tiles: it heads for where it'll be, so it turns in time
const BEAR_OFF = 2; //     tiles to the right of its line, to pass another ship
const THROUGH_A_BRIDGE = 0.4; // share of the trips that go through one, if there is one

class Rover extends Vessel {
  readonly speed: number; //  at full speed
  pace = 0; //                0 (still) to 1 (full speed)
  line: Point[] = []; //      still to sail, nearest first
  next: { gate: Gate; to: Point; after: Point[] } | null = null; // then through a bridge, and on
  passing: Gate | null = null;
  rest = 0; //                seconds it lies still

  constructor(scene: Phaser.Scene, kit: Sketch, at: Point, modern: boolean) {
    const about = modern ? MODERN_ABOUT : ABOUT;
    let n = Math.random() * about.reduce((sum, a) => sum + a.share, 0);
    const pick = about.find((a) => (n -= a.share) < 0) ?? about[0]!;
    super(scene, kit, pick.kind, pick.size, at);
    this.speed = pick.speed * (0.85 + Math.random() * 0.3);
  }
}

export class Rovers {
  private scene: Phaser.Scene;
  private kit: Sketch;
  private chart!: SeaChart;
  private ships: Rover[] = [];
  private gates: Gates;

  constructor(scene: Phaser.Scene, map: TownMap, gates: Gates) {
    this.scene = scene;
    this.gates = gates;
    this.kit = solidsKit(scene);
    this.setMap(map);
  }

  // A new map: the same ships go on, but any that would now be on land or a pier.
  setMap(map: TownMap): void {
    this.chart = new SeaChart(map);
    const modern = !!map.world.modern && this.scene.cache.json.exists('kenney/ships/origins');
    // A town of the other kind (old or modern): its own ships.
    for (const ship of this.ships.filter((s) => isModernShip(s.kind) !== modern)) {
      this.gates.release(ship);
      ship.destroy();
    }
    this.ships = this.ships.filter((s) => isModernShip(s.kind) === modern);
    const { open } = this.chart;
    for (const ship of this.ships) {
      if (ship.passing) continue; // between two bridge towers: it goes on through
      this.gates.release(ship);
      this.afterGate.delete(ship);
      ship.line = [];
      ship.next = null;
    }
    this.ships = this.ships.filter((ship) => {
      if (ship.passing || this.chart.isClear(ship.pos)) return true;
      ship.destroy();
      return false;
    });
    const wanted = open.length < 60 ? 0 : Math.max(FEWEST, Math.min(MOST, Math.round(open.length / SQUARES_EACH)));
    while (this.ships.length > wanted) {
      const ship = this.ships.pop()!;
      this.gates.release(ship);
      ship.destroy();
    }
    while (this.ships.length < wanted) this.ships.push(new Rover(this.scene, this.kit, this.anywhere(), modern));
  }

  // `others`: where the harbour's own ships are. `view`: the camera's worldView.
  update(dt: number, others: Point[], view: Phaser.Geom.Rectangle): void {
    for (const ship of this.ships) {
      this.sail(ship, Math.min(dt, 0.1), others);
      const moving = ship.line.length > 0 ? ship.pace : 0;
      ship.draw(dt, view, ship.speed * moving, moving, ship.rest <= 0);
    }
  }

  describe(tile: Point): string | null {
    const ship = this.ships.find((s) => Math.hypot(tile.x + 0.5 - s.pos.x, tile.y + 0.5 - s.pos.y) < SHIP_LENGTH[s.size] * 0.45);
    if (!ship) return null;
    const doing = ship.rest > 0 ? (ship.kind === 'fishingBoat' || ship.kind === 'fishingCutter' ? 'fishing' : 'lying at anchor')
      : ship.next && ship.line.length === 0 ? 'waiting for the bridge' : 'at sea';
    return `${SHIP_LABEL[ship.kind]} (${doing})`;
  }

  // ---------- sailing ----------

  private anywhere(): Point {
    const { open } = this.chart;
    return this.chart.middleOf(open[Math.floor(Math.random() * open.length)]!);
  }

  // Where to next: some way off, perhaps through a bridge.
  private setCourse(ship: Rover): void {
    const gates = this.chart.gates.filter((g) => this.gates.canOpen(g.bridge));
    if (gates.length > 0 && Math.random() < THROUGH_A_BRIDGE) {
      const gate = gates[Math.floor(Math.random() * gates.length)]!;
      const [near, far] = apart(ship.pos, gate.in) < apart(ship.pos, gate.out) ? [gate.in, gate.out] : [gate.out, gate.in];
      const there = this.chart.route(ship.pos, near), after = this.chart.route(far, this.anywhere());
      if (there && after) {
        ship.line = there;
        ship.next = { gate, to: far, after };
        return;
      }
    }
    let to = this.anywhere();
    for (let i = 0; i < 6 && apart(to, ship.pos) < 25; i++) to = this.anywhere();
    ship.line = this.chart.route(ship.pos, to) ?? [];
  }

  private sail(ship: Rover, dt: number, others: Point[]): void {
    if (ship.rest > 0) {
      ship.rest -= dt;
      ship.pace = Math.max(0, ship.pace - dt * 0.5);
      return;
    }
    if (ship.line.length === 0 && ship.passing) { // through: the bridge may close
      this.gates.release(ship);
      ship.passing = null;
      ship.line = this.afterGate.get(ship) ?? []; // and straight on, without slowing
      this.afterGate.delete(ship);
    }
    if (ship.line.length === 0) {
      if (ship.next) { // before a bridge: ask, and wait
        ship.pace = Math.max(0, ship.pace - dt * 0.8);
        const { gate, to, after } = ship.next;
        ship.turnTo(Math.atan2(to.y - ship.pos.y, to.x - ship.pos.x), TURN * dt);
        if (!this.gates.request(gate.bridge, ship)) return;
        ship.line = [{ ...ship.pos }, to];
        ship.passing = gate;
        ship.next = null;
        this.afterGate.set(ship, after);
        return;
      }
      if (ship.age > 2 && Math.random() < (ship.kind === 'fishingBoat' || ship.kind === 'fishingCutter' ? 0.7 : 0.15)) ship.rest = 6 + Math.random() * 20;
      this.setCourse(ship);
      return;
    }

    // Slow for the end of the line and for sharp turns; bear right for whoever's ahead.
    const meets = !ship.passing && this.meets(ship, others);
    ship.off += Math.max(-dt, Math.min(dt, (meets ? BEAR_OFF : 0) - ship.off));
    const left = ship.passing ? 8 : lengthOf(ship.line, ship.pos, 8); // there's more after a bridge
    const aim = pointAlong(ship.line, ship.pos, LOOK_AHEAD + ship.pace * 0.8);
    const wanted = Math.atan2(aim.y - ship.pos.y, aim.x - ship.pos.x);
    const turning = Math.abs(angleBetween(ship.angle, wanted));
    const goal = Math.min(1, 0.15 + left / 5) * (turning > 0.5 ? 0.35 : 1);
    ship.pace += Math.max(-dt * 0.6, Math.min(dt * 0.35, goal - ship.pace));
    ship.turnTo(wanted, TURN * dt);

    ship.sailAlong(ship.line, ship.speed * ship.pace * dt);
  }
  private afterGate = new Map<Rover, Point[]>(); // the rest of the trip of a ship going through a bridge

  // Is another ship near, and not behind it?
  private meets(ship: Rover, others: Point[]): boolean {
    const ahead = (p: Point) => {
      const dx = p.x - ship.pos.x, dy = p.y - ship.pos.y, d = Math.hypot(dx, dy);
      return d > 0 && d < 9 && (dx * Math.cos(ship.angle) + dy * Math.sin(ship.angle)) / d > -0.2;
    };
    return this.ships.some((o) => o !== ship && ahead(o.pos)) || others.some(ahead);
  }
}
