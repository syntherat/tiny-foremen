// Draws the hills: one continuous lit surface over every hill tile.
//
// The surface is a fine grid of points (FINE per tile), each raised by the
// terrain's height plus a little cragginess, and coloured once by its height,
// its steepness and the light. Between points the colours blend.
//
// Draw order: the surface is cut into strips, one per diagonal (x + y) of a
// hill, and each strip has its diagonal's depth. So whatever stands in front
// covers the hill, and the hill covers whatever is behind.
//
// Thousands of slopes are too slow to draw every frame, so the strips are
// painted once, pixel by pixel, into a few big textures ("sheets"), and shown
// as plain images. Images that share a sheet go to the graphics card together,
// so a whole world of hills costs about as much as a few sprites.
//
// The shadow that hills throw is one more image, lying on the ground.

import type * as Phaser from 'phaser';
import { addPixels } from './city/sheets.ts';
import { PHONE } from './device.ts';
import { depthOf, iso, shade, tileAt } from './iso.ts';
import { PALETTES, type Palette } from './palette.ts';
import { noise } from '../shared/noise.ts';
import { MAX_HEIGHT, type Terrain } from '../shared/terrain.ts';

const FINE = 4; //               points per tile edge
export const SHARP = PHONE ? 0.5 : 1; // texture pixels per world pixel: as sharp as the ground's nearest squares (client/city/side.ts); on a phone half that
const SHEET = 2048; //           texture pixels, width and height
const GAP = 8; //                empty pixels between strips on a sheet, so they don't bleed into each other
export const SMALLER = 2; //     for looking from afar they are this many times smaller; strips start on whole pixels of that too
const LONGEST = 8; //            tiles in a strip; longer diagonals are cut up, as short strips waste less of a sheet

const LIGHT = { x: -0.67, y: -0.335, z: 0.66 }; // as on the roofs, a bit lower: hills are gentler than roofs
const Z_PER_TILE = 16; //        pixels of height ~ one tile, for directions (as for the roofs)
const BRIGHT = 0.45; //          how much facing the light brightens
const DARK = 0.62; //            and facing away darkens

const SHADOW_DEPTH = -0.95; //   on the ground and roads, under everything raised
const SHADOW_SCALE = 4; //       world pixels per shadow pixel: coarse, which makes it soft
const SHADOW_REACH = 5; //       tiles
const SHADOW_FALL = 11; //       pixels the shadow's edge drops per tile
const SHADOW_DARK = 0.24;

type Vertex = { x: number; y: number; r: number; g: number; b: number; a: number }; // world pixels; 0 to 255
type Tile = { x: number; y: number };
type Strip = {
  depth: number; cells: Vertex[][]; // each cell: its top, right, bottom and left points, back to front
  left: number; top: number; w: number; h: number; // what it covers, in texture pixels
  sheet: number; sheetX: number; sheetY: number;
};

let made = 0; // gives every set of textures its own name

// The hills painted, with no Phaser needed: a background worker can do it (client/city/worker.ts).
export type HillPicture = { depth: number; left: number; top: number; w: number; h: number; sheet: number; sheetX: number; sheetY: number };
export type Shadow = { pixels: ImageData; left: number; top: number };
export type HillPictures<Sheet = ImageData> = { sheets: Sheet[]; strips: HillPicture[]; shadow: Shadow };

// `keep`: what to keep of each sheet, right after it is painted. They are 16 MB each, so a painter that wants small ones
// never has more than one of them.
export function paintHills<Sheet>(terrain: Terrain, keep: (sheet: ImageData) => Sheet): HillPictures<Sheet> | undefined {
  const surface = new Surface(terrain);
  const strips = stripsOf(terrain).map((tiles) => cut(surface, terrain, tiles));
  if (strips.length === 0) return undefined;
  const sheets = paintSheets(strips, keep);
  return { sheets, strips: strips.map(({ cells: _, ...s }) => s), shadow: paintShadow(surface, terrain) };
}

