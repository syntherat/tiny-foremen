// Roads, paths and bridges, drawn as real country tracks.
//
// A way is a chain of tiles. shared/curve.ts turns it into a smooth line, and
// along that line we stamp soft, ragged blobs, in layers over all ways at once:
//
//   trampled grass    wide and faint, so the track fades into the meadow
//   packed earth      the track itself
//   worn middle       paler, where everyone walks
//   ruts, stones, grass creeping in
//
// Every way's earth is below every way's middle, so where two meet they melt
// together. No blob knows about tiles, so there's no tile edge to see.
//
// Over water there's a bridge instead: planks laid across the line, so they
// turn with it, on a dark underside, between two rails.
//
// Everything drawn is filed under the tile it belongs to, because the
// groundwork lays a new way tile by tile.

import * as Phaser from 'phaser';
import { smoothNoise, smoothWay, STEPS, wander } from '../shared/curve.ts';
import { noise } from '../shared/noise.ts';
import { iso, lighten, shade, TILE_H, TILE_W } from './iso.ts';
import { PALETTES } from './palette.ts';
import type { Biome } from '../shared/terrain.ts';
import type { Point, Way } from '../shared/town.ts';

export { smoothWay };
export type Drawn = Phaser.GameObjects.Image | Phaser.GameObjects.Graphics;

// ---------- looks ----------

// The earth each kind of land is trodden down to.
type Earth = { packed: number; worn: number; rut: number; stone: number };
const EARTH: Record<Biome, Earth> = {
  meadow: { packed: 0xa88c5f, worn: 0xc4aa7c, rut: 0x8b714a, stone: 0xb9b4a6 },
  autumn: { packed: 0x93714a, worn: 0xb08e63, rut: 0x755838, stone: 0xb0a797 },
  boreal: { packed: 0x75624c, worn: 0x8f7b62, rut: 0x5b4b3a, stone: 0xa3a6a6 },
  desert: { packed: 0xbd9560, worn: 0xd0ac77, rut: 0xa27b4b, stone: 0xc9ab84 },
  tropics: { packed: 0xcdb27c, worn: 0xe2cb99, rut: 0xb09561, stone: 0xc2bca6 },
  blossom: { packed: 0xb39b79, worn: 0xcdb898, rut: 0x967e5f, stone: 0xc4bfba },
};

// Sizes in tiles. `earth`: half the track's width.
type Look = { earth: number; edge: number; worn: number; step: number };
const ROAD: Look = { earth: 0.76, edge: 1.1, worn: 0.56, step: 0.5 };
const PATH: Look = { earth: 0.42, edge: 0.7, worn: 0.28, step: 0.36 };
const STREAK = 1.6; // how long one stretch of rut or worn middle is
const RUT_AT = 0.33; // how far each wheel runs from the middle

// How high each layer lies, above flatDepth. All of it under 0.4.
const LAYER = { edge: 0.02, packed: 0.06, worn: 0.1, rut: 0.14, stone: 0.18, tuft: 0.2, under: 0.24, plank: 0.28 };

const DECK = { road: 0.68, path: 0.46 }; // half a bridge's width
const ONTO_BANK = 0.5; // how far the deck reaches past the water's tiles
const LIFT = 3; // pixels from the ground (or water) to the deck
const PLANK = 0.24; // tiles from one plank to the next
const RAIL_UP = 8; // pixels from the deck to the handrail
const WOOD = { top: 0xb08a5c, side: 0x6f5135, rail: 0xa17c50, post: 0x8a673f, dark: 0x241a12 };

let biome: Biome = 'meadow';

// ---------- the curves ----------

type Spot = Point & { dx: number; dy: number }; // a place on a curve, and the direction there (length 1)
type Track = { way: Way; look: Look; deck: number; isRoad: boolean; curve: Point[]; joins: boolean; bridges: [number, number][] };

