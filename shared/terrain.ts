// The natural world a town is built in: an island with hills, lakes, rivers
// and forests, different for every project, the same every time for one project.
//
//   project folder -> seed -> biome, coast, hills, water, forests
//
// Nothing here is stored: the map carries only `world` (seed, centre, radius),
// and the server (which places buildings), the walking grid and the browser
// (which draws) all work out the same land from it.
//
// Saved towns (server/town/saved.ts) stand on this land, so if you change what it
// looks like, add 1 to TOWN_VERSION there: else they'd stand in lakes and on hills.
//
// Everything is measured from the island's centre, so a project that grew, and
// so gets a wider island when its town is laid out afresh, keeps its lakes and hills.
//
// Values live on tile corners, so a tile and its neighbours always agree on
// their shared corner, and slopes and shores come out smooth:
//
//   water   above 0 is wet, below 0 is dry; bigger is deeper (0 = the shoreline)
//   height  pixels above flat ground; 0 nearly everywhere
//
// A tile is one of: water, hill (some corner is raised; nothing can be built or
// walked there), or flat land. Hills are always dry.

import { noise } from './noise.ts';

// An island: its shape, hills and lakes come from its seed. radius: tiles from centre to coast, roughly.
// wider: it was made bigger, with room for the city's airport (server/city/airport.ts).
export type Isle = { seed: number; cx: number; cy: number; radius: number; wider?: Wider };
// In tiles. The whole island is made bigger, to one round shape that holds the island as it was and this rectangle, with
// land all round both. What was dry before stays so, and the rectangle is flat and dry. round: that shape. keep: places
// that stay open sea, each so far round (the harbour, ferries, road bridges): there the new coast has a bay. map: its size.
export type Wider = { x: number; y: number; w: number; h: number; round: { x: number; y: number; r: number }; keep: [number, number, number][]; map: { w: number; h: number } };
const WAVES = [[46, 26], [18, 11], [6, 2.5]] as const; // how long and how deep the new coast's bays are
const STRAIT = 20, BRINK = 5, SOFT_BAY = 14; // tiles of sea kept before another island, and before the edge of the map; how gently the coast turns into a bay
const CORNER = 110; // tiles: how round the coast goes in a corner of the map
const SLOPE = 12; // tiles in which a hill beside the flat field comes up

// The first island, and those the town has spread to since (server/town/isles.ts), in
// the order they were opened. They share its biome. New ones only ever rise out of
// open sea, so the land that was there stays as it was.
// `modern`: a modern world (shared/worldShape.ts), big from the start, with gentler land:
// fewer hills, so there's room for towns and farms.
// `homeGrow`: how much wider than usual the main island was made (its radius already is).
export type World = Isle & { isles?: Isle[]; modern?: boolean; homeGrow?: number };

export function islesOf(world: World): Isle[] {
  return [world, ...(world.isles ?? [])];
}

export type Biome = 'meadow' | 'autumn' | 'boreal' | 'desert' | 'tropics' | 'blossom';
export const BIOMES: Biome[] = ['meadow', 'autumn', 'boreal', 'desert', 'tropics', 'blossom'];

// How each kind of land differs. `lakes`, `hills`, `forest`: 0 to 1, how much of it.
const CLIMATE: Record<Biome, { lakes: number; hills: number; forest: number }> = {
  meadow: { lakes: 0.5, hills: 0.45, forest: 0.5 },
  autumn: { lakes: 0.5, hills: 0.5, forest: 0.6 },
  boreal: { lakes: 0.65, hills: 0.75, forest: 0.7 },
  desert: { lakes: 0.2, hills: 0.7, forest: 0.15 },
  tropics: { lakes: 0.6, hills: 0.4, forest: 0.6 },
  blossom: { lakes: 0.55, hills: 0.45, forest: 0.5 },
};

// How much water an island has inside it, picked from its seed: most are mainly
// dry (a lake or two, sometimes none), some have more, a few are full of it.
// `lakes`: how much the lake line drops (more = fewer, smaller lakes);
// `river`: the chance it has a river at all.
export type Wetness = 'dry' | 'medium' | 'watery';
const WETNESS: Record<Wetness, { share: number; lakes: number; river: number }> = {
  dry: { share: 0.6, lakes: 0.08, river: 0 },
  medium: { share: 0.3, lakes: 0.04, river: 0.5 },
  watery: { share: 0.1, lakes: 0, river: 1 },
};

export const MAX_HEIGHT = 72; // pixels, the tallest peak
const MODERN_FLATTER = 0.7; // a modern world's hills, less of them (a lower `hills` raises the bar for a hill)
const OPEN_CENTRE = 9; // tiles round the centre kept flat and dry, for the first buildings
const DRY = -0.5; // how wet a filled pond is: well clear of any shore
const RIVER = 0.04; // how wide rivers run
export const COAST_WOBBLE = 1.27; // the furthest headland, in island radiuses (see coastAt)