// The same surface as a shape, for the city in 3D (client/three): in tiles, and pixels up. Colours: red, green, blue, and how solid.
export function shapeHills(terrain: Terrain): { at: Float32Array; colours: Uint8Array; order: Uint32Array } {
  const surface = new Surface(terrain), index = new Map<number, number>(), at: number[] = [], colours: number[] = [], order: number[] = [], across = terrain.width * FINE + 1;
  const point = (u: number, v: number): number => {
    const key = v * across + u, had = index.get(key);
    if (had !== undefined) return had;
    const p = surface.at(u, v), n = index.size;
    index.set(key, n); at.push(u / FINE, iso(u / FINE, v / FINE).y - p.y, v / FINE); colours.push(p.r, p.g, p.b, p.a);
    return n;
  };
  for (let y = 0; y < terrain.height; y++) for (let x = 0; x < terrain.width; x++) if (terrain.isHill(x, y)) for (let j = 0; j < FINE; j++) for (let i = 0; i < FINE; i++) {
    const u = x * FINE + i, v = y * FINE + j, a = point(u, v), b = point(u, v + 1), c = point(u + 1, v + 1), d = point(u + 1, v);
    order.push(a, b, c, a, c, d);
  }
  return { at: Float32Array.from(at), colours: Uint8Array.from(colours), order: Uint32Array.from(order) };
}
// And the shade the hills throw at a place on the ground, 0 to 1 (black).
export function hillShade(terrain: Terrain): (x: number, y: number) => number {
  const surface = new Surface(terrain);
  return (x, y) => SHADOW_DARK * surface.shadowAt(x, y, terrain.heightAt(x, y));
}

export function showHills(scene: Phaser.Scene, pictures: HillPictures | undefined): Phaser.GameObjects.GameObject[] {
  if (!pictures) return [];
  const { sheets, strips, shadow } = pictures;
  const name = `hills-${made++}`;
  const keys = sheets.map((pixels, i) => addTexture(scene, `${name}-${i}`, pixels));
  const objects = strips.map((s, i) => {
    const key = keys[s.sheet]!;
    scene.textures.get(key).add(`${i}`, 0, s.sheetX, s.sheetY, s.w, s.h);
    return scene.add.image(s.left / SHARP, s.top / SHARP, key, `${i}`).setOrigin(0).setScale(1 / SHARP).setDepth(s.depth);
  });
  addTexture(scene, `${name}-shadow`, shadow.pixels);
  objects.push(scene.add.image(shadow.left, shadow.top, `${name}-shadow`).setOrigin(0).setScale(SHADOW_SCALE).setDepth(SHADOW_DEPTH));
  keys.push(`${name}-shadow`);

  // The textures go when the last image that shows them goes.
  let left = objects.length;
  for (const o of objects) {
    o.once('destroy', () => {
      if (--left === 0) for (const key of keys) scene.textures.remove(key);
    });
  }
  return objects;
}

// ---------- cutting the hills into strips ----------

// Hill tiles that touch corner to corner along one diagonal, left to right.
function stripsOf(terrain: Terrain): Tile[][] {
  const strips: Tile[][] = [];
  for (let d = 0; d <= terrain.width + terrain.height - 2; d++) {
    let strip: Tile[] = [];
    for (let x = Math.max(0, d - terrain.height + 1); x <= Math.min(d, terrain.width - 1); x++) {
      const isHill = terrain.isHill(x, d - x);
      if (isHill) strip.push({ x, y: d - x });
      if (strip.length > 0 && (!isHill || strip.length === LONGEST)) {
        strips.push(strip);
        strip = [];
      }
    }
    if (strip.length > 0) strips.push(strip);
  }
  return strips;
}

function cut(surface: Surface, terrain: Terrain, tiles: Tile[]): Strip {
  const cells: Vertex[][] = [];
  const addCells = (x: number, y: number, isWanted: (i: number, j: number) => boolean): void => {
    for (let sum = 0; sum <= 2 * FINE - 2; sum++) {
      for (let i = Math.max(0, sum - FINE + 1); i <= Math.min(sum, FINE - 1); i++) {
        const j = sum - i, u = x * FINE + i, v = y * FINE + j;
        if (isWanted(i, j)) cells.push([surface.at(u, v), surface.at(u + 1, v), surface.at(u + 1, v + 1), surface.at(u, v + 1)]);
      }
    }
  };
  for (const { x, y } of tiles) addCells(x, y, () => true);
  // Also the far edge of the next diagonal's tiles. The next strip paints the
  // same thing over it, so no gap can show between the two, at any zoom. (Not
  // the see-through foot: painted twice, it would come out stronger.)
  const own = cells.length;
  for (const { x, y } of tiles) {
    if (terrain.isHill(x + 1, y)) addCells(x + 1, y, (i) => i === 0);
    if (terrain.isHill(x, y + 1)) addCells(x, y + 1, (_, j) => j === 0);
  }
  cells.splice(own, Infinity, ...cells.slice(own).filter((cell) => cell.every((p) => p.a === 255)));

  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const p of cells.flat()) {
    left = Math.min(left, p.x); right = Math.max(right, p.x);
    top = Math.min(top, p.y); bottom = Math.max(bottom, p.y);
  }
  left = Math.floor(left * SHARP / SMALLER) * SMALLER; top = Math.floor(top * SHARP / SMALLER) * SMALLER;
  return {
    depth: depthOf(tiles[0]!.x, tiles[0]!.y), cells, left, top,
    w: Math.ceil(right * SHARP) - left + 1, h: Math.ceil(bottom * SHARP) - top + 1,
    sheet: 0, sheetX: 0, sheetY: 0,
  };
}

