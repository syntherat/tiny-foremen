// The level crossings on the screen (shared/city/barriers.ts): their arms, up, down or on the way, and the two
// lamps on each post that flash in turn. The posts themselves are in the pictures of the streets.
import * as Phaser from 'phaser';
import { FLASH, PIVOT, type Arm, type Barriers, type Gate, type Live } from '../../shared/city/barriers.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import type { Light } from '../../shared/daylight.ts';
import type { Point } from '../../shared/town.ts';
import { iso } from '../iso.ts';
import { lampGlow, through } from './night.ts';
import type { Side } from './side.ts';
import { dotTexture } from './trafficLights.ts';
import type { Bar, Card } from './turn.ts';

const ROUND = 60; //   pixels round the screen
const RED = 0xff3b30, WHITE = 0xfaf6ec, STRIPE = 0xd4322c, DARK = 0x2b3038;
const STANDS = 1.45; // how far up an arm turns, a little short of upright
const BEHIND = 0.2; //  tiles of it behind the post, with its weight
const STRIPES = 7;
const FLASHES = 0.55; // seconds each lamp is lit

type Lamp = { dot: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image };
type Shown = { c: Live; gate: Gate; arm: Arm; bar: Phaser.GameObjects.Graphics; lamps: [Lamp, Lamp]; up: number; tint: number };

const angleOf = (up: number) => { const k = up * up * (3 - 2 * up); return k * STANDS; };

export class CrossingArt {
  private shown: Shown[] = [];
  private side?: Side;
  private time = 0;
  unbuilt: (cell: number) => boolean = () => false; // the crews still work there: no post yet
  private readonly scene: Phaser.Scene;
  private readonly bars: Barriers;
  private readonly up: number; // pixels a cell of height

  constructor(scene: Phaser.Scene, bars: Barriers, up: number) { this.scene = scene; this.bars = bars; this.up = up; this.set(); }

  // The crossings there are now.
  set(): void {
    for (const s of this.shown) for (const o of this.objects(s)) o.destroy();
    delete this.side;
    const { scene } = this, dot = dotTexture(scene), glow = lampGlow(scene);
    const lamp = (): Lamp => ({ dot: scene.add.image(0, 0, dot).setTint(RED).setVisible(false).setData('light', 1), glow: scene.add.image(0, 0, glow).setTint(RED).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(26, 26).setVisible(false).setData('light', 1) });
    this.shown = this.bars.all.flatMap(c => c.plan.gates.flatMap(gate => gate.arms.map((arm): Shown => ({ c, gate, arm, bar: scene.add.graphics().setVisible(false).setData('light', 1), lamps: [lamp(), lamp()], up: -1, tint: 0 }))));
  }
  private objects(s: Shown) { return [s.bar, ...s.lamps.flatMap(l => [l.dot, l.glow])]; }

  update(dt: number, side: Side, camera: Phaser.Cameras.Scene2D.Camera, light: Light): void {
    this.time += dt;
    const turned = side !== this.side;
    if (turned) { this.side = side; for (const s of this.shown) { side.take(this.objects(s)); s.up = -1; } }
    const { left, right, top, bottom } = camera.worldView, near = camera.zoom >= 0.35;
    for (const s of this.shown) {
      const at = side.by.point(s.arm.at), foot = iso(at.x, at.y), seen = foot.x > left - ROUND && foot.x < right + ROUND && foot.y > top - ROUND && foot.y < bottom + ROUND * 2 && !this.unbuilt(s.gate.to);
      s.bar.setVisible(seen);
      if (seen) {
        if (s.up !== s.c.up || s.tint !== light.tint) this.draw(s, side, light.tint); // lines take no tint: drawn again in other colours
      }
      const { way } = s.gate, to = side.by.step({ x: -way.x, y: -way.y }), faces = seen && near && s.c.closing && to.x + to.y > 0.1, lit = Math.floor(this.time / FLASHES) % 2, depth = Math.floor(at.x) + Math.floor(at.y) + 0.21;
      s.lamps.forEach(({ dot, glow }, i) => {
        const on = faces && lit === i;
        dot.setVisible(on); glow.setVisible(on);
        if (!on) return;
        const l = side.by.point(this.lamp(s, i)), p = iso(l.x, l.y), y = p.y - FLASH.up * this.up;
        dot.setPosition(p.x, y).setDepth(depth);
        glow.setPosition(p.x, y).setDepth(depth + 0.01).setAlpha(0.45 + 0.5 * light.glow);
      });
    }
  }
  private lamp({ gate: { way }, arm: { at } }: Shown, i: number): Point { const off = (i ? 1 : -1) * FLASH.over * CELL, out = FLASH.out * CELL; return { x: at.x - way.x * out - way.y * off, y: at.y - way.y * out + way.x * off }; }

  private draw(s: Shown, side: Side, tint: number): void {
    s.up = s.c.up; s.tint = tint;
    const { at, over, long } = s.arm, a = angleOf(s.up), flat = Math.cos(a), high = Math.sin(a) / CELL * this.up;
    const from = side.by.point(at), foot = iso(from.x, from.y), g = s.bar.clear();
    const put = (d: number) => { const p = side.by.point({ x: at.x + over.x * d * flat, y: at.y + over.y * d * flat }), q = iso(p.x, p.y); return { x: q.x - foot.x, y: q.y - foot.y - PIVOT * this.up - d * high, ground: q.y - foot.y }; };
    const line = (d: number, e: number, wide: number, colour: number) => { const p = put(d), q = put(e); g.lineStyle(wide, through(colour, tint), 1).lineBetween(p.x, p.y, q.x, q.y); };
    if (s.up < 0.5) { const p = put(0.1), q = put(long); g.lineStyle(1.6, 0x000000, 0.2 * (1 - s.up * 2)).lineBetween(p.x, p.ground, q.x, q.ground); } // its shadow
    line(-BEHIND, 0, 3.4, DARK);
    line(0, long, 2.9, 0x8f8a80); // a thin edge, to stand out from a light road
    for (let i = 0; i < STRIPES; i++) line(long * i / STRIPES, long * (i + 1) / STRIPES, 2.1, i % 2 ? WHITE : STRIPE);
    const mid = side.by.point({ x: at.x + over.x * long * flat / 2, y: at.y + over.y * long * flat / 2 });
    g.setPosition(foot.x, foot.y).setDepth(mid.x + mid.y + 0.25);
  }

  // Those on the screen as they are now, for the live turn.
  arms(): Bar[] { return this.shown.filter(s => s.bar.visible).map(({ arm: { at, over, long }, c }) => ({ at, over, long, behind: BEHIND, high: PIVOT, angle: angleOf(c.up), stripes: STRIPES })); }
  cards(glow: number): Card[] {
    const lit = Math.floor(this.time / FLASHES) % 2;
    return this.shown.filter(s => s.bar.visible && s.c.closing).map(s => {
      const { glow: image } = s.lamps[lit]!, { way } = s.gate;
      return { at: this.lamp(s, lit), up: FLASH.up * this.up, frame: image.frame, originX: 0.5, originY: 0.5, scale: 26 / image.frame.width, glow: { colour: RED, alpha: 0.45 + 0.5 * glow, faces: { x: -way.x, y: -way.y } } };
    });
  }
}
