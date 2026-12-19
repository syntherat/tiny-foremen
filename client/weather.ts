// Rain and lightning over the town (see shared/weather.ts for which weather
// when). Cloudy and sunny skies draw nothing here: they only dim the day and
// night tint.
//
// The drops live in view-relative coordinates (0..1 across and down what the
// camera sees), so panning and zooming never leave the rain behind or bunch
// it up. Each frame they are turned into world positions for the current
// view and drawn as short slanted streaks into one Graphics, sized by 1/zoom
// so they look the same on screen however far in or out you are.

import * as Phaser from 'phaser';
import type { Weather } from '../shared/weather.ts';

const POOL = 150; // the most drops ever drawn (a storm)
const AMOUNT: Record<Weather, number> = { sunny: 0, cloudy: 0, rain: 0.45, storm: 1 }; // share of the pool
const FADE_PER_SECOND = 1; // so rain starts and stops over about a second
const COLOR = 0xb4c4d8; // light blue-grey
const ALPHA = 0.55;
const FALL = 900; // screen pixels a second, straight down
const DRIFT = 220; // screen pixels a second sideways: the slant
const LENGTH = 16; // streak length on screen, pixels
const WIDTH = 1.5; // streak thickness on screen, pixels

// Lightning, storms only: a quick white flash added over the view.
const FLASH_MIN_S = 4;
const FLASH_MAX_S = 9;
const FLASH_ALPHA = 0.35;
const FLASH_FADE_S = 0.25;

type Drop = { u: number; v: number; speed: number }; // speed: 0.8 to 1.2, so drops don't fall in lockstep

export class WeatherView {
  private readonly rain: Phaser.GameObjects.Graphics;
  private readonly flash: Phaser.GameObjects.Rectangle;
  private readonly drops: Drop[] = [];
  private weather: Weather = 'sunny';
  private amount = 0; // eases toward AMOUNT[weather]
  private untilFlash = randomFlashWait();
  private flashAge = Infinity; // seconds since the last flash began

  constructor(scene: Phaser.Scene, depth: number) {
    this.rain = scene.add.graphics().setDepth(depth);
    this.flash = scene.add.rectangle(0, 0, 1, 1, 0xffffff).setOrigin(0).setDepth(depth + 0.1)
      .setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setVisible(false);
    for (let i = 0; i < POOL; i++) {
      this.drops.push({ u: Math.random(), v: Math.random(), speed: 0.8 + Math.random() * 0.4 });
    }
  }

  set(weather: Weather): void {
    if (weather === 'storm' && this.weather !== 'storm') this.untilFlash = randomFlashWait();
    this.weather = weather;
  }

  // `view`: the camera's worldView. `seconds`: time since the last frame.
  update(seconds: number, view: Phaser.Geom.Rectangle, zoom: number): void {
    this.easeAmount(seconds);
    this.drawRain(seconds, view, zoom);
    this.lightning(seconds, view);
  }

  private easeAmount(seconds: number): void {
    const target = AMOUNT[this.weather];
    const step = FADE_PER_SECOND * seconds;
    this.amount = this.amount < target ? Math.min(target, this.amount + step) : Math.max(target, this.amount - step);
  }

  private drawRain(seconds: number, view: Phaser.Geom.Rectangle, zoom: number): void {
    const g = this.rain;
    g.clear();
    const count = Math.round(this.amount * POOL);
    if (count === 0) return;

    // The view's size on screen, to turn screen speeds into view fractions.
    const screenW = view.width * zoom;
    const screenH = view.height * zoom;
    // One streak, in world units: points back up along the way it falls.
    const len = LENGTH / zoom;
    const norm = Math.hypot(DRIFT, FALL);
    const dx = (-DRIFT / norm) * len;
    const dy = (-FALL / norm) * len;

    g.lineStyle(WIDTH / zoom, COLOR, ALPHA);
    g.beginPath();
    // Every drop moves, drawn or not, so the ones that come back in are spread out.
    for (let i = 0; i < POOL; i++) {
      const d = this.drops[i]!;
      d.v += (FALL * d.speed * seconds) / screenH;
      d.u += (DRIFT * d.speed * seconds) / screenW;
      if (d.v > 1) { d.v -= 1 + Math.random() * 0.1; d.u = Math.random(); }
      if (d.u > 1) d.u -= 1;
      if (i >= count) continue;
      const x = view.x + d.u * view.width;
      const y = view.y + d.v * view.height;
      g.moveTo(x, y);
      g.lineTo(x + dx, y + dy);
    }
    g.strokePath();
  }

  private lightning(seconds: number, view: Phaser.Geom.Rectangle): void {
    if (this.weather === 'storm') {
      this.untilFlash -= seconds;
      if (this.untilFlash <= 0) {
        this.untilFlash = randomFlashWait();
        this.flashAge = 0;
      }
    }
    this.flashAge += seconds;
    const alpha = FLASH_ALPHA * (1 - this.flashAge / FLASH_FADE_S);
    if (alpha <= 0) { this.flash.setVisible(false); return; }
    this.flash.setVisible(true).setAlpha(alpha)
      .setPosition(view.x - 10, view.y - 10).setSize(view.width + 20, view.height + 20);
  }
}

function randomFlashWait(): number {
  return FLASH_MIN_S + Math.random() * (FLASH_MAX_S - FLASH_MIN_S);
}