export function drawWays(
  scene: Phaser.Scene, ways: { roads: Way[]; paths: Way[] }, isBridge: (x: number, y: number) => boolean, flatDepth: number,
): Map<string, Drawn[]> {
  const drawn = new Map<string, Drawn[]>();
  const tracks = tracksOf(ways, isBridge);
  for (const { way } of tracks) for (const p of way.points) drawn.set(keyOf(p), []);

  const pen = new Pen(scene, drawn, flatDepth);
  tracks.forEach((track) => {
    stampEarth(pen, track, isBridge);
    if (track.bridges.length === 0) return;
    const openings = tracks.filter((t) => t !== track).flatMap(ends);
    for (const [from, to] of track.bridges) drawBridge(pen, track, from, to, openings, isBridge);
  });
  return drawn;
}

function tracksOf(ways: { roads: Way[]; paths: Way[] }, isBridge: (x: number, y: number) => boolean): Track[] {
  const all = [...ways.roads.map((way) => ({ way, isRoad: true })), ...ways.paths.map((way) => ({ way, isRoad: false }))]
    .filter(({ way }) => way.points.length > 0);
  const tracks: Track[] = all.map(({ way, isRoad }) => {
    // Loose on land, but straight over bridges, and the ends stay where they are.
    const last = way.points.length - 1;
    const bridges = bridgesOf(way, isBridge);
    const keep = (i: number) => {
      const t = i / STEPS;
      return ease(Math.min(t, last - t, ...bridges.map(([from, to]) => Math.max(from - t, t - to) - 0.5)) / 2);
    };
    return {
      way, isRoad, bridges, joins: false, curve: wander(smoothWay(way.points), keep),
      look: isRoad ? ROAD : PATH, deck: isRoad ? DECK.road : DECK.path,
    };
  });

  // A way ends in the middle of a tile of an older one, but the older one's
  // curve may pass beside that. So its last stretch bends to meet it.
  const owners = new Map<string, Track>(); // the first way over each tile
  for (const track of tracks) for (const p of track.way.points) if (!owners.has(keyOf(p))) owners.set(keyOf(p), track);
  for (const track of tracks) {
    const end = track.curve.at(-1)!, older = owners.get(keyOf(track.way.points.at(-1)!))!;
    if (older === track || track.way.points.length < 2) continue;
    track.joins = true;
    const to = older.curve.reduce((best, p) => (apart(p, end) < apart(best, end) ? p : best));
    const dx = to.x - end.x, dy = to.y - end.y, reach = Math.min(3 * STEPS, track.curve.length - 1);
    track.curve = track.curve.map((p, i) => {
      const share = ease(1 - (track.curve.length - 1 - i) / reach);
      return { x: p.x + dx * share, y: p.y + dy * share };
    });
  }
  return tracks;
}

// The place `t` tiles along the chain; before its start or past its end, straight on.
function spotAt(curve: Point[], t: number): Spot {
  const last = curve.length - 1;
  if (last === 0) return { ...curve[0]!, dx: 0, dy: 1 }; // one tile: its door is behind it
  const i = t * STEPS, n = Math.min(last - 1, Math.max(0, Math.floor(i)));
  const a = curve[n]!, b = curve[n + 1]!;
  // The direction comes from a little further apart, so it changes smoothly.
  const from = curve[Math.max(0, n - 1)]!, to = curve[Math.min(last, n + 2)]!;
  const long = apart(from, to) || 1;
  return { x: a.x + (b.x - a.x) * (i - n), y: a.y + (b.y - a.y) * (i - n), dx: (to.x - from.x) / long, dy: (to.y - from.y) / long };
}

// Walks along the curve from t = `from` to `to`, calling `visit` every `gap` tiles of real distance.
function along(curve: Point[], from: number, to: number, gap: number, visit: (t: number, spot: Spot) => void): void {
  const tiny = 1 / (STEPS * 4);
  let walked = gap / 2, last = spotAt(curve, from);
  for (let t = from; t <= to; t += tiny) {
    const spot = spotAt(curve, t);
    walked += apart(spot, last);
    last = spot;
    if (walked < gap) continue;
    walked -= gap;
    visit(t, spot);
  }
}

