// Draws a modern town's building (see docs/town.md, "Modern buildings"): Kenney City Kit pictures, and
// farm buildings made in their style, chosen by kind, district and level (shared/modernLooks.ts).
//
//   the main building, turned so its door faces the street, sized to fill its plot
//   + the extras of its district and level round it: fields, silos, trees, tanks, chimneys...
//
// It gives the same BuildingView as the old buildings (client/buildings.ts), so the scene fades
// it, labels it and lights it the same way; `pictures` tells client/construction.ts to build it
// up from the ground rather than storey by storey.

import * as Phaser from 'phaser';
import { boxOutline, depthOf, iso, TILE_W } from './iso.ts';
import type { BuildingView } from './buildings.ts';
import { allModernPictures, lookOfBuilding, pictureKey, pictureTurn, placeOnPlot, type Placed } from '../shared/modernLooks.ts';
import type { Building, TownMap } from '../shared/town.ts';
import type { Dir } from '../shared/masterPlan.ts';

type Origin = { width: number; height: number; originX: number; originY: number };

const KITS = ['suburban', 'commercial', 'industrial', 'made', 'roads'];
const SHARP = 2; //       pictures are drawn at twice the town's size (scripts/render/scene.ts)
const GROW = [0.8, 1.25]; // a main building is scaled this much at most to fill its plot
const TRUCKS = new Set(['cars-van', 'cars-delivery', 'cars-delivery-flat']); // client/trucks.ts loads these

export function loadModernBuildings(scene: Phaser.Scene, base: string): void {
  for (const kit of KITS) scene.load.json(`kenney/${kit}/origins`, `${base}kenney/${kit}/origins.json`);
  for (const id of allModernPictures()) {
    if (TRUCKS.has(id)) continue;
    for (let turn = 0; turn < 4; turn++) scene.load.image(pictureKey(id, turn), `${base}${pictureKey(id, turn)}.png`);
  }
}

// Is this building drawn from the modern pictures? (A solid building in a modern world, once they've loaded.)
export function isModern(scene: Phaser.Scene, b: Building, map: TownMap): boolean {
  return !!(b.solid && map.world.modern && scene.cache.json.exists('kenney/suburban/origins'));
}

export function drawModernBuilding(scene: Phaser.Scene, b: Building, map: TownMap): BuildingView {
  const look = lookOfBuilding(b, map);
  const front: Dir = b.front ?? 'S';
  const { x, y, w, h } = b.rect;
  const frontCorner = depthOf(x + w - 1, y + h - 1) + 0.6; // as the old roofs: workers at the door stand in front

  const main = place(scene, look.main, b, front, look.fill * (w + h) * (TILE_W / 2));
  main.image.setDepth(Math.min(main.depth, frontCorner));
  const extras = look.extras.map((p) => place(scene, p, b, front));
  for (const e of extras) e.image.setDepth(Math.min(e.depth, frontCorner));

  const pictures = [main.image, ...extras.map((e) => e.image)];
  const roof = scene.add.graphics().setDepth(main.image.depth); // draws nothing: the scene fades by its alpha
  return {
    building: b,
    floor: [],
    storeys: [],
    walls: pictures,
    items: [],
    roof,
    smoke: null,
    windows: [],
    outline: boxOutline(b.rect, main.top),
    frontDepth: depthOf(x + w - 1, y + h - 1),
    all: [...pictures, roof],
    pictures: { main: main.image, extras: extras.map((e) => e.image), top: main.top },
  };
}

// One picture on the plot. `width`: screen pixels to fill (the main building), else its own size.
function place(scene: Phaser.Scene, p: Placed, b: Building, front: Dir, width?: number): { image: Phaser.GameObjects.Image; depth: number; top: number } {
  const turn = pictureTurn(p.id, front);
  const key = pictureKey(p.id, turn);
  const origins = scene.cache.json.get(`kenney/${p.id.split('-')[0]}/origins`) as Record<string, Origin> | undefined;
  const origin = origins?.[key.split('/').pop()!] ?? { width: 64, height: 64, originX: 32, originY: 48 };
  const natural = 1 / SHARP;
  const scale = width
    ? natural * Math.max(GROW[0]!, Math.min(GROW[1]!, width / (origin.width * natural)))
    : natural * (p.size ?? 1);
  const at = placeOnPlot(b.rect, front, p.u, p.v);
  const screen = iso(at.x, at.y);
  const image = scene.add.image(screen.x, screen.y, key).setOrigin(origin.originX / origin.width, origin.originY / origin.height).setScale(scale);
  const across = (origin.width * scale) / TILE_W; // tiles its footprint spans, about
  return { image, depth: depthOf(at.x, at.y) + across / 2, top: origin.originY * scale };
}
