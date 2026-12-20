// The town's art (copied into public/art/ by scripts/copy-art.ts):
//
//   kenney/dungeon, library, farm, male   Kenney "Isometric Miniature" packs, CC0
//   kenney/nature                         trees, rocks, statues: loaded by nature.ts
//
// Kenney pieces: every image is a 256 x 512 canvas holding one tile's worth of
// art. The floor diamond (256 x 128, the same 2:1 shape as our tiles) sits near
// the bottom with its centre at (128, 428); the space above is for walls and
// furniture. We draw them at TILE_W / 256 and pin that point to the middle of
// the tile. Pieces come in four turns, named by the way they face:
//   N = up-right on screen (-y)    E = down-right (+x)
//   S = down-left (+y)             W = up-left (-x)
//
// The worker comes in 8 directions, numbered 0-7 clockwise from N:
//   0 = N, 2 = E, 3 = towards you, 4 = S, 6 = W.
//
// An image's key is its path under art/ without ".png", e.g. 'kenney/farm/woodWall_S'.

import * as Phaser from 'phaser';
import { iso, TILE_W } from './iso.ts';
import { loadTrucks } from './trucks.ts';
import { loadModernBuildings } from './modernBuildings.ts';

export const ART_SCALE = TILE_W / 256;
const TILE_ORIGIN = { x: 0.5, y: 428 / 512 }; // the tile centre on a Kenney canvas
const FEET_ORIGIN = { x: 0.5, y: 456 / 512 }; // where the worker's feet are
const BASE = 'art/';

export type Facing = 'N' | 'E' | 'S' | 'W';

// Heights above the floor, in our pixels (measured from the images).
export const STOREY_HEIGHT = 22; // one storey of wall (Kenney's wall post: 176 px)
export const DESK_HEIGHT = 11; //   a desk, bookcase or display case
export const WORKER_SCALE = 1.5; // Kenney's people are small next to the furniture: a bit bigger reads better

const TURNS: Facing[] = ['N', 'E', 'S', 'W'];
const turned = (names: string[]) => names.flatMap((n) => TURNS.map((t) => `${n}_${t}`));

const KENNEY: Record<string, string[]> = {
  dungeon: [
    'stone_S', 'planks_S', 'stoneUneven_S', 'barrel_S', 'barrels_S', 'woodenCrate_S', 'woodenCrates_S',
    'stoneWallDoor_S', ...turned(['stoneWall', 'stoneWallWindow', 'tableShort']),
  ],
  library: turned(['bookcaseHalfBooks', 'displayCase']),
  farm: [
    'planks_S', 'dirt_S', 'hayBales_S', 'sacksCrate_S', 'cornDouble_S', 'woodWallDoorway_S',
    'dirtFarmland_S', 'corn_S', 'cornYoung_S', 'cornYoungDouble_S', 'hay_S', 'hayBalesStacked_S',
    ...turned(['woodWall', 'woodWallWindow', 'fenceLow', 'fenceHigh']),
  ],
};

// The worker's animations: name in the files, frames, frames per second.
const ANIMATIONS = [
  { name: 'Run', frames: 10, fps: 20 },
  { name: 'Pickup', frames: 10, fps: 12 },
];

// ---------- loading ----------

export function loadArt(scene: Phaser.Scene): void {
  loadTrucks(scene, BASE);
  loadModernBuildings(scene, BASE);
  for (const [pack, pieces] of Object.entries(KENNEY)) {
    for (const p of pieces) scene.load.image(`kenney/${pack}/${p}`, `${BASE}kenney/${pack}/${p}.png`);
  }
  for (let dir = 0; dir < 8; dir++) {
    scene.load.image(idleKey(dir), `${BASE}kenney/male/Male_${dir}_Idle0.png`);
    for (const a of ANIMATIONS) {
      for (let i = 0; i < a.frames; i++) scene.load.image(`male_${dir}_${a.name}${i}`, `${BASE}kenney/male/Male_${dir}_${a.name}${i}.png`);
    }
  }
}

// Call once the images have loaded: makes 'Run-<dir>' and 'Pickup-<dir>'.
// They belong to the game, not the scene: the next town finds them there.
export function makeAnimations(scene: Phaser.Scene): void {
  if (scene.anims.exists(`${ANIMATIONS[0]!.name}-0`)) return;
  for (let dir = 0; dir < 8; dir++) {
    for (const a of ANIMATIONS) {
      scene.anims.create({
        key: `${a.name}-${dir}`,
        frames: Array.from({ length: a.frames }, (_, i) => ({ key: `male_${dir}_${a.name}${i}` })),
        frameRate: a.fps,
        repeat: -1,
      });
    }
  }
}

export function idleKey(dir: number): string {
  return `male_${dir}_Idle0`;
}

// ---------- placing ----------

// A Kenney piece standing on tile (tx, ty); `lift` raises it (pixels), e.g. an upper storey.
export function placePiece(
  scene: Phaser.Scene, key: string, tx: number, ty: number, depth: number, lift = 0,
): Phaser.GameObjects.Image {
  const p = iso(tx + 0.5, ty + 0.5);
  return scene.add.image(p.x, p.y - lift, key).setOrigin(TILE_ORIGIN.x, TILE_ORIGIN.y).setScale(ART_SCALE).setDepth(depth);
}

// The worker's sprite, with its feet at (0, 0).
export function workerSprite(scene: Phaser.Scene): Phaser.GameObjects.Sprite {
  return scene.add.sprite(0, 0, idleKey(3)).setOrigin(FEET_ORIGIN.x, FEET_ORIGIN.y).setScale(ART_SCALE * WORKER_SCALE);
}

// Which of the 8 directions a step of (dx, dy) tiles goes: 0 = up the y axis,
// 2 = along x, 4 = down y, 6 = back along x, and the diagonals in between.
export function directionOf(dx: number, dy: number): number {
  return ((Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) % 8) + 8) % 8;
}

export const TOWARDS_YOU = 3;
