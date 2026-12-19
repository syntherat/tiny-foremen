// The ferries: paddle steamers that carry workers to the islands with no bridge.
//
//   docked   at its berth at one end, bow to the shore. Whoever waits on the pier
//            comes aboard; then it sails. It also goes where somebody waits at the
//            other end, and now and then crosses with nobody, as ferries do.
//   backing  straight out from its berth, past the piers
//   sailing  over open sea (shared/seaLanes.ts), bow first
//   docking  straight in to its berth at the other end; everybody lands
//
// With somebody aboard or waiting it hurries: a crossing takes CROSSING seconds or so,
// as workers hurry too (client/worker.ts).

import * as Phaser from 'phaser';
import { solidsKit, type Sketch } from './structures.ts';
import { angleBetween, apart, lengthOf, pointAlong, Vessel } from './vessel.ts';
import type { Worker } from './worker.ts';
import { ferryLinks, SeaChart, sailed, type FerryLink } from '../shared/seaLanes.ts';
import type { FerryStops } from '../shared/journey.ts';
import type { Point, TownMap } from '../shared/town.ts';

const CROSSING = 7; //       seconds over the open sea, about, when in a hurry
const FASTEST = 26; //       tiles per second, all the same
const HURRY = 9; //          at least, with somebody aboard or waiting
const CALM = 3; //           with nobody
const NEAR_LAND = 5; //      in and out of its berth
const BOARDING = 0.8; //     seconds it waits for others, once somebody's aboard
const IDLE = [40, 90]; //    seconds between crossings with nobody, at least / at most
// Places on deck (tiles along and across it, at its drawing's size): the foredeck, then the stern.
const SEATS: [number, number][] = [[1.0, 0], [-1.25, 0], [0.9, 0.16], [0.9, -0.16], [-1.15, 0.2], [-1.15, -0.2], [1.2, 0.05], [-1.35, 0.1]];
const DECK_UP = 6; //        pixels, at its drawing's size

type State = 'docked' | 'backing' | 'sailing' | 'docking';

class FerryBoat extends Vessel {
  readonly ferry: number; // which of map.ferries
  link: FerryLink;
  end: 0 | 1 = 0; //    where it's docked, or last was
  state: State = 'docked';
  line: Point[] = [];
  speed = 0;
  since = 0; //         seconds docked
  idleFor = IDLE[0]! + Math.random() * (IDLE[1]! - IDLE[0]!);
  aboard: Worker[] = [];

  constructor(scene: Phaser.Scene, kit: Sketch, ferry: number, link: FerryLink) {
    super(scene, kit, 'paddleSteamer', 'medium', link.ends[0].mooring);
    this.ferry = ferry;
    this.link = link;
    this.angle = this.inwards(0);
  }

  // Pointing at the shore, at this end.
  inwards(end: 0 | 1): number {
    const { out } = this.link.ends[end].harbour;
    return Math.atan2(-out.y, -out.x);
  }
}

export class Ferries {
  private scene: Phaser.Scene;
  private kit: Sketch;
  private boats: FerryBoat[] = [];
  private isBuilt: (tile: Point) => boolean;
  stops: FerryStops[] = []; // for planning journeys

  // `isBuilt`: can this tile of a pier be walked on yet?
  constructor(scene: Phaser.Scene, map: TownMap, isBuilt: (tile: Point) => boolean) {
    this.scene = scene;
    this.kit = solidsKit(scene);
    this.isBuilt = isBuilt;
    this.setMap(map);
  }

  // A new map: ferries that still run carry on (with who's aboard); a new one starts at its first end.
  setMap(map: TownMap): void {
    const links = map.ferries?.length ? ferryLinks(map, new SeaChart(map)) : [];
    const old = this.boats;
    this.boats = links.flatMap((link, ferry) => {
      if (!link) return [];
      const same = old.find((b) => b.ferry === ferry && isSame(b.link, link));
      if (same) same.link = link;
      return [same ?? new FerryBoat(this.scene, this.kit, ferry, link)];
    });
    for (const boat of old) {
      if (this.boats.includes(boat)) continue;
      for (const w of boat.aboard) w.land(); // its ferry is gone: there it is, on the other side
      boat.destroy();
    }
    this.stops = this.boats.map((b) => ({ ferry: b.ferry, ends: [b.link.ends[0].spots, b.link.ends[1].spots] }));
  }

