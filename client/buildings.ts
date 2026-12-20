// Draws one building: walls, a door, one item per file inside, and a roof.
//
// Its kind (shared/kinds.ts) picks what it looks like, so you can tell them
// apart at a glance, not just by size:
//
//   kind        walls          roof                     on top
//   hall        stone          hipped, red              a clock tower with a flag
//   keep        stone, grey    flat, battlements        a flag            (server code)
//   market      wood, light    gable, bright            a banner each end (client code)
//   guild       stone, cream   mansard, slate           two chimneys      (shared code)
//   workshop    wood           gable or hipped, brown   a chimney, smoking (other code)
//   library     stone, cream   steep gable, slate       a bell turret
//   barn        wood, red      barn (two-pitch), dark   a weathervane
//   gallery     stone, warm    flat, green              glass skylights
//   shed        wood           lean-to, grey-brown      -
//   lab         stone, pale    flat, purple             an observatory dome and an aerial
//
// Inside, one item per file, by file kind: code -> workbench, docs ->
// bookcase, data -> crate, media -> display case, other -> barrel.
//
// On top of that, each building's quarter of the town and the land it's on, and its own
// name, vary its colours, roof and extras (dormers, a corner tower, an awning
// over the door): see client/looks.ts.
//
// Height: 1 storey, 2 with 12+ files, 3 with 30+; the hall and keeps at least 2.
//
// Roofs are drawn in code (Kenney's roof pieces are too steep for buildings
// this big) as small 3D solids: each face is lit by which way it points.
// The roof is one big shape, so it can't be layered tile by tile against the
// workers. Instead the scene fades a building's roof and walls when they
// would hide a worker (inside it or behind it), so you can always see them.

import * as Phaser from 'phaser';
import { placePiece, STOREY_HEIGHT, type Facing } from './art.ts';
import { boxOutline, depthOf, iso, shade } from './iso.ts';
import { isWalkable, type Grid } from '../shared/grid.ts';
import { fileKind, type FileKind } from '../shared/kinds.ts';
import type { Biome, World } from '../shared/terrain.ts';
import type { Building, Desk, Rect } from '../shared/town.ts';
import { looksOf, type Looks, type Material } from './looks.ts';

// The colour of a building's roof (the minimap shows buildings by it).
export function roofColorOf(b: Building, biome: Biome, world: World): number {
  return looksOf(b, biome, world).roofColor;
}

const WALLS: Record<Material, { wall: string; window: string; door: string; color: number }> = {
  wood: { wall: 'kenney/farm/woodWall', window: 'kenney/farm/woodWallWindow', door: 'kenney/farm/woodWallDoorway_S', color: 0xa87a4a },
  stone: { wall: 'kenney/dungeon/stoneWall', window: 'kenney/dungeon/stoneWallWindow', door: 'kenney/dungeon/stoneWallDoor_S', color: 0xa09d95 },
};

// One item per file. `turns`: it faces its walkway (otherwise it looks the same from all sides).
const ITEMS: Record<FileKind, { key: string; turns: boolean }> = {
  code: { key: 'kenney/dungeon/tableShort', turns: true },
  doc: { key: 'kenney/library/bookcaseHalfBooks', turns: true },
  data: { key: 'kenney/dungeon/woodenCrate_S', turns: false },
  media: { key: 'kenney/library/displayCase', turns: true },
  other: { key: 'kenney/dungeon/barrel_S', turns: false },
};

const WINDOW_EVERY = 3; // a window on every third wall tile

// Where a window's opening is in the front-facing pieces (S and E), in screen
// pixels from where the piece is placed. Measured from the Kenney images.
const WINDOW_OPENING: Record<Material, Partial<Record<Facing, { x: number; y: number }>>> = {
  wood: { S: { x: 7.4, y: -10.6 }, E: { x: -6.3, y: -11.3 } },
  stone: { S: { x: 5.8, y: -12 }, E: { x: -5.8, y: -12.5 } },
};
const EAVE = 0.12; //      tiles the roof overhangs the walls

