// Snow on what is drawn by hand and not from a picture (docs/weather.md): along both sides of a bridge's deck, and a thin
// cover on its lanes. Two layers and the lanes', as a street has (snow.ts).
import * as Phaser from 'phaser';
import { noise } from '../../shared/noise.ts';

export type Row = { x: number; y: number; sx: number; sy: number; at: number }; // a place on its middle line, on the map's pixels; what a tile to the side is; at: tiles along
export type Band = { from: number; to: number; up?: (i: number) => number }; // from the outer edge to as far in as it may reach, in tiles beside the middle; up: pixels higher
const SHARP = 2, LEAST = [0.62, 0.22] as const; // how little there may be before nothing lies

const wave = (at: number, salt: number) => { const i = Math.floor(at), t = at - i, s = t * t * (3 - 2 * t); return noise(i, salt, 741) * (1 - s) + noise(i + 1, salt, 741) * s; };

export function snowStrip(scene: Phaser.Scene, rows: Row[], bands: Band[], lanes: [number, number] | undefined, depth: number, textures: string[]): Phaser.GameObjects.Image[] {
  const wide = Math.max(...bands.flatMap(b => [Math.abs(b.from), Math.abs(b.to)])), dots = rows.flatMap(r => [-wide, wide].map(o => ({ x: r.x + r.sx * o, y: r.y + r.sy * o })));
  const left = Math.floor(Math.min(...dots.map(d => d.x))) - 2, top = Math.floor(Math.min(...dots.map(d => d.y))) - 10, w = Math.ceil(Math.max(...dots.map(d => d.x))) + 2 - left, h = Math.ceil(Math.max(...dots.map(d => d.y))) + 2 - top;
  const image = (draw: (c: CanvasRenderingContext2D) => void, n: number) => {
    const key = 'snow-strip-' + Phaser.Utils.String.UUID(), t = scene.textures.createCanvas(key, w * SHARP, h * SHARP)!, c = t.context;
    textures.push(key);
    c.scale(SHARP, SHARP); c.translate(-left, -top); c.fillStyle = '#f7fafd';
    draw(c); t.refresh();
    return scene.add.image(left, top, key).setOrigin(0).setScale(1 / SHARP).setDepth(depth + n * 1e-4).setData('light', 1);
  };
  const place = (i: number, off: number, up = 0) => ({ x: rows[i]!.x + rows[i]!.sx * off, y: rows[i]!.y + rows[i]!.sy * off - up });
  const area = (c: CanvasRenderingContext2D, a: (i: number) => { x: number; y: number }, b: (i: number) => { x: number; y: number }) => {
    c.beginPath();
    rows.forEach((_, i) => { const p = a(i); if (i) c.lineTo(p.x, p.y); else c.moveTo(p.x, p.y); });
    for (let i = rows.length; i--;) { const p = b(i); c.lineTo(p.x, p.y); }
    c.closePath(); c.fill();
  };
  const out = LEAST.map((least, n) => image(c => {
    c.globalAlpha = 0.92;
    bands.forEach((b, k) => {
      const reach = (i: number) => b.from + (b.to - b.from) * Math.min(1, Math.max(0, (wave(rows[i]!.at / 1.1, k * 7 + 1) * 0.7 + wave(rows[i]!.at / 0.35, k * 7 + 2) * 0.3 - least) * 1.9));
      area(c, i => place(i, b.from, b.up?.(i)), i => place(i, reach(i), b.up?.(i)));
    });
  }, n));
  if (lanes) out.push(image(c => {
    c.globalAlpha = 0.6; area(c, i => place(i, lanes[0]), i => place(i, lanes[1]));
    c.globalAlpha = 0.45;
    for (let k = 0; k < 4; k++) { const mid = (i: number) => lanes[0] + (lanes[1] - lanes[0]) * (k + 0.5 + 0.4 * (wave(rows[i]!.at / 0.9, 60 + k) - 0.5)) / 4, half = (i: number) => (lanes[1] - lanes[0]) / 8 * Math.max(0, wave(rows[i]!.at / 0.7, 70 + k) * 1.8 - 0.5); area(c, i => place(i, mid(i) - half(i)), i => place(i, mid(i) + half(i))); }
  }, 2));
  return out;
}