  update(dt: number, workers: Worker[], view: Phaser.Geom.Rectangle): void {
    for (const boat of this.boats) {
      boat.aboard = boat.aboard.filter((w) => workers.includes(w)); // a replay may take them away
      const waiting = ([0, 1] as const).map((end) => workers.filter((w) => w.waitsFor?.ferry === boat.ferry && w.waitsFor.from === end));
      this.run(boat, Math.min(dt, 0.1), waiting as [Worker[], Worker[]]);
      const inHurry = boat.aboard.length > 0;
      boat.draw(dt, view, boat.speed, Math.min(1, boat.speed / (inHurry ? 10 : 4)), boat.state !== 'docked' || boat.aboard.length > 0);
      boat.aboard.forEach((w, n) => {
        const [along, across] = SEATS[n % SEATS.length]!;
        w.ride(boat.onDeck(along, across, DECK_UP), boat.body.depth + 0.02 + n * 0.001);
      });
    }
  }

  places(): Point[] {
    return this.boats.map((b) => b.pos);
  }

  describe(tile: Point): string | null {
    const boat = this.boats.find((b) => apart({ x: tile.x + 0.5, y: tile.y + 0.5 }, b.pos) < 1.8);
    if (!boat) return null;
    const n = boat.aboard.length;
    return `ferry (${boat.state === 'docked' ? 'at its berth' : 'crossing'}${n > 0 ? `, ${n} aboard` : ''})`;
  }

  // ---------- inside ----------

  private run(boat: FerryBoat, dt: number, waiting: [Worker[], Worker[]]): void {
    const other = boat.end === 0 ? 1 : 0;
    const hurry = boat.aboard.length > 0 || waiting[0].length > 0 || waiting[1].length > 0;

    if (boat.state === 'docked') {
      boat.speed = 0;
      boat.since += dt;
      if (!boat.link.ends.every((e) => this.isBuilt(e.spots[0]!))) return; // a pier is still being laid
      for (const w of waiting[boat.end]) {
        w.board();
        boat.aboard.push(w);
        boat.since = 0;
      }
      const called = boat.aboard.length > 0 || waiting[other].length > 0;
      if (boat.since < (called ? BOARDING : boat.idleFor)) return;
      boat.state = 'backing';
      boat.line = [boat.link.ends[boat.end].off];
      return;
    }

    if (boat.state === 'backing') { // stern first, its bow still to the shore
      this.setSpeed(boat, dt, hurry ? HURRY : CALM);
      boat.sailAlong(boat.line, boat.speed * dt);
      if (boat.line.length > 0) return;
      boat.state = 'sailing';
      boat.line = (boat.end === 0 ? [...boat.link.line] : [...boat.link.line].reverse()).slice(1);
      return;
    }

    if (boat.state === 'sailing') {
      const aim = pointAlong(boat.line, boat.pos, 2 + boat.speed * 0.15);
      const wanted = Math.atan2(aim.y - boat.pos.y, aim.x - boat.pos.x), turn = Math.abs(angleBetween(boat.angle, wanted));
      const full = hurry ? Math.min(FASTEST, Math.max(HURRY, sailed(boat.link) / CROSSING)) : CALM;
      const left = lengthOf(boat.line, boat.pos, 30);
      const goal = Math.max(Math.min(full, NEAR_LAND), Math.min(full, left * 1.2)) * (turn > 1 ? 0.25 : 1); // it comes about before it goes
      this.setSpeed(boat, dt, goal);
      boat.turnTo(wanted, (hurry ? 3.2 : 1) * dt);
      boat.sailAlong(boat.line, boat.speed * dt);
      if (boat.line.length > 0) return;
      boat.state = 'docking';
      boat.line = [boat.link.ends[other].mooring];
      return;
    }

    const left = lengthOf(boat.line, boat.pos, 30);
    this.setSpeed(boat, dt, Math.max(0.8, Math.min(hurry ? HURRY : CALM, left * 1.6)));
    boat.turnTo(boat.inwards(other), (hurry ? 3.2 : 1.2) * dt);
    boat.sailAlong(boat.line, boat.speed * dt);
    if (boat.line.length > 0) return;
    boat.angle = boat.inwards(other);
    boat.end = other;
    boat.state = 'docked';
    boat.since = 0;
    boat.idleFor = IDLE[0]! + Math.random() * (IDLE[1]! - IDLE[0]!);
    for (const w of boat.aboard) w.land();
    boat.aboard = [];
  }

  private setSpeed(boat: FerryBoat, dt: number, goal: number): void {
    boat.speed += Math.max(-30 * dt, Math.min(14 * dt, goal - boat.speed));
  }
}

function isSame(a: FerryLink, b: FerryLink): boolean {
  return a.ends.every((e, i) => e.mooring.x === b.ends[i]!.mooring.x && e.mooring.y === b.ends[i]!.mooring.y);
}
