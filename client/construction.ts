import type * as Phaser from 'phaser';

// A little cloud that grows and fades: dust, or chimney smoke.
export function puff(scene: Phaser.Scene, x: number, y: number, depth: number, color: number, rise = 4, duration = 500, size = 1): void {
  const cloud = scene.add.graphics().setDepth(depth).setPosition(x, y).setScale(size);
  cloud.fillStyle(color, 0.8);
  cloud.fillCircle(-4, 0, 3).fillCircle(4, 0, 3).fillCircle(0, -2, 4);
  scene.tweens.add({
    targets: cloud, scale: 2.2 * size, alpha: 0, y: y - rise, x: x + rise * 0.3, duration,
    onComplete: () => cloud.destroy(),
  });
}