// To the side of a spot: `off` tiles to the right of where it's heading.
const beside = (s: Spot, off: number): Point => ({ x: s.x - s.dy * off, y: s.y + s.dx * off });

// ---------- earth ----------

// Makes images and files them under their tile.
class Pen {
  readonly scene: Phaser.Scene;
  readonly flat: number;
  private drawn: Map<string, Drawn[]>;

  constructor(scene: Phaser.Scene, drawn: Map<string, Drawn[]>, flatDepth: number) {
    this.scene = scene;
    this.drawn = drawn;
    this.flat = flatDepth;
  }

  file(tile: Point, object: Drawn): void {
    this.drawn.get(keyOf(tile))!.push(object);
  }

  // `wide`: how many pixels across. Every stamp is one of a few pictures, flipped or not.
  stamp(tile: Point, at: Point, name: string, wide: number, layer: number, tint: number, alpha = 1): Phaser.GameObjects.Image {
    const p = iso(at.x, at.y), count = STAMPS[name]!.count;
    const pick = Math.floor(luck(at, 1) * count * 2);
    const image = this.scene.add.image(p.x, p.y, ATLAS, `${name}${pick % count}`);
    image.setScale(wide / STAMPS[name]!.w).setFlipX(pick >= count).setDepth(this.flat + layer).setTint(tint).setAlpha(alpha);
    this.file(tile, image);
    return image;
  }

  // A long picture laid along the curve: STREAK tiles long, `wide` tiles wide.
  streak(tile: Point, at: Point, towards: Spot, name: string, wide: number, layer: number, tint: number, alpha: number): void {
    const run = iso(towards.dx, towards.dy), long = Math.hypot(run.x, run.y); // pixels per tile that way
    // A line of one width on the ground looks thinner the more it runs across the screen.
    const thick = wide * ((TILE_W * TILE_H) / 2 / long);
    const { w, h } = STAMPS[name]!;
    this.stamp(tile, at, name, 1, layer, tint, alpha)
      .setRotation(Math.atan2(run.y, run.x)).setScale((STREAK * long) / w, thick / h);
  }

  graphics(tile: Point, depth: number): Phaser.GameObjects.Graphics {
    const g = this.scene.add.graphics().setDepth(depth);
    this.file(tile, g);
    return g;
  }
}

