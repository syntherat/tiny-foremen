// A new building goes up in stages, so you can watch it being built:
//
//   share of the time   stage
//   0.00 – 0.10         site:     a rope and pegs mark out the plot
//   0.10 – 0.25         floor:    tiles laid, back to front
//   0.25 – 0.75         walls:    storey by storey; each piece drops into place in a puff of
//                                 dust, inside scaffolding that climbs with them
//   0.75 – 0.88         roof:     settles on top; the scaffolding comes down
//   0.88 – 1.00         fit-out:  one item per file is carried in
//
// A modern building (client/modernBuildings.ts) is one picture, not storeys: it rises from the
// ground up inside the scaffolding over the walls' and roof's time, and what stands round it
// (fields, silos, trees) drops into place in the fit-out.
//
// An upgrade (a building that went up a level, shared/work.ts) is built on the building as it
// stands: scaffolding goes up round it, the roof comes off, the top storey is re-laid piece by
// piece (each lifts and settles in a puff of dust), and the roof settles back on. A modern
// building's look changes with its level: the old one stands while the scaffolding goes up,
// then gives way to the new one, which rises from its lower part.
//
// The scene owns the clock (when each building started) and asks for a
// progress from 0 to 1 every frame. A Construction only draws that progress,
// so the town can be redrawn mid-build and the building carries on where it was.

import * as Phaser from 'phaser';
import { iso } from './iso.ts';
import { STOREY_HEIGHT } from './art.ts';
import type { BuildingView } from './buildings.ts';

export const BUILD_SECONDS = 18;

const PIECE_TIME = 0.035; // share of the build one piece takes to drop in (~0.6 s)
const UPGRADE_KEEPS = 0.4; // of a modern building's height, there from the start of an upgrade
const SWAP = [0.2, 0.3] as const; // when its old look gives way to the new one
const SCAFFOLD_POLE = 0x7a5a32;
const SCAFFOLD_PLANK = 0xc49a5c;
const ROPE = 0xe8d9a8;

type Step = {
  obj: Phaser.GameObjects.Image | Phaser.GameObjects.Graphics;
  y: number; //     where it ends up
  from: number; //  progress when it starts dropping in...
  to: number; //    ...and lands
  drop: number; //  pixels it falls
  dust: boolean; // a puff when it lands
  landed: boolean;
  hop?: boolean; // already there: it only lifts and settles again (an upgrade's walls)
  off?: number; //  already there: taken off at this progress, then drops in as usual (an upgrade's roof)
};

export class Construction {
  readonly objects: Phaser.GameObjects.GameObject[] = []; // extra things it draws, to destroy on redraw
  private steps: Step[] = [];
  private first = true; // the first update shows what already stood before a redraw: no dust for that
  private rope: Phaser.GameObjects.Graphics;
  private scaffoldBack: Phaser.GameObjects.Graphics;
  private scaffoldFront: Phaser.GameObjects.Graphics;
  private scaffoldHeight = -1;
  private labelText: string;
  private shownPercent = -1;
  private wallTop: number;
  private scaffoldFrom: number; // where the scaffolding starts climbing from: the ground, or for an upgrade the top storey
  private upgrade: boolean;
  private before: Phaser.GameObjects.Image[]; // a modern building's look before its upgrade
  private picture: { image: Phaser.GameObjects.Image; from: number } | undefined; // a modern building, shown from `from` of its height up

  private scene: Phaser.Scene;
  private view: BuildingView;
  private label: Phaser.GameObjects.Text | undefined;

