// Paints the land and water under everything: grass, forest floor, beaches, lakes and the sea.
// client/ground.ts shows it as one big picture; client/city/worker.ts paints a new city's square by square.
//
// Painting happens in two steps, to be both smooth and quick:
//
//   1. A fine grid, SUB points to a tile, works out everything slow: how far
//      each point is from the shore, the colour of its land, of its water...
//   2. Each canvas pixel only blends its four nearest grid points, and draws
//      the shoreline itself (foam, wet sand), which has to be sharp.
//
// The sea fades to exactly palette.sea before the map's edge, the same flat
// colour as the scene's background, so you can't see where the map ends.

import { noise } from '../shared/noise.ts';
import type { Terrain } from '../shared/terrain.ts';
import { TILE_H, TILE_W, tileAt } from './iso.ts';
import { PALETTES } from './palette.ts';

const MAX_SIDE = 4096; // pixels: the biggest texture every graphics card takes
const SUB = 4; // grid points per tile, each way

// Shores, in tiles. Distance is positive in water, negative on land.
const SEA_BEACH = 1.5;
const LAKE_BANK = 0.5;
const SHORE_BAND = 0.9; // closer than this, a pixel needs both land and water
const EDGE_FADE = 6; // the sea is flat colour at the map's edge, and starts getting there this far in

// What each grid point holds, side by side in one array (quick to read together).
const DIST = 0; //        tiles from the shore
const LAND = 1; //        red, green, blue
const WATER = 4; //       red, green, blue
const FOAM = 7; //        0 to 1, how strong the foam is here
const LAND_GRAIN = 8; //  how much the fine texture shows
const WATER_GRAIN = 9;
const FIELDS = 10;

const GRAIN_SIZE = 256; // pixels, a power of two: the fine texture repeats

type Rgb = [number, number, number];
export type GroundPicture = { canvas: HTMLCanvasElement; left: number; top: number; scale: number };

// Canvas pixel (px, py) covers world pixel (left + px * scale, top + py * scale).
// `most`: the canvas is at most this many pixels on a side.
export function paintGround(terrain: Terrain, most = MAX_SIDE): GroundPicture {
  const { width, height } = terrain;
  const left = -height * (TILE_W / 2), top = 0;
  const worldW = (width + height) * (TILE_W / 2), worldH = (width + height) * (TILE_H / 2);
  const scale = Math.max(1, worldW / most, worldH / most);
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(most, Math.ceil(worldW / scale));
  canvas.height = Math.min(most, Math.ceil(worldH / scale));

  const ctx = canvas.getContext('2d', { willReadFrequently: most < MAX_SIDE })!; // the sea chart's small ones are worked on further
  const image = ctx.createImageData(canvas.width, canvas.height);
  const pixels = new Uint32Array(image.data.buffer);
  const [r, g, b] = rgb(PALETTES[terrain.biome].sea);
  pixels.fill(pack(r, g, b)); // the corners outside the map's diamond
  paintPixels(pixels, canvas.width, canvas.height, left, top, scale, terrain, gridOf(terrain));
  ctx.putImageData(image, 0, 0);
  return { canvas, left, top, scale };
}

// ---------- step 1: the fine grid ----------

