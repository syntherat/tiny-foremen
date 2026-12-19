// The minimap: the whole town in the bottom-right corner, with a dot for every
// worker and a box for what the camera shows. Click (or drag) on it to look there.
//
// It's a plain <canvas> over the game, redrawn a few times a second: the
// town (island, roads, yards, roofs) is drawn once per map into a cached
// image; the dots and the view box on top of it each time.
//
// Positions: the town's screen-space (world) pixels, scaled down to fit.

import { iso } from './iso.ts';
import { roofColorOf } from './buildings.ts';
import { biomeOf } from '../shared/terrain.ts';
import type { Ground } from './ground.ts';
import { yardsOf, type Rect, type TownMap, type Way } from '../shared/town.ts';

const WIDTH = 220; // css pixels; the height follows the town's shape
const MAX_HEIGHT = 160;
const PAD = 6;
const VIEW_COLOR = '#ffffff';
export const TOWN_COLORS = { road: '#a58a62', testing: '#9b7b52', farmland: '#a7834f', pasture: '#9bc867', path: '#b08d5f', structure: '#e8e4da' }; // also on the sea chart

export type Dot = { x: number; y: number; color: number }; // world position

export class Minimap {
  private canvas: HTMLCanvasElement;
  private town = document.createElement('canvas'); // the cached town image
  private scale = 1;
  private left = 0; // world x at the minimap's left edge (after padding)
  private top = 0;
  private onLook: (worldX: number, worldY: number) => void;

  constructor(onLook: (worldX: number, worldY: number) => void) {
    this.onLook = onLook;
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'minimap';
    this.canvas.title = 'Click to look there';
    document.body.append(this.canvas);
    let down = false;
    const look = (e: PointerEvent) => {
      const box = this.canvas.getBoundingClientRect();
      this.onLook(this.left + (e.clientX - box.left - PAD) / this.scale, this.top + (e.clientY - box.top - PAD) / this.scale);
    };
    this.canvas.addEventListener('pointerdown', (e) => {
      down = true;
      this.canvas.setPointerCapture(e.pointerId);
      look(e);
    });
    this.canvas.addEventListener('pointermove', (e) => down && look(e));
    this.canvas.addEventListener('pointerup', () => (down = false));
  }

  // A new town (or it grew): redraw the cached image.
  setMap(map: TownMap, ground: Ground): void {
    const corners = [iso(0, 0), iso(map.width, 0), iso(map.width, map.height), iso(0, map.height)];
    const xs = corners.map((c) => c.x), ys = corners.map((c) => c.y);
    this.left = Math.min(...xs);
    this.top = Math.min(...ys);
    const w = Math.max(...xs) - this.left, h = Math.max(...ys) - this.top;
    this.scale = Math.min((WIDTH - 2 * PAD) / w, (MAX_HEIGHT - 2 * PAD) / h);

    const ratio = window.devicePixelRatio || 1;
    const cssW = Math.ceil(w * this.scale + 2 * PAD), cssH = Math.ceil(h * this.scale + 2 * PAD);
    for (const c of [this.canvas, this.town]) {
      c.width = cssW * ratio;
      c.height = cssH * ratio;
    }
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;

    const g = this.town.getContext('2d')!;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    const from = this.toMap(ground.left, ground.top); // the painted island itself, small
    g.imageSmoothingQuality = 'high';
    g.drawImage(ground.canvas, from.x, from.y, ground.canvas.width * ground.scale * this.scale, ground.canvas.height * ground.scale * this.scale);
    for (const w of map.paths) drawWay(g, w, TOWN_COLORS.path, 1, this.toMap);
    for (const w of map.roads) drawWay(g, w, TOWN_COLORS.road, 1.8, this.toMap);
    for (const yard of yardsOf(map)) this.fill(g, yard.rect, TOWN_COLORS[yard.kind]);
    for (const s of map.structures) this.fill(g, s.rect, TOWN_COLORS.structure);
    for (const b of map.buildings) this.fill(g, b.rect, hex(roofColorOf(b, biomeOf(map.world), map.world)));
  }

  // Each frame (or so): the town, the workers, and the camera's view.
  draw(dots: Dot[], view: { x: number; y: number; width: number; height: number }): void {
    const ratio = window.devicePixelRatio || 1;
    const g = this.canvas.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.drawImage(this.town, 0, 0);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);

    for (const d of dots) {
      const p = this.toMap(d.x, d.y);
      g.beginPath();
      g.arc(p.x, p.y, 3, 0, Math.PI * 2);
      g.fillStyle = hex(d.color);
      g.fill();
      g.lineWidth = 1;
      g.strokeStyle = '#ffffff';
      g.stroke();
    }

    const a = this.toMap(view.x, view.y), b = this.toMap(view.x + view.width, view.y + view.height);
    g.strokeStyle = VIEW_COLOR;
    g.lineWidth = 1.5;
    g.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
  }

  // You're leaving for another town, which brings its own.
  destroy(): void {
    this.canvas.remove();
  }

  private toMap = (worldX: number, worldY: number): { x: number; y: number } =>
    ({ x: PAD + (worldX - this.left) * this.scale, y: PAD + (worldY - this.top) * this.scale });

  // A tile rectangle, as the diamond it is on screen.
  private fill(g: CanvasRenderingContext2D, r: Rect, color: string): void {
    const points = [iso(r.x, r.y), iso(r.x + r.w, r.y), iso(r.x + r.w, r.y + r.h), iso(r.x, r.y + r.h)].map((p) => this.toMap(p.x, p.y));
    g.beginPath();
    g.moveTo(points[0]!.x, points[0]!.y);
    for (const p of points.slice(1)) g.lineTo(p.x, p.y);
    g.closePath();
    g.fillStyle = color;
    g.fill();
  }
}

// A road or path, as a thin line. `at`: where a world position is on the picture.
export function drawWay(g: CanvasRenderingContext2D, way: Way, color: string, width: number, at: (x: number, y: number) => { x: number; y: number }): void {
  g.beginPath();
  for (const t of way.points) {
    const w = iso(t.x + 0.5, t.y + 0.5), p = at(w.x, w.y);
    g.lineTo(p.x, p.y);
  }
  g.lineWidth = width;
  g.strokeStyle = color;
  g.stroke();
}

function hex(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}