  constructor(scene: Phaser.Scene, view: BuildingView, flatDepth: number, label?: Phaser.GameObjects.Text, upgrade = false, before: Phaser.GameObjects.Image[] = []) {
    this.scene = scene;
    this.view = view;
    this.label = label;
    this.labelText = label?.text ?? '';
    this.wallTop = view.storeys.length * STOREY_HEIGHT;
    this.upgrade = upgrade;
    this.before = before;
    this.objects.push(...before);
    this.scaffoldFrom = upgrade ? Math.max(0, view.storeys.length - 1) * STOREY_HEIGHT : 0;

    // Back to front, so it grows towards you.
    const byDepth = (a: Phaser.GameObjects.Image, b: Phaser.GameObjects.Image) => a.depth - b.depth || a.y - b.y;
    if (view.pictures) {
      // An upgrade keeps the lower part standing and rebuilds the rest.
      const kept = upgrade ? UPGRADE_KEEPS : 0;
      this.picture = { image: view.pictures.main, from: kept };
      this.wallTop = view.pictures.top;
      this.scaffoldFrom = kept * view.pictures.top;
      this.schedule([...view.pictures.extras].sort(byDepth), 0.88, 1, upgrade ? 6 : 14, true, PIECE_TIME, upgrade ? { hop: true } : {});
    } else if (upgrade) {
      this.schedule([...(view.storeys.at(-1) ?? [])].sort(byDepth), 0.25, 0.75, 10, true, PIECE_TIME, { hop: true });
      this.schedule([view.roof], 0.75, 0.88, 16, false, 0.12, { off: 0.12 });
    } else {
      this.schedule([...view.floor].sort(byDepth), 0.1, 0.25, 0, false);
      const perStorey = 0.5 / view.storeys.length;
      view.storeys.forEach((pieces, i) => this.schedule([...pieces].sort(byDepth), 0.25 + i * perStorey, 0.25 + (i + 1) * perStorey, 18, true));
      this.schedule([view.roof], 0.75, 0.88, 16, false, 0.12);
      this.schedule(view.items.map((i) => i.image).sort(byDepth), 0.88, 1, 10, false);
    }

    this.rope = scene.add.graphics().setDepth(flatDepth + 0.5);
    this.drawRope();
    this.scaffoldBack = scene.add.graphics().setDepth(view.frontDepth - view.building.rect.w - view.building.rect.h);
    this.scaffoldFront = scene.add.graphics().setDepth(view.frontDepth + 0.7);
    this.objects.push(this.rope, this.scaffoldBack, this.scaffoldFront);
  }

  // Show the building at this progress (0 to 1). True once it's finished.
  update(progress: number): boolean {
    const p = Math.min(1, Math.max(0, progress));
    for (const s of this.steps) {
      const k = Math.min(1, Math.max(0, (p - s.from) / (s.to - s.from)));
      if (s.hop) {
        s.obj.setVisible(true).setAlpha(1);
        s.obj.y = s.y - s.drop * Math.sin(Math.PI * k);
      } else if (s.off !== undefined && p < s.from) {
        const t = Math.min(1, Math.max(0, (p - s.off) / 0.08)); // lifted off and away
        s.obj.setVisible(t < 1).setAlpha(1 - t);
        s.obj.y = s.y - s.drop * t;
      } else {
        s.obj.setVisible(k > 0).setAlpha(k < 1 ? Math.min(1, k * 2) : 1);
        s.obj.y = s.y - s.drop * (1 - easeOut(k));
      }
      if (k >= 1 && !s.landed) {
        s.landed = true;
        if (s.dust && p < 1 && !this.first) puff(this.scene, s.obj.x, s.obj.y + 4, s.obj.depth + 0.05, 0xcdbb9a);
      }
    }

    this.first = false;
    if (this.before.length > 0) this.swap(Math.min(1, Math.max(0, (p - SWAP[0]) / (SWAP[1] - SWAP[0]))), p);
    if (this.picture) this.reveal(this.picture.from + (1 - this.picture.from) * Math.min(1, Math.max(0, (p - 0.25) / 0.63)));

    // Rope: up for the first stages, then gone (an upgrade's plot is marked out already).
    this.rope.setVisible(!this.upgrade && p < 0.3).setAlpha(p < 0.25 ? 1 : (0.3 - p) / 0.05);

    // Scaffolding: climbs with the walls, comes down as the roof goes on. Round an upgrade,
    // it goes up to the top storey first, then climbs with it.
    const showScaffold = p > (this.upgrade ? 0.02 : 0.22) && p < 0.86;
    const climb = Math.min(1, Math.max(0, (p - 0.25) / 0.5));
    const reach = this.upgrade ? Math.min(1, p / 0.2) * this.scaffoldFrom : 0;
    const height = Math.round(reach + climb * (this.wallTop - this.scaffoldFrom) + 8);
    if (showScaffold && height !== this.scaffoldHeight) this.drawScaffold(height);
    const alpha = p < 0.78 ? 1 : Math.max(0, (0.86 - p) / 0.08);
    this.scaffoldBack.setVisible(showScaffold).setAlpha(alpha);
    this.scaffoldFront.setVisible(showScaffold).setAlpha(alpha);

    // The label says how far along it is.
    const percent = Math.floor(p * 20) * 5;
    if (this.label && percent !== this.shownPercent) {
      this.shownPercent = percent;
      this.label.setText(p < 1 ? `${this.upgrade ? '⬆️' : '🚧'} ${this.labelText} · ${percent}%` : this.labelText);
    }

    if (p < 1) return false;
    for (const o of this.objects) (o as Phaser.GameObjects.Graphics).setVisible(false);
    return true;
  }

