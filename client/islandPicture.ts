// An island drawn small, for the sea chart (client/atlas.ts): the real land, as
// the town scene paints it, cut out of its sea, with little trees, the roads,
// and a block with a roof for every building.

import { noise } from '../shared/noise.ts';
import { COAST_WOBBLE, biomeOf, seedOf, terrainOf, type Terrain } from '../shared/terrain.ts';
import { yardsOf, type Rect, type TownMap } from '../shared/town.ts';
import { roofColorOf } from './buildings.ts';
import { paintGround, type GroundPicture } from './groundPainter.ts';
import { iso, shade } from './iso.ts';
import { drawWay, TOWN_COLORS } from './minimap.ts';
import { PALETTES } from './palette.ts';

const WALL = 0xe0d2b2;
const FOG_RADIUS = 14; // tiles: nobody knows how big an unexplored island is
const SEA_FADE = 46; // how far from the open sea's colour (of 255) the water is fully drawn

// `width`: pixels across, before the empty sea round it is cut off.
export function drawIsland(map: TownMap, width: number): HTMLCanvasElement {
  const terrain = terrainOf(map);
  const ground = paintGround(terrain, width);
  cutOutSea(ground.canvas, PALETTES[terrain.biome].sea);
  const g = ground.canvas.getContext('2d')!;
  const at = (x: number, y: number) => ({ x: (x - ground.left) / ground.scale, y: (y - ground.top) / ground.scale });
  for (const w of map.paths) drawWay(g, w, TOWN_COLORS.path, 12 / ground.scale, at);
  for (const w of map.roads) drawWay(g, w, TOWN_COLORS.road, 22 / ground.scale, at);

  const built = [...map.buildings.map((b) => b.rect), ...map.structures.map((s) => s.rect), ...yardsOf(map).map((y) => y.rect)];
  const taken = new Set<string>();
  for (const r of built) for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) taken.add(`${x},${y}`);
  for (const w of [...map.roads, ...map.paths]) for (const p of w.points) taken.add(`${p.x},${p.y}`);

  // Far things first, so nearer ones cover them.
  const things: { depth: number; draw: () => void }[] = treesOf(terrain, taken).map((t) => ({ depth: t.x + t.y, draw: () => drawTree(g, ground, terrain, t) }));
  for (const yard of yardsOf(map)) things.push({ depth: -1, draw: () => drawBlock(g, ground, yard.rect, 0, number(TOWN_COLORS[yard.kind])) });
  for (const s of map.structures) things.push({ depth: s.rect.x + s.rect.y + s.rect.w, draw: () => drawBlock(g, ground, inset(s.rect, 0.5), 20, number(TOWN_COLORS.structure)) });
  for (const b of map.buildings) {
    things.push({ depth: b.rect.x + b.rect.y + b.rect.w, draw: () => drawBlock(g, ground, b.rect, 26, roofColorOf(b, biomeOf(map.world), map.world), true) });
  }
  for (const t of things.sort((a, b) => a.depth - b.depth)) t.draw();
  return cropped(ground.canvas);
}

// An island nobody has started: only land, from its folder's name. The chart greys it and puts clouds over it.
export function drawUnexplored(folder: string, width: number): HTMLCanvasElement {
  const half = Math.ceil(FOG_RADIUS * COAST_WOBBLE) + 4, side = 2 * half + 1;
  const terrain = terrainOf({ world: { seed: seedOf(folder), cx: half, cy: half, radius: FOG_RADIUS }, width: side, height: side });
  const ground = paintGround(terrain, width);
  cutOutSea(ground.canvas, PALETTES[terrain.biome].sea);
  return cropped(ground.canvas);
}

// ---------- pieces ----------

type Spot = { x: number; y: number };

function treesOf(terrain: Terrain, taken: Set<string>): Spot[] {
  const trees: Spot[] = [];
  const step = Math.max(1, Math.round(terrain.width / 90)); // fewer on a big map: they'd be specks
  for (let y = 0; y < terrain.height; y += step) {
    for (let x = 0; x < terrain.width; x += step) {
      if (taken.has(`${x},${y}`) || terrain.isWater(x, y) || noise(x, y, 321) > terrain.forestAt(x, y) * 0.75 + 0.02) continue;
      trees.push({ x: x + noise(x, y, 322), y: y + noise(x, y, 323) });
    }
  }
  return trees;
}