// ---------- the surface: where each point is, and its colour ----------

class Surface {
  private terrain: Terrain;
  private palette: Palette;
  private across: number; // points per row
  private points: (Vertex | undefined)[] = []; // worked out when first asked for
  private heights: Float32Array; //               likewise; -1 = not yet

  constructor(terrain: Terrain) {
    this.terrain = terrain;
    this.palette = PALETTES[terrain.biome];
    this.across = terrain.width * FINE + 1;
    this.heights = new Float32Array(this.across * (terrain.height * FINE + 1)).fill(-1);
  }

  // The point u, v: FINE of them to a tile.
  at(u: number, v: number): Vertex {
    return (this.points[v * this.across + u] ??= this.make(u, v));
  }

  // How much of the light is blocked at a tile position, 0 to 1: walk towards
  // the light and see how far a hill there rises above the ray.
  shadowAt(x: number, y: number, from: number): number {
    const flat = Math.hypot(LIGHT.x, LIGHT.y);
    let above = 0;
    for (let t = 0.5; t <= SHADOW_REACH; t += 0.5) {
      above = Math.max(above, this.terrain.heightAt(x + (LIGHT.x / flat) * t, y + (LIGHT.y / flat) * t) - from - t * SHADOW_FALL);
    }
    return Math.min(1, above / 14);
  }

  private heightAt(u: number, v: number): number {
    const { width, height, world } = this.terrain;
    if (u < 0 || v < 0 || u > width * FINE || v > height * FINE) return 0;
    const i = v * this.across + u;
    if (this.heights[i]! < 0) {
      const base = this.terrain.heightAt(u / FINE, v / FINE);
      // Crags: none at the foot, so the edge still meets the ground. Measured
      // from the island's centre, like the land, so they stay when it grows.
      const { x, y } = this.terrain.home(u / FINE, v / FINE);
      const crag = (blur(x / 1.7, y / 1.7, world.seed + 31) - 0.5) * 11 + (blur(x / 0.6, y / 0.6, world.seed + 32) - 0.5) * 4;
      this.heights[i] = Math.max(0, base + crag * Math.min(1, base / 40));
    }
    return this.heights[i]!;
  }

