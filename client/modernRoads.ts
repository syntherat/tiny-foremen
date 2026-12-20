// A modern town's streets and footpaths (see shared/modernRoads.ts): a City Kit road piece on each
// road cell, and paved footpaths from the doors and gates to the street, instead of the
// old country tracks (client/ways.ts).
//
// Everything is filed under a tile, as the old ways are, so the groundwork can lay a new street
// cell by cell: a road piece under its cell's middle tile, a footpath piece under its tile.

import { harbourOf, pavedOf } from '../shared/harbour.ts';
import * as Phaser from 'phaser';
import { iso } from './iso.ts';
import type { Drawn } from './ways.ts';
import { CELL } from '../shared/masterPlan.ts';
import { pictureKey } from '../shared/modernLooks.ts';
import { pieceFor, roadCells } from '../shared/modernRoads.ts';
import type { TownMap } from '../shared/town.ts';

type Origin = { width: number; height: number; originX: number; originY: number };

const SCALE = 0.5; //  the pictures are drawn twice the town's size
const KERB = 0.34; // half a footpath's width, in tiles
const PAVING = { top: 0xc8c5bc, edge: 0x9d9a92 };

// Can the town be drawn this way? (A modern one, once the road pieces have loaded.)
export function hasModernRoads(scene: Phaser.Scene, map: TownMap): boolean {
  return !!map.world.modern && scene.cache.json.exists('kenney/roads/origins');
}

// `wet`: open water at a tile, where a bridge carries the street instead.
export function drawModernRoads(scene: Phaser.Scene, map: TownMap, wet: (x: number, y: number) => boolean, flatDepth: number): Map<string, Drawn[]> {
  const tiles = new Map<string, Drawn[]>();
  const file = (x: number, y: number, o: Drawn) => {
    const key = `${x},${y}`;
    tiles.set(key, [...(tiles.get(key) ?? []), o]);
  };

  // Footpaths first, under the streets they join.
  for (const way of map.paths) {
    for (let i = 0; i + 1 < way.points.length; i++) {
      const a = way.points[i]!, b = way.points[i + 1]!;
      const g = scene.add.graphics().setDepth(flatDepth + 0.2);
      pave(g, a.x + 0.5, a.y + 0.5, b.x + 0.5, b.y + 0.5);
      file(a.x, a.y, g);
    }
  }

  const origins = scene.cache.json.get('kenney/roads/origins') as Record<string, Origin>;
  // The harbour is paved stone: the road in stops where it starts (its pieces are a whole cell wide, and would
  // run over the warehouses beside it).
  const harbour = harbourOf(map), paved = harbour ? pavedOf(harbour, true) : new Set<string>();
  for (const [key, links] of roadCells(map.roads)) {
    const [cx, cy] = key.split(',').map(Number) as [number, number];
    const mx = cx * CELL + Math.floor(CELL / 2), my = cy * CELL + Math.floor(CELL / 2);
    if (mx < 0 || my < 0 || mx >= map.width || my >= map.height || wet(mx, my)) continue; // off the map, or on a bridge
    if (paved.has(`${mx},${my}`)) continue;
    const { id, turn } = pieceFor(links);
    const texture = pictureKey(id, turn);
    const origin = origins[texture.split('/').pop()!];
    const at = iso(cx * CELL + CELL / 2, cy * CELL + CELL / 2);
    const image = scene.add.image(at.x, at.y, texture).setScale(SCALE).setDepth(flatDepth + 0.3);
    if (origin) image.setOrigin(origin.originX / origin.width, origin.originY / origin.height);
    file(mx, my, image);
  }
  return tiles;
}

// A strip of paving from one tile's middle to the next's.
function pave(g: Phaser.GameObjects.Graphics, ax: number, ay: number, bx: number, by: number): void {
  const len = Math.hypot(bx - ax, by - ay) || 1;
  const px = (-(by - ay) / len) * KERB, py = ((bx - ax) / len) * KERB; // across the path
  const ex = ((bx - ax) / len) * KERB, ey = ((by - ay) / len) * KERB; // a little past each end, so the joins close
  const corners = [
    iso(ax - ex + px, ay - ey + py), iso(bx + ex + px, by + ey + py), iso(bx + ex - px, by + ey - py), iso(ax - ex - px, ay - ey - py),
  ];
  g.fillStyle(PAVING.top, 1).lineStyle(1, PAVING.edge, 1).beginPath().moveTo(corners[0]!.x, corners[0]!.y);
  for (const c of corners.slice(1)) g.lineTo(c.x, c.y);
  g.closePath().fillPath().strokePath();
}