function drawTree(g: CanvasRenderingContext2D, ground: GroundPicture, terrain: Terrain, t: Spot): void {
  const w = iso(t.x, t.y), px = 1 / ground.scale;
  const x = (w.x - ground.left) * px, y = (w.y - ground.top - terrain.heightAt(t.x, t.y) * 0.4) * px, r = Math.max(1.6, 9 * px);
  const leaf = PALETTES[terrain.biome].forestFloor;
  g.fillStyle = css(shade(leaf, 0.62));
  g.beginPath();
  g.ellipse(x, y - r * 0.7, r, r * 1.25, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = css(shade(leaf, 1.12));
  g.beginPath();
  g.ellipse(x - r * 0.25, y - r * 1.05, r * 0.6, r * 0.75, 0, 0, Math.PI * 2);
  g.fill();
}

// A box on tiles `r`, `height` world pixels tall, with a flat top or a pointed roof.
function drawBlock(g: CanvasRenderingContext2D, ground: GroundPicture, r: Rect, height: number, color: number, roof = false): void {
  const at = (x: number, y: number, up: number) => {
    const p = iso(x, y);
    return { x: (p.x - ground.left) / ground.scale, y: (p.y - up - ground.top) / ground.scale };
  };
  const x1 = r.x + r.w, y1 = r.y + r.h;
  const face = (points: Spot[], fill: number) => {
    g.fillStyle = css(fill);
    g.beginPath();
    for (const p of points) g.lineTo(p.x, p.y);
    g.closePath();
    g.fill();
  };
  const wall = roof ? WALL : shade(color, 0.9);
  if (height > 0) {
    face([at(r.x, y1, 0), at(x1, y1, 0), at(x1, y1, height), at(r.x, y1, height)], wall);
    face([at(x1, y1, 0), at(x1, r.y, 0), at(x1, r.y, height), at(x1, y1, height)], shade(wall, 0.72));
  }
  const corners = [at(r.x, r.y, height), at(x1, r.y, height), at(x1, y1, height), at(r.x, y1, height)] as const;
  if (!roof) return face([...corners], color);
  const top = at(r.x + r.w / 2, r.y + r.h / 2, height + Math.min(r.w, r.h) * 5);
  face([corners[0], corners[1], top], shade(color, 0.85));
  face([corners[3], corners[0], top], shade(color, 1.2));
  face([corners[1], corners[2], top], shade(color, 0.72));
  face([corners[2], corners[3], top], shade(color, 1.05));
}

function inset(r: Rect, by: number): Rect {
  return { x: r.x + by, y: r.y + by, w: r.w - 2 * by, h: r.h - 2 * by };
}

// ---------- the picture ----------

// The nearer a pixel is to the open sea's colour, the clearer it gets, so the
// shallows fade into whatever the island is put on.
function cutOutSea(canvas: HTMLCanvasElement, sea: number): void {
  const g = canvas.getContext('2d')!;
  const image = g.getImageData(0, 0, canvas.width, canvas.height), d = image.data;
  const r = (sea >> 16) & 0xff, gr = (sea >> 8) & 0xff, b = sea & 0xff;
  for (let i = 0; i < d.length; i += 4) {
    const off = Math.max(Math.abs(d[i]! - r), Math.abs(d[i + 1]! - gr), Math.abs(d[i + 2]! - b));
    d[i + 3] = Math.min(255, Math.max(0, (off - 3) / SEA_FADE) * 255);
  }
  g.putImageData(image, 0, 0);
}

// Without its empty edges.
function cropped(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const { width, height } = canvas;
  const d = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
  let left = width, right = 0, top = height, bottom = 0;
  for (let y = 0, i = 3; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      if (d[i]! < 24) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < left) return canvas;
  const out = document.createElement('canvas');
  out.width = right - left + 1;
  out.height = bottom - top + 1;
  out.getContext('2d')!.drawImage(canvas, -left, -top);
  return out;
}

function css(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

function number(color: string): number {
  return parseInt(color.slice(1), 16);
}
