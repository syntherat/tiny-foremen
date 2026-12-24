// What there is to see of a small emergency (shared/city/emergencies.ts says what happens): the people, a litter bin
// that burns, the water, steam from a bonnet. The vehicles are drawn with the traffic. Nothing here is kept: every
// frame is worked out from the clock.
import type * as Phaser from 'phaser';
import { figures, seen, spotOf, work, type Emergency, type Figure } from '../../shared/city/emergencies.ts';
import { CREW_SHOWS, folkFrame, FOLK_SHOWS, PORTER_SHOWS, type FolkSheet } from '../../shared/city/folk.ts';
import type { Pose } from '../../shared/city/traffic.ts';
import type { Light } from '../../shared/daylight.ts';
import { noise } from '../../shared/noise.ts';
import type { Point } from '../../shared/town.ts';
import { facingOf } from '../../shared/walk.ts';
import { iso } from '../iso.ts';
import { UNIT } from './foreman.ts';
import { softDot, through } from './night.ts';
import type { Side } from './side.ts';
import type { Card } from './turn.ts';
import { put, sheetOf, SIZE } from './townspeople.ts';

const SHOWS = { townspeople: FOLK_SHOWS, crew: CREW_SHOWS, porters: PORTER_SHOWS };
const AWAY = 90; //          pixels off the screen where nothing is drawn
const HANDS = 10, BIN = 7; // pixels up: where the hose is held, and the rim of the bin
const HOSE = 0xb23a2c, WATER = 0xcfeaf7, GROUND = -1.05;
const FINE = 4; //           the bin is drawn so much sharper

// A green litter bin. It looks the same from every side.
function litterBin(scene: Phaser.Scene): string {
  const key = 'city-bin', W = 12, H = 16;
  if (scene.textures.exists(key)) return key;
  const t = scene.textures.createCanvas(key, W * FINE, H * FINE)!, c = t.context, oval = (y: number, w: number, h: number, hue: string) => { c.fillStyle = hue; c.beginPath(); c.ellipse(W / 2, y, w, h, 0, 0, Math.PI * 2); c.fill(); };
  c.scale(FINE, FINE);
  oval(13.6, 5.4, 2.4, 'rgba(30,40,40,0.22)');
  const g = c.createLinearGradient(2, 0, 10, 0);
  g.addColorStop(0, '#4d8a63'); g.addColorStop(0.45, '#3b7552'); g.addColorStop(1, '#28543a');
  c.fillStyle = g; c.beginPath(); c.moveTo(2, 4.5); c.lineTo(2.7, 13); c.ellipse(W / 2, 13, 3.3, 1.5, 0, Math.PI, 0, true); c.lineTo(10, 4.5); c.fill();
  c.strokeStyle = 'rgba(20,45,32,0.45)'; c.lineWidth = 0.5;
  for (const x of [3.9, 6, 8.1]) { c.beginPath(); c.moveTo(x, 6); c.lineTo(x + (6 - x) * 0.12, 13.6); c.stroke(); }
  oval(4.5, 4.4, 1.9, '#5b9b72'); oval(4.5, 3.4, 1.35, '#1c211f');
  t.refresh();
  return key;
}

const depth = (p: Point) => Math.floor(p.x) + Math.floor(p.y) + 0.45 + (p.x + p.y) % 1 * 0.04; // as everybody on the pavement
type Pixel = { x: number; y: number };

export class EmergencyArt {
  private readonly images = new Map<string, Phaser.GameObjects.Image>();
  private readonly used = new Set<string>();
  private hose?: Phaser.GameObjects.Graphics | undefined;
  private readonly sheets = new Map<string, FolkSheet | null>(); // null: on its way
  private people: { f: Figure; image: Phaser.GameObjects.Image }[] = [];
  private side?: Side;
  private readonly scene: Phaser.Scene;
  constructor(scene: Phaser.Scene) { this.scene = scene; }