// sub: grid points per tile, each way.
export function gridOf(terrain: Terrain, sub = SUB): Float32Array {
  const cols = terrain.width * sub + 1, rows = terrain.height * sub + 1;
  const { seed, cx, cy } = terrain.world;
  const palette = PALETTES[terrain.biome];
  const grass = rgb(palette.grass), grassAlt = rgb(palette.grassAlt), floor = rgb(palette.forestFloor);
  const sand = rgb(palette.sand), slope = rgb(palette.slope), rock = rgb(palette.rock);
  const shallow = rgb(palette.shallow), deep = rgb(palette.deep), sea = rgb(palette.sea);
  const mud = mixed(sand, floor, 0.45); // lake banks are earthier than beaches

  const dist = shoreDistance(terrain, cols, rows, sub);
  const up = new Float32Array(cols * rows);
  for (let j = 0, i = 0; j < rows; j++) {
    for (let k = 0; k < cols; k++, i++) up[i] = terrain.heightAt(k / sub, j / sub);
  }
  blur(up, cols, rows, 2);
  const forest = cornerField(terrain, (x, y) => terrain.forestAt(x, y));
  const seaside = seaShare(terrain);

  // Noise is measured from the island's centre, like the land itself.
  const patches = noiseField(seed + 101, 9, cols, rows, cx, cy, sub);
  const mottle = noiseField(seed + 102, 2.6, cols, rows, cx, cy, sub);
  const fine = noiseField(seed + 103, 0.9, cols, rows, cx, cy, sub);

  const grid = new Float32Array(cols * rows * FIELDS);
  const c: Rgb = [0, 0, 0];
  for (let j = 0, i = 0; j < rows; j++) {
    const y = j / sub;
    for (let k = 0; k < cols; k++, i++) {
      const x = k / sub, at = i * FIELDS;
      const d = dist[i]!, big = patches[i]!, mid = mottle[i]!, small = fine[i]!;
      const salt = sampleCorners(seaside, terrain, x, y); // 1 by the sea, 0 by a lake
      grid[at + DIST] = d;

      if (d < SHORE_BAND) {
        // Land: grass in soft patches, then forest floor, then the hill, then the beach over it all.
        set(c, grass);
        mix(c, grassAlt, ease((big * 0.75 + mid * 0.25 - 0.36) / 0.28));
        const wooded = sampleCorners(forest, terrain, x, y);
        mix(c, floor, ease(wooded * 1.1 + (mid - 0.5) * 0.5) * 0.9);
        const h = up[i]!;
        mix(c, slope, ease(h / 9));
        mix(c, rock, ease((h - 14) / 40) * 0.8);
        const light = 1 + (mid - 0.5) * 0.09 + (small - 0.5) * 0.06;
        c[0] *= light; c[1] *= light; c[2] *= light;

        // Beaches come and go along the coast, so they're wider in some places.
        const beach = LAKE_BANK * (0.5 + mid) + (SEA_BEACH * (0.35 + big * 1.3) - LAKE_BANK) * salt;
        const sandy = 1 - ease((-d + (small - 0.5) * 0.35 - beach * 0.55) / (0.25 + beach * 0.45));
        const bank = mixed(mud, sand, salt);
        mix(c, bank, sandy * (0.75 + 0.25 * salt));
        grid[at + LAND] = c[0]; grid[at + LAND + 1] = c[1]; grid[at + LAND + 2] = c[2];
        grid[at + LAND_GRAIN] = 1 - sandy * 0.6;
      }

      if (d > -SHORE_BAND) {
        // Water: the bottom shows through at the edge, then shallow, deep, and the open sea.
        // The shelf is wide in some places and drops off quickly in others.
        const shelf = 0.45 + big * 1.1;
        const depth = Math.max(0, d + (mid - 0.5) * 0.9 * clamp(d)) / shelf;
        set(c, shallow);
        mix(c, sand, 0.22 * (1 - ease(depth / 0.8)));
        mix(c, deep, 0.22 + 0.7 * ease(depth / (2.4 + salt)));
        const ripple = 1 + (mid - 0.5) * 0.05 + (big - 0.5) * 0.05;
        c[0] *= ripple; c[1] *= ripple; c[2] *= ripple;
        const rim = Math.min(x, y, terrain.width - x, terrain.height - y);
        const open = Math.max(ease((depth - 0.8) / 7) * salt, 1 - ease((rim - 0.5) / EDGE_FADE));
        mix(c, sea, open);
        grid[at + WATER] = c[0]; grid[at + WATER + 1] = c[1]; grid[at + WATER + 2] = c[2];
        grid[at + FOAM] = (0.3 + 0.6 * salt) * clamp(0.35 + small * 1.1);
        grid[at + WATER_GRAIN] = 0.22 * (1 - open);
      }
    }
  }
  return grid;
}