  private make(u: number, v: number): Vertex {
    const { world, biome } = this.terrain;
    const z = this.heightAt(u, v);
    const at = iso(u / FINE, v / FINE);

    // The way the ground faces here: from the heights half a tile either side.
    const r = FINE / 2;
    const nx = (this.heightAt(u - r, v) - this.heightAt(u + r, v)) / Z_PER_TILE;
    const ny = (this.heightAt(u, v - r) - this.heightAt(u, v + r)) / Z_PER_TILE;
    const length = Math.hypot(nx, ny, 1);
    const steep = 1 - 1 / length; // 0 flat, 1 a cliff
    const facing = (nx * LIGHT.x + ny * LIGHT.y + LIGHT.z) / length;

    // Grass at the foot, rock above and on steep parts, the peak's colour on top.
    // Wide noise makes the borders between them wander; fine noise roughens them.
    const { x, y } = this.terrain.home(u / FINE, v / FINE);
    const wide = blur(x / 2.6, y / 2.6, world.seed + 33) - 0.5, fine = blur(x / 0.5, y / 0.5, world.seed + 34) - 0.5;
    const up = z / MAX_HEIGHT + wide * 0.22 + fine * 0.12;
    const rocky = ramp(up + steep * 0.75, 0.36, 0.62);
    const snowy = biome === 'boreal';
    // Snow has a crisp edge and slides off steep parts; bare stone just gets paler.
    const peaky = snowy ? ramp(up - steep * 0.35, 0.4, 0.47) : ramp(up - steep * 0.2, 0.5, 0.95);
    let color = mix(this.palette.slope, this.palette.rock, rocky);
    if (biome === 'desert') color = shade(color, 1 + 0.07 * rocky * Math.sin(z / 2.6 + wide * 5)); // layers of sandstone
    color = mix(color, this.palette.peak, peaky);

    // Flat ground comes out at exactly its own colour, so the foot meets the land.
    const patch = 1 + (wide * 0.1 + fine * 0.12) * Math.min(1, z / 8) * (snowy ? 1 - peaky * 0.7 : 1);
    const lit = facing - LIGHT.z;
    const light = 1 + lit * (lit > 0 ? BRIGHT * (1 - peaky * 0.5) : DARK) * ramp(z, 0, 6);
    color = shade(color, light * patch * (1 - SHADOW_DARK * this.shadowAt(u / FINE, v / FINE, z)));
    return {
      x: at.x, y: at.y - z,
      r: color >> 16, g: (color >> 8) & 0xff, b: color & 0xff,
      a: 255 * ramp(z, 0, 4), // fades in at the foot, which hides the tiles' zigzag edge
    };
  }
}

// ---------- painting ----------

const upTo = (n: number) => Math.ceil(n / SMALLER) * SMALLER;

// Packs the strips on as few sheets as it takes (tallest first, row by row),
// paints them, and returns the sheets.
function paintSheets<Sheet>(strips: Strip[], keep: (sheet: ImageData) => Sheet): Sheet[] {
  let sheet = 0, x = GAP, y = GAP, rowHeight = 0;
  const bottoms: number[] = []; // how much of each sheet is used
  for (const s of [...strips].sort((a, b) => b.h - a.h)) {
    if (x + s.w + GAP > SHEET) { x = GAP; y += rowHeight + GAP; rowHeight = 0; }
    if (y + s.h + GAP > SHEET) { sheet++; x = GAP; y = GAP; rowHeight = 0; }
    s.sheet = sheet; s.sheetX = x; s.sheetY = y;
    x += upTo(s.w) + GAP;
    rowHeight = Math.max(rowHeight, upTo(s.h));
    bottoms[sheet] = y + rowHeight + GAP;
  }
  return bottoms.map((bottom, i) => {
    // Sides that are powers of two: only then does WebGL 1 shrink it smoothly, zoomed far out.
    const pixels = new ImageData(SHEET, 2 ** Math.ceil(Math.log2(bottom)));
    for (const s of strips) if (s.sheet === i) paintStrip(pixels, s);
    return keep(pixels);
  });
}

function paintStrip(pixels: ImageData, s: Strip): void {
  const move = (p: Vertex): Vertex => ({ ...p, x: p.x * SHARP - s.left + s.sheetX, y: p.y * SHARP - s.top + s.sheetY });
  for (const cell of s.cells) {
    const [top, right, bottom, left] = cell.map(move) as [Vertex, Vertex, Vertex, Vertex];
    paintTriangle(pixels, top, right, left);
    paintTriangle(pixels, right, bottom, left);
  }
}

// Fills a triangle, blending its corners' colours. A canvas can't blend three
// colours, and leaves hairline gaps between triangles; this does neither.
function paintTriangle(pixels: ImageData, a: Vertex, b: Vertex, c: Vertex): void {
  const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
  if (area <= 0) return; // faces away from the viewer: the slope in front hides it
  const { data, width } = pixels;
  const x0 = Math.floor(Math.min(a.x, b.x, c.x)), x1 = Math.ceil(Math.max(a.x, b.x, c.x));
  const y0 = Math.floor(Math.min(a.y, b.y, c.y)), y1 = Math.ceil(Math.max(a.y, b.y, c.y));
  const slack = -0.02; // a hair over the edge, so rounding can't leave a pixel between two triangles
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      // How near the pixel is to each corner: 1 on it, 0 on the far edge, below 0 outside.
      const kb = ((x - a.x) * (c.y - a.y) - (c.x - a.x) * (y - a.y)) / area;
      const kc = ((b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y)) / area;
      const ka = 1 - kb - kc;
      if (ka < slack || kb < slack || kc < slack) continue;
      const i = (y * width + x) * 4;
      data[i] = a.r * ka + b.r * kb + c.r * kc;
      data[i + 1] = a.g * ka + b.g * kb + c.g * kc;
      data[i + 2] = a.b * ka + b.b * kb + c.b * kc;
      data[i + 3] = a.a * ka + b.a * kb + c.a * kc;
    }
  }
}

