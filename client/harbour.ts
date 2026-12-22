// Draws the harbour (shared/harbour.ts): stone quays and finger piers standing
// out of the water, and the warehouses, container yards and sheds behind them.
//
//   quay and fingers   dressed stone paving, flat (workers walk on it), with a
//                      stone wall dropping into the water on every side you see,
//                      a dark band at the waterline; bollards along the edges,
//                      a lamp at each pier's end that glows at night
//   frontage           4 by 4 blocks drawn as docks structures (client/structures.ts):
//                      a warehouse with a steam crane, a container yard with a
//                      gantry crane, or a transit shed; their cranes work hard
//                      while ships unload
//
// The paving lies just under the roads and tracks, so the main pier (the gate
// road) and the road in are drawn over it as they always are.

import * as Phaser from 'phaser';
import { depthOf, iso, shade } from './iso.ts';
import { drawStructure, type StructureView } from './structures.ts';
import { drawModernDock } from './modernStructures.ts';
import type { Dir } from '../shared/masterPlan.ts';
import { harboursOf, harbourTile, pavedOf, type Harbour } from '../shared/harbour.ts';
import type { DockKind, HarbourSize } from '../shared/harbourDesign.ts';
import { noise } from '../shared/noise.ts';
import type { Biome, Terrain } from '../shared/terrain.ts';
import type { Point, TownMap } from '../shared/town.ts';
import { CELL } from '../shared/masterPlan.ts';

const WALL = 9; // pixels of quay wall above the water
export const STONE: Record<Biome, number> = {
  meadow: 0xb9b2a2, autumn: 0xb8a890, boreal: 0xa9b0b8, desert: 0xd0ad78, tropics: 0xc2bba4, blossom: 0xc3bcba,
};
const LAMP = 0xffd27a;
export const GLOW_DEPTH = 999_997.15; // over the night shade, as in structures.ts

const DOCK_LABEL: Record<DockKind, string> = {
  warehouse: 'warehouse and steam crane', containers: 'container yard', shed: 'transit shed', timber: 'timber yard', tanks: 'tank yard',
};
const HARBOUR_LABEL: Record<HarbourSize, string> = {
  jetty: 'a small jetty', small: 'a small harbour', medium: 'a harbour', large: 'a big harbour', massive: 'a great port',
};

export type HarbourView = {
  harbour: Harbour;
  objects: Phaser.GameObjects.GameObject[]; // to destroy on redraw (the still parts go in the far view's picture)
  live: Phaser.GameObjects.GameObject[]; //    lamps and moving cranes
  frontage: StructureView[]; //                 to update every frame, and set busy
  update(time: number, night: number): void;
  describe(tile: Point): string | null;
  paved: Set<string>; // its tiles ("x,y"), to tell what an upgrade adds
  // Show it `progress` 0..1 built by the crew (a modern town's, client/townScene.ts). `before`: the tiles
  // it had already (empty for a new harbour; an upgrade's old `paved`): those stand from the start. True once finished.
  build(progress: number, before?: Set<string>): boolean;
  // Where the crew works at this progress, and at what.
  crewJob(progress: number, before?: Set<string>): { x: number; y: number; task: 'lay' | 'build' } | null;
};

const LAID_BY = 0.5; //  share of the build when the last stone is laid; then the warehouses go up
const FITTED_AT = 0.9; // bollards, lamps and breakwater boulders go on

// Every harbour of the town, in the order of harboursOf().
// `before`: what the first harbour had before an upgrade the crew is building now (its old `paved`).
export function drawHarbours(scene: Phaser.Scene, map: TownMap, terrain: Terrain, flatDepth: number, before?: Set<string>): HarbourView[] {
  return harboursOf(map).map((h, port) => drawHarbour(scene, h, terrain, flatDepth, !!map.world.modern, port === 0 ? before : undefined, port === 0 ? map : undefined));
}

