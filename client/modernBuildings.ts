// Places one of the rendered Kenney pictures (docs/art.md) on the map, by the middle of its ground.

import * as Phaser from 'phaser';
import { iso } from './iso.ts';
import { pictureKey } from '../shared/modernLooks.ts';
import type { Base, Spot } from '../shared/plotLayout.ts';

type Origin = { width: number; height: number; originX: number; originY: number; base: Base };

const SHARP = 2; //       pictures are drawn at twice the town's size (scripts/render/scene.ts)

export function originOf(scene: Phaser.Scene, key: string): Origin {
  const origins = scene.cache.json.get(`kenney/${key.split('/')[1]}/origins`) as Record<string, Origin> | undefined;
  return origins?.[key.split('/').pop()!] ?? { width: 64, height: 64, originX: 32, originY: 48, base: [-0.5, -0.5, 0.5, 0.5] };
}

export function place(scene: Phaser.Scene, spot: Spot): Phaser.GameObjects.Image {
  const key = pictureKey(spot.id, spot.turn), origin = originOf(scene, key), at = iso(spot.at.x, spot.at.y);
  return scene.add.image(at.x, at.y, key).setOrigin(origin.originX / origin.width, origin.originY / origin.height).setScale(spot.scale / SHARP);
}

