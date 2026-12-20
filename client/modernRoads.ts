// A modern town's streets and footpaths (see shared/modernRoads.ts): a City Kit road piece on each
// road cell, and paved footpaths from the doors and gates to the street, instead of the
// old country tracks (client/ways.ts).
//
// Everything is filed under a tile, as the old ways are, so the groundwork can lay a new street
// cell by cell: a road piece (and the signs and lights on it) under its cell's middle tile, a
// footpath piece under its tile. Streets are gravel or paved by their district's level (step 8,
// streetsOf in shared/modernRoads.ts).

import { harbourOf, pavedOf } from '../shared/harbour.ts';
import * as Phaser from 'phaser';
import { GLOW_DEPTH } from './harbour.ts';
import { depthOf, iso, TILE_W } from './iso.ts';
import type { Drawn } from './ways.ts';
import { CELL, planOf } from '../shared/masterPlan.ts';
import { pictureKey } from '../shared/modernLooks.ts';
import { streetsOf, type Street } from '../shared/modernRoads.ts';
import { terrainOf } from '../shared/terrain.ts';
import type { TownMap } from '../shared/town.ts';

type Origin = { width: number; height: number; originX: number; originY: number };

const SCALE = 0.5; //  the pictures are drawn twice the town's size
const KERB = 0.34; // half a footpath's width, in tiles
const PAVING = { top: 0xc8c5bc, edge: 0x9d9a92 };

// Can the town be drawn this way? (A modern one, once the road pieces have loaded.)
export function hasModernRoads(scene: Phaser.Scene, map: TownMap): boolean {
  return !!map.world.modern && scene.cache.json.exists('kenney/roads/origins');
}

// `wet`: open water at a tile, where a bridge carries the street instead. `levels`: the districts'
// levels to draw the streets at (the map's, unless the page holds some back for the crew).
export function drawModernRoads(scene: Phaser.Scene, map: TownMap, wet: (x: number, y: number) => boolean, flatDepth: number, lamps: StreetLamp[], levels?: Record<number, number>): Map<string, Drawn[]> {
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
  const picture = (id: string, turn: number, x: number, y: number) => {
    const texture = pictureKey(id, turn);
    const kit = texture.split('/')[1]!;
    const origin = (kit === 'roads' ? origins : scene.cache.json.get(`kenney/${kit}/origins`) as Record<string, Origin> | undefined)?.[texture.split('/').pop()!];
    const at = iso(x, y);
    const image = scene.add.image(at.x, at.y, texture).setScale(SCALE);
    if (origin) image.setOrigin(origin.originX / origin.width, origin.originY / origin.height);
    return image;
  };
  const streets = streetsOf(map, planOf(map, terrainOf(map)), wet, levels ?? map.levels?.districts ?? {});
  for (const s of streets.values()) {
    const mx = s.cx * CELL + Math.floor(CELL / 2), my = s.cy * CELL + Math.floor(CELL / 2);
    if (mx < 0 || my < 0 || mx >= map.width || my >= map.height || s.wet) continue; // off the map, or on a bridge
    if (paved.has(`${mx},${my}`)) continue;
    const x = mx + 0.5, y = my + 0.5;
    const { id, turn } = s.piece;
    const kind = s.upgrade?.kind;
    if (kind === 'arm') continue; // included in the kit roundabout
    if (kind === 'divided') {
      for (const side of [-CELL / 2, CELL / 2]) {
        file(mx, my, picture(id, turn, x + side * turn, y + side * (1 - turn)).setDepth(flatDepth + 0.3));
      }
    } else {
      file(mx, my, picture(id, turn, x, y).setDepth(flatDepth + (kind === 'ramp' ? 0.5 : 0.3)));
    }
    if (kind === 'flyover') {
      for (const i of [-0.42, 0.42]) for (const j of [-0.42, 0.42]) {
        file(mx, my, picture('roads-bridge-pillar-wide', 0, x + i * CELL, y + j * CELL).setDepth(flatDepth + 0.4));
      }
      // Half a road unit high, projected by the sheet's 30 degree camera.
      const deck = picture('roads-road-straight', 1 - turn, x, y).setDepth(flatDepth + 0.6);
      deck.y -= 0.5 * CELL * TILE_W * Math.sqrt(3 / 8);
      file(mx, my, deck);
    }
    // Signs and lights stand: drawn at their own tile's depth, filed with the cell so they're laid with it.
    for (const p of s.props) {
      const post = picture(p.id, p.turn, p.x, p.y).setDepth(depthOf(Math.floor(p.x), Math.floor(p.y)) + 0.2);
      file(mx, my, post);
      if (p.id === 'roads-light-square' || p.id === 'roads-light-curved') {
        const lamp = streetLamp(scene, post, kind === 'divided'
          ? iso((x + p.x) / 2, (y + p.y) / 2) : iso(x, y), p.turn, p.id === 'roads-light-curved');
        lamps.push(lamp);
        file(mx, my, lamp.glow);
      }
    }
  }
  return tiles;
}

// The street cells whose look differs between two sets of district levels: the middle tiles the crew re-lays.
export function streetsChanged(map: TownMap, wet: (x: number, y: number) => boolean, from: Record<number, number>, to: Record<number, number>): { x: number; y: number }[] {
  const plan = planOf(map, terrainOf(map));
  const before = streetsOf(map, plan, wet, from), after = streetsOf(map, plan, wet, to);
  const look = (s: Street) => JSON.stringify([s.piece, s.props, s.upgrade]);
  const out: { x: number; y: number }[] = [];
  for (const [key, s] of after) {
    const old = before.get(key);
    if (s.wet || !old || look(old) === look(s)) continue;
    out.push({ x: s.cx * CELL + Math.floor(CELL / 2), y: s.cy * CELL + Math.floor(CELL / 2) });
  }
  return out;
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

export type StreetLamp = { post: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Graphics };

// Offsets from the foot of each rendered post to the bulb, in town pixels.
function streetLamp(scene: Phaser.Scene, post: Phaser.GameObjects.Image, road: { x: number; y: number }, turn: number, curved: boolean): StreetLamp {
  const dx = (turn === 0 || turn === 3 ? 1 : -1) * (curved ? 8 : 9);
  const dy = turn < 2 ? -4 : 4;
  // Aim into the carriageway even on corners where the arm only reaches the verge.
  const poolX = (road.x - post.x) * 0.75, poolY = (road.y - post.y) * 0.75;
  const head = dy - (curved ? 38 : 34);
  const glow = scene.add.graphics().setDepth(GLOW_DEPTH).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
  for (let i = 1; i <= 14; i++) {
    const r = i / 14;
    glow.fillStyle(0xffd98a, 0.014).fillEllipse(poolX, poolY, 38 * r, 19 * r);
    glow.fillStyle(0xffd98a, 0.035).fillCircle(dx, head, 16 * r ** 1.4);
  }
  glow.fillStyle(0xffefbf, 0.7).fillEllipse(dx, head, 4, 2);
  return { post, glow };
}

export function lightStreets(lamps: StreetLamp[], night: number): void {
  for (const { post, glow } of lamps) {
    glow.setVisible(night > 0.02 && post.visible).setAlpha(night * post.alpha);
    if (glow.visible) glow.setPosition(post.x, post.y);
  }
}
