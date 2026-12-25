// Day and night in a new city. Every picture is darkened by itself, not the whole screen at once,
// so lit windows and lamps can stay bright and still pass behind the buildings in front of them.
import * as Phaser from 'phaser';
import type { Light } from '../../shared/daylight.ts';
import { noise } from '../../shared/noise.ts';
import { areaOf } from '../../scripts/render/windows.ts';
import type { Pictures } from './pictures.ts';

const WARM = ['#ffd27a', '#ffc861', '#ffe2a6', '#fff0cc']; // lamps differ from room to room
const BIG = 3000; //   square picture pixels: a glass front or roof, which glows softly instead
const LIT = 0.6; //    of the windows have a light on
const PARKED = /^(lot|parking)|-taxis-/; // only parked cars: nobody's in them
const HALF = 2; //     the windows' own pictures are half the size of the building's
const SHEET = 2048;
const A_FRAME = 6; //  painted in one frame
const POOL = 128; //   the lamp glow's sides

type Shade = Phaser.GameObjects.GameObject & { setTint?: (c: number) => unknown; blendMode?: number };

// ---------- darkening ----------

// A Graphics can't be tinted, so remember where its colours are and write them again.
type Inked = Phaser.GameObjects.Graphics & { ink?: [number, number][]; commandBuffer: number[] };
export function inkable(scene: Phaser.Scene): () => void {
  const factory = scene.add as unknown as { graphics: (...a: unknown[]) => Phaser.GameObjects.Graphics }, real = factory.graphics;
  factory.graphics = function (...a) {
    const g = real.apply(this, a) as Inked, { fillStyle, lineStyle, clear } = g;
    g.ink = [];
    g.fillStyle = function (color, alpha) { g.ink!.push([g.commandBuffer.length + 1, color]); return fillStyle.call(g, color, alpha); };
    g.lineStyle = function (width, color, alpha) { g.ink!.push([g.commandBuffer.length + 2, color]); return lineStyle.call(g, width, color, alpha); };
    g.clear = function () { g.ink = []; return clear.call(g); };
    return g;
  };
  return () => { factory.graphics = real; };
}

export const through = (color: number, tint: number): number => {
  let out = 0;
  for (const s of [16, 8, 0]) out |= Math.round(((color >> s) & 255) * ((tint >> s) & 255) / 255) << s;
  return out;
};

export function shade(o: Phaser.GameObjects.GameObject, tint: number): void {
  const s = o as Shade, g = o as Inked;
  if (s.blendMode === Phaser.BlendModes.ADD || o.getData('light')) return; // it is a light
  if (o.type === 'Container') for (const child of (o as Phaser.GameObjects.Container).list) shade(child, tint);
  else if (g.ink) for (const [i, color] of g.ink) g.commandBuffer[i] = through(color, tint);
  else s.setTint?.(tint);
}

// ---------- lit windows ----------

export class Windows {
  private readonly scene: Phaser.Scene;
  private readonly pictures: Pictures;
  private readonly spots = new Map<string, { key: string; x: number; y: number }>();
  private readonly wanted: string[] = [];
  private readonly asked = new Set<string>();
  private pack?: { sheet: Phaser.Textures.CanvasTexture; x: number; y: number; row: number };
  private sheets = 0;

  constructor(scene: Phaser.Scene, pictures: Pictures) { this.scene = scene; this.pictures = pictures; }

  // Where this picture's lights are, or nothing until they're painted.
  of(id: string): { key: string; x: number; y: number } | undefined {
    const spot = this.spots.get(id);
    if (!spot && !this.asked.has(id)) { this.asked.add(id); if (!PARKED.test(id) && this.pictures.art.manifest[id]!.windows.length) this.wanted.push(id); }
    return spot;
  }
  get busy(): boolean { return this.wanted.length > 0; }

  tick(): void {
    const sheets = new Set<Phaser.Textures.CanvasTexture>();
    for (const id of this.wanted.splice(0, A_FRAME)) sheets.add(this.paint(id));
    for (const s of sheets) s.refresh();
  }

  private paint(id: string): Phaser.Textures.CanvasTexture {
    const { width, height, windows } = this.pictures.art.manifest[id]!, w = Math.ceil(width / HALF), h = Math.ceil(height / HALF), gap = 4;
    let p = this.pack;
    if (p && p.x + w + gap > SHEET) { p.x = gap; p.y += p.row + gap; p.row = 0; }
    if (!p || p.y + h + gap > SHEET) p = this.pack = { sheet: this.scene.textures.createCanvas('city-lights-' + this.sheets++, SHEET, SHEET)!, x: gap, y: gap, row: 0 };
    const c = p.sheet.context;
    c.save();
    c.beginPath(); c.rect(p.x, p.y, w, h); c.clip();
    c.translate(p.x, p.y); c.scale(1 / HALF, 1 / HALF);
    c.lineJoin = 'round';
    // The same rooms are lit from every side the picture shows, by where the window is.
    for (const corners of windows) {
      const luck = noise(Math.round(corners[0]!), Math.round(corners[1]!), 431);
      const big = areaOf(corners) > BIG;
      if (luck > LIT && !big) continue;
      c.beginPath();
      for (let i = 0; i < corners.length; i += 2) c.lineTo(corners[i]!, corners[i + 1]!);
      c.closePath();
      c.fillStyle = c.strokeStyle = WARM[Math.floor(luck / LIT * WARM.length) % WARM.length]!;
      c.globalAlpha = 0.16; c.lineWidth = 9; c.stroke();
      c.globalAlpha = big ? 0.42 : 0.88; c.fill();
    }
    c.restore();
    this.spots.set(id, { key: p.sheet.key, x: p.x, y: p.y });
    p.x += w + gap;
    p.row = Math.max(p.row, h);
    return p.sheet;
  }

