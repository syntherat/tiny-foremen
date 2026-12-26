// An agent (agent.ts) as the 2D city draws it: its pictures over a ring in its colour.
import type * as Phaser from 'phaser';
import type { Place, Walking } from '../../shared/city/walking.ts';
import { Agent, type Eyes, type Look } from './agent.ts';
import { Foreman } from './foreman.ts';
import { inkable, shade } from './night.ts';

export class DrawnAgent extends Agent {
  readonly root: Phaser.GameObjects.Container;
  private readonly sprite: Phaser.GameObjects.Sprite;

  constructor(scene: Phaser.Scene, walking: Walking, look: Look, start: Place) {
    const done = inkable(scene), ring = scene.add.graphics().setData('light', 1)
      .fillStyle(look.colour, 0.55).fillEllipse(0, 0, 14, 7).lineStyle(1.3, look.colour, 1).strokeEllipse(0, 0, 14, 7), person = new Foreman(scene, look.who);
    done();
    super(walking, look, start, person);
    this.sprite = person.sprite;
    this.root = scene.add.container(0, 0, [ring, person.sprite, person.word]).setData('light', 1).setScale(this.scale);
  }

  update(dt: number, eyes: Eyes): void {
    this.live(dt, eyes.turn);
    if (this.gone) return;
    const at = eyes.at(this.pos, this.heading);
    this.root.setPosition(at.x, at.y).setVisible(!this.driving);
    if (!this.driving && this.root.depth !== at.depth) this.root.setDepth(at.depth);
  }
  // The picture of it now, for the live turn.
  card() { const { frame, originX, originY, scaleX } = this.sprite; return { frame, originX, originY, scale: scaleX * this.root.scale }; }
  light(tint: number): void { for (const o of this.root.list) shade(o, tint); }
  override destroy(): void { super.destroy(); this.root.destroy(); }
}