export class Terrain {
  readonly world: World;
  readonly biome: Biome;
  readonly wetness: Wetness;
  readonly width: number; // tiles
  readonly height: number;
  protected wet: Float32Array; // per corner, (width + 1) * (height + 1)
  protected up: Float32Array;

  // bare: its corners are left empty, for whoever has them already (TurnedTerrain).
  constructor(world: World, width: number, height: number, bare = false) {
    this.world = world;
    this.biome = biomeOf(world);
    this.wetness = wetnessOf(world);
    const isles = islesOf(world).map((isle) => {
      const wet = wetnessOf(isle);
      const wetness = WETNESS[world.modern && wet === 'watery' ? 'medium' : wet]; // a modern world: room to build
      return { ...isle, wetland: { ...wetness, hasRiver: noise(isle.seed, 13, 1) < wetness.river } };
    });
    const climate = world.modern ? { ...CLIMATE[this.biome], hills: CLIMATE[this.biome].hills - MODERN_FLATTER } : CLIMATE[this.biome];
    this.width = width;
    this.height = height;
    this.wet = new Float32Array((width + 1) * (height + 1));
    this.up = new Float32Array((width + 1) * (height + 1));
    if (bare) return;
    for (let y = 0; y <= height; y++) {
      for (let x = 0; x <= width; x++) {
        const isle = isles.length === 1 ? isles[0]! : nearestIsle(isles, x, y);
        const { water, height: up } = cornerAt(isle, climate, isle.wetland, x - isle.cx, y - isle.cy);
        this.wet[y * (width + 1) + x] = water;
        this.up[y * (width + 1) + x] = up;
      }
    }
  }

  // Water at any point (fractions of tiles welcome): above 0 is wet. Off the map: deep sea.
  waterAt(x: number, y: number): number {
    return this.inside(x, y) ? this.sample(this.wet, x, y) : 1;
  }

  // Pixels above flat ground at any point.
  heightAt(x: number, y: number): number {
    return this.inside(x, y) ? this.sample(this.up, x, y) : 0;
  }

  // Tile checks: whole numbers.
  isWater(x: number, y: number): boolean {
    return !this.isHill(x, y) && this.waterAt(x + 0.5, y + 0.5) > 0;
  }

  isHill(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return false;
    const i = y * (this.width + 1) + x, below = i + this.width + 1;
    return this.up[i]! > 0 || this.up[i + 1]! > 0 || this.up[below]! > 0 || this.up[below + 1]! > 0;
  }

  // Is this water the sea round the islands (not a lake or river)?
  isSea(x: number, y: number): boolean {
    return this.isWater(x, y) && !islesOf(this.world).some((isle) => isOnIsle(isle, x + 0.5, y + 0.5));
  }

  // The same land with its hills cut down to `most` pixels at each corner (Infinity: as it is).
  // Ground that was under a hill stays dry.
  lowered(most: Float32Array): Terrain {
    const out = Object.create(Object.getPrototypeOf(this)) as Terrain;
    Object.assign(out, this, { up: this.up.map((h, i) => Math.min(h, most[i]!)), wet: this.wet.map((w, i) => this.up[i]! > 0 && most[i]! < Infinity ? Math.min(w, -0.001) : w) });
    return out;
  }

  sameHills(other: Terrain): boolean { return this.up.every((h, i) => h === other.up[i]); }

  // The same land with these tiles of water (y * width + x) filled in.
  drained(tiles: Set<number>): Terrain {
    const out = Object.create(Object.getPrototypeOf(this)) as Terrain, wet = this.wet.slice(), cols = this.width + 1;
    for (const i of tiles) for (let dy = -1; dy <= 2; dy++) for (let dx = -1; dx <= 2; dx++) {
      const x = i % this.width + dx, y = Math.floor(i / this.width) + dy;
      if (x >= 0 && y >= 0 && x <= this.width && y <= this.height) wet[y * cols + x] = Math.min(wet[y * cols + x]!, DRY);
    }
    Object.assign(out, this, { wet });
    return out;
  }

  // Where a point is, measured from the island's centre: what the noise on the land goes by, so it
  // looks the same from every side (shared/city/turned.ts).
  home(x: number, y: number): { x: number; y: number } {
    return { x: x - this.world.cx, y: y - this.world.cy };
  }

  // How wooded the land is here, 0 (open) to 1 (deep forest).
  forestAt(x: number, y: number): number {
    const { seed, cx, cy } = this.world;
    const n = smooth(seed + 5, (x - cx) / 13, (y - cy) / 13) * 0.7 + smooth(seed + 6, (x - cx) / 5, (y - cy) / 5) * 0.3;
    const edge = 0.72 - 0.34 * CLIMATE[this.biome].forest; // the wetter the climate, the lower the bar
    return clamp((n - edge) / 0.14);
  }