// What the scene needs to fade a building, build it up stage by stage
// (client/construction.ts), and know where it is on screen.
export type BuildingView = {
  building: Building;
  floor: Phaser.GameObjects.Image[];
  storeys: Phaser.GameObjects.Image[][]; // wall pieces, ground floor first
  walls: Phaser.GameObjects.Image[]; //    all of them
  items: { desk: Desk; image: Phaser.GameObjects.Image }[];
  roof: Phaser.GameObjects.Graphics; //    the roof and whatever stands on it
  smoke: { x: number; y: number }[]; // its chimneys' tops
  windows: { x: number; y: number }[]; //  front-facing window openings, to light up
  panes?: Pane[]; //                       a modern building's windows, by their outlines
  outline: { x: number; y: number }[]; //  screen area the roof and walls cover (see boxOutline)
  frontDepth: number; //                   things in front of this aren't hidden by it
  all: Phaser.GameObjects.GameObject[]; // everything drawn, to destroy on redraw
  // A modern building (client/modernBuildings.ts): pictures, not storeys. `top`: pixels from the
  // ground to its top; `middle`: where on screen the middle of the ground it stands on is.
  pictures?: { main: Phaser.GameObjects.Image; extras: Phaser.GameObjects.Image[]; top: number; middle: { x: number; y: number } };
};

// A window in a modern building's picture. `late`: its light is on at night even with nobody at work.
export type Pane = { points: Phaser.Math.Vector2[]; image: Phaser.GameObjects.Image; late: boolean };

export function drawBuilding(scene: Phaser.Scene, b: Building, grid: Grid, flatDepth: number, biome: Biome, world: World): BuildingView {
  const style = looksOf(b, biome, world);
  const storeyCount = storeysOf(b, style);
  const { x, y, w, h } = b.rect;

  const floor: Phaser.GameObjects.Image[] = [];
  for (let tx = x; tx < x + w; tx++) {
    for (let ty = y; ty < y + h; ty++) floor.push(placePiece(scene, style.floor, tx, ty, flatDepth));
  }

  // Walls round the edge, every storey; a corner tile gets two.
  const pieces = WALLS[style.walls];
  const storeys: Phaser.GameObjects.Image[][] = Array.from({ length: storeyCount }, () => []);
  const windows: { x: number; y: number }[] = [];
  for (let tx = x; tx < x + w; tx++) {
    for (let ty = y; ty < y + h; ty++) {
      const sides: Facing[] = [];
      if (ty === y) sides.push('N');
      if (tx === x) sides.push('W');
      if (ty === y + h - 1) sides.push('S');
      if (tx === x + w - 1) sides.push('E');
      for (const side of sides) {
        const along = side === 'N' || side === 'S' ? tx - x : ty - y; // position along this side
        const length = side === 'N' || side === 'S' ? w : h;
        const window = along % WINDOW_EVERY === 1 && along < length - 1;
        for (let storey = 0; storey < storeyCount; storey++) {
          const isDoor = storey === 0 && side === (b.front ?? 'S') && side === 'S' && tx === b.door.x && ty === b.door.y; // only a door facing you shows
          const key = isDoor ? pieces.door : `${window ? pieces.window : pieces.wall}_${side}`;
          const wall = placePiece(scene, key, tx, ty, depthOf(tx, ty) + storey * 0.01, storey * STOREY_HEIGHT);
          storeys[storey]!.push(wall.setTint(style.tint));
          const opening = WINDOW_OPENING[style.walls][side];
          if (window && !isDoor && opening) windows.push({ x: wall.x + opening.x, y: wall.y + opening.y });
        }
      }
    }
  }
  const walls = storeys.flat();

  // One item per file, facing the walkway beside it (a solid building's files aren't seen).
  const items = b.solid ? [] : b.desks.map((desk) => ({ desk, image: placeItem(scene, desk, grid) }));

  const plan = roofPlan(b, style);
  const roof = scene.add.graphics().setDepth(depthOf(x + w - 1, y + h - 1) + 0.6);
  drawPlan(roof, plan);

  return {
    building: b,
    floor,
    storeys,
    walls,
    items,
    roof,
    smoke: plan.smoke ? [up(plan.smoke)] : [],
    windows,
    outline: boxOutline(b.rect, plan.top),
    frontDepth: depthOf(x + w - 1, y + h - 1),
    all: [...floor, ...walls, ...items.map((i) => i.image), roof],
  };
}

function storeysOf(b: Building, style: Looks): number {
  const files = b.planned?.files ?? b.desks.length; // in a replay: as tall as it will be
  const bySize = files >= 30 ? 3 : files >= 12 ? 2 : 1;
  return Math.max(style.minStoreys, bySize);
}

