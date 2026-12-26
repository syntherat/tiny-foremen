// The weather over a new city (docs/weather.md): the shadows of clouds, rain, snow, fog and lightning, and what they
// do to the light. shared/city/sky.ts says what the weather is; here it only passes over into what it is now.
// Rain and snow fall over the screen, not the land, so there is as much of it however far you zoom out.
import * as Phaser from 'phaser';
import { DENSE } from '../device.ts';
import { mixColor, type Light } from '../../shared/daylight.ts';
import { noise } from '../../shared/noise.ts';
import type { Sky } from '../../shared/city/sky.ts';
import { DROPS, FEW, FLAKES, FULL, Overhead, PATCH, patches, stepsOf } from './overhead.ts';
import { softDot, through } from './night.ts';
import type { Side } from './side.ts';

const TOP = 9e5; //          over the city, under the words that float up
type Drift = [near: Phaser.GameObjects.TileSprite, far: Phaser.GameObjects.TileSprite];
type Bit = { u: number; v: number; speed: number; size: number; sway: number; image?: Phaser.GameObjects.Image };

export class SkyView {
  private readonly scene: Phaser.Scene;
  private readonly rain: Phaser.GameObjects.Graphics;
  private readonly veil: Phaser.GameObjects.Rectangle;
  private readonly flash: Phaser.GameObjects.Rectangle;
  private readonly shadows: Drift;
  private readonly mist: Drift[];
  private readonly drops = bits(DROPS);
  private readonly flakes = bits(FLAKES);
  private readonly is = new Overhead();
  private side?: Pick<Side, 'take'>;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    const tile = (key: string, depth: number): Drift => { const one = () => scene.add.tileSprite(0, 0, 8, 8, key).setOrigin(0).setDepth(depth).setVisible(false); return [one(), one()]; };
    this.shadows = tile(sheet(scene, 'city-shadows', '20,32,56', 0.5, 0.68), TOP);
    this.mist = [0, 1].map(i => tile(sheet(scene, 'city-mist', '255,255,255', 0.2, 0.9), TOP + 0.2 + i / 10));
    this.veil = scene.add.rectangle(0, 0, 8, 8, 0xffffff).setOrigin(0).setDepth(TOP + 0.1).setVisible(false);
    this.rain = scene.add.graphics().setDepth(TOP + 0.5);
    this.flash = scene.add.rectangle(0, 0, 8, 8, 0xdfe8ff).setOrigin(0).setDepth(TOP + 0.6).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
  }

  get wind(): number { return this.is.wind; }

  // Onto the side in view: a side takes what is on it when it goes, and a hidden one shows nothing.
  onto(side: Pick<Side, 'take'>): void {
    if (side === this.side) return;
    this.side = side;
    side.take([...this.shadows, ...this.mist.flat(), this.veil, this.rain, this.flash, ...this.flakes.flatMap(f => f.image ? [f.image] : [])]);
  }

  turn(to: Sky, dt: number): void { this.is.turn(to, dt); }
  over(light: Light): Light { return this.is.over(light); }

  update(dt: number, cam: Phaser.Cameras.Scene2D.Camera, light: Light): void {
    const { is } = this, { now, thick } = is;
    if (!now) return;
    const { worldView: view } = cam, zoom = cam.zoom / DENSE;
    // Under broken clouds shadows drift over the city; a closed sky has none.
    this.spread(this.shadows, view, 7, is.shadow(light), is.blown);
    this.veil.setVisible(thick > 0.01).setPosition(view.x, view.y).setSize(view.width, view.height).setFillStyle(through(0xdde4ea, light.tint), thick * 0.32);
    this.mist.forEach((m, i) => { this.spread(m, view, 5 + i * 4, thick * 0.42, is.blown * (i ? -0.5 : 0.8) + i * 777); for (const t of m) t.setTint(through(0xe6ebef, light.tint)); });
    this.falling(dt, view, zoom, now, light);
    const alpha = is.flash(dt);
    this.flash.setVisible(alpha > 0).setAlpha(alpha).setPosition(view.x, view.y).setSize(view.width, view.height);
  }

  private spread(drift: Drift, view: Phaser.Geom.Rectangle, scale: number, alpha: number, along: number): void {
    stepsOf(view.width, scale).forEach(({ size, shows }, i) => {
      const t = drift[i]!, seen = alpha * shows;
      t.setVisible(seen > 0.01);
      if (seen <= 0.01) return;
      t.setPosition(view.x, view.y).setSize(view.width, view.height).setAlpha(seen).setTileScale(size, size / 2);
      t.setTilePosition((view.x - along) / size % PATCH, (view.y - along / 2) / (size / 2) % PATCH);
    });
  }

  private falling(dt: number, view: Phaser.Geom.Rectangle, zoom: number, { fall, snow, wind }: Sky, light: Light): void {
    const wide = view.width * zoom, high = view.height * zoom, room = Math.min(1.8, wide * high / FULL), g = this.rain, calm = FEW.matches ? 0.4 : 1;
    g.clear();
    const count = snow ? 0 : Math.round(fall * DROPS * room * calm);
    if (count) {
      const down = 1050, over = 90 + 420 * wind, long = (15 + 15 * fall) / zoom, l = Math.hypot(down, over), dx = over / l * long, dy = down / l * long;
      g.lineStyle(1.5 / zoom, through(0xe2ecf6, mixColor(light.tint, 0xffffff, 0.35)), 0.3 + 0.2 * fall).beginPath();
      for (let i = 0; i < count; i++) {
        const d = this.drops[i % DROPS]!;
        if (i < DROPS) { d.v += down * d.speed * dt / high; d.u += over * d.speed * dt / wide; wrap(d); }
        const x = view.x + (d.u + (i < DROPS ? 0 : 0.37)) % 1 * view.width, y = view.y + (d.v + (i < DROPS ? 0 : 0.61)) % 1 * view.height;
        g.moveTo(x, y).lineTo(x - dx, y - dy);
      }
      g.strokePath();
      // Where drops land, close up.
      if (zoom > 0.7) {
        g.lineStyle(0.9, through(0xe4eef7, light.tint), 0.5);
        for (let i = 0; i < count / 9; i++) {
          const t = this.is.age * 2.4 + noise(i, 7, 620), n = Math.floor(t), r = 1 + (t - n) * 3.5;
          g.strokeEllipse(view.x + noise(i, n, 621) * view.width, view.y + noise(i, n, 622) * view.height, r * 2, r);
        }
      }
    }
    const flakes = snow ? Math.min(FLAKES, Math.round(fall * FLAKES * room * calm)) : 0;
    this.flakes.forEach((f, i) => {
      if (i >= flakes) { f.image?.setVisible(false); return; }
      const down = (55 + 130 * wind) * (0.5 + f.size), over = 18 + 420 * wind * wind;
      f.v += down * f.speed * dt / high; f.u += (over * f.speed + Math.sin(this.is.age * 1.3 + f.sway) * 16) * dt / wide; wrap(f);
      const size = (4.5 + 7 * f.size) / zoom;
      if (!f.image) { f.image = this.scene.add.image(0, 0, softDot(this.scene)).setDepth(TOP + 0.5); this.side?.take([f.image]); }
      f.image.setVisible(true).setPosition(view.x + f.u * view.width, view.y + f.v * view.height).setDisplaySize(size, size).setTint(mixColor(light.tint, 0xffffff, 0.45));
    });
  }
}

const bits = (n: number): Bit[] => Array.from({ length: n }, () => ({ u: Math.random(), v: Math.random(), speed: 0.8 + Math.random() * 0.4, size: Math.random() ** 2, sway: Math.random() * 7 }));
function wrap(b: Bit): void { if (b.v > 1) { b.v %= 1; b.u = Math.random(); } b.u = (b.u % 1 + 1) % 1; }
function sheet(scene: Phaser.Scene, key: string, colour: string, from: number, to: number): string {
  if (scene.textures.exists(key)) return key;
  const t = scene.textures.createCanvas(key, PATCH, PATCH)!;
  t.context.putImageData(patches(colour, from, to), 0, 0);
  t.refresh();
  return key;
}