  private inside(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x <= this.width && y <= this.height;
  }

  private sample(corners: Float32Array, x: number, y: number): number {
    const x0 = Math.min(Math.floor(x), this.width - 1), y0 = Math.min(Math.floor(y), this.height - 1);
    const fx = x - x0, fy = y - y0, i = y0 * (this.width + 1) + x0, j = i + this.width + 1;
    return (corners[i]! * (1 - fx) + corners[i + 1]! * fx) * (1 - fy) + (corners[j]! * (1 - fx) + corners[j + 1]! * fx) * fy;
  }
}

// The land for a map. Keeps the last few, since several parts ask for the same one.
const recent: Terrain[] = [];
export function terrainOf(map: { world: World; width: number; height: number }): Terrain {
  const { world: w, width, height } = map;
  const found = recent.find((t) => t.width === width && t.height === height && t.world.seed === w.seed
    && t.world.cx === w.cx && t.world.cy === w.cy && t.world.radius === w.radius && t.world.modern === w.modern && sameLand(t.world.wider, w.wider) && sameIsles(t.world.isles, w.isles));
  if (found) return found;
  const terrain = new Terrain(w, width, height);
  recent.unshift(terrain);
  recent.length = Math.min(recent.length, 4);
  return terrain;
}

const sameLand = (a?: Wider, b?: Wider): boolean => a === b || (!!a && !!b && JSON.stringify(a) === JSON.stringify(b));

function sameIsles(a: Isle[] = [], b: Isle[] = []): boolean {
  return a === b || (a.length === b.length && a.every((isle, i) => {
    const o = b[i]!;
    return isle.seed === o.seed && isle.cx === o.cx && isle.cy === o.cy && isle.radius === o.radius;
  }));
}

export function biomeOf(world: World): Biome {
  return BIOMES[Math.floor(noise(world.seed, 11, 1) * BIOMES.length)]!;
}

export function wetnessOf(world: Isle): Wetness {
  let n = noise(world.seed, 12, 1);
  for (const wetness of ['dry', 'medium'] as const) {
    if (n < WETNESS[wetness].share) return wetness;
    n -= WETNESS[wetness].share;
  }
  return 'watery';
}

// A whole number from the project's folder: its world, every time.
export function seedOf(project: string): number {
  let h = 2166136261;
  for (let i = 0; i < project.length; i++) h = Math.imul(h ^ project.charCodeAt(i), 16777619);
  return (h >>> 0) % 1_000_000;
}

// ---------- one corner, measured from the island's centre ----------

function cornerAt(
  world: Isle,
  climate: { lakes: number; hills: number },
  water: { lakes: number; hasRiver: boolean },
  dx: number,
  dy: number,
): { water: number; height: number } {
  const { seed } = world;
  const sea = oldCoastAt(world, dx, dy), now = world.wider ? coastAt(world, dx, dy) : sea;
  const open = clamp((Math.hypot(dx, dy) - OPEN_CENTRE) / 8); // 0 at the centre, 1 further out

  // Hills: wide swells, with ridges on them; none by the coast or the centre.
  const swell = smooth(seed + 1, dx / 17, dy / 17) * 0.75 + smooth(seed + 2, dx / 6, dy / 6) * 0.25;
  const hillEdge = 0.8 - 0.22 * climate.hills;
  const inland = clamp(-sea * 5 - 0.3);
  const rise = (swell - hillEdge) * open * inland;
  // Eases towards MAX_HEIGHT instead of stopping dead at it, so big hills have peaks, not flat tops.
  const far = world.wider ? apart(world.wider, world.cx + dx, world.cy + dy) : Infinity;
  const height = rise > 0.004 ? MAX_HEIGHT * (1 - Math.exp(-(4 + rise * 420) / MAX_HEIGHT)) * clamp((far - 6) / SLOPE) : 0;
  if (height > 0) return { water: -1, height };

  // Lakes: the lowest hollows. Rivers: a winding line where a wide noise crosses its middle.
  // Both fade out near hills, so a river starts at a hill's foot.
  const hollow = smooth(seed + 3, dx / 14, dy / 14) * 0.8 + smooth(seed + 4, dx / 5, dy / 5) * 0.2;
  const lake = (0.17 + 0.15 * climate.lakes - water.lakes - hollow) * 6;
  const river = !water.hasRiver ? -1 : (RIVER - Math.abs(smooth(seed + 7, dx / 38, dy / 38) * 0.88 + smooth(seed + 8, dx / 9, dy / 9) * 0.12 - 0.5)) * 9;
  const foot = clamp((hillEdge - 0.02 - swell) / 0.05); // 0 at a hill's foot, 1 away from it
  const inner = Math.max(lake, river) - (1 - open) * 2 - (1 - foot) * 1.5;
  if (far <= 0) return { water: -1, height: 0 };
  // Land that was sea: no lakes of its own, and one that ran out into the sea there ends in a round shore.
  return { water: Math.max(now * 6, Math.min(1, inner - (now === sea ? 0 : Math.max(0, sea * world.radius) * 0.4) - Math.max(0, 8 - far) * 0.3)), height: 0 };
}