function stampEarth(pen: Pen, track: Track, isBridge: (x: number, y: number) => boolean): void {
  const { way, look, curve, isRoad, bridges } = track;
  const last = way.points.length - 1;
  const { grass } = PALETTES[biome], earth = EARTH[biome];
  const trampled = blend(grass, earth.packed, 0.38);
  const tileAt = (t: number) => way.points[Math.min(last, Math.max(0, Math.round(t)))]!;
  const wetAt = (t: number) => bridges.some(([from, to]) => t > from - 0.5 && t < to + 0.5);

  // How wide the track is here, as a share of its usual width: a little more
  // or less all the way, wider at a doorstep and where it joins another way,
  // narrower by a bridge, so no earth lies on the water beside it.
  const widthAt = (t: number, s: Spot) => {
    const usual = 0.88 + smoothNoise(s.x / 2.1, s.y / 2.1, 310) * 0.28;
    const nearEnd = Math.max(ease(1 - t / 1.4), track.joins ? ease(1 - (last - t) / 1.2) * 0.8 : 0);
    const nearWater = wetAt(t - 0.8) || wetAt(t + 0.8) || [-0.9, 0.9].some((off) => {
      const p = beside(s, off);
      return isBridge(Math.floor(p.x), Math.floor(p.y)); // a bridge next to it, or (if isBridge tells) any water
    });
    return usual * (1 + nearEnd * (isRoad ? 0.2 : 0.45)) * (nearWater ? 0.78 : 1);
  };
  // Where few people walk, a path nearly grows over.
  const trodden = (s: Spot) => (isRoad ? 1 : 0.5 + 0.5 * ease((smoothNoise(s.x / 3, s.y / 3, 311) - 0.25) / 0.3));
  const visit = (gap: number, draw: (t: number, s: Spot, tile: Point) => void) =>
    along(curve, 0, last, gap, (t, s) => { if (!wetAt(t)) draw(t, s, tileAt(t)); });
  const across = (radius: number) => radius * 2 * BLOB_SPREAD * TILE_W * Math.SQRT1_2; // a circle of this many tiles, in pixels

  // A one-tile way has no length to walk along: just a trodden patch.
  if (last === 0 && !wetAt(0)) pen.stamp(tileAt(0), curve[0]!, 'blob', across(look.earth * 1.2), LAYER.packed, earth.packed);

  visit(look.edge * 0.8, (t, s, tile) => {
    pen.stamp(tile, nudge(s, 0.2, 2), 'blob', across(look.edge * widthAt(t, s)), LAYER.edge, trampled, 0.55);
  });
  visit(look.step, (t, s, tile) => {
    const trod = trodden(s);
    const tint = shade(earth.packed, 0.95 + luck(s, 3) * 0.1);
    pen.stamp(tile, nudge(s, 0.06, 4), 'blob', across(look.earth * widthAt(t, s) * (0.75 + 0.25 * trod)), LAYER.packed, tint, 0.45 + 0.55 * trod);
  });
  // The worn middle and the ruts are streaks that follow the curve. They're
  // longer than the gap between them, so they run into each other.
  visit(STREAK * 0.5, (t, s, tile) => {
    pen.streak(tile, s, s, 'wear', look.worn * 2.4 * widthAt(t, s), LAYER.worn, earth.worn, 0.7 * trodden(s));
  });
  if (isRoad) {
    visit(STREAK * 0.6, (t, s, tile) => {
      if (t > last - 0.6 && track.joins) return; // no ruts across the other way's
      for (const side of [-1, 1]) {
        const at = beside(s, side * (RUT_AT + (luck(s, 6) - 0.5) * 0.06));
        pen.streak(tile, at, s, 'rut', 0.2, LAYER.rut, earth.rut, 0.25 + 0.35 * luck(at, 7));
      }
    });
  }

  // Stones, and grass along the edges: here and there, never evenly.
  visit(isRoad ? 0.7 : 1.1, (t, s, tile) => {
    const kind = luck(s, 8);
    const off = (luck(s, 9) - 0.5) * 1.5 * look.earth;
    if (kind < 0.3) pen.stamp(tile, beside(s, off), 'pebbles', 11, LAYER.stone, earth.stone, 0.9);
    else if (kind < 0.55 && isRoad) pen.stamp(tile, beside(s, off), 'stone', 5 + luck(s, 10) * 4, LAYER.stone, shade(earth.stone, 0.9 + luck(s, 11) * 0.15));
  });
  visit(isRoad ? 0.85 : 0.6, (t, s, tile) => {
    if (luck(s, 12) > 0.75) return;
    const side = luck(s, 13) < 0.5 ? -1 : 1;
    const at = beside(s, side * look.earth * widthAt(t, s) * (0.85 + luck(s, 14) * 0.35));
    pen.stamp(tile, at, 'tuft', 6 + luck(s, 15) * 4, LAYER.tuft, shade(grass, 0.85 + luck(s, 16) * 0.3));
  });
}

// ---------- bridges ----------