export function drawHarbour(
  scene: Phaser.Scene, h: Harbour, terrain: Terrain, flatDepth: number, modern: boolean, before?: Set<string>, map?: TownMap,
): HarbourView {
  const stone = shade(STONE[terrain.biome], h.design.tone);
  const objects: Phaser.GameObjects.GameObject[] = [];
  const live: Phaser.GameObjects.GameObject[] = [];
  const key = (p: Point) => `${p.x},${p.y}`;
  const paved = new Set<string>();

  // Everything paved: the quay, the fingers, and under the frontage and the road in.
  // (A modern town's main pier is stone too, not a road over the water.)
  const stoneTiles = pavedOf(h, modern);
  for (const k of stoneTiles) {
    const [x, y] = k.split(',').map(Number) as [number, number];
    if (!terrain.isHill(x, y)) paved.add(k);
  }
  // A modern town's road in has no road piece on a cell whose middle is paved, or on water (a bridge's):
  // its own land tiles there are paved, so the stone runs up to the street or the bridge.
  if (modern && map) {
    const road = map.roads.find((w) => w.points.some((p) => p.x === h.gate.x && p.y === h.gate.y));
    for (const p of road?.points ?? []) {
      const mx = Math.floor(p.x / CELL) * CELL + Math.floor(CELL / 2), my = Math.floor(p.y / CELL) * CELL + Math.floor(CELL / 2);
      if ((stoneTiles.has(`${mx},${my}`) || terrain.isWater(mx, my)) && !terrain.isWater(p.x, p.y) && !terrain.isHill(p.x, p.y)) paved.add(key(p));
    }
  }

  // The finger piers of some are timber.
  const timber = new Set<string>();
  if (h.design.wood) for (const { j, length } of h.piers.slice(1)) for (let k = 2; k <= length; k++) timber.add(key(harbourTile(h, k, j)));

  // The paving, just under the roads, in pieces laid one after another by the crew: from the
  // landing out, nearest first. Each piece has its paving and its walls.
  // What it had before an upgrade is one piece, already there.
  const order = [...paved].filter((k) => !before?.has(k)).sort((a, b) => fromLanding(h, a) - fromLanding(h, b) || (a < b ? -1 : 1));
  const rank = new Map(order.map((k, i) => [k, i]));
  const idOf = (k: string) => (rank.has(k) ? String(Math.floor((rank.get(k)! * PIECES) / Math.max(1, order.length))) : OLD);
  const pieces = new Map<string, { top: Phaser.GameObjects.Graphics; walls: Phaser.GameObjects.Graphics }>();
  const pieceOf = (k: string) => {
    const id = idOf(k);
    if (!pieces.has(id)) {
      const piece = { top: scene.add.graphics().setDepth(flatDepth - 0.05), walls: scene.add.graphics().setDepth(flatDepth - 0.04) };
      objects.push(piece.top, piece.walls);
      pieces.set(id, piece);
    }
    return pieces.get(id)!;
  };
  for (const k of paved) {
    const [x, y] = k.split(',').map(Number) as [number, number];
    const top = pieceOf(k).top;
    const shadeBy = 0.9 + noise(x, y, 61) * 0.12;
    if (timber.has(k)) {
      planks(top, h, x, y);
      continue;
    }
    top.fillStyle(shade(stone, shadeBy)).fillPoints(diamond(x, y, 0), true);
    top.lineStyle(1, shade(stone, 0.72), 0.7).strokePoints(diamond(x, y, 0), true);
  }

  // The walls: on each paved tile's sides that face you (+x, +y) with water below.
  const wet = (x: number, y: number) => terrain.isWater(x, y) && !paved.has(`${x},${y}`) && !h.pier.some((p) => p.x === x && p.y === y);
  for (const k of paved) {
    const [x, y] = k.split(',').map(Number) as [number, number];
    const walls = pieceOf(k).walls;
    if (!terrain.isWater(x, y)) continue; // on land, no wall
    if (timber.has(k)) {
      piles(walls, wet, x, y);
      continue;
    }
    if (wet(x + 1, y)) face(walls, iso(x + 1, y), iso(x + 1, y + 1), shade(stone, 0.78));
    if (wet(x, y + 1)) face(walls, iso(x, y + 1), iso(x + 1, y + 1), shade(stone, 0.66));
  }

  // Bollards along the fingers' edges, a lamp at each pier's end. Each knows the pier it stands on
  // (`on`, a tile of it), so an upgrade's new ones wait for their pier to be laid.
  const laidSoFar = objects.length;
  const onPier = (from: number, j: number, k: number) => { for (const o of objects.slice(from)) if (!o.getData('on')) o.setData('on', key(harbourTile(h, k, j))); };
  for (const { j, length } of h.piers) {
    const start = objects.length;
    for (let k = 2; k <= length; k += 2) {
      for (const side of [-0.42, 0.42]) {
        const c = centre(h, k, j + side);
        bollard(scene, objects, c, depthOf(Math.floor(c.tx), Math.floor(c.ty)) + 0.3);
      }
    }
    const end = centre(h, length, j + 0.35);
    lamp(scene, objects, live, end, depthOf(Math.floor(end.tx), Math.floor(end.ty)) + 0.35);
    onPier(start, j, length);
  }

  // The breakwaters: boulders piled along both sides, a beacon at the end.
  for (const { j, length } of h.moles) {
    const start = objects.length;
    for (let k = 1; k <= length + 0.5; k += 0.5) {
      for (const side of [-0.55, 0.55]) boulder(scene, objects, h, k, j + side, stone);
    }
    for (const side of [-0.3, 0, 0.3]) boulder(scene, objects, h, length + 0.75, j + side, stone);
    const at = centre(h, length, j);
    beacon(scene, objects, live, at, depthOf(Math.floor(at.tx), Math.floor(at.ty)) + 0.4, h.out);
    onPier(start, j, length);
  }

  const fittings = objects.slice(laidSoFar); // and the breakwaters' boulders and beacons

  // The frontage, drawn as docks structures.
  // A modern town's: City Kit warehouses, a container crane, sheds and tanks (client/modernStructures.ts), facing the quay.
  const quayward: Dir = h.out.x > 0 ? 'E' : h.out.x < 0 ? 'W' : h.out.y > 0 ? 'S' : 'N';
  const frontage = h.frontage.map(({ dock, ...rect }) => modern && scene.cache.json.exists('kenney/ships/origins')
    ? drawModernDock(scene, rect, dock, quayward)
    : drawStructure(scene, { kind: 'docks', rect, dock }, terrain.biome, flatDepth));
  for (const v of frontage) {
    objects.push(...v.objects);
    live.push(...v.live);
  }

  const inside = (t: Point, r: { x: number; y: number; w: number; h: number }) => t.x >= r.x && t.y >= r.y && t.x < r.x + r.w && t.y < r.y + r.h;
  const tilesOf = new Map<string, string[]>();
  for (const k of order) tilesOf.set(idOf(k), [...(tilesOf.get(idOf(k)) ?? []), k]);
  // What's new in this build: the pieces laid now (not the old one), docks it didn't have.
  const newPieces = (_before?: Set<string>) => [...tilesOf.keys()].sort((a, b) => Number(a) - Number(b));
  const newDocks = (before?: Set<string>) => frontage.filter((v) => !before?.has(`${v.structure.rect.x},${v.structure.rect.y}:dock`));
  const share = (p: number, from: number, to: number) => Math.min(1, Math.max(0, (p - from) / (to - from)));
  return {
    harbour: h, objects, live, frontage, paved: new Set([...paved, ...h.frontage.map((r) => `${r.x},${r.y}:dock`)]),
    build(progress, before) {
      const laying = newPieces(before), docks = newDocks(before);
      laying.forEach((id, i) => {
        const shown = share(progress, (LAID_BY * i) / laying.length, (LAID_BY * (i + 1)) / laying.length);
        const { top, walls } = pieces.get(id)!;
        for (const g of [top, walls]) g.setVisible(shown > 0).setAlpha(shown).setY((1 - shown) * -6);
      });
      docks.forEach((v, i) => v.build(share(progress, LAID_BY + ((FITTED_AT - LAID_BY) * i) / docks.length, LAID_BY + ((FITTED_AT - LAID_BY) * (i + 1)) / docks.length)));
      // Fittings go on at the end; an upgrade's old ones (on a pier it had) stay.
      for (const o of fittings) if (!o.getData('lamp')) (o as Phaser.GameObjects.Graphics).setVisible(progress >= FITTED_AT || !!before?.has(o.getData('on'))); // a lamp's glow is update()'s
      return progress >= 1;
    },
    crewJob(progress, before) {
      const laying = newPieces(before), docks = newDocks(before);
      if (progress < LAID_BY && laying.length > 0) {
        const tiles = tilesOf.get(laying[Math.min(laying.length - 1, Math.floor((progress / LAID_BY) * laying.length))]!)!;
        const [x, y] = tiles[Math.floor(tiles.length / 2)]!.split(',').map(Number) as [number, number];
        return { x, y, task: 'lay' };
      }
      const v = docks[Math.min(docks.length - 1, Math.floor(share(progress, LAID_BY, FITTED_AT) * docks.length))];
      if (v) return { x: v.structure.rect.x, y: v.structure.rect.y + v.structure.rect.h - 1, task: 'build' };
      return null;
    },
    update(time, night) {
      for (const v of frontage) v.update(time, night);
      for (const o of live) if (o.getData('lamp')) (o as Phaser.GameObjects.Graphics).setVisible(night > 0.02).setAlpha(night);
    },
    describe(tile) {
      for (const r of h.frontage) {
        if (inside(tile, r)) return DOCK_LABEL[r.dock];
      }
      if (paved.has(key(tile))) {
        const j = (tile.x - h.landing.x) * h.across.x + (tile.y - h.landing.y) * h.across.y;
        const k = (tile.x - h.landing.x) * h.out.x + (tile.y - h.landing.y) * h.out.y;
        const pier = h.piers.findIndex((p) => p.j === j);
        if (k > 1 && pier > 0) return `pier ${pier + 1} (ships tie up either side)`;
        return k > 1 && h.moles.some((m) => m.j === j) ? 'breakwater' : `quay (${HARBOUR_LABEL[h.design.size]})`;
      }
      return null;
    },
  };
}