// How far each grid point is from the shoreline, in tiles: water positive, land
// negative. The terrain's own water value can't be used as it is, because it
// climbs faster in some places than others, and foam would change width with it.
function shoreDistance(terrain: Terrain, cols: number, rows: number, sub: number): Float32Array {
  const { seed, cx, cy } = terrain.world;
  const wet = new Float32Array(cols * rows);
  const wobbleX = noiseField(seed + 104, 1.3, cols, rows, cx, cy, sub);
  const wobbleY = noiseField(seed + 105, 1.3, cols, rows, cx, cy, sub);
  for (let j = 0, i = 0; j < rows; j++) {
    for (let k = 0; k < cols; k++, i++) {
      // Nudged a little, for small nooks in the shore.
      const x = k / sub, y = j / sub;
      const nx = Math.min(terrain.width, Math.max(0, x + (wobbleX[i]! - 0.5) * 0.6));
      const ny = Math.min(terrain.height, Math.max(0, y + (wobbleY[i]! - 0.5) * 0.6));
      wet[i] = terrain.waterAt(nx, ny);
      // Should a headland ever reach the map's edge, it ends in water there.
      const rim = Math.min(x, y, terrain.width - x, terrain.height - y);
      if (rim < 1) wet[i] = Math.max(wet[i]!, 0.5 - rim);
    }
  }
  blur(wet, cols, rows, 1); // rounds off the corners where tiles meet

  // Points next to the shoreline: exact, from how the water value changes there.
  const far = 1e6;
  const dist = new Float32Array(cols * rows).fill(far);
  for (let j = 1; j < rows - 1; j++) {
    for (let k = 1; k < cols - 1; k++) {
      const i = j * cols + k, w = wet[i]!, side = w > 0;
      const l = wet[i - 1]!, r = wet[i + 1]!, u = wet[i - cols]!, d = wet[i + cols]!;
      if (l > 0 === side && r > 0 === side && u > 0 === side && d > 0 === side) continue;
      const steepness = Math.hypot(r - l, d - u) / 2;
      dist[i] = Math.min(1, Math.abs(w) / Math.max(steepness, 1e-4));
    }
  }
  // Everywhere else: spread outwards, once down the grid and once back up.
  const diagonal = Math.SQRT2;
  for (let j = 1; j < rows; j++) {
    for (let k = 1; k < cols - 1; k++) {
      const i = j * cols + k;
      dist[i] = Math.min(dist[i]!, dist[i - 1]! + 1, dist[i - cols]! + 1, dist[i - cols - 1]! + diagonal, dist[i - cols + 1]! + diagonal);
    }
  }
  for (let j = rows - 2; j >= 0; j--) {
    for (let k = cols - 2; k > 0; k--) {
      const i = j * cols + k;
      dist[i] = Math.min(dist[i]!, dist[i + 1]! + 1, dist[i + cols]! + 1, dist[i + cols + 1]! + diagonal, dist[i + cols - 1]! + diagonal);
    }
  }
  for (let i = 0; i < dist.length; i++) dist[i] = Math.min(dist[i]!, 400) / sub * (wet[i]! > 0 ? 1 : -1);
  blur(dist, cols, rows, 1);
  return dist;
}

// Per tile corner: how much of the water nearby is sea rather than lake or
// river. Spread a few tiles, so land knows which kind of shore it's on and a
// river's mouth turns into sea gradually.
function seaShare(terrain: Terrain): Float32Array {
  const cols = terrain.width + 1, rows = terrain.height + 1;
  const water = new Float32Array(cols * rows), sea = new Float32Array(cols * rows);
  for (let y = 0, i = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++, i++) {
      if (!terrain.isWater(x, y)) continue;
      water[i] = 1;
      if (terrain.isSea(x, y)) sea[i] = 1;
    }
  }
  blur(water, cols, rows, 6);
  blur(sea, cols, rows, 6);
  for (let i = 0; i < sea.length; i++) sea[i] = water[i]! > 1e-3 ? clamp(sea[i]! / water[i]!) : 0;
  return sea;
}

