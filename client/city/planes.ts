// What moves at the airport (docs/airport.md): planes, their tugs, what serves them, and the trucks on the apron. The
// tower (shared/city/tower.ts) says who is where (onField.ts); here each is a picture of its 3D model from the way it heads
// (modelPics.ts), made when it is first needed and kept while it is of use. By night their lamps shine: red and green at
// the wing tips, white behind, a red one that flashes on the back, and two bright ones ahead near the runway.
import type * as Phaser from 'phaser';
import { mixColor, type Light } from '../../shared/daylight.ts';
import type { AirportLevel } from '../../shared/city/airport.ts';
import { placedAt, type Placed } from '../../shared/city/airportSite.ts';
import type { Plane } from '../../shared/city/tower.ts';
import type { CityView } from '../../shared/city/view.ts';
import { iso, tileAt } from '../iso.ts';
import { HIGH, UNIT } from './airportLamps.ts';
import { Arrivals } from './dropOff.ts';
import { lightsOf } from '../../shared/city/airportLights.ts';
import { ModelPics, type Pic } from './modelPics.ts';
import { OnField, type Pose } from './onField.ts';
import { softDot } from './night.ts';
import type { Side } from './side.ts';
import type { Card } from './turn.ts';

const MOST = 220; //                               pictures kept
const GROUND = -1.04, FROM = 0.16; // the shadows' depth; from this zoom on
const SHADOW = 0.2; //                             how dark
const GREEN = 0x38f08a, WHITE = 0xfff6dc;
type Drawn = { image: Phaser.GameObjects.Image; shade: Phaser.GameObjects.Image; lamps: Phaser.GameObjects.Image[]; seen: number; pic?: Pic };

export class Planes {
  private readonly field: OnField;
  private readonly scene: Phaser.Scene;
  private readonly pics: ModelPics;
  private readonly drawn = new Map<string, Drawn>();
  private readonly seed: number;
  private front?: Arrivals | undefined; // the street's side
  private frontOf = '';
  private side?: Side;
  private clock = 0;
  private frame = 0;

  constructor(scene: Phaser.Scene, view: CityView) { this.scene = scene; this.seed = view.world.seed; this.field = new OnField(view); this.pics = new ModelPics(scene, 'air', MOST); this.setCity(view); }

  // The airport as it is now: which taxiways there are, and which stands can be used.
  setCity(view: CityView): void {
    this.field.setCity(view); const at = view.airport, s = at?.now, face = at && s?.ground && s.open ? [at.kind, at.shape, s.ground].join() : '';
    if (face !== this.frontOf) { this.frontOf = face; this.front?.destroy(); this.front = face ? new Arrivals(this.scene, placedAt(at!), s!.ground as AirportLevel, this.seed) : undefined; }
  }

  // An agent's call to a connected service, and its answer.
  call(who: string, colour: number): void { this.field.call(who, colour); }
  answer(who: string): void { this.field.answer(who); }

  onto(side: Side): void {
    if (side === this.side) return; this.side = side; this.front?.onto(side); if (this.beacon) side.take(this.beacon);
    side.take([...this.drawn.values()].flatMap(d => [d.shade, d.image, ...d.lamps]));
  }

