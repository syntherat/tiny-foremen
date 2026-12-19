// Draws ruins: a small pile of rubble on each tile where a file or folder was
// deleted (shared/ruins.ts works out where). Ruins are their own objects, not
// part of the town's drawing, so they survive the town being redrawn; the
// scene calls prune() after a redraw to clear any whose land got built on.

import * as Phaser from 'phaser';
import { depthOf, iso, shade } from './iso.ts';
import { puff } from './construction.ts';
import { ruinCovered, type RuinSpot } from '../shared/ruins.ts';
import type { TownMap } from '../shared/town.ts';

export const RUIN_MS = 90_000; // how long rubble lies there...
const FADE_MS = 3_000; //         ...before fading away over this long

const STONES = [0x9a948c, 0x857f77, 0xb0aaa0, 0x76716a];
const PLANKS = [0x8a6a44, 0x6e5234];
const DUST = 0xcdbb9a;

type Ruin = { spot: RuinSpot; born: number; g: Phaser.GameObjects.Graphics };

export class Ruins {
  private scene: Phaser.Scene;
  private ruins = new Map<string, Ruin>(); // "x,y" -> ruin: one per tile

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  add(spots: RuinSpot[], now: number): void {
    for (const spot of spots) {
      const key = `${spot.x},${spot.y}`;
      this.ruins.get(key)?.g.destroy(); // a fresh ruin on the same tile replaces the old one
      const centre = iso(spot.x + 0.5, spot.y + 0.5);
      const g = this.scene.add.graphics().setPosition(centre.x, centre.y).setDepth(depthOf(spot.x, spot.y));
      drawRubble(g, spot.x, spot.y);
      this.ruins.set(key, { spot, born: now, g });
      puff(this.scene, centre.x, centre.y, g.depth + 0.05, DUST);
    }
  }

  // Fade out and remove ruins that have lain long enough.
  update(now: number): void {
    for (const [key, r] of this.ruins) {
      const age = now - r.born;
      if (age >= RUIN_MS + FADE_MS) {
        r.g.destroy();
        this.ruins.delete(key);
      } else if (age > RUIN_MS) {
        r.g.setAlpha(1 - (age - RUIN_MS) / FADE_MS);
      }
    }
  }

  // Clear ruins whose tile has been built on in this map.
  prune(map: TownMap): void {
    for (const [key, r] of this.ruins) {
      if (!ruinCovered(r.spot, map)) continue;
      r.g.destroy();
      this.ruins.delete(key);
    }
  }

  clear(): void {
    for (const r of this.ruins.values()) r.g.destroy();
    this.ruins.clear();
  }

  // For the hover tooltip.
  labelAt(x: number, y: number): string | undefined {
    const r = this.ruins.get(`${x},${y}`);
    return r && `ruins of ${r.spot.label}`;
  }
}

// A few stones and broken planks, around (0, 0) = the tile's centre. Random
// looking, but seeded by the tile, so a ruin looks the same every time.
function drawRubble(g: Phaser.GameObjects.Graphics, tx: number, ty: number): void {
  const rand = seeded(tx * 73_856_093 ^ ty * 19_349_663);
  const pick = <T>(list: T[]): T => list[Math.floor(rand() * list.length)]!;

  // Broken planks first, so the stones lie on top of them.
  const planks = 1 + Math.floor(rand() * 2);
  for (let i = 0; i < planks; i++) {
    const x = (rand() - 0.5) * 12, y = (rand() - 0.5) * 5;
    const len = 6 + rand() * 4, slope = rand() < 0.5 ? 0.5 : -0.5; // along a tile edge
    g.lineStyle(2, pick(PLANKS)).lineBetween(x - len / 2, y - (len / 2) * slope, x + len / 2, y + (len / 2) * slope);
  }

  // Stones: little isometric blocks (top and two sides), the back ones first.
  const stones = Array.from({ length: 4 + Math.floor(rand() * 3) }, () => ({
    x: (rand() - 0.5) * 14, y: (rand() - 0.5) * 6, s: 2 + rand() * 2, h: 1 + rand() * 2, color: pick(STONES),
  })).sort((a, b) => a.y - b.y);
  for (const st of stones) isoBlock(g, st.x, st.y, st.s, st.h, st.color);
}

// A tiny box, `s` pixels across its half-width, `h` tall, standing at (x, y).
function isoBlock(g: Phaser.GameObjects.Graphics, x: number, y: number, s: number, h: number, color: number): void {
  const top = (dx: number, dy: number) => ({ x: x + dx, y: y + dy - h });
  const base = (dx: number, dy: number) => ({ x: x + dx, y: y + dy });
  const half = s / 2;
  g.fillStyle(shade(color, 0.75)); // left side
  fillQuad(g, [top(-s, 0), top(0, half), base(0, half), base(-s, 0)]);
  g.fillStyle(shade(color, 0.6)); // right side
  fillQuad(g, [top(0, half), top(s, 0), base(s, 0), base(0, half)]);
  g.fillStyle(color); // top
  fillQuad(g, [top(0, -half), top(s, 0), top(0, half), top(-s, 0)]);
}

function fillQuad(g: Phaser.GameObjects.Graphics, p: { x: number; y: number }[]): void {
  g.beginPath().moveTo(p[0]!.x, p[0]!.y);
  for (const q of p.slice(1)) g.lineTo(q.x, q.y);
  g.closePath().fillPath();
}

// Mulberry32: a small fast generator, good enough for scattering pebbles.
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}