// ---------- step 2: the pixels ----------

// How the picture lies on the land: the tile at pixel (px, py) is start + px * right + py * down.
export type Lie = { x: number; y: number; right: [number, number]; down: [number, number] };

// The town's own way of seeing it: canvas pixel (px, py) is world pixel (left + px * scale, top + py * scale).
function lieOf(left: number, top: number, scale: number): Lie {
  const start = tileAt(left + 0.5 * scale, top + 0.5 * scale), step = scale / TILE_W, down = scale / TILE_H;
  return { ...start, right: [step, -step], down: [down, down] };
}

function paintPixels(pixels: Uint32Array, w: number, h: number, left: number, top: number, scale: number, terrain: Terrain, grid: Float32Array): void {
  paintLand(pixels, w, h, lieOf(left, top, scale), terrain, grid);
}

// How far a tile is from the shore, in tiles: positive in water, negative on land.
export function shoreAt(terrain: Terrain, grid: Float32Array, sub: number, x: number, y: number): number {
  const cols = terrain.width * sub + 1, gx = Math.min(Math.max(0, x * sub), cols - 1.001), gy = Math.min(Math.max(0, y * sub), terrain.height * sub - 0.001);
  const ix = gx | 0, iy = gy | 0, fx = gx - ix, fy = gy - iy, at = (i: number) => grid[i * FIELDS + DIST]!, i = iy * cols + ix;
  return (at(i) * (1 - fx) + at(i + 1) * fx) * (1 - fy) + (at(i + cols) * (1 - fx) + at(i + cols + 1) * fx) * fy;
}

export function paintLand(pixels: Uint32Array, w: number, h: number, lie: Lie, terrain: Terrain, grid: Float32Array, sub = SUB): void {
  const cols = terrain.width * sub + 1;
  const maxX = terrain.width * sub, maxY = terrain.height * sub;
  const grain = (grainOnce ??= grainTexture());
  const down = cols * FIELDS;
  const stepX = lie.right[0] * sub, stepY = lie.right[1] * sub;

  for (let py = 0; py < h; py++) {
    const x0 = (lie.x + py * lie.down[0]) * sub, y0 = (lie.y + py * lie.down[1]) * sub;
    // Only the stretch of this row that's inside the map's diamond.
    let first = 0, last = w - 1;
    for (const [at, step, most] of [[x0, stepX, maxX], [y0, stepY, maxY]] as const) {
      const a = -at / step, b = (most - at) / step;
      first = Math.max(first, Math.min(a, b));
      last = Math.min(last, Math.max(a, b));
    }
    const from = Math.ceil(first), to = Math.floor(last);
    const grainRow = (py & (GRAIN_SIZE - 1)) * GRAIN_SIZE;

    for (let px = from; px <= to; px++) {
      const x = Math.max(0, x0 + px * stepX), y = Math.max(0, y0 + px * stepY);
      const ix = Math.min(x | 0, maxX - 1), iy = Math.min(y | 0, maxY - 1);
      const fx = x - ix, fy = y - iy;
      // The four grid points round this pixel, and how much each counts.
      const a = (iy * cols + ix) * FIELDS, b = a + FIELDS, c = a + down, d = c + FIELDS;
      const wb = fx * (1 - fy), wc = (1 - fx) * fy, wd = fx * fy, wa = 1 - wb - wc - wd;
      const dist = grid[a]! * wa + grid[b]! * wb + grid[c]! * wc + grid[d]! * wd;
      const speck = grain[grainRow + (px & (GRAIN_SIZE - 1))]!;

      let red = 0, green = 0, blue = 0;
      const wetness = dist <= -0.03 ? 0 : dist >= 0.03 ? 1 : (dist + 0.03) / 0.06; // a soft pixel or two
      if (wetness < 1) {
        const g = speck * (grid[a + LAND_GRAIN]! * wa + grid[b + LAND_GRAIN]! * wb + grid[c + LAND_GRAIN]! * wc + grid[d + LAND_GRAIN]! * wd);
        // Sand the waves have just left is darker.
        const damp = dist > -0.3 ? 1 - 0.16 * (1 + dist / 0.3) : 1;
        red = (grid[a + LAND]! * wa + grid[b + LAND]! * wb + grid[c + LAND]! * wc + grid[d + LAND]! * wd) * damp + g;
        green = (grid[a + LAND + 1]! * wa + grid[b + LAND + 1]! * wb + grid[c + LAND + 1]! * wc + grid[d + LAND + 1]! * wd) * damp + g;
        blue = (grid[a + LAND + 2]! * wa + grid[b + LAND + 2]! * wb + grid[c + LAND + 2]! * wc + grid[d + LAND + 2]! * wd) * damp + g;
      }
      if (wetness > 0) {
        const g = speck * (grid[a + WATER_GRAIN]! * wa + grid[b + WATER_GRAIN]! * wb + grid[c + WATER_GRAIN]! * wc + grid[d + WATER_GRAIN]! * wd);
        let r2 = grid[a + WATER]! * wa + grid[b + WATER]! * wb + grid[c + WATER]! * wc + grid[d + WATER]! * wd + g;
        let g2 = grid[a + WATER + 1]! * wa + grid[b + WATER + 1]! * wb + grid[c + WATER + 1]! * wc + grid[d + WATER + 1]! * wd + g;
        let b2 = grid[a + WATER + 2]! * wa + grid[b + WATER + 2]! * wb + grid[c + WATER + 2]! * wc + grid[d + WATER + 2]! * wd + g;
        if (dist < 0.75) {
          // Foam: a bright line at the shore, and a fainter wave behind it.
          const foam = grid[a + FOAM]! * wa + grid[b + FOAM]! * wb + grid[c + FOAM]! * wc + grid[d + FOAM]! * wd;
          const edge = Math.max(0, 1 - dist / (0.08 + 0.14 * foam));
          const wave = Math.max(0, 1 - Math.abs(dist - 0.52) / 0.09) * Math.max(0, foam - 0.45) * 0.9;
          const white = Math.min(1, edge * 1.5) * foam + wave;
          r2 += (246 - r2) * white; g2 += (250 - g2) * white; b2 += (246 - b2) * white;
        }
        red += (r2 - red) * wetness; green += (g2 - green) * wetness; blue += (b2 - blue) * wetness;
      }
      pixels[py * w + px] = pack(red, green, blue);
    }
  }
}