// A tile of timber pier: planks across it.
const PIECES = 12; // the paving is laid in this many goes
const OLD = 'old'; // the piece of what was there before an upgrade

// How far a tile ("x,y") is from the landing, along the shore and out to sea.
function fromLanding(h: Harbour, k: string): number {
  const [x, y] = k.split(',').map(Number) as [number, number];
  return Math.abs(x - h.landing.x) + Math.abs(y - h.landing.y);
}

function planks(g: Phaser.GameObjects.Graphics, h: Harbour, x: number, y: number): void {
  const PLANKS = 4, alongX = h.out.x !== 0;
  for (let n = 0; n < PLANKS; n++) {
    const a = n / PLANKS, b = (n + 0.9) / PLANKS;
    const corners = alongX ? [iso(x + a, y), iso(x + b, y), iso(x + b, y + 1), iso(x + a, y + 1)] : [iso(x, y + a), iso(x + 1, y + a), iso(x + 1, y + b), iso(x, y + b)];
    g.fillStyle(shade(0xa9835a, 0.84 + noise(x * 4 + n, y * 4 + n, 62) * 0.26)).fillPoints(corners.map((p) => new Phaser.Math.Vector2(p.x, p.y)), true);
  }
}

// What holds it up, on the sides you see: a beam under the deck, and piles with water between them.
function piles(g: Phaser.GameObjects.Graphics, wet: (x: number, y: number) => boolean, x: number, y: number): void {
  const edge = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const down = (p: { x: number; y: number }, by: number) => new Phaser.Math.Vector2(p.x, p.y + by);
    g.fillStyle(0x10222f, 0.45).fillPoints([down(a, 0), down(b, 0), down(b, WALL), down(a, WALL)], true);
    g.fillStyle(0x6f5135).fillPoints([down(a, 0), down(b, 0), down(b, 2.6), down(a, 2.6)], true);
    for (const t of [0.15, 0.85]) g.fillStyle(0x5d442d).fillRect(a.x + (b.x - a.x) * t - 1.2, a.y + (b.y - a.y) * t, 2.4, WALL + 1);
  };
  if (wet(x + 1, y)) edge(iso(x + 1, y), iso(x + 1, y + 1));
  if (wet(x, y + 1)) edge(iso(x, y + 1), iso(x + 1, y + 1));
}