// Runs of bridge tiles along the way: [first, last]. A bridge doesn't come down
// for a spit of land up to three tiles long: it goes on over it.
function bridgesOf(way: Way, isBridge: (x: number, y: number) => boolean): [number, number][] {
  const runs: [number, number][] = [];
  way.points.forEach((p, i) => {
    if (!isBridge(p.x, p.y)) return;
    const run = runs.at(-1);
    if (run && run[1] >= i - 4) run[1] = i;
    else runs.push([i, i]);
  });
  return runs;
}

// The last stretch of a way that joins another: rails there would bar the way.
function ends(track: Track): Point[] {
  return track.joins ? track.curve.slice(-2 * STEPS) : [];
}

function drawBridge(pen: Pen, track: Track, first: number, last: number, openings: Point[], isBridge: (x: number, y: number) => boolean): void {
  const { way, curve, deck, joins } = track;
  const end = way.points.length - 1;
  const meets = joins && last === end; // it runs into another bridge, whose deck is there already
  const from = first - ONTO_BANK - 0.5, to = meets ? end - deck : last + 0.5 + (last === end ? 0 : ONTO_BANK);
  const tileAt = (t: number) => way.points[Math.min(last, Math.max(first, Math.round(t)))]!;
  // The deck rises from the bank in half a tile.
  const liftAt = (t: number) => LIFT * Math.min(1, 0.35 + Math.min(t - from, last === end ? 9 : to - t) * 1.2);
  const deckPoint = (t: number, off: number, up = 0): Point => {
    const at = beside(spotAt(curve, t), off), p = iso(at.x, at.y);
    return { x: p.x, y: p.y - liftAt(t) - up };
  };

  for (let i = first; i <= last; i++) {
    const a = i === first ? from : i - 0.5, b = i === last ? to : i + 0.5;
    if (b <= a) continue;
    const tile = way.points[i]!, middle = spotAt(curve, i);
    const nearSide = middle.dx - middle.dy >= 0 ? 1 : -1; // which side is nearer to the viewer
    const times = Array.from({ length: 7 }, (_, n) => a + ((b - a) * n) / 6);

    // Underneath: a shadow on the water, piles going down into it, and the beams.
    const under = pen.graphics(tile, pen.flat + LAYER.under);
    const shadow = (off: number, down: number) => times.map((t) => { const p = deckPoint(t, off); return { x: p.x + 2, y: p.y + liftAt(t) + down }; });
    fill(under.fillStyle(WOOD.dark, 0.28), [...shadow(-deck, 3), ...shadow(deck, 3).reverse()]);
    for (const side of [-nearSide, nearSide]) {
      const top = deckPoint(i, side * deck * 0.92);
      if (isBridge(tile.x, tile.y)) under.fillStyle(0xe8f6fa, 0.35).fillEllipse(top.x, top.y + LIFT + 5, 7, 3);
      under.fillStyle(shade(WOOD.side, 0.8)).fillRect(top.x - 1.3, top.y, 2.6, LIFT + 5);
    }
    const beam = (down: number) => [-1, 1].flatMap((side) => times.map((t) => { const p = deckPoint(t, side * (deck - 0.04)); return { x: p.x, y: p.y + down }; }));
    const [top, low] = [beam(0), beam(3)];
    for (const n of [0, times.length]) {
      fill(under.fillStyle(shade(WOOD.side, 0.75)), [...top.slice(n, n + times.length), ...low.slice(n, n + times.length).reverse()]);
    }

    const planks = Math.max(1, Math.round(lengthOf(curve, a, b) / PLANK));
    for (let n = 0; n < planks; n++) {
      const start = a + ((b - a) * n) / planks, stop = a + ((b - a) * (n + 0.88)) / planks;
      const luckAt = spotAt(curve, start);
      // Sawn by hand: no two quite as long or as brown as the next.
      const left = -deck - luck(luckAt, 21) * 0.07, right = deck + luck(luckAt, 22) * 0.07;
      const color = shade(WOOD.top, 0.86 + luck(luckAt, 23) * 0.24);
      const corners = [deckPoint(start, left), deckPoint(stop, left), deckPoint(stop, right), deckPoint(start, right)];
      const g = pen.graphics(tileAt(i), pen.flat + LAYER.plank + (start - from) * 1e-5);
      fill(g.fillStyle(shade(color, 0.55)), corners.map((p) => ({ x: p.x, y: p.y + 1.6 })));
      fill(g.fillStyle(color), corners);
      const grain = start + (stop - start) * (0.3 + luck(luckAt, 24) * 0.4);
      const g0 = deckPoint(grain, left * 0.85), g1 = deckPoint(grain, right * 0.6);
      g.lineStyle(0.5, shade(color, 0.8), 0.8).lineBetween(g0.x, g0.y, g1.x, g1.y);
    }

    // Rails: the far one behind whoever crosses, the near one in front, also
    // while they're on their way to the next tile (a worker's depth is its tile's + 0.5).
    const depth = tile.x + tile.y;
    for (const side of [-nearSide, nearSide]) {
      const off = side * (deck - 0.05);
      const isOpen = (t: number) => {
        const p = beside(spotAt(curve, t), off);
        return openings.some((o) => apart(o, p) < deck * 0.8);
      };
      const g = pen.graphics(tile, side === nearSide ? depth + 1.55 : depth - 0.6);
      for (const [up, thick] of [[RAIL_UP * 0.5, 1.1], [RAIL_UP, 1.7]] as const) {
        for (let n = 1; n < times.length; n++) {
          if (isOpen(times[n - 1]!) || isOpen(times[n]!)) continue;
          const p = deckPoint(times[n - 1]!, off, up), q = deckPoint(times[n]!, off, up);
          g.lineStyle(thick, shade(WOOD.rail, 0.62)).lineBetween(p.x, p.y + 0.8, q.x, q.y + 0.8);
          g.lineStyle(thick * 0.7, WOOD.rail).lineBetween(p.x, p.y, q.x, q.y);
        }
      }
      // A post in every tile, and stouter ones where the bridge begins and ends.
      const posts = [{ t: i, stout: false }];
      if (i === first) posts.push({ t: a + 0.06, stout: true });
      if (i === last && !meets) posts.push({ t: b - 0.06, stout: true });
      for (const { t, stout } of posts) {
        if (isOpen(t)) continue;
        const foot = deckPoint(t, off), w = stout ? 3.2 : 2.2, h = RAIL_UP + (stout ? 3 : 1.2);
        g.fillStyle(WOOD.post).fillRect(foot.x - w / 2, foot.y - h, w / 2, h);
        g.fillStyle(shade(WOOD.post, 0.72)).fillRect(foot.x, foot.y - h, w / 2, h);
        g.fillStyle(lighten(WOOD.post, 0.3)).fillEllipse(foot.x, foot.y - h, w, w / 2);
      }
    }
  }
}

