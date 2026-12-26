// Shows the painted hills (client/hills.ts) in the 2D city. Apart from it, so those who paint them off the page's own
// thread needn't load the 2D engine.
import type * as Phaser from 'phaser';
import { SHADOW_SCALE, SHARP, type HillPictures } from '../hills.ts';
import { addPixels } from './sheets.ts';

const SHADOW_DEPTH = -0.95; // on the ground and roads, under everything raised
let made = 0; // gives every set of textures its own name

export function showHills(scene: Phaser.Scene, pictures: HillPictures | undefined): Phaser.GameObjects.GameObject[] {
  if (!pictures) return [];
  const { sheets, strips, shadow } = pictures;
  const name = `hills-${made++}`;
  const keys = sheets.map((pixels, i) => addPixels(scene, `${name}-${i}`, pixels));
  const objects = strips.map((s, i) => {
    const key = keys[s.sheet]!;
    scene.textures.get(key).add(`${i}`, 0, s.sheetX, s.sheetY, s.w, s.h);
    return scene.add.image(s.left / SHARP, s.top / SHARP, key, `${i}`).setOrigin(0).setScale(1 / SHARP).setDepth(s.depth);
  });
  addPixels(scene, `${name}-shadow`, shadow.pixels);
  objects.push(scene.add.image(shadow.left, shadow.top, `${name}-shadow`).setOrigin(0).setScale(SHADOW_SCALE).setDepth(SHADOW_DEPTH));
  keys.push(`${name}-shadow`);

  // The textures go when the last image that shows them goes.
  let left = objects.length;
  for (const o of objects) {
    o.once('destroy', () => {
      if (--left === 0) for (const key of keys) scene.textures.remove(key);
    });
  }
  return objects;
}
