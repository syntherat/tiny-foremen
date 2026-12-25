// The weather over a new city (docs/weather.md): the shadows of clouds, rain, snow, fog and lightning, and what they
// do to the light. shared/city/sky.ts says what the weather is; here it only passes over into what it is now.
// Rain and snow fall over the screen, not the land, so there is as much of it however far you zoom out.
import * as Phaser from 'phaser';
import { DENSE } from '../device.ts';
import { mixColor, type Light } from '../../shared/daylight.ts';
import { noise } from '../../shared/noise.ts';
import type { Sky } from '../../shared/city/sky.ts';
import { softDot, through } from './night.ts';
import type { Side } from './side.ts';

const TOP = 9e5; //          over the city, under the words that float up
const TURNS = 5; //          seconds the weather takes to turn
const SOAKS = 15, DRIES = 90; // seconds till the streets are wet, and dry again
const STEPS = 40; //         the light changes in so many steps: each one tints every picture again
const DARK = [0.5, 0.57, 0.7]; // the darkest a storm makes the day: red, green, blue
const DROPS = 620, FLAKES = 900, FULL = 1440 * 900; // on a screen of this size
const PATCH = 240; //        the clouds' picture, which repeats. No power of two: those get mipmaps, which draw a line where it does
const ACROSS = 1.4; //      so many of it side by side at most: from further away a bigger one takes over, or you'd see it repeat
const FLASH = { from: 7, to: 16, fade: 0.45, alpha: 0.26 };
const FEW = matchMedia('(prefers-reduced-motion: reduce)');

type Drift = [near: Phaser.GameObjects.TileSprite, far: Phaser.GameObjects.TileSprite];
type Bit = { u: number; v: number; speed: number; size: number; sway: number; image?: Phaser.GameObjects.Image };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export class SkyView {
  private readonly scene: Phaser.Scene;
  private readonly rain: Phaser.GameObjects.Graphics;
  private readonly veil: Phaser.GameObjects.Rectangle;
  private readonly flash: Phaser.GameObjects.Rectangle;
  private readonly shadows: Drift;
  private readonly mist: Drift[];
  private readonly drops = bits(DROPS);
  private readonly flakes = bits(FLAKES);
  private now?: Sky;
  private wet = 0;
  private blown = 0; //      how far the wind has carried the clouds
  private age = 0; //        seconds
  private next = 3; //       seconds till it flashes
  private flashed = Infinity;
  private side?: Pick<Side, 'take'>;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    const tile = (key: string, depth: number): Drift => { const one = () => scene.add.tileSprite(0, 0, 8, 8, key).setOrigin(0).setDepth(depth).setVisible(false); return [one(), one()]; };
    this.shadows = tile(patches(scene, 'city-shadows', '20,32,56', 0.5, 0.68), TOP);
    this.mist = [0, 1].map(i => tile(patches(scene, 'city-mist', '255,255,255', 0.2, 0.9), TOP + 0.2 + i / 10));
    this.veil = scene.add.rectangle(0, 0, 8, 8, 0xffffff).setOrigin(0).setDepth(TOP + 0.1).setVisible(false);
    this.rain = scene.add.graphics().setDepth(TOP + 0.5);
    this.flash = scene.add.rectangle(0, 0, 8, 8, 0xdfe8ff).setOrigin(0).setDepth(TOP + 0.6).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
  }

  get wind(): number { return this.now?.wind ?? 0; }

  // Onto the side in view: a side takes what is on it when it goes, and a hidden one shows nothing.
  onto(side: Pick<Side, 'take'>): void {
    if (side === this.side) return;
    this.side = side;
    side.take([...this.shadows, ...this.mist.flat(), this.veil, this.rain, this.flash, ...this.flakes.flatMap(f => f.image ? [f.image] : [])]);
  }

  // Towards this weather; the first time at once.
  turn(to: Sky, dt: number): void {
    const now = this.now ??= { ...to }, k = Math.min(1, dt / TURNS);
    if (this.age === 0) this.wet = to.snow || to.fall < 0.04 ? 0 : 1;
    this.age += dt;
    const { cloud, fall, fog, wind } = now, near = (a: number, b: number) => a + Math.max(-k, Math.min(k, b - a));
    // Rain stops before it snows.
    const turned = to.snow !== now.snow, falls = near(fall, turned ? 0 : to.fall);
    this.now = { ...to, snow: turned && falls > 0 ? now.snow : to.snow, cloud: near(cloud, to.cloud), fog: near(fog, to.fog), wind: near(wind, to.wind), fall: falls };
    const soaked = now.snow ? 0 : Math.min(1, now.fall * 2.5);
    this.wet = soaked > this.wet ? Math.min(soaked, this.wet + dt / SOAKS) : Math.max(soaked, this.wet - dt / DRIES);
    this.blown += dt * (10 + 60 * now.wind);
  }

  // The day's or night's light, under this sky. In a storm the lamps come on.
  over(light: Light): Light {
    const now = this.now;
    if (!now) return light;
    const step = (n: number) => Math.round(n * STEPS) / STEPS, heavy = Math.max(0, now.fall - 0.65) / 0.35;
    const dark = step(Math.min(1, now.cloud ** 2 * 0.26 + now.fall * (now.snow ? 0.12 : 0.26) + heavy * (now.snow ? 0.2 : 0.42)) * (1 - 0.55 * light.glow));
    let tint = 0;
    [16, 8, 0].forEach((s, i) => { tint |= Math.round((light.tint >> s & 255) * lerp(1, DARK[i]!, dark)) << s; });
    return { ...light, tint, glow: Math.max(light.glow, step(heavy * 0.55)), wet: step(this.wet) };
  }

  update(dt: number, cam: Phaser.Cameras.Scene2D.Camera, light: Light): void {
    const { now } = this;
    if (!now) return;
    const { worldView: view } = cam, zoom = cam.zoom / DENSE, day = 1 - light.glow;
    // Under broken clouds shadows drift over the city; a closed sky has none.
    this.spread(this.shadows, view, 7, 0.24 * day * bump(now.cloud), this.blown);
    const thick = now.fog + (now.snow ? Math.max(0, now.fall - 0.6) * 0.9 : now.fall * 0.12);
    this.veil.setVisible(thick > 0.01).setPosition(view.x, view.y).setSize(view.width, view.height).setFillStyle(through(0xdde4ea, light.tint), thick * 0.32);
    this.mist.forEach((m, i) => { this.spread(m, view, 5 + i * 4, thick * 0.42, this.blown * (i ? -0.5 : 0.8) + i * 777); for (const t of m) t.setTint(through(0xe6ebef, light.tint)); });
    this.falling(dt, view, zoom, now, light);
    this.lightning(dt, view, now);
  }

  // Each step further out the picture is four times as big, one fading into the next.
  private spread(drift: Drift, view: Phaser.Geom.Rectangle, scale: number, alpha: number, along: number): void {
    const far = Math.max(0, Math.log(view.width / (PATCH * scale * ACROSS)) / Math.log(4)), step = Math.floor(far), next = Math.min(1, (far - step) / 0.4);
    drift.forEach((t, i) => {
      const seen = alpha * (i ? next : 1 - next), size = scale * 4 ** (step + i);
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
          const t = this.age * 2.4 + noise(i, 7, 620), n = Math.floor(t), r = 1 + (t - n) * 3.5;
          g.strokeEllipse(view.x + noise(i, n, 621) * view.width, view.y + noise(i, n, 622) * view.height, r * 2, r);
        }
      }
    }
    const flakes = snow ? Math.min(FLAKES, Math.round(fall * FLAKES * room * calm)) : 0;
    this.flakes.forEach((f, i) => {
      if (i >= flakes) { f.image?.setVisible(false); return; }
      const down = (55 + 130 * wind) * (0.5 + f.size), over = 18 + 420 * wind * wind;
      f.v += down * f.speed * dt / high; f.u += (over * f.speed + Math.sin(this.age * 1.3 + f.sway) * 16) * dt / wide; wrap(f);
      const size = (4.5 + 7 * f.size) / zoom;
      if (!f.image) { f.image = this.scene.add.image(0, 0, softDot(this.scene)).setDepth(TOP + 0.5); this.side?.take([f.image]); }
      f.image.setVisible(true).setPosition(view.x + f.u * view.width, view.y + f.v * view.height).setDisplaySize(size, size).setTint(mixColor(light.tint, 0xffffff, 0.45));
    });
  }

  private lightning(dt: number, view: Phaser.Geom.Rectangle, { storm, fall }: Sky): void {
    if (storm && fall > 0.8 && !FEW.matches && (this.next -= dt) < 0) { this.next = lerp(FLASH.from, FLASH.to, Math.random()); this.flashed = 0; }
    this.flashed += dt;
    const alpha = FLASH.alpha * (1 - this.flashed / FLASH.fade);
    this.flash.setVisible(alpha > 0).setAlpha(Math.max(0, alpha)).setPosition(view.x, view.y).setSize(view.width, view.height);
  }
}