  // The lights of one upright slice of a picture (structures.ts), as a frame of the sheet.
  frame(id: string, from: number, to: number): { key: string; frame: string } | undefined {
    const spot = this.of(id);
    if (!spot) return undefined;
    const name = `${id}:${from}-${to}`, texture = this.scene.textures.get(spot.key), { height } = this.pictures.art.manifest[id]!;
    if (!texture.has(name)) texture.add(name, 0, spot.x + from / HALF, spot.y, (to - from) / HALF, Math.ceil(height / HALF));
    return { key: spot.key, frame: name };
  }
}

// ---------- lamps ----------

export function lampGlow(scene: Phaser.Scene): string {
  const key = 'city-lamp';
  if (scene.textures.exists(key)) return key;
  const t = scene.textures.createCanvas(key, POOL, POOL)!, c = t.context, r = POOL / 2, g = c.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0, 'rgba(255,226,160,1)'); g.addColorStop(0.18, 'rgba(255,214,130,0.6)'); g.addColorStop(0.5, 'rgba(255,200,110,0.2)'); g.addColorStop(1, 'rgba(255,190,100,0)');
  c.fillStyle = g; c.fillRect(0, 0, POOL, POOL);
  t.refresh();
  return key;
}

export const SOFT = [[0, 1], [0.35, 0.8], [0.7, 0.22], [1, 0]] as const; // how its light falls off
// A soft white dot, to tint: flames, smoke, steam, drops, and the blue lights (emergency.ts, vehicle.ts).
export function softDot(scene: Phaser.Scene): string {
  const key = 'city-dot', R = 32;
  if (scene.textures.exists(key)) return key;
  const t = scene.textures.createCanvas(key, R * 2, R * 2)!, c = t.context, g = c.createRadialGradient(R, R, 0, R, R, R);
  for (const [at, alpha] of SOFT) g.addColorStop(at, `rgba(255,255,255,${alpha})`);
  c.fillStyle = g; c.fillRect(0, 0, R * 2, R * 2);
  t.refresh();
  return key;
}

// The light of one street lamp: round its head, and a pool on the road.
export function lampLights(scene: Phaser.Scene, post: Phaser.GameObjects.Image, turn: number, curved: boolean, ground: number): Phaser.GameObjects.Image[] {
  const key = lampGlow(scene), dx = (turn === 0 || turn === 3 ? 1 : -1) * (curved ? 8 : 9), dy = turn < 2 ? -4 : 4;
  const make = (x: number, y: number, w: number, h: number, alpha: number, depth: number) => scene.add.image(post.x + x, post.y + y, key).setDisplaySize(w, h).setAlpha(0).setData('light', alpha).setBlendMode(Phaser.BlendModes.ADD).setDepth(depth).setVisible(false);
  return [make(dx, dy - (curved ? 38 : 34), 26, 26, 0.95, post.depth + 0.01), make(dx * 1.6, dy, 92, 46, 0.42, ground).setData('pool', true)];
}

// The same light at a bridge's lamp, or on its road.
export function bridgeLamp(scene: Phaser.Scene, x: number, y: number, w: number, h: number, alpha: number, depth: number): Phaser.GameObjects.Image {
  return scene.add.image(x, y, lampGlow(scene)).setDisplaySize(w, h).setAlpha(0).setData('light', alpha).setBlendMode(Phaser.BlendModes.ADD).setDepth(depth).setVisible(false);
}

// Rain left on a street: a few flat patches that show the sky.
export function puddle(scene: Phaser.Scene): string {
  const key = 'city-puddle';
  if (scene.textures.exists(key)) return key;
  const t = scene.textures.createCanvas(key, 96, 48)!, c = t.context;
  for (const [color, grow] of [['rgba(70,88,108,0.55)', 0], ['rgba(176,201,220,0.6)', -3.5]] as const) {
    c.fillStyle = color; c.beginPath();
    for (const [x, y, w, h] of [[40, 25, 27, 11], [62, 20, 20, 9], [24, 19, 13, 6], [66, 33, 12, 5]] as const) { c.moveTo(x + w + grow, y); c.ellipse(x, y, w + grow, h + grow / 2, 0, 0, Math.PI * 2); }
    c.fill();
  }
  t.refresh();
  return key;
}

// A signal's lit lamp, in its own colour. By day its picture is enough.
export const SIGNAL_GLOW = { red: 0xff5a48, green: 0x4cf08c };
export function signalLight(scene: Phaser.Scene, x: number, y: number, light: 'red' | 'green', depth: number): Phaser.GameObjects.Image {
  return scene.add.image(x, y, lampGlow(scene)).setDisplaySize(20, 20).setTint(SIGNAL_GLOW[light]).setAlpha(0).setData('light', 1).setBlendMode(Phaser.BlendModes.ADD).setDepth(depth).setVisible(false);
}

// On a wet street the pools shine more.
export function lightLamps(lamps: Phaser.GameObjects.Image[], { glow, wet = 0 }: Light): void {
  for (const l of lamps) l.setVisible(glow > 0.02).setAlpha(glow * (l.getData('light') as number) * (l.getData('pool') ? 1 + 0.9 * wet : 1));
}