function boulder(scene: Phaser.Scene, objects: Phaser.GameObjects.GameObject[], h: Harbour, k: number, j: number, stone: number): void {
  const at = centre(h, k, j), luck = (salt: number) => noise(Math.round(at.tx * 8), Math.round(at.ty * 8), salt);
  const g = scene.add.graphics().setPosition(at.x + (luck(63) - 0.5) * 3, at.y + 1).setDepth(depthOf(Math.floor(at.tx), Math.floor(at.ty)) + 0.2);
  const w = 8 + luck(64) * 5, color = shade(stone, 0.6 + luck(65) * 0.25);
  g.fillStyle(shade(color, 0.6)).fillEllipse(0, 2, w, w * 0.62);
  g.fillStyle(color).fillEllipse(0, -0.5, w * 0.92, w * 0.55);
  g.fillStyle(shade(color, 1.25)).fillEllipse(-w * 0.12, -1.6, w * 0.5, w * 0.24);
  objects.push(g);
}

// A little lighthouse: green on one side of the way in, red on the other.
function beacon(
  scene: Phaser.Scene, objects: Phaser.GameObjects.GameObject[], live: Phaser.GameObjects.GameObject[], at: { x: number; y: number }, depth: number, out: Point,
): void {
  const color = out.x ? 0xb23a2e : 0x2f7a55;
  const g = scene.add.graphics().setPosition(at.x, at.y).setDepth(depth);
  const band = (z0: number, z1: number, r0: number, r1: number, c: number) => {
    g.fillStyle(c).fillPoints([[-r0, -z0], [r0, -z0], [r1, -z1], [-r1, -z1]].map(([x, y]) => new Phaser.Math.Vector2(x, y)), true).fillEllipse(0, -z0, r0 * 2, r0);
    g.fillStyle(shade(c, 0.8)).fillPoints([[r0 * 0.3, -z0], [r0, -z0], [r1, -z1], [r1 * 0.3, -z1]].map(([x, y]) => new Phaser.Math.Vector2(x, y)), true);
  };
  band(0, 3, 7, 7, 0x9a968c);
  band(3, 11, 5, 4.4, 0xf3efe6);
  band(11, 18, 4.4, 4, color);
  band(18, 25, 4, 3.5, 0xf3efe6);
  g.fillStyle(0x2f3338).fillEllipse(0, -25, 10, 4);
  g.fillStyle(0xffe49a).fillRect(-2.5, -31, 5, 6);
  g.fillStyle(color).fillTriangle(-4, -31, 4, -31, 0, -36);
  objects.push(g);
  glowAt(scene, objects, live, at.x, at.y - 28, 26);
}