// The shade hills throw on the ground beside them, away from the light.
function paintShadow(surface: Surface, terrain: Terrain): Shadow {
  // Only tiles a shadow can reach are worth looking at.
  const near = new Set<number>();
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (let y = 0; y < terrain.height; y++) {
    for (let x = 0; x < terrain.width; x++) {
      if (!terrain.isHill(x, y)) continue;
      for (let dy = 0; dy <= SHADOW_REACH; dy++) for (let dx = 0; dx <= SHADOW_REACH; dx++) near.add((y + dy) * terrain.width + x + dx);
      left = Math.min(left, iso(x, y + SHADOW_REACH + 1).x); right = Math.max(right, iso(x + SHADOW_REACH + 1, y).x);
      top = Math.min(top, iso(x, y).y); bottom = Math.max(bottom, iso(x + SHADOW_REACH + 1, y + SHADOW_REACH + 1).y);
    }
  }
  const pixels = new ImageData(Math.ceil((right - left) / SHADOW_SCALE), Math.ceil((bottom - top) / SHADOW_SCALE));
  for (let py = 0; py < pixels.height; py++) {
    for (let px = 0; px < pixels.width; px++) {
      const t = tileAt(left + (px + 0.5) * SHADOW_SCALE, top + (py + 0.5) * SHADOW_SCALE);
      const x = Math.floor(t.x), y = Math.floor(t.y);
      if (x < 0 || y < 0 || x >= terrain.width || y >= terrain.height || !near.has(y * terrain.width + x)) continue;
      pixels.data[(py * pixels.width + px) * 4 + 3] = 255 * SHADOW_DARK * surface.shadowAt(t.x, t.y, terrain.heightAt(t.x, t.y));
    }
  }
  return { pixels, left, top };
}

function addTexture(scene: Phaser.Scene, key: string, pixels: ImageData): string {
  return addPixels(scene, key, pixels);
}

// Gives a big picture's memory back at once. Left to the browser, hundreds of MB of used ones pile up first.
export function free(...pictures: ImageData[]): void { for (const { data } of pictures) (data.buffer as ArrayBuffer & { transfer?: (size: number) => ArrayBuffer }).transfer?.(0); }

// A sheet SMALLER times smaller, each pixel the mean of those it stands for.
export function shrunk({ data, width, height }: ImageData): ImageData {
  const out = new ImageData(width / SMALLER, height / SMALLER), all = SMALLER * SMALLER;
  for (let y = 0, to = 0; y < out.height; y++) for (let x = 0; x < out.width; x++, to += 4) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let v = 0; v < SMALLER; v++) for (let u = 0, i = ((y * SMALLER + v) * width + x * SMALLER) * 4; u < SMALLER; u++, i += 4) {
      const on = data[i + 3]!;
      if (on) { r += data[i]! * on; g += data[i + 1]! * on; b += data[i + 2]! * on; a += on; }
    }
    if (a) { out.data[to] = r / a; out.data[to + 1] = g / a; out.data[to + 2] = b / a; out.data[to + 3] = a / all; }
  }
  return out;
}

// ---------- small sums ----------

// 0 up to `from`, 1 past `to`, eased in between.
function ramp(n: number, from: number, to: number): number {
  const t = Math.min(1, Math.max(0, (n - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, amount: number): number {
  const part = (shift: number) => Math.round(((a >> shift) & 0xff) * (1 - amount) + ((b >> shift) & 0xff) * amount) << shift;
  return part(16) | part(8) | part(0);
}

// Smooth noise, 0 to 1: random values on whole points, eased in between.
function blur(x: number, y: number, salt: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = ramp(x - x0, 0, 1), fy = ramp(y - y0, 0, 1);
  const top = noise(x0, y0, salt) * (1 - fx) + noise(x0 + 1, y0, salt) * fx;
  const bottom = noise(x0, y0 + 1, salt) * (1 - fx) + noise(x0 + 1, y0 + 1, salt) * fx;
  return top * (1 - fy) + bottom * fy;
}
