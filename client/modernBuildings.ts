// Draws a modern town's building (see docs/town.md, "Modern buildings"): Kenney City Kit pictures, and
// farm buildings made in their style, chosen by kind, district and level (shared/modernLooks.ts).
//
//   the main building, turned so its door faces the street, sized to fill its room on the plot
//   + the extras of its district and level round it: fields, silos, trees, tanks, chimneys...
//     (shared/plotLayout.ts says where each goes, and what stands behind what)
//   + its window panes, to light at night (found in the pictures by scripts/render/windows.ts)
//   + where its chimneys smoke
//
// It gives the same BuildingView as the old buildings (client/buildings.ts), so the scene fades
// it, labels it and lights it the same way; `pictures` tells client/construction.ts to build it
// up from the ground rather than storey by storey.

import * as Phaser from 'phaser';
import { boxOutline, depthOf, iso } from './iso.ts';
import type { BuildingView, Pane } from './buildings.ts';
import { allModernPictures, chimneysOf, lookOfBuilding, pictureKey } from '../shared/modernLooks.ts';
import { noise } from '../shared/noise.ts';
import { layOutPlot, type Base, type Spot } from '../shared/plotLayout.ts';
import type { Building, TownMap } from '../shared/town.ts';
import type { Dir } from '../shared/masterPlan.ts';

type Origin = { width: number; height: number; originX: number; originY: number; base: Base };

const KITS = ['suburban', 'commercial', 'industrial', 'made', 'roads', 'ships'];
const WITH_WINDOWS = ['suburban', 'commercial', 'industrial', 'made'];
const SHARP = 2; //       pictures are drawn at twice the town's size (scripts/render/scene.ts)
const LIT_LATE = 0.55; //  of an idle building's windows have a light on at night
const TRUCKS = new Set(['cars-van', 'cars-delivery', 'cars-delivery-flat']); // client/trucks.ts loads these

export function loadModernBuildings(scene: Phaser.Scene, base: string): void {
  for (const kit of KITS) scene.load.json(`kenney/${kit}/origins`, `${base}kenney/${kit}/origins.json`);
  for (const kit of WITH_WINDOWS) scene.load.json(`kenney/${kit}/windows`, `${base}kenney/${kit}/windows.json`);
  for (const id of allModernPictures()) {
    if (TRUCKS.has(id)) continue;
    for (let turn = 0; turn < 4; turn++) scene.load.image(pictureKey(id, turn), `${base}${pictureKey(id, turn)}.png`);
    if (id.startsWith('ships-')) for (let half = 0; half < 4; half++) scene.load.image(`${pictureKey(id, 0)}-h${half}`, `${base}${pictureKey(id, 0)}-h${half}.png`); // sailing any way
  }
}

// Is this building drawn from the modern pictures? (A solid building in a modern world, once they've loaded.)
export function isModern(scene: Phaser.Scene, b: Building, map: TownMap): boolean {
  return !!(b.solid && map.world.modern && scene.cache.json.exists('kenney/suburban/origins'));
}

export function drawModernBuilding(scene: Phaser.Scene, b: Building, map: TownMap): BuildingView {
  const front: Dir = b.front ?? 'S';
  const { x, y, w, h } = b.rect;

  // Back to front, each at the depth of its middle, but never behind what it stands in front of.
  let depth = -Infinity;
  const drawn = layOutPlot(lookOfBuilding(b, map), b.rect, front, (key) => originOf(scene, key).base).map((spot) => {
    depth = Math.max(depth + 0.001, depthOf((spot.box.x0 + spot.box.x1) / 2, (spot.box.y0 + spot.box.y1) / 2));
    return { spot, image: place(scene, spot).setDepth(depth) };
  });

  const main = drawn.find((d) => d.spot.main)!;
  const { box } = main.spot;
  const top = main.image.displayOriginY * main.image.scaleY;
  const pictures = drawn.map((d) => d.image);
  const roof = scene.add.graphics().setDepth(main.image.depth); // draws nothing: the scene fades by its alpha
  return {
    building: b,
    floor: [],
    storeys: [],
    walls: pictures,
    items: [],
    roof,
    smoke: drawn.flatMap(({ spot }) => smokeOf(spot)),
    windows: [],
    panes: drawn.flatMap(({ spot, image }) => panesOf(scene, spot, image)),
    outline: boxOutline({ x: box.x0, y: box.y0, w: box.x1 - box.x0, h: box.y1 - box.y0 }, top),
    frontDepth: depthOf(x + w - 1, y + h - 1),
    all: [...pictures, roof],
    pictures: {
      main: main.image, extras: pictures.filter((p) => p !== main.image), top,
      middle: iso((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2),
    },
  };
}

export function originOf(scene: Phaser.Scene, key: string): Origin {
  const origins = scene.cache.json.get(`kenney/${key.split('/')[1]}/origins`) as Record<string, Origin> | undefined;
  return origins?.[key.split('/').pop()!] ?? { width: 64, height: 64, originX: 32, originY: 48, base: [-0.5, -0.5, 0.5, 0.5] };
}

export function place(scene: Phaser.Scene, spot: Spot): Phaser.GameObjects.Image {
  const key = pictureKey(spot.id, spot.turn), origin = originOf(scene, key), at = iso(spot.at.x, spot.at.y);
  return scene.add.image(at.x, at.y, key).setOrigin(origin.originX / origin.width, origin.originY / origin.height).setScale(spot.scale / SHARP);
}

// The picture's windows, as outlines on screen.
function panesOf(scene: Phaser.Scene, spot: Spot, image: Phaser.GameObjects.Image): Pane[] {
  const key = pictureKey(spot.id, spot.turn);
  const windows = scene.cache.json.get(`kenney/${key.split('/')[1]}/windows`) as Record<string, number[][]> | undefined;
  const left = image.x - image.displayOriginX * image.scaleX, top = image.y - image.displayOriginY * image.scaleY;
  return (windows?.[key.split('/').pop()!] ?? []).map((corners, n) => {
    const points: Phaser.Math.Vector2[] = [];
    for (let i = 0; i < corners.length; i += 2) points.push(new Phaser.Math.Vector2(left + corners[i]! * image.scaleX, top + corners[i + 1]! * image.scaleY));
    return { points, image, late: noise(Math.round(spot.at.x * 7) + n, Math.round(spot.at.y * 7), 61) < LIT_LATE };
  });
}

function smokeOf(spot: Spot): { x: number; y: number }[] {
  return chimneysOf(spot.id, spot.turn).map((c) => {
    const foot = iso(spot.at.x + c.x * spot.scale, spot.at.y + c.y * spot.scale);
    return { x: foot.x, y: foot.y - c.up * spot.scale };
  });
}
