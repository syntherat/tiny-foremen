// Zoomed far out, a big town is tens of thousands of little images (walls,
// roofs, trees, way tiles), and drawing each one every frame is too slow:
// 220 buildings took about 22 ms a frame with the whole island in view.
//
// So far out, the scene draws one picture of the town instead, baked from those
// images, and hides them. Only what moves or glows stays live on top of it:
// workers, labels, window lights, puffs, the night shade, the weather.
//
// The picture is made at the largest scale a texture allows (MAX_SIDE), and
// only used when zoomed out further than that, so it's never blurry. It's
// baked again when the town changes (see TownScene.skipUnseen).

import * as Phaser from 'phaser';
import { iso } from './iso.ts';

const MAX_SIDE = 4096; // pixels: the biggest texture every graphics card takes
const ABOVE = 160; // pixels above the map's top corner: tall buildings, trees and hills stick out
const BELOW = 16;

let made = 0; // texture keys must be unique

export class FarView {
  readonly scale: number; // the picture's pixels per world pixel
  readonly width: number; //  the map's size in tiles, to know when it grew
  readonly height: number;
  private texture: Phaser.Textures.DynamicTexture;
  private image: Phaser.GameObjects.Image;
  private key = `far-view-${made++}`;

  // `most`: the closest zoom it may be used at, whatever the texture allows.
  constructor(scene: Phaser.Scene, map: { width: number; height: number }, depth: number, most: number) {
    // The map's diamond: left corner (0, height), right (width, 0), top (0, 0), bottom (width, height).
    const left = iso(0, map.height).x, right = iso(map.width, 0).x;
    const top = iso(0, 0).y - ABOVE, bottom = iso(map.width, map.height).y + BELOW;
    const w = right - left, h = bottom - top;
    this.width = map.width;
    this.height = map.height;
    this.scale = Math.min(most, MAX_SIDE / w, MAX_SIDE / h);

    this.texture = scene.textures.addDynamicTexture(this.key, Math.ceil(w * this.scale), Math.ceil(h * this.scale))!;
    this.texture.camera.setOrigin(0, 0).setZoom(this.scale).setScroll(left, top);
    this.image = scene.add.image(left, top, this.key).setOrigin(0).setScale(1 / this.scale).setDepth(depth).setVisible(false);
  }

  // Is the camera far enough out to use the picture?
  usableAt(zoom: number): boolean {
    return zoom <= this.scale;
  }

  // Paint these objects into the picture, in the order they're drawn on screen.
  bake(objects: Phaser.GameObjects.GameObject[]): void {
    const drawn = objects.filter((o) => {
      const v = o as unknown as { visible: boolean; alpha: number };
      return v.visible && v.alpha > 0;
    });
    const order = new Map(drawn.map((o, i) => [o, i]));
    const depth = (o: Phaser.GameObjects.GameObject) => (o as unknown as { depth: number }).depth;
    drawn.sort((a, b) => depth(a) - depth(b) || order.get(a)! - order.get(b)!);
    this.texture.clear().draw(drawn).render();
  }

  show(on: boolean): void {
    this.image.setVisible(on);
  }

  destroy(): void {
    this.image.destroy();
    this.texture.destroy();
  }
}