// The fine texture of the ground: specks, and short upright strokes like blades
// of grass. Added to the colour, so it averages about nothing.
let grainOnce: Float32Array | undefined;
function grainTexture(): Float32Array {
  const grain = new Float32Array(GRAIN_SIZE * GRAIN_SIZE);
  for (let y = 0, i = 0; y < GRAIN_SIZE; y++) {
    for (let x = 0; x < GRAIN_SIZE; x++, i++) grain[i] = (noise(x, y, 201) - 0.5) * 5;
  }
  const strokes = (GRAIN_SIZE * GRAIN_SIZE) / 26;
  for (let s = 0; s < strokes; s++) {
    const x = Math.floor(noise(s, 0, 202) * GRAIN_SIZE), y = Math.floor(noise(s, 1, 202) * GRAIN_SIZE);
    const long = 2 + Math.floor(noise(s, 2, 202) * 3), tone = noise(s, 3, 202) < 0.5 ? -7 : 7;
    for (let n = 0; n < long; n++) grain[((y + n) & (GRAIN_SIZE - 1)) * GRAIN_SIZE + x]! += tone;
  }
  return grain;
}

// ---------- fields and colours ----------

// Smooth noise, 0 to 1, at every grid point. `size`: tiles from one random value to the next.
function noiseField(salt: number, size: number, cols: number, rows: number, cx: number, cy: number, sub: number): Float32Array {
  const field = new Float32Array(cols * rows);
  // The columns are the same in every row, so work them out once.
  const cell = new Int32Array(cols), part = new Float32Array(cols);
  for (let k = 0; k < cols; k++) {
    const x = (k / sub - cx) / size;
    cell[k] = Math.floor(x);
    part[k] = ease(x - cell[k]!);
  }
  const first = cell[0]!, across = cell[cols - 1]! - first + 2;
  const upper = new Float32Array(across), lower = new Float32Array(across);
  let current = NaN;
  for (let j = 0, i = 0; j < rows; j++) {
    const y = (j / sub - cy) / size, y0 = Math.floor(y), fy = ease(y - y0);
    if (y0 !== current) {
      current = y0;
      for (let n = 0; n < across; n++) { upper[n] = noise(first + n, y0, salt); lower[n] = noise(first + n, y0 + 1, salt); }
    }
    for (let k = 0; k < cols; k++, i++) {
      const n = cell[k]! - first, fx = part[k]!;
      field[i] = (upper[n]! * (1 - fx) + upper[n + 1]! * fx) * (1 - fy) + (lower[n]! * (1 - fx) + lower[n + 1]! * fx) * fy;
    }
  }
  return field;
}