  // `broken`: how the car stands that broke down.
  update(e: Emergency | undefined, clock: number, side: Side, view: Phaser.Geom.Rectangle, light: Light, broken: Pose | undefined): void {
    if (side !== this.side) { this.side = side; side.take([...this.images.values(), ...(this.hose ? [this.hose] : [])]); }
    this.used.clear(); this.people = []; this.hose?.clear();
    if (e) {
      const at = side.by.point(spotOf(e)), p = iso(at.x, at.y);
      if (p.x > view.left - AWAY && p.x < view.right + AWAY && p.y > view.top - AWAY && p.y < view.bottom + AWAY) this.draw(e, clock, side, light, broken, at, p);
    }
    for (const [key, image] of this.images) if (!this.used.has(key)) { image.destroy(); this.images.delete(key); }
    if (!e && this.hose) { this.hose.destroy(); this.hose = undefined; }
  }

  private draw(e: Emergency, clock: number, side: Side, light: Light, broken: Pose | undefined, at: Point, p: Pixel): void {
    const whole = seen(e, clock), { done, busy } = work(e, clock), all = figures(e, clock);
    all.forEach((f, i) => this.person(`person-${i}`, f, side, light));
    if (e.kind === 'fire') {
      const deep = depth(at), bin = this.image('bin', litterBin(this.scene)), burns = Math.min(1, (clock - e.began) / 3) * (1 - done) * (e.stage === 'over' ? whole : 1);
      bin.setOrigin(0.5, 0.85).setScale(0.78 / FINE).setPosition(p.x, p.y).setDepth(deep).setAlpha(whole).setTint(light.tint);
      this.fire({ x: p.x, y: p.y - BIN }, deep, burns, clock, light);
      const smoke = Math.max(burns, done > 0 ? 0.55 * whole : 0);
      this.puffs('smoke', { x: p.x, y: p.y - BIN - 6 * burns }, deep + 0.03, clock, 9, 0.34, 64, smoke * 0.62, through(done > 0.3 ? 0xd9dcde : 0x5d5f63, light.tint));
      const crew = all.find(f => f.sheet === 'porters');
      if (crew) this.water(e, crew, side, light, p, busy, clock);
    }
    if (broken && e.stage !== 'over' && done < 0.7) {
      const nose = side.by.point({ x: broken.at.x + broken.way.x * 0.42, y: broken.at.y + broken.way.y * 0.42 }), q = iso(nose.x, nose.y);
      this.puffs('steam', { x: q.x, y: q.y - 6 }, nose.x + nose.y + 0.5, clock, 6, 0.55, 26, 0.6 * whole, through(0xf3f5f6, light.tint));
    }
  }

  private image(key: string, texture: string): Phaser.GameObjects.Image {
    let image = this.images.get(key);
    if (!image) { this.images.set(key, image = this.scene.add.image(0, 0, texture)); this.side!.take([image]); }
    this.used.add(key);
    return image;
  }

  private person(key: string, f: Figure, side: Side, light: Light): void {
    const sheet = this.sheets.get(f.sheet);
    if (sheet === undefined) { this.sheets.set(f.sheet, null); sheetOf(this.scene, f.sheet).then(s => { this.sheets.set(f.sheet, s); }, () => { /* said already */ }); }
    if (!sheet) return;
    const at = side.by.point(f.at), way = side.by.step(f.way), p = iso(at.x, at.y), on = iso(way.x, way.y), image = this.image(`${key}-${f.sheet}`, f.sheet);
    put(image, sheet, folkFrame(sheet, SHOWS[f.sheet], f.who, f.walks ? 'walk' : 'stand', f.lies ? 3 : facingOf(way.x, way.y, 3), f.step));
    image.setScale(UNIT * SIZE / sheet.tall).setPosition(p.x, p.y).setDepth(depth(at) + 0.005).setAlpha(f.seen).setTint(light.tint).setRotation(f.lies ? Math.atan2(on.y, on.x) + Math.PI / 2 : 0);
    if (!f.lies) this.people.push({ f, image });
  }