const bits = (n: number): Bit[] => Array.from({ length: n }, () => ({ u: Math.random(), v: Math.random(), speed: 0.8 + Math.random() * 0.4, size: Math.random() ** 2, sway: Math.random() * 7 }));
function wrap(b: Bit): void { if (b.v > 1) { b.v %= 1; b.u = Math.random(); } b.u = (b.u % 1 + 1) % 1; }
const bump = (cloud: number) => Math.max(0, Math.min(1, cloud / 0.35, (0.95 - cloud) / 0.25));

// Soft patches that repeat without a seam. from, to: where they begin, and where they are at their thickest.
function patches(scene: Phaser.Scene, key: string, colour: string, from: number, to: number): string {
  if (scene.textures.exists(key)) return key;
  const t = scene.textures.createCanvas(key, PATCH, PATCH)!, image = t.context.createImageData(PATCH, PATCH), [r, g, b] = colour.split(',').map(Number) as [number, number, number];
  const at = (x: number, y: number, n: number, salt: number) => { // a value for each of n x n squares, smooth between
    const u = x / PATCH * n, v = y / PATCH * n, i = Math.floor(u), j = Math.floor(v), s = (q: number) => q * q * (3 - 2 * q), a = s(u - i), c = s(v - j), h = (p: number, q: number) => noise(p % n, q % n, salt);
    return lerp(lerp(h(i, j), h(i + 1, j), a), lerp(h(i, j + 1), h(i + 1, j + 1), a), c);
  };
  for (let y = 0, k = 0; y < PATCH; y++) for (let x = 0; x < PATCH; x++, k += 4) {
    const n = at(x, y, 4, 631) * 0.55 + at(x, y, 9, 632) * 0.28 + at(x, y, 19, 633) * 0.17, q = Math.min(1, Math.max(0, (n - from) / (to - from)));
    image.data.set([r, g, b, 255 * q * q * (3 - 2 * q)], k);
  }
  t.context.putImageData(image, 0, 0);
  t.refresh();
  return key;
}
