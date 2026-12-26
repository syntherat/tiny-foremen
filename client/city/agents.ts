// Everybody at work (everybody.ts) as the 2D city draws them, with their names and what they say, and the ferries they take.
import type * as Phaser from 'phaser';
import { DENSE } from '../device.ts';
import type { Scenery } from '../../shared/city/scenery.ts';
import type { Fleet, Sea, SeaDay } from '../../shared/city/shipping.ts';
import type { CityView } from '../../shared/city/view.ts';
import type { Place } from '../../shared/city/walking.ts';
import type { Point } from '../../shared/town.ts';
import type { Look } from './agent.ts';
import { DrawnAgent } from './agentDrawn.ts';
import { Boats } from './boats.ts';
import { Everybody } from './everybody.ts';
import type { Side } from './side.ts';
import { Tags } from './tags.ts';

export class Agents extends Everybody<DrawnAgent> {
  private readonly scene: Phaser.Scene;
  private readonly tags: Tags;
  private boats!: Boats;
  day: () => SeaDay = () => ({ hour: new Date().getHours(), storm: false }); // for what sails
  still = false; //      the picture stands while you turn it: ships wait
  private fleet?: Fleet | undefined;
  // The city's ships and their ways, from the painter. The sea's own clock goes on.
  sail(fleet: Fleet): void { this.fleet = fleet; this.boats.moor(this.scenery.moored, fleet, this.day()); }
  get sea(): Sea { return this.boats.sea; }
  private looked = 0;
  private tint = 0xffffff;
  private glow = 0;
  private sailings = '';

  constructor(scene: Phaser.Scene, page: HTMLElement, view: CityView, scenery: Scenery) {
    super();
    this.scene = scene; this.tags = new Tags(page);
    this.setCity(view, scenery);
  }
  protected make(look: Look, home: Place): DrawnAgent { const a = new DrawnAgent(this.scene, this.walking, look, home); a.light(this.tint); return a; }

  setCity(view: CityView, scenery: Scenery): void {
    this.settle(view, scenery);
    const sailings = JSON.stringify(scenery.sailings);
    if (sailings !== this.sailings) { // boats keep sailing unless there's another ferry or another way
      this.sailings = sailings;
      for (const a of this.all.values()) if (a.aboard) a.land();
      this.boats?.destroy();
      this.boats = new Boats(this.scene, view, scenery, this.walking, this.boats?.sea, this.day());
      this.boats.moor(scenery.moored, this.fleet, this.day());
      this.boats.light(this.tint, this.glow);
    } else if (!this.fleet) this.boats.moor(scenery.moored);
  }

  update(dt: number, now: number, side: Side, cam: Phaser.Cameras.Scene2D.Camera): void {
    for (const [k, a] of this.all) if (a.gone) { a.destroy(); this.all.delete(k); this.tags.drop(a); }
    const list = [...this.all.values()], ground = side.eyes(this.up), water = side.eyes(() => 0);
    { const v = cam.worldView; this.boats.update(dt, list, water, this.day(), side, { x: v.x, y: v.y, right: v.right, bottom: v.bottom }, this.still); }
    side.take([...this.boats.images, ...list.map(a => a.root)].filter(o => o.displayList !== side.list));
    for (const a of list) {
      const deck = this.boats.deckOf(a);
      a.update(dt, deck ? { turn: ground.turn, at: (p, h) => { const q = water.at(p, h); return { x: q.x, y: q.y - deck.up, depth: Math.max(q.depth, deck.depth) }; } }
        : { turn: ground.turn, at: (p, h) => { const q = ground.at(p, h), on = this.walking.bridgeAt(p); return on ? { ...q, depth: side.onSpan(on.bridge, on.s, 0.5, q.depth) } : this.pierAt(p) ? { ...q, depth: q.depth + 3 } : q; } });
    }
    if (this.traffic) this.traffic.people = list.filter(a => a.moving && !a.driving && !a.ride).map(a => a.pos);
    { const { midPoint: m } = cam, [zoom, width, height] = [cam.zoom / DENSE, cam.width / DENSE, cam.height / DENSE]; this.tags.put(list, a => ({ x: (a.root.x - m.x) * zoom + width / 2, y: (a.root.y - a.head - m.y) * zoom + height / 2 }), width, height); }
    if (now - this.looked < 90) return;
    this.looked = now;
    const busy = this.look();
    if (cam.zoom > 0.3) side.structures.reveal(list.map(a => ({ ...side.by.point(a.pos), high: a.head })), now);
    side.busy = busy;
  }

  show(on: boolean): void { this.tags.show(on); }

  // Who is at this place on the map?
  hit(x: number, y: number): DrawnAgent | undefined {
    return [...this.all.values()].filter(a => Math.abs(x - a.root.x) < 11 && y < a.root.y + 5 && y > a.root.y - a.head - 4).sort((a, b) => b.root.depth - a.root.depth)[0];
  }

  light(tint: number, glow: number): void { this.tint = tint; this.glow = glow; for (const a of this.all.values()) a.light(tint); this.boats.light(tint, glow); }

  // Flat pictures of them all, for the live turn: feet in tiles, pixels up.
  ships() { return this.boats.models(); }
  hulls() { return [...this.boats.models(), ...this.fleet ?? []]; }
  cards(): { at: Point; up: number; frame: Phaser.Textures.Frame; scale: number; originX: number; originY: number }[] {
    return [...this.all.values()].filter(a => a.drawn).map(a => ({ at: a.pos, up: this.boats.deckOf(a)?.up ?? this.up(a.pos, { x: 0, y: 0 }), ...a.card() }));
  }
}