function placeItem(scene: Phaser.Scene, desk: Desk, grid: Grid): Phaser.GameObjects.Image {
  const item = ITEMS[fileKind(desk.file)];
  const facing = isWalkable(grid, desk.x, desk.y + 1) ? 'S' : 'N';
  const key = item.turns ? `${item.key}_${facing}` : item.key;
  return placePiece(scene, key, desk.x, desk.y, depthOf(desk.x, desk.y));
}

// The height the top of a building reaches (walls, roof, tower), for its label.
export function buildingHeight(b: Building, biome: Biome, world: World): number {
  return roofPlan(b, looksOf(b, biome, world)).top;
}

// ---------- the roof, as 3D solids ----------
//
// A point is (tile x, tile y, pixels up). A solid is a closed convex shape: a
// list of faces. Each face's outward direction decides whether you see it
// (it points towards the viewer) and how bright it is (it points towards the
// light, up and to the back-left).

type P3 = { x: number; y: number; z: number };
type Face = { points: P3[]; color: number; shingles?: boolean };
type Extra = { kind: 'clock' | 'dome' | 'flag' | 'aerial' | 'vane' | 'pane'; at: P3; size: number; color: number; points?: P3[] };
type Plan = { solids: Face[][]; extras: Extra[]; top: number; smoke: P3 | null };

const LIGHT = normalize({ x: -0.6, y: -0.3, z: 0.75 });
const VIEWER = { x: 1, y: 1, z: 1 }; // where the camera looks from (z in tile units)
const Z_PER_TILE = 16; //               pixels of height ~ one tile, for directions

