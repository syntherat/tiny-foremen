// A little storm cloud that hangs over a stuck worker (see shared/stuck.ts):
// a dark cartoon cloud, rain falling under it, and now and then a flash of
// lightning. Drawn in code so it needs no art, and kept cheap: the cloud is
// drawn once, only the rain and the bolt are redrawn each frame.

import * as Phaser from 'phaser';

const RAIN_DROPS = 5;
const RAIN_FALL = 8; // px the rain falls below the cloud before it starts again
const RAIN_SPEED = 14; // px per second
const BOLT_EVERY = 3.2; // seconds between flashes
const BOLT_FOR = 0.15; // seconds a flash lasts

export class StormCloud {
  readonly object: Phaser.GameObjects.Container;
  private rain: Phaser.GameObjects.Graphics;
  private clock = 0;

  constructor(scene: Phaser.Scene) {
    // A few overlapping puffs, about 22 px wide, centred on the origin.
    const cloud = scene.add.graphics()
      .fillStyle(0x4a4f57, 1)
      .fillCircle(-6, 1, 5)
      .fillCircle(0, -2, 6.5)
      .fillCircle(6, 1, 5)
      .fillRect(-6, 1, 12, 4)
      .fillStyle(0x666b74, 1) // a lighter top, so it reads as round
      .fillCircle(-1, -4, 3);
    this.rain = scene.add.graphics();
    this.object = scene.add.container(0, 0, [this.rain, cloud]);
    this.clock = Math.random() * BOLT_EVERY; // clouds in the town don't all flash together
  }

  update(seconds: number): void {
    this.clock += seconds;
    const g = this.rain.clear();

    // Rain: short streaks spread across the cloud, each falling on its own phase.
    g.lineStyle(1, 0x8ec5ff, 0.9);
    for (let i = 0; i < RAIN_DROPS; i++) {
      const x = -8 + i * 4;
      const fall = (this.clock * RAIN_SPEED + i * 3.7) % RAIN_FALL;
      const y = 5 + fall;
      g.lineBetween(x, y, x - 0.5, y + 2.5);
    }

    // Lightning: a tiny yellow zigzag for a moment, every few seconds.
    if (this.clock % BOLT_EVERY < BOLT_FOR) {
      g.lineStyle(1.5, 0xffe066, 1).beginPath()
        .moveTo(1, 4).lineTo(-2, 8).lineTo(1, 8).lineTo(-1, 13)
        .strokePath();
    }
  }
}
