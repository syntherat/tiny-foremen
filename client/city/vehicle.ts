// One vehicle on the screen: its picture for the way it's heading, and its lamps. Where it goes is
// decided elsewhere; this only shows it.
import { ART_AT } from '../artAt.ts';
import * as Phaser from 'phaser';
import type { Point } from '../../shared/town.ts';
import { drawnAt, HEADINGS, rowId, SHARP, type Lamp, type Paint, type VehicleRow, type VehicleSheet } from '../../shared/vehicles.ts';
import { iso } from '../iso.ts';
import { lampGlow, softDot } from './night.ts';
import type { Card } from './turn.ts';

const SHEET = 'vehicles', UP = 19.6; // pixels up for a tile of height, in this projection
// As big as it is drawn (shared/vehicles.ts).
const grown = (r: VehicleRow): VehicleRow => { const k = drawnAt(r.wide), lamp = (l: Lamp) => l.map(n => n * k) as Lamp; return { ...r, long: r.long * k, wide: r.wide * k, head: lamp(r.head), tail: lamp(r.tail) }; };
const WHITE = 0xfff1c4, RED = 0xff3a2a, AMBER = 0xffa21f;
const BLINK = 360; // ms on, and as long off
// The blue and red lights on the roof of those that hurry (scripts/render/carModels.ts, lightBar): as a lamp of the sheet.
const ROOF: Record<string, Lamp> = { police: [0.09, 0.45, -0.02], ambulance: [0.14, 0.7, 0.13], 'fire-engine': [0.15, 0.63, 0.7] };
const BLUE = 0x2f6bff, SCARLET = 0xff2b22, BEAT = 760; // ms for red and blue once each, two flashes at a time

// Seen from far away the sharp sheet would shimmer: a small copy takes its place there.
const FAR = SHEET + '-far', LESS = 4;
function farSheet(scene: Phaser.Scene): string {
  if (scene.textures.exists(FAR)) return FAR;
  const from = scene.textures.get(SHEET).getSourceImage() as HTMLImageElement, half = document.createElement('canvas');
  half.width = from.width / 2; half.height = from.height / 2;
  half.getContext('2d')!.drawImage(from, 0, 0, half.width, half.height); // by halves, so every pixel counts
  const t = scene.textures.createCanvas(FAR, from.width / LESS, from.height / LESS)!;
  t.context.drawImage(half, 0, 0, t.width, t.height);
  t.refresh();
  return FAR;
}

export type Signals = { brake?: boolean; turn?: -1 | 0 | 1; hazard?: boolean; flash?: boolean }; // turn: which side it indicates, -1 left; hazard: both; flash: the lights on its roof

export function loadVehicles(scene: Phaser.Scene, base = ART_AT): void {
  scene.load.image(SHEET, base + 'kenney/vehicles/vehicles.png');
  scene.load.json(SHEET, base + 'kenney/vehicles/vehicles.json');
}

// The headlights' light on the road, from the bumper on, once for each heading.
const REACH = 2.6, SPREAD = 0.62, BEAM = 128; // tiles ahead, and to each side; a picture's sides
function beams(scene: Phaser.Scene): string {
  const key = 'vehicle-beams';
  if (scene.textures.exists(key)) return key;
  const t = scene.textures.createCanvas(key, BEAM * 4, BEAM * 4)!, c = t.context;
  for (let k = 0; k < HEADINGS; k++) {
    const turn = k * Math.PI * 2 / HEADINGS, sin = Math.sin(turn), cos = Math.cos(turn), on = iso(sin, cos), side = iso(cos, -sin), x = k % 4 * BEAM, y = Math.floor(k / 4) * BEAM;
    c.save();
    c.beginPath(); c.rect(x, y, BEAM, BEAM); c.clip();
    c.transform(on.x * REACH, on.y * REACH, side.x * SPREAD, side.y * SPREAD, x + BEAM / 2, y + BEAM / 2); // (1, 0): as far as it reaches
    const g = c.createRadialGradient(0.2, 0, 0, 0.5, 0, 0.5);
    g.addColorStop(0, 'rgba(255,222,150,0.9)'); g.addColorStop(0.4, 'rgba(255,208,125,0.4)'); g.addColorStop(1, 'rgba(255,195,110,0)');
    c.fillStyle = g; c.scale(1, 2); c.fillRect(0, -0.5, 1, 1);
    c.restore();
    t.add(k, 0, x, y, BEAM, BEAM);
  }
  t.refresh();
  return key;
}