// Everything above the walls, for this building.
function roofPlan(b: Building, style: Looks): Plan {
  const wallColor = multiply(WALLS[style.walls].color, style.tint); // as the tinted wall pieces look
  const r = b.rect;
  const base = storeysOf(b, style) * STOREY_HEIGHT;
  const pitch = style.pitch;

  // Work in the roof's own frame: u along the long side, v across it.
  const long = r.w >= r.h;
  const L = (long ? r.w : r.h) + 2 * EAVE; // length
  const W = (long ? r.h : r.w) + 2 * EAVE; // width
  const at = (u: number, v: number, z: number): P3 => long
    ? { x: r.x - EAVE + u, y: r.y - EAVE + v, z }
    : { x: r.x - EAVE + v, y: r.y - EAVE + u, z };
  const quad = (u0: number, v0: number, u1: number, v1: number, z: number) =>
    [at(u0, v0, z), at(u1, v0, z), at(u1, v1, z), at(u0, v1, z)];

  const solids: Face[][] = [];
  const extras: Extra[] = [];
  const roofColor = style.roofColor;
  const shape = style.roof;
  let ridge = base; // height of the roof's top line, where toppers stand
  let ridgeV = W / 2; // where across the roof the ridge runs (a saltbox's is off centre)
  const [A, B, C, D] = quad(0, 0, L, W, base) as [P3, P3, P3, P3]; // the eaves
  const bottom: Face = { points: [A, B, C, D], color: roofColor };

  // A tower at the back corner goes first: everything else is in front of it.
  if (style.tower) {
    const s = Math.min(1.6, W * 0.4, L * 0.3);
    const towerTop = base + Math.min(46, (W / 2) * 7) * pitch + 22;
    solids.push(box(quad(EAVE, EAVE, EAVE + s, EAVE + s, 0), towerTop, wallColor));
    const [a, b2, c, d] = quad(EAVE - 0.12, EAVE - 0.12, EAVE + s + 0.12, EAVE + s + 0.12, towerTop) as [P3, P3, P3, P3];
    solids.push(pyramid([a, b2, c, d], at(EAVE + s / 2, EAVE + s / 2, towerTop + 18), roofColor));
  }

  switch (shape) {
    case 'hipped': {
      ridge = base + Math.min(42, (W / 2) * 6) * pitch;
      const half = Math.min(W / 2, L / 2);
      const r1 = at(half, W / 2, ridge), r2 = at(L - half, W / 2, ridge);
      solids.push([
        { points: [A, B, r2, r1], color: roofColor, shingles: true },
        { points: [D, C, r2, r1], color: roofColor, shingles: true },
        { points: [A, D, r1], color: roofColor, shingles: true },
        { points: [B, C, r2], color: roofColor, shingles: true },
        bottom,
      ]);
      break;
    }
    case 'gable':
    case 'steep': {
      ridge = base + Math.min(shape === 'steep' ? 80 : 46, (W / 2) * (shape === 'steep' ? 13 : 7)) * pitch;
      const r1 = at(0, W / 2, ridge), r2 = at(L, W / 2, ridge);
      solids.push([
        { points: [A, B, r2, r1], color: roofColor, shingles: true },
        { points: [D, C, r2, r1], color: roofColor, shingles: true },
        { points: [A, D, r1], color: wallColor }, // the gable ends: wall, not roof
        { points: [B, C, r2], color: wallColor },
        bottom,
      ]);
      break;
    }
    case 'saltbox': {
      // A gable with its ridge towards the back: a short steep slope behind, a long one in front.
      ridgeV = W * 0.38;
      ridge = base + Math.min(50, W * 0.38 * 11) * pitch;
      const r1 = at(0, ridgeV, ridge), r2 = at(L, ridgeV, ridge);
      solids.push([
        { points: [A, B, r2, r1], color: roofColor, shingles: true },
        { points: [D, C, r2, r1], color: roofColor, shingles: true },
        { points: [A, D, r1], color: wallColor },
        { points: [B, C, r2], color: wallColor },
        bottom,
      ]);
      break;
    }
    case 'crossGable': {
      // A gable, with a second, lower gable facing you from the front slope.
      ridge = base + Math.min(46, (W / 2) * 7) * pitch;
      const r1 = at(0, W / 2, ridge), r2 = at(L, W / 2, ridge);
      solids.push([
        { points: [A, B, r2, r1], color: roofColor, shingles: true },
        { points: [D, C, r2, r1], color: roofColor, shingles: true },
        { points: [A, D, r1], color: wallColor },
        { points: [B, C, r2], color: wallColor },
        bottom,
      ]);
      const half = Math.min(L * 0.2, W * 0.35);
      const mid = L * 0.62, wingRidge = base + (ridge - base) * 0.72;
      const meet = W / 2 + (W / 2) * (1 - (wingRidge - base) / (ridge - base)); // where its ridge runs into the main roof
      const e1 = at(mid - half, W, base), e2 = at(mid + half, W, base), front = at(mid, W, wingRidge), back = at(mid, meet, wingRidge);
      solids.push([
        { points: [e1, e2, front], color: wallColor },
        { points: [e1, front, back], color: shade(roofColor, 1.03), shingles: true },
        { points: [e2, back, front], color: shade(roofColor, 1.03), shingles: true },
        { points: [e1, e2, back], color: roofColor },
      ]);
      break;
    }
    case 'barn': {
      // Two pitches each side: steep low down, shallow near the ridge.
      const rise = Math.min(52, (W / 2) * 8);
      ridge = base + rise;
      const k = 0.2 * W, kz = base + rise * 0.7;
      const n1 = at(0, k, kz), n2 = at(L, k, kz), s1 = at(0, W - k, kz), s2 = at(L, W - k, kz);
      const r1 = at(0, W / 2, ridge), r2 = at(L, W / 2, ridge);
      solids.push([
        { points: [A, B, n2, n1], color: roofColor, shingles: true },
        { points: [n1, n2, r2, r1], color: shade(roofColor, 1.05), shingles: true },
        { points: [D, C, s2, s1], color: roofColor, shingles: true },
        { points: [s1, s2, r2, r1], color: shade(roofColor, 1.05), shingles: true },
        { points: [A, n1, r1, s1, D], color: wallColor },
        { points: [B, n2, r2, s2, C], color: wallColor },
        bottom,
      ]);
      break;
    }
    case 'mansard': {
      // Steep sides all round up to a flat top.
      const k = Math.min(0.9, W * 0.2);
      ridge = base + Math.min(30, k * 30);
      const [a, b2, c, d] = quad(k, k, L - k, W - k, ridge) as [P3, P3, P3, P3];
      solids.push([
        { points: [A, B, b2, a], color: roofColor, shingles: true },
        { points: [D, C, c, d], color: roofColor, shingles: true },
        { points: [A, D, d, a], color: roofColor, shingles: true },
        { points: [B, C, c, b2], color: roofColor, shingles: true },
        { points: [a, b2, c, d], color: shade(roofColor, 0.9) },
        bottom,
      ]);
      break;
    }
    case 'leanTo': {
      // One slope, high at the back, low at the front.
      ridge = base + Math.min(30, W * 5);
      const At = at(0, 0, ridge), Bt = at(L, 0, ridge);
      solids.push([
        { points: [D, C, Bt, At], color: roofColor, shingles: true },
        { points: [A, B, Bt, At], color: wallColor },
        { points: [A, D, At], color: wallColor },
        { points: [B, C, Bt], color: wallColor },
        bottom,
      ]);
      break;
    }
    case 'flat': {
      ridge = base + 5;
      solids.push(box(quad(0, 0, L, W, base), ridge, roofColor));
      solids.push(box(quad(0.3, 0.3, L - 0.3, W - 0.3, ridge - 3), ridge - 2, shade(roofColor, 0.8))); // the inset top
      break;
    }
  }

  // Dormers: little gabled windows standing out of the front slope.
  if (style.dormers > 0 && ridge - base >= 26) { // on a low roof they'd lie flat
    const slopeAt = (v: number) => ridge - ((v - ridgeV) / (W - ridgeV)) * (ridge - base); // the front slope's height
    const vF = ridgeV + (W - ridgeV) * 0.62, zF = slopeAt(vF), zT = zF + 7;
    const vK = Math.max(ridgeV + 0.05, ridgeV + ((ridge - zT) / (ridge - base)) * (W - ridgeV)); // where its top meets the roof
    // Only where the front slope is: not on a hipped roof's sloping ends, nor on a cross gable's wing.
    const [from, to] = shape === 'hipped' ? [Math.min(W / 2, L / 2) + 0.45, L - Math.min(W / 2, L / 2) - 0.45]
      : shape === 'crossGable' ? [0.6, L * 0.62 - Math.min(L * 0.2, W * 0.35) - 0.45] : [0.6, L - 0.6];
    const count = Math.max(0, Math.min(style.dormers, Math.floor((to - from) / 1.1) + 1));
    const room = count === 1 ? [(from + to) / 2] : Array.from({ length: count }, (_, i) => from + ((to - from) * i) / (count - 1));
    for (const u of to >= from ? room : []) {
      const w = 0.32;
      const p = (du: number, v: number, z: number) => at(u + du, v, z);
      const [f1, f2, t1, t2] = [p(-w, vF, zF), p(w, vF, zF), p(-w, vF, zT), p(w, vF, zT)];
      const apex = p(0, vF, zT + 5), apexBack = p(0, vK, zT + 5), k1 = p(-w, vK, zT), k2 = p(w, vK, zT);
      solids.push([
        { points: [f1, f2, t2, t1], color: wallColor },
        { points: [t1, t2, apex], color: wallColor },
        { points: [f1, t1, k1], color: shade(wallColor, 0.95) },
        { points: [f2, t2, k2], color: shade(wallColor, 0.95) },
        { points: [t1, apex, apexBack, k1], color: roofColor },
        { points: [t2, apex, apexBack, k2], color: roofColor },
      ]);
      const window = [p(-w * 0.55, vF, zF + 1.5), p(w * 0.55, vF, zF + 1.5), p(w * 0.55, vF, zT - 1), p(-w * 0.55, vF, zT - 1)];
      extras.push({ kind: 'pane', at: window[0]!, size: 0, color: 0x3a4a5a, points: window });
    }
  }

  let top = ridge;
  let smoke: P3 | null = null;
  const mid = ridgeV;
  switch (style.topper) {
    case 'clockTower': {
      const s = Math.min(1.8, W * 0.35);
      const towerTop = ridge + 24;
      solids.push(box(quad(L / 2 - s / 2, mid - s / 2, L / 2 + s / 2, mid + s / 2, ridge - 8), towerTop, wallColor));
      const apex = at(L / 2, mid, towerTop + 22);
      const [a, b2, c, d] = quad(L / 2 - s / 2 - 0.15, mid - s / 2 - 0.15, L / 2 + s / 2 + 0.15, mid + s / 2 + 0.15, towerTop) as [P3, P3, P3, P3];
      solids.push(pyramid([a, b2, c, d], apex, roofColor));
      // The clock on the tower's front corner, the flag on its spire.
      extras.push({ kind: 'clock', at: { ...at(L / 2 + s / 2, mid + s / 2, towerTop - 10) }, size: 4, color: 0xf3ead2 });
      extras.push({ kind: 'flag', at: apex, size: 14, color: 0xe0533d });
      top = apex.z + 14;
      break;
    }
    case 'chimney': {
      const u = L * style.chimneyAt;
      const chimneyTop = ridge + 14;
      solids.push(box(quad(u - 0.3, mid - 0.3, u + 0.3, mid + 0.3, ridge - 12), chimneyTop, 0x9a4a35));
      smoke = at(u, mid, chimneyTop + 2);
      top = chimneyTop;
      break;
    }
    case 'weathervane': {
      extras.push({ kind: 'vane', at: at(L / 2, mid, ridge), size: 14, color: 0x2d2a28 });
      top = ridge + 14;
      break;
    }
    case 'twinChimneys': {
      const chimneyTop = ridge + 14;
      for (const u of [L * 0.2, L * 0.8]) {
        solids.push(box(quad(u - 0.28, mid - 0.28, u + 0.28, mid + 0.28, ridge - 10), chimneyTop, 0x8a4535));
      }
      top = chimneyTop;
      break;
    }
    case 'banners': {
      // A pole and pennant at each end of the ridge.
      const colors = [0xffd166, 0xef476f];
      [at(0.15, mid, ridge), at(L - 0.15, mid, ridge)].forEach((p, i) => extras.push({ kind: 'flag', at: p, size: 16, color: colors[i]! }));
      top = ridge + 16;
      break;
    }
    case 'battlements': {
      // Merlons all round the edge of the flat roof, back ones first; a flag in the middle.
      const merlons: { u: number; v: number }[] = [];
      for (let u = 0; u + 0.5 <= L; u += 1) merlons.push({ u, v: 0 }, { u, v: W - 0.5 });
      for (let v = 1; v + 0.5 <= W - 1; v += 1) merlons.push({ u: 0, v }, { u: L - 0.5, v });
      const depth = (m: { u: number; v: number }) => { const p = at(m.u, m.v, 0); return p.x + p.y; };
      merlons.sort((m1, m2) => depth(m1) - depth(m2));
      for (const m of merlons) solids.push(box(quad(m.u, m.v, m.u + 0.5, m.v + 0.5, ridge), ridge + 7, shade(wallColor, 0.95)));
      const pole = at(L / 2, mid, ridge);
      extras.push({ kind: 'flag', at: pole, size: 22, color: 0x3a86ff });
      top = ridge + 22;
      break;
    }
    case 'bellTurret': {
      const s = 0.9;
      const turretTop = ridge + 10;
      solids.push(box(quad(L / 2 - s / 2, mid - s / 2, L / 2 + s / 2, mid + s / 2, ridge - 10), turretTop, wallColor));
      const apex = at(L / 2, mid, turretTop + 16);
      solids.push(pyramid(quad(L / 2 - s / 2 - 0.12, mid - s / 2 - 0.12, L / 2 + s / 2 + 0.12, mid + s / 2 + 0.12, turretTop), apex, roofColor));
      top = apex.z;
      break;
    }
    case 'skylights': {
      // Glass panes in a row along the flat roof.
      for (let u = 1; u + 1 <= L - 0.6; u += 2) {
        solids.push(box(quad(u, mid - 0.6, u + 1.2, mid + 0.6, ridge - 2), ridge + 1, 0x9fd3e6));
      }
      break;
    }
    case 'dome': {
      const s = Math.min(2.4, W * 0.5);
      const drumTop = ridge + 6;
      solids.push(box(quad(L / 2 - s / 2, mid - s / 2, L / 2 + s / 2, mid + s / 2, ridge - 2), drumTop, wallColor));
      const radius = s * 0.5 * Math.SQRT2 * 16 * 0.75; // fills the drum's width on screen
      extras.push({ kind: 'dome', at: at(L / 2, mid, drumTop), size: radius, color: 0xc9d3dc });
      extras.push({ kind: 'aerial', at: at(L * 0.85, W * 0.3, ridge), size: 22, color: 0x444444 });
      top = drumTop + radius;
      break;
    }
  }
  // A little roof over the door, sloping down and out.
  if (style.awning && (b.front ?? 'S') === 'S') {
    const dx = b.door.x, dy = b.door.y + 1; // the door's outer edge (doors face +y)
    const hi = STOREY_HEIGHT * 0.9, lo = STOREY_HEIGHT * 0.68;
    const inner = [{ x: dx - 0.05, y: dy, z: hi }, { x: dx + 1.05, y: dy, z: hi }];
    const outer = [{ x: dx + 1.05, y: dy + 0.55, z: lo }, { x: dx - 0.05, y: dy + 0.55, z: lo }];
    const under = [...inner, ...outer].map((p) => ({ ...p, z: p.z - 1.5 }));
    solids.push([
      { points: [inner[0]!, inner[1]!, outer[0]!, outer[1]!], color: roofColor },
      { points: [outer[1]!, outer[0]!, under[2]!, under[3]!], color: shade(roofColor, 0.8) },
      { points: [under[0]!, under[1]!, under[2]!, under[3]!], color: shade(roofColor, 0.7) },
      { points: [inner[0]!, outer[1]!, under[3]!, under[0]!], color: shade(roofColor, 0.8) },
      { points: [inner[1]!, outer[0]!, under[2]!, under[1]!], color: shade(roofColor, 0.8) },
    ]);
  }
  return { solids, extras, top, smoke };
}