  // The new look fades in over the old one, then the old one fades out: never both see-through.
  private swap(k: number, p: number): void {
    for (const o of this.before) o.setVisible(k < 1 && p < 1).setAlpha(Math.min(1, 2 - 2 * k));
    for (const o of [this.view.pictures!.main, ...this.view.pictures!.extras]) o.setAlpha(Math.min(1, 2 * k));
  }

  // Show the modern building's picture from the ground up to `share` of its height.
  private reveal(share: number): void {
    const image = this.picture!.image;
    if (share >= 1) {
      image.setCrop().setVisible(true);
      return;
    }
    const { width, height } = image.frame;
    image.setVisible(share > 0).setCrop(0, height * (1 - share), width, height * share);
  }

  // Spread pieces evenly over [start, end] of the build.
  private schedule(
    objs: (Phaser.GameObjects.Image | Phaser.GameObjects.Graphics)[], start: number, end: number, drop: number, dust: boolean,
    time = PIECE_TIME, upgrade: { hop?: boolean; off?: number } = {},
  ): void {
    const span = Math.max(0, end - start - time);
    objs.forEach((obj, i) => {
      const from = start + (objs.length > 1 ? (span * i) / (objs.length - 1) : 0);
      this.steps.push({ obj, y: obj.y, from, to: from + time, drop, dust, landed: false, ...upgrade });
    });
  }

  private drawRope(): void {
    const { x, y, w, h } = this.view.building.rect;
    const corners = [iso(x, y), iso(x + w, y), iso(x + w, y + h), iso(x, y + h)];
    const g = this.rope;
    g.lineStyle(1, ROPE, 0.9).beginPath().moveTo(corners[0]!.x, corners[0]!.y);
    for (const c of corners.slice(1)) g.lineTo(c.x, c.y);
    g.closePath().strokePath();
    g.lineStyle(2, SCAFFOLD_POLE);
    for (const c of corners) g.lineBetween(c.x, c.y, c.x, c.y - 6); // pegs
  }

  // Poles at the corners and planks every half storey, up to `height`.
  // The back two sides go behind the building, the front two in front of it.
  private drawScaffold(height: number): void {
    this.scaffoldHeight = height;
    const { x, y, w, h } = this.view.building.rect;
    const o = 0.2; // just outside the walls
    const back = iso(x - o, y - o), right = iso(x + w + o, y - o), front = iso(x + w + o, y + h + o), left = iso(x - o, y + h + o);
    const draw = (g: Phaser.GameObjects.Graphics, poles: { x: number; y: number }[], sides: [{ x: number; y: number }, { x: number; y: number }][]) => {
      g.clear();
      g.lineStyle(2, SCAFFOLD_POLE);
      for (const p of poles) g.lineBetween(p.x, p.y, p.x, p.y - height);
      g.lineStyle(2, SCAFFOLD_PLANK);
      for (let z = 11; z <= height; z += 11) {
        for (const [a, b] of sides) g.lineBetween(a.x, a.y - z, b.x, b.y - z);
      }
    };
    draw(this.scaffoldBack, [back], [[back, right], [back, left]]);
    draw(this.scaffoldFront, [left, front, right], [[left, front], [front, right]]);
  }
}

// A new item in a building that's already up: it drops in with a bounce.
export function dropIn(scene: Phaser.Scene, image: Phaser.GameObjects.Image): void {
  const y = image.y;
  image.setAlpha(0).setY(y - 24);
  scene.tweens.add({
    targets: image, y, alpha: 1, duration: 700, ease: 'Bounce.easeOut',
    onComplete: () => puff(scene, image.x, y + 4, image.depth + 0.05, 0xcdbb9a),
  });
}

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

function easeOut(k: number): number {
  return 1 - (1 - k) * (1 - k);
}