// Phaser asks for its own kind of point, but only reads x and y.
function fill(g: Phaser.GameObjects.Graphics, outline: Point[]): void {
  g.fillPoints(outline as Phaser.Math.Vector2[], true);
}

// The length of the curve between two places on it, in tiles.
function lengthOf(curve: Point[], a: number, b: number): number {
  let sum = 0;
  for (let n = 0; n < 6; n++) sum += apart(spotAt(curve, a + ((b - a) * n) / 6), spotAt(curve, a + ((b - a) * (n + 1)) / 6));
  return sum;
}

// ---------- the pictures ----------

// All stamps are in one texture, so thousands of them are drawn in one go. They're
// pale and take their colour from a tint, so one texture does for every biome.
// About 3 pixels of picture to one of the world: sharp when zoomed in.
const ATLAS = 'ways';
const ATLAS_SIZE = 512; // a power of two: only those get smaller copies for zooming out
const BLOB_SPREAD = 1.3; // a blob's ragged edge lies inside its picture; this makes up for it

const STAMPS: Record<string, { count: number; y: number; w: number; h: number; paint: (ctx: CanvasRenderingContext2D, w: number, h: number, salt: number) => void }> = {
  blob: { count: 6, y: 0, w: 160, h: 80, paint: paintBlob }, // squashed 2:1, like everything lying on the ground
  wear: { count: 3, y: 280, w: 128, h: 64, paint: (ctx, w, h, salt) => paintStreak(ctx, w, h, salt, 0.95) },
  rut: { count: 3, y: 166, w: 128, h: 20, paint: (ctx, w, h, salt) => paintStreak(ctx, w, h, salt, 0.55) },
  stone: { count: 4, y: 192, w: 32, h: 22, paint: paintStone },
  pebbles: { count: 4, y: 220, w: 40, h: 22, paint: paintPebbles },
  tuft: { count: 4, y: 248, w: 32, h: 26, paint: paintTuft },
};