// Inside its coast (a lake there isn't sea)?
export function isOnIsle(isle: Isle, x: number, y: number): boolean {
  return seaBetween(isle, x, y) <= 0;
}

// Roughly how many tiles of sea lie between this point and the island's coast; 0 or less: on it.
export function seaBetween(isle: Isle, x: number, y: number): number {
  const dx = x - isle.cx, dy = y - isle.cy;
  const past = Math.hypot(dx, dy) - isle.radius * COAST_WOBBLE;
  return past > 0 && !isle.wider ? past : coastAt(isle, dx, dy) * isle.radius; // well clear of it: no need for the slow part
}

// The island a corner belongs to: the one it's on (the oldest, so that a new one never
// changes old land), or the one whose coast is nearest.
function nearestIsle<T extends Isle>(isles: T[], x: number, y: number): T {
  let best = isles[0]!, least = Infinity;
  for (const isle of isles) {
    const dx = x - isle.cx, dy = y - isle.cy;
    if (!isle.wider && Math.hypot(dx, dy) / isle.radius - COAST_WOBBLE >= least) continue; // can't be nearer
    const sea = coastAt(isle, dx, dy);
    if (sea <= 0) return isle;
    if (sea < least) [best, least] = [isle, sea];
  }
  return best;
}

// Above 0 is sea: past the radius, give or take a wobble that makes bays and headlands.
function coastAt(world: Isle & Pick<World, 'isles'>, dx: number, dy: number): number {
  const old = oldCoastAt(world, dx, dy), wide = world.wider;
  if (!wide || old <= 0) return old;
  const x = world.cx + dx, y = world.cy + dy, { round, keep, map } = wide;
  const plain = Math.hypot(x - round.x, y - round.y) - round.r;
  if (plain > 24) return old;
  let waves = 0;
  WAVES.forEach(([long, deep], n) => { waves += (smooth(world.seed + 14 + n, dx / long, dy / long) - 0.5) * deep; });
  // Land all round the rectangle too, however deep a bay is there.
  const beside = apart(wide, x, y);
  let sea = Math.min(plain + waves, beside - 14 + waves * 0.4);
  const stay = (by: number) => { const k = Math.max(0, SOFT_BAY - Math.abs(sea - by)) / SOFT_BAY; sea = Math.max(sea, by) + k * k * SOFT_BAY / 4; };
  stay(BRINK + Math.max(0, 9 + waves * 0.9) * clamp((beside - 14) / 40) - rim(Math.min(x, map.w - x), Math.min(y, map.h - y), beside));
  for (const o of world.isles ?? []) if (Math.hypot(x - o.cx, y - o.cy) < o.radius * COAST_WOBBLE + STRAIT + SOFT_BAY) stay(STRAIT - oldCoastAt(o, x - o.cx, y - o.cy) * o.radius);
  for (const [a, b, r] of keep) { const near = r - Math.hypot(x - a, y - b); if (near > -SOFT_BAY) stay(near); }
  return Math.min(old, sea / world.radius);
}

// Tiles from two sides of the map that meet, round the corner between them rather than into it.
const rim = (x: number, y: number, beside: number): number => { const c = CORNER * clamp((beside - 14) / 60); return x < c && y < c ? c - Math.hypot(c - x, c - y) : Math.min(x, y); }; // less so beside the airport
// Tiles from that land; 0 on it.
const apart = (r: Wider, x: number, y: number): number => Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h));

function oldCoastAt(world: Isle, dx: number, dy: number): number {
  const wobble = (smooth(world.seed + 9, dx / 22, dy / 22) - 0.5) * 0.42 + (smooth(world.seed + 10, dx / 7, dy / 7) - 0.5) * 0.12;
  return Math.hypot(dx, dy) / world.radius - 1 + wobble;
}

// Smooth noise, 0 to 1: random values on whole points, eased in between.
function smooth(salt: number, x: number, y: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const fx = ease(x - x0), fy = ease(y - y0);
  const top = noise(x0, y0, salt) * (1 - fx) + noise(x0 + 1, y0, salt) * fx;
  const bottom = noise(x0, y0 + 1, salt) * (1 - fx) + noise(x0 + 1, y0 + 1, salt) * fx;
  return top * (1 - fy) + bottom * fy;
}

function clamp(n: number): number {
  return Math.min(1, Math.max(0, n));
}