// A box standing on `base` (4 corners at the same height) up to `top`.
function box(base: P3[], top: number, color: number): Face[] {
  const t = base.map((p) => ({ ...p, z: top }));
  const faces: Face[] = [{ points: base, color }, { points: t, color }];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    faces.push({ points: [base[i]!, base[j]!, t[j]!, t[i]!], color });
  }
  return faces;
}

function pyramid(base: P3[], apex: P3, color: number): Face[] {
  const faces: Face[] = [{ points: base, color }];
  for (let i = 0; i < base.length; i++) faces.push({ points: [base[i]!, base[(i + 1) % base.length]!, apex], color, shingles: true });
  return faces;
}

function drawPlan(g: Phaser.GameObjects.Graphics, plan: Plan): void {
  for (const solid of plan.solids) drawSolid(g, solid);
  for (const extra of plan.extras) drawExtra(g, extra);
}

// Draw the faces of a convex solid that point towards the viewer, each lit by
// which way it points. (Faces pointing away are behind the others anyway.)
function drawSolid(g: Phaser.GameObjects.Graphics, faces: Face[]): void {
  const all = faces.flatMap((f) => f.points);
  const centre = average(all);
  for (const face of faces) {
    let n = normal(face.points);
    if (dot(n, sub(average(face.points), centre)) < 0) n = scale(n, -1); // point it outwards
    if (dot(n, VIEWER) <= 1e-6) continue;
    const fill = shade(face.color, 0.85 + 0.4 * dot(n, LIGHT));
    const points = face.points.map(up);
    g.fillStyle(fill);
    outline(g, points);
    g.fillPath();
    if (face.shingles) shingles(g, points, shade(fill, 0.8));
    g.lineStyle(1, shade(fill, 0.6), 0.9);
    outline(g, points);
    g.strokePath();
  }
}