export function prepareWays(scene: Phaser.Scene, of: Biome): void {
  biome = of;
  if (scene.textures.exists(ATLAS)) return; // the pictures are the same for every town
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ATLAS_SIZE;
  const ctx = canvas.getContext('2d')!;
  const frames: { name: string; x: number; y: number; w: number; h: number }[] = [];
  for (const [name, { count, y, w, h, paint }] of Object.entries(STAMPS)) {
    const perRow = Math.floor(ATLAS_SIZE / (w + 4));
    for (let i = 0; i < count; i++) {
      const at = { x: (i % perRow) * (w + 4) + 2, y: y + Math.floor(i / perRow) * (h + 3) + 2 };
      ctx.save();
      ctx.translate(at.x, at.y);
      paint(ctx, w, h, 400 + i * 7);
      ctx.restore();
      frames.push({ name: `${name}${i}`, ...at, w, h });
    }
  }
  const texture = scene.textures.addCanvas(ATLAS, canvas)!;
  for (const f of frames) texture.add(f.name, 0, f.x, f.y, f.w, f.h);
}

// A patch of trodden earth: solid in the middle, crumbling at the edge, with
// grit and little hollows in it.
function paintBlob(ctx: CanvasRenderingContext2D, w: number, h: number, salt: number): void {
  const image = new ImageData(w, h);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const u = (x + 0.5) / (w / 2) - 1, v = (y + 0.5) / (h / 2) - 1; // -1 to 1
      const rough = smoothNoise(u * 2.2, v * 2.2, salt) * 0.55 + smoothNoise(u * 6, v * 6, salt + 1) * 0.3 + smoothNoise(u * 17, v * 17, salt + 2) * 0.15;
      const alpha = ease((1 - Math.hypot(u, v) - rough * 0.44) / 0.15);
      const mottle = smoothNoise(u * 5, v * 5, salt + 3) - 0.5, grit = noise(x, y, salt + 4);
      const light = 238 + mottle * 22 + (grit - 0.5) * 12 - (grit > 0.985 ? 38 : 0) + (grit < 0.012 ? 24 : 0);
      image.data[i] = image.data[i + 1] = image.data[i + 2] = Math.min(255, light);
      image.data[i + 3] = alpha * 255;
    }
  }
  // Not putImageData: that ignores the translation.
  ctx.drawImage(canvasOf(image), 0, 0);
}

// A long streak, broken here and there, fading at both ends. `soft`: how
// gently its sides fade. A rut is fairly sharp; where everyone walks isn't.
function paintStreak(ctx: CanvasRenderingContext2D, w: number, h: number, salt: number, soft: number): void {
  const image = new ImageData(w, h);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const u = (x + 0.5) / (w / 2) - 1, v = (y + 0.5) / (h / 2) - 1; // -1 to 1
      const bend = (smoothNoise(u * 3, 0, salt) - 0.5) * 0.5;
      const broken = smoothNoise(u * 5, v * 2, salt + 1) * 0.45 + smoothNoise(u * 14, v * 5, salt + 2) * 0.3;
      const alpha = ease((1 - Math.abs(v - bend) - broken * 0.7) / soft) * ease((1 - Math.abs(u)) / 0.5);
      image.data[i] = image.data[i + 1] = image.data[i + 2] = 238 + (smoothNoise(u * 9, v * 4, salt + 3) - 0.5) * 24 + (noise(x, y, salt + 4) - 0.5) * 10;
      image.data[i + 3] = alpha * 255;
    }
  }
  ctx.drawImage(canvasOf(image), 0, 0);
}