// A tile's diamond, `z` pixels up.
function diamond(x: number, y: number, z: number): Phaser.Math.Vector2[] {
  return [iso(x, y), iso(x + 1, y), iso(x + 1, y + 1), iso(x, y + 1)].map((p) => new Phaser.Math.Vector2(p.x, p.y - z));
}

// A wall from the edge a-b down into the water, with a dark, weedy waterline.
function face(g: Phaser.GameObjects.Graphics, a: { x: number; y: number }, b: { x: number; y: number }, color: number): void {
  const down = (p: { x: number; y: number }, by: number) => new Phaser.Math.Vector2(p.x, p.y + by);
  const top = [down(a, 0), down(b, 0)];
  g.fillStyle(color).fillPoints([...top, down(b, WALL), down(a, WALL)], true);
  g.lineStyle(1, shade(color, 0.7), 0.6).lineBetween(a.x, a.y + WALL / 2, b.x, b.y + WALL / 2); // a course of stone
  g.fillStyle(0x3f4a3a, 0.85).fillPoints([down(a, WALL - 2.5), down(b, WALL - 2.5), down(b, WALL), down(a, WALL)], true);
}

// The middle of (k, j) in fractional tiles, and on screen.
function centre(h: Harbour, k: number, j: number): { tx: number; ty: number; x: number; y: number } {
  const tx = h.landing.x + 0.5 + h.out.x * k + h.across.x * j, ty = h.landing.y + 0.5 + h.out.y * k + h.across.y * j;
  const p = iso(tx, ty);
  return { tx, ty, x: p.x, y: p.y };
}

function bollard(scene: Phaser.Scene, objects: Phaser.GameObjects.GameObject[], at: { x: number; y: number }, depth: number): void {
  const g = scene.add.graphics().setPosition(at.x, at.y).setDepth(depth);
  g.fillStyle(0x2f3338).fillEllipse(0, 0, 5, 2.6).fillRect(-2.5, -4, 5, 4);
  g.fillStyle(0x4a5058).fillEllipse(0, -4, 6, 3);
  objects.push(g);
}

function lamp(scene: Phaser.Scene, objects: Phaser.GameObjects.GameObject[], live: Phaser.GameObjects.GameObject[], at: { x: number; y: number }, depth: number): void {
  const g = scene.add.graphics().setPosition(at.x, at.y).setDepth(depth);
  g.lineStyle(1.6, 0x2f3338).lineBetween(0, 0, 0, -22);
  g.fillStyle(0xffe49a).fillRect(-2, -26, 4, 4).lineStyle(1, 0x2f3338).strokeRect(-2, -26, 4, 4);
  objects.push(g);
  glowAt(scene, objects, live, at.x, at.y - 24, 20);
}

// A lamp's light, for the dark.
function glowAt(scene: Phaser.Scene, objects: Phaser.GameObjects.GameObject[], live: Phaser.GameObjects.GameObject[], x: number, y: number, radius: number): void {
  const glow = scene.add.graphics().setPosition(x, y).setDepth(GLOW_DEPTH).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
  for (let i = 1; i <= 18; i++) glow.fillStyle(LAMP, 0.03).fillCircle(0, 0, radius * (i / 18) ** 1.4);
  glow.setData('lamp', true);
  objects.push(glow);
  live.push(glow);
}