function drawExtra(g: Phaser.GameObjects.Graphics, e: Extra): void {
  const p = up(e.at);
  switch (e.kind) {
    case 'pane': { // a window, flat on a wall
      const points = e.points!.map(up);
      g.fillStyle(e.color);
      outline(g, points);
      g.fillPath();
      break;
    }
    case 'clock':
      g.fillStyle(e.color).fillCircle(p.x, p.y, e.size);
      g.lineStyle(1, 0x3a2a1a).strokeCircle(p.x, p.y, e.size);
      g.lineBetween(p.x, p.y, p.x, p.y - e.size * 0.7).lineBetween(p.x, p.y, p.x + e.size * 0.5, p.y);
      break;
    case 'flag':
      g.lineStyle(1, 0x3a2a1a).lineBetween(p.x, p.y, p.x, p.y - e.size);
      g.fillStyle(e.color).fillTriangle(p.x, p.y - e.size, p.x + 9, p.y - e.size + 3, p.x, p.y - e.size + 6);
      break;
    case 'vane': // a pole with a little rooster on top
      g.lineStyle(1, e.color).lineBetween(p.x, p.y, p.x, p.y - e.size);
      g.lineBetween(p.x - 4, p.y - e.size + 4, p.x + 4, p.y - e.size + 4);
      g.fillStyle(e.color).fillTriangle(p.x - 4, p.y - e.size - 1, p.x + 3, p.y - e.size - 1, p.x + 3, p.y - e.size - 5);
      break;
    case 'aerial':
      g.lineStyle(1, e.color).lineBetween(p.x, p.y, p.x, p.y - e.size);
      g.lineBetween(p.x - 4, p.y - e.size + 5, p.x + 4, p.y - e.size + 5);
      g.fillStyle(0xff4d4d).fillCircle(p.x, p.y - e.size, 1.5);
      break;
    case 'dome': {
      // A half ball: the top half of a circle on the bottom half of an ellipse.
      const r = e.size;
      g.fillStyle(e.color);
      g.beginPath().arc(p.x, p.y, r, Math.PI, 0, false);
      for (let a = 0; a <= Math.PI; a += Math.PI / 12) g.lineTo(p.x + r * Math.cos(a), p.y + (r / 2) * Math.sin(a));
      g.closePath().fillPath();
      g.fillStyle(shade(e.color, 0.75)).fillRect(p.x - 1.5, p.y - r, 3, r); // the telescope slit
      g.fillStyle(0xffffff, 0.35).fillCircle(p.x - r * 0.4, p.y - r * 0.45, r * 0.25); // a shine
      break;
    }
  }
}