// A flat stone trodden into the ground: a dark rim of earth, a pale top.
function paintStone(ctx: CanvasRenderingContext2D, w: number, h: number, salt: number): void {
  const outline = (grow: number, down: number) => {
    ctx.beginPath();
    for (let n = 0; n < 8; n++) {
      const angle = (n / 8) * Math.PI * 2, r = (0.78 + noise(n, salt, 420) * 0.22) * grow;
      ctx.lineTo(w / 2 + Math.cos(angle) * (w / 2 - 3) * r, h / 2 + down + Math.sin(angle) * (h / 2 - 4) * r);
    }
    ctx.closePath();
    ctx.fill();
  };
  ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(60, 46, 32, 0.45)';
  outline(1.12, 1.5);
  ctx.fillStyle = '#b5b0a8';
  outline(1, 0.6);
  ctx.fillStyle = '#f2f0ec';
  outline(0.86, -0.6);
}

function paintPebbles(ctx: CanvasRenderingContext2D, w: number, h: number, salt: number): void {
  for (let n = 0; n < 6; n++) {
    const x = 5 + noise(n, 0, salt) * (w - 10), y = 4 + noise(n, 1, salt) * (h - 8), r = 1.4 + noise(n, 2, salt) * 2;
    const dot = (color: string, down: number, grow: number) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y + down, r * 1.35 * grow, r * grow, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    dot('rgba(60, 46, 32, 0.45)', 0.9, 1.1);
    dot(n % 2 ? '#e9e6e0' : '#cfcac2', 0, 1);
  }
}

// A few blades of grass, dark at the foot.
function paintTuft(ctx: CanvasRenderingContext2D, w: number, h: number, salt: number): void {
  ctx.lineCap = 'round';
  for (let n = 0; n < 9; n++) {
    const foot = w / 2 + (n - 4) * 1.9, lean = (n - 4) * 1.5 + (noise(n, 0, salt) - 0.5) * 5, tall = h * (0.4 + noise(n, 1, salt) * 0.45);
    ctx.strokeStyle = ['#c4c8bc', '#e6eadc', '#ffffff'][n % 3]!;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(foot, h - 3);
    ctx.quadraticCurveTo(foot, h - 3 - tall * 0.6, foot + lean, h - 3 - tall);
    ctx.stroke();
  }
}

function canvasOf(image: ImageData): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext('2d')!.putImageData(image, 0, 0);
  return canvas;
}

// ---------- small helpers ----------

const keyOf = (p: Point) => `${p.x},${p.y}`;
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// A number from 0 to 1 that only depends on the place, so a track looks the same on every load.
const luck = (p: Point, salt: number) => noise(Math.round(p.x * 16), Math.round(p.y * 16), 320 + salt);
const nudge = (s: Point, by: number, salt: number): Point =>
  ({ x: s.x + (luck(s, salt) - 0.5) * 2 * by, y: s.y + (luck(s, salt + 40) - 0.5) * 2 * by });

function ease(n: number): number {
  const t = Math.min(1, Math.max(0, n));
  return t * t * (3 - 2 * t);
}

// From one colour to another: 0 = a, 1 = b.
function blend(a: number, b: number, amount: number): number {
  const part = (shift: number) => Math.round(((a >> shift) & 0xff) * (1 - amount) + ((b >> shift) & 0xff) * amount) << shift;
  return part(16) | part(8) | part(0);
}