// How far a picture turns to lie along a slope: fully when it drives across the screen, not at all
// when it drives straight up or down it.
function lean(sin: number, cos: number, climb: number): number {
  const flat = iso(sin, cos), way = Math.sign(flat.x) || 1, turn = Math.atan2((flat.y - climb) * way, flat.x * way) - Math.atan2(flat.y * way, flat.x * way);
  return turn * Math.min(1, Math.abs(flat.x) / 12);
}

export class Vehicle {
  readonly row: VehicleRow; // as big as it is drawn
  private readonly size: number;
  private readonly id: string;
  readonly kind: string;
  private readonly body: Phaser.GameObjects.Image;
  private readonly lamps: Phaser.GameObjects.Image[]; // front left, front right, back left, back right
  private readonly beam: Phaser.GameObjects.Image;
  private readonly roof: Phaser.GameObjects.Image[] = []; // red bulb and its shine, blue bulb and its shine, and what falls on the road

  constructor(scene: Phaser.Scene, kind: string, paint: Paint) {
    this.id = rowId(kind, paint); this.kind = kind;
    const row = (scene.cache.json.get(SHEET) as VehicleSheet)[this.id]!;
    this.row = grown(row); this.size = drawnAt(row.wide);
    const { at, width, height, midX, midY } = this.row, sheet = scene.textures.get(SHEET), small = scene.textures.get(farSheet(scene));
    for (let k = 0; k < HEADINGS; k++) if (!sheet.has(this.id + k)) {
      sheet.add(this.id + k, 0, ...at[k]!, width, height);
      small.add(this.id + k, 0, at[k]![0] / LESS, at[k]![1] / LESS, width / LESS, height / LESS);
    }
    this.body = scene.add.image(0, 0, SHEET, this.id + 0).setOrigin(midX / width, midY / height).setScale(this.size / SHARP);
    const glow = () => scene.add.image(0, 0, lampGlow(scene)).setBlendMode(Phaser.BlendModes.ADD).setVisible(false).setData('light', 1);
    this.lamps = [glow(), glow(), glow(), glow()];
    this.beam = scene.add.image(0, 0, beams(scene), 0).setBlendMode(Phaser.BlendModes.ADD).setVisible(false).setData('light', 1);
    if (kind in ROOF) for (let i = 0; i < 5; i++) this.roof.push(scene.add.image(0, 0, softDot(scene)).setBlendMode(i === 0 || i === 2 ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD).setVisible(false).setData('light', 1));
  }

  // The lights on its roof, red on the left and blue on the right.
  private flash(on: boolean, time: number, glow: number, spot: (lamp: Lamp, left: boolean) => Point, depth: number, ground: number): void {
    const beat = time % BEAT / BEAT, red = beat < 0.5, lit = beat % 0.5 < 0.36 && Math.floor(beat % 0.5 / 0.12) !== 1;
    this.roof.forEach((o, i) => {
      const pool = i === 4, mine = pool || red === i < 2;
      o.setVisible(on && lit && mine);
      if (!o.visible) return;
      const left = pool ? red : i < 2, p = pool ? spot([0, 0, ROOF[this.kind]![2] * this.size], true) : spot(ROOF[this.kind]!.map(n => n * this.size) as Lamp, left), shine = i % 2 === 1, size = pool ? 96 : shine ? 24 + 20 * glow : 7;
      o.setPosition(p.x, p.y).setDisplaySize(size, pool ? size / 2 : size).setTint(left ? SCARLET : BLUE).setAlpha(pool ? 0.1 + 0.4 * glow : shine ? 0.75 : 1).setDepth(pool ? ground : depth + (shine ? 0.031 : 0.03));
    });
  }

