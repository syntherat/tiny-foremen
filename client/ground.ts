// The painted land and water in the scene (client/groundPainter.ts paints it), plus glints that
// make the water move.

import * as Phaser from 'phaser';
import type { Terrain } from '../shared/terrain.ts';
import { paintGround } from './groundPainter.ts';
import { tileAt } from './iso.ts';
import { PALETTES } from './palette.ts';

const GLINTS = 70;
const GLINT_ALPHA = 0.38;
const GLINT_COLOR = 0xeafaff;
const DRIFT = 5; // pixels a second

type Glint = { x: number; y: number; age: number; life: number; length: number; bend: number };

export class Ground {
  readonly canvas: HTMLCanvasElement;
  readonly left: number;
  readonly top: number;
  readonly scale: number;
  readonly seaColor: number;
  private readonly scene: Phaser.Scene;
  private readonly terrain: Terrain;
  private readonly key: string;
  private readonly image: Phaser.GameObjects.Image;
  private readonly water: Phaser.GameObjects.Graphics;
  private readonly glints: Glint[] = [];

  constructor(scene: Phaser.Scene, terrain: Terrain, depth: number) {
    this.scene = scene;
    this.terrain = terrain;
    this.seaColor = PALETTES[terrain.biome].sea;
    const { canvas, left, top, scale } = paintGround(terrain);
    this.canvas = canvas;
    this.left = left;
    this.top = top;
    this.scale = scale;
    this.key = `ground-${Phaser.Utils.String.UUID()}`; // a new one each time: the old map may still be showing
    scene.textures.addCanvas(this.key, canvas)!.setFilter(Phaser.Textures.FilterMode.LINEAR);
    this.image = scene.add.image(left, top, this.key).setOrigin(0).setScale(scale).setDepth(depth);
    this.water = scene.add.graphics().setDepth(depth + 0.1);
    // All start finished, at different times ago, so they don't appear together.
    for (let i = 0; i < GLINTS; i++) {
      this.glints.push({ x: 0, y: 0, age: -Math.random() * 3, life: 0, length: 0, bend: 0 });
    }
  }

  // `dt`: seconds since the last frame. `view`: the camera's worldView.
  update(dt: number, view: Phaser.Geom.Rectangle): void {
    const g = this.water;
    g.clear();
    for (const glint of this.glints) {
      glint.age += dt;
      if (glint.age < 0) continue; // still waiting for its turn
      if (glint.age >= glint.life || !view.contains(glint.x, glint.y)) {
        if (!this.place(glint, view)) {
          // Landed on dry land. Waiting before the next try keeps a view with
          // one small lake from squeezing every glint into it.
          glint.age = -Math.random();
          continue;
        }
      }
      glint.x += DRIFT * dt;
      const shine = Math.sin((glint.age / glint.life) * Math.PI); // fades in, then out
      this.draw(glint, shine);
    }
  }

  destroy(): void {
    this.image.destroy();
    this.water.destroy();
    this.scene.textures.remove(this.key);
  }

  // Somewhere in view, if that's water and not right at the shore.
  private place(glint: Glint, view: Phaser.Geom.Rectangle): boolean {
    const x = view.x + Math.random() * view.width, y = view.y + Math.random() * view.height;
    const tile = tileAt(x, y), tx = Math.floor(tile.x), ty = Math.floor(tile.y);
    const { terrain } = this;
    // It's wider than a tile is deep, so the tiles either side must be water too.
    if (!terrain.isWater(tx, ty) || !terrain.isWater(tx + 1, ty - 1) || !terrain.isWater(tx - 1, ty + 1)) return false;
    glint.x = x;
    glint.y = y;
    glint.age = 0;
    glint.life = 1.8 + Math.random() * 2.2;
    glint.length = 7 + Math.random() * 11;
    glint.bend = 1.2 + Math.random() * 1.6;
    return true;
  }

  // A shallow arc, like the top of a small wave. It widens as it brightens.
  private draw(glint: Glint, shine: number): void {
    const half = (glint.length / 2) * (0.6 + 0.4 * shine);
    const { x, y, bend } = glint;
    const g = this.water;
    g.lineStyle(1.3, GLINT_COLOR, GLINT_ALPHA * shine);
    g.beginPath();
    g.moveTo(x - half, y);
    g.lineTo(x - half * 0.5, y - bend * 0.75);
    g.lineTo(x, y - bend);
    g.lineTo(x + half * 0.5, y - bend * 0.75);
    g.lineTo(x + half, y);
    g.strokePath();
  }
}
