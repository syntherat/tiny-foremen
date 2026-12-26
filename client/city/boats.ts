// The ferries of a new city, one each between its two landings, and its ships (docs/sea.md). A ferry sails by its timetable
// (shared/city/ferryTimes.ts); when an agent waits it goes at once, and fast. The ships go where shared/city/shipping.ts
// says. How the ferries sail: ferries.ts.
import * as Phaser from 'phaser';
import type { Walking } from '../../shared/city/walking.ts';
import type { CityView } from '../../shared/city/view.ts';
import type { Scenery } from '../../shared/city/scenery.ts';
import { Sea, type Fleet, type SeaDay } from '../../shared/city/shipping.ts';
import { longOf, type Moored } from '../../shared/city/ships.ts';
import type { Point } from '../../shared/town.ts';
import { PHONE } from '../device.ts';
import { iso } from '../iso.ts';
import { Afloat } from './afloat.ts';
import type { Agent, Eyes } from './agent.ts';
import { Ferries, type Ferry } from './ferries.ts';
import { ModelPics } from './modelPics.ts';
import type { Side } from './side.ts';
import type { Ship3 } from './turn.ts';

const PICTURES = PHONE ? 40 : 90, ROOM = (PHONE ? 16 : 60) * 2 ** 20; // kept of them, and the bytes they may take
const ROUND = 128; //    pictures of each all round: a long ship swings in small steps
type View = { x: number; y: number; right: number; bottom: number };

export class Boats {
  private readonly ferries: Ferries<Agent>;
  private readonly boats: { of: Ferry<Agent>; ship: Afloat }[];
  private readonly sailing = new Map<string, Afloat>(); // the ships, by their ids
  private lying: Moored[] = []; //                         till the painter has worked out their ways
  private readonly pics: ModelPics;
  private readonly scene: Phaser.Scene;
  readonly sea: Sea;
  private tint = 0xffffff;
  private glow = 0;

  constructor(scene: Phaser.Scene, view: CityView, scenery: Scenery, walking: Walking, sea = new Sea(Date.now() / 1000), day?: SeaDay) {
    this.scene = scene; this.sea = sea; this.pics = new ModelPics(scene, 'sea', PICTURES, ROUND, ROOM);
    this.ferries = new Ferries(view, scenery, walking, sea, day?.hour);
    this.boats = this.ferries.all.map(of => ({ of, ship: new Afloat(scene, this.pics, of.kind, of.paint, true, true) }));
    this.moor(scenery.moored);
  }
  // The harbour's ships, as it is now. fleet: all the city's, with their ways.
  moor(moored: Moored[], fleet?: Fleet, day: SeaDay = { hour: 12, storm: false }): void {
    if (fleet) { this.sea.set(PHONE ? fleet.filter((h, i) => h.home || i % 2 === 0) : fleet, day); this.lying = []; } else if (JSON.stringify(moored) !== JSON.stringify(this.lying)) { this.lying = moored; this.sea.set([], day); }
  }

  private get ships(): Afloat[] { return [...this.boats.map(b => b.ship), ...this.sailing.values()]; }
  get images(): Phaser.GameObjects.Image[] { return this.ships.flatMap(s => s.images); }

  // still: the picture stands while you turn it. seen: what of the map is on the screen, in pixels.
  update(dt: number, agents: Agent[], eyes: Eyes, day: SeaDay, side: Pick<Side, 'afloat'>, seen: View, still = false): void {
    if (!still) this.sea.update(dt, day);
    this.ferries.update(dt, agents, day);
    for (const { of: { pos, h, kind, aboard }, ship } of this.boats) if (this.inView(pos, eyes, h, seen, 6) || aboard.length) ship.draw(pos, h, eyes, dt, 1, undefined, side.afloat(pos, h, longOf(kind))); else ship.hide();
    const here = new Set<string>();
    const show = (id: string, kind: Moored['kind'], paint: number, at: Point, way: Point, alpha = 1, soon?: Point) => {
      here.add(id);
      let ship = this.sailing.get(id);
      if (!ship) { this.sailing.set(id, ship = new Afloat(this.scene, this.pics, kind, paint, true)); ship.light(this.tint, this.glow); }
      if (alpha > 0.01 && this.inView(at, eyes, way, seen, longOf(kind))) ship.draw(at, way, eyes, dt, alpha, soon, side.afloat(at, way, longOf(kind))); else ship.hide();
    };
    for (const { kind, paint, at, way } of this.lying) show(`${kind} ${Math.round(at.x)},${Math.round(at.y)}`, kind, paint, at, way);
    for (const { hull, pose } of this.sea.all()) show(hull.id, hull.kind, hull.paint, pose.at, pose.way, pose.away ? 0 : pose.seen, { x: Math.cos(pose.soon), y: Math.sin(pose.soon) });
    for (const [id, ship] of this.sailing) if (!here.has(id)) { ship.destroy(); this.sailing.delete(id); }
    this.pics.tidy(() => this.ships.flatMap(s => s.textures));
  }
  private inView(p: Point, eyes: Eyes, h: Point, seen: View, long: number): boolean { const q = eyes.at(p, h), by = long * iso(1, 0).x * 0.75 + 120; return q.x > seen.x - by && q.x < seen.right + by && q.y > seen.y - by && q.y < seen.bottom + by; }

  // An agent stands this high over the water it's on, and in front of the boat.
  deckOf(a: Agent): { up: number; depth: number } | undefined {
    const b = this.boats.find(b => b.of.aboard.includes(a));
    return b && a.onDeck ? { up: b.of.deck.up, depth: b.ship.depth + 0.01 } : undefined;
  }

  // As they are now, for the live turn.
  models(): Ship3[] {
    return [...this.ferries.all.map(({ kind, paint, pos, h }) => ({ kind, paint, at: pos, way: h })), ...this.lying, ...this.sea.all().filter(s => !s.pose.away && s.pose.seen > 0.5).map(({ hull: { kind, paint }, pose: { at, way } }) => ({ kind, paint, at, way }))];
  }
  light(tint: number, glow: number): void { this.tint = tint; this.glow = glow; for (const s of this.ships) s.light(tint, glow); }
  destroy(): void { for (const s of this.ships) s.destroy(); this.pics.destroy(); }
}