  // At a place, heading so many radians (0 is +y, a quarter is +x), both as the screen is turned now.
  // `climb`: pixels up for every tile it drives, on a slope. `glow`: how dark it is, 0 to 1. `ground`: the depth of what lies flat.
  // `deep`: how deep in the picture it is, if that isn't just where it stands; `over`: the same on a bridge over the sea, however long it is.
  place(at: Point, heading: number, glow: number, time: number, { brake = false, turn = 0, hazard = false, flash = false }: Signals = {}, ground = -1.1, lift = 0, climb = 0, deep = at.x + at.y, over?: number): void {
    const sin = Math.sin(heading), cos = Math.cos(heading), step = Math.PI * 2 / HEADINGS, raised = lift > 3 || climb !== 0;
    // A raised road is drawn in pieces, each over the one behind it: a car goes over every piece it touches.
    const depth = over ?? deep + (raised ? this.row.long / 2 * Math.abs(sin + cos) : 0);
    const middle = iso(at.x, at.y), k = ((Math.round(heading / step) % HEADINGS) + HEADINGS) % HEADINGS;
    this.body.setFrame(this.id + k).setPosition(middle.x, middle.y - lift).setDepth(depth).setRotation(lean(sin, cos, climb));
    const spot = ([side, up, ahead]: Lamp, left: boolean) => {
      const s = left ? side : -side, p = iso(at.x + ahead * sin + s * cos, at.y + ahead * cos - s * sin);
      return { x: p.x, y: p.y - up * UP - lift - ahead * climb };
    };
    const blinking = (turn !== 0 || hazard) && time % (BLINK * 2) < BLINK;
    this.lamps.forEach((lamp, i) => {
      const front = i < 2, left = i % 2 === 0, seen = (front ? 1 : -1) * (sin + cos) > -0.15; // only on an end that faces you
      const amber = blinking && (hazard || turn === (left ? -1 : 1)), stop = !front && brake;
      const bright = amber ? 0.95 : stop ? 0.95 : glow * (front ? 0.9 : 0.55);
      lamp.setVisible(seen && bright > 0.02);
      if (!lamp.visible) return;
      const p = spot(front ? this.row.head : this.row.tail, left), size = amber || stop ? 15 : front ? 13 : 10;
      lamp.setPosition(p.x, p.y).setDisplaySize(size, size).setTint(amber ? AMBER : front ? WHITE : RED).setAlpha(bright).setDepth(depth + 0.02);
    });
    if (this.roof.length) this.flash(flash, time, glow, spot, depth, raised ? depth - 0.01 : ground);
    const ahead = this.row.long / 2 - 0.1, p = iso(at.x + ahead * sin, at.y + ahead * cos);
    this.beam.setVisible(glow > 0.02).setFrame(k).setPosition(p.x, p.y - lift - ahead * climb).setAlpha(glow * 0.5).setDepth(raised ? depth - 0.01 : ground);
  }

  // Seen from far away, or close by.
  far(on: boolean): void {
    if (on === (this.body.texture.key === FAR)) return;
    this.body.setTexture(on ? FAR : SHEET, this.body.frame.name).setScale((on ? LESS : 1) * this.size / SHARP);
  }
  get objects(): Phaser.GameObjects.Image[] { return [this.beam, this.body, ...this.lamps, ...this.roof]; }
  get at(): { x: number; y: number } { return this.body; }
  get visible(): boolean { return this.body.visible; }
  show(on: boolean): void { if (on !== this.body.visible) for (const o of on ? [this.body] : this.objects) o.setVisible(on); }
  // For the live turn: `way` it heads, as the plan has it.
  cards(at: Point, way: Point, up: number, glow: number): Card[] {
    const { x: sin, y: cos } = way, { head, tail, long } = this.row, all: Card[] = [{ at, up, ...this.card(way) }];
    if (glow <= 0.02) return all;
    const [lamp] = this.lamps as [Phaser.GameObjects.Image], ahead = long / 2 - 0.1, { frame, texture } = this.beam;
    this.lamps.forEach((_, i) => {
      const front = i < 2, [side, high, on] = front ? head : tail, s = i % 2 ? -side : side, out = front ? 1 : -1;
      all.push({ at: { x: at.x + on * sin + s * cos, y: at.y + on * cos - s * sin }, up: up + high * UP, frame: lamp.frame, originX: 0.5, originY: 0.5, scale: (front ? 13 : 10) / lamp.frame.width, glow: { colour: front ? WHITE : RED, alpha: glow * (front ? 0.9 : 0.55), faces: { x: sin * out, y: cos * out } } });
    });
    all.push({ at: { x: at.x + ahead * sin, y: at.y + ahead * cos }, up, frame, originX: 0.5, originY: 0.5, scale: 1, glow: { colour: 0xffffff, alpha: glow * 0.5 }, heads: { way, of: HEADINGS, long: REACH * 2, shot: k => ({ frame: texture.get(k), originX: 0.5, originY: 0.5 }) } });
    return all;
  }
  private card(way: Point): Omit<Card, 'at' | 'up'> {
    const { frame, scaleX, originX, originY, texture } = this.body;
    return { frame, scale: scaleX, originX, originY, heads: { way, of: HEADINGS, long: this.row.long, shot: k => ({ frame: texture.get(this.id + k), originX, originY }) } };
  }

  // Partly there, 0 to 1: its lamps too.
  fade(k: number): void { this.body.setAlpha(k); if (k < 1) for (const o of [this.beam, ...this.lamps]) o.setAlpha(o.alpha * k); }
  tint(color: number): void { this.body.setTint(color); }
  destroy(): void { for (const o of this.objects) o.destroy(); }
}

