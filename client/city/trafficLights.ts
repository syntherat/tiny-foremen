// The lit lamps of the traffic lights (shared/city/junctions.ts): a dot in the lamp that is on, by day
// too, and a glow round it at night. Only those that face you and are on the screen.
import * as Phaser from 'phaser';
import { CELL } from '../../shared/city/planGrid.ts';
import { LAMPS, lampOf, postAt, type Entry, type Junction, type Lamp } from '../../shared/city/junctions.ts';
import type { Light } from '../../shared/daylight.ts';
import { iso } from '../iso.ts';
import { lampGlow } from './night.ts';
import type { Side } from './side.ts';

const HUE: Record<Lamp, number> = { red: 0xff3b30, yellow: 0xffc21a, green: 0x2bea74 };
const LENS = 0.035; //  how far in front of the post the lamps are, in cells
const ROUND = 60; //   pixels round the screen

type Head = { j: Junction; e: Entry; dot: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image };

export class TrafficLights {
  private heads: Head[] = [];
  private side?: Side;
  private readonly scene: Phaser.Scene;
  private readonly up: number; // pixels a cell of height
  private cols = 0;

  constructor(scene: Phaser.Scene, junctions: Junction[], cols: number, up: number) {
    this.scene = scene; this.up = up;
    this.set(junctions, cols);
  }

  set(junctions: Junction[], cols: number): void {
    this.cols = cols;
    for (const h of this.heads) { h.dot.destroy(); h.glow.destroy(); }
    delete this.side;
    const lens = dotTexture(this.scene), glow = lampGlow(this.scene);
    this.heads = junctions.filter(j => j.kind === 'lights').flatMap(j => j.entries.map(e => {
      return { j, e, dot: this.scene.add.image(0, 0, lens).setVisible(false), glow: this.scene.add.image(0, 0, glow).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(26, 26).setVisible(false) };
    }));
  }

  update(clock: number, side: Side, camera: Phaser.Cameras.Scene2D.Camera, light: Light): void {
    if (side !== this.side) { this.side = side; for (const h of this.heads) side.take([h.dot, h.glow]); }
    const { left, right, top, bottom } = camera.worldView, near = camera.zoom >= 0.35;
    for (const { j, e, dot, glow } of this.heads) {
      const foot = postAt(e, this.cols, j.big), lamp = lampOf(j, e.way, clock), { up, over } = LAMPS[j.big ? 'made-traffic-mast' : 'made-traffic-light'][lamp], { x, y: v } = e.way;
      // Towards the driver a little, and along the arm to their left.
      const p = side.by.point({ x: foot.x + (v * over - x * LENS) * CELL, y: foot.y - (x * over + v * LENS) * CELL }), to = side.by.step({ x: -x, y: -v }), s = iso(p.x, p.y);
      const seen = near && to.x + to.y > 0.1 && s.x > left - ROUND && s.x < right + ROUND && s.y > top - ROUND && s.y < bottom + ROUND * 2;
      dot.setVisible(seen); glow.setVisible(seen);
      if (!seen) continue;
      const y = s.y - up * this.up, post = side.by.point(foot), depth = Math.floor(post.x) + Math.floor(post.y) + 0.21;
      dot.setPosition(s.x, y).setTint(HUE[lamp]).setDepth(depth);
      glow.setPosition(s.x, y).setTint(HUE[lamp]).setDepth(depth + 0.01).setAlpha(0.35 + 0.6 * light.glow);
    }
  }
}

export function dotTexture(scene: Phaser.Scene): string {
  const key = 'traffic-lamp';
  if (scene.textures.exists(key)) return key;
  const t = scene.textures.createCanvas(key, 8, 8)!;
  t.context.fillStyle = '#fff'; t.context.beginPath(); t.context.ellipse(4, 4, 2, 2.4, 0, 0, 7); t.context.fill(); t.refresh();
  return key;
}
