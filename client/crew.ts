// The builders (builders.ts) as the 2D city draws them.
import * as Phaser from 'phaser';
import { Builders, type Builder, type CrewJob, type Mover } from './builders.ts';
import { puff } from './construction.ts';
import { depthOf, iso } from './iso.ts';
import type { Point } from '../shared/town.ts';

// Who plays them (client/city/townspeople.ts).
export type Player = Mover & { sprite: Phaser.GameObjects.Sprite };
type Drawn = { root: Phaser.GameObjects.Container; tool: Phaser.GameObjects.Graphics };

export class Crew extends Builders<Player> {
  private readonly scene: Phaser.Scene;
  private readonly drawn = new Map<Builder<Player>, Drawn>();

  constructor(scene: Phaser.Scene, start: Point, size: number, play: (i: number) => Player, scale: number) {
    super(start, size, play);
    this.scene = scene;
    for (const b of this.builders) {
      const { person } = b, tool = scene.add.graphics();
      const root = scene.add.container(0, 0, person.tools ? [tool, person.sprite] : [scene.add.graphics().fillStyle(0x000000, 0.18).fillEllipse(0, 0, 13, 6), tool, person.sprite]).setScale(scale);
      this.drawn.set(b, { root, tool });
    }
    this.draw();
  }

  override update(dt: number, job: CrewJob | null): void { super.update(dt, job); if (!this.gone) this.draw(); }
  override destroy(): void { for (const { root } of this.drawn.values()) root.destroy(); this.drawn.clear(); super.destroy(); }
  protected blow(b: Builder<Player>, at: Point, colour: number): void { const p = iso(at.x, at.y); puff(this.scene, p.x, p.y - 3, this.drawn.get(b)!.root.depth + 0.1, colour, 5, 350, 0.45); }

  private draw(): void {
    this.builders.forEach((b, i) => {
      const p = iso(b.pos.x, b.pos.y), { root, tool } = this.drawn.get(b)!;
      root.setPosition(p.x, p.y).setAlpha(this.alpha);
      // Just after the tile it's on, like a Worker, so nearer walls cover it.
      // A nearer builder on the same tile goes in front.
      root.setDepth(depthOf(Math.floor(b.pos.x), Math.floor(b.pos.y)) + 0.5 + i * 0.01);
      this.drawTool(b, tool);
    });
  }

  // Bending down (tend) the hands are empty, so a shovel goes down in front of the
  // builder as it bends. The hammer has its own.
  private drawTool(b: Builder<Player>, tool: Phaser.GameObjects.Graphics): void {
    const g = tool.clear();
    if (!this.job || b.move !== 'tend' || b.person.tools) return;
    const side = [1, 1, 1, 1, -1, -1, -1, -1][b.facing]!; // which side of it the job is on screen
    const bend = Math.sin((b.person.step / 4) * Math.PI); // 0 upright, 1 right down
    const angle = -1.9 + bend * 2.1; // from over the shoulder to the ground
    const hand = { x: side * 4, y: -13 + bend * 4 };
    const end = { x: hand.x + side * Math.cos(angle) * 11, y: hand.y + Math.sin(angle) * 11 };
    g.lineStyle(1.8, 0x7a5a32).lineBetween(hand.x, hand.y, end.x, end.y);
    g.fillStyle(0x8f98a3).fillCircle(end.x, end.y, 2.3);
  }
}
