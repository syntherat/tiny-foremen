// Little clouds in the 3D city that grow, rise and are gone: dust where a crew works.
import type { Point } from '../../shared/town.ts';
import { Cards } from './cards.ts';

const SHARP = 4, CELL = 20; // its square on the sheet, in the city's pixels
type Cloud = { at: Point; up: number; colour: number; rise: number; ms: number; size: number; since: number };

export class Dust {
  private readonly canvas = Object.assign(document.createElement('canvas'), { width: CELL * SHARP * 8, height: CELL * SHARP });
  private readonly colours: number[] = [];
  private cards = new Cards(this.canvas);
  readonly mesh = this.cards.mesh;
  private list: Cloud[] = [];

  add(at: Point, up: number, colour: number, rise: number, ms: number, size: number): void {
    if (!this.colours.includes(colour)) {
      const c = this.canvas.getContext('2d')!, x = (this.colours.push(colour) - 0.5) * CELL; c.setTransform(SHARP, 0, 0, SHARP, 0, 0); c.fillStyle = '#' + colour.toString(16).padStart(6, '0');
      for (const [dx, dy, r] of [[-4, 0, 3], [4, 0, 3], [0, -2, 4]] as const) { c.beginPath(); c.arc(x + dx, CELL / 2 + dy, r, 0, Math.PI * 2); c.fill(); }
      this.cards.repaint();
    }
    this.list.push({ at, up, colour, rise, ms, size, since: performance.now() });
  }
  draw(angle: number): void {
    const now = performance.now(), { cards, colours } = this;
    this.list = this.list.filter(c => now - c.since < c.ms);
    if (!this.list.length && !this.mesh.visible) return;
    cards.begin(angle);
    for (const c of this.list) {
      const t = (now - c.since) / c.ms, k = 1 - (1 - t) ** 2, i = colours.indexOf(c.colour), s = CELL * SHARP;
      cards.put(c.at, c.up + c.rise * k, [i * s, 0, s, s, -s / 2, -s / 2], c.size * (1 + 1.2 * k) / SHARP, { alpha: 0.8 * (1 - t) });
    }
    cards.done();
  }
}
