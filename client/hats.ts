// Hats: who a worker is, at a glance.
//
//   lead              a gold crown
//   Explore           an explorer's wide-brimmed hat
//   Plan              a wizard's pointy hat
//   general-purpose   a builder's hard hat
//   any other helper  a woolly beanie in its colour
//
// Drawn in code, in the worker's own coordinates: (0, 0) is the top of its head.

import * as Phaser from 'phaser';
import { shade } from './iso.ts';

export type HatKind = 'crown' | 'explorer' | 'wizard' | 'hardHat' | 'beanie';

export function hatFor(isLead: boolean, agentType: string): HatKind {
  if (isLead) return 'crown';
  if (agentType === 'Explore') return 'explorer';
  if (agentType === 'Plan') return 'wizard';
  if (agentType === 'general-purpose') return 'hardHat';
  return 'beanie';
}

export function drawHat(scene: Phaser.Scene, kind: HatKind, color: number): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  const outline = (c: number) => g.lineStyle(0.75, shade(c, 0.55));
  switch (kind) {
    case 'crown': {
      const gold = 0xf2c94c;
      g.fillStyle(gold).fillRect(-4, 0, 8, 3);
      g.fillTriangle(-4, 0, -2.5, -3.5, -1, 0).fillTriangle(-1.5, 0, 0, -4.5, 1.5, 0).fillTriangle(1, 0, 2.5, -3.5, 4, 0);
      g.fillStyle(0xe0533d).fillCircle(0, 1.5, 0.9);
      outline(gold).strokeRect(-4, 0, 8, 3);
      break;
    }
    case 'explorer': {
      const tan = 0xc8a060;
      g.fillStyle(shade(tan, 0.9)).fillEllipse(0, 2.5, 15, 4.5); // brim
      g.fillStyle(tan).fillRoundedRect(-4, -2.5, 8, 5, 2); //        crown
      g.fillStyle(0x6b4a2a).fillRect(-4, 0.8, 8, 1.2); //            band
      outline(tan).strokeEllipse(0, 2.5, 15, 4.5);
      break;
    }
    case 'wizard': {
      const purple = 0x6a3fc7;
      g.fillStyle(purple).fillTriangle(-5, 2.5, 5, 2.5, 1.5, -12); // cone, a little bent
      g.fillStyle(shade(purple, 0.8)).fillEllipse(0, 2.5, 13, 3.5); // brim
      g.fillStyle(0xffe066).fillCircle(-0.5, -3, 1.1).fillCircle(1.5, -7, 0.8); // stars
      outline(purple).strokeTriangle(-5, 2.5, 5, 2.5, 1.5, -12);
      break;
    }
    case 'hardHat': {
      const yellow = 0xf6c026;
      g.fillStyle(yellow);
      g.beginPath().arc(0, 2, 5, Math.PI, 0, false).closePath().fillPath(); // dome
      g.fillStyle(shade(yellow, 0.85)).fillEllipse(0, 2.3, 13, 3); //          brim
      g.fillStyle(shade(yellow, 1.15)).fillRect(-0.7, -2.8, 1.4, 4.5); //      ridge
      outline(yellow).strokeEllipse(0, 2.3, 13, 3);
      break;
    }
    case 'beanie': {
      g.fillStyle(color);
      g.beginPath().arc(0, 2, 4.8, Math.PI, 0, false).closePath().fillPath();
      g.fillStyle(shade(color, 0.8)).fillRect(-5, 1, 10, 2.5); // folded edge
      g.fillStyle(0xffffff).fillCircle(0, -3, 1.4); //            bobble
      break;
    }
  }
  return g;
}