  private fire(at: Pixel, deep: number, burns: number, clock: number, light: Light): void {
    if (burns < 0.02) return;
    for (let i = 0; i < 7; i++) {
      const t = (clock * (1.1 + 0.25 * noise(i, 1, 77)) + i / 7) % 1, k = Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.12)) * (0.45 + 0.55 * burns), x = (noise(i, 2, 77) - 0.5) * 6 + Math.sin(clock * 7 + i) * 0.9;
      const flame = this.image(`flame-${i}`, softDot(this.scene)).setData('light', 1);
      flame.setPosition(at.x + x * (1 - t * 0.6), at.y + 1 - t * 19 * (0.4 + 0.6 * burns)).setDisplaySize(12 * k * (1 - t * 0.55), 17 * k * (1 - t * 0.3)).setTint(t < 0.3 ? 0xffe27a : t < 0.62 ? 0xff9a2a : 0xe8481f).setAlpha(Math.min(1, burns * 1.4) * (1 - t * 0.5)).setDepth(deep + 0.01 + (1 - t) * 0.01);
    }
    const shine = this.image('shine', softDot(this.scene)).setData('light', 1).setBlendMode('ADD'), size = 34 + 5 * Math.sin(clock * 11) + light.glow * 60;
    shine.setPosition(at.x, at.y + 2).setDisplaySize(size, size * 0.62).setTint(0xff8a30).setAlpha(burns * (0.18 + 0.4 * light.glow)).setDepth(deep + 0.025);
  }

  // Little clouds that rise, grow and thin out.
  private puffs(name: string, at: Pixel, deep: number, clock: number, many: number, pace: number, up: number, alpha: number, tint: number): void {
    if (alpha < 0.02) return;
    for (let i = 0; i < many; i++) {
      const turn = clock * pace + i / many, t = turn % 1, luck = noise(i, Math.floor(turn), 78);
      this.image(`${name}-${i}`, softDot(this.scene)).setPosition(at.x + (luck - 0.5) * 5 + t * t * up * 0.3, at.y - t * up).setDisplaySize(up * (0.13 + 0.38 * t), up * (0.12 + 0.34 * t)).setAlpha(alpha * Math.min(1, t * 6) * (1 - t)).setTint(tint).setDepth(deep);
    }
  }

  // The hose from the engine to whoever holds it, and the water from there onto the fire.
  private water(e: Emergency, crew: Figure, side: Side, light: Light, fire: Pixel, busy: boolean, clock: number): void {
    const { mid, way, to } = e, reel = side.by.point({ x: mid.x - way.x * 0.75 + to.x * 1.02, y: mid.y - way.y * 0.75 + to.y * 1.02 }), a = iso(reel.x, reel.y), man = side.by.point(crew.at), b = iso(man.x, man.y);
    if (!this.hose) { this.hose = this.scene.add.graphics(); side.take([this.hose]); }
    this.hose.setDepth(GROUND).setAlpha(crew.seen).lineStyle(1.5, through(HOSE, light.tint), 1).beginPath().moveTo(a.x, a.y - 5);
    for (let i = 1; i <= 12; i++) { const t = i / 12, sag = Math.sin(t * Math.PI) * 5; this.hose.lineTo(a.x + (b.x - a.x) * t, a.y - 5 * (1 - t) ** 3 + (b.y - a.y) * t + sag * 0.6 - HANDS * Math.max(0, t - 0.8) * 5 * 0.7); }
    this.hose.strokePath();
    if (!busy) return;
    const from = { x: b.x, y: b.y - HANDS }, goal = { x: fire.x, y: fire.y - BIN }, deep = Math.max(depth(man), depth(side.by.point(spotOf(e)))) + 0.035;
    for (let i = 0; i < 26; i++) {
      const t = (clock * 2.6 + i / 26) % 1, spread = (noise(i, Math.floor(clock * 2.6 + i / 26), 79) - 0.5) * 5 * t;
      this.image(`drop-${i}`, softDot(this.scene)).setPosition(from.x + (goal.x - from.x) * t, from.y + (goal.y - from.y) * t - Math.sin(t * Math.PI) * 7 + spread).setDisplaySize(3 + 2.4 * t, 2.6 + 1.6 * t).setTint(through(WATER, light.tint)).setAlpha(0.85).setDepth(deep);
    }
  }

  // The people as they stand, for the live turn.
  cards(): Card[] { return this.people.map(({ f, image: { frame, scaleX, originX, originY } }) => ({ at: f.at, up: 0, frame, scale: scaleX, originX, originY })); }
}