// One value per tile corner, for things too slow to ask at every grid point.
function cornerField(terrain: Terrain, value: (x: number, y: number) => number): Float32Array {
  const field = new Float32Array((terrain.width + 1) * (terrain.height + 1));
  for (let y = 0, i = 0; y <= terrain.height; y++) {
    for (let x = 0; x <= terrain.width; x++, i++) field[i] = value(x, y);
  }
  blur(field, terrain.width + 1, terrain.height + 1, 1);
  return field;
}

function sampleCorners(field: Float32Array, terrain: Terrain, x: number, y: number): number {
  const cols = terrain.width + 1;
  const x0 = Math.min(x | 0, terrain.width - 1), y0 = Math.min(y | 0, terrain.height - 1);
  const fx = x - x0, fy = y - y0, i = y0 * cols + x0;
  return (field[i]! * (1 - fx) + field[i + 1]! * fx) * (1 - fy) + (field[i + cols]! * (1 - fx) + field[i + cols + 1]! * fx) * fy;
}

// Softens a field in place: each value becomes a weighted average of its
// neighbours (1-2-1), across then down, `times` times over.
function blur(field: Float32Array, cols: number, rows: number, times: number): void {
  for (let t = 0; t < times; t++) {
    for (let j = 0; j < rows; j++) {
      let before = field[j * cols]!;
      for (let i = j * cols, end = i + cols - 1; i <= end; i++) {
        const here = field[i]!, after = i < end ? field[i + 1]! : here;
        field[i] = (before + here * 2 + after) / 4;
        before = here;
      }
    }
    const above = field.slice(0, cols); // the row above, as it was
    for (let j = 0, i = 0; j < rows; j++) {
      for (let k = 0; k < cols; k++, i++) {
        const here = field[i]!, below = j < rows - 1 ? field[i + cols]! : here;
        field[i] = (above[k]! + here * 2 + below) / 4;
        above[k] = here;
      }
    }
  }
}

function rgb(color: number): Rgb {
  return [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff];
}

function set(c: Rgb, to: Rgb): void {
  c[0] = to[0]; c[1] = to[1]; c[2] = to[2];
}

// Moves c towards another colour: amount 0 = not at all, 1 = all the way.
function mix(c: Rgb, to: Rgb, amount: number): void {
  c[0] += (to[0] - c[0]) * amount; c[1] += (to[1] - c[1]) * amount; c[2] += (to[2] - c[2]) * amount;
}

function mixed(a: Rgb, b: Rgb, amount: number): Rgb {
  const c: Rgb = [...a];
  mix(c, b, amount);
  return c;
}

// One opaque pixel as a whole number (image data is red first, so red is the lowest byte).
function pack(r: number, g: number, b: number): number {
  const byte = (n: number) => (n < 0 ? 0 : n > 255 ? 255 : (n + 0.5) | 0);
  return (0xff000000 | (byte(b) << 16) | (byte(g) << 8) | byte(r)) >>> 0;
}

function clamp(n: number): number {
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

function ease(n: number): number {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
}