  // clock: seconds that run on; hour: of the day.
  update(dt: number, side: Side, cam: Phaser.Cameras.Scene2D.Camera, light: Light, hour: number): void {
    this.onto(side); this.clock += dt; this.frame++; this.front?.update(dt, side, cam, light, hour, this.clock * 1000);
    const { placed } = this.field;
    if (placed) {
      const { worldView: v, zoom } = cam;
      this.field.update(dt, hour, (id, model, p, alpha = 1, plane, moving = false) => {
        const at = placed.tile(p), q = side.by.point(at), foot = iso(q.x, q.y), high = p.up * HIGH, room = 260;
        if (zoom < FROM || foot.x < v.x - room || foot.x > v.right + room || foot.y - high < v.y - room || foot.y - high > v.bottom + room) return;
        const d = side.by.step(placed.step({ x: Math.sin(p.head), y: Math.cos(p.head) })), pic = this.pics.of(model, Math.atan2(d.x, d.y), p.tip), shadow = this.pics.of(model.replace(/:(up|down|still)$/, ':up'), Math.atan2(d.x, d.y), 0, 'shade');
        let o = this.drawn.get(id); if (!o && !pic) return;
        if (!o) { o = { image: this.scene.add.image(0, 0, pic!.key).setScale(0.5), shade: this.scene.add.image(0, 0, pic!.key).setScale(0.5).setVisible(false).setDepth(GROUND), lamps: [], seen: 0 }; this.drawn.set(id, o); side.take([o.shade, o.image]); }
        o.seen = this.frame;
        if (pic && pic !== o.pic) { o.pic = pic; o.image.setTexture(pic.key).setOrigin(pic.originX, pic.originY); }
        // In the air above all that stands; on the ground among it.
        o.image.setPosition(foot.x, foot.y - high).setAlpha(alpha).setTint(mixColor(light.tint, 0xfff2dc, light.glow * (p.up > 0.05 ? 0.12 : 0.34))).setVisible(true).setDepth(q.x + q.y + (plane ? 0.7 : 0.35) + Math.min(1, p.up) * 60);
        if (shadow && shadow.key) o.shade.setTexture(shadow.key).setOrigin(shadow.originX, shadow.originY).setPosition(foot.x + 3 + high * 0.5, foot.y + 1 + high * 0.12).setAlpha(alpha * SHADOW / (1 + p.up * 0.5)).setTint(0x1c2438).setVisible(true);
        this.lamps(o, side, placed, p, plane, light.glow * alpha, moving);
      });
    }
    this.turnBeacon(side, light.glow);
    for (const [id, d] of this.drawn) if (d.seen !== this.frame) { for (const o of [d.image, d.shade, ...d.lamps]) o.destroy(); this.drawn.delete(id); }
    this.pics.tidy(() => [...this.drawn.values()].flatMap(d => [d.image.texture.key, d.shade.texture.key]));
  }

  private lamps(o: Drawn, side: Side, placed: Placed, p: Pose, plane: Plane | undefined, glow: number, moving: boolean): void {
    const on = plane && moving && glow > 0.04; if (!on) { for (const l of o.lamps) l.setVisible(false); return; }
    if (!o.lamps.length) { o.lamps = Array.from({ length: 6 }, () => this.scene.add.image(0, 0, softDot(this.scene)).setBlendMode('ADD').setData('light', 1)); side.take(o.lamps); }
    const s = Math.sin(p.head), c = Math.cos(p.head);
    const face = placed.step({ x: s, y: c }), seen = side.by.step(face); // the bright ones ahead only from before it
    this.field.lamps(plane, p).forEach(([a, r, up, colour, wide, bright], i) => { const q = side.by.point(placed.tile({ x: p.x + s * a - c * r, y: p.y + c * a + s * r })), at = iso(q.x, q.y), ahead = i > 3 ? Math.max(0, (seen.x + seen.y) * 0.6 + 0.35) : 1; o.lamps[i]!.setPosition(at.x, at.y - (p.up + up) * HIGH).setDisplaySize(wide * UNIT, wide * UNIT).setTint(colour).setAlpha(Math.min(1, bright * glow * ahead)).setVisible(bright > 0).setDepth(o.image.depth + 0.1); });
  }

  // The tower's beacon goes round all night, white one way and green the other: bright when it points at you.
  private beacon?: Phaser.GameObjects.Image[];
  private turnBeacon(side: Side, glow: number): void {
    const level = this.field.site?.now?.open, at = level && glow > 0.04 ? lightsOf(this.field.placed!.airport, level).beacon : null;
    if (!at) { for (const b of this.beacon ?? []) b.setVisible(false); return; }
    if (!this.beacon) { this.beacon = [WHITE, GREEN].map(c => this.scene.add.image(0, 0, softDot(this.scene)).setBlendMode('ADD').setTint(c).setData('light', 1)); side.take(this.beacon); }
    const q = side.by.point(this.field.placed!.tile(at)), p = iso(q.x, q.y);
    this.beacon.forEach((b, i) => { const face = Math.max(0, Math.cos(this.clock * 1.4 + i * Math.PI)) ** 6; b.setPosition(p.x, p.y - (at.up + 0.12) * HIGH).setDisplaySize((0.5 + face * 1.5) * UNIT, (0.5 + face * 1.5) * UNIT).setAlpha(face * glow).setDepth(q.x + q.y + 1).setVisible(face > 0.01); });
  }

  // As they are now, for the live turn.
  cards(): Card[] {
    const side = this.side; if (!side) return [];
    return [...this.front?.cards() ?? [], ...[...this.drawn.values()].filter(d => d.image.visible && d.pic).map(({ image, pic }) => { const at = side.by.back(tileAt(image.x, image.y)); return { at, up: 0, frame: image.frame, originX: pic!.originX, originY: pic!.originY, scale: 0.5 }; })];
  }
}
