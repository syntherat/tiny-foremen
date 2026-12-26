// The hills: one continuous lit surface over every hill tile.
//
// The surface is a fine grid of points (FINE per tile), each raised by the
// terrain's height plus a little cragginess, and coloured once by its height,
// its steepness and the light. Between points the colours blend.
import { iso, shade } from './iso.ts';
import { PALETTES, type Palette } from './palette.ts';
import { noise } from '../shared/noise.ts';
import { MAX_HEIGHT, type Terrain } from '../shared/terrain.ts';

const FINE = 4; //               points per tile edge

const LIGHT = { x: -0.67, y: -0.335, z: 0.66 }; // as on the roofs, a bit lower: hills are gentler than roofs
const Z_PER_TILE = 16; //        pixels of height ~ one tile, for directions (as for the roofs)
const BRIGHT = 0.45; //          how much facing the light brightens
const DARK = 0.62; //            and facing away darkens

const SHADOW_REACH = 5; //       tiles
const SHADOW_FALL = 11; //       pixels the shadow's edge drops per tile
const SHADOW_DARK = 0.24;

type Vertex = { x: number; y: number; r: number; g: number; b: number; a: number }; // world pixels; 0 to 255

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

// ---------- cutting the hills into strips ----------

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
