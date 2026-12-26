// The umbrellas of the townspeople (docs/townspeople.md): drawn here once, in a few colours, and held over whoever has one.
import type * as Phaser from 'phaser';
import { shade, lighten } from '../iso.ts';
import type { Member } from '../../shared/city/strollers.ts';
import type { Air } from '../../shared/city/day.ts';
import { TOWNSPEOPLE } from '../../shared/city/folk.ts';

const SHEET = 'umbrellas', SHARP = 6, W = 20, H = 30, HELD = 0.75; // how it is drawn, over somebody of 25; and how big it is on the map
export const TALL = 25 * HELD; //                  pixels: a townsperson, about
const RIM = 9, FLAT = 0.42, DOME = 7.5, UP = 22; // half its width; how round its edge looks from here; how high it is, and how far over the ground
const COLOURS = [0x2f3a4d, 0xc8463c, 0x2f6f8f, 0xe0a52e, 0x4d7a4f, 0x6b4a7d, 0xd9d4c5];
const part = (n: number) => n - Math.floor(n);
const css = (c: number) => '#' + c.toString(16).padStart(6, '0');

// Who puts one up in this much rain: most of them when it pours. Children walk with a grown-up, runners don't mind.
// They go up one after the other, as `rain` (0 to 1) grows.
export const underOne = ({ who, step }: Member, rain: number): boolean => rain > 0.04 && !/child|runner/.test(TOWNSPEOPLE[who]) && part(step * 97.31) < 0.3 + 0.65 * rain;
export const rainOf = (air?: Air): number => air && !air.snow ? air.fall : 0;

export const UMBRELLA = { width: COLOURS.length * W * SHARP, height: H * SHARP, w: W * SHARP, h: H * SHARP, scale: HELD / SHARP }; // the sheet, and one of them on it
export function drawUmbrellas(c: CanvasRenderingContext2D): void {
  COLOURS.forEach((colour, n) => {
    c.save(); c.scale(SHARP, SHARP); c.translate(n * W + W / 2, H - UP);
    c.strokeStyle = '#3a3f49'; c.lineWidth = 0.7; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 12); c.stroke();
    const rim = (a: number) => [Math.cos(a) * RIM, Math.sin(a) * RIM * FLAT] as const, ribs = 8;
    // Eight cloths from the tip to the edge, those behind first, each in the light it is turned to.
    for (const i of [5, 6, 4, 7, 3, 0, 2, 1]) {
      const a = i / ribs * Math.PI * 2, b = (i + 1) / ribs * Math.PI * 2, m = (a + b) / 2, [x0, y0] = rim(a), [x1, y1] = rim(b), light = 0.12 - 0.3 * Math.cos(m + 0.5) * (Math.sin(m) > -0.4 ? 1 : 0.4);
      c.fillStyle = css(light > 0 ? lighten(colour, light) : shade(colour, 1 + light));
      c.beginPath(); c.moveTo(0, -DOME);
      c.quadraticCurveTo(x0 * 0.78, y0 * 0.6 - DOME * 0.82, x0, y0);
      c.quadraticCurveTo((x0 + x1) / 2 * 0.86, (y0 + y1) / 2 * 0.86, x1, y1);
      c.quadraticCurveTo(x1 * 0.78, y1 * 0.6 - DOME * 0.82, 0, -DOME);
      c.fill();
    }
    c.strokeStyle = '#3a3f49'; c.lineWidth = 0.6; c.beginPath(); c.moveTo(0, -DOME); c.lineTo(0, -DOME - 1.2); c.stroke();
    c.restore();
  });
}

export function umbrella(scene: Phaser.Scene): Phaser.GameObjects.Image {
  if (!scene.textures.exists(SHEET)) {
    const t = scene.textures.createCanvas(SHEET, UMBRELLA.width, UMBRELLA.height)!;
    drawUmbrellas(t.context);
    COLOURS.forEach((_, n) => t.add(n, 0, n * W * SHARP, 0, W * SHARP, H * SHARP));
    t.refresh();
  }
  return scene.add.image(0, 0, SHEET, 0).setOrigin(0.5, 1).setScale(HELD / SHARP);
}
export const colourOf = ({ step }: Member): number => Math.floor(part(step * 13.73) * COLOURS.length);