// ---------- small geometry helpers ----------

// A colour as seen through a tint (what Phaser's setTint does to an image).
function multiply(color: number, tint: number): number {
  const ch = (shift: number) => Math.round((((color >> shift) & 255) * ((tint >> shift) & 255)) / 255) << shift;
  return ch(16) | ch(8) | ch(0);
}

type V = { x: number; y: number; z: number };

// Screen position of a 3D point.
function up(p: P3): { x: number; y: number } {
  const s = iso(p.x, p.y);
  return { x: s.x, y: s.y - p.z };
}

// A face's direction (unit length), with height in tile units (Newell's method).
function normal(points: P3[]): V {
  let n = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!, b = points[(i + 1) % points.length]!;
    const az = a.z / Z_PER_TILE, bz = b.z / Z_PER_TILE;
    n = { x: n.x + (a.y - b.y) * (az + bz), y: n.y + (az - bz) * (a.x + b.x), z: n.z + (a.x - b.x) * (a.y + b.y) };
  }
  return normalize(n);
}

function average(points: P3[]): V {
  const s = points.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y, z: acc.z + p.z / Z_PER_TILE }), { x: 0, y: 0, z: 0 });
  return scale(s, 1 / points.length);
}

function dot(a: V, b: V): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}
function sub(a: V, b: V): V {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}
function scale(a: V, k: number): V {
  return { x: a.x * k, y: a.y * k, z: a.z * k };
}
function normalize(a: V): V {
  const len = Math.hypot(a.x, a.y, a.z) || 1;
  return scale(a, 1 / len);
}

// Start a closed path through `points` (then fill or stroke it).
function outline(g: Phaser.GameObjects.Graphics, points: { x: number; y: number }[]): void {
  g.beginPath().moveTo(points[0]!.x, points[0]!.y);
  for (const p of points.slice(1)) g.lineTo(p.x, p.y);
  g.closePath();
}

// Shingle rows: lines across a roof side, parallel to its eave (the first two
// points), stepping up towards the ridge (the other point or two).
function shingles(g: Phaser.GameObjects.Graphics, points: { x: number; y: number }[], color: number): void {
  const [e1, e2] = points as [{ x: number; y: number }, { x: number; y: number }];
  const t1 = points.length === 4 ? points[3]! : points[2]!; // above e1
  const t2 = points[2]!; //                                    above e2
  const rows = 5;
  g.lineStyle(1, color, 0.8);
  for (let i = 1; i < rows; i++) {
    const f = i / rows;
    g.lineBetween(e1.x + (t1.x - e1.x) * f, e1.y + (t1.y - e1.y) * f, e2.x + (t2.x - e2.x) * f, e2.y + (t2.y - e2.y) * f);
  }
}

// The screen rectangle a building covers, from the ground to `height` above it.
